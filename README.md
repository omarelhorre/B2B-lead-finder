# B2B Lead Finder

Self-hosted CLI that discovers businesses, analyzes their websites for **real,
honest** improvement opportunities, and sends personalized, **compliant** French
cold outreach emails offering web-development services.

> Three non-negotiables, enforced in code (not just prompts):
> **honesty** — every email cites a real observation from actual site analysis;
> **compliance** — suppression list, working opt-out, rate limits, warm-up;
> **deliverability** — legitimate SMTP, no HTML, no tracking pixel, no spam tricks.

---

## 1. Requirements

- **Node.js 20+** and npm
- A **Postfix** (or any SMTP server you control) for sending
- An AI backend — pick one:
  - **Claude Code CLI** (`claude` on your PATH) — the default, no API key, or
  - an **OpenAI API key**
- Optional: a Telegram bot (notifications), an IMAP mailbox (reply detection)

> **No Node installed?** On this machine Node 20 lives in `~/.local/node` and the
> PATH line was added to `~/.zshrc`, so a normal terminal already has `node`/`npm`.
> Elsewhere, install Node 20+ however you like (nodesource, nvm, your package
> manager) and continue.

---

## 2. Install & build

```bash
npm install        # install dependencies
npm run build      # compile TypeScript to dist/
npm test           # optional: run the 130 unit tests
```

You can invoke the CLI three ways — pick whichever you prefer:

```bash
# a) compiled
node dist/index.js <command> [options]

# b) as the `b2b` command (registers the bin globally for your user)
npm link           # once
b2b <command> [options]

# c) dev mode, no build step (runs the TypeScript directly via tsx)
npm run dev -- <command> [options]
```

The rest of this guide uses `b2b <command>`; substitute `node dist/index.js` or
`npm run dev --` if you didn't `npm link`.

---

## 3. Configure

### The easy way — interactive wizard

```bash
b2b init
```

It asks for your identity, SMTP, AI backend, compliance limits, your **real**
social-proof line, and (optionally) Telegram/IMAP, then writes `.env` and seeds
`data/leads.csv`. Run it in a real terminal (it needs an interactive TTY).

### The manual way

```bash
cp .env.example .env
# then edit .env
```

**Key settings** (see `.env.example` for the full list with comments):

| Variable | What it is |
| --- | --- |
| `SENDER_NAME`, `SENDER_EMAIL`, `SENDER_COMPANY` | Your identity (From / signature). **Required.** |
| `SENDER_REPLY_TO`, `SENDER_PHONE` | Optional reply-to and phone |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | SMTP server (`127.0.0.1`/`587`/`false` for local Postfix). **Required.** |
| `SMTP_USER`, `SMTP_PASS` | Leave empty if Postfix relays locally without auth |
| `AI_PROVIDER` | `claude-code` (default, no key) or `openai` |
| `OPENAI_API_KEY`, `AI_MODEL` | Only when `AI_PROVIDER=openai` (`gpt-4o-mini` default) |
| `CLAUDE_CODE_BIN` | Path/name of the Claude CLI (default `claude`) |
| `ALLOWED_COUNTRIES` | ISO codes, comma-separated (default `MA`) |
| `DAILY_CAP`, `WARMUP_START`, `WARMUP_INCREMENT` | Daily send cap and warm-up ramp (20 / 5 / +3/day) |
| `PER_DOMAIN_CAP` | Max emails to one domain, ever (default 2) |
| `MIN_DELAY_MS`, `MAX_DELAY_MS` | Randomized pause between sends (45s–120s) |
| `SENDER_SOCIAL_PROOF` | **Real, citable** prior work. Quoted verbatim in emails. |
| `CALL_WINDOW` | Call slot offered in the email (default `9h–midi`) |
| `MAX_WORDS` | Hard cap on email length (default 120) |
| `PAGESPEED_API_KEY` | Optional — raises PageSpeed rate limits |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Optional notifications |
| `IMAP_HOST`, `IMAP_PORT`, `IMAP_SECURE`, `IMAP_USER`, `IMAP_PASS` | Optional reply detection |

`.env` is gitignored — it is never committed.

### Prepare your leads

Edit `data/leads.csv` (the wizard seeds it from the example):

```csv
business_name,website,country,city,niche
Boulangerie Atlas,https://boulangerie-atlas.ma,MA,Casablanca,boulangerie
Garage El Amine,http://garage-elamine.ma,MA,Rabat,automobile
```

Only `business_name` and `website` are required; rows with a missing name or an
unparseable website are skipped with a warning.

---

## 4. Run it

**Always dry-run first** — it does everything except send and write history:

```bash
b2b run --dry-run
```

You'll see, per lead: the extracted email, the compliance decision, the real
finding chosen, and a preview of the drafted email (subject + word count).
Nothing is sent and `data/outreach.csv` is not touched.

When you're happy, send for real:

```bash
b2b run
```

`run` options:

| Flag | Effect |
| --- | --- |
| `--dry-run` | Preview only — no send, no history written |
| `--limit <n>` | Process at most `n` leads this run |
| `--pagespeed` | Also run Google PageSpeed checks (slower; off by default) |

