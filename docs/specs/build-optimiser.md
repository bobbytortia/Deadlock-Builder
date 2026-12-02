# Build optimiser (project 2a): design

Status: draft for approval (2026-12-01). Lane mode (project 2b) comes after this and gets its own design.

## 1. Intent

For a hero and a soul budget, find the item build, with ability upgrades, that deals the most damage. The user picks
the measure each time. The build must keep a minimum number of green (vitality) items for survivability. The result
says honestly whether it is **proven** best for the current settings or how close it is, and explains every item:
when to buy it, what it does for you and your abilities, and how much damage it adds.

Decided with the user:
- the measure is chosen per search;
- search then prove;
- at least N green items (default 3, adjustable 0–4);
- a per-item breakdown with the buy stage and the effect on abilities;
- planning before a match, not mid-match.

## 2. Goals, non-goals, anti-goals

**Goals**
- **Inputs:**
  - the hero (the current one);
  - the soul budget, chosen as one of the five stages (Lane 3k, Early 9k, Mid 18k, Late 32k, Full 48.6k) or a custom
    number;
  - the measure:
    - **damage over a fight**, with a window from 3 to 30 s, default 10 s;
    - **weapon DPS** (sustained, with procs);
    - **full combo**;
  - the minimum number of green items;
  - items to lock in and items to exclude;
  - target, distance, headshot rate and conditions, all taken from the My build tab.
- **Outputs:**
  - the best build (items, ability tiers, boons from the souls) and its measure;
  - a **proven** badge or a "within X% of the best possible" gap;
  - effective HP (§6.4), shown next to the build with no green items for comparison;
  - the top 5 alternatives, each with its measure;
  - **Open in calculator**.
- **Item breakdown** for the best build:
  - the **stage to buy it**, from a buy order across Lane, Early, Mid, Late and Full that maximises damage as souls
    come in, respecting upgrade paths;
  - **what it does**: its stats and effects in plain words;
  - **damage added**: the build's measure with and without it ("+18% weapon DPS, 62 → 73");
  - **effect on abilities**: per ability, the change in damage or cooldown it causes ("Afterburn +24%, Napalm cooldown
    −2.1 s");
  - **category thresholds it crosses**, e.g. "weapon souls 4,800: +18% → +46% weapon damage".
- **Performance:** the first good result within about 1 s and the proof within 10 s (a time limit), on a normal laptop,
  in a Web Worker so the page never freezes.

**Non-goals (for 2a)**
- Lane mode with ally and enemy heroes and matchup win rates: that's project 2b.
- Mid-match "I already own these items" re-optimisation, beyond lock-in.
- Healing, lifesteal and sustain as an objective. Survivability is effective HP only (§6.4).
- Enemy items and counter-building.

**Anti-goals**
- Calling a build "best" when it isn't proven, without saying so.
- A result that shows different numbers when opened in the calculator.
- Freezing the page.
- Recommending items the engine can't value (the unmodelled Return Fire) as if they had been scored.

## 3. Constraints

- **Static site:** everything runs in the browser, so the search goes in a Web Worker.
- **Scoring:** every build is scored by the existing engine (`computeBuild`). No second damage model, so opening the
  result always matches.
- **Engine speed:** about 0.07–0.12 ms per 12-item build on live curated data, so roughly 8,000–14,000 builds a second.
- **Build rules** (Items page, enforced by the search):
  - at most 12 items;
  - the total listed cost of the owned items fits the souls, since upgrades consume components and the final owned
    item's cost is the full price;
  - no item together with its own component;
  - no duplicates.

  Category investment bonuses follow from what's owned (M11). Boons and ability points come from the souls (M10).
- **Honesty:**
  - "Proven" means proven under the engine's model with the current settings and condition defaults.
  - The result lists the assumptions it rests on, like any other number.

## 4. Approaches (decided)

1. **Search, then prove (chosen by the user).**
   - **Phase 1:** build greedily and add local search (single and pair swaps, add/drop, upgrade/downgrade) until no
     move improves. That takes about 1 s.
   - **Phase 2:** branch-and-bound with a valid upper bound on any completion of a partial build. It prunes branches
     that can't beat the current best, and proves optimality or reports the remaining gap when the time limit hits.
2. **Fast search only.** Rejected by the user: it gives no proof.
3. **Precomputed results.** Rejected: they can't follow the user's settings and would go stale.

## 5. The search

### 5.1 Candidate set
- **Start:** all items except the excluded ones and the unmodelled ones. Locked items are included.
- **Measure-relevant pruning:** for the chosen measure, drop items that can't raise it in any build. These are items
  with no damage effect and no stat the measure depends on, determined by marking which StatKeys and profiles feed
  the measure.
- **Green items:** all of them stay available for the green quota, but only the "best for survivability or damage"
  ones are kept (§6.4).
- **Dominance:** among items in the same category and tier that differ only in a stat irrelevant to the measure, keep
  only the non-dominated ones.

### 5.2 Ability upgrades
- Boons fix the ability points and unlocks.
- For each candidate item set, the ability tiers are chosen to maximise the measure, by exhaustive search over the
  valid tier combinations (at most 4^4 = 256, fewer once point limits apply). Cache by item set.
- Ultimate unlock order follows the data (`levels`).

### 5.3 Phase 2 bound (the builder designs it; it must be valid)
- **Requirement:** for a partial build P with remaining budget, slots and greens, the bound U(P) must be at least the
  measure of every valid completion.
- **Suggested shape:**
  1. Compute each remaining item's best possible marginal effect on each measure ingredient (weapon damage %, fire
     rate, spirit power, amps, shred, proc DPS, and so on) under the most favourable conditions.
  2. Take an optimistic allocation subject to slots and souls (a fractional knapsack on an optimistic per-soul value),
     with investment thresholds taken at their best reachable step.
  3. Evaluate the measure with those optimistic ingredients through a monotone "optimistic engine" pass, or a
     closed-form upper envelope.
