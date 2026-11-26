import type { Ability, AbilityState, BuildWarning } from '@dbm/schema';
import { useData } from '../data/dataset';
import { abilityPointsUsed, levelInfo } from '../state/build';
import type { BuildAction, BuildState } from '../state/build';
import { Img } from './Img';
import s from '../styles/ui.module.css';

const STATES: Array<{ value: AbilityState; label: string }> = [
  { value: 'locked', label: 'Locked' },
  { value: 0, label: 'Base' },
  { value: 1, label: 'T1' },
  { value: 2, label: 'T2' },
  { value: 3, label: 'T3' },
];

export function StatusBadge({ ability }: { ability: Ability }) {
  if (ability.modelStatus === 'curated') return null;
  if (ability.modelStatus === 'no_damage') return <span className={`${s.badge} ${s.badgeUtility}`}>utility</span>;
  return (
    <span className={`${s.badge} ${s.badgeApprox}`} title={ability.modelNotes ?? 'Automatically classified; numbers are approximate.'}>
      approximate
    </span>
  );
}

export function AbilitiesPanel({ build, dispatch, warnings = [] }: { build: BuildState; dispatch: (a: BuildAction) => void; warnings?: BuildWarning[] }) {
  const { dataset, heroByKey, abilityByKey } = useData();
  const hero = build.heroKey ? heroByKey.get(build.heroKey) : undefined;
  if (!hero) return null;
  const lvl = levelInfo(dataset, build.boons);
  const used = abilityPointsUsed(dataset, build);
  const availPoints = lvl?.abilityPoints ?? 0;
  const availUnlocks = lvl?.abilityUnlocks ?? 0;
  const pointsOver = warnings.some((w) => w.code === 'ability_points_exceeded');
  const unlocksOver = warnings.some((w) => w.code === 'ability_unlocks_exceeded');
  return (
    <section className={s.panel} aria-label="Abilities">
      <h2>
        Abilities
        <span className={`${s.muted} ${s.small}`} style={{ fontWeight: 400 }}>
          Ability points used <span className={pointsOver ? s.diffNeg : ''}>{used.points}</span> / available {availPoints}
          {' '}&middot; unlocks used <span className={unlocksOver ? s.diffNeg : ''}>{used.unlocks}</span> / available {availUnlocks}
        </span>
      </h2>
      <div className={s.abilityGrid}>
        {hero.abilityKeys.map((key, i) => {
          const ab = abilityByKey.get(key);
          if (!ab) return null;
          const st = build.abilities[i] ?? 'locked';
          return (
            <div key={key} className={s.abilityCard} data-testid={`ability-${key}`}>
              <div className={s.abilityHead}>
                {ab.image ? <Img src={ab.image} name={ab.name} width={40} /> : null}
                <strong className={s.grow}>{ab.name}</strong>
                {ab.isUltimate ? <span className={s.ultMark}>Ultimate</span> : null}
                <StatusBadge ability={ab} />
              </div>
              <div className={s.seg} role="group" aria-label={`${ab.name} state`}>
                {STATES.map((o) => (
                  <button
                    key={String(o.value)}
                    aria-pressed={st === o.value}
                    onClick={() => dispatch({ type: 'setAbility', slot: i as 0 | 1 | 2 | 3, state: o.value })}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              {ab.description ? <div className={`${s.small} ${s.muted}`}>{ab.description}</div> : null}
              <ol className={s.tierList}>
                {ab.upgrades.map((u, t) => (
                  <li key={u.tier} className={st !== 'locked' && st >= t + 1 ? s.tierOn : ''}>
                    <strong>T{u.tier}</strong> ({u.cost} pt{u.cost > 1 ? 's' : ''}): {u.description ?? summariseDeltas(ab, t)}
                  </li>
                ))}
              </ol>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const words = (key: string) => key.replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
const n = (v: number) => String(Number(v.toFixed(2)));

function unitSuffix(ab: Ability, key: string): string {
  const unit = ab.props[key]?.unit;
  switch (unit) {
    case 'percent': return '%';
    case 'seconds': return 's';
    case 'meters': return 'm';
    case 'per_second': return '/s';
    case 'meters_per_second': return ' m/s';
    case undefined:
      if (/Percent|Pct/.test(key)) return '%';
      if (/Duration|Delay|Cooldown|Time$/.test(key)) return 's';
      if (/Radius|Range|Distance/.test(key)) return 'm';
      return '';
    default: return '';
  }
}

export function summariseDeltas(ab: Ability, t: number): string {
  const u = ab.upgrades[t];
  if (!u) return '';
  const parts: string[] = [];
  for (const [k, d] of Object.entries(u.deltas)) {
    // Sentinel entries for charge cooldowns on abilities that have no such prop are dropped.
    if (!ab.props[k] && (/CooldownBetweenCharge$/.test(k) || (d.value === 0 && d.scales.length === 0))) continue;
    const label = ab.props[k]?.label ?? words(k);
    const bits: string[] = [];
    if (d.op === 'multiply') bits.push(`\u00d7${n(d.value)}`);
    else if (d.value !== 0 || d.scales.length === 0) bits.push(`${d.value > 0 ? '+' : d.value < 0 ? '\u2212' : ''}${n(Math.abs(d.value))}${unitSuffix(ab, k)}`);
    for (const sc of d.scales) bits.push(`+${n(sc.coef)} \u00d7 ${sc.type === 'spirit' ? 'spirit power' : sc.type.replace(/_/g, ' ')}`);
    parts.push(`${label} ${bits.join(' ')}`);
  }
  return parts.length ? parts.join(', ') : 'No listed change';
}
