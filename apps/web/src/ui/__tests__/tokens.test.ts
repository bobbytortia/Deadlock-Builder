import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(__dirname, '../../styles/tokens.css'), 'utf8');
const token = (name: string): string => {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(css);
  if (!m) throw new Error(`token --${name} missing`);
  return m[1]!;
};

const lum = (hex: string) => {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

describe('design tokens', () => {
  it('match the spec palette', () => {
    expect([token('c-page'), token('c-panel'), token('c-raised'), token('c-hairline')]).toEqual(['#0f0d0b', '#17140f', '#211c15', '#3a3226']);
    expect([token('c-gold'), token('c-gold-hover'), token('c-text'), token('c-text-muted')]).toEqual(['#c8a463', '#e0bd78', '#efe6d2', '#a89f8c']);
    expect([token('c-weapon'), token('c-vitality'), token('c-spirit')]).toEqual(['#e08a3c', '#62b35a', '#a070e0']);
    expect([token('c-danger'), token('c-approx')]).toEqual(['#d4574a', '#d9a441']);
  });

  it('keep the old variable names as aliases', () => {
    for (const old of ['bg', 'panel', 'panel-2', 'border', 'text', 'muted', 'accent', 'accent-ink', 'danger', 'ok', 'weapon', 'spirit', 'vitality', 'radius', 'focus']) {
      expect(css).toMatch(new RegExp(`--${old}:`));
    }
  });

  it('text colours reach 4.5:1 on every surface they sit on', () => {
    const surfaces = ['c-page', 'c-panel', 'c-raised'].map(token);
    for (const fg of ['c-text', 'c-text-muted', 'c-gold', 'c-gold-hover', 'c-weapon', 'c-vitality', 'c-spirit', 'c-approx', 'c-ok']) {
      for (const bg of surfaces) expect(contrast(token(fg), bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    // danger text is used on the page and panels only
    for (const bg of ['c-page', 'c-panel'].map(token)) expect(contrast(token('c-danger'), bg)).toBeGreaterThanOrEqual(4.5);
    // ink on the gold button
    expect(contrast(token('c-gold-ink'), token('c-gold'))).toBeGreaterThanOrEqual(4.5);
  });
});
