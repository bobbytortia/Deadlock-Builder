import { useId } from 'react';
import type { ReactNode } from 'react';
import type { BuildReport, Hero } from '@dbm/schema';
import { OriginLabel } from '../components/BuilderHeader';
import type { BuildAction, BuildState } from '../state/build';
import { BoonSlider } from './BoonSlider';
import css from './Shell.module.css';

interface Props {
  hero: Hero;
  build: BuildState;
  dispatch: (a: BuildAction) => void;
  report?: BuildReport | null;
  /** The primary tabs, along the bottom edge. */
  tabs: ReactNode;
}

/** Hero name, level slider and the primary tabs, over the hero's card art (blurred and darkened). */
export function HeroBanner({ hero, build, dispatch, report, tabs }: Props) {
  const titleId = useId();
  const art = hero.images.card;
  return (
    <section className={css.banner} aria-labelledby={titleId} data-testid="hero-banner">
      <div className={css.bannerBg} aria-hidden="true" data-testid="banner-bg">
        {art ? <img data-banner-art="" className={css.bannerArt} src={art} alt="" decoding="async" /> : null}
        <div className={css.bannerScrim} />
        {/* the sharp art, faded in on the right on wide screens */}
        {art ? <img className={css.bannerPortrait} src={art} alt="" decoding="async" /> : null}
      </div>
      <div className={css.bannerInner} data-testid="banner-inner">
        <div className={css.bannerTop}>
          <div className={css.identity}>
            <h1 id={titleId} className={css.heroName}>{hero.name}</h1>
            <span className={css.nameRule} aria-hidden="true">
              <span className={css.dot}>&#9670;</span>
            </span>
            {build.origin ? <OriginLabel origin={build.origin} /> : null}
          </div>
          <BoonSlider hero={hero} build={build} dispatch={dispatch} report={report} />
        </div>
        <div className={css.bannerTabs}>{tabs}</div>
      </div>
    </section>
  );
}
