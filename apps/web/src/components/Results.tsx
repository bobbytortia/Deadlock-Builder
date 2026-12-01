import { Component, Fragment, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { CITATIONS } from '@dbm/schema';
import type { BuildReport, DamageSourceResult, TraceStep, TracedNumber } from '@dbm/schema';
import { assumptionInfo } from '../assumptions';
import { useData } from '../data/dataset';
import { fmt, fmtHit } from '../format';
import type { ReportState } from '../engine';
import { Img } from './Img';
import { Tip } from './Tip';
import s from '../styles/ui.module.css';

/* ───────────── approximate badge ───────────── */

export function ApproximateBadge({ assumptions, status }: { assumptions: string[]; status?: string }) {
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
    <Tip content={content}>
      <span className={`${s.badge} ${s.badgeApprox}`}>approximate</span>
    </Tip>
  );
}

/* ───────────── summary ───────────── */

export function SummaryCards({ report }: { report: BuildReport }) {
  const sp = report.stats.spirit_power?.value;
  const wd = report.stats.weapon_damage_pct?.value;
  const { weaponDps, weaponSustainedDps, procDps, procSustainedDps } = report.summary;
  // both procs figures keep their own time base: firing with firing, sustained with sustained
  const cards: Array<[string, string]> = [
    ['Weapon DPS', fmt(weaponDps)],
    ...(procDps > 0 ? [['Weapon DPS incl. procs', fmt(weaponDps + procDps)] as [string, string]] : []),
    ['Sustained weapon DPS', fmt(weaponSustainedDps)],
    ...(procSustainedDps > 0 ? [['Sustained incl. procs', fmt(weaponSustainedDps + procSustainedDps)] as [string, string]] : []),
    ['Full combo damage', fmt(report.summary.fullComboDamage)],
    ['Spirit power', fmt(sp)],
    ['Weapon damage', wd === undefined ? '—' : `${fmt(wd)}%`],
  ];
  return (
    <div className={s.cards}>
      {cards.map(([label, value]) => (
        <div className={s.card} key={label}>
          <div className={s.cardLabel}>{label}</div>
          <div className={s.cardValue}>{value}</div>
        </div>
      ))}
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

export function isApprox(r: DamageSourceResult): boolean {
  return r.approximate || r.modelStatus !== 'curated';
}

function SourceIcon({ r, heroKey }: { r: DamageSourceResult; heroKey: string }) {
  const { abilityByKey, itemByKey, heroByKey } = useData();
  let src: string | null = null;
  if (r.origin.kind === 'ability') src = abilityByKey.get(r.origin.key)?.image ?? null;
  else if (r.origin.kind === 'item') src = itemByKey.get(r.origin.key)?.image ?? null;
  else src = heroByKey.get(heroKey)?.images.icon ?? null;
  if (!src) return null;
  return <Img src={src} name={r.label} width={24} />;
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
    <div className={s.tableWrap}>
      <table className={s.table}>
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
                    <div className={s.sourceCell}>
                      <button className={s.expandBtn} aria-expanded={expanded} aria-label={`${expanded ? 'Hide' : 'Show'} trace for ${r.label}`} onClick={() => toggle(r.id)}>
                        {expanded ? '▾' : '▸'}
                      </button>
                      <SourceIcon r={r} heroKey={report.heroKey} />
                      <span>{r.label}</span>
                      {isApprox(r) ? <ApproximateBadge assumptions={r.assumptions} status={r.modelStatus} /> : null}
                    </div>
                  </td>
                  <td><span className={`${s.chip} ${s[`chip_${r.damageType}`]}`}>{r.damageType}</span></td>
                  <td>
                    <Tip align="right" content={<span>raw {fmtHit(r.perHit.raw)} &rarr; after amps {fmtHit(r.perHit.afterAmps)} &rarr; final {fmtHit(r.perHit.final)}</span>}>
                      <span className={s.num}>{fmtHit(r.perHit.final)}</span>
                    </Tip>
                  </td>
                  <td className={s.num}>{fmt(r.perUse)}</td>
                  <td className={s.num}>{fmt(r.perSecond)}</td>
                  <td className={s.num}>{fmt(r.sustainedPerSecond)}</td>
                  <td className={s.num}>{r.cooldownSeconds === null ? '—' : `${fmt(r.cooldownSeconds)}s`}</td>
                </tr>
                {expanded ? (
                  <tr className={s.trace} data-testid={`trace-${r.id}`}>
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
    <div className={s.statsStrip} aria-label="Resolved stats">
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

export function reportAssumptions(report: BuildReport): string[] {
  return [...new Set(report.sources.flatMap((x) => x.assumptions))];
}

/** Everything in one block (used by tests and anywhere a single column is wanted). */
export function ResultsView({ report }: { report: BuildReport }) {
  return (
    <>
      <ResultsSummary report={report} />
      <BreakdownSection report={report} />
    </>
  );
}

/** Warnings, summary cards and stats strip: fits the narrow right column. */
export function ResultsSummary({ report }: { report: BuildReport }) {
  return (
    <>
      <WarningsBanner report={report} />
      <SummaryCards report={report} />
      <StatsStrip report={report} />
    </>
  );
}

/** Breakdown table and "Not modelled" list: wants the full page width. */
export function BreakdownSection({ report }: { report: BuildReport }) {
  return (
    <>
      <BreakdownTable report={report} />
      <UnmodelledList report={report} />
    </>
  );
}

/** Results card on the builder page (summary part only; the breakdown has its own full-width section). */
export function ResultsPanel({ state, shareLink }: { state: ReportState; shareLink?: ReactNode }) {
  return (
    <section className={s.panel} aria-label="Results">
      <h2>
        Results
        {state.status === 'ok' && state.report.approximate ? <ApproximateBadge assumptions={reportAssumptions(state.report)} /> : null}
      </h2>
      {state.status === 'ok' ? <ResultsSummary report={state.report} /> : null}
      {state.status === 'pending' ? <p className={s.muted}>Calculating&hellip;</p> : null}
      {state.status === 'error' ? <CalcFailed message={state.message} shareLink={shareLink} /> : null}
    </section>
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
