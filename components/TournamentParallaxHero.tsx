"use client";

import React, { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { ChevronDown, Crosshair } from "lucide-react";

export default function TournamentParallaxHero() {
  const heroRef = useRef<HTMLElement>(null);
  const prefersReduced = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });

  // Layer 1: Background moves slower downward and scales subtly out
  const bgY = useTransform(scrollYProgress, [0, 1], ["0%", "18%"]);
  const bgScale = useTransform(scrollYProgress, [0, 1], [1.08, 1.0]);

  // Layer 3a: Back smoke drifts right and slightly down
  const backSmokeX = useTransform(scrollYProgress, [0, 1], ["-4%", "10%"]);
  const backSmokeY = useTransform(scrollYProgress, [0, 1], ["0%", "12%"]);
  const backSmokeScale = useTransform(scrollYProgress, [0, 1], [1.1, 1.24]);

  // Layer 4a/4b: "TURNERINGER" behind soldier (plus faint outline echo in front)
  const wordY = useTransform(scrollYProgress, [0, 1], ["0%", "-32%"]);
  const wordScale = useTransform(scrollYProgress, [0, 1], [1, 0.92]);
  const wordOpacity = useTransform(scrollYProgress, [0, 0.78], [1, 0.28]);

  // Layer 2: Soldier comes closer toward camera on scroll
  const soldierY = useTransform(scrollYProgress, [0, 1], ["0%", "-6%"]);
  const soldierScale = useTransform(scrollYProgress, [0, 1], [1.0, 1.16]);

  // Layer 3b: Front smoke drifts left and rises
  const frontSmokeX = useTransform(scrollYProgress, [0, 1], ["5%", "-9%"]);
  const frontSmokeY = useTransform(scrollYProgress, [0, 1], ["4%", "-14%"]);

  // Foreground title & scroll hint
  const titleY = useTransform(scrollYProgress, [0, 1], ["0%", "-18%"]);
  const hintOpacity = useTransform(scrollYProgress, [0, 0.22], [1, 0]);

  return (
    <section
      ref={heroRef}
      className="relative w-full h-[76svh] sm:h-[82svh] min-h-[480px] max-h-[820px] overflow-hidden bg-[#08080A]"
    >
      {/* Layer 1: Clean diagonal split background (soldier removed) */}
      <motion.div
        style={prefersReduced ? undefined : { y: bgY, scale: bgScale }}
        className="absolute inset-0 z-0 will-change-transform"
      >
        <img
          src="/images/tactical-hero-bg.jpg"
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-[#08080A]/50" />
      </motion.div>

      {/* Layer 3a: Atmospheric back smoke */}
      <motion.div
        aria-hidden="true"
        style={
          prefersReduced
            ? undefined
            : { x: backSmokeX, y: backSmokeY, scale: backSmokeScale }
        }
        className="absolute inset-0 z-10 pointer-events-none mix-blend-screen opacity-75 will-change-transform"
      >
        <img
          src="/images/tactical-hero-smoke.jpg"
          alt=""
          className="w-full h-full object-cover object-center"
        />
      </motion.div>

      {/* Layer 4a: Huge "TURNERINGER" behind soldier's helmet and shoulder */}
      <motion.div
        aria-hidden="true"
        style={
          prefersReduced
            ? undefined
            : { y: wordY, scale: wordScale, opacity: wordOpacity }
        }
        className="absolute inset-x-0 bottom-[260px] sm:bottom-[44%] md:bottom-[50%] z-20 flex justify-center px-2 pointer-events-none will-change-transform"
      >
        <span className="block text-[11.2vw] sm:text-[10.8vw] lg:text-[134px] font-bold tracking-[0.04em] uppercase text-white/95 leading-none select-none whitespace-nowrap [text-shadow:0_8px_32px_rgba(0,0,0,0.45)]">
          TURNERINGER
        </span>
      </motion.div>

      {/* Layer 2: Cutout soldier (comes forward on scroll) */}
      <motion.div
        style={prefersReduced ? undefined : { y: soldierY, scale: soldierScale }}
        className="absolute inset-x-0 bottom-[11%] sm:bottom-0 z-30 flex justify-center items-end pointer-events-none will-change-transform"
      >
        <img
          src="/images/tactical-hero-soldier.png"
          alt="Tactical Arena"
          className="w-[108vw] sm:w-[86vw] md:w-auto md:h-[82svh] md:max-h-[680px] max-w-none h-auto object-contain object-bottom drop-shadow-[0_22px_40px_rgba(0,0,0,0.7)]"
        />
      </motion.div>

      {/* Layer 4b: Subtle outline echo of "TURNERINGER" across the soldier */}
      <motion.div
        aria-hidden="true"
        style={
          prefersReduced
            ? undefined
            : { y: wordY, scale: wordScale, opacity: wordOpacity }
        }
        className="absolute inset-x-0 bottom-[260px] sm:bottom-[44%] md:bottom-[50%] z-[35] flex justify-center px-2 pointer-events-none will-change-transform"
      >
        <span className="block text-[11.2vw] sm:text-[10.8vw] lg:text-[134px] font-bold tracking-[0.04em] uppercase text-transparent [-webkit-text-stroke:1px_rgba(255,255,255,0.36)] leading-none select-none whitespace-nowrap">
          TURNERINGER
        </span>
      </motion.div>

      {/* Layer 3b: Foreground drifting smoke + seamless bottom blend */}
      <motion.div
        aria-hidden="true"
        style={prefersReduced ? undefined : { x: frontSmokeX, y: frontSmokeY }}
        className="absolute inset-x-0 bottom-0 h-[60%] z-40 pointer-events-none mix-blend-screen opacity-60 will-change-transform"
      >
        <img
          src="/images/tactical-hero-smoke.jpg"
          alt=""
          className="w-full h-full object-cover object-bottom scale-x-[-1]"
        />
      </motion.div>

      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-[36%] z-40 pointer-events-none bg-gradient-to-t from-[#08080A] via-[#08080A]/70 via-35% to-transparent"
      />

      {/* Layer 4c: Foreground title & scroll hint */}
      <motion.div
        style={prefersReduced ? undefined : { y: titleY }}
        className="relative z-50 h-full max-w-4xl mx-auto px-4 pb-6 sm:pb-9 flex flex-col justify-end items-center text-center will-change-transform"
      >
        <h1 className="inline-flex items-center gap-2 sm:gap-3 text-2xl sm:text-4xl md:text-5xl font-semibold tracking-[0.12em] uppercase text-[#c48fff] [text-shadow:0_2px_18px_rgba(0,0,0,0.95),0_1px_4px_rgba(0,0,0,1)]">
          <span className="sr-only">TURNERINGER – </span>
          <Crosshair
            className="w-5 h-5 sm:w-7 sm:h-7 text-[#c48fff] shrink-0"
            strokeWidth={1.85}
          />
          <span>TACTICAL ARENA</span>
        </h1>

        <motion.a
          href="#turneringer"
          style={prefersReduced ? undefined : { opacity: hintOpacity }}
          className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-zinc-300/90 hover:text-white transition-colors"
        >
          <span>Se turneringer</span>
          <ChevronDown className="w-4 h-4 motion-safe:animate-bounce" />
        </motion.a>
      </motion.div>
    </section>
  );
}
