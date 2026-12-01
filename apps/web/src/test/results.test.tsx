/* Task U4: the results column, the mobile results bar and sheet, and the carry-over fixes that land with them. */
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { makeFixture } from '@fixture';
import { computeBuild, effectiveHp } from '@dbm/engine';
import type { BuildReport } from '@dbm/schema';
import { AppShell } from '../App';
import { CompareSummary, DiffTable } from '../components/Compare';
import { SummaryCards, TopSources } from '../components/Results';
import { indexDataset } from '../data/dataset';
import * as engineModule from '../engine';
import { fmt, fmtSigned } from '../format';
import { emptyBuild, initialApp, toDraft } from '../state/build';
import { encodeHash, parseHash } from '../state/share';
import { StatCard } from '../ui';
import { makeSampleReport } from './sample-report';
import { renderWithData } from './utils';

function mockWidth(width: number, height = 900) {
  const parse = (q: string) => {
    const min = /min-width:\s*(\d+)px/.exec(q);
    const max = /max-width:\s*(\d+)px/.exec(q);
    return (!min || width >= Number(min[1])) && (!max || width <= Number(max[1]));
  };
  window.matchMedia = vi.fn((query: string) => ({
    matches: parse(query) && !/prefers-reduced-motion/.test(query),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  window.innerHeight = height;
}

const originalMatchMedia = window.matchMedia;
const originalInnerHeight = window.innerHeight;
beforeEach(() => {
  history.replaceState(null, '', '/');
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.matchMedia = originalMatchMedia;
  window.innerHeight = originalInnerHeight;
});

const card = (id: string, root: HTMLElement = document.body) => within(root).getByTestId(`stat-${id}`);
const valueOf = (el: HTMLElement) => el.querySelector('[data-stat-value]')?.textContent ?? '';

function openHaze() {
  render(<AppShell load={{ status: 'ready', dataset: makeFixture() }} />);
  fireEvent.click(screen.getByRole('button', { name: /Haze/ }));
}

/* ───────── the brief's four tests ───────── */

describe('results column', () => {
  it('stat values equal the engine summary (and EHP equals effectiveHp)', async () => {
    const dataset = makeFixture();
    const idx = indexDataset(dataset);
    const app = initialApp();
    app.left = { ...emptyBuild(), heroKey: 'hero_haze', boons: 1, abilities: [1, 0, 'locked', 'locked'], items: ['upgrade_chain_lightning', 'upgrade_high_velocity_mag'] };
    const hash = encodeHash(idx, app);
    const parsed = parseHash(idx, hash);
    if (parsed.kind !== 'ok') throw new Error('fixture hash did not parse');
    const draft = toDraft(parsed.state.left)!;
    const r = computeBuild(dataset, draft);
    const ehp = effectiveHp(dataset, draft).ehp;
    // the fixture must exercise both procs cards
    expect(r.summary.procDps).toBeGreaterThan(0);
    expect(r.summary.procSustainedDps).toBeGreaterThan(0);

    history.replaceState(null, '', hash);
    render(<AppShell load={{ status: 'ready', dataset }} />);
    const col = await screen.findByTestId('results-column');
    await waitFor(() => expect(valueOf(card('weaponDps', col))).toBe(fmt(r.summary.weaponDps, 1)));
    expect(valueOf(card('weaponSustainedDps', col))).toBe(fmt(r.summary.weaponSustainedDps, 1));
    expect(valueOf(card('weaponDpsInclProcs', col))).toBe(fmt(r.summary.weaponDps + r.summary.procDps, 1));
    expect(valueOf(card('sustainedInclProcs', col))).toBe(fmt(r.summary.weaponSustainedDps + r.summary.procSustainedDps, 1));
    expect(valueOf(card('fullComboDamage', col))).toBe(fmt(r.summary.fullComboDamage, 0));
    expect(valueOf(card('ehp', col))).toBe(fmt(ehp, 0));
    // EHP explains itself
    const tips = within(card('ehp', col)).getAllByRole('tooltip').map((t) => t.textContent ?? '');
    expect(tips.some((t) => /50\/50 bullet\/spirit/.test(t) && /healing/i.test(t))).toBe(true);
    expect(tips.some((t) => /A122/.test(t))).toBe(true);
    expect(within(card('ehp', col)).getByText('EHP')).toBeInTheDocument();
  });

  it('shows the delta after adding an item, then clears it after 2 s', async () => {
    vi.useFakeTimers();
    const dataset = makeFixture();
    openHaze();
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    const col = screen.getByTestId('results-column');
    expect(within(card('weaponDps', col)).queryByTestId('stat-delta')).toBeNull();

    const before = computeBuild(dataset, toDraft({ ...emptyBuild(), heroKey: 'hero_haze' })!).summary.weaponDps;
    const after = computeBuild(dataset, toDraft({ ...emptyBuild(), heroKey: 'hero_haze', items: ['upgrade_high_velocity_mag'] })!).summary.weaponDps;
    expect(after).toBeGreaterThan(before);

    fireEvent.click(within(screen.getByRole('region', { name: 'Shop' })).getByRole('button', { name: /High-Velocity Rounds/ }));
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    const delta = within(card('weaponDps', col)).getByTestId('stat-delta');
    expect(delta).toHaveTextContent(`${fmtSigned(Math.round(after * 10) / 10 - Math.round(before * 10) / 10, 1)} ▲`);
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    expect(within(card('weaponDps', col)).queryByTestId('stat-delta')).not.toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(within(card('weaponDps', col)).queryByTestId('stat-delta')).toBeNull();
  });

  it('shows the approximate dot on every summary card when the report is approximate, with the assumption ids', () => {
    const approx = makeSampleReport(); // approximate: true, Toxic bleed rests on A2 and A5
    const { unmount } = renderWithData(<SummaryCards report={approx} />);
    for (const id of ['weaponDps', 'weaponSustainedDps', 'fullComboDamage']) {
      const c = card(id);
      expect(within(c).getByRole('img', { name: 'approximate' })).toBeInTheDocument();
      expect(c).toHaveTextContent(/A2/);
      expect(c).toHaveTextContent(/A5/);
    }
    unmount();

    const exact: BuildReport = { ...makeSampleReport(), approximate: false };
    exact.sources = exact.sources.filter((x) => !x.approximate && x.modelStatus === 'curated');
    renderWithData(<SummaryCards report={exact} />);
    expect(screen.queryByRole('img', { name: 'approximate' })).toBeNull();
  });

  it('below 768 px: a sticky bar with Weapon DPS and Combo opens the results sheet', () => {
    mockWidth(375);
    openHaze();
    // The inline results column is replaced by the bar on phones.
    expect(screen.queryByTestId('results-column')).toBeNull();
    const bar = screen.getByRole('region', { name: 'Results summary' });
    expect(within(bar).getByText('Weapon DPS')).toBeInTheDocument();
    expect(within(bar).getByText('Combo')).toBeInTheDocument();
    const open = within(bar).getByRole('button', { name: /Open results/ });
    expect(open).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByRole('dialog')).toBeNull();

    open.focus(); // a real click focuses the button; jsdom's doesn't
    fireEvent.click(open);
    const sheet = screen.getByRole('dialog', { name: 'Results' });
    expect(within(sheet).getByTestId('stat-weaponDps')).toBeInTheDocument();
    expect(within(sheet).getByTestId('stat-ehp')).toBeInTheDocument();
    expect(valueOf(within(sheet).getByTestId('stat-weaponDps'))).toBe(valueOf(card('weaponDps', bar)));
    // modal: focus moves in, Escape closes and focus returns to the opener
    expect(sheet.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(sheet, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(open);
  });

  it('on wide screens there is no bar', () => {
    mockWidth(1440);
    openHaze();
    expect(screen.queryByRole('region', { name: 'Results summary' })).toBeNull();
    expect(screen.getByTestId('results-column')).toBeInTheDocument();
  });
});

/* ───────── top sources ───────── */

describe('top sources', () => {
  it('lists at most 5 sources, highest per second first, with approximate badges', () => {
    const r = makeSampleReport();
    // add extra per-second sources so there are more than five
    for (let i = 0; i < 4; i++) r.sources.push({ ...r.sources[0]!, id: `extra${i}`, label: `Extra ${i}`, perSecond: 10 + i });
    renderWithData(<TopSources report={r} onShowAll={() => {}} />);
    const rows = screen.getAllByTestId(/^top-/);
    expect(rows).toHaveLength(5);
    expect(rows.map((x) => x.getAttribute('data-testid'))).toEqual(['top-weapon', 'top-extra3', 'top-extra2', 'top-extra1', 'top-extra0']);
    expect(screen.getByRole('button', { name: /Show all 7 sources/ })).toBeInTheDocument();
  });

  it('shows per-use sources with their unit and marks approximate rows', () => {
    renderWithData(<TopSources report={makeSampleReport()} onShowAll={() => {}} />);
    expect(screen.getByTestId('top-weapon')).toHaveTextContent(`${fmt(55.6, 1)}/s`);
    expect(screen.getByTestId('top-ability_sleep_dagger.hit')).toHaveTextContent(/118\.8 per use/);
    expect(within(screen.getByTestId('top-upgrade_toxic_bullets.bleed')).getByText('approximate')).toBeInTheDocument();
    expect(within(screen.getByTestId('top-weapon')).queryByText('approximate')).toBeNull();
  });

  it('"Show all" jumps to the full breakdown and focuses it', () => {
    mockWidth(1440);
    const spy = vi.fn();
    Element.prototype.scrollIntoView = spy;
    openHaze();
    fireEvent.click(within(screen.getByTestId('results-column')).getByRole('button', { name: /Show all/ }));
    const heading = screen.getByRole('heading', { name: 'Damage breakdown' });
    expect(document.activeElement).toBe(heading);
    expect(spy).toHaveBeenCalled();
    // @ts-expect-error jsdom has no scrollIntoView; remove the stub
    delete Element.prototype.scrollIntoView;
  });

  it('"Show all" in the phone sheet closes the sheet first', () => {
    mockWidth(375);
    openHaze();
    fireEvent.click(screen.getByRole('button', { name: /Open results/ }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Results' })).getByRole('button', { name: /Show all/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Damage breakdown' }));
  });
});

/* ───────── rounding ───────── */

describe('deltas at the displayed precision', () => {
  it('a change that rounds to 0 shows no delta', () => {
    // StatCard itself: 0.04 at 1 decimal is "+0.0", so nothing is shown
    const { unmount } = render(<StatCard label="Weapon DPS" value={10} delta={0.04} />);
    expect(screen.queryByTestId('stat-delta')).toBeNull();
    unmount();

    // Live cards: combo shows whole numbers, so +0.3 is no visible change; DPS +0.04 is none either
    const a = makeSampleReport();
    const b: BuildReport = { ...a, summary: { ...a.summary, fullComboDamage: a.summary.fullComboDamage + 0.3, weaponDps: a.summary.weaponDps + 0.04 } };
    const { rerender } = renderWithData(<SummaryCards report={a} />);
    rerender(<SummaryCards report={b} />);
    expect(within(card('fullComboDamage')).queryByTestId('stat-delta')).toBeNull();
    expect(within(card('weaponDps')).queryByTestId('stat-delta')).toBeNull();
    // ...while a visible change does show
    const c: BuildReport = { ...b, summary: { ...b.summary, fullComboDamage: b.summary.fullComboDamage + 2 } };
    rerender(<SummaryCards report={c} />);
    expect(within(card('fullComboDamage')).getByTestId('stat-delta')).toHaveTextContent('+2 ▲');
  });
});

/* ───────── carry-over 1: the results column never clips its tooltips ───────── */

describe('carry-over 1: results column clipping', () => {
  const css = readFileSync(resolve(__dirname, '../components/Builder.module.css'), 'utf8');
  it('the results column is never its own scroll box (no overflow or max-height in any rule for it)', () => {
    const rules = [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, sel]) => /\.resultsCol\b/.test(sel ?? ''));
    expect(rules.length).toBeGreaterThan(0);
    for (const [, sel, body] of rules) {
      expect(body, sel).not.toMatch(/overflow|max-height/);
    }
  });

  it('stays sticky when taller than the window: bottom-anchored, top = min(top bar + gap, window − height − margin)', () => {
    mockWidth(1440, 800);
    // Token values unlike the defaults, to prove the hook reads them rather than hard-coding 56 / 12 / 24.
    const root = document.documentElement.style;
    root.setProperty('--topbar-h', '60px');
    root.setProperty('--space-3', '10px');
    root.setProperty('--space-5', '20px');
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
    let h = 1200;
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => h });
    try {
      openHaze();
      const col = screen.getByTestId('results-column');
      // 800 − 1200 − 20 = −420: scrolls until its bottom is 20 px above the window's bottom, then sticks there
      expect(col.style.getPropertyValue('--results-top')).toBe('-420px');
      expect(col).toHaveAttribute('data-fits', 'false');
      h = 500;
      fireEvent(window, new Event('resize'));
      // fits: min(60 + 10, 800 − 500 − 20) = 70, the usual spot under the top bar
      expect(col.style.getPropertyValue('--results-top')).toBe('70px');
      expect(col).toHaveAttribute('data-fits', 'true');
      h = 760; // just too tall: min(70, 800 − 760 − 20 = 20) = 20
      fireEvent(window, new Event('resize'));
      expect(col.style.getPropertyValue('--results-top')).toBe('20px');
    } finally {
      if (desc) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', desc);
      root.removeProperty('--topbar-h');
      root.removeProperty('--space-3');
      root.removeProperty('--space-5');
    }
    // Always sticky (no static fallback), at the measured top, defaulting to the usual spot under the top bar.
    expect(css).not.toMatch(/position:\s*static/);
    expect(css).toMatch(/\.resultsCol\s*\{[^}]*position:\s*sticky;[^}]*top:\s*var\(--results-top,\s*calc\(var\(--topbar-h\) \+ var\(--space-3\)\)\)/);
  });

  it("the hook's fallbacks match tokens.css (when the tokens can't be read)", async () => {
    const tokens = readFileSync(resolve(__dirname, '../styles/tokens.css'), 'utf8');
    const px = (name: string) => Number(new RegExp(`${name}:\\s*(\\d+)px`).exec(tokens)?.[1]);
    const { STICKY_FALLBACK } = await import('../components/useFitsWindow');
    expect(STICKY_FALLBACK).toEqual({ topBar: px('--topbar-h'), gap: px('--space-3'), margin: px('--space-5') });
  });

  it('every tooltip in the results column opens leftwards, so none can push the page sideways', () => {
    mockWidth(1440);
    openHaze();
    fireEvent.click(within(screen.getByRole('region', { name: 'Shop' })).getByRole('button', { name: /Tesla Bullets/ }));
    const col = screen.getByTestId('results-column');
    const tips = [...col.querySelectorAll('.tipWrap')];
    expect(tips.length).toBeGreaterThan(0);
    for (const t of tips) expect(t).toHaveClass('tipRight');
  });
});

