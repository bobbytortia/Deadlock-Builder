# Item effects (procs, actives, conditional bonuses): design

Status: draft for approval (2026-12-01). Project 1 of 2. Project 2, the build optimiser and item breakdown, builds on it
and gets its own design.

## 1. Intent

The calculator counts every item's flat stats (weapon damage %, fire rate, spirit power and so on) and the category
investment bonuses, but not the damage an item deals itself or the bonuses that only apply in some situations. 78 of 156
items are marked `unmodelled`: their own damage is shown only as a list of scaled values with an "approximate" badge.

The user wants a build optimiser that finds the highest-damage build (project 2). It can only be right if every item's
damage is counted, so this project models them first. The calculator becomes more accurate on its own along the way.

## 2. Goals, non-goals, anti-goals

**Goals**
- Every one of the 78 `unmodelled` items ends up either **curated** or **no_damage**:
  - curated: a hand-written curation entry citing its wiki page and revision, with hand-checked tests;
  - no_damage: only when its page confirms it has no damage effect and no damage-relevant bonus, with that reason in
    `modelNotes`.
- These effects are counted:
  - **on-hit procs**, e.g. Tesla Bullets, Mystic Shot, Spirit Strike, Mystic Burst;
  - **build-ups**, e.g. Toxic Bullets, Silencer, Inhibitor;
  - **conditional bonuses** that depend on distance, target health, headshots, the first bullets of a magazine, or
    stacks: e.g. Close Quarters, Long Range, Point Blank, Headshot Booster, Headhunter, Opening Rounds, Hollow Point,
    Intensifying Magazine, Berserker;
  - **damaging actives**, e.g. Alchemical Fire, Capacitor, Decay, Cold Front, Arctic Blast, Split Shot, Phantom Strike;
  - **bonuses to abilities**, e.g. Lightning Scroll, Mystic Reverb, Arcane Surge, Surge of Power, Spirit Burn;
  - **amps and shred**, e.g. Tankbuster, Cursed Relic, Escalating Exposure, Spirit Shredder;
  - **indirect effects:** cooldown and duration items that change ability damage over time.
- Each curated item has at least one test: a hand-computed number for a fixed hero and build, checked by the engine.
- The calculator's results and breakdown show item damage as their own rows (for example "Toxic Bullets bleed"), with
  traces, as abilities already do.

**Non-goals**
- Healing, lifesteal, shields, movement, slows, stuns and silences: they do no damage. Survivability is project 2.
- The optimiser and buy order (project 2).
- The remaining `auto` hero abilities (Haze, Seven, Infernus curation deferred earlier) stay as they are. They get
  their own pass later.
- Street Brawl variants (Enhanced, Corrupted).

**Anti-goals**
- **Invented formulas.** Every curated effect cites its wiki page and revision. Where the page doesn't settle a detail,
  the code carries `// ASSUMPTION(A<n>):`, the assumption goes in `docs/assumptions.md`, and the number carries the
  approximate badge.
- **Counting a conditional bonus as always on** without saying so. Conditional bonuses follow the user's settings, or a
  stated default.
- **Breaking the existing tests,** the frozen snapshot tests, or share links.

## 3. Constraints

- **Source of truth:** each item's wiki page, read at a pinned revision. The page text is fetched through the MediaWiki
  API (`prop=revisions&rvprop=ids|content&rvslots=main`, as the ingest now does), so it is cached and reproducible.
  - Fetching needs a normal connection: the hotspot, or the certificate route.
  - The research reads the cached copies.
  - Page text stays in the git-ignored cache. Curation files hold citations and the derived numbers, not copied prose.
- **The rules stay the same:** TS strict, tests first, fail loudly, ≤ 1 request/s, and the descriptive User-Agent.
- **Damage amps:** amp items follow assumption A22 (the old amp model), because the wiki hasn't published the
  2026-11-26 formula. Each one notes that it rests on A22.
- **Data shape changes stay backward-compatible:** the frozen `testdata/dataset-2026-11-26.json` must still parse.
- **Speed:** the optimiser needs a full build scored in about 0.05 ms today. Added effects must keep a 12-item build
  under 0.5 ms (benchmark in §8).

