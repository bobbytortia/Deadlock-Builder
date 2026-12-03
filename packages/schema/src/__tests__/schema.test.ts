import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { BuildInput, CommunityBuild, ConditionDef, DamageProfile, Modifier, ValueRef, CommunityBuildsFile, Dataset, Item, ScaleType, ShareableBuild, STAGE_IDS } from '../index.ts';
import { makeFixture } from './fixture.ts';

const issues = (d: unknown) => {
  const r = Dataset.safeParse(d);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe('Dataset', () => {
  it('accepts a realistic fixture', () => {
    expect(issues(makeFixture())).toEqual([]);
  });

  it('fails loudly when an effect references a prop that a patch removed', () => {
    const d = makeFixture();
    delete d.items[0]!.props.DamagePerChain;
    expect(issues(d)).toContainEqual(expect.stringContaining('unknown prop DamagePerChain'));
  });

  it('accepts effects that reference props introduced by an upgrade tier', () => {
    const d = makeFixture(); // Sleep Dagger's shred uses BulletResistReduction, which only exists in T1
    expect(Object.keys(d.abilities[0]!.props)).not.toContain('BulletResistReduction');
    expect(issues(d)).toEqual([]);
  });

  it('rejects undefined conditions', () => {
    const d = makeFixture();
    d.items[1]!.conditions = [];
    expect(issues(d)).toContainEqual(expect.stringContaining('undefined condition item.upgrade_pristine_emblem'));
  });

  it('accepts a global condition referenced from an item', () => {
    const d = makeFixture();
    d.items[0]!.damage[0]!.condition = 'global.target_parried';
    expect(issues(d)).toEqual([]);
  });

  it('rejects a hero pointing at a missing ability, and a missing component', () => {
    const d = makeFixture();
    d.abilities = d.abilities.filter((a) => a.key !== 'ability_smoke_bomb');
    d.items = d.items.filter((i) => i.key !== 'upgrade_high_velocity_mag');
    const msgs = issues(d);
    expect(msgs).toContainEqual(expect.stringContaining('missing ability ability_smoke_bomb'));
    expect(msgs).toContainEqual(expect.stringContaining('missing component upgrade_high_velocity_mag'));
  });

  it('rejects duplicate item ids', () => {
    const d = makeFixture();
    d.items[2]!.id = d.items[1]!.id;
    expect(issues(d)).toContainEqual(expect.stringContaining('duplicate item id'));
  });

  it('rejects a build_up profile whose trigger does not exist', () => {
    const d = makeFixture();
    const base = d.items[0]!.damage[0]!;
    d.items[0]!.damage.push({
      ...base, kind: 'build_up', id: 'bleed_meter', perHitPct: { const: 10 }, trigger: 'bullet', onTrigger: 'nope',
    } as never);
    expect(issues(d)).toContainEqual(expect.stringContaining('missing onTrigger nope'));
  });
});

describe('Item (standard mode only)', () => {
  it('rejects Street Brawl legendary pricing (9999) and tier 5', () => {
    const it0 = makeFixture().items[0]!;
    expect(Item.safeParse({ ...it0, cost: 9999 }).success).toBe(false);
    expect(Item.safeParse({ ...it0, tier: 5 }).success).toBe(false);
  });
  it('strips leftover Enhanced/Corrupted blocks instead of keeping them', () => {
    const parsed = Item.parse({ ...makeFixture().items[0]!, CorruptedUpgrades: { X: 1 } });
    expect(parsed).not.toHaveProperty('CorruptedUpgrades');
  });
});

describe('ScaleType', () => {
  it('lists exactly the raw scale types seen in AbilityData (unknown types must fail)', () => {
    expect(ScaleType.options).toHaveLength(16);
    expect(ScaleType.safeParse('mystery').success).toBe(false);
  });
});

describe('BuildInput', () => {
  it('fills defaults', () => {
    const b = BuildInput.parse({ heroKey: 'hero_haze', boons: 0, abilities: ['locked', 0, 'locked', 'locked'], items: [] });
    expect(b.combat).toEqual({ distanceMeters: 0, headshotRate: 0, groundStaySeconds: 1.5 });
    expect(b.target.maxHealth).toBe(2500);
    expect(b.extra.spiritPower).toBe(0);
  });
  it('rejects out-of-range boons and too many items', () => {
    const base = { heroKey: 'hero_haze', abilities: [0, 0, 0, 0], items: [] };
    expect(BuildInput.safeParse({ ...base, boons: 36 }).success).toBe(false);
    expect(BuildInput.safeParse({ ...base, boons: 0, items: Array(13).fill('upgrade_x') }).success).toBe(false);
  });
});

describe('ShareableBuild', () => {
  it('round-trips through base64url JSON', () => {
    const s = { v: 1 as const, h: 13, b: 20, a: [3, 1, 0, -1] as [number, number, number, number], i: [811521119], c: { 'global.target_parried': 1 } };
    const encoded = Buffer.from(JSON.stringify(s)).toString('base64url');
    const decoded = ShareableBuild.parse(JSON.parse(Buffer.from(encoded, 'base64url').toString()));
    expect(decoded).toEqual(s);
    expect(encoded.length).toBeLessThan(120);
  });
  it('rejects a link from a future share version', () => {
    expect(ShareableBuild.safeParse({ v: 2, h: 13, b: 0, a: [0, 0, 0, 0], i: [] }).success).toBe(false);
  });
});

const minimalBuild = (id = 1, heroId = 1) => ({
  id, version: 1, heroId, name: 'B', description: null, language: 0, updatedAt: '2026-11-01T00:00:00Z', favorites: 0,
  stats: null,
  categories: [{ name: 'Early', optional: false, items: [{ itemId: 5, imbueAbilityId: null, annotation: null }] }],
  abilityOrder: [{ abilityId: 7, kind: 'unlock' as const }],
});

describe('CommunityBuild', () => {
  it('community build round-trips', () => {
    expect(CommunityBuild.parse(minimalBuild())).toEqual(minimalBuild());
  });
  it('rejects author fields', () => {
    expect(CommunityBuild.safeParse({ ...minimalBuild(), authorAccountId: 1 }).success).toBe(false);
  });
  it('rejects a non-positive id or version (no valid share link)', () => {
    for (const bad of [0, -1]) {
      expect(CommunityBuild.safeParse({ ...minimalBuild(), id: bad }).success).toBe(false);
      expect(CommunityBuild.safeParse({ ...minimalBuild(), version: bad }).success).toBe(false);
    }
  });
  it('CommunityBuildsFile rejects 11 builds for one hero', () => {
    const meta = { fetchedAt: '2026-11-27T00:00:00Z', windowDays: 14 as const, source: 'deadlock-api' as const };
    const ok = Array.from({ length: 10 }, (_, i) => minimalBuild(i + 1));
    expect(CommunityBuildsFile.safeParse({ meta, builds: ok }).success).toBe(true);
    expect(CommunityBuildsFile.safeParse({ meta, builds: [...ok, minimalBuild(11)] }).success).toBe(false);
    expect(CommunityBuildsFile.safeParse({ meta, builds: [minimalBuild(1), minimalBuild(1, 2)] }).success).toBe(false);
  });
  it('rejects over-long name', () => {
    expect(CommunityBuild.safeParse({ ...minimalBuild(), name: 'x'.repeat(81) }).success).toBe(false);
  });
  it('exports stage ids', () => {
    expect(STAGE_IDS).toEqual(['lane', 'early', 'mid', 'late', 'full']);
  });
});

describe('Ability.id', () => {
  it('ability id defaults to null', () => {
    const raw = JSON.parse(readFileSync(new URL('../../../../testdata/dataset-2026-11-26.json', import.meta.url), 'utf8'));
    const d = Dataset.parse(raw);
    expect(d.abilities[0]!.id).toBeNull();
  });
  it('rejects duplicate non-null ability ids', () => {
    const d = makeFixture();
    d.abilities[0]!.id = 9;
    d.abilities[1]!.id = 9;
    expect(issues(d)).toContainEqual(expect.stringContaining('duplicate ability id'));
  });
});

describe('ShareableBuild cb', () => {
  const base = { v: 1, h: 13, b: 0, a: [0, 0, 0, 0], i: [] };
  it('share cb is optional', () => {
    expect(ShareableBuild.safeParse(base).success).toBe(true);
  });
  it('share cb validates stage', () => {
    expect(ShareableBuild.safeParse({ ...base, cb: { id: 256053, v: 1, s: 'late' } }).success).toBe(true);
    expect(ShareableBuild.safeParse({ ...base, cb: { id: 256053, v: 1, s: 'endgame' } }).success).toBe(false);
  });
});

describe('effects additions (item-effects Task 3)', () => {
  const stacks = { kind: 'stacks', id: 'item.x.stacks', label: 'x', max: { const: 5 }, default: 0 };
  it('a ramp round-trips (perSecond and secondsToMax forms)', () => {
    for (const ramp of [
      { perSecond: { const: 2 }, cap: { prop: 'Max' } },
      { secondsToMax: { prop: 'ShootDurationForMax' }, cap: { const: 5 } },
    ]) {
      const parsed = ConditionDef.parse({ ...stacks, ramp });
      expect(ConditionDef.parse(JSON.parse(JSON.stringify(parsed)))).toEqual({ ...stacks, ramp });
    }
  });
  it('a ramp needs exactly one of perSecond, secondsToMax and perHit', () => {
    const cap = { const: 5 };
    expect(ConditionDef.safeParse({ ...stacks, ramp: { cap } }).success).toBe(false);
    expect(ConditionDef.safeParse({ ...stacks, ramp: { cap, perSecond: { const: 1 }, secondsToMax: { const: 2 } } }).success).toBe(false);
  });
  it('stacks without a ramp still parse', () => {
    expect(ConditionDef.safeParse(stacks).success).toBe(true);
  });
  it('context and ability_slot conditions parse; bad ops, slots and sources do not', () => {
    const ctx = { kind: 'context', id: 'item.x.close', label: 'x', source: 'distance', op: 'lte', threshold: { prop: 'Range' } };
    expect(ConditionDef.safeParse(ctx).success).toBe(true);
    for (const op of ['lt', 'lte', 'gt', 'gte']) expect(ConditionDef.safeParse({ ...ctx, op, source: 'targetHealthPct' }).success).toBe(true);
    expect(ConditionDef.safeParse({ ...ctx, op: 'eq' }).success).toBe(false);
    expect(ConditionDef.safeParse({ ...ctx, source: 'speed' }).success).toBe(false);
    const slot = { kind: 'ability_slot', id: 'item.x.slot', label: 'x', default: 1 };
    expect(ConditionDef.safeParse(slot).success).toBe(true);
    expect(ConditionDef.safeParse({ ...slot, default: 5 }).success).toBe(false);
    expect(ConditionDef.safeParse({ ...slot, default: 0 }).success).toBe(false);
  });
  const mod = {
    id: 'm', stat: 'spirit_power', target: 'self', value: { const: 1 }, scope: 'all', condition: null, minTier: 0,
    citation: null, assumptions: [], approximate: false,
  };
  it('modifier appliesTo and requires are optional; new stat keys parse', () => {
    expect(Modifier.safeParse(mod).success).toBe(true);
    for (const appliesTo of [{ kind: 'ultimate' }, { kind: 'charged' }, { kind: 'slot_condition', condition: 'item.x.slot' }]) {
      expect(Modifier.safeParse({ ...mod, appliesTo }).success).toBe(true);
    }
    expect(Modifier.safeParse({ ...mod, appliesTo: { kind: 'slot_condition' } }).success).toBe(false);
    expect(Modifier.safeParse({ ...mod, appliesTo: { kind: 'basic' } }).success).toBe(false);
    for (const requires of ['headshots', 'spirit_damage']) expect(Modifier.safeParse({ ...mod, requires }).success).toBe(true);
    expect(Modifier.safeParse({ ...mod, requires: 'kills' }).success).toBe(false);
    for (const stat of ['item_cooldown_pct', 'reload_time_pct', 'heavy_melee_damage_pct']) expect(Modifier.safeParse({ ...mod, stat }).success).toBe(true);
  });
  it('rejects a slot_condition filter that names an undefined condition', () => {
    const d = makeFixture();
    d.items[1]!.modifiers.push({ ...mod, id: 'filtered', appliesTo: { kind: 'slot_condition', condition: 'item.nope.slot' } } as never);
    expect(issues(d)).toContainEqual(expect.stringContaining('undefined appliesTo condition item.nope.slot'));
  });
  it('the frozen 2026-11-26 snapshot still parses', () => {
    const raw = JSON.parse(readFileSync(new URL('../../../../testdata/dataset-2026-11-26.json', import.meta.url), 'utf8'));
    expect(issues(raw)).toEqual([]);
  });
});

describe('Task 14 schema additions', () => {
  it('ValueRef accepts { prop, negate: true } and nothing else with negate', () => {
    expect(ValueRef.safeParse({ prop: 'ReloadSpeedMultipler', negate: true }).success).toBe(true);
    expect(ValueRef.safeParse({ prop: 'X' }).success).toBe(true);
    expect(ValueRef.safeParse({ prop: 'X', negate: false }).success).toBe(false);
    expect(ValueRef.safeParse({ const: 3, negate: true }).success).toBe(false);
    expect(ValueRef.safeParse({ prop: 'X', negate: true, extra: 1 }).success).toBe(false);
  });
  const baseMod = {
    id: 'm', stat: 'spirit_power', target: 'self', value: { const: 1 }, scope: 'all', condition: null, minTier: 0,
    citation: null, assumptions: [], approximate: false,
  };
  it('modifier exceptUltimate parses', () => {
    expect(Modifier.safeParse({ ...baseMod, exceptUltimate: true }).success).toBe(true);
  });
  it('rejects a modifier with both exceptUltimate and appliesTo (they contradict)', () => {
    expect(Modifier.safeParse({ ...baseMod, exceptUltimate: true, appliesTo: { kind: 'not_ultimate' } }).success).toBe(false);
    expect(Modifier.safeParse({ ...baseMod, exceptUltimate: false, appliesTo: { kind: 'ultimate' } }).success).toBe(true);
  });
  it('new profile flags parse: on_hit_proc.ultimateOnly and build_up.refreshOnHit', () => {
    const c = { id: 'p', condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, label: 'p', damageType: 'spirit', falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true };
    expect(DamageProfile.safeParse({ ...c, kind: 'on_hit_proc', trigger: 'ability_damage', amount: { const: 1 }, procChancePct: null, cooldown: null, extraTargets: null, ultimateOnly: true }).success).toBe(true);
    expect(DamageProfile.safeParse({ ...c, kind: 'build_up', perHitPct: { const: 1 }, trigger: 'bullet', onTrigger: 'b', refreshOnHit: true }).success).toBe(true);
    expect(DamageProfile.safeParse({ ...c, kind: 'build_up', perHitPct: { const: 1 }, trigger: 'bullet', onTrigger: 'b', refreshOnHit: 'yes' }).success).toBe(false);
  });
  it('appliesTo not_ultimate parses', () => {
    expect(Modifier.safeParse({ ...baseMod, appliesTo: { kind: 'not_ultimate' } }).success).toBe(true);
  });
  it('ability_slot allowUltimate is optional and only false', () => {
    const slot = { kind: 'ability_slot', id: 'item.x.slot', label: 'x', default: 1 };
    expect(ConditionDef.safeParse({ ...slot, allowUltimate: false }).success).toBe(true);
    expect(ConditionDef.safeParse({ ...slot, allowUltimate: true }).success).toBe(false);
    expect(ConditionDef.safeParse({ ...slot, default: 4, allowUltimate: false }).success).toBe(false);
  });
  const proc = {
    kind: 'on_hit_proc', id: 'p', label: 'p', damageType: 'spirit', trigger: 'ability_damage', amount: { const: 1 },
    procChancePct: null, cooldown: null, extraTargets: null, condition: null, minTier: 0, citation: null, assumptions: [],
    approximate: false, falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
  };
  it('on_hit_proc magazineLimited and accumulate parse; modifier magazineLimited parses', () => {
    expect(DamageProfile.safeParse({ ...proc, magazineLimited: true }).success).toBe(true);
    expect(DamageProfile.safeParse({ ...proc, minTriggerDamage: { const: 500 }, accumulate: { windowSeconds: { prop: 'W' } } }).success).toBe(true);
    expect(DamageProfile.safeParse({ ...proc, accumulate: {} }).success).toBe(false);
    expect(Modifier.safeParse({ ...baseMod, stat: 'clip_size_flat', magazineLimited: true }).success).toBe(true);
  });
  it('percent_health afterTrigger parses', () => {
    const ph = {
      kind: 'percent_health', id: 'h', label: 'h', damageType: 'spirit', percentPerSecond: { const: 7.5 }, of: 'current', duration: { const: 1 },
      tickInterval: { const: 1 }, condition: null, minTier: 0, citation: null, assumptions: [], approximate: false,
      falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
    };
    expect(DamageProfile.safeParse({ ...ph, afterTrigger: true }).success).toBe(true);
  });
  it('a nested accumulate.windowSeconds prop that does not exist on the owner is rejected', () => {
    const d = makeFixture();
    d.items[1]!.damage.push({ ...proc, id: 'acc', minTriggerDamage: { const: 5 }, accumulate: { windowSeconds: { prop: 'Nope' } } } as never);
    expect(issues(d)).toContainEqual(expect.stringContaining('unknown prop Nope'));
  });
});

describe('ability pass Stage 2 forms (M50–M52)', () => {
  const common = { condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, label: 'x', damageType: 'spirit', falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true };
  const hit = { ...common, id: 'h', kind: 'instant', amount: { prop: 'Damage' }, hits: { const: 1 } };
  it('M50: a product of two or more prop / const refs parses; nesting, one factor or extra keys fail', () => {
    expect(ValueRef.safeParse({ product: [{ prop: 'A' }, { const: 2 }] }).success).toBe(true);
    expect(ValueRef.safeParse({ product: [{ prop: 'A', negate: true }, { prop: 'B' }, { prop: 'C' }] }).success).toBe(true);
    expect(ValueRef.safeParse({ product: [{ prop: 'A' }] }).success).toBe(false);
    expect(ValueRef.safeParse({ product: [{ prop: 'A' }, { product: [{ prop: 'B' }, { prop: 'C' }] }] }).success).toBe(false);
    expect(ValueRef.safeParse({ product: [{ prop: 'A' }, { const: 2 }], negate: true }).success).toBe(false);
    expect(DamageProfile.safeParse({ ...hit, amount: { product: [{ prop: 'A' }, { prop: 'B' }] } }).success).toBe(true);
  });
  it('M51: multipliers parse on every row kind; entries are strict and minTier is 0-3', () => {
    const m = { pct: { prop: 'BonusPct' }, condition: 'ability.x.low', minTier: 3 };
    expect(DamageProfile.parse({ ...hit, multipliers: [m] })).toMatchObject({ multipliers: [m] });
    const dot = { ...common, id: 'd', kind: 'dot', dps: { const: 10 }, duration: { const: 5 }, tickInterval: null };
    expect(DamageProfile.safeParse({ ...dot, multipliers: [{ ...m, condition: null }] }).success).toBe(true);
    expect(DamageProfile.safeParse({ ...hit, multipliers: [{ ...m, minTier: 4 }] }).success).toBe(false);
    expect(DamageProfile.safeParse({ ...hit, multipliers: [{ ...m, extra: 1 }] }).success).toBe(false);
    expect(DamageProfile.safeParse({ ...hit, multipliers: [{ pct: { const: 10 }, minTier: 0 }] }).success).toBe(false); // condition required (nullable)
  });
  it('M51/M52: healthScaling and amountPctOfHealth parse on an instant, not together', () => {
    const hs = { maxAmount: { prop: 'MaxDamage' }, fromPct: { const: 100 }, toPct: { prop: 'MinHealthPct' } };
    const ph = { percent: { prop: 'HealthPct' }, of: 'current' };
    expect(DamageProfile.parse({ ...hit, healthScaling: hs })).toMatchObject({ healthScaling: hs });
    expect(DamageProfile.parse({ ...hit, amountPctOfHealth: ph })).toMatchObject({ amountPctOfHealth: ph });
    // S10: `missing` = max × (1 − current % / 100); any other basis fails
    expect(DamageProfile.parse({ ...hit, amountPctOfHealth: { ...ph, of: 'missing' } })).toMatchObject({ amountPctOfHealth: { of: 'missing' } });
    expect(DamageProfile.safeParse({ ...hit, amountPctOfHealth: { ...ph, of: 'lost' } }).success).toBe(false);
    expect(DamageProfile.safeParse({ ...hit, healthScaling: { ...hs, extra: 1 } }).success).toBe(false);
    const both = DamageProfile.safeParse({ ...hit, healthScaling: hs, amountPctOfHealth: ph });
    expect(both.success).toBe(false);
    expect(both.error?.issues.map((i) => i.message).join('\n')).toMatch(/healthScaling and amountPctOfHealth/);
  });
  it('Dataset: a missing prop inside a product, a multiplier, healthScaling or amountPctOfHealth is reported', () => {
    const d = makeFixture();
    const a = d.abilities[0]!;
    a.damage = [{
      ...hit, id: 'h', amount: { product: [{ prop: 'Damage' }, { prop: 'NoProd' }] },
      multipliers: [{ pct: { prop: 'NoMult' }, condition: null, minTier: 0 }],
      healthScaling: { maxAmount: { prop: 'NoMax' }, fromPct: { prop: 'NoFrom' }, toPct: { const: 0 } },
    } as never, {
      ...hit, id: 'p', amount: { const: 0 }, amountPctOfHealth: { percent: { prop: 'NoPct' }, of: 'max' },
    } as never];
    const msgs = issues(d).join('\n');
    for (const p of ['NoProd', 'NoMult', 'NoMax', 'NoFrom', 'NoPct']) expect(msgs).toMatch(new RegExp(`unknown prop ${p}`));
  });
  it('Dataset: a multiplier condition must be defined on the owner or globally', () => {
    const d = makeFixture();
    d.abilities[0]!.damage[0] = { ...d.abilities[0]!.damage[0]!, multipliers: [{ pct: { const: 10 }, condition: 'ability.nope', minTier: 0 }] } as never;
    expect(issues(d)).toContainEqual(expect.stringContaining('undefined condition ability.nope'));
  });
  it('Dataset: the new forms are rejected on items (ability rows only, M40.1)', () => {
    const forms: Array<[string, Record<string, unknown>]> = [
      ['product', { amount: { product: [{ prop: 'DamagePerChain' }, { const: 2 }] } }],
      ['multipliers', { multipliers: [{ pct: { const: 10 }, condition: null, minTier: 0 }] }],
      ['healthScaling', { kind: 'instant', amount: { const: 1 }, hits: { const: 1 }, healthScaling: { maxAmount: { const: 2 }, fromPct: { const: 100 }, toPct: { const: 0 } } }],
      ['amountPctOfHealth', { kind: 'instant', amount: { const: 0 }, hits: { const: 1 }, amountPctOfHealth: { percent: { const: 5 }, of: 'max' } }],
    ];
    for (const [name, patch] of forms) {
      const d = makeFixture();
      d.items[0]!.damage[0] = { ...d.items[0]!.damage[0]!, ...patch } as never;
      expect(issues(d), name).toContainEqual(expect.stringContaining(`${name} is allowed on ability rows only`));
    }
    const d = makeFixture();
    d.items[1]!.modifiers.push({ ...d.items[1]!.modifiers[0]!, id: 'pm', value: { product: [{ const: 1 }, { const: 2 }] } } as never);
    expect(issues(d)).toContainEqual(expect.stringContaining('product is allowed on ability rows only'));
  });
  it('Dataset: multipliers on a build_up and a stacks condition on a multiplier are rejected', () => {
    const d = makeFixture();
    const a = d.abilities[0]!;
    a.conditions = [...a.conditions, { kind: 'stacks', id: 'ability.ability_sleep_dagger.st', label: 's', max: { const: 3 }, default: 0 }];
    a.damage = [
      { ...hit, id: 'h', amount: { prop: 'Damage' }, multipliers: [{ pct: { const: 10 }, condition: 'ability.ability_sleep_dagger.st', minTier: 0 }] } as never,
      { ...common, id: 'b', kind: 'build_up', perHitPct: { const: 10 }, trigger: 'bullet', onTrigger: 'h', multipliers: [{ pct: { const: 10 }, condition: null, minTier: 0 }] } as never,
    ];
    const msgs = issues(d).join('\n');
    expect(msgs).toMatch(/multiplier condition ability\.ability_sleep_dagger\.st is a stacks condition/);
    expect(msgs).toMatch(/multipliers are not supported on a build_up/);
  });
  it('Dataset: a multiplier condition of any kind but toggle or context is rejected (an ability_slot one too)', () => {
    const d = makeFixture();
    const a = d.abilities[0]!;
    a.conditions = [
      ...a.conditions,
      { kind: 'ability_slot', id: 'ability.ability_sleep_dagger.slot', label: 's', default: 1 },
      { kind: 'context', id: 'ability.ability_sleep_dagger.low', label: 'l', source: 'targetHealthPct', op: 'lt', threshold: { const: 40 } },
    ];
    a.damage = [
      { ...hit, id: 'h', amount: { prop: 'Damage' }, multipliers: [{ pct: { const: 10 }, condition: 'ability.ability_sleep_dagger.slot', minTier: 0 }] } as never,
      { ...hit, id: 'c', amount: { prop: 'Damage' }, multipliers: [
        { pct: { const: 10 }, condition: 'ability.ability_sleep_dagger.low', minTier: 0 },
        { pct: { const: 10 }, condition: 'ability.ability_sleep_dagger.target_hit', minTier: 0 },
      ] } as never,
    ];
    const msgs = issues(d);
    expect(msgs).toContainEqual(expect.stringContaining('multiplier condition ability.ability_sleep_dagger.slot is a ability_slot condition'));
    expect(msgs.filter((m) => m.includes('multiplier condition'))).toHaveLength(1);
  });
  it('Dataset: healthScaling needs fromPct > toPct at every tier (refs resolved at zero stats)', () => {
    const at = (fromPct: unknown, toPct: unknown, deltas?: Record<string, { op: 'add' | 'multiply'; value: number; scales: [] }>) => {
      const d = makeFixture();
      const a = d.abilities[0]!;
      a.props = { ...a.props, FromPct: { key: 'FromPct', value: { base: 100, scales: [{ type: 'spirit', coef: 1, multiply: false }] }, unit: 'percent', label: null, cardType: null, conditional: false } };
      if (deltas) a.upgrades[2] = { ...a.upgrades[2], deltas: { ...a.upgrades[2].deltas, ...deltas } };
      a.damage = [{ ...hit, id: 'h', amount: { prop: 'Damage' }, healthScaling: { maxAmount: { prop: 'Damage' }, fromPct, toPct } } as never];
      return issues(d).filter((m) => m.includes('healthScaling'));
    };
    expect(at({ prop: 'FromPct' }, { const: 30 })).toEqual([]);
    expect(at({ const: 30 }, { const: 30 })[0]).toMatch(/h: healthScaling fromPct 30 must be above toPct 30 at tier 0/);
    expect(at({ const: 30 }, { const: 30 })).toHaveLength(4);
    expect(at({ const: 20 }, { const: 30 })[0]).toMatch(/tier 0/);
    // the T3 delta drops FromPct to 25 (below toPct 30): only tier 3 fails
    const t3 = at({ prop: 'FromPct' }, { const: 30 }, { FromPct: { op: 'add', value: -75, scales: [] } });
    expect(t3).toEqual([expect.stringMatching(/fromPct 25 must be above toPct 30 at tier 3/)]);
    // a multiply delta and a product resolve too: 100 × 0.2 = 20 at T3; product 2 × 10 = 20 at every tier
    expect(at({ prop: 'FromPct' }, { const: 30 }, { FromPct: { op: 'multiply', value: 0.2, scales: [] } })[0]).toMatch(/fromPct 20 .* tier 3/);
    expect(at({ product: [{ const: 2 }, { const: 10 }] }, { const: 30 })).toHaveLength(4);
  });
  it('Dataset: multipliers on an on_hit_proc with amountPctOfHit are rejected (no triggering hit on an ability, M51)', () => {
    const d = makeFixture();
    const proc = { ...common, kind: 'on_hit_proc', trigger: 'bullet', amount: { const: 0 }, procChancePct: null, cooldown: null, extraTargets: null };
    d.abilities[0]!.damage = [
      { ...proc, id: 'p', amountPctOfHit: { const: 20 }, multipliers: [{ pct: { const: 10 }, condition: null, minTier: 0 }] } as never,
      { ...proc, id: 'q', amount: { const: 5 }, multipliers: [{ pct: { const: 10 }, condition: null, minTier: 0 }] } as never,
      { ...proc, id: 'r', amountPctOfHit: null, multipliers: [{ pct: { const: 10 }, condition: null, minTier: 0 }] } as never,
    ];
    const msgs = issues(d).filter((m) => m.includes('amountPctOfHit'));
    expect(msgs).toEqual([expect.stringContaining('effect p: multipliers cannot be combined with amountPctOfHit')]);
  });
  it('the fixture with the new forms on an ability row is valid', () => {
    const d = makeFixture();
    d.abilities[0]!.damage[0] = {
      ...d.abilities[0]!.damage[0]!, amount: { product: [{ prop: 'Damage' }, { const: 2 }] },
      multipliers: [{ pct: { const: 10 }, condition: 'ability.ability_sleep_dagger.target_hit', minTier: 1 }],
      healthScaling: { maxAmount: { prop: 'Damage' }, fromPct: { const: 100 }, toPct: { const: 30 } },
    } as never;
    expect(issues(d)).toEqual([]);
  });
});

describe('ground effects (M42)', () => {
  const base = { heroKey: 'hero_haze', boons: 0, abilities: ['locked', 0, 'locked', 'locked'], items: [] };
  it('groundStaySeconds defaults to 1.5, also when an older input gives combat without it', () => {
    expect(BuildInput.parse(base).combat.groundStaySeconds).toBe(1.5);
    expect(BuildInput.parse({ ...base, combat: { distanceMeters: 20, headshotRate: 0.25 } }).combat).toEqual({ distanceMeters: 20, headshotRate: 0.25, groundStaySeconds: 1.5 });
    expect(BuildInput.parse({ ...base, combat: { groundStaySeconds: 0 } }).combat.groundStaySeconds).toBe(0);
    expect(BuildInput.parse({ ...base, combat: { groundStaySeconds: 30 } }).combat.groundStaySeconds).toBe(30);
  });
  it('groundStaySeconds must be within 0-30', () => {
    expect(BuildInput.safeParse({ ...base, combat: { groundStaySeconds: -0.5 } }).success).toBe(false);
    expect(BuildInput.safeParse({ ...base, combat: { groundStaySeconds: 30.5 } }).success).toBe(false);
  });
  it('zone: true is allowed on dot and pulse profiles and toggle conditions, and only as true', () => {
    const common = { condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, label: 'x', damageType: 'spirit', falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true };
    const dot = { ...common, id: 'd', kind: 'dot', dps: { const: 10 }, duration: { const: 5 }, tickInterval: { const: 0.5 } };
    const pulse = { ...common, id: 'p', kind: 'pulse', perPulse: { const: 10 }, interval: { const: 1 }, duration: { const: 5 } };
    expect(DamageProfile.parse({ ...dot, zone: true })).toMatchObject({ zone: true });
    expect(DamageProfile.parse({ ...pulse, zone: true })).toMatchObject({ zone: true });
    expect(DamageProfile.safeParse({ ...dot, zone: false }).success).toBe(false);
    expect('zone' in DamageProfile.parse(dot)).toBe(false);
    const toggle = { kind: 'toggle', id: 'item.x.in_area', label: 'In the area', default: true };
    expect(ConditionDef.parse({ ...toggle, zone: true })).toMatchObject({ zone: true });
    expect(ConditionDef.safeParse({ ...toggle, zone: false }).success).toBe(false);
  });
});

describe('timed conditions (M57, G1)', () => {
  const ID = 'ability.ability_sleep_dagger.window';
  const common = { condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, label: 'x', damageType: 'spirit', falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true };
  const proc = { ...common, id: 'proc', kind: 'on_hit_proc', trigger: 'bullet', amount: { const: 5 }, procChancePct: null, cooldown: null, extraTargets: null, condition: ID };
  const mod = (stat: string, extra: Record<string, unknown> = {}) => ({ id: 'm', stat, target: 'self', value: { const: 5 }, scope: 'all', condition: ID, minTier: 0, citation: null, assumptions: [], approximate: false, ...extra });
  /** The fixture's Sleep Dagger with a timed toggle (lasts 4 s) and the given effects gated by it; `Lasts` is a prop. */
  const timed = (o: { modifiers?: unknown[]; damage?: unknown[]; cond?: Record<string, unknown> } = {}) => {
    const d = makeFixture();
    const a = d.abilities[0]!;
    a.props = { ...a.props, Lasts: { key: 'Lasts', value: { base: 4, scales: [] }, unit: 'seconds', label: null, cardType: null, conditional: false } };
    a.conditions = [...a.conditions, { kind: 'toggle', id: ID, label: 'Buff for 4 s after a cast', default: true, lasts: { prop: 'Lasts' }, ...(o.cond ?? {}) } as never];
    a.modifiers = [...a.modifiers, ...((o.modifiers ?? []) as never[])];
    a.damage = [...a.damage, ...((o.damage ?? []) as never[])];
    return d;
  };
  it('a toggle and a stacks condition accept lasts (a value ref); a toggle cannot also be a zone', () => {
    const t = { kind: 'toggle', id: 'ability.x.w', label: 'w', default: true, lasts: { prop: 'Lasts' } };
    expect(ConditionDef.parse(t)).toMatchObject({ lasts: { prop: 'Lasts' } });
    expect(ConditionDef.parse({ kind: 'stacks', id: 'ability.x.s', label: 's', max: { const: 3 }, default: 1, lasts: { const: 5 } })).toMatchObject({ lasts: { const: 5 } });
    expect(ConditionDef.safeParse({ ...t, zone: true }).success).toBe(false);
    expect('lasts' in ConditionDef.parse({ kind: 'context', id: 'ability.x.c', label: 'c', source: 'distance', op: 'lt', threshold: { const: 5 }, lasts: { const: 5 } })).toBe(false); // a context condition is never timed (the key is dropped)
  });
  it('accepts a timed toggle that gates a modifier, a bullet proc and a build-up', () => {
    const bu = { ...common, id: 'meter', kind: 'build_up', perHitPct: { const: 10 }, trigger: 'bullet', onTrigger: 'trig', condition: ID };
    const trig = { ...common, id: 'trig', kind: 'instant', amount: { const: 5 }, hits: { const: 1 } };
    expect(issues(timed({ modifiers: [mod('weapon_damage_pct')], damage: [proc, bu, trig] }))).toEqual([]);
    expect(issues(timed({ damage: [{ ...proc, trigger: 'headshot' }] }))).toEqual([]);
  });
  it('lasts is for ability conditions only (an item or a global condition is rejected), and its prop must exist', () => {
    const d = makeFixture();
    d.items[1]!.conditions = [{ ...d.items[1]!.conditions[0]!, lasts: { const: 5 } } as never];
    d.globalConditions = [{ kind: 'toggle', id: 'global.target_parried', label: 'p', default: false, lasts: { const: 5 } }];
    const msgs = issues(d).join('\n');
    expect(msgs).toMatch(/item\.upgrade_pristine_emblem\.target_above_threshold: lasts is for ability conditions only/);
    expect(msgs).toMatch(/global\.target_parried: lasts is for ability conditions only/);
    const e = timed({ cond: { lasts: { prop: 'NoSuchProp' } } });
    expect(issues(e)).toContainEqual(expect.stringContaining('unknown prop NoSuchProp'));
  });
  it('a modifier gated by a timed condition may not move the windows (cooldown, duration, charges, item cooldown), nor be an extra cast or a resist-ignore chance', () => {
    for (const stat of ['ability_cooldown_pct', 'ability_duration_pct', 'ability_charges', 'item_cooldown_pct']) {
      expect(issues(timed({ modifiers: [mod(stat)] })), stat).toContainEqual(expect.stringContaining(`gives ${stat}`));
    }
    expect(issues(timed({ modifiers: [mod('weapon_damage_pct', { extraCast: true })] }))).toContainEqual(expect.stringContaining('extra cast'));
    expect(issues(timed({ modifiers: [mod('weapon_damage_pct', { resistIgnoreChance: { const: 5 } })] }))).toContainEqual(expect.stringContaining('resist-ignore chance'));
    // the same stats behind an untimed condition are fine
    const d = timed();
    d.abilities[0]!.modifiers = [{ ...mod('ability_cooldown_pct'), condition: 'ability.ability_sleep_dagger.target_hit' } as never];
    expect(issues(d)).toEqual([]);
  });
  it('a timed condition gates modifiers and bullet-triggered rows only (no instant, no multiplier, no ability-damage proc)', () => {
    const inst = { ...common, id: 'i', kind: 'instant', amount: { const: 5 }, hits: { const: 1 }, condition: ID };
    expect(issues(timed({ damage: [inst] }))).toContainEqual(expect.stringContaining('may gate modifiers and bullet-triggered rows only'));
    expect(issues(timed({ damage: [{ ...proc, trigger: 'ability_damage' }] }))).toContainEqual(expect.stringContaining('may gate modifiers and bullet-triggered rows only'));
    expect(issues(timed({ damage: [{ ...inst, condition: null, multipliers: [{ pct: { const: 10 }, condition: ID, minTier: 0 }] }] }))).toContainEqual(expect.stringContaining('timed condition'));
  });
  it('an ability with a timed condition has no channel row (the fight\'s cast choice cannot follow its windows)', () => {
    const ch = { ...common, id: 'ch', kind: 'dot', dps: { const: 5 }, duration: { const: 2 }, tickInterval: null, channel: true };
    expect(issues(timed({ damage: [ch] }))).toContainEqual(expect.stringContaining('channel'));
  });
  it('an ability\'s bullet-triggered row has no triggering hit: amountPctOfHit is rejected (M58)', () => {
    const d = makeFixture();
    d.abilities[0]!.damage = [{ ...common, id: 'p', kind: 'on_hit_proc', trigger: 'bullet', amount: { const: 0 }, amountPctOfHit: { const: 10 }, procChancePct: null, cooldown: null, extraTargets: null } as never];
    expect(issues(d)).toContainEqual(expect.stringContaining('amountPctOfHit'));
  });
  it('a timed spirit power buff and a spirit-scaled window or cooldown in one hero would be circular: rejected', () => {
    const sp = mod('spirit_power');
    const ok = timed({ modifiers: [sp] });
    expect(issues(ok)).toEqual([]);
    const scaled = timed({ modifiers: [sp] });
    scaled.abilities[0]!.props.Lasts = { ...scaled.abilities[0]!.props.Lasts!, value: { base: 4, scales: [{ type: 'spirit', coef: 0.03, multiply: false }] } };
    expect(issues(scaled)).toContainEqual(expect.stringContaining('circular'));
    const cd = timed({ modifiers: [sp] });
    cd.abilities[0]!.props.AbilityCooldown = { ...cd.abilities[0]!.props.AbilityCooldown!, value: { base: 30, scales: [{ type: 'spirit', coef: -0.01, multiply: false }] } };
    expect(issues(cd)).toContainEqual(expect.stringContaining('circular'));
  });
});

describe('build-up cooldown and stacks per bullet hit (M59, M60)', () => {
  const stacks = { kind: 'stacks', id: 'ability.ability_sleep_dagger.fix', label: 'Stacks', max: { const: 40 }, default: 0 };
  const common = { condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, label: 'x', damageType: 'spirit', falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true };
  const trig = { ...common, id: 'trig', kind: 'instant', amount: { const: 5 }, hits: { const: 1 } };
  const bu = (o: Record<string, unknown> = {}) => ({ ...common, id: 'meter', kind: 'build_up', perHitPct: { const: 10 }, trigger: 'bullet', onTrigger: 'trig', ...o });
  const mod = (stat: string, condition: string | null = stacks.id) => ({ id: 'm', stat, target: 'self', value: { const: 1 }, scope: 'all', condition, minTier: 0, citation: null, assumptions: [], approximate: false });
  const withEffects = (o: { cond?: Record<string, unknown>; modifiers?: unknown[]; damage?: unknown[] } = {}) => {
    const d = makeFixture();
    const a = d.abilities[0]!;
    a.props = { ...a.props, Cd: { key: 'Cd', value: { base: 10, scales: [] }, unit: 'seconds', label: null, cardType: null, conditional: false } };
    a.conditions = [...a.conditions, { ...stacks, ...(o.cond ?? {}) } as never];
    a.modifiers = [...a.modifiers, ...((o.modifiers ?? []) as never[])];
    a.damage = [...a.damage, ...((o.damage ?? []) as never[])];
    return d;
  };
  it('build_up takes an optional nullable cooldown (a value ref)', () => {
    expect(DamageProfile.parse(bu({ cooldown: { prop: 'Cd' } }))).toMatchObject({ cooldown: { prop: 'Cd' } });
    expect(DamageProfile.parse(bu({ cooldown: null }))).toMatchObject({ cooldown: null });
    expect('cooldown' in DamageProfile.parse(bu())).toBe(false);
  });
  it('a ramp takes exactly one of perSecond, secondsToMax and perHit; headshotBonus only with perHit', () => {
    const cap = { const: 40 };
    const ok = ConditionDef.parse({ ...stacks, ramp: { perHit: { const: 1 }, headshotBonus: { const: 2 }, cap } });
    expect(ok).toMatchObject({ ramp: { perHit: { const: 1 }, headshotBonus: { const: 2 } } });
    expect(ConditionDef.parse(JSON.parse(JSON.stringify(ok)))).toEqual(ok);
    expect(ConditionDef.safeParse({ ...stacks, ramp: { perHit: { const: 1 }, cap } }).success).toBe(true);
    expect(ConditionDef.safeParse({ ...stacks, ramp: { perHit: { const: 1 }, perSecond: { const: 1 }, cap } }).success).toBe(false);
    expect(ConditionDef.safeParse({ ...stacks, ramp: { perHit: { const: 1 }, secondsToMax: { const: 1 }, cap } }).success).toBe(false);
    expect(ConditionDef.safeParse({ ...stacks, ramp: { perSecond: { const: 1 }, headshotBonus: { const: 2 }, cap } }).success).toBe(false);
    expect(ConditionDef.safeParse({ ...stacks, ramp: { headshotBonus: { const: 2 }, cap } }).success).toBe(false);
    expect(ConditionDef.safeParse({ ...stacks, ramp: { cap } }).success).toBe(false);
  });
  it('accepts a build-up cooldown on an ability row and a per-hit ramp on an ability condition', () => {
    const d = withEffects({ cond: { ramp: { perHit: { const: 1 }, headshotBonus: { const: 2 }, cap: { const: 40 } } }, modifiers: [mod('flat_weapon_damage')], damage: [bu({ cooldown: { prop: 'Cd' } }), trig] });
    expect(issues(d)).toEqual([]);
  });
  it('a build-up cooldown is for ability rows only, not with refreshOnHit, and not gated by a timed condition', () => {
    const d = makeFixture();
    d.items[1]!.damage = [bu({ cooldown: { const: 5 } }) as never, trig as never];
    expect(issues(d)).toContainEqual(expect.stringContaining('a build-up cooldown is allowed on ability rows only'));
    expect(issues(withEffects({ damage: [bu({ cooldown: { prop: 'Cd' }, refreshOnHit: true }), trig] }))).toContainEqual(expect.stringContaining('refreshOnHit'));
    const timed = withEffects({ damage: [bu({ cooldown: { prop: 'Cd' }, condition: 'ability.ability_sleep_dagger.w' }), trig] });
    timed.abilities[0]!.conditions.push({ kind: 'toggle', id: 'ability.ability_sleep_dagger.w', label: 'w', default: true, lasts: { prop: 'Cd' } } as never);
    expect(issues(timed)).toContainEqual(expect.stringContaining('timed'));
  });
  it('a per-hit ramp is for ability conditions only, and its refs must exist', () => {
    const d = makeFixture();
    d.items[1]!.conditions = [{ ...stacks, id: 'item.upgrade_pristine_emblem.fix', ramp: { perHit: { const: 1 }, cap: { const: 5 } } } as never];
    d.globalConditions = [{ ...stacks, id: 'global.fix', ramp: { perHit: { const: 1 }, cap: { const: 5 } } } as never];
    const msgs = issues(d).join('\n');
    expect(msgs).toMatch(/item\.upgrade_pristine_emblem\.fix: a per-hit ramp is for ability conditions only/);
    expect(msgs).toMatch(/global\.fix: a per-hit ramp is for ability conditions only/);
    expect(issues(withEffects({ cond: { ramp: { perHit: { prop: 'Nope' }, headshotBonus: { prop: 'Nope2' }, cap: { const: 5 } } } }))).toEqual(
      expect.arrayContaining([expect.stringContaining('unknown prop Nope'), expect.stringContaining('unknown prop Nope2')]),
    );
  });
  it('a modifier gated by a per-hit ramp may not give a stat that feeds the hit rate', () => {
    const ramp = { perHit: { const: 1 }, cap: { const: 40 } };
    for (const stat of ['fire_rate_pct', 'clip_size_pct', 'clip_size_flat', 'reload_time_pct', 'spirit_power', 'spirit_power_pct']) {
      expect(issues(withEffects({ cond: { ramp }, modifiers: [mod(stat)] })), stat).toContainEqual(expect.stringContaining(`gives ${stat}`));
    }
    // other stats are fine, and the same stats behind a time ramp or another condition are fine
    expect(issues(withEffects({ cond: { ramp }, modifiers: [mod('flat_weapon_damage'), mod('weapon_damage_pct')].map((m, i) => ({ ...m, id: `m${i}` })) }))).toEqual([]);
    expect(issues(withEffects({ cond: { ramp: { perSecond: { const: 1 }, cap: { const: 40 } } }, modifiers: [mod('fire_rate_pct')] }))).toEqual([]);
  });
});
