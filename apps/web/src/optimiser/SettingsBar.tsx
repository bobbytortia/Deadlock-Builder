import { useEffect, useId, useMemo, useState } from 'react';
import { STAGES } from '@dbm/builds';
import type { Item } from '@dbm/schema';
import { useData } from '../data/dataset';
import { fmt } from '../format';
import { Chip } from '../ui/Chip';
import { FULL_COMBO, SUSTAINED_INCL_PROCS } from '../labels';
import { MAX_EHP, MAX_GREEN, MAX_SOULS, MAX_WINDOW, MIN_WINDOW, normaliseOpt, type BuildType, type MeasureChoice, type OptSettings } from './settings';
import css from './OptimiserPanel.module.css';

const MEASURES: Array<{ id: MeasureChoice; label: string }> = [
  { id: 'fight', label: 'Fight' },
  { id: 'weapon', label: SUSTAINED_INCL_PROCS },
  { id: 'combo', label: FULL_COMBO },
];

const BUILD_TYPES: Array<{ id: BuildType; label: string }> = [
  { id: 'any', label: 'Any' },
  { id: 'gun', label: 'Gun' },
  { id: 'spirit', label: 'Spirit' },
];

const byName = (a: Item, b: Item) => a.name.localeCompare(b.name);

interface Props {
  opt: OptSettings;
  onChange(o: OptSettings): void;
  disabled?: boolean;
}

/** Souls, measure, conditions (as set or always-on only), green minimum, EHP share and floor, locks and excludes (spec §2 inputs). */
export function SettingsBar({ opt, onChange, disabled }: Props) {
  const { dataset, itemByKey } = useData();
  const id = useId();
  const set = (patch: Partial<OptSettings>) => onChange(normaliseOpt({ ...opt, ...patch }));
  const stage = STAGES.find((s) => s.souls === opt.souls);
  const [customPicked, setCustom] = useState(false);
  const custom = customPicked || !stage;
  const items = useMemo(() => dataset.items.filter((i) => i.modelStatus !== 'unmodelled').sort(byName), [dataset]);
  const free = (i: Item) => !opt.locks.includes(i.key) && !opt.excludes.includes(i.key);
  const nameOf = (k: string) => itemByKey.get(k)?.name ?? k;

  return (
    <div className={css.settings} aria-label="Search settings" role="group">
      <div className={css.field}>
        <label className={css.fieldLabel} htmlFor={`${id}-souls`}>Souls</label>
        <div className={css.inline}>
          <select
            id={`${id}-souls`}
            className={css.select}
            value={custom || !stage ? 'custom' : stage.id}
            disabled={disabled}
            onChange={(e) => {
              const st = STAGES.find((s) => s.id === e.target.value);
              setCustom(!st);
              if (st) set({ souls: st.souls });
            }}
          >
            {STAGES.map((s) => (
              <option key={s.id} value={s.id}>{s.label} · {fmt(s.souls, 0)}</option>
            ))}
            <option value="custom">Custom</option>
          </select>
          {custom ? (
            <NumberField
              label="Custom souls"
              className={css.number}
              min={0}
              max={MAX_SOULS}
              step={100}
              value={opt.souls}
              disabled={disabled}
              onCommit={(n) => set({ souls: n ?? 0 })}
            />
          ) : null}
        </div>
      </div>

      <div className={css.field}>
        <span className={css.fieldLabel} aria-hidden="true">Measure</span>
        <div className={css.inline}>
          <div role="group" aria-label="Measure" className={css.chips}>
            {MEASURES.map((m) => (
              <Chip key={m.id} tone="gold" selected={opt.measure === m.id} disabled={disabled} onClick={() => set({ measure: m.id })}>
                {m.label}
              </Chip>
            ))}
          </div>
          {/* the fight's window; with always-on only it is also what a ramp is averaged over for the other measures */}
          {opt.measure === 'fight' || opt.alwaysOn ? (
            <span className={css.inlineLabel}>
              <NumberField
                label={opt.measure === 'fight' ? 'Fight window (s)' : 'Ramp window (s)'}
                className={css.numberSm}
                min={MIN_WINDOW}
                max={MAX_WINDOW}
                value={opt.window}
                disabled={disabled}
                onCommit={(n) => set({ window: n ?? opt.window })}
              />
              <span aria-hidden="true">s</span>
            </span>
          ) : null}
        </div>
      </div>

      {opt.measure === 'fight' ? (
        <div className={css.field}>
          <span className={css.fieldLabel} aria-hidden="true">Build type</span>
          <div role="group" aria-label="Build type" className={css.chips}>
            {BUILD_TYPES.map((b) => (
              <Chip key={b.id} tone="gold" selected={opt.buildType === b.id} disabled={disabled} onClick={() => set({ buildType: b.id })}>
                {b.label}
              </Chip>
            ))}
          </div>
        </div>
      ) : null}

      <div className={css.field}>
        <span className={css.fieldLabel} aria-hidden="true">Conditions</span>
        <div role="group" aria-label="Conditions" className={css.chips}>
          <Chip tone="gold" selected={!opt.alwaysOn} disabled={disabled} onClick={() => set({ alwaysOn: false })}>
            As set
          </Chip>
          <Chip tone="gold" selected={opt.alwaysOn} disabled={disabled} onClick={() => set({ alwaysOn: true })}>
            Always-on only
          </Chip>
        </div>
      </div>

      <div className={css.field}>
        <span className={css.fieldLabel} aria-hidden="true">Min green items</span>
        <div role="group" aria-label="Minimum green items" className={css.chips}>
          {Array.from({ length: MAX_GREEN + 1 }, (_, n) => (
            <Chip key={n} tone="vitality" selected={opt.minGreen === n} disabled={disabled} onClick={() => set({ minGreen: n })}>
              {n}
            </Chip>
          ))}
        </div>
      </div>

      <div className={css.field}>
        <label className={css.fieldLabel} htmlFor={`${id}-share`}>EHP: bullet share</label>
        <div className={css.inline}>
          <input
            id={`${id}-share`}
            className={css.range}
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(opt.bulletShare * 100)}
            disabled={disabled}
            onChange={(e) => set({ bulletShare: e.target.valueAsNumber / 100 })}
          />
          <output className={css.output} htmlFor={`${id}-share`}>{Math.round(opt.bulletShare * 100)}%</output>
        </div>
      </div>

      <div className={css.field}>
        <label className={css.fieldLabel} htmlFor={`${id}-ehp`}>Min EHP</label>
        <NumberField
          id={`${id}-ehp`}
          label="Minimum EHP"
          className={css.number}
          placeholder="none"
          min={0}
          max={MAX_EHP}
          step={100}
          value={opt.minEhp}
          allowEmpty
          disabled={disabled}
          onCommit={(n) => set({ minEhp: n })}
        />
      </div>

      <ItemPicker
        label="Lock an item"
        title="Lock"
        keys={opt.locks}
        options={items.filter(free)}
        tone="gold"
        removeLabel={(n) => `Unlock ${n}`}
        disabled={disabled}
        onAdd={(k) => set({ locks: [...opt.locks, k] })}
        onRemove={(k) => set({ locks: opt.locks.filter((x) => x !== k) })}
        nameOf={nameOf}
      />
      <ItemPicker
        label="Exclude an item"
        title="Exclude"
        keys={opt.excludes}
        options={items.filter(free)}
        tone="danger"
        removeLabel={(n) => `Allow ${n}`}
        disabled={disabled}
        onAdd={(k) => set({ excludes: [...opt.excludes, k] })}
        onRemove={(k) => set({ excludes: opt.excludes.filter((x) => x !== k) })}
        nameOf={nameOf}
      />
    </div>
  );
}