- **Validation is required:** on small random instances (budget ≤ 9,000, 5 or 6 candidates), compare against brute
  force. The bound must never fall below the true optimum, and the branch-and-bound result must equal brute force.

### 5.4 Output
- The best build, the top 5 distinct builds (differing by at least one item), proof status ("proven", or a gap
  computed as (U_max − best)/best), the number of builds evaluated, and the time taken.

## 6. Measures, survivability, breakdown

### 6.1 Measures
- **Weapon DPS:** `weaponSustainedDps + procSustainedDps`.
- **Full combo:** `fullComboDamage`.
- **Damage over a fight window T** (new, engine-side):
  - the weapon fires for T, with reload cycles, using sustained DPS × T, or the exact magazine and reload timeline if
    it's cheap;
  - each ability is cast 1 + floor(T / cooldown) times, its DoT counted for the part of its duration that falls
    within T;
  - each item active is used the same way;
  - bullet procs accrue at their firing rate while firing;
  - stacking conditions follow their `ramp` when one is stored (seconds to maximum), otherwise their default;
  - ability-triggered procs fire per qualifying cast within T.

  This needs a new engine function, `fightDamage(dataset, input, windowSeconds)`, with its own M-section, citations
  and assumptions (for example "casts start at t = 0 and repeat as cooldowns allow").

### 6.2 Conditions in the search
- The search uses the My build tab's conditions where they exist. Otherwise each item uses its curated defaults.
- Context conditions (distance and target health) follow the Target settings.
- The result states the key conditions it relied on, for example "assumes target within 15 m (your distance setting:
  0 m)".
- **Always-on only** (added 2026-12-02, docs/specs/always-on-only.md, A124): an option that scores with every condition off
  (ramps averaged over the window) instead of the Build tab's conditions. The proof covers that state.

### 6.3 Buy order
- Given the final build, choose a buy sequence (including components first, where an upgrade path exists) that
  maximises the measure at each stage's souls: Lane, Early, Mid, Late and Full.
- **Method:** greedy by measure gain per soul, with one-step lookahead for upgrade paths. Measures at each stage use
  that stage's boons and ability points.
