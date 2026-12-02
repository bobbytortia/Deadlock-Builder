import type { BuildInputDraft, Dataset, DamageSourceResult, FightResult } from '@dbm/schema';
import { computeCore } from './compute.ts';
import type { CoreResult, FightMeta } from './compute.ts';

/**
 * M38: the average of a stacks ramp over a fight of `seconds`, starting from zero stacks at t = 0.
 * The stacks rise linearly to `cap`: at `perSecond` per second, or `cap / secondsToMax`. The average is the mean of the
 * stack count over [0, seconds].
 */
export function averageRampStacks(seconds: number, cap: number, rate: { perSecond?: number; secondsToMax?: number }): number {
  if (!(seconds > 0) || !(cap > 0)) return 0;
  const perSecond = rate.perSecond ?? (rate.secondsToMax !== undefined && rate.secondsToMax > 0 ? cap / rate.secondsToMax : Infinity);
  if (perSecond === Infinity) return cap;
  if (!(perSecond > 0)) return 0;
  const tMax = cap / perSecond; // seconds to reach the cap
  if (seconds <= tMax) return (perSecond * seconds) / 2;
  return cap - (cap * tMax) / (2 * seconds); // ∫ = cap·tMax/2 + cap·(T − tMax)
}

/** M38: times 0, c, 2c, … while t < T (one cast at t = 0 when there is no cooldown). */
function castTimes(cooldown: number | null, seconds: number): number[] {
  if (!(seconds > 0)) return [];
  if (cooldown === null || !(cooldown > 0) || !Number.isFinite(cooldown)) return [0];
  const n = Math.min(10000, Math.ceil(seconds / cooldown - 1e-9));
  return Array.from({ length: n }, (_, i) => i * cooldown);
}

/** M38: seconds of firing in the first `seconds`: a full first magazine, a reload, then cycles of (cycle clip, reload). */
function fireSeconds(w: NonNullable<FightMeta['weapon']>, seconds: number): number {
  if (!(seconds > 0)) return 0;
  let fire = Math.min(w.firstFireSeconds, seconds);
  const t0 = w.firstFireSeconds + w.firstReloadSeconds;
  if (t0 >= seconds) return fire;
  const left = seconds - t0;
  const cycle = w.cycleFireSeconds + w.reloadSeconds;
  if (cycle <= 1e-9) return fire + (w.cycleFireSeconds > 0 ? left : 0);
  const n = Math.floor(left / cycle);
  fire += n * w.cycleFireSeconds + Math.min(left - n * cycle, w.cycleFireSeconds);
  return fire;
}

/** Fires of a proc in [0, T): at each qualifying cast time, at least `period` apart (Infinity = the first only). */
function procFires(times: number[], period: number | null): number {
  const sorted = [...times].sort((a, b) => a - b);
  if (period === null) return sorted.length;
  let last = -Infinity;
  let n = 0;
  for (const t of sorted) {
    if (t - last >= period - 1e-9) {
      n++;
      last = t;
    }
  }
  return n;
}

/**
 * M38: damage over a fight window, from one computeBuild report.
 * ASSUMPTION(A121): ideal rotation. The weapon fires from t = 0 (full magazine, reload between), every ability and item active is cast at t = 0
 * and again each cooldown while t < T, with no cast time, travel time or downtime; overlapping casts of a DoT stack.
 */
