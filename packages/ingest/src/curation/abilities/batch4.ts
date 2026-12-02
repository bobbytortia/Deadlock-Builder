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
 * Batch 4 (melee scales): Bebop, Drifter, Billy, Viscous, Yamato, Silver. Notes: docs/ability-pass/batch4.md.
 * Melee-scaled parts (`melee`, `heavy_melee` scale types) wait for AE2. A melee-scaled amount is never curated as its flat
 * base alone; only a separate spirit component (its own prop, card type tech_damage) is curated now.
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

/** A documented exception (R3/R4): no rows, no modifiers. */
function unmodelled(source: Curation['source'], modelNotes: string): Curation {
  return { source, damage: [], modifiers: [], conditions: [], modelNotes, modelStatus: 'unmodelled' };
}

export const ABILITY_BATCH_4: Record<string, Curation> = {
  // ---- Bebop (page rev 247426) ----

  // Exploding Uppercut: the hit on the launched target is UppercutDamage = 0.01 + 1 x light melee (melee scale, AE2). The
  // landing damage (LandingDamage) goes only to other enemies near the landing; the page says launched enemies do not take it.
  citadel_ability_uppercut: unmodelled(
    BEBOP,
    'Not counted: the uppercut hit, UppercutDamage, is 0.01 + 1 x light melee damage (AE2, melee scale). The landing damage (LandingDamage) hits only other enemies near the landing spot (the page: launched enemies do not take it), so it is out for one target. Not counted: T2 +30% weapon damage for 9 s after a hero hit (AE5). The fire-rate slow only affects the enemy (lane mode).',
  ),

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
  // melee part is the prop Damage (0 + 1.2 x light melee; T3 swaps it for DamageHeavyMelee, 0.55 x heavy melee): AE2.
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
        approximate: true,
        amount: { prop: 'BonusDamage' },
        hits: { const: 1 },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the cone swipe\'s spirit damage (BonusDamage, +40 at T1), one hit per cast. Not counted: the bonus melee damage within RangeForBonusDamage (8 m), Damage = 1.2 x light melee, or from T3 DamageHeavyMelee = 0.55 x heavy melee (AE2, melee scales). The prop names are swapped against their meaning: BonusDamage is the base spirit hit and Damage the close-range melee bonus.',
  },

  // Bloodscent: a passive amp against low-health heroes and permanent weapon damage per isolated kill; no damage of its own.
  ability_drifter_hunger: unmodelled(
    DRIFTER,
    'Buff only (R4). Not counted: +AmpDamagePercent amplified damage against heroes below LowHealthThreshold health (T3 +12) and +WeaponDmgPerIsolationKill permanent weapon damage per isolated kill (AE5, ability modifiers; kill stacks would default to 0, A141). No damage of its own.',
  ),

  // ---- Billy (page rev 246716) ----

  // Bashdown: the shockwave's spirit damage is the prop Damage (35 + 1.1 x SP, card type tech_damage), a separate component
  // from the bat slam's melee damage (MeleeDamage = 0.9 x light melee; T3 HeavyMeleeDamage = 0.5 x heavy melee): AE2.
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
        assumptions: ['A138', 'A157'],
        approximate: true,
        amount: { prop: 'Damage' },
        hits: { const: 1 },
        channel: { duration: { prop: 'AbilityChannelTime' } },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the shockwave\'s spirit damage (Damage), one hit per cast. Not counted: the bat slam\'s melee damage, MeleeDamage = 0.9 x light melee, or from T3 HeavyMeleeDamage = 0.5 x heavy melee (AE2, melee scales). Not counted: the second charge from T2 (AE6); one cast per cooldown (R8).',
  },

  // Blasted: wrecked (bullet damage amp on the target after a melee hit) and ammo/health on melee; no damage of its own.
  ability_punkgoat_blasted: unmodelled(
    BILLY,
    'Buff only (R4). Not counted: wrecked, +BulletDamageAmp bullet damage taken for BulletDamageAmpDuration after a melee hit (T2 +7) (AE5, ability modifiers). Bonus health and ammo restored on melee hits are not damage. No damage of its own.',
  ),

  // ---- Viscous (page rev 244430) ----

  // Puddle Punch: Damage = 20 + 0.6 x light melee, dealt as melee damage (the page calls 20 the non-melee base). It has no
  // separate spirit part, so nothing is curated (AE2). T3 adds -40 to Damage and scales its melee coefficient by 0 (A6, S8).
  viscous_telepunch: unmodelled(
    VISCOUS,
    'Not counted: the punch, Damage = 20 + 0.6 x light melee as melee damage (T1 +20), from T3 DamageHeavyMelee = 40 + 0.6 x heavy melee (AE2, melee scales). It has no separate spirit part, so its flat base alone is not counted. Not counted: the second charge from T1 (AE6). From T3 the light-melee Damage is 0 (the T3 delta adds -40 to 20 + 20 and scales the melee coefficient by 0; A6, scale-only Multiply), so only the heavy-melee punch remains.',
  ),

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

  // Flying Slash: Damage = 0 + 1.2 x light melee on arrival, nothing else.
  citadel_ability_flying_strike: unmodelled(
    YAMATO,
    'Not counted: the arrival slash, Damage = 1.2 x light melee (AE2, melee scale); it has no spirit part. Not counted: T2 +SpiritBonus spirit power for BuffDuration after the slash (AE5) and T3 extra charges (AE6).',
  ),

  // ---- Silver (page rev 245338) ----

  // Slam Fire: a weapon-fire ability. Its prop Damage (40, no scaling) is unexplained by page and card (escalated, unruled).
  ability_werewolf_unloadgun: unmodelled(
    SILVER,
    'Not counted: the next MaxShots shots fire faster (BonusFireRate) and add CurrentHealthDamagePercentage of the target\'s current health as weapon damage (AE3, weapon-fire ability; AE10, percent-of-health hits); T1 +BaseAttackDamagePercent weapon damage while active (AE5); T3 +BonusCurrentHealthDamagePercentage when every shot hits (AE10). The prop Damage (40, no scaling) is unexplained by the page and the card, so it is not counted (R5).',
  ),

  // Boot Kick: the kick is Damage = 0.9 x light melee (AE2). The spirit BonusDamage on a marked target has no settled trigger.
  ability_werewolf_kickflip: unmodelled(
    SILVER,
    'Not counted: the kick, Damage = 0.9 x light melee (AE2, melee scale; the page: the kick is melee damage despite the card\'s spirit icon). Not counted: BonusDamage, the spirit damage on a marked target (T3 +80): neither page nor card says whether the kick itself or Silver\'s next hit within MarkDuration triggers it (R5, escalated). T3\'s cut to the kicked enemy\'s damage is lane mode only.',
  ),
};
