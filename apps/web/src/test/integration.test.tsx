import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, waitFor, within } from '@testing-library/react';
import { Dataset } from '@dbm/schema';
import { AppShell } from '../App';
import { indexDataset } from '../data/dataset';
import { emptyBuild } from '../state/build';
import { encodeHash } from '../state/share';

const dataPath = resolve(process.cwd(), '../../testdata/dataset-2026-11-26.json');

describe.skipIf(!existsSync(dataPath))('engine integration (frozen snapshot 2026-11-26, case R3)', () => {
  it('shows weapon DPS 71.1 and Napalm per-hit 56.8 for Infernus, 10 boons, Extended Magazine + Extra Spirit', async () => {
    const dataset = Dataset.parse(JSON.parse(readFileSync(dataPath, 'utf8')));
    const idx = indexDataset(dataset);
    const left = {
      ...emptyBuild(),
      heroKey: 'hero_inferno',
      boons: 10,
      abilities: [0, 0, 'locked', 0] as const,
      items: ['upgrade_clip_size', 'upgrade_improved_spirit'],
    };
    history.replaceState(null, '', encodeHash(idx, { mode: 'build', left: { ...left, abilities: [0, 0, 'locked', 0] }, right: emptyBuild() }));
    render(<AppShell load={{ status: 'ready', dataset }} />);
    const card = (await screen.findByText('Weapon DPS', {}, { timeout: 15000 })).parentElement!;
    await waitFor(() => expect(card).toHaveTextContent('71.1'), { timeout: 15000 });
    const napalm = screen.getAllByTestId(/^row-ability_incendiary_projectile/)[0]!;
    // per-hit cell is the third column
    expect(within(napalm).getAllByRole('cell')[2]).toHaveTextContent(/56\.8/);
  });

  it('feeds the decoded shared build (not an empty one) to the charts', async () => {
    const dataset = Dataset.parse(JSON.parse(readFileSync(dataPath, 'utf8')));
    history.replaceState(null, '', '#b=eyJ2IjoxLCJoIjoxLCJiIjoxMCwiYSI6WzAsMCwtMSwwXSwiaSI6WzE1NDgwNjY4ODUsOTY4MDk5NDgxXX0');
    render(<AppShell load={{ status: 'ready', dataset }} />);
    const table = await screen.findByRole('table', { name: 'Chart data' }, { timeout: 15000 });
    await waitFor(() => {
      const row = table.querySelector('tr[data-x="13"]') as HTMLElement;
      const cells = within(row).getAllByRole('cell');
      // the table shows the chart's formatted numbers (final review 9)
      expect(cells[2]!.textContent).toBe('370.0'); // full combo at 13 boons: 370.0256
      expect(cells[1]!.textContent).toBe('45.9'); // 45.919
    }, { timeout: 15000 });
  });
});
