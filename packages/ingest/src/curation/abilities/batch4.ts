/**
 * Ability curation, batch 4: batch 4 as proposed in docs/ability-effects.md (the "batch" column).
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
 *   - Edit only this file and packages/ingest/test/curation/abilities-batch4.test.ts (plus docs/ability-pass/batch4.md).
 *     Test with the helpers in packages/ingest/test/curation/ability-helpers.ts.
 *
 * Batch 4 (melee scales): Bebop, Drifter, Billy, Viscous, Yamato, Silver. Notes: docs/ability-pass/batch4.md (Stage 1) and
 * docs/ability-pass/stage2-batch45.md (Stage 2).
 * Stage 2: the `melee` and `heavy_melee` scales resolve (M54, gate ruling S1): a row whose amount is a melee-scaled prop gets
 * base + coef x the hero's light (or heavy) melee, so the melee parts are curated as `melee` rows (no crit, no falloff:
 * melee). Charges are automatic (M53): an ability with `AbilityCharges` >= 1 casts once per charge.
 * Assumption ids (docs/assumptions.md, assigned at integration, Task 11): AP1-AP6 are A136-A141; A151 is Hyper Beam's
 * close range.
 */
import type { Curation } from '../types.ts';

const page = (name: string, revid: number): Curation['source'] => ({
  page: name,
  url: `https://deadlock.wiki/${name}`,
  revid,
});

const BEBOP = page('Bebop', 247426);
const DRIFTER = page('Drifter', 244405);
const BILLY = page('Billy', 246716);
const VISCOUS = page('Viscous', 244430);
const YAMATO = page('Yamato', 244434);
const SILVER = page('Silver', 245338);

/** Shared fields of a plain spirit-damage profile: no falloff, no crit, additive amps apply. */
const SPIRIT = {
  condition: null,
  citation: 'spirit_power',
  damageType: 'spirit',
  falloff: false,
  canCrit: false,
  critBonusPct: null,
  additiveAmpsApply: true,
} as const;

/**
 * Shared fields of a melee-damage row (M54): the amount is a `melee` or `heavy_melee` scaled prop. Melee damage takes bullet
 * and melee resist (M8), does not crit and has no falloff; additive amps apply as on the hero's own melee (M5).
 */
const MELEE = {
  condition: null,
  citation: 'scaling',
  damageType: 'melee',
  falloff: false,
  canCrit: false,
  critBonusPct: null,
  additiveAmpsApply: true,
} as const;

/** A documented exception (R3/R4): no rows, no modifiers. */
function unmodelled(source: Curation['source'], modelNotes: string): Curation {
  return { source, damage: [], modifiers: [], conditions: [], modelNotes, modelStatus: 'unmodelled' };
}

