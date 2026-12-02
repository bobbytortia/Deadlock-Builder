/**
 * Lane tab UI (lane-mode spec §8, plan Task 7). The recommender runs in a worker double with a scripted result; match data
 * comes from a stubbed fetch (fixtures only, never the network).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { levelAtSouls } from '@dbm/builds';
import { computeBuild } from '@dbm/engine';
import type { LaneRequest, LaneResult, RankedItem } from '@dbm/optimiser';
import type { BuildInputDraft, Dataset } from '@dbm/schema';
import rawDataset from '@data/dataset.json';
import { AppShell } from '../App';
import { clearCommunityCache } from '../community/source';
import { indexDataset } from '../data/dataset';
import { fmt } from '../format';
import { createHandler, type InMsg, type OutMsg } from '../lane/worker';
import type { LaneWorkerLike } from '../lane/useLane';
import { clearMatchupCache } from '../lane/useMatchups';
import type { LaneSettings } from '../lane/settings';
import { DEFAULT_LANE } from '../lane/settings';
import { emptyBuild, type BuildState } from '../state/build';
import { encodeHash } from '../state/share';

const dataset = rawDataset as unknown as Dataset;
const idx = indexDataset(dataset);
const HERO = 'hero_inferno';
const ABRAMS = 'hero_atlas';
const LASH = 'hero_lash';
const HAZE = 'hero_haze';
const id = (k: string) => idx.heroByKey.get(k)!.id;
const item = (k: string) => dataset.items.find((i) => i.key === k)!;

const CLOSE = 'upgrade_close_range';
const CLIP = 'upgrade_clip_size';
const HEADSHOT = 'upgrade_headshot_booster';

const inferno = (): BuildState => ({ ...emptyBuild(), heroKey: HERO, combat: { ...emptyBuild().combat, distanceMeters: 5, headshotRate: 0.2 } });

const YOU_VS_E1: BuildInputDraft = {
  heroKey: HERO,
  boons: levelAtSouls(dataset.levels, 3000).boons,
  abilities: [1, 0, 'locked', 'locked'],
  items: [CLOSE, CLIP],
  conditions: {},
  combat: { distanceMeters: 5, headshotRate: 0.2 },
  target: { maxHealth: 3123, currentHealthPct: 100, bulletResistPct: 12, spiritResistPct: 7, meleeResistPct: 4, critReductionPct: 15 },
};

const RANKED: RankedItem[] = [
  { key: CLOSE, valuePct: 19.2, offencePct: 2.1, defencePct: 16.8, why: "cuts Abrams's melee damage to you by 22%" },
  { key: CLIP, valuePct: 5.4, offencePct: 5.4, defencePct: 0, why: '+5% damage into Abrams' },
  { key: HEADSHOT, valuePct: 0, offencePct: 0, defencePct: 0, why: 'no effect on this trade' },
];

const loadout = (heroKey: string, source: LaneResult['loadouts'][number]['source']) => ({
  heroKey,
  input: { heroKey, boons: 0, abilities: ['locked', 'locked', 'locked', 'locked'], items: [] } as BuildInputDraft,
  source,
});

function laneResult(req: LaneRequest, over: Partial<LaneResult> = {}): LaneResult {
  const others = [...(req.partnerKey ? [req.partnerKey] : []), ...req.enemyKeys];
  return {
    status: 'ok',
    base: { trade: 41 / 52, outPct: 41, inPct: 52 },
    suggested: { items: [CLOSE, CLIP], abilities: [1, 0, 'locked', 'locked'], verdict: { trade: 61 / 55, outPct: 61, inPct: 55 } },
    ranked: RANKED,
    loadouts: others.map((k) =>
      k === LASH ? loadout(k, { kind: 'none' }) : loadout(k, { kind: 'build', name: `${idx.heroByKey.get(k)!.name} lane build`, matches: 12000 }),
    ),
    meleeHeavy: others.filter((k) => k === ABRAMS),
    youVsEnemy1: YOU_VS_E1,
    ...over,
  };
}

/**
 * A worker double running the real lane message handler in-process with a scripted recommender. A request `hold` returns
 * true for never answers (a run still in progress).
 */
