# Best build scoring review (2026-12-02)

Branch `engine-review`, cut from `main` at 19ae3d1. Dataset: game update 2026-11-30 (44 heroes, 176 abilities, 156 items).
No product code was changed. Every number below comes from throwaway vitest files that ran against the real engine and
optimiser and were deleted afterwards.

## 0. How to read this

- **Measured** means a number an experiment printed. **Inferred** means my reading of the code, the data or the game, with
  no experiment behind it. Each finding says which.
- "What the app sends" is `DEFAULT_OPT` (apps/web/src/optimiser/settings.ts:38) plus `emptyBuild()`
  (apps/web/src/state/build.ts:50–58): Full 48,600 souls, fight 10 s, min green 3, no conditions set, distance 0 m,
  headshot rate 0, target 2,500 health at 100% with 0% bullet, spirit and melee resist, bullet share 0.5, 10 s time limit.
- Fight totals are split four ways:
  - **Weapon:** the primary weapon row.
  - **Bullet procs:** item rows a bullet or headshot triggers, and build-ups (Lucky Shot, Tesla Bullets, Toxic Bullets,
    Siphon Bullets, and so on), whatever their damage type.
  - **Abilities:** the hero's ability rows.
  - **Item effects:** every other item row (actives, ability-triggered procs, pulses, extra casts).
- Nothing at Full is proven. Every run below ended "not proven" with a gap of 430% to 1,050%, so "best" always means
  "what the search returned".
- I could not check game values (no network). I do not know Celeste's kit from play; what I say about her abilities is
  read from the prop names in the data and is marked as inferred.

## 1. Summary

1. **The search has a defect that matters more than any scoring default (measured).** Once a build holds 12 items,
   phase 1 ranks swap candidates by scoring a 13-item build, and the engine silently drops the 13th item. All 138 outside
   candidates tie, so the "best 30" it tries are the first 30 in dataset order: cheap weapon items. 12 of the 14 builds in
   section 2 can be improved by one swap, by up to 22%; closing them under single swaps gains 0% to 38% (median 10%, and
   19% at min green 3). In the case I inspected, no spirit item was among the 30.
2. **Celeste gets a gun build because the model gives her abilities 589 damage in a 10 s fight and her gun 17,518.**
   Three abilities, each one instant hit, each cast once (one of them twice). That is 3% of the total. No default changes
   it: the best spirit build the model can find for her is 27% to 43% below the gun build.
3. **Timed and stacked buffs count at full strength for the whole window.** With every condition off, the gun part of
   the returned builds falls 68% to 81%. Spirit builds lean on the same kind of assumption (down 64% to 74%), but a rough
   uptime weighting takes 25% to 45% off the gun part and about 16% off the spirit part.
4. **Every bullet hits.** There is no accuracy setting. Abilities also always hit (known, A121), but the gun is 77% to 99%
   of every returned build, so it is the gun that gains.
5. **The Build type selector is worth building, with a caveat.** Today Spirit would give Celeste and Seven nearly the same
   list of item actives (Alchemical Fire, Scourge, Decay, Torment Pulse, Escalating Exposure), because the items do 75% to
   90% of the spirit damage. For Infernus, whose kit is modelled, it gives a build a player would recognise.

## 2. What the app returns today (part B)

All at Full, fight 10 s, the app's defaults, 10 s limit. Tiers were 3/3/3/3 in every case (32 ability points buy
everything at Full).

| Hero | Min green | Fight total | Weapon | Bullet procs | Abilities | Item effects | Gun share | Proof gap |
|---|---|---|---|---|---|---|---|---|
| Celeste | 0 | 18,107 | 14,014 | 3,504 | 589 | 0 | 97% | 461.6% |
| Celeste | 3 | 12,579 | 11,347 | 479 | 611 | 141 | 94% | 672.2% |
| Seven | 0 | 23,516 | 18,616 | 4,654 | 245 | 0 | 99% | 493.9% |
| Seven | 3 | 16,652 | 15,263 | 465 | 260 | 664 | 94% | 702.1% |
| Lady Geist | 0 | 24,404 | 19,183 | 4,796 | 425 | 0 | 98% | 429.5% |
| Lady Geist | 3 | 16,790 | 15,408 | 431 | 451 | 500 | 94% | 639.5% |
| Infernus | 0 | 15,072 | 9,753 | 1,893 | 2,383 | 1,043 | 77% | 770.5% |
| Infernus | 3 | 11,455 | 7,403 | 1,518 | 1,822 | 712 | 78% | 1,015.1% |
| Kelvin | 0 | 23,288 | 17,988 | 4,497 | 803 | 0 | 97% | 552.0% |
| Kelvin | 3 | 16,044 | 14,583 | 467 | 847 | 148 | 94% | 793.6% |
| Haze (control) | 0 | 17,703 | 11,194 | 5,455 | 310 | 743 | 94% | 836.6% |
| Haze (control) | 3 | 13,754 | 12,476 | 472 | 198 | 609 | 94% | 1,049.9% |
| Wraith (control) | 0 | 22,750 | 15,491 | 3,873 | 3,386 | 0 | 85% | 653.9% |
| Wraith (control) | 3 | 18,685 | 14,100 | 462 | 3,557 | 565 | 78% | 772.5% |

Gun share = (weapon + bullet procs) ÷ total. The spirit heroes and the gun controls get the same kind of build.

### Items by slot colour

- **Celeste, min green 0** (12 weapon / 0 spirit / 0 green)
  - Weapon: Kinetic Dash, Titanic Magazine, Spellslinger, Shadow Weave, Point Blank, Blood Tribute, Burst Fire, Hollow
    Point, Crushing Fists, Glass Cannon, Lucky Shot, Heroic Aura
  - Largest sources: weapon 14,014; Lucky Shot 3,504; Shining Wonder 282; Radiant Daggers 165; Light Eater 143
- **Celeste, min green 3** (9 / 0 / 3)
  - Weapon: Kinetic Dash, Spellslinger, Point Blank, Blood Tribute, Burst Fire, Titanic Magazine, Hollow Point, Hunter's
    Aura, Shadow Weave
  - Vitality: Siphon Bullets, Phantom Strike, Battle Vest
  - Largest sources: weapon 11,347; Siphon Bullets 479; Shining Wonder 290; Radiant Daggers 170; Light Eater 151;
    Phantom Strike 141
