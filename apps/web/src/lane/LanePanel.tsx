/**
 * The Lane tab (docs/specs/lane-mode.md §6–§8): pick a partner and one or two lane enemies, see who wins the trade without
 * items and with the suggested buy, and the items ranked for this lane with why lines and matchup win rates. Loaded lazily;
 * the recommender runs in a Web Worker (useLane). Display only: no damage maths here.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { dataOnly, MIN_GAMES, type BuildWindow, type Getter } from '@dbm/builds';
import { computeBuild } from '@dbm/engine';
import type { LaneRequest, LaneResult } from '@dbm/optimiser';
import type { BuildReport, Hero } from '@dbm/schema';
import { sincePatchWindow } from '../community/source';
import { Img } from '../components/Img';
import { reportAssumptions } from '../components/Results';
import { ShareButton } from '../components/ShareButton';
import { TWO_COLUMN_QUERY, useMediaQuery } from '../components/useMediaQuery';
import { assumptionInfo } from '../assumptions';
import { useData } from '../data/dataset';
import { fmt, fmtInt, fmtSigned } from '../format';
import { FULL_COMBO, SUSTAINED_INCL_PROCS } from '../labels';
import type { OptSettings } from '../optimiser/settings';
import { NumberField } from '../optimiser/SettingsBar';
import { DEFAULT_TARGET, emptyBuild, type AppState, type BuildState } from '../state/build';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ItemTile } from '../ui/ItemTile';
import { Panel, PanelHeader } from '../ui/Panel';
import { SectionTitle } from '../ui/SectionTitle';
import { Skeleton } from '../ui/Skeleton';
import { LANE_END, LaneTable, verdictText, type LaneEnemy } from './LaneTable';
import { loadLoadoutBuilds, type LoadoutBuilds } from './loadoutBuilds';
import { MAX_SOULS, MAX_WINDOW, MIN_SOULS, MIN_WINDOW, normaliseLane, toLaneRequest, type LaneSettings } from './settings';
import { useLane, type LaneWorkerLike } from './useLane';
import { useMatchups, type MatchupState } from './useMatchups';
import css from './LanePanel.module.css';

export interface LanePanelProps {
  hero: Hero;
  /** The Build tab's build: its conditions, distance and headshots are what the lane is scored under (not its target: R14). */
  left: BuildState;
  lane: LaneSettings;
  onLaneChange(l: LaneSettings): void;
  /** Load a build into the calculator (and show the Build tab). */
  onOpen(state: BuildState): void;
  /** Kept in the Copy link. */
  opt?: OptSettings;
  /** Tests pass a worker double and a match-data getter. */
  makeWorker?: () => LaneWorkerLike;
  get?: Getter;
}

/** The lane trade's and the recommender's own assumptions (docs/assumptions.md); the suggested build's are added to them. */
export const LANE_ASSUMPTIONS = ['A125', 'A126', 'A127', 'A128', 'A129', 'A130', 'A131', 'A132', 'A133'];

const DAYS: BuildWindow = { kind: 'days', days: 14 };

/**
 * The calculator state for the suggested build against enemy 1 alone: enemy 1's resolved max health, resists and crit
 * reduction as the target, at 100% current health (ruling R14, A132; youVsEnemy1 already says 100, set here too).
 */
export function openState(r: LaneResult): BuildState {
  const d = r.youVsEnemy1;
  const base = emptyBuild();
  return {
    ...base,
    heroKey: d.heroKey,
    boons: d.boons,
    abilities: [...d.abilities] as BuildState['abilities'],
    items: [...d.items],
    conditions: { ...(d.conditions ?? {}) },
    combat: { ...base.combat, ...d.combat },
    target: { ...DEFAULT_TARGET, ...d.target, currentHealthPct: 100 },
  };
}

interface PickProps {
  label: string;
  value: string | null;
  /** Heroes already in the match (yours and the other picks): a hero is unique in a match. */
  exclude: Array<string | null>;
  disabled?: boolean;
  onChange(k: string | null): void;
}

