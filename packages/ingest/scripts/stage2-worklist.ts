/**
 * Ability pass Stage 2, Task 1: the curation worklist and its self-check (no network).
 *
 *   cd packages/ingest && pnpm exec tsx scripts/stage2-worklist.ts [--table] [--charges]
 *
 * Every row names the props a Stage 2 curation needs. The script checks that each prop exists on the ability in
 * data/dataset.json (a base prop or an upgrade delta key) and exits 1 when one does not. `--table` prints the worklist as
 * markdown (per-tier values with scales and units, resolved with the engine's own A6 step, `applyUpgradeDelta`: `add` adds the
 * value, multiplies the existing coefficient(s) of a delta scale's type when that scale has `multiply` (ruling S8) and appends
 * the other delta scales; `multiply` multiplies the value and every coefficient). `--charges` prints every ability with AbilityCharges > 0
 * at any tier. Text in the rows is our own summary of the cached wiki pages (docs/ability-pass/stage2-research.md).
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ScaledValue, UpgradeDelta } from '@dbm/schema';
import { applyUpgradeDelta } from '@dbm/engine';

const repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

interface Scale { type: string; coef: number; multiply: boolean }
interface Prop { value: { base: number; scales: Scale[] }; unit: string; cardType: string | null }
interface Delta { op: 'add' | 'multiply'; value: number; scales: Scale[] }
interface Ability {
  key: string;
  name: string;
  heroKey: string;
  modelStatus: string;
  props: Record<string, Prop>;
  upgrades: { tier: number; deltas: Record<string, Delta> }[];
}

interface Row {
  key: string;
  /** What is not counted today, with its AE number. */
  part: string;
  props: string[];
  /** Damage type the page or card gives. */
  type: string;
  /** Crit / falloff, from the page where it says. */
  critFalloff: string;
  /** What reading the page still leaves open (R5); '—' when nothing. */
  open: string;
}

