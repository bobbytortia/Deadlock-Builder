# Home banner

Approved by the user on 2026-12-02 (small change; short design).

## Intent

The bare address shows only "Choose a hero" and a grid of hero cards. The user wants a proper home page that looks better than that, but the hero grid stays the main thing: "mostly just have a banner". Visitors mostly come to build for a hero they already have in mind; the banner gives the site a front door and says what it can do.

## Goals

- A banner above the hero picker at the bare address (no hero chosen, not in Compare).
- Large site name "Deadlock Build Maker" (same two-tone styling as the top bar: "Deadlock" + "Build Maker").
- One-line tagline: "Plan item builds for any hero and see the real numbers."
- Four short feature notes, plain text (not buttons, since every feature needs a hero first):
  - Build calculator: every stat and damage number, worked out live.
  - Best build and buy order: the strongest items for your souls, step by step.
  - Community builds: popular builds from real matches.
  - Compare: two builds side by side.
- The date of the game update the data comes from, from `dataset.meta.gameUpdate`, shown as "Game data: update of 30 Nov 2026" (formatted in UTC so it never shifts a day).
- Background: a faded, darkened strip of hero card art (already in the dataset), under a dark-to-transparent gradient so the text stays readable. Purely decorative: hidden from assistive technology.
- Phones (≤ 600 px): shorter banner, feature notes stack one per line, fewer portraits.

## Non-goals

- No new images or ingest changes (no splash art).
- No router or new URL. Shared links (`#b=…`) still open straight into the build; the banner shows only where the picker shows.
- No change to search or the hero grid behaviour.

## Anti-goals

- The banner must not push the hero grid far below the fold on desktop: keep it compact (roughly 220–280 px tall on desktop).
- No motion that ignores `prefers-reduced-motion`.

## Approaches

1. **Banner with card-art strip over the existing picker** (picked). Uses images we already ship; small, self-contained change.
2. Wide splash-art hero image: would need new images pulled from the wiki in ingest. Rejected: much bigger change for a banner.
3. Feature-led landing page with the grid lower down: rejected by the user ("mostly just a banner").

## Decided

- The banner holds the page's `h1` ("Deadlock Build Maker"); the picker's "Choose a hero" becomes an `h2`. The picker keeps its intro line and search.
- The banner is a `<section aria-labelledby>`, not a `<header>` (the top bar already has the `banner` landmark).

## Left to the builder

- Which and how many portraits make up the strip (deterministic; spread across the roster).
- Exact spacing, gradient and type sizes, using the existing tokens in `apps/web/src/styles`.
