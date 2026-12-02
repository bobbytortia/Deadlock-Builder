/**
 * Batch 7 (damaging actives). Every expected value is derived by hand from the item's wiki data page values
 * (testdata/dataset-2026-11-30.json) and the mechanics in docs/mechanics.md. Hero: hero_inferno, 0 boons, all abilities
 * locked, so the only damage is the item's. Target: 2500 health, no resists (the engine defaults).
 */
import { computeBuild } from '@dbm/engine';
import type { BuildInputDraft } from '@dbm/schema';
import { describe, expect, it } from 'vitest';
import { loadSnapshot1130, withCuration } from './helpers.ts';
import { registry } from '../../src/curation/index.ts';

const KEYS = [
  'upgrade_thermal_detonator',
  'upgrade_cold_front',
  'upgrade_rupture',
  'upgrade_targeted_silence',
  'upgrade_tech_damage_pulse',
  'upgrade_arctic_blast',
  'upgrade_discord',
  'upgrade_phantom_strike',
  'upgrade_focus_lens',
];
const ds = withCuration(loadSnapshot1130(), KEYS);
const LOCKED = ['locked', 'locked', 'locked', 'locked'] as const;

function run(items: string[], o: Partial<BuildInputDraft> = {}, data = ds) {
  return computeBuild(data, { heroKey: 'hero_inferno', boons: 0, abilities: [...LOCKED], items, ...o });
}
const src = (r: ReturnType<typeof run>, id: string) => {
  const s = r.sources.find((x) => x.id === id);
  if (!s) throw new Error(`no source ${id}: ${r.sources.map((x) => x.id).join(', ')}`);
  return s;
};
/**
 * Takes the build to exactly `total` spirit power. Items add spirit power by themselves (innate and the spirit
 * investment bonus for their cost), so the needed `extra.spiritPower` is measured with a first run.
 */
function at(total: number, items: string[], o: Partial<BuildInputDraft> = {}, data = ds) {
  const have = run(items, o, data).stats.spirit_power.value;
  return run(items, { ...o, extra: { spiritPower: total - have, weaponDamagePct: 0 } }, data);
}

describe('batch 7 registry', () => {
  it('curates all nine items with no NaN anywhere in the report', () => {
    for (const key of KEYS) {
      const r = run([key]);
      expect(JSON.stringify(r).includes('NaN')).toBe(false);
      for (const s of r.sources) for (const v of [s.perHit.final, s.perUse, s.perSecond, s.sustainedPerSecond]) {
        if (v !== null) expect(Number.isFinite(v), `${s.id}`).toBe(true);
      }
    }
  });
});

