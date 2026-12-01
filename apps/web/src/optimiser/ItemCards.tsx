import { useMemo } from 'react';
import { STAGES } from '@dbm/builds';
import type { AbilityEffect, ItemBreakdown, OptimiseRequest } from '@dbm/optimiser';
import { useData } from '../data/dataset';
import { fmt, fmtSigned } from '../format';
import { Chip } from '../ui/Chip';
import { ItemTile } from '../ui/ItemTile';
import { ApproxDot } from './ApproxDot';
import { measureDecimals, measureNoun } from './settings';
import type { Approx } from './view';
import css from './OptimiserPanel.module.css';

const stageIndex = (id: string) => STAGES.findIndex((s) => s.id === id);
/** Changes this small, in percent or seconds, are not worth a line. */
const NOISE_PCT = 0.05;
const NOISE_S = 0.05;

/** "+24.0% per use, cooldown −2.1 s" (spec §6.5: effect on abilities). */
export function abilityText(a: AbilityEffect): string {
  const parts: string[] = [];
  if (a.newDamage) parts.push('now deals damage');
  if (a.perUseDeltaPct !== null && Math.abs(a.perUseDeltaPct) >= NOISE_PCT) parts.push(`${fmtSigned(a.perUseDeltaPct, 1)}% per use`);
  if (
    a.perSecondDeltaPct !== null &&
    Math.abs(a.perSecondDeltaPct) >= NOISE_PCT &&
    (a.perUseDeltaPct === null || Math.abs(a.perSecondDeltaPct - a.perUseDeltaPct) >= 0.5)
  )
    parts.push(`${fmtSigned(a.perSecondDeltaPct, 1)}% per second`);
  if (a.cooldownDeltaS !== null && Math.abs(a.cooldownDeltaS) >= NOISE_S) parts.push(`cooldown ${fmtSigned(a.cooldownDeltaS, 1)} s`);
  return parts.join(', ');
}

/**
 * The build's measure without and with the item, as `breakdown` measured it: each side with its own best (exhaustive)
 * ability tiers, so `after` can differ from the result's value (the search's tiers, which Open applies). Derived from the
 * breakdown alone (pct = added / without × 100), never mixed with the result's value. null when there is no baseline.
 */
export function beforeAfter(added: ItemBreakdown['added']): { before: number; after: number } | null {
  if (added.pct !== 0 && Number.isFinite(added.pct)) {
    const before = added.value / (added.pct / 100);
    return { before, after: before + added.value };
  }
  return added.value !== 0 ? { before: 0, after: added.value } : null;
}

interface Props {
  req: OptimiseRequest;
  /** The best build's measure. */
  value: number;
  items: ItemBreakdown[];
  approx: Approx;
}

/** One card per item of the best build: when to buy it, what it does, what it adds, and how it changes the abilities. */
export function ItemCards({ req, value, items, approx }: Props) {
  const { itemByKey } = useData();
  const sorted = useMemo(
    () => items.map((b, i) => ({ b, i })).sort((x, y) => stageIndex(x.b.stage) - stageIndex(y.b.stage) || x.i - y.i).map((x) => x.b),
    [items],
  );
  const decimals = measureDecimals(req.measure);
  const noun = measureNoun(req.measure);
  // every card shares the "with the item" side: the whole build with its best tiers
  const full = items.map((b) => beforeAfter(b.added)).find((x) => x !== null)?.after ?? null;
  const differs = full !== null && fmt(full, decimals) !== fmt(value, decimals);

  return (
    <>
      {differs ? (
        <p className={css.tiersNote} role="note" data-testid="items-tiers-note">
          These figures compare the build with and without each item, each side with its best ability tiers. With its best
          tiers this build scores {fmt(full, decimals)}; the result above (and Open in calculator) uses the tiers the search
          stopped at, which score {fmt(value, decimals)}.
        </p>
      ) : null}
    <ul className={css.cards} aria-label="Item breakdown">
      {sorted.map((b) => {
        const it = itemByKey.get(b.key);
        const name = it?.name ?? b.key;
        const stage = STAGES.find((s) => s.id === b.stage);
        const flat = Math.abs(b.added.value) < 10 ** -decimals / 2 && Math.abs(b.added.pct) < NOISE_PCT;
        const ba = beforeAfter(b.added);
        return (
          <li key={b.key} className={css.card} data-testid={`item-card-${b.key}`}>
            <div className={css.cardHead}>
              <ItemTile name={name} image={it?.image ?? null} category={it?.slot ?? 'weapon'} tier={it?.tier} cost={it?.cost} size="sm" showName={false} />
              <div className={css.cardTitle}>
                <h4>{name}</h4>
                <Chip tone="gold">
                  Buy at <strong>{stage?.label ?? b.stage}</strong>
                </Chip>
              </div>
            </div>

            <div className={css.added}>
              {flat ? (
                <span className={css.muted}>No measurable change to {noun} (kept for survivability or the green minimum).</span>
              ) : (
                <>
                  <span className={css.addedValue}>{fmtSigned(b.added.pct, 1)}%</span> {noun}{' '}
                  {ba ? (
                    <span className={css.muted}>
                      ({fmt(ba.before, decimals)} &rarr; {fmt(ba.after, decimals)})
                    </span>
                  ) : null}
                  {approx.approximate ? <ApproxDot assumptions={approx.assumptions} /> : null}
                </>
              )}
            </div>

            {b.describes.length ? (
              <div>
                <h5 className={css.cardSub}>What it does</h5>
                <ul className={css.lines}>
                  {b.describes.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {b.abilities.length ? (
              <div>
                <h5 className={css.cardSub}>Effect on abilities</h5>
                <ul className={css.lines}>
                  {b.abilities.map((a) => (
                    <li key={a.slot}>
                      <strong>{a.name}</strong> {abilityText(a)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {b.thresholds.length ? (
              <div>
                <h5 className={css.cardSub}>Investment it crosses</h5>
                <ul className={css.lines}>
                  {b.thresholds.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
    </>
  );
}