- **Seven, min green 0** (12 / 0 / 0)
  - Weapon: Active Reload, Intensifying Magazine, Titanic Magazine, Blood Tribute, Hunter's Aura, Burst Fire, Shadow
    Weave, Hollow Point, Crushing Fists, Spellslinger, Glass Cannon, Lucky Shot
  - Largest sources: weapon 18,616; Lucky Shot 4,654; Static Charge 245
- **Seven, min green 3** (9 / 0 / 3)
  - Weapon: Intensifying Magazine, Titanic Magazine, Hunter's Aura, Burst Fire, Shadow Weave, Point Blank, Hollow Point,
    Alchemical Fire, Spellslinger
  - Vitality: Phantom Strike, Siphon Bullets, Vampiric Burst
  - Largest sources: weapon 15,263; Alchemical Fire 514; Siphon Bullets 465; Static Charge 260; Phantom Strike 151
- **Lady Geist, min green 0** (12 / 0 / 0)
  - Weapon: Active Reload, Intensifying Magazine, Kinetic Dash, Titanic Magazine, Blood Tribute, Burst Fire, Shadow Weave,
    Hollow Point, Crushing Fists, Spellslinger, Glass Cannon, Lucky Shot
  - Largest sources: weapon 19,183; Lucky Shot 4,796; Essence Bomb 425
- **Lady Geist, min green 3** (9 / 0 / 3)
  - Weapon: Kinetic Dash, Titanic Magazine, Hunter's Aura, Burst Fire, Shadow Weave, Point Blank, Hollow Point, Alchemical
    Fire, Spellslinger
  - Vitality: Battle Vest, Siphon Bullets, Vampiric Burst
  - Largest sources: weapon 15,408; Alchemical Fire 500; Essence Bomb 451; Siphon Bullets 431
- **Infernus, min green 0** (11 / 1 / 0)
  - Weapon: Intensifying Magazine, Kinetic Dash, Titanic Magazine, Burst Fire, Shadow Weave, Point Blank, Hollow Point,
    Alchemical Fire, Capacitor, Crushing Fists, Spellslinger
  - Spirit: Escalating Exposure
  - Largest sources: weapon 9,753; Capacitor shocks 1,893; Afterburn 1,000; Alchemical Fire 889; Flame Dash 614;
    Concussive Combustion 597
- **Infernus, min green 3** (9 / 0 / 3)
  - Weapon: Active Reload, Titanic Magazine, Blood Tribute, Tesla Bullets, Shadow Weave, Point Blank, Hollow Point,
    Alchemical Fire, Spellslinger
  - Vitality: Infuser, Siphon Bullets, Diviner's Kevlar
  - Largest sources: weapon 7,403; Tesla Bullets 1,090; Afterburn 845; Alchemical Fire 712; Flame Dash 468; Siphon
    Bullets 427
- **Kelvin, min green 0** (12 / 0 / 0)
  - Weapon: Active Reload, Titanic Magazine, Blood Tribute, Hunter's Aura, Burst Fire, Shadow Weave, Point Blank, Heroic
    Aura, Crushing Fists, Spellslinger, Glass Cannon, Lucky Shot
  - Largest sources: weapon 17,988; Lucky Shot 4,497; Arctic Beam 614; Frost Grenade 189
- **Kelvin, min green 3** (9 / 0 / 3)
  - Weapon: Intensifying Magazine, Active Reload, Kinetic Dash, Spellslinger, Titanic Magazine, Point Blank, Hollow Point,
    Hunter's Aura, Shadow Weave
  - Vitality: Siphon Bullets, Phantom Strike, Battle Vest
  - Largest sources: weapon 14,583; Arctic Beam 647; Siphon Bullets 467; Frost Grenade 200; Phantom Strike 148
- **Haze, min green 0** (11 / 1 / 0)
  - Weapon: Intensifying Magazine, Opening Rounds, Titanic Magazine, Blood Tribute, Burst Fire, Shadow Weave, Hollow
    Point, Alchemical Fire, Capacitor, Crushing Fists, Lucky Shot
  - Spirit: Mercurial Magnum
  - Largest sources: weapon 11,194; Lucky Shot 2,799; Capacitor shocks 1,413; Mercurial Magnum bullets 1,244; Alchemical
    Fire 565; Sleep Dagger 310
- **Haze, min green 3** (9 / 0 / 3)
  - Weapon: Spellslinger, Titanic Magazine, Hollow Point, Point Blank, Alchemical Fire, Blood Tribute, Hunter's Aura,
    Shadow Weave, Burst Fire
  - Vitality: Siphon Bullets, Phantom Strike, Battle Vest
  - Largest sources: weapon 12,476; Alchemical Fire 478; Siphon Bullets 472; Sleep Dagger 198; Phantom Strike 131
- **Wraith, min green 0** (10 / 2 / 0)
  - Weapon: Intensifying Magazine, Titanic Magazine, Blood Tribute, Burst Fire, Shadow Weave, Point Blank, Hollow Point,
    Spellslinger, Glass Cannon, Lucky Shot
  - Spirit: Bullet Resist Shredder, Disarming Hex
  - Largest sources: weapon 15,491; Lucky Shot 3,873; Card Trick 3,084; Telekinesis 302
- **Wraith, min green 3** (9 / 0 / 3)
  - Weapon: Alchemical Fire, Intensifying Magazine, Spellslinger, Point Blank, Titanic Magazine, Hollow Point, Shadow
    Weave, Hunter's Aura, Burst Fire
  - Vitality: Siphon Bullets, Vampiric Burst, Infuser
  - Largest sources: weapon 14,100; Card Trick 3,246; Alchemical Fire 565; Siphon Bullets 462; Telekinesis 312

The builds leave 600 to 8,600 souls unspent with all 12 slots full (Kelvin at min green 3 spends 40,000). That is a
symptom of finding 1.

### The same builds after closing them under single swaps

Finding 1 means the table above is not what the model prefers. Starting from each returned build and taking the best
single swap until none helps (measured):

