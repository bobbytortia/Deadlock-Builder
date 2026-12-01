/**
 * Dev helper: list every `no_damage` item in data/dataset.json that has damage-relevant props no modifier uses
 * (offline; reads only the dataset).
 *
 *   cd packages/ingest && npx tsx scripts/list-damage-candidates.ts
 *
 * "Damage-relevant" is a name heuristic (resist reduction, power, fire rate, clip, reload, damage, stacks, charges,
 * cooldown reduction, per-kill and so on). The output is a worklist for a human read of the item pages, not a verdict.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

interface Item {
  key: string;
  name: string;
  modelStatus: string;
  props: Record<string, unknown>;
  modifiers: { value: unknown }[];
}

const RELEVANT = /Resist(ance)?Reduction|ArmorReduction|ArmorDamageReduction|TechPower|BonusSpirit|SpiritPower|FireRate|ClipSize|ClipPer|Reload|Damage|WeaponPower|Stack|Charges|CooldownReduction|CooldownBetween|PerKill|Imbued|Multiplier|Lifesteal.*Bullet|MagicIncrease/;
const IGNORE = /^(AbilityUnitTargetLimit|AbilityCooldown|AbilityDuration|AbilityCastRange|AbilityCastDelay)$|Heal|SlowPercent|SprintSpeed|MoveSpeed|Movespeed|StatusResist|Regen|DamagePenaltyPercent$/;

/** Prop keys referenced anywhere in a value (a ValueRef is `{ prop }` or nested). */
function refs(v: unknown, out: Set<string>): void {
  if (Array.isArray(v)) v.forEach((x) => refs(x, out));
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      if (k === 'prop' && typeof x === 'string') out.add(x);
      else refs(x, out);
    }
  }
}

const ds = JSON.parse(await readFile(path.join(repoDir, 'data', 'dataset.json'), 'utf8')) as { items: Item[] };
let n = 0;
for (const it of ds.items.filter((i) => i.modelStatus === 'no_damage')) {
  const used = new Set<string>();
  refs(it.modifiers, used);
  const loose = Object.keys(it.props).filter((k) => !used.has(k) && RELEVANT.test(k) && !IGNORE.test(k));
  if (!loose.length) continue;
  n++;
  console.log(`${it.key} | ${it.name} | unmodelled props: ${loose.join(', ')}`);
}
console.log(`${n} no_damage items with damage-relevant props and no modifier`);