function stubWorker(result: (req: LaneRequest) => LaneResult = (r) => laneResult(r), hold: (req: LaneRequest) => boolean = () => false) {
  const reqs: LaneRequest[] = [];
  let made = 0;
  class FakeWorker implements LaneWorkerLike {
    onmessage: LaneWorkerLike['onmessage'] = null;
    onerror: LaneWorkerLike['onerror'] = null;
    private handle = createHandler((m: OutMsg) => {
      if (hold(reqs.at(-1)!)) return;
      setTimeout(() => this.onmessage?.({ data: m }), 0);
    }, {
      load: async () => dataset,
      recommend: (_d, req) => {
        reqs.push(req);
        return result(req);
      },
    });
    constructor() {
      made++;
    }
    postMessage(m: InMsg) {
      this.handle(m);
    }
    terminate() {}
  }
  vi.stubGlobal('Worker', FakeWorker);
  return { reqs, made: () => made };
}

const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;
/**
 * item-stats rows: Close Quarters 53% of 1 000, Extended Magazine 50 of 100 (few games), Headshot Booster 60% of 1 000,
 * Armor Piercer (not affordable, so not ranked) 70%, Return Fire (unmodelled) 65%, and an id the dataset doesn't know.
 */
const ROWS = [
  { item_id: item(CLOSE).id, wins: 530, matches: 1000 },
  { item_id: item(CLIP).id, wins: 50, matches: 100 },
  { item_id: item(HEADSHOT).id, wins: 600, matches: 1000 },
  { item_id: item('upgrade_aprounds').id, wins: 700, matches: 1000 },
  { item_id: item('upgrade_return_fire').id, wins: 650, matches: 1000 },
  { item_id: 99_999_999, wins: 4000, matches: 10000 },
];
const BASELINE = (100 * ROWS.reduce((a, r) => a + r.wins, 0)) / ROWS.reduce((a, r) => a + r.matches, 0);

function stubFetch(handler: (url: URL) => Promise<Response> = async () => json(ROWS)) {
  const f = vi.fn(async (url: string) => handler(new URL(url)));
  vi.stubGlobal('fetch', f);
  return f;
}

function mount(lane?: LaneSettings, left: BuildState = inferno()) {
  history.replaceState(null, '', encodeHash(idx, { mode: 'build', left, right: emptyBuild(), ...(lane ? { lane } : {}) }));
  return render(<AppShell load={{ status: 'ready', dataset }} />);
}
async function openLane() {
  fireEvent.click(await screen.findByRole('tab', { name: 'Lane' }, { timeout: 15000 }));
  return screen.findByRole('region', { name: 'Lane' }, { timeout: 15000 });
}
const FULL: LaneSettings = { ...DEFAULT_LANE, partner: HAZE, enemies: [ABRAMS, LASH] };

const original = window.matchMedia;
beforeEach(() => {
  clearMatchupCache();
  clearCommunityCache();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.matchMedia = original;
  history.replaceState(null, '', location.pathname);
});