| Hero | Min green 0 | Min green 3 |
|---|---|---|
| Celeste | 18,107 (no change) | 12,579 → 15,031 (+19.5%) |
| Seven | 23,516 → 24,108 (+2.5%) | 16,652 → 19,722 (+18.4%) |
| Lady Geist | 24,404 → 24,985 (+2.4%) | 16,790 → 20,535 (+22.3%) |
| Infernus | 15,072 → 16,511 (+9.5%) | 11,455 (no change; see below) |
| Kelvin | 23,288 → 24,004 (+3.1%) | 16,044 → 22,172 (+38.2%) |
| Haze | 17,703 → 19,636 (+10.9%) | 13,754 → 16,412 (+19.3%) |
| Wraith | 22,750 → 25,278 (+11.1%) | 18,685 → 18,761 (+0.4%) |

They stay gun builds (gun share 95% to 99%, Infernus 70% to 78%, Wraith 78% to 86%). The swaps bring in the expensive
weapon items the search could not reach: Lucky Shot and Glass Cannon at min green 3.

**Infernus is the one hero where the answer depends on where the search starts** (measured, all legal builds at the same
settings and scored by the unmodified measure):

- min green 3: the app returns 11,455 (gun). A gun build from another start closes at 14,336. A spirit build
  (2 weapon / 6 spirit / 3 green) scores 13,181. Giving the app's search 60 s instead of 10 s returned the same 11,455.
- min green 0: the app returns 15,072 (gun). The best I found is a spirit-led hybrid at 17,723 (5 weapon / 7 spirit;
  abilities 7,142, item effects 4,142, weapon and procs 6,438).

### Celeste: exactly why the gun build wins

Measured on the min green 0 build (18,107):

- **Her gun with no items** at Full: 18.72 base bullet damage + 0.861 × 35 boons = 48.86, at 1.72 rounds a second, 8
  rounds, 2 s reload. That is 84 DPS while firing and 8.0 s of firing in 10 s: **674**.
- **Her abilities with no items**, all at tier 3: **462** (Shining Wonder 255, Radiant Daggers 149, Light Eater 58). So she
  starts at 41% abilities.
- **The gun build multiplies five things:**
  - weapon damage +349% (115 investment, 85 Glass Cannon, 50 Shadow Weave, 50 Point Blank, 35 Hollow Point, 14 Titanic
    Magazine): × 4.49;
  - fire rate +194% (66 Spellslinger at 6 stacks, 42 Burst Fire, 35 Blood Tribute, 26 Heroic Aura, 25 Kinetic Dash): × 2.94;
  - bullet resist shred 37% on a 0% resist target (Crushing Fists at 6 stacks, Hollow Point): × 1.37;
  - Lucky Shot: × 1.25;
  - clip 8 → 24 and reload −60% (Spellslinger): 9.2 s of firing instead of 8.0.

  Result: 300.5 a bullet at 5.07 rounds a second = 1,523 DPS, plus 381 from Lucky Shot. Weapon 14,014 + Lucky Shot 3,504 =
  **17,518, 26 times the itemless gun.**
- **Her abilities in that build: 589.** Light Eater 71 × 2 casts (Spellslinger's 5% cooldown reduction takes its cooldown
  from 10.0 s to 9.5 s, so a second cast lands at 9.5 s and counts in full), Radiant Daggers 165 × 1 (cooldown 10.45 s),
  Shining Wonder 282 × 1.
- **The best spirit alternative** (the Spirit prototype of section 5): 8,114 spirit damage (abilities 1,999, item effects
  6,114) and 9,200 in total at min green 3. That is 27% below the returned gun build and 39% below the swap-closed one. At
  min green 0 it is 10,392 against 18,107 (−43%).
- **Why abilities cannot catch up in the model:** each of her three damaging abilities is one instant hit
  (`hits: { const: 1 }`), and each is cast once or twice in 10 s. Their spirit scaling adds up to 2.22 damage per point of
  spirit power per fight (0.54 + 0.63 + 1.05). The whole spirit investment bonus (+100 spirit power at 28,800 souls) is
  worth +222. The whole weapon investment bonus (+115%) is worth +775 on the bare gun, before the other multipliers.
- **What would change it** (measured, min green 3; the first three are hypothetical):
  - 50% of bullets hit: still gun-led (7 weapon / 2 spirit / 3 green);
  - plus the uptime estimate of finding 3: still gun-led;
  - plus Light Eater read as an 8 s damage-over-time and Radiant Daggers thrown three times (**inferred** from the
    `TickRate`, `AbilityDuration` and `AbilityCharges` props, not validated against the game): the search returns a spirit
    build (2 / 6 / 3; abilities 4,745, item effects 5,266, weapon 1,300);
  - the always-on option that already exists: 7,151, weapon and procs 5,262 (74%), still gun-led.

## 3. Findings, ranked (part A)

Size: S = under a day, M = a few days, L = a week or more.

### 1. Phase 1 ranks swap candidates with a 13-item build, which the engine truncates

- **Kind:** search defect, measured. It is not a scoring bias, but it decides what is recommended more than any default.
- **Evidence:**
  - `rankIn` scores each outside candidate as `valOf(apply(cur, [], [c.key]))` (packages/optimiser/src/phase1.ts:258–266).
    With 12 items owned that is 13 items.
  - `normalise` keeps the first 12 (packages/engine/src/compute.ts:40–45), and `apply` appends the candidate last, so the
    candidate is the one dropped.
  - For Celeste's returned build, 138 of 138 outside candidates scored exactly the build's own 12,579. The sort is stable,
    so `ranked.slice(0, SWAP_IN)` (phase1.ts:286) is the first 30 candidates in dataset order, all weapon items costing
    800 to 3,200 (Headshot Booster … Toxic Bullets), and `ranked.slice(0, PAIR_IN)` (phase1.ts:297) is the first 8. Lucky
    Shot is number 38.
  - 12 of the 14 returned builds have an improving single swap. Best single swap: Lady Geist min green 3, Alchemical
    Fire → Lucky Shot, 16,790 → 20,535 (+22.3%); Kelvin +16.4%; Haze +12.8%; Celeste +9.0%.
  - Phase 1 stops after 0.7 to 1.7 s and about 9,000 to 11,000 evaluations, far inside its 4 s share, and a 60 s limit
    returns the same build. Phase 2 does not repair it: the gap at Full is 430% to 1,050%.
