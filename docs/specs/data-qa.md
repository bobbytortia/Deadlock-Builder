# Spec: data QA (runs after every ingest)

**Owner:** data-qa subagent (haiku). Read-only: you never edit repo files.
**Input:** `data/dataset.json`, `data/ingest-report.json`, `data/crosscheck-report.json`, `data/images.json`, `apps/web/public/img/`.
Raw source responses are in `packages/ingest/.cache/` if you need to look something up.

Write throwaway Node scripts in your own scratch directory (never inside the repo). Run them with `node`, and read the JSON with `JSON.parse(fs.readFileSync(...))`.

## Checks

| # | Check | Severity if failing |
|---|---|---|
| 1 | Counts: heroes = 44; abilities = 176; items = 156; levels = 36; `meta.crosscheck.damageMismatches` = 0 | blocker |
| 2 | Heroes `hero_baba` and `hero_artist` (Violet) are present | blocker |
| 3 | No item named in any way like Street Brawl or legendary; no item with cost 9999; no key `PropertyUpgrades` / `CorruptedUpgrades` anywhere in the file | blocker |
| 4 | Every hero: `weapon.bulletDamage > 0`, `roundsPerSecond > 0`, `clipSize > 0`; 4 distinct `abilityKeys` | blocker |
| 5 | Weapon oracle: `oracle.dps` vs `bulletDamage × bulletsPerShot × roundsPerSecond` (and `× bulletsPerBurst` when > 1). List every hero off by > 1%, with the numbers. These are **info** (bursts and charge weapons explain some). | info |
| 6 | `unit: 'unknown'` props: list key, owner and value | warning |
| 7 | Percent props with 0 < \|value\| < 1 (probably a fraction): list | warning |
| 8 | Seconds props > 300, or meters props > 200 (probably ms or game units): list | warning |
| 9 | `meters_per_second` props > 100 (probably game units/s): list | warning |
| 10 | Images: any null `image` / `images.card` / `images.icon`; any path in the dataset whose file is missing on disk; any file < 1 KB | warning; blocker if > 10% of items or abilities lack images |
| 11 | Two different owners pointing at the same image file | warning |
| 12 | Abilities with damage-type `cardType` props (`tech_damage` / `bullet_damage` / `melee_damage` with unit flat or per_second) but `modelStatus: 'no_damage'` | blocker |
| 13 | `modelStatus` counts for abilities and items; list every `unmodelled` key, with its `modelNotes` | info |
| 14 | Curated owners (Haze, Seven, Infernus abilities; the 9 curated items): each has ≥ 1 damage profile or modifier, and every one cites a `citation` | blocker |
| 15 | Items with a null description, or descriptions still containing `{g:` or `<span` | warning |
| 16 | Abilities with a null description | info |
| 17 | `meta.mixedBuilds`, plus any mechanics-drift warnings in `ingest-report.json` | info (repeat the warning text) |
| 18 | Spot-check 5 random items and 5 random abilities: compare 3 numeric props each with the raw cached `Data:ItemData.json` / `Data:AbilityData.json` values | blocker on mismatch |

## Report format
One section per check that found something, each a markdown table with columns `severity | location | value | reason`.
Skip checks that passed, but list their numbers in a final line: `Passed: 1, 2, 3, ...`.
End with exactly one line: `VERDICT: PASS` (no blockers) or `VERDICT: FAIL (<n> blockers)`.
