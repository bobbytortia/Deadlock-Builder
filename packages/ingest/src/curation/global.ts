import type { ConditionDef } from '@dbm/schema';

/** The engine applies the +25% multiplicative amp itself (Damage Amplification page); no modifier in data. */
export const globalConditions: ConditionDef[] = [
  { kind: 'toggle', id: 'global.target_parried', label: 'Target parried (+25% damage)', default: false },
  // PA5 (item-effects gate): Hollow Point, Battle Vest and Enchanter's Emblem share this one toggle.
  { kind: 'toggle', id: 'global.self_health_high', label: 'Your health is above the item thresholds', default: true },
];
