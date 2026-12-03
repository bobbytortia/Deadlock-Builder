# Ability pass Stage 2, Task 6: batches 4 and 5

Scope: `docs/plans/2026-12-03-ability-pass-stage2.md`, Tasks 5–7 (amended at the Task 1 gate, rulings S1–S17), for
`packages/ingest/src/curation/abilities/batch4.ts` and `batch5.ts`. Worklist: `docs/ability-pass/stage2-research.md` § 4,
tables "batch4.ts (7)" and "batch5.ts (11)". Pages read from the ingest cache with `scripts/show-ability-page.ts` (no network);
the Weapon Damage page (rev 246828) with `scripts/show-wiki-page.ts --offline --revid`. Summaries are ours.

Per-cast numbers below: the ability at T3, 0 boons, 100 spirit power, no items, default settings (distance 0, target at
100% health, 2500 max health, no resists, headshot rate 0), summed over the ability's rows; "before" is `data/dataset.json` as
committed (Stage 1 curations), "after" the same build with this branch's curations.

## Shared choices

- **Melee rows** (`melee`, `heavy_melee` scales, M54 / S1): `damageType: 'melee'` (bullet and melee resist, M8), no crit, no
  falloff (melee does neither), additive amps apply (as on the hero's own melee rows), citation `scaling`. Where a T3 upgrade
  switches an ability from light to heavy melee (Rend, Bashdown, Puddle Punch) the light row keeps `minTier: 0` and resolves to
  0 from T3 (the T3 delta scales its melee coefficient by 0, A6 note / S8), and the heavy row has `minTier: 3`. There is no
  `maxTier`, so the light row shows a 0 at T3.
- **Weapon-scaled rows** (`weapon_damage_increase`, S2): bullet damage, citation `weapon_damage`, assumption A158, no crit or
  falloff unless the page says so, and **`additiveAmpsApply: false`**: M9 (and discovery.md) says bonus-weapon-damage-scaling
  abilities are not affected by additive amps. This is the existing mechanic applied to the new rows, not a new assumption.
  It does not change any number at default settings.
- **Kinetic Carbine** (`weapon_power`, S3, A159) keeps additive amps on (it is spirit damage sized by the whole weapon damage,
  not "bonus weapon damage" scaling; the page says only that spirit resist reduction applies). Open question Q4.
- **Charges** (M53) are automatic; every "(AE6)" clause in these two files is gone. No row counts charges any other way
  (`hits` never reads `AbilityCharges`).
- No row in these batches carries a new `channel` (the shared `abilities-channels.test.ts` list is unchanged). Bashdown keeps
  its lock on the shockwave row; the two melee rows of the same cast do not repeat it.

## Batch 4

| Ability | Counted now | Still out (why) | T3 per cast, before → after |
|---|---|---|---|
| Exploding Uppercut (Bebop) | `UppercutDamage` (0.01 + 1 × L), melee, 1 hit | LandingDamage (other enemies only), T2 weapon buff (AE5) | 0 → 63.01 |
| Rend (Drifter) | swipe `BonusDamage` (spirit) + close-range `Damage` (1.2 × L) / from T3 `DamageHeavyMelee` (0.55 × H), behind a distance context | — | 220 → 286 |
| Bashdown (Billy) | shockwave `Damage` (spirit, channel lock) + slam `MeleeDamage` (0.9 × L) / from T3 `HeavyMeleeDamage` (0.5 × H); T2 2 charges | holding the slam (up to 1 s) | 145 → 203 (2 casts in 10 s from T2) |
| Puddle Punch (Viscous) | `Damage` (20 + 0.6 × L, T1 +20) / from T3 `DamageHeavyMelee` (40 + 0.6 × H); T1 2 charges | T2 lifesteal (healing) | 0 → 109.6 (2 casts in 10 s from T1) |
| Flying Slash (Yamato) | `Damage` (1.2 × L), melee; T3 2 charges, 5 s apart | T2 spirit power buff (AE5) | 0 → 66 (2 casts in 10 s at T3) |
| Boot Kick (Silver) | `Damage` (0.9 × L), melee | `BonusDamage` (trigger unsettled, R5, S12) | 0 → 45 |
| Slam Fire (Silver) | — (unmodelled) | AE3 with its percent-of-health part (S12) | 0 → 0 |

L, H: the hero's light and heavy melee (Drifter 51.5 / 120, Billy 50 / 116, Viscous 63 / 116, Bebop 63, Yamato 55, Silver 50 at
0 boons).

### Exploding Uppercut (Bebop, rev 247426)
- Card: melee damage to nearby enemies, knock back; on landing, spirit damage to *other* nearby enemies. Page: launched enemies
  do not take the landing damage. So one target takes `UppercutDamage` only. Card type `melee_damage`.
