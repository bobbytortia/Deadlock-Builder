import { describe, expect, it } from 'vitest';
import type { LaneRequest, LaneResult } from '@dbm/optimiser';
import { makeFixture } from '@fixture';
import { createHandler, type OutMsg } from '../lane/worker';

const req = { heroKey: 'x' } as unknown as LaneRequest;
const ok = { status: 'ok' } as unknown as LaneResult;
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('lane worker', () => {
  it('returns a result', async () => {
    const out: OutMsg[] = [];
    const h = createHandler((m) => out.push(m), { load: async () => makeFixture(), recommend: () => ok });
    h({ type: 'run', id: 1, req });
    await tick();
    expect(out).toEqual([{ type: 'result', id: 1, result: ok }]);
  });
  it('a superseded run posts nothing', async () => {
    const out: OutMsg[] = [];
    const h = createHandler((m) => out.push(m), { load: async () => makeFixture(), recommend: (_d, r) => ({ ...ok, tag: (r as unknown as { tag: number }).tag }) as never });
    h({ type: 'run', id: 1, req: { ...req, tag: 1 } as never });
    h({ type: 'run', id: 2, req: { ...req, tag: 2 } as never });
    await tick();
    expect(out.map((m) => m.id)).toEqual([2]);
  });
  it('infeasible and thrown errors become error messages', async () => {
    const out: OutMsg[] = [];
    const h = createHandler((m) => out.push(m), { load: async () => makeFixture(), recommend: () => ({ status: 'infeasible', reason: 'nope' }) });
    h({ type: 'run', id: 1, req });
    await tick();
    const h2 = createHandler((m) => out.push(m), { load: async () => { throw new Error('boom'); }, recommend: () => ok });
    h2({ type: 'run', id: 1, req });
    await tick();
    expect(out).toEqual([{ type: 'error', id: 1, message: 'nope' }, { type: 'error', id: 1, message: 'boom' }]);
  });
  it('a cancelled run posts nothing', async () => {
    const out: OutMsg[] = [];
    const h = createHandler((m) => out.push(m), { load: async () => makeFixture(), recommend: () => ok });
    h({ type: 'run', id: 1, req });
    h({ type: 'cancel', id: 1 });
    await tick();
    expect(out).toEqual([]);
  });
});
