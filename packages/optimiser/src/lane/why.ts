import type { Dataset, LaneTradeResult } from '@dbm/schema';

/** What `whyLine` reads: the trade without and with the item (each at its best tiers), the window and the enemies. */
export interface WhyParts {
  without: LaneTradeResult;
  with: LaneTradeResult;
  /**
   * The trade with only the slot investment the item buys (M11: a stand-in item of the same slot and cost with no effects),
   * at its best tiers. The line names what moved between this and `with` (the item's own effect) ahead of the generic gain.
   */
  investmentOnly?: LaneTradeResult;
  windowSeconds: number;
  /** The enemies' hero keys, in `toEnemy` / `fromEnemy` order. */
  enemyKeys: string[];
  /** The item's value (trade ratio − 1, %); 0 means the trade did not move. */
  valuePct: number;
}

/** A percent for a why line: whole numbers from 10, one decimal below, "<0.1" for anything smaller. */
export function fmtPct(x: number): string {
  if (x >= 9.95) return String(Math.round(x));
  if (x >= 0.05) return x.toFixed(1);
  return '<0.1';
}

const fmtSeconds = (s: number): string => (s >= 0.05 ? s.toFixed(1) : '<0.1');
const sum = (d: { fight: number; melee: number } | null): number => (d === null ? 0 : d.fight + d.melee);

type Part = 'damage' | 'cut' | 'melee' | 'resist' | 'survival';
interface Option {
  /** Share of the trade's relative change this part accounts for (the parts are compared on this). */
  weight: number;
  text: () => string;
}

/** Per-enemy changes, largest first, as "A's … by X% and B's by Y%" (one name list when the percents read the same). */
function perEnemy(changes: Array<{ name: string; pct: number; abs: number }>, head: (who: string, pct: string) => string): string {
  const list = changes.filter((c) => c.abs > 0).sort((x, y) => y.abs - x.abs);
  const pcts = list.map((c) => fmtPct(c.pct));
  if (list.length === 1 || pcts.every((p) => p === pcts[0])) return head(list.map((c) => `${c.name}'s`).join(' and '), pcts[0]!);
  return `${head(`${list[0]!.name}'s`, pcts[0]!)} and ${list.slice(1).map((c, i) => `${c.name}'s by ${pcts[i + 1]}%`).join(' and ')}`;
}

/** The parts of the trade that moved from `a` to `b`, each with its weight and its line (numbers from `a` → `b`). */
function partsMoved(a: LaneTradeResult, b: LaneTradeResult, T: number, enemyNames: string[]): Map<Part, Option> {
  const options = new Map<Part, Option>();
  const n = a.toEnemy.length;

  // damage into the enemies: the change in out (M41: out is the mean over enemies of damage ÷ max health)
  if (a.out > 0) {
    let weight = 0;
    let dYou = 0;
    let dPartner = 0;
    const changes = a.toEnemy.map((x, i) => {
      const y = b.toEnemy[i]!;
      const before = sum(x.you) + sum(x.partner);
      const after = sum(y.you) + sum(y.partner);
      if (after > before) {
        weight += (after - before) / x.maxHealth / n / a.out;
        dYou += sum(y.you) - sum(x.you);
        dPartner += sum(y.partner) - sum(x.partner);
      }
      return { name: enemyNames[i]!, pct: before > 0 ? (after / before - 1) * 100 : 0, abs: Math.max(0, after - before) };
    });
    if (weight > 0) {
      options.set('damage', {
        weight,
        text: () => {
          const via = dPartner > dYou ? " (mostly your partner's: your debuffs apply to their damage too)" : '';
          const list = changes.filter((c) => c.abs > 0).sort((x, y) => y.abs - x.abs);
          return `+${list.map((c, i) => `${fmtPct(c.pct)}% ${i === 0 ? 'damage ' : ''}into ${c.name}`).join(' and +')}${via}`;
        },
      });
    }
  }

  // incoming: each part's drop as a share of what you take after
  const incomingAfter = b.fromEnemy.reduce((acc, x) => acc + x.fight + x.melee, 0);
  if (incomingAfter > 0) {
    const cuts: Array<{ name: string; pct: number; abs: number }> = [];
    const melee: Array<{ name: string; pct: number; abs: number }> = [];
    const resist: Array<{ name: string; pct: number; abs: number }> = [];
    a.fromEnemy.forEach((x, i) => {
      const y = b.fromEnemy[i]!;
      if (x.weaponCutPct !== y.weaponCutPct || x.fireRateCutPct !== y.fireRateCutPct) {
        // an enemy-output debuff moved: the whole change in this enemy's damage is put on it
        const before = x.fight + x.melee;
        const after = y.fight + y.melee;
        cuts.push({ name: enemyNames[i]!, pct: before > 0 ? (1 - after / before) * 100 : 0, abs: before - after });
        return;
      }
      melee.push({ name: enemyNames[i]!, pct: x.melee > 0 ? (1 - y.melee / x.melee) * 100 : 0, abs: x.melee - y.melee });
      // no output cut moved, so a drop in this enemy's weapon and ability damage (fightDamage, M38) comes from your resists
      resist.push({ name: enemyNames[i]!, pct: x.fight > 0 ? (1 - y.fight / x.fight) * 100 : 0, abs: x.fight - y.fight });
    });
    const cutWeight = cuts.reduce((acc, c) => acc + c.abs, 0) / incomingAfter;
    if (cutWeight > 0 && cuts.some((c) => c.abs > 0)) options.set('cut', { weight: cutWeight, text: () => perEnemy(cuts, (who, pct) => `cuts ${who} damage to you by ${pct}%`) });
    const meleeWeight = melee.reduce((acc, c) => acc + c.abs, 0) / incomingAfter;
    if (meleeWeight > 0 && melee.some((c) => c.abs > 0)) options.set('melee', { weight: meleeWeight, text: () => perEnemy(melee, (who, pct) => `cuts ${who} melee damage to you by ${pct}%`) });
    const resistWeight = resist.reduce((acc, c) => acc + c.abs, 0) / incomingAfter;
    if (resistWeight > 0 && resist.some((c) => c.abs > 0)) options.set('resist', { weight: resistWeight, text: () => perEnemy(resist, (who, pct) => `cuts ${who} weapon and ability damage to you by ${pct}%`) });
  }
  // M41: in = incoming ÷ your max health, so more health lowers it by the ratio
  const healthGain = b.yourMaxHealth - a.yourMaxHealth;
  const survival = b.yourMaxHealth / a.yourMaxHealth - 1;
  if (survival > 0 && b.in < a.in) {
    options.set('survival', {
      weight: survival,
      text: () => {
        // the extra health lasts ΔmaxHealth ÷ (incoming ÷ T) seconds at the incoming rate with the item (M41: in = incoming ÷ max
        // health); the health's own share, so an "also" health part never re-counts another part's cut. With nothing else
        // moved it equals the whole change in T ÷ in.
        const longer = incomingAfter === 0 ? Infinity : (T * healthGain) / incomingAfter;
        const hp = healthGain >= 0.5 ? `+${Math.round(healthGain)} health: ` : '';
        return longer === Infinity ? `${hp}they deal no damage to you` : `${hp}survive ${fmtSeconds(longer)} s longer`;
      },
    });
  }
  return options;
}