describe('active at 0 boons and 0 spirit power gives base value', () => {
  // Items with innate spirit power (Alchemical Fire +10, Decay +8, Phantom Strike +8) are taken to exactly 0 total SP
  // with a negative `extra.spiritPower`, so the base props apply and nothing is NaN.
  it('Alchemical Fire (rev 221885): DPS 45, +7 per tick, cap 95, 10 ticks -> 373 when the target stays the whole 5 s', () => {
    // ticks k = 0..9: min(45 + 7k, 95) = 45, 52, 59, 66, 73, 80, 87, 94, 95, 95 -> sum 746 -> x 0.5 s = 373.
    // The flask is a ground effect (M42): a stay of 30 s covers its whole duration.
    const r = at(0, ['upgrade_thermal_detonator'], { combat: { groundStaySeconds: 30 } });
    expect(r.stats.spirit_power.value).toBe(0);
    const s = src(r, 'upgrade_thermal_detonator.flask');
    expect(s.perUse).toBeCloseTo(373, 9);
    expect(s.hitsPerUse).toBe(10);
  });
  it('Cold Front (rev 228955): 95', () => {
    const s = src(at(0, ['upgrade_cold_front']), 'upgrade_cold_front.wave');
    expect(s.perHit.final).toBe(95);
    expect(s.perUse).toBe(95);
  });
  it('Decay (rev 238812): 2500 x (1 - (1 - 0.0195)^12)', () => {
    // 1.95% of current health per second for 12 s, no resist: 2500 x (1 - 0.9805^12) = 526.16346...
    const r = at(0, ['upgrade_rupture']);
    expect(r.stats.spirit_power.value).toBe(0);
    expect(src(r, 'upgrade_rupture.bleed').perUse).toBeCloseTo(526.1634587624544, 9);
  });
  it('Silence Wave (rev 221881): 75', () => {
    expect(src(at(0, ['upgrade_targeted_silence']), 'upgrade_targeted_silence.wave').perUse).toBe(75);
  });
  it('Torment Pulse (rev 236255): 25 per pulse, every 1.4 s', () => {
    const s = src(at(0, ['upgrade_tech_damage_pulse']), 'upgrade_tech_damage_pulse.pulse');
    expect(s.perHit.final).toBe(25);
    expect(s.perSecond).toBeCloseTo(25 / 1.4, 12);
  });
  it('Arctic Blast (rev 228956): 175', () => {
    expect(src(at(0, ['upgrade_arctic_blast']), 'upgrade_arctic_blast.blast').perUse).toBe(175);
  });
  it('Scourge (rev 221886): 2.3% of 2500 = 57.5 per second for 10 s = 575', () => {
    const s = src(at(0, ['upgrade_discord']), 'upgrade_discord.aura');
    expect(s.perSecond).toBeCloseTo(57.5, 9);
    expect(s.perUse).toBeCloseTo(575, 9);
    expect(s.hitsPerUse).toBe(40);
  });
  it('Phantom Strike (rev 214637): 75', () => {
    const r = at(0, ['upgrade_phantom_strike']);
    expect(r.stats.spirit_power.value).toBe(0);
    expect(src(r, 'upgrade_phantom_strike.slam').perUse).toBe(75);
  });
});

describe('Alchemical Fire (rev 221885)', () => {
  it('at its own +10 SP the ramp totals 390.6 and sustains 390.6 / 30 when the target stays the whole 5 s', () => {
    // DPS 45 + 0.2 x 10 = 47, increase 7 + 0.04 x 10 = 7.4, cap 95 + 0.4 x 10 = 99: 47, 54.4, ..., 98.8, 99, 99 -> 781.2 x 0.5.
    const r = run(['upgrade_thermal_detonator'], { combat: { groundStaySeconds: 5 } });
    expect(r.stats.spirit_power.value).toBe(10);
    const s = src(r, 'upgrade_thermal_detonator.flask');
    expect(s.perUse).toBeCloseTo(390.6, 9);
    expect(s.sustainedPerSecond).toBeCloseTo(390.6 / 30, 9);
    expect(s.assumptions).toContain('A29');
    // A5 (each tick = dps x interval) contradicts the ramp: only A29 is listed, by the curation and by the engine row
    expect(s.assumptions).not.toContain('A5');
    expect(registry.items['upgrade_thermal_detonator']!.damage[0]!.assumptions).toEqual(['A29']);
  });
  it('M42: the flask and its toggle are ground effects; at the default 1.5 s only the ticks at 0, 0.5, 1, 1.5 count', () => {
    const cur = registry.items['upgrade_thermal_detonator']!;
    expect(cur.damage[0]).toMatchObject({ id: 'flask', kind: 'dot', zone: true });
    expect(cur.conditions[0]).toMatchObject({ kind: 'toggle', id: 'item.upgrade_thermal_detonator.flask_active', zone: true });
    // (47 + 54.4 + 61.8 + 69.2) x 0.5 = 116.2; sustained 116.2 / 30; per second while active stays 390.6 / 5
    const s = src(run(['upgrade_thermal_detonator']), 'upgrade_thermal_detonator.flask');
    expect(s.perUse).toBeCloseTo(116.2, 9);
    expect(s.hitsPerUse).toBe(4);
    expect(s.sustainedPerSecond).toBeCloseTo(116.2 / 30, 9);
    expect(s.perSecond).toBeCloseTo(390.6 / 5, 9);
    expect(s.assumptions).toEqual(expect.arrayContaining(['A29', 'A134']));
    // 0 s: the contact tick only, 47 x 0.5
    expect(src(run(['upgrade_thermal_detonator'], { combat: { groundStaySeconds: 0 } }), 'upgrade_thermal_detonator.flask').perUse).toBeCloseTo(23.5, 9);
  });
  it('lowers bullet resist by 7 + 0.055 x 10 = 7.55% while the flask is on, and not when toggled off', () => {
    const on = run(['upgrade_thermal_detonator'], { heroKey: 'hero_haze' });
    const w = on.sources[0]!;
    expect(w.perHit.final / w.perHit.afterAmps).toBeCloseTo(1.0755, 9); // damage taken = 1 + 0.0755
    const off = run(['upgrade_thermal_detonator'], {
      heroKey: 'hero_haze',
      conditions: { 'item.upgrade_thermal_detonator.flask_active': false },
    });
    expect(off.sources[0]!.perHit.final / off.sources[0]!.perHit.afterAmps).toBeCloseTo(1, 9);
  });
});