/* ───────── carry-over 2: one announcement for Share ───────── */

describe('carry-over 2: share announcements', () => {
  it('announces "Link copied" once in a single status region, and no button has its own live region', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    openHaze();
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    const region = screen.getByTestId('announcer');
    await waitFor(() => expect(region).toHaveTextContent('Link copied'));
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveAttribute('role', 'status');
    expect(document.querySelectorAll('button [aria-live], button[aria-live]')).toHaveLength(0);
    const live = [...document.querySelectorAll('[aria-live]')].filter((el) => /Link copied/.test(el.textContent ?? ''));
    expect(live).toEqual([region]);
    expect(writeText).toHaveBeenCalledTimes(1);
  });
});

/* ───────── carry-over 3: compare deltas ───────── */

describe('carry-over 3: compare deltas round first', () => {
  it('shows no "+0.0" when the builds differ by less than the displayed precision', () => {
    const l = makeSampleReport();
    const r = makeSampleReport();
    r.summary.weaponDps = l.summary.weaponDps + 0.01;
    r.summary.fullComboDamage = l.summary.fullComboDamage + 0.4;
    r.sources[0]!.perSecond = (l.sources[0]!.perSecond ?? 0) + 0.02;
    renderWithData(
      <>
        <CompareSummary left={l} right={r} />
        <DiffTable left={l} right={r} />
      </>,
    );
    expect(within(screen.getByTestId('compare-weaponDps')).queryByTestId('stat-delta')).toBeNull();
    expect(within(screen.getByTestId('compare-fullComboDamage')).queryByTestId('stat-delta')).toBeNull();
    expect(screen.queryByText('+0.0')).toBeNull();
    expect(screen.queryByText(/[+−]0\.0/)).toBeNull();
    for (const cell of document.querySelectorAll('.diffPos, .diffNeg')) expect(cell.textContent).not.toMatch(/^[+−]?0\.0$/);
  });
});

