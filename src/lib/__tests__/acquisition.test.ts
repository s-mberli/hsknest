import { describe, expect, it } from "vitest";

import {
  learnerOutcome,
  summarizeCohorts,
  formatCohortTable,
  summarizeReadingAfterTrial,
} from "@/lib/acquisitionCohorts";
import {
  attributionFromBody,
  cleanLabel,
  FIRST_TOUCH_CAMPAIGN_KEY,
  FIRST_TOUCH_SOURCE_KEY,
  readFirstTouch,
  rememberFirstTouch,
} from "@/lib/attribution";

const t = (iso: string) => new Date(iso);

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    m,
  };
}

describe("attribution labels", () => {
  it("keeps short campaign labels, lower-cased", () => {
    expect(cleanLabel("Newsletter")).toBe("newsletter");
    expect(cleanLabel("spring3")).toBe("spring3");
  });

  it("drops free text, URLs and oversized values", () => {
    expect(cleanLabel("hello world")).toBeNull();
    expect(cleanLabel("https://evil.example")).toBeNull();
    expect(cleanLabel("a".repeat(65))).toBeNull();
    expect(cleanLabel(42)).toBeNull();
  });

  it("never stores a campaign without a source", () => {
    expect(attributionFromBody({ campaign: "spring3" })).toEqual({
      acquisitionSource: null,
      acquisitionCampaign: null,
    });
    expect(attributionFromBody({ source: "newsletter", campaign: "spring3" })).toEqual({
      acquisitionSource: "newsletter",
      acquisitionCampaign: "spring3",
    });
    expect(attributionFromBody(null)).toEqual({
      acquisitionSource: null,
      acquisitionCampaign: null,
    });
  });

  it("records first touch once and never overwrites it", () => {
    const s = memoryStorage();
    rememberFirstTouch(s, "newsletter", "spring1");
    rememberFirstTouch(s, "newsletter", "dec");
    expect(s.m.get(FIRST_TOUCH_SOURCE_KEY)).toBe("newsletter");
    expect(s.m.get(FIRST_TOUCH_CAMPAIGN_KEY)).toBe("spring1");
  });

  it("ignores an invalid first visit so a later valid one still counts", () => {
    const s = memoryStorage();
    rememberFirstTouch(s, "not a label", null);
    rememberFirstTouch(s, "newsletter", "spring2");
    expect(s.m.get(FIRST_TOUCH_SOURCE_KEY)).toBe("newsletter");
  });
});

describe("readFirstTouch", () => {
  it("prefers the stored first touch over the current address", () => {
    const s = memoryStorage();
    rememberFirstTouch(s, "newsletter", "spring1");
    expect(readFirstTouch(s, "?utm_source=other&utm_campaign=x")).toEqual({ source: "newsletter", campaign: "spring1" });
  });

  it("falls back to the labels in the address when nothing is stored yet", () => {
    expect(readFirstTouch(memoryStorage(), "?utm_source=Newsletter&utm_campaign=spring2")).toEqual({
      source: "newsletter",
      campaign: "spring2",
    });
    expect(readFirstTouch(null, "?ref=friend")).toEqual({ source: "friend", campaign: undefined });
  });

  it("ignores missing or malformed labels", () => {
    expect(readFirstTouch(memoryStorage(), "")).toEqual({});
    expect(readFirstTouch(memoryStorage(), "?utm_source=not%20a%20label")).toEqual({});
  });
});

describe("learnerOutcome", () => {
  const now = t("2026-12-20T00:00:00Z");

  it("counts a later UTC day within 7 days as returned", () => {
    expect(
      learnerOutcome([t("2026-12-01T22:00:00Z"), t("2026-12-02T01:00:00Z")], now)
    ).toEqual({ studied: true, mature: true, returned: true });
  });

  it("does not count more reviews on the same UTC day", () => {
    const o = learnerOutcome([t("2026-12-01T08:00:00Z"), t("2026-12-01T20:00:00Z")], now);
    expect(o.returned).toBe(false);
    expect(o.mature).toBe(true);
  });

  it("does not count a return after the 7-day window", () => {
    const o = learnerOutcome([t("2026-12-01T08:00:00Z"), t("2026-12-08T08:00:01Z")], now);
    expect(o.returned).toBe(false);
  });

  it("leaves a recent learner out of the rate until the window closes", () => {
    const o = learnerOutcome([t("2026-12-18T08:00:00Z")], now);
    expect(o).toEqual({ studied: true, mature: false, returned: false });
  });

  it("treats no reviews as no first study", () => {
    expect(learnerOutcome([], now).studied).toBe(false);
  });
});

describe("summarizeCohorts", () => {
  it("groups by source/campaign and computes return rate over mature learners", () => {
    const now = t("2026-12-20T00:00:00Z");
    const rows = summarizeCohorts(
      [
        { source: "newsletter", campaign: "spring1", isGuest: true, reviews: [t("2026-12-01T10:00:00Z"), t("2026-12-03T10:00:00Z")] },
        { source: "newsletter", campaign: "spring1", isGuest: true, reviews: [t("2026-12-01T10:00:00Z")] },
        { source: "newsletter", campaign: "spring1", isGuest: false, reviews: [] },
        { source: "newsletter", campaign: "spring1", isGuest: true, reviews: [t("2026-12-19T10:00:00Z")] },
        { source: null, campaign: null, isGuest: true, reviews: [t("2026-12-01T10:00:00Z")] },
      ],
      now
    );
    const yt = rows.find((r) => r.key === "newsletter/spring1")!;
    expect(yt).toMatchObject({ accounts: 4, guests: 3, firstStudy: 3, mature: 2, returned: 1, returnRate: 0.5 });
    expect(rows.find((r) => r.key === "(unattributed)")!.returnRate).toBe(0);
    expect(formatCohortTable(rows)).toContain("50%");
  });
});

describe("summarizeReadingAfterTrial", () => {
  it("counts learners who read after their trial ended, by distinct UTC days", () => {
    const end = t("2026-12-10T00:00:00Z");
    expect(
      summarizeReadingAfterTrial([
        { trialEndedAt: end, readingStarts: [t("2026-12-11T08:00:00Z"), t("2026-12-11T20:00:00Z"), t("2026-12-13T08:00:00Z")] },
        { trialEndedAt: end, readingStarts: [t("2026-12-05T08:00:00Z")] }, // only during the trial
        { trialEndedAt: end, readingStarts: [] },
      ])
    ).toEqual({ expired: 3, returnedToReading: 1, readingDays: 2 });
  });
});
