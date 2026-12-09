
import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import type { Phase } from "@/lib/shabikia";

/** Smaller Ushindi aircraft artwork. */
function Jet({ crashed }: { crashed: boolean }) {
  return (
    <img
      src="/ushindi-plane.png"
      alt="Ushindi aircraft"
      draggable={false}
      data-crashed={crashed}
      className="h-auto w-[65px] drop-shadow-[0_8px_14px_rgba(225,29,42,0.5)] sm:w-[90px]"
    />
  );
}

/** Rapidly changing final multiplier digit. */
function RapidDigit({ multiplier }: { multiplier: number }) {
  const actualDigit = Math.floor(multiplier * 100) % 10;
  const [digit, setDigit] = useState(actualDigit);

  useEffect(() => {
    setDigit(actualDigit);
  }, [actualDigit]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setDigit((previous) => (previous + 1) % 10);
    }, 45);

    return () => window.clearInterval(interval);
  }, []);

  return (
    <span className="inline-block w-[0.58em] text-center tabular-nums">
      {digit}
    </span>
  );
}

export function FlightAnimation({
  phase,
  multiplier,
  countdown,
  crashPoint,
}: {
  phase: Phase;
  multiplier: number;
  countdown: number;
  crashPoint: number;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const curveRef = useRef<HTMLCanvasElement>(null);
  const planeRef = useRef<HTMLDivElement>(null);

  const stars = useMemo(
    () =>
      Array.from({ length: 34 }, (_, i) => ({
        id: i,
        left: (i * 37) % 100,
        top: (i * 53) % 100,
        size: (i % 3) + 1,
        delay: (i % 7) * 0.4,
      })),
    [],
  );

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = curveRef.current;
    const plane = planeRef.current;

    if (!stage || !canvas || !plane) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;

    const resizeCanvas = () => {
      const rect = stage.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;

      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);

      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFlight = () => {
      const w = stage.clientWidth;
      const h = stage.clientHeight;

      if (!w || !h) return;

      const t = performance.now() / 1000;

      // Flight travels from 1.00x to the far-right edge at 2.50x.
      const travelProgress = Math.min(
        Math.max((multiplier - 1) / 1.5, 0),
        1,
      );

      const horizontalProgress = Math.pow(travelProgress, 0.38);
      const verticalProgress = Math.pow(travelProgress, 0.25);

      const x0 = 0.04 * w;
      const y0 = 0.92 * h;

      // Reach the right edge by 2.50x, then stay there.
      const tipx = x0 + horizontalProgress * 0.92 * w;

      // Smooth diagonal climb during the initial flight.
      const baseY =
        y0 - verticalProgress * 0.80 * h;

      // Cruising starts only after the aircraft reaches the right edge.
      const movementStrength = Math.min(
        Math.max((multiplier - 2.5) / 0.35, 0),
        1,
      );

      // Gradually move the cruising centre slightly lower,
      // giving the aircraft room to climb and descend.
      const cruiseCenterY =
        baseY + movementStrength * h * 0.16;

      // No vertical oscillation before 2.50x.
      // After reaching the right edge, the aircraft starts cruising.
      const cruiseAmplitude = h * 0.23 * movementStrength;

      const cruiseWave =
        Math.sin(t * 1.35) * cruiseAmplitude;

      const tipy = Math.max(
        h * 0.045,
        Math.min(h * 0.88, cruiseCenterY + cruiseWave),
      );

      // Smooth cubic flight path.
      const c1x = x0 + (tipx - x0) * 0.35;
      const c1y = y0 - (y0 - tipy) * 0.12;

      const c2x = x0 + (tipx - x0) * 0.72;
      const c2y = tipy + (y0 - tipy) * 0.30;

      ctx.clearRect(0, 0, w, h);

      // Filled flight area.
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tipx, tipy);
      ctx.lineTo(tipx, y0);
      ctx.closePath();

      const fillGradient = ctx.createLinearGradient(
        0,
        y0,
        0,
        tipy,
      );

      fillGradient.addColorStop(
        0,
        "rgba(225,29,42,0.02)",
      );

      fillGradient.addColorStop(
        0.6,
        "rgba(225,29,42,0.12)",
      );

      fillGradient.addColorStop(
        1,
        "rgba(225,29,42,0.30)",
      );

      ctx.fillStyle = fillGradient;
      ctx.fill();

      // Smooth glowing flight line.
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tipx, tipy);

      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#f04452";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.shadowColor = "rgba(225,29,42,0.65)";
      ctx.shadowBlur = 11;

      ctx.stroke();
      ctx.shadowBlur = 0;

      // Calculate aircraft direction.
      const angle =
        Math.atan2(tipy - c2y, tipx - c2x) *
        (180 / Math.PI);

      const planeWidth = plane.offsetWidth;
      const planeHeight = plane.offsetHeight;

      plane.style.left =
        `${tipx - planeWidth * 0.70}px`;

      plane.style.bottom =
        `${h - tipy - planeHeight * 0.42}px`;

      // Tilt only during the up-and-down cruising stage.
      const cruisingTilt =
        Math.cos(t * 1.35) * 5 * movementStrength;

      const rotation = Math.max(
        -32,
        Math.min(8, angle + cruisingTilt),
      );

      plane.style.transform = `rotate(${rotation}deg)`;
    };

    resizeCanvas();

    const resizeObserver = new ResizeObserver(() => {
      resizeCanvas();
      drawFlight();
    });

    resizeObserver.observe(stage);

    if (phase === "flying") {
      plane.style.opacity = "1";

      const animate = () => {
        drawFlight();
        raf = requestAnimationFrame(animate);
      };

      animate();
    } else {
      cancelAnimationFrame(raf);

      if (phase === "crashed") {
        plane.style.opacity = "0";
      } else {
        plane.style.opacity = "1";
        drawFlight();
      }
    }

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
    };
  }, [phase, multiplier]);

  const multiplierText = multiplier.toFixed(2);
  const multiplierPrefix = multiplierText.slice(0, -1);

  return (
    <div
      id="game"
      ref={stageRef}
      className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-border bg-[#111318] sm:aspect-[16/9]"
    >
      {/* Static Aviator-style radial sunburst from bottom-left */}
      <div
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background: `
            repeating-conic-gradient(
              from 0deg at 0% 100%,
              rgba(255,255,255,0.035) 0deg 8deg,
              rgba(0,0,0,0.22) 8deg 16deg,
              rgba(255,255,255,0.015) 16deg 24deg,
              rgba(0,0,0,0.12) 24deg 32deg
            )
          `,
        }}
      />

      {/* Subtle blue atmospheric glow */}
      <div
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            "radial-gradient(ellipse at 48% 12%, rgba(0,115,170,0.28), transparent 48%)",
        }}
      />

      {/* Dark edge shading */}
      <div
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          background:
            "linear-gradient(135deg, transparent 25%, rgba(0,0,0,0.20) 100%)",
        }}
      />

      {/* Background stars */}
      {stars.map((s) => (
        <motion.span
          key={s.id}
          className="absolute z-[1] rounded-full bg-foreground/60"
          style={{
            left: `${s.left}%`,
            top: `${s.top}%`,
            width: s.size,
            height: s.size,
          }}
          animate={{
            opacity: [0.15, 0.8, 0.15],
          }}
          transition={{
            duration: 3 + s.delay,
            repeat: Infinity,
            delay: s.delay,
          }}
        />
      ))}

      {/* Spinning Aviator-style radial sunburst from bottom-left */}
      <motion.div
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background: `
            repeating-conic-gradient(
              from 0deg at 0% 100%,
              rgba(255,255,255,0.035) 0deg 8deg,
              rgba(0,0,0,0.22) 8deg 16deg,
              rgba(255,255,255,0.015) 16deg 24deg,
              rgba(0,0,0,0.12) 24deg 32deg
            )
          `,
        }}
        animate={{
          rotate: 360,
        }}
        transition={{
          duration: 60,
          repeat: Infinity,
          ease: "linear",
        }}
      />

      {/* Flight curve */}
      <canvas
        ref={curveRef}
        className="pointer-events-none absolute inset-0 z-[3] size-full"
      />

      {/* Aircraft */}
      <div
        ref={planeRef}
        className="pointer-events-none absolute z-[4]"
        style={{
          left: "4%",
          bottom: "8%",
          opacity: phase === "crashed" ? 0 : 1,
        }}
      >
        <Jet crashed={phase === "crashed"} />
      </div>

      {/* Game status and multiplier */}
      <div className="pointer-events-none absolute inset-0 z-[5] grid place-items-center text-center">
        {phase === "starting" && (
          <motion.div
            key="start"
            initial={{
              scale: 0.95,
              opacity: 0,
            }}
            animate={{
              scale: 1,
              opacity: 1,
            }}
            className="flex w-[85%] max-w-[380px] flex-col items-center rounded-2xl border border-white/10 bg-black/70 p-3 shadow-2xl backdrop-blur-md sm:p-4"
          >
            {/* Flight preparation image */}
            <motion.img
              src="/assets/shabikia_flight.png"
              alt="Aircraft preparing for takeoff"
              draggable={false}
              initial={{
                opacity: 0.5,
                scale: 0.97,
              }}
              animate={{
                opacity: 1,
                scale: 1,
              }}
              transition={{
                duration: 0.8,
                ease: "easeOut",
              }}
              className="h-[105px] w-full rounded-xl object-cover sm:h-[145px]"
            />

            {/* Loading status */}
            <div className="mt-3 w-full text-center">
              <p className="font-display text-xs font-bold uppercase tracking-[0.3em] text-white sm:text-sm">
                Preparing for takeoff
              </p>

              <p className="mt-1 text-xs text-white/60">
                Getting your flight ready...
              </p>

              {/* Animated loading bar */}
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <motion.div
                  className="h-full rounded-full bg-primary"
                  initial={{
                    width: "5%",
                  }}
                  animate={{
                    width: ["5%", "75%", "95%"],
                  }}
                  transition={{
                    duration: 3.5,
                    repeat: Infinity,
                    ease: "easeInOut",
                  }}
                />
              </div>

              {/* Countdown */}
              <motion.p
                key={countdown}
                initial={{
                  opacity: 0,
                  y: 5,
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                }}
                className="mt-3 font-display text-sm font-bold tabular-nums text-primary"
              >
                {countdown === 0
                  ? "TAKEOFF!"
                  : `Taking off in ${countdown}...`}
              </motion.p>
            </div>
          </motion.div>
        )}

        {phase === "flying" && (
          <div>
            <p className="font-display text-xs uppercase tracking-[0.35em] text-success">
              Flying
            </p>

            <div className="flex items-center justify-center font-display text-6xl font-black tabular-nums text-foreground text-glow sm:text-8xl">
              <span>{multiplierPrefix}</span>
              <RapidDigit multiplier={multiplier} />
              <span>x</span>
            </div>
          </div>
        )}

        {phase === "crashed" && (
          <motion.div
            initial={{
              scale: 1.3,
              opacity: 0,
            }}
            animate={{
              scale: 1,
              opacity: 1,
            }}
          >
            <p className="font-display text-3xl font-black uppercase tracking-widest text-destructive sm:text-5xl">
              Flight Crashed
            </p>

            <p className="mt-1 font-display text-5xl font-black tabular-nums text-primary text-glow sm:text-7xl">
              {crashPoint.toFixed(2)}x
            </p>
          </motion.div>
        )}
      </div>
    </div>
  );
}
