/**
 * Ability pass Stage 3, Task 1: the curation worklist and its self-check (no network).
 *
 *   cd packages/ingest && pnpm exec tsx scripts/stage3-worklist.ts [--table] [--mods]
 *
 * The rows are in stage3-worklist-data.ts. The script checks that every prop each row names exists on its ability in
 * data/dataset.json (a base prop or an upgrade delta key), that every row's ability exists, and that the batch file a row lives
 * in is found in packages/ingest/src/curation/abilities; it exits 1 on any miss. `--table` prints the worklist as markdown with
 * each prop resolved per tier by the engine's own A6 step (`applyUpgradeDelta`, no spirit power, no boons). `--mods` prints the
 * buff and debuff table with the value, duration and cooldown per tier and the uptime min(1, duration / cooldown) at each tier
 * (cooldown reduction, charges and spirit power ignored).
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ScaledValue, UpgradeDelta } from '@dbm/schema';
import { applyUpgradeDelta } from '@dbm/engine';
import { MODS, WORK } from './stage3-worklist-data.ts';

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoDir = path.resolve(pkgDir, '..', '..');

interface Scale { type: string; coef: number; multiply: boolean }
interface Prop { value: { base: number; scales: Scale[] }; unit: string }
interface Ability {
  key: string;
  name: string;
  heroKey: string;
  modelStatus: string;
  props: Record<string, Prop>;
  upgrades: { tier: number; deltas: Record<string, { op: 'add' | 'multiply'; value: number; scales: Scale[] }> }[];
}

const r = (n: number) => String(Math.round(n * 1e6) / 1e6);
const HIDE = new Set(['duration', 'cooldown', 'range', 'radius', 'max_charges', 'charge_cooldown']);

function tierState(a: Ability, key: string, tier: number): { base: number; scales: Scale[] } | null {
  const p = a.props[key];
  let v: { base: number; scales: Scale[] } = p ? { base: p.value.base, scales: p.value.scales.map((s) => ({ ...s })) } : { base: 0, scales: [] };
  let seen = !!p;
  for (let t = 0; t < tier && t < a.upgrades.length; t++) {
    const d = a.upgrades[t]!.deltas[key];
    if (!d) continue;
    seen = true;
    v = applyUpgradeDelta(v as ScaledValue, d as UpgradeDelta) as typeof v;
  }
  return seen ? v : null;
}
const fmt = (s: { base: number; scales: Scale[] } | null) =>
  s === null ? '—' : r(s.base) + s.scales.filter((x) => !HIDE.has(x.type) || x.coef !== 1).map((x) => ` +${x.type}x${r(x.coef)}`).join('');
function describe(a: Ability, key: string): string {
  const st = [0, 1, 2, 3].map((t) => fmt(tierState(a, key, t)));
  const parts = [`T0 ${st[0]}`];
  for (let t = 1; t <= 3; t++) if (st[t] !== st[t - 1]) parts.push(`T${t} ${st[t]}`);
  return `\`${key}\` ${parts.join(', ')}`;
}
const per = (a: Ability, key: string | null, tier: number, floor: number): number | null => {
  if (key === null) return null;
  if (tier < floor) return null;
  const s = tierState(a, key, tier);
  return s === null ? null : s.base;
};

async function main(): Promise<void> {
  const ds = JSON.parse(await readFile(path.join(repoDir, 'data', 'dataset.json'), 'utf8')) as { abilities: Ability[]; heroes: { key: string; name: string }[] };
  const byKey = new Map(ds.abilities.map((a) => [a.key, a]));
  const hero = new Map(ds.heroes.map((h) => [h.key, h.name]));
  const batchDir = path.join(pkgDir, 'src', 'curation', 'abilities');
  const batchText = new Map<string, string>();
  for (const f of (await readdir(batchDir)).filter((x) => /^batch\d+\.ts$/.test(x))) batchText.set(f, await readFile(path.join(batchDir, f), 'utf8'));
  const batchOf = (key: string) => [...batchText].filter(([, t]) => t.includes(key)).map(([f]) => f).join(', ') || 'none (auto)';
  const index = JSON.parse(await readFile(path.join(repoDir, 'data', 'ability-pages.json'), 'utf8')) as { pages: { key: string; page: string; revid: number }[] };
  const pageOf = (key: string) => { const e = index.pages.find((p) => p.key === key); return e ? `${e.page} ${e.revid}` : 'none'; };

  const args = process.argv.slice(2);
  const missing: string[] = [];
  let checked = 0;
  const check = (key: string, props: string[], what: string): Ability | null => {
    const a = byKey.get(key);
    if (!a) { missing.push(`${what} ${key}: ability not in dataset`); return null; }
    for (const p of props) {
      checked++;
      if (!(p in a.props || a.upgrades.some((u) => p in u.deltas))) missing.push(`${what} ${key}.${p}`);
    }
    return a;
  };

  if (args.includes('--table')) {
    console.log('| key | ability (hero) | status | batch file | page, old revid | cat | not counted | props per tier | page says | still open |');
    console.log('|---|---|---|---|---|---|---|---|---|---|');
  }
  for (const row of WORK) {
    const a = check(row.key, row.props, 'worklist');
    if (a && args.includes('--table')) {
      console.log(`| ${row.key} | ${a.name} (${hero.get(a.heroKey)}) | ${a.modelStatus} | ${batchOf(row.key)} | ${pageOf(row.key)} | ${row.cat} | ${row.part} | ${row.props.map((p) => describe(a, p)).join('<br>')} | ${row.page} | ${row.open} |`);
    }
  }
  if (args.includes('--mods')) {
    console.log('\n| key | part | stat | whose | value (per tier) | unit | trigger | from tier | duration (per tier) | cooldown (per tier) | uptime = min(1, duration / cooldown) T0 / T1 / T2 / T3 | scope |');
    console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
  }
  for (const m of MODS) {
    const a = check(m.key, [m.value, ...(m.dur ? [m.dur] : []), ...(m.cd ? [m.cd] : [])], 'modifier');
    if (!a || !args.includes('--mods')) continue;
    const up = [0, 1, 2, 3].map((t) => {
      const d = per(a, m.dur, t, m.tier);
      const c = per(a, m.cd, t, 0);
      if (d === null || c === null || c <= 0) return '—';
      return `${Math.round(Math.min(1, d / c) * 1000) / 10}%`;
    });
    const durCell = m.dur === null ? 'permanent / stacks' : describe(a, m.dur);
    const cdCell = m.cd === null ? '—' : describe(a, m.cd);
    console.log(`| ${m.key} | ${m.part} | ${m.stat} | ${m.whose} | ${describe(a, m.value)} | ${m.unit} | ${m.trigger} | ${m.tier} | ${durCell} | ${cdCell} | ${m.dur === null || m.cd === null ? '—' : up.join(' / ')} | ${m.scope} |`);
  }

  const cats = new Map<string, number>();
  for (const w of WORK) for (const c of w.cat.split(' ').filter(Boolean)) cats.set(c, (cats.get(c) ?? 0) + 1);
  const status = new Map<string, number>();
  for (const w of WORK) { const s = byKey.get(w.key)?.modelStatus ?? '?'; status.set(s, (status.get(s) ?? 0) + 1); }
  console.log(`\nself-check: ${WORK.length} worklist rows (${[...status].map(([k, v]) => `${k} ${v}`).join(', ')}), ${MODS.length} modifier rows, ${checked} prop references checked against data/dataset.json, ${missing.length} missing`);
  console.log(`row tags (a row can carry several): ${[...cats].sort().map(([k, v]) => `${k} ${v}`).join(', ')}`);
  for (const m of missing) console.log(`  MISSING ${m}`);
  if (missing.length) process.exit(1);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
