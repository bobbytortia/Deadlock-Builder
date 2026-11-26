import { describe, expect, it } from 'vitest';
import { BuildInput, Dataset, Item, ScaleType, ShareableBuild } from '../index.ts';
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
    expect(b.combat).toEqual({ distanceMeters: 0, headshotRate: 0 });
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
