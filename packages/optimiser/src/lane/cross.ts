/**
 * Teammate crossing (lane-mode spec §5.2): a `target: 'enemy'` modifier from one teammate also applies to the other
 * teammate's damage into the same enemy, because it is a debuff sitting on the target. These items carry `target: 'enemy'`
 * modifiers that are NOT such debuffs, so they never cross.
 */
export const NO_CROSS: ReadonlySet<string> = new Set([
  // Cursed Relic (rev 245121): the amp is the owner's own outgoing-damage penalty, stored as an enemy-target amp; only the owner is penalised.
  'upgrade_glitch',
  // Cheat Death (rev 214664): the amp is the owner's own outgoing-damage reduction during death immunity; only the owner is affected.
  'upgrade_cheat_death',
  // Rebuttal (rev 245294): +30% on the owner's outgoing damage after the owner parries; a teammate's damage gets nothing.
  'upgrade_melee_rebuttal',
  // Juggernaut (rev 214640): slows the fire rate of enemies that shoot the owner; it is conditional on the target hitting the owner, so it does not help a teammate.
  'upgrade_juggernaut',
]);
