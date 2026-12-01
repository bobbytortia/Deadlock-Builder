import { useMemo } from 'react';
import type { OptimiseRequest, Scored } from '@dbm/optimiser';
import { Img } from '../components/Img';
import { useData } from '../data/dataset';
import { fmt } from '../format';
import { Button } from '../ui/Button';
import { ApproxDot } from './ApproxDot';
import { measureDecimals } from './settings';
import { draftFor, measureApprox, tiersText } from './view';
import css from './OptimiserPanel.module.css';

interface Props {
  req: OptimiseRequest;
  best: Scored;
  alternatives: Scored[];
  onOpen(s: Scored): void;
}

/** The next best distinct builds (spec §5.4), each with its measure, the difference from the best and Open. */
export function Alternatives({ req, best, alternatives, onOpen }: Props) {
  const { dataset, itemByKey } = useData();
  const approx = useMemo(() => alternatives.map((a) => measureApprox(dataset, req, draftFor(dataset, req, a))), [dataset, req, alternatives]);
  const decimals = measureDecimals(req.measure);
  if (alternatives.length === 0) return <p className={css.muted}>No other build came close enough to list.</p>;
  return (
    <ol className={css.alts} aria-label="Alternatives">
      {alternatives.map((a, i) => {
        const diff = best.value !== 0 ? ((a.value - best.value) / Math.abs(best.value)) * 100 : 0;
        // a difference that rounds to 0.0% is a tie, not a loss: no sign, no danger colour
        const zero = fmt(Math.abs(diff), 1) === fmt(0, 1);
        const sign = zero ? 'zero' : diff < 0 ? 'down' : 'up';
        return (
          <li key={[...a.items].sort().join(',')} className={css.alt} data-testid={`alt-${i + 1}`}>
            <span className={css.altRank} aria-hidden="true">{i + 1}</span>
            <span className={css.altItems}>
              {a.items.map((k) => {
                const it = itemByKey.get(k);
                return <Img key={k} src={it?.image ?? null} name={it?.name ?? k} width={28} />;
              })}
            </span>
            <span className={css.altMeta}>
              <span className={css.altValue}>
                {fmt(a.value, decimals)}
                {approx[i]!.approximate ? <ApproxDot assumptions={approx[i]!.assumptions} /> : null}
              </span>
              <span className={css.altDiff} data-sign={sign} data-testid="alt-diff">
                {zero ? fmt(0, 1) : fmt(diff, 1)}%
              </span>
              <span className={css.muted}>EHP {fmt(a.ehp, 0)} &middot; abilities {tiersText(a.abilities)}</span>
            </span>
            <Button size="sm" aria-label={`Open alternative ${i + 1}`} onClick={() => onOpen(a)}>
              Open
            </Button>
          </li>
        );
      })}
    </ol>
  );
}
