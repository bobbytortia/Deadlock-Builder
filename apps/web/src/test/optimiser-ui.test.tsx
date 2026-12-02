import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { levelAtSouls } from '@dbm/builds';
import { computeBuild, effectiveHp, measure } from '@dbm/engine';
import type { BuyStage, ItemBreakdown, OptimiseRequest, OptimiseResult, Scored } from '@dbm/optimiser';
import type { BuildInputDraft, Dataset } from '@dbm/schema';
import rawDataset from '@data/dataset.json';
import { AppShell } from '../App';
import { ToastProvider } from '../components/toast';
import { DatasetProvider, indexDataset } from '../data/dataset';
import { fmt } from '../format';
import OptimiserPanel from '../optimiser/OptimiserPanel';
import { details as realDetails } from '../optimiser/engine';
import { SUSTAINED_INCL_PROCS } from '../labels';
import { DEFAULT_OPT, toRequest, type OptSettings } from '../optimiser/settings';
import { draftFor as viewDraftFor, resultLabel } from '../optimiser/view';
import type { WorkerLike } from '../optimiser/useOptimiser';
import { createHandler, type InMsg, type OutMsg } from '../optimiser/worker';
import { emptyBuild, toDraft, type BuildState } from '../state/build';
import { encodeHash, fromBase64Url, parseHash, toBase64Url } from '../state/share';

// computeBuild passes through to the real engine; final review 8 counts its calls
vi.mock('@dbm/engine', async (orig) => {
  const m = await orig<typeof import('@dbm/engine')>();
  return { ...m, computeBuild: vi.fn(m.computeBuild) };
});

const dataset = rawDataset as unknown as Dataset;
const idx = indexDataset(dataset);
const HERO = 'hero_inferno';
const ITEMS = [
  'upgrade_clip_size',
  'upgrade_close_range',
  'upgrade_health',
  'upgrade_endurance',
  'upgrade_regenerating_bullet_shield',
  'upgrade_toxic_bullets',
  'upgrade_acolytes_glove',
];
const ABILITIES: Scored['abilities'] = [1, 0, 0, 'locked'];
const inferno = (): BuildState => ({ ...emptyBuild(), heroKey: HERO, combat: { distanceMeters: 5, headshotRate: 0.2, groundStaySeconds: 1.5 } });

/** The engine input the optimiser scores a build with (packages/optimiser toInput), built independently here. */
function draftFor(req: OptimiseRequest, items: string[], abilities: Scored['abilities']): BuildInputDraft {
  const s = req.settings;
  return { heroKey: req.heroKey, boons: levelAtSouls(dataset.levels, req.souls).boons, abilities, items, conditions: s.conditions, combat: s.combat, target: s.target };
}
function scored(req: OptimiseRequest, items = ITEMS, abilities = ABILITIES): Scored {
  const d = draftFor(req, items, abilities);
  return { items, abilities, value: measure(dataset, d, req.measure), ehp: effectiveHp(dataset, d, req.bulletShare).ehp };
}
function doneFor(req: OptimiseRequest, over: Partial<Extract<OptimiseResult, { status: 'done' | 'partial' }>> = {}): OptimiseResult {
  const best = scored(req);
  const alt = scored(req, ITEMS.slice(0, 6));
  return {
    status: 'done', best, alternatives: [alt], proven: true, gapPct: null, evaluated: 41_200, elapsedMs: 2300,
    noGreenEhp: 1500, conditionsRelied: ['assumes target within 15 m (your distance setting: 5 m)'], ...over,
  };
}

/** A worker double running the real message handler in-process, with a scripted optimise and the real buy order. */
function stubWorker(result: (req: OptimiseRequest) => OptimiseResult) {
  const reqs: OptimiseRequest[] = [];
  class FakeWorker implements WorkerLike {
    onmessage: WorkerLike['onmessage'] = null;
    onerror: WorkerLike['onerror'] = null;
    private handle = createHandler((m) => setTimeout(() => this.onmessage?.({ data: m }), 0), {
      load: async () => dataset,
      optimise: async (_d, req) => { reqs.push(req); return result(req); },
      details: realDetails,
    });
    postMessage(m: InMsg) { this.handle(m); }
    terminate() {}
  }
  vi.stubGlobal('Worker', FakeWorker);
  return reqs;
}

afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, '', location.pathname);
});

function mountApp(opt: OptSettings) {
  history.replaceState(null, '', encodeHash(idx, { mode: 'build', left: inferno(), right: emptyBuild(), opt }));
  return render(<AppShell load={{ status: 'ready', dataset }} />);
}
const statText = (id: string) => screen.getByTestId(id).querySelector('[data-stat-value]')!.textContent;

async function findBest() {
  fireEvent.click(await screen.findByRole('tab', { name: 'Best build' }, { timeout: 15000 }));
  fireEvent.click(await screen.findByRole('button', { name: 'Find best build' }, { timeout: 15000 }));
  return screen.findByTestId('opt-result', {}, { timeout: 15000 });
}

