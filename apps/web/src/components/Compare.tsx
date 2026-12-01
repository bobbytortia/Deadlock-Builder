import { useMemo } from 'react';
import type { BuildReport } from '@dbm/schema';
import { useData } from '../data/dataset';
import { fmt, fmtSigned } from '../format';
import { FULL_COMBO, SUSTAINED_DPS, WEAPON_DPS } from '../labels';
import { toDraft } from '../state/build';
import type { AppAction, AppState, BuildAction, BuildState } from '../state/build';
import { useReport } from '../hooks';
import type { ReportState } from '../engine';
import { CalcFailed, isApprox, reportAssumptions, ResultsBoundary } from './Results';
import { Button, Panel, PanelHeader, StatCard } from '../ui';
import css from './Compare.module.css';
import { AbilitiesPanel } from './AbilitiesPanel';
import { BuilderHeader } from './BuilderHeader';
import { ConditionsPanel } from './ConditionsPanel';
import { ItemSlots } from './ItemSlots';
import { ShareButton } from './ShareButton';
import { Shop } from './Shop';
import { TargetPanel } from './TargetPanel';
import s from '../styles/ui.module.css';

/** Per-source comparison. Value = per second, or per use when there is no per-second figure. */
export function DiffTable({ left, right }: { left: BuildReport; right: BuildReport }) {
  const rows = useMemo(() => {
    const val = (r: BuildReport['sources'][number] | undefined) => (r ? r.perSecond ?? r.perUse ?? 0 : 0);
    const l = new Map(left.sources.map((x) => [x.id, x]));
    const r = new Map(right.sources.map((x) => [x.id, x]));
    const ids = [...new Set([...l.keys(), ...r.keys()])];
    // The difference of the shown values (1 decimal), so a tiny difference is "0.0" and never coloured "+0.0".
    const row = (id: string, label: string, a: number, b: number) => ({
      id,
      label,
      a,
      b,
      delta: roundTo(roundTo(b, 1) - roundTo(a, 1), 1),
      pct: a === 0 ? null : roundTo(((b - a) / a) * 100, 1),
    });
    const summary = [
      row('summary.weaponDps', WEAPON_DPS, left.summary.weaponDps, right.summary.weaponDps),
      row('summary.weaponSustainedDps', SUSTAINED_DPS, left.summary.weaponSustainedDps, right.summary.weaponSustainedDps),
      row('summary.fullComboDamage', FULL_COMBO, left.summary.fullComboDamage, right.summary.fullComboDamage),
    ];
    return [
      ...summary,
      ...ids.map((id) => row(id, (l.get(id) ?? r.get(id))?.label ?? id, val(l.get(id)), val(r.get(id)))),
    ];
  }, [left, right]);
  return (
    <div className={s.tableWrap}>
      <table className={s.table}>
        <thead>
          <tr><th>Source</th><th>Left</th><th>Right</th><th>{'Δ'}</th><th>{'Δ'}%</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.label}</td>
              <td className={s.num}>{fmt(r.a)}</td>
              <td className={s.num}>{fmt(r.b)}</td>
              <td className={`${s.num} ${r.delta > 0 ? s.diffPos : r.delta < 0 ? s.diffNeg : ''}`}>{fmtSigned(r.delta)}</td>
              <td className={s.num}>{r.pct === null ? '—' : `${fmtSigned(r.pct)}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** `n` rounded to `decimals` places, with −0 folded into 0. */
function roundTo(n: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f || 0;
}

const SUMMARY: { key: 'weaponDps' | 'weaponSustainedDps' | 'fullComboDamage'; label: string; decimals: number }[] = [
  { key: 'weaponDps', label: WEAPON_DPS, decimals: 1 },
  { key: 'weaponSustainedDps', label: SUSTAINED_DPS, decimals: 1 },
  { key: 'fullComboDamage', label: FULL_COMBO, decimals: 0 },
];

const reportApprox = (r: BuildReport) => r.approximate || r.sources.some(isApprox);

/** The headline numbers of both builds side by side; the right card shows right minus left. */
export function CompareSummary({ left, right }: { left: BuildReport; right: BuildReport }) {
  return (
    <div className={css.summary}>
      {SUMMARY.map(({ key, label, decimals }) => (
        <div key={key} className={css.pair} data-testid={`compare-${key}`}>
          <StatCard
            label={label}
            value={left.summary[key]}
            format={(n) => fmt(n, decimals)}
            hint="Left"
            approximate={reportApprox(left)}
            assumptions={reportAssumptions(left)}
          />
          <StatCard
            label={label}
            value={right.summary[key]}
            format={(n) => fmt(n, decimals)}
            hint="Right"
            delta={roundTo(roundTo(right.summary[key], decimals) - roundTo(left.summary[key], decimals), decimals)}
            formatDelta={(n) => fmtSigned(n, decimals)}
            approximate={reportApprox(right)}
            assumptions={reportAssumptions(right)}
          />
        </div>
      ))}
    </div>
  );
}

function Column({ build, dispatch, title, report }: { build: BuildState; dispatch: (a: BuildAction) => void; title: string; report: ReportState }) {
  const { dataset } = useData();
  return (
    <div className={s.stack}>
      <BuilderHeader
        build={build}
        dispatch={dispatch}
        report={report.status === 'ok' ? report.report : null}
        extra={
          <label className={s.field}>
            {title} hero
            <select className={s.input} value={build.heroKey ?? ''} onChange={(e) => dispatch({ type: 'selectHero', heroKey: e.target.value })}>
              {[...dataset.heroes].sort((a, b) => a.name.localeCompare(b.name)).map((h) => (
                <option key={h.key} value={h.key}>{h.name}</option>
              ))}
            </select>
          </label>
        }
      />
      <AbilitiesPanel build={build} dispatch={dispatch} warnings={report.status === 'ok' ? report.report.warnings : []} />
      <ItemSlots build={build} dispatch={dispatch} />
      <ConditionsPanel build={build} dispatch={dispatch} />
      <Shop build={build} dispatch={dispatch} />
    </div>
  );
}

export function Compare({ app, dispatch }: { app: AppState; dispatch: (a: AppAction) => void }) {
  // Memoised so an unchanged build keeps the same draft object (a fresh one each render restarts the debounce forever).
  const leftDraft = useMemo(() => toDraft(app.left), [app.left]);
  const rightDraft = useMemo(() => toDraft(app.right), [app.right]);
  const left = useReport(leftDraft);
  const right = useReport(rightDraft);
  const share = <ShareButton app={app} />;
  const dl = (action: BuildAction) => dispatch({ type: 'build', side: 'left', action });
  const dr = (action: BuildAction) => dispatch({ type: 'build', side: 'right', action });
  return (
    <>
      <div className={css.top}>
        <h1 className={css.h1}>Compare builds</h1>
        {share}
        <Button onClick={() => dispatch({ type: 'swap' })}>Swap sides</Button>
        <Button onClick={() => dispatch({ type: 'exitCompare' })}>Back to builder</Button>
      </div>
      <div className={s.stack}>
        <Panel label="Difference" brackets>
          <PanelHeader title="Difference by source" meta="(right minus left)" />
          <ResultsBoundary shareLink={share} resetKey={app}>
            {left.status === 'ok' && right.status === 'ok' ? (
              <div className={css.body}>
                <CompareSummary left={left.report} right={right.report} />
                <DiffTable left={left.report} right={right.report} />
              </div>
            ) : left.status === 'error' || right.status === 'error' ? (
              <CalcFailed message={left.status === 'error' ? left.message : right.status === 'error' ? right.message : undefined} shareLink={share} />
            ) : (
              <p className={css.muted}>Calculating&hellip;</p>
            )}
          </ResultsBoundary>
        </Panel>
        <TargetPanel build={app.left} dispatch={dl} note="(shared by both builds)" />
        <div className={s.compareCols}>
          <Column build={app.left} dispatch={dl} title="Left" report={left} />
          <Column build={app.right} dispatch={dr} title="Right" report={right} />
        </div>
      </div>
    </>
  );
}
