/**
 * Gate finding I1: a NaN bound must never prune. `boundWith` is replaced by one that returns NaN everywhere, so phase 2 has
 * no usable bound at all: it must explore every subset (and so still find the brute-force optimum) rather than prune them.
 */
import { describe, expect, it, vi } from 'vitest';
import { bruteForce, buildProblem, phase2 } from '../src/index.ts';
import type { Problem, Scored } from '../src/index.ts';
import { loadDataset, req } from './helpers.ts';

vi.mock('../src/bound.ts', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../src/bound.ts')>();
  return { ...orig, boundWith: () => NaN };
});

const ds = loadDataset();

describe('I1: NaN bounds', () => {
  it('a NaN bound counts as +Infinity: nothing is pruned and the result equals brute force', () => {
    const base = buildProblem(ds, req({ souls: 4800, measure: { kind: 'weapon' } }));
    if ('status' in base) throw new Error(base.reason);
    const keep = new Set(['upgrade_high_velocity_mag', 'upgrade_close_quarter_combat', 'upgrade_headshot_booster', 'upgrade_chain_lightning', 'upgrade_toxic_bullets']);
    const p: Problem = { ...base, candidates: base.candidates.filter((c) => keep.has(c.key)) };
    expect(p.candidates.length).toBe(keep.size);
    const truth = bruteForce(ds, p);
    const poor: Scored = { items: [], abilities: ['locked', 'locked', 'locked', 'locked'], value: 0, ehp: 0 };
    const res = phase2(ds, p, poor, { deadlineMs: 60_000 });
    expect(res.best.value).toBeCloseTo(truth.value, 6);
    expect(res.proven).toBe(true); // every subset explored: a full enumeration is a proof
  });
});
