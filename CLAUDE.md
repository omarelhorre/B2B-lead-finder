# CLAUDE.md — B2B Lead Finder

Self-hosted CLI: discover businesses → analyze their websites honestly → send
compliant, personalized **French** cold outreach offering web-dev services.

## Golden rules (never violate)

1. **Honesty.** The `{observation_réelle_spécifique}` in every email MUST come
   from real site analysis (`src/analysis/`). Never invent findings.
2. **No fabrication.** No made-up metrics, client counts, revenue, or testimonials.
   Social proof cites only real work (AQLUMA + freelance web dev).
3. **No spam tricks.** No deceptive headers, no spoofing, no filter evasion.
4. **Consent-respecting.** Only collect emails a business publishes on its own
   site. Honor suppression list + STOP replies. Every email carries a working
   opt-out and `List-Unsubscribe`.
5. **Rate-limited.** Daily cap + warm-up + per-domain cap enforced in
   `src/compliance/gate.ts` before any send.

## Stack

- TypeScript (ESM, strict), Node 20+, run via `tsx` in dev / compiled `dist/` in prod.
- Config: `.env` + zod validation (`src/config/`).
- No database — CSV files under `data/` are the source of truth.
- AI is pluggable (`src/ai/`): `claude-code` (spawns `claude -p`, no key) or `openai`.

## Commands

- `npm run dev -- <cmd>` — run CLI without building
- `npm run build && npm start -- <cmd>` — compiled run
- `npm run typecheck` / `npm test`
- CLI subcommands: `init`, `run [--dry-run]`, `status`, `export`, `unsubscribe`

## Data files (gitignored; only `*.example.csv` are committed)

- `data/leads.csv` — input: `business_name,website,country,city,niche`
- `data/outreach.csv` — send history / state
- `data/suppression.csv` — do-not-contact (bounces, STOP replies, manual)

## Architecture (see project plan)

`CSV → LeadSource → EmailExtractor → ComplianceGate → SiteChecker+PageSpeed →
AIProvider.analyzeSite → AIProvider.draftEmail → EmailSender → OutreachStore →
Telegram → sleep → ReplyDetector(IMAP)`

Key interfaces: `AIProvider` (`src/ai/types.ts`), `LeadSource` (`src/leads/types.ts`).
Both are factory-selected so new providers/sources drop in without touching the pipeline.
