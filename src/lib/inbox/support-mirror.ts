import "server-only";

import { env } from "@/lib/env";
import { absoluteUrl } from "@/lib/site";
import { deliverToInbox } from "./deliver";
import { buildSupportSubmission, type SupportMirrorKind } from "./support-submission";

/**
 * Copy a user's support activity into the WitUS Inbox. Never throws; a missing Inbox config is a
 * quiet no-op. Call it inside `after()` from next/server so the user's response is not held up and
 * the send still finishes on Vercel after the response is sent.
 */
export async function mirrorSupportToInbox(args: {
  kind: SupportMirrorKind;
  threadId: string;
  subject: string;
  category: string;
  message: string;
  lang: string;
  submitterEmail?: string | null;
  submitterName?: string | null;
}): Promise<void> {
  await deliverToInbox(
    buildSupportSubmission({
      kind: args.kind,
      threadId: args.threadId,
      subject: args.subject,
      category: args.category,
      message: args.message,
      adminUrl: absoluteUrl(`/${args.lang}/admin/support/${args.threadId}`),
      submitterEmail: args.submitterEmail,
      submitterName: args.submitterName,
    }),
    {
      tag: "support-inbox-mirror",
      env: {
        INBOX_INGEST_URL: env.INBOX_INGEST_URL,
        INBOX_SOURCE_SLUG: env.INBOX_SOURCE_SLUG,
        INBOX_INGEST_SECRET: env.INBOX_INGEST_SECRET,
      },
    },
  );
}
