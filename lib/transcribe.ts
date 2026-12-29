import OpenAI, { toFile } from "openai";
import { llmClient, rateLimitFrom } from "./llm";
import { isMock, MOCK_TRANSCRIPT } from "./mock";

export const MAX_AUDIO_BYTES = 3 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = { "audio/webm": "webm", "audio/mp4": "mp4", "audio/ogg": "ogg", "audio/wav": "wav", "audio/mpeg": "mp3" };

export const audioExtension = (mimeType: string) => EXTENSIONS[mimeType.split(";")[0].trim().toLowerCase()];

/** Speech to text. The audio lives only in memory for this call: it is never stored or logged. */
export async function transcribe(audio: Blob, hint: string): Promise<string> {
  if (isMock()) return MOCK_TRANSCRIPT;
  const model = process.env.MODEL_TRANSCRIBE || "whisper-large-v3-turbo";
  const file = await toFile(audio, `answer.${audioExtension(audio.type)}`, { type: audio.type });
  try {
    const result = await llmClient().audio.transcriptions.create({
      file,
      model,
      language: process.env.TRANSCRIBE_LANGUAGE || "en",
      prompt: hint,
    });
    return result.text.trim();
  } catch (error) {
    if (error instanceof OpenAI.APIError && error.status === 429) throw rateLimitFrom(error);
    throw error;
  }
}
