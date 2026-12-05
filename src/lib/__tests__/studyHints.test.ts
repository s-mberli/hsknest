import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HINT_CARDS, hintsActive, recordCardDone } from "@/lib/studyHints";

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    m,
  };
}

describe("study gesture hints", () => {
  it("show for the first ten cards, then stop", () => {
    expect(hintsActive(0)).toBe(true);
    expect(hintsActive(HINT_CARDS - 1)).toBe(true);
    expect(hintsActive(HINT_CARDS)).toBe(false);
    expect(hintsActive(500)).toBe(false);
  });

  describe("counting", () => {
    let storage: ReturnType<typeof memoryStorage>;
    beforeEach(() => {
      storage = memoryStorage();
      vi.stubGlobal("localStorage", storage);
    });
    afterEach(() => vi.unstubAllGlobals());

    it("counts finished cards and stops counting at the limit", () => {
      for (let i = 0; i < HINT_CARDS + 5; i++) recordCardDone();
      expect(storage.m.get("hsknest-study-hints")).toBe(String(HINT_CARDS));
    });

    it("treats a damaged value as zero", () => {
      storage.setItem("hsknest-study-hints", "banana");
      recordCardDone();
      expect(storage.m.get("hsknest-study-hints")).toBe("1");
    });
  });

  it("never throws when storage is unavailable", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    expect(() => recordCardDone()).not.toThrow();
    vi.unstubAllGlobals();
  });
});
