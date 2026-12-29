# AI Resume-Round Mock Interviewer: Product Spec (V1)

## 0. Instructions for Claude Code
- Read this whole file first, then propose a plan. Do not write code until I approve it.
- Build one milestone at a time (section 12). After each: run tests, show me how to try it, stop.
- Keep it simple. No feature outside this spec without asking.
- Ask when something is unclear.
- Check current official docs for any library or LLM API before using it.
- No paid APIs or paid services.
- I have no laptop: build in the cloud environment, push each milestone to GitHub, and deploy to Vercel so I can test on my phone.

## 1. Goal
A candidate uploads a resume, does a 20-minute voice interview about it (typing as a fallback), and gets a report: where they are weak and how to improve.

**Users:** interns, students and level 1-2 candidates preparing for resume / project deep-dive rounds, in software development and AI roles.

**Roles:** SDE, AI Engineer, GenAI / LLM Engineer, Machine Learning Engineer, NLP Engineer, Computer Vision Engineer, MLOps Engineer, Data Scientist, AI Research Engineer.

**Levels:** Intern, Student, Level 1 (SDE1 or equivalent), Level 2 (SDE2 or equivalent).

**Success for V1:** 20 testers, 70% finish the interview, and model scores are within 1 point of my own on at least 85% of 30 hand-scored answers.

**Finished** means the interview reached its end: 12 questions, the 20-minute timer, or no topics left. Ending early does not count.

## 2. Scope
**In:** PDF resume, spoken questions, spoken or typed answers, adaptive difficulty, follow-ups, final report, delete my data, bookable time slots with a waitlist, optional retention consent.
**Out:** live two-way audio conversation, scoring of tone or accent, video, DSA coding, system design rounds, payments, RAG, fine-tuning, company-specific modes.

## 3. User flow
1. Landing page: what it does, and the day's free and booked slots.
2. Book a slot. No account: the booking gives a private link. If the day is full, join its waitlist.
3. At the slot, open the link and give consent (two separate checkboxes, both unchecked):
   - **Required:** processing of the resume. The text says redacted resume text, answers and voice recordings are processed by Groq in the US, that recordings are not stored by this app, and that users must be 18 or older.
   - **Optional:** retention of anonymised answers and scores (section 10.2). Declining changes nothing else.
4. Upload PDF (max 2 MB, 4 pages) and choose a role and a level (section 1).
5. Review screen: extracted skills and projects. User can edit or remove items.
6. Interview: one question at a time, 20-minute timer or 12 questions, whichever comes first. It is a hands-free voice call (section 8.4).
7. Report page. If retention was accepted, it shows a withdrawal code.
8. "Delete my data" removes the resume text, answers and report, including any retained copy.

No scores are shown during the interview.

## 3.1 Booking
- **3 interviews per day for the whole app**, in separate slots that don't overlap.
- A slot is 45 minutes (upload, review, interview, report).
- Env: `SLOT_TIMES` (default `10:00,15:00,20:00`), `SLOT_TIMEZONE` (default `Asia/Kolkata`). Pages show times in the viewer's local time.
- An interview can only be started with a booking, during its slot.
- One active booking per IP.
- A booking not started 10 minutes into its slot is released.
- Users can cancel from their private link.
- **Waitlist:** per day, first come first served. A cancelled slot goes to the first person waiting, who sees it on their private link. No email or other contact details are collected.
- Booking can be switched off by env for development.
- Until booking ships, the deployed app asks for an access code (env `ACCESS_CODE`), so strangers can't use up the quota.

## 4. Stack
- Next.js (App Router) + TypeScript, one app for UI and API
- Node 24, Next.js 16, Postgres with Prisma 7, `unpdf` for PDF text
- LLM through a single OpenAI-compatible client in `lib/llm.ts`, provider-agnostic: switching provider is an env change. No provider-specific SDK.
- Env: `LLM_BASE_URL`, `LLM_API_KEY`, `MODEL_FAST` (parsing, questions), `MODEL_SMART` (scoring, report)
- Defaults: `MODEL_FAST=openai/gpt-oss-20b`, `MODEL_SMART=openai/gpt-oss-120b`, `MODEL_TRANSCRIBE=whisper-large-v3-turbo`
- Speech-to-text goes through `lib/llm.ts` too (OpenAI-compatible transcription endpoint). Question audio uses the browser's `speechSynthesis`.
- Groq free plan (`https://api.groq.com/openai/v1`) for dev, evals and production
- App on Vercel, database on a free hosted Postgres
- Keys are entered in secure forms or dashboard settings, never in chat
- Code in a private GitHub repo
- zod to validate every LLM response
- Vitest for tests. Automated tests mock the LLM and never call Groq.
- Secrets in `.env`, never committed; provide `.env.example`

