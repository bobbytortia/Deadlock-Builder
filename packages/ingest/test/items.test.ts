import { describe, expect, it } from 'vitest';
import { newReportSink } from '../src/errors.ts';
import { normaliseItems } from '../src/normalise/items.ts';
import { buildLang } from '../src/normalise/lang.ts';
import { itemCard, itemRaw } from './fixtures.ts';

const lang = buildLang({ x_desc: 'Hello {g:citadel_inline_attribute:\'BonusFireRate\'}' });
const run = (data: Record<string, unknown>, cards: Record<string, unknown>, report = newReportSink()) =>
  normaliseItems(data, cards, lang, {}, report);

describe('items filter', () => {
  it('excludes Street Brawl, 9999/tier-5, disabled and unnamed entries and groups reasons', () => {
    const r = newReportSink();
    const data = {
      upgrade_ok: itemRaw('Ok'),
      upgrade_sb: itemRaw('SB', { StreetBrawl: true }),
      upgrade_t5: itemRaw('T5', { Tier: 5, Cost: 9999 }),
      upgrade_unnamed: itemRaw(null),
      upgrade_off: itemRaw('Off', { IsDisabled: true }),
    };
    const cards = Object.fromEntries(Object.keys(data).map((k) => [k, itemCard()]));
    const { items } = run(data, cards, r);
    expect(items.map((i) => i.key)).toEqual(['upgrade_ok']);
    expect(r.excludedItems).toMatchObject({ street_brawl: ['upgrade_sb'], tier_5: ['upgrade_t5'], unnamed: ['upgrade_unnamed'], disabled: ['upgrade_off'] });
  });

  it('a component outside the included set fails', () => {
    const data = { upgrade_a: itemRaw('A', { Components: ['upgrade_gone'] }) };
    expect(() => run(data, { upgrade_a: itemCard() })).toThrow(/component upgrade_gone/);
  });

  it('never outputs PropertyUpgrades / CorruptedUpgrades', () => {
    const data = { upgrade_a: itemRaw('A', { Damage: 5, PropertyUpgrades: { Damage: 25, Hidden: 3 }, CorruptedUpgrades: { Damage: 47, Corrupt: 1 } }) };
    const { items } = run(data, { upgrade_a: itemCard() });
    const s = JSON.stringify(items);
    expect(s).not.toContain('PropertyUpgrades');
    expect(s).not.toContain('Hidden');
    expect(s).not.toContain('Corrupt');
    expect(Object.keys(items[0]!.props)).toEqual(['Damage']);
  });

  it('maps slot, activation, components, description', () => {
    const data = {
      upgrade_base: itemRaw('Base', { Slot: 'Tech', Tier: 1 }),
      upgrade_b: itemRaw('B', { Slot: 'Armor', Activation: 'InstantCastToggle', Tier: 2, Cost: 1600, Components: ['upgrade_base'], Description: "+{g:citadel_inline_attribute:'BonusWeaponDamage'}" }),
    };
    const { items } = run(data, { upgrade_base: itemCard(), upgrade_b: itemCard() });
    const b = items.find((i) => i.key === 'upgrade_b')!;
    expect(b).toMatchObject({ slot: 'vitality', activation: 'toggle', components: ['upgrade_base'], description: '+Bonus Weapon Damage' });
    expect(items.find((i) => i.key === 'upgrade_base')!.slot).toBe('spirit');
  });

  it('an unknown activation fails', () => {
    expect(() => run({ upgrade_a: itemRaw('A', { Activation: 'Weird' }) }, { upgrade_a: itemCard() })).toThrow(/Activation/);
  });
});

