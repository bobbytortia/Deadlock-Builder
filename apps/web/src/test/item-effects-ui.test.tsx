import { describe, expect, it } from 'vitest';
import { screen, within, fireEvent } from '@testing-library/react';
import type { BuildReport, ConditionDef, Dataset } from '@dbm/schema';
import rawDataset from '@data/dataset.json';
import { indexDataset } from '../data/dataset';
import { ConditionsPanel, contextActive } from '../components/ConditionsPanel';
import { BreakdownTable, SummaryCards } from '../components/Results';
import { emptyBuild } from '../state/build';
import type { BuildState } from '../state/build';
import { fixtureIndex, renderWithData } from './utils';
import { makeSampleReport } from './sample-report';

type Ctx = Extract<ConditionDef, { kind: 'context' }>;

const noop = () => {};
const build = (patch: Partial<BuildState> = {}): BuildState => ({ ...emptyBuild(), heroKey: 'hero_haze', ...patch });

const closeQuarters: Ctx = {
  kind: 'context', id: 'global.close_quarters', label: 'Close Quarters', source: 'distance', op: 'lt', threshold: { const: 15 },
};

function indexWithContext(def: ConditionDef) {
  const idx = fixtureIndex();
  idx.dataset.globalConditions.push(def);
  return idx;
}

describe('context conditions', () => {
  it('contextActive compares like the engine', () => {
    const at = (op: Ctx['op']) => contextActive({ ...closeQuarters, op }, 15, 15);
    expect(at('lt')).toBe(false);
    expect(at('lte')).toBe(true);
    expect(at('gte')).toBe(true);
    expect(at('gt')).toBe(false);
  });

  it('context condition renders read-only with reason', () => {
    const { unmount } = renderWithData(
      <ConditionsPanel build={build({ combat: { distanceMeters: 10, headshotRate: 0, groundStaySeconds: 1.5 } })} dispatch={noop} />,
      indexWithContext(closeQuarters),
    );
    const row = screen.getByTestId('cond-global.close_quarters');
    expect(within(row).queryByRole('checkbox')).toBeNull();
    expect(row).toHaveTextContent(/Close Quarters/);
    expect(row).toHaveTextContent(/Close Quarters: active/);
    expect(row).toHaveTextContent(/target within 15 m/);
    unmount();
    renderWithData(
      <ConditionsPanel build={build({ combat: { distanceMeters: 30, headshotRate: 0, groundStaySeconds: 1.5 } })} dispatch={noop} />,
      indexWithContext(closeQuarters),
    );
    expect(screen.getByTestId('cond-global.close_quarters')).toHaveTextContent(/Close Quarters: inactive/);
  });

  it('health-sourced context shows percent', () => {
    const def: Ctx = { kind: 'context', id: 'global.execute', label: 'Execute', source: 'targetHealthPct', op: 'lte', threshold: { const: 30 } };
    renderWithData(
      <ConditionsPanel build={build({ target: { ...emptyBuild().target, currentHealthPct: 20 } })} dispatch={noop} />,
      indexWithContext(def),
    );
    const row = screen.getByTestId('cond-global.execute');
    expect(row).toHaveTextContent(/target health at or below 30%/);
    expect(row).toHaveTextContent(/Execute: active/);
  });
});

describe('ability_slot stepper', () => {
  const slot = (allowUltimate?: false): ConditionDef => ({
    kind: 'ability_slot', id: 'global.slot_t', label: 'Imbued ability', default: 1, ...(allowUltimate === false ? { allowUltimate: false as const } : {}),
  });
  const idxWith = (def: ConditionDef) => {
    const idx = fixtureIndex();
    idx.dataset.globalConditions.push(def);
    return idx;
  };
  it('goes up to 3 with allowUltimate: false, and to 4 otherwise', () => {
    const { unmount } = renderWithData(<ConditionsPanel build={build()} dispatch={noop} />, idxWith(slot(false)));
    expect(screen.getByText('1 / 3')).toBeInTheDocument();
    unmount();
    renderWithData(<ConditionsPanel build={build()} dispatch={noop} />, idxWith(slot()));
    expect(screen.getByText('1 / 4')).toBeInTheDocument();
  });
});

