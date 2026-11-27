import { useEffect, useMemo, useState } from 'react';
import { STAGES, type BuildWindow, type Stage } from '@dbm/builds';
import type { CommunityBuild } from '@dbm/schema';
import { useData } from '../data/dataset';
import { useToast } from '../components/toast';
import type { AppAction, BuildState } from '../state/build';
import { BuildCard } from './BuildCard';
import { StageStrip, type PickState } from './StageStrip';
import { buildName, rememberBuilds, stageState } from './open';
import { useCommunityBuilds } from './source';
import { stageSettings, useLateSummary } from './useStages';
import s from '../styles/ui.module.css';

interface Props {
  heroId: number;
  left: BuildState;
  dispatch: (a: AppAction) => void;
  /** Called after a stage is opened, so the page can switch back to My build. */
  onOpened: () => void;
}

interface Pick {
  build: CommunityBuild;
  stage: Stage;
}

const DAYS: BuildWindow = { kind: 'days', days: 14 };

function minutesAgo(at: number): number {
  return Math.max(0, Math.round((Date.now() - at) / 60000));
}

export default function CommunityPanel({ heroId, left, dispatch, onOpened }: Props) {
  const { dataset, heroById } = useData();
  const toast = useToast();
  const [sincePatch, setSincePatch] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [picks, setPicks] = useState<Pick[]>([]);

  const buildWindow = useMemo<BuildWindow>(
    () => (sincePatch ? { kind: 'sincePatch', sinceIso: `${dataset.meta.gameUpdate}T00:00:00Z` } : DAYS),
    [sincePatch, dataset.meta.gameUpdate],
  );
  const state = useCommunityBuilds(heroId, buildWindow);
  const settings = useMemo(
    () => stageSettings(left, dataset),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dataset, left.conditions, left.combat, left.target],
  );
  const late = useLateSummary(state.builds, settings);
  const ready = state.status === 'ready';
  useEffect(() => {
    if (ready) rememberBuilds(state.builds);
  }, [ready, state.builds]);

  const heroName = heroById.get(heroId)?.name ?? '';
  const snapshot = ready && state.source.kind === 'snapshot';
  const shownBuilds = ready ? state.builds : [];

  const open = (build: CommunityBuild, stage: Stage) => {
    const next = stageState(dataset, build, stage, settings);
    dispatch({ type: 'build', side: 'left', action: { type: 'load', state: next } });
    toast(`Loaded ${buildName(build)} (${STAGES.find((x) => x.id === stage.id)?.label ?? stage.id}). Edit freely; the community build isn't changed.`);
    onOpened();
  };

  const pickState = (build: CommunityBuild): PickState => ({
    picking,
    isPicked: (st) => picks.some((p) => p.build.id === build.id && p.stage.id === st.id),
    onPick: (st) =>
      setPicks((cur) => {
        const has = cur.some((p) => p.build.id === build.id && p.stage.id === st.id);
        if (has) return cur.filter((p) => !(p.build.id === build.id && p.stage.id === st.id));
        return [...cur, { build, stage: st }].slice(-2);
      }),
  });

  const compare = () => {
    const [a, b] = picks;
    if (!a || !b) return;
    dispatch({
      type: 'replace',
      state: {
        mode: 'compare',
        left: stageState(dataset, a.build, a.stage, settings),
        right: stageState(dataset, b.build, b.stage, settings),
      },
    });
  };
  const stopPicking = () => {
    setPicking(false);
    setPicks([]);
  };

  const useDays = (
    <button className={s.btn} onClick={() => setSincePatch(false)}>Use last 14 days</button>
  );

  return (
    <section className={s.panel} aria-label="Community builds">
      <div className={s.row}>
        <h2 className={s.grow} style={{ margin: 0 }}>Community builds &middot; {heroName}</h2>
        {ready && state.source.kind === 'live' ? <span>Live &middot; updated {minutesAgo(state.source.fetchedAt)} min ago</span> : null}
        {ready && state.source.kind === 'snapshot' ? (
          <span>Snapshot from {state.source.fetchedAt.slice(0, 10)}</span>
        ) : null}
        {ready && state.source.kind === 'error' ? (
          <span role="alert">
            Couldn&apos;t load community builds. <button className={s.btn} onClick={state.retry}>Retry</button>
          </span>
        ) : null}
        {!ready ? <span className={s.muted}>Loading&hellip;</span> : null}
      </div>
      <div className={`${s.row} ${s.small}`} style={{ margin: '8px 0 12px' }}>
        <label>
          Window{' '}
          <select
            className={s.input}
            value={sincePatch ? 'patch' : 'days'}
            disabled={snapshot}
            onChange={(e) => setSincePatch(e.target.value === 'patch')}
          >
            <option value="days">Last 14 days</option>
            <option value="patch">Since patch</option>
          </select>
        </label>
        {snapshot ? <span className={s.muted}>The snapshot only covers the last 14 days.</span> : null}
        <span className={`${s.grow} ${s.muted}`} style={{ textAlign: 'right' }}>
          Community builds and win rates from <a href="https://deadlock-api.com" target="_blank" rel="noreferrer">deadlock-api.com</a> (in-game build browser and match data).
        </span>
      </div>

      {sincePatch && ready && state.builds.length < 3 ? (
        <div className={s.notice} role="status">
          <span>Few builds have enough matches since the patch ({dataset.meta.gameUpdate}).</span>
          {useDays}
        </div>
      ) : null}

      {picking ? (
        <div className={s.notice} role="status">
          <span>Pick two stages, from any builds ({picks.length} of 2).</span>
          <span className={s.row}>
            <button className={`${s.btn} ${s.btnPrimary}`} disabled={picks.length < 2} onClick={compare}>Compare these two</button>
            <button className={s.btn} onClick={stopPicking}>Cancel</button>
          </span>
        </div>
      ) : null}

      {!ready ? (
        <ul className={s.buildList} aria-busy="true">
          {[0, 1, 2].map((i) => <li key={i} className={`${s.buildRow} ${s.skeleton}`} />)}
        </ul>
      ) : (
        <ul className={s.buildList}>
          {shownBuilds.map((b) => (
            <BuildCard
              key={b.id}
              build={b}
              expanded={openId === b.id}
              late={late[b.id]}
              onToggle={() => setOpenId(openId === b.id ? null : b.id)}
              onCompare={() => (picking ? stopPicking() : setPicking(true))}
            >
              <StageStrip build={b} settings={settings} pick={pickState(b)} onOpen={(st) => open(b, st)} />
            </BuildCard>
          ))}
          {state.failedIds.map((id) => (
            <li key={`f${id}`} className={`${s.buildRow} ${s.muted}`}>couldn&apos;t load this build</li>
          ))}
        </ul>
      )}
      {ready && shownBuilds.length === 0 && state.failedIds.length === 0 && state.source.kind !== 'error' ? (
        <p className={s.muted}>
          No builds with enough matches for {heroName} in this window. {sincePatch ? useDays : null}
        </p>
      ) : null}
    </section>
  );
}
