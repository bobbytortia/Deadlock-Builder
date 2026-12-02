/**
 * Ability curation, batch 6: batch 6 as proposed in docs/ability-effects.md (the "batch" column).
 *
 * Rules (docs/plans/2026-12-02-ability-pass.md, gate rulings R1-R12 in docs/ability-effects.md):
 *   - One entry per ability key (the ability's `key` in data/dataset.json). A key defined by two batches fails at import.
 *   - `source: { page, url, revid }` is required: the page and revid listed for that key in data/ability-pages.json.
 *   - Every number is a ValueRef to a prop on that ability (base props or an upgrade delta), or a literal the page states
 *     (cited in a comment with the revid). Upgrade-added effects set `minTier` (1-3); ground areas set `zone: true` (R7,
 *     dot and pulse profiles or toggle conditions only); partial curations set `approximate: true` and name the parts
 *     left out in `modelNotes` ("Not counted: ... (AEn)", R2).
 *   - Not expressible at all (R3) or buff-only (R4): `modelStatus: 'unmodelled'`, no damage rows, no modifiers,
 *     `modelNotes` naming the AE it waits for. `modelStatus: 'no_damage'` only when nothing is damage-relevant.
 *   - A curation replaces the ability's automatic rows entirely: re-add any auto row you mean to keep.
 *   - Edit only this file and packages/ingest/test/curation/abilities-batch6.test.ts (plus docs/ability-pass/batch6.md).
 *     Test with the helpers in packages/ingest/test/curation/ability-helpers.ts.
 *
 * Batch 6 is mostly self weapon buffs (AE5), weapon-fire abilities (AE3) and bullet procs (ability-owned procs, AE4, AE9). Ability `modifiers`
 * stay empty in Stage 1 (the optimiser bound needs it), so those parts are named in `modelNotes` and not counted.
 *
 * Assumption ids: the proposed shared assumptions take A136-A141 in order (R11): AP3 = A138 (every hit of a multi-hit
 * lands), AP4 = A139 (full channel or charge), AP5 = A140 (target stays in an area the ability keeps on it), AP6 = A141 (kill/pickup stacks 0).
 * No values were changed; notes in docs/ability-pass/batch6.md.
 *
 * Stage 2 (docs/plans/2026-12-03-ability-pass-stage2.md, Task 7; notes in docs/ability-pass/stage2-batch67.md): charges
 * are counted by the engine (M53) for Living Ink and Assassinate; Guided Owl gains its T3 execute (M52, S9), the one
 * condition in this batch.
 */
import type { DamageProfile } from '@dbm/schema';
import type { Curation } from '../types.ts';

const src = (page: string, revid: number): Curation['source'] => ({ page, url: `https://deadlock.wiki/${page}`, revid });

/** Common fields of a spirit-damage ability profile (no falloff, no crit, additive amps apply). */
const spirit = {
  condition: null,
  minTier: 0,
  citation: 'spirit_power',
  damageType: 'spirit',
  falloff: false,
  canCrit: false,
  critBonusPct: null,
  additiveAmpsApply: true,
} as const;

const unmodelled = (source: Curation['source'], modelNotes: string): Curation => ({
  source,
  damage: [],
  modifiers: [],
  conditions: [],
  modelNotes,
  modelStatus: 'unmodelled',
});

const VIOLET = src('Violet', 245413);
const ABRAMS = src('Abrams', 244399);
const HAZE = src('Haze', 244409);
const VINDICTA = src('Vindicta', 244428);
const GREY_TALON = src('Grey_Talon', 247463);
const LASH = src('Lash', 244414);
const MINA = src('Mina', 245411);
const WARDEN = src('Warden', 244432);
const IVY = src('Ivy', 244439);

// ── Violet ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Living Ink: the spirit splash of each empowered bullet. The bullets' own weapon damage needs AE3. */
const livingInkSplash: DamageProfile = {
  ...spirit,
  kind: 'instant',
  id: 'splash',
  label: 'Empowered bullet splash',
  // ASSUMPTION(A138): all MaxShots (3) empowered bullets hit the target and each splashes `Damage` on it.
  // ASSUMPTION(A164): every charge is spent on Empower (Draw unused); A166: each charge's Empower counts on the target (S24)
  assumptions: ['A138', 'A164', 'A166'],
  approximate: true,
  amount: { prop: 'Damage' },
  hits: { prop: 'MaxShots' }, // a count (3), though the dataset labels its unit seconds; it has no duration scale
};