describe('procs card', () => {
  const withProc = (procDps: number, procSustainedDps = 0): BuildReport => {
    const r = makeSampleReport();
    return { ...r, summary: { ...r.summary, procDps, procSustainedDps } };
  };
  it('appears only when procDps > 0', () => {
    const { unmount } = renderWithData(<SummaryCards report={withProc(0)} />);
    expect(screen.queryByText('Weapon DPS incl. procs')).not.toBeInTheDocument();
    unmount();
    renderWithData(<SummaryCards report={withProc(10)} />);
    const label = screen.getByText('Weapon DPS incl. procs');
    expect(label.parentElement).toHaveTextContent('65.6'); // 55.6 + 10
  });
  it('adds a sustained card on the sustained base: weaponSustainedDps 29.4 + procSustainedDps 4 = 33.4, only when > 0', () => {
    const { unmount } = renderWithData(<SummaryCards report={withProc(10, 0)} />);
    expect(screen.queryByTestId('stat-sustainedInclProcs')).not.toBeInTheDocument();
    // no sustained procs: the sustained card itself carries the Best build's measure name (final review I1)
    expect(screen.queryByText('Sustained DPS')).not.toBeInTheDocument();
    const only = screen.getByText('Sustained DPS incl. procs').parentElement!;
    expect(only).toHaveTextContent('29.4');
    expect(only).toHaveTextContent('with reloads · no item procs');
    unmount();
    renderWithData(<SummaryCards report={withProc(10, 4)} />);
    expect(screen.getByText('Sustained DPS').parentElement).toHaveTextContent('29.4');
    expect(screen.getByText('Sustained DPS incl. procs').parentElement).toHaveTextContent('33.4');
    expect(screen.getByText('Sustained DPS incl. procs').parentElement).toHaveTextContent('weapon + item procs, with reloads');
    expect(screen.getByText('Weapon DPS incl. procs').parentElement).toHaveTextContent('65.6'); // firing is not mixed with sustained
  });
});

describe('item source rows', () => {
  it('show trace ending in the item citation and an approximate badge iff assumptions', () => {
    const r = makeSampleReport();
    const base = r.sources[2]!;
    r.sources = [
      {
        ...base, id: 'upgrade_x.proc', label: 'X proc', assumptions: ['A2'], approximate: true,
        trace: [
          { label: 'Base', op: 'base', operand: 10, result: 10, sourceKey: 'upgrade_x', citation: null, assumption: null },
          { label: 'Item effect', op: 'mul', operand: 2, result: 20, sourceKey: 'upgrade_x', citation: 'spirit_power', assumption: null },
        ],
      },
      { ...base, id: 'upgrade_y.proc', label: 'Y proc', assumptions: [], approximate: false, modelStatus: 'curated', trace: [] },
    ];
    renderWithData(<BreakdownTable report={r} />);
    expect(within(screen.getByTestId('row-upgrade_x.proc')).getByText('approximate')).toBeInTheDocument();
    expect(within(screen.getByTestId('row-upgrade_y.proc')).queryByText('approximate')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Show trace for X proc/ }));
    const steps = within(screen.getByTestId('trace-upgrade_x.proc')).getAllByRole('listitem');
    const last = steps[steps.length - 1]!;
    expect(last).toHaveTextContent('Item effect');
    expect(within(last).getByRole('link')).toBeInTheDocument();
  });
});

describe('ability context thresholds resolve at the ability\'s tier (Stage 2 review, finding 1)', () => {
  // Guided Owl (Grey Talon) has LowHealthEnemyThresholdPct only as its T3 delta (+22), no base prop
  const realIdx = () => indexDataset(rawDataset as unknown as Dataset);
  const ID = 'cond-ability.ability_guided_arrow.execute';
  const owl = (tier: BuildState['abilities'][number], pct: number): BuildState => ({
    ...emptyBuild(),
    heroKey: 'hero_orion',
    abilities: ['locked', 'locked', 'locked', tier],
    target: { ...emptyBuild().target, currentHealthPct: pct },
  });
  it('T3 at 20% target health: active, threshold 22% (as the engine reads it)', () => {
    renderWithData(<ConditionsPanel build={owl(3, 20)} dispatch={noop} />, realIdx());
    const row = screen.getByTestId(ID);
    expect(row).toHaveTextContent(/: active \(target health at or below 22%\)/);
    expect(row).not.toHaveTextContent('?');
  });
  it('T3 at 100%: inactive, threshold 22%', () => {
    renderWithData(<ConditionsPanel build={owl(3, 100)} dispatch={noop} />, realIdx());
    expect(screen.getByTestId(ID)).toHaveTextContent(/: inactive \(target health at or below 22%\)/);
  });
  it('below T3 the execute row does not apply, so the condition is not listed', () => {
    for (const tier of [0, 2] as const) {
      const { unmount } = renderWithData(<ConditionsPanel build={owl(tier, 20)} dispatch={noop} />, realIdx());
      expect(screen.queryByTestId(ID)).toBeNull();
      unmount();
    }
  });
  it('a base-prop threshold still reads its base (Close The Deal, 50%)', () => {
    const b: BuildState = { ...emptyBuild(), heroKey: 'hero_deadpack', abilities: ['locked', 'locked', 'locked', 0], target: { ...emptyBuild().target, currentHealthPct: 20 } };
    renderWithData(<ConditionsPanel build={b} dispatch={noop} />, realIdx());
    expect(screen.getByTestId('cond-ability.ability_deadpack_ultimate.low_health')).toHaveTextContent(/: active \(target health below 50%\)/);
  });
});
