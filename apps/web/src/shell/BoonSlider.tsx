import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { BuildReport, Hero } from '@dbm/schema';
import { StatChip } from '../components/Results';
import { useData } from '../data/dataset';
import { fmt, fmtInt } from '../format';
import { levelInfo, MAX_BOONS } from '../state/build';
import type { BuildAction, BuildState } from '../state/build';
import { cx } from '../ui/cx';
import css from './Shell.module.css';

interface Props {
  hero: Hero;
  build: BuildState;
  dispatch: (a: BuildAction) => void;
  /** Engine report; the spirit power shown is the engine's value. */
  report?: BuildReport | null;
  /** Compact: for compare columns. */
  compact?: boolean;
}

/** Level (boons) slider with souls and spirit power. Used in the hero banner and in each compare column. */
export function BoonSlider({ hero, build, dispatch, report, compact = false }: Props) {
  const { dataset } = useData();
  const id = useId();
  const lvl = levelInfo(dataset, build.boons);
  const spiritFromBoons = (lvl?.boons ?? build.boons) * hero.perBoon.spiritPower;
  const fill = `${(build.boons / MAX_BOONS) * 100}%`;
  return (
    <div className={cx(css.boonBox, compact && css.boonCompact)} data-testid="boon-box">
      <div className={css.boonHead}>
        <label htmlFor={id} className={css.boonLevel}>
          Level <strong className={css.boonNum}>{build.boons}</strong>
          <span className={css.boonOf}> of {MAX_BOONS}</span>
        </label>
        <span className={css.boonMeta}>
          <span><strong>{fmtInt(lvl?.souls ?? 0)}</strong> souls</span>
          <span aria-hidden="true" className={css.dot}>&#9670;</span>
          {report ? (
            <StatChip label="Spirit power" stat={report.stats.spirit_power} />
          ) : (
            <span>Spirit power (boons) {fmt(spiritFromBoons)}</span>
          )}
        </span>
      </div>
      <input
        id={id}
        className={css.range}
        style={{ '--fill': fill } as CSSProperties}
        type="range"
        min={0}
        max={MAX_BOONS}
        step={1}
        value={build.boons}
        aria-valuetext={`Level ${build.boons}, ${fmtInt(lvl?.souls ?? 0)} souls`}
        onChange={(e) => dispatch({ type: 'setBoons', boons: Number(e.target.value) })}
      />
    </div>
  );
}
