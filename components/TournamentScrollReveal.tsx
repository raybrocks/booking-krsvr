"use client";

import React, { useRef } from "react";
import {
  motion,
  useMotionTemplate,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";

interface RevealProps {
  children: React.ReactNode;
  className?: string;
}

export function TournamentIntroReveal({ children, className }: RevealProps) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 94%", "start 66%"],
  });

  const y = useTransform(scrollYProgress, [0, 1], [28, 0]);
  const opacityVal = useTransform(scrollYProgress, [0, 1], [0, 1]);
  const opacity = useMotionTemplate`${opacityVal}`;
  const clipBottom = useTransform(scrollYProgress, [0, 1], [18, 0]);
  const clipPath = useMotionTemplate`inset(0% 0% ${clipBottom}% 0%)`;

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      ref={ref}
      style={{ y, opacity, clipPath }}
      className={`will-change-[transform,opacity,clip-path] ${className ?? ""}`}
    >
      {children}
    </motion.div>
  );
}

export function TournamentCardReveal({ children, className }: RevealProps) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 96%", "start 55%"],
  });

  const y = useTransform(scrollYProgress, [0, 1], [44, 0]);
  const opacityVal = useTransform(scrollYProgress, [0, 1], [0.15, 1]);
  const opacity = useMotionTemplate`${opacityVal}`;
  const scale = useTransform(scrollYProgress, [0, 1], [0.94, 1]);
  const rotateX = useTransform(scrollYProgress, [0, 1], [7, 0]);

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div ref={ref} style={{ perspective: 1200 }} className={className}>
      <motion.div
        style={{ y, opacity, scale, rotateX, transformOrigin: "center top" }}
        className="will-change-transform"
      >
        {children}
      </motion.div>
    </div>
  );
}

export function TournamentDateBadgeReveal({ children, className }: RevealProps) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 96%", "start 62%"],
  });

  const scale = useTransform(scrollYProgress, [0, 1], [0.82, 1]);
  const rotate = useTransform(scrollYProgress, [0, 1], [-5, 0]);

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      ref={ref}
      style={{ scale, rotate }}
      className={`will-change-transform ${className ?? ""}`}
    >
      {children}
    </motion.div>
  );
}

export function TournamentBannerParallax({ children, className }: RevealProps) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });

  const scale = useTransform(scrollYProgress, [0, 0.5, 1], [1.12, 1.04, 1.0]);
  const y = useTransform(scrollYProgress, [0, 1], [-14, 14]);

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div ref={ref} className={`overflow-hidden ${className ?? ""}`}>
      <motion.div
        style={{ scale, y }}
        className="w-full h-full will-change-transform"
      >
        {children}
      </motion.div>
    </div>
  );
}
