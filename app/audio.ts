/** Browser side of the call: the interviewer's voice and the microphone. */
import type { Heard } from "@/lib/call";
import { newVad, vadStep } from "@/lib/vad";
import { pickVoice } from "@/lib/voices";

const TICK_MS = 100;

// Half a second of silence, played inside a tap so phones let us play audio later.
const SILENCE = `data:audio/wav;base64,UklGRsQPAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YaAPAAA${"gICA".repeat(1333)}gA==`;
const BAR_SECONDS = 0.08;

export type Spoken = { audio: Blob; voice: string };

/** Loudness of the clip over time, so the waveform can follow Aria's voice. */
async function envelope(audio: Blob): Promise<number[]> {
  try {
    const buffer = await new OfflineAudioContext(1, 1, 24_000).decodeAudioData(await audio.arrayBuffer());
    const samples = buffer.getChannelData(0);
    const size = Math.floor(buffer.sampleRate * BAR_SECONDS);
    return Array.from({ length: Math.ceil(samples.length / size) }, (_, i) => {
      const part = samples.subarray(i * size, (i + 1) * size);
      return Math.min(1, Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length) * 5);
    });
  } catch {
    return [];
  }
}

/** Aria's voice: the server's Azure audio when there is some, a female browser voice otherwise. */
export class Speaker {
  private player = new Audio();
  private levels: number[] = [];
  private finish: (() => void) | null = null;
  private cancelled = 0;

  /** Call inside a tap. */
  unlock() {
    this.player.src = SILENCE;
    void this.player.play().catch(() => {});
    window.speechSynthesis?.getVoices();
    window.speechSynthesis?.speak(new SpeechSynthesisUtterance(""));
  }

  /** The clip's loudness right now, or null when the browser voice is speaking. */
  level = (): number | null => (this.levels.length ? (this.levels[Math.floor(this.player.currentTime / BAR_SECONDS)] ?? 0) : null);

  stop() {
    this.cancelled++;
    this.player.pause();
    window.speechSynthesis?.cancel();
    this.finish?.();
  }

  /** Resolves when the line has been spoken, with the voice used, or null if nothing could speak. */
  async say(text: string, fetched: () => Promise<Spoken | null>, onWord: () => void): Promise<string | null> {
    const turn = this.cancelled;
    const speech = await fetched().catch(() => null);
    if (turn !== this.cancelled) return "";
    if (speech) {
      this.levels = await envelope(speech.audio);
      const played = await this.play(speech.audio);
      this.levels = [];
      if (played || turn !== this.cancelled) return `Azure ${speech.voice}`;
    }
    return this.browser(text, onWord);
  }

  private play(audio: Blob): Promise<boolean> {
    const url = URL.createObjectURL(audio);
    return new Promise<boolean>((resolve) => {
      const done = (ok: boolean) => {
        clearTimeout(limit);
        this.finish = null;
        URL.revokeObjectURL(url);
        resolve(ok);
      };
      const limit = setTimeout(() => done(true), 30_000);
      this.finish = () => done(true);
      this.player.onended = () => done(true);
      this.player.onerror = () => done(false);
      this.player.src = url;
      this.player.play().catch(() => done(false));
    });
  }

  private browser(text: string, onWord: () => void): Promise<string | null> {
    const synth = window.speechSynthesis;
    if (!synth) return new Promise((resolve) => setTimeout(() => resolve(null), 1500));
    synth.cancel();
    const { voice, knownFemale } = pickVoice(synth.getVoices());
    const name = voice ? `Browser: ${voice.name} (${voice.lang})${knownFemale ? "" : ", gender unknown"}` : "Browser: default voice";
    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = voice?.lang ?? "en-IN";
      if (voice) utterance.voice = voice;
      utterance.rate = 0.93;
      utterance.onboundary = onWord;
      // Some phone browsers never fire onend, so don't rely on it alone.
      const limit = setTimeout(() => done(name), 4000 + text.split(/\s+/).length * 600);
      const done = (result: string | null) => {
        clearTimeout(limit);
        this.finish = null;
        resolve(result);
      };
      this.finish = () => done(name);
      utterance.onend = () => done(name);
      utterance.onerror = (event) => done(event.error === "interrupted" || event.error === "canceled" ? name : null);
      synth.speak(utterance);
    });
  }
}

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
