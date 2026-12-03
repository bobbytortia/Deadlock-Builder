# Ability pass Stage 2, Task 1: research and curation worklist

Scope: `docs/plans/2026-12-03-ability-pass-stage2.md`, Task 1. Everything below is from wiki pages fetched through the ingest's
`HttpClient` (cached in `packages/ingest/.cache`) and from `data/dataset.json`. Summaries are ours; short formulas only.

Helpers kept under `packages/ingest/scripts/`:
- `show-wiki-page.ts`: prints one page by title (fetches through `HttpClient` when not cached), `--revid`/`--key` for a
  pinned revision or JSON entries, `--grep`, and `--search` (the wiki search API, `--ns` for Module/Template namespaces).
- `stage2-worklist.ts`: the worklist below as data, the prop self-check (section 7), and the generator of the worklist and
  charges tables (`--table`, `--charges`).

## 1. Pages fetched

New fetches for this task (title, revid):

| Page | revid | Used for |
|---|---|---|
| Scaling | 108383 | General rule (base + coef × stat); melee shown with base melee already applied; Kinetic Carbine scales with base weapon damage |
| Weapon Damage | 246828 | § Weapon Damage Scaling (the dataset meta still records 244451; the section is the one read here) |
| Melee Damage | 246822 | Melee scales with weapon damage at 50%; abilities use light melee unless noted |
| Melee (redirect, 25256) → Melee Attack | 247471 | Melee benefits from 50% of weapon damage buffs |
| Abilities | 218990 | § Melee Damage: an ability deals a percentage of the hero's *current* melee damage; § charges |
| Charges | 197899 | How charges are used and restored |
| Ability Cooldown | 236268 | § Charged Abilities: cooldown = time to restore one charge; separate charge cooldown reduction |
| Bonus Ability Charges (redirect, 13606) → Charges | 197899 | — |
| Rapid Recharge | 204521 | Upgrade-charged abilities get bonus charges only after the upgrade |
| Extra Charge | 204452 | same |
| Omnicharge Signet | 245286 | Build-up charges (Card Trick, Jar of Dead) are not time charges |
| Colossus | 214661 | Melee % items raise melee-scaled abilities |
| Melee Lifesteal | 247331 | same |
| Lifestrike | 214675 | same |
| Melee Charge | 204496 | Heavy-melee-scaled abilities also get the heavy melee bonus |
| Crushing Fists | 204432 | same |
| Spirit Snatch | 241715 | same (melee %) |
| Template:AbilityTable | 91212 | — |
| Module:AbilityTable | 244279 | Table definitions (charges, melee, heavymelee) |
| Module:AbilityTable/ComplexRenderers | 244277 | How the wiki reads charges and melee upgrades (T3 type switch) |
| Module:AbilityTable/Lists | 245319 | `weaponscaling` = `weapon_damage_increase`, `weapon_power`; `weapondamage` = `weapon_damage_increase`; `weapon_damage` is in neither |
| Module:AbilityTable/Notes | 245009 | (read, nothing used) |
| Module:Abilities/card | 215364 | How the ability card computes the shown value for `melee`, `heavy_melee`, `weapon_power` |
| Venator/Update history | 245387 | Scaling history (Ira Domini, Gutshot, Consecrating Grenade) |
| Rat King/Update history | 245381 | — |
| Deadman Danny/Update history | 245362 | Chimera Mk1 weapon scaling 1.15 → 1.4 |
| Paradox/Update history | 245380 | Kinetic Carbine damage multipliers |
| Haze/Update history | 215689 | Fixation T3 weapon scaling |

Search API queries (`list=search`, main and Module/Template namespaces) were used to find pages and to read rendered card
values in result snippets; they are cached as API responses, not pages.

Already cached and re-read (not refetched): `Data:AbilityData.json` 246694, `Data:HeroData.json` 246697, and the hero pages
indexed in `data/ability-pages.json` (Drifter 244405, Billy 246716, Yamato 244434, Viscous 244430, Bebop 247426, Silver
245338, Venator 246620, Rat King 247406, Deadman Danny 246578, Paradox 244420, Haze 244409, Mina 245411, Grey Talon 247463,
and the rest of that index). No Cloudflare challenge or TLS error occurred.

## 2. Scale types

Engine quantities referred to below (all before mitigation):
- `L` = light melee as `sources/melee.ts` computes it: `(base.lightMelee + perBoon.lightMelee × boons) × (1 + 0.5 × weapon_damage_pct/100) × (1 + melee_damage_pct/100)` (M5, A17).
- `H` = heavy melee likewise: `(base.heavyMelee + perBoon.heavyMelee × boons + spiritScaling.heavyMelee × SP) × (1 + 0.5 × weapon_damage_pct/100) × (1 + (melee_damage_pct + heavy_melee_damage_pct)/100)` (M5, A8, A17, A23).
- `B` = per-bullet bullet damage without flat: `ws.bulletDamage.value − flat_weapon_damage` in `sources/weapon.ts`, i.e. `(weapon.bulletDamage + perBoon.bulletDamage × boons [+ A8 spirit part]) × (1 + weapon_damage_pct/100)` (M3).
- `burst` = `weapon.bulletsPerBurst`; `wd%` = the `weapon_damage_pct` stat (items, investment, active buffs and toggled conditional items, A1).

### 2.1 `melee`

**Formula.** amount = `base + coef × L`. The ability deals a share of the hero's current light melee damage, so everything that
raises the hero's light melee raises it: boons, weapon % at 50%, melee % items. Excluded: flat weapon damage (the engine's melee
has none either), crit (melee does not crit), falloff. Resist and amps are applied afterwards by the row (`damageType: 'melee'`,
bullet and melee resist, M8), not inside the scale.

