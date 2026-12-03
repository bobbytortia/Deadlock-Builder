/**
 * Gate finding I4: a broad randomized check of the M40 bound against brute force. Each problem draws a hero, a measure, souls,
 * a green minimum, sometimes a `minEhp` floor, and random settings (target resists from −30% to 100% with exactly 100% often,
 * crit reduction, distance, headshots, target health, toggles, stack counts and ability slots). Its candidates are a few
 * "tricky" items (penalties, amps, procs, extra casts, ability triggers, cooldown and spirit power items) plus fillers. Every
 * feasible item set is scored exactly; then for random partial builds the bound (and, for the weapon measure, the tangent
 * bound alone) must be at least the best completion. Used by `bound-property.test.ts` (small, seeded) and
 * `scripts/bound-property.ts` (the large run).
 */
import { effectiveHp } from '@dbm/engine';
import type { BuildType, Dataset, MeasureSpec } from '@dbm/schema';
import { bestTiers, boundWith, buildProblem, compatible, isSearchFeasible, lpKnapsack, prepareBound, tangentBound, toInput, weaponRows } from '../src/index.ts';
import type { OptimiseRequest, Problem } from '../src/index.ts';

export const TRICKY = [
  'upgrade_glitch', // Cursed Relic (penalty)
  'upgrade_cheat_death', // Cheat Death (penalty)
  'upgrade_escalating_exposure', // amp stacks
  'upgrade_close_range', // Close Quarters (context)
  'upgrade_close_quarter_combat',
  'upgrade_chain_lightning', // Tesla Bullets (M23)
  'upgrade_capacitor', // Capacitor (M23)
  'upgrade_aprounds', // Armor Piercer (M32)
  'upgrade_ability_power_shard', // Echo Shard (M31)
  'upgrade_ability_refresher', // Refresher (M31)
  'upgrade_rechargingbullets', // Recharging Rush (M31)
  'upgrade_mystic_reverb', // M22 % of the ability hit
  'upgrade_ultimate_burst', // Lightning Scroll (M36)
  'upgrade_magic_shock', // Tankbuster (M27, M33)
  'upgrade_spirit_burn', // Spirit Burn (M34)
  'upgrade_magic_burst', // Mystic Burst (M27)
  'upgrade_ethereal_bullets', // Mercurial Magnum (M35)
  'upgrade_toxic_bullets', // Toxic Bullets (M37)
  'upgrade_intensifying_clip', // Intensifying Magazine (ramp)
  'upgrade_diviners_kevlar',
  'upgrade_magic_tempo', // Compress Cooldown (slot)
  'upgrade_rapid_recharge',
  'upgrade_boundless_spirit',
  'upgrade_enchanted_holsters', // Spellslinger
  'upgrade_spellslinger_headshots', // Spirit Rend
  'upgrade_kinetic_sash', // Kinetic Dash (M35 clip)
  'upgrade_thermal_detonator', // Alchemical Fire (ramp DoT)
  'upgrade_rupture', // Decay (compounding)
  'upgrade_tech_damage_pulse', // Torment Pulse (M30)
  'upgrade_critshot', // Lucky Shot
  'upgrade_ricochet',
  'upgrade_siphon_bullets',
  'upgrade_imbued_duration_extender', // Superior Duration (M29)
  'upgrade_magic_vulnerability', // spirit shred
  'upgrade_headshot_booster2', // bullet shred on headshots
  'upgrade_bullet_resist_shredder', // bullet shred, spirit_damage gate
  'upgrade_transcendent_cooldown',
  'upgrade_banshee_slugs',
  'upgrade_magic_storm', // Surge of Power
];

export interface Violation { problem: number; hero: string; measure: string; souls: number; partial: string[]; truth: number; bound: number; kind: 'bound' | 'tangent' }

export interface PropertyResult {
  problems: number;
  partials: number;
  /** Partials with a finite truth whose bound was +∞ (no pruning possible: valid but uninformative). */
  infinite: number;
  violations: Violation[];
  /** min over partials of bound / truth (truth > 0); ≥ 1 when valid. */
  worstRatio: number;
  tangentChecks: number;
  worstTangentRatio: number;
  byMeasure: Record<string, number>;
  resist100: number;
  negativeResist: number;
  minEhpProblems: number;
  trickyOwned: number;
  /** Problems whose candidates include every `always` item. */
  alwaysOwned: number;
}

export interface PropertyOptions {
  seed: number;
  problems: number;
  /** Candidates per problem (brute force is 2^n subsets). */
  candidates: number;
  partials: number;
  soulsMin: number;
  soulsMax: number;
  heroes?: string[];
  measures?: Array<MeasureSpec['kind']>;
  /** Candidates every problem includes (when the hero can buy them within the souls). */
  always?: string[];
  /** Condition states set on top of the random ones. */
  conditions?: Record<string, boolean | number>;
  /** Choices for `combat.groundStaySeconds` (M42); absent: 1.5 with no random draw. */
  stays?: number[];
  /** Choices for the target's current health % (M51, M52); absent: the usual draw (100%, or 20-100%). */
  healths?: number[];
  /** M43: the build type of every fight measure (no draw, so older seeds keep their problems); absent: any. */
  damage?: BuildType;
  /** M56: also draw random states for the hero's ability conditions (a separate random stream, so older seeds keep their problems). */
  abilityConditions?: boolean;
  log?: (line: string) => void;
}

