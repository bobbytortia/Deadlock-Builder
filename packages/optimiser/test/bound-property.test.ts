import { describe, expect, it } from 'vitest';
import { loadDataset } from './helpers.ts';
import { runBoundProperty } from './boundProperty.ts';

const ds = loadDataset();

describe('M40 bound: randomized property (gate finding I4, small seeded version)', () => {
  it('is at least the brute-force optimum on random problems, settings and partial builds', () => {
    // the large run is scripts/bound-property.ts; this keeps a fast, deterministic slice of it in the suite
    const res = runBoundProperty(ds, { seed: 20261201, problems: 16, candidates: 7, partials: 8, soulsMin: 3000, soulsMax: 20000 });
    expect(res.violations).toEqual([]);
    expect(res.problems).toBe(16);
    expect(res.partials).toBeGreaterThan(60);
    for (const m of ['weapon', 'combo', 'fight']) expect(res.byMeasure[m] ?? 0).toBeGreaterThan(5);
    expect(res.resist100).toBeGreaterThan(0); // a 100% target resist (C1)
    expect(res.negativeResist).toBeGreaterThan(0);
    expect(res.tangentChecks).toBeGreaterThan(5);
    expect(res.worstRatio).toBeGreaterThanOrEqual(1 - 1e-9);
  });
});
