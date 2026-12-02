/**
 * Ability curation, batch 5: batch 5 as proposed in docs/ability-effects.md (the "batch" column).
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
 *   - Edit only this file and packages/ingest/test/curation/abilities-batch5.test.ts (plus docs/ability-pass/batch5.md).
 *     Test with the helpers in packages/ingest/test/curation/ability-helpers.ts.
 *
 * Batch 5 heroes: Venator, Rat King, Deadman Danny, Paradox, Wraith. Notes per ability: docs/ability-pass/batch5.md.
 * Weapon-scaled damage (`base + coef x weapon damage`, AE2) is never curated as its flat base alone: an ability whose
 * damage is only weapon-scaled stays `unmodelled`; one with a separate spirit prop of its own curates that prop only.
 * Assumption ids (docs/assumptions.md, Task 11): A137 (toggle defaults), A152 (Strix Salvo), A153 (one-off spirit parts).
 */
import type { DamageProfile } from '@dbm/schema';
import type { Curation } from '../types.ts';

/** A single spirit hit: no falloff, no crit, additive amps apply (the shape of every curated row in this batch). */
function spiritHit(
  id: string,
  label: string,
  amountProp: string,
  opts: { condition?: string; approximate: boolean; assumptions?: string[]; channelProp?: string },
): DamageProfile {
  return {
    kind: 'instant',
    id,
    label,
    condition: opts.condition ?? null,
    minTier: 0,
    citation: 'spirit_power',
    assumptions: opts.assumptions ?? [],
    approximate: opts.approximate,
    damageType: 'spirit',
    falloff: false,
    canCrit: false,
    critBonusPct: null,
    additiveAmpsApply: true,
    amount: { prop: amountProp },
    hits: { const: 1 },
    // M49: the hit ends a channel or lockout of this prop's seconds, during which the hero cannot shoot
    ...(opts.channelProp !== undefined ? { channel: { duration: { prop: opts.channelProp } } } : {}),
  };
}

const VENATOR = { page: 'Venator', url: 'https://deadlock.wiki/Venator', revid: 246620 };
const RAT_KING = { page: 'Rat_King', url: 'https://deadlock.wiki/Rat_King', revid: 247406 };
const DANNY = { page: 'Deadman_Danny', url: 'https://deadlock.wiki/Deadman_Danny', revid: 246578 };
const PARADOX = { page: 'Paradox', url: 'https://deadlock.wiki/Paradox', revid: 244420 };
const WRAITH = { page: 'Wraith', url: 'https://deadlock.wiki/Wraith', revid: 244433 };

const unmodelled = (source: Curation['source'], modelNotes: string): Curation => ({
  source,
  damage: [],
  modifiers: [],
  conditions: [],
  modelNotes,
  modelStatus: 'unmodelled',
});

const STRIX_MARK = 'ability.ability_deadpack_chargeblast.spend_mark';

