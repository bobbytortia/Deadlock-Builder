/**
 * Ability batch 2 (Seven, Lady Geist, McGinnis, Sinclair, Vyper, Shiv). Every expected number is computed by hand from the
 * ability's props in data/dataset.json at the stated tier and total spirit power, with A5 tick rounding (ticks =
 * floor(duration / interval)) for ticked DoTs and M42 for the zone row. Target: the helper default (2500 health, no resists).
 */
import { describe, expect, it } from 'vitest';
import { ABILITY_BATCH_2 } from '../../src/curation/abilities/batch2.ts';
import { abilityCastTimes, fightDamage } from '@dbm/engine';
import type { BuildInputDraft } from '@dbm/schema';
import { abilityRow, abilityRows, curatedAbility, datasetWith } from './ability-helpers.ts';

const B = ABILITY_BATCH_2;
const FULL_STAY = { distanceMeters: 0, headshotRate: 0, groundStaySeconds: 30 };

/**
 * M53: casts of ability `key` at `tier` in a 10 s fight (its hero's other abilities locked), counted two ways: the engine's
 * cast times for the row's cooldown and charges, and the fight's damage for the row divided by its per-use damage (valid when
 * every cast completes inside the window, as for an instant or a zone row with a short stay).
 */
function castsIn10s(key: string, profileId: string, tier: 0 | 1 | 2 | 3): { times: number[]; byDamage: number } {
  const a = curatedAbility(B, key);
  const row = abilityRow(B, key, profileId, { tier });
  const abilities: BuildInputDraft['abilities'] = ['locked', 'locked', 'locked', 'locked'];
  abilities[a.slot - 1] = tier;
  const fight = fightDamage(datasetWith(B), { heroKey: a.heroKey, boons: 0, abilities, items: [] }, 10);
  return {
    times: abilityCastTimes(row.cooldownSeconds, 10, row.charges ?? null),
    byDamage: fight.bySource[`${key}.${profileId}`]! / row.perUse!,
  };
}

describe('batch 2 shape', () => {
  it('has exactly the twelve batch-2 keys', () => {
    expect(Object.keys(B).sort()).toEqual(
      [
        'citadel_ability_lightning_ball',
        'ability_power_surge',
        'citadel_ability_storm_cloud',
        'ability_life_drain',
        'ability_blood_shards',
        'citadel_ability_shieldedsentry',
        'citadel_ability_rocket_barrage',
        'ability_magician_magicbolt',
        'ability_viper_debuffdagger',
        'ability_viper_venom',
        'ability_viper_petrifybola',
        'citadel_ability_shiv_dagger',
      ].sort(),
    );
  });

  it('pins each curated profile id and kind (one row each; auto rows replaced)', () => {
    const shape = (k: string) => curatedAbility(B, k).damage.map((d) => `${d.id}:${d.kind}`);
    expect(shape('citadel_ability_lightning_ball')).toEqual(['ball:dot']);
    expect(shape('citadel_ability_storm_cloud')).toEqual(['cloud:dot']);
    expect(shape('ability_life_drain')).toEqual(['drain:dot']);
    expect(shape('ability_blood_shards')).toEqual(['shards:instant']);
    expect(shape('citadel_ability_shieldedsentry')).toEqual(['turret:dot']);
    expect(shape('citadel_ability_rocket_barrage')).toEqual(['rockets:dot']);
    expect(shape('ability_magician_magicbolt')).toEqual(['bolt:instant', 'assistant_bolt:instant']);
    expect(shape('ability_viper_debuffdagger')).toEqual(['dagger:instant']);
    expect(shape('ability_viper_venom')).toEqual(['venom:instant']);
    expect(shape('ability_viper_petrifybola')).toEqual(['explosion:instant']);
    expect(shape('citadel_ability_shiv_dagger')).toEqual(['bleed:dot']);
  });

  it('every curated ability is curated, partial ones approximate with "Not counted" notes', () => {
    // Lightning Ball is complete since charges are counted (M53, Stage 2): exact, no "Not counted".
    const complete = new Set(['citadel_ability_lightning_ball']);
    for (const [k, c] of Object.entries(B)) {
      if (c.modelStatus) continue;
      const a = curatedAbility(B, k);
      expect(a.modelStatus, k).toBe('curated');
      for (const d of a.damage) {
        expect(d.damageType, k).toBe('spirit');
        expect(d.approximate, k).toBe(!complete.has(k));
      }
      if (complete.has(k)) expect(a.modelNotes, k).not.toMatch(/Not counted:/);
      else expect(a.modelNotes, k).toMatch(/Not counted:/);
    }
  });

  it('no note still says charges are not counted (M53: the engine casts every charge)', () => {
    for (const [k, c] of Object.entries(B)) {
      if (k === 'ability_life_drain') continue; // S17: chargesStack false, its own note
      expect(c.modelNotes ?? '', k).not.toMatch(/AE6|R8/);
    }
  });

  it('only Lightning Ball, Mini Turret (gate ruling: stationary summon) and Heavy Barrage are zones', () => {
    const zones = new Set(['citadel_ability_lightning_ball', 'citadel_ability_shieldedsentry', 'citadel_ability_rocket_barrage']);
    for (const [k, c] of Object.entries(B)) {
      for (const d of c.damage) {
        const zone = (d as { zone?: true }).zone === true;
        expect(zone, `${k}.${d.id}`).toBe(zones.has(k));
      }
    }
  });
});

