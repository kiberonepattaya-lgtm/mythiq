# omniverse-server

Optional server for the MYTHIQ **Research Lab**. A Cloudflare Worker with three endpoints.

**Status: written and unit-tested, NOT deployed, NOT run against real services.**
The Research Lab on the site works without it (you do the looking, the Lab keeps notes).

## Endpoints

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/health` | Liveness and configuration check. Extra details only with a valid key. |
| POST | `/api/fetch` | `{"url": "https://..."}`. Fetches one public page (honours robots.txt) and returns extracted text, headings, links and forms. |
| POST | `/api/analyse` | `{"extracted": {...}, "checklistQuestionIds": [...]}`. Asks the Anthropic API to answer Lab questions from the extracted evidence only. |

Every request except a plain health check needs the header `X-Mythiq-Key: <SERVICE_KEY>`.

## Setup

```bash
cd omniverse-server
bun install
bun test                       # unit tests
bun run typecheck
cp .dev.vars.example .dev.vars # then fill in real values (git-ignored)
bun run dev                    # wrangler dev
```

Deploy: `wrangler secret put SERVICE_KEY`, `wrangler secret put ANTHROPIC_API_KEY`, set `ALLOWED_ORIGIN` in `wrangler.toml`, then `bun run deploy`.
Secrets go ONLY in Worker secrets. Never in the repo, never in the frontend.

## Security model

- **Auth:** shared `SERVICE_KEY` (at least 24 characters), compared in constant time. Wrong keys cost extra rate-limit tokens.
- **CORS:** exactly the origins in `ALLOWED_ORIGIN`. `*` and values with paths are refused, and the server reports "not configured" instead of opening up.
- **URL guard:** only `http(s)` on ports 80/443. No credentials in URLs, no IP literals in any notation, no single-word or reserved hosts (`.local`, `.internal`, `localhost`...), no wildcard-DNS services, no cloud metadata names. Every redirect hop is checked again.
- **Known limit:** a Worker cannot resolve DNS first, so a public name that secretly points to a private address cannot be detected here. This relies on Cloudflare not letting Workers reach private ranges.
- **robots.txt:** fetched and obeyed before every page (most specific group, longest rule wins). If robots cannot be read, the page is not fetched.
- **Limits:** body size, timeouts, redirect count, content types (`text/html`, `text/plain`, `application/xhtml+xml`).
- **Rate limit and cost cap are in memory**, per Worker instance. They are best effort, not a hard guarantee.

## Cost notes

`/api/analyse` is the only paid call. `DAILY_COST_CAP_USD` blocks a call when its worst case (two attempts) would pass the cap; `0` disables analysis.
The two prices in `wrangler.toml` are placeholders. Look up your model's current price and set them yourself.
