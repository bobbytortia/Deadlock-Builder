import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { STAGES } from '@dbm/builds';
import type { BuyStage } from '@dbm/optimiser';
import { fmt } from '../format';
import s from '../styles/ui.module.css';
import strip from '../community/StageStrip.module.css';

/** Small line chart of the chosen measure at each buy-order stage (the community stage chart's look). */
export default function BuyOrderChart({ stages, label, decimals }: { stages: BuyStage[]; label: string; decimals: number }) {
  const data = stages.map((st) => ({ stage: STAGES.find((x) => x.id === st.stage)?.label ?? st.stage, value: st.value }));
  if (data.length < 2) return null;
  return (
    <figure className={strip.chart} aria-label={`${label} across the buy-order stages`}>
      <div className={strip.chartBox}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--c-hairline)" strokeDasharray="3 3" />
            <XAxis dataKey="stage" stroke="var(--c-text-muted)" fontSize={11} />
            <YAxis stroke="var(--c-gold)" fontSize={11} width={48} />
            <RTooltip formatter={(v) => fmt(Number(v), decimals)} contentStyle={{ background: 'var(--c-raised)', border: '1px solid var(--c-gold)' }} />
            <Line dataKey="value" name={label} stroke="var(--c-gold)" dot isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <table className={s.srOnly} aria-label="Buy-order chart data">
        <tbody>
          {data.map((d) => (
            <tr key={d.stage}><td>{d.stage}</td><td>{fmt(d.value, decimals)}</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
