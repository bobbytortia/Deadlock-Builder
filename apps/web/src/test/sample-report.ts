import { StatKey } from '@dbm/schema';
import type { BuildReport, ResolvedStats, TracedNumber } from '@dbm/schema';

const stat = (value: number, unit: TracedNumber['unit'] = 'flat'): TracedNumber => ({ value, unit, trace: [] });

function stats(over: Partial<Record<string, number>>): ResolvedStats {
  const out: Record<string, TracedNumber> = {};
  for (const k of StatKey.options) out[k] = stat(over[k] ?? 0);
  out.bulletDamage = stat(6.1);
  out.roundsPerSecond = stat(9.52);
  out.clipSize = stat(25);
  out.maxHealth = stat(730);
  return out as ResolvedStats;
}

/** Hand-written sample (Haze with Sleep Dagger and Tesla Bullets); numbers are illustrative, not engine output. */
export function makeSampleReport(): BuildReport {
  return {
    heroKey: 'hero_haze',
    stats: stats({ spirit_power: 24, weapon_damage_pct: 17 }),
    sources: [
      {
        id: 'weapon', label: 'Weapon', origin: { kind: 'weapon', key: 'hero_haze' }, damageType: 'bullet', profileKind: 'weapon',
        perHit: { raw: 6.15, afterAmps: 6.15, final: 5.84 }, hitsPerUse: 25, perUse: 146, perSecond: 55.6, sustainedPerSecond: 29.4,
        durationSeconds: null, cooldownSeconds: null, extraTargets: null, shotsToTrigger: null,
        approximate: false, modelStatus: 'curated', assumptions: [],
        trace: [
          { label: 'Base bullet damage', op: 'base', operand: 5.26, result: 5.26, sourceKey: 'hero_haze', citation: null, assumption: null },
          { label: 'Weapon damage +17%', op: 'mul', operand: 1.17, result: 6.15, sourceKey: null, citation: 'weapon_damage', assumption: 'A1' },
        ],
      },
      {
        id: 'ability_sleep_dagger.hit', label: 'Dagger hit', origin: { kind: 'ability', key: 'ability_sleep_dagger', slot: 1 },
        damageType: 'spirit', profileKind: 'instant',
        perHit: { raw: 118.8, afterAmps: 118.8, final: 118.8 }, hitsPerUse: 1, perUse: 118.8, perSecond: null, sustainedPerSecond: 3.96,
        durationSeconds: null, cooldownSeconds: 30, extraTargets: null, shotsToTrigger: null,
        approximate: false, modelStatus: 'curated', assumptions: [],
        trace: [{ label: 'Spirit scaling: 2.2 × 24 SP', op: 'add', operand: 52.8, result: 117.8, sourceKey: 'ability_sleep_dagger', citation: 'spirit_power', assumption: null }],
      },
      {
        id: 'upgrade_toxic_bullets.bleed', label: 'Toxic bleed', origin: { kind: 'item', key: 'upgrade_toxic_bullets' },
        damageType: 'spirit', profileKind: 'percent_health',
        perHit: { raw: 4, afterAmps: 4, final: 4 }, hitsPerUse: 8, perUse: 32, perSecond: 4, sustainedPerSecond: 2,
        durationSeconds: 8, cooldownSeconds: null, extraTargets: null, shotsToTrigger: null,
        approximate: true, modelStatus: 'auto', assumptions: ['A2', 'A5'],
        trace: [],
      },
    ],
    unmodelled: [
      { origin: { kind: 'ability', key: 'ability_x' }, name: 'Mystery Blast', notes: 'Weapon-scaling not applied', values: [{ key: 'Damage', label: 'Damage', value: 90, unit: 'flat' }] },
    ],
    summary: { weaponDps: 55.6, weaponSustainedDps: 29.4, fullComboDamage: 297, procDps: 0, procSustainedDps: 0 },
    approximate: true,
    warnings: [{ code: 'ability_points_exceeded', message: 'You have spent more ability points than your level allows.' }],
  };
}
