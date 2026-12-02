import type { BuildInputDraft, Dataset, TargetMod } from '@dbm/schema';
import { computeCore } from './compute.ts';
import type { CoreResult } from './compute.ts';

/**
 * The build's own resolved `target: 'enemy'` modifiers that are active under its conditions, with values resolved at its
 * boons. Excludes the parry amp (M9, a property of the target) and anything that came in through `input.targetMods`.
 */
export function targetDebuffs(dataset: Dataset, input: BuildInputDraft): TargetMod[] {
  return ownTargetMods(computeCore(dataset, input, {}));
}

/** `targetDebuffs` from an evaluation already done. */
export function ownTargetMods(core: CoreResult): TargetMod[] {
  return (core.ownEnemyMods ?? []).map((m) => ({ stat: m.stat, scope: m.scope, value: m.value, ownerKey: m.ownerKey }));
}
