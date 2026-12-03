# Ability pass Stage 3, Task 1: research and curation worklist

Scope: `docs/plans/2026-12-03-ability-pass-stage3.md`, Task 1. Everything below is from wiki pages fetched through the ingest's
`HttpClient` (cached under `packages/ingest/.cache`, keyed by revid), from `data/dataset.json` and from reading the code. Summaries
are ours; short formulas and prop names only. Every figure is a prop value from `data/dataset.json` (at 0 spirit power and 0
boons unless a spirit scale is shown) or a literal the page states with its revid. Where the page and the props disagree this
document says so.

Helpers under `packages/ingest/scripts/` (all offline except `stage3-pages.ts`, which asks the wiki for current revisions through
`HttpClient`, one request per 1.2 s):
- `stage3-worklist-data.ts`: the worklist and the buff/debuff table as data (our wording).
- `stage3-worklist.ts`: the self-check (section 7) and the generator of the two tables below (`--table`, `--mods`). Per-tier values use
  the engine's own `applyUpgradeDelta` (A6): a delta adds (or, for a scale-only `Multiply`, multiplies the coefficient, S8).
- `stage3-show.ts <ability_key>…`: one ability's description, props per tier and upgrade texts.
- `stage3-pages.ts [--diff <ability_key>]`: old cached revid against current revid per worklist page, and whether the ability's own
  `{{AbilitySection}}` changed.
- Existing `show-ability-page.ts` and `show-wiki-page.ts` were used to read pages.

## 1. Pages read

### 1.1 Hero pages for the worklist (old cached revid from `data/ability-pages.json`, current revid asked on 2026-12-03)

Section changed = the ability's own `{{AbilitySection}}` text differs between the two revisions (`stage3-pages.ts`).

| Page | old revid | current revid | worklist rows on it | own section changed |
|---|---|---|---|---|
| Abrams | 244399 | 244399 | 1 | no |
| Apollo | 247416 | 247416 | 1 | no |
| Baba | 245406 | 245406 | 2 | no |
| Bebop | 247426 | 247426 | 1 | no |
| Billy | 246716 | 246716 | 1 | no |
| Celeste | 246748 | 246748 | 1 | no |
| Deadman Danny | 246578 | 246578 | 1 | no |
| Drifter | 244405 | 244405 | 1 | no |
| Graves | 245407 | 245407 | 2 | no |
| Grey Talon | 247463 | 247463 | 2 | no |
| Haze | 244409 | 244409 | 2 | no |
| Ivy | 244439 | 244439 | 1 | no |
| Lady Geist | 245403 | 245403 | 1 | no |
| Lash | 244414 | 244414 | 2 | no |
| Mina | 245411 | 245411 | 2 | no |
| Mirage | 244417 | 244417 | 1 | no |
| Nurse Harrow | 245216 | 245216 | 1 | no |
| Paradox | 244420 | 244420 | 3 | no |
| Rat King | 247406 | 247406 | 2 | no |
| **Rem** | 247424 | **247553** | 2 | **Lil Helpers: yes** (one added note, see 5) |
| Seven | 246824 | 246824 | 2 | no |
| Shiv | 244423 | 244423 | 1 | no |
| Silver | 245338 | 245338 | 2 | no |
| Sinclair | 246829 | 246829 | 1 | no |
| Victor | 244427 | 244427 | 2 | no |
| Vindicta | 244428 | 247479 | 3 | no (the two revisions' text is identical) |
| **Violet** | 245413 | **247484** | 3 | **Living Ink: yes** (reworded notes, see 5); Flow State, Still Life: no |
| Vyper | 244464 | 244464 | 3 | no |
| Warden | 244432 | 244432 | 1 | no |
| Wraith | 244433 | 244433 | 2 | no |
| Yamato | 244434 | 244434 | 1 | no |

The `Rat King` hero page (247406) covers Scrap Grenade and Rat Swarm; its text is unchanged. Of the 31 pages only three moved
(Rem, Violet, Vindicta), and only two ability sections changed.

### 1.2 Other pages read (title, revid)

| Page | revid | Used for |
|---|---|---|
| Damage Amplification | 246656 | Which abilities give which amp and whose damage it covers (outgoing, incoming "caster only" / "all sources", instance); the 26 Nov 2026 rework banner; the stacking rule by category |
| Weapon Damage | 246828 | Flat Weapon Damage section and its (commented-out) ability table; Spreadshots (Grey Talon with Rain of Arrows) |
| Build-Up | 184688 | Build-up decays after 2 s without a new stack; per-shot build-up is cut by falloff; melee counts as one shot |
| Violet/Update history | 245388 | Living Ink: weapon part no longer has falloff (26 Nov 2026); T3 +30% to +45% |
| Wraith/Update history | 246721 | Card Trick generation cut by 20%; Full Auto scaling history |
| Mirage/Update history | 245377 | Djinn's Mark: tooltip rewritten per stack, "a stack increases the damage by 200%"; nothing on what applies a mark |
| Victor/Update history | 247422 | Aura of Suffering T3 +15% to +16%; nothing on the ramp |
| Apollo/Update history | 246758 | Flawless Advance: cooldown starts at cast; stun refunds a stab; nothing on the figures |
| Haze/Update history | 215689 | Fixation weapon-damage scaling history; Bullet Dance range and targeting |
| Mina/Update history | 245375 | Love Bites no longer applies its flat on-hit damage to abilities |
| Silver/Update history | 245383 | Slam Fire figures history, +100% against NPCs |
| Seven/Update history | 215702 | Power Surge duration no longer scales with spirit power |
| Vindicta/Update history | 204364 | Flight history; Assassinate +5% weapon damage per kill (later 6%) |
| Rat King/Update history | 245381 | Scrap Grenade and Rat Swarm history; nothing on targets per detonation |

Already cached and re-read, not refetched: `Data:AbilityData.json` (246694 in the dataset meta), the ability cards in
`data/dataset.json`. No Cloudflare challenge, no HTML-for-JSON response and no TLS error occurred.

## 2. What the code supports today (read only)

### 2.1 How `Ability.modifiers` are applied

- The ability's `modifiers` ride into the engine as an `Owner` (`packages/engine/src/compute.ts:60-74`, `modifiers: a.modifiers` at
  :72). Only abilities the build has unlocked are owners (`compute.ts:348-354`: `state !== 'locked'`), so a debuff or buff of a locked
  ability never applies.
