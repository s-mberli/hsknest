"use client";

import { motion } from "framer-motion";
import { CheckCircle2 } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ConfettiCannon } from "@/components/fx/ConfettiCannon";
import { Button } from "@/components/ui/button";
import { useIsGuest } from "@/components/auth/GuestContext";
import { UpgradeModal } from "@/components/auth/UpgradeModal";
import { usePrefersReducedMotion } from "@/lib/motion";
import { usePracticeRotation } from "@/lib/practiceRotationContext";
import { practiceSessionHref, type MissedWord } from "@/lib/practiceSession";

// Natural-deceleration curve used throughout the app's authored entrances
// (see DESIGN.md's motion guidance) — confident arrival, no bounce.
const EASE_OUT = [0.16, 1, 0.3, 1] as const;

/**
 * One top-to-bottom reveal, not independent per-element entrances: headline,
 * then the stat row as a group, then the missed-words card, then actions —
 * each step a beat behind the last so the eye is told where to look next
 * instead of everything landing in the same frame as the icon.
 */
const revealParent = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.1, delayChildren: 0.15 } },
};
const revealItem = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE_OUT } },
};
// Reduced motion keeps the same beats (so screen-reader/focus order and
// staggered relevance are unaffected) but drops the spatial travel and delay
// — a same-frame fade instead of a choreographed rise.
const revealItemReduced = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.15 } },
};

interface SessionCompleteProps {
  reviewed: number;
  correct: number;
  bestCombo: number;
  elapsedMs: number;
  /** Words graded wrong this session — shown as "toughest this round". */
  missed?: MissedWord[];
  /** True when this was a practice/refresh session (schedule untouched). */
  practice?: boolean;
  /** Extra mode-specific footnote, e.g. "3 words without sentences skipped". */
  note?: string;
}

function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const mm = Math.floor(total / 60);
  const ss = total % 60;
  return `${mm}:${ss.toString().padStart(2, "0")}`;
}