describe('Lane tab', () => {
  it('appears as a fourth tab and lazy-loads its panel', async () => {
    stubWorker();
    stubFetch();
    mount();
    const tablist = await screen.findByRole('tablist', { name: 'Builder view' }, { timeout: 15000 });
    const tabs = within(tablist).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Build', 'Community', 'Best build', 'Lane']);
    expect(screen.queryByRole('region', { name: 'Lane' })).toBeNull(); // not loaded until opened
    const panel = await openLane();
    expect(within(panel).getByRole('heading', { name: /Lane · Infernus/ })).toBeInTheDocument();
  }, 30000);

  it('with no enemy chosen asks for one and does not run', async () => {
    const w = stubWorker();
    const f = stubFetch();
    mount();
    const panel = await openLane();
    expect(within(panel).getByText(/Pick at least one lane enemy/)).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 100));
    expect(w.reqs).toHaveLength(0);
    expect(w.made()).toBe(0);
    expect(f).not.toHaveBeenCalled();
  }, 30000);

  it('a full pick renders the loadouts, verdicts, suggested buy, table, match data and assumptions', async () => {
    // fix round 1: no console errors (a tooltip's block content inside a <p> logged DOM-nesting errors)
    const errors = vi.spyOn(console, 'error');
    const w = stubWorker();
    const f = stubFetch();
    mount(FULL);
    const panel = await openLane();
    await within(panel).findByTestId('lane-base', {}, { timeout: 15000 });
    // the request
    expect(w.reqs[0]).toMatchObject({ heroKey: HERO, partnerKey: HAZE, enemyKeys: [ABRAMS, LASH], souls: 3000, windowSeconds: 10 });
    expect(w.reqs[0]!.settings.combat).toEqual({ distanceMeters: 5, headshotRate: 0.2, groundStaySeconds: 1.5 });
    // loadouts, with the boons-only fallback named; melee-heavy heroes named
    const loadouts = within(panel).getByTestId('lane-loadouts');
    expect(loadouts).toHaveTextContent('Haze lane build');
    expect(loadouts).toHaveTextContent('Abrams lane build');
    expect(loadouts).toHaveTextContent('Lash: no community build: boons only');
    expect(within(panel).getByTestId('lane-melee')).toHaveTextContent('Abrams');
    // verdicts
    expect(within(panel).getByTestId('lane-base')).toHaveTextContent('Without items: you lose trades: you take 52%, they take 41% (10 s)');
    expect(within(panel).getByTestId('lane-suggested-verdict')).toHaveTextContent('you win trades: you take 55%, they take 61% (10 s)');
    // the suggested buy, with Open in calculator and Copy link
    const buy = within(panel).getByRole('list', { name: 'Suggested buy' });
    expect(within(buy).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining(item(CLOSE).name),
      expect.stringContaining(item(CLIP).name),
    ]);
    expect(within(panel).getByRole('button', { name: 'Open in calculator' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    // the ranked table: items at 0 hidden until "show all"
    const table = within(panel).getByRole('table', { name: 'Items ranked for this lane' });
    const head = within(table).getAllByRole('columnheader').map((th) => th.textContent);
    expect(head).toEqual(['Item', 'Trade', 'Offence', 'Defence', 'Why', 'vs Abrams', 'vs Lash']);
    const rows = () => within(table).getAllByRole('row').slice(1);
    expect(rows()).toHaveLength(2);
    const close = rows()[0]!;
    expect(close).toHaveTextContent(item(CLOSE).name);
    expect(close).toHaveTextContent('+19%');
    expect(close).toHaveTextContent('+2%');
    expect(close).toHaveTextContent('+17%');
    expect(close).toHaveTextContent("cuts Abrams's melee damage to you by 22%");
    const lift = `+${fmt(53 - BASELINE, 0)}`;
    await waitFor(() => expect(within(close).getAllByText(`53% (${lift})`)).toHaveLength(2), { timeout: 15000 });
    expect(within(rows()[1]!).getAllByText('few games')).toHaveLength(2);
    fireEvent.click(within(panel).getByRole('button', { name: /Show all/ }));
    expect(rows()).toHaveLength(3);
    // match data uses the since-patch window and only hero ids
    const since = Date.parse(`${dataset.meta.gameUpdate}T00:00:00Z`) / 1000;
    const urls = f.mock.calls.map((c) => new URL(c[0] as string));
    expect(urls.map((u) => u.searchParams.get('enemy_hero_ids')).sort()).toEqual([String(id(ABRAMS)), String(id(LASH))].sort());
    for (const u of urls) {
      expect(u.searchParams.get('hero_id')).toBe(String(id(HERO)));
      expect(u.searchParams.get('min_unix_timestamp')).toBe(String(since));
    }
    // data-only list, per enemy, with the spec §7 label
    const dataOnly = within(panel).getByRole('region', { name: 'Players buy this (not in the maths)' });
    // toHaveTextContent folds the thin-space thousands separator into a plain space
    const label = `players buy this vs Abrams: +${fmt(60 - BASELINE, 1)}% win rate, ${fmt(1000, 0).replace(/\s/g, ' ')} games`;
    expect(dataOnly).toHaveTextContent(label);
    expect(dataOnly).toHaveTextContent(`players buy this vs Lash: +${fmt(60 - BASELINE, 1)}% win rate`);
    expect(dataOnly).toHaveTextContent("Not in the maths: it works through effects the calculator doesn't model.");
    expect(dataOnly).not.toHaveTextContent(item(CLOSE).name); // in the maths
    expect(dataOnly).toHaveTextContent(`Return Fire: players buy this vs Abrams: +${fmt(65 - BASELINE, 1)}% win rate`); // unmodelled
    expect(dataOnly).not.toHaveTextContent('Armor Piercer'); // not a candidate at 3,000 souls: unpriced, not "not in the maths"
    // no partner filter; the match win rate is labelled as one
    expect(panel).toHaveTextContent(/no partner filter in match data/i);
    expect(panel).toHaveTextContent(/won .* of games where it was bought by 10:00/);
    // assumptions
    const assumptions = within(panel).getByRole('region', { name: 'Assumptions this rests on' });
    for (const a of ['A125', 'A126', 'A127', 'A128', 'A129', 'A130', 'A131', 'A132', 'A133']) expect(assumptions).toHaveTextContent(a);
    expect(panel.textContent).not.toMatch(/NaN|Infinity|∞/);
    expect(errors).not.toHaveBeenCalled();
  }, 40000);

  it('changing souls re-runs with the new budget', async () => {
    const w = stubWorker();
    stubFetch();
    mount({ ...DEFAULT_LANE, enemies: [ABRAMS, null] });
    const panel = await openLane();
    await within(panel).findByTestId('lane-base', {}, { timeout: 15000 });
    fireEvent.change(within(panel).getByLabelText('Souls'), { target: { value: '4500' } });
    await waitFor(() => expect(w.reqs.at(-1)!.souls).toBe(4500), { timeout: 15000 });
    fireEvent.change(within(panel).getByLabelText('Trade window (s)'), { target: { value: '15' } });
    await waitFor(() => expect(w.reqs.at(-1)!.windowSeconds).toBe(15), { timeout: 15000 });
  }, 30000);

  it('when the enemies deal no damage it says so, never NaN, Infinity or ∞ (Review Focus 4)', async () => {
    stubWorker((req) =>
      laneResult(req, {
        base: { trade: Infinity, outPct: 41, inPct: 0 },
        suggested: { items: [CLOSE], abilities: [1, 0, 'locked', 'locked'], verdict: { trade: Infinity, outPct: 60, inPct: 0 } },
        ranked: [{ key: CLOSE, valuePct: Infinity, offencePct: 0, defencePct: Infinity, why: 'blocks all damage' }, ...RANKED.slice(1)],
      }),
    );
    stubFetch();
    mount({ ...DEFAULT_LANE, enemies: [ABRAMS, null] });
    const panel = await openLane();
    const base = await within(panel).findByTestId('lane-base', {}, { timeout: 15000 });
    expect(base).toHaveTextContent('they deal no damage to you');
    expect(within(panel).getByTestId('lane-suggested-verdict')).toHaveTextContent('they deal no damage to you');
    await waitFor(() => expect(within(panel).queryAllByText('…')).toHaveLength(0), { timeout: 15000 });
    expect(panel.textContent).not.toMatch(/NaN|Infinity|∞/);
  }, 30000);

  it('an empty suggestion says no item improves the trade (Review Focus 3)', async () => {
    stubWorker((req) =>
      laneResult(req, {
        suggested: { items: [], abilities: [0, 'locked', 'locked', 'locked'], verdict: { trade: 41 / 52, outPct: 41, inPct: 52 } },
        ranked: [],
      }),
    );
    stubFetch();
    mount({ ...DEFAULT_LANE, souls: 800, enemies: [ABRAMS, null] });
    const panel = await openLane();
    expect(await within(panel).findByText('No item improves this trade at 800 souls', {}, { timeout: 15000 })).toBeInTheDocument();
    expect(within(panel).queryByRole('list', { name: 'Suggested buy' })).toBeNull();
  }, 30000);

  it('when match data fails the columns say unavailable and the maths stays (Review Focus 5)', async () => {
    stubWorker();
    stubFetch(async () => {
      throw new Error('offline');
    });
    mount({ ...DEFAULT_LANE, enemies: [ABRAMS, null] });
    const panel = await openLane();
    await within(panel).findByTestId('lane-base', {}, { timeout: 15000 });
    await waitFor(() => expect(within(panel).getAllByText('unavailable').length).toBeGreaterThan(0), { timeout: 15000 });
    expect(panel).toHaveTextContent(/match data unavailable/i);
    expect(within(panel).getByTestId('lane-base')).toHaveTextContent('you take 52%');
  }, 30000);
});

