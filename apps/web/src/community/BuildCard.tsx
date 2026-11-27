import type { CommunityBuild } from '@dbm/schema';
import type { LateInfo } from './useStages';
import { fmt } from '../format';
import { ApproximateBadge } from '../components/Results';
import { buildName, languageLabel } from './open';
import s from '../styles/ui.module.css';

interface Props {
  build: CommunityBuild;
  expanded: boolean;
  /** undefined while computing, null when it can't be computed. */
  late: LateInfo | null | undefined;
  onToggle(): void;
  onCompare(): void;
  children?: React.ReactNode;
}

const shortDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function BuildCard({ build, expanded, late, onToggle, onCompare, children }: Props) {
  const st = build.stats;
  const winPct = st && st.matches > 0 ? `${((st.wins / st.matches) * 100).toFixed(1)}%` : null;
  // The whole header expands or collapses the stages. Its buttons, links and badge keep their own behaviour.
  // The stages button stays as the keyboard-accessible control.
  const onHeadClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a, [role="tooltip"], [data-no-toggle]')) return;
    onToggle();
  };
  return (
    <li className={s.buildRow} data-testid={`build-row-${build.id}`}>
      <div className={`${s.buildHead} ${s.buildHeadClickable}`} onClick={onHeadClick}>
        <div className={s.buildTitle}>
          <strong className={s.buildName}>{buildName(build)}</strong>
          <span className={s.chip} title="Language">{languageLabel(build.language)}</span>
        </div>
        <div className={`${s.small} ${s.muted} ${s.num}`}>
          {st ? <>{st.matches.toLocaleString('en-US')} matches</> : 'no match data'}
          {winPct ? <> &middot; {winPct} win</> : null} {build.favorites > 0 ? <> &middot; &#9733; {build.favorites}</> : null} &middot; {shortDate(build.updatedAt)}
        </div>
        {build.description ? <p className={s.buildDesc}>{build.description}</p> : null}
        <div className={s.row}>
          <span className={s.small} data-testid="late-summary">
            Late:{' '}
            {late === undefined ? '…' : late === null ? '—' : <>{fmt(late.summary.weaponDps, 0)} DPS &middot; {fmt(late.summary.fullComboDamage, 0)} combo</>}
          </span>
          {late?.approximate ? <span data-no-toggle><ApproximateBadge assumptions={late.assumptions} /></span> : null}
          <span className={s.grow} />
          <button className={s.btn} aria-expanded={expanded} onClick={onToggle}>
            {expanded ? '▾' : '▸'} stages
          </button>
          {expanded ? <button className={s.btn} onClick={onCompare}>Compare…</button> : null}
        </div>
      </div>
      {expanded ? children : null}
    </li>
  );
}