export function SessionComplete({
  reviewed,
  correct,
  bestCombo,
  elapsedMs,
  missed = [],
  practice = false,
  note,
}: SessionCompleteProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const starting = useRef(false);
  function startPractice(wordIds?: string[]) {
    if (starting.current) return;
    starting.current = true;
    router.push(practiceSessionHref(pathname, new URLSearchParams(params.toString()), crypto.randomUUID(), wordIds));
  }
  // Server-decided (see the (app) layout), so the first render is already right.
  const isGuest = useIsGuest();
  const [showUpgrade, setShowUpgrade] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const rotation = usePracticeRotation();
  const item = reducedMotion ? revealItemReduced : revealItem;
  const accuracy = reviewed > 0 ? Math.round((correct / reviewed) * 100) : 0;
  const accuracyTint =
    accuracy >= 80
      ? "text-success"
      : accuracy >= 50
        ? "text-amber"
        : "text-destructive";

  const [fire] = useState(accuracy >= 80 ? 1 : 0);

  // "What now?" orientation for new users: surface tomorrow's review count so
  // finishing a session ends with a concrete next step, not a dead end.
  const [tomorrowDue, setTomorrowDue] = useState<number | null>(null);
  // The actual next new words, not just a count: a concrete promise ("these
  // five are next") is a stronger reason to come back than a number.
  const [nextWords, setNextWords] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/dashboard")
      .then((r) => (r.ok ? r.json() : null))
      .then((stats) => {
        if (!cancelled && stats && Array.isArray(stats.forecast)) {
          setTomorrowDue(stats.forecast[1] ?? 0);
        }
      })
      .catch(() => {});
    if (!practice) {
      fetch("/api/study/queue?preview=new")
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { words?: { term: string }[] } | null) => {
          if (!cancelled && Array.isArray(data?.words)) {
            setNextWords(data.words.map((w) => w.term));
          }
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [practice]);

  return (
    <div className="relative flex min-h-full flex-none flex-col items-center justify-center gap-4 overflow-hidden px-6 text-center [@media(max-height:600px)]:gap-2 [@media(max-height:600px)]:px-4">
      <ConfettiCannon fire={fire} intensity={150} />
      <motion.div
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 20 }}
      >
        <CheckCircle2 className="size-14 text-primary [@media(max-height:600px)]:size-10" />
      </motion.div>
      <motion.div
        initial="hidden"
        animate="visible"
        variants={revealParent}
        className="contents"
      >
        <motion.h2
          variants={item}
          className="text-2xl font-bold tracking-tight [@media(max-height:600px)]:text-xl"
        >
          {practice ? "Practice done" : "Session complete"}
        </motion.h2>
        <motion.p
          variants={item}
          className="text-muted-foreground [@media(max-height:600px)]:text-sm [@media(max-height:600px)]:leading-tight"
        >
          {practice
            ? `You practiced ${reviewed} ${reviewed === 1 ? "card" : "cards"}. Just practice — nothing here changed your upcoming reviews.`
            : `You reviewed ${reviewed} ${reviewed === 1 ? "card" : "cards"}. Nice work.`}
        </motion.p>
        {note && (
          <motion.p variants={item} className="max-w-xs text-xs text-muted-foreground">
            {note}
          </motion.p>
        )}
        {tomorrowDue !== null && (
          <motion.p
            variants={item}
            className="max-w-xs text-sm text-muted-foreground [@media(max-height:600px)]:hidden"
          >
            {tomorrowDue > 0
              ? `Come back tomorrow — ${tomorrowDue} ${tomorrowDue === 1 ? "review" : "reviews"} will be waiting.`
              : "Nothing due tomorrow — the schedule brings words back right before you'd forget them."}
          </motion.p>
        )}
        {nextWords.length > 0 && (
          <motion.div
            variants={item}
            data-testid="next-new-words"
            className="w-full max-w-xs [@media(max-height:600px)]:hidden"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Your next new words
            </p>
            <p className="mt-1 flex flex-wrap justify-center gap-x-3 gap-y-1 text-lg font-semibold">
              {nextWords.map((term) => (
                <span key={term} data-term>
                  {term}
                </span>
              ))}
            </p>
          </motion.div>
        )}

        <motion.div
          variants={item}
          className="mt-2 grid w-full max-w-xs grid-cols-3 gap-3 [@media(max-height:600px)]:mt-0 [@media(max-height:600px)]:gap-2"
        >
          <Stat
            label="Accuracy"
            value={<CountUp to={accuracy} suffix="%" reduced={reducedMotion} />}
            valueClassName={accuracyTint}
          />
          <Stat label="Best combo" value={<CountUp to={bestCombo} reduced={reducedMotion} />} />
          <Stat label="Time" value={formatElapsed(elapsedMs)} />
        </motion.div>

        {missed.length > 0 && (
          <motion.div
            variants={item}
            className="mt-2 w-full max-w-xs rounded-lg border bg-card p-3 text-left [@media(max-height:600px)]:mt-0 [@media(max-height:600px)]:p-2"
          >
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground [@media(max-height:600px)]:mb-1">
              Toughest this round
            </p>
            <ul className="space-y-1.5">
              {missed.slice(0, 5).map((w) => (
                <li
                  key={w.wordId}
                  className="flex items-baseline justify-between gap-3 text-sm [@media(max-height:600px)]:text-xs"
                >
                  <span data-term className="font-medium">{w.term}</span>
                  <span className="truncate text-muted-foreground">{w.translation}</span>
                </li>
              ))}
            </ul>
          </motion.div>
        )}

        {/* Guests get the save-progress nudge above the normal actions, never
            instead of them — the session must always have a way onward. */}
        {isGuest && (
          <motion.div
            variants={item}
            className="mt-2 flex w-full max-w-xs flex-col gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-left [@media(max-height:600px)]:mt-0 [@media(max-height:600px)]:flex-row [@media(max-height:600px)]:items-center [@media(max-height:600px)]:p-2"
          >
            <p className="text-sm [@media(max-height:600px)]:flex-1 [@media(max-height:600px)]:text-xs">
              <span className="font-medium">Your progress only lives in this browser.</span>{" "}
              <span className="text-muted-foreground [@media(max-height:600px)]:hidden">
                Create a free account to keep it and continue on any device.
              </span>
            </p>
            <Button
              size="sm"
              variant="outline"
              className="w-full [@media(max-height:600px)]:w-auto"
              onClick={() => setShowUpgrade(true)}
            >
              Create free account
            </Button>
          </motion.div>
        )}

        <motion.div
          variants={item}
          className="mt-4 flex w-full max-w-xs flex-col gap-2 sm:max-w-md sm:flex-row sm:flex-wrap sm:justify-center [@media(max-height:600px)]:mt-1 [@media(max-height:600px)]:gap-1 [@media(max-height:600px)]:[&_a]:h-8 [@media(max-height:600px)]:[&_button]:h-8"
        >
          {/* In a Practice rotation, offer "Next round" instead of "Keep practicing".
              Outside a rotation, offer "Redo the N you missed" and "Keep practicing".
              The "Redo" button only works in standalone routes where mode is fixed. */}
          {rotation ? (
            <>
              <Button
                className="w-full sm:w-auto"
                onClick={rotation.nextRound}
                disabled={!rotation.nextModeLabel}
              >
                {rotation.nextModeLabel ? `Next round · ${rotation.nextModeLabel}` : "Next round"}
              </Button>
            </>
          ) : (
            <>
              {missed.length > 0 && (
                <Button
                  className="w-full sm:w-auto"
                  onClick={() => startPractice(missed.map((word) => word.wordId))}
                >
                  Redo the {missed.length} you missed
                </Button>
              )}
              <Button
                variant={missed.length > 0 ? "outline" : "default"}
                className="w-full sm:w-auto"
                onClick={() => startPractice()}
              >
                {/* Stay in the same mode (sentences, quiz, …), not the flashcard screen. */}
                Keep practicing
              </Button>
            </>
          )}

          <Button
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() => {
              // Force fresh dashboard counts after studying (avoid stale ring).
              router.push("/dashboard");
              router.refresh();
            }}
          >
            Back to dashboard
          </Button>
        </motion.div>
      </motion.div>

      <UpgradeModal
        isOpen={showUpgrade}
        onClose={() => setShowUpgrade(false)}
        title="Save your progress"
        description="Create a free account to keep your progress and continue on any device."
        canClose={true}
        source="session"
      />
    </div>
  );
}

