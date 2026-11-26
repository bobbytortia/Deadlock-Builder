import type { DamageSourceResult, Hero, Weapon } from '@dbm/schema';
import { mitigate } from '../mitigation.ts';
import type { WeaponStats } from '../stats.ts';
import { Trace, uniq } from '../trace.ts';
import type { Env } from '../types.ts';

/** Assumptions that are listed but don't change perHit/perUse (architect ruling, spec §3.11). */
export const NON_APPROX: ReadonlySet<string> = new Set(['A3', 'A13']);

/** Pellets that actually deal damage per shot (Weapon Damage § Spreadshots). */
export function effectivePellets(w: Weapon): number {
  return w.hitOnceAcrossAllBullets ? 1 : w.bulletsPerShot;
}

/** Seconds spent reloading a full magazine. */
export function reloadSeconds(w: Weapon, clip: number): number {
  // reloadSingle weapons reload bullet by bullet (M4 note); delay precedes the reload.
  return w.reloadSingle ? w.reloadDelay + w.reloadTime * clip : w.reloadTime + w.reloadDelay;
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
  const cycle = clip / rps + reloadSeconds(w, clip);
  const sustained = clip > 0 && cycle > 0 ? (clip * hit.final * pellets) / cycle : dps;
  const assumptions = uniq([
    ...(env.weaponAssumptions.includes('A1') ? (['A1'] as const) : []),
    ...ws.assumptions,
    ...hit.assumptions,
  ]);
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
