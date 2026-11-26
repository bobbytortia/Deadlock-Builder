/**
 * @dbm/engine: pure damage calculation. No I/O, no globals, no Date or Math.random.
 * The contract (types, inputs, outputs) lives in @dbm/schema `engine-api.ts`.
 */
import type { EngineApi } from '@dbm/schema';
import { computeBuild as compute, sweep as sweepImpl } from './compute.ts';

export const computeBuild: EngineApi['computeBuild'] = compute;
export const sweep: EngineApi['sweep'] = sweepImpl;
