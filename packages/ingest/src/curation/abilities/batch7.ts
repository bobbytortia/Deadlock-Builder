/**
 * Ability curation, batch 7: the mis-modelled `auto` abilities (R9).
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
 *   - Edit only this file and packages/ingest/test/curation/abilities-batch7.test.ts (plus docs/ability-pass/batch7.md).
 *     Test with the helpers in packages/ingest/test/curation/ability-helpers.ts.
 *
 * Batch 7 curates three of its eleven abilities (Pulse Grenade, Baba's Brew, Crow Familiar). The other eight keep their
 * automatic rows; docs/ability-pass/batch7.md says why for each.
 *
 * Stage 2 (docs/plans/2026-12-03-ability-pass-stage2.md, Task 7): Rake gains its missing-health part (S10). The other auto
 * abilities whose numbers change through charges (M53) or weapon and melee scales (M54) were checked and left auto;
 * docs/ability-pass/stage2-batch67.md gives the evidence for each.
 *
 * Task 8 (gate ruling S23): the hero pages missing from the cache were read (Holliday rev 244410, Paige 244419, Infernus
 * 246771, Kelvin 245410, Calico 244403). None says that Powder Keg, Bounce Pad, Bookwyrm, Napalm, Flame Dash or Frost Grenade
 * only refreshes on a target hit by two charges, so they stay auto and are counted per charge (S24, A166 on their auto rows).
 * Leaping Slash's auto row (ImpactDamage, melee, 10 + 0.8 x light melee) matches the page ("base damage (non-melee scaling)
 * is ImpactDamage"; the dash stops at the first hero hit): left auto.
 */
import type { Curation } from '../types.ts';

