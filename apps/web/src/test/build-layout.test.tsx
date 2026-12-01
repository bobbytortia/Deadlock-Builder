import { useReducer } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { makeFixture } from '@fixture';
import type { Item } from '@dbm/schema';
import { AppShell } from '../App';
import { AbilitiesPanel } from '../components/AbilitiesPanel';
import { ItemSlots } from '../components/ItemSlots';
import { Shop } from '../components/Shop';
import { indexDataset } from '../data/dataset';
import { buildReducer, emptyBuild } from '../state/build';
import type { BuildAction, BuildState } from '../state/build';
import { renderWithData } from './utils';

const hazeBuild = (patch: Partial<BuildState> = {}): BuildState => ({ ...emptyBuild(), heroKey: 'hero_haze', ...patch });

/** The fixture only has weapon items; add one spirit and one vitality item so every category can be checked. */
function threeCategoryIndex() {
  const ds = makeFixture();
  const base = ds.items.find((i) => i.key === 'upgrade_chain_lightning')!;
  const clone = (key: string, name: string, slot: Item['slot'], id: number): Item => ({ ...base, id, key, name, slot, tier: 1, cost: 800, conditions: [], components: [] });
  ds.items.push(clone('upgrade_test_spirit', 'Test Spirit Item', 'spirit', 1000000101), clone('upgrade_test_vitality', 'Test Vitality Item', 'vitality', 1000000102));
  return indexDataset(ds);
}

/** Shop and slots wired to the real build reducer. */
function BuildHarness({ initial = hazeBuild() }: { initial?: BuildState }) {
  const [build, dispatch] = useReducer(buildReducer, initial);
  return (
    <>
      <ItemSlots build={build} dispatch={dispatch} />
      <Shop build={build} dispatch={dispatch} />
      <AbilitiesPanel build={build} dispatch={dispatch} />
    </>
  );
}

describe('shop and slots', () => {
  it('adds an item from the shop and removes it from the slots', () => {
    renderWithData(<BuildHarness />);
    const shop = screen.getByRole('region', { name: 'Shop' });
    const slots = screen.getByRole('region', { name: 'Item slots' });
    expect(screen.getByTestId('slot-0')).toHaveAttribute('data-empty', 'true');

    fireEvent.click(within(shop).getByRole('button', { name: /Tesla Bullets/ }));
    expect(within(screen.getByTestId('slot-0')).getByText('Tesla Bullets')).toBeInTheDocument();
    expect(screen.getByTestId('slot-0')).not.toHaveAttribute('data-empty');
    expect(slots).toHaveTextContent(/1 \/ 12/);
    // Owned in the shop: disabled, marked owned.
    const tile = within(shop).getByRole('button', { name: /Tesla Bullets/ });
    expect(tile).toBeDisabled();
    expect(tile).toHaveAttribute('data-state', 'owned');

    fireEvent.click(within(slots).getByRole('button', { name: 'Remove Tesla Bullets' }));
    expect(screen.getByTestId('slot-0')).toHaveAttribute('data-empty', 'true');
    expect(within(slots).queryByText('Tesla Bullets')).not.toBeInTheDocument();
    expect(within(shop).getByRole('button', { name: /Tesla Bullets/ })).toBeEnabled();
  });

  it('lists shop items in tier rows with roman tier labels and the cost', () => {
    renderWithData(<Shop build={hazeBuild()} dispatch={() => {}} />);
    const row = screen.getByTestId('tier-col-3');
    expect(row).toHaveTextContent(/Tier III/);
    expect(row).toHaveTextContent(/3\s200/);
    expect(within(row).getByRole('button', { name: /Tesla Bullets/ })).toBeInTheDocument();
  });

  it('shows empty slots as dashed placeholders and the extra slots after Walkers', () => {
    renderWithData(<ItemSlots build={hazeBuild({ items: ['upgrade_chain_lightning'] })} dispatch={() => {}} />);
    const empties = screen.getAllByTestId(/^slot-/).filter((el) => el.getAttribute('data-empty') === 'true');
    expect(empties).toHaveLength(11);
    expect(screen.getByTestId('slot-1')).toHaveTextContent('Slot 2');
    expect(screen.getByTestId('slot-9')).toHaveTextContent(/Extra/);
  });
});

