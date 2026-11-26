/**
 * Wiki pages that formulas and assumptions cite. The engine's trace steps and docs/mechanics.md
 * use these ids. Ingest refreshes the `revid`s into `DatasetMeta.wikiPages` on every run, and warns
 * when a cited page changed since the revision pinned in docs/mechanics.md.
 */
import { z } from 'zod';

export const CITATIONS = {
  spirit_power: { title: 'Spirit Power', url: 'https://deadlock.wiki/Spirit_Power' },
  weapon_damage: { title: 'Weapon Damage', url: 'https://deadlock.wiki/Weapon_Damage' },
  damage_resistance: { title: 'Damage Resistance', url: 'https://deadlock.wiki/Damage_Resistance' },
  damage_amplification: { title: 'Damage Amplification', url: 'https://deadlock.wiki/Damage_Amplification' },
  boon: { title: 'Boon', url: 'https://deadlock.wiki/Boon' },
  scaling: { title: 'Scaling', url: 'https://deadlock.wiki/Scaling' },
  falloff_range: { title: 'Falloff Range', url: 'https://deadlock.wiki/Falloff_Range' },
  build_up: { title: 'Build-Up', url: 'https://deadlock.wiki/Build-Up' },
  stack: { title: 'Stack', url: 'https://deadlock.wiki/Stack' },
  items: { title: 'Items', url: 'https://deadlock.wiki/Items' },
  module_level_tables: { title: 'Module:LevelTables', url: 'https://deadlock.wiki/Module:LevelTables' },
  module_item_investment_table: {
    title: 'Module:ItemInvestmentTable',
    url: 'https://deadlock.wiki/Module:ItemInvestmentTable',
  },
} as const;

export type CitationId = keyof typeof CITATIONS;
export const CitationId = z.enum(Object.keys(CITATIONS) as [CitationId, ...CitationId[]]);

/** Assumption ids look like `A1`, `A2`... and each one is explained in docs/assumptions.md. */
export const AssumptionId = z.string().regex(/^A\d+$/);
export type AssumptionId = z.infer<typeof AssumptionId>;
