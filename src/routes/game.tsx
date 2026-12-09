
import { useEffect, useState } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/lib/supabase";

import { Navbar } from "@/components/shabikia/Navbar";
import { FlightAnimation } from "@/components/shabikia/FlightAnimation";
import { BetPanel } from "@/components/shabikia/BetPanel";
import { LivePlayers } from "@/components/shabikia/LivePlayers";
import { RecentResults } from "@/components/shabikia/RecentResults";
import { RoundStatistics } from "@/components/shabikia/RoundStatistics";
import { BetHistory } from "@/components/shabikia/BetHistory";

import { useCrashGame } from "@/hooks/useCrashGame";
import { KSH } from "@/lib/shabikia";

const TITLE = "Shabikia Bet — Shabikia Crash Game";

const DESC =
  "Play Shabikia Crash. Watch the multiplier rise, place bets, cash out before the flight ends and follow live game statistics.";

export const Route = createFileRoute("/game")({
  beforeLoad: async () => {
    // Supabase browser sessions are stored in localStorage.
    // Do not attempt this check during server-side rendering.
    if (typeof window === "undefined") return;

    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();

    if (error || !session) {
      throw redirect({
        to: "/",
      });
    }
  },

  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),

  component: GamePage,
});

function GamePage() {
  const game = useCrashGame();

  const [username, setUsername] = useState("Loading...");

  // Fetch the authenticated player's username from profiles.
  useEffect(() => {
    let cancelled = false;

    const loadUsername = async () => {
      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError) throw sessionError;

        if (!session?.user) {
          if (!cancelled) setUsername("Player");
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("username")
          .eq("id", session.user.id)
          .maybeSingle();

        if (profileError) throw profileError;

        if (!cancelled) {
          setUsername(
            profile?.username?.trim() ||
              session.user.user_metadata?.username ||
              "Player"
          );
        }
      } catch (error) {
        console.error("Could not load player username:", error);

        if (!cancelled) {
          setUsername("Player");
        }
      }
    };

    void loadUsername();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-screen min-w-0 w-full overflow-x-clip">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl min-w-0 space-y-4 px-4 py-5">

        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">

          {/* Main Game Column */}
          <div className="min-w-0 space-y-4">

            {/* Game Simulation */}
            <section className="glass-card min-w-0 overflow-hidden p-4 sm:p-5">

              <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 sm:flex sm:items-center sm:justify-between">

                <div className="min-w-0">
                  <h1 className="truncate font-display text-xl font-black uppercase tracking-wide sm:text-2xl">
                    Shabikia{" "}
                    <span className="text-primary text-glow">
                      Crash
                    </span>
                  </h1>

                  <p className="truncate text-xs text-muted-foreground">
                    Cash out before the flight ends
                  </p>
                </div>

              </header>

              <div className="mt-4 min-w-0 w-full overflow-hidden">
                <FlightAnimation
                  phase={game.phase}
                  multiplier={game.multiplier}
                  countdown={game.countdown}
                  crashPoint={game.crashPoint}
                />
              </div>

            </section>

            {/* Betting Panel */}
            <div className="min-w-0 w-full">
              <BetPanel game={game} />
            </div>

            {/* Player and Game Information */}
            <section className="glass-card grid min-w-0 grid-cols-2 gap-3 p-4 sm:grid-cols-4">

              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Player
                </p>

                <p className="truncate font-display text-sm font-bold">
                  {username}
                </p>
              </div>

              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Balance
                </p>

                <p className="truncate font-display text-sm font-bold tabular-nums text-success">
                  {KSH(game.balance)}
                </p>
              </div>

              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Current bet
                </p>

                <p className="truncate font-display text-sm font-bold tabular-nums">
                  {game.activeBet ?? game.queuedBet
                    ? KSH((game.activeBet ?? game.queuedBet) as number)
                    : "—"}
                </p>
              </div>

              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Status
                </p>

                <p className="truncate font-display text-sm font-bold uppercase text-primary">
                  {game.phase}
                </p>
              </div>

            </section>

            {/* Betting History */}
            <div className="min-w-0 w-full">
              <BetHistory history={game.history} />
            </div>

          </div>

          {/* Live Information Column */}
          <div className="min-w-0 w-full space-y-4">

            {/* Live Players and Feed */}
            <div className="min-w-0 w-full overflow-hidden">
              <LivePlayers
                feed={game.feed}
                players={game.players}
              />
            </div>

            {/* Recent Round Results */}
            <div className="min-w-0 w-full overflow-hidden">
              <RecentResults results={game.results} />
            </div>

            {/* Round Statistics */}
            <div className="min-w-0 w-full overflow-hidden">
              <RoundStatistics
                results={game.results}
                players={game.players}
                potBets={game.potBets}
                roundNumber={game.roundNumber}
                phase={game.phase}
              />
            </div>

          </div>

        </div>

        {/* Footer */}
        <footer className="py-6 text-center text-[11px] text-muted-foreground">
          SHABIKIA BET · Aviator affiliated betting operator·
          18+ Bet responsibly.
        </footer>

      </main>
    </div>
  );
}