- **Impact:** 0% to 38% on the value (median 10% over the 14 cases, 19% at min green 3). Direction: whatever the greedy
  start picked stays. Spirit items and 6,400-soul items are not swapped into a full build, unless they upgrade an owned
  component (that case keeps 12 items and is scored correctly). For Infernus the returned
  build is 20% below the best gun build found and 13% below a spirit build.
- **Fix (S):** rank a candidate by the best value of `cur − one item + candidate` (or by its value against the build with
  its weakest item removed), never by a set over the slot limit. Add a test that a full build's ranking is not all ties.
  Make `measure` throw, or the optimiser assert, when it is handed more items than the slots.
- **Follow-up (M):** start phase 1 from more than one seed (the current greedy, a greedy over spirit-slot items and greens,
  one over weapon-slot items and greens) and keep the best. The Infernus numbers show single swaps alone do not cross
  between a gun build and a spirit build.

### 2. An ability is one instant hit, cast once per cooldown; 88 of 101 damaging abilities get one cast in 10 s

- **Kind:** model and data, measured counts. It overlaps the planned curation pass but is wider than "72 abilities deal 0".
- **Evidence:**
  - Auto-classification turns a `Damage`-style prop into `instant` with `hits: { const: 1 }`
    (packages/ingest/src/auto-classify.ts:85–86). 92 of the 105 ability damage rows are instant with one hit; 13 are DoTs.
    No ability is curated: 69 `auto`, 72 `unmodelled`, 35 `no_damage`.
  - Of the 72 unmodelled abilities, 32 still carry a partial damage row that the engine counts (Light Eater, Card Trick),
    and 40 deal 0.
  - Casts come at 0, c, 2c, … while t < T (packages/engine/src/fight.ts:21–27). At tier 3 with no cooldown reduction, 88 of
    the 101 damaging abilities have a cooldown of 10 s or more, 3 have none, and 10 are under 10 s.
  - 8 abilities with an instant row also carry a tick rate and a duration or channel prop (Light Eater, Still Life,
    Bookwyrm, Aura of Suffering, Grasping Hands, Borrowed Decree, Chain Gang, Goo Ball). **Inferred:** these are per-tick
    or channelled damage read as a single hit.
  - 0 of 176 abilities have a modifier or a condition, so nothing an ability does to stats exists: Radiant Daggers'
    spirit amp per stack, Napalm's damage amp, Power Surge, Fixation, Full Auto's fire rate.
  - With no items at Full, abilities are under 25% of the 10 s fight for 14 of 44 heroes, and 0 for two.
- **Impact:** for four of the five spirit heroes, abilities are 1% to 5% of the returned build (Celeste 589 of 18,107,
  Seven 245 of 23,516, Lady Geist 425 of 24,404, Kelvin 803 of 23,288). Infernus, with four modelled abilities, is at 16%.
  The hypothetical Celeste change above lifts her abilities on the same gun build from 611 to about 1,590.
- **Fix:** the curation pass (L), with three engine pieces it will need:
  - hits and ticks per cast from the data (S per ability once curated);
  - charges (finding 7, M);
  - ability modifiers and conditions (M). **Note:** the phase 2 bound requires that no ability carries a stat modifier
    (M40.1). Curating one makes the bound +∞ for that hero, so nothing is ever proven, until M40.5 is extended.

### 3. Timed buffs and stacks count at full strength from t = 0 for the whole window

- **Kind:** defaults and model, measured.
- **Evidence:**
  - A toggle is on or off for the whole fight, and a stacks condition takes its default unless it stores a `ramp`
    (packages/engine/src/compute.ts:318–325; packages/engine/src/fight.ts:139–143). 1 of the 10 stacks conditions stores a
    ramp (Intensifying Magazine).
  - Durations and cooldowns sit unused in the props: Burst Fire 4.5 s on a 9 s cooldown, Active Reload 7 s on 12 s after a
    reload, Heroic Aura 7 s on 22 s, Vampiric Burst 5 s on 30 s, Shadow Weave's ambush 5 s, Spiritual Overflow after a 5 s
    build-up, Infuser 7 s on 30 s, Focus Lens 4.5 s on 40 s.
  - Stacks at the cap from the first bullet: Spellslinger 6 (one per ability cast;
    packages/ingest/src/curation/items/upgrade_enchanted_holsters.ts:19), Crushing Fists 6 (built by melee hits;
    upgrade_crushing_fists.ts:28), Escalating Exposure 12 (one per 0.7 s of spirit damage, so 8.4 s to fill;
    upgrade_escalating_exposure.ts:26), Hunter's Aura doubled.
  - Every returned build re-scored with all conditions off: total −60% to −78%; the gun part −68% to −81%.
  - One condition at a time on Celeste's min green 0 build: Spellslinger stacks −31.5%, Crushing Fists −19.1%, Kinetic Dash
    −15.9%, own health above 65% −12.1%, Blood Tribute −11.5%, Shadow Weave −11.2%, Burst Fire −10.5%, Heroic Aura −8.6%.
  - Spirit builds lean on the same thing. The Spirit builds of section 5 with all conditions off: Celeste −74%, Seven
    −73%, Infernus −64%. Escalating Exposure at 12 stacks is −34% to −35% on its own, Spirit Snatch −13% to −15%.
  - A rough uptime weighting (each timed buff scaled by its share of a 10 s window from its own props, Spellslinger at 3
    stacks, Crushing Fists at 0, Escalating Exposure at 7): the gun part of the returned builds −25% to −45%; the spirit
    part of the Spirit builds −16% to −17%. This is an estimate, not a model.
- **Impact:** roughly 1.3× to 1.6× in the gun's favour, relative to spirit, from timed buffs alone. Absolute numbers for
  both build types are 3× to 5× what a build does with nothing triggered.