const W: Record<string, Row[]> = {
  'batch2.ts': [
    { key: 'citadel_ability_lightning_ball', part: 'T1 second charge (AE6)', props: ['AbilityCharges', 'AbilityCooldownBetweenCharge', 'AbilityCooldown', 'MaxLifetime'], type: 'spirit', critFalloff: 'no / no', open: 'Two balls on one zone row: coverage merges (plan, Task 3).' },
    { key: 'ability_life_drain', part: 'T3 charges (AE6)', props: ['AbilityCharges', 'AbilityCooldownBetweenCharge', 'AbilityCooldown', 'AbilityDuration'], type: 'spirit', critFalloff: 'no / no', open: 'AbilityCharges and the gap exist only as T3 deltas (no base prop, so no max_charges scale for bonus charges). Gap 0.1 s: can two tethers on one target both drain? Page silent.' },
    { key: 'citadel_ability_shieldedsentry', part: 'T2 extra charges (AE6); T3 +25% turret fire rate (AE7)', props: ['AbilityCharges', 'AbilityCooldownBetweenCharge', 'AttackSpeedMult', 'TurretDPS', 'TurretLifetime'], type: 'spirit', critFalloff: 'no / from the turret (existing note)', open: 'AttackSpeedMult is 100 at base (unit unknown) and 125 at T3: read as a percent of the base rate, DPS × AttackSpeedMult / 100 (a product with const 0.01). That fire rate scales DPS linearly is assumed; page silent.' },
    { key: 'citadel_ability_rocket_barrage', part: 'the rockets: DamagePerRocket × GrenadesPerSecond per second (AE7)', props: ['DamagePerRocket', 'GrenadesPerSecond', 'AbilityDuration', 'IntervalRampUpTime'], type: 'spirit', critFalloff: 'no / no', open: 'IntervalRampUpTime (and the ramp start) slows the first rockets; neither page nor card explains it, so a full-rate dot over-counts slightly.' },
    { key: 'ability_magician_magicbolt', part: 'Spectral Assistant copy at CloneDamagePercentage% (AE7)', props: ['MinDamage', 'CloneDamagePercentage', 'AbilityCharges', 'AbilityCooldownBetweenCharge'], type: 'spirit', critFalloff: 'no / no', open: 'Copy behind a toggle "assistant out" (Stage 1 proposal). AbilityCharges is 1: charged, so bonus-charge items add casts.' },
    { key: 'ability_viper_debuffdagger', part: 'charges (AE6); per-stack bonus of later daggers (AE7)', props: ['AbilityCharges', 'AbilityCooldownBetweenCharge', 'Damage', 'DamagePerStack', 'MaxStacks', 'StackDuration', 'CooldownRefundPercent'], type: 'spirit', critFalloff: 'no / no', open: 'The k-th dagger adds (k − 1) × DamagePerStack: depends on the cast index, which none of the new forms expresses. T3 refunds 55% of the charge cooldown on hit: changes the cadence, not in the AE6 model.' },
    { key: 'ability_viper_venom', part: 'growth with missing health to VenomMaxDamage (AE8)', props: ['VenomMinDamage', 'VenomMaxDamage', 'VenomMinDamageHealthPercentage', 'VenomMaxDamageHealthPercentage'], type: 'spirit', critFalloff: 'no / no', open: 'Fits healthScaling exactly (from 100% to 30%, linear per Stage 1). T3 bullet build-up stays out (AE9).' },
    { key: 'citadel_ability_shiv_dagger', part: 'more bleed stacks from the other charges (AE6)', props: ['AbilityCharges', 'AbilityCooldownBetweenCharge', 'BleedDPSPerStack', 'BleedDuration', 'BleedTickRate'], type: 'spirit', critFalloff: 'no / no', open: 'Page: each knife adds a stack and refreshes the bleed. Overlapping charged casts as separate dots end earlier than one refreshed bleed (under-count). FullRageCurrentHealthDamagePct stays out (R5).' },
  ],
  'batch3.ts': [
    { key: 'ability_baba_bubbling_brew', part: 'T3 second charge (AE6)', props: ['AbilityCharges', 'AbilityCooldownBetweenCharge', 'Damage'], type: 'spirit', critFalloff: 'no / no', open: '—' },
    { key: 'ability_fencer_ultimate', part: 'delayed hit +BonusDamagePercent% below LowHealthEnemyThresholdPct (AE7)', props: ['DelayedDamage', 'BonusDamagePercent', 'LowHealthEnemyThresholdPct'], type: 'spirit', critFalloff: 'no / no', open: '"Below" the threshold: lt or lte only matters at exactly 50%. T3 is +60 BonusDamagePercent in data (placeholder text, Stage 1 ruling: data).' },
    { key: 'ability_necro_gravestone', part: 'T3 +CurrentHealthDamagePercentage% current health on ghoul death (AE10)', props: ['CurrentHealthDamagePercentage', 'Damage'], type: 'not stated (the explosion is spirit)', critFalloff: 'no / no', open: 'How many ghouls die on one target per cast (the same R5 question as the explosion count; one, as the explosion row). Damage type of the % hit not given.' },
  ],
  'batch4.ts': [
    { key: 'citadel_ability_uppercut', part: 'the uppercut hit, UppercutDamage = 0.01 + 1 × light melee (AE2 melee)', props: ['UppercutDamage'], type: 'melee (card type melee_damage)', critFalloff: 'no / no (melee)', open: '—' },
    { key: 'drifter_blood_blast', part: 'close-range melee bonus, 1.2 × light melee; T3 0.55 × heavy melee (AE2)', props: ['Damage', 'DamageHeavyMelee', 'RangeForBonusDamage'], type: 'melee', critFalloff: 'no / no', open: 'T3 Damage delta is a scale-only Multiply (R10): engine result 0 + melee×0, right under either reading.' },
    { key: 'ability_punkgoat_ult', part: 'bat slam, 0.9 × light melee; T3 0.5 × heavy (AE2); T2 second charge (AE6)', props: ['MeleeDamage', 'HeavyMeleeDamage', 'AbilityCharges', 'AbilityCooldownBetweenCharge', 'AbilityChannelTime'], type: 'melee', critFalloff: 'no / no', open: 'Each charge is a channel lock (plan). T3 MeleeDamage delta as Rend.' },
    { key: 'viscous_telepunch', part: 'punch, 20 + 0.6 × light melee (T1 +20); T3 40 + 0.6 × heavy (AE2); T1 second charge (AE6)', props: ['Damage', 'DamageHeavyMelee', 'AbilityCharges', 'AbilityCooldownBetweenCharge'], type: 'melee', critFalloff: 'no / no', open: 'R10: T3 Damage delta (−40, scale ×0) is ingested as multiply ×−40. Page "~60% more at T3" is not reproduced (41% at 0 boons).' },
    { key: 'citadel_ability_flying_strike', part: 'arrival slash, 1.2 × light melee (AE2); T3 two charges (AE6)', props: ['Damage', 'AbilityCharges', 'AbilityCooldownBetweenCharge'], type: 'melee', critFalloff: 'no / no', open: 'Charges only as T3 deltas (no base prop): page confirms 2 charges, 5 s apart.' },
    { key: 'ability_werewolf_kickflip', part: 'the kick, 0.9 × light melee (AE2)', props: ['Damage', 'BonusDamage', 'MarkDuration'], type: 'melee (page; card type tech_damage); BonusDamage spirit', critFalloff: 'no / no', open: 'BonusDamage trigger (kick or next hit within MarkDuration) is the Stage 1 R5 escalation, still open.' },
    { key: 'ability_werewolf_unloadgun', part: 'CurrentHealthDamagePercentage% current health per shot for MaxShots; T3 +7% if all hit (AE10, with AE3)', props: ['CurrentHealthDamagePercentage', 'BonusCurrentHealthDamagePercentage', 'MaxShots'], type: 'weapon (card: bonus weapon damage)', critFalloff: 'not stated / not stated', open: 'Stays with AE3 unless the % part is curated alone (open question). T3 +7%: once, or per shot? Damage (40) still unexplained.' },
  ],
  'batch5.ts': [
    { key: 'citadel_ability_chrono_kinetic_carbine', part: 'charged shot sized by a full burst of weapon damage (AE2 weapon_power)', props: ['MaxBonusBulletDamage', 'MinBonusBulletDamage', 'MaxChargeDuration', 'HeadshotBonus'], type: 'spirit (card, page)', critFalloff: 'crit: HeadshotBonus % (Weapon Damage page table) / not stated', open: 'weapon_power reading (P1 wiki card vs P2 patch wording); flat weapon damage in or out.' },
    { key: 'ability_deadpack_rocketeer', part: 'ExplosionBulletDamage (AE2 weapon_damage_increase)', props: ['ExplosionBulletDamage'], type: 'bullet (card type bullet_damage)', critFalloff: 'no (Danny cannot crit) / not stated', open: 'weapon_damage_increase reading (W1/W2).' },
    { key: 'ability_deadpack_flamethrower', part: 'spray weapon DPS over AbilityDuration (AE2)', props: ['DPS', 'AbilityDuration', 'TickRate'], type: 'bullet (page: procs on-hit and bullet items)', critFalloff: 'no (Danny) / not stated', open: 'W1/W2. Whether Danny can shoot while spraying (a channel lock) is not stated.' },
    { key: 'ability_deadpack_ultimate', part: 'fall damage DamagePerMeter × fall height; +BonusDamagePercent% below threshold (AE7)', props: ['DamagePerMeter', 'MaxHeight', 'BonusDamagePercent', 'LowHealthEnemyThresholdPct', 'Damage'], type: 'spirit', critFalloff: 'no / no', open: 'MaxHeight is a ceiling; the real fall can be shorter (upper estimate). Page: the fall is non-lethal (no effect on damage totals).' },
    { key: 'citadel_ability_chrono_swap', part: 'T3 +MaxHealthDamage% of max health (AE10)', props: ['MaxHealthDamage', 'SwapDamage'], type: 'not stated (swap is spirit)', critFalloff: 'no / no', open: 'Damage type of the % hit; max health per the key name.' },
    { key: 'ability_priest_knockback', part: 'blast Damage and near-wall BonusDamage (AE2 weapon_damage_increase)', props: ['Damage', 'BonusDamage', 'WallStunDistance'], type: 'bullet (card: weapon damage)', critFalloff: 'not stated / not stated', open: 'W1/W2; wall bonus toggle default off (AP2). T3 blessed melee reads Ira Domini props (R5).' },
    { key: 'ability_priest_weaponswap', part: 'three stakes (AE2); blessed BonusDamage; execute (AE10)', props: ['Damage', 'StakeCount', 'BonusDamage', 'ExecuteThreshold', 'AllStakesBlessed'], type: 'stakes bullet; bonus pure (card)', critFalloff: 'stakes crit 30% (page) / not stated (hitscan)', open: 'Execute = +ExecuteThreshold% of max health as pure damage when the hit leaves the target below the threshold (page), not a kill. BonusDamage carries weapon_damage ×1 next to boon scaling: marker or scale (open).' },
    { key: 'ability_ratking_scrap_grenade', part: 'every detonation (AE2 weapon_damage_increase)', props: ['DamagePerShrapnel', 'Detonations', 'BigExplosionDamage'], type: 'bullet (card)', critFalloff: 'not stated / not stated (distance-conditional weapon items apply, page)', open: 'Detonations 3 (+1 at T3): is the T3 big detonation the 4th, or extra to 4 shrapnel bursts? W1/W2.' },
    { key: 'ability_ratking_ratnibble', part: 'the bites (AE6, AE7, R5)', props: ['DamagePerBite', 'BiteInterval', 'MaxRats', 'RatsAttached', 'AbilityDuration', 'DebuffDuration', 'AbilityCharges', 'AbilityCooldownBetweenCharge'], type: 'spirit', critFalloff: 'no / no', open: 'Still R5: rats per target (card: more rats bite faster). RatsAttached = 2 is in the data but neither page nor card defines it.' },
    { key: 'citadel_ability_card_toss', part: 'thrown cards (AE6 and a card rate)', props: ['AbilityCharges', 'AbilityChargesConditionally', 'Damage'], type: 'spirit', critFalloff: 'no / no', open: 'Charges come from hits, not time (Charges page): outside the AE6 time rule. Stays unmodelled.' },
    { key: 'citadel_ability_chrono_time_wall', part: 'T3 charges (AE6), only useful with AE5', props: ['AbilityCharges', 'AbilityCooldownBetweenCharge', 'FriendlyBulletDamageBonus'], type: 'none (weapon buff)', critFalloff: '—', open: 'Stays unmodelled (AE5).' },
  ],
  'batch6.ts': [
    { key: 'ability_artist_homingbrush', part: 'second charge (AE6)', props: ['AbilityCharges', 'AbilityCooldownBetweenCharge', 'Damage', 'MaxShots'], type: 'spirit splash', critFalloff: 'no / no', open: 'Draw spends a charge (card); assume no Draw.' },
    { key: 'citadel_ability_hornet_snipe', part: 'second charge (AE6); low-health bonus (AE7/AE8)', props: ['AbilityCharges', 'AbilityCooldownBetweenCharge', 'LowHealthEnemyDamageBonus', 'LowHealthEnemyThresholdPct', 'TimeToFullCharge'], type: 'spirit', critFalloff: 'HeadshotBonus open / no (hitscan)', open: 'Bonus flat below 50% or growing with missing health (label "Max Bonus Damage"): Stage 1 R5, still open. Second shot needs a fresh 1 s scope (gap 2.5 s ≥ 1 s).' },
    { key: 'ability_guided_arrow', part: 'T3 execute below LowHealthEnemyThresholdPct (AE10)', props: ['LowHealthEnemyThresholdPct', 'Damage'], type: 'pure (page)', critFalloff: 'no / no', open: 'Page: the execute is checked after the owl hits. A context gate on input health (before the hit) under-counts.' },
    { key: 'ability_stacking_damage', part: 'T3 weapon_damage_increase scale on the per-stack bonus (AE2)', props: ['DamageBonusFixedPerStack'], type: 'bullet (flat weapon damage per stack)', critFalloff: '— / falloff applies (page)', open: 'Stays unmodelled (AE5, AE9). Its coefficient 0.00035 is evidence for W1.' },
  ],
  'auto fixes (new entries, Task 7)': [
    { key: 'citadel_ability_hook', part: 'Damage = 0 + 0.7 × light melee (AE2); reads 0 today', props: ['Damage'], type: 'melee (card type melee_damage)', critFalloff: 'no / no', open: 'T1 +20% weapon damage vs the victim (BulletAmp) starts after the hit (AE5).' },
    { key: 'ability_priest_flashbang', part: 'impact Damage weapon scale (AE2); burn DPS', props: ['Damage', 'DPS', 'BurnDuration', 'TickRate', 'AbilityCharges', 'AbilityCooldownBetweenCharge'], type: 'impact bullet (card); burn pure, dealt by the burning target to its allies (card)', critFalloff: 'not stated / not stated (auto row has falloff on)', open: 'Burn out for one target (card). DPS carries weapon_damage ×1 next to boon scaling. T3 AbilityCharges 1 makes charge items apply (page) with no extra use.' },
    { key: 'ability_ratking_standard_bearer', part: 'Damage 200 (T3 +150) weapon scale (AE2)', props: ['Damage'], type: 'bullet (card type; page: weapon damage)', critFalloff: 'not stated / not stated (auto row has falloff on)', open: 'Slam hits enemies in line of sight only (page). W1/W2.' },
    { key: 'viscous_goo_grenade', part: 'bounce hits at 50%, 38%, 26% (AE7)', props: ['Damage', 'MaxBounces', 'SecondHitDamagePercentage', 'ThirdHitDamagePercentage', 'FourthHitDamagePercentage'], type: 'spirit', critFalloff: 'no / no', open: 'The "Percentage" props are fractions (0.5), the page multiplies by 100 (R10 unit). How many bounces hit one target (AP3: all).' },
    { key: 'ability_vampirebat_steallife', part: 'MissingHealthDamagePercentage% of missing health (AE8/AE10)', props: ['MissingHealthDamagePercentage', 'Damage'], type: 'spirit (card)', critFalloff: 'no / no', open: 'amountPctOfHealth has no "missing" option; 0 at the default 100% target health.' },
  ],
};

