# Spec: deploy readiness and README (step 6)

**Owner:** deploy subagent (haiku). **Reviewer:** architect.
**Goal:** `pnpm build` produces `apps/web/dist/`, which you can drag onto Netlify Drop and which works as-is. The README explains everything a
new person (or the user, after a game patch) needs.

Read first: `docs/deploy.md` (the agreed Netlify Drop flow), `docs/progress.md`, the root `package.json`, `apps/web/package.json`,
`apps/web/vite.config.ts` (read only), `data/LICENSE`, `LICENSE`.

## Tasks
1. `apps/web/public/_redirects` containing exactly `/*  /index.html  200`. Create `apps/web/public/` if missing, but never touch `apps/web/public/img/`.
2. Root `package.json` scripts: keep the existing ones. Add:
   - `"check": "pnpm -r typecheck && pnpm -r test"`
   - `"release": "pnpm check && pnpm build"`

   This is the one command to run before dragging `dist` to Netlify.
3. `README.md` at the repo root:
   - **What it is.** One paragraph, plus a note that it's unofficial and not affiliated with Valve.
   - **Quick start:** `pnpm install`, `pnpm dev` (http://localhost:5173).
   - **Project layout:** one line each for `packages/schema`, `packages/ingest`, `packages/engine`, `apps/web`, `data/`, `docs/`.
   - **Updating after a game patch:** `pnpm ingest`, then `pnpm release`, then deploy. Explain what ingest checks and that it fails loudly (link `docs/specs/ingest.md`). Mention `--offline`, `--no-crosscheck`, `--no-images`.
   - **Corporate networks:** if ingest fails with "TLS verification failed", your network is intercepting HTTPS. Run it from another network, or set `NODE_EXTRA_CA_CERTS=/path/to/your-org-root-ca.pem`. Never disable TLS verification.
   - **Deploying (Netlify Drop):** the steps from `docs/deploy.md`, condensed (first deploy, claiming the site, updating via the Deploys tab).
   - **How the numbers are calculated:** link `docs/mechanics.md` and `docs/assumptions.md`, and explain the "approximate" badge in two sentences.
   - **Licences:** code MIT (`LICENSE`); data CC BY-NC-SA 4.0 (`data/LICENSE`), derived from https://deadlock.wiki; images © Valve. Non-commercial use only.
4. Update the "Every update" section of `docs/deploy.md` to use `pnpm release` instead of `pnpm build`, and leave the rest unchanged.

## Verify (real commands, report the real output)
- `pnpm release` succeeds.
- `ls apps/web/dist` shows `index.html`, `assets/` and `_redirects`. `cat apps/web/dist/_redirects` shows the rule.
- `grep -c "deadlock.wiki" README.md` is ≥ 1.

## Rules
Stay inside the repo. No installs. Don't edit any file under `apps/web/src`, `packages/`, `data/` or `.claude/`.
