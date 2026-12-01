import { useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { sweep } from '@dbm/engine';
import type { BuildInputDraft, BuildReport, SweepParam, SweepPoint } from '@dbm/schema';
import { useData } from '../data/dataset';
import { fmt } from '../format';
import { FULL_COMBO, SUSTAINED_DPS } from '../labels';
import { useDebounced } from '../hooks';
import { Panel, PanelHeader } from '../ui/Panel';
import css from './Charts.module.css';
import s from '../styles/ui.module.css';

export interface ChartPreset {
  id: string;
  label: string;
  param: SweepParam;
  from: number;
  to: number;
  step: number;
  unit: string;
  current: (draft: BuildInputDraft) => number;
}

export const CHART_PRESETS: ChartPreset[] = [
  { id: 'boons', label: 'Boons', param: { kind: 'boons' }, from: 0, to: 35, step: 1, unit: '', current: (d) => d.boons },
  { id: 'sp', label: '+Spirit power', param: { kind: 'extraSpiritPower' }, from: 0, to: 200, step: 10, unit: '', current: (d) => d.extra?.spiritPower ?? 0 },
  { id: 'dist', label: 'Distance', param: { kind: 'distanceMeters' }, from: 0, to: 60, step: 2, unit: ' m', current: (d) => d.combat?.distanceMeters ?? 0 },
  { id: 'br', label: 'Target bullet resist', param: { kind: 'targetBulletResistPct' }, from: -20, to: 80, step: 5, unit: '%', current: (d) => d.target?.bulletResistPct ?? 0 },
  { id: 'sr', label: 'Target spirit resist', param: { kind: 'targetSpiritResistPct' }, from: -20, to: 80, step: 5, unit: '%', current: (d) => d.target?.spiritResistPct ?? 0 },
];

// Palette (docs/specs/ui-overhaul.md §3): weapon orange, gold, spirit purple, vitality green, then distinct extras.
const COLORS = ['#e08a3c', '#c8a463', '#a070e0', '#62b35a', '#4aa8d8', '#d4574a', '#efe6d2', '#e079b8'];
const AXIS_TICK = { fill: 'var(--c-text-muted)', fontSize: 12 };

export function presetValues(p: ChartPreset): number[] {
  const out: number[] = [];
  for (let x = p.from; x <= p.to + 1e-9; x += p.step) out.push(Math.round(x * 1000) / 1000);
  return out;
}

export interface SeriesDef {
  key: string;
  name: string;
  perSecond: boolean;
  pick: (pt: SweepPoint) => number;
}

/** Fixed series plus up to 6 sources, ranked by their value at the point nearest the current x. */
export function chooseSeries(points: SweepPoint[], currentX: number, report: BuildReport | null): SeriesDef[] {
  const series: SeriesDef[] = [
    { key: 'weaponSustained', name: SUSTAINED_DPS, perSecond: true, pick: (p) => p.summary.weaponSustainedDps },
    { key: 'fullCombo', name: FULL_COMBO, perSecond: false, pick: (p) => p.summary.fullComboDamage },
  ];
  if (points.length === 0) return series;
  const nearest = points.reduce((a, b) => (Math.abs(b.x - currentX) < Math.abs(a.x - currentX) ? b : a));
  const byId = new Map((report?.sources ?? []).map((r) => [r.id, r]));
  const ranked = Object.entries(nearest.bySource)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  for (const [id] of ranked) {
    const src = byId.get(id);
    series.push({
      key: `src:${id}`,
      name: src?.label ?? id,
      perSecond: src ? src.perSecond !== null : true,
      pick: (p) => p.bySource[id] ?? 0,
    });
  }
  return series;
}

export function Charts({ draft, report }: { draft: BuildInputDraft; report: BuildReport | null }) {
  const { dataset } = useData();
  const [presetId, setPresetId] = useState('boons');
  const preset = CHART_PRESETS.find((p) => p.id === presetId) ?? CHART_PRESETS[0]!;
  const settled = useDebounced(draft, 150);

  const result = useMemo(() => {
    try {
      const values = presetValues(preset);
      const points = sweep(dataset, settled, preset.param, values);
      return { points, error: null as string | null };
    } catch (e) {
      return { points: [] as SweepPoint[], error: e instanceof Error ? e.message : String(e) };
    }
  }, [dataset, settled, preset]);

  const currentX = preset.current(settled);
  const series = useMemo(() => chooseSeries(result.points, currentX, report), [result.points, currentX, report]);
  const data = useMemo(
    () => result.points.map((p) => ({ x: p.x, ...Object.fromEntries(series.map((sr, i) => [`s${i}`, sr.pick(p)])) })),
    [result.points, series],
  );
  const allPerSecond = series.every((x) => x.perSecond);

  return (
    <Panel label="Charts">
      <PanelHeader
        title="Charts"
        meta="how the numbers move"
        actions={
          <label className={css.axis}>
            <span className={css.axisLabel}>X axis</span>
            <select className={css.select} value={presetId} onChange={(e) => setPresetId(e.target.value)} aria-label="Chart x-axis">
              {CHART_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
        }
      />
      {result.error ? <p className={css.error}>Chart unavailable: {result.error}</p> : null}
      <div className={css.chartBox} data-testid="chart">
        <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 700, height: 300 }}>
          <LineChart data={data} margin={{ top: 8, right: 20, bottom: 18, left: 8 }}>
            <CartesianGrid stroke="var(--c-hairline)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="x" type="number" domain={[preset.from, preset.to]} tickFormatter={(v: number) => `${v}${preset.unit}`} stroke="var(--c-text-muted)" tick={AXIS_TICK} label={{ value: preset.label, position: 'insideBottom', offset: -10, fill: 'var(--c-text-muted)', fontSize: 12 }} />
            <YAxis stroke="var(--c-text-muted)" tick={AXIS_TICK} tickFormatter={(v: number) => fmt(v, 0)} label={{ value: allPerSecond ? 'damage per second' : 'damage', angle: -90, position: 'insideLeft', fill: 'var(--c-text-muted)', fontSize: 12 }} />
            <RTooltip
              formatter={(v) => fmt(Number(v))}
              labelFormatter={(l) => `${preset.label}: ${l}${preset.unit}`}
              contentStyle={{ background: 'var(--c-raised)', border: '1px solid var(--c-gold)', borderRadius: 6, fontSize: 12 }}
              labelStyle={{ color: 'var(--c-text)', fontFamily: 'var(--font-display)', letterSpacing: '0.06em', textTransform: 'uppercase' }}
              cursor={{ stroke: 'var(--c-hairline)' }}
            />
            <Legend wrapperStyle={{ fontSize: 12, paddingTop: 6 }} />
            <ReferenceLine x={currentX} stroke="var(--c-gold)" strokeDasharray="4 4" label={{ value: 'now', position: 'top', fill: 'var(--c-gold)', fontSize: 11 }} />
            {series.map((sr, i) => (
              <Line key={sr.key} type="monotone" dataKey={`s${i}`} name={`${sr.name} (${sr.perSecond ? 'per second' : 'per use'})`} stroke={COLORS[i % COLORS.length]} dot={false} strokeWidth={2} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <table className={s.srOnly} aria-label="Chart data">
        <thead>
          <tr><th>{preset.label}</th>{series.map((sr) => <th key={sr.key}>{sr.name}</th>)}</tr>
        </thead>
        <tbody>
          {result.points.map((pt) => (
            <tr key={pt.x} data-x={pt.x}>
              <td>{pt.x}</td>
              {series.map((sr) => <td key={sr.key}>{fmt(sr.pick(pt))}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className={css.legendNote} aria-label="Chart series">
        {series.map((sr) => (
          <li key={sr.key}>{sr.name}: {sr.perSecond ? 'damage per second' : 'damage per use'}</li>
        ))}
      </ul>
    </Panel>
  );
}