On a real run the tool also does a **deliverability pre-flight** (SPF/DKIM/DMARC
DNS check) and, if IMAP is configured, **polls for replies** afterward. Press
`Ctrl-C` to stop gracefully — it finishes the current lead, then exits.

---

## 5. All commands

| Command | Description |
| --- | --- |
| `b2b init` | Interactive setup wizard (writes `.env`, seeds `data/leads.csv`) |
| `b2b run [--dry-run] [--limit n] [--pagespeed]` | Run the outreach pipeline |
| `b2b status` | Stats: counts by status, reply rate, suppression size, today's cap |
| `b2b export [--status s] [--out f] [--format csv\|json]` | Export outreach data (optionally filtered) |
| `b2b unsubscribe <email> [--reason text]` | Add an address to the suppression list |
| `b2b --help` / `b2b --version` | Usage / version |

Global: `--log-level debug\|info\|warn\|error` (default `info`).

Examples:

```bash
b2b status
b2b export --status replied --out replies.csv
b2b export --status sent --format json
b2b unsubscribe client@example.ma --reason "requested by phone"
b2b run --dry-run --limit 3
```

---

## 6. How a run works

```
data/leads.csv
  → discover lead
  → extract a published email   (homepage + /contact, /contactez-nous, …; robots.txt respected)
  → COMPLIANCE GATE             (suppression → country → dedup → daily cap → per-domain cap)
  → analyze the site            (HTTPS, viewport, meta, copyright, CTA, + optional PageSpeed)
  → pick ONE real observation   (AI; skipped entirely if there are no real findings)
  → draft a <120-word French email  (AI, with template fallback; compliance footer always appended)
  → send via SMTP               (List-Unsubscribe header, plain text, no tracking)
  → record in data/outreach.csv
  → notify Telegram (if enabled)
  → randomized delay → next lead
  → after all leads: poll IMAP for replies (if enabled)
```

The gate runs **before** the expensive analysis, so suppressed/capped/duplicate
leads cost nothing. If a site has no real problems, the lead is **skipped** — the
tool never invents a reason to reach out.

---

## 7. Deliverability — do this before sending at scale

Cold email from a domain without proper DNS lands in spam. On your **sending
domain**, set up:

- **SPF** — a `v=spf1 …` TXT record authorizing your server
- **DKIM** — sign outgoing mail in Postfix (e.g. OpenDKIM) and publish the key;
  set `DKIM_SELECTOR` in `.env` to match your selector
- **DMARC** — a `_dmarc` TXT record (`v=DMARC1; p=none` to start)

`b2b run` prints a pre-flight report (`SPF=ok DKIM=ok DMARC=ok`) and warns if
SPF/DMARC are missing. It's advisory — it never blocks the send.

Also: warm up. Defaults start at **5 emails/day**, +3/day up to `DAILY_CAP`.
Keep it slow on a new domain.

---

## 8. Data files

CSV files under `data/` are the source of truth (no database). Only
`*.example.csv` are committed; your real `data/*.csv` are gitignored.

- `data/leads.csv` — input: `business_name,website,country,city,niche`
- `data/outreach.csv` — send history / state (`sent`, `replied`, `bounced`, `failed`, `opted_out`)
- `data/suppression.csv` — do-not-contact list (bounces, STOP replies, manual adds)

Replies containing `STOP` (and common FR/EN opt-out phrasings) are auto-added to
the suppression list and the record is marked `opted_out`.

---

## 9. Docker

```bash
docker compose build
docker compose run --rm b2b run --dry-run
docker compose run --rm b2b status
```

`docker-compose.yml` mounts `./data` and reads `.env`. To reach a Postfix running
on the Docker host, set `SMTP_HOST=host.docker.internal` in `.env`.

---

## 10. Troubleshooting

- **“Invalid configuration in .env”** — a required field is missing/mistyped. The
  error lists exactly which ones. Copy `.env.example` and fill it in.
- **`ERR_TTY_INIT_FAILED` on `init`** — you ran it without an interactive
  terminal. Run `b2b init` directly in your shell.
- **“Failed to spawn Claude CLI”** — `claude` isn't on PATH. Set `CLAUDE_CODE_BIN`
  to its full path, or switch to `AI_PROVIDER=openai`.
- **“SMTP verify failed”** — check `SMTP_HOST`/`SMTP_PORT`/credentials; confirm
  Postfix is running and accepts your connection.
- **Emails go to spam** — set up SPF/DKIM/DMARC (section 7) and warm up slowly.
- **A lead was skipped** — the run log says why (`no_email`, `suppressed`,
  `already_contacted`, `daily_cap`, `domain_cap`, `no_findings`, `unreachable`).

---

## 11. Development

```bash
npm run dev -- <command>   # run from source (tsx), no build
npm run build              # compile to dist/
npm run typecheck          # type-check only
npm test                   # run unit tests (vitest)
npm run test:watch         # watch mode
```

The pieces are pluggable behind interfaces: `LeadSource` (add new lead sources),
`AIProvider` (swap AI backends), and injectable `fetch`/transport/resolver
throughout, which is what keeps the suite fast and hermetic.
