/**
 * Ability pass Stage 2, Task 2: a copy of the dataset where Infernus's abilities use every new row form, for the M40 bound
 * tests (`soundness.test.ts`, `bound-property.test.ts`). Synthetic props, chosen so each form matters:
 * - Incendiary Projectile (slot 1): M50 product `Damage` (40 + 0.6 SP) × `Hits` (3, +1 at T2); an M51 bonus of `BonusPct`
 *   (20 + 0.1 SP, +10 at T1) below 50% target health (context), and +15% from T2 (const, no condition).
 * - Flame Dash (slot 2): dot with dps = M50 product `DPS` × 1.5, an M51 bonus (`BonusPct` 25, toggle default on); and an M52
 *   instant of `HealthPct` (4 + 0.02 SP) % of max health.
 * - Fire Bomb (slot 4): M51 health scaling from `Damage` at ≥ 100% to `MaxDamage` (300 + 2 SP) at ≤ 30%; an M52 execute
 *   (100% of current health, pure, no resist or amps) at or below `ExecuteThreshold` (25%) target health.
 */
import type { Ability, ConditionDef, Dataset, DamageProfile, Prop } from '@dbm/schema';

export const FORMS_HERO = 'hero_inferno';

export const prop = (key: string, base: number, spirit = 0): Prop => ({
  key, unit: 'flat', label: null, cardType: null, conditional: false,
  value: { base, scales: spirit === 0 ? [] : [{ type: 'spirit', coef: spirit, multiply: false }] },
});
const common = {
  minTier: 0, citation: null, assumptions: [] as string[], approximate: false, falloff: false, canCrit: false, critBonusPct: null,
  additiveAmpsApply: true,
};

/** Applies `f` to the ability `key` of a structured copy of `ds`. */
export function mapAbility(ds: Dataset, key: string, f: (a: Ability) => void): Dataset {
  const out = { ...ds, abilities: ds.abilities.map((a) => (a.key === key ? structuredClone(a) : a)) } as Dataset;
  f(out.abilities.find((a) => a.key === key)!);
  return out;
}

export function withAbilityForms(ds: Dataset): Dataset {
  let out = mapAbility(ds, 'ability_incendiary_projectile', (a) => {
    const low = `ability.${a.key}.low_health`;
    a.props = { ...a.props, Hits: prop('Hits', 3), BonusPct: prop('BonusPct', 20, 0.1) };
    a.upgrades[0]!.deltas.BonusPct = { op: 'add', value: 10, scales: [] };
    a.upgrades[1]!.deltas.Hits = { op: 'add', value: 1, scales: [] };
    a.conditions = [{ kind: 'context', id: low, label: 'Target at or below 50% health', source: 'targetHealthPct', op: 'lte', threshold: { const: 50 } } as ConditionDef];
    a.damage = [{
      ...common, id: 'damage', label: 'Damage', damageType: 'spirit', condition: null, kind: 'instant',
      amount: { product: [{ prop: 'Damage' }, { prop: 'Hits' }] }, hits: { const: 1 },
      multipliers: [{ pct: { prop: 'BonusPct' }, condition: low, minTier: 0 }, { pct: { const: 15 }, condition: null, minTier: 2 }],
    } as DamageProfile];
  });
  out = mapAbility(out, 'ability_flame_dash', (a) => {
    const on = `ability.${a.key}.empowered`;
    a.props = { ...a.props, BonusPct: prop('BonusPct', 25), HealthPct: prop('HealthPct', 4, 0.02) };
    a.conditions = [{ kind: 'toggle', id: on, label: 'Empowered', default: true } as ConditionDef];
    a.damage = [
      {
        ...common, id: 'dps', label: 'Damage Per Second', damageType: 'spirit', condition: null, kind: 'dot',
        dps: { product: [{ prop: 'DPS' }, { const: 1.5 }] }, duration: { prop: 'AbilityDuration' }, tickInterval: { prop: 'TickRate' },
        multipliers: [{ pct: { prop: 'BonusPct' }, condition: on, minTier: 0 }],
      } as DamageProfile,
      {
        ...common, id: 'pct_hit', label: 'Health hit', damageType: 'spirit', condition: null, kind: 'instant',
        amount: { const: 0 }, hits: { const: 1 }, amountPctOfHealth: { percent: { prop: 'HealthPct' }, of: 'max' },
      } as DamageProfile,
    ];
  });
  out = mapAbility(out, 'ability_fire_bomb', (a) => {
    const exec = `ability.${a.key}.execute`;
    a.props = { ...a.props, MaxDamage: prop('MaxDamage', 300, 2), ExecuteThreshold: prop('ExecuteThreshold', 25) };
    a.conditions = [{ kind: 'context', id: exec, label: 'Target at or below the execute threshold', source: 'targetHealthPct', op: 'lte', threshold: { prop: 'ExecuteThreshold' } } as ConditionDef];
    a.damage = [
      {
        ...common, id: 'damage', label: 'Damage', damageType: 'spirit', condition: null, kind: 'instant',
        amount: { prop: 'Damage' }, hits: { const: 1 },
        healthScaling: { maxAmount: { prop: 'MaxDamage' }, fromPct: { const: 100 }, toPct: { const: 30 } },
      } as DamageProfile,
      {
        ...common, id: 'execute', label: 'Execute', damageType: 'pure', condition: exec, kind: 'instant', ignoresResist: true,
        ignoresAmps: true, amount: { const: 0 }, hits: { const: 1 }, amountPctOfHealth: { percent: { const: 100 }, of: 'current' },
      } as DamageProfile,
    ];
  });
  return out;
}

