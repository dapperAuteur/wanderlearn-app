import { isDocId } from "./doc-ids";
import { HELP_ARTICLES } from "./help-articles";

/**
 * Help Center steps are plain strings (house rule in ./help-articles), but many of them name an
 * app path: "Open your destination from /creator/destinations". Readers had to retype those
 * (plans/future/07). This splits a step into text and link parts so the page can render the
 * known paths as same-tab links, without putting markup in the article data or in the narration.
 *
 * Only real, locale-free app routes are linked. Example paths ("/en/tours/your-tour/hunt/...")
 * and fragments ("/hunt/") stay text, because a link to a made-up address is a broken link.
 */
export type HelpStepPart =
  | { kind: "text"; text: string }
  | { kind: "link"; text: string; path: string };

const STATIC_PATHS: ReadonlySet<string> = new Set([
  "/creator/courses",
  "/creator/destinations",
  "/creator/media",
  "/help",
  "/docs",
  "/support",
  "/support/new",
]);

const HELP_SLUGS: ReadonlySet<string> = new Set(HELP_ARTICLES.map((article) => article.slug));

/** True for a locale-free path that is a real page a reader can open. */
export function isLinkableHelpPath(path: string): boolean {
  if (STATIC_PATHS.has(path)) return true;
  const help = /^\/help\/([a-z0-9-]+)$/.exec(path);
  if (help) return HELP_SLUGS.has(help[1]);
  const doc = /^\/docs\/([a-z0-9-]+)$/.exec(path);
  if (doc) return isDocId(doc[1]);
  return false;
}

// A path starts at the beginning of the step or after whitespace or an opening bracket or quote,
// so "/en/tours/x" is read whole (and rejected) rather than linked from its middle.
const PATH_PATTERN = /(^|[\s("'“‘])(\/[a-z0-9-]+(?:\/[a-z0-9-]+)*)/g;

export function splitHelpStep(step: string): HelpStepPart[] {
  const parts: HelpStepPart[] = [];
  let cursor = 0;
  for (const match of step.matchAll(PATH_PATTERN)) {
    const path = match[2];
    if (!isLinkableHelpPath(path)) continue;
    const start = (match.index ?? 0) + match[1].length;
    if (start > cursor) parts.push({ kind: "text", text: step.slice(cursor, start) });
    parts.push({ kind: "link", text: path, path });
    cursor = start + path.length;
  }
  if (cursor < step.length) parts.push({ kind: "text", text: step.slice(cursor) });
  return parts;
}
