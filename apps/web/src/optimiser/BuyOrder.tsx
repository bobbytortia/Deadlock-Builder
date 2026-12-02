import { useMemo } from 'react';
import { STAGES } from '@dbm/builds';
import type { BuyStage, OptimiseRequest } from '@dbm/optimiser';
import { assumptionInfo } from '../assumptions';
import { lazyWithRetry } from '../components/LazyBoundary';
import { Img } from '../components/Img';
import { Tip } from '../components/Tip';
import { useData } from '../data/dataset';
import { fmt } from '../format';
import { Button } from '../ui/Button';
import { StatCard } from '../ui/StatCard';
import { cx } from '../ui/cx';
import { measureDecimals, measureLabel } from './settings';
import { BUY_ORDER_ASSUMPTION, boonsAt, draftFor, measureApprox, tiersText } from './view';
import strip from '../community/StageStrip.module.css';
import css from './OptimiserPanel.module.css';

const BuyOrderChart = lazyWithRetry(() => import('./BuyOrderChart'), {
  message: "Couldn't load the buy-order chart.",
  loading: 'Loading chart…',
});

/** Stages that add nothing new (the budget was already reached) are shown once. */
export function distinctStages(order: BuyStage[]): BuyStage[] {
  return order.filter((st, i) => i === 0 || st.souls !== order[i - 1]!.souls);
}

interface Props {
  req: OptimiseRequest;
  order: BuyStage[];
  onOpen(stage: BuyStage): void;
}

/** The buy order across Lane, Early, Mid, Late and Full (spec §6.3), in the community builds' stage-strip style. */
export function BuyOrder({ req, order, onOpen }: Props) {
  const { dataset, itemByKey } = useData();
  const stages = useMemo(() => distinctStages(order), [order]);
  const approx = useMemo(
    () => stages.map((st) => measureApprox(dataset, req, draftFor(dataset, req, st, st.souls))),
    [dataset, req, stages],
  );
  const steps = useMemo(() => {
    let n = 0;
    let spent = 0;
    return stages.flatMap((st) => {
      if (st.purchases.length === 0) return [];
      const meta = STAGES.find((x) => x.id === st.stage)!;
      const rows = st.purchases.map((p) => {
        spent += p.price;
        return { ...p, step: ++n, spent };
      });
      return [{ stage: st.stage, title: `${meta.label} \u00b7 ${fmt(st.souls, 0)} souls`, rows }];
    });
  }, [stages]);
  const decimals = measureDecimals(req.measure);
  const a = assumptionInfo(BUY_ORDER_ASSUMPTION);

  return (
    <div className={strip.wrap}>
      <div className={strip.grid}>
        {stages.map((st, i) => {
          const meta = STAGES.find((x) => x.id === st.stage)!;
          const bought = new Set(st.bought);
          return (
            <section key={st.stage} className={strip.card} data-testid={`buy-stage-${st.stage}`} aria-label={`${meta.label} stage`}>
              <h4>
                {meta.label} <span className={strip.souls}>{fmt(st.souls, 0)} souls</span>
              </h4>
              <div className={strip.items}>
                {st.items.length === 0 ? <span className={strip.muted}>nothing to buy yet</span> : null}
                {st.items.map((k) => {
                  const it = itemByKey.get(k);
                  return (
                    <span key={k} className={cx(css.stageItem, bought.has(k) && css.stageNew)} title={bought.has(k) ? `${it?.name ?? k} (bought now)` : it?.name}>
                      <Img src={it?.image ?? null} name={it?.name ?? k} width={32} />
                    </span>
                  );
                })}
              </div>
              <div className={strip.muted}>
                Level {boonsAt(dataset, st.souls)} &middot; abilities {tiersText(st.abilities)} &middot; {st.greens} green
              </div>
              <StatCard
                label={measureLabel(req.measure)}
                value={st.value}
                format={(n) => fmt(n, decimals)}
                approximate={approx[i]!.approximate}
                assumptions={approx[i]!.assumptions}
              />
              <div className={strip.actions}>
                <Button size="sm" aria-label={`Open ${meta.label} stage`} onClick={() => onOpen(st)}>
                  Open
                </Button>
              </div>
            </section>
          );
        })}
      </div>
      {steps.length > 0 ? (
        <section className={css.steps} aria-labelledby="buy-steps-label">
          <h4 id="buy-steps-label" className={css.stepsLabel}>Step by step</h4>
          {steps.map((g) => (
            <div key={g.stage} className={css.stepGroup}>
              <h5 id={`buy-steps-${g.stage}`} className={css.stepHead}>{g.title}</h5>
              <ol className={css.stepList} role="list" aria-labelledby={`buy-steps-${g.stage}`} start={g.rows[0]!.step}>
                {g.rows.map((r) => {
                  const it = itemByKey.get(r.key);
                  const name = it?.name ?? r.key;
                  return (
                    <li key={r.step} value={r.step} data-step={r.step} className={css.step}>
                      <span className={css.stepNo}>{r.step}</span>
                      <Img src={it?.image ?? null} name={name} alt="" width={28} />
                      <span className={css.stepMain}>
                        <span className={css.stepName}>
                          {name}
                          {it?.slot === 'vitality' ? <span className={css.stepGreen}>green</span> : null}
                        </span>
                        {r.replaces.length > 0 ? (
                          <span className={css.stepSub}>upgrades {r.replaces.map((k) => itemByKey.get(k)?.name ?? k).join(', ')}</span>
                        ) : null}
                      </span>
                      <span className={css.stepMeta}>
                        <span className={css.stepPrice}>+{fmt(r.price, 0)} souls</span>
                        <span className={css.stepSpent}>{fmt(r.spent, 0)} souls spent</span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </section>
      ) : null}
      <BuyOrderChart stages={stages} label={measureLabel(req.measure)} decimals={decimals} />
      <div className={strip.foot}>
        <span className={strip.muted}>Newly bought items are framed in gold. 9 slots below 18,000 souls, 12 from Mid onwards.</span>
        <Tip content={<span><strong>{a.id}</strong> {a.text}</span>}>
          <span className={strip.muted}>estimated order &#9432;</span>
        </Tip>
      </div>
    </div>
  );
}
