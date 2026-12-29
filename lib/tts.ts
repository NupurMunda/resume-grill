/** Azure text to speech, called only from the server so the key never reaches a browser. */

export const DEFAULT_VOICE = "en-IN-NeerjaNeural";
const TIMEOUT_MS = 5000; // past this the browser voice takes over

type Env = Record<string, string | undefined>;

const escapeXml = (text: string) =>
  text.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);

/** Slightly slower than normal, with a short breath between sentences. */
export function buildSsml(text: string, voice: string) {
  const spoken = escapeXml(text).replace(/([.?!])\s+/g, '$1<break time="300ms"/> ');
  return (
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${voice.slice(0, 5)}">` +
    `<voice name="${voice}"><prosody rate="-8%">${spoken}</prosody></voice></speak>`
  );
}

export type Speech = { ok: true; audio: ArrayBuffer; voice: string } | { ok: false; status: 429 | 502 | 503 };

/** 503: not set up. 429: the free tier's limit. 502: anything else. */
export async function synthesize(text: string, env: Env = process.env, fetchFn: typeof fetch = fetch): Promise<Speech> {
  const key = env.AZURE_SPEECH_KEY;
  const region = env.AZURE_SPEECH_REGION;
  const voice = env.AZURE_SPEECH_VOICE || DEFAULT_VOICE;
  // Both values go into the request's address or markup, so accept only their plain shapes.
  if (!key || !region || !/^[a-z0-9]+$/.test(region) || !/^[a-z]{2}-[A-Z]{2}-[A-Za-z]+Neural$/.test(voice)) {
    return { ok: false, status: 503 };
  }
  try {
    const response = await fetchFn(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": key,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
        "User-Agent": "resume-grill",
      },
      body: buildSsml(text, voice),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error(`Azure speech failed with status ${response.status}`); // never log the text
      return { ok: false, status: response.status === 429 ? 429 : 502 };
    }
    return { ok: true, audio: await response.arrayBuffer(), voice };
  } catch (error) {
    console.error(`Azure speech unreachable: ${error instanceof Error ? error.name : "unknown"}`);
    return { ok: false, status: 502 };
  }
}
