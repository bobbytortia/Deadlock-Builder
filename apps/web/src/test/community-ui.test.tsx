import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import type { Dataset } from '@dbm/schema';
import rawDataset from '@data/dataset.json';
import raw from '../../../../testdata/community/build-256053.json';
import stats from '../../../../testdata/community/stats-hero1.json';
import type { ReactNode } from 'react';
import { normaliseBuild } from '@dbm/builds';
import { useLateSummary, stageSettings } from '../community/useStages';
import { DatasetProvider } from '../data/dataset';
import { languageLabel } from '../community/open';
import { AppShell } from '../App';
import { clearCommunityCache } from '../community/source';
import { indexDataset } from '../data/dataset';
import { buildReducer, emptyBuild } from '../state/build';
import { decodeBuild, encodeBuild, encodeHash, parseHash } from '../state/share';

const dataset = rawDataset as unknown as Dataset;
const AUTHOR_ID = '123456789';
const XSS = '<img src=x onerror=alert(1)>';

const json = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body }) as Response;

function buildFor(id: number, name?: string): unknown {
  const c = JSON.parse(JSON.stringify((raw as unknown[])[0])) as { hero_build: { hero_build_id: number; name: string } };
  c.hero_build.hero_build_id = id;
  if (name !== undefined) c.hero_build.name = name;
  return [c];
}

/** Live API mock: hero 1 stats, builds from the recorded fixture. The second build gets the hostile name. */
function mockLive() {
  const secondId = (stats as Array<{ hero_build_id: number }>)[1]!.hero_build_id;
  const f = vi.fn(async (url: string) => {
    const u = new URL(url);
    if (u.pathname.endsWith('hero-build-stats')) return json(stats);
    const id = Number(u.searchParams.get('build_id'));
    return json(buildFor(id, id === secondId ? XSS : undefined));
  });
  vi.stubGlobal('fetch', f);
  return { secondId };
}

const idx = indexDataset(dataset);
const inferno = () => ({ ...emptyBuild(), heroKey: 'hero_inferno' });

function mount(hash = '') {
  history.replaceState(null, '', hash || location.pathname);
  return render(<AppShell load={{ status: 'ready', dataset }} />);
}
async function openCommunity() {
  mount(encodeHash(idx, { mode: 'build', left: inferno(), right: emptyBuild() }));
  fireEvent.click(await screen.findByRole('tab', { name: 'Community' }, { timeout: 15000 }));
}

