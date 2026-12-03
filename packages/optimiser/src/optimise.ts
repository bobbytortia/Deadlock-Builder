import { conditionThreshold, effectiveHp, fightDamage, measure } from '@dbm/engine';
import type { ValueOwner } from '@dbm/engine';
import type { ConditionDef, Dataset } from '@dbm/schema';
import { prepareBound } from './bound.ts';
import { preferTiers } from './tiers.ts';
import { isSearchFeasible, toInput } from './feasible.ts';
import { scoringView } from './alwaysOn.ts';
import { phase1 } from './phase1.ts';
import { exactScore, phase2 } from './phase2.ts';
import { buildProblem } from './problem.ts';
import type { OptimiseRequest, OptimiseResult, Problem, Scored } from './types.ts';

type Item = Dataset['items'][number];
type Ability = Dataset['abilities'][number];
/** An owned item or an unlocked ability of the hero, with the tier its values resolve at (items: 0). */
type CondOwner = { kind: 'item' | 'ability'; key: string; name: string; at: ValueOwner };

export interface OptimiseOptions {
  onProgress?(evaluated: number, best: Scored, phase: 1 | 2): void;
  /** Checked between phase-2 nodes (and before each phase): an aborted run returns its best so far, not proven. */
  signal?: AbortSignal;
  /**
   * A best-so-far from an earlier call ("Keep proving"): phase 1 is skipped and phase 2 starts from it. `timeLimitMs` is then
   * the budget of this whole call.
   */
  incumbent?: Scored;
}

const DEFAULT_LIMIT_MS = 10_000;
/** Phase 1's share of the budget: it normally finishes far sooner (spec 2: the first good result within about 1 s). */
const PHASE1_SHARE = 0.4;
const OUT_ALTERNATIVES = 5;
/** A condition is "relied on" when flipping it moves the best build's value by at least this fraction. */
const RELIED_REL = 0.005;
/** Kept back from phase 2's deadline for its open-node bounds and the result's condition lines. */
const RESERVE_MS = 250;
/** The share of the time left that the no-green EHP figure (a greedy phase 1) may use. */
const NO_GREEN_SHARE = 0.1;
/** M43 tie-break on the final results: at most this many ms in all (inside RESERVE_MS), and this many tier sets per build. */
const TIE_MS = 120;
const TIE_MAX_SETS = 1024;

/**
 * Spec 4 and 5.4: phase 1 (or the given incumbent), then phase 2 within the time limit. `gapPct` = (bound − best) / best × 100,
 * rounded up to 0.1, null when proven. Infeasible constraints come back as `{ status: 'infeasible', reason }`.
 */
