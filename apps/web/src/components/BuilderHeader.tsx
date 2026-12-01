import type { ReactNode } from 'react';
import type { BuildReport } from '@dbm/schema';
import { useData } from '../data/dataset';
import { STAGES } from '@dbm/builds';
import { useOriginName } from '../community/useOriginName';
import type { BuildAction, BuildState } from '../state/build';
import { BoonSlider } from '../shell/BoonSlider';
import { Button } from '../ui/Button';
import { Img } from './Img';
import s from '../styles/ui.module.css';

interface Props {
  build: BuildState;
  dispatch: (a: BuildAction) => void;
  onChangeHero?: () => void;
  extra?: ReactNode;
  /** Engine report; the spirit power shown is the engine's value. */
  report?: BuildReport | null;
}

export function OriginLabel({ origin }: { origin: NonNullable<BuildState['origin']> }) {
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

/** Hero identity and the level slider for one compare column. (The builder uses the hero banner instead.) */
export function BuilderHeader({ build, dispatch, onChangeHero, extra, report }: Props) {
  const { heroByKey } = useData();
  const hero = build.heroKey ? heroByKey.get(build.heroKey) : undefined;
  if (!hero) return null;
  return (
    <header className={s.header}>
      <div className={s.headerHero}>
        {hero.images.icon ? <Img src={hero.images.icon} name={hero.name} width={44} /> : null}
        <h2 className={s.headerName}>{hero.name}</h2>
        {onChangeHero ? <Button size="sm" onClick={onChangeHero}>Change hero</Button> : null}
      </div>
      <BoonSlider hero={hero} build={build} dispatch={dispatch} report={report} compact />
      {extra}
      {build.origin ? <OriginLabel origin={build.origin} /> : null}
    </header>
  );
}