## 4. Approaches considered

1. **Curation files on the existing engine, plus a few new engine features (chosen).** Most items fit the existing
   profile kinds: instant, dot, pulse, percent_health, on_hit_proc, build_up, and conditions with toggles and stacks.
   New engine features are added only for patterns that don't fit (§6). This builds on what is tested and keeps every
   number traceable.
2. **A generic effect scripting language** (items describe themselves in a mini-language). More flexible, but a big new
   surface to test, and it hides the maths from review. Rejected.
3. **Reading the community API's item data instead of the wiki.** Same values, but the wiki is the project's source of
   truth and has the explanatory notes ("bleed ticks every half-second"). Rejected; the API stays a cross-check.

## 5. Process

1. **Fetch:** a new ingest mode, `pnpm ingest --item-pages`, fetches the 78 item pages at their current revision into
   the cache and writes a small index (`data/item-pages.json`: key → page, revid). This is one run on the hotspot, at
   about 2 minutes.
2. **Classify:** each item gets a pattern from §6, or `no_damage` with a reason. This is written to a table in
   `docs/item-effects.md` and reviewed by the architect before modelling starts.
3. **Model** in batches by pattern: a curation file per item (`packages/ingest/src/curation/items/<key>.ts`), with
   source page and revid, damage profiles, modifiers, conditions and notes. New engine features land first, each with
   its own tests.
4. **Test:** per item, a hand-computed case for a fixed hero, boons and build, in the style of the existing R-cases.
5. **Release:** re-run the ingest (the curation is applied at ingest), run data-qa, check in the browser, and confirm
   the community stages and calculator now show item damage.

## 6. Patterns and engine additions

| Pattern | Engine support | Examples |
|---|---|---|
| On-hit proc with chance or cooldown | `on_hit_proc` exists (A11) | Tesla Bullets, Mystic Shot, Lucky Shot, Spirit Strike |
| Proc on ability damage | `on_hit_proc` trigger `ability_damage` exists | Mystic Burst, Spiritual Overflow |
| Build-up then effect | `build_up` exists | Toxic Bullets, Silencer, Inhibitor |
| Damaging active with a cooldown | `instant`, `dot` and `pulse` with a cooldown exist | Alchemical Fire, Capacitor, Decay, Cold Front |
| % of health damage | `percent_health` exists | Tankbuster, Decay |
| Chains and extra targets | `extraTargets` exists | Tesla Bullets, Ricochet, Capacitor |
| **Context-conditional bonus** | **New**: conditions whose state comes from the combat settings | Close Quarters, Long Range, Point Blank (distance); Opening Rounds, Hollow Point (target health %); Headhunter, Headshot Booster (headshot rate) |
| **Ramping stacks over a fight** | **New**: stacks with a rate, whose default is "stacks reached after N seconds of firing" | Intensifying Magazine, Berserker, Escalating Exposure |
| **Ability bonuses** | **Check**: modifiers that target ability stats (damage %, cooldown, duration, range), per ability or for "ultimate" | Lightning Scroll, Mystic Reverb, Surge of Power, Arcane Surge |
| **First bullets of a magazine** | **New**: a share of shots per magazine, folded into DPS and sustained DPS | Opening Rounds (if its page confirms) |

How the new kinds work:
- **Context conditions:** a new condition kind with a `source` of `distance`, `targetHealthPct` or `headshotRate`, plus
  a threshold. Its state is computed from the build input, so the user doesn't toggle it. The UI shows it read-only,
  with the reason (for example "Close Quarters: active, target within 15 m").
- **Ramping stacks:** the existing `stacks` condition gets an optional `ramp: { perSecond, cap }`. The calculator
  keeps the user's chosen stack count. Project 2's fight-window measure uses the ramp.

### 6.1 Decisions from review

Calls made by Claude are marked *(Call)*.

1. **Target health** uses the existing target setting `target.currentHealthPct` (default 100%, already in share links
   as `t`). No new input and no share-link change.
