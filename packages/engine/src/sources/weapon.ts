import type { DamageSourceResult, Hero, Weapon } from '@dbm/schema';
import { mitigate } from '../mitigation.ts';
import type { WeaponStats } from '../stats.ts';
import { Trace, uniq } from '../trace.ts';
import type { Env } from '../types.ts';

/**
 * Assumptions that are listed but don't change perHit/perUse (architect ruling, spec §3.11). A7 (the spirit-power key names)
 * is verified: data-qa compares the values with the item tooltips.
 */
export const NON_APPROX: ReadonlySet<string> = new Set(['A3', 'A7', 'A13']);

/** Pellets that actually deal damage per shot (Weapon Damage § Spreadshots). */
export function effectivePellets(w: Weapon): number {
  return w.hitOnceAcrossAllBullets ? 1 : w.bulletsPerShot;
}

/** Seconds spent reloading a full magazine. */
export function reloadSeconds(w: Weapon, clip: number, reloadTimePct = 0): number {
  // reloadSingle weapons reload bullet by bullet (M4 note); delay precedes the reload.
  const base = w.reloadSingle ? w.reloadDelay + w.reloadTime * clip : w.reloadTime + w.reloadDelay;
  // M16: reload_time_pct § reload time = base reload × (1 − pct/100), a positive pct shortens it
  return reloadTimePct === 0 ? base : base * Math.max(0, 1 - reloadTimePct / 100);
}

export function weaponSource(env: Env, hero: Hero, w: Weapon, alt: boolean, ws: WeaponStats): DamageSourceResult {
  const flat = env.stats.flat_weapon_damage.value;
  const trace = Trace.from(ws.bulletDamage.trace, ws.bulletDamage.value);
  const hit = mitigate(
    {
      damageType: 'bullet',
      scaled: ws.bulletDamage.value - flat,
      flat,
      falloff: true,
      canCrit: w.canCrit,
      critBonusPct: null,
      additiveAmpsApply: true,
    },
    env.mit,
    trace,
  );
  const pellets = effectivePellets(w);
  const rps = ws.firingRps.value;
  const clip = ws.clipSize.value;
  // M4: dps = perBullet × bulletsPerShot × roundsPerSecond
  const dps = hit.final * pellets * rps;
  // M4: sustained = clip × perBullet × bulletsPerShot / (clip / rps + reload)
  const reloadPct = env.stats.reload_time_pct.value;
  // M35: rounds from a magazine-limited modifier (Kinetic Dash) last one magazine, so the steady-state cycle leaves them out
  const cycleClip = env.limitedClipFlat !== 0 ? Math.max(0, Math.floor(clip - env.limitedClipFlat + 1e-9)) : clip;
  const cycle = cycleClip / rps + reloadSeconds(w, cycleClip, reloadPct);
  const sustained = cycleClip > 0 && cycle > 0 ? (cycleClip * hit.final * pellets) / cycle : dps;
  const assumptions = uniq([
    ...(env.weaponAssumptions.includes('A1') ? (['A1'] as const) : []),
    ...ws.assumptions,
    ...hit.assumptions,
  ]);
  if (reloadPct !== 0) trace.note(`Reload time ${reloadSeconds(w, clip).toFixed(4)} s × (1 − ${reloadPct}%) = ${reloadSeconds(w, clip, reloadPct).toFixed(4)} s (sustained DPS only)`, { citation: 'weapon_damage' });
  if (cycleClip !== clip) trace.note(`Sustained cycle uses ${cycleClip} rounds: the +${Math.round(env.limitedClipFlat * 1e4) / 1e4} magazine-limited rounds are in the first magazine only (M35)`, { citation: 'items' });
  if (w.spin) trace.note('assumes full spin', { citation: 'weapon_damage' });
  const beyond = env.rangeLimited && env.mit.distance > hero.weapon.falloff.endRange;
  if (beyond) trace.note('may deal no damage at this range', { citation: 'falloff_range' });
  trace.note(`DPS = ${hit.final.toFixed(4)} × ${pellets} × ${rps.toFixed(4)} rps = ${dps.toFixed(4)}`, { citation: 'weapon_damage' });
  return {
    id: alt ? 'weapon.alt' : 'weapon',
    label: alt ? `${hero.name} alt fire` : `${hero.name} primary weapon`,
    origin: { kind: alt ? 'alt_fire' : 'weapon', key: hero.key },
    damageType: 'bullet',
    profileKind: 'weapon',
    perHit: { raw: hit.raw, afterAmps: hit.afterAmps, final: hit.final },
    hitsPerUse: clip * pellets,
    perUse: hit.final * clip * pellets,
    perSecond: dps,
    sustainedPerSecond: sustained,
    durationSeconds: null,
    cooldownSeconds: null,
    extraTargets: null,
    shotsToTrigger: null,
    approximate: assumptions.some((a) => !NON_APPROX.has(a)) || env.notApplied.length > 0 || beyond,
    modelStatus: 'curated',
    assumptions,
    trace: trace.steps,
  };
}
