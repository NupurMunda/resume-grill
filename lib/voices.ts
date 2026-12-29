/** Picks a female browser voice for when Azure can't be used. Browsers don't report gender, so go by name. */

// Best first: Indian English, then other common English voices on Apple and Windows devices.
const FEMALE = ["neerja", "heera", "veena", "isha", "sangeeta", "samantha", "karen", "moira", "tessa", "serena", "martha", "kate", "zira", "female"];
const MALE = /\b(rishi|ravi|prabhat|daniel|alex|fred|aaron|arthur|gordon|david|mark|george|male)\b/i;

type VoiceLike = { name: string; lang: string; localService: boolean };

const rank = (name: string) => {
  const i = FEMALE.findIndex((n) => new RegExp(`\\b${n}\\b`, "i").test(name));
  return i < 0 ? FEMALE.length : i;
};
const indian = (v: VoiceLike) => (v.lang.replace("_", "-") === "en-IN" ? 0 : 1);

export function pickVoice<T extends VoiceLike>(voices: T[]): { voice: T | undefined; knownFemale: boolean } {
  // On-device only: questions mention resume details.
  const english = voices.filter((v) => v.localService && v.lang.startsWith("en") && !MALE.test(v.name));
  const [voice] = english.sort((a, b) => rank(a.name) - rank(b.name) || indian(a) - indian(b));
  return { voice, knownFemale: Boolean(voice) && rank(voice.name) < FEMALE.length };
}