function HeroSelect({ label, value, exclude, disabled, onChange }: PickProps) {
  const { dataset, heroByKey } = useData();
  const heroes = useMemo(() => [...dataset.heroes].sort((a, b) => a.name.localeCompare(b.name)), [dataset]);
  const picked = value ? heroByKey.get(value) : undefined;
  return (
    <span className={css.pick}>
      {picked ? <Img src={picked.images.icon} name={picked.name} alt="" width={28} /> : null}
      <select
        className={css.select}
        aria-label={label}
        value={value ?? ''}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
      >
        <option value="">{label === 'Partner' ? 'No partner' : 'None'}</option>
        {heroes
          .filter((h) => h.key === value || !exclude.includes(h.key))
          .map((h) => (
            <option key={h.key} value={h.key}>{h.name}</option>
          ))}
      </select>
      {value ? (
        <button type="button" className={css.unpick} aria-label={`Clear ${label.toLowerCase()}`} title={`Clear ${label.toLowerCase()}`} onClick={() => onChange(null)}>
          &times;
        </button>
      ) : null}
    </span>
  );
}

function Verdict({ label, text, assumptions, testId }: { label: string; text: string; assumptions: string[]; testId: string }) {
  return (
    // a <div>, not a <p>: the badge's tooltip holds block content
    <div className={css.verdict} data-testid={testId}>
      <span className={css.verdictLabel}>{label}</span> <span>{text}</span> <Badge kind="approximate" assumptions={assumptions} />
    </div>
  );
}

