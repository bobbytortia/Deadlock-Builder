import { useMemo } from 'react';
import type { BuildReport } from '@dbm/schema';
import { useData } from '../data/dataset';
import { fmt, fmtSigned } from '../format';
import { toDraft } from '../state/build';
import type { AppAction, AppState, BuildAction, BuildState } from '../state/build';
import { useReport } from '../hooks';
import type { ReportState } from '../engine';
import { CalcFailed, ResultsBoundary } from './Results';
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
    const row = (id: string, label: string, a: number, b: number) => ({ id, label, a, b, delta: b - a, pct: a === 0 ? null : ((b - a) / a) * 100 });
    const summary = [
      row('summary.weaponDps', 'Weapon DPS', left.summary.weaponDps, right.summary.weaponDps),
      row('summary.weaponSustainedDps', 'Sustained weapon DPS', left.summary.weaponSustainedDps, right.summary.weaponSustainedDps),
      row('summary.fullComboDamage', 'Full combo damage', left.summary.fullComboDamage, right.summary.fullComboDamage),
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
  const left = useReport(toDraft(app.left));
  const right = useReport(toDraft(app.right));
  const share = <ShareButton app={app} />;
  const dl = (action: BuildAction) => dispatch({ type: 'build', side: 'left', action });
  const dr = (action: BuildAction) => dispatch({ type: 'build', side: 'right', action });
  return (
    <>
      <div className={s.row} style={{ marginBottom: 14 }}>
        <h1 className={s.grow}>Compare builds</h1>
        {share}
        <button className={s.btn} onClick={() => dispatch({ type: 'swap' })}>Swap sides</button>
        <button className={s.btn} onClick={() => dispatch({ type: 'exitCompare' })}>Back to builder</button>
      </div>
      <div className={s.stack}>
        <section className={s.panel} aria-label="Difference">
          <h2>Difference by source <span className={`${s.muted} ${s.small}`} style={{ fontWeight: 400 }}>(right minus left)</span></h2>
          <ResultsBoundary shareLink={share} resetKey={app}>
            {left.status === 'ok' && right.status === 'ok' ? (
              <DiffTable left={left.report} right={right.report} />
            ) : left.status === 'error' || right.status === 'error' ? (
              <CalcFailed message={left.status === 'error' ? left.message : right.status === 'error' ? right.message : undefined} shareLink={share} />
            ) : (
              <p className={s.muted}>Calculating&hellip;</p>
            )}
          </ResultsBoundary>
        </section>
        <TargetPanel build={app.left} dispatch={dl} note="(shared by both builds)" />
        <div className={s.compareCols}>
          <Column build={app.left} dispatch={dl} title="Left" report={left} />
          <Column build={app.right} dispatch={dr} title="Right" report={right} />
        </div>
      </div>
    </>
  );
}
