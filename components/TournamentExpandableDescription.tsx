"use client";

import React, { useState } from "react";

interface TournamentExpandableDescriptionProps {
  text: string;
}

export default function TournamentExpandableDescription({
  text,
}: TournamentExpandableDescriptionProps) {
  const [expanded, setExpanded] = useState(false);
  const canExpand = text.length > 100 || text.includes("\n");

  if (!canExpand) {
    return (
      <p className="text-sm text-zinc-400 max-w-2xl leading-relaxed whitespace-pre-line">
        {text}
      </p>
    );
  }

  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={() => setExpanded((prev) => !prev)}
      className="block text-left max-w-2xl group/desc cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9C39FF] rounded-lg"
    >
      <span
        className={`block text-sm text-zinc-400 group-hover/desc:text-zinc-300 transition-colors leading-relaxed whitespace-pre-line ${
          expanded ? "" : "line-clamp-2"
        }`}
      >
        {text}
      </span>
      <span className="inline-block mt-1 text-xs font-medium text-[#c48fff]">
        {expanded ? "Vis mindre" : "Les mer"}
      </span>
    </button>
  );
}
