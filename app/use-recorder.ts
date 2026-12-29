import { useEffect, useRef, useState } from "react";

export const MAX_RECORD_SECONDS = 120;

/** Records from the mic into memory only. */
export function useRecorder(onDone: (audio: Blob) => void) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [supported, setSupported] = useState(true);
  const recorder = useRef<MediaRecorder | null>(null);
  const discard = useRef(false);

  useEffect(() => {
    // Missing on insecure origins and some in-app browsers.
    setSupported("mediaDevices" in navigator && "MediaRecorder" in window);
    return () => {
      discard.current = true;
      if (recorder.current?.state === "recording") recorder.current.stop();
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    const limit = setTimeout(() => recorder.current?.stop(), MAX_RECORD_SECONDS * 1000);
    return () => {
      clearInterval(timer);
      clearTimeout(limit);
    };
  }, [recording]);

  /** Returns an error message, or "" on success. */
  async function start(): Promise<string> {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return "We couldn't use your microphone. Allow access in your browser settings, or type your answer.";
    }
    try {
      // Chrome records webm, Safari records mp4.
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
      const next = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
      const chunks: Blob[] = [];
      next.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      next.onstop = () => {
        stream.getTracks().forEach((t) => t.stop()); // releases the mic
        setRecording(false);
        if (!discard.current) onDone(new Blob(chunks, { type: next.mimeType || mimeType || "audio/webm" }));
      };
      discard.current = false;
      recorder.current = next;
      next.start();
      setSeconds(0);
      setRecording(true);
      return "";
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      return "Recording isn't supported in this browser. Please type your answer.";
    }
  }

  return { supported, recording, seconds, start, stop: () => recorder.current?.stop() };
}
