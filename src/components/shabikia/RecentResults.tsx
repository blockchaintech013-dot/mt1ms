
import { motion } from "motion/react";
import { multiplierTone, type RoundResult } from "@/lib/shabikia";

const TONE: Record<string, string> = {
  low: "border-border bg-secondary text-muted-foreground",
  mid: "border-primary/40 bg-primary/10 text-primary",
  high: "border-warning/50 bg-warning/10 text-warning",
  epic: "border-success/50 bg-success/15 text-success",
};

export function RecentResults({ results }: { results: RoundResult[] }) {
  return (
    <section className="glass-card box-border w-full min-w-0 max-w-full overflow-hidden p-4">
      <h2 className="font-display text-sm font-bold uppercase tracking-[0.2em]">
        Recent Results
      </h2>

      <div className="mt-3 h-7 w-full min-w-0 max-w-full overflow-hidden">
        {results.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Scanning Flight...
          </p>
        ) : (
          <motion.div
            className="flex w-max max-w-none items-center gap-2"
            animate={{ x: ["0%", "-50%"] }}
            transition={{
              duration: Math.max(results.length * 2, 15),
              ease: "linear",
              repeat: Infinity,
            }}
          >
            {[...results, ...results].map((r, index) => (
              <span
                key={`${r.id}-${index}`}
                className={`shrink-0 rounded-full border px-3 py-1 font-display text-xs font-bold tabular-nums ${TONE[multiplierTone(r.multiplier)]}`}
              >
                {r.multiplier.toFixed(2)}x
              </span>
            ))}
          </motion.div>
        )}
      </div>
    </section>
  );
}
