/**
 * Ability curation, batch 1: batch 1 as proposed in docs/ability-effects.md (the "batch" column).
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
 *   - Edit only this file and packages/ingest/test/curation/abilities-batch1.test.ts (plus docs/ability-pass/batch1.md).
 *     Test with the helpers in packages/ingest/test/curation/ability-helpers.ts.
 *
 * Batch 1 (The Doorman, Dynamo, Mo & Krill) needs no engine additions: every damage part is counted. Assumption ids from
 * docs/assumptions.md (Task 11): A137 (toggle defaults, AP2), A139 (full channel, AP4), A140 (target stays in, AP5), A142.
 */
import type { Curation } from '../types.ts';

const DOORMAN = { page: 'The_Doorman', url: 'https://deadlock.wiki/The_Doorman', revid: 244438 } as const;
const DYNAMO = { page: 'Dynamo', url: 'https://deadlock.wiki/Dynamo', revid: 244406 } as const;
const MO_KRILL = { page: 'Mo_&_Krill', url: 'https://deadlock.wiki/Mo_%26_Krill', revid: 245412 } as const;

/** Spirit-damage profile fields shared by every row in this batch (no falloff, no crit, additive amps apply). */
const SPIRIT = {
  citation: 'spirit_power',
  damageType: 'spirit',
  falloff: false,
  canCrit: false,
  critBonusPct: null,
  additiveAmpsApply: true,
} as const;

