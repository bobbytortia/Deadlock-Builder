/**
 * Ability curation, batch 3: batch 3 as proposed in docs/ability-effects.md (the "batch" column).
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
 *   - Edit only this file and packages/ingest/test/curation/abilities-batch3.test.ts (plus docs/ability-pass/batch3.md).
 *     Test with the helpers in packages/ingest/test/curation/ability-helpers.ts.
 *
 * Batch 3 (rulings-heavy spirit heroes): Baba, Rem, Victor, Apollo, Graves, Nurse Harrow, Mirage, Celeste.
 * Assumption ids (docs/assumptions.md): the shared AP2-AP6 are A137-A141 (R11); AP4 (full channel) = A139, AP6 (permanent
 * stacks default to 0) = A141. Batch-specific: A145 Threadsap, A146 Granny Long Legs, A147 Naptime, A148 Borrowed Decree,
 * A149 Leech Therapy, A150 Light Eater.
 * No literal numbers are used: every value below is a prop on the ability.
 */
import type { DamageProfile } from '@dbm/schema';
import type { Curation } from '../types.ts';

/** Fields every spirit hit in this batch shares: no falloff, no crit, additive amps apply. */
const SPIRIT = {
  damageType: 'spirit',
  falloff: false,
  canCrit: false,
  critBonusPct: null,
  additiveAmpsApply: true,
  citation: 'spirit_power',
} as const;

function hit(
  id: string,
  label: string,
  prop: string,
  opts: { approximate: boolean; condition?: string; minTier?: number; assumptions?: string[]; channelProp?: string },
): DamageProfile {
  return {
    ...SPIRIT,
    kind: 'instant',
    id,
    label,
    amount: { prop },
    hits: { const: 1 },
    condition: opts.condition ?? null,
    minTier: opts.minTier ?? 0,
    assumptions: opts.assumptions ?? [],
    approximate: opts.approximate,
    // M49: the hit ends a channel or charge-up of this prop's seconds, during which the hero cannot shoot
    ...(opts.channelProp !== undefined ? { channel: { duration: { prop: opts.channelProp } } } : {}),
  };
}

const BABA = { page: 'Baba', url: 'https://deadlock.wiki/Baba', revid: 245406 };
const REM = { page: 'Rem', url: 'https://deadlock.wiki/Rem', revid: 247424 };
const VICTOR = { page: 'Victor', url: 'https://deadlock.wiki/Victor', revid: 244427 };
const APOLLO = { page: 'Apollo', url: 'https://deadlock.wiki/Apollo', revid: 247416 };
const GRAVES = { page: 'Graves', url: 'https://deadlock.wiki/Graves', revid: 245407 };
const HARROW = { page: 'Nurse_Harrow', url: 'https://deadlock.wiki/Nurse_Harrow', revid: 245216 };
const MIRAGE = { page: 'Mirage', url: 'https://deadlock.wiki/Mirage', revid: 244417 };
const CELESTE = { page: 'Celeste', url: 'https://deadlock.wiki/Celeste', revid: 246748 };