export function optimise(source: Dataset, request: OptimiseRequest, opts: OptimiseOptions = {}): OptimiseResult {
  const t0 = performance.now();
  // always-on only: everything below (incumbent re-score, both phases, the bound) reads this one view, so a proof covers it
  const { dataset, req } = scoringView(source, request);
  const limit = req.timeLimitMs ?? DEFAULT_LIMIT_MS;
  const left = (): number => Math.max(0, limit - (performance.now() - t0));
  const problem = buildProblem(dataset, req);
  if ('status' in problem) return problem;

  let incumbent: Scored;
  let top: Scored[] = [];
  let evaluated = 0;
  // Gate finding I2: a given incumbent is re-scored under this request (its stored value and EHP may come from other settings)
  const given = opts.incumbent !== undefined && isSearchFeasible(problem, opts.incumbent.items) ? exactScore(dataset, problem, opts.incumbent.items) : null;
  if (given !== null && isSearchFeasible(problem, given.items, given.ehp)) {
    incumbent = given;
    evaluated += problem.tierSets.length;
  } else {
    const aborted = opts.signal?.aborted === true;
    const p1 = phase1(dataset, problem, {
      deadlineMs: aborted ? 0 : left() * PHASE1_SHARE,
      ...(aborted ? { greedyOnly: true } : {}),
      onProgress: (n, b) => opts.onProgress?.(n, b, 1),
    });
    if ('status' in p1) return p1;
    incumbent = p1.best;
    top = p1.top;
    evaluated += p1.evaluated;
  }

  const ehpNoGreen = noGreenEhp(dataset, req, Math.max(50, left() * NO_GREEN_SHARE));
  const prep = prepareBound(dataset, problem);
  const p2 = phase2(dataset, problem, incumbent, {
    // phase 2 may spend REFINE_MS after its deadline bounding open nodes; the reserve keeps the whole call inside the limit
    deadlineMs: opts.signal?.aborted === true ? 0 : Math.max(0, left() - RESERVE_MS),
    prep,
    ...(opts.signal ? { signal: opts.signal } : {}),
    onProgress: (n, b) => opts.onProgress?.(evaluated + n, b, 2),
  });
  evaluated += p2.evaluated;
  // M43: the fight measure's result carries the build's total and class totals (the score is one of them)
  const tieDeadline = performance.now() + Math.min(TIE_MS, Math.max(0, left()));
  const withFight = (s: Scored): Scored => {
    if (req.measure.kind !== 'fight') return s;
    const t = tieBreakTiers(dataset, problem, s, tieDeadline);
    const f = fightDamage(dataset, toInput(problem, t.items, t.abilities), req.measure.windowSeconds ?? 10, req.measure.damage);
    return { ...t, fight: { total: f.total, gun: f.gun, spirit: f.spirit, abilities: f.abilities } };
  };
  const best = withFight(p2.best);

  const seen = new Set<string>([key(best.items)]);
  const alternatives: Scored[] = [];
  for (const s of [...p2.top, ...top].sort((a, b) => b.value - a.value)) {
    const k = key(s.items);
    if (seen.has(k)) continue;
    seen.add(k);
    alternatives.push(withFight(s));
    if (alternatives.length >= OUT_ALTERNATIVES) break;
  }

  const gapPct = p2.proven ? null : gap(p2.bound, best.value);
  return {
    status: p2.proven ? 'done' : 'partial',
    best,
    alternatives,
    proven: p2.proven,
    gapPct,
    evaluated,
    elapsedMs: performance.now() - t0,
    noGreenEhp: ehpNoGreen,
    // with every condition off there is no condition setting the result rests on (the card says so instead)
    conditionsRelied: req.alwaysOnOnly ? [] : conditionsRelied(dataset, problem, best),
  };
}

const key = (items: string[]): string => [...items].sort().join(',');

/**
 * M43: with a build type (gun or spirit) the other class scores 0, so tier sets the score can't tell apart are common (with Gun
 * every ability tier ties). For a final result only: among the valid tier sets whose score equals the build's (within 1e-9
 * relative) and that keep the build feasible (minEhp), take the one with the most total fight damage, then `preferTiers`.
 * The scored `value` is kept as it is. Past `deadline` or TIE_MAX_SETS the build's own tiers stay.
 */
export function tieBreakTiers(dataset: Dataset, problem: Problem, s: Scored, deadline: number): Scored {
  const spec = problem.req.measure;
  if (spec.kind !== 'fight' || (spec.damage !== 'gun' && spec.damage !== 'spirit')) return s;
  const sets = problem.tierSets;
  if (sets.length > TIE_MAX_SETS) return s;
  const damage = spec.damage;
  const w = spec.windowSeconds ?? 10;
  const tol = 1e-9 * Math.max(1, Math.abs(s.value));
  const tied: Array<{ abilities: Scored['abilities']; total: number }> = [];
  for (const abilities of sets) {
    if (performance.now() > deadline) return s;
    const f = fightDamage(dataset, toInput(problem, s.items, abilities), w, damage);
    if (Math.abs(f[damage] - s.value) <= tol) tied.push({ abilities, total: f.total });
  }
  tied.sort((a, b) => b.total - a.total || preferTiers(problem.tierCosts, a.abilities, b.abilities));
  for (const c of tied) {
    if (c.abilities.every((x, i) => x === s.abilities[i])) return s;
    const ehp = effectiveHp(dataset, toInput(problem, s.items, c.abilities), problem.req.bulletShare).ehp;
    if (isSearchFeasible(problem, s.items, ehp)) return { ...s, abilities: c.abilities, ehp };
  }
  return s;
}