export default function LanePanel({ hero, left, lane, onLaneChange, onOpen, opt, makeWorker, get }: LanePanelProps) {
  const idx = useData();
  const { dataset, heroByKey, itemByKey } = idx;
  const l = useMemo(() => normaliseLane(lane, hero.key), [lane, hero.key]);
  const set = (patch: Partial<LaneSettings>) => onLaneChange(normaliseLane({ ...l, ...patch }, hero.key));
  const [partner, e1, e2] = [l.partner, l.enemies[0], l.enemies[1]];
  const nameOf = (k: string) => heroByKey.get(k)?.name ?? k;
  const cards = !useMediaQuery(TWO_COLUMN_QUERY);

  // The partner's and enemies' loadouts: their most-played snapshot build. The snapshot (its own chunk) loads once an
  // enemy is picked, then every later pick is synchronous.
  const [snapshot, setSnapshot] = useState<LoadoutBuilds | null>(null);
  const need = e1 !== null;
  useEffect(() => {
    if (!need || snapshot) return;
    let live = true;
    void loadLoadoutBuilds(idx, dataset.heroes.map((h) => h.key)).then((b) => {
      if (live) setSnapshot(b);
    });
    return () => {
      live = false;
    };
  }, [need, snapshot, idx, dataset]);

  // not the Build tab's target: every lane victim is at 100% current health (ruling R14), so target edits never re-run the lane
  const { conditions, combat } = left;
  const req = useMemo(() => {
    if (!snapshot) return null;
    const keys = [partner, e1, e2].filter((k): k is string => k !== null);
    const builds = Object.fromEntries(keys.map((k) => [k, snapshot.builds[k] ?? null]));
    return toLaneRequest(
      { partner, enemies: [e1, e2], souls: l.souls, window: l.window },
      { ...emptyBuild(), heroKey: hero.key, conditions, combat },
      builds,
    );
  }, [snapshot, partner, e1, e2, l.souls, l.window, hero.key, conditions, combat]);
  const run = useLane(req, makeWorker);
  const result = req ? run.result : null;
  const running = run.status === 'running';
  // The request each shown result answers: useLane keeps the previous result on screen while a new pick runs, and Open
  // in calculator and Copy link must not pair that result with the new picks. A result is recorded against the request
  // current when it arrives (the newest request always wins in useLane).
  const answered = useRef(new WeakMap<LaneResult, LaneRequest>());
  if (run.status === 'done' && run.result && req && !answered.current.has(run.result)) answered.current.set(run.result, req);
  const resultReq = result ? (answered.current.get(result) ?? null) : null;
  const fresh = run.status === 'done' && resultReq !== null && resultReq === req;

  // Match data: same window rule as Community builds (since the patch, or the last 14 days).
  const [sincePatch, setSincePatch] = useState(true);
  const matchWindow = useMemo(() => (sincePatch ? sincePatchWindow(dataset.meta.gameUpdate) : DAYS), [sincePatch, dataset.meta.gameUpdate]);
  const enemies: LaneEnemy[] = [e1, e2]
    .filter((k): k is string => k !== null)
    .flatMap((k) => {
      const h = heroByKey.get(k);
      return h ? [{ key: k, id: h.id, name: h.name }] : [];
    });
  const matchups = useMatchups(hero.id, enemies.map((e) => e.id), matchWindow, get);

  // The suggested build against enemy 1 in the calculator (youVsEnemy1): its assumptions, and spec §2's two numbers, which
  // the Build tab shows after Open in calculator
  const vsEnemy1 = useMemo(() => {
    if (!result) return null;
    try {
      return computeBuild(dataset, result.youVsEnemy1);
    } catch {
      return null;
    }
  }, [dataset, result]);
  const buildAssumptions = vsEnemy1 ? reportAssumptions(vsEnemy1) : [];
  const assumptions = [...LANE_ASSUMPTIONS, ...buildAssumptions.filter((a) => !LANE_ASSUMPTIONS.includes(a))];

  const shareApp: AppState | null =
    result && fresh ? { mode: 'build', left: openState(result), right: emptyBuild(), ...(opt ? { opt } : {}), lane: l } : null;

  return (
    <section aria-label="Lane" className={css.panel}>
      <Panel label="Lane settings" className={css.settingsPanel}>
        <PanelHeader title={`Lane · ${hero.name}`} meta="distance, headshots and conditions come from the Build tab" />
        <div className={css.picks}>
          <span className={css.pickGroup}>
            <span className={css.fieldLabel}>With</span>
            <HeroSelect label="Partner" value={partner} exclude={[hero.key, e1, e2]} onChange={(k) => set({ partner: k })} />
          </span>
          <span className={css.pickGroup}>
            <span className={css.fieldLabel}>vs</span>
            <HeroSelect label="Enemy 1" value={e1} exclude={[hero.key, partner, e2]} onChange={(k) => set({ enemies: [k, e2] })} />
            <HeroSelect label="Enemy 2" value={e2} exclude={[hero.key, partner, e1]} disabled={e1 === null} onChange={(k) => set({ enemies: [e1, k] })} />
          </span>
        </div>
        <div className={css.numbers}>
          <label className={css.inlineLabel}>
            <span className={css.fieldLabel}>Souls</span>
            <NumberField label="Souls" className={css.number} min={MIN_SOULS} max={MAX_SOULS} step={100} value={l.souls} onCommit={(n) => set({ souls: n ?? l.souls })} />
          </label>
          <label className={css.inlineLabel}>
            <span className={css.fieldLabel}>Trade window</span>
            <NumberField label="Trade window (s)" className={css.numberSm} min={MIN_WINDOW} max={MAX_WINDOW} value={l.window} onCommit={(n) => set({ window: n ?? l.window })} />
            <span aria-hidden="true">s</span>
          </label>
          <label className={css.inlineLabel}>
            <span className={css.fieldLabel}>Match data</span>
            <select className={css.selectWide} value={sincePatch ? 'patch' : 'days'} onChange={(e) => setSincePatch(e.target.value === 'patch')} aria-label="Match data window">
              <option value="patch">Since patch ({dataset.meta.gameUpdate})</option>
              <option value="days">Last 14 days</option>
            </select>
          </label>
        </div>
        {result ? <Loadouts result={result} souls={l.souls} nameOf={nameOf} snapshotFailed={snapshot?.failed ?? false} /> : null}
        <div className={css.status} role="status">
          {running && result ? 'Updating…' : ''}
        </div>
        {run.status === 'error' && req ? (
          <div className={css.alert} role="alert">
            <strong>The lane maths stopped.</strong> {run.message}
          </div>
        ) : null}
      </Panel>

      {e1 === null ? (
        <p className={css.intro}>
          Pick at least one lane enemy to see who wins the trade. Add your lane partner and a second enemy for a 2v2. The
          trade compares the damage each side deals in {fmt(l.window, 0)} s as a share of the other side&apos;s health.
        </p>
      ) : !result ? (
        run.status === 'error' && req ? null : (
        <Panel label="Working out the lane" className={css.result}>
          <Skeleton lines={3} height={18} />
          <p className={css.muted}>{req ? 'Working out the lane…' : 'Loading the loadouts…'}</p>
        </Panel>
        )
      ) : (
        <>
          <Panel brackets label="Lane trade" className={css.result} data-testid="lane-result">
            <Verdict label="Without items:" text={verdictText(result.base, l.window)} assumptions={assumptions} testId="lane-base" />
            <div className={css.buyRow}>
              <span className={css.verdictLabel}>Suggested buy:</span>
              {result.suggested.items.length ? (
                <>
                  <ul className={css.buyItems} aria-label="Suggested buy">
                    {result.suggested.items.map((k) => {
                      const it = itemByKey.get(k);
                      return (
                        <li key={k}>
                          <ItemTile name={it?.name ?? k} image={it?.image ?? null} category={it?.slot ?? 'weapon'} tier={it?.tier} cost={it?.cost} size="sm" />
                        </li>
                      );
                    })}
                  </ul>
                  <span className={css.arrow} aria-hidden="true">&rarr;</span>
                  <span data-testid="lane-suggested-verdict" className={css.verdictInline}>
                    {verdictText(result.suggested.verdict, l.window)} <Badge kind="approximate" assumptions={assumptions} />
                  </span>
                </>
              ) : (
                <span className={css.muted}>No item improves this trade at {fmtInt(l.souls)} souls</span>
              )}
            </div>
            <div className={css.actions}>
              <Button variant="primary" disabled={!fresh} onClick={() => (fresh ? onOpen(openState(result)) : undefined)}>
                Open in calculator
              </Button>
              {shareApp ? <ShareButton app={shareApp} label="Copy link" variant="default" /> : <Button disabled>Copy link</Button>}
              <span className={css.muted}>
                {fresh && resultReq
                  ? `Opens the suggested buy against ${nameOf(resultReq.enemyKeys[0])} as the target.`
                  : 'Updating for the new settings…'}
              </span>
            </div>
            {fresh && resultReq && vsEnemy1 ? (
              <VsEnemy1 report={vsEnemy1} enemyName={nameOf(resultReq.enemyKeys[0])} />
            ) : null}
          </Panel>

          <section className={css.section} aria-label="Items for this lane">
            <SectionTitle as="h3">Items for this lane</SectionTitle>
            <div className={css.muted}>
              Each item alone on an empty build: Trade is how much it improves the trade, split into Offence (damage you deal)
              and Defence (damage you take). <Badge kind="approximate" assumptions={assumptions} />
            </div>
            <LaneTable ranked={result.ranked} enemies={enemies} matchups={matchups} cards={cards} />
            <MatchNote heroName={hero.name} enemies={enemies} matchups={matchups} />
          </section>

          <DataOnly result={result} enemies={enemies} matchups={matchups} />

          <section className={css.section} aria-label="Assumptions this rests on">
            <SectionTitle as="h3">Assumptions this rests on</SectionTitle>
            <ul className={css.assumptions}>
              {assumptions.map((id) => {
                const a = assumptionInfo(id);
                return (
                  <li key={id}>
                    <strong>{a.id}</strong> {a.text}
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </section>
  );
}

/**
 * Spec §2: the Build tab has no fight card, so the suggested buy's sustained DPS (incl. procs) and full combo against enemy 1
 * are shown here, under the Build tab's card names, to check there after Open in calculator. Like the calculator, they leave
 * out enemy 1's cuts on you and your partner's debuffs.
 */
function VsEnemy1({ report, enemyName }: { report: BuildReport; enemyName: string }) {
  const { weaponSustainedDps, procSustainedDps, fullComboDamage } = report.summary;
  return (
    <p className={css.muted} data-testid="lane-vs-enemy1">
      Suggested buy against {enemyName}&apos;s stats: {SUSTAINED_INCL_PROCS}{' '}
      <strong data-testid="lane-vs-enemy1-sustained">{fmt(weaponSustainedDps + procSustainedDps, 1)}</strong> · {FULL_COMBO}{' '}
      <strong data-testid="lane-vs-enemy1-combo">{fmt(fullComboDamage, 0)}</strong>. Without {enemyName}&apos;s cuts on you or
      your partner&apos;s debuffs, as in the calculator.
    </p>
  );
}

function Loadouts({ result, souls, nameOf, snapshotFailed }: { result: LaneResult; souls: number; nameOf: (k: string) => string; snapshotFailed: boolean }) {
  return (
    <>
      <p className={css.loadouts} data-testid="lane-loadouts">
        <span className={css.verdictLabel}>Loadouts at {fmtInt(souls)} souls:</span>{' '}
        {result.loadouts.map((lo, i) => (
          <span key={lo.heroKey}>
            {i > 0 ? ' · ' : ''}
            {nameOf(lo.heroKey)}:{' '}
            {lo.source.kind === 'build'
              ? `“${lo.source.name || 'unnamed build'}”, their most-played build (${fmtInt(lo.source.matches)} matches)`
              : snapshotFailed
                ? "community builds couldn't load: boons only"
                : 'no community build: boons only'}
          </span>
        ))}
      </p>
      {result.meleeHeavy.length ? (
        <p className={css.muted} data-testid="lane-melee">
          Melee-heavy, so counted at 3 heavy melee per 10 s instead of 1: {result.meleeHeavy.map(nameOf).join(', ')}.
        </p>
      ) : null}
    </>
  );
}

function MatchNote({ heroName, enemies, matchups }: { heroName: string; enemies: LaneEnemy[]; matchups: Map<number, MatchupState> }) {
  const failed = enemies.filter((e) => matchups.get(e.id)?.status === 'error');
  return (
    <div className={css.note} role="note">
      {failed.length ? (
        <p className={css.warn}>
          Match data unavailable vs {failed.map((e) => e.name).join(' and ')}; the maths above is unaffected.
        </p>
      ) : null}
      <p>
        The vs columns are match win rates, not lane results: &ldquo;53% (+2)&rdquo; means {heroName} won 53% of games where it
        was bought by {LANE_END} vs that enemy in lane, 2 points above the average for items bought by then. Fewer than{' '}
        {fmtInt(MIN_GAMES)} games shows &ldquo;few games&rdquo;. No partner filter in match data: deadlock-api filters item
        stats by enemies, not allies. Match data from{' '}
        <a href="https://deadlock-api.com" target="_blank" rel="noreferrer">deadlock-api.com</a>.
      </p>
    </div>
  );
}

function DataOnly({ result, enemies, matchups }: { result: LaneResult; enemies: LaneEnemy[]; matchups: Map<number, MatchupState> }) {
  const { dataset, itemByKey, itemById } = useData();
  // The maths value per item id (spec §7: "maths value near zero"). Only items the maths could have valued are eligible:
  // the ranked candidates and the unmodelled items. An item missing from the ranking because it costs more than the budget
  // is not "not in the maths", so it is left out.
  const { maths, eligible } = useMemo(() => {
    const m = new Map<number, number>();
    for (const r of result.ranked) {
      const it = itemByKey.get(r.key);
      if (it) m.set(it.id, r.valuePct);
    }
    const ok = new Set(m.keys());
    for (const it of dataset.items) if (it.modelStatus === 'unmodelled') ok.add(it.id);
    return { maths: m, eligible: ok };
  }, [result, itemByKey, dataset]);
  return (
    <section className={css.section} aria-label="Players buy this (not in the maths)">
      <SectionTitle as="h3">Players buy this (not in the maths)</SectionTitle>
      <p className={css.muted}>Not in the maths: it works through effects the calculator doesn&apos;t model.</p>
      {enemies.map((e) => {
        const st = matchups.get(e.id);
        if (!st || st.status === 'loading') return <p key={e.key} className={css.muted}>vs {e.name}: loading match data&hellip;</p>;
        if (st.status === 'error' || !st.view) return <p key={e.key} className={css.muted}>vs {e.name}: match data unavailable</p>;
        // the baseline stays the API's (all items); the candidates are the eligible items the dataset knows
        const view = { baselinePct: st.view.baselinePct, byItem: new Map([...st.view.byItem].filter(([id]) => eligible.has(id) && itemById.has(id))) };
        const ids = dataOnly(view, maths);
        if (!ids.length) return <p key={e.key} className={css.muted}>vs {e.name}: nothing players buy stands out beyond the maths.</p>;
        return (
          <ul key={e.key} className={css.dataOnly} aria-label={`Players buy this vs ${e.name}`}>
            {ids.map((id) => {
              const it = itemById.get(id)!;
              const c = view.byItem.get(id)!;
              return (
                <li key={id}>
                  <Img src={it.image} name={it.name} alt="" width={24} />
                  <span>
                    <strong>{it.name}</strong>: players buy this vs {e.name}: {fmtSigned(c.liftPts, 1)}% win rate, {fmtInt(c.games)} games.
                  </span>
                </li>
              );
            })}
          </ul>
        );
      })}
    </section>
  );
}
