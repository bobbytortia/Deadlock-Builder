import type { BuildInputDraft, BuildType, Dataset, DamageProfile, DamageSourceResult, FightResult } from '@dbm/schema';
import { computeCore } from './compute.ts';
import { wholeCharges } from './compute.ts';
import type { Charges, CoreOpts, CoreResult, FightMeta, FightRole } from './compute.ts';
import { deliveryOf } from './delivery.ts';
import type { Delivery } from './delivery.ts';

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

/**
 * M38: times 0, c, 2c, … while t < T (one cast at t = 0 when there is no cooldown).
 * M53: with N ≥ 2 whole charges: N charges at t = 0; a cast whenever a charge is held and at least the gap has passed since the
 * last cast; while fewer than N are held one recharge timer of one cooldown runs, restoring one charge at a time. With N ≤ 1
 * (or no charges) exactly M38's times. The k-th cast time is a max-plus expression in the cooldown, the gap and the earlier
 * times, so it never comes later with more charges, a shorter cooldown or a shorter gap (the bound relies on this, M40.7).
 */
export function castTimes(cooldown: number | null, seconds: number, charges: Charges | null = null): number[] {
  if (!(seconds > 0)) return [];
  if (cooldown === null || !(cooldown > 0) || !Number.isFinite(cooldown)) return [0];
  const n = wholeCharges(charges?.count);
  if (charges === null || n <= 1) {
    const count = Math.min(10000, Math.ceil(seconds / cooldown - 1e-9));
    return Array.from({ length: count }, (_, i) => i * cooldown);
  }
  const gap = Math.max(0, charges.gapSeconds);
  const end = seconds - 1e-9 * cooldown; // as M38: a cast at T (within rounding) is outside the window
  const out: number[] = [];
  let held = n;
  let recharge = Infinity; // when the running recharge ends (Infinity: none runs, all charges held)
  let last = -Infinity;
  while (out.length < 10000) {
    let t = Math.max(0, last + gap);
    // charges restored by t (one at a time; the next recharge starts as one ends while still below N)
    while (recharge <= t) {
      held++;
      recharge = held < n ? recharge + cooldown : Infinity;
    }
    if (held < 1) {
      t = recharge; // wait for the next charge
      held++;
      recharge = held < n ? recharge + cooldown : Infinity;
    }
    if (!(t < end)) break;
    out.push(t);
    held--;
    if (recharge === Infinity) recharge = t + cooldown; // below N: the recharge timer starts
    last = t;
  }
  return out;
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

/** Fires of a proc in [0, T): at each qualifying cast time, at least `period` apart (Infinity = the first only). Their times. */
function procFires(times: number[], period: number | null): number[] {
  const sorted = [...times].sort((a, b) => a - b);
  if (period === null) return sorted;
  let last = -Infinity;
  const out: number[] = [];
  for (const t of sorted) {
    if (t - last >= period - 1e-9) {
      out.push(t);
      last = t;
    }
  }
  return out;
}

/** M42: half-open time intervals [a, b) inside the window, sorted and disjoint. `null` = the whole window. */
type Mask = ReadonlyArray<readonly [number, number]> | null;
/** M57: the merged windows of each timed condition in [0, T), by condition id. */
type TimedWindows = ReadonlyMap<string, ReadonlyArray<readonly [number, number]>>;

/** The part of two sorted, disjoint interval lists that lies in both. */
function intersect(a: ReadonlyArray<readonly [number, number]>, b: ReadonlyArray<readonly [number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const [a0, a1] of a) for (const [b0, b1] of b) {
    const lo = Math.max(a0, b0);
    const hi = Math.min(a1, b1);
    if (hi > lo) out.push([lo, hi]);
  }
  return out;
}

/** Sorts and merges intervals (overlapping or touching ones become one); empty ones are dropped. */
function mergeIntervals(xs: ReadonlyArray<readonly [number, number]>): Array<[number, number]> {
  const sorted = xs.filter(([a, b]) => b > a).map(([a, b]) => [a, b] as [number, number]).sort((x, y) => x[0] - y[0]);
  const out: Array<[number, number]> = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
/** Length of [a, b) inside the mask. */
function lengthIn(a: number, b: number, mask: NonNullable<Mask>): number {
  let n = 0;
  for (const [lo, hi] of mask) n += Math.max(0, Math.min(b, hi) - Math.max(a, lo));
  return n;
}
const inMask = (t: number, mask: NonNullable<Mask>): boolean => mask.some(([lo, hi]) => t >= lo && t < hi);

/**
 * M49: seconds of firing in [0, t) with the weapon locked during `locks` (sorted, disjoint): the firing timeline pauses during a
 * lock (neither fire nor reload advances), so it is the plain timeline read at the unlocked time before t. No locks: M38's.
 */
type FireAt = (t: number) => number;
function firingClock(w: NonNullable<FightMeta['weapon']>, locks: Mask): FireAt {
  if (locks === null || locks.length === 0) return (t) => fireSeconds(w, t);
  return (t) => fireSeconds(w, t - lengthIn(0, t, locks));
}

/**
 * M59: the trigger times of a build-up with a per-target cooldown in [0, T), on the firing clock `fireAt`.
 * The meter fills with the weapon's hits, so it needs F = shots ÷ hps seconds of firing after the previous trigger (the first: after
 * the start); the cooldown (and, A24, the triggered effect's duration) is wall time. The meter keeps filling while the status is on
 * cooldown, so the next trigger needs both: e = max(previous + spacing, the wall time the firing clock has run F more seconds).
 * A trigger takes a hit: if the weapon is not firing at e (a reload, a channel lock: the clock is paused) it comes when firing
 * resumes. Triggers at or after T do not count (as a cast at T does not, M38).
 */
function triggerTimes(role: Extract<FightRole, { kind: 'trigger' }>, seconds: number, fireAt: FireAt): number[] {
  if (!(seconds > 0) || !(role.hps > 0) || !(role.cooldown > 0)) return [];
  const fill = role.shots / role.hps;
  const spacing = Math.max(role.cooldown, role.duration !== null && role.duration > 0 ? role.duration : 0);
  const end = seconds - 1e-9 * spacing;
  const TOL = 1e-12;
  /** The smallest t in [0, T] where the firing clock has reached x (null: not by T). */
  const reach = (x: number): number | null => {
    if (!(fireAt(seconds) >= x - TOL)) return null;
    let lo = 0;
    let hi = seconds;
    for (let i = 0; i < 100; i++) {
      const mid = (lo + hi) / 2;
      if (fireAt(mid) >= x - TOL) hi = mid;
      else lo = mid;
    }
    return hi;
  };
  /** The first instant in [e, T] at which the weapon is firing (the clock moves past its value at e); null: none before T. */
  const resume = (e: number): number | null => {
    const x = fireAt(e);
    if (!(fireAt(seconds) > x + TOL)) return null;
    let lo = e;
    let hi = seconds;
    for (let i = 0; i < 100; i++) {
      const mid = (lo + hi) / 2;
      if (fireAt(mid) > x + TOL) hi = mid;
      else lo = mid;
    }
    return hi;
  };
  const out: number[] = [];
  let t = reach(fill);
  while (t !== null && t < end && out.length < 10000) {
    out.push(t);
    const full = reach(fireAt(t) + fill);
    if (full === null) break;
    t = resume(Math.max(t + spacing, full));
  }
  return out;
}

/** M43: each counted source id's class; `ability` is a spirit row from the hero's own ability. */
type RowClass = Delivery | 'ability';
type Classes = Map<string, RowClass>;
/** A row's own data profile, by source id (`<owner_key>.<profile_id>`; M58: an ability's too); null when it has none (an extra cast). */
type ProfileOf = (s: DamageSourceResult) => DamageProfile | null;

/**
 * Item index by key, per items array. Checked on every lookup (the array's length and the item at the stored index), so an item
 * pushed, removed or replaced later rebuilds it; the profile is read from the item itself, so a changed `damage` is seen too.
 */
const ownerIndex = new WeakMap<ReadonlyArray<{ key: string }>, { length: number; at: Map<string, number> }>();
function ownerFinder<T extends { key: string }>(list: ReadonlyArray<T>): (key: string) => T | undefined {
  const build = () => {
    const idx = { length: list.length, at: new Map(list.map((it, i) => [it.key, i] as const)) };
    ownerIndex.set(list, idx);
    return idx;
  };
  return (key) => {
    let idx = ownerIndex.get(list);
    if (idx === undefined || idx.length !== list.length) idx = build();
    let i = idx.at.get(key);
    if (i === undefined || list[i]?.key !== key) i = build().at.get(key);
    return i === undefined ? undefined : list[i];
  };
}
function itemProfiles(dataset: Dataset): ProfileOf {
  const findItem = ownerFinder(dataset.items);
  const findAbility = ownerFinder(dataset.abilities);
  return (s) => {
    const o = s.origin.kind === 'item' ? findItem(s.origin.key) : s.origin.kind === 'ability' ? findAbility(s.origin.key) : undefined;
    return ((o?.damage ?? []) as DamageProfile[]).find((p) => `${o!.key}.${p.id}` === s.id) ?? null;
  };
}

/** M43: the class totals of a fight's `bySource`. */
function classTotals(bySource: Record<string, number>, classes: Classes): { gun: number; spirit: number; abilities: number } {
  let gun = 0;
  let spirit = 0;
  let abilities = 0;
  for (const [id, v] of Object.entries(bySource)) {
    const c = classes.get(id);
    if (c === 'gun') gun += v;
    else if (c === 'spirit') spirit += v;
    else if (c === 'ability') {
      spirit += v;
      abilities += v;
    }
  }
  return { gun, spirit, abilities };
}

/**
 * M38: damage over a fight window, from one computeBuild report.
 * ASSUMPTION(A121): ideal rotation. The weapon fires from t = 0 (full magazine, reload between), every ability and item active is cast at t = 0
 * and again each cooldown while t < T, with no cast time, travel time or downtime; overlapping casts of a DoT stack. The weapon
 * does not fire while a channel row runs (M49, A157).
 */
/**
 * M42: with a `mask`, only the part of the fight inside the mask counts (the times when a set of zone conditions is on): firing
 * seconds inside it, cast damage spread over its duration inside it, proc fires inside it. `timeline` is the weapon's firing
 * timeline (the build with its conditions as set), shared by every part.
 * M49: with `locks` (the seconds a channel runs, A157) the firing timeline pauses during each lock, so the weapon row and every
 * bullet-triggered rate row count only firing outside them; casts and ability-triggered procs are unchanged.
 */
function fromReport(core: CoreResult, seconds: number, profileOf: ProfileOf, classes: Classes, mask: Mask = null, timeline: FightMeta['weapon'] = core.meta.weapon, locks: Mask = null, notCast: ReadonlySet<string> | null = null, windows: TimedWindows | null = null): Record<string, number> {
  const { report, meta } = core;
  const bySource: Record<string, number> = {};
  // M43 (A135): the delivery class of each row the fight counts; a nested row follows its parent proc
  const classify = (s: DamageSourceResult): void => {
    if (s.origin.kind === 'ability') {
      // M58: an ability's bullet-triggered row is the gun's (an item's bullet proc is); its other rows are the ability class
      classes.set(s.id, deliveryOf('ability', profileOf(s)) === 'gun' ? 'gun' : 'ability');
      return;
    }
    const d = deliveryOf(s.origin.kind, s.origin.kind === 'item' ? profileOf(s) : null);
    if (d !== null) classes.set(s.id, d);
  };
  // M49: the firing timeline with the weapon locked while a channel runs (no locks: M38's timeline)
  const fireAt: FireAt | null = timeline ? firingClock(timeline, locks) : null;
  const fire = fireAt ? fireAt(seconds) : 0;
  // M42: firing seconds inside the mask, and their share of all firing seconds
  let fireShare = 1;
  let fireMasked = fire;
  if (mask !== null) {
    fireMasked = fireAt ? mask.reduce((n, [a, b]) => n + fireAt(b) - fireAt(a), 0) : 0;
    fireShare = fire > 0 ? fireMasked / fire : 0;
  }
  const stay = meta.groundStaySeconds;

  // cast times per ability: its first row with a cooldown sets the rhythm
  const abilityCooldown = new Map<string, number | null>();
  for (const s of report.sources) {
    if (s.origin.kind !== 'ability') continue;
    if (!abilityCooldown.has(s.origin.key) || abilityCooldown.get(s.origin.key) === null) abilityCooldown.set(s.origin.key, s.cooldownSeconds);
  }
  // M49: a channel ability that is not cast has no cast times (it fires no ability-triggered proc)
  // M53: an ability's charges set its cast times (every row, proc, lock and zone of it reads the same times)
  const chargesOf = (s: DamageSourceResult): Charges | null => (s.origin.kind === 'ability' ? meta.charges.get(s.origin.key) ?? null : null);
  const timesOf = (key: string): number[] => (notCast?.has(key) ? [] : castTimes(abilityCooldown.get(key) ?? null, seconds, meta.charges.get(key) ?? null));
  // M34 / M53: a once-per-combo proc repeats with the combo, once per cooldown of its slowest ability (M38's uncharged rhythm
  // 0, c, 2c, …), whatever the charge count: a charged cast is not a new full combo
  const comboTimesOf = (key: string): number[] => (notCast?.has(key) ? [] : castTimes(abilityCooldown.get(key) ?? null, seconds, null));

  // M49: an extra cast (M31) never repeats a channel: the shares of abilities with a channel row count 0, cast or not
  const channelKeys = meta.channels.size === 0 ? null : new Set(channelAbilities(core));
  const extraPerUse = (s: DamageSourceResult): number => {
    const shares = channelKeys === null ? undefined : meta.extraCastShares.get(s.id);
    if (shares === undefined || ![...shares.keys()].some((k) => channelKeys!.has(k))) return s.perUse ?? 0;
    let n = 0;
    for (const [k, v] of shares) if (!channelKeys!.has(k)) n += v;
    return n;
  };
  const castDamage = (s: DamageSourceResult): number => {
    // M30: a passive pulse with no end deals its per-second figure for the whole window
    if (s.profileKind === 'pulse' && s.durationSeconds === null && s.cooldownSeconds === null && s.perSecond !== null) {
      return s.perSecond * (mask === null ? seconds : lengthIn(0, seconds, mask));
    }
    const perUse = extraPerUse(s);
    if (perUse <= 0) return 0;
    // M42: a zone profile's damage per use falls in the first min(duration, stay) seconds (0: the contact tick only)
    const spread = s.durationSeconds !== null && meta.zoneRows.has(s.id) ? Math.min(s.durationSeconds, Math.max(0, stay)) : s.durationSeconds;
    let total = 0;
    for (const t of castTimes(s.cooldownSeconds, seconds, chargesOf(s))) {
      // the part of the effect that falls inside the window: ticks landing before T
      let frac: number;
      if (mask === null) frac = spread !== null && spread > 0 ? Math.min(1, (seconds - t) / spread) : 1;
      else frac = spread !== null && spread > 0 ? lengthIn(t, Math.min(seconds, t + spread), mask) / spread : inMask(t, mask) ? 1 : 0;
      total += perUse * frac;
    }
    return total;
  };

  for (const s of report.sources) {
    if (s.origin.kind === 'melee_light' || s.origin.kind === 'melee_heavy' || s.origin.kind === 'alt_fire') continue; // excluded
    if (notCast !== null && s.origin.kind === 'ability' && notCast.has(s.origin.key)) {
      // M49: a channel ability that is not cast: every row of it counts 0 (its other rows follow the channel)
      bySource[s.id] = 0;
      classify(s);
      continue;
    }
    if (s.origin.kind === 'weapon') {
      bySource[s.id] = (s.perSecond ?? 0) * fireMasked;
      classify(s);
      continue;
    }
    const role = meta.roles.get(s.id);
    if (role?.kind !== 'skip') classify(s); // a skipped row's damage is inside its parent
    if (role === undefined) {
      bySource[s.id] = castDamage(s);
    } else if (role.kind === 'rate') {
      // M57: a row gated by a timed condition counts only the firing seconds inside its windows (and outside a lock: the clock
      // already pauses there), and inside this piece's mask (M42); otherwise all firing seconds (× the mask's share)
      const cond = meta.timedRows.get(s.id);
      const own = cond === undefined || windows === null ? null : windows.get(cond) ?? [];
      const inWindows = own === null ? null : (mask === null ? own : intersect(own, mask)).reduce((n, [a, b]) => n + (fireAt ? fireAt(b) - fireAt(a) : 0), 0);
      let d = (s.perSecond ?? 0) * (inWindows ?? fire);
      if (role.magazineLimited) {
        // M35: one magazine per use; uses come every perUse / sustained seconds
        const perUse = s.perUse ?? 0;
        const period = s.sustainedPerSecond !== null && s.sustainedPerSecond > 0 && perUse > 0 ? perUse / s.sustainedPerSecond : null;
        d = Math.min(d, perUse * castTimes(period, seconds).length);
      }
      bySource[s.id] = mask === null || inWindows !== null ? d : d * fireShare; // M42: the share of firing seconds inside the mask
    } else if (role.kind === 'trigger') {
      // M59: discrete triggers on the firing clock, each dealing the triggered row's per-use damage (ticks past T cut as a cast's are)
      let d = 0;
      if (fireAt) {
        const dur = role.duration !== null && role.duration > 0 ? role.duration : null;
        for (const t of triggerTimes(role, seconds, fireAt)) {
          let frac: number;
          if (mask === null) frac = dur !== null ? Math.min(1, (seconds - t) / dur) : 1;
          else frac = dur !== null ? lengthIn(t, Math.min(seconds, t + dur), mask) / dur : inMask(t, mask) ? 1 : 0;
          d += role.perFire * frac;
        }
      }
      bySource[s.id] = d;
    } else if (role.kind === 'proc') {
      const times = role.mode === 'cast' ? role.keys.flatMap(timesOf) : longestCooldownTimes(role.keys, abilityCooldown, comboTimesOf);
      const at = procFires(times, role.period);
      const fires = mask === null ? at.length : at.filter((t) => inMask(t, mask)).length;
      bySource[s.id] = fires * role.perFire;
      const parent = classes.get(s.id);
      for (const n of role.nested) {
        bySource[n.id] = fires * n.perFire;
        if (parent !== undefined) classes.set(n.id, parent);
      }
    }
    // role skip: nothing (its damage is inside its parent)
  }
  return bySource;
}

/** The fight result of one `bySource`: today's total (summed in the same order) and the M43 class totals. */
function result(bySource: Record<string, number>, classes: Classes): FightResult {
  let total = 0;
  for (const v of Object.values(bySource)) total += v;
  return { total, bySource, ...classTotals(bySource, classes) };
}

/** A combo repeats when its slowest ability is back: the times (one per cooldown, M53) of the key with the longest cooldown. */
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

/**
 * M42: the seconds a zone condition is on in [0, T): each cast of its owner covers min(duration, stay) seconds from its cast
 * time (clipped to the window, overlaps merged). The owner's casts and duration are read from its zone row, else its first row
 * with a cooldown, else its first row; an owner with no row (or a global condition) is one cast at t = 0 that covers [0, stay).
 * ASSUMPTION(A134).
 */
function zoneCoverage(core: CoreResult, ownerKey: string | null, stay: number, seconds: number): Array<[number, number]> {
  const rows = ownerKey === null ? [] : core.report.sources.filter((s) => (s.origin.kind === 'ability' || s.origin.kind === 'item') && s.origin.key === ownerKey);
  const row = rows.find((s) => core.meta.zoneRows.has(s.id)) ?? rows.find((s) => s.cooldownSeconds !== null) ?? rows[0];
  const length = Math.min(row?.durationSeconds ?? Infinity, Math.max(0, stay));
  const charges = row && row.origin.kind === 'ability' ? core.meta.charges.get(row.origin.key) ?? null : null; // M53
  const times = row ? castTimes(row.cooldownSeconds, seconds, charges) : seconds > 0 ? [0] : [];
  return mergeIntervals(times.map((t) => [t, Math.min(seconds, t + length)] as const));
}

/**
 * M49: the seconds of [0, T) during which the hero cannot shoot: each cast of a channel row at t (M38's cast times, the row's
 * cooldown) locks [t, t + length), clipped to the window; overlapping locks merge. Null when the build has no channel row.
 * ASSUMPTION(A157).
 */
function channelLocks(core: CoreResult, seconds: number, notCast: ReadonlySet<string> | null = null): Mask {
  const channels = core.meta.channels;
  if (channels.size === 0 || !(seconds > 0)) return null;
  const xs: Array<[number, number]> = [];
  for (const s of core.report.sources) {
    const len = channels.get(s.id);
    if (len === undefined) continue;
    if (notCast !== null && s.origin.kind === 'ability' && notCast.has(s.origin.key)) continue;
    // M53: each cast of a charged channel locks the weapon
    const charges = s.origin.kind === 'ability' ? core.meta.charges.get(s.origin.key) ?? null : null;
    for (const t of castTimes(s.cooldownSeconds, seconds, charges)) xs.push([t, Math.min(seconds, t + len)]);
  }
  const merged = mergeIntervals(xs);
  return merged.length === 0 ? null : merged;
}

/** M38: the fight total plus the evaluation it was read from (ramp stacks averaged over the window). */
export function fightWithCore(dataset: Dataset, input: BuildInputDraft, windowSeconds: number, damage?: BuildType): { fight: FightResult; core: CoreResult } {
  if (!Number.isFinite(windowSeconds)) throw new RangeError('windowSeconds must be a finite number');
  const seconds = Math.max(0, windowSeconds);
  let core = computeCore(dataset, input, {});
  let opts: CoreOpts = {};
  // M38: a stored ramp replaces the default stack count with its average over the window (a build's own value still wins)
  const ramps = core.meta.ramps.filter((r) => !r.explicit);
  if (ramps.length > 0) {
    // M60: a per-hit ramp builds with the bullets that hit, so its average runs over the firing seconds of the window (the weapon's
    // magazine timeline with the channel locks of every channel ability cast, M49), not the wall seconds
    let firing: number | null = null;
    const firingSeconds = (): number => (firing ??= core.meta.weapon === null ? 0 : firingClock(core.meta.weapon, channelLocks(core, seconds, null))(seconds));
    opts = { stackOverrides: new Map(ramps.map((r) => [r.id, r.perFiringSecond !== undefined ? averageRampStacks(firingSeconds(), r.cap, { perSecond: r.perFiringSecond }) : averageRampStacks(seconds, r.cap, r)] as const)) };
    core = computeCore(dataset, input, opts);
  }
  // M57: timed conditions. Each covers the merged windows [cast, cast + lasts) of its ability's cast times (M38, charges included, M53)
  // in [0, T). Its modifiers count weighted by the covered share of the window (the whole fight is scored again with those shares);
  // the bullet-triggered rows it gates count the firing seconds inside the windows (`fromReport`).
  let windows: TimedWindows | null = null;
  if (core.meta.timed.length > 0) {
    const w = new Map<string, Array<[number, number]>>();
    const shares = new Map<string, number>();
    for (const t of core.meta.timed) {
      const merged = mergeIntervals(castTimes(t.cooldown, seconds, t.charges).map((c) => [c, Math.min(seconds, c + t.lasts)] as const));
      w.set(t.id, merged);
      shares.set(t.id, seconds > 0 ? merged.reduce((n, [a, b]) => n + (b - a), 0) / seconds : 0);
    }
    windows = w;
    opts = { ...opts, timedShares: shares };
    core = computeCore(dataset, input, opts);
  }
  const profileOf = itemProfiles(dataset);
  const zones = core.meta.zoneConds;
  // M42: the pieces of the window, each scored with its own report (no zones: one piece, the whole window)
  const parts: Array<{ core: CoreResult; mask: Mask }> = [];
  if (zones.length === 0 || !(seconds > 0)) parts.push({ core, mask: null });
  else {
    // M42: a zone condition that is on counts as on only while the target stands in the area. The window splits at every edge
    // of the covered seconds; each piece is scored with the build whose zone conditions outside their coverage are off.
    const stay = core.meta.groundStaySeconds;
    const covers = zones.map((z) => zoneCoverage(core, z.ownerKey, stay, seconds));
    const cuts = [...new Set([0, seconds, ...covers.flat(2)])].filter((t) => t >= 0 && t <= seconds).sort((a, b) => a - b);
    const masks = new Map<string, Array<[number, number]>>();
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i]!;
      const b = cuts[i + 1]!;
      if (!(b > a)) continue;
      const mid = (a + b) / 2;
      const off = zones.filter((_, k) => !covers[k]!.some(([lo, hi]) => mid >= lo && mid < hi)).map((z) => z.id);
      const key = off.join('\n');
      const m = masks.get(key) ?? [];
      m.push([a, b]);
      masks.set(key, m);
    }
    for (const [key, m] of masks) {
      let part = core;
      if (key !== '') {
        const conditions = { ...(input.conditions ?? {}) };
        for (const id of key.split('\n')) conditions[id] = false;
        part = computeCore(dataset, { ...input, conditions }, opts);
      }
      parts.push({ core: part, mask: mergeIntervals(m) });
    }
  }
  /** One fight for one set of channel abilities left uncast (M49): the same reports, other locks. */
  const score = (notCast: ReadonlySet<string> | null): FightResult => {
    const classes: Classes = new Map();
    const locks = channelLocks(core, seconds, notCast);
    if (parts.length === 1 && parts[0]!.mask === null) return result(fromReport(core, seconds, profileOf, classes, null, core.meta.weapon, locks, notCast, windows), classes);
    const bySource: Record<string, number> = {};
    for (const { core: part, mask } of parts) {
      const r = fromReport(part, seconds, profileOf, classes, mask, core.meta.weapon, locks, notCast, windows);
      for (const [id, v] of Object.entries(r)) bySource[id] = (bySource[id] ?? 0) + v;
    }
    return result(bySource, classes);
  };
  // M49: a channel ability is cast only when casting it raises the measured value (the build type's class, else the total).
  // Every subset of the build's channel abilities is scored; on a tie the subset that casts more wins, then the first found.
  const keys = channelAbilities(core);
  if (keys.length === 0 || !(seconds > 0)) return { fight: score(null), core };
  const value = (f: FightResult): number => (damage === 'gun' ? f.gun : damage === 'spirit' ? f.spirit : f.total);
  const n = keys.length;
  const subsets = Array.from({ length: 1 << n }, (_, m) => m).sort((a, b) => popcount(a) - popcount(b) || a - b); // fewest left out first
  let best: FightResult | null = null;
  let bestValue = -Infinity;
  for (const m of subsets) {
    const f = score(m === 0 ? null : new Set(keys.filter((_, i) => (m >> i) & 1)));
    const v = value(f);
    // on a tie (within a relative 1e-9) the subset found first, the one that casts more, stays
    if (best === null || v > bestValue + 1e-9 * Math.max(1, Math.abs(bestValue))) {
      best = f;
      bestValue = v;
    }
  }
  return { fight: best!, core };
}

const popcount = (m: number): number => {
  let c = 0;
  for (let x = m; x > 0; x >>= 1) c += x & 1;
  return c;
};

/** M49: the abilities that own a counted channel row, in report order. */
function channelAbilities(core: CoreResult): string[] {
  const out: string[] = [];
  for (const s of core.report.sources) {
    if (s.origin.kind === 'ability' && core.meta.channels.has(s.id) && !out.includes(s.origin.key)) out.push(s.origin.key);
  }
  return out;
}

/**
 * M38 fight damage. `damage` (M43 build type) only decides which channel abilities are cast (M49): those that raise that class's
 * value; absent or `any`, those that raise the total. The result's class totals are the chosen casts'.
 */
export function fightDamage(dataset: Dataset, input: BuildInputDraft, windowSeconds: number, damage?: BuildType): FightResult {
  return fightWithCore(dataset, input, windowSeconds, damage).fight;
}