### 4.1 Groq free plan (checked 2026-12-29)
| Model | Status | RPM | RPD | TPM | TPD | Strict JSON schema |
|---|---|---|---|---|---|---|
| `openai/gpt-oss-120b` | Production | 10 | 100 | 8K | 200K | Yes |
| `openai/gpt-oss-20b` | Production | 10 | 100 | 8K | 200K | Yes |
| `qwen/qwen3.8-27b` | Preview | 10 | 100 | 8K | 200K | Yes |

- Limits are per model and per organization, so all users and eval runs share them. Cached tokens don't count. Confirm the real numbers on the account's limits page: the public page is ambiguous about which plan its table describes.
- 429 responses carry `retry-after` in seconds.
- Strict mode needs every field required and `additionalProperties: false`. It can't be combined with streaming or tool use.
- Preview models are for evaluation only and can be withdrawn at short notice.
- Data: Groq may not train on inputs or outputs without permission. Inference data isn't retained by default, but may be logged up to 30 days for reliability or abuse checks. Stored data is in the US. **Turn on Zero Data Retention** in Data Controls.
- Sources: console.groq.com/docs (`models`, `rate-limits`, `structured-outputs`, `your-data`, `legal/services-agreement`), groq.com/privacy-policy

**Capacity (estimate):** 3 interviews a day need about 110K tokens on `gpt-oss-120b` and 70K on `gpt-oss-20b`, out of 200K each, and about 40 of 100 requests per model. Measure real usage in milestone 2. Dev and eval calls use the same quota.

### 4.2 Groq speech-to-text, free plan (checked 2026-12-29)
`whisper-large-v3-turbo`: 10 requests a minute, 100 a day, 1,800 audio-seconds an hour, 7,200 a day. Files up to 25 MB; `webm`, `mp4` and `m4a` accepted; each request is billed as at least 10 seconds; optional `language` and a spelling `prompt` of up to 224 tokens.
Sources: console.groq.com/docs (`speech-to-text`, `rate-limits`)

3 interviews a day need about 36 requests and at most 3,600 audio-seconds, leaving room for re-records.

## 5. Resume parsing
Extract text from the PDF, redact email, phone, links and address **before** any LLM call (drop the whole header above the first section, then pattern-match the rest), then return:

```json
{
  "skills": [{"name": "Kafka", "evidence": "used in order pipeline"}],
  "projects": [{"name": "", "summary": "", "tech": [], "claims": ["cut latency 40%"]}],
  "experience": [{"role": "", "duration": "", "highlights": []}]
}
```
Never invent items. Do not store the PDF. If no text can be extracted, ask for another file. If the text is too long for one request within the token limit, ask for a shorter resume.

## 6. Interview plan
Pick 4-5 topics: 2 projects or experience items, 2-3 listed skills. Prefer items with measurable claims. Each topic gets 2-3 questions.

Question types:
- **Skill:** concept, then applied, then trade-off or failure case
- **Project:** what you built, why this choice, what broke, what you would change
- **Claim check:** how was the number measured, what was your part

## 7. Adaptive engine (plain code, not the LLM)
Difficulty levels 1-5. Start: Intern 1, Student 1, Level 1 2, Level 2 3.

| Score of last answer | Action |
|---|---|
| 4-5 | difficulty +1 |
| 3 | same difficulty, follow up on the gap |
| 1-2, skip, "I don't know" | difficulty -1 |

- Clamp to 1-5.
- Max 3 questions per topic.
- Two scores of 1-2 in a row on a topic: move to the next topic.
- Never repeat a question (code checks for near-duplicates and regenerates).
- Difficulty carries over from one topic to the next.
- Skip and "I don't know" are scored 1 in code, with no live scoring call.