- **Fix:**
  - (M) give toggle conditions an optional uptime (duration, cooldown, start delay) and have the fight scale the modifier
    by the share of the window, as it already does for a ramp; the bound takes the same share.
  - (S, data) store ramps for Spellslinger (per cast), Escalating Exposure (per 0.7 s) and Spiritual Overflow, and default
    melee-built stacks (Crushing Fists, Spirit Snatch) to 0 in a fight that has no melee.
  - Until then the existing always-on option is the honest floor; it could be shown beside the all-in number.

### 4. Every bullet hits, at 0 m, on a target that never dies

- **Kind:** model and defaults. The sensitivity is measured; that real accuracy is well under 100% is inferred.
- **Evidence:**
  - Weapon damage is `perSecond × seconds of firing` (packages/engine/src/fight.ts:92) and procs accrue per bullet at the
    same rate (fight.ts:99; packages/engine/src/sources/profiles.ts:291–300). There is no hit-rate input.
  - Distance defaults to 0 m (apps/web/src/state/build.ts:57), so there is no falloff and Point Blank, Close Quarters and
    Stalker are on. Celeste's min green 0 build at 16 m: −10.8%; at 25 m −16.9%; at 40 m −47.4%.
  - The total is not capped by the target's health. The returned builds deal 11,455 to 24,404 to a 2,500-health target,
    which is dead in 1 to 2.2 s at these rates. A longer window raises the gun share: Celeste's min green 3 build is 85%
    gun at 3 s, 94% at 10 s, 96% at 30 s.
  - With the gun and bullet procs at half weight: Celeste stays gun-led (unweighted gun 6,118 against abilities and items
    2,740). With the uptime estimate as well: Infernus goes to a spirit build (10,303 of 11,287), Kelvin to 62% gun, Seven
    and Lady Geist stay 91% gun (their kits are mostly unmodelled), Haze stays 90% gun.
- **Impact:** a hit rate of h scales 77% to 99% of every returned build by h. On its own it flips none of the five heroes;
  with finding 3 it flips Infernus and brings Kelvin to a hybrid.
- **Fix:**
  - (S to M) an "accuracy %" setting next to headshot rate, applied to the weapon row and bullet-triggered rows in the
    fight and in the bound (both are linear in it). The default is the owner's call; I have no data for it.
  - (M to L) a "damage until the target dies" or time-to-kill measure. Lower priority: the window sensitivity above is mild.

### 5. Spirit actives that repeat or amplify abilities are off by default; comparable weapon and green actives are on

- **Kind:** curated defaults, measured.
- **Evidence:**
  - Refresher and Echo Shard ("used in combo") and Focus Lens default to off
    (packages/ingest/src/curation/items/upgrade_ability_refresher.ts, upgrade_ability_power_shard.ts,
    upgrade_focus_lens.ts:41). Heroic Aura, Shadow Weave, Vampiric Burst, Infuser and Alchemical Fire's flask, also things
    the player presses, default to on.
  - Counted at the app's defaults (distance 0 m, target at 100%): weapon-slot conditions 19 on and 7 off; spirit-slot 14
    on and 4 off (Cursed Relic's off state is the favourable one). The counts are not lopsided; these three items are.
  - Added to Celeste's Spirit build, as a share of its spirit score: Refresher +5.3% off, +28.0% on. Echo Shard +5.3% off,
    +9.7% on. Focus Lens +5.3% off, +48.8% on (a 35% amp on all damage for the whole window, from a 4.5 s effect).
- **Impact:** up to +28% of a spirit build's score from Refresher. Small today for Celeste in Any mode (her abilities are
  589), larger once abilities are curated.
- **Fix (S, data):** default Refresher and Echo Shard to on, as other self-cast actives are. Focus Lens needs the uptime of
  finding 3 first; on for the whole window it overvalues every build, gun included (it was picked for Celeste's gun build
  when I turned it on).

### 6. Cooldown reduction is worth nothing, or far too much, depending on the window edge

- **Kind:** model, measured.
- **Evidence:**
  - A cast at any t < T counts in full, even at 9.9 s (packages/engine/src/fight.ts:21–27, 80–86).
  - Celeste with no items: Light Eater has a 10.00 s cooldown, so one cast. Spellslinger's incidental 5% makes it two.
  - On her Spirit build (without its filler item): Superior Cooldown (20%) lifts ability damage 1,613 → 2,436 (+51%). Transcendent Cooldown (25%):
    +61%. Duration Extender: +0. Extra Charge: +0.1%.
- **Impact:** ±50% of ability damage from an item that moves a cooldown across 10 s; 0 otherwise. It makes Spirit
  recommendations jumpy across window settings.
- **Fix (S to M):** count a fractional last cast, casts = 1 + (T − t₀) ÷ cooldown, or average over the phase of the
  window. It is continuous and monotone in cooldown reduction, which also removes a special case from the bound (M40.7
  notes the greedy firing is not monotone). The hand-computed fight tests change.

### 7. Charges are ignored, in both directions

- **Kind:** model, measured.
- **Evidence:**
  - `ability_charges` only adds to props scaled by `max_charges` (packages/engine/src/resolve/index.ts:75–82). The fight
    never reads charges. 24 damaging abilities have them.
  - Under-count: Radiant Daggers has 3 charges at tier 1 and a 2 s charge delay, and is cast once. Rapid Recharge's +2
    charges add nothing; its measured gain came from its 14% cooldown reduction crossing the 10 s edge.
  - Over-count: Card Trick's `AbilityCooldown` is 0.6 s, so the fight casts it 17 times in 10 s: 3,246 of Wraith's 18,685
    (17%). On a spirit build it is 11,147, and that build (20,387) beats the build the app returns for Wraith.
- **Impact:** up to 3× on a charged ability; for Wraith it can flip a gun hero to a "spirit" build.
- **Fix (M):** cast times with charges (the stored charges up front, spaced by the charge delay, then one per recharge),
  mirrored in the bound's cast count. Card Trick needs curation (card generation is not a cooldown).

### 8. A passive DoT with no cooldown is applied once

- **Kind:** model, measured.
- **Evidence:** a row with no cooldown is cast once at t = 0 (fight.ts:23). Afterburn (no `AbilityCooldown`, applied by
  bullets in play) runs for 6.9 s in Infernus's min green 3 build: 845 counted, against 1,066 if it stayed up for the 8.2 s
  of firing.
