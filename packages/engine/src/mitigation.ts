import type { AssumptionId, DamageScope, DamageType, Falloff } from '@dbm/schema';
import { Trace, uniq } from './trace.ts';
import type { EnemyMod } from './types.ts';

/** M6: falloff_range § linear from startScale at startRange to endScale at endRange, constant beyond. ASSUMPTION(A3): bias ignored. */
export function falloffScale(f: Falloff, distance: number): number {
  if (distance <= f.startRange) return f.startScale;
  if (distance >= f.endRange || f.endRange <= f.startRange) return f.endScale;
  const t = (distance - f.startRange) / (f.endRange - f.startRange);
  return f.startScale + (f.endScale - f.startScale) * t;
}

/** M7: weapon_damage § Crit Multiplier. critResist = −critReductionPct (A12). `bonus` is 0.65 unless the ability replaces it. */
export function critMultiplier(critBonusScalePct: number, critReductionPct: number, bonus = 0.65): number {
  const critResist = -critReductionPct; // ASSUMPTION(A12)
  return 1 + bonus * (1 + critBonusScalePct / 100) * (1 + critResist / 100);
}

/** M8: damage_resistance: total = 1 − Π(1 − xᵢ). Inputs and output are percentages. */
export function combineMultiplicative(pcts: number[]): number {
  return (1 - pcts.reduce((p, x) => p * (1 - x / 100), 1)) * 100;
}

/** M8: damageTaken = 1 − (totalResist − totalShred), percentages in. May exceed 1 when shred > resist. */
export function damageTakenFactor(resistPct: number, shredPct: number): number {
  return 1 - (resistPct - shredPct) / 100;
}

export function scopeMatches(scope: DamageScope, type: DamageType): boolean {
  if (scope === 'all') return true;
  if (type === 'pure') return false;
  if (scope === 'weapon') return type === 'bullet' || type === 'melee';
  return scope === type;
}

export interface MitEnv {
  distance: number;
  headshotRate: number;
  heroCritBonusScalePct: number;
  critReductionPct: number;
  target: { bulletResistPct: number; spiritResistPct: number; meleeResistPct: number };
  enemyMods: EnemyMod[];
  falloff: Falloff;
}

export function additiveAmpPct(env: MitEnv, type: DamageType): number {
  // M9: additive amps and standard reductions share one pool.
  let sum = 0;
  for (const m of env.enemyMods) if (m.stat === 'amp_additive' && scopeMatches(m.scope, type)) sum += m.value;
  return sum;
}

export function multiplicativeFactor(env: MitEnv, type: DamageType): number {
  if (type === 'pure') return 1; // M9: pure damage ignores multiplicative amps
  let f = 1;
  let sdr = 0;
  for (const m of env.enemyMods) {
    if (!scopeMatches(m.scope, type)) continue;
    // M9: multiplicative and instance amps multiply one by one.
    if (m.stat === 'amp_multiplicative' || m.stat === 'amp_instance') f *= 1 + m.value / 100;
    else if (m.stat === 'spirit_damage_reduction' && type === 'spirit') sdr += m.value;
  }
  // M9: spirit-specific reduction adds with itself, then multiplies against everything else.
  return f * (1 - sdr / 100);
}

export function shredPct(env: MitEnv, type: DamageType): number {
  if (type === 'pure') return 0;
  const stat = type === 'spirit' ? 'spirit_resist_shred' : 'bullet_resist_shred';
  const xs: number[] = [];
  for (const m of env.enemyMods) if (m.stat === stat && scopeMatches(m.scope, type)) xs.push(Math.abs(m.value)); // M8: shred strength is |value|
  return combineMultiplicative(xs); // M8
}

export function targetResistPct(env: MitEnv, type: DamageType): number {
  if (type === 'pure') return 0;
  if (type === 'spirit') return env.target.spiritResistPct;
  if (type === 'bullet') return env.target.bulletResistPct;
  // M5/M8: melee takes bullet resist and melee resist.
  return combineMultiplicative([env.target.bulletResistPct, env.target.meleeResistPct]);
}

export interface HitSpec {
  damageType: DamageType;
  /** Scaled amount that weapon %, additive amps and so on apply to. */
  scaled: number;
  /** Flat part: not hit by additive amps (M3). */
  flat: number;
  falloff: boolean;
  canCrit: boolean;
  critBonusPct: number | null;
  additiveAmpsApply: boolean;
}

export interface HitResult {
  raw: number;
  afterAmps: number;
  final: number;
  assumptions: AssumptionId[];
}

/** Applies M3/M9/M6/M7/M8 in that order to one hit, appending to `trace`. */
export function mitigate(spec: HitSpec, env: MitEnv, trace: Trace): HitResult {
  const assumptions: AssumptionId[] = [];
  const type = spec.damageType;
  const raw = spec.scaled + spec.flat;

  // M9: additive pool (skipped for flat / bonus-scaling abilities)
  let afterAdd = spec.scaled;
  const addPct = additiveAmpPct(env, type);
  if (spec.additiveAmpsApply && addPct !== 0) {
    afterAdd = spec.scaled * (1 + addPct / 100);
    trace.add(`Additive amps ${round(addPct)}% of ${round(spec.scaled)}`, spec.scaled * (addPct / 100), { citation: 'damage_amplification' });
  }
  let v = afterAdd + spec.flat;
  const multF = multiplicativeFactor(env, type);
  if (multF !== 1) {
    // M9: multiplicative and instance amps
    v *= multF;
    trace.mul(`Multiplicative amps ×${round(multF)}`, multF, { citation: 'damage_amplification' });
  }
  const afterAmps = v;

  let final = v;
  if (spec.falloff) {
    // M6
    const fs = falloffScale(env.falloff, env.distance);
    if (fs !== 1) {
      final *= fs;
      trace.mul(`Falloff at ${env.distance} m`, fs, { citation: 'falloff_range', assumption: 'A3' });
      assumptions.push('A3'); // ASSUMPTION(A3)
    }
  }
  if (spec.canCrit && env.headshotRate > 0) {
    // M7 + ASSUMPTION(A9): expected-value blend of body and headshot damage
    const bonus = spec.critBonusPct === null ? 0.65 : spec.critBonusPct / 100;
    const cm = critMultiplier(env.heroCritBonusScalePct, env.critReductionPct, bonus);
    const blend = 1 + env.headshotRate * (cm - 1);
    final *= blend;
    trace.mul(`Crit blend: headshot rate ${env.headshotRate}, crit ×${round(cm)}`, blend, { citation: 'weapon_damage', assumption: 'A9' });
    assumptions.push('A9');
    if (env.critReductionPct !== 0) assumptions.push('A12'); // ASSUMPTION(A12)
  }
  if (type !== 'pure') {
    // M8
    const resist = targetResistPct(env, type);
    const shred = shredPct(env, type);
    const taken = damageTakenFactor(resist, shred);
    if (taken !== 1) {
      final *= taken;
      trace.mul(`Resist ${round(resist)}% − shred ${round(shred)}%: ×${round(taken)}`, taken, { citation: 'damage_resistance' });
    }
  }
  return { raw, afterAmps, final, assumptions: uniq(assumptions) };
}

function round(n: number, dp = 4): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}