/**
 * Ability pass Stage 2, Task 3 (M53): a copy of the dataset where Pocket's first three abilities use charges, for the M40 bound
 * tests. Synthetic props and rows, chosen so the charges matter in a 10–30 s window:
 * - Barrage (slot 1): its own instant row; `AbilityCharges` 2 (`max_charges` scale) +1 at T2, `AbilityCooldownBetweenCharge` 2.
 * - Plasma Flux (slot 2): a channel dot (`channel: true`, the weapon is locked while it runs) of `BeamDPS` (30 + 0.3 SP) for
 *   `ChannelTime` (2 s, duration scale); charged only from T1 (`AbilityCharges` +2 as an upgrade delta, no `max_charges` scale,
 *   as Flame Dash), gap 4 from T1.
 * - Pulse (slot 3): a zone dot (`AreaDPS` 40 + 0.5 SP for `AreaDuration` 6 s, duration scale) and an instant (`Damage`) whose
 *   +50% bonus is gated by a zone toggle (default on) that this ability owns; `AbilityCharges` 3 (`max_charges`), gap 1.
 */
export const CHARGES_HERO = 'hero_synth';

const charges = (base: number, scaled: boolean): Prop => ({
  key: 'AbilityCharges', unit: 'count', label: null, cardType: null, conditional: false,
  value: { base, scales: scaled ? [{ type: 'max_charges', coef: 1, multiply: false }] : [] },
});
const gap = (base: number): Prop => ({
  key: 'AbilityCooldownBetweenCharge', unit: 'seconds', label: null, cardType: null, conditional: false,
  value: { base, scales: [{ type: 'charge_cooldown', coef: 1, multiply: false }] },
});
const scaled = (key: string, base: number, type: 'duration' | 'spirit', coef: number): Prop => ({
  key, unit: 'flat', label: null, cardType: null, conditional: false, value: { base, scales: [{ type, coef, multiply: false }] },
});

