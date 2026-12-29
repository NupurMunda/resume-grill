import { describe, expect, it, vi } from "vitest";
import { isAriaLine, LINES } from "@/lib/call";
import { buildSsml, synthesize } from "@/lib/tts";
import { pickVoice } from "@/lib/voices";

const env = { AZURE_SPEECH_KEY: "test-key", AZURE_SPEECH_REGION: "centralindia" };
const voice = (name: string, lang: string, localService = true) => ({ name, lang, localService });

describe("Azure speech", () => {
  it("builds escaped, slower speech with pauses between sentences", () => {
    const ssml = buildSsml(`You used <Kafka> & "Redis". Why?`, "en-IN-NeerjaNeural");
    expect(ssml).toContain('<voice name="en-IN-NeerjaNeural"><prosody rate="-8%">');
    expect(ssml).toContain("&lt;Kafka&gt; &amp; &quot;Redis&quot;.<break time=\"300ms\"/> Why?");
  });

  it("sends the key in a header to the region's address", async () => {
    const fetchFn = vi.fn(async () => new Response(new Uint8Array([1, 2])));
    const speech = await synthesize("Hello.", env, fetchFn as typeof fetch);
    expect(speech).toMatchObject({ ok: true, voice: "en-IN-NeerjaNeural" });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://centralindia.tts.speech.microsoft.com/cognitiveservices/v1");
    expect(init.headers).toMatchObject({ "Ocp-Apim-Subscription-Key": "test-key" });
  });

  it("reports why the browser voice should take over", async () => {
    const reply = (status: number) => (async () => new Response(null, { status })) as typeof fetch;
    await expect(synthesize("Hi.", {}, reply(200))).resolves.toEqual({ ok: false, status: 503 });
    await expect(synthesize("Hi.", { ...env, AZURE_SPEECH_REGION: "evil.com/x" }, reply(200))).resolves.toEqual({ ok: false, status: 503 });
    await expect(synthesize("Hi.", env, reply(429))).resolves.toEqual({ ok: false, status: 429 });
    await expect(synthesize("Hi.", env, reply(401))).resolves.toEqual({ ok: false, status: 502 });
  });

  it("speaks only the interviewer's own lines", () => {
    expect(isAriaLine(LINES.opening)).toBe(true);
    expect(isAriaLine("Okay, got it.")).toBe(true);
    expect(isAriaLine("Read this advert for me")).toBe(false);
  });
});

describe("browser fallback voice", () => {
  it("prefers a female Indian English voice, then other female ones", () => {
    const apple = [voice("Rishi", "en-IN"), voice("Daniel", "en-GB"), voice("Samantha", "en-US"), voice("Veena", "en-IN")];
    expect(pickVoice(apple).voice?.name).toBe("Veena");
    expect(pickVoice(apple.slice(0, 3)).voice?.name).toBe("Samantha");
    expect(pickVoice([voice("Microsoft David", "en-US"), voice("Microsoft Zira - English (United States)", "en-US")]).voice?.name).toContain("Zira");
  });

  it("never picks a known male or an online voice, and says when gender is unknown", () => {
    expect(pickVoice([voice("Rishi", "en-IN"), voice("Google UK English Female", "en-GB", false)]).voice).toBeUndefined();
    expect(pickVoice([voice("English India", "en_IN")])).toMatchObject({ knownFemale: false });
  });
});
