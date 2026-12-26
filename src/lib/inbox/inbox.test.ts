import { createHmac } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toInboxContract, INBOX_FORM_TYPE_MAX, INBOX_NAME_MAX } from "./contract";
import { deliverToInbox } from "./deliver";
import { sendToInbox, type SendArgs, type SendResult } from "./sender";
import { buildSupportSubmission, supportFormType, supportPriority } from "./support-submission";

const CONFIGURED = {
  INBOX_INGEST_URL: "https://inbox.example.test/api/ingest",
  INBOX_SOURCE_SLUG: "wanderlearn",
  INBOX_INGEST_SECRET: "s".repeat(64),
};

describe("toInboxContract", () => {
  it("trims form_type and cuts it to the Inbox's limit", () => {
    const shaped = toInboxContract({ form_type: `  ${"x".repeat(200)}  `, payload: {} });
    expect(shaped.form_type).toHaveLength(INBOX_FORM_TYPE_MAX);
  });

  it("keeps a valid email and drops one the Inbox would refuse, so the copy still lands", () => {
    expect(toInboxContract({ form_type: "t", submitter_email: " a@b.co ", payload: {} }).submitter_email).toBe("a@b.co");
    expect(toInboxContract({ form_type: "t", submitter_email: "not an email", payload: {} })).not.toHaveProperty("submitter_email");
    expect(toInboxContract({ form_type: "t", submitter_email: "", payload: {} })).not.toHaveProperty("submitter_email");
  });

  it("drops a blank name and cuts a long one", () => {
    expect(toInboxContract({ form_type: "t", submitter_name: "   ", payload: {} })).not.toHaveProperty("submitter_name");
    expect(toInboxContract({ form_type: "t", submitter_name: "n".repeat(300), payload: {} }).submitter_name).toHaveLength(INBOX_NAME_MAX);
  });

  it("keeps only the priorities the Inbox knows and turns a non-object payload into {}", () => {
    const odd = toInboxContract({ form_type: "t", priority: "urgent" as never, payload: [] as never });
    expect(odd).not.toHaveProperty("priority");
    expect(odd.payload).toEqual({});
  });
});

describe("deliverToInbox", () => {
  const submission = { form_type: "wanderlust-support", submitter_email: "a@b.co", payload: { message: "private words" } };

  it("is a quiet no-op when any of the three settings is missing", async () => {
    for (const missing of Object.keys(CONFIGURED)) {
      const send = vi.fn();
      const env = { ...CONFIGURED, [missing]: undefined };
      expect(await deliverToInbox(submission, { tag: "t", env, send })).toBe("not_configured");
      expect(send).not.toHaveBeenCalled();
    }
  });

  it("sends the shaped submission with the configured slug and secret", async () => {
    const send = vi.fn<(args: SendArgs) => Promise<SendResult>>(async () => ({ ok: true, status: 200, id: "x" }));
    expect(await deliverToInbox(submission, { tag: "t", env: CONFIGURED, send })).toBe("sent");
    const args = send.mock.calls[0][0];
    expect(args.sourceSlug).toBe("wanderlearn");
    expect(args.inboxUrl).toBe(CONFIGURED.INBOX_INGEST_URL);
    expect(args.submission.form_type).toBe("wanderlust-support");
  });

  it("logs a refusal with the form_type and status only", async () => {
    const logs: unknown[] = [];
    const send = vi.fn(async () => ({ ok: false, status: 401, detail: "unknown source a@b.co" }));
    const outcome = await deliverToInbox(submission, {
      tag: "t",
      env: CONFIGURED,
      send,
      logError: (message, fields) => logs.push(message, fields),
    });
    expect(outcome).toBe("refused");
    expect(logs[1]).toEqual({ form_type: "wanderlust-support", http_status: 401 });
    expect(JSON.stringify(logs)).not.toMatch(/a@b\.co|private words|unknown source/);
  });

  it("never throws and logs nothing from a thrown error", async () => {
    const logs: unknown[] = [];
    const send = vi.fn(async () => {
      throw new Error("fetch failed https://inbox.example.test secret-ish");
    });
    const outcome = await deliverToInbox(submission, {
      tag: "t",
      env: CONFIGURED,
      send,
      logError: (message, fields) => logs.push(message, fields),
    });
    expect(outcome).toBe("error");
    expect(logs[1]).toEqual({ form_type: "wanderlust-support", http_status: null });
    expect(JSON.stringify(logs)).not.toMatch(/fetch failed|secret-ish/);
  });
});

