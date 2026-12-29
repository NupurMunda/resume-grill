"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { Speaker } from "@/app/audio";
import type { Phase } from "@/lib/call";

const BARS = 11;
const STEP_MS = 80;

/**
 * Listening follows the real mic and speaking follows Azure's audio. A browser's own voice can't be
 * measured, so then the bars follow its word boundaries, or a talking rhythm if it reports none.
 */
type Props = { phase: Phase | "idle"; mic: RefObject<number>; lastWord: RefObject<number>; voice: RefObject<Speaker | null> };

export default function Waveform({ phase, mic, lastWord, voice }: Props) {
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
        const rhythm = 0.35 + 0.3 * Math.abs(Math.sin(tick * 1.7) * Math.sin(tick * 0.6));
        level = voice.current?.level() ?? (sinceWord < 700 ? Math.max(0.15, 0.9 - sinceWord / 600) : rhythm);
      }
      history.unshift(level);
      history.length = BARS;
      bars.current?.childNodes.forEach((bar, i) => {
        const value = phase === "thinking" ? 0.12 + 0.12 * Math.max(0, Math.sin(tick * 0.45 - i * 0.6)) : history[i];
        (bar as HTMLElement).style.height = `${6 + value * (i % 2 ? 42 : 30)}px`;
      });
    }, STEP_MS);
    return () => clearInterval(timer);
  }, [phase, mic, lastWord, voice]);

  return (
    <div ref={bars} className="wave" aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => <i key={i} />)}
    </div>
  );
}
