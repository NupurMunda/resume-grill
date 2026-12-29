/** Reads text aloud with the browser's own voices. Must first be called from a tap on phones. */
export function speak(text: string) {
  const synth = window.speechSynthesis;
  if (!synth) return;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  // Prefer on-device voices: questions mention resume details.
  const voices = synth.getVoices().filter((v) => v.lang.startsWith("en") && v.localService);
  const voice = voices.find((v) => v.lang === "en-IN") ?? voices.find((v) => v.lang === "en-US") ?? voices[0];
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  }
  synth.speak(utterance);
}

export const stopSpeaking = () => window.speechSynthesis?.cancel();
