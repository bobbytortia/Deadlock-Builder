# Ability pass Stage 2, Task 7: batches 6 and 7 and the auto abilities

Plan: `docs/plans/2026-12-03-ability-pass-stage2.md` (Tasks 5–7, rulings S1–S17). Worklist: `docs/ability-pass/stage2-research.md`
§ 4 ("batch6.ts (4)", "auto fixes (5)") and § 3 (charged abilities). Pages read from the ingest cache with
`scripts/show-ability-page.ts <key> --props`; no network. Summaries below are my own words.

Numbers: tier 3, 100 spirit power, 0 boons, no items, default settings (target 2500 max health at 100%, 0 resists, distance 0,
1.5 s in ground areas) unless stated. "Casts" = casts in a 10 s fight (M38, M53). "Before" = the engine before Stage 2 (one
cast per cooldown, A16 scales unapplied); "now" = this branch.

## Part A: batch 6

### Living Ink (Violet, `ability_artist_homingbrush`), Violet rev 245413 — notes changed

- Page: Empower and Draw are separate uses and each spends a charge; the charge delay applies only to Empower. The spirit splash
  is per empowered bullet. Nothing suggests two Empowers on one target interfere: each is three independent bullet hits.
- Change: the "second charge (AE6)" and "one Empower per cooldown (R8)" clauses removed. Counted now: one Empower per charge
  (2 charges, at least 7 s apart). New stated assumption: every charge goes to Empower (Draw unused). The row still counts
  `MaxShots` hits per cast, so charges are not counted a second way.
- Per cast 435 (35 + 1.1 × 100 = 145 × 3) unchanged; casts 1 → 2 (t = 0 and 7 s; recharge 18 s).

### Assassinate (Vindicta, `citadel_ability_hornet_snipe`), Vindicta rev 244428 — notes changed

- Page: Vindicta stays scoped after a shot whether or not a charge remains; the damage rises from 50% to 100% over the first
  second scoped; each charge counts as its own ultimate cast for Lightning Scroll and hitting one target several times applies
  several stuns (so several shots on one target is a case the page expects).
- Full-scope reading still fair: the gap is 2.5 s and full charge takes 1 s (`TimeToFullCharge`), so even if the charge-up
  restarts after each shot the second shot can be fully charged. The page does not say whether it restarts.
- Change: "second charge (AE6)" removed; the low-health bonus stays out (S12) and the note now says so.
- Per cast 183 (90 + 0.93 × 100) unchanged; casts 1 → 2 (t = 0 and 2.5 s).

### Guided Owl (Grey Talon, `ability_guided_arrow`), Grey Talon rev 247463 — execute added

- Page: the T3 execute deals pure damage; the owl's spirit damage lands before the threshold is checked. Upgrade text: after the
  hit, kills enemies below 22%. `LowHealthEnemyThresholdPct` exists only as the T3 delta (22).
