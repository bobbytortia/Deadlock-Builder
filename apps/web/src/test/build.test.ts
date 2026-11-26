import { describe, expect, it } from 'vitest';
import { appReducer, buildReducer, canAdd, emptyBuild, initialApp, investmentBonus, MAX_ITEMS, spendByCategory } from '../state/build';
import { makeFixture } from '@fixture';

const withHero = () => buildReducer(emptyBuild(), { type: 'selectHero', heroKey: 'hero_haze' });

describe('buildReducer', () => {
  it('adds and removes items', () => {
    let s = withHero();
    s = buildReducer(s, { type: 'addItem', key: 'a' });
    s = buildReducer(s, { type: 'addItem', key: 'b' });
    expect(s.items).toEqual(['a', 'b']);
    s = buildReducer(s, { type: 'removeItem', key: 'a' });
    expect(s.items).toEqual(['b']);
  });

  it('refuses duplicates', () => {
    let s = buildReducer(withHero(), { type: 'addItem', key: 'a' });
    expect(canAdd(s, 'a')).toBe('duplicate');
    s = buildReducer(s, { type: 'addItem', key: 'a' });
    expect(s.items).toEqual(['a']);
  });

  it('caps at 12 items', () => {
    let s = withHero();
    for (let i = 0; i < 15; i++) s = buildReducer(s, { type: 'addItem', key: `item_${i}` });
    expect(s.items).toHaveLength(MAX_ITEMS);
    expect(canAdd(s, 'other')).toBe('full');
  });

  it('resets items, abilities and conditions when the hero changes, but keeps boons and target', () => {
    let s = withHero();
    s = buildReducer(s, { type: 'addItem', key: 'a' });
    s = buildReducer(s, { type: 'setAbility', slot: 1, state: 2 });
    s = buildReducer(s, { type: 'setCondition', id: 'global.x', value: true });
    s = buildReducer(s, { type: 'setBoons', boons: 10 });
    s = buildReducer(s, { type: 'setTarget', patch: { maxHealth: 4000 } });
    s = buildReducer(s, { type: 'selectHero', heroKey: 'hero_other' });
    expect(s.items).toEqual([]);
    expect(s.abilities).toEqual(['locked', 'locked', 'locked', 'locked']);
    expect(s.conditions).toEqual({});
    expect(s.boons).toBe(10);
    expect(s.target.maxHealth).toBe(4000);
  });

  it('clamps boons to 0..35 and rounds', () => {
    const s = withHero();
    expect(buildReducer(s, { type: 'setBoons', boons: 99 }).boons).toBe(35);
    expect(buildReducer(s, { type: 'setBoons', boons: -4 }).boons).toBe(0);
    expect(buildReducer(s, { type: 'setBoons', boons: 7.6 }).boons).toBe(8);
    expect(buildReducer(s, { type: 'setBoons', boons: Number.NaN }).boons).toBe(0);
  });

  it('shares target and combat across both sides in compare mode', () => {
    let a = appReducer(initialApp(), { type: 'build', side: 'left', action: { type: 'selectHero', heroKey: 'hero_haze' } });
    a = appReducer(a, { type: 'enterCompare' });
    a = appReducer(a, { type: 'build', side: 'right', action: { type: 'setTarget', patch: { maxHealth: 7000 } } });
    expect(a.left.target.maxHealth).toBe(7000);
    a = appReducer(a, { type: 'build', side: 'left', action: { type: 'addItem', key: 'x' } });
    expect(a.right.items).toEqual([]);
  });
});

describe('investment helpers', () => {
  const ds = makeFixture();
  it('sums spend per category and picks the cumulative bonus', () => {
    const spend = spendByCategory(ds, ['upgrade_chain_lightning', 'upgrade_pristine_emblem']);
    expect(spend).toEqual({ weapon: 4800, spirit: 0, vitality: 0 });
    expect(investmentBonus(ds, 'weapon', 4800)).toBe(46);
    expect(investmentBonus(ds, 'weapon', 1600)).toBe(9);
    expect(investmentBonus(ds, 'weapon', 500)).toBe(0);
  });
});