export const ABILITY_BATCH_1: Record<string, Curation> = {
  // Luggage Cart (The Doorman, slot 3; rev 244438). One cart hit per cast (AbilityUnitTargetLimit 1); from T2 a wall impact
  // adds WallImpactDamage (base 0, T2 +90 and 0.6 spirit), behind a toggle that is off by default (a positioning choice, A137).
  ability_doorman_luggage_cart: {
    source: { ...DOORMAN },
    damage: [
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'cart',
        label: 'Cart Damage',
        condition: null,
        minTier: 0,
        // ASSUMPTION(A142): one cart hit per cast.
        assumptions: ['A142'],
        approximate: false,
        amount: { prop: 'CartDamage' },
        hits: { const: 1 },
      },
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'wall_impact',
        label: 'Wall Impact Damage',
        condition: 'ability.ability_doorman_luggage_cart.wall_impact',
        minTier: 2,
        // ASSUMPTION(A137): a positioning outcome, off by default.
        assumptions: ['A137'],
        approximate: false,
        amount: { prop: 'WallImpactDamage' },
        hits: { const: 1 },
      },
    ],
    modifiers: [],
    conditions: [
      {
        kind: 'toggle',
        id: 'ability.ability_doorman_luggage_cart.wall_impact',
        label: 'Luggage Cart slams the target into a wall (T2)',
        default: false,
      },
    ],
    modelNotes:
      'One cart hit of CartDamage per cast. From T2, slamming the target into a wall adds WallImpactDamage (toggle, off by default: it depends on where the target stands).',
  },

  // Hotel Guest (The Doorman, ultimate; rev 244438). The stay costs Damage; failing to check out within AbilityDuration costs
  // LateCheckoutDamage on top (the card: "additional" spirit damage). Late checkout needs the enemy to fail: toggle, off (A137).
  ability_doorman_hotel: {
    source: { ...DOORMAN },
    damage: [
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'damage',
        label: 'Damage',
        condition: null,
        minTier: 0,
        // M49 + ASSUMPTION(A157): during the AbilityChannelTime channel the Doorman "is restricted from any other action" (page)
        assumptions: ['A157'],
        approximate: false,
        amount: { prop: 'Damage' },
        hits: { const: 1 },
        channel: { duration: { prop: 'AbilityChannelTime' } },
      },
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'late_checkout',
        label: 'Late Checkout Damage',
        condition: 'ability.ability_doorman_hotel.late_checkout',
        minTier: 0,
        // ASSUMPTION(A137): needs the enemy to fail, off by default.
        assumptions: ['A137'],
        approximate: false,
        amount: { prop: 'LateCheckoutDamage' },
        hits: { const: 1 },
      },
    ],
    modifiers: [],
    conditions: [
      {
        kind: 'toggle',
        id: 'ability.ability_doorman_hotel.late_checkout',
        label: 'Hotel Guest target fails to check out in time',
        default: false,
      },
    ],
    modelNotes:
      'The stay deals Damage. A target that fails to check out in time takes LateCheckoutDamage as well (toggle, off by default: it needs the enemy to fail).',
  },

  // Singularity (Dynamo, ultimate; rev 244406). A channel (R6) centred on Dynamo that keeps pulling the target in, so the
  // target stays in it for the whole channel (A139 full channel, A140). The page: damage lands every TickRate s, so DPS is
  // per second; T3 adds DPSPercentHealth % of max health per second, each TickRate tick dealing DPSPercentHealth × TickRate %.
  citadel_ability_self_vacuum: {
    source: { ...DYNAMO },
    damage: [
      {
        ...SPIRIT,
        kind: 'dot',
        id: 'channel',
        label: 'Damage Per Second',
        condition: null,
        minTier: 0,
        // ASSUMPTION(A139, A140): the full channel, with the target held in the pull throughout.
        // M49 + ASSUMPTION(A157): a channel (AbilityChannelTime): no shooting while it runs.
        assumptions: ['A5', 'A139', 'A140', 'A157'],
        approximate: false,
        dps: { prop: 'DPS' },
        duration: { prop: 'AbilityChannelTime' },
        tickInterval: { prop: 'TickRate' },
        channel: true,
      },
      {
        ...SPIRIT,
        kind: 'percent_health',
        id: 'max_health',
        label: 'Max Health Damage Per Second',
        condition: null,
        minTier: 3,
        assumptions: ['A5', 'A139', 'A140'],
        approximate: false,
        percentPerSecond: { prop: 'DPSPercentHealth' },
        of: 'max',
        duration: { prop: 'AbilityChannelTime' },
        tickInterval: { prop: 'TickRate' },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'A channelled spirit DoT: DPS per second in TickRate ticks for the full AbilityChannelTime; the pull keeps the target inside. T3 adds DPSPercentHealth % of the target\'s max health per second on the same ticks.',
  },

  // Burrow (Mo & Krill, slot 2; rev 245412). Jumping out spins for DPS (per second, TickRate ticks) over SpinDuration around
  // Mo & Krill. The spin moves with them, so it is not a ground zone (R7); the target stays in it for SpinDuration (A140).
  // AbilityChannelTime is the time underground, not damage time.
  ability_burrow: {
    source: { ...MO_KRILL },
    damage: [
      {
        ...SPIRIT,
        kind: 'dot',
        id: 'spin',
        label: 'Spin Damage Per Second',
        condition: null,
        minTier: 0,
        // ASSUMPTION(A140): the target stays in the spin for SpinDuration.
        assumptions: ['A5', 'A140'],
        approximate: false,
        dps: { prop: 'DPS' },
        duration: { prop: 'SpinDuration' },
        tickInterval: { prop: 'TickRate' },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'The spin on leaving the ground deals DPS per second in TickRate ticks for SpinDuration; the target is assumed to stay in the spin for all of it. The burrow itself deals no damage.',
  },

  // Combo (Mo & Krill, ultimate; rev 245412). Holds and stuns the target for the channel (R6, A139 full channel) dealing DPS.
  // No tick prop exists, so the DoT is continuous (tickInterval null). T3: +0.7 s channel and +35 DPS with +0.36 spirit scale.
  ability_ult_combo: {
    source: { ...MO_KRILL },
    damage: [
      {
        ...SPIRIT,
        kind: 'dot',
        id: 'channel',
        label: 'Damage Per Second',
        condition: null,
        minTier: 0,
        // ASSUMPTION(A139): the full channel (the target is held). M49 + ASSUMPTION(A157): no shooting during the channel.
        assumptions: ['A139', 'A157'],
        approximate: false,
        dps: { prop: 'DPS' },
        duration: { prop: 'AbilityChannelTime' },
        tickInterval: null,
        channel: true,
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'A channelled spirit DoT: DPS per second for the full AbilityChannelTime (the target is held). The permanent max health per kill is not damage.',
  },
};
