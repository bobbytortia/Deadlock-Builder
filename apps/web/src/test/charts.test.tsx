import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { BuildInputDraft, SweepPoint } from '@dbm/schema';

const sweepMock = vi.fn();
vi.mock('@dbm/engine', async (orig) => ({ ...(await orig<typeof import('@dbm/engine')>()), sweep: (...a: unknown[]) => sweepMock(...a) }));

import { Charts, chooseSeries, CHART_PRESETS, presetValues } from '../components/Charts';
import { fmt } from '../format';
import { makeSampleReport } from './sample-report';
import { renderWithData } from './utils';

const pt = (x: number, bySource: Record<string, number>): SweepPoint => ({
  x,
  summary: { weaponDps: x, weaponSustainedDps: x / 2, fullComboDamage: x * 10, procDps: 0, procSustainedDps: 0 },
  bySource,
});
const draft: BuildInputDraft = { heroKey: 'hero_haze', boons: 4, abilities: ['locked', 'locked', 'locked', 'locked'], items: [], combat: { distanceMeters: 10, headshotRate: 0 } };

beforeEach(() => {
  sweepMock.mockReset();
  sweepMock.mockImplementation((_d: unknown, _i: unknown, _p: unknown, values: number[]) =>
    values.map((x) => pt(x, { weapon: x, 'ability_sleep_dagger.hit': 100, 'upgrade_toxic_bullets.bleed': 4 })),
  );
});

describe('presets', () => {
  it('match the spec ranges', () => {
    const v = (id: string) => presetValues(CHART_PRESETS.find((p) => p.id === id)!);
    expect(v('boons')).toHaveLength(36);
    expect([v('sp')[0], v('sp').at(-1), v('sp')[1]]).toEqual([0, 200, 10]);
    expect([v('dist')[0], v('dist').at(-1)]).toEqual([0, 60]);
    expect([v('br')[0], v('br').at(-1)]).toEqual([-20, 80]);
  });
});

describe('chooseSeries', () => {
  it('always has the two fixed series and at most 6 sources, ranked by value at current x', () => {
    const by = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`src${i}`, i]));
    const series = chooseSeries([pt(0, by), pt(10, by)], 9, null);
    expect(series.map((x) => x.key).slice(0, 2)).toEqual(['weaponSustained', 'fullCombo']);
    expect(series).toHaveLength(8);
    expect(series[2]!.key).toBe('src:src9');
  });
});

describe('Charts', () => {
  it('calls sweep with the chosen axis, lists series with units, and re-sweeps on axis change', async () => {
    renderWithData(<Charts draft={draft} report={makeSampleReport()} />);
    await waitFor(() => expect(sweepMock).toHaveBeenCalled());
    const [, , param, values] = sweepMock.mock.calls[0]!;
    expect(param).toEqual({ kind: 'boons' });
    expect(values).toHaveLength(36);
    const list = screen.getByLabelText('Chart series');
    expect(list).toHaveTextContent('Sustained DPS: damage per second');
    expect(list).toHaveTextContent('Full combo damage: damage per use');
    expect(list).toHaveTextContent('Dagger hit: damage per use'); // perSecond null in sample
    fireEvent.change(screen.getByLabelText('Chart x-axis'), { target: { value: 'dist' } });
    await waitFor(() => expect(sweepMock.mock.calls.at(-1)![2]).toEqual({ kind: 'distanceMeters' }));
  });

  it('the screen-reader table formats its numbers like the visible chart (final review 9)', async () => {
    sweepMock.mockImplementation((_d: unknown, _i: unknown, _p: unknown, values: number[]) =>
      values.map((x) => ({ ...pt(x, { weapon: 617.963602813567 }), summary: { ...pt(x, {}).summary, weaponSustainedDps: 1234.5678 } })),
    );
    renderWithData(<Charts draft={draft} report={makeSampleReport()} />);
    const table = await screen.findByRole('table', { name: 'Chart data' });
    await waitFor(() => expect(table.querySelector('tbody tr')).not.toBeNull());
    expect(table).not.toHaveTextContent('617.963602813567');
    expect(table).not.toHaveTextContent('1234.5678');
    const cells = [...table.querySelectorAll('tbody tr:first-child td')].map((c) => c.textContent);
    expect(cells).toContain(fmt(617.963602813567)); // "618.0"
    expect(cells).toContain(fmt(1234.5678)); // "1 234.6"
  });

  it('survives a throwing sweep', async () => {
    sweepMock.mockImplementation(() => {
      throw new Error('nope');
    });
    renderWithData(<Charts draft={draft} report={null} />);
    expect(await screen.findByText(/Chart unavailable: nope/)).toBeInTheDocument();
  });
});