export const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const NONE: Problem['tierSets'][number] = ['locked', 'locked', 'locked', 'locked'];

/** Exact value of every feasible item set (exhaustive tiers, then minEhp), keyed by the sorted item list. */
function allScores(ds: Dataset, p: Problem): Map<string, number> {
  const out = new Map<string, number>();
  const n = p.candidates.length;
  const lockedKeys = p.locked.map((c) => c.key);
  for (let mask = 0; mask < 1 << n; mask++) {
    const items = [...lockedKeys, ...p.candidates.filter((_, i) => (mask >> i) & 1).map((c) => c.key)];
    if (!isSearchFeasible(p, items)) continue;
    const { abilities, value } = bestTiers(ds, p, items, 'exhaustive');
    const ehp = effectiveHp(ds, toInput(p, items, abilities), p.req.bulletShare).ehp;
    if (!isSearchFeasible(p, items, ehp)) continue;
    out.set([...items].sort().join(','), value);
  }
  return out;
}

function resist(r: () => number): number {
  const u = r();
  if (u < 0.2) return 100;
  if (u < 0.35) return -Math.round(r() * 30);
  return Math.round(r() * 95);
}

export function runBoundProperty(ds: Dataset, o: PropertyOptions): PropertyResult {
  const r = rng(o.seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const heroes = o.heroes ?? ds.heroes.map((h) => h.key);
  const kinds = o.measures ?? ['weapon', 'combo', 'fight'];
  const itemByKey = new Map(ds.items.map((i) => [i.key, i] as const));
  const res: PropertyResult = { problems: 0, partials: 0, infinite: 0, violations: [], worstRatio: Infinity, tangentChecks: 0, worstTangentRatio: Infinity, byMeasure: {}, resist100: 0, negativeResist: 0, minEhpProblems: 0, trickyOwned: 0, alwaysOwned: 0 };
  let attempts = 0;
  while (res.problems < o.problems && attempts < o.problems * 20) {
    attempts++;
    const kind = pick(kinds);
    const spec: MeasureSpec = kind === 'fight' ? { kind, windowSeconds: 3 + Math.floor(r() * 28), ...(o.damage ? { damage: o.damage } : {}) } : { kind };
    const souls = Math.round((o.soulsMin + r() * (o.soulsMax - o.soulsMin)) / 100) * 100;
    const minGreen = Math.floor(r() * 3);
    const settings: OptimiseRequest['settings'] = {
      conditions: {},
      combat: { distanceMeters: pick([0, 0, 10, 20, 30]), headshotRate: pick([0, 0, 0.15, 0.3, 0.6]), groundStaySeconds: o.stays ? pick(o.stays) : 1.5 }, // M42 (no draw by default, so older seeds keep their problems)
      target: {
        maxHealth: pick([1500, 2500, 4000]),
        currentHealthPct: o.healths ? pick(o.healths) : r() < 0.6 ? 100 : 20 + Math.round(r() * 80),
        bulletResistPct: resist(r),
        spiritResistPct: resist(r),
        meleeResistPct: 0,
        critReductionPct: r() < 0.5 ? 0 : Math.round(r() * 50),
      },
    };
    const heroKey = pick(heroes);
    const base0 = buildProblem(ds, { heroKey, souls, measure: spec, minGreen, locks: [], excludes: [], settings });
    if ('status' in base0) continue;
    // tricky items first, then greens for the minimum, then fillers
    const want = new Set<string>((o.always ?? []).filter((k) => base0.byKey[k] !== undefined && base0.byKey[k]!.cost <= souls));
    const tricky = TRICKY.filter((k) => base0.byKey[k] !== undefined && base0.byKey[k]!.cost <= souls);
    const nTricky = Math.min(tricky.length, 3 + Math.floor(r() * 3), o.candidates - minGreen - 1);
    while (want.size < nTricky) want.add(pick(tricky));
    const greens = base0.candidates.filter((c) => c.slot === 'vitality' && c.cost <= Math.max(800, souls / 4));
    for (let g = 0; g < minGreen + 1 && greens.length > 0; g++) want.add(pick(greens).key);
    const fill = base0.candidates.filter((c) => c.cost <= souls);
    for (let guard = 0; want.size < o.candidates && guard < 200; guard++) want.add(pick(fill).key);
    // random states for every condition the candidates (and the globals) read
    for (const k of want) {
      for (const c of itemByKey.get(k)!.conditions) {
        if (c.kind === 'toggle' && r() < 0.6) settings.conditions[c.id] = r() < 0.5;
        else if (c.kind === 'stacks' && r() < 0.6) settings.conditions[c.id] = Math.floor(r() * (('const' in c.max ? c.max.const : 5) + 1));
        else if (c.kind === 'ability_slot' && r() < 0.6) settings.conditions[c.id] = 1 + Math.floor(r() * (c.allowUltimate === false ? 3 : 4));
      }
    }
    for (const c of ds.globalConditions) if (c.kind === 'toggle' && r() < 0.4) settings.conditions[c.id] = r() < 0.5;
    if (o.abilityConditions) {
      const r2 = rng(o.seed * 7919 + attempts);
      for (const a of ds.abilities) {
        if (a.heroKey !== heroKey) continue;
        for (const c of a.conditions) {
          if (c.kind === 'toggle' && r2() < 0.7) settings.conditions[c.id] = r2() < 0.5;
          else if (c.kind === 'stacks' && r2() < 0.7) settings.conditions[c.id] = Math.floor(r2() * (('const' in c.max ? c.max.const : 5) + 1));
        }
      }
    }
    Object.assign(settings.conditions, o.conditions ?? {});
    const withEhp = r() < 0.15;
    const p0 = buildProblem(ds, { heroKey, souls, measure: spec, minGreen, locks: [], excludes: [], settings });
    if ('status' in p0) continue;
    let p: Problem = { ...p0, candidates: p0.candidates.filter((c) => want.has(c.key)) };
    if (withEhp) {
      const bare = effectiveHp(ds, toInput(p, [], NONE), p.req.bulletShare).ehp;
      p = { ...p, req: { ...p.req, minEhp: Math.round(bare * (1.05 + r() * 0.3)) } };
    }
    const scores = allScores(ds, p);
    if (scores.size === 0) continue;
    const prep = prepareBound(ds, p);
    if (!prep.ok) throw new Error(`M40.1 failed for ${heroKey}: ${prep.reasons.join('; ')}`);
    res.problems++;
    if (withEhp) res.minEhpProblems++;
    if (settings.target.bulletResistPct === 100 || settings.target.spiritResistPct === 100) res.resist100++;
    if (settings.target.bulletResistPct < 0 || settings.target.spiritResistPct < 0) res.negativeResist++;
    res.trickyOwned += p.candidates.filter((c) => TRICKY.includes(c.key)).length;
    if ((o.always ?? []).every((k) => p.candidates.some((c) => c.key === k))) res.alwaysOwned++;
    const entries = [...scores].map(([k, v]) => ({ items: k === '' ? [] : k.split(','), v }));
    for (let j = 0; j < o.partials; j++) {
      const partial = j === 0 ? [] : p.candidates.filter(() => r() < 0.3).map((c) => c.key);
      let truth = -Infinity;
      for (const e of entries) if (e.v > truth && partial.every((x) => e.items.includes(x))) truth = e.v;
      if (truth === -Infinity) continue;
      res.partials++;
      res.byMeasure[kind] = (res.byMeasure[kind] ?? 0) + 1;
      const ub = boundWith(prep, partial, compatible(p, partial));
      const tol = 1e-9 * Math.max(1, Math.abs(truth));
      if (ub === Infinity) res.infinite++;
      if (!(ub >= truth - tol)) res.violations.push({ problem: res.problems, hero: heroKey, measure: kind, souls, partial, truth, bound: ub, kind: 'bound' });
      if (truth > 0 && Number.isFinite(ub)) res.worstRatio = Math.min(res.worstRatio, ub / truth);
      if (kind === 'weapon') {
        const B = souls - partial.reduce((a, k) => a + p.byKey[k]!.cost, 0);
        const K = p.slots - partial.length;
        const R = compatible(p, partial).filter((k) => p.byKey[k]!.cost <= B);
        const X = new Float64Array(prep.ingredients.length);
        for (const [i, v] of prep.abilityVec) X[i]! += v; // M56
        for (const k of partial) for (const [i, v] of prep.vec.get(k) ?? []) X[i]! += v;
        prep.perIngr.forEach((g, i) => { X[i]! += lpKnapsack(g.byRatio, g.byValue, (k) => R.includes(k), B, K); });
        const rows = weaponRows(prep, X);
        if (rows !== null) {
          const tb = tangentBound(prep, rows, partial, R, B, K, X);
          res.tangentChecks++;
          if (!(tb >= truth - tol)) res.violations.push({ problem: res.problems, hero: heroKey, measure: kind, souls, partial, truth, bound: tb, kind: 'tangent' });
          if (truth > 0 && Number.isFinite(tb)) res.worstTangentRatio = Math.min(res.worstTangentRatio, tb / truth);
        }
      }
    }
    o.log?.(`problem ${res.problems}: ${heroKey} ${kind}${spec.kind === 'fight' ? ` T=${spec.windowSeconds}` : ''} souls ${souls} green ${minGreen}${withEhp ? ` minEhp ${p.req.minEhp}` : ''} resist ${settings.target.bulletResistPct}/${settings.target.spiritResistPct}: ${p.candidates.length} candidates, ${scores.size} feasible sets; violations so far ${res.violations.length}`);
  }
  return res;
}
