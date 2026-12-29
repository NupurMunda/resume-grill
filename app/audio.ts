/** Browser side of the call: the interviewer's voice and the microphone. */
import type { Heard } from "@/lib/call";
import { newVad, vadStep } from "@/lib/vad";

const TICK_MS = 100;

/** Resolves when the sentence has been spoken. Returns false if this browser can't speak. */
export function speak(text: string, onWord?: () => void): Promise<boolean> {
  const synth = window.speechSynthesis;
  if (!synth) return new Promise((resolve) => setTimeout(() => resolve(false), 1500));
  synth.cancel();
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.onboundary = () => onWord?.();
    // Prefer on-device voices: questions mention resume details.
    const voices = synth.getVoices().filter((v) => v.lang.startsWith("en") && v.localService);
    const voice = voices.find((v) => v.lang === "en-IN") ?? voices.find((v) => v.lang === "en-US") ?? voices[0];
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }
    // Some phone browsers never fire onend, so don't rely on it alone.
    const fallback = setTimeout(() => resolve(true), 4000 + text.split(/\s+/).length * 600);
    utterance.onend = () => {
      clearTimeout(fallback);
      resolve(true);
    };
    utterance.onerror = (event) => {
      clearTimeout(fallback);
      resolve(event.error === "interrupted" || event.error === "canceled");
    };
    synth.speak(utterance);
  });
}

export const stopSpeaking = () => window.speechSynthesis?.cancel();

export const micSupported = () => "mediaDevices" in navigator && "MediaRecorder" in window && "AudioContext" in window;

/**
 * The mic is opened only while listening and closed while the interviewer speaks, so it can never
 * record the interviewer's voice. Audio stays in memory.
 */
export class Mic {
  private context = new AudioContext();
  private finish: ((result: "done" | "stopped") => void) | null = null;

  /** Call from a tap: asks for permission and unlocks audio on phones. False if blocked. */
  async unlock(): Promise<boolean> {
    try {
      void this.context.resume();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      return true;
    } catch {
      return false;
    }
  }

  /** The "I'm done" button. */
  done() {
    this.finish?.("done");
  }

  stop() {
    this.finish?.("stopped");
  }

  async listen({ silentAfterMs, maxMs }: { silentAfterMs: number; maxMs: number }, onLevel: (level: number) => void): Promise<Heard> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    let source: MediaStreamAudioSourceNode | undefined;
    try {
      await this.context.resume();
      source = this.context.createMediaStreamSource(stream);
      const analyser = this.context.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);

      // Chrome records webm, Safari records mp4.
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.start();

      const vad = newVad();
      let timer: ReturnType<typeof setInterval> | undefined;
      const outcome = await new Promise<"done" | "silent" | "stopped">((resolve) => {
        this.finish = resolve;
        timer = setInterval(() => {
          analyser.getFloatTimeDomainData(samples);
          const rms = Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);
          onLevel(Math.min(1, rms * 8));
          const result = vadStep(vad, rms, TICK_MS, silentAfterMs);
          if (result === "silent") resolve("silent");
          else if (result === "end" || vad.elapsedMs >= maxMs) resolve("done");
        }, TICK_MS);
      });
      clearInterval(timer);
      this.finish = null;

      const stopped = new Promise((resolve) => (recorder.onstop = resolve));
      recorder.stop();
      await stopped;
      if (outcome !== "done") return { kind: outcome };
      return { kind: "audio", audio: new Blob(chunks, { type: recorder.mimeType || mimeType || "audio/webm" }) };
    } finally {
      source?.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      onLevel(0);
    }
  }
}
