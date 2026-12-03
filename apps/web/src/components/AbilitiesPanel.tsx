import type { Ability, BuildWarning } from '@dbm/schema';
import { useData } from '../data/dataset';
import { abilityPointsUsed, levelInfo } from '../state/build';
import type { BuildAction, BuildState } from '../state/build';
import { AbilityCard } from '../ui/AbilityCard';
import { Badge } from '../ui/Badge';
import badgeCss from '../ui/Badge.module.css';
import { cx } from '../ui/cx';
import { Panel, PanelHeader } from '../ui/Panel';
import { Tooltip } from '../ui/Tooltip';
import css from './AbilitiesPanel.module.css';

export function StatusBadge({ ability }: { ability: Ability }) {
  if (ability.modelStatus === 'curated') return null;
  if (ability.modelStatus === 'no_damage') return <Badge kind="utility" />;
  // The approximate pill, with the model notes (why it's approximate) as its tooltip.
  return (
    <Tooltip content={ability.modelNotes ?? 'Automatically classified; numbers are approximate.'}>
      <span className={cx(badgeCss.badge, badgeCss.approximate)} data-badge="approximate">approximate</span>
    </Tooltip>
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
    <Panel label="Abilities">
      <PanelHeader
        title="Abilities"
        meta={
          <>
            Ability points used <span className={cx(css.count, pointsOver && css.over)}>{used.points}</span> / available {availPoints}
            {' '}&middot; unlocks used <span className={cx(css.count, unlocksOver && css.over)}>{used.unlocks}</span> / available {availUnlocks}
          </>
        }
      />
      <div className={css.grid}>
        {hero.abilityKeys.map((key, i) => {
          const ab = abilityByKey.get(key);
          if (!ab) return null;
          const st = build.abilities[i] ?? 'locked';
          return (
            <AbilityCard
              key={key}
              data-testid={`ability-${key}`}
              name={ab.name}
              image={ab.image}
              state={st}
              ultimate={ab.isUltimate}
              maxTier={ab.upgrades.length || 3}
              badges={ab.modelStatus !== 'curated' ? <StatusBadge ability={ab} /> : undefined}
              onChange={(state) => dispatch({ type: 'setAbility', slot: i as 0 | 1 | 2 | 3, state })}
            >
              {ab.description ? <p className={css.desc}>{ab.description}</p> : null}
              <ol className={css.tierList}>
                {ab.upgrades.map((u, t) => (
                  <li key={u.tier} className={st !== 'locked' && st >= t + 1 ? css.tierOn : undefined}>
                    <span className={css.tierTag}>T{u.tier}</span>
                    <span>
                      <span className={css.cost}>({u.cost} pt{u.cost > 1 ? 's' : ''})</span> {u.description ?? summariseDeltas(ab, t)}
                    </span>
                  </li>
                ))}
              </ol>
            </AbilityCard>
          );
        })}
      </div>
    </Panel>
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
    for (const sc of d.scales) {
      const what = sc.type === 'spirit' ? 'spirit power' : sc.type.replace(/_/g, ' ');
      // A6 (S8): a scale with multiply scales the existing coefficient of its type (shown only under an 'add' delta; a
      // 'multiply' delta already scales every coefficient by its value)
      if (sc.multiply) { if (d.op === 'add') bits.push(`${what} scaling \u00d7${n(sc.coef)}`); }
      else bits.push(`+${n(sc.coef)} \u00d7 ${what}`);
    }
    parts.push(`${label} ${bits.join(' ')}`);
  }
  return parts.length ? parts.join(', ') : 'No listed change';
}
