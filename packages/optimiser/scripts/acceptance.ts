/**
 * Spec 6.6.2 acceptance benchmark: Infernus, Haze, Abrams × weapon, combo, fight (10 s) at Lane, Early and Mid (and Late and
 * Full with `all`), default settings (distance 0, no headshots, resist 0), 10 s limit.
 *   node packages/optimiser/scripts/acceptance.ts [minGreen=3] [stages=lane,early,mid] [limitMs=10000] [heroFilter] [measureFilter]
 */
import { optimise } from '../src/index.ts';
import type { MeasureSpec } from '@dbm/schema';
import { loadDataset, req } from '../test/helpers.ts';

const ds = loadDataset();
const args = process.argv.slice(2);
const minGreen = Number(args[0] ?? 3);
const STAGES: Record<string, number> = { lane: 3000, early: 9000, mid: 18000, late: 32000, full: 48600 };
const stages = (args[1] ?? 'lane,early,mid') === 'all' ? Object.keys(STAGES) : (args[1] ?? 'lane,early,mid').split(',');
const limit = Number(args[2] ?? 10000);
const heroes = ['hero_inferno', 'hero_haze', 'hero_atlas'].filter((h) => !args[3] || h.includes(args[3]));
const measures: MeasureSpec[] = ([{ kind: 'weapon' }, { kind: 'combo' }, { kind: 'fight', windowSeconds: 10 }] as MeasureSpec[]).filter((m) => !args[4] || m.kind === args[4]);
const name: Record<string, string> = { hero_inferno: 'Infernus', hero_haze: 'Haze', hero_atlas: 'Abrams' };

console.log(`minGreen ${minGreen}, limit ${limit} ms`);
console.log('| Stage | Hero | Measure | Proven? | Time | Best | Gap |');
console.log('|---|---|---|---|---|---|---|');
let proven = 0;
let n = 0;
for (const st of stages) for (const h of heroes) for (const m of measures) {
  const res = optimise(ds, req({ heroKey: h, souls: STAGES[st]!, measure: m, minGreen, timeLimitMs: limit }));
  n++;
  if (res.status === 'infeasible') { console.log(`| ${st} | ${name[h]} | ${m.kind} | infeasible: ${res.reason} |`); continue; }
  if (res.proven) proven++;
  console.log(`| ${st[0]!.toUpperCase()}${st.slice(1)} ${STAGES[st]! / 1000}k | ${name[h]} | ${m.kind} | ${res.proven ? 'yes' : 'no'} | ${(res.elapsedMs / 1000).toFixed(2)}s | ${res.best.value.toFixed(1)} | ${res.gapPct === null ? '-' : `${res.gapPct}%`} |`);
}
console.log(`proven ${proven}/${n}`);