/** (bound − best) / best × 100, rounded up to 0.1; Infinity when there is no finite bound. */
export function gap(bound: number, best: number): number {
  if (!Number.isFinite(bound)) return Infinity;
  if (best <= 0) return bound <= best ? 0 : Infinity;
  const g = ((bound - best) / best) * 100;
  return Math.max(0, Math.ceil(g * 10 - 1e-9) / 10);
}

/** Spec 2 / 6.4: the EHP of the best build with no green minimum at the same souls (a fast, greedy phase 1). */
function noGreenEhp(dataset: Dataset, req: OptimiseRequest, deadlineMs: number): number {
  const p = buildProblem(dataset, { ...req, minGreen: 0, minEhp: undefined });
  if ('status' in p) return 0;
  const r = phase1(dataset, p, { greedyOnly: true, deadlineMs }); // UI review E1: bounded like every other step
  return 'status' in r ? 0 : r.best.ehp;
}

/**
 * Spec 6.2: the conditions and context states the best build's value rests on. Each condition an owned item or an unlocked
 * ability of the hero reads (and the global ones) is flipped in turn; a state whose flip lowers the value by at least 0.5% is listed with the setting behind it,
 * prefixed with the owning item's or ability's name. Thresholds and stack maxima resolve like the engine's (conditionThreshold:
 * the owner's tier, zero spirit power). A one-stack condition reads on/off; under the fight measure a stored ramp the
 * build's conditions don't set reads "ramps up over the fight" (M38), not its default stack count.
 */
