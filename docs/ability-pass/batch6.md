# Ability pass, batch 6: notes

Batch 6 covers Violet, Abrams, Haze, Vindicta, Grey Talon, Lash, Mina, Warden and Ivy (16 abilities). Most of them are
self weapon buffs, abilities that fire the weapon, or bullet procs. None of those can be expressed in Stage 1, because
ability `modifiers` must stay empty and ability-owned bullet procs aren't wired into the engine. Code is in
`packages/ingest/src/curation/abilities/batch6.ts` and tests are in
`packages/ingest/test/curation/abilities-batch6.test.ts`.

Assumption ids used: the proposed AP1–AP6 take A136–A141 in order (R11), so AP3 = A138, AP4 = A139, AP5 = A140 and
AP6 = A141. If Task 11 numbers them differently, rename these ids in batch6.ts.

**Outcome:** 8 curated (all partial or exact single rows) and 8 unmodelled. None are `no_damage`. No new mechanic is
needed.

## Curated

### Living Ink (`ability_artist_homingbrush`, Violet rev 245413)
- **Counted:** `splash`, an instant of `Damage` × `MaxShots`. Each of the 3 empowered bullets splashes spirit damage
  (the card says the bullets "splash"). The auto row counted one splash, and this replaces it.
- **Left out:**
  - The empowered bullets' own weapon damage (AE3), along with the open 1.2× vs 2.2× question, which is still
    unanswered but doesn't matter until AE3.
  - The T2 fire rate per stack and the −20% fire rate slow while empowered (AE5).
  - The second charge, and Draw (which spends a charge) (AE6, R8).
- **Assumption:** AP3 (A138), all three bullets hit the target.
- **Data oddity:** `MaxShots` is a count (3), but the dataset gives its unit as seconds. It has no duration scale, so
  it resolves to 3.

### Still Life (`ability_artist_tether`, Violet rev 245413)
- **Counted:**
  - `sketch`: a dot of `DPS` every `TickInterval` (0.15 s) for `AbilityChannelTime` (2.6 s, which has a duration
    scale). That is 17 ticks by A5.
  - `finish`: one `Damage` hit when the sketch completes.
- **Left out:**
  - The permanent sketch stats (pickups and self modifiers, AE5). Per AP6 (A141) this is 0 sketches.
  - T2's cut to the subject's damage, which is lane only (AE5).
- **Assumption:** AP4 (A139), the full channel completes. Still Life is a tether on one hero, not a ground area, so it
  has no `zone`.

### Shoulder Charge (`citadel_ability_bull_charge`, Abrams rev 244399)
- **Counted:** `damage`, the charge's spirit hit (`Damage`). This keeps the auto row's shape.
- **Left out:** T3's flat weapon damage per bullet after colliding with a hero, `WeaponDamageBonus` for
  `WeaponPowerIncreaseDuration` (AE5). The page says it applies to each pellet and not to melee.
- The profile is `approximate: true` because the buff part is missing.

### Guided Owl (`ability_guided_arrow`, Grey Talon rev 247463)
- **Counted:** `damage`, the explosion (`Damage`; T1 adds +85).
- **Left out:**
  - T3's execute below `LowHealthEnemyThresholdPct` (AE10). Per the page, the execute is pure damage and is checked
    after the hit.
  - Spirit power per kill (AE5), 0 stacks per AP6 (A141).

### Ground Strike (`citadel_ability_lash_down_strike`, Lash rev 244414)
- **Counted:** `stomp`, `StompDamage` only. This is the stomp as if cast from the ground.
- **Left out:** the per-meter dive bonus, for two reasons:
  - No fall height is given anywhere.
  - T3 disagrees between sources. The page note gives +0.03255 spirit per meter up to 25 m. The data multiplies both
    per-meter props by 2.2 and adds a 0.04 (primary) or 0.008137 (secondary) spirit scale.

  This follows the table's proposed resolution, "keep the stomp only". It isn't a new gate ruling, but it is
  consistent with R5.
- **Data oddity:** the T3 mismatch above, already listed in docs/ability-effects.md.