function tierState(a: Ability, key: string, tier: number): { base: number; scales: Scale[] } | null {
  const p = a.props[key];
  let base = p ? p.value.base : 0;
  let scales = p ? p.value.scales.map((s) => ({ ...s })) : [];
  let seen = !!p;
  for (let t = 0; t < tier && t < a.upgrades.length; t++) {
    const d = a.upgrades[t]!.deltas[key];
    if (!d) continue;
    seen = true;
    // A6: the engine's own step, so the worklist shows what the engine resolves
    ({ base, scales } = applyUpgradeDelta({ base, scales } as ScaledValue, d as UpgradeDelta));
  }
  return seen ? { base, scales } : null;
}

const r = (n: number) => String(Math.round(n * 1e6) / 1e6);
const fmt = (s: { base: number; scales: Scale[] } | null) =>
  s === null ? '—' : r(s.base) + s.scales.filter((x) => !['duration', 'cooldown', 'range', 'radius', 'max_charges', 'charge_cooldown'].includes(x.type) || x.coef !== 1).map((x) => ` +${x.type}×${r(x.coef)}`).join('');

function describe(a: Ability, key: string): string {
  const states = [0, 1, 2, 3].map((t) => fmt(tierState(a, key, t)));
  const unit = a.props[key]?.unit ?? 'delta only';
  const parts = [`T0 ${states[0]}`];
  for (let t = 1; t <= 3; t++) if (states[t] !== states[t - 1]) parts.push(`T${t} ${states[t]}`);
  return `\`${key}\` (${unit}): ${parts.join(', ')}`;
}

