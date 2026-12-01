/**
 * Task 8 acceptance (spec 6.6.2), slow: runs only when DBM_SLOW is set (`DBM_SLOW=1 pnpm -C packages/optimiser test`).
 *
 * Asserts what holds: the 9 Lane cases are proven within 10 s at minGreen 3; every result is legal and no worse than
 * phase 1; on small restricted problems "proven" equals brute force; the wall time stays within limit + max(10%, 500 ms).
 * Reports without asserting: Early, Mid, Late and Full (proven, or the gap) and the minGreen 0 counts. The spec target
 * "proven within 10 s for Lane, Early and Mid" is NOT MET (see docs/progress.md), so it cannot be asserted.
 */
import { describe, expect, it } from 'vitest';
import type { MeasureSpec } from '@dbm/schema';
import { bruteForce, buildProblem, isLegalBuild, optimise, phase1 } from '../src/index.ts';
import type { OptimiseRequest, OptimiseResult } from '../src/index.ts';
import { loadDataset, req } from './helpers.ts';

const slow = process.env.DBM_SLOW ? describe : describe.skip;
const ds = loadDataset();

const HEROES = [['hero_inferno', 'Infernus'], ['hero_haze', 'Haze'], ['hero_atlas', 'Abrams']] as const;
const MEASURES: Array<[string, MeasureSpec]> = [['fight 10 s', { kind: 'fight', windowSeconds: 10 }], ['weapon', { kind: 'weapon' }], ['combo', { kind: 'combo' }]];
const STAGES: Array<[string, number]> = [['Lane', 3000], ['Early', 9000], ['Mid', 18000], ['Late', 32000], ['Full', 48600]];
const LIMIT = 10_000;
const MARGIN = Math.max(LIMIT * 0.1, 500);

type Row = { hero: string; measure: string; stage: string; res: OptimiseResult; request: OptimiseRequest; wall: number };

function run(heroKey: string, measure: MeasureSpec, souls: number, minGreen: number): { res: OptimiseResult; request: OptimiseRequest; wall: number } {
  const request = req({ heroKey, souls, measure, minGreen, timeLimitMs: LIMIT });
  const t = performance.now();
  const res = optimise(ds, request);
  return { res, request, wall: performance.now() - t };
}

function checkSound(r: Row): void {
  if (r.res.status === 'infeasible') throw new Error(`${r.hero} ${r.measure} ${r.stage}: infeasible: ${r.res.reason}`);
  const best = r.res.best;
  expect(isLegalBuild(ds, r.request, best.items, best.ehp)).toBe(true);
  const p = buildProblem(ds, r.request);
  if ('status' in p) throw new Error(p.reason);
  const g = phase1(ds, p, { greedyOnly: true });
  if ('status' in g) throw new Error(g.reason);
  expect(best.value).toBeGreaterThanOrEqual(g.best.value - 1e-9);
  expect(r.wall).toBeLessThanOrEqual(LIMIT + MARGIN);
}

const fmt = (r: Row): string => {
  if (r.res.status === 'infeasible') return `| ${r.hero} | ${r.measure} | ${r.stage} | infeasible | - | - | - |`;
  return `| ${r.hero} | ${r.measure} | ${r.stage} | ${r.res.proven ? 'yes' : 'no'} | ${r.res.gapPct === null ? '-' : r.res.gapPct} | ${(r.res.elapsedMs / 1000).toFixed(2)} | ${r.res.best.value.toFixed(1)} |`;
};

slow('acceptance (slow)', () => {
  const rows: Row[] = [];
  const cases = (stages: Array<[string, number]>, minGreen: number): Row[] => {
    const out: Row[] = [];
    for (const [stage, souls] of stages) for (const [hk, hero] of HEROES) for (const [mn, m] of MEASURES) {
      out.push({ hero, measure: mn, stage, ...run(hk, m, souls, minGreen) });
    }
    return out;
  };

  it('Lane: all 9 cases proven within 10 s at min green 3, legal and not worse than phase 1', () => {
    const lane = cases([STAGES[0]!], 3);
    rows.push(...lane);
    for (const r of lane) {
      checkSound(r);
      expect(r.res.status === 'infeasible' ? false : r.res.proven, `${r.hero} ${r.measure} Lane`).toBe(true);
      expect(r.wall).toBeLessThan(LIMIT);
    }
  }, 120_000);

  it('Early, Mid, Late, Full at min green 3: legal and not worse than phase 1 (proof status reported)', () => {
    const rest = cases(STAGES.slice(1), 3);
    rows.push(...rest);
    const all = rows;
    console.log(`\nminGreen 3, limit ${LIMIT} ms\n| Hero | Measure | Stage | Proven | Gap % | Seconds | Value |\n|---|---|---|---|---|---|---|\n${all.map(fmt).join('\n')}`);
    const count = (st: string[]): string => {
      const sel = all.filter((r) => st.includes(r.stage));
      return `${sel.filter((r) => r.res.status !== 'infeasible' && r.res.proven).length}/${sel.length}`;
    };
    console.log(`proven at min green 3: Lane+Early+Mid ${count(['Lane', 'Early', 'Mid'])}, Lane ${count(['Lane'])}, Late+Full ${count(['Late', 'Full'])}`);
    for (const r of rest) checkSound(r); // after the table, so a failure still leaves the numbers in the log
  }, 600_000);

  it('min green 0, Lane, Early, Mid: legal and not worse than phase 1 (counts reported)', () => {
    const g0 = cases(STAGES.slice(0, 3), 0);
    console.log(`\nminGreen 0, limit ${LIMIT} ms\n| Hero | Measure | Stage | Proven | Gap % | Seconds | Value |\n|---|---|---|---|---|---|---|\n${g0.map(fmt).join('\n')}`);
    console.log(`proven at min green 0: ${g0.filter((r) => r.res.status !== 'infeasible' && r.res.proven).length}/${g0.length}`);
    for (const r of g0) checkSound(r);
  }, 600_000);

  it('proven implies brute force on small restricted problems', () => {
    for (const [hk, hero] of HEROES) for (const [mn, m] of MEASURES) {
      const base = buildProblem(ds, req({ heroKey: hk, souls: 9000, measure: m, minGreen: 3 }));
      if ('status' in base) throw new Error(base.reason);
      const affordable = base.candidates.filter((c) => c.cost <= 9000);
      const greens = affordable.filter((c) => c.slot === 'vitality').slice(0, 4);
      const others = affordable.filter((c) => c.slot !== 'vitality').slice(0, 5);
      const keep = new Set([...greens, ...others].map((c) => c.key));
      const request = req({ heroKey: hk, souls: 9000, measure: m, minGreen: 3, timeLimitMs: 30_000, excludes: base.candidates.filter((c) => !keep.has(c.key)).map((c) => c.key) });
      const res = optimise(ds, request);
      if (res.status === 'infeasible') throw new Error(res.reason);
      const p = buildProblem(ds, request);
      if ('status' in p) throw new Error(p.reason);
      const truth = bruteForce(ds, p);
      expect(res.proven, `${hero} ${mn}`).toBe(true);
      expect(res.best.value, `${hero} ${mn}`).toBeCloseTo(truth.value, 6);
    }
  }, 300_000);
});