### Alchemical Flask (`ability_warden_crowd_control`, Warden rev 244432)
- **Counted:** `damage`, the flask hit (`Damage`; T2 adds +35).
- **Left out:** the target's weapon damage cut (`WeaponPowerDebuff`) and the T3 fire rate cut (`FireRateSlow`). Both
  are enemy-output debuffs and matter only in lane mode (AE5).
- I set `approximate: false` because the debuff doesn't change your own damage, so the counted number is complete for
  the build owner. Say if R2 should be read more strictly here.

### Last Stand (`ability_warden_riot_protocol`, Warden rev 244432)
- **Counted:** `pulses`, a dot of `PulseDPS` (a per-second figure, per the card label "DPS") dealt every
  `PulseInterval` (0.5 s) for `AbilityDuration` (6 s; T3 adds 4 s). That gives 12 pulses at T0 and 20 at T3, each
  worth DPS × 0.5.
- The 2 s cast delay happens before the pulses and is ignored, as the engine ignores cast time (A121).
- **Assumption:** AP5 (A140), the target stays in Warden's cone for the whole duration. The pulses come from Warden,
  so this is not a ground zone (R7).
- **Left out:** nothing that affects damage. The resists and lifesteal aren't damage.

### Air Drop (`citadel_ability_tengu_airlift`, Ivy rev 244439)
- **Counted:** `explosion`, one `ExplodeDamage` hit per cast (T3 adds 1.5 spirit scale).
- **Left out:** the outgoing damage bonus for Ivy after landing, `AirDropOutgoingDamagePercent` for `BuffDuration`
  (AE5).

## Unmodelled (R3, R4)

| key | name | waits for | why |
|---|---|---|---|
| ability_artist_rollingprojectile | Flow State | gate ruling (R5), AE5 | The page and card don't settle whether trail and flick hit the same target twice, or which of Min/Max damage applies. T3 is a self amp. |
| ability_stacking_damage | Fixation | AE5, AE9, AE2 | Per-stack flat weapon damage (a buff); the T1 spirit hit every N stacks; T3 weapon scale. |
| ability_bullet_flurry | Bullet Dance | AE3, AE5 | Fires the weapon; adds fire rate and flat bullet damage. |
| citadel_ability_hornet_leap | Flight | AE4 | A per-bullet spirit proc for a window after each cast (falls off, page). The engine has no ability-owned bullet procs. |
| citadel_ability_hornet_snipe | Assassinate | gate ruling, AE6, AE7/AE8, AE5 | The damage type isn't stated by the page or the card (escalation (a) is still open), so the shot isn't counted. This removes the old auto row, which counted it as spirit. |
| ability_power_jump | Rain of Arrows | AE5 | Buff only. Multishot hits one target once (page). |
| citadel_ability_lash | Grapple | AE5 | Buff only (T2). |
| ability_vampirebat_lovebites | Love Bites | AE4, AE9, AE5 | The per-bullet proc is always on, but ability-owned bullet procs aren't wired: the engine's proc rate, fight role and combo handling cover item owners only. The bite burst is a build-up with a per-target cooldown. T3 adds fire rate. |

## Proposed assumption text

- AP3 (A138), AP4 (A139), AP5 (A140) and AP6 (A141) are reused as written in docs/ability-effects.md. No new
  assumption is needed.

## Proposed mechanics text

- None. Every counted row uses an existing profile shape (instant with prop hits, dot with a tick interval).

## For the gate / Task 11

- **Assassinate:** rule on its damage type. If it's spirit (its only scale is spirit), it can return as a plain
  instant `Damage` (AP4, full scope), with the low-health bonus left out.
- **Love Bites, Flight:** the always-on per-bullet part of Love Bites needs only engine support for bullet procs owned
  by abilities (rate, fight role, combo), not a timed window. It could come before AE4.
- **Love Bites' weak-point note:** the page says the non-proc damage gets +50% on a weak-point hit. If it's curated
  later, that is `canCrit: true`, `critBonusPct: { const: 50 }` (rev 245411).
