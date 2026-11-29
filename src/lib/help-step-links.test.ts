import { describe, expect, it } from "vitest";
import { HELP_ARTICLES } from "./help-articles";
import { isLinkableHelpPath, splitHelpStep } from "./help-step-links";

describe("isLinkableHelpPath", () => {
  it.each(["/creator/destinations", "/creator/media", "/creator/courses", "/help", "/docs", "/support"])(
    "links the app page %s",
    (path) => expect(isLinkableHelpPath(path)).toBe(true),
  );

  it("links real docs and help articles only", () => {
    expect(isLinkableHelpPath("/docs/embed-tours")).toBe(true);
    expect(isLinkableHelpPath("/docs/not-a-guide")).toBe(false);
    expect(isLinkableHelpPath(`/help/${HELP_ARTICLES[0].slug}`)).toBe(true);
    expect(isLinkableHelpPath("/help/not-an-article")).toBe(false);
  });

  it("rejects example and locale-prefixed paths", () => {
    expect(isLinkableHelpPath("/en/tours/your-tour/hunt/your-hunt-title")).toBe(false);
    expect(isLinkableHelpPath("/hunt")).toBe(false);
    expect(isLinkableHelpPath("/creator/destinations/abc")).toBe(false);
  });
});

describe("splitHelpStep", () => {
  it("leaves a step with no path as one text part", () => {
    expect(splitHelpStep("Click Save.")).toEqual([{ kind: "text", text: "Click Save." }]);
  });

  it("links a path and keeps the punctuation around it as text", () => {
    expect(splitHelpStep("Open your destination from /creator/destinations, then click Edit.")).toEqual([
      { kind: "text", text: "Open your destination from " },
      { kind: "link", text: "/creator/destinations", path: "/creator/destinations" },
      { kind: "text", text: ", then click Edit." },
    ]);
  });

  it("links a path inside brackets and more than one path per step", () => {
    const parts = splitHelpStep("Choose Media library (/creator/media) or read /docs/embed-tours.");
    expect(parts.filter((p) => p.kind === "link").map((p) => p.text)).toEqual([
      "/creator/media",
      "/docs/embed-tours",
    ]);
    expect(parts.map((p) => p.text).join("")).toBe(
      "Choose Media library (/creator/media) or read /docs/embed-tours.",
    );
  });

  it("does not link an example address", () => {
    const step = "like /en/tours/your-tour/hunt/your-hunt-title. That slug";
    expect(splitHelpStep(step)).toEqual([{ kind: "text", text: step }]);
  });

  it("reassembles every shipped step to exactly its original text", () => {
    for (const article of HELP_ARTICLES) {
      for (const step of article.steps) {
        expect(splitHelpStep(step).map((p) => p.text).join("")).toBe(step);
      }
    }
  });
});
