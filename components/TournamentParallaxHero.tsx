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

interface TournamentParallaxHeroProps {
  secondaryImage?: string;
}

const EMBERS = [
  { left: "12%", top: "28%", size: 3, speed: -110, driftX: 18, opacity: 0.7 },
  { left: "24%", top: "64%", size: 2, speed: -165, driftX: -14, opacity: 0.55 },
  { left: "38%", top: "18%", size: 2.5, speed: -95, driftX: 12, opacity: 0.6 },
  { left: "51%", top: "74%", size: 3, speed: -190, driftX: -18, opacity: 0.5 },
  { left: "67%", top: "22%", size: 2, speed: -130, driftX: 20, opacity: 0.65 },
  { left: "78%", top: "58%", size: 3, speed: -155, driftX: -16, opacity: 0.55 },
  { left: "86%", top: "36%", size: 2, speed: -120, driftX: 10, opacity: 0.6 },
  { left: "19%", top: "48%", size: 2, speed: -140, driftX: 22, opacity: 0.45 },
] as const;

export default function TournamentParallaxHero({
  secondaryImage = "/images/vr-vennegjeng.jpg",
}: TournamentParallaxHeroProps) {
  const prefersReduced = useReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);

  // Single coordinated scroll timeline (0 -> 1) across the entire 310vh pinned sequence
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"],
  });

  // Scene 1: Cinematic scroll zoom anchored to soldier's visor focal point (--focal-x / --focal-y)
  const bgScale = useTransform(scrollYProgress, [0, 0.62], [1.04, 1.98]);
  const bgY = useTransform(scrollYProgress, [0, 0.62], [0, 36]);

  const soldierScale = useTransform(scrollYProgress, [0, 0.62], [1.0, 2.15]);
  const soldierY = useTransform(scrollYProgress, [0, 0.62], [0, -14]);

  // Subtle dark dimming so mid-sequence typography ("4 VS 4") reads sharply
  // Note: wrap opacity via useMotionTemplate to bypass motion v12's ScrollTimeline
  // offset bug (which binds plain numeric opacity to the full document height).
  const scene1DimOpacityVal = useTransform(
    scrollYProgress,
    [0, 0.24, 0.46, 0.65],
    [0.14, 0.24, 0.62, 0.72]
  );
  const scene1DimOpacity = useMotionTemplate`${scene1DimOpacityVal}`;

  // Circular hollow smoke rings (true RGBA PNGs — no mix-blend-screen artifact on iOS Safari)
  const backSmokeScale = useTransform(scrollYProgress, [0, 0.65], [1.04, 1.55]);
  const backSmokeRotate = useTransform(scrollYProgress, [0, 0.65], [0, 16]);
  const backSmokeOpacityVal = useTransform(
    scrollYProgress,
    [0, 0.4, 0.68],
    [0.62, 0.36, 0.12]
  );
  const backSmokeOpacity = useMotionTemplate`${backSmokeOpacityVal}`;

  const frontSmokeScale = useTransform(scrollYProgress, [0, 0.7], [1.1, 1.65]);
  const frontSmokeRotate = useTransform(scrollYProgress, [0, 0.7], [0, -20]);
  const frontSmokeOpacityVal = useTransform(
    scrollYProgress,
    [0, 0.45, 0.72],
    [0.42, 0.26, 0.08]
  );
  const frontSmokeOpacity = useMotionTemplate`${frontSmokeOpacityVal}`;

  // Floating embers parallax
  const emberOffsetSlow = useTransform(scrollYProgress, [0, 1], [0, -130]);
  const emberOffsetFast = useTransform(scrollYProgress, [0, 1], [0, -240]);
  const emberOpacityVal = useTransform(
    scrollYProgress,
    [0, 0.15, 0.85, 1],
    [0.85, 1, 0.7, 0.25]
  );
  const emberOpacity = useMotionTemplate`${emberOpacityVal}`;

  // Scene 2: Expanding circular clip-path mask revealing the real VR arena photo from the visor focal point
  const circleRadius = useTransform(scrollYProgress, [0, 0.48, 0.78], [0, 0, 148]);
  const scene2ClipPath = useMotionTemplate`circle(${circleRadius}% at var(--focal-x) var(--focal-y))`;
  const scene2ImgScale = useTransform(scrollYProgress, [0.5, 0.98], [1.32, 1.0]);

  // Headline 1: "TURNERINGER" — progressive right-to-left outline -> solid fill, then zoom-out exit
  const fillInsetPct = useTransform(scrollYProgress, [0, 0.28], [72, 0]);
  const turneringerFillClip = useMotionTemplate`inset(0% 0% 0% ${fillInsetPct}%)`;
  const turneringerScale = useTransform(
    scrollYProgress,
    [0, 0.24, 0.5],
    [1, 1.02, 2.6]
  );
  const turneringerY = useTransform(
    scrollYProgress,
    [0, 0.24, 0.5],
    [0, -12, -320]
  );
  const turneringerOpacityVal = useTransform(
    scrollYProgress,
    [0, 0.28, 0.48],
    [1, 1, 0]
  );
  const turneringerOpacity = useMotionTemplate`${turneringerOpacityVal}`;

  // Headline 2: "4 VS 4" — dynamic letter-spacing contraction 0.45em -> 0.04em + overlapping entrance/exit
  const vsOpacityVal = useTransform(
    scrollYProgress,
    [0.26, 0.44, 0.62, 0.78],
    [0, 1, 1, 0]
  );
  const vsOpacity = useMotionTemplate`${vsOpacityVal}`;
  const vsLetterSpacingEm = useTransform(
    scrollYProgress,
    [0.26, 0.56],
    [0.45, 0.04]
  );
  const vsLetterSpacing = useMotionTemplate`${vsLetterSpacingEm}em`;
  const vsScale = useTransform(
    scrollYProgress,
    [0.26, 0.46, 0.62, 0.78],
    [0.94, 1, 1, 1.32]
  );
  const vsY = useTransform(
    scrollYProgress,
    [0.26, 0.46, 0.62, 0.78],
    [18, 0, 0, -90]
  );

  // Headline 3: "SAMLE LAGET DITT" — overlapping entrance as Scene 2 fills the frame
  const samleOpacityVal = useTransform(scrollYProgress, [0.66, 0.88], [0, 1]);
  const samleOpacity = useMotionTemplate`${samleOpacityVal}`;
  const samleY = useTransform(scrollYProgress, [0.66, 0.9], [96, 0]);
  const samleScale = useTransform(scrollYProgress, [0.66, 0.9], [0.92, 1]);
  const samleLetterSpacingEm = useTransform(
    scrollYProgress,
    [0.66, 0.9],
    [0.14, -0.02]
  );
  const samleLetterSpacing = useMotionTemplate`${samleLetterSpacingEm}em`;

  // Bottom brand label & scroll hint
  const brandY = useTransform(scrollYProgress, [0, 1], [0, -18]);
  const hintOpacityVal = useTransform(scrollYProgress, [0, 0.14], [1, 0]);
  const hintOpacity = useMotionTemplate`${hintOpacityVal}`;

  // Bottom scroll progress bar (0% -> 100%)
  const progressScaleX = useTransform(scrollYProgress, [0, 1], [0, 1]);

  if (prefersReduced) {
    return (
      <section className="relative w-full h-[78svh] min-h-[540px] overflow-hidden bg-[#08080A]">
        <img
          src="/images/tactical-hero-bg.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#08080A] via-[#08080A]/35 to-black/25"
        />
        <div className="absolute inset-x-0 bottom-0 flex justify-center items-end pointer-events-none">
          <img
            src="/images/tactical-hero-soldier.png"
            alt="Tactical Arena"
            className="w-[100vw] sm:w-[80vw] md:w-auto md:h-[74svh] md:max-h-[640px] max-w-none h-auto object-contain object-bottom drop-shadow-[0_22px_40px_rgba(0,0,0,0.7)]"
          />
        </div>
        <div className="relative z-10 h-full max-w-4xl mx-auto px-4 pb-10 flex flex-col justify-end items-center text-center">
          <span
            aria-hidden="true"
            className="block text-[clamp(2.5rem,11vw,8.5rem)] font-black tracking-[-0.035em] uppercase text-white leading-none mb-4 select-none whitespace-nowrap [text-shadow:0_8px_32px_rgba(0,0,0,0.5)]"
          >
            TURNERINGER
          </span>
          <h1 className="text-2xl sm:text-4xl md:text-5xl font-black tracking-[0.16em] uppercase text-[#c48fff]">
            <span className="sr-only">TURNERINGER – </span>
            TACTICAL ARENA
          </h1>
          <a
            href="#turneringer"
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-zinc-200 hover:text-white transition-colors"
          >
            <span>Se turneringer</span>
            <ChevronDown className="w-4 h-4" />
          </a>
        </div>
      </section>
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[310vh] bg-[#08080A] [--focal-x:62%] [--focal-y:58%] sm:[--focal-x:58%] sm:[--focal-y:46%] md:[--focal-x:58%] md:[--focal-y:32%]"
    >
      <section className="sticky top-0 h-[100svh] w-full overflow-hidden bg-[#08080A]">
        {/* Scene 1 Layer 1: Diagonal split background anchored to visor focal point */}
        <motion.div
          style={{
            scale: bgScale,
            y: bgY,
            transformOrigin: "var(--focal-x) var(--focal-y)",
          }}
          className="absolute -inset-y-8 inset-x-0 z-0 will-change-transform"
        >
          <img
            src="/images/tactical-hero-bg.jpg"
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/15 via-transparent to-black/35" />
        </motion.div>

        {/* Scene 1 Layer 2: Back circular hollow smoke ring (true RGBA alpha PNG) */}
        <div
          aria-hidden="true"
          className="absolute inset-0 z-[10] flex items-center justify-center pointer-events-none overflow-hidden"
        >
          <motion.div
            style={{
              scale: backSmokeScale,
              rotate: backSmokeRotate,
              opacity: backSmokeOpacity,
            }}
            className="w-[135vmin] h-[135vmin] sm:w-[115vmin] sm:h-[115vmin] max-w-none shrink-0 translate-y-[4%] will-change-transform"
          >
            <img
              src="/images/tactical-hero-smoke.png"
              alt=""
              className="w-full h-full object-contain"
            />
          </motion.div>
        </div>

        {/* Scene 1 Layer 3: Cutout soldier zooming into camera anchored to visor focal point */}
        <motion.div
          style={{
            scale: soldierScale,
            y: soldierY,
            transformOrigin: "var(--focal-x) var(--focal-y)",
          }}
          className="absolute inset-x-0 bottom-[104px] sm:bottom-0 z-[15] flex justify-center items-end pointer-events-none will-change-transform"
        >
          <img
            src="/images/tactical-hero-soldier.png"
            alt="Tactical Arena"
            className="w-[144vw] sm:w-[90vw] md:w-auto md:h-[90svh] md:max-h-[820px] max-w-none h-auto object-contain object-bottom drop-shadow-[0_24px_48px_rgba(0,0,0,0.75)]"
          />
        </motion.div>

        {/* Scene 1 Atmospheric front smoke ring */}
        <div
          aria-hidden="true"
          className="absolute inset-0 z-[20] flex items-center justify-center pointer-events-none overflow-hidden"
        >
          <motion.div
            style={{
              scale: frontSmokeScale,
              rotate: frontSmokeRotate,
              opacity: frontSmokeOpacity,
            }}
            className="w-[138vmin] h-[138vmin] sm:w-[118vmin] sm:h-[118vmin] max-w-none shrink-0 translate-y-[6%] will-change-transform"
          >
            <img
              src="/images/tactical-hero-smoke.png"
              alt=""
              className="w-full h-full object-contain scale-x-[-1]"
            />
          </motion.div>
        </div>

        {/* Contrast dimming layer for mid-sequence readability */}
        <motion.div
          aria-hidden="true"
          style={{ opacity: scene1DimOpacity }}
          className="absolute inset-0 z-[22] pointer-events-none bg-[#08080A]"
        />

        {/* Scene 2: Expanding circular clip-path mask revealing real VR arena photo */}
        <motion.div
          aria-hidden="true"
          style={{ clipPath: scene2ClipPath }}
          className="absolute inset-0 z-[25] overflow-hidden bg-[#08080A] pointer-events-none will-change-[clip-path]"
        >
          <motion.div
            style={{ scale: scene2ImgScale }}
            className="w-full h-full origin-center will-change-transform"
          >
            <img
              src={secondaryImage}
              alt=""
              className="w-full h-full object-cover object-center opacity-[0.64]"
            />
          </motion.div>
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_25%,rgba(8,8,10,0.55)_75%,rgba(8,8,10,0.92)_100%)]" />
          <div className="absolute inset-x-0 bottom-0 h-[40%] bg-gradient-to-t from-[#08080A] via-[#08080A]/55 to-transparent" />
        </motion.div>

        {/* Subtle bottom grounding gradient */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[34%] z-[28] pointer-events-none bg-gradient-to-t from-[#08080A] via-[#08080A]/65 via-38% to-transparent"
        />

        {/* Lightweight atmospheric embers with GPU parallax */}
        <motion.div
          aria-hidden="true"
          style={{ opacity: emberOpacity }}
          className="absolute inset-0 z-[30] pointer-events-none overflow-hidden"
        >
          {EMBERS.map((ember, idx) => (
            <motion.span
              key={idx}
              style={{
                left: ember.left,
                top: ember.top,
                width: ember.size,
                height: ember.size,
                opacity: ember.opacity,
                y: idx % 2 === 0 ? emberOffsetSlow : emberOffsetFast,
              }}
              className="absolute rounded-full bg-amber-300/90 shadow-[0_0_8px_rgba(252,211,77,0.75)] will-change-transform"
            />
          ))}
        </motion.div>

        {/* Headline 1: TURNERINGER (outline -> right-to-left solid fill -> zoom-out exit) */}
        <motion.div
          aria-hidden="true"
          style={{
            scale: turneringerScale,
            y: turneringerY,
            opacity: turneringerOpacity,
          }}
          className="absolute inset-0 z-[35] flex items-center justify-center pointer-events-none px-3 -translate-y-[4%] will-change-transform"
        >
          <div className="relative inline-grid place-items-center">
            <span className="col-start-1 row-start-1 block text-[clamp(2.8rem,11.2vw,10.2rem)] font-black tracking-[-0.035em] uppercase text-transparent [-webkit-text-stroke:1.25px_rgba(255,255,255,0.48)] leading-none select-none whitespace-nowrap">
              TURNERINGER
            </span>
            <motion.span
              style={{ clipPath: turneringerFillClip }}
              className="col-start-1 row-start-1 block text-[clamp(2.8rem,11.2vw,10.2rem)] font-black tracking-[-0.035em] uppercase text-white leading-none select-none whitespace-nowrap drop-shadow-[0_10px_34px_rgba(0,0,0,0.45)] will-change-[clip-path]"
            >
              TURNERINGER
            </motion.span>
          </div>
        </motion.div>

        {/* Headline 2: 4 VS 4 (dynamic letter-spacing contraction 0.45em -> 0.04em) */}
        <motion.div
          aria-hidden="true"
          style={{
            opacity: vsOpacity,
            scale: vsScale,
            y: vsY,
          }}
          className="absolute inset-0 z-[36] flex items-center justify-center pointer-events-none px-4 will-change-transform"
        >
          <motion.span
            style={{ letterSpacing: vsLetterSpacing }}
            className="block text-[clamp(2.5rem,10vw,10.5rem)] font-black uppercase text-white leading-none select-none whitespace-nowrap [text-shadow:0_12px_40px_rgba(0,0,0,0.65)] mr-[-0.04em]"
          >
            4 VS 4
          </motion.span>
        </motion.div>

        {/* Headline 3: SAMLE LAGET DITT (overlapping entrance into Scene 2) */}
        <motion.div
          aria-hidden="true"
          style={{
            opacity: samleOpacity,
            y: samleY,
            scale: samleScale,
          }}
          className="absolute inset-0 z-[37] flex items-center justify-center pointer-events-none px-4 will-change-transform"
        >
          <motion.span
            style={{ letterSpacing: samleLetterSpacing }}
            className="block text-[clamp(1.75rem,7.2vw,6.8rem)] font-black uppercase text-white leading-none select-none whitespace-nowrap [text-shadow:0_12px_42px_rgba(0,0,0,0.65)]"
          >
            SAMLE LAGET DITT
          </motion.span>
        </motion.div>

        {/* Brand anchor & scroll hint */}
        <motion.div
          style={{ y: brandY }}
          className="relative z-[45] h-full max-w-4xl mx-auto px-4 pb-8 sm:pb-12 flex flex-col justify-end items-center text-center will-change-transform"
        >
          <h1 className="text-2xl sm:text-4xl md:text-5xl font-black tracking-[0.16em] uppercase text-[#c48fff] drop-shadow-[0_4px_24px_rgba(0,0,0,0.7)]">
            <span className="sr-only">TURNERINGER – </span>
            TACTICAL ARENA
          </h1>

          <motion.a
            href="#turneringer"
            style={{ opacity: hintOpacity }}
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-zinc-200/90 hover:text-white transition-colors"
          >
            <span>Se turneringer</span>
            <ChevronDown className="w-4 h-4 motion-safe:animate-bounce" />
          </motion.a>
        </motion.div>

        {/* Horizontal scroll progress indicator (0% -> 100%) */}
        <div
          aria-hidden="true"
          className="absolute bottom-0 inset-x-0 h-[3px] z-[50] bg-white/[0.08] pointer-events-none"
        >
          <motion.div
            style={{ scaleX: progressScaleX }}
            className="h-full w-full origin-left bg-gradient-to-r from-[#9C39FF] via-[#c48fff] to-[#e4ccff] shadow-[0_0_12px_rgba(156,57,255,0.65)] will-change-transform"
          />
        </div>
      </section>
    </div>
  );
}