**Evidence.** Abilities page § Melee Damage (an ability deals a percentage of the hero's current melee damage); Weapon Damage §
Weapon Damage Scaling (melee-scaled abilities also scale with weapon damage, through melee's 50%); Colossus, Melee Lifesteal,
Lifestrike, Spirit Snatch, Crushing Fists and Melee Charge pages (their melee % raises melee-scaled abilities); Melee Damage
page (light melee is the default for abilities); Scaling page and Module:Abilities/card (the card shows `Value + base light
melee × coef`, i.e. the formula at 0 boons and no items).

**Verification.** Card values rendered from that module (search-result snippets of the hero pages), 0 boons, no items:

| Ability | data | arithmetic | rendered |
|---|---|---|---|
| Rend (Drifter, LM 51.5) | `Damage` 0 + melee 1.2 | 0 + 1.2 × 51.5 = 61.8 | 61.8 |
| Bashdown (Billy, LM 50) | `MeleeDamage` 0 + melee 0.9 | 0 + 0.9 × 50 = 45 | 45 |
| Exploding Uppercut (Bebop, LM 63) | `UppercutDamage` 0.01 + melee 1 | 0.01 + 63 = 63.01 | 63.01 |

The item part (weapon %, melee %) has no worked number on the wiki; it rests on the page statements above.

**Status: settled.**

### 2.2 `heavy_melee`

**Formula.** amount = `base + coef × H`. Included: boons, hero heavy-melee spirit scaling (A8), weapon % at 50%, melee % and
the heavy melee bonus (`heavy_melee_damage_pct`, Melee Charge / Crushing Fists). Excluded as for `melee`.

**Evidence.** Module:Abilities/card shows `Value + base heavy melee × coef`; Module:AbilityTable/ComplexRenderers treats a T3
that adds a `heavy_melee` scale while zeroing the `melee` one as the ability switching from light to heavy melee; Melee Charge
and Crushing Fists pages say heavy-melee-scaled abilities also get their heavy melee passive.

**Verification** (hero page notes give the T3 gain; per-boon ratios equal base ratios, so the gain does not depend on boons):

- Rend, Drifter: H/L = 120 / 51.5 = 2.330 (per boon 3.6816 / 1.58 = 2.330). T3 / T2 melee part = 0.55 × 2.330 / 1.2 = 1.068.
  Page: about 7% more, heavy melee about 2.3× light. Matches.
- Bashdown, Billy: H/L = 116 / 50 = 2.32 (per boon 3.6656 / 1.58 = 2.32). T3 / T2 = 0.5 × 2.32 / 0.9 = 1.289. Page: about 29%
  more, heavy about 2.32× light. Matches.
- Puddle Punch, Viscous (LM 63, HM 116): T2 = 40 + 0.6 × 63 = 77.8; T3 = 40 + 0.6 × 116 = 109.6 (reading the T3 delta as
  section 5 explains); ratio 1.409. Page: about 60% more. **Not reproduced** (it would be 1.566 if Viscous's light melee were
  50). The page note is either stale or counts something else; it does not change the formula, which the two checks above pin.

These checks pin "coef × the hero's own heavy (or light) melee". They cannot separate item inclusion (weapon % and melee %
scale both sides equally); the heavy % inclusion rests on the Melee Charge and Crushing Fists statements.

**Status: settled** (heavy % inclusion by page statement, no worked number).

### 2.3 `weapon_damage_increase`

**Wiki.** Weapon Damage § Weapon Damage Scaling: these abilities scale only with the bonus weapon damage stat (items and weapon
investment), not boons; Kinetic Carbine is the exception. The ability card shows the prop value with a "× coef" badge and does
not compute anything (Module:Abilities/card), so no rendered number exists. The Rat King page says Scrap Grenade takes the
conditional weapon-damage item bonuses (Long Range, Sharpshooter, Close Quarters, Point Blank, Opening Rounds, Intensifying
Magazine), which are all weapon % in the engine. Patch notes speak of "damage scaling 0.8 → 0.7" (Gutshot), "weapon scaling
1.15 → 1.4" (Chimera Mk1), "T3 now also scales with Weapon Damage (0.0003)" (Fixation). **No page gives a worked number.**

**Candidate readings** (stat = `wd%`, in percent points):
- **W1, additive:** amount = `base + coef × wd%`. Same shape as every other scale on the Scaling page (base + coef × stat).
- **W2, multiplicative:** amount = `base × (1 + coef × wd%/100)`.

**Evidence that separates them: Fixation T3.** `DamageBonusFixedPerStack` T3 = 0.31 + `weapon_damage_increase` × 0.00035
flat weapon damage per stack, up to 80 stacks at T2+. At wd% = 100: W1 gives 0.31 + 0.035 = 0.345 per stack (80 stacks: 27.6
instead of 24.8 per bullet, +11%), a sensible "scales with weapon damage". W2 gives 0.31 × 1.00035 (+0.035%), which would make
the upgrade text meaningless. A fractional stat (1.0 = +100%) would make W1 meaningless too. So W1 with the stat in percent
points is the only reading under which every coefficient in the data does something.

**Arithmetic on two abilities at wd% = 50 (T0):**

| Ability | data | W1 | W2 |
|---|---|---|---|
| Gutshot `Damage` | 60, coef 0.7 | 60 + 0.7 × 50 = 95 | 60 × 1.35 = 81 |
| Chimera Mk1 `ExplosionBulletDamage` | 70, coef 1.4 | 70 + 1.4 × 50 = 140 | 70 × 1.7 = 119 |
| Rule, Ratannia! `Damage` | 200, coef 1.2 | 260 | 320 |

Included (W1): items, investment, conditional weapon-damage items whose condition is on. Excluded: boons (page), flat weapon
damage, pellets, crit (whether the row crits is per ability), falloff (per ability). Resist and amps by the row's damage type.

**Status: unsettled; recommend W1** (Scaling page shape plus the Fixation argument). No wiki number confirms it.

### 2.4 `weapon_power`

Only Kinetic Carbine uses it (`MinBonusBulletDamage` 5 + 10, `MaxBonusBulletDamage` 5 + 110, T3 +40 on Max).

**Wiki.** Paradox page: the scaling is based on the weapon damage of a full burst, from base weapon damage with boons plus bonus
weapon damage from items; weapon-damage items and conditional weapon-damage items (condition met at the shot) apply; spirit
power does not; bullet resist reduction does not, spirit resist reduction does; Headshot Booster and Headhunter (flat
headshot damage) do not apply. Module:Abilities/card computes the shown value as `BulletDamage × BulletsPerBurst × (coef + 100)
/ 100` and shows the badge as `coef/100 + 1`; the prop's own value (5) is not added.

**Candidate readings:**
- **P1 (wiki card):** amount = `B × burst × (1 + coef/100)`; the base 5 is not added.
- **P2 (patch wording):** the Nov 26, 2026 note reads "Max damage reduced from 125% to 110%", Sep 16 "Min damage multiplier
  reduced from 25% to 10%", i.e. amount = `B × burst × coef/100` (± the base 5).

**Verification.** Paradox: bullet 7.07, burst 5, 0 boons. P1: Min = 7.07 × 5 × 1.1 = **38.885**, Max = 7.07 × 5 × 2.1 =
**74.235**, T3 Max = 7.07 × 5 × 2.5 = 88.375. The rendered Paradox page shows "38.885 Min Damage ×1.1" and a Max ending in
"…235" (search snippet). P2 would give Min 3.535 and Max 38.885. The card module was written to match the in-game card, and
"Kinetic Carbine base damage scale increased from 100% to 125%" (older note) reads naturally as the coefficient, with the card
adding the 1. P1 has the rendered numbers; P2 only the patch-note wording.

Included (P1): boons, wd%, conditional weapon items; burst count. Excluded: flat weapon damage (unsettled; the page names only
the flat headshot items as not applying), spirit power. Crit: the shot's own `HeadshotBonus` (Weapon Damage page, ability crit
table). Damage type spirit (spirit resist).

**Status: unsettled between P1 and P2; recommend P1**, with the base 5 left out (as the card does). Missing engine quantity:
none (`B` and `weapon.bulletsPerBurst` exist).

### 2.5 `weapon_damage`

Two props only, both with coefficient exactly 1 and both in a scale list next to boon scaling: Ira Domini `BonusDamage` (95,
`power_increase` 3.6, `weapon_damage` 1) and Consecrating Grenade burn `DPS` (10, `power_increase` 1.6, `weapon_damage` 1).

**Wiki.** Module:AbilityTable/Lists leaves `weapon_damage` out of both the weapon-scaling and the weapon-damage lists.
Module:Abilities/card says extra entries in a scale list are category markers that always hold 1 and are not displayed (its
list names duration, cooldown, range, radius, healing, charges). The Venator update history calls Ira Domini's blessed-stake
change "boon scaling 3 → 3.6" (the `power_increase` entry). The blessed bonus is pure damage (card) and the burn is pure damage
dealt by burning enemies to their allies (card).

**Candidate readings:**
- **D1:** a category marker with no numeric effect (amount = base + boon scaling).
- **D2:** a marker that, like `duration`, multiplies by the matching stat: `× (1 + wd%/100)`.
- **D3:** a real additive scale, `+ 1 × wd%`.

**Status: unsettled.** No number on any page. Recommend D1 for Ira Domini's `BonusDamage` (count base + boon scaling, keep the
row `approximate` with A16 noted for the marker), and leave the Consecrating Grenade burn out for a single target anyway (card:
it hits the burning target's allies).

## 3. Charges

**Rule (Charges, Ability Cooldown, Rapid Recharge, Extra Charge, Omnicharge Signet pages).**
- An ability holds up to `AbilityCharges` charges; each cast spends one. While below the maximum it restores charges **one at a
  time**, each taking the ability's cooldown (`AbilityCooldown`), so the long-run rate stays one cast per cooldown.
- `AbilityCooldownBetweenCharge` is the minimum gap after a cast before another charge can be used. It is **not** reduced by
  cooldown reduction; only "faster time between charges" effects reduce it (Rapid Recharge's `CooldownBetweenChargeReduction`,
  30%). The restore timer (`AbilityCooldown`) is reduced by cooldown reduction as usual (Rapid Recharge also has
  `CooldownReductionOnChargedAbilities`, mapped today to `ability_cooldown_pct` for charged abilities).
- `AbilityCharges` is the total count, not extra charges: Flying Slash T3 sets 2 (page: 2 charges, 5 s apart; card: "1 extra
  charge"), Puddle Punch 1 → 2 at T1 (card: "+1 Charge"). An ability with `AbilityCharges` = 1 is a charged ability with one
  charge: Consecrating Grenade T3 gives no extra use but makes charge items apply (Venator page).
- Bonus charges (`ability_charges` stat, through the `max_charges` scale, A14) apply only to abilities that already use charges
  (Charges page). Abilities that become charged at an upgrade get them once the upgrade is taken (Rapid Recharge / Extra Charge
  pages). In the data those six abilities have `AbilityCharges` only as an upgrade delta, with **no `max_charges` scale**
  (Time Wall, Life Drain, Smoke Bomb, Flame Dash, Consecrating Grenade, Flying Slash), so the engine would not add bonus charges
  to them; see section 6, Q6.
- Some abilities gain charges from events, not time (Card Trick from hits, Jar of Dead from deaths; Omnicharge Signet page treats
  them as uncharged). In the data: `AbilityCooldown` 0 (Jar of Dead, Healing Needles) or an `AbilityChargesConditionally` prop
  (Card Trick, cooldown 0.6). They are outside the time rule.
- `charge_cooldown` scale type: on every `AbilityCooldownBetweenCharge` base prop (coef 1). The engine today multiplies it by
  `(1 − ability_cooldown_pct/100)` (A14), which the Charges page contradicts.

The plan's intended model (N charges at the start, casts when a charge is ready and the gap has passed, one-at-a-time restore
on the cooldown, combo counts N casts, sustained unchanged, item actives unaffected) matches the wiki, with the two corrections
above (gap not reduced by cooldown reduction; bonus charges also for upgrade-charged abilities).

**Every ability with `AbilityCharges` > 0 at some tier** (35; values per tier with the engine's A6 rule; "T-delta only" means
the count exists only as an upgrade delta):

| key | ability | hero | status | AbilityCharges T0/T1/T2/T3 | AbilityCooldownBetweenCharge T0/T1/T2/T3 | AbilityCooldown T0/T1/T2/T3 | max_charges scale on base prop |
|---|---|---|---|---|---|---|---|
| ability_artist_homingbrush | Living Ink | Violet | curated | 2 / 2 / 2 / 2 | 7 / 7 / 7 / 7 | 22 / 18 / 18 / 18 | yes |
| ability_explosive_barrel | Powder Keg | Holliday | auto | 2 / 2 / 3 / 3 | 7.5 / 7.5 / 7.5 / 2.5 | 28 / 18 / 18 / 18 | yes |
| ability_bounce_pad | Bounce Pad | Holliday | auto | 1 / 1 / 1 / 1 | 3.5 / 3.5 / 3.5 / 3.5 | 41 / 31 / 31 / 31 | yes |
| ability_baba_bubbling_brew | Threadsap | Baba | curated | 1 / 1 / 1 / 2 | 6 / 6 / 6 / 6 | 26 / 26 / 14 / 14 | yes |
| ability_bookworm_dragonfire | Bookwyrm | Paige | auto | 1 / 1 / 2 / 2 | 7 / 7 / 7 / 7 | 33 / 21 / 21 / 21 | yes |
| citadel_ability_chrono_time_wall | Time Wall | Paradox | unmodelled | 0 / 0 / 0 / 3 | 0 / 0 / 0 / 2 | 25 / 25 / 25 / 25 | no (T-delta only) |
| ability_doorman_bomb | Call Bell | The Doorman | auto | 1 / 2 / 2 / 2 | 7 / 7 / 7 / 7 | 18 / 18 / 18 / 18 | yes |
| citadel_ability_stomp | Kinetic Pulse | Dynamo | auto | 1 / 2 / 2 / 2 | 5 / 5 / 5 / 5 | 26 / 26 / 26 / 26 | yes |
| ability_familiar_ability02 | Pillow Toss | Rem | auto | 1 / 1 / 1 / 2 | 8 / 8 / 8 / 8 | 25 / 18 / 18 / 18 | yes |
| citadel_ability_shieldedsentry | Mini Turret | McGinnis | curated | 1 / 1 / 3 / 3 | 3 / 3 / 3 / 3 | 18 / 18 / 18 / 18 | yes |
| ability_frank_selfzap | Jumpstart | Victor | no_damage | 1 / 1 / 1 / 2 | 8 / 8 / 8 / 8 | 30 / 30 / 22 / 22 | yes |
| ability_life_drain | Life Drain | Lady Geist | curated | 0 / 0 / 0 / 3 | 0 / 0 / 0 / 0.1 | 34 / 34 / 34 / 34 | no (T-delta only) |
| citadel_ability_lightning_ball | Lightning Ball | Seven | curated | 1 / 2 / 2 / 2 | 6 / 6 / 6 / 6 | 26 / 26 / 26 / 26 | yes |
| ability_smoke_bomb | Smoke Bomb | Haze | no_damage | 0 / 0 / 2 / 2 | 0 / 0 / 7 / 7 | 33 / 33 / 33 / 33 | no (T-delta only) |
| citadel_ability_hornet_snipe | Assassinate | Vindicta | curated | 2 / 2 / 2 / 2 | 2.5 / 2.5 / 2.5 / 2.5 | 55 / 40 / 40 / 40 | yes |
| ability_incendiary_projectile | Napalm | Infernus | auto | 1 / 2 / 2 / 2 | 6 / 6 / 6 / 6 | 25 / 25 / 25 / 25 | yes |
| ability_flame_dash | Flame Dash | Infernus | auto | 0 / 0 / 0 / 2 | 0 / 0 / 0 / 14 | 38 / 26 / 26 / 26 | no (T-delta only) |
| ability_ice_grenade | Frost Grenade | Kelvin | auto | 2 / 2 / 2 / 2 | 7 / 7 / 7 / 7 | 30 / 30 / 20 / 20 | yes |
| citadel_ability_lash | Grapple | Lash | unmodelled | 1 / 1 / 1 / 2 | 2 / 2 / 2 / 2 | 35 / 18 / 18 / 18 | yes |
| ability_magician_magicbolt | Vexing Bolt | Sinclair | curated | 1 / 1 / 1 / 1 | 3 / 3 / 3 / 3 | 24 / 24 / 11 / 11 | yes |
| mirage_fire_beetles | Fire Scarabs | Mirage | no_damage | 2 / 2 / 3 / 3 | 1 / 1 / 1 / 1 | 35 / 35 / 35 / 35 | yes |
| ability_necro_hauntingskull | Jar of Dead | Graves | auto | 4 / 4 / 4 / 4 | 13 / 13 / 13 / 13 | 0 / 0 / 0 / 0 | yes |
| ability_nurse_healing_needles | Healing Needles | Nurse Harrow | no_damage | 1 / 2 / 2 / 2 | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | yes |
| ability_charged_shot | Charged Shot | Grey Talon | auto | 1 / 2 / 2 / 2 | 4 / 4 / 2 / 2 | 17 / 17 / 17 / 17 | yes |
| ability_priest_flashbang | Consecrating Grenade | Venator | auto | 0 / 0 / 0 / 1 | 0 / 0 / 0 / 3 | 25 / 20 / 20 / 20 | no (T-delta only) |
| ability_priest_beartrap | Hex-Lined Snap Trap | Venator | auto | 2 / 2 / 2 / 3 | 8 / 8 / 8 / 8 | 28 / 17 / 17 / 17 | yes |
| ability_punkgoat_ult | Bashdown | Billy | curated | 1 / 1 / 2 / 2 | 8 / 8 / 8 / 5 | 35 / 25 / 25 / 25 | yes |
| ability_ratking_ratnibble | Rat Swarm | Rat King | unmodelled | 1 / 2 / 2 / 2 | 8 / 8 / 8 / 8 | 24 / 24 / 24 / 24 | yes |
| citadel_ability_shiv_dagger | Serrated Knives | Shiv | curated | 2 / 2 / 4 / 4 | 2 / 2 / 2 / 2 | 16 / 16 / 16 / 16 | yes |
| citadel_ability_tengu_urn | Entangling Thorns | Ivy | auto | 1 / 2 / 2 / 2 | 5 / 5 / 5 / 5 | 32 / 32 / 32 / 32 | yes |
| ability_unicorn_luminousstrike | Radiant Daggers | Celeste | auto | 1 / 3 / 3 / 3 | 2 / 2 / 2 / 2 | 33 / 33 / 11 / 11 | yes |
| ability_viper_debuffdagger | Screwjab Dagger | Vyper | curated | 2 / 3 / 3 / 3 | 4 / 4 / 4 / 2 | 10 / 10 / 10 / 10 | yes |
| viscous_telepunch | Puddle Punch | Viscous | unmodelled | 1 / 2 / 2 / 2 | 1.7 / 1.7 / 1.7 / 1.7 | 24 / 24 / 24 / 10 | yes |
| citadel_ability_card_toss | Card Trick | Wraith | unmodelled | 2 / 4 / 4 / 4 | 0 / 0 / 0 / 0 | 0.6 / 0.6 / 0.6 / 0.6 | yes |
| citadel_ability_flying_strike | Flying Slash | Yamato | unmodelled | 0 / 0 / 0 / 2 | 0 / 0 / 0 / 5 | 36 / 18 / 18 / 18 | no (T-delta only) |

## 4. Worklist

One row per ability whose `modelNotes` names AE2, AE6, AE7, AE8 or AE10 (33), plus the five auto fixes from
`docs/ability-effects.md` (Grapple Arm, Consecrating Grenade, Rule, Ratannia!, Splatter, Rake), grouped by the batch file that
holds (or, for the auto fixes, will hold) the curation. Props: per-tier value with the non-trivial scales (`+type×coef`; the
coefficient-1 duration/cooldown/range/charges markers are left out) and the unit in `data/dataset.json`. Generated by
`scripts/stage2-worklist.ts --table`.

Row counts: batch2.ts 8, batch3.ts 3, batch4.ts 7, batch5.ts 11, batch6.ts 4, auto fixes 5 (38).

#### batch2.ts (8)

| key | hero | status | not counted | props (per tier) | damage type | crit / falloff | still open |
|---|---|---|---|---|---|---|---|
| citadel_ability_lightning_ball | Seven | curated | T1 second charge (AE6) | `AbilityCharges` (count): T0 1, T1 2<br>`AbilityCooldownBetweenCharge` (seconds): T0 6<br>`AbilityCooldown` (seconds): T0 26<br>`MaxLifetime` (seconds): T0 5, T2 6 | spirit | no / no | Two balls on one zone row: coverage merges (plan, Task 3). |
| ability_life_drain | Lady Geist | curated | T3 charges (AE6) | `AbilityCharges` (delta only): T0 —, T3 3<br>`AbilityCooldownBetweenCharge` (delta only): T0 —, T3 0.1<br>`AbilityCooldown` (seconds): T0 34<br>`AbilityDuration` (seconds): T0 2.5, T2 5 | spirit | no / no | AbilityCharges and the gap exist only as T3 deltas (no base prop, so no max_charges scale for bonus charges). Gap 0.1 s: can two tethers on one target both drain? Page silent. |
| citadel_ability_shieldedsentry | McGinnis | curated | T2 extra charges (AE6); T3 +25% turret fire rate (AE7) | `AbilityCharges` (count): T0 1, T2 3<br>`AbilityCooldownBetweenCharge` (seconds): T0 3<br>`AttackSpeedMult` (unknown): T0 100, T3 125<br>`TurretDPS` (per_second): T0 24 +spirit×0.42, T1 34 +spirit×0.42<br>`TurretLifetime` (seconds): T0 35, T3 47 | spirit | no / from the turret (existing note) | AttackSpeedMult is 100 at base (unit unknown) and 125 at T3: read as a percent of the base rate, DPS × AttackSpeedMult / 100 (a product with const 0.01). That fire rate scales DPS linearly is assumed; page silent. |
| citadel_ability_rocket_barrage | McGinnis | unmodelled | the rockets: DamagePerRocket × GrenadesPerSecond per second (AE7) | `DamagePerRocket` (flat): T0 21 +spirit×0.2, T3 36 +spirit×0.2 +spirit×0.16<br>`GrenadesPerSecond` (per_second): T0 6<br>`AbilityDuration` (seconds): T0 8, T2 14<br>`IntervalRampUpTime` (seconds): T0 0.3 | spirit | no / no | IntervalRampUpTime (and the ramp start) slows the first rockets; neither page nor card explains it, so a full-rate dot over-counts slightly. |
| ability_magician_magicbolt | Sinclair | curated | Spectral Assistant copy at CloneDamagePercentage% (AE7) | `MinDamage` (flat): T0 60 +spirit×0.93<br>`CloneDamagePercentage` (percent): T0 50, T3 100<br>`AbilityCharges` (count): T0 1<br>`AbilityCooldownBetweenCharge` (seconds): T0 3 | spirit | no / no | Copy behind a toggle "assistant out" (Stage 1 proposal). AbilityCharges is 1: charged, so bonus-charge items add casts. |
| ability_viper_debuffdagger | Vyper | curated | charges (AE6); per-stack bonus of later daggers (AE7) | `AbilityCharges` (count): T0 2, T1 3<br>`AbilityCooldownBetweenCharge` (seconds): T0 4, T3 2<br>`Damage` (flat): T0 50 +spirit×0.8<br>`DamagePerStack` (flat): T0 25 +spirit×0.4<br>`MaxStacks` (count): T0 3, T3 5<br>`StackDuration` (seconds): T0 10<br>`CooldownRefundPercent` (delta only): T0 —, T3 55 | spirit | no / no | The k-th dagger adds (k − 1) × DamagePerStack: depends on the cast index, which none of the new forms expresses. T3 refunds 55% of the charge cooldown on hit: changes the cadence, not in the AE6 model. |
| ability_viper_venom | Vyper | curated | growth with missing health to VenomMaxDamage (AE8) | `VenomMinDamage` (flat): T0 20 +spirit×0.651<br>`VenomMaxDamage` (flat): T0 140 +spirit×2.79, T1 171.5 +spirit×2.79<br>`VenomMinDamageHealthPercentage` (percent): T0 100<br>`VenomMaxDamageHealthPercentage` (percent): T0 30 | spirit | no / no | Fits healthScaling exactly (from 100% to 30%, linear per Stage 1). T3 bullet build-up stays out (AE9). |
| citadel_ability_shiv_dagger | Shiv | curated | more bleed stacks from the other charges (AE6) | `AbilityCharges` (count): T0 2, T2 4<br>`AbilityCooldownBetweenCharge` (seconds): T0 2<br>`BleedDPSPerStack` (flat): T0 10 +spirit×0.13, T3 22 +spirit×0.13 +spirit×0.07<br>`BleedDuration` (seconds): T0 5, T1 7<br>`BleedTickRate` (seconds): T0 1 | spirit | no / no | Page: each knife adds a stack and refreshes the bleed. Overlapping charged casts as separate dots end earlier than one refreshed bleed (under-count). FullRageCurrentHealthDamagePct stays out (R5). |

#### batch3.ts (3)

| key | hero | status | not counted | props (per tier) | damage type | crit / falloff | still open |
|---|---|---|---|---|---|---|---|
| ability_baba_bubbling_brew | Baba | curated | T3 second charge (AE6) | `AbilityCharges` (count): T0 1, T3 2<br>`AbilityCooldownBetweenCharge` (seconds): T0 6<br>`Damage` (flat): T0 50 | spirit | no / no | — |
| ability_fencer_ultimate | Apollo | curated | delayed hit +BonusDamagePercent% below LowHealthEnemyThresholdPct (AE7) | `DelayedDamage` (flat): T0 200 +spirit×2.6<br>`BonusDamagePercent` (percent): T0 60, T3 120<br>`LowHealthEnemyThresholdPct` (percent): T0 50 | spirit | no / no | "Below" the threshold: lt or lte only matters at exactly 50%. T3 is +60 BonusDamagePercent in data (placeholder text, Stage 1 ruling: data). |
| ability_necro_gravestone | Graves | curated | T3 +CurrentHealthDamagePercentage% current health on ghoul death (AE10) | `CurrentHealthDamagePercentage` (delta only): T0 —, T3 5<br>`Damage` (flat): T0 115 +spirit×1.27 | not stated (the explosion is spirit) | no / no | How many ghouls die on one target per cast (the same R5 question as the explosion count; one, as the explosion row). Damage type of the % hit not given. |

#### batch4.ts (7)

| key | hero | status | not counted | props (per tier) | damage type | crit / falloff | still open |
|---|---|---|---|---|---|---|---|
| citadel_ability_uppercut | Bebop | unmodelled | the uppercut hit, UppercutDamage = 0.01 + 1 × light melee (AE2 melee) | `UppercutDamage` (flat): T0 0.01 +melee×1 | melee (card type melee_damage) | no / no (melee) | — |
| drifter_blood_blast | Drifter | curated | close-range melee bonus, 1.2 × light melee; T3 0.55 × heavy melee (AE2) | `Damage` (flat): T0 0 +melee×1.2, T3 0 +melee×0<br>`DamageHeavyMelee` (flat): T0 0 +heavy_melee×0, T3 0 +heavy_melee×0 +heavy_melee×0.55<br>`RangeForBonusDamage` (meters): T0 8 | melee | no / no | T3 Damage delta is a scale-only Multiply (R10): engine result 0 + melee×0, right under either reading. |
| ability_punkgoat_ult | Billy | curated | bat slam, 0.9 × light melee; T3 0.5 × heavy (AE2); T2 second charge (AE6) | `MeleeDamage` (flat): T0 0 +melee×0.9, T3 0 +melee×0<br>`HeavyMeleeDamage` (flat): T0 0 +heavy_melee×0, T3 0 +heavy_melee×0 +heavy_melee×0.5<br>`AbilityCharges` (count): T0 1, T2 2<br>`AbilityCooldownBetweenCharge` (seconds): T0 8, T3 5<br>`AbilityChannelTime` (seconds): T0 0.3 | melee | no / no | Each charge is a channel lock (plan). T3 MeleeDamage delta as Rend. |
| viscous_telepunch | Viscous | unmodelled | punch, 20 + 0.6 × light melee (T1 +20); T3 40 + 0.6 × heavy (AE2); T1 second charge (AE6) | `Damage` (flat): T0 20 +melee×0.6, T1 40 +melee×0.6, T3 -1600 +melee×-24<br>`DamageHeavyMelee` (flat): T0 0 +heavy_melee×0, T3 40 +heavy_melee×0 +heavy_melee×0.6<br>`AbilityCharges` (count): T0 1, T1 2<br>`AbilityCooldownBetweenCharge` (seconds): T0 1.7 | melee | no / no | R10: T3 Damage delta (−40, scale ×0) is ingested as multiply ×−40. Page "~60% more at T3" is not reproduced (41% at 0 boons). |
| citadel_ability_flying_strike | Yamato | unmodelled | arrival slash, 1.2 × light melee (AE2); T3 two charges (AE6) | `Damage` (flat): T0 0 +melee×1.2<br>`AbilityCharges` (delta only): T0 —, T3 2<br>`AbilityCooldownBetweenCharge` (delta only): T0 —, T3 5 | melee | no / no | Charges only as T3 deltas (no base prop): page confirms 2 charges, 5 s apart. |
| ability_werewolf_kickflip | Silver | unmodelled | the kick, 0.9 × light melee (AE2) | `Damage` (flat): T0 0 +melee×0.9<br>`BonusDamage` (flat): T0 25 +spirit×2, T3 105 +spirit×2<br>`MarkDuration` (seconds): T0 3 | melee (page; card type tech_damage); BonusDamage spirit | no / no | BonusDamage trigger (kick or next hit within MarkDuration) is the Stage 1 R5 escalation, still open. |
| ability_werewolf_unloadgun | Silver | unmodelled | CurrentHealthDamagePercentage% current health per shot for MaxShots; T3 +7% if all hit (AE10, with AE3) | `CurrentHealthDamagePercentage` (percent): T0 2.5<br>`BonusCurrentHealthDamagePercentage` (delta only): T0 —, T3 7<br>`MaxShots` (seconds): T0 3 | weapon (card: bonus weapon damage) | not stated / not stated | Stays with AE3 unless the % part is curated alone (open question). T3 +7%: once, or per shot? Damage (40) still unexplained. |

#### batch5.ts (11)

| key | hero | status | not counted | props (per tier) | damage type | crit / falloff | still open |
|---|---|---|---|---|---|---|---|
| citadel_ability_chrono_kinetic_carbine | Paradox | unmodelled | charged shot sized by a full burst of weapon damage (AE2 weapon_power) | `MaxBonusBulletDamage` (flat): T0 5 +weapon_power×110, T3 5 +weapon_power×110 +weapon_power×40<br>`MinBonusBulletDamage` (flat): T0 5 +weapon_power×10<br>`MaxChargeDuration` (seconds): T0 2.5<br>`HeadshotBonus` (flat): T0 14 | spirit (card, page) | crit: HeadshotBonus % (Weapon Damage page table) / not stated | weapon_power reading (P1 wiki card vs P2 patch wording); flat weapon damage in or out. |
| ability_deadpack_rocketeer | Deadman Danny | curated | ExplosionBulletDamage (AE2 weapon_damage_increase) | `ExplosionBulletDamage` (flat): T0 70 +weapon_damage_increase×1.4 | bullet (card type bullet_damage) | no (Danny cannot crit) / not stated | weapon_damage_increase reading (W1/W2). |
| ability_deadpack_flamethrower | Deadman Danny | curated | spray weapon DPS over AbilityDuration (AE2) | `DPS` (per_second): T0 30 +weapon_damage_increase×0.8<br>`AbilityDuration` (seconds): T0 2<br>`TickRate` (seconds): T0 0.1 | bullet (page: procs on-hit and bullet items) | no (Danny) / not stated | W1/W2. Whether Danny can shoot while spraying (a channel lock) is not stated. |
| ability_deadpack_ultimate | Deadman Danny | curated | fall damage DamagePerMeter × fall height; +BonusDamagePercent% below threshold (AE7) | `DamagePerMeter` (flat): T0 3 +spirit×0.09, T3 11 +spirit×0.09<br>`MaxHeight` (meters): T0 43.18<br>`BonusDamagePercent` (percent): T0 55<br>`LowHealthEnemyThresholdPct` (percent): T0 50<br>`Damage` (flat): T0 70 +spirit×1, T1 160 +spirit×1 | spirit | no / no | MaxHeight is a ceiling; the real fall can be shorter (upper estimate). Page: the fall is non-lethal (no effect on damage totals). |
| citadel_ability_chrono_swap | Paradox | curated | T3 +MaxHealthDamage% of max health (AE10) | `MaxHealthDamage` (delta only): T0 —, T3 10<br>`SwapDamage` (flat): T0 150 +spirit×1.1 | not stated (swap is spirit) | no / no | Damage type of the % hit; max health per the key name. |
| ability_priest_knockback | Venator | unmodelled | blast Damage and near-wall BonusDamage (AE2 weapon_damage_increase) | `Damage` (flat): T0 60 +weapon_damage_increase×0.7, T1 85 +weapon_damage_increase×0.7<br>`BonusDamage` (flat): T0 30 +weapon_damage_increase×0.8<br>`WallStunDistance` (meters): T0 7 | bullet (card: weapon damage) | not stated / not stated | W1/W2; wall bonus toggle default off (AP2). T3 blessed melee reads Ira Domini props (R5). |
| ability_priest_weaponswap | Venator | unmodelled | three stakes (AE2); blessed BonusDamage; execute (AE10) | `Damage` (flat): T0 120 +weapon_damage_increase×1.5<br>`StakeCount` (count): T0 3<br>`BonusDamage` (flat): T0 95 +power_increase×3.6 +weapon_damage×1, T2 160 +power_increase×3.6 +weapon_damage×1<br>`ExecuteThreshold` (unknown): T0 8<br>`AllStakesBlessed` (delta only): T0 —, T3 1 | stakes bullet; bonus pure (card) | stakes crit 30% (page) / not stated (hitscan) | Execute = +ExecuteThreshold% of max health as pure damage when the hit leaves the target below the threshold (page), not a kill. BonusDamage carries weapon_damage ×1 next to boon scaling: marker or scale (open). |
| ability_ratking_scrap_grenade | Rat King | unmodelled | every detonation (AE2 weapon_damage_increase) | `DamagePerShrapnel` (flat): T0 60 +weapon_damage_increase×0.6, T2 120 +weapon_damage_increase×0.6<br>`Detonations` (unknown): T0 3, T3 4<br>`BigExplosionDamage` (flat): T0 0 +weapon_damage_increase×0, T3 275 +weapon_damage_increase×0 +weapon_damage_increase×1 | bullet (card) | not stated / not stated (distance-conditional weapon items apply, page) | Detonations 3 (+1 at T3): is the T3 big detonation the 4th, or extra to 4 shrapnel bursts? W1/W2. |
| ability_ratking_ratnibble | Rat King | unmodelled | the bites (AE6, AE7, R5) | `DamagePerBite` (flat): T0 8 +spirit×0.08, T3 16 +spirit×0.08<br>`BiteInterval` (seconds): T0 1<br>`MaxRats` (unknown): T0 5<br>`RatsAttached` (unknown): T0 2<br>`AbilityDuration` (seconds): T0 6<br>`DebuffDuration` (seconds): T0 4, T2 8<br>`AbilityCharges` (count): T0 1, T1 2<br>`AbilityCooldownBetweenCharge` (seconds): T0 8 | spirit | no / no | Still R5: rats per target (card: more rats bite faster). RatsAttached = 2 is in the data but neither page nor card defines it. |
| citadel_ability_card_toss | Wraith | unmodelled | thrown cards (AE6 and a card rate) | `AbilityCharges` (count): T0 2, T1 4<br>`AbilityChargesConditionally` (count): T0 1<br>`Damage` (flat): T0 45 +spirit×0.55, T2 85 +spirit×0.55 +spirit×0.4 | spirit | no / no | Charges come from hits, not time (Charges page): outside the AE6 time rule. Stays unmodelled. |
| citadel_ability_chrono_time_wall | Paradox | unmodelled | T3 charges (AE6), only useful with AE5 | `AbilityCharges` (delta only): T0 —, T3 3<br>`AbilityCooldownBetweenCharge` (delta only): T0 —, T3 2<br>`FriendlyBulletDamageBonus` (flat): T0 30, T2 65 | none (weapon buff) | — | Stays unmodelled (AE5). |

#### batch6.ts (4)

| key | hero | status | not counted | props (per tier) | damage type | crit / falloff | still open |
|---|---|---|---|---|---|---|---|
| ability_artist_homingbrush | Violet | curated | second charge (AE6) | `AbilityCharges` (count): T0 2<br>`AbilityCooldownBetweenCharge` (seconds): T0 7<br>`Damage` (flat): T0 35 +spirit×0.7, T3 35 +spirit×0.7 +spirit×0.4<br>`MaxShots` (seconds): T0 3 | spirit splash | no / no | Draw spends a charge (card); assume no Draw. |
| citadel_ability_hornet_snipe | Vindicta | curated | second charge (AE6); low-health bonus (AE7/AE8) | `AbilityCharges` (count): T0 2<br>`AbilityCooldownBetweenCharge` (seconds): T0 2.5<br>`LowHealthEnemyDamageBonus` (flat): T0 90 +spirit×2.3, T2 170 +spirit×2.3<br>`LowHealthEnemyThresholdPct` (percent): T0 50<br>`TimeToFullCharge` (seconds): T0 1 | spirit | HeadshotBonus open / no (hitscan) | Bonus flat below 50% or growing with missing health (label "Max Bonus Damage"): Stage 1 R5, still open. Second shot needs a fresh 1 s scope (gap 2.5 s ≥ 1 s). |
| ability_guided_arrow | Grey Talon | curated | T3 execute below LowHealthEnemyThresholdPct (AE10) | `LowHealthEnemyThresholdPct` (delta only): T0 —, T3 22<br>`Damage` (flat): T0 230 +spirit×0.93744, T1 315 +spirit×0.93744 | pure (page) | no / no | Page: the execute is checked after the owl hits. A context gate on input health (before the hit) under-counts. |
| ability_stacking_damage | Haze | unmodelled | T3 weapon_damage_increase scale on the per-stack bonus (AE2) | `DamageBonusFixedPerStack` (flat): T0 0.2 +weapon_damage_increase×0, T3 0.31 +weapon_damage_increase×0 +weapon_damage_increase×0.00035 | bullet (flat weapon damage per stack) | — / falloff applies (page) | Stays unmodelled (AE5, AE9). Its coefficient 0.00035 is evidence for W1. |

#### auto fixes (new entries, Task 7) (5)

| key | hero | status | not counted | props (per tier) | damage type | crit / falloff | still open |
|---|---|---|---|---|---|---|---|
| citadel_ability_hook | Bebop | auto | Damage = 0 + 0.7 × light melee (AE2); reads 0 today | `Damage` (flat): T0 0 +melee×0.7 | melee (card type melee_damage) | no / no | T1 +20% weapon damage vs the victim (BulletAmp) starts after the hit (AE5). |
| ability_priest_flashbang | Venator | auto | impact Damage weapon scale (AE2); burn DPS | `Damage` (flat): T0 35 +weapon_damage_increase×1<br>`DPS` (per_second): T0 10 +power_increase×1.6 +weapon_damage×1<br>`BurnDuration` (seconds): T0 3.5, T2 4.5<br>`TickRate` (seconds): T0 0.2<br>`AbilityCharges` (delta only): T0 —, T3 1<br>`AbilityCooldownBetweenCharge` (delta only): T0 —, T3 3 | impact bullet (card); burn pure, dealt by the burning target to its allies (card) | not stated / not stated (auto row has falloff on) | Burn out for one target (card). DPS carries weapon_damage ×1 next to boon scaling. T3 AbilityCharges 1 makes charge items apply (page) with no extra use. |
| ability_ratking_standard_bearer | Rat King | auto | Damage 200 (T3 +150) weapon scale (AE2) | `Damage` (flat): T0 200 +weapon_damage_increase×1.2, T3 350 +weapon_damage_increase×1.2 | bullet (card type; page: weapon damage) | not stated / not stated (auto row has falloff on) | Slam hits enemies in line of sight only (page). W1/W2. |
| viscous_goo_grenade | Viscous | auto | bounce hits at 50%, 38%, 26% (AE7) | `Damage` (flat): T0 55 +spirit×0.7, T1 100 +spirit×0.7, T3 100 +spirit×0.7 +spirit×0.9<br>`MaxBounces` (unknown): T0 2, T3 3<br>`SecondHitDamagePercentage` (percent): T0 0.5<br>`ThirdHitDamagePercentage` (percent): T0 0.38<br>`FourthHitDamagePercentage` (percent): T0 0.26 | spirit | no / no | The "Percentage" props are fractions (0.5), the page multiplies by 100 (R10 unit). How many bounces hit one target (AP3: all). |
| ability_vampirebat_steallife | Mina | auto | MissingHealthDamagePercentage% of missing health (AE8/AE10) | `MissingHealthDamagePercentage` (percent): T0 6, T3 13<br>`Damage` (flat): T0 60 +spirit×1, T1 120 +spirit×1 | spirit (card) | no / no | amountPctOfHealth has no "missing" option; 0 at the default 100% target health. |

## 5. Data errors (R10)

1. **Scale-only `Multiply` upgrades are ingested as whole-value multiplies.** In `Data:AbilityData` a delta has `Multiply` either
   on the entry (Baba's Brew T3 ×1.3333, Ground Strike T3 ×2.2: the value multiplies) or **only on its Scale** (Puddle Punch T3
   `Damage` {Value −40, melee scale 0 Multiply}; Flawless Advance T3 {+30/+45/+65, spirit scale 1.15 Multiply}; Rend and
   Bashdown T3 {0, melee scale 0 Multiply}). `parseValue` sets `multiply` when any scale has it, so the dataset gets
   `op: 'multiply'` for all of them. The readings that match the cards and the wiki's own renderer are: entry-level `Multiply`
   multiplies the value; scale-only `Multiply` **adds** the value and multiplies the existing coefficient of that scale type.
   - Puddle Punch T3 then gives `Damage` = 20 + 20 − 40 = 0 with melee coef 0.6 × 0 = 0, and `DamageHeavyMelee` = 40 + 0.6 × heavy;
     the wiki's melee table says "on T3 becomes 40 base damage with ×0.6 Heavy Melee scaling". Today it is (20 + 20) × −40 = −1600
     with a melee coefficient of −24, which the engine clamps to 0 per row (so the number shown is right by accident) but which
     makes M40.1 fail (bound +∞ for Viscous) as soon as a row reads `Damage`.
   - Flawless Advance T3 becomes +65 Perfect Damage with ×1.15 spirit scaling (the card's "+65 Perfect Damage with improved Spirit
     scaling"), not ×65.
   - Rend and Bashdown: same result under both readings (base 0, melee coefficient 0).
   The fix touches `parseValue` and the engine's A6 (`applyUpgrades` would need per-scale multiply under `op: 'add'`), so it is not
   a one-line correction (R10): listed for the controller (Q7).
2. **Splatter** `SecondHitDamagePercentage` 0.5, `ThirdHitDamagePercentage` 0.38, `FourthHitDamagePercentage` 0.26 are fractions
   (the page multiplies them by 100), unit says `percent`. A `product` with `Damage` reads them correctly as fractions; a
   `multipliers.pct` would not.
3. **Units.** `BonusAbilityCharges` (Extra Charge, Rapid Recharge) is `seconds`, it is a count. `ExecuteThreshold` (Ira Domini,
   8) is `unknown`, it is a percent of max health. `Detonations` (Scrap Grenade), `MaxRats`, `RatsAttached` (Rat Swarm),
   `MaxBounces` (Splatter) are `unknown`, they are counts. `AttackSpeedMult` (Mini Turret, 100 → 125) is `unknown`, a percent of
   the base rate. `MaxShots` (Slam Fire) `seconds`, a count (Stage 1 list).
4. **Upgrade-charged abilities lack the `max_charges` scale** (six, section 3), so bonus charges never reach them although the item
   pages say they do after the upgrade.
5. **`charge_cooldown` is reduced by cooldown reduction** in the engine (A14), against the Charges page. Rapid Recharge's
   `CooldownBetweenChargeReduction` has no stat.
6. **Page vs data (not errors in our data):** Puddle Punch's "~60% more at T3" is 41% with today's melee values; the Paradox
   history (Jun 30) says Kinetic Carbine T3 raised both Min and Max, but the Sep 16 note reverts Min and the data matches Sep 16.

## 6. Open questions for the controller

**Q1. `weapon_damage_increase` formula.** Recommend **W1**, `base + coef × wd%` (percent points; items, investment and active
conditional weapon items; no boons, no flat). Evidence: Scaling page shape; Weapon Damage § Weapon Damage Scaling (bonus weapon
damage only); Rat King page (conditional weapon items apply); Fixation T3's 0.00035 is meaningful only under W1. No worked
number exists; if the gate wants certainty, leave the type under A16 (eight abilities stay out).

**Q2. `weapon_power` formula.** Recommend **P1**, `B × burst × (1 + coef/100)`, base 5 not added, flat weapon damage excluded,
`HeadshotBonus` as the shot's crit bonus. Evidence: Module:Abilities/card and the rendered 38.885 / …235; Paradox page on what
applies. Against: the Nov 26 and Sep 16 patch wording reads like `B × burst × coef/100`.

**Q3. `weapon_damage` (coef 1 next to boon scaling).** Recommend **D1** (category marker, no effect): Ira Domini `BonusDamage` =
base + boon scaling (A15), approximate with the A16 note, as an exception to M47's "never curate the flat base". Consecrating
Grenade's burn stays out for one target (card: it hits the burning target's allies).

**Q4. Melee scales.** Recommend `melee` = `base + coef × L`, `heavy_melee` = `base + coef × H` as section 2 defines `L` and `H`
(heavy % included). Settled; listed so the gate writes it into Task 4.

**Q5. Charges: the gap and cooldown reduction.** Recommend: `AbilityCooldownBetweenCharge` is not reduced by
`ability_cooldown_pct` (the charge_cooldown scale resolves to the base value; A14 narrowed), and Rapid Recharge's 30% gap cut is
left out for now (a later gap is a lower cast count, so it under-counts; the bound must still use the shortest gap it could
produce or 0). Alternative: a new stat `charge_cooldown_pct` (schema change; Rapid Recharge only).

**Q6. Charges: who gets bonus charges.** Recommend: charges at a tier = resolved `AbilityCharges` + `ability_charges` whenever
the resolved `AbilityCharges` ≥ 1, whether or not the prop carries a `max_charges` scale (fixes the six upgrade-charged
abilities), and 0 bonus when `AbilityCharges` is 0 (Charges page: no bonus charges on uncharged abilities). Exclude from AE6
the event-charged abilities: `AbilityCooldown` ≤ 0 or an `AbilityChargesConditionally` prop (Card Trick, Jar of Dead, Healing
Needles). Note: 13 `auto` abilities outside the worklist also carry time charges (Powder Keg, Bounce Pad, Bookwyrm, Call Bell,
Kinetic Pulse, Pillow Toss, Napalm, Flame Dash (T3), Frost Grenade, Charged Shot, Hex-Lined Snap Trap, Entangling Thorns,
Radiant Daggers) and their numbers change with AE6 (with N = 1 only through bonus-charge items); the regression pins should use
heroes without any charged ability (e.g. not Holliday, Paige, The Doorman, Dynamo, Rem, Infernus, Kelvin, Grey Talon, Venator,
Ivy, Celeste).

**Q7. R10 scale-only `Multiply`.** Recommend fixing in this stage (ingest: scale-only `Multiply` keeps `op: 'add'` and marks the
scale; engine A6: a scale with `multiply` multiplies the existing coefficient of the same type instead of appending). It unblocks
Puddle Punch T3 without a +∞ bound and fixes Flawless Advance T3. It is not one line, so it needs an owner (engine task, with
the ingest change) or stays listed and Puddle Punch's `Damage` row is left out at T3 by curation. There is no `maxTier` on rows,
so "left out at T3" means the row reads the bad value (clamped to 0) and the bound is +∞ for Viscous.

**Q8. Execute timing.** Guided Owl's page says the execute is checked after the owl hits; Ira Domini's says the execute triggers
when the stake's damage leaves the target below the threshold. The ruled pattern gates on the input target health before the
hit, which under-counts targets just above the threshold. Recommend keeping the ruled pattern (sound, simple) and stating the
under-count in M52. Separately, **Ira Domini's execute is not a kill**: it adds `ExecuteThreshold`% (8) of **max** health as
pure damage, i.e. `amountPctOfHealth: { percent: { prop: 'ExecuteThreshold' }, of: 'max' }`, gated by the same context
condition, not the 100%-of-current pattern.

**Q9. Missing-health hits (Rake).** `amountPctOfHealth.of` has `max` and `current` only. Rake deals
`MissingHealthDamagePercentage`% of missing health (card). Recommend adding `'missing'` (`maxHealth × (1 − currentHealthPct/100)`,
0 at the default 100%), or leaving Rake as it is (the part is 0 at default health anyway).

**Q10. Rows that need more than the new forms.** Screwjab Dagger's per-stack bonus depends on the cast index (k-th dagger adds
(k − 1) × `DamagePerStack`): none of `product`, `multipliers`, `healthScaling` expresses it; recommend leaving it out (noted).
Serrated Knives' stacks refresh one shared bleed; separate overlapping dots under-count; recommend accepting the under-count.
Slam Fire's percent-of-current-health part could be curated now (`amountPctOfHealth` current, `hits: MaxShots`, bullet) while
the faster firing waits for AE3; recommend doing so only if the gate also rules T3's "+7% if all shots hit" (once vs per shot).

**Q11. Still-open R5 items carried over** (not settled by any page read now): Rat Swarm rats per target (`RatsAttached` 2 exists
but is undefined), Boot Kick `BonusDamage` trigger, Assassinate bonus flat vs scaling, Borrowed Decree ghoul count (also for its
T3 % hit), Scrap Grenade whether the T3 big detonation is one of the `Detonations`, Close The Deal fall height (`MaxHeight` is a
ceiling). Recommend: Scrap Grenade counts `Detonations` × `DamagePerShrapnel` plus one `BigExplosionDamage` at T3 only if the
gate accepts the card text ("an additional final" detonation) as extra to the shrapnel bursts; otherwise `Detonations − 1`
shrapnel bursts plus the big one. Close The Deal: the fall at `MaxHeight` is an upper value; recommend counting it with a toggle
"full-height drop", default off, or not at all.

## 7. Self-check

`cd packages/ingest && pnpm exec tsx scripts/stage2-worklist.ts` (checks every prop named in the worklist exists on its ability,
as a base prop or an upgrade delta, in `data/dataset.json`):

```
self-check: 38 worklist rows, 134 prop references checked against data/dataset.json, 0 missing
```
