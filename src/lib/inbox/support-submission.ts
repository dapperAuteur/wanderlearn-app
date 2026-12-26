// What a support thread looks like when it is copied into the WitUS Inbox. Pure (no env, no
// database), so the unit tests import it directly; support-mirror.ts does the sending.
//
// Wanderlust's own support tables stay the record, and replies are still written in Wanderlust:
// the Inbox copy is so BAM triages every product's help, bug and feedback messages from one queue
// (inbox.witus.online and its Triage agent). Only the user's side is copied: a new thread, a
// user's reply, and a user disputing a fix. Admin replies are not.

import type { InboxSubmission } from "./sender";

export type SupportCategory =
  | "bug"
  | "ui_ux"
  | "feature_request"
  | "question"
  | "content"
  | "other";

export type SupportMirrorKind = "new_thread" | "user_reply" | "dispute";

// Inbox form_type per category, in the same three buckets Work.WitUS uses (bug report, feature
// request, everything else), which is what the Triage agent sorts by.
const FORM_TYPE_BY_CATEGORY: Record<SupportCategory, string> = {
  bug: "wanderlust-bug-report",
  feature_request: "wanderlust-feature-request",
  ui_ux: "wanderlust-support",
  question: "wanderlust-support",
  content: "wanderlust-support",
  other: "wanderlust-support",
};

export interface SupportMirrorArgs {
  kind: SupportMirrorKind;
  threadId: string;
  subject: string;
  category: string;
  /** The user's message: the first message, the reply, or the dispute reason (may be empty). */
  message: string;
  /** Absolute link to the thread in Wanderlust's admin, where the reply is written. */
  adminUrl: string;
  submitterEmail?: string | null;
  submitterName?: string | null;
}

export function supportFormType(category: string): string {
  return FORM_TYPE_BY_CATEGORY[category as SupportCategory] ?? "wanderlust-support";
}

/**
 * High priority (the Inbox texts BAM) for a new bug report and for a disputed fix, the two cases
 * where a user is blocked; normal for everything else, replies included.
 */
export function supportPriority(kind: SupportMirrorKind, category: string): "normal" | "high" {
  if (kind === "dispute") return "high";
  if (kind === "new_thread" && category === "bug") return "high";
  return "normal";
}

export function buildSupportSubmission(args: SupportMirrorArgs): InboxSubmission {
  return {
    form_type: supportFormType(args.category),
    priority: supportPriority(args.kind, args.category),
    // contract.ts drops an email the Inbox would refuse and a blank name, so the copy still lands.
    ...(args.submitterEmail ? { submitter_email: args.submitterEmail } : {}),
    ...(args.submitterName ? { submitter_name: args.submitterName } : {}),
    payload: {
      app: "wanderlust",
      kind: args.kind,
      category: args.category,
      subject: args.subject,
      message: args.message,
      thread_id: args.threadId,
      // Answer in Wanderlust, not the Inbox: the user only sees replies written there.
      url: args.adminUrl,
    },
  };
}
