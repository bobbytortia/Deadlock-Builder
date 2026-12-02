/**
 * Test helpers for ability-curation batches (ability pass, Tasks 4-10).
 *
 * The dataset is data/dataset.json (read once, never written). A batch's curations are layered onto it with the ingest's own
 * `abilityModel` (packages/ingest/src/normalise/abilities.ts), so an ability looks exactly as the next `pnpm ingest` would
 * make it: the curation replaces the ability's automatic rows, modifiers and conditions, and sets its modelStatus/modelNotes.
 * The result is checked with `Dataset.parse` (every ValueRef prop must exist on the ability, conditions must be defined).
 *
 * Usage in packages/ingest/test/curation/abilities-batchN.test.ts:
 *
 *   import { ABILITY_BATCH_N } from '../../src/curation/abilities/batchN.ts';
 *   import { curatedAbility, abilityRow, abilityRows } from './ability-helpers.ts';
 *
 *   const a = curatedAbility(ABILITY_BATCH_N, 'citadel_ability_self_vacuum');   // the Ability the engine sees
 *   expect(a.damage[0]).toMatchObject({ kind: 'dot', dps: { prop: 'DPS' } });
 *   const row = abilityRow(ABILITY_BATCH_N, 'citadel_ability_self_vacuum', 'channel', { tier: 0, spiritPower: 50 });
 *   expect(row.perUse).toBeCloseTo(123.45, 4);                                 // hand-computed, stated in a comment
 *
 * `tier` is the ability's upgrade tier (0-3; the hero's other abilities are unlocked at 0). `spiritPower` is the build's
 * TOTAL spirit power (the helper adds the difference as a what-if extra; 0 boons and no items by default give 0).
 * Rows are the engine's `DamageSourceResult`s for that ability (id `<ability_key>.<profile_id>`); read `perHit.final`,
 * `hitsPerUse`, `perUse`, `perSecond`, `durationSeconds`. The target defaults to 2500 max health, 0 resists, distance 0.
 */
import { readFileSync } from 'node:fs';
import { computeBuild } from '@dbm/engine';
import { Dataset, type Ability, type BuildInputDraft, type BuildReport, type DamageSourceResult } from '@dbm/schema';
import type { Curation } from '../../src/curation/types.ts';
import { abilityModel } from '../../src/normalise/abilities.ts';

const DATASET = new URL('../../../../data/dataset.json', import.meta.url);

let base: Dataset | null = null;

/** data/dataset.json, parsed once per test file. Treat as read-only. */
export function loadDataset(): Dataset {
  base ??= Dataset.parse(JSON.parse(readFileSync(DATASET, 'utf8')));
  return base;
}

const cache = new WeakMap<Record<string, Curation>, Dataset>();

/**
 * A copy of data/dataset.json with every curation in `curations` applied as the ingest applies it, validated with
 * `Dataset.parse`. Cached per `curations` object. Throws for a key that is not an ability in the dataset.
 */
export function datasetWith(curations: Record<string, Curation>): Dataset {
  const hit = cache.get(curations);
  if (hit) return hit;
  const out = structuredClone(loadDataset());
  for (const [key, cur] of Object.entries(curations)) {
    const a = out.abilities.find((x) => x.key === key);
    if (!a) throw new Error(`datasetWith: "${key}" is not an ability in data/dataset.json`);
    Object.assign(
      a,
      abilityModel(key, cur, () => {
        throw new Error('unreachable');
      }),
    );
  }
  const ds = Dataset.parse(out);
  cache.set(curations, ds);
  return ds;
}

/** The ability `key` with its curation from `curations` applied: what the engine will see. */
export function curatedAbility(curations: Record<string, Curation>, key: string): Ability {
  if (!(key in curations)) throw new Error(`curatedAbility: no curation for "${key}" in this batch`);
  const a = datasetWith(curations).abilities.find((x) => x.key === key);
  if (!a) throw new Error(`curatedAbility: "${key}" not found`);
  return a;
}

export interface AbilityRunOptions {
  /** Upgrade tier of this ability, 0-3. Default 0. */
  tier?: 0 | 1 | 2 | 3;
  /** The build's total spirit power. Default: whatever the build has (0 at 0 boons with no items). */
  spiritPower?: number;
  /** Default 0. */
  boons?: number;
  items?: string[];
  conditions?: BuildInputDraft['conditions'];
  combat?: BuildInputDraft['combat'];
  target?: BuildInputDraft['target'];
}

/** `computeBuild` for the ability's hero with `curations` applied, the ability at `tier` and the given spirit power. */
export function abilityReport(curations: Record<string, Curation>, key: string, opts: AbilityRunOptions = {}): BuildReport {
  const ds = datasetWith(curations);
  const a = curatedAbility(curations, key);
  const abilities: [0 | 1 | 2 | 3, 0 | 1 | 2 | 3, 0 | 1 | 2 | 3, 0 | 1 | 2 | 3] = [0, 0, 0, 0];
  abilities[a.slot - 1] = opts.tier ?? 0;
  const draft: BuildInputDraft = {
    heroKey: a.heroKey,
    boons: opts.boons ?? 0,
    abilities,
    items: opts.items ?? [],
    ...(opts.conditions !== undefined ? { conditions: opts.conditions } : {}),
    ...(opts.combat !== undefined ? { combat: opts.combat } : {}),
    ...(opts.target !== undefined ? { target: opts.target } : {}),
  };
  if (opts.spiritPower === undefined) return computeBuild(ds, draft);
  const have = computeBuild(ds, draft).stats.spirit_power.value;
  const r = computeBuild(ds, { ...draft, extra: { spiritPower: opts.spiritPower - have, weaponDamagePct: 0, fireRatePct: 0 } });
  if (Math.abs(r.stats.spirit_power.value - opts.spiritPower) > 1e-9) {
    throw new Error(`abilityReport: spirit power is ${r.stats.spirit_power.value}, asked for ${opts.spiritPower}`);
  }
  return r;
}

/** Every damage row the engine reports for ability `key` (in profile order). */
export function abilityRows(curations: Record<string, Curation>, key: string, opts: AbilityRunOptions = {}): DamageSourceResult[] {
  return abilityReport(curations, key, opts).sources.filter((s) => s.origin.kind === 'ability' && s.origin.key === key);
}

/** The engine's row for profile `profileId` of ability `key`. Throws listing the rows present when it is absent. */
export function abilityRow(
  curations: Record<string, Curation>,
  key: string,
  profileId: string,
  opts: AbilityRunOptions = {},
): DamageSourceResult {
  const rows = abilityRows(curations, key, opts);
  const id = `${key}.${profileId}`;
  const row = rows.find((s) => s.id === id);
  if (!row) throw new Error(`abilityRow: no row ${id} at tier ${opts.tier ?? 0}; rows: ${rows.map((s) => s.id).join(', ') || 'none'}`);
  return row;
}