describe('Lane pickers (Review Focus 1)', () => {
  const options = (sel: HTMLElement) => within(sel).getAllByRole('option').map((o) => (o as HTMLOptionElement).value);

  it('exclude heroes already chosen and are clearable', async () => {
    stubWorker();
    stubFetch();
    mount({ ...DEFAULT_LANE, partner: HAZE, enemies: [ABRAMS, null] });
    const panel = await openLane();
    const partner = within(panel).getByLabelText('Partner');
    const e1 = within(panel).getByLabelText('Enemy 1');
    const e2 = within(panel).getByLabelText('Enemy 2');
    expect(partner).toHaveValue(HAZE);
    expect(e1).toHaveValue(ABRAMS);
    expect(e2).toHaveValue('');
    expect(options(partner)).toContain(HAZE);
    expect(options(partner)).not.toContain(HERO);
    expect(options(partner)).not.toContain(ABRAMS);
    expect(options(e1)).toContain(ABRAMS);
    expect(options(e1)).not.toContain(HAZE);
    expect(options(e1)).not.toContain(HERO);
    expect(options(e2)).not.toContain(HERO);
    expect(options(e2)).not.toContain(HAZE);
    expect(options(e2)).not.toContain(ABRAMS);
    expect(options(e2)).toContain(LASH);
    fireEvent.change(e2, { target: { value: LASH } });
    expect(within(panel).getByLabelText('Enemy 2')).toHaveValue(LASH);
    expect(options(within(panel).getByLabelText('Partner'))).not.toContain(LASH);
    fireEvent.click(within(panel).getByRole('button', { name: 'Clear partner' }));
    expect(within(panel).getByLabelText('Partner')).toHaveValue('');
    expect(options(within(panel).getByLabelText('Enemy 1'))).toContain(HAZE);
  }, 30000);

  it('changing My build hero to a lane pick clears that pick', async () => {
    stubWorker();
    stubFetch();
    mount({ ...DEFAULT_LANE, partner: HAZE, enemies: [ABRAMS, LASH] });
    await openLane();
    fireEvent.click(screen.getByRole('button', { name: /Change hero/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^Abrams/ }));
    const panel = await openLane();
    expect(within(panel).getByRole('heading', { name: /Lane · Abrams/ })).toBeInTheDocument();
    expect(within(panel).getByLabelText('Partner')).toHaveValue(HAZE);
    expect(within(panel).getByLabelText('Enemy 1')).toHaveValue(LASH);
    expect(within(panel).getByLabelText('Enemy 2')).toHaveValue('');
  }, 30000);
});