- `collectActive` (`packages/engine/src/stats.ts:400-421`) is the gate for items and abilities alike: skip when `mod.minTier >
  o.state` (:408, `o.state` is the ability's tier, 0 for items), then `requires: 'headshots'` / `'spirit_damage'` (:410-411), then the
  condition (:413-418): a `toggle`, `context` or `ability_slot` condition switches the modifier on or off; a `stacks` condition
  multiplies the value by the stack count (`mult`).
- Values resolve against the modifier's own owner at its tier (upgrade deltas of tiers 1..state applied, A6) with the build's spirit
  power for the second pass and no weapon or melee figures (`stats.ts:84`, `zeroCtx`; M54): so a modifier value can be a prop, a
  constant, a product, `negate`, with spirit and boon scaling only. A `weapon` or `melee` scale on a modifier value is not
  resolvable there.
- Self stats: `selfMods` are `target: 'self'` modifiers on stats that are not in `ENEMY_STATS` (`stats.ts:91`; the set is :24-33).
  Spirit power and spirit power % are summed first (:105-125; flat adds, percent factors multiply), then every other self stat is a
  `Trace` sum of the values (:139-148); `weapon_damage_pct` adds with investment and the what-if extra (A1).
- Enemy stats: only `target: 'enemy'` modifiers on `ENEMY_STATS` count (`stats.ts:92`): `bullet_resist_shred`, `spirit_resist_shred`,
  `amp_additive`, `amp_multiplicative`, `amp_instance`, `spirit_damage_reduction`, `enemy_weapon_damage_pct`, `enemy_fire_rate_pct`.
  **Consequence:** an outgoing damage amp such as Flow State T3, Bloodscent, Air Drop or Aura of Suffering's amp on enemies must be
  written `target: 'enemy'` with an `amp_*` stat (as Rebuttal is, A22); a `target: 'self'` amp is dropped silently by the filter on :91.
- Per-ability scope: `appliesTo` (`ultimate`, `not_ultimate`, `slot_condition`, `charged`; `compute.ts:106-122`) limits a modifier
  to matching abilities, which then resolve their own stats (`compute.ts:506-535`, the `r2` pass). **There is no "this ability's
  own rows" filter**: a buff the page limits to the ability's own bullets (Living Ink's empowered bullets, Time Wall's crossing
  bullets, Slam Fire's three shots) can only be build-wide or modelled inside a row.
- `extraCast` and `resistIgnoreChance` are item mechanisms (M31, M32); `exceptUltimate` (M19 note) is Diviner's Kevlar's.
- Bound: `packages/optimiser/src/bound.ts:382-383` returns +infinity for any hero whose ability has a modifier (Task 2 replaces
  that). No ability in the dataset has a modifier today.

### 2.2 Condition kinds and `minTier`

- `Modifier.minTier` (0-3) is checked against the ability's current tier at `stats.ts:408`. A modifier whose prop appears only as a
  delta (e.g. `BuffBaseWeaponPct`, T2) needs `minTier` equal to the tier that adds it, because the base prop does not exist
  (`applyUpgrades`, `resolve/index.ts:39-50`, reads a missing base as 0: below that tier the value is 0 but the toggle would still show).
- Condition kinds (`packages/schema/src/effects.ts:64-115`): `toggle` (id `ability.<key>.<name>`, default on/off, optional `zone`),
  `stacks` (`max: ValueRef`, default, optional stored `ramp`), `context` (`distance` or `targetHealthPct` against a threshold prop),
  `ability_slot`. A modifier's `condition` is one id; a damage row can additionally carry M51 `multipliers` gated by a toggle or
  context condition.
- The `ramp` of a stacks condition is read by the fight (M38, `compute.ts:878-893`) as a time ramp (`perSecond` or
  `secondsToMax`, both `ValueRef`s); nothing derives a ramp from the weapon's hit rate, which Fixation and Essence Theft need
  (AE9).

### 2.3 Every `Modifier` stat (`packages/schema/src/effects.ts:17-52`)

Weapon: `weapon_damage_pct`, `flat_weapon_damage`, `headshot_flat_damage`, `fire_rate_pct`, `clip_size_pct`, `clip_size_flat`,
`bullet_speed_pct`, `falloff_range_pct`, `crit_bonus_scale_pct`, `melee_damage_pct`, `heavy_melee_damage_pct`, `reload_time_pct`.
Spirit: `spirit_power`, `spirit_power_pct`, `ability_duration_pct`, `ability_range_pct`, `ability_cooldown_pct`, `ability_charges`,
`item_cooldown_pct`. Enemy side: `bullet_resist_shred`, `spirit_resist_shred`, `amp_additive`, `amp_multiplicative`, `amp_instance`,
`enemy_weapon_damage_pct`, `enemy_fire_rate_pct`, `spirit_damage_reduction`. Defensive: `max_health`, `max_health_pct`, `bullet_resist`,
`spirit_resist`, `melee_resist`, `bullet_lifesteal_pct`, `spirit_lifesteal_pct`.

No stat exists for: bullet evasion, move speed, barrier strength, stamina, "unlimited ammo" or instant reload, bullets per shot
(multishot), outgoing healing, weapon range as a hard range (`falloff_range_pct` exists but the engine does not apply it:
`notApplied`), item range or item duration. Section 6 lists which abilities this touches.

### 2.4 Can an ability own a `proc` or `build_up` row with a bullet trigger?

**Schema: yes.** `DamageProfile` is the same union for abilities and items; the Dataset check only forbids M51 `multipliers` on a
`build_up` and with `amountPctOfHit` (`packages/schema/src/dataset.ts:143-154`) and requires a `build_up`'s `onTrigger` to exist on
the owner (:167-170). **Engine: the row is computed but counted wrongly.** `profileSource` handles `on_hit_proc` with trigger
`bullet` for any owner (`packages/engine/src/sources/profiles.ts:349-422`): per hit = the amount, `perSecond` = hits per second x
chance (capped by its cooldown), `perUse` = one hit. What reads the row next:

- **Weapon measure** (`measures.ts:20-22`: `weaponSustainedDps + procSustainedDps`): `procDps` sums only rows with
  `origin.kind === 'item'` (`compute.ts:827-834`). An ability-owned bullet proc adds nothing to the weapon measure.
- **Combo** (`compute.ts:708-713`): `origin.kind === 'ability'` adds `perUse x charges` (M53), and the `perUse` of a bullet proc is one
  hit, so a Power Surge row would count one shock per cast. A `build_up` row has no `perUse` and adds nothing.
- **Fight** (`fight.ts:262-300`): the roles that make a bullet-triggered row follow firing seconds (`kind: 'rate'`, `build_up`
  skipping its nested row) are assigned in a loop over `itemOwners` only (`compute.ts:836-863`). An ability-owned row gets no role
  and falls to `castDamage` (`fight.ts:234-253`): `perUse` once per cast, spread over `durationSeconds` (none): again one bullet
  per cast.
- **Locks** (`fight.ts:117-123`, 337-): bullet-triggered `rate` rows count only firing seconds outside a channel lock, so a
  weapon-fire channel such as Bullet Dance would also drop its own procs inside the dance.
- **Build-up** rate and shots-to-trigger (`profiles.ts:430-440`, `compute.ts:794-824`) are item-only for the same loops.

So Tasks 3 to 5 need the item-only loops widened (or a new ability-owned form), not new row kinds for Power Surge, Flight, Full
Auto, Threadsap and Love Bites' passive. The three loops are `compute.ts:794` (build-up), `:827-834` (procDps) and `:837-858`
(fight roles).

### 2.5 How the item pass curated timed buffs from item actives

Item toggles carry no duration in their label; duration and cooldown stay in the props and the note, and the rule for the default
is PA4 (`docs/item-effects.md`), carried to abilities as AP2 / A137 ("a self buff you trigger by casting is on by default; one
that needs an enemy action, a positioning choice or your death is off").

| Item | File (`packages/ingest/src/curation/items/`) | Form | Default |
|---|---|---|---|
| Fury Trance | `upgrade_fury_trance.ts` | `fire_rate_pct` from `ActiveBonusFireRate` behind toggle "Fury Trance active (silences you; assumes inactive)"; note: "Duration and cooldown stay in the props" | off (it silences you, a cost) |
| Cloaking Device | `upgrade_cloaking_device_active.ts` | weapon damage % and flat spirit power behind toggle "Ambush bonus at full build-up (assumes active)"; the note names `AmbushDuration` and the 6 s build-up | on |
| Burst Fire | `upgrade_burst_fire.ts` | `ActivatedFireRate` behind toggle "Burst Fire buff (assumes active)"; note: "Your own bullet triggers it, so on by default" | on |
| Mercurial Magnum (Ethereal Bullets) | `upgrade_ethereal_bullets.ts` | per-bullet spirit proc behind toggle "Mercurial Magnum buff active (until your next reload)", `magazineLimited` (M35): per use one magazine, sustained = one magazine / cooldown | on |

None of them states its uptime in the label; all count the buff as fully on while the toggle is on (the Stage 3 plan's Review
Focus asks the ability toggles to state duration and cooldown in the label or note).

## 3. Worklist

One row per ability that still has a part not counted: the 22 `unmodelled` abilities ("Still `unmodelled` (22)" in
`docs/ability-effects.md`), plus every curated ability whose `modelNotes` names AE3, AE4, AE5, AE9 or an open question (grep of
`packages/ingest/src/curation/abilities/batch*.ts`), plus Nox Nostra (the one `auto` ability the parked list names). **51 rows:
22 `unmodelled`, 28 `curated`, 1 `auto`.** An ability can carry several parts; each part has its tag.

Tags: **M** buff or debuff (AE5), **P** timed or ability-owned bullet proc (AE4), **F** weapon-fire (AE3), **N** per-bullet stacks or
build-up (AE9), **O** open question from the plan's list of eight, **X** parked question.

Row counts by tag (a row can carry several tags; the numbers are `stage3-worklist.ts` output, section 7): **M 34, P 6, F 3, N 6, O 14,
X 6.** O is the eight the plan names (Flow State, Lil Helpers, Flawless Advance, Aura of Suffering, Djinn's Mark, Rat Swarm, Card
Trick, Scrap Grenade) plus six curated abilities whose notes leave an R5 question (Vexing Bolt, Petrifying Bola, Serrated Knives,
Storm Cloud, Leech Therapy, Assassinate). X is the five parked ones the plan names (Nox Nostra, Light Eater, Ground Strike,
Paradoxical Swap, Borrowed Decree) plus Boot Kick, whose `BonusDamage` trigger is the same kind of parked question.

Page and revid are the old cached ones from `data/ability-pages.json`; section 1 gives the current revid (only Rem, Violet and Vindicta
moved). The "props" column is each prop at each tier it changes: `T0 a, T2 b` means a at tiers 0 and 1, b from tier 2 (the engine's A6
step; `+spiritx0.14` is a spirit scale; `—` means the prop does not exist yet at that tier). The unit of each prop is in the dataset
(`stage3-show.ts` prints it).

| key | ability (hero) | status | batch file | page, old revid | cat | not counted | props per tier | page says | still open |
|---|---|---|---|---|---|---|---|---|---|
| ability_power_surge | Power Surge (Seven) | unmodelled | batch2.ts | Seven 246824 | P M | the shock on each bullet during AbilityDuration after a cast (AE4); T3 spirit resist shred (AE5) | `DamagePerChain` T0 10 +spiritx0.14, T2 18 +spiritx0.14 +spiritx0.23<br>`BonusPerChain` T0 10 +spiritx0.32, T2 18 +spiritx0.32 +spiritx0.23<br>`AbilityDuration` T0 10, T3 20<br>`AbilityCooldown` T0 50, T1 32<br>`ChainCount` T0 4<br>`ChainTickRate` T0 0.2<br>`TechResistDebuff` T0 —, T3 -15<br>`DebuffDuration` T0 —, T3 10 | Shock damage is spirit damage and is cut by falloff; bounce shocks hit other targets only; Ricochet bullets do not carry it. The card says the shock occurs once per burst shot. | Per burst (Seven fires bursts of 3) or per bullet? Not on the page. |
| ability_blood_shards | Malice (Lady Geist) | curated | batch2.ts | Lady_Geist 245403 | M | Malice stacks raising damage taken from Geist (AE5) | `VulnerabilityPerStack` T0 7, T3 15<br>`MaxStacks` T0 5<br>`DebuffDuration` T0 9<br>`NumBloodShards` T0 3, T2 7<br>`AbilityCooldown` T0 6, T1 3 | Each stack slows the victim and raises the damage they take from Geist. The Damage Amplification page lists it as an incoming amp, caster only. | Stacks per cast = shards that hit, capped at MaxStacks (a reading). |
| ability_magician_magicbolt | Vexing Bolt (Sinclair) | curated | batch2.ts | Sinclair 246829 | O | growth from MinDamage to MaxDamage over MaxDamageTime of flight | `MinDamage` T0 60 +spiritx0.93<br>`MaxDamage` T0 120 +spiritx1.86, T3 246 +spiritx1.86<br>`MaxDamageTime` T0 2<br>`ProjectileLifetime` T0 4 | Section unchanged since Stage 1; says nothing about the flight time to a target. | Flight time to the target is a player input; no figure on the page. |
| ability_viper_debuffdagger | Screwjab Dagger (Vyper) | curated | batch2.ts | Vyper 244464 | M | T2 bullet resist shred, per stack (AE5) | `BulletResistReduction` T0 —, T2 -8<br>`BulletResistReductionPerStack` T0 —, T2 -6<br>`MaxStacks` T0 3, T3 5<br>`StackDuration` T0 10<br>`AbilityCharges` T0 2, T1 3<br>`AbilityCooldownBetweenCharge` T0 4, T3 2 | Every later dagger on the same target stacks in damage and slow (card). The page adds only that it hits troopers and objectives. | Whether the stack bonus is the shred count (stacks = daggers landed). |
| ability_viper_venom | Lethal Venom (Vyper) | curated | batch2.ts | Vyper 244464 | N | T3 bullet build-up that triggers the venom (AE9) | `BuildUpPerShot` T0 —, T3 4.5<br>`BuildUpDuration` T0 5<br>`VenomMinDamage` T0 20 +spiritx0.651<br>`VenomMaxDamage` T0 140 +spiritx2.79, T1 171.5 +spiritx2.79<br>`AbilityCooldown` T0 28, T2 16 | T3 also builds up on bullets, 4.5% per bullet, cut by falloff, and on melee. | The venom has a cooldown of its own (AbilityCooldown); whether a build-up trigger respects it is not stated. |
| ability_viper_petrifybola | Petrifying Bola (Vyper) | curated | batch2.ts | Vyper 244464 | O | PetrifyDamage on a direct hit | `Damage` T0 50 +spiritx0.744<br>`PetrifyDamage` T0 180 +spiritx2.046, T1 229.5 +spiritx2.046<br>`PetrifyDamageBreakThreshold` T0 200<br>`PetrifyDuration` T0 2.2, T3 3.2 | Unchanged: direct hits deal additional damage and petrify "instead". | Adds to Damage, or replaces it. |
| citadel_ability_shiv_dagger | Serrated Knives (Shiv) | curated | batch2.ts | Shiv 244423 | O | FullRageCurrentHealthDamagePct | `FullRageCurrentHealthDamagePct` T0 4 +spiritx0.015, T3 4 +spiritx0.015 +spiritx0.01<br>`BleedDPSPerStack` T0 10 +spiritx0.13, T3 22 +spiritx0.13 +spiritx0.07<br>`BleedDuration` T0 5, T1 7 | Unchanged; nothing on "full rage". | When it applies. |
| citadel_ability_storm_cloud | Storm Cloud (Seven) | curated | batch2.ts | Seven 246824 | O | LightningStrikeDamage | `LightningStrikeDamage` T0 75 +spiritx0.5<br>`LightningStrikeDelay` T0 0.25<br>`LightningStrikeRadius` T0 7<br>`LightningStrikes` T0 1 | Unchanged; the page describes the channel area and tick only. | When in the channel, and where, the strike falls. |
| ability_baba_bubbling_brew | Threadsap (Baba) | curated | batch3.ts | Baba 245406 | P M | spirit damage per bullet while Baba holds stolen spirit (AE4); the stolen spirit power (AE5) | `MagicDamagePerBullet` T0 18 +spiritx0.3, T1 26 +spiritx0.3<br>`DebuffDuration` T0 10, T2 16<br>`AbilityCooldown` T0 26, T2 14<br>`AbilityCharges` T0 1, T3 2<br>`AbilityCooldownBetweenCharge` T0 6<br>`TechPowerGain` T0 10 +power_increasex0.9<br>`StolenSpiritEffectiveness` T0 175<br>`MaxStacks` T0 45 +power_increasex2 | The card says Baba deals bonus spirit damage with every bullet while holding stolen spirit; the page says purging the debuff also removes the stolen spirit, and spirit stolen by other items also enables the bullet damage. | Whether the bonus applies to every target or only the thread victim; StolenSpiritEffectiveness (175, unit unknown) read as a percent. |
| ability_familiar_attach | Tag Along (Rem) | unmodelled | batch3.ts | Rem 247424 | M | T3 spirit power % and flat spirit power while napping and 10 s after (AE5) | `TechPowerPercent` T0 —, T3 15<br>`BonusSpiritPower` T0 —, T3 35<br>`AbilityDuration` T0 5.5<br>`HopOffEffecDuration` T0 —, T3 10<br>`AbilityCooldown` T0 40, T1 32 | Napping time resets at each hop; Rem cannot be hurt while napping. | Nothing. |
| ability_familiar_helpinghands | Lil Helpers (Rem) | unmodelled | batch3.ts | Rem 247424 | O | Damage | `Damage` T0 20<br>`DPSPerSprite` T0 1<br>`InfestDamageTakenPercent` T0 30, T2 45<br>`NPCInfestDuration` T0 50<br>`PlayerInfestDuration` T0 8 | CHANGED (Rem rev 247424 to 247553): "Helper damage when following Troopers is Spirit Damage and procs items". So the damage is dealt by helpers following troopers; the page lists nothing for a hero target. | Whether any helper damage reaches a hero (DPSPerSprite, Damage): not stated. Settles to "no hero damage". |
| ability_fencer_lunge | Flawless Advance (Apollo) | unmodelled | batch3.ts | Apollo 247416 | O | the stab figure | `BaseDamage` T0 25 +spiritx0.55, T3 55 +spiritx0.6325<br>`MaxDamageBeforePerfect` T0 40 +spiritx0.9, T3 85 +spiritx1.035<br>`PerfectDamage` T0 65 +spiritx1.55, T3 130 +spiritx1.7825<br>`MaxStabs` T0 3<br>`HoldDurationMin` T0 0.25<br>`HoldDurationMax` T0 1.1<br>`PerfectHoldTimeStart` T0 0.525<br>`PerfectWindowDuration` T0 0.25<br>`MaxProcBleedDamagePercent` T0 50 | Unchanged. The card: hold to time the stab, more damage the longer it is held, maximum on release inside the perfect window; the page adds the dash mechanics only. | Which of the three figures a counted stab uses, and how many stabs per cast. |
| ability_frank_painaura | Aura of Suffering (Victor) | unmodelled | batch3.ts | Victor 244427 | O M | the climbing aura DPS; T3 damage amp on enemies in the aura (AE5) | `MinDPS` T0 13 +spiritx0.15<br>`MaxDPS` T0 58 +spiritx0.72, T2 92 +spiritx0.72<br>`MinDps` T0 —, T2 6<br>`AbilityDuration` T0 8<br>`TickRate` T0 0.25<br>`SelfDamagePercentage` T0 70<br>`IncomingDamagePercent` T0 —, T3 16<br>`Radius` T0 8, T3 9 | Unchanged. Ticks every TickRate; the card says the damage climbs the longer it is channelled, to a maximum. The revive resets the ramp. T3 gives enemies in the aura +16% damage taken from all sources (page). | Time to climb from MinDPS to MaxDPS is not given. The T2 delta is keyed MinDps, the base prop MinDPS (R10). |
| ability_frank_revive | Shocking Reanimation (Victor) | curated | batch3.ts | Victor 244427 | P M | T1: bonus spirit damage per bullet and fire rate while the ability is on cooldown after a revive (AE4, AE5) | `BonusDamagePerBullet` T0 0 +spiritx0, T1 6 +spiritx0 +spiritx0.06<br>`BonusFireRate` T0 —, T1 15<br>`AbilityCooldown` T0 240, T3 145 | The card gives a window "while on cooldown", which is the whole 240 s (145 s at T3). It only starts after a revive, behind the existing toggle "Victor has just revived". | Nothing about falloff for the per-bullet damage. |
| ability_necro_fear | Essence Theft (Graves) | unmodelled | batch3.ts | Graves 245407 | M N | weapon damage and spirit resist stolen per target (AE5, AE9) | `MaxStolenAttackDamage` T0 25 +spiritx0.25, T2 45 +spiritx0.25<br>`MaxStolenSpiritResist` T0 10, T1 15<br>`MaxStolenTargets` T0 3, T3 4<br>`ShootDurationForMax` T0 4<br>`AbilityDuration` T0 4<br>`ProgressLossPerSecond` T0 1<br>`DelayBeforeLoss` T0 0.5 | Build-up per bullet, cut by falloff, faster with fire rate despite the card's time. Graves' gain is additive weapon damage and multiplicative spirit resist per instance; if the victim dies or loses the debuff, Graves loses it at once. | Weapon damage unit (flat or percent) and the build-up rate per bullet are not given. |
| ability_necro_gravestone | Borrowed Decree (Graves) | curated | batch3.ts | Graves 245407 | X | further ghouls; T3 5% current health on death; BonusSpiritDamagePercentage | `Damage` T0 115 +spiritx1.27<br>`CurrentHealthDamagePercentage` T0 —, T3 5<br>`SummonBurstCount` T0 2<br>`SummonFrequency` T0 4, T3 3.7<br>`AbilityDuration` T0 16 +spiritx0.04, T2 26 +spiritx0.04<br>`BonusSpiritDamagePercentage` T0 15 | Unchanged (Graves rev 245407). | Ghouls that reach one target; damage type of the 5% hit. |
| ability_nurse_leech_therapy | Leech Therapy (Nurse Harrow) | curated | batch3.ts | Nurse_Harrow 245216 | M O | T2 spirit power and fire rate per leech stack (AE5); DPS per leech or per jar | `SpiritPowerPerLeechStack` T0 —, T2 4<br>`MaxLeechBonusStacks` T0 10, T3 18<br>`FireRatePerLeechPickup` T0 5<br>`LeechCount` T0 4<br>`DPS` T0 23 +spiritx0.19, T3 23 +spiritx0.19 +spiritx0.3 | Only leeches that were on heroes can be picked up; stacks are lost on death. The page gives pickup rules but not how many leeches a hero carries or whether DPS is per leech. | DPS scope (jar or leech); the unit of FireRatePerLeechPickup (card type fire_rate, value 5). |
| ability_unicorn_radiantblast | Light Eater (Celeste) | curated | batch3.ts | Celeste 246748 | X | FlareDamage; repeat follow-ups; the melee detonation | `Damage` T0 15 +spiritx0.34, T3 37 +spiritx0.34 +spiritx0.2<br>`FlareDamage` T0 40 +spiritx0.47<br>`TickRate` T0 0.5<br>`AbilityDuration` T0 8 +spiritx0.05 | Unchanged: bonus damage can be detonated by light or heavy melee, which triggers the full damage. | Which part is the blast and which the follow-up; "full damage" is not defined. |
| mirage_sand_phantom | Djinn's Mark (Mirage) | unmodelled | batch3.ts | Mirage 244417 | N O | the whole ability: marks and their doubling payoff (AE9) | `ProcDamageBase` T0 11 +spiritx0.35, T2 31 +spiritx0.35<br>`DMarkMultiplierPerStack` T0 2<br>`MaxStacks` T0 4, T3 5<br>`VictimStackDuration` T0 5, T2 8<br>`ProcCooldown` T0 2.75, T3 2<br>`AbilityCooldown` T0 2.75, T3 2 | Unchanged. A net total of 1, 2, 4, 8, (16) times ProcDamageBase at 1 to 5 marks; damage scales with Mirage's spirit power at the moment the marks trigger; the per-target cooldown is cut by cooldown reduction; only the first proc obeys the 40 m range; the active consumes all marks. | What applies a mark, how fast, and whether the marks trigger on their own. Still not on the page. |
| ability_drifter_hunger | Bloodscent (Drifter) | unmodelled | batch4.ts | Drifter 244405 | M | amplified damage on weak or isolated enemies; permanent weapon damage per isolated kill (AE5) | `AmpDamagePercent` T0 15, T3 27<br>`LowHealthThreshold` T0 30<br>`IsolationRange` T0 20<br>`WeaponDmgPerIsolationKill` T0 3<br>`TargetLingerDuration` T0 3 | The card says amplified damage against heroes below the health threshold; the Damage Amplification page lists it as a damage amp on isolated heroes. The kill bonus is additive with other weapon damage and applies to bullets and melee; an assist counts as a kill. | Which condition (low health or isolated); weapon damage unit of the kill bonus. |
| ability_punkgoat_blasted | Blasted (Billy) | unmodelled | batch4.ts | Billy 246716 | M | Wrecked weapon-damage amp on the victim (AE5) | `BulletDamageAmp` T0 10, T2 17<br>`BulletDamageAmpDuration` T0 7<br>`AbilityDuration` T0 8<br>`MaxDuration` T0 35<br>`AbilityCooldown` T0 25<br>`DurationPerHeavyMelee` T0 4.5<br>`DurationPerLightMelee` T0 2.8 | Melee hits extend the passive and wreck the victim; the Damage Amplification page lists it as an incoming "Weapon Damage Amp", caster only. | Whether it covers Billy's melee as well as bullets. |
| ability_werewolf_unloadgun | Slam Fire (Silver) | unmodelled | batch4.ts | Silver 245338 | F M | MaxShots shots at +300% fire rate, bonus current-health damage per shot, T1 +15% weapon damage, T3 +7% if all hit (AE3, AE10) | `MaxShots` T0 3<br>`BonusFireRate` T0 300<br>`CurrentHealthDamagePercentage` T0 2.5<br>`BonusCurrentHealthDamagePercentage` T0 —, T3 7<br>`BaseAttackDamagePercent` T0 —, T1 15<br>`AccuracyPercentage` T0 -30<br>`AbilityDuration` T0 5<br>`Damage` T0 40<br>`AbilityCooldown` T0 25, T2 15 | Unchanged. The T3 extra needs every shot on the same target; the T1 weapon damage also applies to melee while the ability is active; +100% weapon damage against NPCs. | What the flat Damage (40) is; whether 2.5% current health is per shot or per pellet (7); once or per shot for the T3 7%. |
| ability_werewolf_kickflip | Boot Kick (Silver) | curated | batch4.ts | Silver 245338 | X | BonusDamage on a marked target | `Damage` T0 0 +meleex0.9<br>`BonusDamage` T0 25 +spiritx2, T3 105 +spiritx2<br>`MarkDuration` T0 3 | Unchanged. The kick is melee; "only the bonus damage on a marked target is spirit". | Whether the kick or Silver's next hit inside MarkDuration triggers it. |
| citadel_ability_flying_strike | Flying Slash (Yamato) | curated | batch4.ts | Yamato 244434 | M | T2 +35 spirit power for 6 s after the slash (AE5) | `SpiritBonus` T0 —, T2 35<br>`BuffDuration` T0 —, T2 6<br>`AbilityCooldown` T0 36, T1 18<br>`AbilityCharges` T0 —, T3 2 | The card says gain +35 spirit power for 6 s. No other note. | Nothing. |
| citadel_ability_uppercut | Exploding Uppercut (Bebop) | curated | batch4.ts | Bebop 247426 | M | T2 +30% weapon damage, double weapon range, fast spin-up for 9 s after a hero hit (AE5) | `BuffBaseWeaponPct` T0 —, T2 30<br>`UppercutBuffOnHit` T0 —, T2 9<br>`BuffGunRangePercent` T0 100<br>`AbilityCooldown` T0 22, T1 11 | The buff comes on a hero hit by the uppercut (card). The notes cover targeting and the fire-rate slow only. | Nothing. |
| ability_deadpack_flamethrower | Jettison Fuel (Deadman Danny) | curated | batch5.ts | Deadman_Danny 246578 | M | bullet resist shred on spray hits; T2 +18% fire rate for 7 s after a backblast hit (AE5) | `BulletResistReduction` T0 -15, T3 -25<br>`DebuffDuration` T0 7<br>`BonusFireRate` T0 —, T2 18<br>`BuffDuration` T0 —, T2 7<br>`AbilityCooldown` T0 22, T1 14<br>`AbilityDuration` T0 2 | The spray shreds bullet resist; the backblast mark (T3) applies to structures and the Midboss. The spray's weapon damage can trigger build-up and on-hit effects. | Nothing for the shred. |
| ability_ratking_ratnibble | Rat Swarm (Rat King) | unmodelled | batch5.ts | Rat_King 247406 | O M | the bites; bullet resist shred per bite | `DamagePerBite` T0 8 +spiritx0.08, T3 16 +spiritx0.08<br>`BiteInterval` T0 1<br>`MaxRats` T0 5<br>`RatsAttached` T0 2<br>`ArmorReductionPerBite` T0 -1, T3 -2<br>`DebuffDuration` T0 4, T2 8<br>`AbilityDuration` T0 6 | Unchanged. Each bite refreshes the debuff duration; rats do not hit structures. | Rats on one target; stack cap of the shred. |
| ability_ratking_scrap_grenade | Scrap Grenade (Rat King) | unmodelled | batch5.ts | Rat_King 247406 | O | every detonation | `DamagePerShrapnel` T0 60 +weapon_damage_increasex0.6, T2 120 +weapon_damage_increasex0.6<br>`Detonations` T0 3, T3 4<br>`BigExplosionDamage` T0 0 +weapon_damage_increasex0, T3 275 +weapon_damage_increasex0 +weapon_damage_increasex1<br>`ShrapnelSphereRadius` T0 8<br>`FirstBounceDetonateTimer` T0 0.8<br>`AdditionalBounceDetonateTimer` T0 0.7<br>`FinalBounceDetonateTimer` T0 1.5 | Unchanged. The grenade bounces toward enemies within 50.8 m; conditional weapon items apply. Nothing says one target takes every detonation. | Same as Stage 2 (S16). |
| citadel_ability_card_toss | Card Trick (Wraith) | unmodelled | batch5.ts | Wraith 244433 | N O | the thrown cards: card generation per hit (AE9 build-up, AE6 conditional charges) | `CardResourceGenPctScale` T0 68 +cooldownx-1, T3 76 +cooldownx-1<br>`CardResourcePerBulletHit` T0 4<br>`CardResourcePerBulletCrit` T0 6<br>`CardResourcePerLightMelee` T0 10<br>`CardResourcePerHeavyMelee` T0 25<br>`ResourcePerCard` T0 100<br>`Damage` T0 45 +spiritx0.55, T2 85 +spiritx0.55 +spiritx0.4<br>`SpadeDamageBonus` T0 60, T3 100<br>`AbilityCharges` T0 2, T1 4<br>`AbilityCooldown` T0 0.6 +cooldownx0<br>`NonPlayerCardResourceScale` T0 0.35 | The page now gives the generation rate: per body shot CardResourceGenPctScale x CardResourcePerBulletHit / 100 percent of a card, per headshot with CardResourcePerBulletCrit, per light and heavy melee likewise; a card needs ResourcePerCard (100). Cooldown reduction raises the rate less than it lowers a cooldown. A random card out of a stack of 8 (2 per suit) plus jokers. | The rate and its cooldown-reduction factor are settled (section 4.4). Open: what the non-spade suits add to damage (heal, slow and shred have no damage), the joker, and whether a build-up row can carry different per-hit percentages for headshots and melee. |
| citadel_ability_chrono_swap | Paradoxical Swap (Paradox) | curated | batch5.ts | Paradox 244420 | X | T3 MaxHealthDamage | `MaxHealthDamage` T0 —, T3 10<br>`SwapDamage` T0 150 +spiritx1.1 | Unchanged (Paradox rev 244420). | Damage type of the 10% of max health. |
| citadel_ability_chrono_time_wall | Time Wall (Paradox) | unmodelled | batch5.ts | Paradox 244420 | M | friendly bullet damage and speed through the wall (AE5) | `FriendlyBulletDamageBonus` T0 30, T2 65<br>`TimeWallTimeScaleFriendly` T0 2<br>`AbilityDuration` T0 5.5, T1 9<br>`AbilityCooldown` T0 25<br>`AbilityCharges` T0 —, T3 3<br>`AbilityCooldownBetweenCharge` T0 —, T3 2 | The wall raises speed and damage of friendly bullets that cross it; ally abilities that scale with weapon damage get the damage; one projectile is affected by one wall only. The T2 card reads "+35% Weapon Damage" for a delta of +35 in the prop. | Bullets only count while crossing the wall: a zone-like condition. |
| citadel_ability_wraith_rapidfire | Full Auto (Wraith) | unmodelled | batch5.ts | Wraith 244433 | P M | spirit damage per bullet and fire rate for AbilityDuration after a cast (AE4, AE5) | `MagicDamagePerBullet` T0 2 +spiritx0.045, T3 2 +spiritx0.045 +spiritx0.03<br>`BonusFireRate` T0 20, T2 30<br>`AbilityDuration` T0 5, T2 8<br>`AbilityCooldown` T0 45, T1 25<br>`UnlimitedAmmo` T0 —, T3 1 | The page only says T3 Full Auto finishes an ongoing reload on activation. | Falloff and crit for the per-bullet damage are not stated. |
| ability_artist_homingbrush | Living Ink (Violet) | curated | batch6.ts | Violet 245413 | F M | the empowered bullets' weapon damage (AE3); T2 fire rate per stack, fire-rate slow while empowered (AE5) | `BulletDamageMultiplier` T0 120, T3 165<br>`MaxShots` T0 3<br>`BonusFireRatePerStack` T0 —, T2 10<br>`MaxStacks` T0 —, T2 5<br>`StackDuration` T0 —, T2 10<br>`FireRateSlow` T0 20<br>`AbilityDuration` T0 10<br>`AbilityCharges` T0 2<br>`AbilityCooldownBetweenCharge` T0 7<br>`AbilityCooldown` T0 22, T1 18 | CHANGED (Violet rev 245413 to 247484). Extra bullet damage is a flat multiplier of BulletDamageMultiplier / 100 on top of the weapon damage after all other bonuses; no headshots; no falloff on the weapon part (patch 26 Nov 2026 fixed it); conditional weapon items apply; fire rate cut by FireRateSlow while empowered. | Whether 1.2x is the whole bullet or the extra on top (1.2x or 2.2x). The new wording is still ambiguous. |
| ability_artist_rollingprojectile | Flow State (Violet) | unmodelled | batch6.ts | Violet 245413 | O M | trail and flick damage; T3 ramping outgoing damage amp (AE5) | `MinDamage` T0 50 +spiritx0.9<br>`MaxDamage` T0 100 +spiritx1.8<br>`MaxDamageTime` T0 2<br>`TickRate` T0 0.1<br>`OutgoingDamagePercent` T0 —, T3 20<br>`DamageAmpBuildDuration` T0 —, T3 4<br>`DamageAmpDuration` T0 —, T3 6<br>`AbilityCooldown` T0 23, T2 17 | Unchanged section. The card: a fading slow and spirit damage to enemies the trail passes through, more the further it travels; re-activating flicks the brush. The T3 amp also applies to allies; the Damage Amplification page lists it as a ramping outgoing amp. | Per tick or per pass; how far the brush travels at the target; flick figure. Not on the page. |
| ability_artist_tether | Still Life (Violet) | curated | batch6.ts | Violet 245413 | M | permanent sketch stats (AE5) | `SpiritPerPickup` T0 1<br>`OutgoingDamagePercentPerPickup` T0 2.5<br>`IncomingDamagePercentReductionPerPickup` T0 2.5<br>`OutgoingDamagePercent` T0 —, T2 -35 | The page (rev 247484): one of five buffs by the sketched hero's archetype: +4% weapon damage, +3 spirit power, +20 max health, +0.19 move speed or +2% healing. The props name different figures (1 spirit, 2.5% outgoing). | Page and props disagree; the buff depends on the enemy hero. Out of reach of a fixed modifier. |
| ability_bullet_flurry | Bullet Dance (Haze) | unmodelled | batch6.ts | Haze 244409 | F M | AbilityDuration of weapon fire at a higher rate and +flat bullet damage (AE3, AE5) | `AbilityDuration` T0 3.5 +spiritx0.03<br>`BonusFireRate` T0 25, T2 35<br>`WeaponDamageBonus` T0 7, T1 14<br>`MinRoundsPerSecond` T0 5<br>`ProcChance` T0 100<br>`TargetsPerTick` T0 1<br>`Radius` T0 16<br>`AbilityCooldown` T0 165, T3 100 | Fires Haze's weapon at nearby enemies with perfect accuracy; procs bullet items (Mystic Shot, Lucky Shot); Haze can slide and use active items while channelling; unaffected by disarm; cone 65 degrees. | Falloff, crit and whether Haze can fire by hand during it are not stated. |
| ability_guided_arrow | Guided Owl (Grey Talon) | curated | batch6.ts | Grey_Talon 247463 | M | permanent spirit power per kill (AE5) | `BonusTechPowerPerKill` T0 8 | A stack needs the enemy to die within 4 s of being hit by the owl. | Stacks stay at 0 by default (A141). |
| ability_power_jump | Rain of Arrows (Grey Talon) | unmodelled | batch6.ts | Grey_Talon 247463 | M | flat weapon damage while airborne (AE5) | `WeaponDamageBonus` T0 3, T1 6<br>`AbilityDuration` T0 4<br>`AbilityCooldown` T0 25, T2 13<br>`BulletSplitShot` T0 5 | Airborne for AbilityDuration; the Weapon Damage page: with Rain of Arrows the same amount of bullet damage is dealt however many pellets hit, and its flat-damage table lists it as flat weapon damage. | Flat bonus (+3, +6) is the only figure that matters; multishot adds no damage on one target. |
| ability_stacking_damage | Fixation (Haze) | unmodelled | batch6.ts | Haze 244409 | N M | stacks per bullet raising flat weapon damage; T1 spirit hit every 20 stacks (AE9, AE5) | `DamageBonusFixedPerStack` T0 0.2 +weapon_damage_increasex0, T3 0.31 +weapon_damage_increasex0 +weapon_damage_increasex0.00035<br>`MaxStacks` T0 40, T2 80<br>`HeadshotStacks` T0 3<br>`AbilityDuration` T0 6, T2 11<br>`ProcDamage` T0 0 +spiritx0, T1 40 +spiritx0 +spiritx0.8<br>`ProcDamageStackCount` T0 —, T1 20<br>`BossDamageScale` T0 0.2 | One stack per bullet hit, three per headshot; the weapon bonus is cut by falloff but the T1 spirit hit is not; deals 20% against objectives. | Whether stacks keep generating procs once capped; whether the stack timer is per stack or refreshed. |
| ability_vampirebat_lovebites | Love Bites (Mina) | unmodelled | batch6.ts | Mina 245411 | N P | the whole ability: passive per-bullet spirit damage, build-up to a bite with a per-target cooldown (AE9) | `MagicDamagePerBullet` T0 4 +spiritx0.09, T2 7 +spiritx0.09<br>`BuildUpPerShot` T0 18.4<br>`BuildUpHeadshotBonus` T0 1.5<br>`BuildUpPerDagger` T0 30<br>`BuildUpPerBat` T0 20<br>`BonusDamage` T0 45 +spiritx1.5, T2 90 +spiritx1.5 +spiritx0.35<br>`PerTargetCooldown` T0 10, T3 5<br>`BuildUpDuration` T0 5<br>`BonusFireRate` T0 —, T3 25<br>`BuffDuration` T0 —, T3 5 | Initial per-target cooldown of PerTargetCooldown; melee does not proc it; non-proc spirit damage is +50% on a weakpoint hit; build-up per shot is cut by falloff (headshot x BuildUpHeadshotBonus); Rake and Nox Nostra bats also build it. Patch history: the flat hit no longer applies to abilities. | Does "initial" mean the cooldown starts when the target is first hit? |
| citadel_ability_hornet_leap | Flight (Vindicta) | unmodelled | batch6.ts | Vindicta 244428 | P M | spirit damage per bullet while flying (AE4); T1 +50% max ammo while flying (AE5) | `MagicDamagePerBullet` T0 10 +spiritx0.18, T3 20 +spiritx0.18 +spiritx0.1<br>`AbilityDuration` T0 13, T2 23<br>`AbilityCooldown` T0 42<br>`BonusClipSizePercent` T0 —, T1 50<br>`RefreshOnKill` T0 —, T3 1 | Bonus spirit damage is cut by falloff; Vindicta can melee and parry in flight. T1 restores ammo and adds the same percentage of max ammo (page). | Nothing. |
| citadel_ability_hornet_snipe | Assassinate (Vindicta) | curated | batch6.ts | Vindicta 244428 | M O | weapon damage per kill stack (AE5); low-health bonus and headshot (open) | `WeaponDamageBonusPerKill` T0 6, T3 10<br>`LowHealthEnemyDamageBonus` T0 90 +spiritx2.3, T2 170 +spiritx2.3<br>`LowHealthEnemyThresholdPct` T0 50<br>`HeadshotBonus` T0 20 | Unchanged. A stack needs the kill within 4 s; T3 gives the extra percentage retroactively. Patch history: "+5% Weapon Damage per kill", later 5% to 6%, so the per-kill figure is a percent. | Flat or growing low-health bonus; whether HeadshotBonus is a crit % for this shot. |
| citadel_ability_lash | Grapple (Lash) | unmodelled | batch6.ts | Lash 244414 | M | T2 flat weapon damage for 6 s after a grapple (AE5) | `WeaponDamageBonus` T0 —, T2 7<br>`WeaponDamageBonusDuration` T0 —, T2 6<br>`AbilityCooldown` T0 35, T1 18<br>`AbilityCharges` T0 1, T3 2<br>`AbilityCooldownBetweenCharge` T0 2 | A further use refreshes the buff duration (page note). The Weapon Damage page's flat-damage table says "(able to stack)", with older figures. | Refresh or stack: the section says refresh. |
| citadel_ability_lash_down_strike | Ground Strike (Lash) | curated | batch6.ts | Lash 244414 | X | the dive bonus per meter fallen | `StompDamagePerMeterPrimary` T0 5.5 +spiritx0.04, T3 12.1 +spiritx0.088<br>`StompDamagePerMeterSecondary` T0 4.2 +spiritx0.008137, T3 9.24 +spiritx0.017901<br>`StompDamagePrimaryRange` T0 25 | Unchanged: no fall height; T3 note +0.03255 per meter against the T3 data x2.2 and a spirit scale of 0.088. | Fall height; page and T3 data disagree. |
| citadel_ability_bull_charge | Shoulder Charge (Abrams) | curated | batch6.ts | Abrams 244399 | M | T3 +1.5 flat weapon damage for 6 s after colliding with a hero (AE5) | `WeaponDamageBonus` T0 —, T3 1.5<br>`WeaponPowerIncreaseDuration` T0 —, T3 6<br>`AbilityCooldown` T0 33, T3 15 | Applies to every bullet of a spread shot (1.5 x 9 = 13.5 per shot); does not raise melee damage. | Nothing. |
| citadel_ability_tengu_airlift | Air Drop (Ivy) | curated | batch6.ts | Ivy 244439 | M | outgoing damage bonus after flying ends (AE5) | `AirDropOutgoingDamagePercent` T0 20<br>`BuffDuration` T0 8<br>`AbilityCooldown` T0 100<br>`AbilityDuration` T0 21 | The Damage Amplification page: +20% damage amp on Ivy and the carried ally after the flight (outgoing, additive example). | Nothing. |
| ability_baba_hexing_brew | Baba's Brew (Baba) | curated | batch7.ts | Baba 245406 | M | the burn's spirit resist reduction (AE5) | `SpiritResistReduction` T0 -15, T3 -19.9995<br>`BurnDuration` T0 8<br>`AbilityCooldown` T0 28, T2 14 | The burn reduces spirit resist for as long as it burns. | Nothing. |
| citadel_ability_chrono_pulse_grenade | Pulse Grenade (Paradox) | curated | batch7.ts | Paradox 244420 | M | Paradox's damage amp, one stack per pulse (AE5) | `DamageAmplificationPerStack` T0 4, T3 8<br>`DebuffDuration` T0 8<br>`PulseInterval` T0 0.8<br>`AbilityDuration` T0 3.2, T3 4.8<br>`AbilityCooldown` T0 32, T1 20 | No stack limit and no cooldown between stacks; the Damage Amplification page lists it as an incoming amp, caster only. | Nothing. |
| citadel_ability_hornet_sting | Crow Familiar (Vindicta) | curated | batch7.ts | Vindicta 244428 | M | bullet and spirit resist reductions on the target (AE5) | `BulletResistReduction` T0 -6, T3 -14<br>`TechArmorDamageReduction` T0 -6, T3 -14<br>`DebuffDuration` T0 5, T3 7<br>`AbilityCooldown` T0 32, T2 16 | The crow familiar reduces bullet resist (card); the page covers the projectile layout only. | Nothing. |
| ability_vampirebat_batswarm | Nox Nostra (Mina) | auto | none (auto) | Mina 245411 | X | the other 74 bats (auto row counts one) | `Damage` T0 4.6 +spiritx0.094, T1 6.5 +spiritx0.094<br>`BatCount` T0 75<br>`BatPerSecond` T0 30<br>`MaxBatTargets` T0 2<br>`BatEffectiveness` T0 0.2<br>`BonusBatsPerProc` T0 2 | Unchanged. Patch history lists bat targeting fixes only; no per-target figure. | How many bats hit one target. |
| ability_warden_crowd_control | Alchemical Flask (Warden) | curated | batch6.ts | Warden 244432 | M | enemy weapon damage and fire rate cut (AE5, lane mode only) | `WeaponPowerDebuff` T0 -30, T2 -55<br>`FireRateSlow` T0 —, T3 30<br>`DebuffDuration` T0 7<br>`AbilityCooldown` T0 12, T3 5 | No page notes. The card gives -30 and, at T2, -25% weapon damage; T3 -30% fire rate. | Inert for the builder's own damage. |

## 4. Detail sections

### 4.1 Buffs and debuffs (AE5)

One row per buff or debuff part. Value, duration and cooldown are per tier as in section 3 (`T0 a, T2 b`); the uptime column is
`min(1, duration / cooldown)` at each tier from the tier that grants the part, from the same props, with no cooldown reduction, no
duration stat, no spirit power and charges ignored (a charged ability recasts sooner: Threadsap T3, Grapple T3, Time Wall T3, Screwjab,
Rat Swarm T1+). It is the share of a repeating cast cycle the effect is up, not a fight total. Stat names are the schema's `StatKey`;
amps are written `target: 'enemy'` (section 2.1). The shred props are negative in the data and are read by absolute value
(`stats.ts` `combineMultiplicative(vals.map(Math.abs))`), so no `negate` is needed for shreds.

Section 6 asks the gate for the default state of each.

| key | part | stat | whose | value (per tier) | unit | trigger | from tier | duration (per tier) | cooldown (per tier) | uptime = min(1, duration / cooldown) T0 / T1 / T2 / T3 | scope |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ability_artist_homingbrush | fire rate per Empower stack | fire_rate_pct | self | `BonusFireRatePerStack` T0 —, T2 10 | percent per stack | on Empower cast, stacks up to MaxStacks (5) | 2 | `StackDuration` T0 —, T2 10 | `AbilityCooldown` T0 22, T1 18 | — / — / 55.6% / 55.6% | weapon fire rate (global) |
| ability_artist_homingbrush | fire-rate slow while empowered | fire_rate_pct (negative) | self | `FireRateSlow` T0 20 | percent | while empowered (until 3 bullets are used, at most AbilityDuration) | 0 | `AbilityDuration` T0 10 | `AbilityCooldown` T0 22, T1 18 | 45.5% / 55.6% / 55.6% / 55.6% | weapon fire rate |
| ability_artist_rollingprojectile | ramping outgoing damage amp | amp_additive, target enemy (outgoing amp, as Rebuttal) | self and allies | `OutgoingDamagePercent` T0 —, T3 20 | percent, ramps over DamageAmpBuildDuration 4 s | while sliding on the trail | 3 | `DamageAmpDuration` T0 —, T3 6 | `AbilityCooldown` T0 23, T2 17 | — / — / — / 35.3% | all outgoing damage |
| citadel_ability_bull_charge | flat weapon damage after a hero collision | flat_weapon_damage | self | `WeaponDamageBonus` T0 —, T3 1.5 | flat per bullet (each pellet) | on hero collide | 3 | `WeaponPowerIncreaseDuration` T0 —, T3 6 | `AbilityCooldown` T0 33, T3 15 | — / — / — / 40% | weapon only, not melee (page) |
| ability_baba_bubbling_brew | stolen spirit power | spirit_power | self | `TechPowerGain` T0 10 +power_increasex0.9 | flat, x StolenSpiritEffectiveness (175, percent) per hit | per thread hit, stacks up to MaxStacks (45 + 2 per boon) | 0 | `DebuffDuration` T0 10, T2 16 | `AbilityCooldown` T0 26, T2 14 | 38.5% / 38.5% / 100% / 100% | build-wide |
| ability_baba_hexing_brew | burn spirit resist reduction | spirit_resist_shred | enemy | `SpiritResistReduction` T0 -15, T3 -19.9995 | percent (prop is negative; shred is read by absolute value) | while the burn lasts (toggle "Brew thrown while it is on the burn", default on) | 0 | `BurnDuration` T0 8 | `AbilityCooldown` T0 28, T2 14 | 28.6% / 28.6% / 57.1% / 57.1% | spirit |
| citadel_ability_uppercut | +weapon damage after a hero hit | weapon_damage_pct | self | `BuffBaseWeaponPct` T0 —, T2 30 | percent | on hero hit by the uppercut | 2 | `UppercutBuffOnHit` T0 —, T2 9 | `AbilityCooldown` T0 22, T1 11 | — / — / 81.8% / 81.8% | weapon (the card also gives double weapon range: falloff_range_pct from BuffGunRangePercent 100, and spin-up) |
| citadel_ability_chrono_pulse_grenade | damage amp per pulse | amp_additive, target enemy (incoming amp; a reading of A22) | the victim, for Paradox only | `DamageAmplificationPerStack` T0 4, T3 8 | percent per pulse (stacks = floor(AbilityDuration / PulseInterval): 4, 6 at T3) | each pulse that hits | 0 | `DebuffDuration` T0 8 | `AbilityCooldown` T0 32, T1 20 | 25% / 40% / 40% / 40% | damage from the caster only (page) |
| citadel_ability_chrono_time_wall | friendly bullet damage through the wall | weapon_damage_pct | self and allies | `FriendlyBulletDamageBonus` T0 30, T2 65 | percent (T2 card text: +35% weapon damage) | bullets crossing the wall | 0 | `AbilityDuration` T0 5.5, T1 9 | `AbilityCooldown` T0 25 | 22% / 36% / 36% / 36% | bullets that cross the wall; also bullet_speed_pct from TimeWallTimeScaleFriendly (x2) |
| ability_deadpack_flamethrower | bullet resist shred from the spray | bullet_resist_shred | enemy | `BulletResistReduction` T0 -15, T3 -25 | percent | spray hit (the spray is counted) | 0 | `DebuffDuration` T0 7 | `AbilityCooldown` T0 22, T1 14 | 31.8% / 50% / 50% / 50% | weapon |
| ability_deadpack_flamethrower | T2 fire rate after a backblast hit | fire_rate_pct | self | `BonusFireRate` T0 —, T2 18 | percent | on backblast hit | 2 | `BuffDuration` T0 —, T2 7 | `AbilityCooldown` T0 22, T1 14 | — / — / 50% / 50% | weapon fire rate |
| ability_drifter_hunger | amp on weak or isolated heroes | amp_additive, target enemy (outgoing amp) | self | `AmpDamagePercent` T0 15, T3 27 | percent | passive: target health at or below LowHealthThreshold (card), or isolated (page) | 0 | permanent / stacks | — | — | all outgoing damage |
| ability_drifter_hunger | permanent weapon damage per isolated kill | weapon_damage_pct (page: additive with the weapon damage stat, bullet and melee) or flat_weapon_damage | self | `WeaponDmgPerIsolationKill` T0 3 | unit not settled | per isolated kill or assist, stacks, default 0 | 0 | permanent / stacks | — | — | bullets and melee (page) |
| ability_familiar_attach | spirit power % and flat spirit power | spirit_power_pct and spirit_power | self | `TechPowerPercent` T0 —, T3 15 | percent; BonusSpiritPower is flat 35 | while napping and HopOffEffecDuration after | 3 | `AbilityDuration` T0 5.5 | `AbilityCooldown` T0 40, T1 32 | — / — / — / 17.2% | build-wide (the 10 s tail comes on top of the duration) |
| ability_frank_painaura | damage taken by enemies in the aura | amp_additive, target enemy (incoming amp, all sources) | enemy | `IncomingDamagePercent` T0 —, T3 16 | percent | enemy inside Radius while the aura is on | 3 | `AbilityDuration` T0 8 | `AbilityCooldown` T0 2 | — / — / — / 100% | all damage the enemy takes (page: all sources, all units) |
| ability_frank_revive | T1 fire rate after a revive | fire_rate_pct | self | `BonusFireRate` T0 —, T1 15 | percent | while the ability is on cooldown after a revive (existing toggle, default off) | 1 | `AbilityCooldown` T0 240, T3 145 | `AbilityCooldown` T0 240, T3 145 | — / 100% / 100% / 100% | weapon fire rate |
| ability_blood_shards | damage amp per Malice stack | amp_additive, target enemy (incoming amp) | enemy, for Geist's damage only | `VulnerabilityPerStack` T0 7, T3 15 | percent per stack | per shard that hits, stacks up to MaxStacks (5) | 0 | `DebuffDuration` T0 9 | `AbilityCooldown` T0 6, T1 3 | 100% / 100% / 100% / 100% | damage from the caster only (page) |
| ability_power_surge | T3 spirit resist reduction | spirit_resist_shred | enemy | `TechResistDebuff` T0 —, T3 -15 | percent | on a shock hit, kept for DebuffDuration | 3 | `DebuffDuration` T0 —, T3 10 | `AbilityCooldown` T0 50, T1 32 | — / — / — / 31.3% | spirit |
| citadel_ability_hornet_leap | T1 +max ammo while flying | clip_size_pct | self | `BonusClipSizePercent` T0 —, T1 50 | percent | while flying | 1 | `AbilityDuration` T0 13, T2 23 | `AbilityCooldown` T0 42 | — / 31% / 54.8% / 54.8% | magazine (also restores that ammo) |
| citadel_ability_hornet_sting | bullet resist reduction | bullet_resist_shred | enemy | `BulletResistReduction` T0 -6, T3 -14 | percent | on crow hit | 0 | `DebuffDuration` T0 5, T3 7 | `AbilityCooldown` T0 32, T2 16 | 15.6% / 15.6% / 31.3% / 43.8% | weapon |
| citadel_ability_hornet_sting | spirit resist reduction | spirit_resist_shred | enemy | `TechArmorDamageReduction` T0 -6, T3 -14 | percent | on crow hit | 0 | `DebuffDuration` T0 5, T3 7 | `AbilityCooldown` T0 32, T2 16 | 15.6% / 15.6% / 31.3% / 43.8% | spirit |
| citadel_ability_hornet_snipe | weapon damage per kill | weapon_damage_pct (patch notes: a percent) | self | `WeaponDamageBonusPerKill` T0 6, T3 10 | percent per stack | per Assassinate kill (within 4 s of a hit), permanent, default 0 stacks | 0 | permanent / stacks | — | — | weapon |
| citadel_ability_lash | flat weapon damage after a grapple | flat_weapon_damage | self | `WeaponDamageBonus` T0 —, T2 7 | flat per bullet | on cast (page: further uses refresh the duration) | 2 | `WeaponDamageBonusDuration` T0 —, T2 6 | `AbilityCooldown` T0 35, T1 18 | — / — / 33.3% / 33.3% | weapon |
| ability_necro_fear | weapon damage stolen (self) and spirit resist stolen (enemy) | weapon_damage_pct or flat_weapon_damage (self); spirit_resist_shred (enemy) | self and enemy | `MaxStolenAttackDamage` T0 25 +spiritx0.25, T2 45 +spiritx0.25 | unit not settled; MaxStolenSpiritResist is percent | build-up per bullet on each target, up to MaxStolenTargets | 0 | `AbilityDuration` T0 4 | — | — | per target |
| ability_nurse_leech_therapy | spirit power and fire rate per leech stack | spirit_power and fire_rate_pct | self | `SpiritPowerPerLeechStack` T0 —, T2 4 | flat per stack; FireRatePerLeechPickup (5) unit not settled | per leech picked up, stacks up to MaxLeechBonusStacks, default 0 | 2 | permanent / stacks | — | — | build-wide |
| ability_power_jump | flat weapon damage while airborne | flat_weapon_damage | self | `WeaponDamageBonus` T0 3, T1 6 | flat per bullet | on cast, ends on landing | 0 | `AbilityDuration` T0 4 | `AbilityCooldown` T0 25, T2 13 | 16% / 16% / 30.8% / 30.8% | weapon (page: bullet damage is the same whatever the pellet count) |
| ability_guided_arrow | spirit power per kill | spirit_power | self | `BonusTechPowerPerKill` T0 8 | flat per stack | per owl kill (within 4 s of a hit), permanent, default 0 stacks | 0 | permanent / stacks | — | — | build-wide |
| ability_punkgoat_blasted | Wrecked bullet damage amp | amp_additive, target enemy (incoming amp) | the victim, for Billy only | `BulletDamageAmp` T0 10, T2 17 | percent (T2 card: +7%) | after a melee hit while Blasted is active (toggle) | 0 | `BulletDamageAmpDuration` T0 7 | `AbilityCooldown` T0 25 | 28% / 28% / 28% / 28% | weapon and melee damage from the caster (page) |
| ability_ratking_ratnibble | bullet resist shred per bite | bullet_resist_shred | enemy | `ArmorReductionPerBite` T0 -1, T3 -2 | percent per bite | per bite, refreshed per bite, cap not stated | 0 | `DebuffDuration` T0 4, T2 8 | `AbilityCooldown` T0 24 | 16.7% / 16.7% / 33.3% / 33.3% | weapon |
| ability_viper_debuffdagger | T2 bullet resist shred | bullet_resist_shred | enemy | `BulletResistReduction` T0 —, T2 -8 | percent; plus BulletResistReductionPerStack (6) x stacks up to MaxStacks (3, 5 at T3) | on dagger hit | 2 | `StackDuration` T0 10 | `AbilityCooldown` T0 10 | — / — / 100% / 100% | weapon |
| citadel_ability_tengu_airlift | outgoing damage bonus after flying | amp_additive, target enemy (outgoing amp) | self and the carried ally | `AirDropOutgoingDamagePercent` T0 20 | percent | when the flight ends | 0 | `BuffDuration` T0 8 | `AbilityCooldown` T0 100 | 8% / 8% / 8% / 8% | all outgoing damage |
| citadel_ability_flying_strike | T2 spirit power after the slash | spirit_power | self | `SpiritBonus` T0 —, T2 35 | flat | on the slash | 2 | `BuffDuration` T0 —, T2 6 | `AbilityCooldown` T0 36, T1 18 | — / — / 33.3% / 33.3% | build-wide |
| citadel_ability_wraith_rapidfire | fire rate | fire_rate_pct | self | `BonusFireRate` T0 20, T2 30 | percent | on cast | 0 | `AbilityDuration` T0 5, T2 8 | `AbilityCooldown` T0 45, T1 25 | 11.1% / 20% / 32% / 32% | weapon fire rate |
| ability_bullet_flurry | fire rate and flat bullet damage during the dance | fire_rate_pct and flat_weapon_damage | self | `WeaponDamageBonus` T0 7, T1 14 | flat per bullet; BonusFireRate is percent | for AbilityDuration after a cast | 0 | `AbilityDuration` T0 3.5 +spiritx0.03 | `AbilityCooldown` T0 165, T3 100 | 2.1% / 2.1% / 2.1% / 3.5% | the dance bullets |
| ability_werewolf_unloadgun | T1 weapon damage while active | weapon_damage_pct | self | `BaseAttackDamagePercent` T0 —, T1 15 | percent (applies to melee too) | while the ability is active | 1 | `AbilityDuration` T0 5 | `AbilityCooldown` T0 25, T2 15 | — / 20% / 33.3% / 33.3% | weapon and melee |
| ability_warden_crowd_control | enemy weapon damage cut | enemy_weapon_damage_pct | enemy | `WeaponPowerDebuff` T0 -30, T2 -55 | prop is flat -30 (-55 at T2); card T2 text says -25%, a percent | on flask hit | 0 | `DebuffDuration` T0 7 | `AbilityCooldown` T0 12, T3 5 | 58.3% / 58.3% / 58.3% / 100% | inert for the builder's own damage |

**Which stat family each weapon-damage prop belongs to.** The cards label every one of these props `bullet_damage`, so the card type does
not tell flat from percent. The wiki does, per ability:

| Prop (ability) | Reads as | Evidence |
|---|---|---|
| `WeaponDamageBonus` (Shoulder Charge T3, Rain of Arrows, Grapple T2) | flat per bullet (`flat_weapon_damage`) | Weapon Damage rev 246828, "Flat Weapon Damage" table (commented out in the source, older figures: Shoulder Charge +1.5, Rain of Arrows +4 and +5, Grapple +6, Fixation +0.2 / +0.32 per stack); Shoulder Charge's own note: 1.5 x 9 pellets = 13.5 per shot |
| `WeaponDamageBonus` (Bullet Dance) | flat per bullet, by the card ("Bullet Damage", `bullet_damage`) | no wiki statement; 7 then 14 is the size of the flat bonuses above |
| `BuffBaseWeaponPct` (Exploding Uppercut T2), `BaseAttackDamagePercent` (Slam Fire T1) | percent (`weapon_damage_pct`) | prop and card text say "%" |
| `FriendlyBulletDamageBonus` (Time Wall) | percent | T2 card text: "+35% Weapon Damage" for a delta of +35 |
| `WeaponDamageBonusPerKill` (Assassinate) | percent | Vindicta/Update history rev 204364: "+5% Weapon Damage per kill", later "from 5% to 6%"; the card calls it `bullet_damage` all the same |
| `WeaponDmgPerIsolationKill` (Bloodscent), `MaxStolenAttackDamage` (Essence Theft) | not settled | pages: "additive with other increases to the Weapon Damage stat", Bloodscent's "applies to both bullet and melee" (melee only takes a weapon damage percent, so this leans percent) |
| `WeaponPowerDebuff` (Alchemical Flask) | percent on the card text (T2: "-25% Weapon Damage"), flat in the prop's own type | inert for the hero's own damage |

**Who the amp helps and how the page files it** (Damage Amplification rev 246656, which carries the 26 Nov 2026 rework banner; A22 keeps
the old model of one additive pool plus multiplicative and instance amps):
- Outgoing amps (the hero deals more): Bloodscent (the page says "on isolated heroes", the card "low health"), Flow State T3 "ramping",
  Air Drop ("+20% on Ivy and carried ally after flight"; the page's own worked example calls it an additive amp).
- Incoming amps with "caster only" (the victim takes more from the caster): Malice, Pulse Grenade, Blasted (shown as "Weapon Damage Amp"),
  Scorn; "all sources": Aura of Suffering T3, Rabbit Hex.
- The new categories (outgoing / incoming / instance) multiply with each other and add inside a category; A22 does not model that.

**Page limits to the ability's own damage or bullets.** Living Ink's weapon part (only its three empowered bullets); Time Wall (only
bullets that cross the wall; "projectile cannot be affected by more than one wall"); Slam Fire T1 (while active, bullets and melee);
Bullet Dance (the dance bullets); Shoulder Charge T3 (every pellet, not melee); Pulse Grenade, Malice, Blasted (damage the victim
takes from the caster: all the hero's own damage, so build-wide is right). Nothing else is limited: the stats are build-wide.

**Stat with no schema equivalent** (section 6, item 4): Tag Along T2 item range, item duration and barrier amplification; Rain of Arrows
multishot (`BulletSplitShot`; the page says one target takes the same damage whatever the pellet count) and evasion / lifesteal at T3;
Full Auto T3 unlimited ammo and Slam Fire's instant reload (no reload-skip stat; `reload_time_pct` shortens reload but cannot remove
it); Bullet Dance evasion and minimum fire rate; Flow State's ramping amp (the amp has no ramp form; stacks conditions have one but
the engine reads it for stack counts only); Exploding Uppercut's double weapon range (`falloff_range_pct` exists but the engine does
not apply it, `notApplied`) and fast spin-up; Still Life's sketch buffs (see 5).

### 4.2 Timed bullet procs (AE4)

Window = after each cast of the ability, for the prop named. Amounts are spirit damage; none of these pages gives a per-target
cooldown for the per-bullet damage; pellets are counted as the engine does (`effectivePellets`: a weapon with
`hitOnceAcrossAllBullets` counts one hit per shot).

| Ability (hero, weapon) | Window prop (per tier) | Cooldown (per tier) | Window / cooldown | Amount per bullet | Falloff / crit | Pellets and bursts | Notes |
|---|---|---|---|---|---|---|---|
| Power Surge (Seven; 5.8309 rounds/s, burst of 3) | `AbilityDuration` 10 s; T3 20 s | 50 s; 32 s from T1 | 20% / 31% / 31% / 62% | `DamagePerChain` 10 +0.14 spirit; T2 18 +0.14 +0.23 spirit (0.37 in all) | falloff yes (page); crit no | card: once per burst shot; Ricochet bullets do not carry it | Bounce shocks (`BonusPerChain`) hit other targets only. T3 `TechResistDebuff` -15% spirit resist for `DebuffDuration` 10 s (a modifier, 4.1). Over one 10 s window: 58.3 bullets (or 19.4 bursts): 583 or 194 raw at T0 |
| Flight (Vindicta; 4.329 rounds/s) | `AbilityDuration` 13 s; 23 s from T2 | 42 s | 31% / 31% / 55% / 55% | `MagicDamagePerBullet` 10 +0.18 spirit; T3 20 +0.18 +0.1 | falloff yes (page); crit not stated | one bullet per shot | Over 13 s: 56.3 bullets x 10 = 562.8 raw at T0. T3 hero kills refresh the duration (`RefreshOnKill`). Vindicta can melee and parry in flight; Weapon is not locked |
| Full Auto (Wraith; 10.582 rounds/s) | `AbilityDuration` 5 s; 8 s from T2 | 45 s; 25 s from T1 | 11% / 20% / 32% / 32% | `MagicDamagePerBullet` 2 +0.045 spirit; T3 2 +0.045 +0.03 | not stated | one bullet per shot | Also `BonusFireRate` 20%, 30% from T2 (4.1), so the window has more bullets: 63.5 at T0 (126.98 raw), 110.05 at T2 (8 s x 10.582 x 1.3). T3 `UnlimitedAmmo` |
| Threadsap (Baba; 3.2258 shots/s, `hitOnceAcrossAllBullets`) | `DebuffDuration` 10 s; 16 s from T2 (window starts when the thread hits) | 26 s; 14 s from T2; T3 two charges 6 s apart | 38% / 38% / 100% / 100% | `MagicDamagePerBullet` 18 +0.3 spirit; 26 +0.3 from T1 | not stated | one hit per shot (3 pellets count once) | Needs stolen spirit, i.e. the thread must have hit a hero; 32.3 shots in 10 s: 580.6 raw at T0, 838.7 at T1 |
| Shocking Reanimation T1 (Victor; 5.0505 rounds/s) | none: "while on cooldown" after the revive, `AbilityCooldown` 240 s (145 s at T3) | same | whole fight | `BonusDamagePerBullet` 6 +0.06 spirit | not stated | one bullet per shot | Not a window after a cast: it starts at the revive, so the existing toggle "Victor has just revived" (default off) is the gate; `BonusFireRate` 15% rides with it |
| Love Bites passive (Mina; 3.9683 rounds/s) | none (always on) | none | permanent | `MagicDamagePerBullet` 4 +0.09 spirit; 7 from T2 | headshot +50% (page); falloff not stated for the non-proc damage | one bullet per shot | An ability-owned bullet proc with no window; part of 4.4 |

What the engine needs for these rows is section 2.4. Two points the numbers make:
- **Weapon locked by a channel.** None of these six locks the weapon; Bullet Dance (4.3) does, and then a bullet-triggered row
  (an item proc, or a window here) must not count firing seconds inside the lock (`fight.ts:117-123` already pauses the firing clock).
- **Overlap.** Window / cooldown stays below 1 at every tier except Threadsap T2/T3 (16 s window, 14 s cooldown) and the Shocking
  Reanimation window; consecutive windows of Threadsap overlap, so a union of windows is needed (the plan says so), and the Love
  Bites / Shocking Reanimation rows need no window at all.

### 4.3 Weapon-fire abilities (AE3)

**Bullet Dance (Haze, `AbilityDuration` 3.5 s +0.03 s per spirit power; cooldown 165 s, 100 s at T3).** Card: fires Haze's weapon at
nearby enemies with perfect accuracy and added bullet damage. Fire rate `BonusFireRate` +25% (+35% from T2); at base Haze fires 9.5238
rounds/s, so 11.905 bullets/s (12.857 from T2) and 41.7 bullets in 3.5 s (45.0 from T2). Per-bullet damage = her weapon bullet
(5.26 at 0 boons, 0 weapon damage %) plus `WeaponDamageBonus` flat 7 (14 from T1): 12.26 (19.26 from T1), i.e. 510.8 raw over the
dance at T0 and 802.5 at T1 (before falloff and resist). One target per shot (`TargetsPerTick` 1), 16 m radius, 65-degree cone. Procs
bullet effects (page: Mystic Shot, Lucky Shot; `ProcChance` 100); Haze can slide and use active items while channelling; not
affected by disarm. **Replaces her own firing:** the weapon fires automatically for the duration, so a normal-firing row would count
the same seconds twice (her normal fire over 3.5 s is 175.3 raw), and the fight must lock the weapon (a `channel` of
`AbilityDuration`). Not stated: crit, falloff (a perfect-accuracy shot could be argued either way), ammo use, whether she can also
fire by hand. The duration grows with spirit power (+3 s at 100 spirit power).

**Slam Fire (Silver; 4.706 shots/s from `BonusFireRate` +300% on 1.1765 shots/s).** Card: instantly reloads, then for `MaxShots` 3 shots
gains the fire-rate bonus and deals bonus weapon damage equal to `CurrentHealthDamagePercentage` 2.5% of the target's current health
per shot, with `AccuracyPercentage` -30% (reduced accuracy); +`NonPlayerBonusWeaponPower` 100% against NPCs. The three shots last 0.64
s (3 / 4.706); Silver's normal firing in that time would be 0.75 shots, so the ability adds shots, not replaces a fixed number: its
shots are her own weapon firing faster, not a separate bullet type, and the reload is skipped. T1: +15% weapon damage while active,
also to melee. T3: if every shot hits the same target, +7% current health (once or per shot is not stated). The flat `Damage` (40),
`DebuffDuration` 3 and `LingerDuration` 0.1 have no card meaning. Silver's weapon is a 7-pellet shotgun (`bulletsPerShot` 7, `reloadSingle`
true, 0.3 s per round): the page does not say whether 2.5% is per shot or per pellet. The per-shot damage type is bullet (card).
Crit and falloff: not stated.

