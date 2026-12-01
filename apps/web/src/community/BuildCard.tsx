import type { CommunityBuild } from '@dbm/schema';
import type { LateInfo } from './useStages';
import { fmt } from '../format';
import { ApproximateBadge } from '../components/Results';
import { buildName, languageLabel } from './open';
import { Button, Chip } from '../ui';
import css from './BuildCard.module.css';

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
  const winNum = st && st.matches > 0 ? Math.round((st.wins / st.matches) * 1000) / 10 : null;
  return (
    <li className={css.row} data-testid={`build-row-${build.id}`}>
      <div className={css.head} onClick={onHeadClick}>
        <div className={css.title}>
          <strong className={css.name}>{buildName(build)}</strong>
          <Chip title="Language">{languageLabel(build.language)}</Chip>
        </div>
        <div className={css.win}>
          <span className={css.winText}>
            {st ? <>{st.matches.toLocaleString('en-US')} matches</> : 'no match data'}
            {winPct ? <> &middot; {winPct} win</> : null}
          </span>
          {winNum !== null ? (
            <div className={css.bar} role="meter" aria-label="Win rate" aria-valuemin={0} aria-valuemax={100} aria-valuenow={winNum}>
              <div className={css.fill} data-testid="winrate-fill" style={{ width: `${winNum}%` }} />
              <span className={css.mid} aria-hidden="true" />
            </div>
          ) : null}
          <span className={css.meta}>
            {build.favorites > 0 ? <>&#9733; {build.favorites} &middot; </> : null}
            {shortDate(build.updatedAt)}
          </span>
        </div>
        <div className={css.late}>
          <span data-testid="late-summary">
            Late:{' '}
            {late === undefined ? '…' : late === null ? '—' : <>{fmt(late.summary.weaponDps, 0)} weapon DPS &middot; {fmt(late.summary.fullComboDamage, 0)} combo</>}
          </span>
          {late?.approximate ? <span data-no-toggle><ApproximateBadge assumptions={late.assumptions} /></span> : null}
        </div>
        <div className={css.actions}>
          <Button size="sm" aria-expanded={expanded} onClick={onToggle} icon={expanded ? '▾' : '▸'}>
            stages
          </Button>
          {expanded ? <Button size="sm" onClick={onCompare}>Compare…</Button> : null}
        </div>
        {build.description ? <p className={css.desc}>{build.description}</p> : null}
      </div>
      {expanded ? children : null}
    </li>
  );
}
