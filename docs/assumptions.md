# Assumptions

Places where the wiki is unclear, silent or contradicts itself. Each one:
- is marked `// ASSUMPTION(A<n>):` in code,
- is listed in the `assumptions` of every affected effect or result,
- makes the UI show an **approximate** badge on the numbers it touches.

When the wiki clarifies one, move it into [mechanics.md](mechanics.md) with a citation and delete it here.

| Id | Assumption | Why | Affects |
|---|---|---|---|
| A1 | Multiple weapon damage % sources (items plus investment) **add together** before multiplying base bullet damage. | Weapon Damage shows one "DMG Multiplier" but doesn't say how sources combine. Spirit power % sources multiply, so this could go either way. | All weapon damage |
| A2 | Toxic Bullets bleed is a % of **max** health per second. | The item description says "Max Health"; the Spirit Power page says "based on current health". The item text is newer. | Toxic Bullets |
| A3 | Falloff is linear; raw `FalloffBias` (0.5) is ignored. | The Falloff Range page says linear; the bias is unexplained. | Weapon damage at range, build-up |
| A4 | Investment uses each owned item's **full listed cost**, not the discounted price paid after a component was consumed. Consumed components no longer count. | Items § Investment says "total value of items owned". "Value" is taken to mean the item's listed cost. | Investment bonuses |
| A5 | DoT ticks: `floor(duration / tickInterval)` ticks, the first at `t = tickInterval`, each dealing `dps × tickInterval`. | No wiki page describes tick timing. | Every `dot` / `percent_health` profile |
| A6 | Ability upgrade deltas: numbers **add**; `{Value, Scale}` entries add `Value` to the base and **append** their scales; `Multiply: true` multiplies the value (and its scaling). | The wiki shows upgrades as "+X"; the multiply semantics are inferred from the raw data (Baba Hexing Brew T3 ×1.3333). | All upgraded abilities |
| A7 | Raw item keys `TechPower`, `SpiritPower` and `SpiritPowerInnate` all mean flat spirit power. | Different key names appear across items; no page tells them apart. data-qa compares values against item tooltips. | Spirit power total |
| A8 | Hero `SpiritScaling` values are added **per 1 point** of spirit power to the named base stat. When a hero has **both** `roundsPerSecond` and `fireRatePct` (Warden: 0.008 rps and 0.21% per SP, i.e. 0.21% × 3.8095 ≈ 0.008), they're the same effect written twice: apply only `roundsPerSecond`. | The format is inferred from the data, and it reproduces Deadbot's spirit-scaling oracle for every hero once the Warden duplicate is applied once. Haze `ClipSize: 0.5` still needs a check against `Module:StatScaling` when the network allows. | Heroes with spirit-scaling base stats |
| A9 | Headshot rate is blended as an expected value: `(1 − h) × body + h × crit`. | A modelling choice for a single DPS number; the wiki gives per-hit values only. | Weapon DPS with headshot rate > 0 |
| A10 | Fire rate % multiplies `roundsPerSecond`; clip size % multiplies `clipSize` and rounds down. | Not stated on the wiki. | Weapon DPS and sustained DPS |
| A11 | Proc damage per second = `min(hitsPerSecond × procChance, 1 / cooldown) × amount`. | Expected-value model; the wiki doesn't say. | `on_hit_proc` profiles |
| A12 | Target crit reduction enters M7 as `critResist = −critReductionPct`, so a positive reduction lowers crits. | The formula on Weapon Damage uses "(1 + Crit Resist)" without a sign convention. | Headshot damage against targets with crit reduction |
| A13 | An ability's sustained DPS = damage per cast ÷ cooldown. Cast time, travel time and channel time are ignored. | Modelling choice. | Ability `sustainedPerSecond` |
| A14 | Scale types `duration`, `range` and `radius` multiply the value by `(1 + stat%/100)` using `ability_duration_pct` / `ability_range_pct`. `cooldown` and `charge_cooldown` multiply by `(1 − ability_cooldown_pct/100)`. `max_charges` adds `ability_charges`. The scale's `coef` multiplies the stat's effect (it is 1 in practice). | The data tags which values these stats affect, but no wiki page gives the formula. | Durations (DoT totals), cooldowns (sustained DPS), charges |
| A15 | Scale type `power_increase` (boon scaling) adds `coef × boons`. | Scaling page: "Boon scaling properties increase based on the player's boon level"; the formula isn't stated. | Abilities with boon scaling |
| A16 | Scale types `weapon_damage`, `weapon_damage_increase`, `weapon_power`, `melee`, `heavy_melee`, `healing`, `damage` and `parry_cd` are **not applied** yet. The base value is used, and the result is `approximate` with a note naming the unapplied type. | Weapon Damage § Weapon Damage Scaling says these use "Bonus Weapon Damage" but doesn't define it as a number. Better to under-report than invent. | Weapon- or melee-scaling abilities |
| A17 | Melee damage = base × `(1 + 0.5 × weaponDmgPct/100)` × `(1 + meleeDmgPct/100)`. The melee % stat multiplies separately. | M5 gives the 50% weapon damage rule; how melee % items combine with it isn't stated. | Melee sources |
| A18 | Community build stages buy items in the author's order as souls come in, and stop at the first item that isn't affordable yet. Affordability is checked before any sell refund. | Builds list items, not purchase times. | Community build stages (timing only, never the per-hit numbers) |
| A19 | Build sections whose names match `/option\|situational\|alternative\|\balt\b\|swap\|counter\|if /i` are optional and skipped unless the user includes them. | Authors use these sections for alternatives, not purchases. | Community build stages |
| A20 | When all 12 slots are full, the lowest-tier owned item (earliest bought on a tie) is sold for `floor(cost / 2)`. | Not yet confirmed on the wiki's Items page. | Community build stages |
| A21 | In the community API's ability order, `currency_type` 2 is an unlock and 1 is an ability-point spend (`delta` = −tier cost). | Undocumented; inferred from real builds (e.g. build 256053). | Community build stages |
| A22 | Damage amps still follow the pre-2026-11-26 model in M9 (one additive pool, multiplicative and instance amps multiply). | The wiki reworked amps on 2026-11-26 (outgoing / incoming / instance categories; outgoing amps stack diminishingly) but has not published the new formula. | Any number where two or more amps or reductions combine |