**Living Ink (Violet; `MaxShots` 3, `AbilityDuration` 10 s, 2 charges 7 s apart, cooldown 22 s then 18 s).** The three empowered bullets
are Violet's own shots, so the hero's firing is not replaced; the ability adds damage on them. Current page (rev 247484): the extra is
a flat `BulletDamageMultiplier` / 100 multiplier "on top of the weapon damage after all other bonuses"; no headshots; the weapon part has
no falloff (26 Nov 2026 patch); conditional weapon-damage items apply (Sharpshooter, Point Blank, Opening Rounds, Intensifying Magazine,
and Mystic Shot and Lucky Shot are listed too); no Express Shot or Siphon Bullets; Split Shot has no effect; Ricochet treats the
bullets as normal. Fire rate is cut 20% while empowered (`FireRateSlow`); the T2 per-cast +10% fire rate stacks 5 times for 10 s (4.1).
Hand arithmetic at 0 boons, 0 weapon damage % (Violet's bullet is 31.2): per cast of 3 bullets, reading A (the multiplier is the whole
bullet, so the extra over a normal bullet is 0.2x): 18.72 (T3, 1.65x: 0.65x: 60.84); reading B (the multiplier is the extra, total
2.2x): 112.32 (T3: 154.44).

### 4.4 Per-bullet stacks and cooldown-limited build-up (AE9)

