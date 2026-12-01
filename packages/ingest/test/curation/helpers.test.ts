import { describe, expect, it } from 'vitest';
import { Dataset } from '@dbm/schema';
import { loadSnapshot1130, withCuration } from './helpers.ts';
import type { Curation } from '../../src/curation/index.ts';

const fake: Curation = {
  source: { page: 'Test', url: 'https://deadlock.wiki/Test', revid: 1 },
  damage: [],
  modifiers: [],
  conditions: [],
  modelNotes: 'fake curation',
};

describe('withCuration', () => {
  const snap = loadSnapshot1130();
  const target = snap.items.find((i) => i.modelStatus !== 'curated')!;

  it('applies a curation to a clone, leaves the original untouched, and parses', () => {
    const before = JSON.stringify(snap);
    const out = withCuration(snap, [target.key], { items: { [target.key]: fake } });
    const item = out.items.find((i) => i.key === target.key)!;
    expect(item.modelStatus).toBe('curated');
    expect(item.modelNotes).toBe('fake curation');
    expect(item.modifiers).toEqual(target.modifiers);
    expect(() => Dataset.parse(out)).not.toThrow();
    expect(JSON.stringify(snap)).toBe(before);
    expect(snap.items.find((i) => i.key === target.key)!.modelStatus).toBe(target.modelStatus);
    expect(out).not.toBe(snap);
  });

  it('throws when a key has no curation', () => {
    expect(() => withCuration(snap, ['nope'], { items: {} })).toThrow(/no item curation/);
  });

  it('throws when the item is already curated', () => {
    const once = withCuration(snap, [target.key], { items: { [target.key]: fake } });
    expect(() => withCuration(once, [target.key], { items: { [target.key]: fake } })).toThrow(/already curated/);
  });

  it('concatenates modifiers after the innate ones and assigns damage and conditions', () => {
    const t = snap.items.find((i) => i.modifiers.length > 0 && Object.keys(i.props).length > 0 && i.modelStatus !== 'curated')!;
    const prop = Object.keys(t.props)[0]!;
    const full: Curation = {
      ...fake,
      modifiers: [
        {
          id: 'cur_mod', stat: 'spirit_power', target: 'self', value: { prop }, scope: 'all', condition: null,
          minTier: 0, citation: null, assumptions: [], approximate: false,
        },
      ],
      damage: [
        {
          id: 'cur_dmg', kind: 'instant', amount: { prop }, hits: { const: 1 }, label: 'Cur', damageType: 'spirit',
          falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true, condition: null, minTier: 0,
          citation: null, assumptions: [], approximate: false,
        },
      ],
      conditions: [{ kind: 'toggle', id: `item.${t.key}.cur`, label: 'Cur', default: false }],
    };
    const before = JSON.stringify(snap);
    const out = withCuration(snap, [t.key], { items: { [t.key]: full } });
    const item = out.items.find((i) => i.key === t.key)!;
    expect(item.modifiers.map((m) => m.id)).toEqual([...t.modifiers.map((m) => m.id), 'cur_mod']);
    expect(item.damage.map((d) => d.id)).toEqual(['cur_dmg']);
    expect(item.conditions.map((c) => c.id)).toEqual([`item.${t.key}.cur`]);
    expect(JSON.stringify(snap)).toBe(before);
  });

  it('modelStatus no_damage on the curation sets that status and the notes, and still parses', () => {
    const out = withCuration(snap, [target.key], {
      items: { [target.key]: { ...fake, modelNotes: 'page read, nothing to model', modelStatus: 'no_damage' } },
    });
    const item = out.items.find((i) => i.key === target.key)!;
    expect(item.modelStatus).toBe('no_damage');
    expect(item.modelNotes).toBe('page read, nothing to model');
    expect(() => Dataset.parse(out)).not.toThrow();
  });

  it('modelStatus unmodelled on the curation sets that status and the notes, mirroring the normaliser, and still parses', () => {
    const out = withCuration(snap, [target.key], {
      items: { [target.key]: { ...fake, modelNotes: 'damage depends on incoming damage; project 2', modelStatus: 'unmodelled' } },
    });
    const item = out.items.find((i) => i.key === target.key)!;
    expect(item.modelStatus).toBe('unmodelled');
    expect(item.modelNotes).toBe('damage depends on incoming damage; project 2');
    expect(item.damage).toEqual([]);
    expect(() => Dataset.parse(out)).not.toThrow();
  });
});
