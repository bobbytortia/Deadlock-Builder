import { useId } from 'react';
import { fmtInt } from '../format';
import { TARGET_PRESETS } from '../state/build';
import type { BuildAction, BuildState } from '../state/build';
import { Chip } from '../ui/Chip';
import { Fold } from './Fold';
import css from './TargetPanel.module.css';

function NumField({ label, value, onChange, min, max, step = 1 }: {
  label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number;
}) {
  return (
    <label className={css.field}>
      {label}
      <input className={css.input} type="number" value={value} min={min} max={max} step={step}
        onChange={(e) => e.target.value !== '' && onChange(Number(e.target.value))} />
    </label>
  );
}

interface TargetPanelProps {
  build: BuildState;
  dispatch: (a: BuildAction) => void;
  note?: string;
  /** The panel is a fold; the builder starts it closed. */
  defaultOpen?: boolean;
}

export function TargetPanel({ build, dispatch, note, defaultOpen = true }: TargetPanelProps) {
  const t = build.target;
  const c = build.combat;
  const distId = useId();
  const hsId = useId();
  const gsId = useId();
  const set = (patch: Partial<typeof t>) => dispatch({ type: 'setTarget', patch });
  const preset = TARGET_PRESETS.find((p) => (Object.keys(p.target) as Array<keyof typeof t>).every((k) => p.target[k] === t[k]));
  const summary = `${preset?.name ?? 'Custom'} · ${fmtInt(t.maxHealth)} HP · ${c.distanceMeters} m · ${Math.round(c.headshotRate * 100)}% headshots`;
  return (
    <Fold title="Target" meta={note ? `${summary} ${note}` : summary} defaultOpen={defaultOpen}>
      <div className={css.presets} role="group" aria-label="Target presets">
        {TARGET_PRESETS.map((p) => (
          <Chip key={p.name} tone="gold" selected={preset?.name === p.name} onClick={() => set(p.target)}>{p.name}</Chip>
        ))}
      </div>
      <div className={css.fieldGrid}>
        <NumField label="Max health" value={t.maxHealth} min={1} step={50} onChange={(n) => set({ maxHealth: n })} />
        <NumField label="Current health %" value={t.currentHealthPct} min={0} max={100} onChange={(n) => set({ currentHealthPct: n })} />
        <NumField label="Bullet resist %" value={t.bulletResistPct} min={-100} max={100} onChange={(n) => set({ bulletResistPct: n })} />
        <NumField label="Spirit resist %" value={t.spiritResistPct} min={-100} max={100} onChange={(n) => set({ spiritResistPct: n })} />
        <NumField label="Melee resist %" value={t.meleeResistPct} min={-100} max={100} onChange={(n) => set({ meleeResistPct: n })} />
        <NumField label="Crit reduction %" value={t.critReductionPct} min={-100} max={100} onChange={(n) => set({ critReductionPct: n })} />
      </div>
      <div className={css.field}>
        <label htmlFor={distId}>Distance: <strong>{c.distanceMeters} m</strong></label>
        <input id={distId} className={css.slider} type="range" min={0} max={60} step={1} value={c.distanceMeters}
          onChange={(e) => dispatch({ type: 'setCombat', patch: { distanceMeters: Number(e.target.value) } })} />
      </div>
      <div className={css.field}>
        <label htmlFor={hsId}>Headshot rate: <strong>{Math.round(c.headshotRate * 100)}%</strong></label>
        <input id={hsId} className={css.slider} type="range" min={0} max={100} step={1} value={Math.round(c.headshotRate * 100)}
          onChange={(e) => dispatch({ type: 'setCombat', patch: { headshotRate: Number(e.target.value) / 100 } })} />
      </div>
      <div className={css.field}>
        <label htmlFor={gsId}>Time in ground effects: <strong>{c.groundStaySeconds} s</strong></label>
        <input id={gsId} className={css.slider} type="range" min={0} max={10} step={0.5} value={c.groundStaySeconds}
          aria-describedby={`${gsId}-hint`}
          onChange={(e) => dispatch({ type: 'setCombat', patch: { groundStaySeconds: Number(e.target.value) } })} />
        <small id={`${gsId}-hint`}>Raise it if they're stunned, rooted or slowed.</small>
      </div>
    </Fold>
  );
}
