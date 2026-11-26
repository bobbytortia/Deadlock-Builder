import { describe, expect, it } from 'vitest';
import { cleanText, splitWords } from '../src/normalise/text.ts';
import { buildLang } from '../src/normalise/lang.ts';

describe('cleanText', () => {
  it('strips html and entities', () => {
    expect(cleanText('Your bullets <span class="highlight">shock</span> a&nbsp;target.<br>Next')).toBe('Your bullets shock a target. Next');
  });
  it('resolves inline attributes into words', () => {
    expect(cleanText("Gain {g:citadel_inline_attribute:'BonusWeaponDamage'} now")).toBe('Gain Bonus Weapon Damage now');
  });
  it('drops other placeholders', () => {
    expect(cleanText('Deals {s:Damage} damage')).toBe('Deals damage');
  });
  it('splitWords', () => {
    expect(splitWords('BonusWeaponDamage')).toBe('Bonus Weapon Damage');
    expect(splitWords('bonus_fire_rate')).toBe('Bonus Fire Rate');
  });
});

describe('buildLang', () => {
  it('looks up with or without #, case-insensitively', () => {
    const l = buildLang({ Foo_desc: 'x', nested: { bar: 'y' } });
    expect(l('#foo_desc')).toBe('x');
    expect(l('bar')).toBe('y');
    expect(l('nope')).toBeNull();
    expect(l(null)).toBeNull();
    expect(l.size).toBe(2);
  });
  it('fails on an empty page', () => expect(() => buildLang({})).toThrow());
});
