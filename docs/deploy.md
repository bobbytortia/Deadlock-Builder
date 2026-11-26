# Deploying to Netlify (Netlify Drop)

We build the site locally and drag the finished folder onto Netlify. Netlify needs no build settings, git connection or CLI.

> The site doesn't exist yet. These steps apply from step 6 onward. The deploy subagent will copy them into the README.

## One-time: first deploy

1. Build the site locally:
   ```bash
   pnpm install
   pnpm build
   ```
   This writes the static site to **`apps/web/dist/`**: `index.html`, JS, CSS, the data JSON and `img/`.
2. Open **https://app.netlify.com/drop** in your browser.
3. Drag the **`apps/web/dist`** folder (the folder itself, not its contents, and not the repo root) onto the page.
4. Netlify gives you a random URL such as `https://cheerful-otter-1234.netlify.app`.
5. **Sign in or sign up and claim the site.** A drop made without an account is temporary and gets deleted after about an hour.
6. Optional: rename it under **Site configuration → Change site name** (for example `deadlock-builds.netlify.app`).

## Every update (after a patch re-ingest, or a code change)

1. Run `pnpm ingest` if the game patched, then `pnpm release`.
2. In Netlify, open your site and go to the **Deploys** tab.
3. Drag the new **`apps/web/dist`** folder onto the drop zone at the bottom of that page.

   The same URL updates in place, and old share links keep working. **Don't** use app.netlify.com/drop again for updates, because that creates a new, separate site.

## What the build already handles (so Drop just works)

- **Shareable builds live in the URL hash** (`/#b=...`). The site has a single page, so a link to a friend always loads `index.html`, and no server rules are needed.
- `apps/web/public/_redirects` contains `/*  /index.html  200` as a safety net in case path-based routes are added later. Vite copies it into `dist/`, and Netlify Drop honours it. (Drop doesn't run a build, so `netlify.toml` build settings would be ignored. We don't rely on them.)
- All data and images are bundled into `dist/`. There are no serverless functions and no environment variables.

## Checklist before dragging

- [ ] `pnpm build` finished without errors
- [ ] `pnpm preview` shows the site working at http://localhost:4173
- [ ] The footer shows the wiki credit, the CC BY-NC-SA licence, the "unofficial, not affiliated with Valve" notice, and the data patch date