describe("sendToInbox (the Inbox's canonical sender, copied verbatim)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("signs the exact bytes it sends, the way the Inbox verifies them", async () => {
    let seen: { headers: Record<string, string>; body: string } | undefined;
    vi.stubGlobal("fetch", async (_url: string, init: { headers: Record<string, string>; body: string }) => {
      seen = { headers: init.headers, body: init.body };
      return new Response(JSON.stringify({ ok: true, id: "abc" }), { status: 200 });
    });
    const result = await sendToInbox({
      inboxUrl: CONFIGURED.INBOX_INGEST_URL,
      sourceSlug: "wanderlearn",
      hmacSecret: CONFIGURED.INBOX_INGEST_SECRET,
      submission: { form_type: "wanderlust-support", payload: { message: "hi" } },
    });
    expect(result).toEqual({ ok: true, status: 200, id: "abc" });
    const ts = seen!.headers["X-Witus-Timestamp"];
    const expected = createHmac("sha256", CONFIGURED.INBOX_INGEST_SECRET).update(`${ts}.${seen!.body}`).digest("hex");
    expect(seen!.headers["X-Witus-Source"]).toBe("wanderlearn");
    expect(seen!.headers["X-Witus-Signature"]).toBe(`sha256=${expected}`);
  });
});

describe("buildSupportSubmission", () => {
  it("files bugs, feature requests and everything else under three form types", () => {
    expect(supportFormType("bug")).toBe("wanderlust-bug-report");
    expect(supportFormType("feature_request")).toBe("wanderlust-feature-request");
    for (const c of ["ui_ux", "question", "content", "other", "something-new"]) {
      expect(supportFormType(c)).toBe("wanderlust-support");
    }
  });

  it("is high priority only for a new bug report or a disputed fix", () => {
    expect(supportPriority("new_thread", "bug")).toBe("high");
    expect(supportPriority("dispute", "question")).toBe("high");
    expect(supportPriority("user_reply", "bug")).toBe("normal");
    expect(supportPriority("new_thread", "question")).toBe("normal");
  });

  it("carries the thread, the message and the link back to Wanderlust's admin", () => {
    const s = buildSupportSubmission({
      kind: "new_thread",
      threadId: "t-1",
      subject: "Map will not load",
      category: "bug",
      message: "The 360 view is black.",
      adminUrl: "https://wanderlust.witus.online/en/admin/support/t-1",
      submitterEmail: "learner@example.com",
      submitterName: "A Learner",
    });
    expect(s).toEqual({
      form_type: "wanderlust-bug-report",
      priority: "high",
      submitter_email: "learner@example.com",
      submitter_name: "A Learner",
      payload: {
        app: "wanderlust",
        kind: "new_thread",
        category: "bug",
        subject: "Map will not load",
        message: "The 360 view is black.",
        thread_id: "t-1",
        url: "https://wanderlust.witus.online/en/admin/support/t-1",
      },
    });
  });

  it("leaves out an email or name the user does not have", () => {
    const s = buildSupportSubmission({
      kind: "user_reply",
      threadId: "t-1",
      subject: "s",
      category: "other",
      message: "m",
      adminUrl: "u",
      submitterEmail: null,
      submitterName: null,
    });
    expect(s).not.toHaveProperty("submitter_email");
    expect(s).not.toHaveProperty("submitter_name");
  });
});

describe("wiring", () => {
  const src = join(__dirname, "..", "..");

  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
    });
  }

  it("sends to the Inbox only through deliver.ts", () => {
    const allowed = new Set(["lib/inbox/sender.ts", "lib/inbox/deliver.ts", "lib/inbox/inbox.test.ts"]);
    const offenders = files(src)
      .filter((f) => !allowed.has(relative(src, f)))
      .filter((f) => /sendToInbox|inbox\/sender/.test(readFileSync(f, "utf8")));
    expect(offenders.map((f) => relative(src, f))).toEqual([]);
  });

  it("copies the three user actions, each inside after()", () => {
    const actions = readFileSync(join(src, "lib", "actions", "support.ts"), "utf8");
    for (const kind of ["new_thread", "user_reply", "dispute"]) {
      expect(actions).toMatch(new RegExp(`after\\(\\(\\) =>\\s*mirrorSupportToInbox\\(\\{\\s*kind: "${kind}"`));
    }
    expect(actions.match(/mirrorSupportToInbox\(/g)).toHaveLength(3);
  });
});
