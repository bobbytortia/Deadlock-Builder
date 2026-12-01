import { Component, Fragment, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { CITATIONS } from '@dbm/schema';
import type { BuildReport, DamageSourceResult, TraceStep, TracedNumber } from '@dbm/schema';
import { assumptionInfo } from '../assumptions';
import { useData } from '../data/dataset';
import { fmt, fmtHit, fmtSigned } from '../format';
import type { ReportState } from '../engine';
import {
  FULL_COMBO, FULL_COMBO_HINT, SUSTAINED_DPS, SUSTAINED_DPS_HINT, SUSTAINED_INCL_PROCS, SUSTAINED_INCL_PROCS_HINT, WEAPON_DPS, WEAPON_DPS_HINT, WEAPON_DPS_INCL_PROCS,
} from '../labels';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { Panel, PanelHeader } from '../ui/Panel';
import { StatCard } from '../ui/StatCard';
import { useTransientDelta } from '../ui/useTransientDelta';
import { Img } from './Img';
import { Tip } from './Tip';
import css from './Results.module.css';
import s from '../styles/ui.module.css';

/* ───────────── approximate badge ───────────── */

export function ApproximateBadge({ assumptions, status, align = 'left' }: { assumptions: string[]; status?: string; align?: 'left' | 'right' }) {
  const content = (
    <div>
      <strong>Approximate</strong>
      {assumptions.length ? (
        <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
          {assumptions.map((id) => {
            const a = assumptionInfo(id);
            return <li key={id}><strong>{a.id}</strong> {a.title ? `${a.title}: ` : ''}{a.text}</li>;
          })}
        </ul>
      ) : (
        <div>{status && status !== 'curated' ? `This source is ${status}; its numbers are estimates.` : 'Rests on a modelling assumption.'}</div>
      )}
    </div>
  );
  return (
    <Tip content={content} align={align}>
      <span className={`${s.badge} ${s.badgeApprox}`}>approximate</span>
    </Tip>
  );
}

/* ───────────── summary ───────────── */

/** `n` rounded to `decimals` places (−0 folded into 0). */
const roundTo = (n: number, decimals: number) => Math.round(n * 10 ** decimals) / 10 ** decimals || 0;

export function isApprox(r: DamageSourceResult): boolean {
  return r.approximate || r.modelStatus !== 'curated';
}

/** True when any number in the report is approximate: the report flag, or any source that is. */
export function reportIsApprox(report: BuildReport): boolean {
  return report.approximate || report.sources.some(isApprox);
}

export function reportAssumptions(report: BuildReport): string[] {
  return [...new Set(report.sources.flatMap((x) => x.assumptions))];
}

const EHP_TIP =
  'Effective health: the damage you can take from a 50/50 bullet/spirit mix, after your resists. Healing, lifesteal, barriers and shields are ignored.';

interface LiveStatProps {
  id: string;
  label: string;
  value: number | null;
  /** Shown precision. The delta is the change in the shown number, so a change that rounds away shows nothing. */
  decimals: number;
  size?: 'md' | 'lg';
  approximate: boolean;
  assumptions: readonly string[];
  labelTip?: ReactNode;
  hint?: ReactNode;
  className?: string;
}

/** A StatCard that shows the change ("+38 ▲") for 2 s whenever its shown value changes. */
function LiveStat({ id, label, value, decimals, size = 'md', approximate, assumptions, labelTip, hint, className }: LiveStatProps) {
  const shown = value === null || !Number.isFinite(value) ? null : roundTo(value, decimals);
  const delta = useTransientDelta(shown);
  return (
    <StatCard
      data-testid={`stat-${id}`}
      label={label}
      value={value}
      format={(n) => fmt(n, decimals)}
      delta={delta === null ? null : roundTo(delta, decimals)}
      formatDelta={(n) => fmtSigned(n, decimals)}
      approximate={approximate}
      assumptions={assumptions}
      labelTip={labelTip}
      hint={hint}
      size={size}
      className={className}
    />
  );
}

/**
 * The headline numbers, read from the engine summary: firing beside sustained, the "incl. procs" pair when an item
 * procs, then the full combo beside EHP (the engine's effectiveHp; the card shows only when `ehp` is passed).
 *
 * The Best build's weapon measure is "Sustained DPS incl. procs" (final review I1), so a card of that name is always here:
 * its own card when an item procs, otherwise the sustained card itself, whose value then includes procs of 0.
 */
export function SummaryCards({ report, ehp }: { report: BuildReport; ehp?: number | null }) {
  const { weaponDps, weaponSustainedDps, procDps, procSustainedDps, fullComboDamage } = report.summary;
  const common = { approximate: reportIsApprox(report), assumptions: reportAssumptions(report) };
  const procs = procSustainedDps > 0;
  // both procs figures keep their own time base: firing with firing, sustained with sustained
  return (
    <div className={css.cards}>
      <LiveStat id="weaponDps" label={WEAPON_DPS} value={weaponDps} decimals={1} size="lg" hint={WEAPON_DPS_HINT} {...common} />
      <LiveStat
        id="weaponSustainedDps"
        label={procs ? SUSTAINED_DPS : SUSTAINED_INCL_PROCS}
        value={weaponSustainedDps}
        decimals={1}
        size="lg"
        hint={procs ? SUSTAINED_DPS_HINT : `${SUSTAINED_DPS_HINT} · no item procs`}
        {...common}
      />
      {procDps > 0 ? <LiveStat id="weaponDpsInclProcs" label={WEAPON_DPS_INCL_PROCS} value={weaponDps + procDps} decimals={1} {...common} /> : null}
      {procs ? (
        <LiveStat id="sustainedInclProcs" label={SUSTAINED_INCL_PROCS} value={weaponSustainedDps + procSustainedDps} decimals={1} hint={SUSTAINED_INCL_PROCS_HINT} {...common} />
      ) : null}
      <LiveStat id="fullComboDamage" label={FULL_COMBO} value={fullComboDamage} decimals={0} size="lg" hint={FULL_COMBO_HINT} {...common} />
      {ehp !== undefined ? (
        <LiveStat id="ehp" label="EHP" value={ehp} decimals={0} size="lg" hint="vs 50/50 damage" labelTip={EHP_TIP} approximate assumptions={['A122']} />
      ) : null}
    </div>
  );
}

/** Weapon DPS and Combo for the phone results bar. */
export function BarCards({ report }: { report: BuildReport }) {
  const common = { approximate: reportIsApprox(report), assumptions: reportAssumptions(report), className: css.barCard };
  return (
    <>
      <LiveStat id="weaponDps" label={WEAPON_DPS} value={report.summary.weaponDps} decimals={1} {...common} />
      <LiveStat id="fullComboDamage" label="Combo" value={report.summary.fullComboDamage} decimals={0} {...common} />
    </>
  );
}

/* ───────────── top sources ───────────── */

/** Highest per second first; sources with no per-second figure follow, by damage per use. */
function topOrder(a: DamageSourceResult, b: DamageSourceResult): number {
  if (a.perSecond !== null && b.perSecond !== null) return b.perSecond - a.perSecond;
  if (a.perSecond !== null) return -1;
  if (b.perSecond !== null) return 1;
  return (b.perUse ?? -Infinity) - (a.perUse ?? -Infinity);
}

/** The biggest sources, with "show all" leading to the full breakdown. Badges open leftwards (results column). */
export function TopSources({ report, onShowAll, limit = 5 }: { report: BuildReport; onShowAll?: () => void; limit?: number }) {
  const top = useMemo(() => [...report.sources].sort(topOrder).slice(0, limit), [report.sources, limit]);
  const max = Math.max(0, ...top.map((r) => r.perSecond ?? 0));
  return (
    <div>
      <h3 className={css.subTitle}>Top sources</h3>
      {top.length === 0 ? <p className={`${s.muted} ${s.small}`}>No damage sources yet.</p> : null}
      <ol className={css.topList} aria-label="Top sources">
        {top.map((r) => (
          <li key={r.id} className={css.topRow} data-testid={`top-${r.id}`}>
            <span className={css.topIcon}>
              <SourceIcon r={r} heroKey={report.heroKey} size={20} />
            </span>
            <span className={css.topName}>
              <span className={css.topLabel}>{r.label}</span>
              {isApprox(r) ? <ApproximateBadge assumptions={r.assumptions} status={r.modelStatus} align="right" /> : null}
            </span>
            <span className={css.topValue}>
              {r.perSecond !== null ? (
                <>
                  {fmt(r.perSecond)}
                  <span className={css.topUnit}>/s</span>
                </>
              ) : (
                <>
                  {fmt(r.perUse)}
                  <span className={css.topUnit}> per use</span>
                </>
              )}
            </span>
            <span className={css.topBar} aria-hidden="true">
              {r.perSecond !== null && max > 0 ? (
                <span className={css.topFill} data-type={r.damageType} style={{ width: `${Math.max(2, (r.perSecond / max) * 100)}%` }} />
              ) : null}
            </span>
          </li>
        ))}
      </ol>
      {onShowAll ? (
        <Button size="sm" variant="ghost" className={css.showAll} onClick={onShowAll}>
          Show all {report.sources.length} sources <span aria-hidden="true">&darr;</span>
        </Button>
      ) : null}
    </div>
  );
}

/* ───────────── breakdown table ───────────── */

type SortKey = 'label' | 'damageType' | 'perHit' | 'perUse' | 'perSecond' | 'sustained' | 'cooldown';

function sortValue(r: DamageSourceResult, k: SortKey): string | number | null {
  switch (k) {
    case 'label': return r.label.toLowerCase();
    case 'damageType': return r.damageType;
    case 'perHit': return r.perHit.final;
    case 'perUse': return r.perUse;
    case 'perSecond': return r.perSecond;
    case 'sustained': return r.sustainedPerSecond;
    case 'cooldown': return r.cooldownSeconds;
  }
}

const COLUMNS: Array<[SortKey, string]> = [
  ['label', 'Source'],
  ['damageType', 'Type'],
  ['perHit', 'Per hit'],
  ['perUse', 'Per use'],
  ['perSecond', 'Per second'],
  ['sustained', 'Sustained/s'],
  ['cooldown', 'Cooldown'],
];

function SourceIcon({ r, heroKey, size = 24 }: { r: DamageSourceResult; heroKey: string; size?: number }) {
  const { abilityByKey, itemByKey, heroByKey } = useData();
  let src: string | null = null;
  if (r.origin.kind === 'ability') src = abilityByKey.get(r.origin.key)?.image ?? null;
  else if (r.origin.kind === 'item') src = itemByKey.get(r.origin.key)?.image ?? null;
  else src = heroByKey.get(heroKey)?.images.icon ?? null;
  if (!src) return null;
  return <Img src={src} name={r.label} width={size} />;
}

export function TraceView({ steps }: { steps: TraceStep[] }) {
  const OPS: Record<TraceStep['op'], string> = { base: '=', add: '+', mul: '×', sub: '−', set: '→', clamp: 'clamp' };
  return (
    <ol className={s.traceList} aria-label="Calculation trace">
      {steps.map((st, i) => (
        <li key={i} className={s.traceStep}>
          <span>{st.label}</span>
          <span className={s.num}>{OPS[st.op]} {fmt(st.operand, 3)} &rarr; <strong>{fmt(st.result, 3)}</strong></span>
          {st.citation ? (
            <a href={CITATIONS[st.citation].url} target="_blank" rel="noreferrer">{CITATIONS[st.citation].title}</a>
          ) : null}
          {st.assumption ? <ApproximateBadge assumptions={[st.assumption]} /> : null}
        </li>
      ))}
      {steps.length === 0 ? <li className={s.muted}>No trace recorded.</li> : null}
    </ol>
  );
}

export function BreakdownTable({ report }: { report: BuildReport }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'perSecond', dir: -1 });
  const [open, setOpen] = useState<Set<string>>(new Set());
  const rows = useMemo(() => {
    const out = [...report.sources];
    out.sort((a, b) => {
      const x = sortValue(a, sort.key);
      const y = sortValue(b, sort.key);
      // Missing values always sort last, whichever direction is chosen.
      if (x === null && y === null) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
    return out;
  }, [report.sources, sort]);
  const toggle = (id: string) =>
    setOpen((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <div className={css.tableWrap}>
      <table className={css.table}>
        <thead>
          <tr>
            {COLUMNS.map(([key, label]) => (
              <th key={key} aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                <button onClick={() => setSort((p) => ({ key, dir: p.key === key ? (p.dir === 1 ? -1 : 1) : key === 'label' || key === 'damageType' ? 1 : -1 }))}>
                  {label}{sort.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const expanded = open.has(r.id);
            return (
              <Fragment key={r.id}>
                <tr data-testid={`row-${r.id}`}>
                  <td>
                    <div className={css.sourceCell}>
                      <button className={css.expandBtn} aria-expanded={expanded} aria-label={`${expanded ? 'Hide' : 'Show'} trace for ${r.label}`} onClick={() => toggle(r.id)}>
                        <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
                      </button>
                      <SourceIcon r={r} heroKey={report.heroKey} />
                      <span>{r.label}</span>
                      {isApprox(r) ? <ApproximateBadge assumptions={r.assumptions} status={r.modelStatus} /> : null}
                    </div>
                  </td>
                  <td><span className={`${s.chip} ${s[`chip_${r.damageType}`]}`}>{r.damageType}</span></td>
                  <td>
                    <Tip align="right" content={<span>raw {fmtHit(r.perHit.raw)} &rarr; after amps {fmtHit(r.perHit.afterAmps)} &rarr; final {fmtHit(r.perHit.final)}</span>}>
                      <span className={css.num}>{fmtHit(r.perHit.final)}</span>
                    </Tip>
                  </td>
                  <td className={css.num}>{fmt(r.perUse)}</td>
                  <td className={css.num}>{fmt(r.perSecond)}</td>
                  <td className={css.num}>{fmt(r.sustainedPerSecond)}</td>
                  <td className={css.num}>{r.cooldownSeconds === null ? '—' : `${fmt(r.cooldownSeconds)}s`}</td>
                </tr>
                {expanded ? (
                  <tr className={css.traceRow} data-testid={`trace-${r.id}`}>
                    <td colSpan={COLUMNS.length}>
                      <TraceView steps={r.trace} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ───────────── stats strip ───────────── */

export function StatChip({ label, stat, suffix = '', decimals = 1 }: { label: string; stat: TracedNumber | undefined; suffix?: string; decimals?: number }) {
  if (!stat) return null;
  return (
    <Tip content={<TraceView steps={stat.trace} />}>
      <span className={s.statChip}>
        <span className={s.cardLabel}>{label}</span>{' '}
        <strong className={s.num}>{fmt(stat.value, decimals)}{suffix}</strong>
      </span>
    </Tip>
  );
}

export function StatsStrip({ report }: { report: BuildReport }) {
  const st = report.stats;
  return (
    <div className={css.stats} aria-label="Resolved stats">
      <StatChip label="Spirit power" stat={st.spirit_power} />
      <StatChip label="Weapon damage" stat={st.weapon_damage_pct} suffix="%" />
      <StatChip label="Fire rate" stat={st.roundsPerSecond} suffix="/s" decimals={2} />
      <StatChip label="Clip size" stat={st.clipSize} decimals={0} />
      <StatChip label="Max health" stat={st.maxHealth} decimals={0} />
      <StatChip label="Bullet resist" stat={st.bullet_resist} suffix="%" />
      <StatChip label="Spirit resist" stat={st.spirit_resist} suffix="%" />
    </div>
  );
}

/* ───────────── unmodelled + warnings ───────────── */

export function UnmodelledList({ report }: { report: BuildReport }) {
  if (report.unmodelled.length === 0) return null;
  return (
    <div style={{ marginTop: 14 }}>
      <h3 className={s.panelTitle}>Not modelled <ApproximateBadge assumptions={[]} status="unmodelled" /></h3>
      <p className={`${s.muted} ${s.small}`}>These sources have damage-like values the calculator can&apos;t total. Values are shown as listed.</p>
      <ul>
        {report.unmodelled.map((u) => (
          <li key={`${u.origin.kind}.${u.origin.key}`}>
            <strong>{u.name}</strong>
            {u.notes ? <span className={s.muted}> &mdash; {u.notes}</span> : null}
            <ul>
              {u.values.map((v) => (
                <li key={v.key}>{v.label ?? v.key}: {fmt(v.value, 2)} {v.unit === 'flat' || v.unit === 'count' ? '' : v.unit.replace(/_/g, ' ')}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WarningsBanner({ report }: { report: BuildReport }) {
  if (report.warnings.length === 0) return null;
  return (
    <div className={s.warnBanner} role="alert">
      <ul>
        {report.warnings.map((w, i) => <li key={i}>{w.message}</li>)}
      </ul>
    </div>
  );
}

/* ───────────── assemblies ───────────── */

/** Everything in one block (used by tests and anywhere a single column is wanted). */
export function ResultsView({ report }: { report: BuildReport }) {
  return (
    <>
      <ResultsSummary report={report} />
      <BreakdownSection report={report} />
    </>
  );
}

/** Warnings, stat cards and the top sources: what the results column (and the phone sheet) shows. */
export function ResultsSummary({ report, ehp, onShowAll }: { report: BuildReport; ehp?: number | null; onShowAll?: () => void }) {
  return (
    <div className={css.body}>
      <WarningsBanner report={report} />
      <SummaryCards report={report} ehp={ehp} />
      <TopSources report={report} onShowAll={onShowAll} />
    </div>
  );
}

/** Resolved stats, the breakdown table and the "Not modelled" list: wants the full page width. */
export function BreakdownSection({ report }: { report: BuildReport }) {
  return (
    <>
      <StatsStrip report={report} />
      <BreakdownTable report={report} />
      <UnmodelledList report={report} />
    </>
  );
}

/** The full-width breakdown panel under the columns. Its heading is the "show all" target. */
export function BreakdownPanel({ report, headingId, children }: { report: BuildReport; headingId: string; children?: ReactNode }) {
  return (
    <Panel label="Breakdown" className={css.breakdown}>
      <PanelHeader
        id={headingId}
        tabIndex={-1}
        titleClassName={css.breakdownTitle}
        title="Damage breakdown"
        meta={`${report.sources.length} source${report.sources.length === 1 ? '' : 's'}`}
      />
      {children ?? <BreakdownSection report={report} />}
    </Panel>
  );
}

function ResultsState({ state, shareLink, ehp, onShowAll }: { state: ReportState; shareLink?: ReactNode; ehp?: number | null; onShowAll?: () => void }) {
  if (state.status === 'ok') return <ResultsSummary report={state.report} ehp={ehp} onShowAll={onShowAll} />;
  if (state.status === 'error') return <CalcFailed message={state.message} shareLink={shareLink} />;
  return <p className={s.muted}>Calculating&hellip;</p>;
}

/** The results column. Every tooltip in it opens leftwards, so none can push the page sideways. */
export function ResultsPanel({ state, shareLink, ehp, onShowAll }: { state: ReportState; shareLink?: ReactNode; ehp?: number | null; onShowAll?: () => void }) {
  const approx = state.status === 'ok' && reportIsApprox(state.report);
  return (
    <Panel label="Results" brackets>
      <PanelHeader
        title="Results"
        meta={approx && state.status === 'ok' ? <ApproximateBadge assumptions={reportAssumptions(state.report)} align="right" /> : undefined}
      />
      <ResultsState state={state} shareLink={shareLink} ehp={ehp} onShowAll={onShowAll} />
    </Panel>
  );
}

/** The phone results sheet's content (the sheet supplies the "Results" title). */
export function ResultsSheetBody({ state, shareLink, ehp, onShowAll }: { state: ReportState; shareLink?: ReactNode; ehp?: number | null; onShowAll?: () => void }) {
  return (
    <div className={css.body}>
      {state.status === 'ok' && reportIsApprox(state.report) ? (
        <div>
          <ApproximateBadge assumptions={reportAssumptions(state.report)} />
        </div>
      ) : null}
      <ResultsState state={state} shareLink={shareLink} ehp={ehp} onShowAll={onShowAll} />
    </div>
  );
}

/** Sticky bar on phones: Weapon DPS and Combo, and the button that opens the results sheet. */
export function ResultsBar({ state, open, onOpen }: { state: ReportState; open: boolean; onOpen: () => void }) {
  return (
    <div className={css.bar} role="region" aria-label="Results summary" data-testid="results-bar">
      {state.status === 'ok' ? <BarCards report={state.report} /> : <span className={cx(s.muted, s.small, css.barCard)}>{state.status === 'error' ? 'Calculation failed' : 'Calculating…'}</span>}
      <Button variant="primary" size="sm" className={css.barOpen} onClick={onOpen} aria-haspopup="dialog" aria-expanded={open} aria-label="Open results">
        Results <span aria-hidden="true">&#9650;</span>
      </Button>
    </div>
  );
}

export function CalcFailed({ message, shareLink }: { message?: string; shareLink?: ReactNode }) {
  return (
    <div className={s.warnBanner} role="alert">
      <strong>Calculation failed for this build.</strong>
      {message ? <div className={`${s.small} ${s.muted}`}>{message}</div> : null}
      <div style={{ marginTop: 8 }}>{shareLink} <span className={s.muted}>Copy the link to report it; the builder still works.</span></div>
    </div>
  );
}

export class ResultsBoundary extends Component<{ children: ReactNode; shareLink?: ReactNode; resetKey?: unknown }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidUpdate(prev: { resetKey?: unknown }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }
  override render() {
    if (this.state.error) return <CalcFailed message={this.state.error.message} shareLink={this.props.shareLink} />;
    return this.props.children;
  }
}