export function withChargedForms(ds: Dataset): Dataset {
  let out = mapAbility(ds, 'synth_barrage', (a) => {
    a.props = { ...a.props, AbilityCharges: charges(2, true), AbilityCooldownBetweenCharge: gap(2) };
    a.upgrades[1]!.deltas.AbilityCharges = { op: 'add', value: 1, scales: [] };
  });
  out = mapAbility(out, 'synth_plasma_flux', (a) => {
    a.props = { ...a.props, BeamDPS: scaled('BeamDPS', 30, 'spirit', 0.3), ChannelTime: scaled('ChannelTime', 2, 'duration', 1) };
    a.upgrades[0]!.deltas.AbilityCharges = { op: 'add', value: 2, scales: [] };
    a.upgrades[0]!.deltas.AbilityCooldownBetweenCharge = { op: 'add', value: 4, scales: [] };
    a.damage = [{
      ...common, id: 'beam', label: 'Beam', damageType: 'spirit', condition: null, kind: 'dot', channel: true,
      dps: { prop: 'BeamDPS' }, duration: { prop: 'ChannelTime' }, tickInterval: null,
    } as DamageProfile];
  });
  out = mapAbility(out, 'synth_pulse', (a) => {
    const zone = `ability.${a.key}.in_area`;
    a.props = {
      ...a.props, AbilityCharges: charges(3, true), AbilityCooldownBetweenCharge: gap(1),
      AreaDPS: scaled('AreaDPS', 40, 'spirit', 0.5), AreaDuration: scaled('AreaDuration', 6, 'duration', 1),
    };
    a.conditions = [{ kind: 'toggle', id: zone, label: 'Target stands in the area', default: true, zone: true } as ConditionDef];
    a.damage = [
      {
        ...common, id: 'area', label: 'Area', damageType: 'spirit', condition: null, kind: 'dot', zone: true,
        dps: { prop: 'AreaDPS' }, duration: { prop: 'AreaDuration' }, tickInterval: null,
      } as DamageProfile,
      {
        ...common, id: 'damage', label: 'Damage', damageType: 'spirit', condition: null, kind: 'instant', amount: { prop: 'Damage' },
        hits: { const: 1 }, multipliers: [{ pct: { const: 50 }, condition: zone, minTier: 0 }],
      } as DamageProfile,
    ];
  });
  return out;
}

const CHARGED_KEYS = ['synth_barrage', 'synth_plasma_flux', 'synth_pulse'];

/** S17: the charged synthetic Pocket with `chargesStack: false` on its three charged abilities. */
export function withUnstackedCharges(ds: Dataset): Dataset {
  let out = withChargedForms(ds);
  for (const k of CHARGED_KEYS) out = mapAbility(out, k, (a) => { a.chargesStack = false; });
  return out;
}

/** The charged synthetic Pocket with every charge prop and delta removed: the uncharged case S17 must equal. */
export function withoutCharges(ds: Dataset): Dataset {
  let out = withChargedForms(ds);
  for (const k of CHARGED_KEYS) {
    out = mapAbility(out, k, (a) => {
      delete a.props.AbilityCharges;
      delete a.props.AbilityCooldownBetweenCharge;
      for (const u of a.upgrades) { delete u.deltas.AbilityCharges; delete u.deltas.AbilityCooldownBetweenCharge; }
    });
  }
  return out;
}

/**
 * S10: Pocket's Barrage replaced by one instant of `HealthPct` (5 + 0.02 SP) % of the target's missing health (M52,
 * `of: 'missing'`), for a small bound case at a stated target health. The forms hero above is left as it is.
 */
export const MISSING_HERO = 'hero_synth';
export function withMissingHealthHit(ds: Dataset): Dataset {
  return mapAbility(ds, 'synth_barrage', (a) => {
    a.props = { ...a.props, HealthPct: prop('HealthPct', 5, 0.02) };
    a.damage = [{
      ...common, id: 'missing', label: 'Missing-health hit', damageType: 'spirit', condition: null, kind: 'instant',
      amount: { const: 0 }, hits: { const: 1 }, amountPctOfHealth: { percent: { prop: 'HealthPct' }, of: 'missing' },
    } as DamageProfile];
  });
}

/**
 * Ability pass Stage 2, Task 4 (M54): a copy of the dataset where Warden's abilities read every weapon and melee scale type,
 * for the M40 bound tests. Warden gets 0.4 heavy melee and 0.05 bullet damage per spirit power (so spirit power moves H and B).
 * - Alchemical Flask (slot 1): a melee instant `Kick` (10 + 0.8 × light melee) and a melee instant `Slam` (0.5 × heavy melee,
 *   T3 appends another 0.2 × heavy melee).
 * - Binding Word (slot 3): a bullet instant `Blast` (60 + 0.7 × weapon %) and a spirit instant `Shot` (weapon power 50, T2
 *   appends 30: B × burst × 1.5, then × 1.8).
 */
export const SCALES_HERO = 'hero_warden';
const sprop = (key: string, base: number, scales: Array<{ type: 'melee' | 'heavy_melee' | 'weapon_damage_increase' | 'weapon_power'; coef: number }>): Prop => ({
  key, unit: 'flat', label: null, cardType: null, conditional: false, value: { base, scales: scales.map((s) => ({ ...s, multiply: false })) },
});
const shot = (id: string, prop: string, damageType: 'melee' | 'bullet' | 'spirit'): DamageProfile =>
  ({ ...common, id, label: id, damageType, condition: null, kind: 'instant', amount: { prop }, hits: { const: 1 } }) as DamageProfile;