2. **Distance default** *(Call)*: stays 0 m, as the calculator already assumes for falloff. Close Quarters and Point
   Blank therefore count by default and Long Range doesn't. The results show why ("active: target within 15 m"), and
   the user changes the distance in the Target settings. The optimiser (project 2) uses whatever distance is set.
3. **Existing tests:**
   - The hand-checked R-cases use the frozen snapshot, which carries no curation, so their numbers stay identical.
   - The weapon oracle tests aren't affected by item damage.
   - Web tests that read live data and include curated items get their expected values updated batch by batch, with
     each change explained in the batch report.
4. **Headshots are expected values, not thresholds** *(Call)*:
   - Headshot procs use the existing `on_hit_proc` trigger `headshot` (hits per second × headshot rate).
   - Headshot damage bonuses use the existing crit blend (A9).
   - Context conditions are therefore only for distance and target health.
5. **Stack defaults** *(Call)*:
   - A stacking item's condition defaults to **full stacks**, labelled "assumes full stacks" and editable in
     Conditions.
   - The ramp (`perSecond`, `cap`) is stored for project 2 and isn't used in project 1.
6. **Cooldown and duration items** need no new time basis. They already work through ability stats: sustained DPS is
   damage per use ÷ cooldown (A13), and duration lengthens DoTs.
7. **Output contract** *(Call)*:
   - Every item effect is its own row in `sources` (origin `item`), with a trace.
   - The summary gains `procDps` (per-second damage of item procs and build-ups triggered by bullets, while firing) and
     `procSustainedDps` (the same rows over the reload cycle). They're shown as "Weapon DPS incl. procs" (weapon DPS +
     `procDps`) and "Sustained incl. procs" (sustained weapon DPS + `procSustainedDps`).
   - `weaponDps` stays pure weapon, so the oracle tests still apply.
   - Damaging actives count once in `fullComboDamage`, as abilities do. Their per-second value is per use ÷ cooldown.
8. **Scope rule** *(Call)*: model an item if anything about it changes **your** damage. That includes debuffs on the
   target (amps, resist shred) and bonuses to your abilities. Effects on allies are out of scope. Amp stacking
   follows A22 and is labelled.
9. **Benchmark** measures `computeBuild` as the optimiser will call it (trace included). If project 2 needs a faster
   path, it adds one.
10. **When the wiki is unclear** *(Call)*:
    - The wiki page wins for how an effect works; the data pages win for values.
    - A gap the page doesn't settle becomes an assumption (A23 onward) plus the approximate badge.
    - Escalate to the architect instead when the page contradicts the data values, describes an effect the engine
      can't express, or mentions a 2026-11-26 change that isn't on the page yet.

## 7. Correctness and review

- For each item, the curation file header cites the wiki page and revid. `docs/mechanics.md` gains a section per new
  engine feature, citing the pages that justify it.
- New assumptions continue from A23.
- The architect reviews the classification table and every engine addition before item batches start. Each batch gets
  an independent review, as in the community builds project.
- After release, the "approximate" share drops: report how many items are `curated`, `no_damage` and still `auto`.

## 8. Testing

- **Engine:** each new feature has mechanics tests (W-style, hand-computed).
- **Items:** one or more R-style cases per curated item. They use a copy of the frozen snapshot with the item's
  curation applied, so patches don't break them.
- **Speed:** a benchmark test scores 2,000 random 12-item builds and must average under 0.5 ms each on CI-class
  hardware. It is skipped when an environment variable says the machine is slow.
- **Regression:** the existing 346 tests still pass.

## 9. Who builds what

- **scraper:** `--item-pages`, the classification table, and curation files in batches.
- **engine:** context conditions, ramping stacks, any ability-modifier fixes, and the benchmark.
- **ui:** read-only display of context conditions, and item damage rows in results.
- **data-qa:** after the re-ingest.
- **architect:** classification review, and approval of every assumption.

## 10. Left to the builder

- The exact names of the new condition fields.
- The batch sizes.
- The wording of `modelNotes`.
