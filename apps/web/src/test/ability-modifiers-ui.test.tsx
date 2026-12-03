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
 * Ability pass Stage 3, Task 2 (M56): an ability's stat modifier is a first-class effect. Synthetic data (no ability in the real
 * dataset carries one yet): Flame Dash gives +20% weapon damage from tier 1 behind a toggle (default off), and Fire Bomb (Concussive Combustion) an enemy
 * spirit resist reduction from tier 2 behind a stacks condition.
 */
const TOGGLE = 'ability.ability_flame_dash.rage';
const STACKS = 'ability.ability_fire_bomb.marks';

function synthetic(): Dataset {
  const d = structuredClone(rawDataset) as unknown as Dataset;
  const dash = d.abilities.find((a) => a.key === 'ability_flame_dash')!;
  dash.props.RageWeapon = { key: 'RageWeapon', unit: 'flat', label: null, cardType: null, conditional: false, value: { base: 20, scales: [] } } as never;
  dash.conditions = [{ kind: 'toggle', id: TOGGLE, label: 'Rage', default: false }];
  dash.modifiers = [{ id: 'rage', stat: 'weapon_damage_pct', target: 'self', value: { prop: 'RageWeapon' }, scope: 'all', condition: TOGGLE, minTier: 1, citation: null, assumptions: [], approximate: false }];
  const bomb = d.abilities.find((a) => a.key === 'ability_fire_bomb')!;
  bomb.props.MarkShred = { key: 'MarkShred', unit: 'flat', label: null, cardType: null, conditional: false, value: { base: 5, scales: [] } } as never;
  bomb.conditions = [{ kind: 'stacks', id: STACKS, label: 'Marks', max: { const: 3 }, default: 0 }];
  bomb.modifiers = [{ id: 'marks', stat: 'spirit_resist_shred', target: 'enemy', value: { prop: 'MarkShred' }, scope: 'spirit', condition: STACKS, minTier: 2, citation: null, assumptions: [], approximate: false }];
  return d;
}

const noop = () => {};
const build = (abilities: BuildState['abilities'], conditions: BuildState['conditions'] = {}): BuildState => ({ ...emptyBuild(), heroKey: 'hero_inferno', boons: 10, abilities, conditions });

describe('ability modifiers in the Conditions panel (M56)', () => {
  it('the toggle appears once the ability is at the modifier\'s tier, named for its ability, and not before', () => {
    const data = synthetic();
    const { unmount } = renderWithData(<ConditionsPanel build={build(['locked', 0, 'locked', 'locked'])} dispatch={noop} />, indexDataset(data));
    expect(screen.queryByLabelText('Rage')).toBeNull(); // tier 0: the modifier needs tier 1
    unmount();
    renderWithData(<ConditionsPanel build={build(['locked', 1, 'locked', 'locked'])} dispatch={noop} />, indexDataset(data));
    const box = screen.getByLabelText('Rage');
    expect(box).not.toBeChecked();
    expect(box.closest('div')).toHaveTextContent('Flame Dash');
  });

  it('a stacks condition read only by a modifier of a higher tier shows from that tier', () => {
    const data = synthetic();
    const { unmount } = renderWithData(<ConditionsPanel build={build(['locked', 'locked', 'locked', 1])} dispatch={noop} />, indexDataset(data));
    expect(screen.queryByText('Marks')).toBeNull();
    unmount();
    renderWithData(<ConditionsPanel build={build(['locked', 'locked', 'locked', 2])} dispatch={noop} />, indexDataset(data));
    expect(screen.getByText('Marks')).toBeInTheDocument();
  });
});

describe('ability modifiers in the stat lines (M56)', () => {
  it('the weapon damage line names the ability that gives the percent, and the toggle moves it', () => {
    const data = synthetic();
    const idx = indexDataset(data);
    const report = (conditions: BuildState['conditions']) => computeBuild(data, toDraft(build(['locked', 1, 'locked', 'locked'], conditions))!);
    const on = report({ [TOGGLE]: true });
    const off = report({ [TOGGLE]: false });
    expect(on.stats.weapon_damage_pct.value - off.stats.weapon_damage_pct.value).toBeCloseTo(20, 9);
    expect(on.stats.weapon_damage_pct.trace.some((t) => t.sourceKey === 'ability_flame_dash' && t.label.startsWith('Flame Dash'))).toBe(true);
    renderWithData(<StatsStrip report={on} />, idx);
    const strip = screen.getByLabelText('Resolved stats');
    expect(within(strip).getAllByText(/^Flame Dash: weapon_damage_pct/).length).toBeGreaterThan(0);
    expect(off.stats.weapon_damage_pct.trace.some((t) => t.sourceKey === 'ability_flame_dash')).toBe(false);
  });

  it('an enemy debuff from an ability names the ability, only at or above its tier and only when its condition is on', () => {
    const data = synthetic();
    const shred = (abilities: BuildState['abilities'], conditions: BuildState['conditions']) =>
      computeBuild(data, toDraft(build(abilities, conditions))!).stats.spirit_resist_shred;
    const on = shred(['locked', 'locked', 'locked', 2], { [STACKS]: 2 });
    expect(on.trace.some((t) => t.sourceKey === 'ability_fire_bomb' && t.label.startsWith('Concussive Combustion'))).toBe(true);
    expect(on.value).toBeGreaterThan(0);
    expect(shred(['locked', 'locked', 'locked', 1], { [STACKS]: 2 }).value).toBe(0); // below the tier
    expect(shred(['locked', 'locked', 'locked', 'locked'], { [STACKS]: 2 }).value).toBe(0); // not unlocked
    expect(shred(['locked', 'locked', 'locked', 2], { [STACKS]: 0 }).value).toBe(0); // condition off
  });
});
