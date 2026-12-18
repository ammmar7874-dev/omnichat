<p align="center"><img src="https://omnichat-henna.vercel.app/logo.png" width="120" alt="OmniChat logo" /></p>

<p align="center"><a href="https://omnichat-henna.vercel.app"><img src="https://img.shields.io/badge/Live%20Demo-Vercel-000000?style=for-the-badge&logo=vercel" alt="Live demo" /></a> <img src="https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs" alt="Next.js" /> <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" /> <img src="https://img.shields.io/badge/Python-FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" /></p>

# OmniChat — the champagne salon for language models

**Live demo:** https://omnichat-henna.vercel.app  
**Demo login:** `demo@omnichat.app` / `demo1234` (prefilled on the login page; demo data only)

A multi-model chat workspace: **GPT, Claude, Gemini, Llama and Mistral at one
table**, with personas, side-by-side compare mode, honest token/cost metering,
and bring-your-own-key live streaming. Redesigned 2026-12-18 as a *fashion
editorial / champagne salon* — pearl ivory, espresso black, champagne gold,
deep plum sparingly, Instrument Serif italic display, magazine-cover landing
(masthead, cover lines, interview column), editorial model index with hover
portraits, persona portrait spread, subscription-card pricing, generated
gold crest logo (`public/logo.png`).

**Default engine is Live free AI** (Pollinations keyless endpoint,
`src/lib/free.ts`): real LLM answers with no key, serialised with a ~3.5s
queue gap because the anonymous tier is rate-limited, 45s timeout, honest
fallback to the demo engine. Every answer labels the actual engine that
wrote it — free answers are never presented as the named commercial model.
Compare mode: primary chair = free/BYOK, challenger = its BYOK key or the
demo engine, both labelled. Free/demo replies cost **$0.00**; only BYOK
replies carry list-price cost. Settings → Answering engine switches
free / my-own-key / demo, with a real free-connection test button.

> **Pattern credit:** the multi-model workspace concept follows the pattern
> popularised by [LibreChat](https://github.com/danny-avila/LibreChat) (MIT,
> ~48k stars). All code here is original — no LibreChat source was copied.

**Demo login:** `demo@omnichat.app` / `demo1234` · **Zero paid keys required.**

## What actually works

- **Streaming chat** with a real demo engine (no key needed): intent detection
  for maths (**computed exactly**, incl. percentages and USD→PKR), code
  (templated TypeScript/Python/SQL/Dart with review notes), extractive
  summarisation of pasted/attached text (sentence ranking, key terms),
  phrasebook translation (Urdu/Spanish/French/German), lists, email drafts,
  structured explanations.
- **Hand-rolled safe markdown**: code blocks with copy button + language label,
  tables, lists, quotes, bold/italic/inline code — rendered through React
  elements only, never `dangerouslySetInnerHTML`.
- **Model cellar**: 10 models with context window, $/1M in/out, speed/quality
  bars; switch model mid-conversation (history kept).
- **Compare mode**: one prompt → two models side by side (demo outputs differ
  by model speed/quality profile), vote for the winner, standings in Usage.
- **Personas**: 6 seeded residents (Urdu tutor, code reviewer, grant writer,
  interview coach, chef, archivist) with system prompt + temperature; create /
  edit / delete your own. Personas reshape demo answers and are sent as real
  system prompts in live mode.
- **Conversations**: folders, tags, pin, archive, rename, search across every
  message, branch from any message, edit & resend, regenerate, export
  `.md`/`.json`, import JSON, per-message tokens + running cost meter.
- **BYOK**: paste a Groq / Gemini (both free, no card) / OpenAI / Anthropic /
  Mistral key in Settings → replies stream live, browser → provider directly,
  with a clear demo/live badge and graceful fallback on error.
- **Attach** `.txt`/`.md` as context (word-count chip), **prompt library** with
  `{{variables}}`, **Cmd+K** palette, toasts with undo, settings (density,
  enter-to-send, default model) — all persisted in localStorage.
- **Usage dashboard**: 14-day token chart, per-model tokens/cost, compare
  win/loss standings.

## Stack

- **Frontend:** Next.js 15 + TypeScript + React 19, `globals.css`, `next/font`
  (Instrument Serif / Inter / JetBrains Mono). Minimal deps: next, react.
- **API routes:** `/api/health`, `/api/models`, `/api/conversations`, `/api/usage`.
- **Python gateway:** `services/api/` — FastAPI provider routing (OpenAI-compat
  / Gemini / Anthropic), SSE streaming at `POST /chat/stream`, token counting
  and per-reply pricing, offline demo fallback with zero keys.
- **Database:** `db/schema.sql` — PostgreSQL (users, conversations, messages
  with full-text search index, personas, prompt templates, usage events,
  encrypted provider keys) for free Neon/Supabase hosting.

## Run it (free)

```bash
npm install
npm run dev          # http://localhost:3000
```

Optional Python gateway:

```bash
cd services/api
pip install -r requirements.txt
uvicorn main:app --reload --port 8000   # GET /health, POST /chat/stream
```

## Honest scope

Demo mode is seeded/localStorage with zero keys — answers come from the
built-in engine described above, not from a hosted LLM. Live mode uses *your*
provider key from your browser. PostgreSQL schema is included for production
mode; the demo does not require a database.

## Architecture

- Next.js 15 (App Router) + TypeScript + React 19, hand-written CSS design system (no UI kit).
- Seeded demo state in the browser (`localStorage`) so the live demo runs with zero keys and zero cost; numbers on screen are computed from that data.
- Node.js API routes under the app's `api/` folder mirror the domain for health/stats/data checks.
- `db/schema.sql` (+ seed where present) is the PostgreSQL schema for a production deployment on a free tier such as Neon or Supabase.
- `services/api/` — optional Python FastAPI service (see below); the web demo does not depend on it.

## Getting started

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build
npm start          # serve the production build
npm run typecheck  # TypeScript check
```

No environment variables are required for the demo.

## License

MIT © 2026 Muhammad Ammar Amjad. See [LICENSE](LICENSE).

Pattern inspiration: LibreChat (MIT). Original code; no source copied.
