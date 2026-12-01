/** Hand-written curation for one ability or item (spec §6). */
import type { ConditionDef, DamageProfile, Modifier } from '@dbm/schema';

export interface Curation {
  /** Wiki page that was read, and the revision that was current when it was read. */
  source: { page: string; url: string; revid: number };
  damage: DamageProfile[];
  /** For items these are appended to the automatic innate modifiers. */
  modifiers: Modifier[];
  conditions: ConditionDef[];
  modelNotes: string | null;
  /**
   * Items only. `no_damage` marks an item whose page was read and has nothing to model; `unmodelled` marks a documented
   * exception whose damage the calculator cannot express yet (no effects). modelNotes says why in both cases.
   */
  modelStatus?: 'no_damage' | 'unmodelled';
}

export interface CurationRegistry {
  abilities: Record<string, Curation>;
  items: Record<string, Curation>;
  global: ConditionDef[];
}
