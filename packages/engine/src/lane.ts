import type {
  BuildInputDraft,
  Dataset,
  LaneHero,
  LaneSideDamage,
  LaneTradeInput,
  LaneTradeResult,
  StatKey,
  TargetInput,
  TargetMod,
} from '@dbm/schema';
import { computeCore } from './compute.ts';
import type { CoreResult } from './compute.ts';
import { ownTargetMods } from './debuffs.ts';
import { fightWithCore } from './fight.ts';

/**
 * M41: share of a window a debuff is up. Casts at t = 0, cd, 2·cd, … while t < T, each covering min(duration, T − t);
 * covered time ÷ T, capped at 1. A cooldown ≤ 0 means always up.
 */
export function debuffUptime(durationS: number, cooldownS: number, windowS: number): number {
  if (!(cooldownS > 0)) return 1;
  if (!(windowS > 0) || !(durationS > 0)) return 0;
  // M41: when duration ≥ cooldown the casts tile the window (Σ min(d, T − t) ≥ T), so the cap gives 1
  if (durationS >= cooldownS) return 1;
  // M41: casts at t < T (the same count as M38's cast times); with duration < cooldown only the last can be cut by T
  const n = Math.max(1, Math.ceil(windowS / cooldownS - 1e-9));
  const covered = (n - 1) * durationS + Math.min(durationS, windowS - (n - 1) * cooldownS);
  return Math.min(1, covered / windowS);
}

/** One hero evaluated once: its own stats as a target, its own target debuffs, its item timings. */
interface Prepared {
  lh: LaneHero;
  core: CoreResult;
  target: TargetInput;
  mods: TargetMod[];
}

/** Bounds of `TargetInput` (the zod schema rejects resist outside ±100). */
const clampResist = (x: number): number => Math.min(100, Math.max(-100, x));

/**
 * M41 item 2: a hero as a target: its resolved max health and bullet, spirit and melee resist (M8), crit reduction from its
 * hero data (M7, A12), at 100% current health (controller ruling R14, A132).
 */
function asTarget(hero: Dataset['heroes'][number], stats: CoreResult['report']['stats']): TargetInput {
  return {
    maxHealth: stats.maxHealth.value,
    currentHealthPct: 100,
    bulletResistPct: clampResist(stats.bullet_resist.value),
    spiritResistPct: clampResist(stats.spirit_resist.value),
    meleeResistPct: clampResist(stats.melee_resist.value),
    critReductionPct: clampResist(hero.base.critDamageReceivedPct),
  };
}

/**
 * M41 item 2: the build `input` as a lane victim (its own target debuffs left out), the target `laneTrade` uses for it.
 * The lane recommender's `youVsEnemy1` uses it for enemy 1.
 */
export function heroAsTarget(dataset: Dataset, input: BuildInputDraft): TargetInput {
  const hero = dataset.heroes.find((h) => h.key === input.heroKey);
  if (hero === undefined) throw new RangeError(`unknown hero "${input.heroKey}"`);
  return asTarget(hero, computeCore(dataset, { ...input, targetMods: [] }, {}).report.stats);
}

function prepare(dataset: Dataset, lh: LaneHero, role: string): Prepared {
  if (!Number.isFinite(lh.heavyMeleePer10s) || lh.heavyMeleePer10s < 0) throw new RangeError(`${role}: heavyMeleePer10s must be a finite number ≥ 0`);
  const core = computeCore(dataset, { ...lh.input, targetMods: [] }, {});
  if (core.report.warnings.some((w) => w.code === 'unknown_hero')) throw new RangeError(`${role}: unknown hero "${lh.input.heroKey}"`);
  const hero = dataset.heroes.find((h) => h.key === lh.input.heroKey)!;
  return { lh, core, target: asTarget(hero, core.report.stats), mods: ownTargetMods(core) };
}

/**
 * M41: a teammate's target debuffs that cross to `receiver`: everything but the `noCross` owners and, by
 * ASSUMPTION(A130) (ruling R4), the mods of an item the receiver owns too (its own copy already applies; one item's debuff counts once).
 */
function crossing(teammate: Prepared | null, receiver: Prepared, noCross: ReadonlySet<string>): TargetMod[] {
  if (teammate === null) return [];
  const owned = new Set(receiver.lh.input.items ?? []);
  return teammate.mods.filter((m) => !noCross.has(m.ownerKey) && !owned.has(m.ownerKey));
}

interface Cut {
  weaponDamagePct: number;
  fireRatePct: number;
}

/**
 * M41: what one side's enemy-output debuffs take off each hero of the other side: Σ value × uptime of the owning item (each owner key once, A130).
 * ASSUMPTION(A127): uptime from the item's AbilityDuration and AbilityCooldown (cooldown after the owner's item cooldown %,
 * M18), cast from t = 0; an item without both props is always on; the result adds into the victim's weapon damage % and
 * fire rate %.
 * M41 item 5 + ASSUMPTION(A125): a `noCross` owner (such as Juggernaut, which slows only enemies shooting its owner) counts
 * only for a hero the other side shoots. `notShot` is the hero of `side` nobody shoots (your partner, A125), or null when the
 * other side shoots every hero of `side` (the enemies, A129).
 */
