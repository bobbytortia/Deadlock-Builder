import { conditionThreshold } from '@dbm/engine';
import type { ValueOwner } from '@dbm/engine';
import type { ConditionDef, PropMap, ValueRef } from '@dbm/schema';
import { useData } from '../data/dataset';
import type { DatasetIndex } from '../data/dataset';
import type { BuildAction, BuildState } from '../state/build';
import { IconButton } from '../ui/Button';
import { cx } from '../ui/cx';
import { Fold } from './Fold';
import css from './ConditionsPanel.module.css';

export interface ApplicableCondition {
  def: ConditionDef;
  owner: string | null;
  props: PropMap;
  /** What the condition's refs resolve against: the item (tier 0) or the ability at its bought tier; null for global ones. */
  at: ValueOwner | null;
}

/** A ref's base value (no scaling) for a stepper's maximum: a const, a prop's base, or the product of its factors' (M50). Missing props read `missing`. */
function baseOf(ref: ValueRef, props: PropMap, missing: number): number {
  if ('const' in ref) return ref.const;
  if ('product' in ref) return ref.product.reduce((a, f) => a * baseOf(f, props, missing), 1);
  return props[ref.prop]?.value.base ?? missing;
}

function resolveMax(ref: ValueRef, props: PropMap): number {
  return Math.max(0, Math.floor(baseOf(ref, props, 0)));
}

/** Conditions that matter for this build: global ones, owned items', and unlocked abilities' (at or above the effect's minTier). */
export function applicableConditions(idx: DatasetIndex, build: BuildState): ApplicableCondition[] {
  const out: ApplicableCondition[] = idx.dataset.globalConditions.map((def) => ({ def, owner: null, props: {}, at: null }));
  for (const key of build.items) {
    const item = idx.itemByKey.get(key);
    if (item) for (const def of item.conditions) out.push({ def, owner: item.name, props: item.props, at: { key: item.key, props: item.props, upgrades: [], state: 0 } });
  }
  const hero = build.heroKey ? idx.heroByKey.get(build.heroKey) : undefined;
  hero?.abilityKeys.forEach((key, i) => {
    const st = build.abilities[i] ?? 'locked';
    const ab = idx.abilityByKey.get(key);
    if (!ab || st === 'locked') return;
    for (const def of ab.conditions) {
      // M51: a row's percent bonuses carry their own condition and tier
      const refs = [...ab.damage, ...ab.modifiers, ...ab.damage.flatMap((p) => p.multipliers ?? [])].filter((e) => e.condition === def.id);
      const applies = refs.length === 0 || refs.some((e) => e.minTier <= st);
      if (applies) out.push({ def, owner: ab.name, props: ab.props, at: { key: ab.key, props: ab.props, upgrades: ab.upgrades, state: st } });
    }
  });
  return out;
}

type ContextDef = Extract<ConditionDef, { kind: 'context' }>;

/** The engine's threshold (conditionThreshold: the owner's upgrades up to its tier, zero spirit power, the build's boons). */
export function contextThreshold(def: ContextDef, at: ValueOwner | null, boons: number): number {
  return conditionThreshold(def.threshold, at, boons);
}

/**
 * Same comparison the engine uses for context conditions (compute.ts condValue), on the threshold from contextThreshold.
 * The engine's report doesn't expose the per-condition state; it could later, and this helper could then go.
 */
export function contextActive(def: ContextDef, x: number, t: number): boolean {
  return def.op === 'lt' ? x < t : def.op === 'lte' ? x <= t : def.op === 'gt' ? x > t : x >= t;
}

const OP_WORDS = { lt: 'within', lte: 'within', gt: 'beyond', gte: 'beyond' } as const;
const HEALTH_WORDS = { lt: 'below', lte: 'at or below', gt: 'above', gte: 'at or above' } as const;

function contextReason(def: ContextDef, t: number): string {
  const n = Number.isNaN(t) ? '?' : String(Math.round(t * 100) / 100);
  return def.source === 'distance' ? `target ${OP_WORDS[def.op]} ${n} m` : `target health ${HEALTH_WORDS[def.op]} ${n}%`;
}

interface ConditionsPanelProps {
  build: BuildState;
  dispatch: (a: BuildAction) => void;
  /** The panel is a fold; the builder starts it closed. */
  defaultOpen?: boolean;
}

export function ConditionsPanel({ build, dispatch, defaultOpen = true }: ConditionsPanelProps) {
  const idx = useData();
  const list = applicableConditions(idx, build);
  let active = 0;
  const rows = list.map(({ def, owner, props, at }) => {
    const ownerTag = owner ? <span className={css.owner}>{owner}</span> : null;
    if (def.kind === 'context') {
      // Derived from the combat distance / target health; never user input, so read-only.
      const x = def.source === 'distance' ? build.combat.distanceMeters : build.target.currentHealthPct;
      const t = contextThreshold(def, at, build.boons);
      const on = contextActive(def, x, t);
      if (on) active++;
      return (
        <div key={def.id} className={css.row} data-testid={`cond-${def.id}`}>
          <span className={css.main}>
            <span className={cx(css.dot, on && css.dotOn)} aria-hidden="true" />
            <span>
              {def.label}: <strong>{on ? 'active' : 'inactive'}</strong> <span className={css.reason}>({contextReason(def, t)})</span>
            </span>
          </span>
          {ownerTag}
        </div>
      );
    }
    const current = build.conditions[def.id];
    if (def.kind === 'toggle') {
      const checked = typeof current === 'boolean' ? current : def.default;
      if (checked) active++;
      return (
        <div key={def.id} className={css.row}>
          <label className={css.main}>
            <input
              className={css.check}
              type="checkbox"
              checked={checked}
              onChange={(e) => dispatch({ type: 'setCondition', id: def.id, value: e.target.checked })}
            />
            <span>{def.label}</span>
          </label>
          {ownerTag}
        </div>
      );
    }
    const value = typeof current === 'number' ? current : def.default;
    if (value > 0) active++;
    return (
      <div key={def.id} className={css.row}>
        <StackStepper
          label={def.label}
          value={value}
          max={def.kind === 'ability_slot' ? (def.allowUltimate === false ? 3 : 4) : resolveMax(def.max, props)}
          onChange={(v) => dispatch({ type: 'setCondition', id: def.id, value: v })}
        />
        {ownerTag}
      </div>
    );
  });
  const meta = list.length === 0 ? 'none apply' : `${active} of ${list.length} active`;
  return (
    <Fold title="Conditions" meta={meta} defaultOpen={defaultOpen}>
      {list.length === 0 ? <p className={css.empty}>No conditions apply to this build.</p> : <div className={css.list}>{rows}</div>}
    </Fold>
  );
}

function StackStepper({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(0, v)));
  return (
    <span className={css.stepper}>
      <IconButton label={`Decrease ${label}`} variant="default" size="sm" onClick={() => set(value - 1)} disabled={value <= 0}>&minus;</IconButton>
      <span aria-live="polite" className={css.value}>{value} / {max}</span>
      <IconButton label={`Increase ${label}`} variant="default" size="sm" onClick={() => set(value + 1)} disabled={value >= max}>+</IconButton>
      <span>{label}</span>
    </span>
  );
}