- **Output:** the items in each stage, the measure at each stage, and a small chart, reusing the community builds
  stage strip and chart.
- **Amendment (step list, default target):** the buy order also lists every purchase in order, across all stages, as a
  numbered "Step by step" list. Each step shows the net price (the item's cost minus the owned components it
  consumes), the components it upgrades, and the running souls spent. The default souls target is Full (48,600). A link
  with no `o` opens at Full; an `o` without `s` still means 32,000 (the old default), and new links write `s` whenever `o` is present.

### 6.4 Survivability
- **Minimum green items N** (default 3, from 0 to 4) is a hard constraint.
- **Choosing greens:** green items are chosen to maximise the measure. Ties, and greens with no damage effect, go to
  the highest **effective HP**:
  - EHP = maxHealth × (1 / (1 − bulletResist) × w + 1 / (1 − spiritResist) × (1 − w)), plus flat barrier and shield
    amounts where the data has them;
  - w = the share of enemy damage taken as bullets (default 0.5, adjustable);
  - healing and lifesteal are ignored, as a new assumption.
- Results show EHP next to the measure.
- An optional "minimum EHP" constraint is also supported.

### 6.5 Item breakdown (per item in the best build)
- **Stage:** from §6.3.
- **What it does:** generated from the item's modifiers, damage profiles and conditions, using plain-text templates per
  StatKey and profile kind. The item's own description text, where the data has one, is shown as well.
- **Damage added:** the measure of the build minus the measure without the item (leave-one-out, ability tiers
  re-optimised), shown as an absolute value and a percentage.
- **Effect on abilities:** for each ability, the per-use or per-second change and the cooldown change, with versus
  without the item. Only abilities that change by more than 1% are listed.
- **Thresholds:** any category investment step crossed by this item's cost, given the order (§6.3).

### 6.6 Decisions from review

Every item here is a *(Call)* by Claude.

1. **Ability tiers versus throughput.**
   - The engine gains a fast path: resolve the item set once (stats, investment, item rows), then re-resolve only the
     ability rows per tier combination (`computeTierVariants`). It must be tested to give results identical to
     `computeBuild`.
   - Phase 1 picks tiers greedily (best measure gain per ability point), then checks the final top 5 exhaustively.
   - Phase 2's bound relaxes the tiers optimistically: each ability at its best affordable tier on its own, ignoring the
     shared point budget, which is valid because it can only overestimate.
2. **How often "proven" must succeed.**
   - The proof runs for 10 s by default, with a **"Keep proving"** button that extends it in 30 s steps up to 2 minutes.
   - **Acceptance:** proven within 10 s for the benchmark cases at Lane, Early and Mid (Infernus, Haze, Abrams; each
     measure).
   - Late and Full may end with "within X% of the best possible". That's shown honestly, never as proven.
