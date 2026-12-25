// The one door to the WitUS Inbox. Every Inbox send in this app (today: the support mirror in
// support-mirror.ts) comes through here, so every submission is shaped to the Inbox's rules
// (contract.ts) and every refusal is logged. inbox.test.ts fails if another file imports the
// sender directly.
//
// Ported from Work.WitUS (contractor-os lib/inbox-deliver.ts). Side-channel only: this app's
// support tables are the record, so this never throws, and an unconfigured Inbox is a quiet no-op.
// Call it from Next's `after()` so it never holds up the user's response.
//
// Logging: the form_type and the HTTP status only (null when the send threw before the Inbox
// answered). Never the email, a name, the payload, the Inbox's response body, the thrown error,
// an IP address or a user agent.

import { sendToInbox, type InboxSubmission, type SendArgs, type SendResult } from "./sender";
import { toInboxContract } from "./contract";

export type DeliverOutcome = "not_configured" | "sent" | "refused" | "error";

export interface InboxEnv {
  INBOX_INGEST_URL?: string;
  INBOX_SOURCE_SLUG?: string;
  INBOX_INGEST_SECRET?: string;
}

export interface DeliverOptions {
  /** Log prefix, such as "support-inbox-mirror". */
  tag: string;
  /** Defaults to process.env; tests pass their own. */
  env?: InboxEnv;
  /** Defaults to sendToInbox; tests pass a fake. */
  send?: (args: SendArgs) => Promise<SendResult>;
  /** Defaults to console.error; tests pass a recorder. */
  logError?: (message: string, fields: Record<string, unknown>) => void;
}

export async function deliverToInbox(
  submission: InboxSubmission,
  options: DeliverOptions,
): Promise<DeliverOutcome> {
  const env = options.env ?? process.env;
  const inboxUrl = env.INBOX_INGEST_URL;
  const sourceSlug = env.INBOX_SOURCE_SLUG;
  const hmacSecret = env.INBOX_INGEST_SECRET;
  if (!inboxUrl || !sourceSlug || !hmacSecret) return "not_configured";

  const send = options.send ?? sendToInbox;
  const logError = options.logError ?? ((message, fields) => console.error(message, fields));
  const shaped = toInboxContract(submission);

  try {
    const result = await send({ inboxUrl, sourceSlug, hmacSecret, submission: shaped });
    if (result.ok) return "sent";
    logError(`[${options.tag}] Inbox refused the submission`, {
      form_type: shaped.form_type,
      http_status: result.status,
    });
    return "refused";
  } catch {
    // No answer from the Inbox (network error, DNS, a thrown fetch). Nothing from the error is
    // logged: its message can carry the URL or other request details.
    logError(`[${options.tag}] Inbox send failed with no response`, {
      form_type: shaped.form_type,
      http_status: null,
    });
    return "error";
  }
}
