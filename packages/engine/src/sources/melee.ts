import type { AssumptionId, DamageSourceResult, Hero } from '@dbm/schema';
import { mitigate } from '../mitigation.ts';
import { Trace, uniq } from '../trace.ts';
import type { Env } from '../types.ts';

/** The stats a melee figure reads (percent points; spirit power flat). */
export interface MeleeStats {
  weaponDamagePct: number;
  meleeDamagePct: number;
  heavyMeleeDamagePct: number;
  spiritPower: number;
}

export interface MeleeFigure {
  /** The melee hit before mitigation; `trace.value` is the figure. */
  trace: Trace;
  /** What the melee row lists (A17 always; A8 with hero heavy spirit scaling; A23 with a heavy melee %). */
  listed: AssumptionId[];
  /** The assumptions that change the figure in this build (M54: what a melee-scaled ability value carries). */
  changing: AssumptionId[];
}

/**
 * Light or heavy melee before mitigation. M5 (50% weapon damage scaling), A17 (melee % multiplies separately), A8 (heavy spirit
 * scaling), A23 (heavy melee %). The one definition the melee rows and M54's `melee` / `heavy_melee` scales read.
 */
export function meleeFigure(hero: Hero, kind: 'light' | 'heavy', boons: number, s: MeleeStats): MeleeFigure {
  const listed: AssumptionId[] = ['A17'];
  const changing: AssumptionId[] = [];
  const wd = s.weaponDamagePct;
  const sp = s.spiritPower;
  const baseV = kind === 'light' ? hero.base.lightMelee : hero.base.heavyMelee;
  const pb = kind === 'light' ? hero.perBoon.lightMelee : hero.perBoon.heavyMelee;
  const t = new Trace(`${hero.name} ${kind} melee`, baseV, { sourceKey: hero.key, citation: 'weapon_damage' });
  if (pb * boons !== 0) t.add(`Boon scaling: ${pb} × ${boons}`, pb * boons, { sourceKey: hero.key, citation: 'module_level_tables' });
  if (kind === 'heavy' && hero.spiritScaling.heavyMelee !== 0) {
    t.add(`Hero spirit scaling: ${hero.spiritScaling.heavyMelee} × ${sp.toFixed(2)} SP`, hero.spiritScaling.heavyMelee * sp, { sourceKey: hero.key, assumption: 'A8' });
    listed.push('A8');
    if (sp !== 0) changing.push('A8');
  }
  // M5: melee scales with weapon damage % at 50%. ASSUMPTION(A17): melee % multiplies separately.
  t.mul(`Weapon damage ${wd}% at 50%`, 1 + (0.5 * wd) / 100, { citation: 'weapon_damage', assumption: 'A17' });
  // ASSUMPTION(A23): heavy_melee_damage_pct adds to melee_damage_pct for heavy melee only (M17).
  const hm = s.heavyMeleeDamagePct;
  const md = kind === 'heavy' ? s.meleeDamagePct + hm : s.meleeDamagePct;
  if (kind === 'heavy' && hm !== 0) {
    listed.push('A23');
    changing.push('A23');
  }
  if (md !== 0) t.mul(`Melee damage ${md}%`, 1 + md / 100, { assumption: 'A17' });
  if (wd !== 0 || md !== 0) changing.unshift('A17');
  return { trace: t, listed, changing };
}

/** Melee light/heavy rows: `meleeFigure`, then mitigation (M8: bullet and melee resist). */
export function meleeSources(env: Env): DamageSourceResult[] {
  const { hero, input, stats } = env;
  const out: DamageSourceResult[] = [];
  const ms: MeleeStats = {
    weaponDamagePct: stats.weapon_damage_pct.value,
    meleeDamagePct: stats.melee_damage_pct.value,
    heavyMeleeDamagePct: stats.heavy_melee_damage_pct.value,
    spiritPower: stats.spirit_power.value,
  };
  for (const kind of ['light', 'heavy'] as const) {
    const { trace: t, listed } = meleeFigure(hero, kind, input.boons, ms);
    const hit = mitigate(
      { damageType: 'melee', scaled: t.value, flat: 0, falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true },
      env.mit,
      t,
    );
    const a = uniq([...listed, ...hit.assumptions]);
    out.push({
      id: `melee.${kind}`,
      label: `${hero.name} ${kind} melee`,
      origin: { kind: kind === 'light' ? 'melee_light' : 'melee_heavy', key: hero.key },
      damageType: 'melee',
      profileKind: 'melee',
      perHit: { raw: hit.raw, afterAmps: hit.afterAmps, final: hit.final },
      hitsPerUse: 1,
      perUse: hit.final,
      perSecond: null,
      sustainedPerSecond: null,
      durationSeconds: null,
      cooldownSeconds: null,
      extraTargets: null,
      shotsToTrigger: null,
      approximate: true,
      modelStatus: 'curated',
      assumptions: a,
      trace: t.steps,
    });
  }
  return out;
}
