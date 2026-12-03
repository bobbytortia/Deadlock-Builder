/**
 * @dbm/engine: pure damage calculation. No I/O, no globals, no Date or Math.random.
 * The contract (types, inputs, outputs) lives in @dbm/schema `engine-api.ts`.
 */
import type { EngineApi } from '@dbm/schema';
import { computeBuild as compute, sweep as sweepImpl } from './compute.ts';
import { targetDebuffs as debuffsImpl } from './debuffs.ts';
import { fightDamage as fightImpl } from './fight.ts';
import { debuffUptime as uptimeImpl, laneTrade as laneImpl, laneTrader as traderImpl } from './lane.ts';
import { computeTierVariants as variantsImpl, effectiveHp as ehpImpl, measure as measureImpl } from './measures.ts';

export const computeBuild: EngineApi['computeBuild'] = compute;
export const sweep: EngineApi['sweep'] = sweepImpl;
export const fightDamage: EngineApi['fightDamage'] = fightImpl;
export const measure: EngineApi['measure'] = measureImpl;
export const effectiveHp: EngineApi['effectiveHp'] = ehpImpl;
export const computeTierVariants: EngineApi['computeTierVariants'] = variantsImpl;
export const targetDebuffs: EngineApi['targetDebuffs'] = debuffsImpl;
export const laneTrade: EngineApi['laneTrade'] = laneImpl;
export const laneTrader: EngineApi['laneTrader'] = traderImpl;
export const debuffUptime: EngineApi['debuffUptime'] = uptimeImpl;

/** M41 item 2: a build as a lane victim (resolved max health, resists, crit reduction; 100% current health, ruling R14). */
export { heroAsTarget } from './lane.ts';

/** M38's time-averaged stack count of a ramp (used by the optimiser's always-on view). */
export { averageRampStacks } from './fight.ts';

/** M38 / M53: the cast times of a row in a fight window, with its ability's charges (used by the optimiser's bound, M40.7). */
export { castTimes as abilityCastTimes } from './fight.ts';
export type { Charges } from './compute.ts';

/** A6 (S8): one upgrade delta applied to a value and its scales (used by the optimiser's bound, so both read a prop alike). */
export { applyUpgradeDelta } from './resolve/index.ts';

/** M14: a context condition's threshold at the owner's tier and zero spirit power (the optimiser's condition lines, the web panel). */
export { conditionThreshold } from './resolve/index.ts';
export type { ValueOwner } from './resolve/index.ts';

/** M43 (A135): a fight row's delivery class and its weight under a build type (shared by the measure and the optimiser's bound). */
export { deliveryOf, deliveryWeight, isBulletTriggered } from './delivery.ts';
export type { Delivery } from './delivery.ts';
