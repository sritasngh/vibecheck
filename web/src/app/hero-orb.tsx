"use client";

import { useRef } from "react";
import { Orb } from "./screen/[id]/conversation";

/** The interviewer's orb, idling on the home page: same shader as the round, slow and quiet. */
export function HeroOrb() {
  const level = useRef(0);
  const root = useRef<HTMLDivElement | null>(null);
  return (
    <div ref={root} className="hero-orb">
      <Orb phase="waiting" levelRef={level} cssTarget={root} />
    </div>
  );
}