describe('unmodelled (R3)', () => {
  it('Power Surge waits for the timed proc window (AE4), no rows', () => {
    const a = curatedAbility(B, 'ability_power_surge');
    expect(a.modelStatus).toBe('unmodelled');
    expect(a.damage).toEqual([]);
    expect(a.modelNotes).toMatch(/AE4/);
    expect(abilityRows(B, 'ability_power_surge', { tier: 3, spiritPower: 100 })).toEqual([]);
  });
});

describe('Seven', () => {
  const key = 'citadel_ability_lightning_ball';
  it('Lightning Ball T0, SP 100, full stay: 625', () => {
    // DPS 75 + 0.5 x 100 = 125 per second; MaxLifetime 5 s, TickRate 0.1 s -> 50 ticks of 12.5 = 625
    const r = abilityRow(B, key, 'ball', { tier: 0, spiritPower: 100, combat: FULL_STAY });
    expect(r.perSecond).toBeCloseTo(125, 6);
    expect(r.perHit.final).toBeCloseTo(12.5, 6);
    expect(r.perUse).toBeCloseTo(625, 6);
  });
  it('Lightning Ball T0, SP 100, default 1.5 s stay (M42): 200', () => {
    // ticks = min(floor(5 / 0.1), floor(1.5 / 0.1) + 1) = min(50, 16) = 16 -> 16 x 12.5 = 200
    expect(abilityRow(B, key, 'ball', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(200, 6);
  });
  it('Lightning Ball T1: 2 charges 6 s apart (cooldown 26 s): 2 casts in a 10 s fight, at 0 and 6 s (M53)', () => {
    const r = abilityRow(B, key, 'ball', { tier: 1 });
    expect(r.charges).toEqual({ count: 2, gapSeconds: 6 });
    const c = castsIn10s(key, 'ball', 1);
    expect(c.times).toEqual([0, 6]);
    expect(c.byDamage).toBeCloseTo(2, 9);
    // T0: one charge, cast once per cooldown as before
    expect(abilityRow(B, key, 'ball', { tier: 0 }).charges).toEqual({ count: 1, gapSeconds: 6 });
    expect(castsIn10s(key, 'ball', 0).times).toEqual([0]);
  });
  it('Lightning Ball T3, SP 0, full stay: 801', () => {
    // DPS 75 + 58.5 = 133.5; lifetime 5 + 1 (T2) = 6 s -> 60 ticks of 13.35 = 801
    expect(abilityRow(B, key, 'ball', { tier: 3, spiritPower: 0, combat: FULL_STAY }).perUse).toBeCloseTo(801, 6);
  });

  it('Storm Cloud T0, SP 50: 862.5', () => {
    // DPS 95 + 0.6 x 50 = 125; channel 7 s, DamageInterval 0.3 s -> floor(23.33) = 23 ticks of 37.5 = 862.5
    const r = abilityRow(B, 'citadel_ability_storm_cloud', 'cloud', { tier: 0, spiritPower: 50 });
    expect(r.perHit.final).toBeCloseTo(37.5, 6);
    expect(r.perUse).toBeCloseTo(862.5, 6);
  });
  it('Storm Cloud T3, SP 0: 2208', () => {
    // DPS 95 + 65 = 160; channel 7 + 7 (T2) = 14 s -> floor(46.67) = 46 ticks of 48 = 2208
    expect(abilityRow(B, 'citadel_ability_storm_cloud', 'cloud', { tier: 3, spiritPower: 0 }).perUse).toBeCloseTo(2208, 6);
  });
});

describe('Lady Geist', () => {
  it('Life Drain T0, SP 100: 140.625', () => {
    // 24 + 0.3225 x 100 = 56.25 per second; 2.5 s, TickRate 0.1 -> 25 ticks of 5.625 = 140.625
    const r = abilityRow(B, 'ability_life_drain', 'drain', { tier: 0, spiritPower: 100 });
    expect(r.perSecond).toBeCloseTo(56.25, 6);
    expect(r.perUse).toBeCloseTo(140.625, 6);
  });
  it('Life Drain T3, SP 100: 571.25 (T3 adds 0.45 spirit scaling)', () => {
    // 24 + 13 + (0.3225 + 0.45) x 100 = 114.25 per second; 2.5 + 2.5 = 5 s -> 50 ticks of 11.425 = 571.25
    expect(abilityRow(B, 'ability_life_drain', 'drain', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(571.25, 6);
  });
  it('Life Drain T3 charges are not counted on one target (S17, chargesStack false): one cast in a 10 s fight, as at T2', () => {
    // cooldown 34, duration 5 s at T2 and T3: one cast at t = 0, fully inside 10 s. Counted, T3's 3 charges 0.1 s apart would
    // give three overlapping drains.
    expect(curatedAbility(B, 'ability_life_drain').chargesStack).toBe(false);
    expect(curatedAbility(B, 'ability_life_drain').modelNotes).toMatch(/T3 charges are not counted on one target/);
    const ds = datasetWith(B);
    const casts = (tier: 2 | 3): number => {
      const draft = { heroKey: 'hero_ghost', boons: 0, abilities: ['locked', tier, 'locked', 'locked'] as BuildInputDraft['abilities'], items: [] };
      const row = abilityRow(B, 'ability_life_drain', 'drain', { tier });
      expect(row.charges).toBeUndefined();
      return fightDamage(ds, draft, 10).bySource['ability_life_drain.drain']! / row.perUse!;
    };
    expect(casts(2)).toBeCloseTo(1, 9);
    expect(casts(3)).toBeCloseTo(1, 9);
  });

  it('Malice T0, SP 100: 3 shards x 78.8 = 236.4', () => {
    // HealthToDamage 23 + 0.558 x 100 = 78.8 per shard; NumBloodShards 3
    const r = abilityRow(B, 'ability_blood_shards', 'shards', { tier: 0, spiritPower: 100 });
    expect(r.perHit.final).toBeCloseTo(78.8, 6);
    expect(r.hitsPerUse).toBe(3);
    expect(r.perUse).toBeCloseTo(236.4, 6);
  });
  it('Malice T2, SP 0: 7 shards x 48.2 = 337.4', () => {
    // 23 + 25.2 = 48.2 per shard; 3 + 4 = 7 shards
    expect(abilityRow(B, 'ability_blood_shards', 'shards', { tier: 2, spiritPower: 0 }).perUse).toBeCloseTo(337.4, 6);
  });
});

describe('McGinnis', () => {
  // Zone (M42), continuous: each use deals dps x L, L = min(TurretLifetime, groundStaySeconds).
  it('Mini Turret T0, SP 100, default 1.5 s stay: 66 x 1.5 = 99', () => {
    // TurretDPS 24 + 0.42 x 100 = 66; L = min(35, 1.5) = 1.5
    const r = abilityRow(B, 'citadel_ability_shieldedsentry', 'turret', { tier: 0, spiritPower: 100 });
    expect(r.perSecond).toBeCloseTo(66, 6);
    expect(r.perUse).toBeCloseTo(99, 6);
  });
  it('Mini Turret T0, SP 100, full stay setting (30 s, the maximum): 66 x 30 = 1980', () => {
    // L = min(35, 30) = 30: the stay setting tops out at 30 s, below the 35 s lifetime
    expect(abilityRow(B, 'citadel_ability_shieldedsentry', 'turret', { tier: 0, spiritPower: 100, combat: FULL_STAY }).perUse)
      .toBeCloseTo(1980, 6);
  });
  it('Mini Turret DPS is the product TurretDPS x AttackSpeedMult x 0.01 (S13)', () => {
    expect(curatedAbility(B, 'citadel_ability_shieldedsentry').damage[0]).toMatchObject({
      dps: { product: [{ prop: 'TurretDPS' }, { prop: 'AttackSpeedMult' }, { const: 0.01 }] },
      duration: { prop: 'TurretLifetime' },
      zone: true,
    });
  });
  it('Mini Turret T0-T2: AttackSpeedMult 100 leaves the DPS as before (T2, SP 100: 76 per second, 114 per use)', () => {
    // T2: TurretDPS 24 + 10 (T1) + 0.42 x 100 = 76; x 100 x 0.01 = 76; L = 1.5 -> 114
    const r = abilityRow(B, 'citadel_ability_shieldedsentry', 'turret', { tier: 2, spiritPower: 100 });
    expect(r.perSecond).toBeCloseTo(76, 9);
    expect(r.perUse).toBeCloseTo(114, 9);
  });
  it('Mini Turret T3, SP 100: (34 + 42) x 125 x 0.01 = 95 per second; 142.5 per use (1.5 s stay), 2850 at 30 s', () => {
    // TurretDPS 24 + 10 (T1) + 0.42 x 100 = 76; AttackSpeedMult 100 + 25 (T3) = 125 -> 95; lifetime 47 s
    const r = abilityRow(B, 'citadel_ability_shieldedsentry', 'turret', { tier: 3, spiritPower: 100 });
    expect(r.perSecond).toBeCloseTo(95, 9);
    expect(r.perUse).toBeCloseTo(142.5, 9);
    expect(abilityRow(B, 'citadel_ability_shieldedsentry', 'turret', { tier: 3, spiritPower: 100, combat: FULL_STAY }).perUse)
      .toBeCloseTo(2850, 6);
  });
  it('Mini Turret T2: 3 charges 3 s apart (cooldown 18 s): 3 turrets in a 10 s fight, at 0, 3 and 6 s (M53)', () => {
    expect(abilityRow(B, 'citadel_ability_shieldedsentry', 'turret', { tier: 2 }).charges).toEqual({ count: 3, gapSeconds: 3 });
    const c = castsIn10s('citadel_ability_shieldedsentry', 'turret', 2);
    expect(c.times).toEqual([0, 3, 6]);
    expect(c.byDamage).toBeCloseTo(3, 9);
  });

  it('Heavy Barrage: a zone dot of DamagePerRocket x GrenadesPerSecond for AbilityDuration, not a channel (S14)', () => {
    const a = curatedAbility(B, 'citadel_ability_rocket_barrage');
    expect(a.modelStatus).toBe('curated');
    expect(a.damage[0]).toMatchObject({
      dps: { product: [{ prop: 'DamagePerRocket' }, { prop: 'GrenadesPerSecond' }] },
      duration: { prop: 'AbilityDuration' },
      tickInterval: null,
      zone: true,
      approximate: true,
      assumptions: ['A138', 'A162'],
    });
    expect((a.damage[0] as { channel?: unknown }).channel).toBeUndefined();
    expect(a.modelNotes).toMatch(/Not counted: the slower fire at the start/);
  });
  it('Heavy Barrage T0, SP 100: (21 + 20) x 6 = 246 per second; 369 per use at the 1.5 s stay, 1968 over 8 s', () => {
    const r = abilityRow(B, 'citadel_ability_rocket_barrage', 'rockets', { tier: 0, spiritPower: 100 });
    expect(r.perSecond).toBeCloseTo(246, 9);
    expect(r.perUse).toBeCloseTo(369, 9);
    expect(abilityRow(B, 'citadel_ability_rocket_barrage', 'rockets', { tier: 0, spiritPower: 100, combat: FULL_STAY }).perUse)
      .toBeCloseTo(1968, 6);
  });
  it('Heavy Barrage T3, SP 100: (21 + 15 + 0.36 x 100) x 6 = 432 per second; 648 per use (1.5 s), 6048 over 14 s', () => {
    // DamagePerRocket 21 + 15 (T3) + (0.2 + 0.16) x 100 = 72; x 6 = 432; AbilityDuration 8 + 6 (T2) = 14 s
    const r = abilityRow(B, 'citadel_ability_rocket_barrage', 'rockets', { tier: 3, spiritPower: 100 });
    expect(r.perSecond).toBeCloseTo(432, 9);
    expect(r.perUse).toBeCloseTo(648, 9);
    expect(abilityRow(B, 'citadel_ability_rocket_barrage', 'rockets', { tier: 3, spiritPower: 100, combat: FULL_STAY }).perUse)
      .toBeCloseTo(6048, 6);
  });
});

describe('Sinclair', () => {
  it('Vexing Bolt T0, SP 100: MinDamage 60 + 0.93 x 100 = 153', () => {
    expect(abilityRow(B, 'ability_magician_magicbolt', 'bolt', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(153, 6);
  });
  it('Vexing Bolt T3 leaves the main bolt as it was (it raises MaxDamage)', () => {
    expect(abilityRow(B, 'ability_magician_magicbolt', 'bolt', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(153, 6);
  });
  const ASSIST = 'ability.ability_magician_magicbolt.assistant_out';
  it('Vexing Bolt assistant copy: MinDamage x CloneDamagePercentage x 0.01 behind "Spectral Assistant out", default off (S15)', () => {
    const a = curatedAbility(B, 'ability_magician_magicbolt');
    expect(a.damage[1]).toMatchObject({
      amount: { product: [{ prop: 'MinDamage' }, { prop: 'CloneDamagePercentage' }, { const: 0.01 }] },
      hits: { const: 1 },
      condition: ASSIST,
      assumptions: ['A144', 'A166'],
    });
    expect(a.conditions).toEqual([{ kind: 'toggle', id: ASSIST, label: 'Spectral Assistant out', default: false }]);
    // default off: only the main bolt
    expect(abilityRows(B, 'ability_magician_magicbolt', { tier: 3, spiritPower: 100 }).map((r) => r.id))
      .toEqual(['ability_magician_magicbolt.bolt']);
  });
  it('Vexing Bolt assistant copy, SP 100: T0 153 x 50% = 76.5; T3 153 x 100% = 153', () => {
    const on = { [ASSIST]: true };
    expect(abilityRow(B, 'ability_magician_magicbolt', 'assistant_bolt', { tier: 0, spiritPower: 100, conditions: on }).perUse)
      .toBeCloseTo(76.5, 9);
    expect(abilityRow(B, 'ability_magician_magicbolt', 'assistant_bolt', { tier: 3, spiritPower: 100, conditions: on }).perUse)
      .toBeCloseTo(153, 9);
  });
});

describe('Vyper', () => {
  it('Screwjab Dagger, SP 100: 50 + 0.8 x 100 = 130', () => {
    expect(abilityRow(B, 'ability_viper_debuffdagger', 'dagger', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(130, 6);
  });
  it('Screwjab Dagger T3: 3 charges 2 s apart (cooldown 10 s): 3 daggers in a 10 s fight, at 0, 2 and 4 s (M53)', () => {
    // AbilityCharges 2 + 1 (T1) = 3; gap 4 - 2 (T3) = 2 s; the first recharge ends at 10 s, outside the window
    const d = curatedAbility(B, 'ability_viper_debuffdagger');
    expect(d.modelNotes).toMatch(/S12/);
    expect(d.modelNotes).toMatch(/CooldownRefundPercent/);
    expect(abilityRow(B, 'ability_viper_debuffdagger', 'dagger', { tier: 3 }).charges).toEqual({ count: 3, gapSeconds: 2 });
    const c = castsIn10s('ability_viper_debuffdagger', 'dagger', 3);
    expect(c.times).toEqual([0, 2, 4]);
    expect(c.byDamage).toBeCloseTo(3, 9);
  });
  it('Lethal Venom, SP 100 (S19, A163): 85.1 at full health, 419 at or below 30%, 252.05 at 65% (straight line)', () => {
    // VenomMinDamage 20 + 0.651 x 100 = 85.1; VenomMaxDamage 140 + 2.79 x 100 = 419; 65% is halfway from 100% to 30%:
    // 85.1 + (419 - 85.1) x 35 / 70 = 252.05
    const at = (pct: number, tier: 0 | 1 = 0) =>
      abilityRow(B, 'ability_viper_venom', 'venom', { tier, spiritPower: 100, target: { maxHealth: 2500, currentHealthPct: pct } }).perUse;
    expect(abilityRow(B, 'ability_viper_venom', 'venom', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(85.1, 6);
    expect(at(65)).toBeCloseTo(252.05, 6);
    expect(at(30)).toBeCloseTo(419, 6);
    expect(at(10)).toBeCloseTo(419, 6);
    expect(at(30, 1)).toBeCloseTo(450.5, 6); // T1 +31.5 max damage
    const v = curatedAbility(B, 'ability_viper_venom');
    expect(v.damage[0]).toMatchObject({
      healthScaling: {
        maxAmount: { prop: 'VenomMaxDamage' },
        fromPct: { prop: 'VenomMinDamageHealthPercentage' },
        toPct: { prop: 'VenomMaxDamageHealthPercentage' },
      },
      assumptions: ['A163'],
    });
  });
  it('Petrifying Bola, SP 100: Damage 50 + 0.744 x 100 = 124.4 (PetrifyDamage not counted)', () => {
    const rows = abilityRows(B, 'ability_viper_petrifybola', { tier: 3, spiritPower: 100 });
    expect(rows.map((r) => r.id)).toEqual(['ability_viper_petrifybola.explosion']);
    expect(rows[0]?.perUse).toBeCloseTo(124.4, 6);
  });
});

describe('Shiv', () => {
  it('Serrated Knives T0, SP 100: 23 per second for 5 s = 115; ImpactDamage row gone', () => {
    // BleedDPSPerStack 10 + 0.13 x 100 = 23; BleedDuration 5 s, BleedTickRate 1 s -> 5 ticks of 23
    const rows = abilityRows(B, 'citadel_ability_shiv_dagger', { tier: 0, spiritPower: 100 });
    expect(rows.map((r) => r.id)).toEqual(['citadel_ability_shiv_dagger.bleed']);
    expect(rows[0]?.perUse).toBeCloseTo(115, 6);
  });
  it('Serrated Knives T3, SP 100: 42 per second for 7 s = 294', () => {
    // 10 + 12 + (0.13 + 0.07) x 100 = 42; 5 + 2 (T1) = 7 s -> 7 ticks of 42
    expect(abilityRow(B, 'citadel_ability_shiv_dagger', 'bleed', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(294, 6);
  });
  it('Serrated Knives T2: 4 charges 2 s apart (cooldown 16 s): 4 knives in a 10 s fight, at 0, 2, 4 and 6 s (M53)', () => {
    // AbilityCharges 2 + 2 (T2) = 4; the bleeds of the knives at 4 and 6 s run past 10 s, so only the cast times are compared
    expect(abilityRow(B, 'citadel_ability_shiv_dagger', 'bleed', { tier: 2 }).charges).toEqual({ count: 4, gapSeconds: 2 });
    expect(castsIn10s('citadel_ability_shiv_dagger', 'bleed', 2).times).toEqual([0, 2, 4, 6]);
    expect(curatedAbility(B, 'citadel_ability_shiv_dagger').modelNotes).toMatch(/refreshes the duration.*S12/);
  });
});
