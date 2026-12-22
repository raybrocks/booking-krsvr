"use client";

import React, { useRef } from "react";
import {
  motion,
  useMotionTemplate,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import { ChevronDown } from "lucide-react";

const GLITTER_PARTICLES = [
  { left: "10%", top: "24%", size: 3.5, speed: "slow", opacity: 0.85 },
  { left: "18%", top: "68%", size: 2.5, speed: "fast", opacity: 0.65 },
  { left: "26%", top: "40%", size: 2, speed: "mid", opacity: 0.7 },
  { left: "34%", top: "18%", size: 3, speed: "slow", opacity: 0.75 },
  { left: "41%", top: "76%", size: 3.5, speed: "fast", opacity: 0.6 },
  { left: "48%", top: "28%", size: 2.5, speed: "mid", opacity: 0.9 },
  { left: "55%", top: "62%", size: 4, speed: "slow", opacity: 0.8 },
  { left: "63%", top: "20%", size: 3, speed: "fast", opacity: 0.9 },
  { left: "69%", top: "48%", size: 2.5, speed: "mid", opacity: 0.75 },
  { left: "74%", top: "72%", size: 3, speed: "slow", opacity: 0.65 },
  { left: "81%", top: "30%", size: 3.5, speed: "fast", opacity: 0.8 },
  { left: "88%", top: "56%", size: 2.5, speed: "mid", opacity: 0.7 },
  { left: "14%", top: "52%", size: 2, speed: "fast", opacity: 0.55 },
  { left: "92%", top: "22%", size: 2, speed: "slow", opacity: 0.65 },
] as const;

export default function NyttarsLoungeHero() {
  const prefersReduced = useReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);

  // Single coordinated scroll timeline (0 -> 1) across the entire 310vh pinned sequence
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"],
  });

  // Scene 1: Cinematic scroll zoom anchored to the golden starburst focal point
  const bgScale = useTransform(scrollYProgress, [0, 0.64], [1.04, 2.08]);
  const bgY = useTransform(scrollYProgress, [0, 0.64], [0, 28]);

  // Subtle rotating golden halo around focal point
  const haloScale = useTransform(scrollYProgress, [0, 0.62], [0.95, 1.85]);
  const haloRotate = useTransform(scrollYProgress, [0, 0.62], [0, 32]);
  const haloOpacityVal = useTransform(
    scrollYProgress,
    [0, 0.35, 0.68],
    [0.55, 0.42, 0.08]
  );
  const haloOpacity = useMotionTemplate`${haloOpacityVal}`;

  // Contrast dimming for crisp mid-sequence headline legibility
  const dimOpacityVal = useTransform(
    scrollYProgress,
    [0, 0.24, 0.46, 0.65],
    [0.14, 0.24, 0.58, 0.68]
  );
  const dimOpacity = useMotionTemplate`${dimOpacityVal}`;

  // Multi-layer GPU parallax for gold glitter particles
  const glitterSlowY = useTransform(scrollYProgress, [0, 1], [0, -110]);
  const glitterMidY = useTransform(scrollYProgress, [0, 1], [0, -185]);
  const glitterFastY = useTransform(scrollYProgress, [0, 1], [0, -265]);
  const glitterOpacityVal = useTransform(
    scrollYProgress,
    [0, 0.12, 0.86, 1],
    [0.9, 1, 0.85, 0.35]
  );
  const glitterOpacity = useMotionTemplate`${glitterOpacityVal}`;

  // Scene 2: Expanding circular clip-path mask revealing real VR arena photo
  const circleRadius = useTransform(scrollYProgress, [0, 0.48, 0.78], [0, 0, 148]);
  const scene2ClipPath = useMotionTemplate`circle(${circleRadius}% at var(--focal-x) var(--focal-y))`;
  const scene2ImgScale = useTransform(scrollYProgress, [0.5, 0.98], [1.32, 1.0]);

  // Headline 1: "NYTTÅRSLOUNGE" — gold outline -> right-to-left solid fill -> zoom-out exit
  // Note: wrap all opacity values via useMotionTemplate to bypass motion v12 ScrollTimeline desync.
  const fillInsetPct = useTransform(scrollYProgress, [0, 0.28], [72, 0]);
  const fillClip = useMotionTemplate`inset(0% 0% 0% ${fillInsetPct}%)`;
  const h1Scale = useTransform(scrollYProgress, [0, 0.24, 0.5], [1, 1.02, 2.6]);
  const h1Y = useTransform(scrollYProgress, [0, 0.24, 0.5], [0, -10, -320]);
  const h1OpacityVal = useTransform(scrollYProgress, [0, 0.28, 0.48], [1, 1, 0]);
  const h1Opacity = useMotionTemplate`${h1OpacityVal}`;

  // Headline 2: "21:00 – 01:00" — dynamic letter-spacing contraction 0.40em -> 0.04em
  const h2OpacityVal = useTransform(
    scrollYProgress,
    [0.26, 0.44, 0.62, 0.78],
    [0, 1, 1, 0]
  );
  const h2Opacity = useMotionTemplate`${h2OpacityVal}`;
  const h2LetterSpacingEm = useTransform(
    scrollYProgress,
    [0.26, 0.56],
    [0.4, 0.04]
  );
  const h2LetterSpacing = useMotionTemplate`${h2LetterSpacingEm}em`;
  const h2Scale = useTransform(
    scrollYProgress,
    [0.26, 0.46, 0.62, 0.78],
    [0.94, 1, 1, 1.32]
  );
  const h2Y = useTransform(
    scrollYProgress,
    [0.26, 0.46, 0.62, 0.78],
    [18, 0, 0, -90]
  );

  // Headline 3: "HELE ARKADEN" — overlapping entrance into Scene 2
  const h3OpacityVal = useTransform(scrollYProgress, [0.66, 0.88], [0, 1]);
  const h3Opacity = useMotionTemplate`${h3OpacityVal}`;
  const h3Y = useTransform(scrollYProgress, [0.66, 0.9], [96, 0]);
  const h3Scale = useTransform(scrollYProgress, [0.66, 0.9], [0.92, 1]);
  const h3LetterSpacingEm = useTransform(
    scrollYProgress,
    [0.66, 0.9],
    [0.16, -0.02]
  );
  const h3LetterSpacing = useMotionTemplate`${h3LetterSpacingEm}em`;

  // Bottom brand label & scroll hint
  const brandY = useTransform(scrollYProgress, [0, 1], [0, -18]);
  const hintOpacityVal = useTransform(scrollYProgress, [0, 0.14], [1, 0]);
  const hintOpacity = useMotionTemplate`${hintOpacityVal}`;

  // Bottom scroll progress bar (gold gradient 0% -> 100%)
  const progressScaleX = useTransform(scrollYProgress, [0, 1], [0, 1]);

  if (prefersReduced) {
    return (
      <section className="relative w-full h-[78svh] min-h-[540px] overflow-hidden bg-[#08080A]">
        <img
          src="/images/nyttars-lounge-hero.jpg"
          alt="Nyttårslounge hos KRS VR Arena"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#08080A] via-[#08080A]/30 to-black/25"
        />
        <div className="relative z-10 h-full max-w-5xl mx-auto px-4 pb-10 flex flex-col justify-center items-center text-center">
          <span
            aria-hidden="true"
            className="block text-[clamp(2rem,9.2vw,7.4rem)] font-black tracking-[-0.03em] uppercase text-white leading-none mb-5 select-none whitespace-nowrap [text-shadow:0_8px_36px_rgba(0,0,0,0.65)]"
          >
            NYTTÅRSLOUNGE
          </span>
          <h1 className="text-xl sm:text-3xl md:text-4xl font-black tracking-[0.18em] uppercase text-[#F7D774] drop-shadow-[0_4px_24px_rgba(0,0,0,0.75)]">
            <span className="sr-only">NYTTÅRSLOUNGE – </span>
            NYTTÅRSAFTEN · 31. DESEMBER
          </h1>
          <a
            href="#reserver"
            className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-amber-100/90 hover:text-white transition-colors"
          >
            <span>Reserver kvelden</span>
            <ChevronDown className="w-4 h-4" />
          </a>
        </div>
      </section>
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[310vh] bg-[#08080A] [--focal-x:60%] [--focal-y:37%]"
    >
      <section className="sticky top-0 h-[100svh] w-full overflow-hidden bg-[#08080A]">
        {/* Scene 1 Layer 1: Luxury obsidian & gold starburst backdrop */}
        <motion.div
          style={{
            scale: bgScale,
            y: bgY,
            transformOrigin: "var(--focal-x) var(--focal-y)",
          }}
          className="absolute -inset-y-8 inset-x-0 z-0 will-change-transform"
        >
          <img
            src="/images/nyttars-lounge-hero.jpg"
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/45" />
        </motion.div>

        {/* Scene 1 Layer 2: Soft rotating golden aura ring centered on focal glow */}
        <div
          aria-hidden="true"
          className="absolute inset-0 z-[10] pointer-events-none overflow-hidden"
        >
          <motion.div
            style={{
              scale: haloScale,
              rotate: haloRotate,
              opacity: haloOpacity,
              left: "var(--focal-x)",
              top: "var(--focal-y)",
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 w-[90vmin] h-[90vmin] rounded-full border border-[#F7D774]/25 shadow-[0_0_120px_rgba(247,215,116,0.22),inset_0_0_90px_rgba(247,215,116,0.12)] will-change-transform"
          />
        </div>

        {/* Contrast dimming layer for mid-sequence readability */}
        <motion.div
          aria-hidden="true"
          style={{ opacity: dimOpacity }}
          className="absolute inset-0 z-[18] pointer-events-none bg-[#08080A]"
        />

        {/* Scene 2: Expanding circular clip-path mask revealing real VR arena photo */}
        <motion.div
          aria-hidden="true"
          style={{ clipPath: scene2ClipPath }}
          className="absolute inset-0 z-[24] overflow-hidden bg-[#08080A] pointer-events-none will-change-[clip-path]"
        >
          <motion.div
            style={{ scale: scene2ImgScale }}
            className="w-full h-full origin-center will-change-transform"
          >
            <img
              src="/images/vr-utdrikningslag-kristiansand.jpg"
              alt=""
              className="w-full h-full object-cover object-center opacity-[0.68]"
            />
          </motion.div>
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(247,215,116,0.08)_0%,rgba(8,8,10,0.48)_68%,rgba(8,8,10,0.92)_100%)]" />
          <div className="absolute inset-x-0 bottom-0 h-[42%] bg-gradient-to-t from-[#08080A] via-[#08080A]/60 to-transparent" />
        </motion.div>

        {/* Bottom grounding gradient */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[34%] z-[28] pointer-events-none bg-gradient-to-t from-[#08080A] via-[#08080A]/65 via-38% to-transparent"
        />

        {/* Multi-layer floating gold glitter particles */}
        <motion.div
          aria-hidden="true"
          style={{ opacity: glitterOpacity }}
          className="absolute inset-0 z-[30] pointer-events-none overflow-hidden"
        >
          {GLITTER_PARTICLES.map((p, idx) => (
            <motion.span
              key={idx}
              style={{
                left: p.left,
                top: p.top,
                width: p.size,
                height: p.size,
                opacity: p.opacity,
                y:
                  p.speed === "slow"
                    ? glitterSlowY
                    : p.speed === "mid"
                      ? glitterMidY
                      : glitterFastY,
              }}
              className="absolute rounded-full bg-[#F7D774] shadow-[0_0_10px_rgba(247,215,116,0.9),0_0_20px_rgba(184,134,11,0.55)] will-change-transform"
            />
          ))}
        </motion.div>

        {/* Headline 1: NYTTÅRSLOUNGE (gold outline -> right-to-left solid fill -> zoom-out exit) */}
        <motion.div
          aria-hidden="true"
          style={{
            scale: h1Scale,
            y: h1Y,
            opacity: h1Opacity,
          }}
          className="absolute inset-0 z-[35] flex items-center justify-center pointer-events-none px-3 -translate-y-[4%] will-change-transform"
        >
          <div className="relative inline-grid place-items-center">
            <span className="col-start-1 row-start-1 block text-[clamp(2.05rem,9.2vw,8.2rem)] font-black tracking-[-0.03em] uppercase text-transparent [-webkit-text-stroke:1.25px_rgba(247,215,116,0.62)] leading-none select-none whitespace-nowrap">
              NYTTÅRSLOUNGE
            </span>
            <motion.span
              style={{ clipPath: fillClip }}
              className="col-start-1 row-start-1 block text-[clamp(2.05rem,9.2vw,8.2rem)] font-black tracking-[-0.03em] uppercase bg-gradient-to-b from-[#FFF6D6] via-[#F7D774] to-[#C89B2D] bg-clip-text text-transparent leading-none select-none whitespace-nowrap will-change-[clip-path]"
            >
              NYTTÅRSLOUNGE
            </motion.span>
          </div>
        </motion.div>

        {/* Headline 2: 21:00 – 01:00 (dynamic letter-spacing contraction 0.40em -> 0.04em) */}
        <motion.div
          aria-hidden="true"
          style={{
            opacity: h2Opacity,
            scale: h2Scale,
            y: h2Y,
          }}
          className="absolute inset-0 z-[36] flex items-center justify-center pointer-events-none px-4 will-change-transform"
        >
          <motion.span
            style={{ letterSpacing: h2LetterSpacing }}
            className="block text-[clamp(1.75rem,7.5vw,7.4rem)] font-black uppercase text-white leading-none select-none whitespace-nowrap [text-shadow:0_12px_40px_rgba(0,0,0,0.75)] tabular-nums mr-[-0.04em]"
          >
            21:00 – 01:00
          </motion.span>
        </motion.div>

        {/* Headline 3: HELE ARKADEN (overlapping entrance into Scene 2) */}
        <motion.div
          aria-hidden="true"
          style={{
            opacity: h3Opacity,
            y: h3Y,
            scale: h3Scale,
          }}
          className="absolute inset-0 z-[37] flex items-center justify-center pointer-events-none px-4 will-change-transform"
        >
          <motion.span
            style={{ letterSpacing: h3LetterSpacing }}
            className="block text-[clamp(2rem,8.4vw,7.4rem)] font-black uppercase text-white leading-none select-none whitespace-nowrap [text-shadow:0_12px_42px_rgba(0,0,0,0.75)]"
          >
            HELE ARKADEN
          </motion.span>
        </motion.div>

        {/* Brand anchor & scroll hint */}
        <motion.div
          style={{ y: brandY }}
          className="relative z-[45] h-full max-w-5xl mx-auto px-4 pb-8 sm:pb-12 flex flex-col justify-end items-center text-center will-change-transform"
        >
          <h1 className="text-[15px] sm:text-3xl md:text-4xl font-black tracking-[0.12em] sm:tracking-[0.16em] uppercase text-[#F7D774] drop-shadow-[0_4px_24px_rgba(0,0,0,0.75)] whitespace-nowrap">
            <span className="sr-only">NYTTÅRSLOUNGE – </span>
            NYTTÅRSAFTEN · 31. DESEMBER
          </h1>

          <motion.a
            href="#reserver"
            style={{ opacity: hintOpacity }}
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-amber-100/90 hover:text-white transition-colors"
          >
            <span>Reserver kvelden</span>
            <ChevronDown className="w-4 h-4 motion-safe:animate-bounce" />
          </motion.a>
        </motion.div>

        {/* Horizontal scroll progress indicator (gold gradient 0% -> 100%) */}
        <div
          aria-hidden="true"
          className="absolute bottom-0 inset-x-0 h-[3px] z-[50] bg-white/[0.08] pointer-events-none"
        >
          <motion.div
            style={{ scaleX: progressScaleX }}
            className="h-full w-full origin-left bg-gradient-to-r from-[#B8860B] via-[#F7D774] to-[#FFF3C4] shadow-[0_0_12px_rgba(247,215,116,0.7)] will-change-transform"
          />
        </div>
      </section>
    </div>
  );
}
