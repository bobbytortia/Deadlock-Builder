import { describe, expect, it } from 'vitest';
import { applyApiAbilityIds, assertAbilityIds, carryOverAbilityIds } from '../src/api-ids.ts';
import { IngestError } from '../src/errors.ts';

const ab = (key: string) => ({ key, id: null as number | null });

describe('applyApiAbilityIds', () => {
  it('maps ability ids by class_name', () => {
    const d = { abilities: [ab('ability_a'), ab('ability_b')] } as never as Parameters<typeof applyApiAbilityIds>[0];
    const r = applyApiAbilityIds(d, [
      { class_name: 'ability_b', id: 22 },
      { class_name: 'ability_a', id: 11 },
      { class_name: 'upgrade_other', id: 5 },
    ]);
    expect(r.missing).toEqual([]);
    expect(d.abilities.map((a) => a.id)).toEqual([11, 22]);
  });

  it('missing id fails loudly, naming the key', () => {
    const d = { abilities: [ab('ability_a'), ab('ability_x')] } as never as Parameters<typeof applyApiAbilityIds>[0];
    expect(() => applyApiAbilityIds(d, [{ class_name: 'ability_a', id: 11 }])).toThrow(IngestError);
    expect(() => applyApiAbilityIds(d, [{ class_name: 'ability_a', id: 11 }])).toThrow(/ability_x/);
  });
});

describe('carry-over', () => {
  type D = Parameters<typeof applyApiAbilityIds>[0];
  it('carries ids from the previous dataset by key', () => {
    const d = { abilities: [ab('ability_a'), ab('ability_b')] } as never as D;
    carryOverAbilityIds(d, { abilities: [{ key: 'ability_a', id: 7 }, { key: 'ability_z', id: 9 }] });
    expect(d.abilities.map((a) => a.id)).toEqual([7, null]);
  });
  it('assertAbilityIds fails naming abilities still without an id', () => {
    const d = { abilities: [{ key: 'ability_a', id: 1 }, ab('ability_b')] } as never as D;
    expect(() => assertAbilityIds(d)).toThrow(/ability_b/);
  });
});
