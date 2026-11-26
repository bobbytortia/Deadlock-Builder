import { BuildInput } from '@dbm/schema';
import type {
  Ability,
  BuildInputDraft,
  BuildReport,
  BuildWarning,
  ConditionDef,
  Dataset,
  DamageSourceResult,
  Item,
  ResolvedStats,
  StatKey,
  SweepParam,
  SweepPoint,
  UnmodelledSource,
} from '@dbm/schema';
import { StatKey as StatKeyEnum } from '@dbm/schema';
import type { MitEnv } from './mitigation.ts';
import { resolveValue } from './resolve/index.ts';
import { meleeSources } from './sources/melee.ts';
import { profileSources } from './sources/profiles.ts';
import { effectivePellets, weaponSource } from './sources/weapon.ts';
import { collectActive, resolveStats, unitOf, weaponStats } from './stats.ts';
import type { EnemyMod, Env, Owner } from './types.ts';
import { abilityWarnings } from './validate.ts';

const MAX_ITEMS = 12;
/** M6: Apollo and Graves have no falloff. */
const NO_FALLOFF: ReadonlySet<string> = new Set(['hero_fencer', 'hero_necro']);
/** M6: these deal 0 beyond max range, which the data can't express. */
const RANGE_LIMITED: ReadonlySet<string> = new Set(['hero_fencer', 'hero_necro', 'hero_bebop', 'hero_drifter']);

function normalise(draft: BuildInputDraft): { input: BuildInput; tooMany: boolean } {
  const items = Array.isArray(draft.items) ? draft.items : [];
  const tooMany = items.length > MAX_ITEMS;
  const input = BuildInput.parse({ ...draft, items: tooMany ? items.slice(0, MAX_ITEMS) : items });
  return { input, tooMany };
}

function emptyStats(): ResolvedStats {
  const out = {} as Record<StatKey, { value: number; unit: ReturnType<typeof unitOf>; trace: [] }>;
  for (const k of StatKeyEnum.options) out[k] = { value: 0, unit: unitOf(k), trace: [] };
  return {
    ...out,
    bulletDamage: { value: 0, unit: 'flat', trace: [] },
    roundsPerSecond: { value: 0, unit: 'per_second', trace: [] },
    clipSize: { value: 0, unit: 'count', trace: [] },
    maxHealth: { value: 0, unit: 'flat', trace: [] },
  } as ResolvedStats;
}

const abilityOwner = (a: Ability, state: number): Owner => ({
  kind: 'ability',
  key: a.key,
  name: a.name,
  props: a.props,
  upgrades: a.upgrades,
  state,
  slot: a.slot,
  modelStatus: a.modelStatus,
  modelNotes: a.modelNotes,
  conditions: a.conditions,
  damage: a.damage,
  modifiers: a.modifiers,
});

const itemOwner = (i: Item): Owner => ({
  kind: 'item',
  key: i.key,
  name: i.name,
  props: i.props,
  upgrades: [],
  state: 0,
  slot: null,
  modelStatus: i.modelStatus,
  modelNotes: i.modelNotes,
  conditions: i.conditions,
  damage: i.damage,
  modifiers: i.modifiers,
});

