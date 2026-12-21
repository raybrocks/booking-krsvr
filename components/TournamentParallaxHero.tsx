"use client";

import React from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { ChevronDown } from "lucide-react";

export default function TournamentParallaxHero() {
  const prefersReduced = useReducedMotion();
  const { scrollY } = useScroll();

  // Layer 1: Background moves slower downward and scales subtly out (extra vertical bleed prevents top seam)
  const bgY = useTransform(scrollY, [0, 480], [0, 96]);
  const bgScale = useTransform(scrollY, [0, 480], [1.14, 1.02]);

  // Layer 3a: Back circular hollow smoke ring (true alpha PNG — no mix-blend-screen artifact on iOS Safari)
  const backSmokeScale = useTransform(scrollY, [0, 480], [1.05, 1.48]);
  const backSmokeRotate = useTransform(scrollY, [0, 480], [0, 18]);
  const backSmokeOpacity = useTransform(scrollY, [0, 480], [0.72, 0.25]);

  // Layer 4a/4b: "TURNERINGER" behind soldier (plus faint outline echo in front)
  const wordY = useTransform(scrollY, [0, 480], [0, -140]);
  const wordScale = useTransform(scrollY, [0, 480], [1, 0.88]);
  const wordOpacity = useTransform(scrollY, [0, 380], [1, 0.2]);

  // Layer 2: Soldier comes closer toward camera through the clear smoke center
  const soldierY = useTransform(scrollY, [0, 480], [0, -32]);
  const soldierScale = useTransform(scrollY, [0, 480], [1.0, 1.22]);

  // Layer 3b: Front circular hollow smoke ring counter-rotates and expands
  const frontSmokeScale = useTransform(scrollY, [0, 480], [1.12, 1.62]);
  const frontSmokeRotate = useTransform(scrollY, [0, 480], [0, -22]);
  const frontSmokeOpacity = useTransform(scrollY, [0, 480], [0.48, 0.12]);

  // Foreground title & scroll hint
  const titleY = useTransform(scrollY, [0, 480], [0, -70]);
  const hintOpacity = useTransform(scrollY, [0, 90], [1, 0]);

  return (
    <section className="relative w-full h-[calc(100dvh-68px)] sm:h-[calc(100dvh-84px)] min-h-[640px] overflow-hidden bg-[#08080A]">
      {/* Layer 1: Clean diagonal split background (extra bleed so scroll never exposes top/bottom edges) */}
      <motion.div
        style={prefersReduced ? undefined : { y: bgY, scale: bgScale }}
        className="absolute -inset-y-16 inset-x-0 z-0 will-change-transform"
      >
        <img
          src="/images/tactical-hero-bg.jpg"
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/15 via-transparent to-transparent" />
      </motion.div>

      {/* Layer 3a: Back circular hollow smoke ring (true RGBA alpha PNG) */}
      <div
        aria-hidden="true"
        className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none overflow-hidden"
      >
        <motion.div
          style={
            prefersReduced
              ? { opacity: 0.65 }
              : {
                  scale: backSmokeScale,
                  rotate: backSmokeRotate,
                  opacity: backSmokeOpacity,
                }
          }
          className="w-[135vmin] h-[135vmin] sm:w-[115vmin] sm:h-[115vmin] max-w-none shrink-0 translate-y-[4%] will-change-transform"
        >
          <img
            src="/images/tactical-hero-smoke.png"
            alt=""
            className="w-full h-full object-contain"
          />
        </motion.div>
      </div>

      {/* Layer 4a: Huge "TURNERINGER" behind soldier's helmet and shoulder */}
      <motion.div
        aria-hidden="true"
        style={
          prefersReduced
            ? undefined
            : { y: wordY, scale: wordScale, opacity: wordOpacity }
        }
        className="absolute inset-x-0 bottom-[312px] sm:bottom-[44%] md:bottom-[50%] z-20 flex justify-center px-2 pointer-events-none will-change-transform"
      >
        <span className="block text-[11.2vw] sm:text-[10.8vw] lg:text-[134px] font-bold tracking-[0.04em] uppercase text-white/95 leading-none select-none whitespace-nowrap [text-shadow:0_8px_32px_rgba(0,0,0,0.45)]">
          TURNERINGER
        </span>
      </motion.div>

      {/* Layer 2: Cutout soldier (comes forward on scroll) */}
      <motion.div
        style={prefersReduced ? undefined : { y: soldierY, scale: soldierScale }}
        className="absolute inset-x-0 bottom-[120px] sm:bottom-0 z-30 flex justify-center items-end pointer-events-none will-change-transform"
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
        className="absolute inset-x-0 bottom-[312px] sm:bottom-[44%] md:bottom-[50%] z-[35] flex justify-center px-2 pointer-events-none will-change-transform"
      >
        <span className="block text-[11.2vw] sm:text-[10.8vw] lg:text-[134px] font-bold tracking-[0.04em] uppercase text-transparent [-webkit-text-stroke:1px_rgba(255,255,255,0.36)] leading-none select-none whitespace-nowrap">
          TURNERINGER
        </span>
      </motion.div>

      {/* Layer 3b: Front circular hollow smoke ring (counter-rotating, true RGBA alpha PNG) */}
      <div
        aria-hidden="true"
        className="absolute inset-0 z-40 flex items-center justify-center pointer-events-none overflow-hidden"
      >
        <motion.div
          style={
            prefersReduced
              ? { opacity: 0.4 }
              : {
                  scale: frontSmokeScale,
                  rotate: frontSmokeRotate,
                  opacity: frontSmokeOpacity,
                }
          }
          className="w-[135vmin] h-[135vmin] sm:w-[115vmin] sm:h-[115vmin] max-w-none shrink-0 translate-y-[6%] will-change-transform"
        >
          <img
            src="/images/tactical-hero-smoke.png"
            alt=""
            className="w-full h-full object-contain scale-x-[-1]"
          />
        </motion.div>
      </div>

      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-[36%] z-40 pointer-events-none bg-gradient-to-t from-[#08080A] via-[#08080A]/70 via-35% to-transparent"
      />

      {/* Layer 4c: Foreground title & scroll hint */}
      <motion.div
        style={prefersReduced ? undefined : { y: titleY }}
        className="relative z-50 h-full max-w-4xl mx-auto px-4 pb-8 sm:pb-10 flex flex-col justify-end items-center text-center will-change-transform"
      >
        <h1 className="text-2xl sm:text-4xl md:text-5xl font-semibold tracking-[0.14em] uppercase text-[#c48fff] [text-shadow:0_2px_18px_rgba(0,0,0,0.95),0_1px_4px_rgba(0,0,0,1)]">
          <span className="sr-only">TURNERINGER – </span>
          TACTICAL ARENA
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
