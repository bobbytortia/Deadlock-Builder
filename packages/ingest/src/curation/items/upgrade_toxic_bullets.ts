/**
 * Toxic Bullets (upgrade_toxic_bullets). Wiki page "Toxic_Bullets", revid 218362 (data/item-pages.json).
 * Gate ruling 5: Q1 uses the data (8 ticks, 7.6%), Q2 builds per shot from BuildUpPerShot x the hero's ProcBuildUpRateScale (1).
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Toxic_Bullets', url: 'https://deadlock.wiki/Toxic_Bullets', revid: 218362 },
  damage: [
    {
      kind: 'build_up',
      id: 'meter',
      label: 'Bleed build-up',
      damageType: 'spirit',
      // ASSUMPTION(A42): per-shot build-up is BuildUpPerShot x the hero's ProcBuildUpRateScale. The scale is 1 for every hero
      // and is not in our data, so BuildUpPerShot is used as is. Spread shots, bursts and splash weapons differ on the page.
      perHitPct: { prop: 'BuildUpPerShot' },
      trigger: 'bullet', // page: does not build up from melee
      onTrigger: 'bleed',
      // Page, section "Buildup Per Shot": later shots on a bleeding enemy refresh the bleed, so while firing it stays up (M37).
      refreshOnHit: true,
      condition: null,
      minTier: 0,
      citation: 'build_up',
      assumptions: ['A42'],
      approximate: true,
      falloff: true, // page: build-up per shot is reduced by falloff
      canCrit: false, // page: headshots do not affect build-up
      critBonusPct: null,
      additiveAmpsApply: true,
    },
    {
      kind: 'percent_health',
      id: 'bleed',
      label: 'Bleed',
      damageType: 'spirit', // page: bleed is spirit damage, reduced by spirit resist; not reduced by distance once applied
      percentPerSecond: { prop: 'DotHealthPercent' },
      of: 'max', // A2 (the engine lists it)
      duration: { prop: 'DotDuration' }, // lengthened by ability duration % (PA8, M29)
      tickInterval: { prop: 'TickRate' },
      condition: null,
      minTier: 0,
      citation: 'spirit_power',
      assumptions: ['A2', 'A5'],
      approximate: true,
      falloff: false,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
    },
  ],
  modifiers: [],
  conditions: [],
  modelNotes:
    'Bullets build a meter (falloff-reduced, no melee, no headshot effect); at 100% the target bleeds a % of max health per second as spirit damage. The data (1.9%/s for 4 s in 0.5 s ticks: 8 ticks, 7.6% total) is used, not the page\'s older 6 x 1.2% figures. Build-up per shot is BuildUpPerShot (hero scale 1, A42); the shots to trigger are approximate. Later shots refresh the bleed (page, "Buildup Per Shot"), so while firing it stays up: the build-up row is the per-second damage of the bleed itself (M37). The healing reduction and the half damage on troopers are not damage.',
};