- Moved to curated, `approximate: true` (T2 +30% weapon damage after a hero hit is AE5).

### Rend (Drifter, rev 244405)
- Card: a cone swipe deals spirit damage; an enemy at close range also takes bonus melee damage. `RangeForBonusDamage` (8 m,
  label "Close Range") is that range. Page: T3 gives about 7% more, heavy melee being about 2.3× light (matches 0.55 × 120 = 66
  against 1.2 × 51.5 = 61.8).
- The melee rows sit behind a `context` condition `ability.drifter_blood_blast.close_range`, `source: 'distance'`, `op: 'lte'`,
  threshold `RangeForBonusDamage` (the same form as Stalker / Discord / Tech Damage Pulse). At the default distance 0 it is on.
  A context threshold resolves with no ability stats (M14), so ability range items do not widen it (the prop carries a `range`
  scale): an under-count at 8–8×(1+range %) m.
- Fully counted now (`approximate: false` on all three rows; T3's silence is not damage).

### Bashdown (Billy, rev 246716)
- Card: the bat slam pulls enemies down and deals melee damage; the shockwave deals spirit damage. Page: minimum cast time
  `AbilityChannelTime`, can be held to 1 s (not counted); T3 about 29% more, heavy ≈ 2.32× light (0.5 × 116 = 58 against
  0.9 × 50 = 45: +28.9%).
- T2 `AbilityCharges` 2 (8 s apart, T3 5 s): two casts in a 10 s fight from T2, each with its own 0.3 s lock (M49, M53).
- `approximate: false` now on every row (the shockwave row was approximate only because the melee part was missing).

### Puddle Punch (Viscous, rev 244430)
- Card: punching an enemy deals melee damage. Page: the non-melee base is the `Damage` value; T3 switches to heavy melee.
- Data after S8: T3 `Damage` = 20 + 20 − 40 = 0 with melee coefficient 0.6 × 0 = 0; `DamageHeavyMelee` = 40 + 0.6 × H. The page's
  "about 60% more at T3" is not reproduced (109.6 / 77.8 = +41% at 0 boons); data wins (noted in the model notes).
- T1 2 charges, 1.7 s apart; T3 cooldown 10 s: casts at 0 and 1.7 in 10 s (the recharge started at 0 ends at 10, outside).
- Moved to curated, `approximate: false`.

### Flying Slash (Yamato, rev 244434)
- Card: reel to an enemy, melee damage on arrival. Page: breaking the connection does no damage; at T3, 2 charges 5 s apart
  (`AbilityCharges` and `AbilityCooldownBetweenCharge` exist only as T3 deltas; M53 reads them).
- Moved to curated, `approximate: true` (T2 spirit power buff, AE5).

### Boot Kick (Silver, rev 245338)
- Page: the kick is melee damage although the card shows the spirit icon (`Damage` card type `tech_damage`); only the bonus on a
  marked target is spirit. `BonusDamage` stays out (S12: its trigger is unsettled).
- Moved to curated (partial), `approximate: true`.

### Slam Fire (Silver)
- Stays `unmodelled`. Note refreshed: the percent-of-health part now has an engine form (AE10) but stays with the weapon-fire
  part per S12.

## Batch 5

| Ability | Counted now | Still out (why) | T3 per cast, before → after |
|---|---|---|---|
| Kinetic Carbine (Paradox) | one shot of `MinBonusBulletDamage` (uncharged), spirit, crit `HeadshotBonus` % | charging to `MaxBonusBulletDamage` (player's choice; no lock stated) | 0 → 38.885 |
| Chimera Mk1 (Danny) | + `ExplosionBulletDamage` (70 + 1.4 × wd%), bullet | T3 lockout cut | 340 → 410 |
| Jettison Fuel (Danny) | + spray: `DPS` (30 + 0.8 × wd%) every `TickRate` for `AbilityDuration`, bullet dot | shred, T2 fire-rate buff (AE5) | 190 → 250 |
| Close The Deal (Danny) | impact × (1 + `BonusDamagePercent`/100) below `LowHealthEnemyThresholdPct` | fall damage (S12) | 260 → 260 (403 at 49% target health) |
| Paradoxical Swap (Paradox) | unchanged | T3 `MaxHealthDamage` (S11: no damage type named) | 260 → 260 |
| Gutshot (Venator) | `Damage` (60 + 0.7 × wd%, T1 +25), bullet; near-wall `BonusDamage` behind a toggle, default off | T3 blessed heavy melee | 0 → 85 |
| Ira Domini (Venator) | `StakeCount` × `Damage` (120 + 1.5 × wd%), bullet, 30% crit; blessed `BonusDamage` (pure) on the final stake, on all from T3; execute `ExecuteThreshold`% of max (pure) at ≤ 8% target health | weapon lock while the crossbow is out; vampire bonus; T1 move speed | 0 → 840 |
| Scrap Grenade (Rat King) | — (unmodelled) | S16: the page does not say one target takes each detonation | 0 → 0 |
| Rat Swarm, Card Trick, Time Wall | — (unmodelled) | notes refreshed (S6, S12, AE5) | 0 → 0 |

### Kinetic Carbine (Paradox, rev 244420)
- Card: charge a shot of spirit damage that time-stops; damage grows with weapon damage. Page: charge-up over
  `MaxChargeDuration`; damage and time-stop grow with charge time; scaling from a full burst's weapon damage (boons and items);
  spirit power does nothing; spirit resist reduction applies, bullet resist reduction does not; Headshot Booster and Headhunter do
  not apply. Weapon Damage page (rev 246828), ability crit table: Kinetic Carbine's crit damage is its `HeadshotBonus`.
- **Choice:** the page settles the range (Min uncharged, Max at full charge) but not which a cast delivers: how long to charge is
  the player's. Power Slash counts the full charge because its card commits Yamato to a channel (lock). Neither the Carbine's
  card nor the page says Paradox cannot shoot while charging, so a full-charge row would have no lock and would count the
  bigger shot for free. Following the instruction's fallback, the **lower figure** is curated (`MinBonusBulletDamage`, A144
  "the low end", with A159), no channel. Open question Q1.
- Moved to curated, `approximate: true`.

### Chimera Mk1 (Deadman Danny, rev 246578)
- Card: the overheat dive ends in an explosion that deals damage; `ExplosionBulletDamage` card type `bullet_damage` beside the
  spirit `ExplosionDamage`. Weapon Damage page: Danny cannot crit. Falloff not stated: off.
- Added `explosion_bullet` (assumptions A153, A158). 70 at 0 weapon %, 140 at 50%.

### Jettison Fuel (Deadman Danny, rev 246578)
- Card: spray fuel dealing weapon DPS, building to a spirit backblast. Page: the spray's weapon damage applies on-hit and build-up
  effects; "while being channeled" Danny cannot use grounded dashes (nothing about shooting), so no lock (as Stage 1 decided).
- Added `spray`: a `dot` of `DPS` for `AbilityDuration` (2 s), ticks every `TickRate` (0.1 s), bullet, no crit (Danny), no falloff
  (not stated), not a zone (it follows Danny's aim). A140 (the target stays in it for the whole duration) and A158.
- The bullet procs the spray would trigger are not counted (the engine's bullet procs read the weapon's firing time only).

### Close The Deal (Deadman Danny, rev 246578)
- Card: damage is increased to enemies under 50% health. `multipliers: [{ pct: BonusDamagePercent, condition, minTier: 0 }]` on
  the impact, with a `context` condition `targetHealthPct lt LowHealthEnemyThresholdPct` ("under", so `lt`; off at 50% and at the
  default 100%). The fall damage stays out (S12).

### Paradoxical Swap (Paradox, rev 244420)
- `MaxHealthDamage` exists only as a T3 delta (no prop, so no card type), and the page does not name its damage type: still not
  counted (S11). Note refreshed.

### Gutshot (Venator, rev 246620)
- Card: a shotgun blast dealing weapon damage; enemies near a wall are stunned and take bonus weapon damage. Both props card type
  `bullet_damage`. Crit and falloff not stated: off.
- `blast` (`Damage`, A158) and `wall` (`BonusDamage`, toggle `ability.ability_priest_knockback.near_wall`, default off: a
  positioning outcome, A137, with A158). The T3 blessed heavy melee stays out (it reads Ira Domini's props through a later melee).
- Moved to curated, `approximate: true`.

### Ira Domini (Venator, rev 246620)
- Card: 3 stakes of strongly increased weapon damage; the final stake is blessed (bonus pure damage, executes low-health
  enemies). Page: hitscan; 30% critical headshot damage (also the Weapon Damage page's table, rev 246828); the execute adds pure
  damage of `ExecuteThreshold`% of max health when the hit leaves the target under the threshold; Venator cannot shoot during the
  ~1 s weapon swaps and the ~0.8 s reload between stakes.
- Rows:
  - `stakes`: `Damage` × `StakeCount` hits, bullet, `canCrit: true`, `critBonusPct: { const: 30 }` (page literal), no falloff,
    A138 (every stake lands) and A158.
  - `blessed`: `BonusDamage` (95 + 3.6 per boon, T2 +65; the `weapon_damage` ×1 entry is a marker, S4/A16), pure, 1 hit.
  - `blessed_all` (`minTier: 3`, T3 "All Stakes are Blessed"): `BonusDamage` × **const 2**. This is the card's 3 stakes less the
    final one already counted; the schema has no sum or `maxTier`, so the literal is used and the test pins `StakeCount` = 3 with
    no upgrade to it (the test fails if the count ever changes). Open question Q2.
  - `execute`: `amountPctOfHealth: { percent: ExecuteThreshold, of: 'max' }`, pure, `ignoresResist`, `ignoresAmps`, once per cast,
    behind `targetHealthPct lte ExecuteThreshold` (S9; under-counts a target the stakes push under 8%). At T3 several blessed
    stakes could each re-trigger the execute in game; counted once (Review Focus).
- Not marked as a channel although the page says Venator cannot shoot during the swaps and reloads: the lengths are only "~"
  figures on the page, not props, and the total crossbow time is the player's (under-marked, as M49 does elsewhere). Open
  question Q3.
- Moved to curated, `approximate: true`.

### Scrap Grenade (Rat King, rev 247406)
- S16 requires the page to support one target taking each detonation. The page says the grenade bounces towards enemies within
  50.8 m and lists the conditional weapon items that apply; it does not say each detonation lands on the same target. Stays
  `unmodelled` with that reason. If the controller reads the bounce note as enough, the rows are ready: `DamagePerShrapnel`,
  `hits: { const: 3 }` (base `Detonations`), plus `BigExplosionDamage` with `minTier: 3`, both bullet, A158 (Q5).

### Rat Swarm, Card Trick, Time Wall
- Notes no longer say they wait for AE6/AE7. Rat Swarm: still R5 (rats per target; `RatsAttached` undefined), S12. Card Trick:
  its charges come from hits (`AbilityChargesConditionally`), outside M53 (S6); waits for a card rate (S12). Time Wall: buff only
  (AE5); its T3 charges are counted by M53 but add nothing.

## Proposed assumption text

None new is needed: every row cites an existing id (A16, A137, A138, A140, A144, A153, A157, A158, A159). Text updates for
integration:

- **A153** (now outdated): "Chimera Mk1's overheat explosion reaches the target once per cooldown (its spirit `ExplosionDamage`
  and weapon `ExplosionBulletDamage`), and Jettison Fuel's backblast hits it once per cast." (drop "the weapon-scaled parts
  need AE2").
- **A144** add Kinetic Carbine to the list: "Kinetic Carbine at `MinBonusBulletDamage` (no charge time)".
- **A138** add Ira Domini (every stake lands) to its users; **A140** add Jettison Fuel's spray.

## Data observations

- `ExecuteThreshold` (Ira Domini) has unit `unknown` and card type `damage`; it is a percent of max health (page).
- `Damage` on Boot Kick has card type `tech_damage` but is melee (page).
- Puddle Punch: the page's "~60% more at T3" is 41% with today's data (stage2-research § 5.6).
- `RangeForBonusDamage` carries a `range` scale that context thresholds ignore (M14).

## Open questions

- **Q1 Kinetic Carbine charge.** Lower figure counted (instruction fallback). Alternative: `MaxBonusBulletDamage` (A139) with a
  `channel` lock of `MaxChargeDuration`, if the controller accepts that Paradox cannot fire her gun while charging (not stated on
  the page or card). At T3 that is 88.375 instead of 38.885 per cast at 0 boons.
- **Q2 Ira Domini T3 blessed count** uses the literal 2 (= `StakeCount` − 1); a sum ValueRef or a `maxTier` on rows would remove it.
- **Q3 Ira Domini weapon lock.** The crossbow replaces the gun for the stakes (page: no shooting during ~1 s swaps and ~0.8 s
  reloads); not marked (no prop). Marking it would also need `abilities-channels.test.ts` updated.
- **Q4 Additive amps on weapon-scaled rows.** Off per M9 on `weapon_damage_increase` rows; on for Kinetic Carbine. M9 is itself
  outdated (A22).
- **Q5 Scrap Grenade** stays unmodelled (S16); ready rows above if ruled in.

## Shared tests

- `packages/ingest`: all pass (34 files, 502 tests) on the committed dataset.
- **`packages/engine/test/weapon-scales.test.ts` "the unmodelled values list reads them too (Exploding Uppercut)"** fails once
  `data/dataset.json` is regenerated with these curations: Exploding Uppercut is now curated, so it is no longer in
  `report.unmodelled`. Fix at integration (engine owner): use another unmodelled ability with such a scale, e.g. Scrap Grenade's
  `DamagePerShrapnel` (60 + 0.6 × weapon %: 60 at 0, 90 at 50%). Checked by running `pnpm ingest --offline`, the
  engine and optimiser tests, then restoring `data/dataset.json` and `data/ingest-report.json`; the optimiser tests (soundness,
  bound-property) pass on the regenerated dataset.
