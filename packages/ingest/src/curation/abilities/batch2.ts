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
        assumptions: ['A5', 'A166'], // ASSUMPTION(A166): each charge's ball counts on the target (S24)
        approximate: false, // nothing is left out: the T1 second charge is cast by the engine (M53)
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
      'Charges (M53): T1 makes it 2 charges, AbilityCooldownBetweenCharge apart; each ball is its own zone cast. ' +
      'The T2 slow is utility.',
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
  // Stage 2 (gate ruling S13): T3's "+25% Turret Fire Rate" (card) raises AttackSpeedMult from 100 to 125, so the DPS is
  // TurretDPS x AttackSpeedMult / 100: a product with const 0.01, exactly TurretDPS at T0-T2.
  // ASSUMPTION(A161): the turret's DPS rises in proportion to its fire rate.
  citadel_ability_shieldedsentry: {
    source: MCGINNIS,
    damage: [
      {
        ...SPIRIT,
        kind: 'dot',
        id: 'turret',
        label: 'Mini Turret',
        // ASSUMPTION(A143): continuous fire within 20 m while the target stays in range (A134); A161: DPS proportional to fire
        // rate (S13); A166: each charge's turret counts on the target (S24)
        assumptions: ['A143', 'A161', 'A166'],
        approximate: true, // falloff past 20 m is not counted; DPS proportional to fire rate is assumed
        dps: { product: [{ prop: 'TurretDPS' }, { prop: 'AttackSpeedMult' }, { const: 0.01 }] },
        duration: { prop: 'TurretLifetime' },
        tickInterval: null,
        zone: true,
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Each turret shoots the target at TurretDPS x AttackSpeedMult / 100 per second (AttackSpeedMult is 100 until T3 adds the ' +
      '+25% fire rate; the DPS is assumed to rise in proportion to the fire rate) (continuous: the page does not say what ' +
      'TickRate is) for as long as the target stays in its range, at most TurretLifetime. By gate ruling a stationary summon is ' +
      'an area the target can leave (M42), so each use counts the ground-stay time (default 1.5 s), not the whole lifetime. ' +
      'Charges (M53): T2 makes it 3 charges, AbilityCooldownBetweenCharge apart, each turret its own zone cast. ' +
      'Not counted: the falloff from TurretAttackFalloffStart to TurretAttackFalloffEnd measured from the turret ' +
      '(the target is assumed within 20 m of it).',
  },

  // McGinnis, Heavy Barrage (slot 4). Rockets fall at GrenadesPerSecond per second, each DamagePerRocket (card labels "Rockets
  // per second", "Damage Per Rocket"), for AbilityDuration, homing on a targeted location: a ground area the target can leave,
  // so a zone (R7, M42). Gate ruling S14: a continuous zone dot of DamagePerRocket x GrenadesPerSecond per second (a product,
  // M50); every rocket that falls while the target is in the area hits it (A138). Not a channel (M49): the card says only that
  // McGinnis is slowed and can still use stamina; neither card nor page says she cannot shoot.
  // ASSUMPTION(A162): the fire-rate ramp at the start (IntervalRampUpStart, IntervalRampUpTime) is ignored, a slight
  // over-count.
  citadel_ability_rocket_barrage: {
    source: MCGINNIS,
    damage: [
      {
        ...SPIRIT,
        kind: 'dot',
        id: 'rockets',
        label: 'Heavy Barrage rockets',
        assumptions: ['A138', 'A162'],
        approximate: true, // the start ramp is ignored (over-count); the rocket spread (MaxSpread) is not modelled
        dps: { product: [{ prop: 'DamagePerRocket' }, { prop: 'GrenadesPerSecond' }] },
        duration: { prop: 'AbilityDuration' },
        tickInterval: null,
        zone: true,
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Spirit damage of DamagePerRocket x GrenadesPerSecond per second (continuous) for AbilityDuration (T2 +6 s; T3 +15 per ' +
      'rocket and +0.16 spirit scaling), as a ground area the target can leave (M42): each use counts the ground-stay time. ' +
      'Every rocket that falls while the target is in the area is assumed to hit it. ' +
      'Not counted: the slower fire at the start (IntervalRampUpStart, IntervalRampUpTime; neither page nor card explains ' +
      'them), so the start is slightly over-counted; the spread of the rockets (MaxSpread) around the aimed spot. ' +
      'Objective damage (50%) and the slow are out of scope.',
  },

  // Sinclair, Vexing Bolt (slot 1). The bolt deals MinDamage at contact and grows to MaxDamage after MaxDamageTime of flight
  // (card). The flight time is a scenario choice the gate has not settled (the Flow State question), and a profile cannot be
  // switched off by a toggle, so only the floor (MinDamage, a bolt that hits at once) is counted (R5).
  // Stage 2 (gate ruling S15): the Spectral Assistant's copy (card: "If you have an Assistant, they also cast Vexing Bolt at
  // reduced damage"; "Assistant Damage" CloneDamagePercentage, a percent) is a second hit of MinDamage x CloneDamagePercentage
  // / 100, behind the toggle "Spectral Assistant out", default off.
  ability_magician_magicbolt: {
    source: SINCLAIR,
    damage: [
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'bolt',
        label: 'Vexing Bolt (minimum)',
        assumptions: ['A144', 'A166'], // ASSUMPTION(A144): the low end (no travel time); A166: bonus charges each count (S24)
        approximate: true, // the travel bonus is not counted
        amount: { prop: 'MinDamage' },
        hits: ONE,
      },
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'assistant_bolt',
        label: 'Vexing Bolt, assistant copy (minimum)',
        condition: 'ability.ability_magician_magicbolt.assistant_out',
        assumptions: ['A144', 'A166'], // ASSUMPTION(A144): the low end (no travel time), as the main bolt; A166 (S24)
        approximate: true, // the travel bonus is not counted
        amount: { product: [{ prop: 'MinDamage' }, { prop: 'CloneDamagePercentage' }, { const: 0.01 }] },
        hits: ONE,
      },
    ],
    modifiers: [],
    conditions: [
      { kind: 'toggle', id: 'ability.ability_magician_magicbolt.assistant_out', label: 'Spectral Assistant out', default: false },
    ],
    modelNotes:
      'One bolt at MinDamage (contact with no travel time). With the toggle "Spectral Assistant out" (default off), the ' +
      "assistant's copy adds a second hit of MinDamage x CloneDamagePercentage% (50%, T3 100%). One charge (AbilityCharges 1): " +
      'bonus-charge items add casts (M53). Not counted: the growth to MaxDamage over MaxDamageTime of flight ' +
      "(needs a ruling on flight time, R5), so T3's +126 MaxDamage adds nothing yet. The T1 fire-rate slow is lane only.",
  },

  // Vyper, Screwjab Dagger (slot 1). The auto row (one dagger of Damage) is kept; the engine casts one dagger per charge (M53).
  // Later daggers on the same target add DamagePerStack per stack: the bonus depends on the dagger's place in the sequence,
  // which no row form expresses (gate ruling S12).
  ability_viper_debuffdagger: {
    source: VYPER,
    damage: [
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'dagger',
        label: 'Dagger',
        assumptions: ['A166'], // ASSUMPTION(A166): each charge's dagger counts on the target (S24)
        approximate: true, // stack damage, the T3 refund and the T2 shred are not counted
        amount: { prop: 'Damage' },
        hits: ONE,
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One dagger of Damage per cast. Charges (M53): 2 (T1 3), AbilityCooldownBetweenCharge apart (T3 2 s less). ' +
      'Not counted: the extra DamagePerStack per stack that later daggers on the same target add, up to MaxStacks: it depends ' +
      'on how many daggers hit before, which no row form expresses (S12), so every dagger counts as the first (an ' +
      'under-count); the T3 refund of CooldownRefundPercent% of the charge cooldown on hit (charge refunds are not modelled, ' +
      'M53; an under-count); the T2 bullet resist reduction (AE5).',
  },

  // Vyper, Lethal Venom (slot 2). The venom deals VenomMinDamage at VenomMinDamageHealthPercentage (100%) target health, rising
  // to VenomMaxDamage at VenomMaxDamageHealthPercentage (30%) (card). Gate ruling S19: health scaling (M51) between the two
  // points, a straight line by assumption (A163).
  ability_viper_venom: {
    source: VYPER,
    damage: [
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'venom',
        label: 'Lethal Venom',
        // ASSUMPTION(A163): straight line between the card's two end points (gate ruling S19); the card states the end
        // points and that missing health increases the damage, not the shape
        assumptions: ['A163'],
        approximate: true, // the growth's shape is assumed and the T3 build-up is not counted
        amount: { prop: 'VenomMinDamage' },
        hits: ONE,
        // M51 health scaling: VenomMinDamage at or above VenomMinDamageHealthPercentage (100%), VenomMaxDamage at or below
        // VenomMaxDamageHealthPercentage (30%)
        healthScaling: {
          maxAmount: { prop: 'VenomMaxDamage' },
          fromPct: { prop: 'VenomMinDamageHealthPercentage' },
          toPct: { prop: 'VenomMaxDamageHealthPercentage' },
        },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One venom hit that grows with the target\'s missing health (gate ruling S19): VenomMinDamage at ' +
      'VenomMinDamageHealthPercentage (100%) target health, VenomMaxDamage (T1 +31.5) at or below ' +
      'VenomMaxDamageHealthPercentage (30%), on a straight line in between (A163: the card gives the two end points and says ' +
      'missing health increases the damage, not the shape). Read from the target health setting (full value of ' +
      'VenomMinDamage at the default 100%). Not counted: the T3 bullet build-up (BuildUpPerShot) that triggers more venom ' +
      '(AE9). T2 anti-heal is out of scope (its cooldown cut counts).',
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
  // (rev 244423). Each knife is one cast, one per charge (M53), counted as its own bleed. The card says each further knife adds
  // a stack and refreshes one shared bleed; separate overlapping bleeds end sooner, an under-count (gate ruling S12).
  // The auto row read ImpactDamage (0 + 0 x SP) and is dropped.
  citadel_ability_shiv_dagger: {
    source: SHIV,
    damage: [
      {
        ...SPIRIT,
        kind: 'dot',
        id: 'bleed',
        label: 'Bleed (per knife)',
        // Not a channel for M49: only the AbilityChannelTime prop (0.2 s) suggests one and the page is silent (review).
        assumptions: ['A5', 'A166'], // ASSUMPTION(A166): each charge's knife counts on the target (S24)
        approximate: true, // the shared refreshed bleed and the rage part are not counted
        dps: { prop: 'BleedDPSPerStack' },
        duration: { prop: 'BleedDuration' },
        tickInterval: { prop: 'BleedTickRate' },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Each knife gives one bleed stack: BleedDPSPerStack per second, ticking every BleedTickRate s for BleedDuration (T1 ' +
      '+2 s, T3 +12 DPS and more scaling). Charges (M53): 2 (T2 4), AbilityCooldownBetweenCharge apart, each knife its own ' +
      'bleed. Not counted: the refresh of the shared bleed by each further knife (the card: a hit adds a stack and refreshes ' +
      'the duration), so earlier stacks are counted as ending on their own timer (an under-count, S12); ' +
      'FullRageCurrentHealthDamagePct, as neither page nor card says when it applies (R5). ImpactDamage is 0 and is not a row.',
  },
};
