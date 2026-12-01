/**
 * The large randomized bound-vs-brute-force run (gate finding I4). Not part of the test suite: it takes minutes.
 *   node packages/optimiser/scripts/bound-property.ts [seed] [problems] [candidates] [partials] [soulsMin] [soulsMax]
 * Defaults: seed 1, 50 problems, 7 candidates, 8 partials, souls 3,000 to 20,000. Exits 1 on any violation.
 */
import { loadDataset } from '../test/helpers.ts';
import { runBoundProperty } from '../test/boundProperty.ts';

const [seed = 1, problems = 50, candidates = 7, partials = 8, soulsMin = 3000, soulsMax = 20000] = process.argv.slice(2).map(Number);
const t0 = performance.now();
const res = runBoundProperty(loadDataset(), { seed, problems, candidates, partials, soulsMin, soulsMax, log: (l) => console.log(l) });
const secs = ((performance.now() - t0) / 1000).toFixed(1);
console.log(JSON.stringify({ seed, ...res, violations: res.violations.length, seconds: Number(secs) }, null, 1));
for (const v of res.violations.slice(0, 20)) console.log('VIOLATION', JSON.stringify(v));
process.exit(res.violations.length > 0 ? 1 : 0);
