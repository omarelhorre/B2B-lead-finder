# B2B Lead Finder

Self-hosted CLI that discovers businesses, analyzes their websites for **real,
honest** improvement opportunities, and sends personalized, **compliant** French
cold outreach emails offering web-development services.

> Built around three non-negotiables: honesty (every email cites a real
> observation from actual site analysis), compliance (suppression list, opt-out,
> rate limits, warm-up), and deliverability (legitimate SMTP, no spam tricks).

## Requirements

- **Node.js 20+** and npm
- A self-hosted **Postfix** SMTP server (or any SMTP you control)
- Optional: `claude` CLI (default AI backend, no API key) or an OpenAI API key

## Quick start

```bash
npm install
cp .env.example .env          # then fill in the values
npm run build

# copy sample data and edit with your real leads
cp data/leads.example.csv data/leads.csv

# see what would happen — nothing is sent, nothing is written
npm start -- run --dry-run
```

During development you can skip the build step:

```bash
npm run dev -- run --dry-run
npm run dev -- --help
```

## Commands

| Command | Description |
| --- | --- |
| `b2b init` | Interactive setup wizard (`.env` + data files) |
| `b2b run [--dry-run] [--limit n]` | Run the outreach pipeline |
| `b2b status` | Outreach stats from `data/outreach.csv` |
| `b2b export [--status s] [--out f]` | Export filtered outreach data |
| `b2b unsubscribe <email>` | Add an address to the suppression list |

## Data files

CSV files under `data/` are the source of truth (no database). Only
`*.example.csv` are committed; your real `data/*.csv` are gitignored.

- `data/leads.csv` — input: `business_name,website,country,city,niche`
- `data/outreach.csv` — send history / state
- `data/suppression.csv` — do-not-contact list

## Docker

```bash
docker compose build
docker compose run --rm b2b run --dry-run
```

## Compliance

Enforced in code before every send: suppression check, allowed-countries
(default `MA`), daily cap with warm-up, per-domain cap, dedup, `List-Unsubscribe`
header, and a working STOP opt-out. Website fetching respects `robots.txt`.
Only emails a business publishes on its own site are collected.

## Status

Phase 0 (scaffold) complete. See the project plan for the phased roadmap.