beforeEach(() => {
  clearCommunityCache();
  sessionStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('community builds UI', () => {
  it('tab switch lazy-loads the panel and My build still works when fetch rejects', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    await openCommunity();
    expect(await screen.findByText(/Snapshot from/, {}, { timeout: 15000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Build' }));
    expect(await screen.findByText('Weapon DPS', {}, { timeout: 15000 })).toBeInTheDocument();
  }, 40000);

  it('rows show matches, win rate and the late DPS', async () => {
    mockLive();
    await openCommunity();
    const row = await screen.findByTestId('build-row-256053', {}, { timeout: 15000 });
    expect(row).toHaveTextContent('249,741 matches');
    expect(row).toHaveTextContent('50.3%');
    const bar = within(row).getByRole('meter', { name: /win rate/i });
    expect(bar).toHaveAttribute('aria-valuenow', '50.3');
    expect(within(row).getByTestId('winrate-fill')).toHaveStyle({ width: '50.3%' });
    await waitFor(() => expect(within(row).getByTestId('late-summary')).toHaveTextContent(/DPS/), { timeout: 15000 });
    expect(screen.getByText(/Live/)).toBeInTheDocument();
  }, 40000);

  it('open stage loads it into the calculator', async () => {
    mockLive();
    await openCommunity();
    const row = await screen.findByTestId('build-row-256053', {}, { timeout: 15000 });
    fireEvent.click(within(row).getByRole('button', { name: /stages/ }));
    const dps = await within(row).findByTestId('stage-late-dps', {}, { timeout: 15000 });
    const shown = within(dps).getAllByText(/^[\d\s.\u2212-]+$/)[0]!.textContent;
    fireEvent.click(within(row).getByRole('button', { name: 'Open Late stage' }));
    // final review 7: the Open button's panel is hidden, so focus moves to the Build tab instead of dropping to <body>
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Build' })));
    const card = (await screen.findByText('Weapon DPS', {}, { timeout: 15000 })).parentElement!;
    await waitFor(() => expect(card).toHaveTextContent(shown!), { timeout: 15000 });
    expect(screen.getByText(/Loaded/)).toBeInTheDocument();
    expect(screen.getByText(/Started from community build|Based on community build/)).toBeInTheDocument();
  }, 40000);

  it('clicking the build card header toggles its stages', async () => {
    mockLive();
    await openCommunity();
    const row = await screen.findByTestId('build-row-256053', {}, { timeout: 15000 });
    const toggle = within(row).getByRole('button', { name: /stages/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(within(row).getByText('SN|P3R : Molten Fury'));
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await within(row).findByTestId('stage-late-dps', {}, { timeout: 15000 });
    // Buttons inside the header keep their own behaviour and don't toggle twice.
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  }, 40000);

  it('cb round-trips and an edit shows Started from community build', async () => {
    const left = { ...inferno(), boons: 10, origin: { id: 256053, v: 309, s: 'late' as const, name: null, edited: false } };
    const sb = encodeBuild(idx, left)!;
    expect(sb.cb).toEqual({ id: 256053, v: 309, s: 'late' });
    const back = decodeBuild(idx, sb).state;
    expect(back.origin).toMatchObject({ id: 256053, v: 309, s: 'late', edited: false });
    expect(buildReducer(back, { type: 'setBoons', boons: 11 }).origin?.edited).toBe(true);
    expect(buildReducer(back, { type: 'load', state: back }).origin?.edited).toBe(false);
    const hash = encodeHash(idx, { mode: 'build', left, right: emptyBuild() });
    expect(parseHash(idx, hash).kind).toBe('ok');

    mount(hash);
    expect(await screen.findByText(/Based on community build/, {}, { timeout: 15000 })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Level/), { target: { value: '12' } });
    expect(await screen.findByText(/Started from community build/)).toBeInTheDocument();
  }, 40000);

  it('author id never in the DOM', async () => {
    mockLive();
    await openCommunity();
    const row = await screen.findByTestId('build-row-256053', {}, { timeout: 15000 });
    fireEvent.click(within(row).getByRole('button', { name: /stages/ }));
    await within(row).findByTestId('stage-late-dps', {}, { timeout: 15000 });
    expect(document.body.innerHTML).not.toContain(AUTHOR_ID);
  }, 40000);

  it('player text is not HTML', async () => {
    const { secondId } = mockLive();
    await openCommunity();
    const row = await screen.findByTestId(`build-row-${secondId}`, {}, { timeout: 15000 });
    expect(row).toHaveTextContent(XSS);
    expect(row.querySelector('img[src="x"]')).toBeNull();
    expect(document.querySelector('img[src="x"]')).toBeNull();
  }, 40000);

  it('compare from two stages opens compare mode with both labels', async () => {
    mockLive();
    await openCommunity();
    const row = await screen.findByTestId('build-row-256053', {}, { timeout: 15000 });
    fireEvent.click(within(row).getByRole('button', { name: /stages/ }));
    await within(row).findByTestId('stage-late-dps', {}, { timeout: 15000 });
    fireEvent.click(within(row).getByRole('button', { name: 'Compare…' }));
    fireEvent.click(within(row).getByRole('button', { name: 'Pick Mid stage for compare' }));
    fireEvent.click(within(row).getByRole('button', { name: 'Pick Late stage for compare' }));
    fireEvent.click(screen.getByRole('button', { name: 'Compare these two' }));
    const left = await screen.findByText(/SN\|P3R : Molten Fury · Mid/, {}, { timeout: 15000 });
    expect(left).toBeInTheDocument();
    expect(screen.getByText(/SN\|P3R : Molten Fury · Late/)).toBeInTheDocument();
  }, 40000);

  it('an empty name shows Untitled build', async () => {
    const f = vi.fn(async (url: string) => {
      const u = new URL(url);
      if (u.pathname.endsWith('hero-build-stats')) return json(stats);
      return json(buildFor(Number(u.searchParams.get('build_id')), '   '));
    });
    vi.stubGlobal('fetch', f);
    await openCommunity();
    const row = await screen.findByTestId('build-row-256053', {}, { timeout: 15000 });
    expect(row).toHaveTextContent('Untitled build');
  }, 40000);
});

describe('useLateSummary', () => {
  it('drops summaries computed under older settings', async () => {
    const build = normaliseBuild((raw as unknown[])[0], { matches: 1, wins: 1, windowDays: 14 })!;
    const wrapper = ({ children }: { children: ReactNode }) => <DatasetProvider value={idx}>{children}</DatasetProvider>;
    const builds = [build];
    const a = stageSettings(inferno(), dataset);
    const { result, rerender } = renderHook(({ st }) => useLateSummary(builds, st), { wrapper, initialProps: { st: a } });
    await waitFor(() => expect(result.current[build.id]).toBeTruthy());
    const b = stageSettings({ ...inferno(), combat: { distanceMeters: 30, headshotRate: 0, groundStaySeconds: 1.5 } }, dataset);
    rerender({ st: b });
    expect(result.current).toEqual({});
    await waitFor(() => expect(result.current[build.id]).toBeTruthy());
  });
});

describe('languageLabel', () => {
  it('follows Valve language order', () => {
    expect([0, 1, 6, 7, 8, 9, 10, 11, 12, 99].map(languageLabel)).toEqual(['EN', 'DE', 'ZH', 'ZH-TW', 'RU', 'TH', 'JA', 'PT', 'PL', 'Lang 99']);
  });
});

describe('row badges', () => {
  it('shows no star count when favourites is 0 and the credit is exact', async () => {
    mockLive();
    await openCommunity();
    const row = await screen.findByTestId('build-row-256053', {}, { timeout: 15000 });
    expect(row).not.toHaveTextContent('★');
    expect(document.body).toHaveTextContent('Community builds and win rates from deadlock-api.com (in-game build browser and match data).');
  }, 40000);
});