- Change: second row `execute`, the S9 pattern: `instant`, `amountPctOfHealth { percent: const 100, of: current }`, pure,
  `ignoresResist`, `ignoresAmps`, `minTier: 3`, `amount: const 0`, hits 1, behind the context condition
  `ability.ability_guided_arrow.execute` (target health ≤ `LowHealthEnemyThresholdPct`). `approximate: true` for the
  under-count (the build's target health is read before the explosion lands, the page checks after).
- Numbers: 408.744 at 100% target health (no execute row, unchanged); at 20% target health 408.744 + 500 = 908.744
  (100% of 2500 × 0.20, unaffected by resist); at 25% no execute. Not charged.

### Fixation (Haze, `ability_stacking_damage`) — stays `unmodelled` (S12)

- Note refreshed: the T3 `weapon_damage_increase` scale on `DamageBonusFixedPerStack` now resolves (M54) and shows in the props,
  but the per-stack weapon buff it scales is still not counted (AE5, AE9).

No other batch-6 `modelNotes` named AE2, AE6, AE7, AE8 or AE10 (grep).

## Part B: auto abilities (batch 7)

### Curated

**Rake (Mina, `ability_vampirebat_steallife`), Mina rev 245411.** Card: the slash's spirit damage grows with the target's
missing health; `MissingHealthDamagePercentage` (6, T3 +7) is labelled "Missing Health Damage" with a spirit card type. Curated as
the auto hit restated (`damage`, spirit, `Damage`, 1 hit, approximate false) plus `missing_health`: an `instant` with
`amountPctOfHealth { percent: prop MissingHealthDamagePercentage, of: missing }`, spirit, `amount: const 0`, `approximate: true`
(card reading, no worked number). Not charged. Per cast at 100% target health 220 → 220 (the new part is 0); at 40% target health
220 + 13% × 1500 = 415; at 20%, 220 + 260 = 480. Not counted: the execute of non-heroes below `TrooperExecuteThreshold`.

### Checked, left auto

| Ability | Page (rev) | Evidence and decision | Per cast before → now (T3, 100 SP) | Casts (10 s) |
|---|---|---|---|---|
| Grapple Arm (Bebop, `citadel_ability_hook`) | Bebop 247426 | One hook hit on one target; `Damage` 0 + 0.7 × light melee, card type melee. Auto row: melee, no falloff, no crit, 1 hit, not charged: right. T1's +20% weapon damage against the victim is a debuff (AE5), not counted. | 0 → 44.1 (0.7 × 63) | 1 |
| Consecrating Grenade (Venator, `ability_priest_flashbang`) | Venator 246620 | Auto row is the impact `Damage` only (bullet, falloff on, no crit, 1 hit); the burn `DPS` is not counted, as S4 requires (burning targets damage their allies). Card: the explosion deals weapon damage, so bullet is right. Falloff: not stated on the page; it changes nothing at the default distance 0. T3's 1 charge gives no extra use (page), and the engine casts it as before. | 35 → 35 (+1 × weapon %; 0 here) | 1 |
| Rule, Ratannia! (Rat King, `ability_ratking_standard_bearer`) | Rat King 247406 | One slam on enemies in line of sight (page); bullet type (card: weapon damage), 1 hit, not charged: right. Falloff on: not stated; no effect at distance 0. The 2 s cast delay is not marked as a channel (auto rows carry no channel; the page says items can be used after the windup). | 350 → 350 (+1.2 × weapon %; 0 here) | 1 |
| Splatter (Viscous, `viscous_goo_grenade`) | Viscous 244430 | Left as is (S12): the page says it hits once per bounce with the later hits at 50/38/26%, but not whether the bounces land on the same hero. | 260 → 260 | 1 |

### Charged auto abilities (the 13 time-charged; plus Leaping Slash for M54)

The question for each: do several charges on one target each deal the row's damage (S17)? No `chargesStack: false` entry was
needed: no cached page shows a non-stacking effect.

| Ability | Page (rev) | Finding | Decision | Per cast (T3, 100 SP) | Casts (10 s): before → now |
|---|---|---|---|---|---|
| Call Bell (The Doorman) | The Doorman 244438 | Tip: T3 lets several bells be stacked at once for a big burst on one target. Each bell's impact and explosion are separate hits. | verified, counted per charge | 425 | 1 → 2 |
| Kinetic Pulse (Dynamo) | Dynamo 244406 | A travelling ground pulse, one hit each; nothing on several pulses on one target. | unverified, counted per charge | 405 | 1 → 2 |
| Pillow Toss (Rem) | Rem 247424 | One projectile hit per throw; silent on repeats. | unverified, counted per charge | 335 | 1 → 2 |
| Charged Shot (Grey Talon) | Grey Talon 247463 | Each arrow a separate hit; the T3 bounce cannot hit the same target twice (one arrow, not charges). Silent on repeat arrows. | unverified, counted per charge | 334 | 1 → 2 |
| Hex-Lined Snap Trap (Venator) | Venator 246620 | Each trap springs on the first enemy that touches it; no limit on active traps. A trap's damage is its own hit; nothing says a second trap on the same hero deals nothing. The auto row already assumes the target walks into the trap. | unverified, counted per charge | 300 | 1 → 2 (3 charges, 8 s apart) |
| Entangling Thorns (Ivy) | Ivy 244439 | A ground patch; damage and slow re-applied every 0.25 s. Silent on two overlapping patches. At the data the gap (5 s) exceeds the duration (4 s), so two casts never overlap without duration items. | unverified, counted per charge (no overlap at base) | 580 | 1 → 2 |
| Radiant Daggers (Celeste) | Celeste 246748 | Page has a tip only; card: an explosion on every target in the area and a self buff that stacks each time it hits a hero (repeat hits expected). | unverified, counted per charge | 188 | 1 → 3 |
| Powder Keg (Holliday) | not cached | Holliday page not in the cache. | left, not checked | 315 | 1 → 3 |
| Bounce Pad (Holliday) | not cached | as above; one charge, so casts unchanged | left, not checked | 97.2 | 1 → 1 |
| Bookwyrm (Paige) | not cached | Paige page not in the cache. | left, not checked | 722 | 1 → 1.76 (second cast's DoT clipped at 10 s) |
| Napalm (Infernus) | not cached | Infernus page not in the cache. | left, not checked | 100 | 1 → 2 |
| Flame Dash (Infernus) | not cached | as above; T3 2 charges 14 s apart (outside 10 s; the combo counts 2) | left, not checked | 360 | 1 → 1 |
| Frost Grenade (Kelvin) | not cached | Kelvin page not in the cache. | left, not checked | 230 | 1 → 2 |
| Leaping Slash (Calico, `ability_nano_dash`) | not cached | Calico page not in the cache; `ImpactDamage` 10 + 0.8 × light melee, card type melee. Not charged. | left, not checked | 110 → 160.4 (T3 +100; 0.8 × 63) | 1 |

## Proposed assumption text

- **Living Ink, charges:** every Living Ink charge is spent on Empower; Draw (which also spends a charge) is not used. Counting
  two Empowers per charge cycle is the upper reading of the charge use.
- **Rake, missing health:** `MissingHealthDamagePercentage` is a percentage of the target's max health minus current health,
  dealt as spirit damage with the slash (card label and card type; the page has no worked number).
- **Charges on auto abilities (M53):** for Kinetic Pulse, Pillow Toss, Charged Shot, Hex-Lined Snap Trap, Entangling Thorns and
  Radiant Daggers the page does not say that several charges can each damage one target; they are counted per charge. For
  Powder Keg, Bounce Pad, Bookwyrm, Napalm, Flame Dash and Frost Grenade the page is not cached and the question is unchecked.

## Data observations

- `LowHealthEnemyThresholdPct` on Guided Owl exists only as the T3 delta (no base prop), so the context threshold resolves to 0
  below T3; harmless, since the execute row has `minTier: 3`.
- Entangling Thorns is a ground patch ("summon a patch of thorns", page and card) but its auto row is not a zone (R7). With a zone
  it would count at most 1.5 s of its 4 s per cast at the default. Not changed here (outside this task's charge and scale
  checks); see open questions.
- Rule, Ratannia! has a 2 s `AbilityCastDelay` windup; an auto row cannot carry a channel lock (M49 rows are curated).

## Open questions

1. Entangling Thorns (and the uncached Powder Keg, Bookwyrm, Flame Dash DoT rows, whose ground-area nature I could not check):
   should auto DoT rows for ground patches be curated as zones (R7)? This changes their numbers beyond charges.
2. Fetch the six uncached hero pages (Holliday, Paige, Infernus, Kelvin, Calico) in a later network-allowed task to settle the
   stacking question for their charged abilities and the Leaping Slash check.
3. Falloff on the weapon-damage abilities Consecrating Grenade and Rule, Ratannia!: the auto rows have it on; no cached page
   says. It has no effect at the default distance 0.
