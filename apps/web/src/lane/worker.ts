/// <reference lib="webworker" />
import { recommendLane } from '@dbm/optimiser';
import type { Infeasible, LaneRequest, LaneResult } from '@dbm/optimiser';
import type { Dataset } from '@dbm/schema';
import { loadDataset } from '../data/load';

export type InMsg = { type: 'run'; id: number; req: LaneRequest } | { type: 'cancel'; id: number };
export type OutMsg =
  | { type: 'result'; id: number; result: LaneResult }
  | { type: 'error'; id: number; message: string };

export interface Deps {
  load: () => Promise<Dataset>;
  recommend: (dataset: Dataset, req: LaneRequest) => LaneResult | Infeasible;
}

/** Message handler, separate from the worker globals so it is testable. A newer run supersedes older ones (they post nothing). */
export function createHandler(post: (m: OutMsg) => void, deps: Deps = { load: loadDataset, recommend: recommendLane }) {
  let latest = 0;
  let ds: Promise<Dataset> | null = null;

  async function exec(id: number, req: LaneRequest) {
    try {
      ds ??= deps.load();
      const dataset = await ds;
      if (id !== latest) return;
      const r = deps.recommend(dataset, req);
      if (id !== latest) return;
      if (r.status === 'infeasible') post({ type: 'error', id, message: r.reason });
      else post({ type: 'result', id, result: r });
    } catch (e) {
      ds = null; // a failed dataset load must not be cached
      if (id === latest) post({ type: 'error', id, message: e instanceof Error ? e.message : String(e) });
    }
  }

  return function handle(m: InMsg) {
    if (m.type === 'run') {
      latest = m.id;
      void exec(m.id, m.req);
    } else if (m.id === latest) latest = -1;
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const handle = createHandler((m) => self.postMessage(m));
  self.onmessage = (e: MessageEvent<InMsg>) => handle(e.data);
}
