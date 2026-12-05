import { useSyncExternalStore } from "react";

/**
 * Gesture hints are for people who haven't learned the gestures yet. They
 * show for the first HINT_CARDS cards a learner works through in this
 * browser (graded cards and new-word previews both count), then disappear.
 * The count lives in localStorage; without it the hints simply keep showing.
 */
export const HINT_CARDS = 10;
const KEY = "hsknest-study-hints";

/** Pure rule: do hints still show after `done` cards? */
export function hintsActive(done: number): boolean {
  return done < HINT_CARDS;
}

const listeners = new Set<() => void>();

function readCount(): number {
  try {
    const n = Number.parseInt(localStorage.getItem(KEY) ?? "0", 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

/** Call once per card the learner finishes (grade or "Got it"). */
export function recordCardDone(): void {
  try {
    const n = readCount();
    if (hintsActive(n)) localStorage.setItem(KEY, String(n + 1));
  } catch {
    // Storage blocked: hints just keep showing.
  }
  listeners.forEach((notify) => notify());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** True while this learner should still see gesture hints. */
export function useShowHints(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => hintsActive(readCount()),
    () => true // server render: study cards only appear after the queue loads on the client
  );
}
