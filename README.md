# Resume Grill

A candidate uploads a resume, does a 20-minute text interview about it, and gets a report. See [SPEC.md](SPEC.md).

**Status:** milestone 1 of 5 (consent, upload, redaction, parsing, review screen).

## Deploy on Vercel (works from a phone)

1. On [vercel.com](https://vercel.com), sign in with GitHub and import this repository. The first build fails until steps 2 and 3 are done.
2. In the project's **Storage** tab, add a free Postgres database (Neon). Check it adds `DATABASE_URL`.
3. In **Settings → Environment Variables**, add:

| Name | Value |
|---|---|
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` |
| `LLM_API_KEY` | your Groq key |
| `MODEL_FAST` | `openai/gpt-oss-20b` |
| `MODEL_SMART` | `openai/gpt-oss-120b` |
| `LLM_JSON_MODE` | `strict` |
| `LLM_REASONING_EFFORT` | `low` |
| `ACCESS_CODE` | a code you choose |
| `SHOW_REDACTED_TEXT` | `1` while testing |

4. Redeploy. The build runs database migrations (`vercel-build`).

## Run it in a cloud session

Needs Node 24 and Postgres. Copy `.env.example` to `.env` and fill it in.

```bash
npm install
npm run db:migrate
npm run build
NODE_USE_ENV_PROXY=1 npm start   # the variable is only needed behind an HTTPS proxy
```

`npm test` runs the tests. They mock the model and need no key or database. `npm run typecheck` checks types.

## Switching model provider

Change `LLM_BASE_URL`, `LLM_API_KEY` and the model names. If the provider can't enforce a JSON schema, set
`LLM_JSON_MODE` to `best_effort` or `object`. Replies are validated either way.
The consent text in `app/upload-form.tsx` names Groq, so update it too.