describe('category colours', () => {
  it('colours the shop tabs, shop tiles, slot frames and investment line by category', () => {
    const idx = threeCategoryIndex();
    const build = hazeBuild({ items: ['upgrade_chain_lightning', 'upgrade_test_spirit', 'upgrade_test_vitality'] });
    renderWithData(
      <>
        <ItemSlots build={build} dispatch={() => {}} />
        <Shop build={hazeBuild()} dispatch={() => {}} />
      </>,
      idx,
    );
    // Tabs carry their category tone (class names are unscoped in tests).
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(['Weapon', 'Vitality', 'Spirit']);
    for (const [name, cat] of [['Weapon', 'weapon'], ['Vitality', 'vitality'], ['Spirit', 'spirit']] as const) {
      const tab = screen.getByRole('tab', { name });
      expect(tab).toHaveClass(cat);
      fireEvent.click(tab);
      expect(tab).toHaveAttribute('aria-selected', 'true');
      const tiles = within(screen.getByRole('tabpanel', { name })).getAllByRole('button');
      expect(tiles.length).toBeGreaterThan(0);
      for (const t of tiles) expect(t).toHaveAttribute('data-category', cat);
    }
    // Filled slots are framed in their category.
    const cats = [0, 1, 2].map((i) => screen.getByTestId(`slot-${i}`).querySelector('[data-category]')?.getAttribute('data-category'));
    expect(cats).toEqual(['weapon', 'spirit', 'vitality']);
    // Investment line: one entry per category, toned.
    for (const cat of ['weapon', 'vitality', 'spirit']) {
      const entry = screen.getByTestId(`invest-${cat}`);
      expect(entry).toHaveClass(cat);
    }
  });
});

