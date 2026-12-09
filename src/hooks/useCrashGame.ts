
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  drawCrashPoint,
  maskedPhone,
  randomName,
  roundId,
  type BetRecord,
  type FeedEvent,
  type Phase,
  type RoundResult,
} from "@/lib/shabikia";

const START_BALANCE = 0;
const COUNTDOWN_MS = 4000;
const CRASH_HOLD_MS = 1200;

let uid = 0;
const nextId = () => `e${++uid}`;

type BetSlot = {
  activeBet: number | null;
  queuedBet: number | null;
  cashedOutAt: number | null;
  lastWin: number | null;
};

type BetsState = {
  slot1: BetSlot;
  slot2: BetSlot;
};

type CancelledBet = {
  id: string;
  slot: "slot1" | "slot2";
  amount: number;
  cancelledAt: number;
};

type SavedGame = {
  balance: number;
  bets: BetsState;
  phase: Phase;
  multiplier: number;
  countdown: number;
  roundNumber: number;
  crashPoint: number;
  crashPointRound?: number | null;
  phaseStartedAt: number | null;
  phaseEndsAt: number | null;
  bet1Amount: number;
  bet2Amount: number;
  history: BetRecord[];
  results: RoundResult[];
  cancelledBets: CancelledBet[];
  pendingWalletSync: boolean;
};

const emptySlot = (): BetSlot => ({
  activeBet: null,
  queuedBet: null,
  cashedOutAt: null,
  lastWin: null,
});

const emptyBets = (): BetsState => ({
  slot1: emptySlot(),
  slot2: emptySlot(),
});

const isValidBets = (value: any): value is BetsState =>
  value &&
  value.slot1 &&
  value.slot2 &&
  typeof value.slot1 === "object" &&
  typeof value.slot2 === "object";

