/**
 * Final whole-branch review fixes, on the real curations over testdata/dataset-2026-11-30.json.
 * Haze: bullet 5.26, 9.5238 rounds/s, clip 25, reload 2.35. Inferno: see batch-8. Default target: 2500 health, no resist.
 */
import { describe, expect, it } from 'vitest';
import { computeBuild } from '@dbm/engine';
import type { BuildInputDraft, BuildReport } from '@dbm/schema';
import { registry } from '../../src/curation/index.ts';
import { loadSnapshot1130, withCuration } from './helpers.ts';

const snap = loadSnapshot1130();
const run = (heroKey: string, keys: string[], o: Partial<BuildInputDraft> = {}): BuildReport =>
  computeBuild(withCuration(snap, keys), { heroKey, boons: 0, abilities: [0, 0, 0, 0], items: keys, ...o });
const src = (r: BuildReport, id: string) => {
  const s = r.sources.find((x) => x.id === id);
  if (!s) throw new Error(`no source ${id}: ${r.sources.map((x) => x.id).join(', ')}`);
  return s;
};
const close = (a: number | null | undefined, b: number, d = 4) => expect(a).toBeCloseTo(b, d);
const LOCKED = ['locked', 'locked', 'locked', 'locked'] as const;
const HPS = 9.5238;

describe('final review: triggered rows follow their trigger', () => {
  it('Tankbuster with every ability locked: the current-health row is 0, not 187.5 (7.5% of 2500)', () => {
    const r = run('hero_haze', ['upgrade_magic_shock'], { abilities: [...LOCKED] });
    const cur = src(r, 'upgrade_magic_shock.current_health');
    expect(cur.perUse).toBe(0);
    expect(cur.perSecond).toBe(0);
    expect(cur.sustainedPerSecond).toBe(0);
    expect(cur.trace.some((t) => /trigger fires 0 times/i.test(t.label))).toBe(true);
    expect(src(r, 'upgrade_magic_shock.proc').perUse).toBe(0);
    expect(r.summary.fullComboDamage).toBe(0);
  });

  it('Tankbuster that does fire keeps its value (169.235715) but no per-second rate', () => {
    // Inferno, ultimate tier 1: hit 225 + 0.974938 x 19 = 243.5238 >= 165; 7.5% x (2500 - 243.5238) = 169.235715
    const r = run('hero_inferno', ['upgrade_magic_shock'], { abilities: ['locked', 'locked', 'locked', 1] as never });
    const cur = src(r, 'upgrade_magic_shock.current_health');
    close(cur.perUse, 169.235715);
    expect(cur.perSecond).toBeNull();
    close(cur.sustainedPerSecond, 169.235715 / 14);
  });

  it('Spirit Burn below the threshold: explosion and burn are 0 (sum 420.37 < 500); parried (525.47) they keep 62.5 and 233.625', () => {
    // Inferno, Afterburn locked, 45 SP: 67 + 184.5 + 168.87221 = 420.37221; parried x1.25 = 525.4652625 >= 500
    const ab = [0, 0, 'locked', 0] as const;
    const miss = run('hero_inferno', ['upgrade_spirit_burn'], { abilities: [...ab] });
    for (const id of ['upgrade_spirit_burn.explosion', 'upgrade_spirit_burn.burn']) {
      expect(src(miss, id).perUse).toBe(0);
      expect(src(miss, id).perSecond).toBe(0);
      expect(src(miss, id).sustainedPerSecond ?? 0).toBe(0); // Spirit Burn has no cooldown prop: no sustained figure at all
    }
    const hit = run('hero_inferno', ['upgrade_spirit_burn'], { abilities: [...ab], conditions: { 'global.target_parried': true } });
    close(src(hit, 'upgrade_spirit_burn.explosion').perUse, 62.5);
    close(src(hit, 'upgrade_spirit_burn.burn').perUse, 233.625);
    expect(src(hit, 'upgrade_spirit_burn.burn').perSecond).toBeNull();
    close(hit.summary.fullComboDamage, 525.4652625 + 62.5 + 233.625);
    expect(src(hit, 'upgrade_spirit_burn.burn').approximate).toBe(true); // lists A5
  });

  it('Lightning Scroll counts only with an unlocked damaging ultimate', () => {
    // every ability locked: nothing to trigger it, combo 0 (it was 165.75-ish before)
    const none = run('hero_inferno', ['upgrade_ultimate_burst'], { abilities: [...LOCKED] });
    expect(src(none, 'upgrade_ultimate_burst.damage').hitsPerUse).toBe(0);
    expect(none.summary.fullComboDamage).toBe(0);
    // slots 1-3 only: still nothing (the scroll is the ultimate's)
    const noUlt = run('hero_inferno', ['upgrade_ultimate_burst'], { abilities: [0, 'locked', 'locked', 'locked'] });
    expect(src(noUlt, 'upgrade_ultimate_burst.damage').perUse).toBe(0);
    // ultimate unlocked: unchanged from batch 8 (45 SP: 150 + 0.35 x 45 = 165.75; Fire Bomb 168.87221)
    const ult = run('hero_inferno', ['upgrade_ultimate_burst'], { abilities: ['locked', 'locked', 'locked', 0] });
    close(ult.summary.fullComboDamage, 334.62221);
    expect(registry.items['upgrade_ultimate_burst']!.damage[0]).toMatchObject({ ultimateOnly: true });
  });
});

