# AGENTS.md — coffe-mate

Cloudflare Worker PWA for two people to take a break together without interrupting each other ("two-key launch"). Stack: TypeScript (strict), Wrangler 4, Cloudflare Workers + KV, static assets, Telegram Bot API for match notifications.

## Layout

```
src/
  index.ts     Worker entry: routing, /api/* handling, asset fallback
  types.ts     Env, UserId, UserState, BreakState, API view types, ToggleAction
  auth.ts      Bearer token auth (timing-safe SHA-256 compare)
  state.ts     KV state machine + status response shaping
  notify.ts    Telegram sendMessage on match (best-effort, never throws)
public/        PWA frontend (vanilla JS, no build step) + sw.js + manifest
scripts/
  generate-env.mjs  generates TOKEN_A/TOKEN_B into .env (mode 0600)
```

## Commands

- `npm run typecheck` — `tsc --noEmit` (strict, noUncheckedIndexedAccess). Run before any change ships.
- `npm run dev` — `wrangler dev` (local). Open `http://localhost:8787/?key=<TOKEN>` per user.
- `npm run deploy` — `wrangler deploy`.
- `npm run env:generate` (or `-- --force`) — regenerate tokens into `.env`.
- Cloudflare CLI binary: `/Users/ferdem/.bun/bin/cf` (see cf-cli skill). Wrangler is the project's actual deploy tool.

No test suite exists. New non-trivial logic gets a small self-check/assert; don't add a framework.

## Architecture

Single KV key `break_state` holds `{ users: {userA,userB: {ready,since,status}}, lastMatchAt }`. `status` is one of `USER_STATUSES` (`working|eating|sleeping|reading|coffee`), orthogonal to `ready`; toggle resets keep each user's status. `toggleUserBreak` implements the state machine:

- me.ready → cancel (silent, no notify)
- !me.ready && partner.ready → match: reset BOTH users to ready=false, set lastMatchAt=now, notify via Telegram
- else → arm: set me.ready=true, since=now (silent)

On match, `index.ts` calls `ctx.waitUntil(sendBreakMatchNotification(env))`. Notification is best-effort: missing `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID` logs a warning and returns; network/HTTP errors are logged, never thrown.

KV parse failures fall back to `createDefaultState()` with a warning. `parseBreakState` validates shape strictly.

## API

- `GET /api/status` → `{ me, partner, lastMatchAt }` (each user: id, name, ready, since, status).
- `POST /api/status` with body `{"status":"working|eating|sleeping|reading|coffee"}` → same view; unknown status or bad JSON → 400.
- `POST /api/toggle` → above + `action: "armed"|"cancelled"|"matched"`.
- Auth: `Authorization: Bearer <token>`; token compared (SHA-256 + timingSafeEqual) against `TOKEN_A`/`TOKEN_B`. Unknown token → 401. `/api/*` runs Worker first (`run_worker_first`); everything else served from `ASSETS`.

Names come from `[vars] NAME_A`/`NAME_B` (wrangler.toml), default "Kullanıcı A/B".

## Env / secrets

- Secrets (via `wrangler secret put` or `.dev.vars`/`.env` locally): `TOKEN_A`, `TOKEN_B`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`.
- Vars (wrangler.toml `[vars]`): `NAME_A`, `NAME_B`.
- Binding: `BREAK_KV` (KV namespace id must be filled in wrangler.toml), `ASSETS`.
- Local dev reads `.dev.vars` (gitignored). Note: repo currently ships `.env.example`, not `.dev.vars.example`; README still references the old name — keep in mind.

## Frontend contract

`public/app.js` stores token in `localStorage` under `async_break_token`; bootstraps from `?key=` then `history.replaceState`s to `/`. Polls `/api/status` every 15s when visible. Treats 401 as session loss (clears token, shows lock view). Do not change storage key or URL param without updating both sides.

## Conventions

- Keep `Env`/types in `src/types.ts`; import with `import type`.
- Strict TS: `noUncheckedIndexedAccess` — guard indexed access.
- JSON responses via `jsonResponse` with `Cache-Control: no-store`.
- Error handling: Worker catches per-request and returns 500 JSON; notify never throws.
- No new dependencies for a few lines; prefer platform APIs (crypto.subtle, fetch).
- Atomic commits (see atomic-commits skill).

## Security notes

- Tokens are the only auth; never log or echo them. Timing-safe compare hashes both sides (no length leak beyond hash).
- `?key=` is scrubbed from URL immediately; don't add logging that captures query strings.
- KV state is shared/global (single key) — no per-user isolation; both tokens map to the same state. Don't introduce per-user KV keys without redesigning.

## Skills / hints

- `$HOME/.bun/bin/cf` for Cloudflare CLI
- atomic-commits skill
- `cf-cli`, `cloudflare`, `workers-best-practices`, `workers-development` skills
- use `threejs-*` skills for threejs development.

## Known gaps / risks

- No tests; state machine edge cases (concurrent toggles, KV eventual consistency) unverified.
- README references `.dev.vars.example` which was renamed to `.env.example` (commit cdc4923) — doc drift.
- `wrangler.toml` ships `id = "replace-with-kv-namespace-id"` placeholder; deploy will fail until set.
- Telegram notification is fire-and-forget via `waitUntil`; if Worker is killed early, notification may be lost (acceptable per design).