/** Share of the second part, against the first, from which the line names it too (ruling R13). */
const ALSO_SHARE = 0.5;

/**
 * Ruling R13: the moved parts by weight, largest first, keeping only those `whole` also moved (a part the whole change did not
 * move is never claimed), as "<first>" or "<first>; also <second>" when the second weighs at least ALSO_SHARE of the first.
 * The weights share one scale: each part's relative move of the trade (out parts: the relative change in out; incoming parts:
 * the drop ÷ what you take after; health: the max-health ratio − 1). Their sum is roughly the trade's relative change.
 * Equal weights keep the part order (damage, cut, melee, resist, survival). Null when no part moved.
 */
function describe(options: Map<Part, Option>, whole: Map<Part, Option>): string | null {
  const moved = [...options].filter(([p, o]) => o.weight > 0 && whole.has(p)).sort((x, y) => y[1].weight - x[1].weight);
  const first = moved[0];
  if (first === undefined) return null;
  const text = whole.get(first[0])!.text();
  const second = moved[1];
  return second !== undefined && second[1].weight >= ALSO_SHARE * first[1].weight ? `${text}; also ${whole.get(second[0])!.text()}` : text;
}

/**
 * Spec lane-mode §6: one line saying which part of the trade the item moved most, from the trade's own numbers (never the
 * item's stats, controller ruling on why lines): damage into the enemies (naming your partner when your debuffs on their
 * damage are most of it), a cut to the enemies' damage from your enemy-output debuffs, a cut to their melee, a cut to their
 * weapon and ability damage from your resists, or survival (health). Ruling R13 (replacing R8's order): the parts the item's
 * own effects move (measured from `investmentOnly`, so the generic slot-investment gain is left out) are ranked by weight
 * (`describe`), the largest named first and a second one added when it weighs at least half as much; the whole change
 * decides only when the item's own effects move nothing. The line's numbers are always the whole change from `without` to
 * `with`. `_item` is the item's key; the templates describe the trade, so they do not read it.
 */
export function whyLine(dataset: Dataset, _item: string, parts: WhyParts): string {
  const { without: a, with: b, windowSeconds: T } = parts;
  const enemyNames = parts.enemyKeys.map((k) => dataset.heroes.find((h) => h.key === k)?.name ?? k);
  if (parts.valuePct === 0) return 'no effect in this trade';
  const whole = partsMoved(a, b, T, enemyNames);
  const own = parts.investmentOnly === undefined ? null : describe(partsMoved(parts.investmentOnly, b, T, enemyNames), whole);
  const line = own ?? describe(whole, whole);
  if (line !== null) return line;
  if (parts.valuePct < 0) return `lowers this trade by ${fmtPct(-parts.valuePct)}%`;
  return 'no effect in this trade';
}