- **Impact:** −21% on Afterburn, about 2% of that build. Larger on spirit Infernus builds, where Afterburn is 3,700.
- **Fix (S after curation):** model bullet-applied ability effects like Toxic Bullets' refreshed build-up (up while firing).

### 9. Spirit builds are carried by item effects that need the target close, and percent-health items read a 2,500 target

- **Kind:** defaults, measured.
- **Evidence:**
  - In the Spirit builds, item effects are 75% (Celeste), 90% (Seven) and 39% (Infernus) of the spirit score: Scourge
    1,716, Alchemical Fire 1,688 to 2,583, Torment Pulse 1,244 to 1,478, Decay 852 to 885.
  - At 16 m (outside Torment Pulse's 9 m and Scourge's 10 m) the spirit score falls 36% (Celeste), 41% (Seven) and 12%
    (Infernus).
  - Alchemical Fire is the known ground-effect issue. Scourge and Torment Pulse are the same kind of thing with a distance
    check instead of a toggle.
  - Scourge, Decay, Toxic Bullets and Siphon Bullets scale with the target's health, 2,500 by default. Against the Tanky
    preset (5,000 health, 35% and 30% resist) Celeste's search moves to Toxic Bullets, Siphon Bullets and Decay.
- **Impact:** large inside Spirit mode, small in Any mode today.
- **Fix:** extend the planned "time in ground effects" setting to auras (S). Consider a Full-souls default target with
  more health (S, the owner's call).

### 10. Effects built by melee are on while melee itself is excluded

- **Kind:** defaults, measured.
- **Evidence:** the fight skips melee rows (fight.ts:89) and assumes the gun fires throughout. Crushing Fists' six stacks
  come from melee hits (−19.1% of Celeste's gun build when off). Spirit Snatch's steal needs a heavy melee (−13% to −15%
  of the Spirit builds). Spirit Strike's debuff is on in the Early builds for all four heroes I ran.
- **Fix (S, data):** default these to 0 or off for the fight measure, or count one melee at t = 0 and take it out of the
  firing time.

### 11. Smaller items

- **Headshot rate 0 by default** (measured): at 25% Celeste's gun builds gain 9.4% and 11.0%. It works against the gun;
  Headshot Booster, Headhunter and the headshot shreds are worth nothing at the default.
- **Ability tiers** (measured): at Full all tiers are bought, so there is no choice. At Early (9,000 souls) points go where
  the modelled damage is, with exact ties broken towards "more points spent": Seven 0/3/0/2 (two tiers in an ultimate that
  deals 0), Celeste 0/0/2/3. Viscous comes out 3/3/2/3 at Full because a tier-3 delta pushes a damage prop below zero and
  it is clamped (compute.ts, "Negative damage clamped").
- **Scale types the engine does not apply** (A16; measured count): 11 damaging abilities read a weapon-damage or melee
  scale that is ignored (Rend, Leaping Slash, Flying Slash, Gutshot and others).
- **Hunter's Aura** is not gated by its 15 m radius, so at 20 m it is still doubled while Sharpshooter is also on. The
  search at 20 m returned 13,125 for Celeste, more than at 0 m.
- **"Requires spirit damage"** (measured): one modifier (Bullet Resist Shredder). The gate is "any active spirit profile"
  (compute.ts:344), true for every hero with one unlocked spirit ability. Negligible.

### Checked and found sound

- **Spirit power scaling is applied** (measured): +100 spirit power on Celeste's min green 3 build adds exactly 276 to her
  abilities (0.54 × 2 casts + 0.63 + 1.05 = 2.76 per point). The coefficients are the wiki's; I could not check them
  against the game.
- **Relevance pruning drops no spirit item** (measured): 155 of 156 items are candidates for Celeste, Seven, Infernus and
  Haze under all three measures. The one dropped is the unmodelled Return Fire.
- **Boons** (measured): 35 at 48,600 souls; Celeste's bullet goes 18.72 → 48.86 and she gets 38.5 spirit power. Both
  applied.
- **Lucky Shot** is exactly 25% of the weapon row in every build (expected value). **Glass Cannon** is +85% weapon damage,
  additive with the rest (A1), with kill stacks at 0.
- **Magazine and reload:** the exact timeline (first magazine full, reloads between). No bias found beyond finding 3
  (Spellslinger's −60% reload).
- **Target resists:** 30% bullet resist costs Celeste's gun build 21%; 30% spirit resist costs spirit damage 30%.
  Even-handed. Shred on a 0% target reads as a straight amp (37% shred = × 1.37).
- **Curated on/off counts by slot** are not lopsided (finding 5).

## 4. What moves the result, side by side

Celeste, min green 3, re-optimised with the real search under each change (measured; all unproven; all subject to
finding 1). "Gun" is weapon plus bullet procs, unweighted, scored under the change itself (so the window rows are 3 s
and 30 s totals, and the always-on row has every condition off).

| Change | Build (weapon / spirit / green) | Gun | Abilities + item effects |
|---|---|---|---|
| None (the app today) | 9 / 0 / 3 | 11,827 | 753 |
| Always-on only | 7 / 2 / 3 | 5,262 | 1,889 |
| Window 3 s | 8 / 1 / 3 | 3,822 | 1,481 |
| Window 30 s | 9 / 0 / 3 | 35,833 | 1,062 |
| Distance 20 m | 9 / 0 / 3 | 12,372 | 753 |
| Tanky target | 7 / 2 / 3 | 5,919 | 2,207 |
| Refresher, Echo Shard, Focus Lens on | 8 / 1 / 3 | 10,754 | 2,121 |
| 50% of bullets hit | 7 / 2 / 3 | 6,118 | 2,740 |
| Uptime estimate | 9 / 0 / 3 | 7,605 | 1,101 |
| Uptime + 50% hit | 7 / 2 / 3 | 6,547 | 1,862 |
| Hypothetical abilities | 9 / 0 / 3 | 8,381 | 2,450 |
| Hypothetical abilities + uptime + 50% hit | 2 / 6 / 3 | 1,300 | 10,010 |

No single default flips her. The ability model plus realism on the gun side does.

## 5. Build type selector: Any / Gun / Spirit (part C)

### Prototype

- A scratch test replaced the optimiser's `measure` (through `vi.mock('@dbm/engine')`) with the fight's `bySource`
  totals filtered by each source's damage type, then ran the real `optimise` (phase 1 and phase 2) at the app's defaults.
- The unfiltered bound stayed in place. It is still a valid upper bound, because every row is at least 0, so a filtered
  sum is at most the total. It is far too loose to prove anything.
- Four definitions were run:
  - **Spirit, by damage type** (the proposal as written): every row with `damageType === 'spirit'`.
  - **Spirit, by delivery:** spirit-type rows except those a bullet triggers (abilities, item actives, ability-triggered
    procs, pulses, extra casts).
  - **Gun, by damage type:** rows with `damageType === 'bullet'`.
  - **Gun, by delivery:** the weapon row and every bullet-triggered row, whatever its type.
- The prototype inherits finding 1. Where a single-swap closure under the mode's own score changed the build, both are given.

### What Spirit would recommend today (min green 3, by delivery)

| Hero | Spirit score | of which abilities | Total fight damage | vs the app's Any result |
|---|---|---|---|---|
| Celeste | 8,114 | 1,999 (25%) | 9,200 | −26.9% |
| Seven | 7,202 | 740 (10%) | 8,482 | −49.1% |
| Infernus | 12,180 | 7,423 (61%) | 13,142 | +14.7% |

- **Celeste:** Alchemical Fire · Decay, Torment Pulse, Escalating Exposure, Spirit Snatch, Scourge, Spirit Sap · Phantom
  Strike, Infuser, Diviner's Kevlar, Enchanter's Emblem.
  Swap-closed (9,088): Infuser out, Boundless Spirit in.
- **Seven:** Alchemical Fire · Cold Front, Spirit Sap, Decay, Spirit Snatch, Torment Pulse, Scourge, Escalating Exposure,
  Superior Duration · Diviner's Kevlar, Infuser, Extra Regen.
  Swap-closed (7,628): Silence Wave, Enchanter's Emblem and Phantom Strike come in for Cold Front, Infuser and Extra Regen.
- **Infernus:** Alchemical Fire, Spirit Shredder · Escalating Exposure, Superior Duration, Spirit Snatch, Torment Pulse,
  Spirit Sap, Boundless Spirit · Infuser, Phantom Strike, Diviner's Kevlar. Already swap-closed.

At min green 0, Celeste and Seven get **the same 12 items**: Alchemical Fire, Spirit Rend, Decay, Torment Pulse,
Escalating Exposure, Scourge, Spirit Snatch, Spirit Sap, Silence Wave, Boundless Spirit, Arctic Blast, Enchanter's Emblem.

**By damage type instead** (min green 3): the builds pull in bullet-fed spirit procs and the magazine to feed them.
Celeste: Alchemical Fire, Toxic Bullets, Mystic Shot, Spirit Shredder · Decay, Torment Pulse, Escalating Exposure, Spirit
Snatch, Spirit Sap · Phantom Strike, Infuser, Diviner's Kevlar (spirit 7,943, of which bullet procs 1,800). Seven adds
Tesla Bullets and Titanic Magazine (bullet procs 3,108 of 7,748). At min green 0 both add Mercurial Magnum.

### Do they look sensible to a player?

My judgement, not a measurement:

- **Infernus: yes.** Escalating Exposure, Superior Duration, Boundless Spirit, Torment Pulse, Diviner's Kevlar and Spirit
  Sap around Afterburn and Flame Dash is a recognisable spirit Infernus. Spirit Snatch (needs a heavy melee) and Phantom
  Strike are the odd picks.
- **Celeste and Seven: recognisably spirit, not recognisably theirs.** The staples are there (Escalating Exposure, Torment
  Pulse, Spirit Sap, Diviner's Kevlar, Boundless Spirit after the swap fix). But the build is a set of damage actives
  that would be the same on any hero: no cooldown, no charges, no Mystic Reverb, no Refresher, nothing chosen for Storm
  Cloud or Shining Wonder, because those abilities add 10% to 25% of the score. Seven's three unmodelled abilities are the
  reason; curation fixes this, the selector cannot.
- **Gun:** much the same builds as today's Any without the spirit actives (Alchemical Fire, Phantom Strike). Sensible
  for Haze and Wraith. By damage type it stops counting Siphon Bullets (pure), Tesla and Toxic Bullets (spirit), which a
  gun player would not expect.
  - Gun by delivery, min green 3, gun score and (total): Celeste 11,827 (12,416), Seven 16,257 (16,503), Infernus 10,426
    (11,532). Swap-closed: Celeste 14,442 (15,031), Seven 19,477 (19,722), Infernus 13,231 (14,336).

### Problems

1. **Damage type is the wrong axis for bullet-triggered procs.** Tesla Bullets, Toxic Bullets, Mystic Shot, Capacitor and
   Mercurial Magnum are spirit damage delivered by shooting. By type, Spirit rewards fire rate and magazine size, and Gun
   ignores them. By delivery, both modes do what the names suggest. Infernus is the hero where the by-type reading is
   arguably right; a third "Spirit incl. bullet procs" is possible but I would not start there.
2. **Pure and melee damage.** Siphon Bullets is the only pure row in a fight; by type it belongs to neither mode. Melee
   rows are excluded from the fight already; melee-triggered spirit procs (Spirit Strike, Spirit Snatch) are skipped by
   the fight, so they count in no mode.
3. **Indirect value mostly works, with the gaps of section 3** (measured on Celeste's Spirit build, share of spirit score):
   - works: spirit power (Boundless Spirit +20.9%, Improved Spirit +3.8%), spirit resist shred (Mystic Vulnerability
     +5.2%), amps, duration on DoTs and item effects (Superior Duration +6.5%), ability-triggered procs (Spirit Burn
     +14.3%, Lightning Scroll +11.2%, Mystic Reverb +7.5%);
   - cliff: cooldown reduction (finding 6);
   - nothing: charges (Extra Charge +0.1%), range and radius (Greater Expansion 0), Duration Extender on an instant (0);
   - off by default: Refresher, Echo Shard, Focus Lens (finding 5).
4. **Hero-agnostic item actives dominate** until abilities are curated (above), and they depend on the target standing
   within 9 to 10 m in ground effects for 10 s (finding 9, and the planned ground-time setting will cut them further).
5. **Leftover value.** A strict filter gives no reason to spend the last souls or slots on anything outside the type
   (Enchanter's Emblem and Extra Regen appear as fillers). Scoring the other type at a quarter weight gave the same core
   and slightly more total (Celeste 9,371, Infernus 13,288), and keeps the bound argument unchanged for any weights in [0, 1].
6. **Consistency across the feature.** The same filter has to reach the search, the top-5 alternatives, the no-green EHP
   run, `conditionsRelied`, the buy order and the item cards' "damage added" (all call `measure` or `bestTiers` today), and
   the result card. "Open in calculator" will show the total fight damage, which is not the Spirit score; the card should
   show both ("Spirit damage 8,114 of 9,200 total"), or the spec's anti-goal about differing numbers is broken.
7. **Weapon DPS and full combo.** Sustained weapon DPS is a gun measure by definition, and full combo and weapon scores
   come from `computeTierVariants` summaries, not `measure` (packages/optimiser/src/feasible.ts:70–75; phase2.ts:60–61).
   Start with the fight measure only and hide the selector for the other two.
8. **Share link.** One new optional field in `o` (for example `b: 'g' | 's'`, absent = Any) in `ShareOpt`
   (apps/web/src/optimiser/settings.ts:127), so old links are unchanged.
9. **Always-on only** is independent: `scoringView` changes the dataset and the conditions, the build type changes which
   rows are summed. Both pass through the same `measure` call, so they compose, as long as the bound applies both.
10. **It does not make Any right.** With finding 1 fixed the Any search still starts from one greedy seed. The selector's
    Gun and Spirit runs are natural extra seeds: Any could return the best of the three by total damage.

### Where to implement it

**In the engine, as an option on the measure**, not in the optimiser.

- `fromReport` in packages/engine/src/fight.ts is the one place that knows each row's role (weapon, rate row, cast row,
  ability-triggered proc, nested row) and its damage type. Classify there and return it: `FightResult` gains a per-class
  breakdown (or `classOf` per source id), and `MeasureSpec` gains `damage?: 'any' | 'gun' | 'spirit'`
  (packages/schema/src/engine-api.ts:199–209; packages/engine/src/measures.ts:11–16).
- The optimiser's search then needs no change for the fight: phase 1, phase 2, `bestTiers`, the buy order and the
  breakdown already pass `req.measure` through to `measure`. The Build tab can show the same split from the same function.
- Done in the optimiser instead, the classification would be duplicated outside the engine (my prototype had to rebuild a
  source-id → profile map from the dataset), a nested row of a different type inside a parent proc could not be split
  (the fight folds nested damage into the parent's id; all nested rows share their parent's type in today's data, which
  is luck), and the calculator could not show the same number.

### What the bound needs

- The fight bound is a sum of row bounds: `base()` = weapon row + best tier sum of ability rows
  (packages/optimiser/src/bound.ts:1016–1024), plus `fightItem` per item, itself a sum over the item's profiles and extra
  casts (bound.ts:1215–1263). Each term is an upper bound on that row's fight damage in every completion, and each row's
  damage is at least 0 (negative ability damage is clamped in the engine).
- So for weights w in [0, 1] per row, Σ w × (row bound) ≥ Σ w × (row damage): apply the measure's own weights to the same
  terms. The ingredient ceilings, the knapsacks and the M40.1 preconditions do not change.
- Three places need care:
  - a proc's value adds its nested rows (`nestedUse`, bound.ts:1107): weight the parent hit and each nested row by its own
    class;
  - extra casts (`extraCastEnv`, bound.ts:1174) are spirit, by delivery;
  - the weapon term gets weight 0 in Spirit, and the ability tier maximisation must run on the weighted ability sums.
- The brute-force and property tests (phase2.test.ts, bound-property.test.ts) must run once per build type. A weight
  applied in the bound but not in the measure, or the reverse, is the one way this goes wrong, and those tests catch it.
- A first version can ship with the unfiltered bound: valid, never proven. At Full nothing is proven today either, but
  Lane is, so the weighted bound should follow before the selector is called done.

### Verdict

Build it, by delivery rather than by damage type, in the engine's measure, after finding 1 is fixed. It gives the owner
what he is asking for now, and it is honest for heroes whose kits are modelled (Infernus). For Celeste and Seven it will
return a generic item-active build until the ability curation lands, so the result card should say how much of the spirit
score comes from the hero's abilities.

## 6. Suggested order

1. Fix the swap ranking (finding 1, S) and add seeds (M). Everything else is being judged through a search that cannot
   swap in a 6,400-soul item or any spirit item.
2. Build type selector on the fight measure, by delivery, with the weighted bound (M).
3. Uptime for timed buffs and ramps for cast-built stacks; melee-built stacks off in the fight (finding 3 and 10, M + S).
4. Accuracy setting (finding 4, S to M).
5. Refresher and Echo Shard on by default (finding 5, S).
6. Fractional casts and charges in the fight (findings 6 and 7, M).
7. Ability curation (finding 2, L), with the bound's "no ability modifiers" precondition lifted first.

## 7. Limits of this review

- All results at Full are unproven, time-limited search results. The one request I repeated (Infernus, min
  green 3, at 10 s and at 60 s) returned the same build, but phase 2 is time-limited and could differ on another machine.
- "Swap-closed" builds are local optima of a single-swap search I wrote in a test, with tiers fixed at 3/3/3/3. They are
  lower bounds on what a fixed search would find, not optima.
- The uptime weighting and the hypothetical Celeste abilities are estimates to show sensitivity. They are not proposals
  for values.
- The known issues (72 unmodelled abilities, ground effects for their full duration, no cast time) were not re-examined,
  only counted where they explain a number. Alchemical Fire appears in 7 of the 14 returned builds, at 478 to 889 each, and
  in every Spirit build of section 5, at 1,688 to 2,583.
- Lane, Early, Mid and Late were not run, apart from one Early check of ability tiers.
