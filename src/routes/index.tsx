
import { createFileRoute } from "@tanstack/react-router";
import { Navbar } from "@/components/shabikia/Navbar";
import { Plane, PlayCircle, TrendingUp, Eye } from "lucide-react";

const TITLE = "Shabikia Crash — Flight Simulator";
const DESC =
  "Discover Shabikia Crash, an interactive flight-multiplier simulation experience.";

export const Route = createFileRoute("/")({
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
  component: Index,
});

function Index() {
  return (
    <div className="min-h-screen overflow-x-hidden bg-background">
      <Navbar />

      <main>
        {/* HERO */}
        <section className="relative isolate overflow-hidden">
          <div className="absolute inset-0 -z-20">
            <img
              src="/assets/shabikia-crash-hero.png"
              alt="Original red aircraft flying through a blue sky"
              className="h-full w-full object-cover object-center"
            />
          </div>

          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/90 via-black/65 to-black/10" />

          <div className="mx-auto flex min-h-[540px] max-w-7xl items-center px-5 py-16 sm:min-h-[620px] sm:px-8 lg:min-h-[680px]">
            <div className="max-w-2xl">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-red-500/40 bg-black/40 px-4 py-2 text-xs font-bold uppercase tracking-widest text-red-400">
                <Plane size={15} />
                Introducing Shabikia
              </div>

              <h1 className="font-display text-5xl font-black uppercase leading-[0.95] tracking-tight text-white sm:text-7xl lg:text-8xl">
                SHABIKIA
                <span className="mt-2 block text-red-500">
                  CRASH
                </span>
              </h1>

              <p className="mt-6 text-xl font-semibold text-white sm:text-2xl">
                The flight starts here.
              </p>

              <p className="mt-4 max-w-xl text-sm leading-7 text-white/80 sm:text-base">
                Discover a fast-paced aviation-themed experience.
                Follow the aircraft, observe the rising multiplier,
                and learn how the flight simulation works.
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <a
                  href="#how-it-works"
                  className="inline-flex items-center gap-3 rounded-xl bg-red-600 px-7 py-4 font-bold text-white shadow-lg shadow-red-900/40 transition hover:bg-red-700"
                >
                  Explore Shabikia
                  <Plane size={19} />
                </a>
              </div>

              <p className="mt-5 text-xs text-white/60">
                Interactive simulation · No real-money wagering
              </p>
            </div>
          </div>
        </section>

        {/* INTRODUCTION */}
        <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <span className="text-xs font-bold uppercase tracking-[0.25em] text-red-500">
              Welcome aboard
            </span>

            <h2 className="mt-3 font-display text-3xl font-black uppercase sm:text-4xl">
              Welcome to{" "}
              <span className="text-red-500">Shabikia Crash</span>
            </h2>

            <p className="mt-5 text-sm leading-7 text-muted-foreground sm:text-base">
              Shabikia Crash brings aviation-inspired visuals and
              multiplier-based gameplay concepts together in a
              simulated environment. Explore the interface and
              understand how each flight round progresses.
            </p>
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section
          id="how-it-works"
          className="border-y border-border bg-card/50 px-5 py-16 sm:px-8"
        >
          <div className="mx-auto max-w-7xl">
            <div className="mb-10 text-center">
              <span className="text-xs font-bold uppercase tracking-[0.25em] text-red-500">
                Getting started
              </span>

              <h2 className="mt-3 font-display text-3xl font-black uppercase sm:text-4xl">
                How It <span className="text-red-500">Works</span>
              </h2>

              <p className="mt-3 text-sm text-muted-foreground">
                Understand the flight simulation in four simple steps.
              </p>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              <Step
                number="01"
                icon={<Eye size={27} />}
                title="Observe"
                description="Watch the aircraft prepare for takeoff and begin its flight."
              />

              <Step
                number="02"
                icon={<Plane size={27} />}
                title="Follow the Flight"
                description="Observe how the flight multiplier changes as the aircraft moves."
              />

              <Step
                number="03"
                icon={<TrendingUp size={27} />}
                title="Understand the Multiplier"
                description="Learn how the displayed multiplier changes throughout a simulated round."
              />

              <Step
                number="04"
                icon={<PlayCircle size={27} />}
                title="Explore Again"
                description="Review another simulated round and compare how different flights progress."
              />
            </div>
          </div>
        </section>

        {/* FOOTER */}
        <footer className="px-5 py-8 text-center">
          <h3 className="font-display text-lg font-black uppercase">
            Shabikia <span className="text-red-500">Crash</span>
          </h3>

          <p className="mt-2 text-xs text-muted-foreground">
            An aviation-themed simulation experience.
          </p>

          <p className="mt-4 text-[11px] text-muted-foreground">
            © {new Date().getFullYear()} Shabikia. All rights reserved.
          </p>
        </footer>
      </main>
    </div>
  );
}

function Step({
  number,
  icon,
  title,
  description,
}: {
  number: string;
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-2xl border border-border bg-background p-6 transition hover:border-red-500/50">
      <div className="flex items-center justify-between">
        <span className="font-display text-sm font-black text-red-500">
          {number}
        </span>

        <div className="rounded-xl bg-red-500/10 p-3 text-red-500">
          {icon}
        </div>
      </div>

      <h3 className="mt-6 font-display text-lg font-bold">
        {title}
      </h3>

      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        {description}
      </p>
    </div>
  );
}
