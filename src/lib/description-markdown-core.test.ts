import { describe, expect, it } from "vitest";
import {
  descriptionPlainText,
  renderDescriptionMarkdown,
  truncateForCard,
} from "./description-markdown-core";

/**
 * The description sanitizer is the riskiest code in the descriptions feature: descriptions are
 * partner-authored and rendered inside iframes on partner museum domains, so a bypass is stored XSS
 * on someone else's site. These are the assertions from the old manual script
 * (scripts/check-description-sanitizer.ts, removed), moved under Vitest so CI runs them on every
 * change (plans/future/06 step 3).
 */

describe("renderDescriptionMarkdown: the allowed subset", () => {
  it("renders emphasis, lists and links, with hardened rel", async () => {
    const html = await renderDescriptionMarkdown(
      "A **bold** and *italic* intro.\n\n- first\n- second\n\n[Visit us](https://example.com)",
    );
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<em>italic</em>");
    expect(html).toContain("<ul>");
    expect(html).toContain("<li>first</li>");
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('rel="noopener noreferrer"');
  });
});

describe("renderDescriptionMarkdown: everything outside the subset is stripped", () => {
  it.each(["<h1", "<h2", "<img", "<blockquote", "<code", "<table", "<pre"])("removes %s", async (tag) => {
    const html = await renderDescriptionMarkdown(
      "# Heading\n\n![i](https://e.com/x.jpg)\n\n> quote\n\n`code`\n\n| a |\n| - |\n| 1 |",
    );
    expect(html).not.toContain(tag);
  });
});

describe("renderDescriptionMarkdown: injection attempts are neutralized", () => {
  const hostile = [
    '<script>alert("xss")</script>',
    '<img src=x onerror="alert(1)">',
    '<a href="javascript:alert(1)">click</a>',
    '<div onclick="alert(1)">hi</div>',
    "[legit looking](javascript:alert(1))",
    '<iframe src="https://evil.example"></iframe>',
    "<style>body{display:none}</style>",
  ].join("\n\n");

  it.each(["<script", "<iframe", "<style", "onerror", "onclick", "javascript:"])("blocks %s", async (bad) => {
    const html = await renderDescriptionMarkdown(hostile);
    expect(html).not.toContain(bad);
  });
});

describe("descriptionPlainText", () => {
  it("strips syntax, keeps the words, and collapses to one line", async () => {
    const text = await descriptionPlainText(
      "A **bold** intro with a [link](https://example.com).\n\n- one\n- two",
    );
    expect(text).not.toContain("**");
    expect(text).not.toContain("](");
    expect(text).not.toContain("<");
    expect(text).toContain("bold");
    expect(text).toContain("link");
    expect(text).not.toContain("\n");
  });
});

describe("truncateForCard", () => {
  it("passes short text through", () => {
    expect(truncateForCard("short text", 180)).toBe("short text");
  });

  it("truncates on a word boundary with an ellipsis", () => {
    const cut = truncateForCard("word ".repeat(60).trim(), 50);
    expect(cut.length).toBeLessThanOrEqual(51);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut).not.toMatch(/wor…$/);
  });
});