function fromReport(core: CoreResult, seconds: number): FightResult {
  const { report, meta } = core;
  const bySource: Record<string, number> = {};
  const fire = meta.weapon ? fireSeconds(meta.weapon, seconds) : 0;

  // cast times per ability: its first row with a cooldown sets the rhythm
  const abilityCooldown = new Map<string, number | null>();
  for (const s of report.sources) {
    if (s.origin.kind !== 'ability') continue;
    if (!abilityCooldown.has(s.origin.key) || abilityCooldown.get(s.origin.key) === null) abilityCooldown.set(s.origin.key, s.cooldownSeconds);
  }
  const timesOf = (key: string): number[] => castTimes(abilityCooldown.get(key) ?? null, seconds);

  const castDamage = (s: DamageSourceResult): number => {
    // M30: a passive pulse with no end deals its per-second figure for the whole window
    if (s.profileKind === 'pulse' && s.durationSeconds === null && s.cooldownSeconds === null && s.perSecond !== null) return s.perSecond * seconds;
    const perUse = s.perUse ?? 0;
    if (perUse <= 0) return 0;
    let total = 0;
    for (const t of castTimes(s.cooldownSeconds, seconds)) {
      // the part of the effect that falls inside the window: ticks landing before T
      const frac = s.durationSeconds !== null && s.durationSeconds > 0 ? Math.min(1, (seconds - t) / s.durationSeconds) : 1;
      total += perUse * frac;
    }
    return total;
  };

  for (const s of report.sources) {
    if (s.origin.kind === 'melee_light' || s.origin.kind === 'melee_heavy' || s.origin.kind === 'alt_fire') continue; // excluded
    if (s.origin.kind === 'weapon') {
      bySource[s.id] = (s.perSecond ?? 0) * fire;
      continue;
    }
    const role = meta.roles.get(s.id);
    if (role === undefined) {
      bySource[s.id] = castDamage(s);
    } else if (role.kind === 'rate') {
      let d = (s.perSecond ?? 0) * fire;
      if (role.magazineLimited) {
        // M35: one magazine per use; uses come every perUse / sustained seconds
        const perUse = s.perUse ?? 0;
        const period = s.sustainedPerSecond !== null && s.sustainedPerSecond > 0 && perUse > 0 ? perUse / s.sustainedPerSecond : null;
        d = Math.min(d, perUse * castTimes(period, seconds).length);
      }
      bySource[s.id] = d;
    } else if (role.kind === 'proc') {
      const times = role.mode === 'cast' ? role.keys.flatMap(timesOf) : longestCooldownTimes(role.keys, abilityCooldown, timesOf);
      const fires = procFires(times, role.period);
      bySource[s.id] = fires * role.perFire;
      for (const n of role.nested) bySource[n.id] = fires * n.perFire;
    }
    // role skip: nothing (its damage is inside its parent)
  }
  let total = 0;
  for (const v of Object.values(bySource)) total += v;
  return { total, bySource };
}

/** A combo repeats when its slowest ability is back: the cast times of the key with the longest cooldown. */
function longestCooldownTimes(keys: string[], cd: Map<string, number | null>, timesOf: (k: string) => number[]): number[] {
  let best: string | null = null;
  let bestCd = -1;
  for (const k of keys) {
    const c = cd.get(k) ?? 0;
    if (best === null || (c ?? 0) > bestCd) {
      best = k;
      bestCd = c ?? 0;
    }
  }
  return best === null ? [] : timesOf(best);
}

/** M38: the fight total plus the evaluation it was read from (ramp stacks averaged over the window). */
export function fightWithCore(dataset: Dataset, input: BuildInputDraft, windowSeconds: number): { fight: FightResult; core: CoreResult } {
  if (!Number.isFinite(windowSeconds)) throw new RangeError('windowSeconds must be a finite number');
  const seconds = Math.max(0, windowSeconds);
  let core = computeCore(dataset, input, {});
  // M38: a stored ramp replaces the default stack count with its average over the window (a build's own value still wins)
  const ramps = core.meta.ramps.filter((r) => !r.explicit);
  if (ramps.length > 0) {
    const stackOverrides = new Map(ramps.map((r) => [r.id, averageRampStacks(seconds, r.cap, r)] as const));
    core = computeCore(dataset, input, { stackOverrides });
  }
  return { fight: fromReport(core, seconds), core };
}

export function fightDamage(dataset: Dataset, input: BuildInputDraft, windowSeconds: number): FightResult {
  return fightWithCore(dataset, input, windowSeconds).fight;
}
