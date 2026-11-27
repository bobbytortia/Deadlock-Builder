import { useId } from 'react';
import type { ReactNode } from 'react';
import type { BuildReport } from '@dbm/schema';
import { useData } from '../data/dataset';
import { fmt, fmtInt } from '../format';
import { STAGES } from '@dbm/builds';
import { useOriginName } from '../community/useOriginName';
import { levelInfo, MAX_BOONS } from '../state/build';
import type { BuildAction, BuildState } from '../state/build';
import { Img } from './Img';
import { StatChip } from './Results';
import s from '../styles/ui.module.css';

interface Props {
  build: BuildState;
  dispatch: (a: BuildAction) => void;
  onChangeHero?: () => void;
  extra?: ReactNode;
  /** Engine report; the spirit power shown is the engine's value. */
  report?: BuildReport | null;
}

function OriginLabel({ origin }: { origin: NonNullable<BuildState['origin']> }) {
  const name = useOriginName(origin);
  const stage = STAGES.find((x) => x.id === origin.s)?.label ?? origin.s;
  return (
    <div className={`${s.originLabel} ${s.muted}`} data-testid="origin-label">
      {origin.edited ? 'Started from' : 'Based on'} community build
      {': '}
      <strong>{name !== null ? `${name} · ${stage}` : stage}</strong>
    </div>
  );
}

/** Hero identity and the boon slider. Shared by the builder and each compare column. */
export function BuilderHeader({ build, dispatch, onChangeHero, extra, report }: Props) {
  const { dataset, heroByKey } = useData();
  const boonId = useId();
  const hero = build.heroKey ? heroByKey.get(build.heroKey) : undefined;
  if (!hero) return null;
  const lvl = levelInfo(dataset, build.boons);
  const spiritFromBoons = (lvl?.boons ?? build.boons) * hero.perBoon.spiritPower;
  return (
    <header className={s.header}>
      <div className={s.headerHero}>
        {hero.images.icon ? <Img src={hero.images.icon} name={hero.name} width={48} /> : null}
        <h1>{hero.name}</h1>
        {onChangeHero ? <button className={s.btn} onClick={onChangeHero}>Change hero</button> : null}
      </div>
      <div className={s.boonBox}>
        <label htmlFor={boonId}>
          Level <strong>{build.boons}</strong> of {MAX_BOONS}
          <span className={s.muted}>
            {' '}&middot; {fmtInt(lvl?.souls ?? 0)} souls &middot;{' '}
          </span>
          {report ? (
            <StatChip label="Spirit power" stat={report.stats.spirit_power} />
          ) : (
            <span className={s.muted}>Spirit power (boons) {fmt(spiritFromBoons)}</span>
          )}
        </label>
        <input
          id={boonId}
          className={s.slider}
          type="range"
          min={0}
          max={MAX_BOONS}
          step={1}
          value={build.boons}
          onChange={(e) => dispatch({ type: 'setBoons', boons: Number(e.target.value) })}
        />
      </div>
      {extra}
      {build.origin ? <OriginLabel origin={build.origin} /> : null}
    </header>
  );
}