describe('items innate modifiers and status', () => {
  const card = (type: string | null, main: unknown[], alt: unknown[] = []) =>
    itemCard({ Info1: { Type: type, DescKey: '#x_desc', Cooldown: null, ChargeUp: null, Main: main, Alt: alt } });

  it('maps innate stats to modifiers (A7 for SpiritPower) and ignores listed keys', () => {
    const data = { upgrade_a: itemRaw('A', { BonusHealth: 50, SpiritPower: 8, BonusSprintSpeed: '1m', BaseAttackDamagePercent: 12 }) };
    const cards = { upgrade_a: card('Innate', [{ Key: 'BonusHealth', Value: 50 }, { Key: 'SpiritPower', Value: 8 }, { Key: 'BaseAttackDamagePercent', Value: 12, Type: 'bullet_damage' }], [{ Key: 'BonusSprintSpeed', Value: '1m' }]) };
    const r = newReportSink();
    const { items } = run(data, cards, r);
    const it = items[0]!;
    expect(it.modifiers.map((m) => [m.id, m.stat, m.scope, m.assumptions])).toEqual([
      ['innate_bonus_health', 'max_health', 'all', []],
      ['innate_spirit_power', 'spirit_power', 'all', ['A7']],
      ['innate_base_attack_damage_percent', 'weapon_damage_pct', 'weapon', []],
    ]);
    expect(it.modifiers[0]).toMatchObject({ target: 'self', value: { prop: 'BonusHealth' }, condition: null, minTier: 0, citation: 'items', approximate: false });
    expect(it.modelStatus).toBe('no_damage');
    expect(r.ignoredInnate).toEqual([{ item: 'upgrade_a', key: 'BonusSprintSpeed' }]);
  });

  it('an unknown innate key fails', () => {
    const data = { upgrade_a: itemRaw('A', { BrandNewStat: 5 }) };
    const cards = { upgrade_a: card('Innate', [{ Key: 'BrandNewStat', Value: 5 }]) };
    expect(() => run(data, cards)).toThrow(/BrandNewStat/);
  });

  it('conditional innate props produce no modifier; damage props outside innate make the item unmodelled', () => {
    const data = { upgrade_a: itemRaw('A', { BonusHealth: 10, Damage: { Value: 5, Scale: { Value: 1, Type: 'spirit' } } }) };
    const cards = { upgrade_a: itemCard({
      Info1: { Type: 'Innate', DescKey: null, Cooldown: null, ChargeUp: null, Main: [{ Key: 'BonusHealth', Value: 10, UsageFlags: 'ConditionallyApplied' }], Alt: [] },
      Info2: { Type: 'Passive', DescKey: null, Cooldown: 3, ChargeUp: null, Main: [{ Key: 'Damage', Value: 5, Type: 'tech_damage' }], Alt: [] },
    }) };
    const { items } = run(data, cards);
    expect(items[0]!.modifiers).toEqual([]);
    expect(items[0]!.modelStatus).toBe('unmodelled');
    expect(items[0]!.modelNotes).toMatch(/Damage/);
    expect(items[0]!.sections.map((s) => [s.type, s.cooldown, s.propKeys])).toEqual([['innate', null, ['BonusHealth']], ['passive', 3, ['Damage']]]);
  });

  it('a section with Type null becomes passive and is reported', () => {
    const r = newReportSink();
    const { items } = run({ upgrade_a: itemRaw('A') }, { upgrade_a: card(null, []) }, r);
    expect(items[0]!.sections[0]!.type).toBe('passive');
    expect(r.nullTypeSections).toEqual([{ item: 'upgrade_a', section: 'Info1' }]);
  });

  it('section descriptions resolve through Lang (and unresolved ones are counted)', () => {
    const r = newReportSink();
    const { items } = run({ upgrade_a: itemRaw('A') }, { upgrade_a: card('Passive', []) }, r);
    expect(items[0]!.sections[0]!.description).toBe('Hello Bonus Fire Rate');
    const r2 = newReportSink();
    normaliseItems({ upgrade_a: itemRaw('A') }, { upgrade_a: itemCard({ Info1: { Type: 'Passive', DescKey: '#missing', Cooldown: null, Main: [], Alt: [] } }) }, lang, {}, r2);
    expect(r2.unresolvedDescriptions).toHaveLength(1);
  });

  it('an innate prop whose raw value is empty is skipped and reported', () => {
    const data = { upgrade_a: itemRaw('A', { BaseAttackDamagePercent: '' }) };
    const cards = { upgrade_a: card('Innate', [{ Key: 'BaseAttackDamagePercent', Value: '', Type: 'bullet_damage' }]) };
    const r = newReportSink();
    const { items } = run(data, cards, r);
    expect(items[0]!.modifiers).toEqual([]);
    expect(r.missingInnateProps).toHaveLength(1);
  });
});

describe('curation modelStatus', () => {
  const key = 'upgrade_a';
  const base = { source: { page: 'A', url: 'https://deadlock.wiki/A', revid: 1 }, damage: [], modifiers: [], conditions: [] };
  const go = (cur: Record<string, import('../src/curation/types.ts').Curation>) =>
    normaliseItems({ [key]: itemRaw('A') }, { [key]: itemCard() }, lang, cur, newReportSink()).items[0]!;

  it('a curation with modelStatus no_damage sets that status and keeps the notes', () => {
    const item = go({ [key]: { ...base, modelNotes: 'Nothing to model', modelStatus: 'no_damage' } });
    expect(item.modelStatus).toBe('no_damage');
    expect(item.modelNotes).toBe('Nothing to model');
  });

  it('a curation with modelStatus unmodelled sets that status and keeps the notes (Return Fire)', () => {
    const item = go({ [key]: { ...base, modelNotes: 'damage depends on incoming damage; project 2', modelStatus: 'unmodelled' } });
    expect(item.modelStatus).toBe('unmodelled');
    expect(item.modelNotes).toBe('damage depends on incoming damage; project 2');
    expect(item.damage).toEqual([]);
  });

  it('a curation without modelStatus is curated', () => {
    expect(go({ [key]: { ...base, modelNotes: null } }).modelStatus).toBe('curated');
  });
});