describe('Lane: Open in calculator', () => {
  it('loads the items, tiers and enemy-1 target at 100% health; the Build tab shows the numbers the Lane tab showed (spec §2)', async () => {
    const w = stubWorker();
    stubFetch();
    // My build's target at 40% current health: the lane ignores it (ruling R14) and Open sets 100%
    mount({ ...DEFAULT_LANE, enemies: [ABRAMS, null] }, { ...inferno(), target: { ...inferno().target, currentHealthPct: 40 } });
    const panel = await openLane();
    await within(panel).findByTestId('lane-base', {}, { timeout: 15000 });
    expect(w.reqs[0]!.settings.target.currentHealthPct).toBe(100);
    // spec §2: the suggested buy's sustained DPS incl. procs and full combo against enemy 1's stats, under the Build tab's names
    const want = computeBuild(dataset, YOU_VS_E1).summary;
    const vs = within(panel).getByTestId('lane-vs-enemy1');
    expect(vs).toHaveTextContent("Suggested buy against Abrams's stats: Sustained DPS incl. procs");
    expect(vs).toHaveTextContent('Full combo damage');
    const laneSustained = within(vs).getByTestId('lane-vs-enemy1-sustained').textContent;
    const laneCombo = within(vs).getByTestId('lane-vs-enemy1-combo').textContent;
    expect(laneSustained).toBe(fmt(want.weaponSustainedDps + want.procSustainedDps, 1));
    expect(laneCombo).toBe(fmt(want.fullComboDamage, 0));

    fireEvent.click(within(panel).getByRole('button', { name: 'Open in calculator' }));
    expect(screen.getByRole('tab', { name: 'Build' })).toHaveAttribute('aria-selected', 'true');
    const stat = (k: string) => screen.getByTestId(`stat-${k}`).querySelector('[data-stat-value]')!.textContent;
    // the Build tab's "Sustained DPS incl. procs" card is its own card when an item procs, otherwise the sustained card
    const sustainedCard = want.procSustainedDps > 0 ? 'sustainedInclProcs' : 'weaponSustainedDps';
    await waitFor(() => {
      expect(stat('weaponDps')).toBe(fmt(want.weaponDps, 1));
      expect(stat(sustainedCard)).toBe(laneSustained);
      expect(stat('fullComboDamage')).toBe(laneCombo);
    }, { timeout: 15000 });
    expect(screen.getByTestId(`stat-${sustainedCard}`)).toHaveTextContent('Sustained DPS incl. procs');
    const slots = screen.getByRole('region', { name: 'Item slots' });
    expect(slots).toHaveTextContent(item(CLOSE).name);
    expect(slots).toHaveTextContent(item(CLIP).name);
    // My build's target is enemy 1's resolved max health, resists and crit reduction, at 100% current health
    const tp = screen.getByRole('region', { name: 'Target' });
    const field = (label: string) => within(tp).getByLabelText(label);
    expect(field('Max health')).toHaveValue(3123);
    expect(field('Current health %')).toHaveValue(100);
    expect(field('Bullet resist %')).toHaveValue(12);
    expect(field('Spirit resist %')).toHaveValue(7);
    expect(field('Melee resist %')).toHaveValue(4);
    expect(field('Crit reduction %')).toHaveValue(15);
  }, 40000);
});