interface PickerProps {
  label: string;
  title: string;
  keys: string[];
  options: Item[];
  tone: 'gold' | 'danger';
  removeLabel(name: string): string;
  disabled?: boolean;
  onAdd(key: string): void;
  onRemove(key: string): void;
  nameOf(key: string): string;
}

/** A select that adds an item, and the chosen items as chips with a remove button. */
function ItemPicker({ label, title, keys, options, tone, removeLabel, disabled, onAdd, onRemove, nameOf }: PickerProps) {
  return (
    <div className={`${css.field} ${css.pickerField}`}>
      <span className={css.fieldLabel} aria-hidden="true">{title}</span>
      <div className={css.inline}>
        <select
          className={css.select}
          aria-label={label}
          value=""
          disabled={disabled}
          onChange={(e) => {
            if (e.target.value) onAdd(e.target.value);
          }}
        >
          <option value="">{label}&hellip;</option>
          {options.map((i) => (
            <option key={i.key} value={i.key}>{i.name}</option>
          ))}
        </select>
        {keys.map((k) => (
          <span key={k} className={css.picked}>
            <Chip tone={tone}>{nameOf(k)}</Chip>
            <button type="button" className={css.unpick} aria-label={removeLabel(nameOf(k))} disabled={disabled} onClick={() => onRemove(k)}>
              <span aria-hidden="true">&times;</span>
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

interface NumberFieldProps {
  label: string;
  value: number | null;
  min: number;
  max: number;
  step?: number;
  /** An empty field commits null (otherwise it snaps back on blur). */
  allowEmpty?: boolean;
  onCommit(n: number | null): void;
  id?: string;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
}

/**
 * A number input that keeps what is being typed: a value in range is committed at once, anything else waits for blur,
 * where it is clamped (or cleared, with `allowEmpty`). Typing "15" never passes through a clamped "3".
 */
export function NumberField({ label, value, min, max, step = 1, allowEmpty, onCommit, id, className, placeholder, disabled }: NumberFieldProps) {
  const shown = value === null ? '' : String(value);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const commit = (raw: string, final: boolean) => {
    if (raw.trim() === '') {
      if (allowEmpty) onCommit(null);
      else if (final) setText(shown);
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      if (final) setText(shown);
      return;
    }
    if (n >= min && n <= max) onCommit(n);
    else if (final) {
      const c = Math.min(max, Math.max(min, n));
      onCommit(c);
      setText(String(c));
    }
  };
  return (
    <input
      id={id}
      type="number"
      inputMode="numeric"
      className={className}
      aria-label={label}
      placeholder={placeholder}
      min={min}
      max={max}
      step={step}
      value={text}
      disabled={disabled}
      onChange={(e) => {
        setText(e.target.value);
        commit(e.target.value, false);
      }}
      onBlur={(e) => commit(e.target.value, true)}
    />
  );
}