**Fixation (Haze).** Card and page: one stack per bullet hit on the target, three per headshot (`HeadshotStacks`); each stack adds
`DamageBonusFixedPerStack` flat weapon damage to Haze's bullets on that target (0.2 at T0 to T2; T3 0.31 plus a
`weapon_damage_increase` scale of 0.00035, ruling S2 reads that as `coef x weapon damage %`, so +0.035 at 100%), up to `MaxStacks` 40
(80 from T2), lasting `AbilityDuration` 6 s (11 s from T2); the bonus is cut by falloff; 20% against objectives. T1 adds `ProcDamage`
40 +0.8 spirit every `ProcDamageStackCount` 20 stacks (spirit, **not** cut by falloff) with a 12% slow for 2 s. Stack rate = hits
per second x (1 + 2 x headshot rate): Haze fires 9.5238 rounds/s, so 40 stacks take 4.2 s and 80 take 8.4 s with no headshots. Total
bonus over a 10 s fight at 0 weapon damage %, every bullet on one target, no headshots: 883.8 raw at T2 (80 stacks: 8.4 s ramp then 152.4
per second), 601.9 at T0 and T1 (40 stacks), against 501.0 from the weapon alone. Needs a hit-rate-driven ramp (2.2). The T1 spirit hit
fires at stack 20 and 40, 2 (T0/T1) or up to 4 (T2) times per ramp; whether stacks beyond the cap keep producing hits, whether the
timer is per stack or refreshed, and whether the count restarts after a hit are not stated.