export function withWeaponScales(ds: Dataset): Dataset {
  let out: Dataset = { ...ds, heroes: ds.heroes.map((h) => (h.key === SCALES_HERO ? { ...h, spiritScaling: { ...h.spiritScaling, heavyMelee: 0.4, bulletDamage: 0.05 } } : h)) };
  out = mapAbility(out, 'ability_warden_crowd_control', (a) => {
    a.props = { ...a.props, Kick: sprop('Kick', 10, [{ type: 'melee', coef: 0.8 }]), Slam: sprop('Slam', 0, [{ type: 'heavy_melee', coef: 0.5 }]) };
    a.upgrades[2]!.deltas.Slam = { op: 'add', value: 0, scales: [{ type: 'heavy_melee', coef: 0.2, multiply: false }] };
    a.damage = [shot('kick', 'Kick', 'melee'), shot('slam', 'Slam', 'melee')];
  });
  out = mapAbility(out, 'ability_warden_lock_down', (a) => {
    a.props = { ...a.props, Blast: sprop('Blast', 60, [{ type: 'weapon_damage_increase', coef: 0.7 }]), Shot: sprop('Shot', 5, [{ type: 'weapon_power', coef: 50 }]) };
    a.upgrades[1]!.deltas.Shot = { op: 'add', value: 0, scales: [{ type: 'weapon_power', coef: 30, multiply: false }] };
    a.damage = [shot('blast', 'Blast', 'bullet'), shot('shot', 'Shot', 'spirit')];
  });
  return out;
}

/**
 * Ability pass Stage 3, Task 2 (M56): a copy of the dataset where Infernus's four abilities carry stat modifiers, for the M40
 * bound tests. Synthetic props, chosen so each kind of modifier, each gate and each combination rule matters:
 * - Incendiary Projectile (slot 1): self weapon damage % `BuffWeapon` (12, +8 at T2) behind the toggle `buffed` (default on); self
 *   fire rate % `FireRate` (4 per stack) from T1, behind the stacks condition `stacks` (max 5, default 2).
 * - Flame Dash (slot 2): enemy spirit resist shred `ShredPct` (8 + 0.05 per spirit power, +4 at T1) behind the toggle `shred_on`
 *   (default on); a self spirit amp `AmpPct` (10) from T2, which the engine ignores (a self amp does nothing).
 * - Afterburn (slot 3): ability cooldown % `CdrPct` (12) from T1; flat spirit power `FlatSp` (15, +10 at T3).
 * - Fire Bomb (slot 4): spirit power % `PctSp` (6) from T3; an enemy additive amp `AmpAdd` (8) from T2 while the target is at or
 *   below 60% health (context).
 * Pocket's abilities have no rows to speak of, so Infernus (four spirit rows) is the hero.
 */
export const MODS_HERO = 'hero_inferno';
const modOf = (id: string, stat: string, target: 'self' | 'enemy', ref: Record<string, unknown>, condition: string | null, minTier: number, scope = 'all'): Record<string, unknown> => ({
  id, stat, target, value: ref, scope, condition, minTier, citation: null, assumptions: [], approximate: false,
});
export const MOD_IDS = {
  buffed: 'ability.ability_incendiary_projectile.buffed',
  stacks: 'ability.ability_incendiary_projectile.stacks',
  shredOn: 'ability.ability_flame_dash.shred_on',
  weak: 'ability.ability_fire_bomb.weak',
};

