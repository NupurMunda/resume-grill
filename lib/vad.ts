/** Decides when the candidate has finished talking, from the mic's loudness. Pure, so it can be tested. */

export const SILENCE_ENDS_TURN_MS = 3000;
const SPEECH_NEEDED_MS = 300; // shorter bursts are coughs and bumps
const WINDOW_MS = 5000; // the quietest moment in this window is taken as the room's noise

export type VadState = { recent: number[]; speechMs: number; quietMs: number; elapsedMs: number };
export type VadResult = "continue" | "end" | "silent";

export const newVad = (): VadState => ({ recent: [], speechMs: 0, quietMs: 0, elapsedMs: 0 });

export const speechThreshold = (noise: number) => Math.min(0.08, Math.max(0.012, noise * 3));

/**
 * Feed one loudness reading (RMS, 0 to 1) covering `dt` ms.
 * "end": they spoke and have now been quiet long enough. "silent": nothing heard for `silentAfterMs`.
 */
export function vadStep(state: VadState, rms: number, dt: number, silentAfterMs: number): VadResult {
  state.recent.push(rms);
  if (state.recent.length > WINDOW_MS / dt) state.recent.shift();
  state.elapsedMs += dt;

  // Too little history at the start to know the room, so assume a quiet one.
  const noise = state.elapsedMs < 500 ? 0 : Math.min(...state.recent);
  if (rms > speechThreshold(noise)) {
    state.speechMs += dt;
    state.quietMs = 0;
  } else {
    state.quietMs += dt;
  }

  const heard = state.speechMs >= SPEECH_NEEDED_MS;
  if (heard && state.quietMs >= SILENCE_ENDS_TURN_MS) return "end";
  if (!heard && state.elapsedMs >= silentAfterMs) return "silent";
  return "continue";
}
