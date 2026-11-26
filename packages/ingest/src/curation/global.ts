import type { ConditionDef } from '@dbm/schema';

/** The engine applies the +25% multiplicative amp itself (Damage Amplification page); no modifier in data. */
export const globalConditions: ConditionDef[] = [
  { kind: 'toggle', id: 'global.target_parried', label: 'Target parried (+25% damage)', default: false },
];
