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
 * Batch 5 heroes: Venator, Rat King, Deadman Danny, Paradox, Wraith. Notes per ability: docs/ability-pass/batch5.md (Stage 1)
 * and docs/ability-pass/stage2-batch45.md (Stage 2).
 * Stage 2: weapon scales resolve (M54): `weapon_damage_increase` = base + coef x weapon % (S2, A158), `weapon_power` = per-bullet
 * damage x burst x (1 + coef/100) (S3, A159), `weapon_damage` a marker with no effect (S4, A16). Rows reading a
 * `weapon_damage_increase` prop skip additive amps (M9: bonus-weapon-damage-scaling abilities are not affected by them).
 * Charges are automatic (M53).
 * Assumption ids (docs/assumptions.md, Task 11): A137 (toggle defaults), A138 (every hit lands), A144 (the low end),
 * A152 (Strix Salvo), A153 (one-off spirit parts), A158 / A159 (weapon scales).
 */
import type { DamageProfile, ValueRef } from '@dbm/schema';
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
const GUTSHOT_WALL = 'ability.ability_priest_knockback.near_wall';
const IRA_EXECUTE = 'ability.ability_priest_weaponswap.execute_range';
const CTD_LOW_HEALTH = 'ability.ability_deadpack_ultimate.low_health';

/**
 * Weapon damage from a `weapon_damage_increase` prop (M54, S2): bullet damage, no crit or falloff unless stated, and no
 * additive amps (M9). ASSUMPTION(A158) on the scale reading.
 */
function weaponHit(
  id: string,
  label: string,
  amountProp: string,
  opts: { condition?: string; approximate: boolean; assumptions?: string[]; hits?: ValueRef; canCrit?: boolean; critBonusPct?: ValueRef },
): DamageProfile {
  return {
    kind: 'instant',
    id,
    label,
    condition: opts.condition ?? null,
    minTier: 0,
    citation: 'weapon_damage',
    assumptions: opts.assumptions ?? ['A158'],
    approximate: opts.approximate,
    damageType: 'bullet',
    falloff: false,
    canCrit: opts.canCrit ?? false,
    critBonusPct: opts.critBonusPct ?? null,
    additiveAmpsApply: false,
    amount: { prop: amountProp },
    hits: opts.hits ?? { const: 1 },
  };
}

