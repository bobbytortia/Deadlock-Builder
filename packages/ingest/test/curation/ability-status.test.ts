/** AE1: ability curations may set modelStatus; a curation replaces the auto rows; batches merge without duplicate keys. */
import type { DamageProfile } from '@dbm/schema';
import { describe, expect, it } from 'vitest';
import { ABILITY_BATCHES, ABILITY_CURATIONS, mergeAbilityBatches } from '../../src/curation/abilities/index.ts';
import { registry } from '../../src/curation/index.ts';
import type { Curation } from '../../src/curation/types.ts';
import { newReportSink } from '../../src/errors.ts';
import { normaliseAbilities } from '../../src/normalise/abilities.ts';
import { normaliseHeroes } from '../../src/normalise/heroes.ts';
import { buildLang } from '../../src/normalise/lang.ts';
import { heroRaw, releases } from '../fixtures.ts';

const abilityData = (k: string) => ({
  Key: k, Name: k, AbilityCooldown: { Value: 30, Scale: { Value: 1, Type: 'cooldown' } },
  Damage: { Value: 65, Scale: { Value: 2.2, Type: 'spirit' } }, Upgrades: [{ Foo: 1 }, { Foo: 2 }, { Foo: 3 }],
});
const card = (k: string) => ({
  Key: k, Name: k, DescKey: 'd', Info1: { Main: { Props: [{ Key: 'Damage', Name: 'Damage', Value: 65, Type: 'tech_damage' }] }, Alt: [] },
  Upgrades: [{ DescKey: 't1' }, { DescKey: 't2' }, { DescKey: 't3' }], Headers: { AbilityCooldown: { Name: 'Cooldown', Value: 30, Type: 'cooldown' } },
});
const lang = buildLang({ d: 'Desc' });

/** Normalise Haze's four fixture abilities with `curation`; returns them by key. */
const run = (curation: (keys: string[]) => Record<string, Curation>) => {
  const { heroes } = normaliseHeroes({ hero_haze: heroRaw(13, 'Haze') }, releases({ id: 13, hero: 'Haze', date: '2024-04-24' }), newReportSink());
  const keys = heroes[0]!.abilityKeys;
  const data: Record<string, unknown> = {};
  const cards: Record<string, unknown> = { hero_haze: { Name: 'Haze' } };
  keys.forEach((k, i) => {
    data[k] = abilityData(k);
    (cards.hero_haze as Record<string, unknown>)[String(i + 1)] = card(k);
  });
  const { abilities } = normaliseAbilities(data, cards, heroes, lang, curation(keys), newReportSink());
  return { keys, byKey: new Map(abilities.map((a) => [a.key, a])) };
};

const source = { page: 'Haze', url: 'https://deadlock.wiki/Haze', revid: 1 };
const status = (modelStatus: 'no_damage' | 'unmodelled', modelNotes: string): Curation => ({
  source, damage: [], modifiers: [], conditions: [], modelNotes, modelStatus,
});
const hit: DamageProfile = {
  id: 'hit', kind: 'instant', label: 'Hit', damageType: 'spirit', amount: { prop: 'Damage' }, hits: { const: 1 },
  condition: null, minTier: 0, citation: null, assumptions: [], approximate: false,
  falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
};

describe('ability curation status (AE1)', () => {
  it('the uncurated fixture ability is auto-classified with a damage row', () => {
    const { keys, byKey } = run(() => ({}));
    const a = byKey.get(keys[0]!)!;
    expect(a.modelStatus).toBe('auto');
    expect(a.damage.length).toBeGreaterThan(0);
  });

  it("modelStatus 'unmodelled' with no rows: an unmodelled ability with its modelNotes and no damage", () => {
    const { keys, byKey } = run((k) => ({ [k[0]!]: status('unmodelled', 'Not counted: the weapon buff (AE5).') }));
    const a = byKey.get(keys[0]!)!;
    expect(a).toMatchObject({ modelStatus: 'unmodelled', modelNotes: 'Not counted: the weapon buff (AE5).', damage: [], modifiers: [], conditions: [] });
    expect(byKey.get(keys[1]!)!.modelStatus).toBe('auto'); // others untouched
  });

  it("modelStatus 'no_damage' likewise", () => {
    const { keys, byKey } = run((k) => ({ [k[2]!]: status('no_damage', 'Heals only.') }));
    expect(byKey.get(keys[2]!)).toMatchObject({ modelStatus: 'no_damage', modelNotes: 'Heals only.', damage: [] });
  });

  it("a curated ability's auto rows are replaced, not appended", () => {
    const { keys, byKey } = run((k) => ({ [k[0]!]: { source, damage: [hit], modifiers: [], conditions: [], modelNotes: null } }));
    const a = byKey.get(keys[0]!)!;
    expect(a.modelStatus).toBe('curated');
    expect(a.damage).toEqual([hit]);
  });

  it('a curation with no rows and no status still replaces the auto rows (curated, empty)', () => {
    const { keys, byKey } = run((k) => ({ [k[0]!]: { source, damage: [], modifiers: [], conditions: [], modelNotes: null } }));
    expect(byKey.get(keys[0]!)).toMatchObject({ modelStatus: 'curated', damage: [] });
  });

  it('an unmodelled or no_damage curation with damage rows, or without modelNotes, fails', () => {
    expect(() => run((k) => ({ [k[0]!]: { ...status('unmodelled', 'x'), damage: [hit] } }))).toThrow(/must have no damage rows/);
    expect(() => run((k) => ({ [k[0]!]: status('no_damage', '') }))).toThrow(/needs modelNotes/);
  });
});

describe('ability batches', () => {
  const c = (page: string): Curation => ({ source: { page, url: `https://deadlock.wiki/${page}`, revid: 1 }, damage: [], modifiers: [], conditions: [], modelNotes: null });

  it('merges distinct keys from every batch', () => {
    expect(mergeAbilityBatches([{ a: c('A') }, {}, { b: c('B') }])).toEqual({ a: c('A'), b: c('B') });
  });

  it('a key in two batches fails, naming both', () => {
    expect(() => mergeAbilityBatches([{ a: c('A') }, {}, { a: c('A') }])).toThrow(/"a" is defined by more than one batch \(batch1 and batch3\)/);
  });

  it('the seven real batches merge into the registry', () => {
    expect(ABILITY_BATCHES).toHaveLength(7);
    const total = ABILITY_BATCHES.reduce((n, b) => n + Object.keys(b).length, 0);
    expect(Object.keys(ABILITY_CURATIONS)).toHaveLength(total);
    expect(registry.abilities).toBe(ABILITY_CURATIONS);
  });
});
