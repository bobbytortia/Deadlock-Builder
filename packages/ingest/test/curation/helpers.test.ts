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
});