/* ───────── carry-over 4: scroll to the top when the hero changes ───────── */

describe('carry-over 4: hero change scrolls to the top', () => {
  it('scrolls to the top instantly when a hero is picked or the hero is changed', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    render(<AppShell load={{ status: 'ready', dataset: makeFixture() }} />);
    expect(scrollTo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Haze/ }));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, left: 0, behavior: 'instant' });
    fireEvent.click(screen.getByRole('button', { name: /Change hero/ }));
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it('does not scroll when the build changes but the hero does not', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    openHaze();
    scrollTo.mockClear();
    fireEvent.click(within(screen.getByRole('region', { name: 'Shop' })).getByRole('button', { name: /Tesla Bullets/ }));
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

/* ───────── the engine runs once per change ───────── */

describe('engine runs', () => {
  it('does not keep recomputing the build when nothing changes', async () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(engineModule, 'runEngine');
    openHaze();
    fireEvent.click(within(screen.getByRole('region', { name: 'Shop' })).getByRole('button', { name: /Tesla Bullets/ }));
    for (let i = 0; i < 4; i++) {
      await act(async () => {
        vi.advanceTimersByTime(100);
      });
    }
    const settled = spy.mock.calls.length;
    for (let i = 0; i < 20; i++) {
      await act(async () => {
        vi.advanceTimersByTime(100);
      });
    }
    expect(spy.mock.calls.length).toBe(settled);
  });
});