/** Still Life: the channel DoT, then the completion hit. */
const stillLifeChannel: DamageProfile = {
  ...spirit,
  kind: 'dot',
  id: 'sketch',
  label: 'Sketch (channel)',
  // R6 + ASSUMPTION(A139): the full channel; DPS lands every TickInterval for AbilityChannelTime. A tether on one
  // hero, not a ground area (R7), so no zone. M49 + ASSUMPTION(A157): a channel (the page: "Violet can still use items
  // while channeling"): no shooting while it runs.
  assumptions: ['A139', 'A157'],
  approximate: true,
  dps: { prop: 'DPS' },
  duration: { prop: 'AbilityChannelTime' },
  tickInterval: { prop: 'TickInterval' },
  channel: true,
};
const stillLifeFinish: DamageProfile = {
  ...spirit,
  kind: 'instant',
  id: 'finish',
  label: 'Completed sketch',
  // ASSUMPTION(A139): the sketch completes, so the extra hit lands once per cast
  assumptions: ['A139'],
  approximate: true,
  amount: { prop: 'Damage' },
  hits: { const: 1 },
};

/** Assassinate: the scoped shot. Spirit damage (Damage's card type is tech_damage); the page: hitscan, no falloff. */
const assassinateShot: DamageProfile = {
  ...spirit,
  kind: 'instant',
  id: 'shot',
  label: 'Assassinate shot',
  // ASSUMPTION(A139): fully scoped, so the full Damage (the page: 50% to 100% over the first second scoped)
  assumptions: ['A139'],
  approximate: true,
  amount: { prop: 'Damage' },
  hits: { const: 1 },
};

/** Guided Owl T3: the execute (M52 pattern, gate ruling S9), gated on the build's target health. */
const GUIDED_OWL_EXECUTE = 'ability.ability_guided_arrow.execute';
const guidedOwlExecute: DamageProfile = {
  ...spirit,
  kind: 'instant',
  id: 'execute',
  label: 'T3 execute',
  condition: GUIDED_OWL_EXECUTE,
  minTier: 3,
  // The page: T3 kills targets left below the threshold after the hit, as pure damage. Gated on the input target health
  // before the hit (S9), so it under-counts; marked approximate for that.
  assumptions: [],
  approximate: true,
  damageType: 'pure',
  ignoresResist: true,
  ignoresAmps: true,
  amount: { const: 0 }, // not read: amountPctOfHealth replaces it (M52)
  hits: { const: 1 },
  amountPctOfHealth: { percent: { const: 100 }, of: 'current' },
};

// ── Abrams, Grey Talon, Lash, Warden, Ivy: one spirit hit each ──────────────────────────────────────────────────────

const oneHit = (id: string, label: string, prop: string, approximate: boolean, assumptions: string[] = []): DamageProfile => ({
  ...spirit,
  kind: 'instant',
  id,
  label,
  assumptions,
  approximate,
  amount: { prop },
  hits: { const: 1 },
});

/** Last Stand: per-second `PulseDPS` dealt every `PulseInterval` for `AbilityDuration` (after the 2 s cast delay). */
const lastStandPulses: DamageProfile = {
  ...spirit,
  kind: 'dot',
  id: 'pulses',
  label: 'Pulses',
  // ASSUMPTION(A140): the target stays in the cone in front of Warden (ConeAngle) for the whole duration. The pulses
  // come from Warden and move with him, not a ground area (R7), so no zone.
  // M49 + ASSUMPTION(A157): the page's "channeling" is the AbilityCastDelay (2 s) casting period after the key press; no
  // shooting during it. Nothing says Warden cannot shoot while the pulses run, so they are not locked.
  assumptions: ['A140', 'A157'],
  approximate: true,
  dps: { prop: 'PulseDPS' },
  duration: { prop: 'AbilityDuration' },
  tickInterval: { prop: 'PulseInterval' },
  channel: { duration: { prop: 'AbilityCastDelay' } },
};