function Stat({
  label,
  value,
  valueClassName,
}: {
  label: string;
  value: React.ReactNode;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-lg border bg-card p-3 [@media(max-height:600px)]:p-2">
      <p
        className={`text-xl font-bold tabular-nums [@media(max-height:600px)]:text-lg ${valueClassName ?? ""}`}
      >
        {value}
      </p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

/**
 * Counts up from 0 to `to` once, on mount — the one number a learner opened
 * this screen to see gets a tally instead of just appearing, same way a
 * scoreboard settles rather than snapping to the final total. Runs once
 * (StrictMode-safe via a ref guard) and renders the final value immediately
 * under reduced motion instead of animating the digits.
 */
function CountUp({
  to,
  suffix = "",
  reduced,
}: {
  to: number;
  suffix?: string;
  reduced: boolean;
}) {
  const [value, setValue] = useState(reduced ? to : 0);
  const started = useRef(false);

  useEffect(() => {
    if (reduced || started.current) return;
    started.current = true;
    const durationMs = 650;
    const start = performance.now();
    let raf: number;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3); // matches EASE_OUT's cubic-ish settle
      setValue(Math.round(eased * to));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, reduced]);

  return (
    <span aria-label={`${to}${suffix}`}>
      {value}
      {suffix}
    </span>
  );
}