export function conditionsRelied(dataset: Dataset, problem: Problem, best: Scored): string[] {
  const req = problem.req;
  const s = req.settings;
  const input = toInput(problem, best.items, best.abilities);
  const base = measure(dataset, input, req.measure);
  const owned = best.items.map((k) => dataset.items.find((i) => i.key === k)).filter((i): i is Item => i !== undefined);
  // the hero's abilities unlocked in the result, each at its tier (Stage 2: ability context and toggle conditions move results)
  const heroAbilities: Array<{ ab: Ability; tier: number }> = [];
  for (const ab of dataset.abilities) {
    const st = ab.heroKey === req.heroKey ? best.abilities[ab.slot - 1] : undefined;
    if (st !== undefined && st !== 'locked') heroAbilities.push({ ab, tier: st });
  }
  const itemOwner = (i: Item): CondOwner => ({ kind: 'item', key: i.key, name: i.name, at: { key: i.key, props: i.props, upgrades: [], state: 0 } });
  const abilityOwner = ({ ab, tier }: { ab: Ability; tier: number }): CondOwner => ({ kind: 'ability', key: ab.key, name: ab.name, at: { key: ab.key, props: ab.props, upgrades: ab.upgrades, state: tier } });
  const defs: Array<{ def: ConditionDef; owner: CondOwner | null }> = [
    ...dataset.globalConditions.map((def) => ({ def, owner: null })),
    ...owned.flatMap((o) => o.conditions.map((def) => ({ def, owner: itemOwner(o) }))),
    ...heroAbilities.flatMap((a) => a.ab.conditions.map((def) => ({ def, owner: abilityOwner(a) }))),
  ];
  const out: string[] = [];
  // relied on = the current state is favourable: flipping it would lower the value (a state whose flip would raise it is not
  // something the result rests on)
  const moved = (v: number): boolean => base - v >= RELIED_REL * Math.max(1e-9, Math.abs(base));
  for (const { def, owner } of defs) {
    if (def.kind === 'ability_slot') continue;
    const who = owner ? `${owner.name}: ` : '';
    if (def.kind === 'context') {
      const t = conditionThreshold(def.threshold, owner?.at ?? null, problem.boons);
      const x = def.source === 'distance' ? s.combat.distanceMeters : s.target.currentHealthPct;
      const on = def.op === 'lt' ? x < t : def.op === 'lte' ? x <= t : def.op === 'gt' ? x > t : x >= t;
      // flip it by replacing the definition with a toggle in the opposite state (the settings themselves stay unchanged)
      const flipped: ConditionDef = { kind: 'toggle', id: def.id, label: def.label, default: !on };
      const swap = <T extends { key: string; conditions: ConditionDef[] }>(x: T): T => (x.key === owner?.key ? { ...x, conditions: x.conditions.map((c) => (c.id === def.id ? flipped : c)) } : x);
      const ds = !owner ? dataset : owner.kind === 'item' ? { ...dataset, items: dataset.items.map(swap) } : { ...dataset, abilities: dataset.abilities.map(swap) };
      if (!moved(measure(ds, input, req.measure))) continue;
      const near = def.op === 'lt' || def.op === 'lte';
      const r = Math.round(t * 100) / 100;
      if (def.source === 'distance') out.push(`${who}assumes target ${on ? '' : 'not '}${near ? 'within' : 'beyond'} ${r} m (your distance setting: ${x} m)`);
      else out.push(`${who}assumes target health ${on ? '' : 'not '}${near ? 'below' : 'above'} ${r}% (your setting: ${x}%)`);
      continue;
    }
    const raw = s.conditions[def.id];
    const n = raw === undefined ? (def.kind === 'toggle' ? (def.default ? 1 : 0) : def.default) : typeof raw === 'boolean' ? (raw ? 1 : 0) : raw;
    const flip = n > 0 ? 0 : def.kind === 'toggle' ? 1 : def.kind === 'stacks' && 'const' in def.max ? def.max.const : 1;
    const v = measure(dataset, { ...input, conditions: { ...input.conditions, [def.id]: def.kind === 'toggle' ? flip > 0 : flip } }, req.measure);
    if (!moved(v)) continue;
    if (def.kind === 'stacks' && def.ramp !== undefined && raw === undefined && req.measure.kind === 'fight') {
      // M38: the fight follows the stored ramp from zero stacks, not the default count (so not "full stacks" either)
      out.push(`${who}assumes ${bareLabel(def.label)}: ramps up over the fight`);
      continue;
    }
    const max = def.kind !== 'stacks' ? NaN : conditionThreshold(def.max, owner?.at ?? null, problem.boons);
    if (def.kind === 'stacks' && n > 0 && max !== 1) out.push(`${who}assumes ${def.label}: ${n} stack${n === 1 ? '' : 's'}`);
    else out.push(`${who}assumes ${def.label}: ${n > 0 ? 'on' : 'off'}`);
  }
  // M42: a zone effect (ground area) in the build rests on the time-in-ground-effects setting
  if ([...owned, ...heroAbilities.map((a) => a.ab)].some(hasZone)) {
    out.push(`assumes ${Math.round(s.combat.groundStaySeconds * 100) / 100} s in ground effects`);
  }
  return out;
}

/** True when an item or ability has a `zone` damage profile or a `zone` condition (M42). */
export function hasZone(x: { damage: ReadonlyArray<object>; conditions: ReadonlyArray<object> }): boolean {
  const z = (o: object): boolean => (o as { zone?: unknown }).zone === true;
  return x.damage.some(z) || x.conditions.some(z);
}

/** "Ramp (assumes full stacks)" → "Ramp": a ramp line says how the stacks build, so the label's own assumption goes. */
const bareLabel = (label: string): string => label.replace(/\s*\(assumes [^)]*\)\s*$/, '');
