/** Static copy of the ids and titles in docs/assumptions.md, with a one-line summary each. Keep in sync by hand. */
export interface AssumptionInfo {
  id: string;
  title: string;
  text: string;
}

export const ASSUMPTIONS: AssumptionInfo[] = [
  { id: 'A1', title: 'Weapon damage % adds', text: 'Several weapon damage % sources (items plus investment) add together before multiplying base bullet damage.' },
  { id: 'A2', title: 'Toxic Bullets bleed', text: 'The Toxic Bullets bleed is a percentage of the target’s max health per second.' },
  { id: 'A3', title: 'Linear falloff', text: 'Distance falloff is linear; the raw falloff bias value is ignored.' },
  { id: 'A4', title: 'Investment uses listed cost', text: 'Investment counts each owned item at its full listed cost, not the discounted price paid after a component was consumed.' },
  { id: 'A5', title: 'DoT tick timing', text: 'Damage over time deals floor(duration / interval) ticks, the first after one interval, each dealing dps × interval.' },
  { id: 'A6', title: 'Upgrade deltas', text: 'Ability upgrade numbers add; scaled values add to the base and append their scaling; multiply entries multiply.' },
  { id: 'A7', title: 'Spirit power keys', text: 'The item keys TechPower, SpiritPower and SpiritPowerInnate all mean flat spirit power.' },
  { id: 'A8', title: 'Hero spirit scaling', text: 'Hero spirit scaling values are added per 1 point of spirit power to the named base stat.' },
  { id: 'A9', title: 'Headshot blend', text: 'Headshot rate is blended as an expected value: (1 − h) × body + h × crit.' },
  { id: 'A10', title: 'Fire rate and clip size', text: 'Fire rate % multiplies rounds per second; clip size % multiplies clip size and rounds down.' },
  { id: 'A11', title: 'Proc rate', text: 'Proc damage per second = min(hits per second × proc chance, 1 / cooldown) × amount.' },
  { id: 'A12', title: 'Crit reduction sign', text: 'A positive target crit reduction lowers incoming crit damage.' },
  { id: 'A13', title: 'Ability sustained DPS', text: 'Ability sustained DPS = damage per cast ÷ cooldown; cast, travel and channel time are ignored.' },
  { id: 'A14', title: 'Duration, range and cooldown scaling', text: 'Duration, range and radius scale with their % stats; cooldowns shrink with cooldown reduction; charges add.' },
  { id: 'A15', title: 'Boon scaling', text: 'Boon-scaling values add coefficient × boons.' },
  { id: 'A16', title: 'Unapplied scale types', text: 'Weapon, melee, healing and a few other scale types are not applied yet; the base value is used.' },
  { id: 'A17', title: 'Melee damage', text: 'Melee = base × (1 + 0.5 × weapon damage %) × (1 + melee damage %).' },
  { id: 'A18', title: 'Buy in author order', text: 'Items are bought in the build’s own order as souls come in, stopping at the first item that isn’t affordable yet.' },
  { id: 'A19', title: 'Optional sections skipped', text: 'Sections whose names suggest options or alternatives are skipped unless you include them.' },
  { id: 'A20', title: 'Selling when full', text: 'With 12 items, the lowest-tier item is sold for half its cost (not yet confirmed on the wiki).' },
  { id: 'A21', title: 'Ability order encoding', text: 'The community API’s ability order is read as unlocks and point spends, inferred from real builds.' },
];

const BY_ID = new Map(ASSUMPTIONS.map((a) => [a.id, a]));

export function assumptionInfo(id: string): AssumptionInfo {
  return BY_ID.get(id) ?? { id, title: id, text: 'See docs/assumptions.md.' };
}
