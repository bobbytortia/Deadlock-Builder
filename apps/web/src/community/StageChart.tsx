import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { STAGES } from '@dbm/builds';
import type { StageId } from '@dbm/schema';
import type { ReportState } from '../engine';
import { fmt } from '../format';
import { FULL_COMBO, WEAPON_DPS } from '../labels';
import s from '../styles/ui.module.css';
import css from './StageStrip.module.css';

/** Small line chart of weapon DPS and full combo damage across the five stages. */
export default function StageChart({ reports }: { reports: Record<StageId, ReportState> }) {
  const data = STAGES.flatMap((st) => {
    const r = reports[st.id];
    return r && r.status === 'ok'
      ? [{ stage: st.label, dps: r.report.summary.weaponDps, combo: r.report.summary.fullComboDamage }]
      : [];
  });
  if (data.length < 2) return null;
  return (
    <figure className={css.chart} aria-label="Weapon DPS and full combo damage across stages">
      <div className={css.chartBox}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
            <XAxis dataKey="stage" stroke="var(--muted)" fontSize={11} />
            <YAxis yAxisId="dps" stroke="#e8932c" fontSize={11} width={40} />
            <YAxis yAxisId="combo" orientation="right" stroke="#a974e0" fontSize={11} width={44} />
            <RTooltip formatter={(v) => fmt(Number(v), 0)} contentStyle={{ background: 'var(--panel-2)', border: '1px solid var(--accent)' }} />
            <Legend />
            <Line yAxisId="dps" dataKey="dps" name={WEAPON_DPS} stroke="#e8932c" dot isAnimationActive={false} />
            <Line yAxisId="combo" dataKey="combo" name={FULL_COMBO} stroke="#a974e0" dot isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <table className={s.srOnly} aria-label="Stage chart data">
        <tbody>
          {data.map((d) => (
            <tr key={d.stage}><td>{d.stage}</td><td>{fmt(d.dps)}</td><td>{fmt(d.combo)}</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
