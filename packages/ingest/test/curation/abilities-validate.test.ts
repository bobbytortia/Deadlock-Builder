/**
 * Guards every ability curation in every batch (ability pass, Tasks 4-10). Passes with empty batches; as they fill it checks:
 * the key is an ability; every ValueRef prop exists on it (base props or an upgrade delta), in damage, modifiers and
 * conditions; `source` matches data/ability-pages.json for that key; every `minTier` is 0-3; `zone` only on dot/pulse profiles
 * and toggle conditions; and the dataset with all of them applied passes `Dataset.parse`.
 * Also self-tests the batch helpers in ability-helpers.ts on a throwaway curation.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ABILITY_CURATIONS } from '../../src/curation/abilities/index.ts';
import type { Curation } from '../../src/curation/types.ts';
import { abilityRow, abilityRows, curatedAbility, datasetWith, loadDataset } from './ability-helpers.ts';

interface PageEntry { key: string; page: string; revid: number }
const pages = (JSON.parse(readFileSync(new URL('../../../../data/ability-pages.json', import.meta.url), 'utf8')) as { pages: PageEntry[] }).pages;
const pageByKey = new Map(pages.map((p) => [p.key, p]));
const ds = loadDataset();
const entries = Object.entries(ABILITY_CURATIONS);

/** Every `{ prop }` reference anywhere inside `v`, with its path. */
function propRefs(v: unknown, at: string, out: Array<{ at: string; prop: string }> = []) {
  if (Array.isArray(v)) v.forEach((x, i) => propRefs(x, `${at}[${i}]`, out));
  else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o.prop === 'string') out.push({ at, prop: o.prop });
    else for (const [k, x] of Object.entries(o)) propRefs(x, `${at}.${k}`, out);
  }
  return out;
}

function problems(key: string, c: Curation): string[] {
  const errs: string[] = [];
  const a = ds.abilities.find((x) => x.key === key);
  if (!a) return [`${key}: not an ability in data/dataset.json`];
  const known = new Set([...Object.keys(a.props), ...a.upgrades.flatMap((u) => Object.keys(u.deltas))]);
  for (const r of propRefs({ damage: c.damage, modifiers: c.modifiers, conditions: c.conditions }, key)) {
    if (!known.has(r.prop)) errs.push(`${r.at}: prop ${r.prop} is not on ${key} (base props or upgrades)`);
  }
  const p = pageByKey.get(key);
  if (!p) errs.push(`${key}: not in data/ability-pages.json`);
  else {
    if (c.source.revid !== p.revid) errs.push(`${key}: source.revid ${c.source.revid}, ability-pages.json has ${p.revid}`);
    if (c.source.page !== p.page) errs.push(`${key}: source.page "${c.source.page}", ability-pages.json has "${p.page}"`);
  }
  for (const e of [...c.damage, ...c.modifiers]) {
    if (!Number.isInteger(e.minTier) || e.minTier < 0 || e.minTier > 3) errs.push(`${key}.${e.id}: minTier ${e.minTier} not 0-3`);
  }
  // Read loosely: the TS types already forbid most misplaced `zone`s, but a spread or cast can slip one past them.
  for (const d of c.damage as Array<{ id: string; kind: string; zone?: unknown }>) {
    if (d.zone !== undefined && d.kind !== 'dot' && d.kind !== 'pulse') errs.push(`${key}.${d.id}: zone on a ${d.kind} profile`);
  }
  for (const cond of c.conditions as Array<{ id: string; kind: string; zone?: unknown }>) {
    if (cond.zone !== undefined && cond.kind !== 'toggle') errs.push(`${key} condition ${cond.id}: zone on a ${cond.kind} condition`);
  }
  return errs;
}

