# Ability pass, batch 1 notes (The Doorman, Dynamo, Mo & Krill)

Curations: `packages/ingest/src/curation/abilities/batch1.ts`. Tests: `packages/ingest/test/curation/abilities-batch1.test.ts`.
All five abilities are curated in full. None needs an engine addition, so no profile is `approximate` and nothing is listed as
"Not counted". Every row is spirit damage with no falloff and no crit, and additive amps apply. The A numbers for AP2, AP4 and AP5
are assigned at integration (R11), so they appear in code comments only, not in `assumptions`. The dot rows carry A5 (tick
rounding).

## Luggage Cart (`ability_doorman_luggage_cart`, The_Doorman rev 244438)

- **Counted:** one cart hit of `CartDamage` per cast (`cart`, instant, 1 hit). The card says the cart damages and drags enemies.
  `AbilityUnitTargetLimit` is 1, and neither the page nor the card mentions repeated hits while dragging.
  From T2, `wall_impact`: one hit of `WallImpactDamage` (base 0; T2 adds 90 and a 0.6 spirit scale), `minTier: 2`, behind the
  toggle `ability.ability_doorman_luggage_cart.wall_impact`, off by default.
- **Left out:** the T3 wall stun and the drag. Neither is damage.
- **Assumptions:** AP2. The wall slam depends on the target's position, so it is off by default. Also: one cart hit per cast (the
  wording in the classification row).
- **Data oddity:** `WallImpactDamage` exists at base as 0 with a 0 spirit coefficient. The T2 delta supplies both the value and
  the scale.

## Hotel Guest (`ability_doorman_hotel`, The_Doorman rev 244438)

- **Counted:** `damage`, one hit of `Damage` per cast. `late_checkout` adds one hit of `LateCheckoutDamage` behind the toggle
  `ability.ability_doorman_hotel.late_checkout`, off by default. The card calls the late checkout damage "additional", so it is
  added to `Damage`, not counted instead of it. T2's +150 on both props is picked up automatically through the deltas.
- **Left out:** the channel freeze, the time slow on return, the T2 stun and the T3 unstoppable and cooldown. None is damage.
- **Assumptions:** AP2. Late checkout needs the enemy to fail, so it is off by default.
- **Mechanics:** none new.

## Singularity (`citadel_ability_self_vacuum`, Dynamo rev 244406)

- **Counted:** `channel` is a dot of `DPS` over `AbilityChannelTime` with `tickInterval` `TickRate` (0.25 s). The page says the
  damage lands in `TickRate` steps, so `DPS` is per second. From T3, `max_health` is a `percent_health` row (`of: 'max'`)
  of `DPSPercentHealth` % per second over the same channel and ticks, `minTier: 3`. The page's per-tick figure is
  `DPSPercentHealth × TickRate` = 6 × 0.25 = 1.5 % of max health, which matches the per-second reading. The T2 +0.75 s channel
  lengthens both rows.
- **Not a zone (R7):** the singularity is in Dynamo's hands and keeps pulling, so the target can't walk out.
- **Assumptions:** AP4 (the full channel, as R6) and AP5 (the target stays in for the whole channel; the page says the pull is
  continuous).
- **Data oddity:** `DPSPercentHealth` exists only as the T3 delta. There is no base prop, which is fine with `minTier: 3`.

## Burrow (`ability_burrow`, Mo_&_Krill rev 245412)

- **Counted:** `spin` is a dot of `DPS` over `SpinDuration` (1.5 s), with `tickInterval` `TickRate` (0.1 s). T1's +45 DPS
  comes in through the delta.
- **Left out:** the burrow's speed, resists, slow and knock-up. None is damage. `AbilityChannelTime` is the time spent
  underground and is not damage time, so it is not used.
- **Not a zone (R7):** the spin is centred on Mo & Krill and moves with them.
- **Assumptions:** AP5 (the target stays in the spin for all of `SpinDuration`). `DPS` is read as per second from its card
  label "Damage Per Second". The section on the page does not give the unit.

## Combo (`ability_ult_combo`, Mo_&_Krill rev 245412)

- **Counted:** `channel` is a dot of `DPS` over `AbilityChannelTime`, continuous (`tickInterval: null`, because there is no tick
  prop). T3 adds 0.7 s, 35 DPS and a 0.36 spirit scale, all through the deltas.
- **Left out:** `BonusHealthOnKill` (permanent max health on a kill, not damage), the T1 lifesteal and the T2 bullet resist.
- **Not a zone:** the target is held by Mo & Krill.
- **Assumptions:** AP4 (the full channel; the target is stunned and held for all of it).
- **Data oddity:** `BonusHealthOnKill` scales with `power_increase` (coefficient 2). It isn't used here.
