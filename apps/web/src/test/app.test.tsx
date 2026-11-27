import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Dataset } from '@dbm/schema';
import { makeFixture } from '@fixture';
import { AppShell } from '../App';
import { toBase64Url } from '../state/share';

beforeEach(() => {
  history.replaceState(null, '', '/');
});
afterEach(() => {
  vi.useRealTimers();
});

describe('App', () => {
  it('shows the hero picker, then the builder, and writes the build to the hash', () => {
    vi.useFakeTimers();
    render(<AppShell load={{ status: 'ready', dataset: makeFixture() }} />);
    fireEvent.click(screen.getByRole('button', { name: /Haze/ }));
    expect(screen.getByRole('region', { name: 'Abilities' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Tesla Bullets/ }));
    expect(within(screen.getByTestId('slot-0')).getByText('Tesla Bullets')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Results' })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(location.hash).toBe('');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(location.hash.startsWith('#b=')).toBe(true);
  });

  it('restores a build from the hash and shows a notice for removed items', async () => {
    const payload = { v: 1, h: 13, b: 5, a: [0, -1, -1, -1], i: [811521119, 31337] };
    history.replaceState(null, '', '#b=' + toBase64Url(JSON.stringify(payload)));
    render(<AppShell load={{ status: 'ready', dataset: makeFixture() }} />);
    await waitFor(() => expect(within(screen.getByTestId('slot-0')).getByText('Tesla Bullets')).toBeInTheDocument());
    expect(screen.getByText(/1 item from this link no longer exists/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(/no longer exists/)).not.toBeInTheDocument();
  });

  it('shows a friendly toast for a bad link and starts on the hero picker', async () => {
    history.replaceState(null, '', '#b=!!!notbase64');
    render(<AppShell load={{ status: 'ready', dataset: makeFixture() }} />);
    expect(await screen.findByText(/could not be read/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Hero picker' })).toBeInTheDocument();
  });

  it('shows an error screen when the data fails to load, with the footer still present', () => {
    render(<AppShell load={{ status: 'error', message: 'boom' }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('boom');
    expect(screen.getByRole('link', { name: 'The Deadlock Wiki' })).toBeInTheDocument();
  });

  it('enters compare mode', () => {
    render(<AppShell load={{ status: 'ready', dataset: makeFixture() }} />);
    fireEvent.click(screen.getByRole('button', { name: /Haze/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(screen.getByRole('heading', { name: 'Compare builds' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to builder' }));
    expect(screen.getByRole('button', { name: 'Compare' })).toBeInTheDocument();
  });
});

const dataPath = resolve(process.cwd(), '../../data/dataset.json');
describe.skipIf(!existsSync(dataPath))('real data/dataset.json', () => {
  it('validates and renders every hero card and builder without crashing', () => {
    const dataset = Dataset.parse(JSON.parse(readFileSync(dataPath, 'utf8')));
    const { unmount } = render(<AppShell load={{ status: 'ready', dataset }} />);
    expect(screen.getAllByRole('button', { name: /Released|^\S/ }).length).toBeGreaterThan(5);
    const first = [...dataset.heroes].sort((a, b) => a.name.localeCompare(b.name))[0]!;
    fireEvent.click(screen.getByRole('button', { name: new RegExp(first.name) }));
    expect(screen.getAllByTestId(/^tier-col-/)).toHaveLength(4);
    expect(screen.getAllByTestId(/^ability-/)).toHaveLength(4);
    unmount();
  });
});