3. **Non-monotone and interacting items in the bound.** The bound takes each item's contribution optimistically:
   - penalties count as 0;
   - conditional bonuses count as on;
   - cross-item effects (items that amplify other items' damage, or set-dependent triggers) get their maximum possible
     contribution, given the best partners still available;
   - investment steps are taken at the highest step reachable with the remaining souls.

   Looseness only costs speed, never validity. The brute-force validation tests must include items with penalties, an
   amp item, and investment thresholds.

   *Amendment (Task 4 gate, 2026-12-01): conditions at their settings state.* "Conditional bonuses count as on" is
   implemented more tightly, and equally validly: a condition whose state is fixed by the settings (toggles, stack
   counts, ability slots, and context conditions such as distance and target health) is taken at that state, because it
   is the same for every build, real or bound. Close Quarters at 20 m adds nothing to any build. Only the states that
   depend on the build are taken optimistically: `requires: 'spirit_damage'` counts as met, and in the fight measure a
   stored stack ramp counts at its cap (at least its time average). See mechanics.md M40.2.
4. **Which items are excluded:** only `modelStatus: 'unmodelled'` (Return Fire today). Curated items with approximate
   parts stay in, with their badges, and the result lists the assumptions it rests on.
5. **Slots by souls:**
   - 9 slots below 18,000 souls, 12 from 18,000 (the Mid stage) upward. New assumption: the three extra slots are
     unlocked by mid-game ("Extra (after Walkers)" in the UI).
   - Custom budgets use the same rule.
   - Each buy-order stage uses its own slots, boons and ability points.
6. **The fight measure is an ideal single-target rotation** (an assumption, labelled):
   - the weapon fires for the whole window while abilities are cast, with no cast time or channel time;
   - melee isn't included;
   - extra-target damage (chains, bounces) isn't included;
   - casts start at t = 0 and repeat when their cooldown allows.
   This matches how the other measures treat single targets.
7. **Infeasible constraints**, such as locks plus the green minimum needing more than the slots, conflicting locks, or
   locks over budget: the worker returns an `infeasible` result naming the conflict. The UI shows it and doesn't run.
   The green minimum is never relaxed silently.

## 7. UI

A third tab next to **My build** and **Community builds**: **Best build**.

```
┌ Best build · Infernus ───────────────────────────────────────────────┐
│ Souls [Full 48.6k ▾]  Measure [Fight 10s ▾ | Weapon DPS | Full combo]   │
│ Min green items [3]  Lock: [+]  Exclude: [+]   Target: from My build   │
│ [Find best build]                         ⟳ 41,200 builds · 2.3 s     │
├────────────────────────────────────────────────────────────────────────┤
│ ✔ Proven best for these settings      Fight damage 10s: 4,812          │
│ [12 item icons]  Abilities 3/3/2/1   EHP 4,850 (no greens: 3,100)       │
│ [Open in calculator]  [Copy link]                                       │
│ Buy order: Lane ▸ Early ▸ Mid ▸ Late (stage strip + chart)              │
│ Items: card per item: stage · what it does · +damage · abilities        │
│ Alternatives: 5 rows (−0.8%, −1.4%, …) each [Open]                     │
└────────────────────────────────────────────────────────────────────────┘
```

- **Progress:** builds evaluated and elapsed time, with a Cancel button. The best-so-far result shows as soon as
  phase 1 finishes, marked "searching for proof…".
- **Mobile:** stacked, with no horizontal scroll.
- **Share:** the optimiser settings go in the hash (`o`), optional, so old links are unchanged.
- **Conditions:** chips "As set" and "Always-on only" (§6.2). With the option on, `o.a = 1`, a "Ramp window (s)" field shows
  for non-fight measures, and the result card says "Counts always-on effects only" in place of the relied-on list.

## 8. Testing

- **Search correctness:** brute-force agreement on small random instances, for every measure.
- **Bound validity:** U(P) ≥ the true optimum for random partial builds.
- **Measures:** hand-computed `fightDamage` cases (W-style) for a weapon-only hero, an ability with a cooldown shorter
  than T, a DoT cut off by T, an item active, and a ramp.
- **Constraints:** green minimum, locks, excludes, no component and upgrade together, the budget, 12 slots, and
  unmodelled items excluded.
- **Breakdown:** leave-one-out equals two engine runs; the ability deltas equal the per-row differences.
- **UI:** the worker message protocol, cancel, the proven badge versus the gap, and opening the result in the
  calculator with identical numbers.
- **Performance:** a benchmark (search time on a fixed hero and budget) with a time cap. Skipped when `DBM_SLOW` is
  set.

## 9. Who builds what

- **engine:** `fightDamage` (with mechanics and assumptions), measure helpers, an EHP helper, and the optimistic-bound
  helpers.
- **new package `packages/optimiser`** (pure TS): candidate set, ability-tier search, phase 1, phase 2, buy order and
  breakdown. Brute-force test harness.
- **ui:** the Worker wrapper, the Best build tab, the item cards, and reuse of the stage strip.
- **architect:** reviews the bound's validity argument before phase 2 is merged.

## 10. Left to the builder

- The exact bound construction, within §5.3's requirement, with its validity argument written in the docs.
- Local-search move order and caching.
- Component names and styling.
- Worker chunking.
