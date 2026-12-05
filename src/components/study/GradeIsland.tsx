"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";

import type { LastGrade } from "@/hooks/useStudySession";
import { usePrefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface GradeIslandProps {
  lastGrade: LastGrade | null;
}

function outcomeFor(grade: LastGrade): { text: string; className: string } {
  switch (grade.direction) {
    case "right":
      return {
        text:
          grade.combo >= 2 ? `Good · ${grade.combo} in a row` : "Good",
        className: "text-success",
      };
    case "up":
      return { text: "Easy", className: "text-sky-600 dark:text-sky-400" };
    case "down":
      return { text: "Hard", className: "text-amber" };
    case "left":
    default:
      return { text: "Again — back soon", className: "text-destructive" };
  }
}

/**
 * Centered pill near the top HUD that morphs in to show the outcome of each
 * grade, then disappears (nothing is drawn while idle: an empty dot above
 * the card read as a stray circle). "Dynamic Island" moment — layers on top
 * of the existing edge-glow flash.
 */
export function GradeIsland({ lastGrade }: GradeIslandProps) {
  const reducedMotion = usePrefersReducedMotion();
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!lastGrade) return;
    queueMicrotask(() => setExpanded(true));
    const timeout = window.setTimeout(() => setExpanded(false), 900);
    return () => window.clearTimeout(timeout);
  }, [lastGrade]);

  const showExpanded = expanded && lastGrade;
  const outcome = lastGrade ? outcomeFor(lastGrade) : null;

  return (
    // Fixed height keeps the card from shifting when the pill appears.
    <div data-testid="grade-island" className="pointer-events-none flex min-h-8 justify-center py-1.5">
      <motion.div
        layout={!reducedMotion}
        transition={
          reducedMotion
            ? { duration: 0.15 }
            : { type: "spring", stiffness: 400, damping: 28 }
        }
        className={cn(
          "flex items-center justify-center rounded-full border bg-card px-3 py-1 text-sm font-semibold shadow-sm",
          showExpanded ? "min-w-24" : "hidden"
        )}
      >
        <AnimatePresence>
          {showExpanded && outcome && (
            <motion.span
              key={lastGrade.id}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
              animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
              exit={
                reducedMotion
                  ? { opacity: 0, position: "absolute" }
                  : { opacity: 0, scale: 0.8, position: "absolute" }
              }
              transition={{ duration: reducedMotion ? 0.15 : 0.2 }}
              className={cn("whitespace-nowrap", outcome.className)}
            >
              {outcome.text}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
