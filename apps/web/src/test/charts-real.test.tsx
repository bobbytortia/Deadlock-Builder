import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { screen, waitFor, within } from '@testing-library/react';
import { computeBuild } from '@dbm/engine';
import { Dataset } from '@dbm/schema';
import type { BuildInputDraft } from '@dbm/schema';
import { Charts } from '../components/Charts';
import { indexDataset } from '../data/dataset';
import { renderWithData } from './utils';

const dataPath = resolve(process.cwd(), '../../testdata/dataset-2026-11-26.json');

describe.skipIf(!existsSync(dataPath))('Charts with the real engine (R3 build)', () => {
  it('plots computeBuild\'s numbers at the current boon count, and uses the build\'s items and abilities', async () => {
    const dataset = Dataset.parse(JSON.parse(readFileSync(dataPath, 'utf8')));
    const draft: BuildInputDraft = {
      heroKey: 'hero_inferno',
      boons: 10,
      abilities: [0, 0, 'locked', 0],
      items: ['upgrade_clip_size', 'upgrade_improved_spirit'],
      conditions: {},
      combat: { distanceMeters: 0, headshotRate: 0 },
      target: { maxHealth: 2500, currentHealthPct: 100, bulletResistPct: 0, spiritResistPct: 0, meleeResistPct: 0, critReductionPct: 0 },
    };
    const report = computeBuild(dataset, draft);
    renderWithData(<Charts draft={draft} report={report} />, indexDataset(dataset));
    const table = await screen.findByRole('table', { name: 'Chart data' }, { timeout: 15000 });
    const cell = (x: number, col: number) => {
      const row = table.querySelector(`tr[data-x="${x}"]`) as HTMLElement;
      return Number(within(row).getAllByRole('cell')[col]!.textContent);
    };
    await waitFor(() => expect(cell(10, 1)).toBeCloseTo(report.summary.weaponSustainedDps, 6), { timeout: 15000 });
    expect(cell(10, 2)).toBeCloseTo(report.summary.fullComboDamage, 6); // 357.9, not 0
    const at13 = computeBuild(dataset, { ...draft, boons: 13 }).summary;
    expect(cell(13, 1)).toBeCloseTo(at13.weaponSustainedDps, 6);
    expect(cell(13, 2)).toBeCloseTo(at13.fullComboDamage, 6); // 370.0
  });
});
