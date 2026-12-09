
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Minus, Plus, TrendingUp, Wallet } from "lucide-react";
import { KSH, KSH0 } from "@/lib/shabikia";
import { supabase } from "@/lib/supabase";
import type { CrashGame } from "@/hooks/useCrashGame";

const PRESETS = [10, 50, 100, 500, 1000];

type BetSlotProps = {
  title: string;
  betAmount: number;
  setBetAmount: (value: number | ((prev: number) => number)) => void;
  activeBet: number | null;
  queuedBet: number | null;
  cashedOutAt: number | null;
  lastWin: number | null;
  multiplier: number;
  balance: number;
  phase: CrashGame["phase"];
  placeBet: () => void;
  cancelBet: () => void;
  cashOut: () => void;
};

function BetSlot({
  title,
  betAmount,
  setBetAmount,
  activeBet,
  queuedBet,
  cashedOutAt,
  lastWin,
  multiplier,
  balance,
  phase,
  placeBet,
  cancelBet,
  cashOut,
}: BetSlotProps) {
  const hasBet = activeBet != null || queuedBet != null;

  const canCashOut =
    phase === "flying" &&
    activeBet != null &&
    cashedOutAt == null;

  const potential =
    activeBet != null ? activeBet * multiplier : 0;

  return (
    <div className="min-w-0 space-y-3 rounded-xl border border-border/70 bg-background/20 p-2 sm:p-4">
      <div className="flex items-center justify-between gap-1">
        <p className="font-display text-[10px] sm:text-xs uppercase tracking-[0.15em] sm:tracking-[0.2em] text-muted-foreground truncate">
          {title}
        </p>

        <p className="flex shrink-0 items-center gap-1 text-[10px] sm:text-xs text-muted-foreground">
          <Wallet className="size-3 sm:size-3.5" />
          {KSH(balance)}
        </p>
      </div>

      <div className="flex items-center gap-1 sm:gap-2">
        <button
          onClick={() =>
            setBetAmount((a) => Math.max(10, a - 10))
          }
          disabled={hasBet}
          className="grid size-8 sm:size-10 shrink-0 place-items-center rounded-xl border border-border bg-secondary text-foreground transition-colors hover:border-primary disabled:opacity-40"
        >
          <Minus className="size-3.5 sm:size-4" />
        </button>

        <div className="flex min-w-0 flex-1 items-center rounded-xl border border-input bg-background/70 px-1.5 sm:px-3">
          <span className="shrink-0 text-[10px] sm:text-sm text-muted-foreground">
            KSh
          </span>

          <input
            type="number"
            value={betAmount}
            min={10}
            onChange={(e) =>
              setBetAmount(Math.max(0, Number(e.target.value)))
            }
            disabled={hasBet}
            className="w-full min-w-0 bg-transparent px-1 sm:px-2 py-2.5 font-display text-sm sm:text-lg font-bold tabular-nums outline-none disabled:opacity-60"
          />
        </div>

        <button
          onClick={() => setBetAmount((a) => a + 10)}
          disabled={hasBet}
          className="grid size-8 sm:size-10 shrink-0 place-items-center rounded-xl border border-border bg-secondary text-foreground transition-colors hover:border-primary disabled:opacity-40"
        >
          <Plus className="size-3.5 sm:size-4" />
        </button>
      </div>

      <div className="grid grid-cols-5 gap-1 sm:gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p}
            disabled={hasBet}
            onClick={() => setBetAmount(p)}
            className={`min-w-0 rounded-lg border px-0.5 sm:px-1 py-2 text-[9px] sm:text-xs font-semibold tabular-nums transition-colors disabled:opacity-50 ${
              betAmount === p
                ? "border-primary bg-primary/15 text-primary"
                : "border-border bg-secondary text-muted-foreground hover:text-foreground"
            }`}
          >
            {KSH0(p).replace("KSh ", "")}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        {canCashOut ? (
          <motion.button
            key="cash"
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ opacity: 0 }}
            whileTap={{ scale: 0.97 }}
            onClick={cashOut}
            className="w-full rounded-2xl bg-success px-1 sm:px-3 py-4 sm:py-5 font-display text-xs sm:text-base font-black uppercase tracking-wide sm:tracking-wider text-success-foreground shadow-[0_0_38px_-10px_oklch(0.72_0.18_150)]"
          >
            Cash Out {KSH(potential)}
          </motion.button>
        ) : hasBet ? (
          <motion.button
            key="waiting"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={cancelBet}
            disabled={phase === "flying" && activeBet != null}
            className="w-full rounded-2xl border border-warning/60 bg-warning/10 px-1 sm:px-3 py-4 sm:py-5 font-display text-[10px] sm:text-sm font-black uppercase tracking-wide sm:tracking-wider text-warning disabled:opacity-70"
          >
            {queuedBet != null
              ? "Cancel — Queued Next Round"
              : "Cancel Bet"}
          </motion.button>
        ) : (
          <motion.button
            key="bet"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            whileTap={{ scale: 0.97 }}
            onClick={placeBet}
            disabled={betAmount < 10 || betAmount > balance}
            className="w-full rounded-2xl bg-[image:var(--gradient-red)] px-1 sm:px-3 py-4 sm:py-5 font-display text-xs sm:text-base font-black uppercase tracking-wide sm:tracking-wider text-primary-foreground red-glow transition-transform hover:scale-[1.01] disabled:opacity-50"
          >
            Bet {KSH0(betAmount)}
          </motion.button>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-2 gap-1 sm:gap-2 text-center">
        <div className="min-w-0 rounded-xl border border-border bg-background/50 px-1 sm:px-2 py-2">
          <p className="text-[9px] sm:text-[10px] uppercase tracking-wide sm:tracking-wider text-muted-foreground">
            Your wager
          </p>

          <p className="font-display text-xs sm:text-sm font-bold tabular-nums truncate">
            {hasBet
              ? KSH(activeBet ?? queuedBet ?? 0)
              : "—"}
          </p>
        </div>

        <div className="min-w-0 rounded-xl border border-border bg-background/50 px-1 sm:px-2 py-2">
          <p className="text-[9px] sm:text-[10px] uppercase tracking-wide sm:tracking-wider text-muted-foreground">
            Potential
          </p>

          <p className="font-display text-xs sm:text-sm font-bold tabular-nums text-primary truncate">
            {activeBet != null && phase === "flying"
              ? KSH(potential)
              : "—"}
          </p>
        </div>
      </div>

      <AnimatePresence>
        {cashedOutAt != null && lastWin != null && (
          <motion.p
            initial={{ y: 10, opacity: 0, scale: 0.95 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="flex items-center justify-center gap-1 rounded-xl border border-success/50 bg-success/10 px-1 sm:px-2 py-2 font-display text-[9px] sm:text-xs font-bold text-success"
          >
            <TrendingUp className="size-4 shrink-0" />
            YOU WON {KSH(lastWin)} @ {cashedOutAt.toFixed(2)}x
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

export function BetPanel({ game }: { game: CrashGame }) {
  const {
    phase,
    multiplier,
    balance: gameBalance,

    bet1Amount,
    setBet1Amount,
    activeBet1,
    queuedBet1,
    cashedOutAt1,
    lastWin1,
    placeBet1,
    cancelBet1,
    cashOut1,

    bet2Amount,
    setBet2Amount,
    activeBet2,
    queuedBet2,
    cashedOutAt2,
    lastWin2,
    placeBet2,
    cancelBet2,
    cashOut2,
  } = game;

  // Independently load the demo wallet balance.
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [walletLoaded, setWalletLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const loadWalletBalance = async () => {
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;
        if (!user) throw new Error("User is not authenticated.");

        const { data, error } = await supabase
          .from("crash_demo_wallets")
          .select("balance")
          .eq("user_id", user.id)
          .single();

        if (error) throw error;

        if (!cancelled) {
          const value = Number(data.balance);

          if (Number.isFinite(value)) {
            setWalletBalance(value);
          }
        }
      } catch (error) {
        console.error("Could not fetch demo wallet balance:", error);
      } finally {
        if (!cancelled) setWalletLoaded(true);
      }
    };

    void loadWalletBalance();

    return () => {
      cancelled = true;
    };
  }, []);

  // Once the game hook has loaded, its live balance takes priority.
  // This preserves local deductions, cancellations and cashouts.
  const balance = walletLoaded
    ? gameBalance
    : walletBalance ?? gameBalance;

  return (
    <div className="glass-card min-w-0 p-3 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <p className="font-display text-xs uppercase tracking-[0.2em] text-muted-foreground">
          Betting Controls
        </p>

        <p className="flex items-center gap-1 text-xs sm:text-sm font-semibold text-muted-foreground">
          <Wallet className="size-4" />
          {KSH(balance)}
        </p>
      </div>

      <div className="grid min-w-0 grid-cols-2 gap-2 sm:gap-4">
        <BetSlot
          title="Bet 1"
          betAmount={bet1Amount}
          setBetAmount={setBet1Amount}
          activeBet={activeBet1}
          queuedBet={queuedBet1}
          cashedOutAt={cashedOutAt1}
          lastWin={lastWin1}
          multiplier={multiplier}
          balance={balance}
          phase={phase}
          placeBet={placeBet1}
          cancelBet={cancelBet1}
          cashOut={cashOut1}
        />

        <BetSlot
          title="Bet 2"
          betAmount={bet2Amount}
          setBetAmount={setBet2Amount}
          activeBet={activeBet2}
          queuedBet={queuedBet2}
          cashedOutAt={cashedOutAt2}
          lastWin={lastWin2}
          multiplier={multiplier}
          balance={balance}
          phase={phase}
          placeBet={placeBet2}
          cancelBet={cancelBet2}
          cashOut={cashOut2}
        />
      </div>
    </div>
  );
}
