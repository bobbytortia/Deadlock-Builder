# Home Banner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a banner above the hero picker at the bare address, with the site name, a tagline, four feature notes, the game-update date and a decorative strip of hero card art.

**Architecture:** A new `HomeBanner` component rendered by `App.tsx` in the same branch that shows `HeroPicker` (no hero chosen, not in Compare). `HeroPicker`'s heading drops from `h1` to `h2`.

**Tech Stack:** React 19, TypeScript strict, CSS modules, vitest + Testing Library.

**Spec:** `docs/specs/home-banner.md`

## Global Constraints

- Site name text: "Deadlock Build Maker", two-tone like `apps/web/src/shell/TopBar.tsx` ("Deadlock" + "Build Maker").
- Tagline: "Plan item builds for any hero and see the real numbers."
- Feature notes (title: description), plain text, in this order:
  - "Build calculator": "Every stat and damage number, worked out live."
  - "Best build and buy order": "The strongest items for your souls, step by step."
  - "Community builds": "Popular builds from real matches."
  - "Compare": "Two builds side by side."
- Date line: "Game data: update of 30 Nov 2026" for `gameUpdate` "2026-11-30", formatted in UTC.
- Banner is `<section aria-labelledby>` containing the page `h1`; not a `<header>`.
- Art strip is decorative: container `aria-hidden="true"`, images `alt=""`.
- Use existing tokens from `apps/web/src/styles`; no new dependencies, no ingest changes.
- ≤ 600 px: shorter banner, feature notes one per line, no horizontal scroll at 375 px.
- Respect `prefers-reduced-motion` for any transition.

## Review Focus

- Bad or missing `gameUpdate` (empty or not a date): the date line is left out rather than showing "Invalid Date".
- Heroes with no card image (`images.card` null): the strip skips them; it never shows the coloured name fallback tiles.
- A dataset with fewer heroes than the strip wants: renders what exists, no crash.
- Opening a shared build link (`#b=…`): no banner.
- Compare mode: no banner.

---

### Task 1: HomeBanner and wiring

**Files:**
- Create: `apps/web/src/components/HomeBanner.tsx`, `apps/web/src/components/HomeBanner.module.css`
- Modify: `apps/web/src/App.tsx` (render `<HomeBanner />` directly above `<HeroPicker …/>`), `apps/web/src/components/HeroPicker.tsx` (`h1` → `h2`)
- Test: `apps/web/src/test/home-banner.test.tsx` (new); update any existing test that relied on the picker's `h1`

**Interfaces:**
- Produces: `export function HomeBanner(): JSX.Element` (reads the dataset via `useData()`); `export function formatGameUpdate(iso: string): string | null` exported from `HomeBanner.tsx`.

- [ ] **Step 1: Write the failing tests** in `home-banner.test.tsx` (use `renderWithData` from `./utils`):
  - `shows the site name as the page heading`: `getByRole('heading', { level: 1 })` has accessible name matching `/Deadlock\s*Build Maker/`.
  - `shows the tagline and four feature notes in order`: tagline text present; a list inside the banner with 4 items whose text starts with the four titles in Global Constraints order.
  - `formats the game update date in UTC`: `formatGameUpdate('2026-11-30') === '30 Nov 2026'`; `formatGameUpdate('') === null`; `formatGameUpdate('nope') === null`; the banner shows "Game data: update of" followed by the fixture's formatted date.
  - `art strip is decorative and skips heroes without card art`: strip container has `aria-hidden="true"`; every `img` in it has `alt=""`; no `[data-testid="img-fallback"]` inside it; number of images ≤ number of fixture heroes with a card image.
  - `picker heading is now h2`: rendering `HeroPicker` gives `getByRole('heading', { level: 2, name: 'Choose a hero' })` and no `h1`.
  - In `app.test.tsx` (or wherever the app is rendered at the bare address): banner `h1` present with no hash; absent when a build hash for a hero is loaded and in Compare.
- [ ] **Step 2: Run** `pnpm --filter @dbm/web test -- home-banner` — expected FAIL (module missing).
- [ ] **Step 3: Implement** `HomeBanner`, its CSS, `formatGameUpdate` (parse `YYYY-MM-DD` as UTC; `Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })`; return `null` if not a valid date), the `App.tsx` wiring and the `HeroPicker` heading change. Strip: a deterministic spread of up to 8 heroes that have `images.card`, rendered as plain `<img alt="">` (not `Img`, so no fallback tiles), eager-loaded.
- [ ] **Step 4: Run** `pnpm --filter @dbm/web test` — expected all PASS; then `pnpm -r typecheck` — expected no errors.
- [ ] **Step 5: Commit** — `web: home banner above the hero picker`.

---

### Task 2: Skyline backdrop (spec amendment 2026-12-02)

**Files:**
- Create: `apps/web/src/components/skyline.svg` (or a `Skyline.tsx` inline-SVG component — builder's call; must be one self-contained asset, < 40 KB)
- Modify: `apps/web/src/components/HomeBanner.tsx`, `HomeBanner.module.css` (remove the portrait strip and `STRIP_SIZE`; add the backdrop; semi-transparent panel), `apps/web/src/App.tsx` only if the full-bleed backdrop needs a wrapper there
- Test: `apps/web/src/test/home-banner.test.tsx` (replace the art-strip tests)

- [ ] **Step 1: Tests** — `the skyline backdrop is decorative`: an element `[data-testid="home-skyline"]` exists inside the home page, has `aria-hidden="true"` and contains no text an accessibility query can find; `no hero portraits in the banner`: no `img` inside the banner section; existing tests for no banner on shared links / Compare still pass (and so no skyline there).
- [ ] **Step 2: Run** `pnpm --filter @dbm/web test -- home-banner` — FAIL.
- [ ] **Step 3: Draw and wire** the skyline per the amendment. Full-bleed (100vw) without causing horizontal scroll; fades to `--c-page` at the bottom; banner panel background ≈ 55–75% opaque panel colour with a light backdrop blur where supported.
- [ ] **Step 4: Run** `pnpm --filter @dbm/web test` and `pnpm -r typecheck` — PASS. Check no horizontal scroll at 375 px.
- [ ] **Step 5: Commit** — `web: skyline backdrop on the home page`.