**Love Bites (Mina).** Card and page: (1) passive: bullets add `MagicDamagePerBullet` spirit damage (4 +0.09 spirit; 7 from T2), +50% on
a weakpoint hit, no proc effect on items (the "non-proc" damage); (2) build-up: each bullet adds `BuildUpPerShot` 18.4% (x
`BuildUpHeadshotBonus` 1.5 on a headshot, cut by falloff), so 6 body shots (4 headshots) fill the meter: 1.51 s at 3.9683 rounds/s;
Rake adds `BuildUpPerDagger` 30% and Nox Nostra bats `BatEffectiveness` x `BuildUpPerBat` = 0.2 x 20 = 4% per bat; melee does not build
it; (3) the bite deals `BonusDamage` 45 +1.5 spirit (T2: 90 +1.5 +0.35) as spirit damage; (4) per-target cooldown
`PerTargetCooldown` 10 s (5 s from T3), "initial" per the page. Bite rate = min(shots per second / 6, 1 / cooldown): 0.661 against 0.1 per
second at T0, so the cooldown limits it, and in a 10 s fight the first bite lands at 1.5 s and the second would not come before
11.5 s: one bite. T1: 24% slow for 3 s on a bite. T3: `BonusFireRate` +25% for `BuffDuration` 5 s after a bite (4.1 style, window
5 s of every 5 s). Patch history (Mina/Update history rev 245375): the flat hit no longer applies to abilities. The meter decays in 5 s
(`BuildUpDuration`; Build-Up page: decays after 2 s without a stack, 20% per second, for items).

