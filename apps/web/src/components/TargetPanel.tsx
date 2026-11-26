import { useId } from 'react';
import { TARGET_PRESETS } from '../state/build';
import type { BuildAction, BuildState } from '../state/build';
import s from '../styles/ui.module.css';

function NumField({ label, value, onChange, min, max, step = 1 }: {
  label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number;
}) {
  return (
    <label className={s.field}>
      {label}
      <input className={s.input} type="number" value={value} min={min} max={max} step={step}
        onChange={(e) => e.target.value !== '' && onChange(Number(e.target.value))} />
    </label>
  );
}

export function TargetPanel({ build, dispatch, note }: { build: BuildState; dispatch: (a: BuildAction) => void; note?: string }) {
  const t = build.target;
  const c = build.combat;
  const distId = useId();
  const hsId = useId();
  const set = (patch: Partial<typeof t>) => dispatch({ type: 'setTarget', patch });
  return (
    <section className={s.panel} aria-label="Target">
      <h2>Target {note ? <span className={`${s.muted} ${s.small}`} style={{ fontWeight: 400 }}>{note}</span> : null}</h2>
      <div className={s.row} style={{ marginBottom: 10 }}>
        {TARGET_PRESETS.map((p) => (
          <button key={p.name} className={s.btn} onClick={() => set(p.target)}>{p.name}</button>
        ))}
      </div>
      <div className={s.fieldGrid}>
        <NumField label="Max health" value={t.maxHealth} min={1} step={50} onChange={(n) => set({ maxHealth: n })} />
        <NumField label="Current health %" value={t.currentHealthPct} min={0} max={100} onChange={(n) => set({ currentHealthPct: n })} />
        <NumField label="Bullet resist %" value={t.bulletResistPct} min={-100} max={100} onChange={(n) => set({ bulletResistPct: n })} />
        <NumField label="Spirit resist %" value={t.spiritResistPct} min={-100} max={100} onChange={(n) => set({ spiritResistPct: n })} />
        <NumField label="Melee resist %" value={t.meleeResistPct} min={-100} max={100} onChange={(n) => set({ meleeResistPct: n })} />
        <NumField label="Crit reduction %" value={t.critReductionPct} min={-100} max={100} onChange={(n) => set({ critReductionPct: n })} />
      </div>
      <div className={s.field} style={{ marginTop: 10 }}>
        <label htmlFor={distId}>Distance: <strong>{c.distanceMeters} m</strong></label>
        <input id={distId} className={s.slider} type="range" min={0} max={60} step={1} value={c.distanceMeters}
          onChange={(e) => dispatch({ type: 'setCombat', patch: { distanceMeters: Number(e.target.value) } })} />
      </div>
      <div className={s.field} style={{ marginTop: 6 }}>
        <label htmlFor={hsId}>Headshot rate: <strong>{Math.round(c.headshotRate * 100)}%</strong></label>
        <input id={hsId} className={s.slider} type="range" min={0} max={100} step={1} value={Math.round(c.headshotRate * 100)}
          onChange={(e) => dispatch({ type: 'setCombat', patch: { headshotRate: Number(e.target.value) / 100 } })} />
      </div>
    </section>
  );
}
