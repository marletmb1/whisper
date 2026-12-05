import { describe, expect, it } from "vitest";
import {
  assignSpeaker,
  heuristicHelpLevel,
  initialInterval,
  lexicalOverlap,
  looksLikeQuestion,
  nextInterval,
  parseSuggestion,
  resolveSpeaker,
} from "@/lib/session/logic";
import { groupBySpeaker } from "@/lib/audio/deepgram";

describe("parseSuggestion", () => {
  it("parses the full format", () => {
    const s = parseSuggestion(
      "HEADLINE: Cache at the edge first\n- Use TTLs by volatility\n- Invalidate on write events\n- Watch hit ratio p95\nOPENER: The way I'd approach it is…",
    );
    expect(s.headline).toBe("Cache at the edge first");
    expect(s.points).toHaveLength(3);
    expect(s.opener).toBe("The way I'd approach it is…");
  });

  it("parses partial streaming text", () => {
    const s = parseSuggestion("HEADLINE: Use idempotency keys\n- Store key + ");
    expect(s.headline).toBe("Use idempotency keys");
    expect(s.points).toEqual(["Store key +"]);
    expect(s.opener).toBe("");
  });
});

describe("help level heuristic", () => {
  const base = { panicUsed: false, suggestionShownAt: 1000, answerStartedAt: 6000, overlap: 0 };
  it("panic always means guided", () => {
    expect(heuristicHelpLevel({ ...base, panicUsed: true, overlap: 0 })).toBe("guided");
  });
  it("no suggestion shown means independent", () => {
    expect(heuristicHelpLevel({ ...base, suggestionShownAt: null })).toBe("independent");
  });
  it("started before reading the suggestion counts as independent", () => {
    expect(heuristicHelpLevel({ ...base, answerStartedAt: 1200, overlap: 0.3 })).toBe("independent");
  });
  it("high overlap after reading is 'read'", () => {
    expect(heuristicHelpLevel({ ...base, overlap: 0.7 })).toBe("read");
  });
  it("partial overlap is 'oriented'", () => {
    expect(heuristicHelpLevel({ ...base, overlap: 0.35 })).toBe("oriented");
  });
});

describe("lexicalOverlap", () => {
  it("ignores accents, stopwords and case", () => {
    expect(lexicalOverlap("Usaría caché con TTL", "usaria CACHE ttl")).toBeCloseTo(1);
    expect(lexicalOverlap("", "anything")).toBe(0);
  });
});

describe("spaced repetition", () => {
  it("brings guided questions back sooner than independent ones", () => {
    expect(initialInterval("guided", 90)).toBeLessThan(initialInterval("independent", 90));
  });
  it("resets on a miss and grows on a hit", () => {
    expect(nextInterval(10, false)).toBe(1);
    expect(nextInterval(2, true)).toBeGreaterThan(2);
    expect(nextInterval(50, true)).toBe(60);
  });
});

describe("speaker mapping", () => {
  it("manual role wins", () => {
    expect(resolveSpeaker(0, { 0: "interviewer" }, "me")).toBe("me");
  });
  it("unknown speakers need classification", () => {
    expect(resolveSpeaker(3, { 0: "interviewer" }, null)).toBeNull();
  });
  it("assigning a role flips the other known voice", () => {
    const map = assignSpeaker({ 0: "interviewer", 1: "me" }, 1, "interviewer");
    expect(map).toEqual({ 0: "me", 1: "interviewer" });
  });
});

describe("looksLikeQuestion", () => {
  it.each([
    ["How would you scale this service?", true],
    ["Cuéntame de un incidente en producción", true],
    ["walk me through your last project", true],
    ["Yeah so we used Kafka for that", false],
  ])("%s -> %s", (text, expected) => {
    expect(looksLikeQuestion(text)).toBe(expected);
  });
});

describe("groupBySpeaker", () => {
  it("splits words into speaker segments", () => {
    const segs = groupBySpeaker(
      [
        { word: "how", punctuated_word: "How", start: 0, end: 0.2, speaker: 0 },
        { word: "so", punctuated_word: "so?", start: 0.2, end: 0.4, speaker: 0 },
        { word: "well", punctuated_word: "Well,", start: 1, end: 1.2, speaker: 1 },
      ],
      "",
    );
    expect(segs).toEqual([
      { speaker: 0, text: "How so?", start: 0, end: 0.4 },
      { speaker: 1, text: "Well,", start: 1, end: 1.2 },
    ]);
  });
});