**Djinn's Mark (Mirage).** The page (rev 244417, unchanged) says: marks on a target add up to `MaxStacks` 4 (5 at T3); the payoff is
2^(n-1) times `ProcDamageBase` for n marks, "1/2/4/8/(16) net total"; damage scales with spirit power when the marks trigger; the active
consumes all marks; a per-target cooldown `ProcCooldown` 2.75 s (2 s T3) cut by cooldown reduction; marks last `VictimStackDuration` 5
s (8 s from T2); only the first proc is range-limited (40 m). At T0 4 marks pay 8 x (11 + 0.35 spirit) = 88 +2.8 spirit; at T2 8 x
(31 +0.35 spirit) = 248 +2.8 spirit; at T3 5 marks 16 x 31 = 496 +5.6 spirit. **Not on any page, nor the update history:** what applies
a mark (Mirage's hero page says only that he applies marks "to enemies to enhance his attacks"), at what rate, and whether the
marks trigger without the active. No per-bullet or per-hit figure exists, so no row form can be written (see 5).

**Card Trick (Wraith)** (the page now gives the rate; the ability is also AE6 conditional charges). Per hit the meter gains
`CardResourceGenPctScale` x the resource per hit / 100: body shot 68 x 4 / 100 = 2.72%, headshot 68 x 6 / 100 = 4.08%, light melee 6.8%,
heavy melee 17%; non-heroes at `NonPlayerCardResourceScale` 35%; a card needs `ResourcePerCard` 100. T3 raises the rate to 76 (+8%).
Wraith fires 10.582 rounds/s: 37 body shots per card (36.77 rounded up), 0.288 cards per second at 0 headshots (1 card per 3.47 s), 0.322
at T3. Cooldown reduction: the page says generation rises by 100 - 10000 / (100 + CDR) percent; the prop's `cooldown` scale of -1 on
`CardResourceGenPctScale` resolves (resolve/index.ts, the `cooldown` branch) to a multiplier of 1 + CDR / 100 on the rate, i.e. the
page's rate gain: page and data agree. Card damage: `Damage` 45 +0.55 spirit (T2 85 +0.55 +0.4), all suits; the spade card adds
`SpadeDamageBonus` 60 (100 at T3); the stack is 8 cards, 2 per suit, plus jokers at 1 in 9 (1 in 5 at T3), so the expected spade
share is a quarter before jokers (the joker's effect is not on the page). The cooldown of 0.6 s is a throw interval, not a limit
on generation; `AbilityCharges` 2 (4 from T1) caps the stored cards. A throw rate of cards per second x per-card damage is a
build-up row whose trigger is both bullets and melee, with the per-hit % differing for headshot and melee (a `build_up` carries one
`perHitPct`): see section 6, item 9.

**Lethal Venom T3 (Vyper).** `BuildUpPerShot` 4.5% per bullet, cut by falloff, also on melee (page); 23 body shots fill it; triggers the
venom (`VenomMinDamage` to `VenomMaxDamage`, already curated) whose own cooldown is `AbilityCooldown` 28 s, 16 s from T2.
Whether a build-up trigger respects that cooldown is not stated.

**Essence Theft (Graves).** Build-up per bullet on each target (page: faster with fire rate, cut by falloff) of weapon damage and spirit
resist up to `MaxStolenAttackDamage` 25 +0.25 spirit (45 from T2) and `MaxStolenSpiritResist` 10% (15% from T1), over `ShootDurationForMax`
4 s per target, up to `MaxStolenTargets` 3 (4 at T3); losing the debuff loses the gain at once. Per-bullet build rate is not given.

## 5. Open questions re-checked

Method: each page's current revision was asked for through `HttpClient` (`stage3-pages.ts`), the old cached one compared with it, the
ability's section read in both, and the hero's Update history page read for a statement that would settle the question. "Section
changed" is from section 1. **Settled** = a page statement or a figure on the page gives the unit or the mechanic.

| Question | Page, old revid to current | Section changed | Verdict | Evidence |
|---|---|---|---|---|
| Flow State: trail or flick, which figure | Violet 245413 to 247484 | no | **not settled** | The section has movement notes only (slide, allies, brush travel). The Damage Amplification page (246656) lists the T3 amp as "+20% ramping". Violet/Update history 245388 has nothing on Flow State |
| Lil Helpers: what `Damage` hits | Rem 247424 to 247553 | **yes** | **settled, to "no hero damage"** | New note: "Helper damage when following Troopers is Spirit Damage and procs items such as Escalating Exposure." The damage is the helper's while following a trooper; the page names no hero target (the follow-a-hero effect is spirit resist and move speed). `DPSPerSprite` 1 and `Damage` 20 stay unexplained, but the ability's damage is spirit damage dealt in trooper support |
| Flawless Advance: the stab figure | Apollo 247416 unchanged | no | **not settled** | Notes: lunge direction and stun refund only. Apollo/Update history 246758: cooldown starts at cast; a stun refunds a stab. Nothing on which of `BaseDamage`, `MaxDamageBeforePerfect`, `PerfectDamage` a counted stab uses |
| Aura of Suffering: hold time and climb | Victor 244427 unchanged | no | **ramp not settled; T3 amp settled** | The page: ticks every `TickRate` 0.25 s, 50% against objectives, self damage is pure and non-lethal; T3 enemies in the aura take +16% damage from all sources (Damage Amplification page lists it as an incoming amp, all sources). No time for the climb from `MinDPS` to `MaxDPS`; the revive resets the ramp. Data: the T2 delta is keyed `MinDps` (card text "+6 Min DPS") but the base prop is `MinDPS`, so T2's +6 is a second key (R10) |
| Djinn's Mark: what applies a mark | Mirage 244417 unchanged | no | **not settled** | The notes give the payoff (1, 2, 4, 8, 16 times base), the scaling moment, the cooldown and range; Mirage/Update history 245377: "a stack increases the damage by 200%". No applier, no rate |
| Rat Swarm: rats per target | Rat King 247406 unchanged | no | **not settled** | Notes: each bite refreshes the debuff; width grows when aimed up; rats do not hit structures. `RatsAttached` 2 and `MaxRats` 5 have no definition |
| Card Trick: card rate | Wraith 244433 unchanged | no | **settled (the rate)** | The page's own formulas: body shot `CardResourceGenPctScale` x `CardResourcePerBulletHit` / 100 = 2.72%, headshot 4.08%, light melee 6.8%, heavy melee 17% of a card, non-heroes at 35%, cooldown reduction raises it by the page's own expression (and the data's `cooldown` scale agrees, 4.4). Stage 1 recorded it as not given; the section did not change, so it was there. Not settled: suit effects other than the spade's bonus, jokers |
| Scrap Grenade: one target per detonation | Rat King 247406 unchanged | no | **not settled** | Notes: the grenade bounces toward enemies within 50.8 m; conditional weapon items apply. Update history: "fixed some bugs with bouncing targeting". Nothing says one target takes every detonation |
| Nox Nostra bats (parked) | Mina 245411 unchanged | no | **not settled** | Notes: 50% to objectives; casting Sanguine Retreat pauses bats. The card's `MaxLockonStacks` is labelled "Max Pigeons Per Target" 1 (a label copied from Feed The Birds, so not evidence) and `MaxBatTargets` 2; nothing on bats per target |
| Light Eater's mark (parked) | Celeste 246748 unchanged | no | **not settled** | One note: the bonus damage can be detonated by light or heavy melee and triggers the "full damage". That adds a melee detonation (not counted) but does not say which of `Damage` and `FlareDamage` is the blast |
| Ground Strike T3 (parked) | Lash 244414 unchanged | no | **not settled** | No fall height. The T3 note gives +0.03255 spirit per meter up to 25 m and the secondary scale above; the data is x2.2 on `StompDamagePerMeterPrimary` (5.5 to 12.1) and its spirit scale 0.04 to 0.088, a gain of 0.048, not 0.03255. Page and data disagree |
| Paradoxical Swap T3 damage type (parked) | Paradox 244420 unchanged | no | **not settled** | The swap's damage is applied after the swap ends; nothing names the 10% max-health hit's type |
| Borrowed Decree T3 damage type (parked) | Graves 245407 unchanged | no | **not settled** | Notes cover ghoul behaviour and headshot vulnerability only; "On Death: Deal +5% current health" has no type |
| Living Ink: 1.2x or 2.2x | Violet 245413 to 247484 | **yes** | **not settled** | New wording: the extra is "a flat 1.2x multiplier on top of the weapon damage after all other bonuses". Two readings: A (the empowered bullet is 1.2x of a normal one) and B (it deals an extra 1.2x, so 2.2x). B fits "extra bullet damage", the card's "increased Bullet Damage" and the update note "T3 +30% to +45%"; A fits "flat multiplier". The wording is no clearer |

Other R5 rows in the worklist (Vexing Bolt, Petrifying Bola, Serrated Knives, Storm Cloud, Boot Kick, Assassinate's low-health bonus,
Leech Therapy's DPS scope, Borrowed Decree's ghoul count): their sections are unchanged, so they stay as Stage 2 left them.

**Settled: two of the thirteen asked about** (Lil Helpers to "no hero damage"; Card Trick's rate) **and one part of a third** (Aura of
Suffering's T3 amp). Candidate readings where it is not settled:

- **Flow State.** (a) the trail deals one spirit hit per enemy per pass, rising from `MinDamage` 50 +0.9 spirit to `MaxDamage` 100 +1.8
  spirit over `MaxDamageTime` 2 s of travel, and the flick is a separate 90-degree explosion (`ExplosionCone`, `ExplosionRadius` 15 m,
  23 m from T2); (b) the figure is per `TickRate` 0.1 s tick while standing in the trail; (c) the flick deals the damage and the trail
  only slows. A floor under (a) to (c) is one `MinDamage` hit per cast.
- **Flawless Advance.** (a) one stab at `PerfectDamage` 65 +1.55 spirit per recast, `MaxStabs` 3 per cast (best timed); (b) the hold
  figure grows from `BaseDamage` 25 (hold `HoldDurationMin` 0.25 s) to `MaxDamageBeforePerfect` 40 +0.9 (1.1 s hold), the perfect window
  (0.525 to 0.775 s) pays `PerfectDamage`; (c) a floor of one `BaseDamage` hit. The card says "dealing more damage the longer it is held".
- **Aura of Suffering.** (a) linear from `MinDPS` 13 +0.15 spirit to `MaxDPS` 58 +0.72 spirit across the 8 s `AbilityDuration` (average
  35.5 +0.435 spirit per second at T0); (b) a short climb to the maximum; (c) a floor at `MinDPS` for 8 s, 104 +1.2 spirit at T0.
- **Djinn's Mark.** (a) each of Mirage's ability hits applies a mark and the marks pay out on their own at the per-target cooldown; (b)
  the marks never pay out without the active; (c) bullets apply marks. No candidate is supported by a figure.
- **Rat Swarm.** (a) `RatsAttached` 2 rats on one target for `AbilityDuration` 6 s (12 bites of `DamagePerBite` 8 +0.08 spirit = 96
  +0.96 spirit); (b) up to `MaxRats` 5 (30 bites, 240 +2.4 spirit); (c) one rat (6 bites). Each rat bites every `BiteInterval` 1 s.
- **Scrap Grenade.** (a) the target stands in the 8 m shrapnel sphere of all three detonations (and the T3 big one); (b) one detonation;
  (c) the detonations follow the nearest enemy and may hit different ones.
- **Nox Nostra bats.** (a) all 75 bats on one target (75 x `Damage` 4.6); (b) split between `MaxBatTargets` 2; (c) one bat (the current
  row).
- **Light Eater.** (a) `Damage` is the blast and `FlareDamage` the follow-up; (b) the other way round; (c) both are hits on the first
  attack. The floor row (one `Damage` hit) is a lower bound under (a) and (c) and equals the follow-up of one attack under (b).
- **Ground Strike T3, Paradoxical Swap T3, Borrowed Decree T3.** Fall height unknown (any floor is the stomp alone, already counted);
  the two health-percent hits are spirit (the ability's own type) or pure (as Guided Owl's execute, which the page calls pure damage).

## 6. For the gate

Each item has a recommendation and what it costs if wrong. "Row" means a profile, "toggle" a condition the user can switch.

1. **Default state of cast-triggered self buffs and enemy debuffs.** The rule on the books is AP2 / A137: a buff you trigger by casting
   (or by your own hit) is on by default; one that needs an enemy action, a positioning choice or your death is off. Under it:
   **on** for Full Auto, Exploding Uppercut T2, Shoulder Charge T3, Grapple T2, Flying Slash T2, Tag Along T3, Threadsap (stolen
   spirit), Jettison Fuel (shred, T2 fire rate), Crow Familiar, Power Surge T3, Baba's Brew's shred (rides the existing burn toggle), Malice,
   Pulse Grenade, Blasted's amp (your own melee hit), Air Drop's after-flight bonus, Bullet Dance's bonuses; **off** for Shocking Reanimation T1
   (needs a revive, existing toggle), Time Wall (bullets must cross the wall), Flow State T3 (needs a slide on the trail), Rain of Arrows
   (airborne: a positioning choice), Aura of Suffering T3 amp (the target must stand inside the radius), Slam Fire T1 (three shots). Labels state duration and cooldown ("for 6 s, once per
   cooldown") because the Review Focus asks for it; the label cannot name a per-tier number, so it should name the props. *Recommendation:*
   adopt AP2 as written and add: **the uptime column of 4.1 sets a second rule: a part whose uptime at the lowest tier that grants it is
   below 20% defaults off (Air Drop 8%, Bullet Dance 2%, Full Auto 11%, Crow Familiar 16%, Rat Swarm's shred 17%)**, which overrides the list above. *If wrong:* a toggle on that is up only 8%
   of a cast cycle overstates a sustained or combo number about 12 times for that part (Air Drop's 20% outgoing amp); in a 10 s fight a
   buff that really lasts 6 s of 18 s is exact in the fight and about 3 times high in sustained numbers. Alternative (an uptime
   weighting in sustained DPS) needs engine work and is not recommended.
2. **Stat and category for amps and shreds.** Write every amp `target: 'enemy'` with `amp_additive` (Bloodscent, Flow State, Air Drop,
   Malice, Pulse Grenade, Blasted, Aura of Suffering T3) and shreds with `bullet_resist_shred` / `spirit_resist_shred` (read by absolute
   value, `scope` bullet or spirit as in 4.1). Incoming amps "caster only" are not different for the builder: all damage is the hero's. The page's
   new outgoing / incoming / instance categories multiply with each other; A22 says the formula is unpublished. *Recommendation:*
   `amp_additive` for all, one assumption naming the rework. *If wrong:* an incoming amp that really multiplies with an outgoing pool is
   undercounted by (amp x pool): about 6% of the total at Pulse Grenade T3's 48% beside 20% of other additive amps.
3. **Flat versus percent weapon damage** per 4.1's table: percent for Uppercut, Slam Fire, Time Wall, Assassinate; flat for Shoulder
   Charge, Grapple, Rain of Arrows, Bullet Dance, Fixation. Bloodscent's and Essence Theft's kill and steal stats are unit-open: *recommendation:*
   curate neither (stacks default 0 under A141 and Essence Theft's rate is not given). *If wrong:* reading a 3% as 3 flat is a 10x error
   on a 10-damage bullet; leaving them out costs nothing at the default.
4. **Stats with no schema equivalent: leave out.** Tag Along T2 item range, item duration and barrier; Rain of Arrows multishot, evasion and
   lifesteal; unlimited ammo (Full Auto T3) and instant reload (Slam Fire); Bullet Dance evasion; Uppercut's double weapon range and spin-up;
   Flow State's ramp. *Recommendation:* name them in `modelNotes` as "Not counted" and do not extend the schema. *If wrong:* Full Auto T3
   and Slam Fire under-count the shots a reload would have cost (about one reload of 2.8 s and 0.3 s per round respectively); no other
   item changes a damage number. Flow State T3's amp: counted at the full 20% behind a default-off toggle (positioning), not ramped.
5. **Unsettled R5 questions.** *Recommendation:* keep Djinn's Mark, Rat Swarm and Scrap Grenade `unmodelled` (no figure supports any reading);
   curate **floors** for Flow State (one `MinDamage` hit), Flawless Advance (one `BaseDamage` hit) and Aura of Suffering (`MinDPS` for
   `AbilityDuration`, plus the T3 amp), each `approximate`, on the Light Eater precedent; move **Lil Helpers to `no_damage`** (the page now says its
   damage goes to troopers); keep the parked five and Boot Kick as they are. *If wrong:* floors under-count by up to the climb
   (Aura of Suffering T0: 104 against up to 464 +5.8 spirit per cast at the maximum for 8 s); Lil Helpers as `no_damage` drops it from the
   "Not counted yet" note while it might deal damage (its `Damage` is 20).
6. **Living Ink 1.2x or 2.2x.** *Recommendation:* reading A (the lower, 0.2x extra at T0, 0.65x at T3) with the `approximate` flag, per the
   precedent of taking the lower reading when a page does not decide (A156, A144). *If wrong:* B is 6 times larger at T0 (112.3 against
   18.7 raw per cast at 0 boons and no weapon damage %); the row is small either way next to the spirit splash.
7. **Power Surge once per burst or per bullet.** The card says "once per burst shot", Seven fires bursts of 3. *Recommendation:* per
   bullet (each shot of the burst), `approximate`. *If wrong:* per burst makes it a third: 194 against 583 raw over one 10 s window at T0.
8. **Love Bites "initial cooldown".** *Recommendation:* the build-up form of M37/AE9 with rate `min(bullets per second x per-shot % / 100,
   1 / PerTargetCooldown)`, the cooldown starting after each bite. *If wrong:* if the cooldown starts when the target is first hit, a
   10 s fight sees no bite (T0 10 s cooldown) where the model counts one (`BonusDamage` 45 +1.5 spirit). Also confirm that the
   passive `MagicDamagePerBullet` row is a permanent ability-owned bullet proc (no window) that crits for +50% only (use `critBonusPct`
   50), and that the T3 fire-rate-after-a-bite is skipped.
9. **Card Trick form.** The rate is settled (4.4) but a `build_up` has one `perHitPct`, and bullets (2.72%, 4.08% on a headshot), light melee
   (6.8%) and heavy melee (17%) differ. *Recommendation:* a `build_up` of bullets only at the body-shot percentage blended with the headshot
   rate as A9 does, nested row = `Damage` plus a quarter of `SpadeDamageBonus` (the expected spade share before jokers, stated); melee
   not counted. *If wrong:* melee-heavy Wraith builds are under-counted; ignoring the headshot rate under-counts by up to 1.5x on the
   rate. If the gate does not want the spade share, drop it: `Damage` alone is a floor.
10. **Bullet Dance and Slam Fire forms (AE3).** Bullet Dance: an ability-owned row of (bullets in the window) x (per-bullet damage with
    the flat bonus), with a weapon lock for `AbilityDuration` so the hero's normal fire is not counted on top; assume falloff on and no
    crit (neither is stated). Slam Fire: counted only as `CurrentHealthDamagePercentage` of the target's current health per shot x `MaxShots`,
    bullet damage, per shot and not per pellet, the T3 +7% once; leave fire rate, instant reload and T1 weapon damage out (4). *If wrong:*
    falloff off, or crit on, raises Bullet Dance by the headshot share times the crit bonus; Slam Fire per pellet would be 7 times
    larger (2.5% x 7 x 3 shots of current health).
11. **Fixation form.** A stacks condition whose ramp follows the weapon's hit rate (plus 2 per headshot), the flat bonus per stack as
    `flat_weapon_damage` (the T3 weapon-damage scale under S2/W1, `approximate`), and the T1 spirit hit every 20 stacks counted once per
    reached multiple of 20 up to the cap. The three unknowns in 4.4 (cap behaviour, timer, restart) default to: no hits past the cap,
    stacks expire together, no restart. *If wrong:* up to 2 more T1 hits per ramp at T2 (each 40 +0.8 spirit). Needs the engine's
    ramp (Task 5); without it Fixation stays `unmodelled`.
12. **Shocking Reanimation T1 and the other windows (AE4).** Shocking Reanimation's per-bullet damage and fire rate are gated by the existing
    toggle "Victor has just revived" (default off) and need no window; Power Surge, Flight, Full Auto and Threadsap use the plan's
    windowed proc. Threadsap T2/T3 windows (16 s) outlast the cooldown (14 s) and must merge. Whether the Threadsap bonus applies to
    every target or only the thread's victim is not stated: *recommendation:* every target, as the card says "every bullet".
    *If wrong:* a victim-only rule matters only when the build shoots a second target.
13. **Data and page disagreements to rule on** (none is changed by this task): (a) `MinDps` against `MinDPS` on Aura of Suffering
    (R10: the T2 +6 minimum DPS is lost; a one-line ingest alias with a test is allowed by R10; *recommendation:* do it, since the card text
    says +6); (b) Still Life: page gives archetype buffs (+4% weapon damage, +3 spirit power, +20 max health, +0.19 move speed, +2%
    healing), props give 1 spirit, 2.5% outgoing and 2.5% incoming per pickup: *recommendation:* leave out; (c) Bloodscent: card says
    low health, Damage Amplification page says isolated heroes: *recommendation:* use the card's low-health gate (a context condition
    on target health at `LowHealthThreshold` 30%) with a note, since the card is what the prop belongs to; (d) Grapple: the page's section says
    refresh, an older table says "able to stack": use refresh (one buff); (e) Ground Strike T3: page note 0.03255 against data 0.048; (f)
    Time Wall's prop 30 / 65 against the card text "+35%" (the delta is 35: consistent, no change); (g) Alchemical Flask's
    `WeaponPowerDebuff` unit; inert.
14. **Permanent kill and pickup stacks default to 0.** Guided Owl (`BonusTechPowerPerKill`), Assassinate (`WeaponDamageBonusPerKill`, percent),
    Leech Therapy T2 (`SpiritPowerPerLeechStack` x stacks, cap `MaxLeechBonusStacks`; fire rate per leech unit-open, skip it). *Recommendation:*
    curate them as stacks conditions with default 0 (A141); no default number changes. *If wrong:* nothing at the default; with stacks
    set, Leech Therapy's fire rate is left out.
15. **A scope filter for "this ability's own rows".** None exists (2.1). The only page that needs it is Time Wall (bullets crossing the wall) and
    Slam Fire's three shots. *Recommendation:* no new filter; Time Wall as a default-off build-wide toggle with a note; Slam Fire T1 not
    counted. *If wrong:* Time Wall with its toggle on counts the buff on all bullets and ignores that it is up only 36% of the cast cycle (9 s of 25 s at T1+).
16. **Section 4.1's `minTier` and unlock rules.** Every part's `minTier` is the tier that adds its prop (table, "from tier"); debuffs of a
    locked ability never apply (`compute.ts:348-354`), and a modifier below its tier is skipped (`stats.ts:408`). No decision needed; listed so the
    reviewer's "debuff from an ability the hero has not unlocked" has a pointer.

## 7. Self-check

`pnpm exec tsx scripts/stage3-worklist.ts` (in `packages/ingest`) confirms that every ability named in the worklist and the modifier
table exists in `data/dataset.json` and that every prop either table names exists on it (as a base prop or as an upgrade delta key),
and that each worklist row's batch file exists. It exits 1 on any miss. Output:

```

self-check: 51 worklist rows (unmodelled 22, curated 28, auto 1), 36 modifier rows, 376 prop references checked against data/dataset.json, 0 missing
row tags (a row can carry several): F 3, M 34, N 6, O 14, P 6, X 6
```
