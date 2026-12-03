/**
 * Ability pass Stage 3, Task 1 helper (no network): print one ability's description, every prop resolved per tier (the engine's
 * own A6 step) and the upgrade card texts from data/dataset.json.
 *
 *   cd packages/ingest && pnpm exec tsx scripts/stage3-show.ts <ability_key> [<ability_key> ...]
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ScaledValue, UpgradeDelta } from '@dbm/schema';
import { applyUpgradeDelta } from '@dbm/engine';

const repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
interface Scale { type: string; coef: number; multiply: boolean }
interface Prop { value: { base: number; scales: Scale[] }; unit: string; label: string | null; cardType: string | null }
interface Ab { key: string; name: string; heroKey: string; description: string | null; modelStatus: string; props: Record<string, Prop>; upgrades: { tier: number; description: string | null; deltas: Record<string, { op: string; value: number; scales: Scale[] }> }[] }

const r = (n: number) => String(Math.round(n * 1e6) / 1e6);
function at(a: Ab, key: string, tier: number): string {
  const p = a.props[key];
  let v: { base: number; scales: Scale[] } = p ? { base: p.value.base, scales: p.value.scales.map((s) => ({ ...s })) } : { base: 0, scales: [] };
  for (let t = 0; t < tier && t < a.upgrades.length; t++) {
    const d = a.upgrades[t]!.deltas[key];
    if (d) v = applyUpgradeDelta(v as ScaledValue, d as UpgradeDelta) as typeof v;
  }
  return r(v.base) + v.scales.filter((s) => !['duration', 'cooldown', 'range', 'radius', 'max_charges', 'charge_cooldown'].includes(s.type) || s.coef !== 1).map((s) => ` +${s.type}x${r(s.coef)}`).join('');
}

const ds = JSON.parse(await readFile(path.join(repoDir, 'data', 'dataset.json'), 'utf8')) as { abilities: Ab[] };
for (const key of process.argv.slice(2)) {
  const a = ds.abilities.find((x) => x.key === key);
  if (!a) { console.log(`!! ${key} not found`); continue; }
  console.log(`\n### ${a.name} (${a.key}) ${a.modelStatus}\n${a.description ?? ''}`);
  const keys = new Set([...Object.keys(a.props), ...a.upgrades.flatMap((u) => Object.keys(u.deltas))]);
  for (const k of keys) {
    const s = [0, 1, 2, 3].map((t) => at(a, k, t));
    const same = s.every((x) => x === s[0]);
    console.log(`  ${k} [${a.props[k]?.unit ?? 'delta'}${a.props[k]?.cardType ? ',' + a.props[k]!.cardType : ''}] ${a.props[k]?.label ? '"' + a.props[k]!.label + '" ' : ''}${same ? s[0] : 'T0 ' + s[0] + ' | T1 ' + s[1] + ' | T2 ' + s[2] + ' | T3 ' + s[3]}`);
  }
  for (const u of a.upgrades) console.log(`  T${u.tier}: ${u.description ?? ''}`);
}