export const ABILITY_BATCH_4: Record<string, Curation> = {
  // ---- Bebop (page rev 247426) ----

  // Exploding Uppercut: the hit on the launched target is UppercutDamage = 0.01 + 1 x light melee (melee scale, M54; card:
  // "Deal Melee Damage to nearby enemies"). The landing damage (LandingDamage) goes only to other enemies near the landing;
  // the page (rev 247426) says launched enemies do not take it.
  citadel_ability_uppercut: {
    source: BEBOP,
    damage: [
      {
        ...MELEE,
        kind: 'instant',
        id: 'uppercut',
        label: 'Uppercut',
        minTier: 0,
        assumptions: [],
        approximate: true,
        amount: { prop: 'UppercutDamage' },
        hits: { const: 1 },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the uppercut hit, UppercutDamage = 0.01 + 1 x light melee damage, as melee damage, once per cast. The landing damage (LandingDamage) hits only other enemies near the landing spot (the page: launched enemies do not take it), so it is out for one target. Not counted: T2 +30% weapon damage for 9 s after a hero hit (AE5). The fire-rate slow only affects the enemy (lane mode).',
  },

  // Hyper Beam: a channel (R6), a dot of DPS for AbilityChannelTime, dealt every Interval (0.1 s; the page: damage is dealt
  // in Interval steps). T2 adds 108 DPS. The beam follows Bebop's aim, so it is not a ground zone (R7).
  citadel_ability_bebop_laser_beam: {
    source: BEBOP,
    damage: [
      {
        ...SPIRIT,
        kind: 'dot',
        id: 'beam',
        label: 'Beam',
        minTier: 0,
        // ASSUMPTION(A139/A140/A151): the full channel, with the target in the beam for all of it and beyond the ~9 m close
        // area (page rev 247426) where damage drops to BeamCloseDamagePercent (75%).
        // M49 + ASSUMPTION(A157): "Channel a powerful torrent" (card): no shooting while the beam runs.
        assumptions: ['A139', 'A140', 'A151', 'A157'],
        approximate: false,
        dps: { prop: 'DPS' },
        duration: { prop: 'AbilityChannelTime' },
        tickInterval: { prop: 'Interval' },
        channel: true,
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Channelled beam: DPS per second, dealt every Interval for AbilityChannelTime, with the target in the beam for the whole channel. The page says damage within about 9 m of the beam arm is cut to BeamCloseDamagePercent (75%); the target is taken to be beyond that range (the 9 m is only on the page). The 1 s cast delay before the beam starts is not counted against the fight. T3 lifesteal is healing only.',
  },

  // ---- Drifter (page rev 244405) ----

  // Rend: the swipe's spirit damage is the prop BonusDamage (40 + 1.4 x SP, card type tech_damage; T1 +40). The close-range
  // melee bonus is the prop Damage (0 + 1.2 x light melee); T3 sets its melee coefficient to 0 (A6, scale-only Multiply) and
  // adds DamageHeavyMelee (0.55 x heavy melee). Card: "If the enemy is in close range, deal bonus Melee Damage"; the close
  // range is RangeForBonusDamage (8 m, label "Close Range"), a context condition on the input distance (M14).
  drifter_blood_blast: {
    source: DRIFTER,
    damage: [
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'swipe',
        label: 'Swipe',
        minTier: 0,
        assumptions: [],
        approximate: false,
        amount: { prop: 'BonusDamage' },
        hits: { const: 1 },
      },
      {
        ...MELEE,
        kind: 'instant',
        id: 'close_melee',
        label: 'Close-range melee bonus',
        condition: 'ability.drifter_blood_blast.close_range',
        minTier: 0,
        assumptions: [],
        approximate: false,
        // 0 from T3 (the T3 delta scales the melee coefficient by 0), when the heavy-melee row below takes over
        amount: { prop: 'Damage' },
        hits: { const: 1 },
      },
      {
        ...MELEE,
        kind: 'instant',
        id: 'close_heavy_melee',
        label: 'Close-range heavy melee bonus',
        condition: 'ability.drifter_blood_blast.close_range',
        minTier: 3,
        assumptions: [],
        approximate: false,
        amount: { prop: 'DamageHeavyMelee' },
        hits: { const: 1 },
      },
    ],
    modifiers: [],
    conditions: [
      {
        kind: 'context',
        id: 'ability.drifter_blood_blast.close_range',
        label: 'Target within Rend\'s close range',
        source: 'distance',
        op: 'lte',
        // a context threshold resolves with no ability stats (M14): 8 m, before any ability range bonus
        threshold: { prop: 'RangeForBonusDamage' },
      },
    ],
    modelNotes:
      'Counted: the cone swipe\'s spirit damage (BonusDamage, +40 at T1), one hit per cast; and, when the target is within RangeForBonusDamage (8 m; the build\'s distance setting), the bonus melee damage, Damage = 1.2 x light melee, from T3 DamageHeavyMelee = 0.55 x heavy melee instead (the light part is 0 from T3). The close range is read without ability range bonuses. The prop names are swapped against their meaning: BonusDamage is the base spirit hit and Damage the close-range melee bonus.',
  },

  // Bloodscent: a passive amp against low-health heroes and permanent weapon damage per isolated kill; no damage of its own.
  ability_drifter_hunger: unmodelled(
    DRIFTER,
    'Buff only (R4). Not counted: +AmpDamagePercent amplified damage against heroes below LowHealthThreshold health (T3 +12) and +WeaponDmgPerIsolationKill permanent weapon damage per isolated kill (AE5, ability modifiers; kill stacks would default to 0, A141). No damage of its own.',
  ),

  // ---- Billy (page rev 246716) ----

  // Bashdown: the shockwave's spirit damage is the prop Damage (35 + 1.1 x SP, card type tech_damage), a separate component
  // from the bat slam's melee damage (MeleeDamage = 0.9 x light melee; T3 scales that coefficient by 0 and adds
  // HeavyMeleeDamage = 0.5 x heavy melee). Card: "Slam your bat into the ground, Pulling enemies down and dealing Melee Damage".
  // T2 +1 charge (AbilityCharges 2, 8 s apart; T3 5 s): automatic (M53), each cast locks the weapon (M49).
  ability_punkgoat_ult: {
    source: BILLY,
    damage: [
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'shockwave',
        label: 'Shockwave',
        minTier: 0,
        // ASSUMPTION(A138): the shockwave hits the target pulled down by the slam, once per cast.
        // M49 + ASSUMPTION(A157): the minimum cast time AbilityChannelTime (0.3 s, page) is a channel: no shooting during it.
        assumptions: ['A138', 'A157', 'A166'], // A166: each charge's cast counts on the target (S24)
        approximate: false,
        amount: { prop: 'Damage' },
        hits: { const: 1 },
        channel: { duration: { prop: 'AbilityChannelTime' } },
      },
      {
        ...MELEE,
        kind: 'instant',
        id: 'slam',
        label: 'Bat slam',
        minTier: 0,
        assumptions: ['A166'],
        approximate: false,
        // 0 from T3 (the T3 delta scales the melee coefficient by 0), when the heavy-melee row below takes over
        amount: { prop: 'MeleeDamage' },
        hits: { const: 1 },
      },
      {
        ...MELEE,
        kind: 'instant',
        id: 'heavy_slam',
        label: 'Bat slam (heavy melee)',
        minTier: 3,
        assumptions: ['A166'],
        approximate: false,
        amount: { prop: 'HeavyMeleeDamage' },
        hits: { const: 1 },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the bat slam\'s melee damage, MeleeDamage = 0.9 x light melee, from T3 HeavyMeleeDamage = 0.5 x heavy melee instead (the light part is 0 from T3), and the shockwave\'s spirit damage (Damage), one hit each per cast. From T2 the second charge is cast too (charges, M53); each cast locks the weapon for AbilityChannelTime. Holding the slam longer (up to 1 s, the page) is not counted.',
  },

  // Blasted: wrecked (bullet damage amp on the target after a melee hit) and ammo/health on melee; no damage of its own.
  ability_punkgoat_blasted: unmodelled(
    BILLY,
    'Buff only (R4). Not counted: wrecked, +BulletDamageAmp bullet damage taken for BulletDamageAmpDuration after a melee hit (T2 +7) (AE5, ability modifiers). Bonus health and ammo restored on melee hits are not damage. No damage of its own.',
  ),

  // ---- Viscous (page rev 244430) ----

  // Puddle Punch: Damage = 20 + 0.6 x light melee (T1 +20), dealt as melee damage (card: "Punching an enemy deals Melee
  // Damage"; the page calls 20 the non-melee base). T3 adds -40 to Damage and scales its melee coefficient by 0 (A6, S8), so
  // Damage is 0 from T3, and adds DamageHeavyMelee = 40 + 0.6 x heavy melee. T1 +1 charge (1.7 s apart): automatic (M53).
  viscous_telepunch: {
    source: VISCOUS,
    damage: [
      {
        ...MELEE,
        kind: 'instant',
        id: 'punch',
        label: 'Punch',
        minTier: 0,
        assumptions: ['A166'], // ASSUMPTION(A166): each charge's punch counts on the target (S24)
        approximate: false,
        // 0 from T3, when the heavy-melee row below takes over
        amount: { prop: 'Damage' },
        hits: { const: 1 },
      },
      {
        ...MELEE,
        kind: 'instant',
        id: 'heavy_punch',
        label: 'Punch (heavy melee)',
        minTier: 3,
        assumptions: ['A166'],
        approximate: false,
        amount: { prop: 'DamageHeavyMelee' },
        hits: { const: 1 },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the punch as melee damage, Damage = 20 + 0.6 x light melee (+20 at T1), from T3 DamageHeavyMelee = 40 + 0.6 x heavy melee instead (the T3 delta adds -40 to Damage and scales its melee coefficient by 0, so the light punch is 0 from T3). From T1 the second charge is cast too (charges, M53). Not counted: T2 lifesteal (healing). The page\'s "about 60% more damage at T3" is not reproduced by the data (about 41% at 0 boons, no items).',
  },

  // ---- Yamato (page rev 244434) ----

  // Power Slash: FullChargeDamage (card type tech_damage) at full charge; the page lists 30% and 50% stages before 1.4 s.
  citadel_ability_power_slash: {
    source: YAMATO,
    damage: [
      {
        ...SPIRIT,
        kind: 'instant',
        id: 'slash',
        label: 'Full charge slash',
        minTier: 0,
        // ASSUMPTION(A139): charged to the end (1.4 s, the page's 100% stage).
        // M49 + ASSUMPTION(A157): "Channel to increase damage over 1.4 seconds" (card): no shooting for AbilityCastDelay.
        assumptions: ['A139', 'A157'],
        approximate: false,
        amount: { prop: 'FullChargeDamage' },
        hits: { const: 1 },
        channel: { duration: { prop: 'AbilityCastDelay' } },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'One fully charged slash per cast (FullChargeDamage, T3 +150 and more spirit scaling). The page\'s earlier stages (ShortChargeDamagePct, MediumChargeDamagePct) are not used: the charge runs to the end.',
  },

  // Flying Slash: Damage = 0 + 1.2 x light melee on arrival (card: "dealing Melee Damage ... when you arrive"). T3: 2 charges,
  // 5 s apart (page; AbilityCharges and AbilityCooldownBetweenCharge as T3 deltas): automatic (M53).
  citadel_ability_flying_strike: {
    source: YAMATO,
    damage: [
      {
        ...MELEE,
        kind: 'instant',
        id: 'slash',
        label: 'Arrival slash',
        minTier: 0,
        assumptions: ['A166'], // ASSUMPTION(A166): each charge's slash counts on the target (S24)
        approximate: true,
        amount: { prop: 'Damage' },
        hits: { const: 1 },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the arrival slash, Damage = 1.2 x light melee, as melee damage, once per cast; from T3 the second charge (5 s after the first) is cast too (charges, M53). Not counted: T2 +SpiritBonus spirit power for BuffDuration after the slash (AE5). Breaking the tether early deals no damage (the page); the flight is taken to arrive.',
  },

  // ---- Silver (page rev 245338) ----

  // Slam Fire: a weapon-fire ability. Its prop Damage (40, no scaling) is unexplained by page and card (escalated, unruled).
  ability_werewolf_unloadgun: unmodelled(
    SILVER,
    'Not counted: the next MaxShots shots fire faster (BonusFireRate) and add CurrentHealthDamagePercentage of the target\'s current health as weapon damage (AE3, weapon-fire ability; the percent-of-health part is left with it, gate ruling S12); T1 +BaseAttackDamagePercent weapon damage while active (AE5); T3 +BonusCurrentHealthDamagePercentage when every shot hits (AE10). The prop Damage (40, no scaling) is unexplained by the page and the card, so it is not counted (R5).',
  ),

  // Boot Kick: the kick is Damage = 0.9 x light melee (M54). The page (rev 245338) says the kick is melee damage despite the
  // card's spirit icon (card type tech_damage); only the bonus on a marked target is spirit. That BonusDamage has no settled
  // trigger (gate ruling S12), so it stays out.
  ability_werewolf_kickflip: {
    source: SILVER,
    damage: [
      {
        ...MELEE,
        kind: 'instant',
        id: 'kick',
        label: 'Kick',
        minTier: 0,
        assumptions: [],
        approximate: true,
        amount: { prop: 'Damage' },
        hits: { const: 1 },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the kick, Damage = 0.9 x light melee, as melee damage (the page: the kick is melee damage despite the card\'s spirit icon), once per cast. Not counted: BonusDamage, the spirit damage on a marked target (T3 +80): neither page nor card says whether the kick itself or Silver\'s next hit within MarkDuration triggers it (R5, gate ruling S12). T3\'s cut to the kicked enemy\'s damage is lane mode only.',
  },
};
