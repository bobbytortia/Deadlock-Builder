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
   * Absent = `curated`. `no_damage` marks an item or ability whose page was read and has nothing damage-relevant to model;
   * `unmodelled` marks a documented exception whose damage the calculator cannot express yet. modelNotes says why in both
   * cases. For abilities (ability pass R3/R4) both require empty `damage` and `modifiers` (the ingest fails otherwise), and
   * any curation replaces the ability's automatic rows entirely.
   */
  modelStatus?: 'no_damage' | 'unmodelled';
  /** Abilities only (M53, gate ruling S17): `false` when the charges do not stack on one target (one cast per cooldown). */
  chargesStack?: false;
}

export interface CurationRegistry {
  abilities: Record<string, Curation>;
  items: Record<string, Curation>;
  global: ConditionDef[];
}
