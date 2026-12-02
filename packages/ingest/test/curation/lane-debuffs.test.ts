/**
 * Lane mode (spec lane-mode §5.2, §5.4): enemy-output debuffs are curated as enemy_fire_rate_pct / enemy_weapon_damage_pct,
 * and NO_CROSS names the items whose `target: 'enemy'` modifiers are not debuffs sitting on the target.
 * Reads the regenerated data/dataset.json.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Dataset } from '@dbm/schema';
import type { Item, Modifier, ValueRef } from '@dbm/schema';
import { NO_CROSS } from '../../../optimiser/src/lane/cross.ts';

const ds = Dataset.parse(JSON.parse(readFileSync(new URL('../../../../data/dataset.json', import.meta.url), 'utf8')));
const item = (key: string): Item => {
  const i = ds.items.find((x) => x.key === key);
  if (!i) throw new Error(`no item ${key}`);
  return i;
};
const base = (i: Item, p: string): number => {
  const v = i.props[p]?.value;
  if (!v) throw new Error(`${i.key} has no prop ${p}`);
  return v.base;
};
const resolve = (i: Item, v: ValueRef): number => {
  if ('const' in v) return v.const;
  if ('prop' in v) return (v.negate ? -1 : 1) * base(i, v.prop);
  throw new Error('unsupported ValueRef in test');
};
const find = (key: string, stat: string): Modifier => {
  const m = item(key).modifiers.find((x) => x.stat === stat);
  if (!m) throw new Error(`${key} has no ${stat} modifier`);
  return m;
};

describe('lane-mode enemy-output debuffs', () => {
  it('Rusted Barrel cuts the target fire rate by FireRateSlow, gated by its toggle', () => {
    const i = item('upgrade_withering_whip');
    const m = find('upgrade_withering_whip', 'enemy_fire_rate_pct');
    expect(m.target).toBe('enemy');
    expect(resolve(i, m.value)).toBe(-32);
    expect(m.condition).toBe('item.upgrade_withering_whip.active');
  });

  it('Disarming Hex cuts the target weapon damage while the disarm lasts', () => {
    const i = item('upgrade_greater_withering_whip');
    const m = find('upgrade_greater_withering_whip', 'enemy_weapon_damage_pct');
    expect(m.target).toBe('enemy');
    expect(resolve(i, m.value)).toBe(-100);
    expect(m.condition).toBe('item.upgrade_greater_withering_whip.active');
  });

  it("Hunter's Aura, Suppressor and Juggernaut cut the target fire rate", () => {
    const aura = item('upgrade_bullet_armor_reduction_aura');
    expect(resolve(aura, find(aura.key, 'enemy_fire_rate_pct').value)).toBe(-15);
    const sup = item('upgrade_suppressor');
    expect(resolve(sup, find(sup.key, 'enemy_fire_rate_pct').value)).toBe(-28);
    const jug = item('upgrade_juggernaut');
    expect(resolve(jug, find(jug.key, 'enemy_fire_rate_pct').value)).toBe(-40);
  });

  it('every NO_CROSS key exists in the dataset and has an enemy-target modifier', () => {
    expect(NO_CROSS.size).toBeGreaterThan(0);
    for (const key of NO_CROSS) {
      expect(item(key).modifiers.some((m) => m.target === 'enemy'), key).toBe(true);
    }
  });

  it('the owner-only amps are in NO_CROSS and the target debuffs are not', () => {
    for (const k of ['upgrade_glitch', 'upgrade_cheat_death', 'upgrade_melee_rebuttal', 'upgrade_juggernaut']) expect(NO_CROSS.has(k), k).toBe(true);
    for (const k of ['upgrade_escalating_exposure', 'upgrade_focus_lens', 'upgrade_withering_whip']) expect(NO_CROSS.has(k), k).toBe(false);
  });

  it('each curated debuff is active under the dataset default conditions', () => {
    const cases: [string, string][] = [
      ['upgrade_withering_whip', 'enemy_fire_rate_pct'],
      ['upgrade_greater_withering_whip', 'enemy_weapon_damage_pct'],
      ['upgrade_bullet_armor_reduction_aura', 'enemy_fire_rate_pct'],
      ['upgrade_suppressor', 'enemy_fire_rate_pct'],
      ['upgrade_juggernaut', 'enemy_fire_rate_pct'],
    ];
    for (const [key, stat] of cases) {
      const i = item(key);
      const m = find(key, stat);
      const c = i.conditions.find((x) => x.id === m.condition);
      expect(c, `${key} condition`).toBeDefined();
      if (c!.kind === 'toggle') expect(c!.default, key).toBe(true);
      else if (c!.kind === 'stacks') expect(c!.default, key).toBeGreaterThan(0);
      else throw new Error(`${key}: unexpected condition kind ${c!.kind}`);
    }
  });
});