describe('final review: Toxic Bullets refresh (M37)', () => {
  it('the build-up row carries the bleed per second while firing: 1.9% x 2500 = 47.5 / s; sustained is capped at the same (2.625 + 4 > 4.975 s cycle)', () => {
    // bleed: 1.9%/s of 2500 = 47.5/s for 4 s, 8 ticks x 23.75 = 190 per trigger, 47.5 per second.
    // fire time 25 / 9.5238 = 2.625003 s, reload 2.35 s, cycle 4.975003 s; (2.625003 + 4) / 4.975003 = 1.3316 -> min(1, .) = 1.
    const r = run('hero_haze', ['upgrade_toxic_bullets']);
    const bu = src(r, 'upgrade_toxic_bullets.meter');
    const bleed = src(r, 'upgrade_toxic_bullets.bleed');
    close(bleed.perSecond, 47.5);
    close(bu.perSecond, 47.5);
    close(bu.sustainedPerSecond, 47.5 * Math.min(1, (25 / HPS + 4) / (25 / HPS + 2.35)));
    close(bu.sustainedPerSecond, 47.5);
    expect(bu.shotsToTrigger).toBe(79);
    expect(bu.assumptions).toContain('A42');
    expect(bu.assumptions).not.toContain('A24');
    expect(bu.approximate).toBe(true);
    close(r.summary.procDps, 47.5);
    close(r.summary.procSustainedDps, 47.5);
    // far away the build-up needs more shots (143) but the refreshed bleed is the same
    const far = run('hero_haze', ['upgrade_toxic_bullets'], { combat: { distanceMeters: 32.995, headshotRate: 0 } });
    expect(src(far, 'upgrade_toxic_bullets.meter').shotsToTrigger).toBe(143);
    close(src(far, 'upgrade_toxic_bullets.meter').perSecond, 47.5);
    expect(registry.items['upgrade_toxic_bullets']!.damage[0]).toMatchObject({ refreshOnHit: true });
  });
});

describe('final review: bullet shred reaches melee (scope weapon)', () => {
  it('Hollow Point: light melee takes the 10% shred (x1.1)', () => {
    const r = run('hero_haze', ['upgrade_hollow_point_rounds']);
    const m = src(r, 'melee.light');
    close(m.perHit.final / m.perHit.afterAmps, 1.1, 9);
    expect(registry.items['upgrade_hollow_point_rounds']!.modifiers.find((x) => x.id === 'hollow_point_shred')!.scope).toBe('weapon');
  });
  it('Alchemical Fire flask: light melee takes the 7.55% shred', () => {
    const r = run('hero_haze', ['upgrade_thermal_detonator']);
    const m = src(r, 'melee.light');
    close(m.perHit.final / m.perHit.afterAmps, 1.0755, 9);
    expect(registry.items['upgrade_thermal_detonator']!.modifiers[0]!.scope).toBe('weapon');
  });
});
