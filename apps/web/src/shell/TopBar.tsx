import type { ReactNode } from 'react';
import type { Hero } from '@dbm/schema';
import { Img } from '../components/Img';
import css from './Shell.module.css';

/** The wordmark is plain text in the display face: no logo. */
export function Wordmark() {
  return (
    <span className={css.wordmark}>
      <span className={css.wordA}>Deadlock</span> <span className={css.wordB}>Build Maker</span>
    </span>
  );
}

interface TopBarProps {
  /** The current hero; shows the switcher in the centre. */
  hero?: Hero;
  onChangeHero?: () => void;
  /** Controls on the right (Share, Compare). */
  actions?: ReactNode;
}

export function TopBar({ hero, onChangeHero, actions }: TopBarProps) {
  return (
    <header className={css.topBar}>
      <div className={css.topBarInner} data-testid="topbar-inner">
        <Wordmark />
        <div className={css.topCenter}>
          {hero && onChangeHero ? (
            <button type="button" className={css.switcher} onClick={onChangeHero} aria-label={`Change hero (current: ${hero.name})`}>
              <span className={css.switcherArt}>
                <Img src={hero.images.icon} name={hero.name} width={32} />
              </span>
              <span className={css.switcherName}>{hero.name}</span>
              <span className={css.switcherCaret} aria-hidden="true">&#9662;</span>
            </button>
          ) : null}
        </div>
        <div className={css.topActions}>{actions}</div>
      </div>
    </header>
  );
}
