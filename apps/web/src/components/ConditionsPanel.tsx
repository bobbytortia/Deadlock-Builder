import type { ConditionDef, PropMap, ValueRef } from '@dbm/schema';
import { useData } from '../data/dataset';
import type { DatasetIndex } from '../data/dataset';
import type { BuildAction, BuildState } from '../state/build';
import s from '../styles/ui.module.css';

export interface ApplicableCondition {
  def: ConditionDef;
  owner: string | null;
  props: PropMap;
}

function resolveMax(ref: ValueRef, props: PropMap): number {
  if ('const' in ref) return Math.max(0, Math.floor(ref.const));
  return Math.max(0, Math.floor(props[ref.prop]?.value.base ?? 0));
}

/** Conditions that matter for this build: global ones, owned items', and unlocked abilities' (at or above the effect's minTier). */
export function applicableConditions(idx: DatasetIndex, build: BuildState): ApplicableCondition[] {
  const out: ApplicableCondition[] = idx.dataset.globalConditions.map((def) => ({ def, owner: null, props: {} }));
  for (const key of build.items) {
    const item = idx.itemByKey.get(key);
    if (item) for (const def of item.conditions) out.push({ def, owner: item.name, props: item.props });
  }
  const hero = build.heroKey ? idx.heroByKey.get(build.heroKey) : undefined;
  hero?.abilityKeys.forEach((key, i) => {
    const st = build.abilities[i] ?? 'locked';
    const ab = idx.abilityByKey.get(key);
    if (!ab || st === 'locked') return;
    for (const def of ab.conditions) {
      const refs = [...ab.damage, ...ab.modifiers].filter((e) => e.condition === def.id);
      const applies = refs.length === 0 || refs.some((e) => e.minTier <= st);
      if (applies) out.push({ def, owner: ab.name, props: ab.props });
    }
  });
  return out;
}

type ContextDef = Extract<ConditionDef, { kind: 'context' }>;

function contextThreshold(def: ContextDef, props: PropMap): number {
  return 'const' in def.threshold ? def.threshold.const : (props[def.threshold.prop]?.value.base ?? NaN);
}

/**
 * Same comparison the engine uses for context conditions (compute.ts condValue). The engine doesn't expose the
 * per-condition state yet; it could later, and this helper could then go.
 */
export function contextActive(def: ContextDef, x: number, props: PropMap): boolean {
  const t = contextThreshold(def, props);
  return def.op === 'lt' ? x < t : def.op === 'lte' ? x <= t : def.op === 'gt' ? x > t : x >= t;
}

const OP_WORDS = { lt: 'within', lte: 'within', gt: 'beyond', gte: 'beyond' } as const;
const HEALTH_WORDS = { lt: 'below', lte: 'at or below', gt: 'above', gte: 'at or above' } as const;

function contextReason(def: ContextDef, props: PropMap): string {
  const t = contextThreshold(def, props);
  const n = Number.isNaN(t) ? '?' : String(Math.round(t * 100) / 100);
  return def.source === 'distance' ? `target ${OP_WORDS[def.op]} ${n} m` : `target health ${HEALTH_WORDS[def.op]} ${n}%`;
}

export function ConditionsPanel({ build, dispatch }: { build: BuildState; dispatch: (a: BuildAction) => void }) {
  const idx = useData();
  const list = applicableConditions(idx, build);
  return (
    <section className={s.panel} aria-label="Conditions">
      <h2>Conditions</h2>
      {list.length === 0 ? <p className={s.muted}>No conditions apply to this build.</p> : null}
      {list.map(({ def, owner, props }) => {
        if (def.kind === 'context') {
          // Derived from the combat distance / target health; never user input, so read-only.
          const x = def.source === 'distance' ? build.combat.distanceMeters : build.target.currentHealthPct;
          const on = contextActive(def, x, props);
          return (
            <div key={def.id} className={s.condRow} data-testid={`cond-${def.id}`}>
              <span>{def.label}: <strong>{on ? 'active' : 'inactive'}</strong> <span className={s.muted}>({contextReason(def, props)})</span></span>
              {owner ? <span className={`${s.muted} ${s.small}`}>({owner})</span> : null}
            </div>
          );
        }
        const current = build.conditions[def.id];
        return (
          <div key={def.id} className={s.condRow}>
            {def.kind === 'toggle' ? (
              <label className={s.row}>
                <input
                  type="checkbox"
                  checked={typeof current === 'boolean' ? current : def.default}
                  onChange={(e) => dispatch({ type: 'setCondition', id: def.id, value: e.target.checked })}
                />
                <span>{def.label}</span>
              </label>
            ) : (
              <StackStepper
                label={def.label}
                value={typeof current === 'number' ? current : def.default}
                max={def.kind === 'ability_slot' ? (def.allowUltimate === false ? 3 : 4) : resolveMax(def.max, props)}
                onChange={(v) => dispatch({ type: 'setCondition', id: def.id, value: v })}
              />
            )}
            {owner ? <span className={`${s.muted} ${s.small}`}>({owner})</span> : null}
          </div>
        );
      })}
    </section>
  );
}

function StackStepper({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(0, v)));
  return (
    <span className={s.stepper}>
      <button className={s.btn} aria-label={`Decrease ${label}`} onClick={() => set(value - 1)} disabled={value <= 0}>&minus;</button>
      <span aria-live="polite" className={s.num} style={{ minWidth: 40, textAlign: 'center' }}>{value} / {max}</span>
      <button className={s.btn} aria-label={`Increase ${label}`} onClick={() => set(value + 1)} disabled={value >= max}>+</button>
      <span>{label}</span>
    </span>
  );
}