export const ABILITY_BATCH_7: Record<string, Curation> = {
  /**
   * Pulse Grenade (Paradox, slot 1; page Paradox rev 244420). The auto row counted one `PulseDamage` hit per cast. The
   * grenade stops where it lands (or where it touches an enemy in flight) and pulses every `PulseInterval` for
   * `AbilityDuration`, each pulse dealing `PulseDamage`. Base 3.2 s ÷ 0.8 s = 4 pulses, matching the page's duration note;
   * T3 adds 1.6 s (6 pulses). It is a fixed area the target can leave, so a zone (M42).
   */
  citadel_ability_chrono_pulse_grenade: {
    source: { page: 'Paradox', url: 'https://deadlock.wiki/Paradox', revid: 244420 },
    damage: [
      {
        kind: 'pulse',
        id: 'pulses',
        label: 'Pulses',
        condition: null,
        minTier: 0,
        citation: 'spirit_power',
        // ASSUMPTION(A154): floor(duration ÷ interval) pulses, as a ground area (the engine adds A5 and A134).
        assumptions: ['A154'],
        approximate: true,
        damageType: 'spirit',
        falloff: false,
        canCrit: false,
        critBonusPct: null,
        additiveAmpsApply: true,
        perPulse: { prop: 'PulseDamage' },
        interval: { prop: 'PulseInterval' },
        duration: { prop: 'AbilityDuration' },
        zone: true,
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Spirit damage every PulseInterval for AbilityDuration (4 pulses at base, 6 with T3), as a ground area: in a fight only the pulses while the target stays in it count (M42). Not counted: the damage amp each pulse stacks on the target for Paradox (DamageAmplificationPerStack per pulse for DebuffDuration, T3 +4 per stack) (AE5). The page says any ability duration bonus adds a pulse; the engine counts floor(duration ÷ interval), so a small duration bonus adds none (understates).',
  },

  /**
   * Baba's Brew (Baba, slot 3; page Baba rev 245406). The brew cycles in a random order between a barrier, a silence and
   * a burn (each window `BarrierWindow`/`SilenceWindow`/`FireWindow`), and the throw applies whichever is current. The auto
   * burn DoT counted on every cast; it now sits behind a toggle, default on. The burn is a debuff applied by the splash
   * (like the silence and the barrier, each with its own duration), not a ground area, so no zone.
   */
  ability_baba_hexing_brew: {
    source: { page: 'Baba', url: 'https://deadlock.wiki/Baba', revid: 245406 },
    damage: [
      {
        kind: 'dot',
        id: 'burn',
        label: 'Burn',
        condition: 'ability.ability_baba_hexing_brew.burn_brew',
        minTier: 0,
        citation: 'spirit_power',
        // ASSUMPTION(A155): the burn brew (toggle, default on); a debuff from the throw, not a ground area.
        // M49 + ASSUMPTION(A157): "Baba cannot shoot ... while brewing" (page); the lock is the brew's AbilityChannelTime (1 s).
        assumptions: ['A155', 'A157'],
        approximate: true,
        damageType: 'spirit',
        falloff: false,
        canCrit: false,
        critBonusPct: null,
        additiveAmpsApply: true,
        dps: { prop: 'DamagePerSecond' },
        duration: { prop: 'BurnDuration' },
        tickInterval: null, // the page and props give no tick rate: continuous, as the auto row
        channel: { duration: { prop: 'AbilityChannelTime' } },
      },
    ],
    modifiers: [],
    conditions: [
      {
        kind: 'toggle',
        id: 'ability.ability_baba_hexing_brew.burn_brew',
        label: 'Brew thrown while it is on the burn',
        default: true,
      },
    ],
    modelNotes:
      'The brew cycles at random between a barrier, a silence and a burn, and only the burn deals damage; the burn (DamagePerSecond for BurnDuration) is counted when the toggle is on (default on: the player can hold the brew on the burn). Not counted: the burn\'s spirit resist reduction (SpiritResistReduction) (AE5). No tick rate is given, so the burn is continuous.',
  },

  /**
   * Crow Familiar (Vindicta, slot 3; page Vindicta rev 244428). The auto impact row stays; the bleed is added: each
   * `TickRate` (1 s) takes `DotHealthPercent` of the target's current health for `DebuffDuration` (5 s; T2 +0.5%, T3 +2 s).
   * With a 1 s tick the per-tick % equals the per-second % the profile takes. "Current health" each tick is read as the
   * health left, compounding as Decay (M25).
   */
  citadel_ability_hornet_sting: {
    source: { page: 'Vindicta', url: 'https://deadlock.wiki/Vindicta', revid: 244428 },
    damage: [
      {
        kind: 'instant',
        id: 'impact_damage',
        label: 'Impact Damage',
        condition: null,
        minTier: 0,
        citation: 'spirit_power',
        assumptions: [],
        approximate: false,
        damageType: 'spirit',
        falloff: false,
        canCrit: false,
        critBonusPct: null,
        additiveAmpsApply: true,
        amount: { prop: 'ImpactDamage' },
        hits: { const: 1 },
      },
      {
        kind: 'percent_health',
        id: 'bleed',
        label: 'Bleed',
        condition: null,
        minTier: 0,
        citation: 'spirit_power',
        // ASSUMPTION(A28): non-lethal floor ignored; the base is the target's health when the bleed starts.
        // ASSUMPTION(A156): DotHealthPercent of current health per 1 s tick, compounding (as M25).
        assumptions: ['A28', 'A156'],
        approximate: true,
        damageType: 'spirit',
        falloff: false,
        canCrit: false,
        critBonusPct: null,
        additiveAmpsApply: true,
        percentPerSecond: { prop: 'DotHealthPercent' }, // per tick; TickRate is 1 s, so the same per second
        of: 'current',
        duration: { prop: 'DebuffDuration' },
        tickInterval: { prop: 'TickRate' },
        compounding: true,
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Impact hit (ImpactDamage) plus a bleed of DotHealthPercent of the target\'s current health every TickRate (1 s) for DebuffDuration, each tick taken from the health left (compounding, as M25). The bleed\'s base is the health before the impact hit lands (A28). Not counted: the bullet and spirit resist reductions on the target (BulletResistReduction, TechArmorDamageReduction) (AE5).',
  },

  /**
   * Rake (Mina, slot 1; page Mina rev 245411). Stage 2 (gate ruling S10). The auto row counted only `Damage`. The card: the
   * slash deals spirit damage that grows with the target's missing health, `MissingHealthDamagePercentage` ("Missing Health
   * Damage", card type spirit; T3 +7). Curated as the auto hit restated plus a second spirit hit of that percentage of the
   * target's missing health (M52 `of: 'missing'`), 0 at the default 100% target health. Not charged.
   */
  ability_vampirebat_steallife: {
    source: { page: 'Mina', url: 'https://deadlock.wiki/Mina', revid: 245411 },
    damage: [
      {
        kind: 'instant',
        id: 'damage',
        label: 'Damage',
        condition: null,
        minTier: 0,
        citation: 'spirit_power',
        assumptions: [],
        approximate: false,
        damageType: 'spirit',
        falloff: false,
        canCrit: false,
        critBonusPct: null,
        additiveAmpsApply: true,
        amount: { prop: 'Damage' },
        hits: { const: 1 },
      },
      {
        kind: 'instant',
        id: 'missing_health',
        label: 'Missing health damage',
        condition: null,
        minTier: 0,
        citation: 'spirit_power',
        // ASSUMPTION(A165): the card gives the percentage and says the damage grows with missing health; that it is this
        // percentage of the target's max minus current health, added to the slash, is the card's reading with no worked
        // number on the page
        assumptions: ['A165'],
        approximate: true,
        damageType: 'spirit',
        falloff: false,
        canCrit: false,
        critBonusPct: null,
        additiveAmpsApply: true,
        amount: { const: 0 }, // not read: amountPctOfHealth replaces it (M52)
        hits: { const: 1 },
        amountPctOfHealth: { percent: { prop: 'MissingHealthDamagePercentage' }, of: 'missing' },
      },
    ],
    modifiers: [],
    conditions: [],
    modelNotes:
      'Counted: the slash, one spirit hit of Damage (T1 +60), plus MissingHealthDamagePercentage% (T3 +7) of the target\'s missing health as spirit damage (card type spirit), so 0 at full health (gate ruling S10, M52). Not counted: the execute of non-heroes below TrooperExecuteThreshold (heroes only here); the heal per kill and the float are not damage.',
  },
};
