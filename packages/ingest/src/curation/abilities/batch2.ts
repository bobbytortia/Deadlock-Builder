/**
 * Ability curation, batch 2: batch 2 as proposed in docs/ability-effects.md (the "batch" column).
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
 *   - Edit only this file and packages/ingest/test/curation/abilities-batch2.test.ts (plus docs/ability-pass/batch2.md).
 *     Test with the helpers in packages/ingest/test/curation/ability-helpers.ts.
 *
 * Batch 2 (Seven, Lady Geist, McGinnis, Sinclair, Vyper, Shiv). Notes per ability: docs/ability-pass/batch2.md.
 * Assumption ids (docs/assumptions.md, assigned at integration, Task 11): A5 (tick rounding), A138 (every hit lands, AP3),
 * A139 (full channel, AP4), A140 (target stays in, AP5), A143 (Mini Turret), A144 (low-end floor).
 */
import type { ValueRef } from '@dbm/schema';
import type { Curation } from '../types.ts';

const SEVEN = { page: 'Seven', url: 'https://deadlock.wiki/Seven', revid: 246824 };
const GEIST = { page: 'Lady_Geist', url: 'https://deadlock.wiki/Lady_Geist', revid: 245403 };
const MCGINNIS = { page: 'McGinnis', url: 'https://deadlock.wiki/McGinnis', revid: 244415 };
const SINCLAIR = { page: 'Sinclair', url: 'https://deadlock.wiki/Sinclair', revid: 246829 };
const VYPER = { page: 'Vyper', url: 'https://deadlock.wiki/Vyper', revid: 244464 };
const SHIV = { page: 'Shiv', url: 'https://deadlock.wiki/Shiv', revid: 244423 };

/** Fields every spirit-damage profile in this batch shares: no falloff, no crit, additive amps apply. */
const SPIRIT = {
  condition: null,
  minTier: 0,
  citation: 'spirit_power',
  damageType: 'spirit',
  falloff: false,
  canCrit: false,
  critBonusPct: null,
  additiveAmpsApply: true,
} as const;

const ONE: ValueRef = { const: 1 };