describe('Lane: community builds snapshot', () => {
  afterEach(() => {
    vi.doUnmock('@data/builds.json');
  });

  it("a failed snapshot load says the builds couldn't load, not that no hero has one", async () => {
    vi.doMock('@data/builds.json', () => {
      throw new Error('offline');
    });
    stubWorker((req) => laneResult(req, { loadouts: req.enemyKeys.map((k) => loadout(k, { kind: 'none' })) }));
    stubFetch();
    mount({ ...DEFAULT_LANE, enemies: [ABRAMS, null] });
    const panel = await openLane();
    const loadouts = await within(panel).findByTestId('lane-loadouts', {}, { timeout: 15000 });
    expect(loadouts).toHaveTextContent("Abrams: community builds couldn't load: boons only");
    expect(loadouts).not.toHaveTextContent('no community build');
  }, 30000);
});

describe('Lane: a result shown while a new pick runs', () => {
  it('disables Open in calculator and Copy link until the new result arrives, so the old build never pairs with the new enemy', async () => {
    // the second request (enemy 1 changed to Lash) never answers
    const w = stubWorker((r) => laneResult(r), (r) => r.enemyKeys[0] === LASH);
    stubFetch();
    mount({ ...DEFAULT_LANE, enemies: [ABRAMS, null] });
    const panel = await openLane();
    await within(panel).findByTestId('lane-base', {}, { timeout: 15000 });
    const open = () => within(panel).getByRole('button', { name: 'Open in calculator' });
    const copy = () => within(panel).getByRole('button', { name: 'Copy link' });
    expect(open()).toBeEnabled();
    expect(copy()).toBeEnabled();
    expect(panel).toHaveTextContent('Opens the suggested buy against Abrams as the target.');
    fireEvent.change(within(panel).getByLabelText('Enemy 1'), { target: { value: LASH } });
    await waitFor(() => expect(w.reqs.at(-1)!.enemyKeys).toEqual([LASH]), { timeout: 15000 });
    expect(within(panel).getByRole('status')).toHaveTextContent('Updating…');
    expect(within(panel).getByTestId('lane-base')).toBeInTheDocument(); // the previous result stays on screen
    expect(open()).toBeDisabled();
    expect(copy()).toBeDisabled();
    expect(panel).not.toHaveTextContent('against Lash');
    fireEvent.click(open());
    expect(screen.getByRole('tab', { name: 'Lane' })).toHaveAttribute('aria-selected', 'true');
  }, 30000);
});