export const ABILITY_BATCH_5: Record<string, Curation> = {
  // ---------------------------------------------------------------- Venator
  // Gutshot: Damage 60 + 0.7 x weapon_damage_increase (T1 +25) and, on an enemy near a wall, BonusDamage 30 + 0.8 x
  // weapon_damage_increase; card type bullet_damage, card "dealing Weapon Damage ... Enemies near a wall receive Stun and take
  // Bonus Weapon Damage". Neither page nor card gives crit or falloff.
  ability_priest_knockback: {
    source: VENATOR,
    damage: [
      weaponHit('blast', 'Shotgun blast', 'Damage', { approximate: true }),
      // ASSUMPTION(A137): the wall stun needs the enemy near a wall (a positioning outcome): toggle, default off
      weaponHit('wall', 'Near-wall bonus', 'BonusDamage', { condition: GUTSHOT_WALL, approximate: true, assumptions: ['A137', 'A158'] }),
    ],
    modifiers: [],
    conditions: [{ kind: 'toggle', id: GUTSHOT_WALL, label: 'Gutshot target near a wall (stunned)', default: false }],
    modelNotes:
      'Counted: the blast\'s weapon damage, Damage (60 + 0.7 x weapon damage %, +25 at T1), one hit per cast; and BonusDamage (30 + 0.8 x weapon damage %) when the target is near a wall (toggle, default off). Bullet damage, no crit or falloff (neither is stated). Not counted: the T3 blessed heavy melee after a wall stun (it deals Ira Domini\'s BonusDamage and execute through Venator\'s next heavy melee: another ability\'s props and a melee the calculator does not time).',
  },
  // Ira Domini (page rev 246620): StakeCount (3) stakes of Damage 120 + 1.5 x weapon_damage_increase each (card type
  // bullet_damage; card "dealing massively increased Weapon Damage"); the page: hitscan, 30% critical headshot damage. The
  // final stake is blessed (card): BonusDamage 95 + 3.6 x boons (+ a weapon_damage marker, S4) as pure damage (card), T2 +65;
  // T3 AllStakesBlessed blesses every stake. Blessed hits execute (S9): when the hit leaves the target below
  // ExecuteThreshold % health the page adds pure damage of ExecuteThreshold % of max health.
  ability_priest_weaponswap: {
    source: VENATOR,
    damage: [
      // ASSUMPTION(A138): every stake lands on the target. Crit 30%: Venator page rev 246620 ("It deals 30% critical headshot
      // damage") and the Weapon Damage page's ability crit table (rev 246828), a literal.
      // M49 + ASSUMPTION(A157, A167), gate ruling S20: the gun is locked for 3.6 s per cast. Venator page rev 246620: about
      // 1 s to change weapons when Ira Domini starts and again when it finishes, about 0.8 s to reload a stake between shots,
      // and no shooting during either: 1 + 2 x 0.8 (StakeCount 3, so two reloads) + 1 = 3.6 s, a literal from the page. The
      // aiming time between stakes is the player's and is not locked (the lower reading).
      {
        ...weaponHit('stakes', 'Stakes', 'Damage', {
          approximate: true,
          assumptions: ['A138', 'A157', 'A158', 'A167'],
          hits: { prop: 'StakeCount' },
          canCrit: true,
          critBonusPct: { const: 30 },
        }),
        channel: { duration: { const: 3.6 } },
      } as DamageProfile,
      {
        kind: 'instant',
        id: 'blessed',
        label: 'Blessed stake (final)',
        condition: null,
        minTier: 0,
        citation: 'boon',
        // ASSUMPTION(A16): BonusDamage's weapon_damage x1 entry is read as a category marker (S4)
        assumptions: ['A16', 'A138'],
        approximate: true,
        damageType: 'pure',
        falloff: false,
        canCrit: false,
        critBonusPct: null,
        additiveAmpsApply: true,
        amount: { prop: 'BonusDamage' },
        hits: { const: 1 },
      },
      {
        kind: 'instant',
        id: 'blessed_all',
        label: 'Blessed stakes (T3: the other two)',
        condition: null,
        minTier: 3,
        citation: 'boon',
        assumptions: ['A16', 'A138'],
        approximate: true,
        damageType: 'pure',
        falloff: false,
        canCrit: false,
        critBonusPct: null,
        additiveAmpsApply: true,
        amount: { prop: 'BonusDamage' },
        // T3 "All Stakes are Blessed": the card's 3 stakes (StakeCount 3) less the final one, already blessed below T3
        hits: { const: 2 },
      },
      {
        // M52 / S9: the execute is not a kill: ExecuteThreshold % of max health as pure damage, once per cast, counted when the
        // input target health is at or below the threshold (the page checks after the hit, so this under-counts)
        kind: 'instant',
        id: 'execute',
        label: 'Execute (low health)',
        condition: IRA_EXECUTE,
        minTier: 0,
        citation: 'scaling',
        assumptions: [],
        approximate: true,
        damageType: 'pure',
        falloff: false,
        canCrit: false,
        critBonusPct: null,
        additiveAmpsApply: true,
        ignoresResist: true,
        ignoresAmps: true,
        amount: { const: 0 },
        hits: { const: 1 },
        amountPctOfHealth: { percent: { prop: 'ExecuteThreshold' }, of: 'max' },
      },
    ],
    modifiers: [],
    conditions: [
      {
        kind: 'context',
        id: IRA_EXECUTE,
        label: 'Target at or below Ira Domini\'s execute threshold',
        source: 'targetHealthPct',
        op: 'lte',
        threshold: { prop: 'ExecuteThreshold' },
      },
    ],
    modelNotes:
      'Counted: StakeCount (3) stakes of Damage (120 + 1.5 x weapon damage %) as bullet damage with a 30% headshot bonus (the page), every stake on the target; the blessed final stake\'s BonusDamage (95 + 3.6 per boon, +65 at T2) as pure damage, from T3 on every stake (AllStakesBlessed); and the execute, ExecuteThreshold (8)% of the target\'s max health as pure damage, once per cast when the target health setting is at or below 8% (the page checks after the hit, so a target the stakes push under 8% is not counted). BonusDamage\'s weapon_damage x1 entry is read as a marker with no effect (A16). The gun is locked for 3.6 s per cast (gate ruling S20, A167): the page\'s about 1 s weapon swap at each end and about 0.8 s stake reload between the 3 shots, with no shooting during them; the time spent aiming between stakes is not locked (the lower reading). As a channel (M49) the ability is cast only when casting raises the measured value. The execute compares at or below the threshold (lte, the execute pattern of S9). Not counted: T1 move speed; the bonus against vampires (BonusAmpToVampire).',
  },

  // ---------------------------------------------------------------- Rat King
  // Scrap Grenade: DamagePerShrapnel 60 + 0.6 x weapon_damage_increase per detonation; T3 BigExplosionDamage 275 + 1 x
  // weapon_damage_increase. Bullet damage only. S16: curated only if the page supports one target taking each detonation;
  // the page (rev 247406) says the grenade bounces towards enemies within 50.8 m, not that each detonation lands on one.
  ability_ratking_scrap_grenade: unmodelled(
    RAT_KING,
    'Not counted: every detonation (R5, gate ruling S16). DamagePerShrapnel (60 + 0.6 x weapon damage %, T2 +60) and the T3 BigExplosionDamage (275 + 1 x weapon damage %) are bullet damage, but neither the page nor the card says that one target takes each of the Detonations: the page says only that the grenade bounces towards enemies, not that every detonation catches the same one. The page also says the grenade takes conditional weapon-damage item bonuses (range, target health).',
  ),
  // Rat Swarm (R5): DamagePerBite is a clean spirit prop, but how many rats attach to one target (up to MaxRats; the
  // card says more rats bite faster) and how long they stay (AbilityDuration or the refreshed DebuffDuration) are in
  // neither the page nor the card, so the per-target bite count cannot be built without guessing.
  ability_ratking_ratnibble: unmodelled(
    RAT_KING,
    'Not counted: the bites. The per-target count (rats attached x bites per rat) is not given: neither the page nor the card says how many rats attach to one target or whether they stay for AbilityDuration or the refreshed DebuffDuration (R5, gate ruling S12; RatsAttached = 2 is in the data but defined nowhere). The bullet-resist cut per bite needs AE5.',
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
  // hit, which this row assumes) and a weapon-scaled ExplosionBulletDamage (70 + 1.4 x weapon_damage_increase, M54).
  ability_deadpack_rocketeer: {
    source: DANNY,
    damage: [
      spiritHit('explosion', 'Overheat explosion', 'ExplosionDamage', { approximate: true, assumptions: ['A153'] }),
      // the same explosion's weapon part (card type bullet_damage); Danny cannot crit (Weapon Damage page), falloff not stated
      weaponHit('explosion_bullet', 'Overheat explosion (weapon)', 'ExplosionBulletDamage', { approximate: true, assumptions: ['A153', 'A158'] }),
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One overheat explosion per cooldown hits the target for ExplosionDamage (spirit; the T3 +120 applies on a hero hit, which this row is) and ExplosionBulletDamage (70 + 1.4 x weapon damage %, bullet damage). Not counted: the T3 -50% lockout on a hero hit (a conditional cooldown cut, no engine addition planned yet).',
  },
  // Jettison Fuel: the spray is weapon DPS (DPS 30 + 0.8 x weapon_damage_increase, bullet); the backblast is spirit
  // (ScorchDamage 35 + 0.95 SP, T2 +60).
  ability_deadpack_flamethrower: {
    source: DANNY,
    // Not a channel for M49: the page's "being channeled" note is about grounded dashes only; nothing says Danny cannot shoot.
    damage: [
      {
        // the spray: DPS (30 + 0.8 x weapon_damage_increase, card type bullet_damage) every TickRate for AbilityDuration; the
        // page: its weapon damage applies on-hit and build-up effects. Danny cannot crit; falloff not stated.
        // ASSUMPTION(A140): the target stays in the spray for the whole AbilityDuration.
        kind: 'dot',
        id: 'spray',
        label: 'Fuel spray',
        condition: null,
        minTier: 0,
        citation: 'weapon_damage',
        assumptions: ['A140', 'A158'],
        approximate: true,
        damageType: 'bullet',
        falloff: false,
        canCrit: false,
        critBonusPct: null,
        additiveAmpsApply: false,
        dps: { prop: 'DPS' },
        duration: { prop: 'AbilityDuration' },
        tickInterval: { prop: 'TickRate' },
      },
      spiritHit('backblast', 'Backblast', 'ScorchDamage', { approximate: true, assumptions: ['A153'] }),
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'The spray deals DPS (30 + 0.8 x weapon damage %, bullet damage) every TickRate for AbilityDuration, with the target in it throughout; the backblast hits the target once per cast for ScorchDamage (spirit). Not counted: the bullet-resist shred (BulletResistReduction) and the T2 fire-rate buff on a backblast hit (AE5); bullet procs the spray can trigger (the page: it applies on-hit and build-up effects).',
  },
  // Close The Deal: impact Damage 70 + 1 SP (T1 +90); fall DamagePerMeter 3 + 0.09 SP per meter (T3 +8); +55% to both below
  // 50% health (card). The fall stays out (S12).
  ability_deadpack_ultimate: {
    source: DANNY,
    damage: [
      {
        ...spiritHit('impact', 'Impact', 'Damage', { approximate: true }),
        // M51: card "Damage is increased to enemies under 50% health": +BonusDamagePercent% below LowHealthEnemyThresholdPct
        multipliers: [{ pct: { prop: 'BonusDamagePercent' }, condition: CTD_LOW_HEALTH, minTier: 0 }],
      },
    ],
    modifiers: [],
    conditions: [
      {
        kind: 'context',
        id: CTD_LOW_HEALTH,
        label: 'Target under Close The Deal\'s low-health threshold',
        source: 'targetHealthPct',
        op: 'lt',
        threshold: { prop: 'LowHealthEnemyThresholdPct' },
      },
    ],
    modelNotes:
      'The impact hits the target once per cast for Damage (spirit), +BonusDamagePercent (55)% when the target health setting is under LowHealthEnemyThresholdPct (50%). Not counted: the falling damage, DamagePerMeter per meter fallen (gate ruling S12: no fall height is given; MaxHeight is only a ceiling).',
  },

  // ---------------------------------------------------------------- Paradox
  // Time Wall (R4): buff-only. FriendlyBulletDamageBonus is weapon damage for bullets through the wall.
  citadel_ability_chrono_time_wall: unmodelled(
    PARADOX,
    'Not counted: the weapon-damage bonus for bullets fired through the wall (FriendlyBulletDamageBonus, a percent per the T2 text, for AbilityDuration). No damage of its own; a self/ally weapon buff waits for ability modifiers (AE5). The T3 charges (3, 2 s apart) are counted by the charges model (M53) but add nothing while the wall deals no damage.',
  ),
  // Kinetic Carbine (page rev 244420): one charged shot of spirit damage (card) whose size grows with charge time from
  // MinBonusBulletDamage to MaxBonusBulletDamage over MaxChargeDuration (2.5 s; the page: damage and time-stop scale with
  // charge time). Both props are weapon_power: per-bullet damage x burst x (1 + coef/100) (M54, S3). Crit: HeadshotBonus (%),
  // the Weapon Damage page's ability crit table (rev 246828). How long a cast is charged is the player's choice and neither page
  // nor card says Paradox cannot shoot while charging, so the uncharged figure is counted (the low end) with no weapon lock.
  citadel_ability_chrono_kinetic_carbine: {
    source: PARADOX,
    damage: [
      {
        kind: 'instant',
        id: 'shot',
        label: 'Carbine shot (uncharged)',
        condition: null,
        minTier: 0,
        citation: 'weapon_damage',
        // ASSUMPTION(A144): the low end of a charge-dependent amount; ASSUMPTION(A159): the weapon_power reading
        assumptions: ['A144', 'A159'],
        approximate: true,
        damageType: 'spirit',
        falloff: false,
        canCrit: true,
        critBonusPct: { prop: 'HeadshotBonus' },
        additiveAmpsApply: true,
        amount: { prop: 'MinBonusBulletDamage' },
        hits: { const: 1 },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: one shot per cast at the uncharged figure, MinBonusBulletDamage (per-bullet weapon damage x burst x 1.1), as spirit damage that crits for HeadshotBonus (14)%. Not counted: charging (up to MaxBonusBulletDamage, x 2.1, x 2.5 from T3, after MaxChargeDuration 2.5 s): how long a shot is charged is the player\'s choice, and the page does not say Paradox cannot shoot while charging (so no weapon lock either). Not counted: the time-stop and T2 move speed (no damage).',
  },
  // Paradoxical Swap: SwapDamage 150 + 1.1 SP, one spirit hit when the swap ends (the page). T3 +10 MaxHealthDamage.
  citadel_ability_chrono_swap: {
    source: PARADOX,
    // M49 + ASSUMPTION(A157): during the swap "neither Paradox nor her target(s) are able to perform any actions" (page, about
    // 1.25 s); the lock counts only the shortest swap, MinSwapTime (0.6 s).
    damage: [spiritHit('swap', 'Swap damage', 'SwapDamage', { approximate: true, assumptions: ['A157'], channelProp: 'MinSwapTime' })],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One spirit hit of SwapDamage when the swap ends (the page). Not counted: the T3 one-off MaxHealthDamage (10% of max health): the prop has no card type and neither page nor card names its damage type (gate ruling S11, R5).',
  },

  // ---------------------------------------------------------------- Wraith
  // Card Trick (R5 ruling): cards come from weapon and melee hits, not the 0.6 s cooldown; the auto row counted a card
  // every 0.6 s. Removed.
  citadel_ability_card_toss: unmodelled(
    WRAITH,
    'Not counted: the thrown cards. Cards are made by landing weapon and melee hits, not by the 0.6 s cooldown, so one card per cooldown over-counts (gate ruling R5). Its charges come from hits, not time (AbilityChargesConditionally), so the charges model (M53, gate ruling S6) does not apply; it waits for a card generation rate: the page builds it from the CardResource* props per bodyshot, headshot and melee, which needs a hit-rate model the engine does not have (gate ruling S12). The suit effects (Spade bonus damage, Diamond resist shred) are random per card.',
  ),
  // Full Auto (R4): a fire-rate buff and a per-bullet spirit proc, both for AbilityDuration after a cast.
  citadel_ability_wraith_rapidfire: unmodelled(
    WRAITH,
    'Not counted: the per-bullet spirit damage (MagicDamagePerBullet) for AbilityDuration after each cast needs a timed proc window (AE4); the fire-rate buff (BonusFireRate) needs ability modifiers (AE5).',
  ),
};
