# Wexfordfin — Repo Knowledge

## Project
- Vite + React + TypeScript banking front-end, Express + Postgres backend (`server/`), package manager: pnpm.
- Brand: **Wexfordfin** (formerly Novacrest — rebrand completed in commit 9af29cc).
- Repository: https://github.com/jeffbanks22/online-banking (moved from `olybless89-cyber/Wexfordfin` on 2026-12-30).
- Build: `pnpm install --frozen-lockfile=false` then `pnpm exec vite build` (the `pnpm build`/`pnpm dev` scripts are intentionally disabled; use `pnpm lint` to check).
- `pnpm install` may trigger a Corepack prompt — export `COREPACK_ENABLE_DOWNLOAD_PROMPT=0` and pipe `yes`.

## Deployment (important)
- Live site: https://wexfordfin.com — a Render web service that runs the Express API and serves the prebuilt SPA from `server/client`.
- Repository move 2026-12-30: source now lives at `jeffbanks22/online-banking`; reconnect the Render service to this repo before the next deploy.
- The Cloudflare Pages project (`wexfordfin.pages.dev`) also exists; its deployment wiring is unverified. The live domain resolves to the Render service.
- `server/` is the API. `npm run build` compiles TypeScript to `server/dist`; `npm start` runs `node dist/index.js`.
- After any frontend change, rebuild and sync the bundle the Express server serves:
  `COREPACK_ENABLE_DOWNLOAD_PROMPT=0 corepack pnpm exec vite build && rm -rf server/client/assets && cp -r dist/assets server/client/ && cp dist/index.html server/client/index.html`
- `VITE_API_BASE_URL` is intentionally empty so the SPA calls the API on its own origin. Vite dev proxies `/api` to `localhost:8080`.
- If `DATABASE_URL` is missing or unreachable, the API falls back to an embedded PGlite database (default `server/.data/pglite`, override with `PGLITE_DATA_DIR`). The fallback is ephemeral on Render, so register an account again after a redeploy; `POST /api/auth/bootstrap-admin` creates the first admin on an empty database.
- Incident 2026-12-30: `https://wexfordfin.com/api/auth/login` returned 502/503 while `/healthz` was 200. The Express process was dying on async Postgres errors (Express 4 does not forward rejected promises). Fixed with `express-async-errors` plus the PGlite fallback; `/healthz` now pings the database and returns 503 when it is unreachable.

## Branding locations
- Front-page slider: `src/components/sections/BankingSlider.tsx` + `public/images/hero/branded/slide-0*.jpg` (local, clean, with WEXFORDFIN watermark overlay).
- Logo is text-based ("Wexford" white + "fin" blue) in `Header.tsx` / `Footer.tsx`; `public/images/logo/*.svg` are unused TailAdmin template assets.
- OG image: `public/images/og-image.jpg` (generated 1200x630), meta tags in `index.html`.

## Known issues (E2E audit 2026-08-21, fixed in uncommitted branch)
- ~~`banking-ops` has NO caller-auth check~~ → **FIXED**: function now requires `auth.getUser()`; user actions (`internal_transfer`, `external_transfer`) demand `body.user_id === caller.id`; admin actions (`admin_fund`, `place_hold`, `release_hold`, `approve_deposit`, `approve_withdrawal`) demand `profiles.role === 'admin'` (same pattern as `admin-create-user`).
- ~~External wire bypassed edge function (false ledger entries)~~ → **FIXED**: `TransferPage.executeExternalTransfer` now invokes `banking-ops`; server moves balances and returns the reference for the receipt.
- ~~ProtectedRoute switched admins/users between `/admin` and `/dashboard`~~ → **FIXED**: no more forced role redirects; non-admins hitting `/admin` get an inline 403 page; login routes admins→`/admin` and users→`/dashboard` explicitly.
- Responsive/CWC audit: all public + dashboard pages pass at 375px and 320px (no horizontal overflow; tables use `overflow-x-auto`).
- **Deployment pending**: to make the `banking-ops` fix live you must redeploy the function: `npx supabase functions deploy banking-ops --project-ref donxmjgaxoobdarhqaey` (needs `SUPABASE_ACCESS_TOKEN`).
- Test accounts: `e2e.browser@wexfordfin.dev` and `e2e.bob@wexfordfin.dev` (both `TestPass123!`).
