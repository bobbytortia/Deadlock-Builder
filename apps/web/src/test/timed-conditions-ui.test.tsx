import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { computeBuild } from '@dbm/engine';
import type { Dataset } from '@dbm/schema';
import rawDataset from '@data/dataset.json';
import { indexDataset } from '../data/dataset';
import { ConditionsPanel } from '../components/ConditionsPanel';
import { StatsStrip } from '../components/Results';
import { emptyBuild, toDraft } from '../state/build';
import type { BuildState } from '../state/build';
import { renderWithData } from './utils';

/**
 * Ability pass Stage 3, Task 3 (M57, M58): a timed condition shows in the Conditions panel under its label, and the stat line it
 * feeds shows the share of time it is up. Synthetic data: Flame Dash (cooldown from the real data) gives +20% weapon damage for
 * 4 s after a cast, and a bullet proc that only the same timed toggle switches on.
 */
const TOGGLE = 'ability.ability_flame_dash.surge';

function synthetic(): Dataset {
  const d = structuredClone(rawDataset) as unknown as Dataset;
  const dash = d.abilities.find((a) => a.key === 'ability_flame_dash')!;
  const p = (key: string, base: number) => ({ key, unit: 'flat', label: null, cardType: null, conditional: false, value: { base, scales: [] } }) as never;
  dash.props.SurgeWeapon = p('SurgeWeapon', 20);
  dash.props.SurgeFor = p('SurgeFor', 4);
  dash.props.AbilityCooldown = p('AbilityCooldown', 16);
  dash.conditions = [{ kind: 'toggle', id: TOGGLE, label: 'Surge for 4 s after a cast', default: true, lasts: { prop: 'SurgeFor' } }];
  dash.modifiers = [{ id: 'surge', stat: 'weapon_damage_pct', target: 'self', value: { prop: 'SurgeWeapon' }, scope: 'all', condition: TOGGLE, minTier: 0, citation: null, assumptions: [], approximate: false }];
  dash.damage = [{
    id: 'zap', label: 'Zap', kind: 'on_hit_proc', trigger: 'bullet', damageType: 'spirit', amount: { const: 10 }, procChancePct: { const: 100 }, cooldown: null,
    extraTargets: null, condition: TOGGLE, minTier: 0, citation: null, assumptions: [], approximate: false, falloff: false, canCrit: false,
    critBonusPct: null, additiveAmpsApply: true,
  }];
  return d;
}

const noop = () => {};
const build = (conditions: BuildState['conditions'] = {}): BuildState => ({ ...emptyBuild(), heroKey: 'hero_inferno', boons: 10, abilities: ['locked', 0, 'locked', 'locked'], conditions });

describe('timed conditions in the UI (M57)', () => {
  it('the timed toggle appears in the Conditions panel with its label, which names the duration', () => {
    renderWithData(<ConditionsPanel build={build()} dispatch={noop} />, indexDataset(synthetic()));
    const box = screen.getByLabelText('Surge for 4 s after a cast');
    expect(box).toBeChecked();
    expect(box.closest('div')).toHaveTextContent('Flame Dash');
  });

  it('the stat line shows the share (4 s of a 16 s cooldown = 0.25): the value is 20 × 0.25, and the bullet row is weighted too', () => {
    const data = synthetic();
    const report = computeBuild(data, toDraft(build())!);
    expect(report.stats.weapon_damage_pct.value).toBeCloseTo(5, 9);
    expect(report.stats.weapon_damage_pct.trace.some((t) => /0\.25 of the time up \(M57\)/.test(t.label))).toBe(true);
    const off = computeBuild(data, toDraft(build({ [TOGGLE]: false }))!);
    expect(off.stats.weapon_damage_pct.value).toBe(0);
    expect(off.summary.procSustainedDps).toBe(0);
    expect(report.summary.procSustainedDps).toBeGreaterThan(0);
    renderWithData(<StatsStrip report={report} />, indexDataset(data));
    const strip = screen.getByLabelText('Resolved stats');
    expect(within(strip).getAllByText(/^Flame Dash: weapon_damage_pct × 0\.25 of the time up \(M57\)/).length).toBeGreaterThan(0);
  });
});