export function withAbilityModifiers(ds: Dataset): Dataset {
  let out = mapAbility(ds, 'ability_incendiary_projectile', (a) => {
    a.props = { ...a.props, BuffWeapon: prop('BuffWeapon', 12), FireRate: prop('FireRate', 4) };
    a.upgrades[1]!.deltas.BuffWeapon = { op: 'add', value: 8, scales: [] };
    a.conditions = [
      { kind: 'toggle', id: MOD_IDS.buffed, label: 'Buffed', default: true } as ConditionDef,
      { kind: 'stacks', id: MOD_IDS.stacks, label: 'Stacks', max: { const: 5 }, default: 2 } as ConditionDef,
    ];
    a.modifiers = [
      modOf('buff_weapon', 'weapon_damage_pct', 'self', { prop: 'BuffWeapon' }, MOD_IDS.buffed, 0),
      modOf('fire_rate', 'fire_rate_pct', 'self', { prop: 'FireRate' }, MOD_IDS.stacks, 1),
    ] as Ability['modifiers'];
  });
  out = mapAbility(out, 'ability_flame_dash', (a) => {
    a.props = { ...a.props, ShredPct: prop('ShredPct', 8, 0.05), AmpPct: prop('AmpPct', 10) };
    a.upgrades[0]!.deltas.ShredPct = { op: 'add', value: 4, scales: [] };
    a.conditions = [{ kind: 'toggle', id: MOD_IDS.shredOn, label: 'Shred on', default: true } as ConditionDef];
    a.modifiers = [
      modOf('shred', 'spirit_resist_shred', 'enemy', { prop: 'ShredPct' }, MOD_IDS.shredOn, 0, 'spirit'),
      modOf('self_amp', 'amp_multiplicative', 'self', { prop: 'AmpPct' }, null, 2),
    ] as Ability['modifiers'];
  });
  out = mapAbility(out, 'ability_afterburn', (a) => {
    a.props = { ...a.props, CdrPct: prop('CdrPct', 12), FlatSp: prop('FlatSp', 15) };
    a.upgrades[2]!.deltas.FlatSp = { op: 'add', value: 10, scales: [] };
    a.modifiers = [
      modOf('cdr', 'ability_cooldown_pct', 'self', { prop: 'CdrPct' }, null, 1),
      modOf('flat_sp', 'spirit_power', 'self', { prop: 'FlatSp' }, null, 0),
    ] as Ability['modifiers'];
  });
  out = mapAbility(out, 'ability_fire_bomb', (a) => {
    a.props = { ...a.props, PctSp: prop('PctSp', 6), AmpAdd: prop('AmpAdd', 8) };
    a.conditions = [{ kind: 'context', id: MOD_IDS.weak, label: 'Target at or below 60% health', source: 'targetHealthPct', op: 'lte', threshold: { const: 60 } } as ConditionDef];
    a.modifiers = [
      modOf('pct_sp', 'spirit_power_pct', 'self', { prop: 'PctSp' }, null, 3),
      modOf('amp_add', 'amp_additive', 'enemy', { prop: 'AmpAdd' }, MOD_IDS.weak, 2),
    ] as Ability['modifiers'];
  });
  return out;
}

/**
 * Ability pass Stage 3, Task 3 (M57, M58): a copy of the dataset where Infernus's abilities carry timed conditions and
 * ability-owned bullet-triggered rows, for the M40 bound tests (synthetic props):
 * - Incendiary Projectile (slot 1): the timed toggle `win` (4 s after a cast, default on) gating a self weapon damage % (15) and a
 *   bullet proc `win_proc` (40% chance, 12 + 0.1 spirit power spirit damage).
 * - Flame Dash (slot 2): an untimed bullet proc `zap` from T1 (30%, 6 + 0.05 spirit power, 0.5 s cooldown) and, from T2, a build-up
 *   `meter` (25% per bullet) that fires the nested instant `bite` (40).
 * - Afterburn (slot 3): the timed stacks condition `st` (max 3, default 2, 5 s) gating fire rate (4 per stack, from T1) and an enemy
 *   spirit resist shred (3 per stack).
 * - Fire Bomb (slot 4): the timed toggle `sp` (6 s, default on) gating flat spirit power (10).
 */