describe('Cold Front, Silence Wave, Arctic Blast, Phantom Strike at 100 spirit power', () => {
  it('Cold Front (rev 228955): 95 + 0.465 x 100 = 141.5, cooldown 25', () => {
    const s = src(at(100, ['upgrade_cold_front']), 'upgrade_cold_front.wave');
    expect(s.perUse).toBeCloseTo(141.5, 9);
    expect(s.sustainedPerSecond).toBeCloseTo(141.5 / 25, 9);
  });
  it('Silence Wave (rev 221881): 75 + 0.7 x 100 = 145, cooldown 42', () => {
    const s = src(at(100, ['upgrade_targeted_silence']), 'upgrade_targeted_silence.wave');
    expect(s.perUse).toBeCloseTo(145, 9);
    expect(s.sustainedPerSecond).toBeCloseTo(145 / 42, 9);
  });
  it('Arctic Blast (rev 228956): 175 + 0.6975 x 100 = 244.75, cooldown 24', () => {
    const s = src(at(100, ['upgrade_arctic_blast']), 'upgrade_arctic_blast.blast');
    expect(s.perUse).toBeCloseTo(244.75, 9);
    expect(s.sustainedPerSecond).toBeCloseTo(244.75 / 24, 9);
  });
  it('Phantom Strike (rev 214637): 75 + 0.93 x 100 = 168, cooldown 35', () => {
    const s = src(at(100, ['upgrade_phantom_strike']), 'upgrade_phantom_strike.slam');
    expect(s.perUse).toBeCloseTo(168, 9);
    expect(s.sustainedPerSecond).toBeCloseTo(168 / 35, 9);
  });
  it('item cooldown reduction shortens the cooldown the sustained value divides by (M18)', () => {
    const data = structuredClone(ds);
    data.items.find((i) => i.key === 'upgrade_cold_front')!.modifiers.push({
      id: 'test_icd', condition: null, minTier: 0, citation: 'items', assumptions: [], approximate: false,
      stat: 'item_cooldown_pct', target: 'self', value: { const: 20 }, scope: 'all',
    });
    const s = src(at(100, ['upgrade_cold_front'], {}, data), 'upgrade_cold_front.wave');
    expect(s.cooldownSeconds).toBeCloseTo(20, 12); // 25 x (1 - 0.2)
    expect(s.sustainedPerSecond).toBeCloseTo(141.5 / 20, 9);
  });
});

describe('Decay (rev 238812)', () => {
  it('at 100 SP compounds 2.25% of current health for 12 s: 2500 x (1 - 0.9775^12)', () => {
    // rate 1.95 + 0.003 x 100 = 2.25%; no resist so the mitigation factor is 1 (M25, A28). 2500 x (1 - 0.9775^12) = 597.4275...
    const s = src(at(100, ['upgrade_rupture']), 'upgrade_rupture.bleed');
    expect(s.perUse).toBeCloseTo(597.427559698572, 9);
    expect(s.hitsPerUse).toBe(12);
    expect(s.assumptions).toContain('A28');
  });
  it('mitigation sits inside the exponent: 50% spirit resist -> 2500 x (1 - (1 - 0.5 x 0.0195)^12)', () => {
    // f = 0.5, p = 0.0195: 1 - 0.99025^12 -> 2500 x (1 - 0.99025^12)
    const r = at(0, ['upgrade_rupture'], { target: { spiritResistPct: 50 } as never });
    expect(src(r, 'upgrade_rupture.bleed').perUse).toBeCloseTo(2500 * (1 - 0.99025 ** 12), 9);
  });
  it('a target at half health compounds from 1250', () => {
    const r = at(0, ['upgrade_rupture'], { target: { currentHealthPct: 50 } as never });
    expect(src(r, 'upgrade_rupture.bleed').perUse).toBeCloseTo(0.5 * 526.1634587624544, 9);
  });
});

