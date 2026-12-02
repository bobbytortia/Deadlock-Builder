/**
 * M49 (A157): the curated rows marked as channels (the hero cannot shoot while they run), their lock source, and the
 * abilities checked and left unmarked (docs/ability-effects.md, "Channels (weapon locked)").
 */
import { describe, expect, it } from 'vitest';
import { fightDamage } from '@dbm/engine';
import type { BuildInputDraft, DamageProfile, Dataset } from '@dbm/schema';
import { ABILITY_CURATIONS } from '../../src/curation/abilities/index.ts';
import { datasetWith } from './ability-helpers.ts';

/** ability key → [row id, lock: 'own' (the dot's duration) or the prop read for the lock]. */
const MARKED: Record<string, [string, string]> = {
  citadel_ability_self_vacuum: ['channel', 'own'],
  ability_ult_combo: ['channel', 'own'],
  citadel_ability_storm_cloud: ['cloud', 'own'],
  citadel_ability_bebop_laser_beam: ['beam', 'own'],
  ability_artist_tether: ['sketch', 'own'],
  ability_baba_ultimate_2: ['pigeons', 'AbilityChannelTime'],
  ability_baba_hexing_brew: ['burn', 'AbilityChannelTime'],
  ability_familiar_ability01: ['wake', 'AbilityChannelTime'],
  ability_doorman_hotel: ['damage', 'AbilityChannelTime'],
  ability_necro_gravestone: ['ghoul_explosion', 'AbilityChannelTime'],
  ability_punkgoat_ult: ['shockwave', 'AbilityChannelTime'],
  citadel_ability_power_slash: ['slash', 'AbilityCastDelay'],
  ability_fencer_ultimate: ['impact', 'AbilityCastDelay'],
  ability_warden_riot_protocol: ['pulses', 'AbilityCastDelay'],
  ability_guided_arrow: ['damage', 'AbilityCastDelay'],
  citadel_ability_chrono_swap: ['swap', 'MinSwapTime'],
  // S20: a page literal (Venator rev 246620: ~1 s swap each way, ~0.8 s reload between the 3 stakes)
  ability_priest_weaponswap: ['stakes', 'const 3.6'],
};
/** Checked and not marked (reasons in docs/ability-effects.md). Life Drain: the card says you can shoot during the drain. */
const NOT_MARKED = [
  'ability_life_drain', 'ability_burrow', 'citadel_ability_hornet_snipe', 'ability_deadpack_rocketeer', 'citadel_ability_tengu_airlift',
  'ability_frank_revive', 'ability_deadpack_ultimate', 'citadel_ability_bull_charge', 'ability_baba_bench_run',
  'citadel_ability_shiv_dagger', 'ability_deadpack_flamethrower',
];

const channelOf = (p: DamageProfile): unknown => ('channel' in p ? p.channel : undefined);

describe('channel marks (M49)', () => {
  it('exactly the listed rows carry `channel`, each with A157', () => {
    const found: Record<string, [string, string]> = {};
    for (const [key, cur] of Object.entries(ABILITY_CURATIONS)) {
      for (const p of cur.damage) {
        const c = channelOf(p);
        if (c === undefined) continue;
        const dur = c === true ? null : (c as { duration: { prop?: string; const?: number } }).duration;
        found[key] = [p.id, dur === null ? 'own' : (dur.prop ?? (dur.const !== undefined ? `const ${dur.const}` : '?'))];
        expect(p.assumptions, key).toContain('A157');
      }
    }
    expect(found).toEqual(MARKED);
  });
  it('`channel: true` sits only on dots that run over AbilityChannelTime', () => {
    for (const [key, [id, lock]] of Object.entries(MARKED)) {
      if (lock !== 'own') continue;
      const p = ABILITY_CURATIONS[key]!.damage.find((d) => d.id === id)!;
      expect(p).toMatchObject({ kind: 'dot', duration: { prop: 'AbilityChannelTime' } });
    }
  });
  it('the checked-and-unmarked abilities have no channel row', () => {
    for (const key of NOT_MARKED) {
      expect(ABILITY_CURATIONS[key], key).toBeDefined();
      for (const p of ABILITY_CURATIONS[key]!.damage) expect(channelOf(p), key).toBeUndefined();
    }
  });
  it('each marked ability, unlocked at T3, never raises its hero\'s weapon damage in a 10 s fight, and a lock of 1 s or more lowers it', () => {
    const ds: Dataset = datasetWith(ABILITY_CURATIONS);
    const stripped = structuredClone(ds);
    for (const a of stripped.abilities) for (const p of a.damage as DamageProfile[]) delete (p as { channel?: unknown }).channel;
    for (const key of Object.keys(MARKED)) {
      const a = ds.abilities.find((x) => x.key === key)!;
      const hero = ds.heroes.find((h) => h.key === a.heroKey)!;
      const abilities = hero.abilityKeys.map((k) => (k === key ? 3 : 'locked')) as BuildInputDraft['abilities'];
      const input: BuildInputDraft = { heroKey: hero.key, boons: 0, abilities, items: [] };
      // Spirit: the channel is always cast (M49), so the lock shows
      const on = fightDamage(ds, input, 10, 'spirit');
      const off = fightDamage(stripped, input, 10, 'spirit');
      // a short lock (under 1 s) can fall where the timeline would be reloading anyway at the window's end: not lower then
      if (['ability_punkgoat_ult', 'ability_necro_gravestone', 'citadel_ability_chrono_swap'].includes(key)) {
        expect(on.bySource.weapon!, key).toBeLessThanOrEqual(off.bySource.weapon!);
      } else expect(on.bySource.weapon!, key).toBeLessThan(off.bySource.weapon!);
      expect(on.abilities, key).toBe(off.abilities); // the ability's own damage is unchanged
    }
  });
});