function outputCut(side: Prepared[], windowS: number, noCross: ReadonlySet<string>, notShot: Prepared | null): Cut {
  const sum = (stat: StatKey): number => {
    // ASSUMPTION(A130) (ruling R4): each owner key counts once per side. Per hero, the item's mods of this stat add up; across
    // teammates the copy with the larger magnitude counts (equal magnitudes: the longer uptime), × its own owner's uptime.
    const best = new Map<string, { value: number; uptime: number }>();
    for (const h of side) {
      const perOwner = new Map<string, number>();
      for (const m of h.mods) if (m.stat === stat && !(h === notShot && noCross.has(m.ownerKey))) perOwner.set(m.ownerKey, (perOwner.get(m.ownerKey) ?? 0) + m.value);
      for (const [ownerKey, value] of perOwner) {
        const timing = h.core.itemTiming?.(ownerKey) ?? null;
        // ASSUMPTION(A127): no item timing (a non-item owner, or an item without both props) is always on
        const uptime = timing === null ? 1 : debuffUptime(timing.durationS, timing.cooldownS, windowS);
        const cur = best.get(ownerKey);
        if (cur === undefined || Math.abs(value) > Math.abs(cur.value) || (Math.abs(value) === Math.abs(cur.value) && uptime > cur.uptime)) {
          best.set(ownerKey, { value, uptime });
        }
      }
    }
    let total = 0;
    for (const b of best.values()) total += b.value * b.uptime;
    return total;
  };
  return { weaponDamagePct: sum('enemy_weapon_damage_pct'), fireRatePct: sum('enemy_fire_rate_pct') };
}

/** M41: one hero's damage to one victim over the window: `fightDamage` (M38) plus heavy melee. */
function hit(dataset: Dataset, attacker: Prepared, victim: Prepared, targetMods: TargetMod[], cut: Cut, windowS: number): LaneSideDamage {
  const own = attacker.lh.input;
  const ex = own.extra ?? {};
  const input: BuildInputDraft = {
    ...own,
    // M41 item 2 (ruling R14): the victim at 100% current health, whatever the attacker's own target says
    target: victim.target,
    targetMods,
    extra: {
      spiritPower: ex.spiritPower ?? 0,
      weaponDamagePct: (ex.weaponDamagePct ?? 0) + cut.weaponDamagePct,
      fireRatePct: (ex.fireRatePct ?? 0) + cut.fireRatePct,
    },
  };
  const { fight, core } = fightWithCore(dataset, input, windowS);
  // M41 + ASSUMPTION(A126): heavyMeleePer10s × T / 10 heavy hits, each the `melee.heavy` row's final damage (M5, M8) from the
  // evaluation the fight used, against this victim with the same target debuffs
  const heavy = core.report.sources.find((s) => s.origin.kind === 'melee_heavy');
  const hits = (attacker.lh.heavyMeleePer10s * windowS) / 10;
  return { fight: fight.total, melee: hits > 0 && heavy ? hits * heavy.perHit.final : 0 };
}

/** M41: the scores from the per-target damages (shared by `laneTrade` and `laneTrader`). */
function score(toEnemy: LaneTradeResult['toEnemy'], fromEnemy: LaneTradeResult['fromEnemy'], yourMaxHealth: number): LaneTradeResult {
  // M41 + ASSUMPTION(A129): your side splits evenly: out is the mean over the enemies present
  const side = (d: LaneSideDamage | null): number => (d === null ? 0 : d.fight + d.melee);
  const out = toEnemy.reduce((acc, x) => acc + (side(x.you) + side(x.partner)) / x.maxHealth, 0) / toEnemy.length;
  // M41 + ASSUMPTION(A125): every enemy present hits you for the whole window
  const incoming = fromEnemy.reduce((acc, x) => acc + x.fight + x.melee, 0);
  const inn = incoming / yourMaxHealth;
  return { trade: inn === 0 ? Infinity : out / inn, out, in: inn, yourMaxHealth, toEnemy, fromEnemy };
}

function checkLane(t: Omit<LaneTradeInput, 'you'>): void {
  const T = t.windowSeconds;
  if (!Number.isFinite(T) || T < 3 || T > 30) throw new RangeError('laneTrade needs windowSeconds in [3, 30]');
  if (t.enemies.length < 1 || t.enemies.length > 2) throw new RangeError('laneTrade needs one or two enemies');
}

/**
 * M41: `laneTrade` for many builds of "you" in one fixed lane (the lane recommender's inner loop). The partner and the
 * enemies are evaluated once. Your build reaches the partner's damage only through the debuffs that cross to it from you, and
 * each enemy's damage to you only through your target stats and your side's enemy-output cuts, so those damages are cached
 * by exactly those values. `laneTrader(dataset, lane)(you)` equals `laneTrade(dataset, { ...lane, you })`.
 */