describe('Torment Pulse (rev 236255)', () => {
  it('at 100 SP pulses 25 + 0.23 x 100 = 48 every 1.4 s, one pulse per use (M30)', () => {
    const s = src(at(100, ['upgrade_tech_damage_pulse']), 'upgrade_tech_damage_pulse.pulse');
    expect(s.perUse).toBeCloseTo(48, 9);
    expect(s.hitsPerUse).toBe(1);
    expect(s.perSecond).toBeCloseTo(48 / 1.4, 9);
    expect(s.sustainedPerSecond).toBeCloseTo(48 / 1.4, 9);
  });
  it('beyond its 9 m radius the pulse does not reach the target', () => {
    const r = run(['upgrade_tech_damage_pulse'], { combat: { distanceMeters: 10, headshotRate: 0 } });
    expect(r.sources.find((x) => x.id === 'upgrade_tech_damage_pulse.pulse')).toBeUndefined();
    const edge = at(0, ['upgrade_tech_damage_pulse'], { combat: { distanceMeters: 9, headshotRate: 0 } });
    expect(src(edge, 'upgrade_tech_damage_pulse.pulse').perUse).toBeCloseTo(25, 9);
  });
});

describe('Scourge (rev 221886)', () => {
  it('at 100 SP deals (2.3 + 0.0055 x 100)% = 2.85% of 2500 = 71.25 per second for 10 s = 712.5', () => {
    const s = src(at(100, ['upgrade_discord']), 'upgrade_discord.aura');
    expect(s.perSecond).toBeCloseTo(71.25, 9);
    expect(s.perUse).toBeCloseTo(712.5, 9);
    expect(s.sustainedPerSecond).toBeCloseTo(712.5 / 35, 9);
  });
  it('a target outside the 10 m aura takes nothing', () => {
    const r = run(['upgrade_discord'], { combat: { distanceMeters: 11, headshotRate: 0 } });
    expect(r.sources.find((x) => x.id === 'upgrade_discord.aura')).toBeUndefined();
  });
});

describe('Focus Lens (rev 221882; Damage Amplification rev 246656, Post-Mitigation Amplifiers)', () => {
  const items = ['upgrade_focus_lens', 'upgrade_cold_front'];
  it('off by default: Cold Front is unchanged at 95', () => {
    expect(src(at(0, items), 'upgrade_cold_front.wave').perUse).toBeCloseTo(95, 9);
  });
  it('on: +35% multiplicative amp and 9% spirit shred -> 95 x 1.35 x 1.09 = 139.7925', () => {
    const r = at(0, items, { conditions: { 'item.upgrade_focus_lens.active': true } });
    const s = src(r, 'upgrade_cold_front.wave');
    expect(s.perHit.afterAmps).toBeCloseTo(95 * 1.35, 9);
    expect(s.perUse).toBeCloseTo(139.7925, 9);
    // the engine does not copy a modifier's assumptions onto the rows it changes, so check the curation itself
    expect(ds.items.find((i) => i.key === 'upgrade_focus_lens')!.modifiers.find((m) => m.id === 'lens_amp')!.assumptions).toEqual(['A22']);
  });
});

describe('active damage in the combo and per-second summary', () => {
  it('Cold Front sustains 95 / 25 per second', () => {
    expect(src(at(0, ['upgrade_cold_front']), 'upgrade_cold_front.wave').sustainedPerSecond).toBeCloseTo(3.8, 9);
  });
  // Damaging actives count once in fullComboDamage (spec item-effects §6.1.7; engine M15, Task 13).
  it('Cold Front counts once in fullComboDamage (95)', () => {
    expect(at(0, ['upgrade_cold_front']).summary.fullComboDamage).toBeCloseTo(95, 9);
  });
});
