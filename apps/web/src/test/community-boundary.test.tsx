import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { Dataset } from '@dbm/schema';
import rawDataset from '@data/dataset.json';
import { AppShell } from '../App';
import { indexDataset } from '../data/dataset';
import { buildReducer, emptyBuild } from '../state/build';
import { encodeBuild, encodeHash } from '../state/share';

// Every dynamic import of the community panel rejects.
vi.mock('../community/CommunityPanel', () => {
  throw new Error('chunk load failed');
});

const dataset = rawDataset as unknown as Dataset;
const idx = indexDataset(dataset);

describe('lazy community chunk failure', () => {
  it('shows a message with Retry, and My build keeps working', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const left = { ...emptyBuild(), heroKey: 'hero_inferno' };
    history.replaceState(null, '', encodeHash(idx, { mode: 'build', left, right: emptyBuild() }));
    render(<AppShell load={{ status: 'ready', dataset }} />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Community builds' }, { timeout: 15000 }));
    expect(await screen.findByText(/Couldn't load community builds\./, {}, { timeout: 15000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(/Couldn't load community builds\./, {}, { timeout: 15000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'My build' }));
    expect(screen.getByRole('tab', { name: 'My build', selected: true })).toBeInTheDocument();
    expect(screen.getAllByText(/Abilities/i).length).toBeGreaterThan(0);
    err.mockRestore();
  }, 40000);
});

describe('origin and hero change', () => {
  it('selecting another hero drops origin, and the share encoding has no cb', () => {
    const loaded = { ...emptyBuild(), heroKey: 'hero_inferno', origin: { id: 5, v: 2, s: 'late' as const, name: null, edited: false } };
    const s = buildReducer(emptyBuild(), { type: 'load', state: loaded });
    expect(s.origin).toBeDefined();
    const next = buildReducer(s, { type: 'selectHero', heroKey: 'hero_haze' });
    expect(next.origin).toBeUndefined();
    expect(encodeBuild(idx, next)?.cb).toBeUndefined();
  });
});