export const ABILITY_BATCH_5: Record<string, Curation> = {
  // ---------------------------------------------------------------- Venator
  // Gutshot: Damage 60 + 0.7 x weapon_damage_increase and BonusDamage 30 + 0.8 x weapon_damage_increase, both weapon
  // damage. Neither has a spirit part of its own, so nothing is curated (the old auto row counted the flat 60 alone).
  ability_priest_knockback: unmodelled(
    VENATOR,
    'Not counted: the whole blast. Damage and the near-wall BonusDamage are weapon damage that scales with weapon damage (AE2); counting only their flat bases would understate them. The T3 blessed heavy melee reads Ira Domini\'s BonusDamage and execute (another ability\'s props, AE10).',
  ),
  // Ira Domini: Damage 120 + 1.5 x weapon_damage_increase per stake, BonusDamage 95 + 3.6 x boons + 1 x weapon_damage (pure,
  // blessed stake), an execute of ExecuteThreshold % max health. Every damage prop carries a weapon scale.
  ability_priest_weaponswap: unmodelled(
    VENATOR,
    'Not counted: the stakes. Each stake\'s Damage and the blessed stake\'s pure BonusDamage scale with weapon damage (AE2); the low-health execute (ExecuteThreshold % of max health) needs AE10. The page gives the stakes a 30% headshot crit, for when AE2 lands.',
  ),

  // ---------------------------------------------------------------- Rat King
  // Scrap Grenade: DamagePerShrapnel 60 + 0.6 x weapon_damage_increase per detonation; T3 BigExplosionDamage 275 + 1 x
  // weapon_damage_increase. Bullet damage only, every part weapon-scaled.
  ability_ratking_scrap_grenade: unmodelled(
    RAT_KING,
    'Not counted: every detonation. DamagePerShrapnel and the T3 BigExplosionDamage are bullet damage that scales with weapon damage (AE2). The page says the grenade also takes conditional weapon-damage item bonuses (range, target health), which needs the same addition.',
  ),
  // Rat Swarm (R5): DamagePerBite is a clean spirit prop, but how many rats attach to one target (up to MaxRats; the
  // card says more rats bite faster) and how long they stay (AbilityDuration or the refreshed DebuffDuration) are in
  // neither the page nor the card, so the per-target bite count cannot be built without guessing.
  ability_ratking_ratnibble: unmodelled(
    RAT_KING,
    'Not counted: the bites. The per-target count (rats attached x bites per rat) is not given: neither the page nor the card says how many rats attach to one target or whether they stay for AbilityDuration or the refreshed DebuffDuration (gate question, R5); the count also needs a product of props (AE7) and charges (AE6). The bullet-resist cut per bite needs AE5.',
  ),

  // ---------------------------------------------------------------- Deadman Danny
  // Strix Salvo: the mine explosion (Damage, spirit) and, when Danny's charged shot spends the mark, CoatedDamage (spirit).
  ability_deadpack_chargeblast: {
    source: DANNY,
    damage: [
      // ASSUMPTION(A152): one missile reaches the target per cast. The mines lie along a 21 m line and the page says a
      // target triggering several stacks the marks; one is the case for a single target in a fight.
      spiritHit('missile', 'Missile explosion', 'Damage', { approximate: false, assumptions: ['A152'] }),
      // One mark (from that one missile) spent by a charged shot: toggle, default on (Danny's own action, A137).
      spiritHit('marked', 'Marked charged shot', 'CoatedDamage', { condition: STRIX_MARK, approximate: false, assumptions: ['A137', 'A152'] }),
    ],
    modifiers: [],
    conditions: [
      { kind: 'toggle', id: STRIX_MARK, label: 'Charged shot spends the Strix Salvo mark', default: true },
    ],
    modelNotes:
      'One missile explodes on the target per cast (Damage), and one charged shot spends its mark for CoatedDamage (toggle, default on). Extra missiles (MarksTotal, +2 at T3) are taken to reach other targets; the page allows one target to trigger several, which would add hits and marks. The charged shot\'s own weapon damage is the weapon\'s.',
  },
  // Chimera Mk1: the overheat dive's explosion has a spirit prop of its own (ExplosionDamage 70 + 1.5 SP; T3 +120 on hero
  // hit, which this row assumes) and a separate weapon-scaled ExplosionBulletDamage (70 + 1.4 x weapon_damage_increase).
  ability_deadpack_rocketeer: {
    source: DANNY,
    damage: [spiritHit('explosion', 'Overheat explosion', 'ExplosionDamage', { approximate: true, assumptions: ['A153'] })],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One overheat explosion per cooldown hits the target for ExplosionDamage (spirit; the T3 +120 applies on a hero hit, which this row is). Not counted: weapon-scaled part ExplosionBulletDamage (AE2). Not counted: the T3 -50% lockout on a hero hit (a conditional cooldown cut, no engine addition planned yet).',
  },
  // Jettison Fuel: the spray is weapon DPS (DPS 30 + 0.8 x weapon_damage_increase, bullet); the backblast is spirit
  // (ScorchDamage 35 + 0.95 SP, T2 +60).
  ability_deadpack_flamethrower: {
    source: DANNY,
    // M49 + ASSUMPTION(A157): the spray is channelled for AbilityDuration ("while Jettison Fuel is being channeled", page); no
    // shooting then. The backblast ends it.
    damage: [spiritHit('backblast', 'Backblast', 'ScorchDamage', { approximate: true, assumptions: ['A153', 'A157'], channelProp: 'AbilityDuration' })],
    modifiers: [],
    conditions: [],
    modelNotes:
      'The backblast hits the target once per cast for ScorchDamage (spirit). Not counted: weapon-scaled part, the spray\'s weapon DPS (DPS over AbilityDuration, AE2). Not counted: the bullet-resist shred (BulletResistReduction) and the T2 fire-rate buff on a backblast hit (AE5).',
  },
  // Close The Deal: impact Damage 70 + 1 SP (T1 +90); fall DamagePerMeter 3 + 0.09 SP per meter (T3 +8); +55% to both below
  // 50% health.
  ability_deadpack_ultimate: {
    source: DANNY,
    damage: [spiritHit('impact', 'Impact', 'Damage', { approximate: true })],
    modifiers: [],
    conditions: [],
    modelNotes:
      'The impact hits the target once per cast for Damage (spirit). Not counted: the falling damage, DamagePerMeter over the fall height (a product of two props, AE7; MaxHeight is the only height in the data). Not counted: the BonusDamagePercent increase against targets below LowHealthEnemyThresholdPct health (AE7).',
  },

  // ---------------------------------------------------------------- Paradox
  // Time Wall (R4): buff-only. FriendlyBulletDamageBonus is weapon damage for bullets through the wall.
  citadel_ability_chrono_time_wall: unmodelled(
    PARADOX,
    'Not counted: the weapon-damage bonus for bullets fired through the wall (FriendlyBulletDamageBonus, a percent per the T2 text, for AbilityDuration). No damage of its own; a self/ally weapon buff waits for ability modifiers (AE5), and the T3 charges for AE6.',
  ),
  // Kinetic Carbine: MaxBonusBulletDamage 5 + 110 x weapon_power (T3 +40 coef). The page: scales with a full burst's weapon
  // damage. Almost all of it is the weapon part; the base 5 is not a spirit part of its own.
  citadel_ability_chrono_kinetic_carbine: unmodelled(
    PARADOX,
    'Not counted: the charged shot. MaxBonusBulletDamage is spirit damage sized by the weapon damage of a full burst (the page), a weapon_power scale (AE2); its flat base alone (5) would misstate it. HeadshotBonus is its own crit bonus for when AE2 lands.',
  ),
  // Paradoxical Swap: SwapDamage 150 + 1.1 SP, one spirit hit when the swap ends (the page). T3 +10 MaxHealthDamage.
  citadel_ability_chrono_swap: {
    source: PARADOX,
    // M49 + ASSUMPTION(A157): during the swap "neither Paradox nor her target(s) are able to perform any actions" (page, about
    // 1.25 s); the lock counts only the shortest swap, MinSwapTime (0.6 s).
    damage: [spiritHit('swap', 'Swap damage', 'SwapDamage', { approximate: true, assumptions: ['A157'], channelProp: 'MinSwapTime' })],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One spirit hit of SwapDamage when the swap ends (the page). Not counted: the T3 one-off MaxHealthDamage (10% of max health, AE10).',
  },

  // ---------------------------------------------------------------- Wraith
  // Card Trick (R5 ruling): cards come from weapon and melee hits, not the 0.6 s cooldown; the auto row counted a card
  // every 0.6 s. Removed.
  citadel_ability_card_toss: unmodelled(
    WRAITH,
    'Not counted: the thrown cards. Cards are made by landing weapon and melee hits, not by the 0.6 s cooldown, so one card per cooldown over-counts (gate ruling R5). It waits for charges (AE6) and a card generation rate: the page builds it from the CardResource* props per bodyshot, headshot and melee, which needs a hit-rate model the engine does not have. The suit effects (Spade bonus damage, Diamond resist shred) are random per card.',
  ),
  // Full Auto (R4): a fire-rate buff and a per-bullet spirit proc, both for AbilityDuration after a cast.
  citadel_ability_wraith_rapidfire: unmodelled(
    WRAITH,
    'Not counted: the per-bullet spirit damage (MagicDamagePerBullet) for AbilityDuration after each cast needs a timed proc window (AE4); the fire-rate buff (BonusFireRate) needs ability modifiers (AE5).',
  ),
};