export const ABILITY_BATCH_6: Record<string, Curation> = {
  ability_artist_homingbrush: {
    source: VIOLET,
    damage: [livingInkSplash],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the spirit splash of each of the MaxShots (3) empowered bullets, Damage per bullet, all landing on the target; ' +
      'one Empower per charge (AbilityCharges 2, at least AbilityCooldownBetweenCharge 7 s apart, M53), every charge spent on ' +
      'Empower. Not counted: the empowered bullets\' own weapon damage (BulletDamageMultiplier, the page\'s 1.2x on top of ' +
      'weapon damage; whether that is 1.2x or 2.2x is an open gate question) (AE3); the T2 fire rate per stack ' +
      '(BonusFireRatePerStack, MaxStacks, StackDuration) and the -20% FireRateSlow while empowered (AE5); Draw, which also ' +
      'spends a charge (page) and is assumed unused.',
  },
  ability_artist_rollingprojectile: unmodelled(
    VIOLET,
    'Not counted: the trail and flick damage (MinDamage to MaxDamage over MaxDamageTime of travel). Neither the page nor the ' +
      'card says whether a target crossed by the trail and then caught by the flick takes one hit or two, or which figure ' +
      'applies, so nothing is counted until the gate rules (R5). Also not counted: the T3 self damage amp while sliding ' +
      '(OutgoingDamagePercent over DamageAmpBuildDuration, for DamageAmpDuration) (AE5).',
  ),
  ability_artist_tether: {
    source: VIOLET,
    damage: [stillLifeChannel, stillLifeFinish],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the channel DoT (DPS, a tick every TickInterval for AbilityChannelTime) and, when the sketch completes, ' +
      'the extra Damage hit; the full channel is assumed. Not counted: the permanent sketch stats (they need pickups and ' +
      'self modifiers; 0 sketches assumed, A141) (AE5). T2\'s -35% damage dealt by the subject is lane only (AE5).',
  },
  citadel_ability_bull_charge: {
    source: ABRAMS,
    damage: [oneHit('damage', 'Charge hit', 'Damage', true)],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the charge\'s spirit hit (Damage). Not counted: the T3 on-hero-collide buff, +WeaponDamageBonus flat ' +
      'weapon damage per bullet (every pellet, not melee, per the page) for WeaponPowerIncreaseDuration (AE5).',
  },
  ability_stacking_damage: unmodelled(
    HAZE,
    'Not counted: the stacking weapon buff, +DamageBonusFixedPerStack flat weapon damage per stack on the fixated target ' +
      '(bullets only, with falloff), up to MaxStacks, stacks lasting AbilityDuration (AE5, with the per-bullet stack ramp ' +
      'AE9); the T1 spirit hit (ProcDamage) every ProcDamageStackCount stacks, without falloff (AE9). The T3 ' +
      'weapon_damage_increase scale on the per-stack bonus (AE2) now resolves (M54) and shows in the props, but the bonus it ' +
      'scales is still not counted (S12).',
  ),
  ability_bullet_flurry: unmodelled(
    HAZE,
    'Not counted: Bullet Dance fires Haze\'s weapon for AbilityDuration with perfect accuracy (AE3), with +BonusFireRate ' +
      'fire rate and +WeaponDamageBonus flat bullet damage while it lasts (AE5); it procs on-hit items (page).',
  ),
  citadel_ability_hornet_leap: unmodelled(
    VINDICTA,
    'Not counted: while flying (AbilityDuration), each bullet adds MagicDamagePerBullet spirit damage, which falls off like ' +
      'weapon damage (page). A bullet proc limited to a window after each cast needs AE4; the engine has no ability-owned ' +
      'bullet procs today.',
  ),
  citadel_ability_hornet_snipe: {
    source: VINDICTA,
    damage: [assassinateShot],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the scoped shot, one spirit hit of Damage (its card type is spirit damage; hitscan, no falloff, page), at ' +
      'full charge (the page: 50% to 100% over the first TimeToFullCharge of scoping), once per charge: AbilityCharges (2) ' +
      'shots at least AbilityCooldownBetweenCharge (2.5 s) apart (M53). Each shot is counted at full charge: Vindicta stays ' +
      'scoped after a shot (page), and the 2.5 s gap is longer than the 1 s to full charge even if the charge restarts. ' +
      'Not counted: LowHealthEnemyDamageBonus below LowHealthEnemyThresholdPct (flat or scaling with missing health is ' +
      'open; left out by gate ruling S12) (AE7/AE8); HeadshotBonus (whether it is a crit % for this shot is open); the ' +
      'weapon damage per kill stacks, 0 stacks assumed (AE5, A141).',
  },
  ability_power_jump: unmodelled(
    GREY_TALON,
    'Buff only. Not counted: while airborne (AbilityDuration), +WeaponDamageBonus flat weapon damage per bullet (AE5). ' +
      'The multishot adds nothing against one target (the page: a target is hit once per multishot).',
  ),
  ability_guided_arrow: {
    source: GREY_TALON,
    // M49 + ASSUMPTION(A157): no shooting during the AbilityCastDelay cast time (1.5 s, card) before the owl launches; the
    // owl's flight, also channelled (page), is the player's choice of length and is not locked.
    damage: [{ ...oneHit('damage', 'Owl explosion', 'Damage', true, ['A157']), channel: { duration: { prop: 'AbilityCastDelay' } } } as DamageProfile, guidedOwlExecute],
    modifiers: [],
    conditions: [
      {
        kind: 'context',
        id: GUIDED_OWL_EXECUTE,
        label: 'Target at or below the Guided Owl execute threshold',
        source: 'targetHealthPct',
        op: 'lte',
        threshold: { prop: 'LowHealthEnemyThresholdPct' }, // T3 delta only: 22
      },
    ],
    modelNotes:
      'Counted: the owl\'s spirit explosion (Damage; T1 +85); the T3 execute (M52, gate ruling S9): pure damage equal to the ' +
      'target\'s current health, once per cast, when the target health set in the build is at or below ' +
      'LowHealthEnemyThresholdPct (22%; off at the default 100%). The page checks the threshold after the owl\'s spirit ' +
      'damage lands; the build\'s target health is read before it, so a target the explosion itself pushes under 22% is not ' +
      'executed here (an under-count). Not counted: the permanent spirit power per kill (BonusTechPowerPerKill), 0 stacks ' +
      'assumed (AE5, A141).',
  },
  citadel_ability_lash_down_strike: {
    source: LASH,
    damage: [oneHit('stomp', 'Stomp', 'StompDamage', true, ['A144'])], // ASSUMPTION(A144): no dive height (the low end)
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the stomp (StompDamage), as from the ground. Not counted: the dive bonus per meter fallen ' +
      '(StompDamagePerMeterPrimary up to StompDamagePrimaryRange, StompDamagePerMeterSecondary beyond): no fall height is ' +
      'given and the T3 page note (+0.03255 spirit per meter) disagrees with the T3 data (x2.2 and an added 0.04 scale).',
  },
  citadel_ability_lash: unmodelled(
    LASH,
    'Buff only. Not counted: the T2 buff after a grapple, +WeaponDamageBonus flat weapon damage for ' +
      'WeaponDamageBonusDuration (AE5).',
  ),
  ability_vampirebat_lovebites: unmodelled(
    MINA,
    'Not counted: the always-on per-bullet spirit damage (MagicDamagePerBullet; +50% on weak-point hits, page), because ' +
      'bullet procs owned by an ability do not exist in the engine yet; the bite burst (BonusDamage) from weapon build-up (BuildUpPerShot, reduced by ' +
      'falloff) limited by PerTargetCooldown (AE9); the T3 fire rate after a bite, +BonusFireRate for BuffDuration (AE5).',
  ),
  ability_warden_crowd_control: {
    source: WARDEN,
    damage: [oneHit('damage', 'Flask hit', 'Damage', true)],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the flask\'s spirit hit (Damage; T2 +35). Not counted: the cut to the target\'s weapon damage ' +
      '(WeaponPowerDebuff) and T3 fire rate (FireRateSlow), which only change the enemy\'s output (lane mode) (AE5).',
  },
  ability_warden_riot_protocol: {
    source: WARDEN,
    damage: [lastStandPulses],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the pulses, PulseDPS per second dealt every PulseInterval for AbilityDuration after the cast delay, with ' +
      'the target in the cone in front of Warden throughout. Nothing else damage-relevant (resists and lifesteal only).',
  },
  citadel_ability_tengu_airlift: {
    source: IVY,
    damage: [oneHit('explosion', 'Drop explosion', 'ExplodeDamage', true)],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the drop explosion (ExplodeDamage; T3 adds 1.5 spirit scaling). Not counted: the outgoing damage bonus for ' +
      'Ivy after flying ends, +AirDropOutgoingDamagePercent for BuffDuration (AE5).',
  },
};
