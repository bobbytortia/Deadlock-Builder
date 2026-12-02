import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { makeFixture } from '@fixture';
import { AppShell } from '../App';
import { HomeBanner, formatGameUpdate } from '../components/HomeBanner';
import { HeroPicker } from '../components/HeroPicker';
import { emptyBuild } from '../state/build';
import { encodeHash } from '../state/share';
import { indexDataset } from '../data/dataset';
import { toBase64Url } from '../state/share';
import { fixtureIndex, renderWithData } from './utils';

const TITLES = ['Build calculator', 'Best build and buy order', 'Community builds', 'Compare'];

describe('HomeBanner', () => {
  it('shows the site name as the page heading', () => {
    renderWithData(<HomeBanner />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Deadlock\s*Build Maker/);
  });

  it('is a labelled section, not a banner landmark', () => {
    renderWithData(<HomeBanner />);
    expect(screen.getByRole('region', { name: /Deadlock\s*Build Maker/ })).toBeInTheDocument();
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
  });

  it('shows the tagline and four feature notes in order', () => {
    renderWithData(<HomeBanner />);
    expect(screen.getByText('Plan item builds for any hero and see the real numbers.')).toBeInTheDocument();
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    items.forEach((li, i) => expect(li.textContent!.startsWith(TITLES[i]!)).toBe(true));
    expect(items[3]).toHaveTextContent('Two builds side by side.');
  });

  it('formats the game update date in UTC', () => {
    expect(formatGameUpdate('2026-11-30')).toBe('30 Nov 2026');
    expect(formatGameUpdate('2026-09-05')).toBe('5 Sep 2026');
    expect(formatGameUpdate('')).toBeNull();
    expect(formatGameUpdate('nope')).toBeNull();
    expect(formatGameUpdate('2026-13-45')).toBeNull();
    const idx = fixtureIndex();
    renderWithData(<HomeBanner />, idx);
    expect(screen.getByText(`Game data: update of ${formatGameUpdate(idx.dataset.meta.gameUpdate)}`)).toBeInTheDocument();
  });

  it('leaves the date line out for a bad gameUpdate', () => {
    const ds = makeFixture();
    ds.meta.gameUpdate = 'nope';
    renderWithData(<HomeBanner />, indexDataset(ds));
    expect(screen.queryByText(/Game data/)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Invalid/);
  });

  it('art strip is decorative and skips heroes without card art', () => {
    const ds = makeFixture();
    ds.heroes.push({ ...structuredClone(ds.heroes[0]!), key: 'no_art', name: 'No Art', images: { card: null, icon: null } });
    const withArt = ds.heroes.filter((h) => h.images.card).length;
    const { container } = renderWithData(<HomeBanner />, indexDataset(ds));
    const strip = container.querySelector('[aria-hidden="true"]')!;
    expect(strip).toBeTruthy();
    const imgs = strip.querySelectorAll('img');
    expect(imgs.length).toBeGreaterThan(0);
    expect(imgs.length).toBeLessThanOrEqual(withArt);
    imgs.forEach((i) => expect(i).toHaveAttribute('alt', ''));
    expect(container.querySelector('[data-testid="img-fallback"]')).toBeNull();
  });

  it('renders with no heroes at all', () => {
    const ds = makeFixture();
    ds.heroes = [];
    const { container } = renderWithData(<HomeBanner />, indexDataset(ds));
    expect(container.querySelectorAll('img')).toHaveLength(0);
  });

  it('picker heading is now h2', () => {
    renderWithData(<HeroPicker onPick={() => {}} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Choose a hero' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });
});

describe('HomeBanner in the app', () => {
  beforeEach(() => history.replaceState(null, '', '/'));
  afterEach(() => history.replaceState(null, '', '/'));
  const ready = () => <AppShell load={{ status: 'ready', dataset: makeFixture() }} />;

  it('shows at the bare address above the picker', () => {
    render(ready());
    expect(screen.getByRole('heading', { level: 1, name: /Deadlock\s*Build Maker/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Choose a hero' })).toBeInTheDocument();
  });

  it('is gone once a hero is chosen', () => {
    render(ready());
    fireEvent.click(screen.getByRole('button', { name: /Haze/ }));
    expect(screen.queryByRole('heading', { name: /Deadlock\s*Build Maker/ })).not.toBeInTheDocument();
  });

  // Compare can only be reached with heroes on both sides (no UI or link gives it a null hero), so this proves the
  // banner is absent in Compare; App checks mode === 'compare' before the picker branch.
  it('is absent when a compare link opens', async () => {
    const idx = indexDataset(makeFixture());
    const left = { ...emptyBuild(), heroKey: 'hero_haze' };
    history.replaceState(null, '', encodeHash(idx, { mode: 'compare', left, right: left }));
    expect(location.hash.startsWith('#c=')).toBe(true);
    render(ready());
    await screen.findByRole('heading', { name: 'Compare builds' });
    expect(screen.queryByText('Plan item builds for any hero and see the real numbers.')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Choose a hero' })).not.toBeInTheDocument();
  });

  it('is absent when a shared build link opens', async () => {
    const payload = { v: 1, h: 13, b: 5, a: [0, -1, -1, -1], i: [811521119] };
    history.replaceState(null, '', '#b=' + toBase64Url(JSON.stringify(payload)));
    render(ready());
    await screen.findByRole('region', { name: 'Abilities' });
    expect(screen.queryByText('Plan item builds for any hero and see the real numbers.')).not.toBeInTheDocument();
  });
});
