import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { makeFixture } from '@fixture';
import { AbilitiesPanel } from '../components/AbilitiesPanel';
import { ApproximateBadge, BreakdownTable, ResultsBoundary, ResultsView } from '../components/Results';
import { Compare, CompareSummary, DiffTable } from '../components/Compare';
import { ConditionsPanel } from '../components/ConditionsPanel';
import { Footer } from '../components/Footer';
import { Img } from '../components/Img';
import { ItemSlots } from '../components/ItemSlots';
import { Shop } from '../components/Shop';
import { appReducer, buildReducer, emptyBuild, initialApp } from '../state/build';
import type { BuildAction, BuildState } from '../state/build';
import { fmt, fmtHit } from '../format';
import { makeSampleReport } from './sample-report';
import { renderWithData } from './utils';

const hazeBuild = (patch: Partial<BuildState> = {}): BuildState => ({ ...emptyBuild(), heroKey: 'hero_haze', ...patch });
const noop = () => {};

describe('Shop', () => {
  it('renders 4 tier columns on every tab', () => {
    renderWithData(<Shop build={hazeBuild()} dispatch={noop} />);
    for (const tab of ['Weapon', 'Spirit', 'Vitality']) {
      fireEvent.click(screen.getByRole('tab', { name: new RegExp(tab) }));
      expect(screen.getAllByTestId(/^tier-col-/)).toHaveLength(4);
    }
  });

  it('lists items in their tier column and filters with search', () => {
    renderWithData(<Shop build={hazeBuild()} dispatch={noop} />);
    expect(within(screen.getByTestId('tier-col-3')).getByText('Tesla Bullets')).toBeInTheDocument();
    // By button name: this fixture item has no image, so the tile shows the name twice (text fallback and label).
    expect(within(screen.getByTestId('tier-col-1')).getByRole('button', { name: /High-Velocity Rounds/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search items'), { target: { value: 'tesla' } });
    expect(screen.getByText('Tesla Bullets')).toBeInTheDocument();
    expect(screen.queryByText('High-Velocity Rounds')).not.toBeInTheDocument();
    expect(screen.queryByText('Opening Rounds')).not.toBeInTheDocument();
  });

  it('adds an item on click and shows a toast when the build is full', () => {
    const actions: BuildAction[] = [];
    const full = hazeBuild({ items: Array.from({ length: 12 }, (_, i) => `item_${i}`) });
    const { unmount } = renderWithData(<Shop build={hazeBuild()} dispatch={(a) => actions.push(a)} />);
    fireEvent.click(screen.getByRole('button', { name: /Tesla Bullets/ }));
    expect(actions).toEqual([{ type: 'addItem', key: 'upgrade_chain_lightning' }]);
    unmount();
    renderWithData(<Shop build={full} dispatch={(a) => actions.push(a)} />);
    fireEvent.click(screen.getByRole('button', { name: /Tesla Bullets/ }));
    expect(actions).toHaveLength(1);
    expect(screen.getByText(/build is full/i)).toBeInTheDocument();
  });

  it('disables items already owned', () => {
    renderWithData(<Shop build={hazeBuild({ items: ['upgrade_chain_lightning'] })} dispatch={noop} />);
    expect(screen.getByRole('button', { name: /Tesla Bullets/ })).toBeDisabled();
  });

  it('puts the item tooltip text in the DOM', () => {
    renderWithData(<Shop build={hazeBuild()} dispatch={noop} />);
    // Innate/passive sections list labelled props.
    expect(screen.getAllByText(/Shock Damage: 33/).length).toBeGreaterThan(0);
  });
});

describe('ConditionsPanel', () => {
  const ABILITY_COND = 'Target hit by Sleep Dagger';
  it('applies the minTier rule', () => {
    for (const [state, visible] of [['locked', false], [0, false], [1, true], [3, true]] as const) {
      const { unmount } = renderWithData(<ConditionsPanel build={hazeBuild({ abilities: [state, 'locked', 'locked', 'locked'] })} dispatch={noop} />);
      if (visible) expect(screen.getByText(ABILITY_COND)).toBeInTheDocument();
      else expect(screen.queryByText(ABILITY_COND)).not.toBeInTheDocument();
      unmount();
    }
  });

  it('shows global conditions and owned-item conditions only when owned', () => {
    const { unmount } = renderWithData(<ConditionsPanel build={hazeBuild()} dispatch={noop} />);
    expect(screen.getByText(/Target parried/)).toBeInTheDocument();
    expect(screen.queryByText('Target above 50% health')).not.toBeInTheDocument();
    unmount();
    renderWithData(<ConditionsPanel build={hazeBuild({ items: ['upgrade_pristine_emblem'] })} dispatch={noop} />);
    expect(screen.getByLabelText(/Target above 50% health/)).toBeChecked(); // default true
  });

  it('dispatches toggles', () => {
    const actions: BuildAction[] = [];
    renderWithData(<ConditionsPanel build={hazeBuild()} dispatch={(a) => actions.push(a)} />);
    fireEvent.click(screen.getByLabelText(/Target parried/));
    expect(actions).toEqual([{ type: 'setCondition', id: 'global.target_parried', value: true }]);
  });
});

describe('BreakdownTable', () => {
  it('shows the approximate badge only on approximate rows, with assumption text', () => {
    renderWithData(<BreakdownTable report={makeSampleReport()} />);
    const toxic = screen.getByTestId('row-upgrade_toxic_bullets.bleed');
    expect(within(toxic).getByText('approximate')).toBeInTheDocument();
    expect(within(toxic).getByText(/A2/)).toBeInTheDocument();
    expect(within(toxic).getByText(/A5/)).toBeInTheDocument();
    expect(within(screen.getByTestId('row-weapon')).queryByText('approximate')).not.toBeInTheDocument();
  });

  it('shows type chips with text and the raw to final hover content', () => {
    renderWithData(<BreakdownTable report={makeSampleReport()} />);
    expect(within(screen.getByTestId('row-weapon')).getByText('bullet')).toBeInTheDocument();
    expect(within(screen.getByTestId('row-weapon')).getByText(/raw 6\.15 .* final 5\.84/)).toBeInTheDocument();
  });

  it('expands a row to show trace steps with citation links and assumptions', () => {
    renderWithData(<BreakdownTable report={makeSampleReport()} />);
    expect(screen.queryByTestId('trace-weapon')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Show trace for Weapon/ }));
    const trace = screen.getByTestId('trace-weapon');
    expect(within(trace).getByText('Base bullet damage')).toBeInTheDocument();
    const link = within(trace).getByRole('link', { name: 'Weapon Damage' });
    expect(link).toHaveAttribute('href', 'https://deadlock.wiki/Weapon_Damage');
    expect(within(trace).getByText(/A1/)).toBeInTheDocument();
  });

  it('sorts when a header is clicked', () => {
    renderWithData(<BreakdownTable report={makeSampleReport()} />);
    const order = () => screen.getAllByTestId(/^row-/).map((r) => r.getAttribute('data-testid'));
    expect(order()[0]).toBe('row-weapon'); // default: per second, descending
    fireEvent.click(screen.getByRole('button', { name: /^Source/ }));
    expect(order()[0]).toBe('row-ability_sleep_dagger.hit'); // alphabetical: Dagger hit
  });

  it('ResultsView lists unmodelled sources and warnings', () => {
    renderWithData(<ResultsView report={makeSampleReport()} />);
    expect(screen.getByText('Mystery Blast')).toBeInTheDocument();
    expect(screen.getByText(/Damage: 90\.00/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/more ability points/);
    expect(screen.getByText('Full combo damage')).toBeInTheDocument();
  });

  it('badge tooltip falls back to the model status when no assumption ids are given', () => {
    renderWithData(<ApproximateBadge assumptions={[]} status="auto" />);
    expect(screen.getByText(/is auto/)).toBeInTheDocument();
  });
});

describe('Compare', () => {
  it('DiffTable computes delta and percent per source', () => {
    const l = makeSampleReport();
    const r = makeSampleReport();
    r.sources[0]!.perSecond = 66.72; // +20%
    renderWithData(<DiffTable left={l} right={r} />);
    expect(screen.getByText('+11.1')).toBeInTheDocument();
    expect(screen.getByText('+20.0%')).toBeInTheDocument();
  });

  it('DiffTable has summary rows and matches sources by id even when labels differ', () => {
    const l = makeSampleReport();
    const r = makeSampleReport();
    r.summary.weaponDps = 111.2;
    r.sources[1]!.label = 'Renamed dagger';
    renderWithData(<DiffTable left={l} right={r} />);
    expect(screen.getByText('Weapon DPS')).toBeInTheDocument();
    expect(screen.getByText('+55.6')).toBeInTheDocument();
    // one row per source id, not two
    expect(screen.queryByText('Renamed dagger')).not.toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(1 + 3 + 3);
  });

  it('renders both columns', () => {
    const app = initialApp();
    app.left = hazeBuild();
    app.right = hazeBuild();
    app.mode = 'compare';
    renderWithData(<Compare app={app} dispatch={noop} />);
    expect(screen.getAllByRole('region', { name: 'Abilities' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Swap sides' })).toBeInTheDocument();
  });
});

describe('Compare summary cards', () => {
  it('shows left and right StatCards with the right-minus-left delta on the right', () => {
    const l = makeSampleReport();
    const r = makeSampleReport();
    r.summary.weaponDps = l.summary.weaponDps + 55.6;
    renderWithData(<CompareSummary left={l} right={r} />);
    const row = screen.getByTestId('compare-weaponDps');
    expect(within(row).getByText('+55.6')).toBeInTheDocument();
    expect(within(row).getAllByTestId('stat-delta')).toHaveLength(1);
    expect(within(screen.getByTestId('compare-fullComboDamage')).queryByTestId('stat-delta')).toBeNull();
  });
});

describe('Footer', () => {
  it('has the wiki credit, licence link, Valve disclaimer and game update date', () => {
    render(<Footer gameUpdate={makeFixture().meta.gameUpdate} />);
    expect(screen.getByRole('link', { name: 'The Deadlock Wiki' })).toHaveAttribute('href', 'https://deadlock.wiki');
    expect(screen.getByRole('link', { name: 'CC BY-NC-SA 4.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by-nc-sa/4.0/');
    expect(document.body).toHaveTextContent(/Unofficial fan project\s+—\s+not affiliated with Valve/);
    expect(document.body).toHaveTextContent('Game update 2026-11-24');
    expect(document.body).toHaveTextContent('Images \u00a9 Valve, via deadlock-api.com');
    expect(screen.getByRole('link', { name: 'deadlock-api.com' })).toHaveAttribute('href', 'https://deadlock-api.com');
  });

  it('opens the assumptions modal listing every assumption', () => {
    render(<Footer gameUpdate="2026-11-24" />);
    fireEvent.click(screen.getByRole('button', { name: /approximate numbers explained/ }));
    const dialog = screen.getByRole('dialog');
    for (let i = 1; i <= 17; i++) expect(within(dialog).getByText(new RegExp(`^A${i}:`))).toBeInTheDocument();
  });
});

describe('Img', () => {
  it('renders the name as a text fallback when image is null', () => {
    render(<Img src={null} name="Opening Rounds" />);
    expect(screen.getByRole('img', { name: 'Opening Rounds' })).toHaveTextContent('Opening Rounds');
  });

  it('renders an <img> with alt text when there is a URL', () => {
    render(<Img src="/img/items/x.png" name="Thing" />);
    expect(screen.getByAltText('Thing')).toHaveAttribute('src', '/img/items/x.png');
  });

  it('accepts .webp paths and falls back on load error', () => {
    render(<Img src="/img/items/upgrade_x.webp" name="Webp Thing" />);
    expect(screen.getByAltText('Webp Thing')).toHaveAttribute('src', '/img/items/upgrade_x.webp');
    fireEvent.error(screen.getByAltText('Webp Thing'));
    expect(screen.getByTestId('img-fallback')).toHaveTextContent('Webp Thing');
  });

  it('falls back to the name when the image fails to load', () => {
    render(<Img src="/img/items/x.png" name="Thing" />);
    fireEvent.error(screen.getByAltText('Thing'));
    expect(screen.getByTestId('img-fallback')).toHaveTextContent('Thing');
  });
});

describe('panels', () => {
  it('shows ability points used vs available and badges non-curated abilities', () => {
    const b = buildReducer(hazeBuild({ boons: 1, abilities: [2, 0, 'locked', 'locked'] }), { type: 'setBoons', boons: 1 });
    renderWithData(<AbilitiesPanel build={b} dispatch={noop} />);
    expect(screen.getByRole('region', { name: 'Abilities' })).toHaveTextContent(/Ability points used 3 \/ available 1/);
    expect(screen.getByRole('region', { name: 'Abilities' })).toHaveTextContent(/unlocks used 2 \/ available 1/);
    expect(within(screen.getByTestId('ability-ability_smoke_bomb')).getByText('utility')).toBeInTheDocument();
    expect(within(screen.getByTestId('ability-ability_bullet_flurry')).getByText('Ultimate')).toBeInTheDocument();
  });

  it('shows 12 slots with the extra-slot label and per-category investment', () => {
    renderWithData(<ItemSlots build={hazeBuild({ items: ['upgrade_chain_lightning', 'upgrade_pristine_emblem'] })} dispatch={noop} />);
    expect(screen.getAllByTestId(/^slot-/)).toHaveLength(12);
    expect(screen.getByText('Extra (after Walkers)')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Item slots' })).toHaveTextContent(/Weapon: 4\s800 → \+46% weapon damage/);
  });
});

describe('format', () => {
  it('uses thin-space thousands and the right decimals', () => {
    expect(fmt(12345.678)).toBe('12 345.7');
    expect(fmtHit(5.842)).toBe('5.84');
    expect(fmtHit(15.84)).toBe('15.8');
    expect(fmt(null)).toBe('—');
  });
});

describe('swap and error safety', () => {
  it('swaps the two sides', () => {
    const app = initialApp();
    app.mode = 'compare';
    app.left = hazeBuild({ boons: 3 });
    app.right = hazeBuild({ boons: 9 });
    const n = appReducer(app, { type: 'swap' });
    expect(n.left.boons).toBe(9);
    expect(n.right.boons).toBe(3);
  });

  it('ResultsBoundary shows a failure message and keeps the rest of the page', () => {
    const Boom = () => {
      throw new Error('kaput');
    };
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <div>
        <button>still here</button>
        <ResultsBoundary shareLink={<button>Copy link</button>}>
          <Boom />
        </ResultsBoundary>
      </div>,
    );
    spy.mockRestore();
    expect(screen.getByText(/Calculation failed for this build/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'still here' })).toBeInTheDocument();
  });

  it('shows the stats strip with traces and sorts null values last', () => {
    renderWithData(<ResultsView report={makeSampleReport()} />);
    expect(screen.getByLabelText('Resolved stats')).toHaveTextContent(/Spirit power\s*24\.0/);
    const order = screen.getAllByTestId(/^row-/).map((r) => r.getAttribute('data-testid'));
    expect(order[order.length - 1]).toBe('row-ability_sleep_dagger.hit'); // perSecond null -> last
  });
});

import { summariseDeltas } from '../components/AbilitiesPanel';

describe('tier delta text', () => {
  const ab = makeFixture().abilities[0]!;
  it('uses labels, units and spirit-scaling wording instead of raw keys', () => {
    const a = {
      ...ab,
      upgrades: [
        { ...ab.upgrades[0], deltas: { AbilityCooldown: { op: 'add', value: -17, scales: [] }, BulletResistReduction: { op: 'add', value: 10, scales: [] } } },
        { ...ab.upgrades[1], deltas: { Damage: { op: 'add', value: 0, scales: [{ type: 'spirit', coef: 0.4, multiply: false }] }, AbilityCooldownBetweenCharge: { op: 'add', value: 5, scales: [] }, ZeroNew: { op: 'add', value: 0, scales: [] } } },
        ab.upgrades[2],
      ],
    } as typeof ab;
    expect(summariseDeltas(a, 0)).toBe('Cooldown −17s, Bullet Resist Reduction +10');
    expect(summariseDeltas(a, 1)).toBe('Damage +0.4 × spirit power');
  });
  it('a scale with multiply on an add delta scales the existing coefficient (A6, S8: Flawless Advance T3)', () => {
    const a = {
      ...ab,
      upgrades: [ab.upgrades[0], ab.upgrades[1], { ...ab.upgrades[2], deltas: { Damage: { op: 'add', value: 65, scales: [{ type: 'spirit', coef: 1.15, multiply: true }] } } }],
    } as typeof ab;
    expect(summariseDeltas(a, 2)).toBe('Damage +65 spirit power scaling ×1.15');
  });
});
