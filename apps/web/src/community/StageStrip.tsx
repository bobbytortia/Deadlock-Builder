import { useMemo, useState } from 'react';
import { lazyWithRetry } from '../components/LazyBoundary';
import { STAGES, type Stage } from '@dbm/builds';
import type { CommunityBuild } from '@dbm/schema';
import { useData } from '../data/dataset';
import { fmt } from '../format';
import { SUSTAINED_DPS, WEAPON_DPS } from '../labels';
import { isApprox, reportAssumptions } from '../components/Results';
import { Img } from '../components/Img';
import { Tip } from '../components/Tip';
import { assumptionInfo } from '../assumptions';
import { Button, StatCard } from '../ui';
import { useStageReports, type StageSettings } from './useStages';
import css from './StageStrip.module.css';

const StageChart = lazyWithRetry(() => import('./StageChart'), {
  message: "Couldn't load the stage chart.",
  loading: 'Loading chart…',
});

const TIMING_IDS = ['A18', 'A19', 'A20', 'A21'];

export interface PickState {
  picking: boolean;
  isPicked(stage: Stage): boolean;
  onPick(stage: Stage): void;
}

interface Props {
  build: CommunityBuild;
  settings: StageSettings;
  pick: PickState;
  onOpen(stage: Stage): void;
}

const tiers = (st: Stage) => st.abilities.map((a) => (a === 'locked' ? '–' : String(a))).join(' / ');

/** The five stages of one build, with numbers from the engine. */
export function StageStrip({ build, settings, pick, onOpen }: Props) {
  const { itemByKey } = useData();
  const [include, setInclude] = useState<ReadonlySet<string>>(() => new Set());
  const { stages, skipped, reports } = useStageReports(build, settings, include);
  const unknown = useMemo(() => [...new Set(stages.flatMap((st) => st.unknownItemIds))], [stages]);
  const noOrder = stages.some((st) => st.abilityOrderUnavailable);
  const includeOne = (name: string) => setInclude((p) => new Set([...p, name]));

  return (
    <div className={css.wrap}>
      <div className={css.grid}>
        {stages.map((st) => {
          const meta = STAGES.find((x) => x.id === st.id)!;
          const r = reports[st.id];
          const ok = r?.status === 'ok' ? r.report : null;
          const sp = ok?.stats.spirit_power?.value;
          const wd = ok?.stats.weapon_damage_pct?.value;
          const approx = ok ? ok.approximate || ok.sources.some(isApprox) : false;
          const asm = ok ? reportAssumptions(ok) : [];
          return (
            <section key={st.id} className={css.card} data-testid={`stage-${st.id}`} aria-label={`${meta.label} stage`}>
              <h4>
                {meta.label} <span className={css.souls}>{fmt(meta.souls / 1000, meta.souls % 1000 ? 1 : 0)}k souls</span>
              </h4>
              <div className={css.items}>
                {st.items.length === 0 ? <span className={css.muted}>no items at this stage</span> : null}
                {st.items.map((k) => {
                  const it = itemByKey.get(k);
                  return <Img key={k} src={it?.image ?? null} name={it?.name ?? k} width={32} />;
                })}
              </div>
              <div className={css.muted}>Level {st.boons} &middot; abilities {tiers(st)}</div>
              {r?.status === 'error' ? <p className={css.muted}>couldn&apos;t calculate this stage</p> : null}
              {ok ? (
                <div className={css.stats}>
                  <StatCard data-testid={`stage-${st.id}-dps`} label={WEAPON_DPS} value={ok.summary.weaponDps} approximate={approx} assumptions={asm} />
                  <StatCard label={SUSTAINED_DPS} value={ok.summary.weaponSustainedDps} />
                  <StatCard label="Combo" value={ok.summary.fullComboDamage} format={(n) => fmt(n, 0)} />
                  <StatCard label="Spirit power" value={sp ?? null} format={(n) => fmt(n, 0)} />
                  <StatCard label="Weapon dmg" value={wd ?? null} format={(n) => fmt(n, 0)} unit="%" />
                </div>
              ) : null}
              <div className={css.actions}>
                <Button size="sm" variant="primary" aria-label={`Open ${meta.label} stage`} onClick={() => onOpen(st)}>
                  Open
                </Button>
                {pick.picking ? (
                  <Button
                    size="sm"
                    aria-pressed={pick.isPicked(st)}
                    aria-label={`Pick ${meta.label} stage for compare`}
                    onClick={() => pick.onPick(st)}
                  >
                    {pick.isPicked(st) ? 'Picked' : 'Pick'}
                  </Button>
                ) : null}
              </div>
            </section>
          );
        })}
      </div>
      <StageChart reports={reports} />
      <div className={css.foot}>
        {skipped.length > 0 ? (
          <span>
            Skipped:{' '}
            {skipped.map((name) => (
              <span key={name} className={css.skip}>
                {name}{' '}
                <Button size="sm" variant="ghost" onClick={() => includeOne(name)}>
                  include
                </Button>
              </span>
            ))}
          </span>
        ) : null}
        {unknown.length > 0 ? <span className={css.muted}>{unknown.length} item{unknown.length > 1 ? 's' : ''} not in our data</span> : null}
        {noOrder ? <span className={css.muted}>ability order unavailable</span> : null}
        <Tip
          content={
            <ul style={{ margin: 0, paddingLeft: 16 }}>
              {TIMING_IDS.map((id) => {
                const a = assumptionInfo(id);
                return <li key={id}><strong>{a.id}</strong> {a.title ? `${a.title}: ` : ''}{a.text}</li>;
              })}
            </ul>
          }
        >
          <span className={css.muted}>estimated timing &#9432;</span>
        </Tip>
      </div>
    </div>
  );
}
