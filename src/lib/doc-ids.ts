/**
 * The public guides served at /[lang]/docs/<id>. Pure, so client-safe and test-safe code (the
 * Help Center's step links) can check a /docs path without importing the server-only renderer
 * in ./docs-markdown, which maps each id to its file.
 */
export const DOC_IDS = [
  "creator",
  "admin",
  "embed-tours",
  "transcripts",
  "capture-kit",
  "hiding-people",
] as const;

export type DocId = (typeof DOC_IDS)[number];

export function isDocId(value: string): value is DocId {
  return (DOC_IDS as readonly string[]).includes(value);
}
