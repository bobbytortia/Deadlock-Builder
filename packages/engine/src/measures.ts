import type { BuildInput, BuildInputDraft, BuildReport, Dataset, EhpResult, MeasureSpec } from '@dbm/schema';
import { computeCore } from './compute.ts';
import type { CoreOpts, Shared } from './compute.ts';
import { makeShared } from './compute.ts';
import { fightDamage } from './fight.ts';
import { computeBuild } from './compute.ts';

/** M39 (A122): resistance above this is treated as this, so effective health stays finite. */
const MAX_RESIST_PCT = 99;

export function measure(dataset: Dataset, input: BuildInputDraft, spec: MeasureSpec): number {
  switch (spec.kind) {
    case 'fight': {
      const w = spec.windowSeconds;
      if (w === undefined || !Number.isFinite(w) || w < 3 || w > 30) throw new RangeError('a fight measure needs windowSeconds in [3, 30]');
      const f = fightDamage(dataset, input, w, spec.damage); // M49: channels cast only when they raise this build type's value
      // M43: a build type counts one delivery class (the same classes the optimiser's bound weights, `deliveryWeight`)
      return spec.damage === 'gun' ? f.gun : spec.damage === 'spirit' ? f.spirit : f.total;
    }
    case 'weapon': {
      const r = computeBuild(dataset, input);
      return r.summary.weaponSustainedDps + r.summary.procSustainedDps; // spec 6.1
    }
    case 'combo':
      return computeBuild(dataset, input).summary.fullComboDamage;
  }
}

/**
 * M39: effective health = maxHealth × (w / (1 − bullet resist) + (1 − w) / (1 − spirit resist)), w = the share of enemy damage
 * taken as bullets. ASSUMPTION(A122): healing, lifesteal, barrier and shields are ignored.
 */
export function effectiveHp(dataset: Dataset, input: BuildInputDraft, bulletShare = 0.5): EhpResult {
  const r = computeBuild(dataset, input);
  const maxHealth = r.stats.maxHealth.value;
  const bulletResistPct = r.stats.bullet_resist.value;
  const spiritResistPct = r.stats.spirit_resist.value;
  const w = Math.min(1, Math.max(0, bulletShare));
  const keep = (pct: number): number => 1 - Math.min(MAX_RESIST_PCT, pct) / 100;
  // M39: the bullet and spirit parts add up as the damage taken per point of incoming damage
  const ehp = maxHealth * (w / keep(bulletResistPct) + (1 - w) / keep(spiritResistPct));
  return { ehp, maxHealth, bulletResistPct, spiritResistPct };
}

const STATES: ReadonlySet<unknown> = new Set(['locked', 0, 1, 2, 3]);
const validTiers = (a: unknown): a is BuildInput['abilities'] => Array.isArray(a) && a.length === 4 && a.every((x) => STATES.has(x));

/** `computeBuild` per ability-tier set, sharing the item-dependent work (resolved stats and source rows). */
export function computeTierVariants(dataset: Dataset, base: BuildInputDraft, tierSets: ReadonlyArray<BuildInput['abilities']>): BuildReport[] {
  if (tierSets.length === 0) return [];
  const shared: Shared | null = makeShared(dataset, base);
  return tierSets.map((abilities) => {
    if (shared === null || !validTiers(abilities)) return computeBuild(dataset, { ...base, abilities });
    const opts: CoreOpts = { shared, abilities };
    return computeCore(dataset, base, opts).report;
  });
}