export function useCrashGame() {
  const [phase, setPhase] = useState<Phase>("starting");
  const [multiplier, setMultiplier] = useState(1);
  const [countdown, setCountdown] = useState(3);
  const [roundNumber, setRoundNumber] = useState(48291);
  const [crashPoint, setCrashPoint] = useState(2);

  // Wait for the authenticated wallet and local game state to load.
  const [hydrated, setHydrated] = useState(false);
  const [balance, setBalance] = useState(0);

  const [bet1Amount, setBet1Amount] = useState(100);
  const [bet2Amount, setBet2Amount] = useState(100);

  const [bets, setBets] = useState<BetsState>(emptyBets());
  const [history, setHistory] = useState<BetRecord[]>([]);
  const [results, setResults] = useState<RoundResult[]>([]);
  const [cancelledBets, setCancelledBets] = useState<CancelledBet[]>([]);

  const [feed, setFeed] = useState<FeedEvent[]>([]);
  const [players, setPlayers] = useState(1284);
  const [potBets, setPotBets] = useState(184500);

  // Persisted timing allows the same round to continue after refresh.
  const [phaseStartedAt, setPhaseStartedAt] = useState<number | null>(null);
  const [phaseEndsAt, setPhaseEndsAt] = useState<number | null>(null);

  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const betsRef = useRef(bets);
  betsRef.current = bets;

  const balanceRef = useRef(balance);
  balanceRef.current = balance;

  const roundRef = useRef(roundNumber);
  roundRef.current = roundNumber;

  const phaseStartedAtRef = useRef(phaseStartedAt);
  phaseStartedAtRef.current = phaseStartedAt;

  const phaseEndsAtRef = useRef(phaseEndsAt);
  phaseEndsAtRef.current = phaseEndsAt;

  // Prevent bets for the current round after its countdown deadline.
  const betsLockedRef = useRef(false);
  const crashPointRoundRef = useRef<number | null>(null);

  const userIdRef = useRef<string | null>(null);
  const storageKeyRef = useRef<string | null>(null);
  const restoredRef = useRef(false);
  const pendingWalletSyncRef = useRef(false);

  // Serialize wallet writes so an older balance cannot overwrite a newer one.
  const walletWriteRef = useRef<Promise<void>>(Promise.resolve());

  const updateBets = useCallback(
    (updater: (current: BetsState) => BetsState) => {
      const next = updater(betsRef.current);
      betsRef.current = next;
      setBets(next);
    },
    []
  );

  const changeBalance = useCallback((next: number) => {
    balanceRef.current = next;
    setBalance(next);
  }, []);

  /* -------------------------------------------------------
     AUTHENTICATED WALLET AND LOCAL GAME RESTORATION
  ------------------------------------------------------- */

  useEffect(() => {
    let cancelled = false;

    const loadGame = async () => {
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;
        if (!user) {
          throw new Error("You must be signed in to play.");
        }

        if (cancelled) return;

        userIdRef.current = user.id;
        storageKeyRef.current = `crash-game:${user.id}`;

        // Fetch the actual wallet balance from Supabase.
        let { data: wallet, error: walletError } = await supabase
          .from("crash_demo_wallets")
          .select("balance")
          .eq("user_id", user.id)
          .maybeSingle();

        if (walletError) throw walletError;

        // Create the wallet only if this user does not have one.
        if (!wallet) {
          const { data: createdWallet, error: createError } =
            await supabase
              .from("crash_demo_wallets")
              .insert({ user_id: user.id })
              .select("balance")
              .single();

          if (createError) throw createError;
          wallet = createdWallet;
        }

        if (cancelled) return;

        const databaseBalance = Number(wallet.balance);

        if (!Number.isFinite(databaseBalance)) {
          throw new Error("Invalid wallet balance returned by database.");
        }

        const savedText = window.localStorage.getItem(
          storageKeyRef.current
        );

        if (savedText) {
          try {
            const saved = JSON.parse(savedText) as SavedGame;

            if (isValidBets(saved.bets)) {
              restoredRef.current = true;

              // Supabase is always the source of truth for wallet balance.
              // LocalStorage is still used to restore the rest of the game state.
              changeBalance(databaseBalance);

              setBets(saved.bets);
              betsRef.current = saved.bets;

              setPhase(saved.phase ?? "starting");
              setMultiplier(saved.multiplier ?? 1);
              setCountdown(saved.countdown ?? 3);
              setRoundNumber(saved.roundNumber ?? 48291);
              setCrashPoint(saved.crashPoint ?? 2);
              crashPointRoundRef.current = saved.crashPointRound ?? null;

              setPhaseStartedAt(saved.phaseStartedAt ?? null);
              phaseStartedAtRef.current = saved.phaseStartedAt ?? null;

              setPhaseEndsAt(saved.phaseEndsAt ?? null);
              phaseEndsAtRef.current = saved.phaseEndsAt ?? null;

              setBet1Amount(saved.bet1Amount ?? 100);
              setBet2Amount(saved.bet2Amount ?? 100);

              setHistory(saved.history ?? []);
              setResults(saved.results ?? []);
              setCancelledBets(saved.cancelledBets ?? []);

              // Do not restore or write a wallet balance from LocalStorage.
              // The balance loaded above from Supabase remains authoritative.
              pendingWalletSyncRef.current = false;
            } else {
              changeBalance(databaseBalance);
            }
          } catch (restoreError) {
            console.error("Could not restore saved crash game:", restoreError);
            changeBalance(databaseBalance);
          }
        } else {
          changeBalance(databaseBalance);
        }
      } catch (error) {
        console.error("Could not load crash game:", error);
      } finally {
        if (!cancelled) setHydrated(true);
      }
    };

    void loadGame();

    return () => {
      cancelled = true;
    };
  }, [changeBalance]);

  /* -------------------------------------------------------
     LOCAL STORAGE PERSISTENCE
  ------------------------------------------------------- */

  useEffect(() => {
    if (!hydrated || !storageKeyRef.current) return;

    const saved: SavedGame = {
      balance,
      bets,
      phase,
      multiplier,
      countdown,
      roundNumber,
      crashPoint,
      crashPointRound: crashPointRoundRef.current,
      phaseStartedAt,
      phaseEndsAt,
      bet1Amount,
      bet2Amount,
      history,
      results,
      cancelledBets,
      pendingWalletSync: pendingWalletSyncRef.current,
    };

    try {
      window.localStorage.setItem(
        storageKeyRef.current,
        JSON.stringify(saved)
      );
    } catch (error) {
      console.error("Could not save crash game locally:", error);
    }
  }, [
    hydrated,
    balance,
    bets,
    phase,
    multiplier,
    countdown,
    roundNumber,
    crashPoint,
    phaseStartedAt,
    phaseEndsAt,
    bet1Amount,
    bet2Amount,
    history,
    results,
    cancelledBets,
  ]);

  /* -------------------------------------------------------
     SAVE FINAL WALLET BALANCE TO SUPABASE
  ------------------------------------------------------- */

  const persistFinalBalance = useCallback((finalBalance: number) => {
    const userId = userIdRef.current;
    if (!userId) return;

    pendingWalletSyncRef.current = true;

    // Immediately save a retry marker locally.
    const key = storageKeyRef.current;

    if (key) {
      try {
        const previous = window.localStorage.getItem(key);
        const saved = previous ? JSON.parse(previous) : {};

        window.localStorage.setItem(
          key,
          JSON.stringify({
            ...saved,
            balance: finalBalance,
            pendingWalletSync: true,
          })
        );
      } catch (error) {
        console.error("Could not save pending wallet update:", error);
      }
    }

    walletWriteRef.current = walletWriteRef.current
      .then(async () => {
        const { error } = await supabase
          .from("crash_demo_wallets")
          .update({
            balance: finalBalance,
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", userId);

        if (error) throw error;

        pendingWalletSyncRef.current = false;
      })
      .catch((error) => {
        console.error("Could not save final wallet balance:", error);
        // The local pendingWalletSync flag remains true.
      });
  }, []);

  /* -------------------------------------------------------
     SETTLE ACTIVE BETS WHEN THE PLANE CRASHES
  ------------------------------------------------------- */

  const settleLoss = useCallback(() => {
    const current = betsRef.current;
    const losses: BetRecord[] = [];

    (["slot1", "slot2"] as const).forEach((slot) => {
      const bet = current[slot];

      if (bet.activeBet != null) {
        losses.push({
          id: nextId(),
          round: roundId(roundRef.current),
          amount: bet.activeBet,
          cashOut: null,
          won: null,
        });
      }
    });

    if (losses.length > 0) {
      setHistory((h) => [...losses, ...h]);

      // Stakes were already deducted when the bets were placed.
      // Commit the resulting balance after the loss settlement.
      persistFinalBalance(balanceRef.current);
    }

    updateBets((current) => ({
      ...current,
      slot1: {
        ...current.slot1,
        activeBet: null,
      },
      slot2: {
        ...current.slot2,
        activeBet: null,
      },
    }));
  }, [persistFinalBalance, updateBets]);

  /* -------------------------------------------------------
     MAIN GAME LOOP - RESTORES THE CURRENT ROUND
  ------------------------------------------------------- */

  useEffect(() => {
    if (!hydrated) return;

    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let tick: ReturnType<typeof setInterval> | undefined;
    let disposed = false;

    const finishRound = (point: number) => {
      if (disposed || phaseRef.current === "crashed") return;

      setMultiplier(point);
      setPhase("crashed");

      const holdUntil = Date.now() + CRASH_HOLD_MS;
      setPhaseEndsAt(holdUntil);
      phaseEndsAtRef.current = holdUntil;

      settleLoss();

      setResults((r) =>
        [
          {
            id: roundId(roundRef.current),
            multiplier: point,
            players: 900 + Math.floor(Math.random() * 900),
            bets: 80000 + Math.floor(Math.random() * 260000),
          },
          ...r,
        ].slice(0, 14)
      );

      timer = setTimeout(() => {
        if (disposed) return;

        setRoundNumber((n) => n + 1);
        void startCountdown();
      }, CRASH_HOLD_MS);
    };

    const fly = (point: number, originalStartTime?: number) => {
      if (disposed) return;

      const startedAt = originalStartTime ?? Date.now();

      setPhase("flying");
      setPhaseStartedAt(startedAt);
      phaseStartedAtRef.current = startedAt;
      setPhaseEndsAt(null);
      phaseEndsAtRef.current = null;

      const step = () => {
        if (disposed) return;

        const elapsed = (Date.now() - startedAt) / 1000;

        const m =
          Math.floor((1 + (elapsed / 15) * 1.11 + Number.EPSILON) * 100) / 100;

        if (m >= point) {
          finishRound(point);
          return;
        }

        setMultiplier(m);
        raf = requestAnimationFrame(step);
      };

      step();
    };

    const scheduleFlight = (deadline: number) => {
      const updateCountdown = () => {
        const remaining = Math.max(0, deadline - Date.now());
        setCountdown(Math.ceil(remaining / 1000));
      };

      updateCountdown();

      tick = setInterval(updateCountdown, 200);

      const remaining = Math.max(0, deadline - Date.now());

      timer = setTimeout(async () => {
        if (disposed) return;

        if (tick) clearInterval(tick);

        setCountdown(0);

        // Lock current-round betting before reading the final bet state.
        betsLockedRef.current = true;

        // Promote queued bets and capture the final accepted bets.
        const currentBets = betsRef.current;
        const finalBets: BetsState = {
          slot1: {
            ...currentBets.slot1,
            activeBet:
              currentBets.slot1.queuedBet ?? currentBets.slot1.activeBet,
            queuedBet: null,
          },
          slot2: {
            ...currentBets.slot2,
            activeBet:
              currentBets.slot2.queuedBet ?? currentBets.slot2.activeBet,
            queuedBet: null,
          },
        };

        betsRef.current = finalBets;
        setBets(finalBets);

        // Persist the final bets and current balance synchronously before
        // drawCrashPoint reads the game state from localStorage.
        const storageKey = storageKeyRef.current;

        if (storageKey) {
          try {
            const previousText = window.localStorage.getItem(storageKey);
            const previous = previousText ? JSON.parse(previousText) : {};

            window.localStorage.setItem(
              storageKey,
              JSON.stringify({
                ...previous,
                balance: balanceRef.current,
                bets: finalBets,
                phase: "starting",
                countdown: 0,
                roundNumber: roundRef.current,
              })
            );
          } catch (error) {
            console.error("Could not save final bets before crashpoint generation:", error);
          }
        }

        // If this round's crashpoint was already generated and saved,
        // reuse it rather than generating a different one after a refresh.
        if (crashPointRoundRef.current === roundRef.current) {
          fly(crashPoint);
          return;
        }

        let point: number;

        try {
          point = await drawCrashPoint();
        } catch (error) {
          console.error("Unable to load crash point:", error);

          if (!disposed) {
            timer = setTimeout(() => {
              void scheduleFlight(Date.now());
            }, 3000);
          }

          return;
        }

        if (disposed) return;

        setCrashPoint(point);
        crashPointRoundRef.current = roundRef.current;

        // Persist the generated crashpoint against this round before flight.
        if (storageKey) {
          try {
            const previousText = window.localStorage.getItem(storageKey);
            const previous = previousText ? JSON.parse(previousText) : {};

            window.localStorage.setItem(
              storageKey,
              JSON.stringify({
                ...previous,
                balance: balanceRef.current,
                bets: finalBets,
                phase: "starting",
                countdown: 0,
                roundNumber: roundRef.current,
                crashPoint: point,
                crashPointRound: roundRef.current,
              })
            );
          } catch (error) {
            console.error("Could not save generated crashpoint:", error);
          }
        }

        setPlayers(900 + Math.floor(Math.random() * 900));
        setPotBets(80000 + Math.floor(Math.random() * 260000));

        fly(point);
      }, remaining);
    };

    const startCountdown = async () => {
      if (disposed) return;

      betsLockedRef.current = false;
      crashPointRoundRef.current = null;

      setPhase("starting");
      setMultiplier(1);
      setCountdown(3);
      setPhaseStartedAt(null);
      phaseStartedAtRef.current = null;

      updateBets((current) => ({
        slot1: {
          ...current.slot1,
          cashedOutAt: null,
          lastWin: null,
        },
        slot2: {
          ...current.slot2,
          cashedOutAt: null,
          lastWin: null,
        },
      }));

      const deadline = Date.now() + COUNTDOWN_MS;

      setPhaseEndsAt(deadline);
      phaseEndsAtRef.current = deadline;

      scheduleFlight(deadline);
    };

    // Restore whichever stage the browser was in before refresh.
    if (restoredRef.current) {
      restoredRef.current = false;

      if (phaseRef.current === "flying") {
        fly(
          crashPoint,
          phaseStartedAtRef.current ?? Date.now()
        );
      } else if (phaseRef.current === "crashed") {
        const remaining = Math.max(
          0,
          (phaseEndsAtRef.current ?? Date.now()) - Date.now()
        );

        timer = setTimeout(() => {
          if (!disposed) {
            setRoundNumber((n) => n + 1);
            void startCountdown();
          }
        }, remaining);
      } else if (phaseRef.current === "starting" && phaseEndsAtRef.current) {
        scheduleFlight(phaseEndsAtRef.current);
      } else {
        void startCountdown();
      }
    } else {
      void startCountdown();
    }

    return () => {
      disposed = true;

      cancelAnimationFrame(raf);

      if (timer) clearTimeout(timer);
      if (tick) clearInterval(tick);
    };
  }, [hydrated, settleLoss, updateBets]);

  /* -------------------------------------------------------
     SIMULATED LIVE PLAYER FEED
  ------------------------------------------------------- */

  useEffect(() => {
    const id = setInterval(() => {
      const amount =
        [10, 50, 100, 200, 500, 1000][
          Math.floor(Math.random() * 6)
        ] ?? 100;

      const roll = Math.random();

      const mult =
        Math.round((1.05 + Math.random() * 4) * 100) / 100;

      const event: FeedEvent =
        roll < 0.3
          ? {
              id: nextId(),
              name: randomName(),
              phone: maskedPhone(),
              status: "betting",
              amount,
            }
          : roll < 0.5
            ? {
                id: nextId(),
                name: randomName(),
                phone: maskedPhone(),
                status: "flying",
                amount,
                multiplier: mult,
              }
            : roll < 0.85
              ? {
                  id: nextId(),
                  name: randomName(),
                  phone: maskedPhone(),
                  status: "won",
                  amount,
                  multiplier: mult,
                  payout: Math.round(amount * mult * 100) / 100,
                }
              : {
                  id: nextId(),
                  name: randomName(),
                  phone: maskedPhone(),
                  status: "lost",
                  amount,
                };

      setFeed((f) => [event, ...f].slice(0, 9));
    }, 1600);

    return () => clearInterval(id);
  }, []);

  /* -------------------------------------------------------
     PLACE BET
  ------------------------------------------------------- */

  const placeBetForSlot = useCallback(
    (slot: "slot1" | "slot2", amount: number) => {
      const current = betsRef.current[slot];

      if (!hydrated || amount < 10 || amount > balanceRef.current) return;

      if (
        phaseRef.current === "starting" &&
        (betsLockedRef.current ||
          (phaseEndsAtRef.current != null &&
            Date.now() >= phaseEndsAtRef.current))
      ) {
        return;
      }

      if (current.activeBet != null || current.queuedBet != null) return;

      // Deduct locally. The wallet is committed after settlement.
      changeBalance(balanceRef.current - amount);

      const bet: BetSlot = {
        activeBet: phaseRef.current === "flying" ? null : amount,
        queuedBet: phaseRef.current === "flying" ? amount : null,
        cashedOutAt: null,
        lastWin: null,
      };

      updateBets((current) => ({
        ...current,
        [slot]: bet,
      }));
    },
    [hydrated, changeBalance, updateBets]
  );

  const placeBet1 = useCallback(() => {
    placeBetForSlot("slot1", bet1Amount);
  }, [placeBetForSlot, bet1Amount]);

  const placeBet2 = useCallback(() => {
    placeBetForSlot("slot2", bet2Amount);
  }, [placeBetForSlot, bet2Amount]);

  /* -------------------------------------------------------
     CANCEL BET
  ------------------------------------------------------- */

  const cancelBetForSlot = useCallback(
    (slot: "slot1" | "slot2") => {
      const current = betsRef.current[slot];
      const amount = current.activeBet ?? current.queuedBet;

      if (
        phaseRef.current === "starting" &&
        (betsLockedRef.current ||
          (phaseEndsAtRef.current != null &&
            Date.now() >= phaseEndsAtRef.current))
      ) {
        return;
      }

      if (amount == null) return;

      // Active bets cannot be cancelled during flight.
      if (current.activeBet != null && phaseRef.current === "flying") {
        return;
      }

      setCancelledBets((items) => [
        {
          id: nextId(),
          slot,
          amount,
          cancelledAt: Date.now(),
        },
        ...items,
      ]);

      updateBets((current) => ({
        ...current,
        [slot]: emptySlot(),
      }));

      changeBalance(balanceRef.current + amount);
    },
    [changeBalance, updateBets]
  );

  const cancelBet1 = useCallback(() => {
    cancelBetForSlot("slot1");
  }, [cancelBetForSlot]);

  const cancelBet2 = useCallback(() => {
    cancelBetForSlot("slot2");
  }, [cancelBetForSlot]);

  /* -------------------------------------------------------
     CASH OUT
  ------------------------------------------------------- */

  const cashOutForSlot = useCallback(
    (slot: "slot1" | "slot2") => {
      const current = betsRef.current[slot];

      if (
        phaseRef.current !== "flying" ||
        current.activeBet == null ||
        current.cashedOutAt != null
      ) {
        return;
      }

      const amount = current.activeBet;
      const cashoutMultiplier = multiplier;

      const payout =
        Math.round(amount * cashoutMultiplier * 100) / 100;

      const nextBalance = balanceRef.current + payout;

      updateBets((current) => ({
        ...current,
        [slot]: {
          ...current[slot],
          activeBet: null,
          cashedOutAt: cashoutMultiplier,
          lastWin: payout,
        },
      }));

      changeBalance(nextBalance);

      setHistory((h) => [
        {
          id: nextId(),
          round: roundId(roundRef.current),
          amount,
          cashOut: cashoutMultiplier,
          won: payout,
        },
        ...h,
      ]);

      // Save the final wallet balance after this cashout.
      persistFinalBalance(nextBalance);
    },
    [multiplier, changeBalance, persistFinalBalance, updateBets]
  );

  const cashOut1 = useCallback(() => {
    cashOutForSlot("slot1");
  }, [cashOutForSlot]);

  const cashOut2 = useCallback(() => {
    cashOutForSlot("slot2");
  }, [cashOutForSlot]);

  /* -------------------------------------------------------
     RESET DEMO
     Does not reset wallet or outstanding bets.
  ------------------------------------------------------- */

  const resetDemo = useCallback(() => {
    setHistory([]);
    setResults([]);
    setBet1Amount(100);
    setBet2Amount(100);
  }, []);

  // Slot 1 values
  const activeBet1 = bets.slot1.activeBet;
  const queuedBet1 = bets.slot1.queuedBet;
  const cashedOutAt1 = bets.slot1.cashedOutAt;
  const lastWin1 = bets.slot1.lastWin;

  // Slot 2 values
  const activeBet2 = bets.slot2.activeBet;
  const queuedBet2 = bets.slot2.queuedBet;
  const cashedOutAt2 = bets.slot2.cashedOutAt;
  const lastWin2 = bets.slot2.lastWin;

  return {
    phase,
    multiplier,
    countdown,
    crashPoint,
    roundNumber,
    balance,

    bet1Amount,
    setBet1Amount,
    bet2Amount,
    setBet2Amount,

    activeBet1,
    queuedBet1,
    cashedOutAt1,
    lastWin1,
    placeBet1,
    cancelBet1,
    cashOut1,

    activeBet2,
    queuedBet2,
    cashedOutAt2,
    lastWin2,
    placeBet2,
    cancelBet2,
    cashOut2,

    history,
    results,
    feed,
    players,
    potBets,

    resetDemo,

    // Legacy aliases
    betAmount: bet1Amount,
    setBetAmount: setBet1Amount,
    activeBet: activeBet1,
    queuedBet: queuedBet1,
    cashedOutAt: cashedOutAt1,
    lastWin: lastWin1,
    placeBet: placeBet1,
    cancelBet: cancelBet1,
    cashOut: cashOut1,
  };
}

export type CrashGame = ReturnType<typeof useCrashGame>;
