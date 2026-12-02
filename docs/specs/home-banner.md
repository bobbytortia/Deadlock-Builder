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

## Amendment 2026-12-02: skyline backdrop (approved)

The user asked for "a simple but cool background image that fits the deadlocks art style of their map / nyc", home page only.

- An original vector illustration (hand-authored SVG, nothing traced or copied from Valve art): 1920s New York at night. Layered art-deco tower silhouettes with setbacks and spires, rooftop water tanks, an elevated railway in the foreground, scattered warm-gold lit windows, a low fog band at street level, a faint moon behind thin cloud. Palette: the site's dark and gold tokens (`--c-page` #0f0d0b, `--c-panel` #17140f, `--c-gold` #c8a463).
- Placement: full viewport width behind the top of the home page (behind the banner), fading into the page background where the hero grid begins. The grid area stays clean.
- The banner panel becomes semi-transparent so the city shows through; text stays readable (contrast of title, tagline and notes must hold). As built (after a browser check): at ≥ 1280 px a left-to-right gradient, 85% panel colour behind the text column falling to ~12% at the right edge, no blur; below 1280 px, 85% behind the text with a near-clear band along the bottom where the skyline shows.
- The hero-portrait strip is removed (the grid below already shows the heroes).
- Phones: the scene is cropped to its centre and kept shorter.
- Still image; no animation. Decorative: hidden from assistive technology.
- Only on the home page (same branch as the banner): not on build screens, Compare or shared links.

Approaches considered: full-site dim backdrop (rejected for now by the user: "homepage for now"); skyline only inside the banner panel (rejected: user asked for a background, and a full-width scene reads better); raster/AI image (rejected: we hand-author original vector art, small and sharp at any size).