export const ABILITY_BATCH_3: Record<string, Curation> = {
  // ---------------------------------------------------------------- Baba
  /** Threadsap: the thread's burst (flat `Damage`, no spirit scaling in the data). The bullet bonus and stolen spirit wait. */
  ability_baba_bubbling_brew: {
    source: BABA,
    // ASSUMPTION(A145): one burst per cast, though ExplodeTimeInterval suggests repeated bursts along the path.
    damage: [hit('burst', 'Thread burst', 'Damage', { approximate: true, assumptions: ['A145', 'A166'] })], // A166: each T3 charge's burst counts (S24)
    modifiers: [],
    conditions: [],
    modelNotes:
      'One thread burst per cast for Damage (flat, it has no spirit scaling in the data). ' +
      'Not counted: the spirit damage each bullet adds while Baba holds stolen spirit (MagicDamagePerBullet for DebuffDuration after a hit; T1 raises it) (AE4). ' +
      'Not counted: the stolen spirit power itself (TechPowerGain x StolenSpiritEffectiveness% per hit, up to MaxStacks) (AE5). ' +
      'Charges (M53): T3 makes it 2 charges, AbilityCooldownBetweenCharge apart, one burst each.',
  },

  /** Granny Long Legs: one heavy-melee ground pound per cast. Further kicks and pounds need a melee rate. */
  ability_baba_bench_run: {
    source: BABA,
    // ASSUMPTION(A146): one ground pound per cast (no melee hit rate).
    damage: [hit('ground_pound', 'Heavy melee ground pound', 'HeavyMeleeSpiritDamage', { approximate: true, assumptions: ['A146'] })],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One heavy-melee ground pound (HeavyMeleeSpiritDamage) per cast, as heavy melee counts once per combo elsewhere (PA6). ' +
      'Not counted: further light-melee kicks (MeleeSpiritDamage) and ground pounds during AbilityDuration (no AE yet: the engine has no melee hit rate).',
  },

  /** Feed The Birds: the pigeon barrage at the end of a full channel (8 bread ticks = 100% of BarrageMaxDamage, page). */
  ability_baba_ultimate_2: {
    source: BABA,
    damage: [
      // ASSUMPTION(A139): the channel runs to completion, 8 bread ticks, so the page's table gives 100% of the max.
      // M49 + ASSUMPTION(A157): Baba cannot shoot during the AbilityChannelTime channel (the card: "When the channel ends").
      hit('pigeons', 'Pigeon barrage (full channel)', 'BarrageMaxDamage', { approximate: false, assumptions: ['A139', 'A157'], channelProp: 'AbilityChannelTime' }),
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One pigeon barrage per cast at the end of a full channel: the page\'s per-tick table reaches 100% of BarrageMaxDamage after 8 bread ticks (A139). ' +
      'One pigeon per target (MaxLockonStacks). A shorter channel deals less (the page\'s table); that choice is not offered.',
  },

  // ---------------------------------------------------------------- Rem
  /** Tag Along: heals, regen and (T3) spirit power while napping. Buff-only (R4). */
  ability_familiar_attach: {
    source: REM,
    damage: [],
    modifiers: [],
    conditions: [],
    modelStatus: 'unmodelled',
    modelNotes:
      'Buff-only (R4): no damage of its own. Not counted: the T3 self buff of +TechPowerPercent% and +BonusSpiritPower spirit power while napping and for HopOffEffecDuration after (AE5). The heals and regen are out of scope.',
  },

  /** Lil Helpers: what `Damage` hits is in neither page nor card. Left out (R5). */
  ability_familiar_helpinghands: {
    source: REM,
    damage: [],
    modifiers: [],
    conditions: [],
    modelStatus: 'unmodelled',
    modelNotes:
      'Not counted: the flat Damage prop. The page does not say what Damage hits, and neither does the card (R5). ' +
      'The only hero damage the page names is 1 damage per available helper when Rem is killed (a death trigger; DPSPerSprite may be that). ' +
      'The trooper damage and resist buff only helps troopers. The automatic one-hit row is removed.',
  },

  /** Naptime: the wake-up hit after the sleep. */
  ability_familiar_ability01: {
    source: REM,
    // ASSUMPTION(A147): the wake damage lands on every cast; the card says a sleeping target takes it on waking.
    // M49 + ASSUMPTION(A157): Rem cannot shoot during the AbilityChannelTime gaze (the card: "When the channel ends").
    damage: [hit('wake', 'Wake damage', 'AwakeDamage', { approximate: false, assumptions: ['A147', 'A157'], channelProp: 'AbilityChannelTime' })],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One wake hit (AwakeDamage) per cast, when the target wakes after the channel and sleep. The slow and sleep are not damage; the sleep can end early on damage past SleepDamageThreshold.',
  },

  // ---------------------------------------------------------------- Victor
  /** Aura of Suffering: a toggled aura has no hold time, so no total per use can be formed. */
  ability_frank_painaura: {
    source: VICTOR,
    damage: [],
    modifiers: [],
    conditions: [],
    modelStatus: 'unmodelled',
    modelNotes:
      'Not counted (R5): a toggled aura whose DPS climbs from MinDPS to MaxDPS; the page gives the tick (every TickRate). ' +
      'The blocker: a toggled aura has no hold time (no duration prop for how long it stays on), so no total per use can be formed without a guess. ' +
      'Also unsettled: how long the climb takes (AbilityDuration 8 s has no duration scaling and may be it; neither page nor card says), ' +
      'and what the Damage prop (0 + 1.1 x SP) is; the old automatic row counted it and is removed. ' +
      'Not counted: T3 +IncomingDamagePercent% damage taken by enemies in the aura (AE5). Data: T2 adds to "MinDps" while the base prop is "MinDPS".',
  },

  /** Shocking Reanimation: the revive blast, behind "Victor has just revived" (R5 ruling, default off). */
  ability_frank_revive: {
    source: VICTOR,
    damage: [
      hit('blast', 'Revive blast', 'Damage', { approximate: true, condition: 'ability.ability_frank_revive.just_revived' }),
    ],
    modifiers: [],
    conditions: [
      { kind: 'toggle', id: 'ability.ability_frank_revive.just_revived', label: 'Victor has just revived', default: false },
    ],
    modelNotes:
      'The blast fires only after Victor takes lethal damage and revives, so it is behind the toggle "Victor has just revived", default off (gate ruling R5). ' +
      'When on, it counts once per cooldown like other abilities. T3 adds to Damage. ' +
      'Not counted: T1\'s +BonusFireRate% fire rate and BonusDamagePerBullet spirit damage per bullet while the ability is on cooldown after a revive (AE4, AE5).',
  },

  // ---------------------------------------------------------------- Apollo
  /** Flawless Advance: the hold timing is unsettled. */
  ability_fencer_lunge: {
    source: APOLLO,
    damage: [],
    modifiers: [],
    conditions: [],
    modelStatus: 'unmodelled',
    modelNotes:
      'Not counted (R5). T3 adds 30, 45 and 65 to BaseDamage, MaxDamageBeforePerfect and PerfectDamage and multiplies their spirit scaling by 1.15 ' +
      '(A6, scale-only Multiply; the card: "+65 Perfect Damage with improved Spirit scaling"). Unsettled: which of the three figures a stab deals (it depends on hold timing, a player choice), and whether all MaxStabs (3) stabs hit. ' +
      'The old automatic one-hit row (BaseDamage, x30 at T3) is removed.',
  },

  /**
   * Itani Lo Sahn: the impact and the delayed hit. Stage 2 (AE7, M51): the delayed hit's +BonusDamagePercent% against
   * targets at or below LowHealthEnemyThresholdPct health (card: "bonus damage against half-health enemies"), off at the
   * default 100% target health.
   */
  ability_fencer_ultimate: {
    source: APOLLO,
    damage: [
      // M49 + ASSUMPTION(A157): "Apollo must channel Itani Lo Sahn for AbilityCastDelay s" before the lunge (page); no shooting then
      hit('impact', 'Impact', 'ImpactDamage', { approximate: false, assumptions: ['A157'], channelProp: 'AbilityCastDelay' }),
      {
        ...hit('delayed', 'Delayed damage', 'DelayedDamage', { approximate: false }),
        multipliers: [{ pct: { prop: 'BonusDamagePercent' }, condition: 'ability.ability_fencer_ultimate.low_health', minTier: 0 }],
      },
    ],
    modifiers: [],
    conditions: [
      {
        kind: 'context',
        id: 'ability.ability_fencer_ultimate.low_health',
        label: 'Target at or below the low-health threshold',
        source: 'targetHealthPct',
        op: 'lte',
        threshold: { prop: 'LowHealthEnemyThresholdPct' },
      },
    ],
    modelNotes:
      'Both hits land on the target: the impact on the slash and the delayed hit when the time slow ends. ' +
      'The delayed hit deals +BonusDamagePercent% when the target\'s health is at or below LowHealthEnemyThresholdPct (50%), read ' +
      'from the target health setting before the hit (off at the default 100%). ' +
      'T3 only raises BonusDamagePercent in the data (+60, to 120; its text is a placeholder that reads as max-health damage). ' +
      'The time slow\'s damage reduction (IncomingDamageReductionPercent) cuts other damage taken during the slow; it is not modelled.',
  },

  // ---------------------------------------------------------------- Graves
  /** Essence Theft: steals weapon damage and spirit resist. Buff-only (R4). */
  ability_necro_fear: {
    source: GRAVES,
    damage: [],
    modifiers: [],
    conditions: [],
    modelStatus: 'unmodelled',
    modelNotes:
      'Buff-only (R4): no damage of its own. Not counted: Graves gains up to MaxStolenAttackDamage weapon damage and the target loses up to MaxStolenSpiritResist spirit resist, ' +
      'built per bullet over ShootDurationForMax of shooting (AE5, and AE9 for the build-up).',
  },

  /** Borrowed Decree: one ghoul explosion per cast. How many ghouls reach one target is unsettled. */
  ability_necro_gravestone: {
    source: GRAVES,
    // ASSUMPTION(A148): one ghoul explodes on the target per cast.
    // M49 + ASSUMPTION(A157): the summon is an AbilityChannelTime channel (0.66 s), no shooting during it.
    damage: [hit('ghoul_explosion', 'Ghoul explosion', 'Damage', { approximate: true, assumptions: ['A148', 'A157'], channelProp: 'AbilityChannelTime' })],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One ghoul explodes on the target per cast for Damage (ghouls explode near heroes and only melee troopers, page). ' +
      'Not counted: further ghouls; the gravestone summons SummonBurstCount every SummonFrequency for AbilityDuration, but neither page nor card says how many reach one target (R5). ' +
      'Not counted: T3\'s +CurrentHealthDamagePercentage% of current health on death (the card), because the prop has no card ' +
      'type and neither page nor card names its damage type (gate ruling S11, R5). ' +
      'Not counted: BonusSpiritDamagePercentage and the per-stack spirit-resist props, whose meaning neither page nor card gives (R5).',
  },

  // ---------------------------------------------------------------- Nurse Harrow
  /** Leech Therapy: one leech's DPS for AbilityDuration, every TickRate. More leeches per target are unsettled. */
  ability_nurse_leech_therapy: {
    source: HARROW,
    damage: [
      {
        ...SPIRIT,
        kind: 'dot',
        id: 'leech',
        label: 'Leech',
        condition: null,
        minTier: 0,
        // ASSUMPTION(A149): one DPS on the target, whatever the leech count.
        assumptions: ['A149'],
        approximate: true,
        dps: { prop: 'DPS' },
        duration: { prop: 'AbilityDuration' },
        tickInterval: { prop: 'TickRate' },
        // not a zone: the leech is attached to the target (R7)
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One DPS (per second) for AbilityDuration, in TickRate steps (A5), from leeches attached to the target; T3 adds spirit scaling to DPS. ' +
      'Not counted: more than one DPS on one target; neither page nor card says whether DPS is per leech or for the jar, nor how many of LeechCount attach to one hero (R5). ' +
      'Not counted: T2 spirit power per picked-up leech stack; stacks default to 0 (A141) and the buff waits for AE5.',
  },

  // ---------------------------------------------------------------- Mirage
  /** Djinn's Mark: what applies a mark is unsettled. */
  mirage_sand_phantom: {
    source: MIRAGE,
    damage: [],
    modifiers: [],
    conditions: [],
    modelStatus: 'unmodelled',
    modelNotes:
      'Not counted (R5, AE9). The page gives the payoff (1/2/4/8/16 times ProcDamageBase at 1-5 marks, consumed by the active) but neither page nor card says ' +
      'what applies a mark or how often (ProcChance and a per-target ProcCooldown suggest a hit trigger, unnamed), nor when marks deal damage without the active, ' +
      'so the number of marks at the time of a cast cannot be formed without a guess.',
  },

  // ---------------------------------------------------------------- Celeste
  /**
   * Light Eater: gate ruling (amends R5): one conservative hit of `Damage` per cast. It is a lower bound under every reading
   * of the page: the blast itself, or the follow-up that at least one attack on the marked target triggers.
   */
  ability_unicorn_radiantblast: {
    source: CELESTE,
    // ASSUMPTION(A150): at least one of Celeste's attacks lands on the marked target within the mark's duration; only one
    // follow-up is counted.
    damage: [hit('hit', 'Light Eater (one hit)', 'Damage', { approximate: true, assumptions: ['A150'] })],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One spirit hit of Damage per cast (gate ruling): a lower bound whether Damage is the cone blast or the follow-up on a marked enemy, since at least one attack triggers it. T3 adds to Damage. ' +
      'Not counted: FlareDamage (which part it is is not settled); repeat follow-ups, at most every TickRate for AbilityDuration (unsettled, and they would need AE4); ' +
      'the melee detonation of the full bonus (page).',
  },
};
