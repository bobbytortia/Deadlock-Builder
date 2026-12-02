import { describe, expect, it } from 'vitest';
import type { Dataset } from '@dbm/schema';
import { computeBuild, targetDebuffs } from '../src/index.ts';
import { build, hasDataset, loadDataset } from './helpers.ts';

const ds = hasDataset ? loadDataset() : (undefined as never);
const HERO = 'hero_inferno';
const ABIL = [0, 0, 0, 0] as [0, 0, 0, 0];
const SHRED = 'upgrade_magic_vulnerability';
const SHRED2 = 'upgrade_tech_defense_shredders';
// Owning an item also buys its slot investment (M11); drop it so the only difference is who owns the shred.
const noInvest: Dataset = hasDataset ? { ...ds, investment: { weapon: [], spirit: [], vitality: [] } } : (undefined as never);

describe.skipIf(!hasDataset)('lane inputs: target debuffs', () => {
  it('owning shred equals receiving it', () => {
    const owner = build(HERO, { boons: 9, abilities: ABIL, items: [SHRED] });
    const mods = targetDebuffs(noInvest, owner);
    expect(mods.length).toBeGreaterThan(0);
    const a = computeBuild(noInvest, owner);
    const b = computeBuild(noInvest, build(HERO, { boons: 9, abilities: ABIL, items: [], targetMods: mods }));
    expect(a.sources.length).toBeGreaterThan(0);
    expect(b.sources.map((s) => s.id)).toEqual(a.sources.map((s) => s.id));
    a.sources.forEach((s, i) => expect(b.sources[i]!.perHit.final).toBeCloseTo(s.perHit.final, 9));
    const bare = computeBuild(noInvest, build(HERO, { boons: 9, abilities: ABIL }));
    expect(bare.sources.some((s, i) => s.perHit.final !== a.sources[i]!.perHit.final)).toBe(true);
  });

  it('teammate shred combines by M8', () => {
    const both = build(HERO, { boons: 9, abilities: ABIL, items: [SHRED, SHRED2] });
    const mods = targetDebuffs(noInvest, both).filter((m) => m.stat === 'spirit_resist_shred');
    expect(mods.length).toBe(2);
    const owned = computeBuild(noInvest, both);
    const recv = computeBuild(noInvest, build(HERO, { boons: 9, abilities: ABIL, targetMods: mods }));
    owned.sources.forEach((s, i) => expect(recv.sources[i]!.perHit.final).toBeCloseTo(s.perHit.final, 9));
    // one mod alone differs from the pair, so combination is really happening
    const one = computeBuild(noInvest, build(HERO, { boons: 9, abilities: ABIL, targetMods: [mods[0]!] }));
    expect(one.sources.some((s, i) => Math.abs(s.perHit.final - owned.sources[i]!.perHit.final) > 1e-6)).toBe(true);
  });

  it('parry amp does not cross', () => {
    const mods = targetDebuffs(ds, build(HERO, { items: [SHRED], conditions: { 'global.target_parried': true } }));
    expect(mods.some((m) => m.ownerKey === 'global.target_parried')).toBe(false);
    expect(mods.some((m) => m.stat === 'spirit_resist_shred')).toBe(true);
  });

  it('does not re-export mods that came in through targetMods', () => {
    const mods = targetDebuffs(ds, build(HERO, { items: [SHRED] }));
    expect(targetDebuffs(ds, build(HERO, { targetMods: mods }))).toEqual([]);
  });

  it('extra fire rate', () => {
    const viaExtra = computeBuild(ds, build(HERO, { boons: 5, extra: { spiritPower: 0, weaponDamagePct: 0, fireRatePct: -32 } }));
    const base = computeBuild(ds, build(HERO, { boons: 5 }));
    expect(viaExtra.stats.roundsPerSecond.value).toBeLessThan(base.stats.roundsPerSecond.value);
    const withMod: Dataset = (JSON.parse(JSON.stringify(ds)) as Dataset);
    const it0 = withMod.items.find((i) => i.key === SHRED)!;
    it0.modifiers = [{ ...it0.modifiers[0]!, id: 'fr', stat: 'fire_rate_pct', target: 'self', scope: 'all', value: { const: -32 } }];
    const viaItem = computeBuild(withMod, build(HERO, { boons: 5, items: [SHRED] }));
    expect(viaExtra.stats.roundsPerSecond.value).toBeCloseTo(viaItem.stats.roundsPerSecond.value, 9);
    expect(viaExtra.stats.roundsPerSecond.trace.some((t) => /Extra fire rate % \(what-if\)/.test(t.label)) || viaExtra.stats.fire_rate_pct.trace.some((t) => /Extra fire rate % \(what-if\)/.test(t.label))).toBe(true);
  });

  it('enemy-output stats are inert for you', () => {
    const withMod: Dataset = (JSON.parse(JSON.stringify(ds)) as Dataset);
    const it0 = withMod.items.find((i) => i.key === SHRED)!;
    it0.modifiers = [{ ...it0.modifiers[0]!, id: 'ew', stat: 'enemy_weapon_damage_pct', target: 'enemy', scope: 'all', value: { const: -30 } }];
    const inp = build(HERO, { boons: 9, abilities: ABIL, items: [SHRED] });
    const plain: Dataset = (JSON.parse(JSON.stringify(ds)) as Dataset);
    plain.items.find((i) => i.key === SHRED)!.modifiers = [];
    const a = computeBuild(withMod, inp);
    const b = computeBuild(plain, inp);
    expect(a.sources).toEqual(b.sources);
    expect(a.summary).toEqual(b.summary);
    expect(a.stats.roundsPerSecond.value).toBe(b.stats.roundsPerSecond.value);
    expect(a.stats.enemy_weapon_damage_pct.value).toBe(-30);
    const mods = targetDebuffs(withMod, inp);
    expect(mods).toHaveLength(1);
    expect(mods[0]).toMatchObject({ stat: 'enemy_weapon_damage_pct', value: -30, scope: 'all', ownerKey: SHRED });
  });
});