describe('abilities', () => {
  it('changes an ability tier with the pips', () => {
    const actions: BuildAction[] = [];
    const { unmount } = renderWithData(<AbilitiesPanel build={hazeBuild()} dispatch={(a) => actions.push(a)} />);
    expect(screen.getAllByTestId(/^ability-/)).toHaveLength(4);
    fireEvent.click(within(screen.getByRole('group', { name: 'Sleep Dagger state' })).getByRole('button', { name: 'Tier 2' }));
    expect(actions).toEqual([{ type: 'setAbility', slot: 0, state: 2 }]);
    unmount();

    // With the real reducer the pips follow the state.
    renderWithData(<BuildHarness />);
    const group = screen.getByRole('group', { name: 'Sleep Dagger state' });
    expect(within(group).getByRole('button', { name: 'Locked' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(group).getByRole('button', { name: 'Tier 3' }));
    expect(within(group).getByRole('button', { name: 'Tier 3' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(group).getByRole('button', { name: 'Locked' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(within(group).getByRole('button', { name: 'Base' }));
    expect(within(group).getByRole('button', { name: 'Base' })).toHaveAttribute('aria-pressed', 'true');
  });
});

/* ───────── page layout ───────── */

function mockWidth(width: number) {
  const parse = (q: string) => {
    const min = /min-width:\s*(\d+)px/.exec(q);
    const max = /max-width:\s*(\d+)px/.exec(q);
    return (!min || width >= Number(min[1])) && (!max || width <= Number(max[1]));
  };
  window.matchMedia = vi.fn((query: string) => ({
    matches: parse(query),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

function pickHaze() {
  render(<AppShell load={{ status: 'ready', dataset: makeFixture() }} />);
  fireEvent.click(screen.getByRole('button', { name: /Haze/ }));
}

describe('build tab layout', () => {
  const original = window.matchMedia;
  beforeEach(() => {
    history.replaceState(null, '', '/');
  });
  afterEach(() => {
    window.matchMedia = original;
  });

  it('at 1440 px: three columns, the shop inline, no drawer button', () => {
    mockWidth(1440);
    pickHaze();
    const layout = screen.getByTestId('build-layout');
    expect(layout).toHaveAttribute('data-layout', 'wide');
    const shopCol = screen.getByTestId('shop-column');
    expect(within(shopCol).getByRole('region', { name: 'Shop' })).toBeInTheDocument();
    expect(within(screen.getByTestId('build-column')).getByRole('region', { name: 'Item slots' })).toBeInTheDocument();
    expect(within(screen.getByTestId('build-column')).getByRole('region', { name: 'Abilities' })).toBeInTheDocument();
    expect(within(screen.getByTestId('results-column')).getByRole('region', { name: 'Results' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open shop/ })).not.toBeInTheDocument();
    // Column order in the DOM is shop, build, results.
    expect([...layout.children].map((c) => c.getAttribute('data-testid'))).toEqual(['shop-column', 'build-column', 'results-column']);
  });

  it('below 1200 px: the shop is a drawer opened by a button, and items can be added from it', () => {
    mockWidth(1024);
    pickHaze();
    expect(screen.getByTestId('build-layout')).toHaveAttribute('data-layout', 'compact');
    expect(screen.queryByTestId('shop-column')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Shop' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const open = screen.getByRole('button', { name: /Open shop/ });
    expect(open).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.click(open);
    const drawer = screen.getByRole('dialog', { name: 'Shop' });
    fireEvent.click(within(drawer).getByRole('button', { name: /Tesla Bullets/ }));
    expect(within(screen.getByTestId('slot-0')).getByText('Tesla Bullets')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: /Tesla Bullets/ })).toBeDisabled();
    fireEvent.keyDown(drawer, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('below 768 px: still the drawer (one column is CSS only)', () => {
    mockWidth(375);
    pickHaze();
    expect(screen.getByTestId('build-layout')).toHaveAttribute('data-layout', 'compact');
    expect(screen.getByRole('button', { name: /Open shop/ })).toBeInTheDocument();
  });

  it('without matchMedia (old browsers, jsdom) falls back to the wide layout', () => {
    // @ts-expect-error simulate a browser without matchMedia
    delete window.matchMedia;
    pickHaze();
    expect(screen.getByTestId('build-layout')).toHaveAttribute('data-layout', 'wide');
  });

  it('Conditions and Target are keyboard-operable folds, closed by default, with a summary', () => {
    mockWidth(1440);
    pickHaze();
    for (const name of ['Conditions', 'Target']) {
      const region = screen.getByRole('region', { name });
      const toggle = within(region).getByRole('button', { name: new RegExp(`^${name}`) });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      const body = document.getElementById(toggle.getAttribute('aria-controls')!)!;
      expect(body).not.toBeVisible();
      fireEvent.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(body).toBeVisible();
    }
    expect(screen.getByRole('region', { name: 'Target' })).toHaveTextContent(/HP/);
    expect(screen.getByLabelText('Max health')).toBeVisible();
  });
});

/*
 * jsdom has no layout, so the 375 px check reads the stylesheet: the base (mobile-first) rules of the build layout
 * must be a single column and nothing may have a fixed width wider than the phone.
 */
describe('build layout CSS', () => {
  const path = resolve(__dirname, '../components/Builder.module.css');
  const css = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const base = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  it('is one column by default, two from 768 px and three from 1200 px', () => {
    expect(/\.layout\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/.test(base)).toBe(true);
    const at = (w: number) => new RegExp(`@media \\(min-width: ${w}px\\)\\s*\\{[^@]*\\.layout\\s*\\{[^}]*grid-template-columns:([^;]*);`).exec(css)?.[1] ?? '';
    expect(at(768).trim().split(/\s+(?=minmax)/)).toHaveLength(2);
    expect(at(1200).trim().split(/\s+(?=minmax)/)).toHaveLength(3);
  });
  it('makes the shop and results columns sticky on wide screens', () => {
    const wide = /@media \(min-width: 1200px\)\s*\{([\s\S]*)\}\s*$/.exec(css)?.[1] ?? '';
    expect(wide).toMatch(/\.shopCol\s*\{[^}]*position:\s*sticky/);
    expect(css).toMatch(/\.resultsCol\s*\{[^}]*position:\s*sticky/);
  });
  it('has no fixed widths above 375 px in the base rules', () => {
    for (const m of base.matchAll(/(?:^|[;{\s])(?:width|min-width):\s*(\d+)px/g)) expect(Number(m[1])).toBeLessThanOrEqual(375);
  });
});
