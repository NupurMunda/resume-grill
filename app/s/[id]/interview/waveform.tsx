"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { Phase } from "@/lib/call";

const BARS = 11;
const STEP_MS = 80;

/**
 * Listening follows the real mic. The browser never hands over the audio of its own voice, so while
 * speaking the bars follow the word boundaries it reports, or a talking rhythm if it reports none.
 */
export default function Waveform({ phase, mic, lastWord }: { phase: Phase | "idle"; mic: RefObject<number>; lastWord: RefObject<number> }) {
  const bars = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const history: number[] = Array(BARS).fill(0);
    let tick = 0;
    const timer = setInterval(() => {
      tick++;
      const sinceWord = performance.now() - lastWord.current;
      let level = 0;
      if (phase === "listening") level = mic.current;
      if (phase === "speaking") {
        level = sinceWord < 700 ? Math.max(0.15, 0.9 - sinceWord / 600) : 0.35 + 0.3 * Math.abs(Math.sin(tick * 1.7) * Math.sin(tick * 0.6));
      }
      history.unshift(level);
      history.length = BARS;
      bars.current?.childNodes.forEach((bar, i) => {
        const value = phase === "thinking" ? 0.12 + 0.12 * Math.max(0, Math.sin(tick * 0.45 - i * 0.6)) : history[i];
        (bar as HTMLElement).style.height = `${6 + value * (i % 2 ? 42 : 30)}px`;
      });
    }, STEP_MS);
    return () => clearInterval(timer);
  }, [phase, mic, lastWord]);

  return (
    <div ref={bars} className="wave" aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => <i key={i} />)}
    </div>
  );
}