This lives in `lib/engine.ts` as pure functions with unit tests.

## 8. LLM calls
Prompts live in `/prompts` as versioned files.

**8.1 Question generator**
Input: role, level, topic, resume evidence, difficulty, question type, last answer, gap, questions already asked.
Output: `{"question": "", "expected_points": ["", ""]}`
Rules: one question, under 60 words, grounded in the resume, sounds like a human interviewer, no hints, no praise.

**8.2 Scorer** (separate call)
Output: `{"score": 1, "covered": [], "missed": [], "feedback": "", "better_answer": ""}`

Rubric:
- 1: wrong or no answer
- 2: vague, major gaps
- 3: correct basics, shallow
- 4: correct, specific, explains trade-offs
- 5: deep, with real examples, edge cases and own contribution

Judge content, not English fluency or answer length. Judge against what the role and level call for. Answers may be speech transcripts: ignore filler words and likely transcription mistakes.

**8.3 Report writer**
Input: a compact summary of all turns (topic, score, covered, missed), not full answers, to fit the token limit. Numbers are calculated in code, not by the LLM. Per-question text comes from the saved scorer output. Better answers for skipped questions are written here.

**Safety for all calls:** resume and answers are untrusted data, wrapped in delimiters. Instructions inside them are ignored. On invalid JSON, retry once, then show a friendly error without losing the session.

**Structured output:** request a JSON schema (strict where the model supports it), and always validate with zod. Word and length limits are checked in code.

**Rate limits (429):**
- Save the answer before calling the model, so nothing is lost.
- Short `retry-after`: wait and retry, showing a "busy, retrying" state.
- Long wait or daily limit reached: keep the session and tell the user when to come back.
- Waiting time does not count against the 20-minute timer.
- Don't start a booked interview if the remaining daily quota can't cover it. Offer another slot.

**8.4 Voice call**
- Full screen, near-black with one warm accent: the interviewer "Aria" (initial avatar, thin rings, "AI interviewer"), a slim waveform and a Speaking, Listening or Thinking label, the timer, and round controls for captions, End call and "I'm done". No question text, text box, record button or Submit. Captions are off by default. The upload, start and report screens use the same style.
- The waveform follows the real mic level. Browsers do not expose the built-in voice's audio, so while the AI speaks it follows word boundaries, or a talking rhythm where none are reported.
- One "Start interview" tap, then it runs itself: the AI speaks (Azure text to speech, section 8.5), the mic opens, the candidate answers, about 3 seconds of silence ends the turn, and the AI replies.
- A small "I'm done" button ends the turn too, for pauses and noisy rooms. A turn is at most 120 seconds.
- "Repeat that", "skip" and "I don't know" work by voice. They count only when they are the whole utterance.
- Before the next question the AI says a short neutral line ("Okay, got it"), chosen in code. No praise, no scores.
- The mic is closed while the AI speaks.
- If nothing is heard, the AI says so and keeps listening; after repeated silence or errors the call pauses with one tap to resume.
- In test mode, `?tools=1` on the call shows testing aids; they are hidden otherwise.
- Typing appears only if the mic is blocked or unsupported. If the browser can't speak, captions turn on.
- Transcripts are submitted as heard, with no editing step. The full transcript is in the report.
- The transcription `prompt` carries technology names from the profile.
- **Audio is never stored or logged**, on the device or the server. In test mode only, the last recording is held on the device for playback. Retention consent covers the submitted text only.
- The 20-minute timer pauses while the app is transcribing or waiting.

**8.5 Aria's voice**
- Azure AI Speech, free F0 tier (0.5 million neural characters a month), voice `en-IN-NeerjaNeural` (env `AZURE_SPEECH_VOICE`), slightly slower than normal with short pauses between sentences.
- Called from the server only; the key never reaches the browser. The server speaks only the current question and the fixed lines.
- If Azure is not set up, fails or hits its limit, a female on-device browser voice is used. Browsers don't report gender, so it is chosen by name; some Android phones don't name theirs.
- Questions are written as short conversational sentences, only from what is on the resume.
- The consent text names Azure. Before charging users, check Microsoft's terms for commercial use of the free tier.

