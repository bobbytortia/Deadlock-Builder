/**
 * Ability pass, Task 11: the assumption ids on the curated ability rows (A136+, docs/assumptions.md).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ABILITY_CURATIONS } from '../../src/curation/abilities/index.ts';

const DOC = readFileSync(new URL('../../../../docs/assumptions.md', import.meta.url), 'utf8');
const DOC_IDS = new Set([...DOC.matchAll(/^\|\s*(A\d+)\s*\|/gm)].map((m) => m[1]!));

const idsOf = (key: string, profile: string): string[] => {
  const row = ABILITY_CURATIONS[key]?.damage.find((d) => d.id === profile);
  if (!row) throw new Error(`${key}.${profile} missing`);
  return row.assumptions;
};

describe('ability curation assumption ids', () => {
  it('every id cited on a curated ability row is a row of docs/assumptions.md', () => {
    const used = new Set(Object.values(ABILITY_CURATIONS).flatMap((c) => c.damage.flatMap((d) => d.assumptions)));
    expect(used.size).toBeGreaterThan(10);
    for (const id of used) expect(DOC_IDS.has(id), id).toBe(true);
  });

  it('the shared assumptions AP2-AP5 are A137-A140', () => {
    expect(idsOf('ability_doorman_luggage_cart', 'wall_impact')).toEqual(['A137']);
    expect(idsOf('ability_blood_shards', 'shards')).toEqual(['A138']);
    expect(idsOf('citadel_ability_power_slash', 'slash')).toEqual(['A139', 'A157']);
    expect(idsOf('citadel_ability_storm_cloud', 'cloud')).toEqual(['A5', 'A139', 'A140', 'A157']);
  });

  it('batch-specific assumptions are pinned to their rows', () => {
    expect(idsOf('ability_doorman_luggage_cart', 'cart')).toEqual(['A142']);
    expect(idsOf('citadel_ability_shieldedsentry', 'turret')).toEqual(['A143', 'A161', 'A166']);
    expect(idsOf('ability_magician_magicbolt', 'bolt')).toEqual(['A144', 'A166']);
    expect(idsOf('ability_viper_venom', 'venom')).toEqual(['A163']);
    expect(idsOf('citadel_ability_lash_down_strike', 'stomp')).toEqual(['A144']);
    expect(idsOf('ability_baba_bubbling_brew', 'burst')).toEqual(['A145', 'A166']);
    expect(idsOf('ability_baba_bench_run', 'ground_pound')).toEqual(['A146']);
    expect(idsOf('ability_familiar_ability01', 'wake')).toEqual(['A147', 'A157']);
    expect(idsOf('ability_necro_gravestone', 'ghoul_explosion')).toEqual(['A148', 'A157']);
    expect(idsOf('ability_nurse_leech_therapy', 'leech')).toEqual(['A149']);
    expect(idsOf('ability_unicorn_radiantblast', 'hit')).toEqual(['A150']);
    expect(idsOf('citadel_ability_bebop_laser_beam', 'beam')).toEqual(['A139', 'A140', 'A151', 'A157']);
    expect(idsOf('ability_deadpack_chargeblast', 'missile')).toEqual(['A152']);
    expect(idsOf('ability_deadpack_chargeblast', 'marked')).toEqual(['A137', 'A152']);
    expect(idsOf('ability_deadpack_rocketeer', 'explosion')).toEqual(['A153']);
    expect(idsOf('ability_deadpack_flamethrower', 'backblast')).toEqual(['A153']);
    expect(idsOf('citadel_ability_chrono_pulse_grenade', 'pulses')).toEqual(['A154']);
    expect(idsOf('ability_baba_hexing_brew', 'burn')).toEqual(['A155', 'A157']);
    expect(idsOf('citadel_ability_hornet_sting', 'bleed')).toEqual(['A28', 'A156']);
  });

  it('Stage 2 assumptions (A161-A167, Task 8) are pinned to their rows', () => {
    expect(idsOf('citadel_ability_rocket_barrage', 'rockets')).toEqual(['A138', 'A162']);
    expect(idsOf('ability_artist_homingbrush', 'splash')).toEqual(['A138', 'A164', 'A166']);
    expect(idsOf('ability_vampirebat_steallife', 'missing_health')).toEqual(['A165']);
    expect(idsOf('ability_priest_weaponswap', 'stakes')).toEqual(['A138', 'A157', 'A158', 'A167']);
    expect(idsOf('ability_viper_debuffdagger', 'dagger')).toEqual(['A166']);
    expect(idsOf('ability_life_drain', 'drain')).not.toContain('A166'); // S17: charges do not stack
  });

  it('no curated row cites a proposed AP or batch id', () => {
    const notes = Object.values(ABILITY_CURATIONS).map((c) => c.modelNotes ?? '').join('\n');
    expect(notes).not.toMatch(/\bAP[1-6]\b|\bB[0-9]-[0-9A-Z]\b/);
  });
});