async function main(): Promise<void> {
  const ds = JSON.parse(await readFile(path.join(repoDir, 'data', 'dataset.json'), 'utf8')) as { abilities: Ability[]; heroes: { key: string; name: string }[] };
  const byKey = new Map(ds.abilities.map((a) => [a.key, a]));
  const hero = new Map(ds.heroes.map((h) => [h.key, h.name]));
  const args = process.argv.slice(2);
  const missing: string[] = [];
  let checked = 0;
  let rows = 0;
  for (const [batch, list] of Object.entries(W)) {
    if (args.includes('--table')) {
      console.log(`\n#### ${batch} (${list.length})\n`);
      console.log('| key | hero | status | not counted | props (per tier) | damage type | crit / falloff | still open |');
      console.log('|---|---|---|---|---|---|---|---|');
    }
    for (const row of list) {
      rows++;
      const a = byKey.get(row.key);
      if (!a) {
        missing.push(`${row.key}: ability not in dataset`);
        continue;
      }
      for (const p of row.props) {
        checked++;
        const exists = p in a.props || a.upgrades.some((u) => p in u.deltas);
        if (!exists) missing.push(`${row.key}.${p}`);
      }
      if (args.includes('--table')) {
        const props = row.props.map((p) => describe(a, p)).join('<br>');
        console.log(`| ${row.key} | ${hero.get(a.heroKey)} | ${a.modelStatus} | ${row.part} | ${props} | ${row.type} | ${row.critFalloff} | ${row.open} |`);
      }
    }
  }
  if (args.includes('--charges')) {
    console.log('\n| key | ability | hero | status | AbilityCharges T0/T1/T2/T3 | AbilityCooldownBetweenCharge T0/T1/T2/T3 | AbilityCooldown T0/T1/T2/T3 | max_charges scale on base prop |');
    console.log('|---|---|---|---|---|---|---|---|');
    for (const a of ds.abilities) {
      const per = (k: string) => [0, 1, 2, 3].map((t) => tierState(a, k, t)?.base ?? 0);
      const c = per('AbilityCharges');
      if (!c.some((x) => x > 0)) continue;
      const hasScale = a.props.AbilityCharges?.value.scales.some((s) => s.type === 'max_charges') ?? false;
      console.log(`| ${a.key} | ${a.name} | ${hero.get(a.heroKey)} | ${a.modelStatus} | ${c.map(r).join(' / ')} | ${per('AbilityCooldownBetweenCharge').map(r).join(' / ')} | ${per('AbilityCooldown').map(r).join(' / ')} | ${hasScale ? 'yes' : 'no (T-delta only)'} |`);
    }
  }
  console.log(`\nself-check: ${rows} worklist rows, ${checked} prop references checked against data/dataset.json, ${missing.length} missing`);
  for (const m of missing) console.log(`  MISSING ${m}`);
  if (missing.length) process.exit(1);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
