# Ability pass: count the abilities that score zero

Direction approved by the user on 2026-12-02 ("work on ability pass"): hand-check the uncounted abilities from their wiki pages, the same way the items were done (docs/specs/item-effects.md, docs/plans/2026-12-01-item-effects.md), with a data check afterwards.

## Why

- 72 of 176 abilities are `modelStatus: 'unmodelled'` (37 heroes). 40 have no damage row at all; 32 carry a partial row. The ingest auto-classifier could not read their damage props (bespoke props such as `FlareDamage`, `DPS` with a lifetime, `BonusDamage`, `WeaponDamageBonus`).
- Effect (docs/reviews/2026-12-02-best-build-scoring.md): spirit heroes' abilities are 1–5% of a recommended build, Best build returns gun builds for them, and a Spirit build for Celeste or Seven is carried by generic damaging items. The user reported this for Seven, Lady Geist and Celeste.
- The 69 `auto` abilities are counted, but most as one instant hit (review finding 2). They are checked in passing where the wiki page of the same hero is already being read; a full re-curation of them is not the goal.

## Goals

- Every one of the 72 abilities ends as one of:
  - **curated**: damage profiles (and conditions, assumptions, citations) written by hand from its wiki page, with the page revision recorded;
  - **no_damage**: page read, nothing to model, reason given;
  - **unmodelled (documented exception)**: the calculator cannot express it yet, reason given, and it stays in the Best build "Not counted yet" note.
- Ground-area abilities are marked `zone: true` so "Time in ground effects" (M42) applies to them.
- Best build's bound stays valid; "proven" stays truthful.
- Numbers are traceable: each curated ability cites the wiki page and revid, and new mechanics get M-sections and assumptions like the item pass.

## Non-goals

- No new images or UI redesign. The Build tab shows the new rows with the existing components.
- Not changing the fight model's rotation assumptions (A121), buff uptime or accuracy (review findings 3–4): separate work.
- Not re-curating all 69 `auto` abilities.

## Anti-goals

- Guessing numbers. A value not on the wiki page or in the dataset props is not invented; the ability is escalated instead.
- Copying wiki prose into the repo (page text stays in `.cache`; summaries are in our own words).
- Bypassing the wiki's Cloudflare challenge or disabling TLS verification.

## Approach (as the item pass)

1. **Fetch** the wiki page of each hero whose abilities are unmodelled (or each ability page, whichever the wiki has), through the existing API client, cached, with an index file in `data/`.
2. **Classify** every ability in a table (docs/ability-effects.md): pattern, props used, engine need, assumptions, proposed batch. **Gate:** the controller rules on every escalation and engine need before anything is curated; rulings that change what the user gets come back to the user.
3. **Engine additions** the table requires (expected candidates: multi-hit and channel damage, per-second damage with a lifetime, charges, damage that scales with a weapon stat, self-buffs that change the weapon). Each with mechanics, tests and bound soundness.
4. **Curate in batches**, each batch its own module so batches do not touch shared files, each reviewed against the wiki text.
5. **Re-ingest, data QA, optimiser soundness, docs.** Compare Best build before and after for the heroes the user named.

## Decided now

- Scope of self-buff abilities that change the weapon (e.g. `WeaponDamageBonus`, fire-rate buffs): classified in step 2; whether they are curated in this pass depends on what the bound needs (the bound's M40.1 precondition is "abilities carry no modifiers"). Ruled at the gate.
- Batches are organised by hero so one reader holds one hero's kit in mind.
- The existing curation registry (`packages/ingest/src/curation`, `abilities: {}`) is used; no second mechanism.

## Approaches considered

1. **Hand curation from wiki pages with a classification gate** (picked): proven on 99 items; accurate and traceable.
2. Smarter auto-classifier only: rejected, the 72 are a long tail of bespoke props (30+ distinct uncovered props, most used once).
3. Take ability damage from deadlock-api instead of the wiki: rejected for now; the project's data source and citations are the wiki, and the API has the same bespoke props.

## Left to the builders

- The exact pattern vocabulary of the table, batch boundaries, and engine API names, subject to the gate.
