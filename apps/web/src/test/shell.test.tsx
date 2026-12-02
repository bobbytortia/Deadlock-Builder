import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { makeFixture } from '@fixture';
import { AppShell } from '../App';

beforeEach(() => {
  history.replaceState(null, '', '/');
});

function pickHaze() {
  render(<AppShell load={{ status: 'ready', dataset: makeFixture() }} />);
  fireEvent.click(screen.getByRole('button', { name: /Haze/ }));
}

describe('app shell', () => {
  it('the top bar has the wordmark on every screen, and Share/Compare only with a hero', () => {
    render(<AppShell load={{ status: 'ready', dataset: makeFixture() }} />);
    const bar = screen.getByRole('banner');
    expect(bar).toHaveTextContent(/Deadlock\s*Build Maker/i);
    expect(within(bar).queryByRole('button', { name: 'Compare' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Haze/ }));
    expect(within(bar).getByRole('button', { name: 'Compare' })).toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: /Share/ })).toBeInTheDocument();
  });

  it('the top bar shows the wordmark while loading and on a data error', () => {
    const { unmount } = render(<AppShell load={{ status: 'loading' }} />);
    expect(screen.getByRole('banner')).toHaveTextContent(/Deadlock\s*Build Maker/i);
    unmount();
    render(<AppShell load={{ status: 'error', message: 'boom' }} />);
    expect(screen.getByRole('banner')).toHaveTextContent(/Deadlock\s*Build Maker/i);
  });

  it('the banner shows the hero name, the blurred card art and the level slider', () => {
    pickHaze();
    const banner = screen.getByTestId('hero-banner');
    expect(within(banner).getByRole('heading', { level: 1, name: 'Haze' })).toBeInTheDocument();
    const art = banner.querySelector('img[data-banner-art]') as HTMLImageElement | null;
    const hero = makeFixture().heroes.find((h) => h.key === 'hero_haze')!;
    if (hero.images.card) {
      expect(art).not.toBeNull();
      expect(art!.getAttribute('src')).toBe(hero.images.card);
      expect(art).toHaveAttribute('alt', '');
    } else {
      expect(art).toBeNull();
    }
    const slider = within(banner).getByLabelText(/Level/);
    fireEvent.change(slider, { target: { value: '7' } });
    expect(within(banner).getByText(/Level/)).toHaveTextContent(/Level\s*7/);
  });

  it('the hero switcher shows the current hero and goes back to the picker', () => {
    pickHaze();
    const bar = screen.getByRole('banner');
    fireEvent.click(within(bar).getByRole('button', { name: /Change hero.*Haze/ }));
    expect(screen.getByRole('region', { name: 'Hero picker' })).toBeInTheDocument();
  });

  it('has Build, Community, Best build and Lane tabs, navigable with the arrow keys', () => {
    pickHaze();
    const list = screen.getByRole('tablist', { name: 'Builder view' });
    const tabs = within(list).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Build', 'Community', 'Best build', 'Lane']);
    const build = within(list).getByRole('tab', { name: 'Build' });
    expect(build).toHaveAttribute('aria-selected', 'true');
    build.focus();
    // Left from the first tab wraps to Lane, then Best build (avoids loading the community panel here).
    fireEvent.keyDown(build, { key: 'ArrowLeft' });
    const lane = within(list).getByRole('tab', { name: 'Lane' });
    expect(lane).toHaveAttribute('aria-selected', 'true');
    expect(lane).toHaveFocus();
    // the Lane tab loads lazily, like Best build
    expect(screen.getByRole('tabpanel', { name: 'Lane' })).toHaveTextContent(/Loading the lane tab|Pick at least one lane enemy/);
    fireEvent.keyDown(lane, { key: 'ArrowLeft' });
    const best = within(list).getByRole('tab', { name: 'Best build' });
    expect(best).toHaveAttribute('aria-selected', 'true');
    expect(best).toHaveFocus();
    // U6: the placeholder is now the (lazily loaded) optimiser
    expect(screen.getByRole('tabpanel', { name: 'Best build' })).toHaveTextContent(/Loading the optimiser|Find best build/);
    // The build panel stays mounted, hidden, so the build is kept.
    expect(screen.getByRole('region', { name: 'Abilities', hidden: true })).not.toBeVisible();
    fireEvent.keyDown(best, { key: 'ArrowRight' });
    fireEvent.keyDown(lane, { key: 'ArrowRight' });
    expect(build).toHaveAttribute('aria-selected', 'true');
    expect(build).toHaveFocus();
    expect(screen.getByRole('region', { name: 'Abilities' })).toBeVisible();
  });
});

/*
 * jsdom has no layout engine, so "no horizontal overflow at 375 px" is checked on the resolved CSS instead:
 * the shell stylesheet is loaded into the document (class names are unscoped in tests) and no shell container may
 * have a fixed width or min-width wider than the viewport, and every row that holds several controls must wrap,
 * scroll or shrink. The shell CSS is mobile-first, so the base rules are the 375 px rules.
 */
describe('shell at 375 px', () => {
  const sheets = ['../shell/Shell.module.css', '../ui/Tabs.module.css'].map((p) => readFileSync(resolve(__dirname, p), 'utf8'));
  let styles: HTMLStyleElement[] = [];
  beforeEach(() => {
    window.innerWidth = 375;
    styles = sheets.map((text) => {
      const el = document.createElement('style');
      // Drop the desktop media blocks: jsdom ignores the viewport, and we want the base (mobile) rules only.
      el.textContent = text.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
      document.head.appendChild(el);
      return el;
    });
  });
  afterEach(() => {
    styles.forEach((el) => el.remove());
    window.innerWidth = 1024;
  });

  const px = (v: string) => (v.endsWith('px') ? parseFloat(v) : 0);

  it('no shell container is wider than the viewport, and rows wrap or scroll', () => {
    pickHaze();
    const containers = [
      screen.getByRole('banner'),
      screen.getByTestId('topbar-inner'),
      screen.getByTestId('hero-banner'),
      screen.getByTestId('banner-inner'),
      screen.getByTestId('boon-box'),
      screen.getByRole('tablist', { name: 'Builder view' }),
      screen.getByRole('main'),
    ];
    for (const el of containers) {
      const cs = getComputedStyle(el);
      expect(px(cs.width), `${el.className} width`).toBeLessThanOrEqual(375);
      expect(px(cs.minWidth), `${el.className} min-width`).toBeLessThanOrEqual(375);
      for (const child of [...el.querySelectorAll<HTMLElement>('*')]) {
        const c = getComputedStyle(child);
        expect(px(c.width), `${child.className} width`).toBeLessThanOrEqual(375);
        expect(px(c.minWidth), `${child.className} min-width`).toBeLessThanOrEqual(375);
      }
    }
    // The banner's art layer clips the scaled, blurred image.
    expect(getComputedStyle(screen.getByTestId('banner-bg')).overflow).toBe('hidden');
    expect(getComputedStyle(screen.getByTestId('banner-bg')).position).toBe('absolute');
    // The tab row scrolls rather than pushing the page wider.
    expect(getComputedStyle(screen.getByRole('tablist', { name: 'Builder view' })).overflowX).toBe('auto');
    // Top-bar rows can shrink their children.
    const inner = getComputedStyle(screen.getByTestId('topbar-inner'));
    expect(inner.display).toBe('flex');
    expect(inner.minWidth === '0px' || inner.flexWrap === 'wrap').toBe(true);
  });
});