export function laneTrader(dataset: Dataset, lane: Omit<LaneTradeInput, 'you'>): (you: LaneHero) => LaneTradeResult {
  checkLane(lane);
  const T = lane.windowSeconds;
  const partner = lane.partner === null ? null : prepare(dataset, lane.partner, 'partner');
  const enemies = lane.enemies.map((e, i) => prepare(dataset, e, `enemy ${i + 1}`));
  const cutOnYourSide = outputCut(enemies, T, lane.noCross, null);
  // the other enemy's crossing debuffs on you do not depend on your build
  const enemyMods = enemies.map((e, i) => crossing(enemies.length === 2 ? enemies[1 - i]! : null, e, lane.noCross));
  const partnerCache = new Map<string, LaneSideDamage[]>();
  const incomingCache = new Map<string, LaneSideDamage[]>();

  return (youHero: LaneHero): LaneTradeResult => {
    const you = prepare(dataset, youHero, 'you');
    // the cache keys below take these cuts as values, so a partner's skipped noCross owner needs no key of its own
    const cutOnEnemies = outputCut(partner === null ? [you] : [you, partner], T, lane.noCross, partner);
    const toPartner = partner === null ? null : crossing(you, partner, lane.noCross);
    let partnerHits: LaneSideDamage[] | null = null;
    if (partner !== null) {
      const key = JSON.stringify(toPartner);
      partnerHits = partnerCache.get(key) ?? null;
      if (partnerHits === null) {
        partnerHits = enemies.map((e) => hit(dataset, partner, e, toPartner!, cutOnYourSide, T));
        partnerCache.set(key, partnerHits);
      }
    }
    const tg = you.target;
    // every input of an enemy's hit on you that depends on your build: your target stats and your side's cuts
    const inKey = [tg.maxHealth, tg.bulletResistPct, tg.spiritResistPct, tg.meleeResistPct, tg.critReductionPct, cutOnEnemies.weaponDamagePct, cutOnEnemies.fireRatePct].join('|');
    let incoming = incomingCache.get(inKey);
    if (incoming === undefined) {
      incoming = enemies.map((e, i) => hit(dataset, e, you, enemyMods[i]!, cutOnEnemies, T));
      incomingCache.set(inKey, incoming);
    }
    const fromYourPartner = crossing(partner, you, lane.noCross);
    const toEnemy = enemies.map((e, i) => ({
      you: hit(dataset, you, e, fromYourPartner, cutOnYourSide, T),
      partner: partnerHits === null ? null : { ...partnerHits[i]! },
      maxHealth: e.target.maxHealth,
    }));
    const fromEnemy = incoming.map((x) => ({ ...x, weaponCutPct: 0 - cutOnEnemies.weaponDamagePct, fireRateCutPct: 0 - cutOnEnemies.fireRatePct }));
    return score(toEnemy, fromEnemy, you.target.maxHealth);
  };
}

/**
 * M41: a lane trade over a window T. Your side's damage into each enemy as a share of its max health (mean over enemies,
 * A129) against both enemies' damage into you as a share of your max health (A125); trade = out ÷ in.
 * ASSUMPTION(A128): healing, lifesteal, barriers, crowd control and mobility are not counted.
 */
export function laneTrade(dataset: Dataset, t: LaneTradeInput): LaneTradeResult {
  checkLane(t);
  const T = t.windowSeconds;

  const you = prepare(dataset, t.you, 'you');
  const partner = t.partner === null ? null : prepare(dataset, t.partner, 'partner');
  const enemies = t.enemies.map((e, i) => prepare(dataset, e, `enemy ${i + 1}`));
  const yourSide = partner === null ? [you] : [you, partner];

  // M41 (R3): each side's enemy-output debuffs cut the other side's damage, both ways. A125: the enemies shoot only you, so
  // your partner's noCross owners (Juggernaut) cut nothing; A129: your side shoots both enemies, so theirs all count
  const cutOnEnemies = outputCut(yourSide, T, t.noCross, partner);
  const cutOnYourSide = outputCut(enemies, T, t.noCross, null);

  // M41: outgoing into enemy i: you with your partner's crossing debuffs, your partner with yours
  const toEnemy = enemies.map((e) => ({
    you: hit(dataset, you, e, crossing(partner, you, t.noCross), cutOnYourSide, T),
    partner: partner === null ? null : hit(dataset, partner, e, crossing(you, partner, t.noCross), cutOnYourSide, T),
    maxHealth: e.target.maxHealth,
  }));
  // M41: incoming from enemy i, with the other enemy's crossing debuffs on you
  const fromEnemy = enemies.map((e, i) => {
    const other = enemies.length === 2 ? enemies[1 - i]! : null;
    return {
      ...hit(dataset, e, you, crossing(other, e, t.noCross), cutOnEnemies, T),
      weaponCutPct: 0 - cutOnEnemies.weaponDamagePct,
      fireRateCutPct: 0 - cutOnEnemies.fireRatePct,
    };
  });

  return score(toEnemy, fromEnemy, you.target.maxHealth);
}