describe('all ability curations', () => {
  it('pass the per-curation checks (props, source, minTier, zone)', () => {
    expect(entries.flatMap(([k, c]) => problems(k, c))).toEqual([]);
  });

  it('the dataset with every curation applied passes Dataset.parse', () => {
    expect(() => datasetWith(ABILITY_CURATIONS)).not.toThrow();
  });

  describe('the checks catch mistakes', () => {
    const base: Curation = {
      source: { page: 'Dynamo', url: 'https://deadlock.wiki/Dynamo', revid: 244406 },
      damage: [], modifiers: [], conditions: [], modelNotes: null,
    };
    const key = 'citadel_ability_self_vacuum';
    it('a good curation has no problems', () => expect(problems(key, base)).toEqual([]));
    it('unknown prop, wrong revid, zone on instant, zone on stacks', () => {
      const bad = {
        ...base,
        source: { ...base.source, revid: 1 },
        damage: [{ id: 'x', kind: 'instant', amount: { prop: 'Nope' }, zone: true }],
        conditions: [{ kind: 'stacks', id: 'ability.x.s', max: { prop: 'AlsoNope' }, zone: true }],
      } as unknown as Curation;
      const p = problems(key, bad);
      expect(p.join('\n')).toMatch(/prop Nope/);
      expect(p.join('\n')).toMatch(/prop AlsoNope/);
      expect(p.join('\n')).toMatch(/source.revid 1/);
      expect(p.join('\n')).toMatch(/zone on a instant profile/);
      expect(p.join('\n')).toMatch(/zone on a stacks condition/);
    });
    it('a minTier out of range', () => {
      const bad = { ...base, damage: [{ id: 'x', kind: 'dot', minTier: 4 }] } as unknown as Curation;
      expect(problems(key, bad)).toEqual([`${key}.x: minTier 4 not 0-3`]);
    });
  });
});

describe('ability-helpers self-test (throwaway Singularity channel)', () => {
  const key = 'citadel_ability_self_vacuum';
  const batch: Record<string, Curation> = {
    [key]: {
      source: { page: 'Dynamo', url: 'https://deadlock.wiki/Dynamo', revid: 244406 },
      damage: [{
        id: 'channel', kind: 'dot', label: 'Channel', damageType: 'spirit',
        dps: { prop: 'DPS' }, duration: { prop: 'AbilityChannelTime' }, tickInterval: { prop: 'TickRate' },
        condition: null, minTier: 0, citation: null, assumptions: [], approximate: false,
        falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
      }],
      modifiers: [], conditions: [], modelNotes: null,
    },
  };

  it('curatedAbility returns the ability with the curation applied, the rest of the dataset untouched', () => {
    const a = curatedAbility(batch, key);
    expect(a.modelStatus).toBe('curated');
    expect(a.damage.map((d) => d.id)).toEqual(['channel']);
    // The shipped dataset keeps its own model (batch 1's curation, with the T3 max-health row), not the throwaway one.
    expect(loadDataset().abilities.find((x) => x.key === key)?.damage.map((d) => d.id)).toEqual(['channel', 'max_health']);
  });

  it('abilityRow honours spiritPower and tier', () => {
    // DPS 75 + 0.28 x SP; at SP 100: 103 per second, each 0.25 s tick 25.75
    const r0 = abilityRow(batch, key, 'channel', { tier: 0, spiritPower: 100 });
    expect(r0.perSecond).toBeCloseTo(103, 6);
    expect(r0.perHit.final).toBeCloseTo(25.75, 6);
    expect(r0.durationSeconds).toBeCloseTo(2.75, 6);
    // T2 adds 0.75 s to AbilityChannelTime
    expect(abilityRow(batch, key, 'channel', { tier: 2, spiritPower: 100 }).durationSeconds).toBeCloseTo(3.5, 6);
    expect(abilityRows(batch, key).map((s) => s.id)).toEqual([`${key}.channel`]);
    expect(() => abilityRow(batch, key, 'nope')).toThrow(/rows: citadel_ability_self_vacuum.channel/);
  });
});

describe('M49 channel marks: where `channel` may appear', () => {
  // Read loosely (a spread or cast could slip a `channel` past the types).
  const hasChannel = (d: unknown): boolean => (d as { channel?: unknown }).channel !== undefined;
  it('no item profile carries `channel` (curations and data/dataset.json): item channels would lock outside the cast choice', async () => {
    const { registry } = await import('../../src/curation/index.ts');
    const fromCurations = Object.entries(registry.items).flatMap(([k, c]) => c.damage.filter(hasChannel).map((d) => `${k}.${d.id}`));
    const fromData = ds.items.flatMap((i) => (i.damage as unknown[]).filter(hasChannel).map((d) => `${i.key}.${(d as { id: string }).id}`));
    expect([...fromCurations, ...fromData]).toEqual([]);
  });
  it('a channel ability owns no modifiers and no zone condition (they would still apply while it is left uncast)', () => {
    const owners = entries.filter(([, c]) => c.damage.some(hasChannel));
    expect(owners.length).toBeGreaterThan(0);
    for (const [k, c] of owners) {
      expect(c.modifiers, k).toEqual([]);
      expect((c.conditions ?? []).filter((x) => 'zone' in x && x.zone === true), k).toEqual([]);
    }
  });
});