export const TIMED_IDS = {
  win: 'ability.ability_incendiary_projectile.win',
  stacks: 'ability.ability_afterburn.st',
  sp: 'ability.ability_fire_bomb.sp',
};
export function withTimedForms(ds: Dataset): Dataset {
  const proc = (id: string, o: Record<string, unknown>): DamageProfile => ({
    ...common, id, label: id, damageType: 'spirit', condition: null, kind: 'on_hit_proc', trigger: 'bullet', cooldown: null, extraTargets: null, ...o,
  }) as unknown as DamageProfile;
  let out = mapAbility(ds, 'ability_incendiary_projectile', (a) => {
    a.props = { ...a.props, Lasts: prop('Lasts', 4), WinBuff: prop('WinBuff', 15), WinProc: prop('WinProc', 12, 0.1) };
    a.conditions = [{ kind: 'toggle', id: TIMED_IDS.win, label: 'Buff for 4 s after a cast', default: true, lasts: { prop: 'Lasts' } } as ConditionDef];
    a.modifiers = [modOf('win_buff', 'weapon_damage_pct', 'self', { prop: 'WinBuff' }, TIMED_IDS.win, 0)] as Ability['modifiers'];
    a.damage = [...a.damage, proc('win_proc', { condition: TIMED_IDS.win, amount: { prop: 'WinProc' }, procChancePct: { const: 40 } })];
  });
  out = mapAbility(out, 'ability_flame_dash', (a) => {
    a.props = { ...a.props, Zap: prop('Zap', 6, 0.05), ZapCd: prop('ZapCd', 0.5) };
    a.damage = [
      ...a.damage,
      proc('zap', { minTier: 1, amount: { prop: 'Zap' }, procChancePct: { const: 30 }, cooldown: { prop: 'ZapCd' } }),
      { ...common, id: 'meter', label: 'meter', damageType: 'spirit', condition: null, minTier: 2, kind: 'build_up', trigger: 'bullet', perHitPct: { const: 25 }, onTrigger: 'bite' } as unknown as DamageProfile,
      { ...common, id: 'bite', label: 'bite', damageType: 'spirit', condition: null, minTier: 2, kind: 'instant', amount: { const: 40 }, hits: { const: 1 } } as unknown as DamageProfile,
    ];
  });
  out = mapAbility(out, 'ability_afterburn', (a) => {
    a.props = { ...a.props, Lasts5: prop('Lasts5', 5), FrPer: prop('FrPer', 4), ShredPer: prop('ShredPer', 3) };
    a.conditions = [{ kind: 'stacks', id: TIMED_IDS.stacks, label: 'Stacks for 5 s', max: { const: 3 }, default: 2, lasts: { prop: 'Lasts5' } } as ConditionDef];
    a.modifiers = [
      modOf('fr', 'fire_rate_pct', 'self', { prop: 'FrPer' }, TIMED_IDS.stacks, 1),
      modOf('shred', 'spirit_resist_shred', 'enemy', { prop: 'ShredPer' }, TIMED_IDS.stacks, 0, 'spirit'),
    ] as Ability['modifiers'];
  });
  out = mapAbility(out, 'ability_fire_bomb', (a) => {
    a.props = { ...a.props, Lasts6: prop('Lasts6', 6), TimedSp: prop('TimedSp', 10) };
    a.conditions = [{ kind: 'toggle', id: TIMED_IDS.sp, label: 'Spirit power for 6 s', default: true, lasts: { prop: 'Lasts6' } } as ConditionDef];
    a.modifiers = [modOf('tsp', 'spirit_power', 'self', { prop: 'TimedSp' }, TIMED_IDS.sp, 0)] as Ability['modifiers'];
  });
  return out;
}

/**
 * Ability pass Stage 3, Task 4 (M59, M60, and the `cooldown`-scaled damage input): a copy of the dataset where Infernus's abilities
 * carry the three AE9 forms at different tiers, for the M40 bound tests (synthetic props):
 * - Incendiary Projectile (slot 1): the stacks condition `fix`, built per bullet hit (`PerHit` 1, `HsBonus` 2 extra on a headshot, cap
 *   `FixCap` 30, +20 at T2, max `FixMax` 30, +20 at T2), gating flat weapon damage (`FixFlat` 0.25 per stack) and, from T2, weapon damage % (`FixPct` 0.4 per stack).
 * - Flame Dash (slot 2): from T1 a build-up `meter` (12% per bullet) with a per-target cooldown `MeterCd` (6 s, with a `cooldown` scale
 *   of 1, so cooldown reduction cuts it; T3 takes 2 s off) that fires the nested `bite` (40 + 0.5 spirit power).
 * - Afterburn (slot 3): a Card-Trick-shaped build-up `cards`: per-hit % = `GenScale` (68, a `cooldown` scale of -1, T3 +8) × `CardPer` (4)
 *   × 0.01, no cooldown, firing the nested `card` (45 + 0.55 spirit power).
 * - Fire Bomb (slot 4): from T2 a build-up `meter4` (30% per bullet) with a plain per-target cooldown `PlainCd` (3 s, no scale), firing `blast` (25).
 */