describe('Best build: open in calculator', () => {
  it('open in calculator shows identical numbers (weapon DPS)', async () => {
    const reqs = stubWorker((req) => doneFor(req));
    mountApp({ ...DEFAULT_OPT, souls: 9000, measure: 'weapon' });
    const card = await findBest();
    const shown = within(card).getByTestId('opt-measure').querySelector('[data-stat-value]')!.textContent;
    expect(shown).toBe(fmt(scored(reqs[0]!).value, 1));
    // the request carries the Build tab's settings
    expect(reqs[0]!.settings.combat).toEqual({ distanceMeters: 5, headshotRate: 0.2, groundStaySeconds: 1.5 });
    fireEvent.click(within(card).getByRole('button', { name: 'Open in calculator' }));
    expect(screen.getByRole('tab', { name: 'Build' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(statText('stat-sustainedInclProcs')).toBe(shown), { timeout: 15000 });
  }, 40000);

  // final review I1: the measure's name is a Build-tab card's name, and that card shows the measure's value
  const NO_PROCS = ['upgrade_clip_size', 'upgrade_health', 'upgrade_endurance'];
  it.each([
    ['weapon, with item procs', 'weapon', ITEMS],
    ['weapon, no item procs', 'weapon', NO_PROCS],
    ['full combo', 'combo', ITEMS],
  ] as const)('after Open, the Build-tab card with the measure label shows the measure value (%s)', async (_name, m, items) => {
    stubWorker((req) => ({ ...doneFor(req), best: scored(req, [...items]) } as OptimiseResult));
    mountApp({ ...DEFAULT_OPT, souls: 9000, measure: m });
    const card = await findBest();
    const measureCard = within(card).getByTestId('opt-measure');
    const label = measureCard.firstElementChild!.textContent!;
    const shown = measureCard.querySelector('[data-stat-value]')!.textContent;
    if (items === NO_PROCS) {
      const req = baseReq({ measure: m });
      expect(computeBuild(dataset, draftFor(req, [...items], ABILITIES)).summary.procSustainedDps).toBe(0); // precondition
    }
    fireEvent.click(within(card).getByRole('button', { name: 'Open in calculator' }));
    await waitFor(() => {
      const cards = screen.getAllByText(label, { exact: true }).map((el) => el.closest('[data-testid^="stat-"]')).filter((c): c is HTMLElement => c !== null);
      expect(cards.length).toBeGreaterThan(0);
      for (const c of cards) expect(c.querySelector('[data-stat-value]')!.textContent).toBe(shown);
    }, { timeout: 15000 });
  }, 40000);

  it('Open in calculator hands focus to the Build tab, not <body> (final review 7)', async () => {
    stubWorker((req) => doneFor(req));
    mountApp({ ...DEFAULT_OPT, souls: 9000, measure: 'weapon' });
    const card = await findBest();
    const open = within(card).getByRole('button', { name: 'Open in calculator' });
    open.focus();
    fireEvent.click(open);
    const buildTab = screen.getByRole('tab', { name: 'Build' });
    await waitFor(() => expect(document.activeElement).toBe(buildTab));
  }, 40000);

  it('open in calculator shows identical numbers (full combo)', async () => {
    stubWorker((req) => doneFor(req));
    mountApp({ ...DEFAULT_OPT, souls: 9000, measure: 'combo' });
    const card = await findBest();
    const shown = within(card).getByTestId('opt-measure').querySelector('[data-stat-value]')!.textContent;
    fireEvent.click(within(card).getByRole('button', { name: 'Open in calculator' }));
    await waitFor(() => expect(statText('stat-fullComboDamage')).toBe(shown), { timeout: 15000 });
  }, 40000);

  it('open in calculator gives the engine the same input (fight measure)', async () => {
    stubWorker((req) => doneFor(req));
    mountApp({ ...DEFAULT_OPT, souls: 9000, measure: 'fight', window: 12 });
    const card = await findBest();
    const shown = within(card).getByTestId('opt-measure').querySelector('[data-stat-value]')!.textContent;
    fireEvent.click(within(card).getByRole('button', { name: 'Open in calculator' }));
    await waitFor(() => {
      const r = parseHash(idx, location.hash);
      if (r.kind !== 'ok') throw new Error('no hash yet');
      expect(r.state.left.items).toEqual(ITEMS);
      expect(fmt(measure(dataset, toDraft(r.state.left)!, { kind: 'fight', windowSeconds: 12 }), 0)).toBe(shown);
    }, { timeout: 5000 });
  }, 40000);
});

/* ───────────── panel-level tests with a scripted worker ───────────── */

function mockWorker() {
  const sent: InMsg[] = [];
  const made: WorkerLike[] = [];
  const factory = (): WorkerLike => {
    const w: WorkerLike = { postMessage: (m) => { sent.push(m); }, terminate: vi.fn(), onmessage: null, onerror: null };
    made.push(w);
    return w;
  };
  const emit = (m: OutMsg) => act(() => made.at(-1)!.onmessage?.({ data: m }));
  return { sent, made, factory, emit };
}

function Harness({ initial, factory, onOpen, left }: { initial: OptSettings; factory: () => WorkerLike; onOpen?: (s: BuildState) => void; left?: BuildState }) {
  const [opt, setOpt] = useState(initial);
  return (
    <ToastProvider>
      <DatasetProvider value={idx}>
        <OptimiserPanel hero={idx.heroByKey.get(HERO)!} left={left ?? inferno()} opt={opt} onOptChange={setOpt} onOpen={onOpen ?? (() => {})} makeWorker={factory} />
      </DatasetProvider>
    </ToastProvider>
  );
}

const baseReq = (opt: Partial<OptSettings> = {}): OptimiseRequest => {
  const o = { ...DEFAULT_OPT, souls: 9000, measure: 'weapon' as const, ...opt };
  const l = inferno();
  return {
    heroKey: HERO, souls: o.souls, measure: o.measure === 'fight' ? { kind: 'fight', windowSeconds: o.window } : { kind: o.measure }, minGreen: o.minGreen,
    locks: [], excludes: [], settings: { conditions: l.conditions, combat: l.combat, target: l.target }, bulletShare: 0.5, timeLimitMs: 10_000,
  };
};

async function runWith(result: OptimiseResult, opt: Partial<OptSettings> = {}) {
  const m = mockWorker();
  render(<Harness initial={{ ...DEFAULT_OPT, souls: 9000, measure: 'weapon', ...opt }} factory={m.factory} />);
  fireEvent.click(screen.getByRole('button', { name: 'Find best build' }));
  expect(m.sent[0]).toMatchObject({ type: 'run', id: 1 });
  m.emit({ type: 'result', id: 1, result });
  return m;
}

describe('Best build: honest labels', () => {
  it('badge shows proven vs gap: proven', async () => {
    await runWith(doneFor(baseReq(), { proven: true, status: 'done', gapPct: null }));
    const label = screen.getByTestId('opt-label');
    expect(label).toHaveTextContent('Proven best');
    expect(label).toHaveTextContent(/for these settings/);
    expect(label).not.toHaveTextContent(/not proven/);
    expect(screen.queryByRole('button', { name: /Keep proving/ })).toBeNull();
  });

  it('badge shows proven vs gap: not proven, within the gap when it is under 10%', async () => {
    await runWith(doneFor(baseReq(), { proven: false, status: 'done', gapPct: 3.2 }));
    const label = screen.getByTestId('opt-label');
    expect(label).toHaveTextContent('Best found · not proven');
    expect(label).toHaveTextContent('within 3.2% of the best possible');
    expect(label).not.toHaveTextContent('Proven best');
    expect(screen.getByRole('button', { name: /Keep proving/ })).toBeEnabled();
  });

  it.each([[12.5], [null]])('badge shows proven vs gap: not proven, no gap claim when the gap is %s', async (gapPct) => {
    await runWith(doneFor(baseReq(), { proven: false, status: 'done', gapPct }));
    const label = screen.getByTestId('opt-label');
    expect(label).toHaveTextContent('Best found · not proven');
    expect(label).not.toHaveTextContent(/within/);
    expect(label).not.toHaveTextContent(/local|swap/i);
  });

  it('badge shows proven vs gap: partial says the search was cut short', async () => {
    await runWith(doneFor(baseReq(), { proven: false, status: 'partial', gapPct: 4 }));
    const label = screen.getByTestId('opt-label');
    expect(label).toHaveTextContent('Best found · not proven');
    expect(label).toHaveTextContent('within 4.0% of the best possible');
    expect(label).toHaveTextContent(/cut short at the 10 s time limit/);
  });

  it('keep proving extends a finished, unproven run by 30 s', async () => {
    const m = await runWith(doneFor(baseReq(), { proven: false, status: 'partial', gapPct: 40 }));
    fireEvent.click(screen.getByRole('button', { name: /Keep proving/ }));
    expect(m.sent.at(-1)).toEqual({ type: 'extend', id: 1, addMs: 30_000 });
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    // the earlier best stays on screen while the proof continues
    expect(screen.getByTestId('opt-result')).toBeInTheDocument();
  });

  it('shows the conditions relied on and EHP against no greens', async () => {
    await runWith(doneFor(baseReq()));
    const card = screen.getByTestId('opt-result');
    expect(card).toHaveTextContent('assumes target within 15 m (your distance setting: 5 m)');
    expect(within(card).getByTestId('opt-ehp')).toHaveTextContent(/no greens: 1\s?500/);
  });

  it('every number carries the approximate dot with its assumptions where it should', async () => {
    await runWith(doneFor(baseReq({ measure: 'fight' }), {}), { measure: 'fight' });
    const ehp = screen.getByTestId('opt-ehp');
    expect(within(ehp).getByRole('img', { name: 'approximate' })).toBeInTheDocument();
    expect(ehp).toHaveTextContent('A122');
    const m = screen.getByTestId('opt-measure');
    expect(within(m).getByRole('img', { name: 'approximate' })).toBeInTheDocument();
    expect(m).toHaveTextContent('A121');
    // spec 6.6.6 (final review I2): the fight assumption states what it leaves out
    expect(m).toHaveTextContent('Melee, alt fire and extra targets (chains, bounces) are not counted; spin-up weapons fire at full spin from t = 0.');
  });
});

describe('Best build: progress, infeasible and alternatives', () => {
  it('shows progress with a Cancel button, and the best so far once phase 1 is done', async () => {
    const m = mockWorker();
    render(<Harness initial={{ ...DEFAULT_OPT, souls: 9000, measure: 'weapon' }} factory={m.factory} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find best build' }));
    m.emit({ type: 'progress', id: 1, evaluated: 41_200, best: null, phase: 1 });
    // fix round 1: only the phase is live; the ticking counter is visible but outside the live region
    const live = screen.getByRole('status', { name: 'Search progress' });
    expect(live).toHaveTextContent(/^Searching…$/);
    const counter = screen.getByTestId('opt-counter');
    expect(counter).toHaveTextContent(/41\s?200 builds/);
    expect(counter).toHaveAttribute('aria-hidden', 'true');
    expect(live).not.toContainElement(counter);
    expect(live).not.toContainElement(screen.getByRole('button', { name: 'Cancel' }));
    m.emit({ type: 'progress', id: 1, evaluated: 50_000, best: scored(baseReq()), phase: 2 });
    expect(screen.getByTestId('opt-result')).toHaveTextContent(/searching for proof/i);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(m.made[0]!.terminate).toHaveBeenCalled();
    expect(screen.queryByTestId('opt-result')).toBeNull();
  });

  it('progress messages for the same build do not re-run the engine on the main thread (final review 8)', () => {
    const m = mockWorker();
    render(<Harness initial={{ ...DEFAULT_OPT, souls: 9000, measure: 'weapon' }} factory={m.factory} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find best build' }));
    const b = scored(baseReq());
    m.emit({ type: 'progress', id: 1, evaluated: 100, best: { ...b }, phase: 2 });
    const calls = vi.mocked(computeBuild).mock.calls.length;
    // phase 2 re-sends its best at least every 200 ms: a new object each time, same items and tiers
    for (let i = 0; i < 5; i++) m.emit({ type: 'progress', id: 1, evaluated: 200 + i, best: { ...b, items: [...b.items], abilities: [...b.abilities] as Scored['abilities'] }, phase: 2 });
    expect(vi.mocked(computeBuild).mock.calls.length).toBe(calls);
    // a different build is worked out again
    m.emit({ type: 'progress', id: 1, evaluated: 300, best: scored(baseReq(), ITEMS.slice(0, 6)), phase: 2 });
    expect(vi.mocked(computeBuild).mock.calls.length).toBeGreaterThan(calls);
  });

  it('a phase 1 best shows as still searching, without its (not yet known) EHP', () => {
    const m = mockWorker();
    render(<Harness initial={{ ...DEFAULT_OPT, souls: 9000, measure: 'weapon' }} factory={m.factory} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find best build' }));
    m.emit({ type: 'progress', id: 1, evaluated: 900, best: { ...scored(baseReq()), ehp: 0 }, phase: 1 });
    expect(screen.getByTestId('opt-label')).toHaveTextContent(/Best so far.*still searching/);
    expect(screen.getByTestId('opt-ehp').querySelector('[data-stat-value]')).toHaveTextContent('—');
    expect(screen.queryByRole('button', { name: 'Open in calculator' })).toBeNull();
  });

  it('infeasible shows reason, no run', () => {
    const m = mockWorker();
    // four greens cost at least 3,200 souls: 1,000 is not enough
    render(<Harness initial={{ ...DEFAULT_OPT, souls: 1000, measure: 'weapon', minGreen: 4 }} factory={m.factory} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/green minimum of 4/);
    expect(alert).toHaveTextContent(/lower the green minimum|raise the souls/i);
    const find = screen.getByRole('button', { name: 'Find best build' });
    expect(find).toBeDisabled();
    fireEvent.click(find);
    expect(m.made).toHaveLength(0);
    expect(m.sent).toHaveLength(0);
  });

  it('an infeasible answer from the worker shows its reason', async () => {
    await runWith({ status: 'infeasible', reason: 'Locked Toxic Bullets already includes its component.' });
    expect(screen.getByRole('alert')).toHaveTextContent('Locked Toxic Bullets already includes its component.');
    expect(screen.queryByTestId('opt-result')).toBeNull();
  });

  it('a search that finds nothing says so without claiming no build exists, and suggests lowering the minimum EHP (final review 5)', async () => {
    await runWith({ status: 'infeasible', reason: 'The search found no build meeting the minimum EHP of 6000; the highest it reached was 1513.' });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/^No build found\. The search found no build meeting the minimum EHP of 6000/);
    expect(alert).not.toHaveTextContent(/fits these settings/);
    expect(alert).toHaveTextContent(/lower the green minimum or the minimum EHP/i);
  });

  it('lists alternatives with their difference and an Open button', async () => {
    const opened: BuildState[] = [];
    const m = mockWorker();
    render(<Harness initial={{ ...DEFAULT_OPT, souls: 9000, measure: 'weapon' }} factory={m.factory} onOpen={(s) => opened.push(s)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find best build' }));
    const r = doneFor(baseReq());
    m.emit({ type: 'result', id: 1, result: r });
    const row = screen.getByTestId('alt-1');
    const best = (r as Extract<OptimiseResult, { status: 'done' | 'partial' }>).best.value;
    const alt = (r as Extract<OptimiseResult, { status: 'done' | 'partial' }>).alternatives[0]!.value;
    expect(row).toHaveTextContent(fmt(((alt - best) / best) * 100, 1) + '%');
    fireEvent.click(within(row).getByRole('button', { name: 'Open alternative 1' }));
    expect(opened[0]).toMatchObject({ heroKey: HERO, items: ITEMS.slice(0, 6), boons: levelAtSouls(dataset.levels, 9000).boons, combat: inferno().combat });
  });
});

describe('Best build: item cards and buy order', () => {
  const order: BuyStage[] = [
    { stage: 'lane', souls: 3000, items: ['upgrade_clip_size', 'upgrade_health'], bought: ['upgrade_clip_size', 'upgrade_health'], purchases: [{ key: 'upgrade_clip_size', price: 800, replaces: [] }, { key: 'upgrade_health', price: 1200, replaces: [] }], abilities: [0, 'locked', 'locked', 'locked'], value: 50, greens: 1, complete: false },
    { stage: 'early', souls: 9000, items: ITEMS, bought: ['upgrade_close_range', 'upgrade_toxic_bullets'], purchases: [{ key: 'upgrade_close_range', price: 1000, replaces: [] }, { key: 'upgrade_toxic_bullets', price: 2800, replaces: ['upgrade_clip_size', 'upgrade_close_range'] }], abilities: ABILITIES, value: 120, greens: 3, complete: true },
    { stage: 'mid', souls: 9000, items: ITEMS, bought: [], purchases: [], abilities: ABILITIES, value: 120, greens: 3, complete: true },
  ];
  const items: ItemBreakdown[] = [
    {
      key: 'upgrade_toxic_bullets', stage: 'early', describes: ['Bullets apply bleed.', '+12% weapon damage'],
      added: { value: 22.8, pct: 19.7 },
      abilities: [
        { slot: 1, name: 'Napalm', perUseDeltaPct: 24, perSecondDeltaPct: 24, newDamage: false, cooldownDeltaS: -2.1 },
        { slot: 3, name: 'Afterburn', perUseDeltaPct: null, perSecondDeltaPct: null, newDamage: true, cooldownDeltaS: null },
      ],
      thresholds: ['4,800 weapon souls: +18% → +46% weapon damage'],
    },
    { key: 'upgrade_health', stage: 'lane', describes: ['+210 max health'], added: { value: 0, pct: 0 }, abilities: [], thresholds: [] },
  ];

  it('cards list stage, added value, ability changes', async () => {
    const m = await runWith(doneFor(baseReq()));
    expect(screen.getByText(/Working out the buy order/)).toBeInTheDocument();
    m.emit({ type: 'details', id: 1, details: { status: 'ok', order, items } });
    const card = screen.getByTestId('item-card-upgrade_toxic_bullets');
    expect(card).toHaveTextContent('Toxic Bullets');
    expect(card).toHaveTextContent(/Buy at\s*Early/);
    expect(card).toHaveTextContent('+19.7% sustained DPS incl. procs');
    expect(card).toHaveTextContent('Bullets apply bleed.');
    expect(card).toHaveTextContent(/Napalm.*\+24\.0% per use.*cooldown −2\.1 s/);
    expect(card).toHaveTextContent(/Afterburn.*now deals damage/);
    expect(card).toHaveTextContent('4,800 weapon souls: +18% → +46% weapon damage');
    // cards follow the buy order: lane items first
    const cards = screen.getAllByTestId(/^item-card-/);
    expect(cards[0]).toHaveAttribute('data-testid', 'item-card-upgrade_health');
    expect(screen.getByTestId('item-card-upgrade_health')).toHaveTextContent(/no measurable change/i);
  });

  it('the stage strip shows each distinct stage once with its measure', async () => {
    const m = await runWith(doneFor(baseReq()));
    m.emit({ type: 'details', id: 1, details: { status: 'ok', order, items } });
    expect(screen.getByTestId('buy-stage-lane')).toHaveTextContent('50.0');
    expect(screen.getByTestId('buy-stage-early')).toHaveTextContent('120.0');
    // mid has the same souls as early (the budget is 9,000), so it isn't repeated
    expect(screen.queryByTestId('buy-stage-mid')).toBeNull();
    expect(within(screen.getByTestId('buy-stage-lane')).getAllByRole('img').length).toBeGreaterThanOrEqual(2);
  });

  it('the step list numbers every purchase, keeps a running total and names what each upgrade replaces', async () => {
    const m = await runWith(doneFor(baseReq()));
    m.emit({ type: 'details', id: 1, details: { status: 'ok', order, items } });
    expect(screen.getByText('Step by step')).toBeInTheDocument();
    const lists = screen.getAllByRole('list', { name: /souls$/ });
    expect(lists).toHaveLength(2);
    const list = lists[0]!.parentElement!;
    const rows = lists.flatMap((l) => within(l).getAllByRole('listitem'));
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.getAttribute('data-step'))).toEqual(['1', '2', '3', '4']);
    const n = (v: number) => fmt(v, 0);
    expect(rows[0]!.textContent).toBe(`1Extended Magazine+${n(800)} souls${n(800)} souls spent`);
    expect(rows[1]!.textContent).toBe(`2Extra Healthgreen+${n(1200)} souls${n(2000)} souls spent`);
    expect(rows[3]!.textContent).toBe(`4Toxic Bulletsupgrades Extended Magazine, Close Quarters+${n(2800)} souls${n(5800)} souls spent`);
    expect(within(rows[1]!).getByText('green')).toBeInTheDocument();
    expect(within(rows[0]!).queryByText('green')).toBeNull();
    expect(screen.getByRole('heading', { name: `Lane \u00b7 ${n(3000)} souls` })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: `Early \u00b7 ${n(9000)} souls` })).toBeInTheDocument();
    expect(lists[1]).toHaveAttribute('start', '3');
    expect(within(list).queryByRole('heading', { name: /^Mid \u00b7/ })).toBeNull();
  });

  it('a failed breakdown is reported without hiding the result', async () => {
    const m = await runWith(doneFor(baseReq()));
    m.emit({ type: 'details', id: 1, details: { status: 'error', message: 'boom' } });
    expect(screen.getByTestId('opt-result')).toBeInTheDocument();
    expect(screen.getByText(/couldn.t work out the buy order/i)).toBeInTheDocument();
  });
});

describe('Best build: fix round 1', () => {
  const stage = (id: BuyStage['stage'], souls: number): BuyStage => ({ stage: id, souls, items: ITEMS, bought: ITEMS, purchases: ITEMS.map((key) => ({ key, price: 100, replaces: [] })), abilities: ABILITIES, value: 1, greens: 3, complete: true });

  it('before → after comes from the breakdown, not the result value, and says which build it describes', async () => {
    const r = doneFor(baseReq());
    const bestValue = (r as Extract<OptimiseResult, { status: 'done' | 'partial' }>).best.value;
    // the breakdown's exhaustive tiers score 250 with the item and 200 without: not best.value (about 149)
    const items: ItemBreakdown[] = [{ key: 'upgrade_toxic_bullets', stage: 'early', describes: [], added: { value: 50, pct: 25 }, abilities: [], thresholds: [] }];
    const m = await runWith(r);
    m.emit({ type: 'details', id: 1, details: { status: 'ok', order: [stage('early', 9000)], items } });
    const card = screen.getByTestId('item-card-upgrade_toxic_bullets');
    expect(card).toHaveTextContent('+25.0% sustained DPS incl. procs');
    expect(card).toHaveTextContent('(200.0 → 250.0)');
    expect(card).not.toHaveTextContent(fmt(bestValue, 1));
    const note = screen.getByTestId('items-tiers-note');
    expect(note).toHaveTextContent(/best ability tiers/);
    expect(note).toHaveTextContent('250.0');
    expect(note).toHaveTextContent(fmt(bestValue, 1));
  });

  it('no tiers note when the breakdown agrees with the result', async () => {
    const r = doneFor(baseReq());
    const v = (r as Extract<OptimiseResult, { status: 'done' | 'partial' }>).best.value;
    const items: ItemBreakdown[] = [{ key: 'upgrade_toxic_bullets', stage: 'early', describes: [], added: { value: v / 5, pct: 25 }, abilities: [], thresholds: [] }];
    const m = await runWith(r);
    m.emit({ type: 'details', id: 1, details: { status: 'ok', order: [stage('early', 9000)], items } });
    expect(screen.getByTestId('item-card-upgrade_toxic_bullets')).toHaveTextContent(`(${fmt(v * 0.8, 1)} → ${fmt(v, 1)})`);
    expect(screen.queryByTestId('items-tiers-note')).toBeNull();
  });

  it('the live region says the phase, then Done', async () => {
    const m = mockWorker();
    render(<Harness initial={{ ...DEFAULT_OPT, souls: 9000, measure: 'weapon' }} factory={m.factory} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find best build' }));
    m.emit({ type: 'progress', id: 1, evaluated: 9, best: scored(baseReq()), phase: 2 });
    expect(screen.getByRole('status', { name: 'Search progress' })).toHaveTextContent(/^Proving…$/);
    m.emit({ type: 'result', id: 1, result: doneFor(baseReq()) });
    expect(screen.getByRole('status', { name: 'Search progress' })).toHaveTextContent(/^Done$/);
  });

  it('Keep proving names the next total, and the time-limit note keeps the shown run\'s own budget', async () => {
    const m = await runWith(doneFor(baseReq(), { proven: false, status: 'partial', gapPct: 40 }));
    expect(screen.getByTestId('opt-label')).toHaveTextContent(/cut short at the 10 s time limit/);
    fireEvent.click(screen.getByRole('button', { name: 'Keep proving (up to 40 s)' }));
    // still the 10 s result on screen while the 40 s run goes
    expect(screen.getByTestId('opt-label')).toHaveTextContent(/cut short at the 10 s time limit/);
    m.emit({ type: 'result', id: 1, result: doneFor(baseReq(), { proven: false, status: 'partial', gapPct: 30 }) });
    expect(screen.getByTestId('opt-label')).toHaveTextContent(/cut short at its 40 s time limit/);
    expect(screen.getByRole('button', { name: 'Keep proving (up to 70 s)' })).toBeInTheDocument();
  });

  it('a 0.0% tie is not coloured as a loss', async () => {
    const r = doneFor(baseReq()) as Extract<OptimiseResult, { status: 'done' | 'partial' }>;
    const tie = { ...r.best, items: ITEMS.slice(1) };
    await runWith({ ...r, alternatives: [tie, ...r.alternatives] });
    const diff = within(screen.getByTestId('alt-1')).getByTestId('alt-diff');
    expect(diff).toHaveTextContent(/^0\.0%$/);
    expect(diff).toHaveAttribute('data-sign', 'zero');
    expect(within(screen.getByTestId('alt-2')).getByTestId('alt-diff')).toHaveAttribute('data-sign', 'down');
  });
});

describe('Best build: settings', () => {
  it('measure, window, souls and min green feed the request', () => {
    const m = mockWorker();
    render(<Harness initial={DEFAULT_OPT} factory={m.factory} />);
    fireEvent.click(within(screen.getByRole('group', { name: 'Measure' })).getByRole('button', { name: 'Fight' }));
    fireEvent.change(screen.getByLabelText('Fight window (s)'), { target: { value: '15' } });
    fireEvent.change(screen.getByLabelText('Souls'), { target: { value: 'custom' } });
    fireEvent.change(screen.getByLabelText('Custom souls'), { target: { value: '12345' } });
    fireEvent.click(within(screen.getByRole('group', { name: 'Minimum green items' })).getByRole('button', { name: '2' }));
    fireEvent.change(screen.getByLabelText('Lock an item'), { target: { value: 'upgrade_clip_size' } });
    fireEvent.change(screen.getByLabelText('Exclude an item'), { target: { value: 'upgrade_toxic_bullets' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find best build' }));
    const run = m.sent[0] as Extract<InMsg, { type: 'run' }>;
    expect(run.req).toMatchObject({ heroKey: HERO, souls: 12345, measure: { kind: 'fight', windowSeconds: 15 }, minGreen: 2, locks: ['upgrade_clip_size'], excludes: ['upgrade_toxic_bullets'], timeLimitMs: 10_000 });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock Extended Magazine' }));
    expect(screen.queryByRole('button', { name: 'Unlock Extended Magazine' })).toBeNull();
  });

  it('defaults: Full souls (48,600), fight 10 s, three greens', () => {
    const m = mockWorker();
    render(<Harness initial={DEFAULT_OPT} factory={m.factory} />);
    expect(screen.getByLabelText('Souls')).toHaveValue('full');
    expect(screen.getByLabelText('Fight window (s)')).toHaveValue(10);
    expect(within(screen.getByRole('group', { name: 'Minimum green items' })).getByRole('button', { name: '3' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Best build: the o share field', () => {
  const app = (opt?: OptSettings) => ({ mode: 'build' as const, left: inferno(), right: emptyBuild(), ...(opt ? { opt } : {}) });
  const payload = (hash: string) => JSON.parse(fromBase64Url(hash.slice(3))) as Record<string, unknown>;

  it('o round-trips in the share link; old links decode', () => {
    const opt: OptSettings = { souls: 18000, measure: 'combo', window: 20, minGreen: 2, bulletShare: 0.7, minEhp: 3000, locks: ['upgrade_clip_size'], excludes: ['upgrade_toxic_bullets'], alwaysOn: false, buildType: 'any' };
    const hash = encodeHash(idx, app(opt));
    expect(payload(hash).o).toEqual({ s: 18000, m: 'c', t: 20, g: 2, w: 70, e: 3000, l: [1548066885], x: [3696726732] });
    const r = parseHash(idx, hash);
    expect(r.kind === 'ok' && r.state.opt).toEqual(opt);
    // an old link (no o) still opens, with the default settings
    const old = encodeHash(idx, app());
    expect(payload(old)).not.toHaveProperty('o');
    const r2 = parseHash(idx, old);
    expect(r2.kind).toBe('ok');
    expect(r2.kind === 'ok' && r2.state.opt).toBeUndefined();
    expect(r2.kind === 'ok' && r2.state.left.heroKey).toBe(HERO);
  });

  it('the default settings have souls 48,600, write no o, and round-trip', () => {
    expect(DEFAULT_OPT.souls).toBe(48_600);
    expect(payload(encodeHash(idx, app(DEFAULT_OPT)))).not.toHaveProperty('o');
    expect(encodeHash(idx, app(DEFAULT_OPT))).toBe(encodeHash(idx, app()));
  });

  it('souls of 32,000 with every other field at its default round-trips (and 48,600 with another change too)', () => {
    const late = { ...DEFAULT_OPT, souls: 32_000 };
    const hash = encodeHash(idx, app(late));
    expect(payload(hash).o).toEqual({ s: 32_000 });
    const r = parseHash(idx, hash);
    expect(r.kind === 'ok' && r.state.opt).toEqual(late);
    const full = { ...DEFAULT_OPT, minGreen: 2 };
    const r2 = parseHash(idx, encodeHash(idx, app(full)));
    expect(r2.kind === 'ok' && r2.state.opt).toEqual(full);
  });

  it('an old o without s still means 32,000 souls', () => {
    const base = payload(encodeHash(idx, app()));
    const r = parseHash(idx, '#b=' + toBase64Url(JSON.stringify({ ...base, o: { g: 2 } })));
    expect(r.kind === 'ok' && r.state.opt).toEqual({ ...DEFAULT_OPT, souls: 32_000, minGreen: 2 });
    const r2 = parseHash(idx, '#b=' + toBase64Url(JSON.stringify({ ...base, o: { m: 'w' } })));
    expect(r2.kind === 'ok' && r2.state.opt?.souls).toBe(32_000);
  });

  it('a malformed o is ignored and the build still opens', () => {
    const base = payload(encodeHash(idx, app()));
    for (const o of [{ m: 'x' }, { g: 9 }, { s: -5 }, { l: ['a'] }, 'nope', [1]]) {
      const r = parseHash(idx, '#b=' + toBase64Url(JSON.stringify({ ...base, o })));
      expect(r.kind).toBe('ok');
      expect(r.kind === 'ok' && r.state.opt).toBeUndefined();
    }
  });

  it('unknown locked items in o are dropped', () => {
    const base = payload(encodeHash(idx, app()));
    const r = parseHash(idx, '#b=' + toBase64Url(JSON.stringify({ ...base, o: { l: [1548066885, 424242] } })));
    expect(r.kind === 'ok' && r.state.opt?.locks).toEqual(['upgrade_clip_size']);
  });
});

describe('Best build: always-on only (request and link)', () => {
  const app = (opt?: OptSettings) => ({ mode: 'build' as const, left: inferno(), right: emptyBuild(), ...(opt ? { opt } : {}) });
  const payload = (hash: string) => JSON.parse(fromBase64Url(hash.slice(3))) as Record<string, unknown>;
  const RUN = { conditions: { 'global.target_parried': true }, combat: { distanceMeters: 0, headshotRate: 0, groundStaySeconds: 1.5 }, target: inferno().target };

  it('o.a is written only when on, and read back', () => {
    const on = encodeHash(idx, app({ ...DEFAULT_OPT, alwaysOn: true }));
    // once anything is written, s is written too (an o without s means the legacy souls)
    expect(payload(on).o).toEqual({ s: DEFAULT_OPT.souls, a: 1 });
    const r = parseHash(idx, on);
    expect(r.kind === 'ok' && r.state.opt?.alwaysOn).toBe(true);
    expect(payload(encodeHash(idx, app({ ...DEFAULT_OPT, alwaysOn: false })))).not.toHaveProperty('o');
    // a link with o but no a opens with the option off
    const base = payload(encodeHash(idx, app()));
    const noA = parseHash(idx, '#b=' + toBase64Url(JSON.stringify({ ...base, o: { s: 18000 } })));
    expect(noA.kind === 'ok' && noA.state.opt?.alwaysOn).toBe(false);
  });

  it('a malformed a makes o invalid', () => {
    const base = payload(encodeHash(idx, app()));
    for (const a of [0, 2, '1', true]) {
      const r = parseHash(idx, '#b=' + toBase64Url(JSON.stringify({ ...base, o: { a } })));
      expect(r.kind).toBe('ok');
      expect(r.kind === 'ok' && r.state.opt).toBeUndefined();
    }
  });

  it('the request carries the option and the ramp window only when on', () => {
    const on = toRequest(HERO, { ...DEFAULT_OPT, measure: 'weapon', window: 12, alwaysOn: true }, RUN);
    expect(on).toMatchObject({ alwaysOnOnly: true, rampWindowSeconds: 12 });
    const off = toRequest(HERO, { ...DEFAULT_OPT, measure: 'weapon', window: 12 }, RUN);
    expect(off).not.toHaveProperty('alwaysOnOnly');
    expect(off).not.toHaveProperty('rampWindowSeconds');
  });

  it('result figures are scored under the view', () => {
    const on = toRequest(HERO, { ...DEFAULT_OPT, alwaysOn: true }, RUN);
    expect(viewDraftFor(dataset, on, { items: ITEMS, abilities: ABILITIES }).conditions).toEqual({});
    const off = toRequest(HERO, DEFAULT_OPT, RUN);
    expect(viewDraftFor(dataset, off, { items: ITEMS, abilities: ABILITIES }).conditions).toEqual({ 'global.target_parried': true });
  });

  it('the Conditions chips set the option; the ramp window shows for a non-fight measure only when on', () => {
    const m = mockWorker();
    render(<Harness initial={{ ...DEFAULT_OPT, measure: 'weapon' }} factory={m.factory} />);
    const group = screen.getByRole('group', { name: 'Conditions' });
    expect(within(group).getByRole('button', { name: 'As set' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByLabelText('Ramp window (s)')).toBeNull();
    fireEvent.click(within(group).getByRole('button', { name: 'Always-on only' }));
    expect(within(group).getByRole('button', { name: 'Always-on only' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByLabelText('Ramp window (s)'), { target: { value: '14' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find best build' }));
    expect((m.sent[0] as Extract<InMsg, { type: 'run' }>).req).toMatchObject({ alwaysOnOnly: true, rampWindowSeconds: 14 });
  });

  it('an always-on result says what it counts, and that Open uses the Build tab settings', async () => {
    const req = { ...baseReq({ alwaysOn: true }), alwaysOnOnly: true, rampWindowSeconds: 10 };
    await runWith(doneFor(req, { proven: true, status: 'done', gapPct: null, conditionsRelied: [] }), { alwaysOn: true });
    expect(screen.getByTestId('opt-label')).toHaveTextContent(/for always-on effects/);
    const card = screen.getByTestId('opt-result');
    expect(card).toHaveTextContent('Counts always-on effects only');
    expect(card).toHaveTextContent(/Open uses your Build-tab settings/);
    expect(within(card).queryByText('This result assumes')).toBeNull();
  });

  it('a Build-tab condition change does not mark an always-on result stale (it is not scored)', () => {
    for (const alwaysOn of [true, false]) {
      const m = mockWorker();
      const initial = { ...DEFAULT_OPT, souls: 9000, measure: 'weapon' as const, alwaysOn };
      const { rerender, unmount } = render(<Harness initial={initial} factory={m.factory} left={inferno()} />);
      fireEvent.click(screen.getByRole('button', { name: 'Find best build' }));
      const run = m.sent[0] as Extract<InMsg, { type: 'run' }>;
      m.emit({ type: 'result', id: 1, result: doneFor(run.req) });
      rerender(<Harness initial={initial} factory={m.factory} left={{ ...inferno(), conditions: { 'global.target_parried': true } }} />);
      const note = screen.queryByText(/Your settings have changed since this search/);
      if (alwaysOn) expect(note).toBeNull();
      else expect(note).not.toBeNull();
      unmount();
    }
  });

  it('a proven always-on result says what it is proven for', () => {
    const r = { status: 'done', proven: true, gapPct: null } as unknown as Parameters<typeof resultLabel>[0];
    expect(resultLabel(r, 10_000, false, true).detail).toBe('for always-on effects');
    expect(resultLabel(r, 10_000).detail).toBe('for these settings');
  });
});

describe('Best build: abilities that are not counted', () => {
  const heroAbilities = dataset.abilities.filter((a) => a.heroKey === HERO);
  function withStatuses(statuses: Array<'unmodelled' | 'no_damage' | 'auto'>) {
    const abilities = dataset.abilities.map((a) => ({ ...a }));
    const mine = abilities.filter((a) => a.heroKey === HERO);
    mine.forEach((a, i) => { a.modelStatus = (statuses[i] ?? 'auto') as typeof a.modelStatus; if (statuses[i]) a.name = `Ability ${'ABCD'[i]}`; });
    return indexDataset({ ...dataset, abilities } as Dataset);
  }
  function mount(index: ReturnType<typeof indexDataset>) {
    render(
      <ToastProvider>
        <DatasetProvider value={index}>
          <OptimiserPanel hero={index.heroByKey.get(HERO)!} left={inferno()} opt={DEFAULT_OPT} onOptChange={() => {}} onOpen={() => {}} makeWorker={mockWorker().factory} />
        </DatasetProvider>
      </ToastProvider>,
    );
  }
  const TAIL = "effects aren't modelled yet, so this hero's builds may be scored lower than they should.";

  it('lists exactly the unmodelled abilities, joined with "and", ignoring no_damage', () => {
    expect(heroAbilities.length).toBeGreaterThanOrEqual(3);
    mount(withStatuses(['unmodelled', 'unmodelled', 'no_damage']));
    expect(screen.getByText(`Not counted yet: Ability A and Ability B. Their ${TAIL}`)).toBeInTheDocument();
  });

  it('joins three as "A, B and C"', () => {
    mount(withStatuses(['unmodelled', 'unmodelled', 'unmodelled']));
    expect(screen.getByText(`Not counted yet: Ability A, Ability B and Ability C. Their ${TAIL}`)).toBeInTheDocument();
  });

  it('uses the singular for one', () => {
    mount(withStatuses(['unmodelled', 'no_damage']));
    expect(screen.getByText(`Not counted yet: Ability A. Its ${TAIL}`)).toBeInTheDocument();
  });

  it('shows nothing when there are none', () => {
    mount(withStatuses(['no_damage']));
    expect(screen.queryByText(/Not counted yet/)).toBeNull();
  });
});

describe('Best build: Build type', () => {
  const app = (opt?: OptSettings) => ({ mode: 'build' as const, left: inferno(), right: emptyBuild(), ...(opt ? { opt } : {}) });
  const payload = (hash: string) => JSON.parse(fromBase64Url(hash.slice(3))) as Record<string, unknown>;
  const typeGroup = () => screen.queryByRole('group', { name: 'Build type' });
  const pick = (name: string) => fireEvent.click(within(screen.getByRole('group', { name: 'Build type' })).getByRole('button', { name }));
  const measureChip = (name: string) => fireEvent.click(within(screen.getByRole('group', { name: 'Measure' })).getByRole('button', { name }));
  const sentReq = (m: ReturnType<typeof mockWorker>) => (m.sent.at(-1) as Extract<InMsg, { type: 'run' }>).req;

  it('is shown only for the Fight measure, with Any selected', () => {
    const m = mockWorker();
    render(<Harness initial={{ ...DEFAULT_OPT, measure: 'weapon' }} factory={m.factory} />);
    expect(typeGroup()).toBeNull();
    measureChip('Fight');
    const g = screen.getByRole('group', { name: 'Build type' });
    expect(within(g).getAllByRole('button').map((b) => b.textContent)).toEqual(['Any', 'Gun', 'Spirit']);
    expect(within(g).getByRole('button', { name: 'Any' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Build type')).toBeInTheDocument();
  });

  it('Spirit sends measure.damage; Weapon DPS hides it and sends none; Fight restores the choice', () => {
    const m = mockWorker();
    render(<Harness initial={DEFAULT_OPT} factory={m.factory} />);
    const run = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Find best build' }));
      const req = sentReq(m);
      m.emit({ type: 'result', id: (m.sent.at(-1) as { id: number }).id, result: doneFor(req) });
      return req;
    };
    expect(run().measure).not.toHaveProperty('damage');
    pick('Spirit');
    expect(run().measure).toMatchObject({ kind: 'fight', damage: 'spirit' });
    measureChip(SUSTAINED_INCL_PROCS);
    expect(typeGroup()).toBeNull();
    expect(run().measure).toEqual({ kind: 'weapon' });
    measureChip('Fight');
    expect(within(screen.getByRole('group', { name: 'Build type' })).getByRole('button', { name: 'Spirit' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('b round-trips in the share link, only for Fight; an old link reads as Any', () => {
    const spirit = { ...DEFAULT_OPT, buildType: 'spirit' as const };
    const hash = encodeHash(idx, app(spirit));
    expect(payload(hash).o).toEqual({ s: 48_600, b: 's' });
    const r = parseHash(idx, hash);
    expect(r.kind === 'ok' && r.state.opt).toEqual(spirit);
    expect(payload(encodeHash(idx, app({ ...DEFAULT_OPT, buildType: 'gun' }))).o).toEqual({ s: 48_600, b: 'g' });
    // not Fight: b is not written, nothing else differs from the default but the measure
    expect(payload(encodeHash(idx, app({ ...spirit, measure: 'weapon' }))).o).toEqual({ s: 48_600, m: 'w' });
    expect(payload(encodeHash(idx, app({ ...DEFAULT_OPT, buildType: 'any' }))) ).not.toHaveProperty('o');
    const base = payload(encodeHash(idx, app()));
    const old = parseHash(idx, '#b=' + toBase64Url(JSON.stringify({ ...base, o: { s: 9000, g: 2 } })));
    expect(old.kind === 'ok' && old.state.opt?.buildType).toBe('any');
    for (const v of ['melee', 'spirit', 'gun']) {
      const bad = parseHash(idx, '#b=' + toBase64Url(JSON.stringify({ ...base, o: { s: 9000, b: v } })));
      expect(bad.kind === 'ok' && bad.state.opt).toBeUndefined();
    }
  });

  const withFight = (req: OptimiseRequest, f: { total: number; gun: number; spirit: number; abilities: number }): OptimiseResult => {
    const r = doneFor(req) as Extract<OptimiseResult, { status: 'done' | 'partial' }>;
    return { ...r, best: { ...r.best, value: req.measure.damage === 'gun' ? f.gun : f.spirit, fight: f } };
  };

  it('the result card says Spirit damage with the total and the abilities share', async () => {
    await runWith(withFight({ ...baseReq({ measure: 'fight' }), measure: { kind: 'fight', windowSeconds: 10, damage: 'spirit' } }, { total: 9200, gun: 1086, spirit: 8114, abilities: 1999 }), { measure: 'fight', buildType: 'spirit' });
    const card = screen.getByTestId('opt-measure');
    expect(card).toHaveTextContent('Spirit damage (10 s)');
    expect(card).toHaveTextContent(/8\s?114/);
    expect(card.textContent).toMatch(/of 9\s200 total · abilities 1\s999 \(25%\)/);
  });

  it('the result card says Gun damage with the total; no abilities part', async () => {
    await runWith(withFight({ ...baseReq({ measure: 'fight' }), measure: { kind: 'fight', windowSeconds: 10, damage: 'gun' } }, { total: 15031, gun: 14442, spirit: 589, abilities: 0 }), { measure: 'fight', buildType: 'gun' });
    const card = screen.getByTestId('opt-measure');
    expect(card).toHaveTextContent('Gun damage (10 s)');
    expect(card.textContent).toMatch(/of 15\s031 total/);
    // the abilities part reads "total · abilities N (x%)"; the card's assumption list can name abilities in its own text (A166)
    expect(card.textContent).not.toMatch(/·\s*abilities/);
  });

  it('Spirit with no spirit damage omits the percent', async () => {
    await runWith(withFight({ ...baseReq({ measure: 'fight' }), measure: { kind: 'fight', windowSeconds: 10, damage: 'spirit' } }, { total: 500, gun: 500, spirit: 0, abilities: 0 }), { measure: 'fight', buildType: 'spirit' });
    expect(screen.getByTestId('opt-measure').textContent).not.toMatch(/abilities \d/);
  });

  it('Any keeps the plain Fight damage label', async () => {
    await runWith(doneFor(baseReq({ measure: 'fight' })), { measure: 'fight' });
    const card = screen.getByTestId('opt-measure');
    expect(card).toHaveTextContent('Fight damage (10 s)');
    expect(card.textContent).not.toMatch(/total/);
  });

  it('changing Build type marks a shown result stale', async () => {
    await runWith(doneFor(baseReq({ measure: 'fight' })), { measure: 'fight' });
    expect(screen.queryByText(/Your settings have changed since this search/)).toBeNull();
    pick('Gun');
    expect(screen.getByText(/Your settings have changed since this search/)).toBeInTheDocument();
  });
});