export function computeBuild(dataset: Dataset, draft: BuildInputDraft): BuildReport {
  const { input, tooMany } = normalise(draft);
  const warnings: BuildWarning[] = [];
  const hero = dataset.heroes.find((h) => h.key === input.heroKey);
  if (!hero) {
    return {
      heroKey: input.heroKey,
      stats: emptyStats(),
      sources: [],
      unmodelled: [],
      summary: { weaponDps: 0, weaponSustainedDps: 0, fullComboDamage: 0 },
      approximate: false,
      warnings: [{ code: 'unknown_hero', message: `Unknown hero "${input.heroKey}".` }],
    };
  }

  // ── validation ──
  if (tooMany) warnings.push({ code: 'too_many_items', message: `More than ${MAX_ITEMS} items; extra items ignored.` });
  const items: Item[] = [];
  const seen = new Set<string>();
  for (const key of input.items) {
    if (seen.has(key)) {
      warnings.push({ code: 'duplicate_item', message: `Item "${key}" listed more than once.` });
      continue;
    }
    seen.add(key);
    const it = dataset.items.find((i) => i.key === key);
    if (!it) warnings.push({ code: 'unknown_item', message: `Unknown item "${key}".` });
    else items.push(it);
  }
  const heroAbilities = hero.abilityKeys.map((k) => dataset.abilities.find((a) => a.key === k));
  warnings.push(...abilityWarnings(dataset, input, heroAbilities));

  const allConds = new Set<string>(dataset.globalConditions.map((c) => c.id));
  for (const a of dataset.abilities) for (const c of a.conditions) allConds.add(c.id);
  for (const i of dataset.items) for (const c of i.conditions) allConds.add(c.id);
  for (const id of Object.keys(input.conditions)) {
    if (!allConds.has(id)) warnings.push({ code: 'unknown_condition', message: `Unknown condition "${id}".` });
  }

  // ── owners ──
  const abilityOwners: Owner[] = [];
  heroAbilities.forEach((a, i) => {
    const state = input.abilities[i];
    if (a && state !== undefined && state !== 'locked') abilityOwners.push(abilityOwner(a, state));
  });
  const itemOwners = items.map(itemOwner);
  const owners = [...abilityOwners, ...itemOwners];

  // ── conditions ──
  const defs = new Map<string, ConditionDef>();
  for (const c of dataset.globalConditions) defs.set(c.id, c);
  for (const o of owners) for (const c of o.conditions) defs.set(c.id, c);
  const condValue = (id: string) => {
    const def = defs.get(id);
    if (!def) return { on: false, stacks: 0, isStacks: false };
    const raw = input.conditions[id];
    const isStacks = def.kind === 'stacks';
    let n: number;
    if (raw === undefined) n = def.kind === 'toggle' ? (def.default ? 1 : 0) : def.default;
    else if (typeof raw === 'boolean') n = raw ? 1 : 0;
    else n = raw;
    return { on: n > 0, stacks: n, isStacks };
  };
  const isOn = (cond: string | null): boolean => cond === null || condValue(cond).on;

  // ── stats ──
  const active = collectActive(owners, (id) => condValue(id));
  const res = resolveStats({ dataset, hero, input, items, active });
  const { stats, ctx } = res;

  // enemy-side modifiers, plus the parry amp (M9: multiplicative +25%, scope all)
  const enemyMods: EnemyMod[] = [...res.enemyMods];
  if (condValue('global.target_parried').on) {
    enemyMods.push({ stat: 'amp_multiplicative', scope: 'all', value: 25, ownerKey: 'global.target_parried', citation: 'damage_amplification' });
  }

  const mit: MitEnv = {
    distance: input.combat.distanceMeters,
    headshotRate: input.combat.headshotRate,
    heroCritBonusScalePct: hero.base.critDamageBonusPct + stats.crit_bonus_scale_pct.value,
    critReductionPct: input.target.critReductionPct,
    target: {
      bulletResistPct: input.target.bulletResistPct,
      spiritResistPct: input.target.spiritResistPct,
      meleeResistPct: input.target.meleeResistPct,
    },
    enemyMods,
    falloff: NO_FALLOFF.has(hero.key) ? { ...hero.weapon.falloff, startScale: 1, endScale: 1 } : hero.weapon.falloff, // M6
  };
  const env: Env = {
    input,
    hero,
    stats,
    ctx,
    mit,
    weaponAssumptions: res.weaponAssumptions,
    notApplied: res.notApplied,
    weaponHps: weaponStats(hero, hero.weapon, false, input.boons, res.totalSP, stats).firingRps.value * effectivePellets(hero.weapon),
    rangeLimited: RANGE_LIMITED.has(hero.key),
  };

  // ── sources ──
  const sources: DamageSourceResult[] = [];
  const ws = weaponStats(hero, hero.weapon, false, input.boons, res.totalSP, stats);
  sources.push(weaponSource(env, hero, hero.weapon, false, ws));
  if (hero.altFire) {
    const alt = weaponStats(hero, hero.altFire, true, input.boons, res.totalSP, stats);
    sources.push(weaponSource(env, hero, hero.altFire, true, alt));
  }
  sources.push(...meleeSources(env));
  for (const o of abilityOwners) sources.push(...profileSources(env, o, isOn));
  for (const o of itemOwners) sources.push(...profileSources(env, o, isOn));

  // ── summary ──
  const w = sources[0];
  let combo = 0;
  for (const s of sources) {
    if (s.origin.kind === 'ability') combo += s.perUse ?? 0;
    else if (s.origin.kind === 'item' && s.profileKind === 'on_hit_proc') combo += s.perHit.final;
  }

  const unmodelled: UnmodelledSource[] = [];
  for (const o of owners) {
    if (o.modelStatus !== 'unmodelled') continue;
    const keys = new Set(Object.keys(o.props));
    for (let t = 0; t < o.state; t++) for (const k of Object.keys(o.upgrades[t]?.deltas ?? {})) keys.add(k);
    const values: UnmodelledSource['values'] = [];
    for (const key of keys) {
      const r = resolveValue(o, { prop: key }, ctx);
      const prop = o.props[key];
      values.push({ key, label: prop?.label ?? null, value: r.value, unit: prop?.unit ?? 'unknown' });
    }
    unmodelled.push({ origin: { kind: o.kind, key: o.key }, name: o.name, notes: o.modelNotes, values });
  }

  const approximate = sources.some((s) => s.approximate || s.modelStatus === 'auto' || s.modelStatus === 'unmodelled') || unmodelled.length > 0;

  return {
    heroKey: hero.key,
    stats,
    sources,
    unmodelled,
    summary: {
      weaponDps: w?.perSecond ?? 0,
      weaponSustainedDps: w?.sustainedPerSecond ?? 0,
      fullComboDamage: combo,
    },
    approximate,
    warnings,
  };
}

export function sweep(dataset: Dataset, draft: BuildInputDraft, param: SweepParam, values: number[]): SweepPoint[] {
  const base = normalise(draft).input;
  return values.map((x) => {
    const input: BuildInput = (JSON.parse(JSON.stringify(base)) as BuildInput);
    switch (param.kind) {
      case 'boons': input.boons = x; break;
      case 'extraSpiritPower': input.extra.spiritPower = x; break;
      case 'extraWeaponDamagePct': input.extra.weaponDamagePct = x; break;
      case 'distanceMeters': input.combat.distanceMeters = x; break;
      case 'targetBulletResistPct': input.target.bulletResistPct = x; break;
      case 'targetSpiritResistPct': input.target.spiritResistPct = x; break;
      case 'abilityTier': {
        const abilities = input.abilities.slice() as BuildInput['abilities'];
        abilities[param.slot - 1] = x as 0 | 1 | 2 | 3;
        input.abilities = abilities;
        break;
      }
    }
    const report = computeBuild(dataset, input);
    const bySource: Record<string, number> = {};
    for (const s of report.sources) bySource[s.id] = s.perSecond ?? s.perUse ?? 0;
    return { x, summary: report.summary, bySource };
  });
}

