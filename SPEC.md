# AI Resume-Round Mock Interviewer: Product Spec (V1)

## 0. Instructions for Claude Code
- Read this whole file first, then propose a plan. Do not write code until I approve it.
- Build one milestone at a time (section 12). After each: run tests, show me how to try it, stop.
- Keep it simple. No feature outside this spec without asking.
- Ask when something is unclear.
- Check current official docs for any library or LLM API before using it.
- No paid APIs or paid services.

## 1. Goal
A candidate uploads a resume, does a 20-minute text interview about it, and gets a report: where they are weak and how to improve.

**Users:** SDE 1-2 candidates (and students) preparing for resume / project deep-dive rounds.

**Success for V1:** 20 testers, 70% finish the interview, and model scores are within 1 point of my own on at least 85% of 30 hand-scored answers.

**Finished** means the interview reached its end: 12 questions, the 20-minute timer, or no topics left. Ending early does not count.

## 2. Scope
**In:** PDF resume, text answers, adaptive difficulty, follow-ups, final report, delete my data.
**Out:** voice, video, DSA coding, system design rounds, payments, RAG, fine-tuning, company-specific modes.

## 3. User flow
1. Landing page: what it does, consent checkbox for resume processing. The consent text says redacted resume text and answers are processed by Groq in the US, and that users must be 18 or older.
2. Upload PDF (max 2 MB, 4 pages) and choose level: Student, SDE1, SDE2.
3. Review screen: extracted skills and projects. User can edit or remove items.
4. Interview: one question at a time, 20-minute timer or 12 questions, whichever comes first. Buttons: Skip, I don't know, End interview.
5. Report page.
6. "Delete my data" removes the resume text, answers and report.

No scores are shown during the interview.

## 4. Stack
- Next.js (App Router) + TypeScript, one app for UI and API
- Node 24, Next.js 16, Postgres with Prisma 7, `unpdf` for PDF text
- LLM through a single OpenAI-compatible client in `lib/llm.ts`. No provider-specific SDK.
- Env: `LLM_BASE_URL`, `LLM_API_KEY`, `MODEL_FAST` (parsing), `MODEL_SMART` (questions, scoring, report)
- Dev: local Ollama (`http://localhost:11434/v1`), so the dev app runs on my computer
- Deployed: Groq free plan (`https://api.groq.com/openai/v1`), app on Vercel
- Code in a private GitHub repo
- zod to validate every LLM response
- Vitest for tests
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

**Capacity (estimate):** an interview is about 26 requests and 60K tokens, so the whole app can serve about 5 interviews a day.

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
Difficulty levels 1-5. Start: Student 1, SDE1 2, SDE2 3.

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
Input: topic, resume evidence, difficulty, question type, last answer, gap, questions already asked.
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

Judge content, not English fluency or answer length.

**8.3 Report writer**
Input: a compact summary of all turns (topic, score, covered, missed), not full answers, to fit the token limit. Numbers are calculated in code, not by the LLM. Per-question text comes from the saved scorer output. Better answers for skipped questions are written here.

**Safety for all calls:** resume and answers are untrusted data, wrapped in delimiters. Instructions inside them are ignored. On invalid JSON, retry once, then show a friendly error without losing the session.

**Structured output:** request a JSON schema (strict where the model supports it), and always validate with zod. Word and length limits are checked in code.

**Rate limits (429):**
- Save the answer before calling the model, so nothing is lost.
- Short `retry-after`: wait and retry, showing a "busy, retrying" state.
- Long wait or daily limit reached: keep the session and tell the user when to come back.
- Waiting time does not count against the 20-minute timer.
- Don't start a new interview if the remaining daily quota can't cover it.

## 9. Report
- Overall score and score per topic
- Top 3 strengths, top 3 gaps
- Per question: your answer, what was missed, a better answer
- Resume red flags: claims the candidate could not defend (claim-check questions scored 1-2)
- 3-day improvement plan
- Resources **only** from `data/resources.json` (`skill, level, title, url`). If none matches, show what to search for. Never generate URLs. I will fill this file.

## 10. Data model
- `Session(id, level, profileJson, plan, status, createdAt, expiresAt)`
- `Turn(id, sessionId, topic, difficulty, question, expectedPoints, answer, score, feedbackJson, createdAt)`
- `Report(sessionId, json, createdAt)`
- `LlmLog(sessionId?, purpose, model, inputTokens, outputTokens, latencyMs)` (no content)
- `IpUsage(ipHash, day, count)`: salted hash of the IP, never the IP
- `DailyStats(day, started, finished)`: anonymous counts for the completion rate

"Delete my data" and auto-delete keep the `LlmLog` token counts but remove their link to the session.

Anonymous sessions with unguessable IDs. Auto-delete after 7 days.

## 11. Limits and quality
- Rate limit: 2 interviews per IP per day; daily global request and token caps from env (replaces the spend cap)
- Answer limit: 2,000 characters
- Next question in under 8 seconds on the deployed app (excluding rate-limit waits), with a loading state
- Works well on mobile
- Refreshing the page resumes the session
- `npm run eval -- --model <name>`: runs the scorer on `evals/answers.jsonl` (my hand-scored set), paced to the rate limits
- It prints within-1 agreement, exact agreement and a score-by-score table
- Run it on every candidate model before choosing one. The deployed choice is measured on Groq.
- Include plenty of 1s and 5s among the 30, and keep some answers out of prompt tuning

## 12. Milestones
1. Setup, database, upload, redaction, parsing, review screen
2. Engine with tests, interview loop, scoring, 429 handling
3. Report and resources
4. Evals on each candidate model, limits, delete and auto-delete, token logging
5. Deploy to Vercel with Groq, README with architecture diagram and measured results

**Done when:** a new user can go from upload to report on a phone without help, tests pass, and the eval target in section 1 is met.