describe('Lane at 375 px', () => {
  it('stacks, renders the table as cards and does not scroll sideways', async () => {
    window.matchMedia = vi.fn((query: string) => {
      const min = /min-width:\s*(\d+)px/.exec(query);
      const max = /max-width:\s*(\d+)px/.exec(query);
      const matches = (!min || 375 >= Number(min[1])) && (!max || 375 <= Number(max[1]));
      return { matches, media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false };
    }) as unknown as typeof window.matchMedia;
    // jsdom has no layout: as shell.test.tsx, load the panel's base (mobile) rules and check no fixed width exceeds 375 px
    const style = document.createElement('style');
    style.textContent = readFileSync(resolve(__dirname, '../lane/LanePanel.module.css'), 'utf8').replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
    document.head.appendChild(style);
    stubWorker();
    stubFetch();
    mount(FULL);
    const panel = await openLane();
    await within(panel).findByTestId('lane-base', {}, { timeout: 15000 });
    await waitFor(() => expect(within(panel).getAllByText(/^53%/).length).toBeGreaterThan(0), { timeout: 15000 });
    const px = (v: string) => (v.endsWith('px') ? parseFloat(v) : 0);
    for (const el of [panel, ...panel.querySelectorAll<HTMLElement>('*')]) {
      const cs = getComputedStyle(el);
      expect(px(cs.width), `${el.className} width`).toBeLessThanOrEqual(375);
      expect(px(cs.minWidth), `${el.className} min-width`).toBeLessThanOrEqual(375);
    }
    style.remove();
    expect(within(panel).queryByRole('table')).toBeNull();
    const cards = within(panel).getByRole('list', { name: 'Items ranked for this lane' });
    expect(within(cards).getAllByRole('listitem')).toHaveLength(2);
    expect(cards).toHaveTextContent("cuts Abrams's melee damage to you by 22%");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(375);
  }, 30000);
});