export const AE9_IDS = { fix: 'ability.ability_incendiary_projectile.fix' };
export function withAe9Forms(ds: Dataset): Dataset {
  const row = (o: Record<string, unknown>): DamageProfile => ({ ...common, condition: null, damageType: 'spirit', ...o }) as unknown as DamageProfile;
  const scaledProp = (key: string, base: number, scales: Array<{ type: 'cooldown' | 'spirit'; coef: number }>): Prop => ({
    key, unit: 'flat', label: null, cardType: null, conditional: false, value: { base, scales: scales.map((s) => ({ ...s, multiply: false })) },
  });
  let out = mapAbility(ds, 'ability_incendiary_projectile', (a) => {
    a.props = { ...a.props, PerHit: prop('PerHit', 1), HsBonus: prop('HsBonus', 2), FixCap: prop('FixCap', 30), FixMax: prop('FixMax', 30), FixFlat: prop('FixFlat', 0.25), FixPct: prop('FixPct', 0.4) };
    a.upgrades[1]!.deltas.FixCap = { op: 'add', value: 20, scales: [] };
    a.upgrades[1]!.deltas.FixMax = { op: 'add', value: 20, scales: [] };
    a.conditions = [{ kind: 'stacks', id: AE9_IDS.fix, label: 'Fixation', max: { prop: 'FixMax' }, default: 0, ramp: { perHit: { prop: 'PerHit' }, headshotBonus: { prop: 'HsBonus' }, cap: { prop: 'FixCap' } } } as ConditionDef];
    a.modifiers = [
      modOf('fix_flat', 'flat_weapon_damage', 'self', { prop: 'FixFlat' }, AE9_IDS.fix, 0),
      modOf('fix_pct', 'weapon_damage_pct', 'self', { prop: 'FixPct' }, AE9_IDS.fix, 2),
    ] as Ability['modifiers'];
  });
  out = mapAbility(out, 'ability_flame_dash', (a) => {
    a.props = { ...a.props, MeterCd: scaledProp('MeterCd', 6, [{ type: 'cooldown', coef: 1 }]), Bite: scaledProp('Bite', 40, [{ type: 'spirit', coef: 0.5 }]) };
    a.upgrades[2]!.deltas.MeterCd = { op: 'add', value: -2, scales: [] };
    a.damage = [
      ...a.damage,
      row({ id: 'meter', label: 'meter', minTier: 1, kind: 'build_up', trigger: 'bullet', perHitPct: { const: 12 }, onTrigger: 'bite', cooldown: { prop: 'MeterCd' } }),
      row({ id: 'bite', label: 'bite', minTier: 1, kind: 'instant', amount: { prop: 'Bite' }, hits: { const: 1 } }),
    ];
  });
  out = mapAbility(out, 'ability_afterburn', (a) => {
    a.props = { ...a.props, GenScale: scaledProp('GenScale', 68, [{ type: 'cooldown', coef: -1 }]), CardPer: prop('CardPer', 4), CardDmg: prop('CardDmg', 45, 0.55) };
    a.upgrades[2]!.deltas.GenScale = { op: 'add', value: 8, scales: [] };
    a.damage = [
      ...a.damage,
      row({ id: 'cards', label: 'cards', kind: 'build_up', trigger: 'bullet', perHitPct: { product: [{ prop: 'GenScale' }, { prop: 'CardPer' }, { const: 0.01 }] }, onTrigger: 'card' }),
      row({ id: 'card', label: 'card', kind: 'instant', amount: { prop: 'CardDmg' }, hits: { const: 1 } }),
    ];
  });
  out = mapAbility(out, 'ability_fire_bomb', (a) => {
    a.props = { ...a.props, PlainCd: prop('PlainCd', 3) };
    a.damage = [
      ...a.damage,
      row({ id: 'meter4', label: 'meter4', minTier: 2, kind: 'build_up', trigger: 'bullet', perHitPct: { const: 30 }, onTrigger: 'blast', cooldown: { prop: 'PlainCd' } }),
      row({ id: 'blast', label: 'blast', minTier: 2, kind: 'instant', amount: { const: 25 }, hits: { const: 1 } }),
    ];
  });
  return out;
}
