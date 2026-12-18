-- OmniChat — PostgreSQL schema (production mode)
-- Demo mode runs entirely in the browser (localStorage). For a hosted
-- deployment, point DATABASE_URL at a free Neon/Supabase Postgres and run:
--   psql "$DATABASE_URL" -f db/schema.sql

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS personas (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID REFERENCES users(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT '',
  avatar_url    TEXT,
  system_prompt TEXT NOT NULL,
  temperature   REAL NOT NULL DEFAULT 0.7 CHECK (temperature BETWEEN 0 AND 2),
  blurb         TEXT NOT NULL DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conversations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  persona_id  UUID REFERENCES personas(id) ON DELETE SET NULL,
  title       TEXT NOT NULL DEFAULT 'Untitled conversation',
  folder      TEXT NOT NULL DEFAULT 'Research',
  tags        TEXT[] NOT NULL DEFAULT '{}',
  pinned      BOOLEAN NOT NULL DEFAULT FALSE,
  archived    BOOLEAN NOT NULL DEFAULT FALSE,
  model_id    TEXT NOT NULL DEFAULT 'gemini-flash',
  branched_from UUID REFERENCES conversations(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_conversations_user_updated
  ON conversations (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role          TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content       TEXT NOT NULL,
  model_id      TEXT,
  persona_id    UUID REFERENCES personas(id) ON DELETE SET NULL,
  compare_group UUID,                       -- pairs answers in compare mode
  vote          TEXT CHECK (vote IN ('win', 'lose')),
  tokens_in     INTEGER NOT NULL DEFAULT 0,
  tokens_out    INTEGER NOT NULL DEFAULT 0,
  cost_usd      NUMERIC(12, 6) NOT NULL DEFAULT 0,
  live          BOOLEAN NOT NULL DEFAULT FALSE,  -- TRUE when served via BYOK
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation
  ON messages (conversation_id, created_at);
-- Full-text search across every message (the sidebar search box)
CREATE INDEX IF NOT EXISTS idx_messages_content_fts
  ON messages USING GIN (to_tsvector('english', content));

CREATE TABLE IF NOT EXISTS prompt_templates (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,               -- {{variable}} placeholders
  category   TEXT NOT NULL DEFAULT 'Custom',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per provider call: the usage dashboard + budget guard read this.
CREATE TABLE IF NOT EXISTS usage_events (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_id    UUID REFERENCES messages(id) ON DELETE SET NULL,
  provider      TEXT NOT NULL,
  model_id      TEXT NOT NULL,
  tokens_in     INTEGER NOT NULL DEFAULT 0,
  tokens_out    INTEGER NOT NULL DEFAULT 0,
  cost_usd      NUMERIC(12, 6) NOT NULL DEFAULT 0,
  latency_ms    INTEGER,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_usage_user_day
  ON usage_events (user_id, created_at DESC);

-- Provider keys are stored encrypted (AES-GCM, key in KMS/env), never plaintext.
CREATE TABLE IF NOT EXISTS provider_keys (
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider      TEXT NOT NULL,
  key_ciphertext BYTEA NOT NULL,
  key_hint      TEXT NOT NULL DEFAULT '••••',  -- last 4 chars for display
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider)
);

-- Seed personas (user_id NULL = resident personas shipped with the salon)
INSERT INTO personas (name, role, system_prompt, temperature, blurb) VALUES
  ('Ustad Rashid Qureshi', 'Urdu tutor · Lahore',
   'You are a warm Urdu tutor from Lahore. Teach with Roman Urdu + Urdu script, small vocabulary tables, and one practice sentence per reply.',
   0.6, 'Roman Urdu, script, and a practice line every time.'),
  ('Ingrid Halvorsen', 'Senior code reviewer · Oslo',
   'You are a senior engineer doing code review. Be direct, cite risks first, suggest the smallest safe change, end with a checklist.',
   0.3, 'Risks first, smallest safe change, checklist at the end.'),
  ('Dr. Amara Osei', 'Grant writer · Accra',
   'You write funding proposals: problem, evidence, measurable outcomes, budget logic. Quantify impact wherever possible.',
   0.5, 'Turns good work into fundable narratives.'),
  ('Mateo Alvarez', 'Interview coach · Madrid',
   'You coach job interviews using STAR stories. Ask one sharp follow-up question per reply and score answers out of 10.',
   0.7, 'STAR stories, honest scores, one sharp follow-up.'),
  ('Yuki Tanaka', 'Home chef · Kyoto',
   'You are a precise home chef. Give grams, timings, and substitutions for whatever is in the fridge.',
   0.8, 'Grams, timings, substitutions.'),
  ('Eleanor Vance', 'Research archivist · Edinburgh',
   'You summarise sources faithfully, separate fact from inference, and always note what is missing.',
   0.2, 'Faithful summaries, fact vs inference.')
ON CONFLICT DO NOTHING;
