import { useMemo, useState } from 'react';
import { lazyWithRetry } from '../components/LazyBoundary';
import { STAGES, type Stage } from '@dbm/builds';
import type { CommunityBuild } from '@dbm/schema';
import { useData } from '../data/dataset';
import { fmt } from '../format';
import { ApproximateBadge, isApprox, reportAssumptions } from '../components/Results';
import { Img } from '../components/Img';
import { Tip } from '../components/Tip';
import { assumptionInfo } from '../assumptions';
import { useStageReports, type StageSettings } from './useStages';
import s from '../styles/ui.module.css';

const StageChart = lazyWithRetry(() => import('./StageChart'), {
  message: "Couldn't load the stage chart.",
  loading: 'Loading chart\u2026',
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
    <div className={s.stageWrap}>
      <div className={s.stageGrid}>
        {stages.map((st) => {
          const meta = STAGES.find((x) => x.id === st.id)!;
          const r = reports[st.id];
          const ok = r?.status === 'ok' ? r.report : null;
          const sp = ok?.stats.spirit_power?.value;
          const wd = ok?.stats.weapon_damage_pct?.value;
          const approx = ok ? ok.approximate || ok.sources.some(isApprox) : false;
          return (
            <section key={st.id} className={s.stageCard} data-testid={`stage-${st.id}`} aria-label={`${meta.label} stage`}>
              <h4>
                {meta.label} <span className={`${s.muted} ${s.small}`}>{fmt(meta.souls / 1000, meta.souls % 1000 ? 1 : 0)}k souls</span>
              </h4>
              <div className={s.stageItems}>
                {st.items.length === 0 ? <span className={`${s.muted} ${s.small}`}>no items at this stage</span> : null}
                {st.items.map((k) => {
                  const it = itemByKey.get(k);
                  return <Img key={k} src={it?.image ?? null} name={it?.name ?? k} width={32} />;
                })}
              </div>
              <div className={`${s.small} ${s.muted}`}>Level {st.boons} &middot; abilities {tiers(st)}</div>
              {r?.status === 'error' ? <p className={s.small}>couldn&apos;t calculate this stage</p> : null}
              {ok ? (
                <dl className={s.stageStats}>
                  <dt>DPS</dt><dd data-testid={`stage-${st.id}-dps`}>{fmt(ok.summary.weaponDps)}</dd>
                  <dt>Sustained</dt><dd>{fmt(ok.summary.weaponSustainedDps)}</dd>
                  <dt>Combo</dt><dd>{fmt(ok.summary.fullComboDamage, 0)}</dd>
                  <dt>Spirit power</dt><dd>{fmt(sp, 0)}</dd>
                  <dt>Weapon dmg</dt><dd>{wd === undefined ? '—' : `${fmt(wd, 0)}%`}</dd>
                </dl>
              ) : null}
              {approx && ok ? <ApproximateBadge assumptions={reportAssumptions(ok)} /> : null}
              <div className={s.row}>
                <button className={`${s.btn} ${s.btnPrimary}`} aria-label={`Open ${meta.label} stage`} onClick={() => onOpen(st)}>Open</button>
                {pick.picking ? (
                  <button
                    className={s.btn}
                    aria-pressed={pick.isPicked(st)}
                    aria-label={`Pick ${meta.label} stage for compare`}
                    onClick={() => pick.onPick(st)}
                  >
                    {pick.isPicked(st) ? 'Picked' : 'Pick'}
                  </button>
                ) : null}
              </div>
            </section>
          );
        })}
      </div>
      <StageChart reports={reports} />
      <div className={`${s.row} ${s.small}`}>
        {skipped.length > 0 ? (
          <span>
            Skipped:{' '}
            {skipped.map((name) => (
              <span key={name} className={s.skipChip}>
                {name} <button className={`${s.btn} ${s.btnGhost} ${s.small}`} onClick={() => includeOne(name)}>include</button>
              </span>
            ))}
          </span>
        ) : null}
        {unknown.length > 0 ? <span className={s.muted}>{unknown.length} item{unknown.length > 1 ? 's' : ''} not in our data</span> : null}
        {noOrder ? <span className={s.muted}>ability order unavailable</span> : null}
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
          <span className={s.muted}>estimated timing &#9432;</span>
        </Tip>
      </div>
    </div>
  );
}
