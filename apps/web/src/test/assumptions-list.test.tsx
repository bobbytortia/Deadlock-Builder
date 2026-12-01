import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ASSUMPTIONS, assumptionInfo, parseAssumptions } from '../assumptions';
import { Footer } from '../components/Footer';
import { ApproximateBadge } from '../components/Results';

const DOC = readFileSync(join(process.cwd(), '../../docs/assumptions.md'), 'utf8');

describe('assumption list comes from docs/assumptions.md', () => {
  it('has a row for every non-retired table row of the doc, with real text', () => {
    const rows = DOC.split('\n').filter((l) => /^\|\s*A\d+\s*\|/.test(l));
    const live = rows.filter((l) => !/^\|\s*A\d+\s*\|\s*Retired/i.test(l));
    expect(ASSUMPTIONS.length).toBe(live.length);
    expect(ASSUMPTIONS.length).toBeGreaterThan(50);
    expect(ASSUMPTIONS.map((a) => a.id)).not.toContain('A46'); // retired
    expect(ASSUMPTIONS.every((a) => a.text.length > 10)).toBe(true);
  });
  it('unescapes a pipe inside a cell (A19) and keeps three columns apart', () => {
    const a19 = assumptionInfo('A19');
    expect(a19.text).toContain('option|situational|alternative');
    expect(parseAssumptions('| A9 | one | why | affects |\n| A8 | Retired: x | | |')).toEqual([{ id: 'A9', title: '', text: 'one' }]);
  });
  it('every id the shipped dataset uses is listed with real text', () => {
    const data = readFileSync(join(process.cwd(), '../../data/dataset.json'), 'utf8');
    const used = new Set(data.match(/"A\d+"/g)!.map((x) => x.slice(1, -1)));
    expect(used.size).toBeGreaterThan(30);
    for (const id of used) expect(assumptionInfo(id).text, id).not.toBe('See docs/assumptions.md.');
  });
  it('the footer modal shows A42 and A120 with their text', () => {
    render(<Footer gameUpdate={null} />);
    fireEvent.click(screen.getByRole('button', { name: /approximate numbers explained/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('A42:')).toBeInTheDocument();
    expect(within(dialog).getByText(/Spirit Burn's accumulated trigger/)).toBeInTheDocument();
    expect(within(dialog).getByText(/BuildUpPerShot/)).toBeInTheDocument();
  });
  it('the approximate tooltip shows A42 and A120 text', () => {
    render(<ApproximateBadge assumptions={['A42', 'A120']} />);
    expect(screen.getByText(/BuildUpPerShot/)).toBeInTheDocument();
    expect(screen.getByText(/accumulated trigger/)).toBeInTheDocument();
  });
});
