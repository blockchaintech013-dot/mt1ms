
export const KSH = (n: number) =>
  "KSh " +
  n.toLocaleString("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export const KSH0 = (n: number) =>
  "KSh " + Math.round(n).toLocaleString("en-KE");

export type Phase = "starting" | "flying" | "crashed";

export type RoundResult = {
  id: string;
  multiplier: number;
  players: number;
  bets: number;
};

export type BetRecord = {
  id: string;
  round: string;
  amount: number;
  cashOut: number | null;
  won: number | null;
};

export type FeedEvent = {
  id: string;
  name: string;
  phone: string;
  status: "betting" | "flying" | "won" | "lost";
  amount: number;
  multiplier?: number;
  payout?: number;
};

const FIRST = [
  "Brian",
  "Kevin",
  "Sarah",
  "Daniel",
  "Mercy",
  "John",
  "Achieng",
  "Peter",
  "Faith",
  "Otieno",
  "Njeri",
  "Wanjiku",
  "Collins",
  "Amina",
  "Dennis",
  "Grace",
  "Jeff",
  "Wekesa",
  "Isaac",
  "Alvin",
  "Allan",
  "Brenda",
  "Mary",
  "Ashley",
];

const LAST = "MKTWSJANOPBLCDEG".split("");

export const randomName = () =>
  `${FIRST[Math.floor(Math.random() * FIRST.length)]} ${LAST[Math.floor(Math.random() * LAST.length)]}.`;

export const maskedPhone = () => {
  const a = Math.floor(Math.random() * 90 + 10);
  const b = Math.floor(Math.random() * 90 + 10);
  return `07${a}****${b}`;
};

/* -------------------------------------------------------
   SCENARIO 1: LOCAL LOSS-BIASED CRASHPOINT GENERATION
------------------------------------------------------- */

const DEMO_BALANCE_LIMIT = 1000;

/**
 * Loss-biased distribution when bets are present:
 *
 * 75% = 1.00x - 1.20x
 * 18% = 1.21x - 1.50x
 *  6% = 1.51x - 2.00x
 *  1% = 2.01x - 3.00x
 *
 * Maximum multiplier remains restricted by the
 * player's balance and total stake.
 */
const generateBiasedCrashPoint = (
  maximum = 3.0
): number => {
  const roll = Math.random();

  let min: number;
  let max: number;

  if (roll < 0.75) {
    min = 1.0;
    max = 1.2;
  } else if (roll < 0.93) {
    min = 1.21;
    max = 1.5;
  } else if (roll < 0.99) {
    min = 1.51;
    max = 2.0;
  } else {
    min = 2.01;
    max = 3.0;
  }

  max = Math.min(max, maximum);
  min = Math.min(min, max);

  const result = min + Math.random() * (max - min);

  return Math.round(result * 100) / 100;
};

/**
 * SCENARIO 2: NORMAL RANDOM DISTRIBUTION
 * Used when NO bets are present.
 *
 * 30% = 1.00x - 1.50x
 * 30% = 1.51x - 3.00x
 * 32% = 3.10x - 6.00x
 *  8% = 6.10x - 20.00x
 */
const generateRandomCrashPoint = (): number => {
  const roll = Math.random();

  let min: number;
  let max: number;

  if (roll < 0.30) {
    min = 1.00;
    max = 1.50;
  } else if (roll < 0.60) {
    min = 1.51;
    max = 3.00;
  } else if (roll < 0.92) {
    min = 3.10;
    max = 6.00;
  } else {
    min = 6.10;
    max = 20.00;
  }

  const result = min + Math.random() * (max - min);

  return Math.round(result * 100) / 100;
};

/**
 * Generates a crashpoint using the authenticated user's
 * existing localStorage game data.
 *
 * IMPORTANT:
 * Call this function ONLY after betting has been locked
 * for the current round, immediately before flying starts.
 *
 * Do not generate a crashpoint when the countdown begins.
 * Do not regenerate it during an active round.
 */
export const drawCrashPoint = async (): Promise<number> => {
  try {
    if (typeof window === "undefined") {
      return generateRandomCrashPoint();
    }

    // Retrieve the authenticated user's ID from the
    // locally available Supabase session.
    const sessionText = window.localStorage.getItem(
      Object.keys(window.localStorage).find(
        (key) => key.includes("auth-token")
      ) ?? ""
    );

    if (!sessionText) {
      return generateRandomCrashPoint();
    }

    const sessionData = JSON.parse(sessionText);

    const userId =
      sessionData.user?.id ??
      sessionData.currentSession?.user?.id;

    if (!userId) {
      return generateRandomCrashPoint();
    }

    const storageKey = `crash-game:${userId}`;

    const savedText = window.localStorage.getItem(storageKey);

    if (!savedText) {
      return generateRandomCrashPoint();
    }

    const saved = JSON.parse(savedText);

    const balance = Number(saved.balance);

    const slot1 = saved.bets?.slot1;
    const slot2 = saved.bets?.slot2;

    if (!slot1 || !slot2) {
      return generateRandomCrashPoint();
    }

    // Include active and queued bets from both slots.
    const totalBet =
      Math.max(0, Number(slot1.activeBet) || 0) +
      Math.max(0, Number(slot1.queuedBet) || 0) +
      Math.max(0, Number(slot2.activeBet) || 0) +
      Math.max(0, Number(slot2.queuedBet) || 0);

    // No bets: use Scenario 2 normal distribution.
    if (totalBet <= 0) {
      return generateRandomCrashPoint();
    }

    // Invalid balance: fail safely.
    if (!Number.isFinite(balance) || balance < 0) {
      return 1.0;
    }

    /**
     * The stake has already been deducted from balance.
     *
     * Projected final balance:
     *
     * balance + (totalBet * multiplier)
     *
     * Keep projected balance below KSh 1,000.
     */
    const maximumSafeMultiplier =
      (DEMO_BALANCE_LIMIT - balance) / totalBet;

    // Keep a small safety margin below the limit.
    const maximumCrashPoint =
      Math.floor((maximumSafeMultiplier - 0.01) * 100) / 100;

    // Even a 1.00x payout would reach/exceed the limit.
    if (maximumCrashPoint <= 1.0) {
      return 1.0;
    }

    // Keep the existing weighted algorithm when bets exist.
    return generateBiasedCrashPoint(maximumCrashPoint);

  } catch (error) {
    console.error(
      "Local crashpoint generation failed:",
      error
    );

    return 1.0;
  }
};

/* -------------------------------------------------------
   ROUND HELPERS
------------------------------------------------------- */

export const roundId = (n: number) => `SHB-${n}`;

export const multiplierTone = (m: number) =>
  m < 1.2
    ? "low"
    : m < 1.8
      ? "mid"
      : m < 3
        ? "high"
        : "epic";