## 9. Report
- Overall score and score per topic
- Top 3 strengths, top 3 gaps
- Per question: your answer, what was missed, a better answer
- Resume red flags: claims the candidate could not defend (claim-check questions scored 1-2)
- 3-day improvement plan
- Resources **only** from `data/resources.json` (`skill, level, title, url`). If none matches, show what to search for. Never generate URLs. I will fill this file.

## 10. Data model
- `Session(id, bookingId, role, level, profileJson, plan, status, retainConsent, createdAt, expiresAt)`
- `Turn(id, sessionId, topic, difficulty, question, expectedPoints, answer, score, feedbackJson, createdAt)`
- `Report(sessionId, json, createdAt)`
- `LlmLog(sessionId?, purpose, model, inputTokens, outputTokens, latencyMs)` (no content)
- `Booking(id, tokenHash, day, slotStart?, status, ipHash?, createdAt)`: status covers booked, waitlisted, used, cancelled, released, blocked. `ipHash` is a salted hash, never the IP, and is cleared once the day passes.
- `Retained(id, withdrawCodeHash, role, level, turnsJson, createdAt)`: no link to the session
- `DailyStats(day, started, finished)`: anonymous counts for the completion rate

### 10.1 Deletion
Anonymous sessions with unguessable IDs. Auto-delete after 7 days. "Delete my data" and auto-delete keep the `LlmLog` token counts but remove their link to the session.

### 10.2 Retention consent
- **Without consent**, nothing from the session survives the 7 days except token and daily counts.
- **With consent**, at auto-deletion the app copies to `Retained`: role, level, and for each turn the question, expected points, difficulty, answer and score. Never the resume, profile, report or IP.
- Questions are kept because an answer and score mean nothing without them.
- Anonymising: redact contacts, and replace project, company and personal names with placeholders. This is best effort, so I check each record by hand before using it.
- **Withdrawal:** before day 7, from the private link. After that, with the withdrawal code on a withdraw page. Either removes the data. A lost code can't be recovered, and the consent text says so.
- Retained data is deleted 12 months after it was copied, or sooner on withdrawal. The consent text says so.

## 11. Limits and quality
- 3 booked interviews per day for the whole app (section 3.1); daily global request and token caps from env (replaces the spend cap)
- Answer limit: 2,000 characters
- Next question in under 8 seconds on the deployed app (excluding rate-limit waits), with a loading state
- Works well on mobile
- Refreshing the page resumes the session
- `npm run eval -- --model <name>`: runs the scorer on `evals/answers.jsonl` (my hand-scored set)
- Evals run on Groq
- **Never use Groq quota during booked slots.** Before a Groq run, the script checks the deployed bookings and refuses if any slot is booked in the last or next 24 hours, or if it can't check. It then blocks free slots for the next 24 hours, so later bookings get a full quota. Runs are paced to the rate limits. Once booking is live, dev calls follow the same rule.
- It prints within-1 agreement, exact agreement and a score-by-score table
- Run it on every candidate scoring model (`gpt-oss-120b`, `gpt-oss-20b`, `qwen/qwen3.8-27b`) to confirm the choice
- Include plenty of 1s and 5s among the 30, cover both SDE and AI roles, and keep some answers out of prompt tuning

## 12. Milestones
1. Setup, database, consent, upload, redaction, parsing, review screen, first Vercel deploy
2. Engine with tests, hands-free voice call, scoring, 429 handling, updated consent text. Tested on Android Chrome and iPhone Safari.
3. Report and resources
4. Evals on each candidate model, booking and waitlist, limits, delete and auto-delete, retention and withdrawal, token logging
5. Production hardening on Vercel, README with architecture diagram and measured results

**Done when:** a new user can go from upload to report on a phone without help, tests pass, and the eval target in section 1 is met.

## 13. Required before any public launch (not built; plan to be approved first)
1. **Google sign-in.**
2. **One free interview per account.**
3. **One-time paid codes** for more interviews. Each code works once.
4. **Server-side limits:** every limit is enforced on the server, never only in the browser.
5. **Off-topic and prompt-injection rules,** with tests. The resume and every spoken or typed answer stay untrusted data.
6. **No `?tools=1` in production.**

These change earlier sections and must be reconciled in the plan: "payments" is out of scope in section 2, booking has no account (sections 3 and 3.1), and the data model and consent text don't cover a Google identity.
