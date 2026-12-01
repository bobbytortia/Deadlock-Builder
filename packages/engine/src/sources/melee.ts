import type { AssumptionId, DamageSourceResult } from '@dbm/schema';
import { mitigate } from '../mitigation.ts';
import { Trace, uniq } from '../trace.ts';
import type { Env } from '../types.ts';

/** Melee light/heavy. M5 (50% weapon damage scaling), A17 (melee % multiplies separately), A8 (heavy spirit scaling). */
export function meleeSources(env: Env): DamageSourceResult[] {
  const { hero, input, stats } = env;
  const out: DamageSourceResult[] = [];
  const wd = stats.weapon_damage_pct.value;
  const md0 = stats.melee_damage_pct.value;
  const hm = stats.heavy_melee_damage_pct.value;
  const sp = stats.spirit_power.value;
  for (const kind of ['light', 'heavy'] as const) {
    const assumptions: AssumptionId[] = ['A17'];
    const baseV = kind === 'light' ? hero.base.lightMelee : hero.base.heavyMelee;
    const pb = kind === 'light' ? hero.perBoon.lightMelee : hero.perBoon.heavyMelee;
    const t = new Trace(`${hero.name} ${kind} melee`, baseV, { sourceKey: hero.key, citation: 'weapon_damage' });
    if (pb * input.boons !== 0) t.add(`Boon scaling: ${pb} × ${input.boons}`, pb * input.boons, { sourceKey: hero.key, citation: 'module_level_tables' });
    if (kind === 'heavy' && hero.spiritScaling.heavyMelee !== 0) {
      t.add(`Hero spirit scaling: ${hero.spiritScaling.heavyMelee} × ${sp.toFixed(2)} SP`, hero.spiritScaling.heavyMelee * sp, { sourceKey: hero.key, assumption: 'A8' });
      assumptions.push('A8');
    }
    // M5: melee scales with weapon damage % at 50%. ASSUMPTION(A17): melee % multiplies separately.
    t.mul(`Weapon damage ${wd}% at 50%`, 1 + (0.5 * wd) / 100, { citation: 'weapon_damage', assumption: 'A17' });
    // ASSUMPTION(A23): heavy_melee_damage_pct adds to melee_damage_pct for heavy melee only (M17).
    const md = kind === 'heavy' ? md0 + hm : md0;
    if (kind === 'heavy' && hm !== 0) assumptions.push('A23');
    if (md !== 0) t.mul(`Melee damage ${md}%`, 1 + md / 100, { assumption: 'A17' });
    const hit = mitigate(
      { damageType: 'melee', scaled: t.value, flat: 0, falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true },
      env.mit,
      t,
    );
    const a = uniq([...assumptions, ...hit.assumptions]);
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
