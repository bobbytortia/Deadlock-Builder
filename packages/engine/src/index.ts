/**
 * @dbm/engine: pure damage calculation. No I/O, no globals, no Date or Math.random.
 * The contract (types, inputs, outputs) lives in @dbm/schema `engine-api.ts`.
 */
import type { EngineApi } from '@dbm/schema';
import { computeBuild as compute, sweep as sweepImpl } from './compute.ts';
import { fightDamage as fightImpl } from './fight.ts';
import { computeTierVariants as variantsImpl, effectiveHp as ehpImpl, measure as measureImpl } from './measures.ts';

export const computeBuild: EngineApi['computeBuild'] = compute;
export const sweep: EngineApi['sweep'] = sweepImpl;
export const fightDamage: EngineApi['fightDamage'] = fightImpl;
export const measure: EngineApi['measure'] = measureImpl;
export const effectiveHp: EngineApi['effectiveHp'] = ehpImpl;
export const computeTierVariants: EngineApi['computeTierVariants'] = variantsImpl;

/** M38's time-averaged stack count of a ramp (used by the optimiser's always-on view). */
export { averageRampStacks } from './fight.ts';