export const ABILITY_BATCH_2: Record<string, Curation> = {
  // Seven, Lightning Ball (slot 1). Page: damage lands every TickRate s, each tick that share of the per-second figure, so DPS
  // is per second (rev 246824). The ball is a slow area the target can walk out of: a ground zone (R7, M42).
  citadel_ability_lightning_ball: {
    source: SEVEN,
    damage: [
      {
        ...SPIRIT,
        kind: 'dot',
        id: 'ball',
        label: 'Lightning Ball',
        assumptions: ['A5'],
        approximate: true, // T1's second charge is not counted (AE6, R8)
        dps: { prop: 'DPS' },
        duration: { prop: 'MaxLifetime' },
        tickInterval: { prop: 'TickRate' },
        zone: true,
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Spirit DoT: DPS per second, dealt every TickRate s for MaxLifetime (T2 +1 s), as a ground area the target can leave (M42). ' +
      'Not counted: the T1 extra charge (AE6; one cast per cooldown, R8). The T2 slow is utility.',
  },

  // Seven, Power Surge (slot 3). The shock is a per-bullet proc that lasts AbilityDuration after each cast: a timed proc
  // window (AE4, Stage 3). Nothing else in it is expressible as a hit, so R3.
  ability_power_surge: {
    source: SEVEN,
    damage: [],
    modifiers: [],
    conditions: [],
    modelStatus: 'unmodelled',
    modelNotes:
      'Not counted: the per-shot shock (DamagePerChain, with falloff per the page) during AbilityDuration after each cast needs a ' +
      'timed proc window (AE4). The T3 spirit resist reduction needs ability modifiers (AE5). Bounce shocks (BonusPerChain) hit ' +
      'other targets only and stay out (A121).',
  },

  // Seven, Storm Cloud (slot 4). Channel (R6): DPS per second, every DamageInterval s (page, rev 246824). The cloud is centred
  // on Seven while he channels, so not a zone (R7); the target stays in it for the whole channel (A140) and the channel runs to
  // the end (A139).
  citadel_ability_storm_cloud: {
    source: SEVEN,
    damage: [
      {
        ...SPIRIT,
        kind: 'dot',
        id: 'cloud',
        label: 'Storm Cloud',
        // M49 + ASSUMPTION(A157): "Channel an expanding storm cloud" (card): no shooting while it runs.
        assumptions: ['A5', 'A139', 'A140', 'A157'],
        approximate: true, // the lightning strike is not counted
        dps: { prop: 'DPS' },
        duration: { prop: 'AbilityChannelTime' },
        tickInterval: { prop: 'DamageInterval' },
        channel: true,
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Channelled spirit DoT: DPS per second, dealt every DamageInterval s for AbilityChannelTime (T2 +7 s, T3 +65 DPS); the ' +
      'full channel with the target inside and in line of sight throughout (A139, A140). Not counted: LightningStrikeDamage. The ' +
      'data has LightningStrikes = 1 and LightningStrikeDelay 0.25 s, but nothing states when in the channel the strike falls ' +
      'or where (it has its own LightningStrikeRadius), so whether it hits the target is unknown (R5).',
  },

  // Lady Geist, Life Drain (slot 2). A tether, not a ground area (R7). The card says the target must be in sight and in range to
  // be drained (the page: the tether itself stays attached outside them); a drain for the whole duration is assumption A140.
  // LifeDrainPerSecond is per second (card), dealt every TickRate s.
  ability_life_drain: {
    source: GEIST,
    damage: [
      {
        ...SPIRIT,
        kind: 'dot',
        id: 'drain',
        label: 'Life Drain',
        assumptions: ['A5', 'A140'],
        approximate: true, // T3 charges are not counted on one target (S17)
        dps: { prop: 'LifeDrainPerSecond' },
        duration: { prop: 'AbilityDuration' },
        tickInterval: { prop: 'TickRate' },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Spirit DoT on the tethered target: LifeDrainPerSecond per second, every TickRate s, for AbilityDuration (T1 +13 DPS, ' +
      'T2 +2.5 s, T3 +0.45 spirit scaling). Assumed (A140): the target stays in sight and within range for the whole duration; ' +
      'the card drains only then, and the page says only that the tether stays attached. Not counted: T3 charges are not counted on one target because the page does not say tethers stack (one cast per cooldown, S17). Healing is out of scope.',
    chargesStack: false,
  },

  // Lady Geist, Malice (slot 3). Each shard is one spirit hit of HealthToDamage (card "Damage"); every shard lands on the one
  // target at close range (A138). T2 adds 4 shards and 25.2 damage per shard.
  ability_blood_shards: {
    source: GEIST,
    damage: [
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'shards',
        label: 'Blood shards',
        assumptions: ['A138'],
        approximate: true, // the per-stack damage amp is not counted
        amount: { prop: 'HealthToDamage' },
        hits: { prop: 'NumBloodShards' },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'NumBloodShards spirit hits of HealthToDamage each, all on the target (A138). Not counted: the Malice stacks, each raising ' +
      "Geist's damage on the target by VulnerabilityPerStack% up to MaxStacks for DebuffDuration (AE5). The health cost and slow " +
      'are out of scope.',
  },

  // McGinnis, Mini Turret (slot 1). Card: "Turret DPS", spirit damage per second until the turret expires. The page does not say
  // what TickRate is (shot interval or not), so the DoT is continuous, no tick rounding. Gate ruling (amends R7): a stationary
  // summon that damages targets in its range is an area the target can walk out of, so the row is a zone (M42): each use
  // counts dps x min(TurretLifetime, combat.groundStaySeconds).
  citadel_ability_shieldedsentry: {
    source: MCGINNIS,
    damage: [
      {
        ...SPIRIT,
        kind: 'dot',
        id: 'turret',
        label: 'Mini Turret',
        assumptions: ['A143'], // ASSUMPTION(A143): continuous fire within 20 m while the target stays in range (A134)
        approximate: true, // charges, the T3 fire rate and falloff past 20 m are not counted
        dps: { prop: 'TurretDPS' },
        duration: { prop: 'TurretLifetime' },
        tickInterval: null,
        zone: true,
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One turret per cooldown shoots the target at TurretDPS per second (continuous: the page does not say what TickRate is) ' +
      'for as long as the target stays in its range, at most TurretLifetime. By gate ruling a stationary summon is an area the ' +
      'target can leave (M42), so each use counts the ground-stay time (default 1.5 s), not the whole lifetime. Not counted: the T2 extra charges (AE6, R8); the T3 +25% turret fire rate (AttackSpeedMult, ' +
      'a percent on the DPS, AE7); the falloff from TurretAttackFalloffStart to TurretAttackFalloffEnd measured from the turret ' +
      '(the target is assumed within 20 m of it).',
  },

  // McGinnis, Heavy Barrage (slot 4). Rockets fall at GrenadesPerSecond per second, each DamagePerRocket. A pulse needs the
  // interval 1 / GrenadesPerSecond, or a hit count GrenadesPerSecond x AbilityDuration: both are products (AE7), and neither
  // the page nor the card states the interval. R3.
  citadel_ability_rocket_barrage: {
    source: MCGINNIS,
    damage: [],
    modifiers: [],
    conditions: [],
    modelStatus: 'unmodelled',
    modelNotes:
      'Not counted: the rockets (DamagePerRocket each, GrenadesPerSecond per second for AbilityDuration, on a ground area). The ' +
      'rocket interval or count is a product of two props, which needs AE7; the page states no interval. The data also has a ' +
      'fire-rate ramp at the start (IntervalRampUpStart, IntervalRampUpTime) that neither page nor card explains.',
  },

  // Sinclair, Vexing Bolt (slot 1). The bolt deals MinDamage at contact and grows to MaxDamage after MaxDamageTime of flight
  // (card). The flight time is a scenario choice the gate has not settled (the Flow State question), and a profile cannot be
  // switched off by a toggle, so only the floor (MinDamage, a bolt that hits at once) is counted (R5).
  ability_magician_magicbolt: {
    source: SINCLAIR,
    damage: [
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'bolt',
        label: 'Vexing Bolt (minimum)',
        assumptions: ['A144'], // ASSUMPTION(A144): the low end (no travel time)
        approximate: true, // the travel bonus and the assistant copy are not counted
        amount: { prop: 'MinDamage' },
        hits: ONE,
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One bolt at MinDamage (contact with no travel time). Not counted: the growth to MaxDamage over MaxDamageTime of flight ' +
      "(needs a ruling on flight time, R5), so T3's +126 MaxDamage adds nothing yet; the Spectral Assistant's copy at " +
      'CloneDamagePercentage% (AE7). The T1 fire-rate slow is lane only.',
  },

  // Vyper, Screwjab Dagger (slot 1). The auto row (one dagger of Damage) is kept. Later daggers on the same target add
  // DamagePerStack per stack: that needs several daggers per cycle (AE6) and stacks x per-stack (AE7).
  ability_viper_debuffdagger: {
    source: VYPER,
    damage: [
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'dagger',
        label: 'Dagger',
        assumptions: [],
        approximate: true, // stack damage, charges and the T2 shred are not counted
        amount: { prop: 'Damage' },
        hits: ONE,
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One dagger of Damage per cooldown. Not counted: the charges (AE6, R8); the extra DamagePerStack per stack that later ' +
      'daggers on the same target add, up to MaxStacks (AE6, AE7); the T2 bullet resist reduction (AE5).',
  },

  // Vyper, Lethal Venom (slot 2). The venom deals VenomMinDamage at VenomMinDamageHealthPercentage (100%) target health, rising
  // to VenomMaxDamage at VenomMaxDamageHealthPercentage (30%). The interpolation on target health is AE8, so only the
  // full-health figure is counted.
  ability_viper_venom: {
    source: VYPER,
    damage: [
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'venom',
        label: 'Lethal Venom (full-health target)',
        assumptions: ['A144'], // ASSUMPTION(A144): the low end (full-health target)
        approximate: true, // the missing-health growth and the T3 build-up are not counted
        amount: { prop: 'VenomMinDamage' },
        hits: ONE,
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One venom hit at VenomMinDamage, its value against a target at full health. Not counted: the growth with missing health ' +
      'up to VenomMaxDamage at VenomMaxDamageHealthPercentage% health (AE8), so T1 (+31.5 max damage) adds nothing yet; the T3 ' +
      'bullet build-up (BuildUpPerShot) that triggers more venom (AE8, AE9). T2 anti-heal is out of scope (its cooldown cut counts).',
  },

  // Vyper, Petrifying Bola (slot 4). The auto row (the explosion's Damage) is kept. Whether a direct hit's PetrifyDamage adds to
  // Damage or replaces it, and how the petrify damage block treats other damage, is an open gate question: not counted (R5).
  ability_viper_petrifybola: {
    source: VYPER,
    damage: [
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'explosion',
        label: 'Bola explosion',
        assumptions: [],
        approximate: true, // the direct-hit petrify damage is not counted
        amount: { prop: 'Damage' },
        hits: ONE,
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One explosion hit of Damage. Not counted: PetrifyDamage on a direct hit (T1 +49.5), pending a ruling on whether it adds ' +
      'to Damage or replaces it and on the petrify damage block (PetrifyDamageBreakThreshold) (R5).',
  },

  // Shiv, Serrated Knives (slot 1). Page: the bleed ticks once per second (BleedTickRate) for the listed per-stack DPS
  // (rev 244423). One knife per cooldown (R8) gives one stack. The auto row read ImpactDamage (0 + 0 x SP) and is dropped.
  citadel_ability_shiv_dagger: {
    source: SHIV,
    damage: [
      {
        ...SPIRIT,
        kind: 'dot',
        id: 'bleed',
        label: 'Bleed (one knife)',
        // Not a channel for M49: only the AbilityChannelTime prop (0.2 s) suggests one and the page is silent (review).
        assumptions: ['A5'],
        approximate: true, // extra stacks from charges and the rage part are not counted
        dps: { prop: 'BleedDPSPerStack' },
        duration: { prop: 'BleedDuration' },
        tickInterval: { prop: 'BleedTickRate' },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One knife per cooldown gives one bleed stack: BleedDPSPerStack per second, ticking every BleedTickRate s for ' +
      'BleedDuration (T1 +2 s, T3 +12 DPS and more scaling). Not counted: more stacks from the other charges (AE6, R8); ' +
      'FullRageCurrentHealthDamagePct, as neither page nor card says when it applies (R5). ImpactDamage is 0 and is not a row.',
  },
};
