/**
 * Item curation batch 6: context/headshot bonuses, ramping stacks, toggle buffs.
 *
 * Every expected number is derived by hand from the frozen 2026-11-30 snapshot values; the derivation sits in the
 * comment above each assertion, with the page revid the effect was read at.
 *
 * Shared arithmetic (docs/mechanics.md):
 *  - Investment (M11): an owned item adds its listed cost to its slot; weapon thresholds 800 -> 9, 1600 -> 12,
 *    3200 -> 18, 6400 -> 54 (% weapon damage). Vitality / spirit investment never touches weapon damage %.
 *    So "weapon_damage_pct" below is: investment (by the item's cost, if the item is a weapon item) + innate + effect.
 *  - Spirit investment for a spirit-slot item: 6400 -> 45 flat SP.
 *  - hero_haze: bullet 5.26, 9.5238 rps, clip 25, reload 2.35, falloff 19.99 m (x1.0) to 46 m (x0.1), linear (M6).
 *  - All tests use 'locked' abilities so only weapon/item sources are present.
 */
import { describe, expect, it } from 'vitest';
import { computeBuild } from '@dbm/engine';
import type { BuildInputDraft, Dataset } from '@dbm/schema';
import { loadSnapshot1130, withCuration } from './helpers.ts';
import { items as batch6 } from '../../src/curation/items/batch6.ts';

const snap = loadSnapshot1130();
const cache = new Map<string, Dataset>();
const dsFor = (key: string): Dataset => {
  let d = cache.get(key);
  if (!d) {
    d = withCuration(snap, [key]);
    cache.set(key, d);
  }
  return d;
};

type Over = Omit<Partial<BuildInputDraft>, 'items' | 'heroKey'> & { hero?: string };
function run(short: string, o: Over = {}) {
  const key = `upgrade_${short}`;
  const { hero, ...rest } = o;
  return computeBuild(dsFor(key), {
    heroKey: hero ?? 'hero_haze',
    boons: 0,
    abilities: ['locked', 'locked', 'locked', 'locked'],
    items: [key],
    ...rest,
  });
}
const wd = (r: ReturnType<typeof run>) => r.stats.weapon_damage_pct.value;
const near = (a: number, b: number, rel = 1e-6) => Math.abs(a - b) <= Math.abs(b) * rel + 1e-9;
const toggle = (short: string, name: string, v: boolean | number) => ({ [`item.upgrade_${short}.${name}`]: v });

describe('batch 6: registry', () => {
  it('registers exactly the 34 batch-6 items', () => {
    expect(Object.keys(batch6).length).toBe(34);
  });

  it('every curated effect cites a page and lists assumptions only with the approximate flag', () => {
    for (const [key, cur] of Object.entries(batch6)) {
      expect(cur.source.revid, key).toBeGreaterThan(0);
      expect(cur.source.url, key).toMatch(/^https:\/\/deadlock\.wiki\//);
      for (const e of [...cur.modifiers, ...cur.damage]) {
        expect(e.citation, `${key}.${e.id}`).not.toBeNull();
        if (e.assumptions.length > 0) expect(e.approximate, `${key}.${e.id}`).toBe(true);
      }
      for (const c of cur.conditions) expect(c.id.startsWith(`item.${key}.`) || c.id.startsWith('global.'), `${key} ${c.id}`).toBe(true);
    }
  });

  it('full-stack defaults equal the data cap, so a patch that changes MaxStacks fails here', () => {
    const check = (short: string, id: string) => {
      const item = snap.items.find((i) => i.key === `upgrade_${short}`)!;
      const def = batch6[`upgrade_${short}`]!.conditions.find((c) => c.id === `item.upgrade_${short}.${id}`)!;
      if (def.kind !== 'stacks') throw new Error('not a stacks condition');
      const max = 'prop' in def.max ? item.props[def.max.prop]!.value.base : 'const' in def.max ? def.max.const : NaN;
      expect(def.default).toBe(max);
    };
    check('spellslinger_headshots', 'headshot_stacks'); // MaxStacks 4 (rev 204549)
    check('enchanted_holsters', 'spell_stacks'); // MaxStacks 6 (rev 246606)
    check('intensifying_clip', 'ramp'); // const 1 (a single full-ramp stack)
  });

  it('Spellslinger reload pins to the data prop with negate (no constant)', () => {
    const m = batch6.upgrade_enchanted_holsters!.modifiers.find((x) => x.stat === 'reload_time_pct')!;
    expect(m.value).toEqual({ prop: 'ReloadSpeedMultipler', negate: true });
    expect(m.assumptions).not.toContain('A63');
    // the data value is -10 per stack; the stat is positive for a shorter reload: 6 stacks x 10 = 60 (see the Spellslinger case below)
    const item = snap.items.find((i) => i.key === 'upgrade_enchanted_holsters')!;
    expect(item.props.ReloadSpeedMultipler!.value.base).toBe(-10);
  });
});

describe('batch 6: context conditions', () => {
  // REQUIRED. Weapon items are 'weapon' slot, so investment adds to weapon damage %.
  it('boundary distance and 0%/100% target health', () => {
    // Close Quarters (rev 204425, "within Range"): +20% at <= 15 m. Item cost 800 -> investment 9. Inclusive: on at 15.
    expect(wd(run('close_range', { combat: { distanceMeters: 0, headshotRate: 0 } }))).toBe(9 + 20);
    expect(wd(run('close_range', { combat: { distanceMeters: 15, headshotRate: 0 } }))).toBe(9 + 20);
    expect(wd(run('close_range', { combat: { distanceMeters: 15.01, headshotRate: 0 } }))).toBe(9);

    // Point Blank (rev 204517): +50% within 15 m. Cost 3200 -> investment 18.
    expect(wd(run('close_quarter_combat', { combat: { distanceMeters: 15, headshotRate: 0 } }))).toBe(18 + 50);
    expect(wd(run('close_quarter_combat', { combat: { distanceMeters: 15.01, headshotRate: 0 } }))).toBe(18);

    // Long Range (rev 204490, "beyond Range"): +40% strictly beyond 15 m. Cost 1600 -> investment 12.
    // Off at the default distance 0 and exactly at 15 m; on just past it.
    expect(wd(run('long_range'))).toBe(12);
    expect(wd(run('long_range', { combat: { distanceMeters: 15, headshotRate: 0 } }))).toBe(12);
    expect(wd(run('long_range', { combat: { distanceMeters: 15.01, headshotRate: 0 } }))).toBe(12 + 40);

    // Sharpshooter (rev 204537): innate +10%, +60% strictly beyond 15 m. Cost 3200 -> 18.
    expect(wd(run('sharpshooter'))).toBe(18 + 10);
    expect(wd(run('sharpshooter', { combat: { distanceMeters: 15, headshotRate: 0 } }))).toBe(18 + 10);
    expect(wd(run('sharpshooter', { combat: { distanceMeters: 15.01, headshotRate: 0 } }))).toBe(18 + 10 + 60);

    // Opening Rounds (rev 204512): innate +8%, +25% against targets strictly above 50% health. Cost 1600 -> 12.
    const hp = (pct: number) => ({ target: { maxHealth: 2500, currentHealthPct: pct, bulletResistPct: 0, spiritResistPct: 0, meleeResistPct: 0, critReductionPct: 0 } });
    expect(wd(run('pristine_emblem', hp(100)))).toBe(12 + 8 + 25); // default input is 100%: on
    expect(wd(run('pristine_emblem', hp(0)))).toBe(12 + 8); // 0%: off
    expect(wd(run('pristine_emblem', hp(50)))).toBe(12 + 8); // exactly the threshold, "above" is strict: off
    expect(wd(run('pristine_emblem', hp(50.5)))).toBe(12 + 8 + 25);

    // Hollow Point (rev 204474) is about YOUR health: global.self_health_high (default on). +35%, cost 3200 -> 18.
    expect(wd(run('hollow_point_rounds'))).toBe(18 + 35);
    expect(wd(run('hollow_point_rounds', { conditions: { 'global.self_health_high': false } }))).toBe(18);
  });

  it('a context condition ignores user input for its id', () => {
    const r = run('long_range', { conditions: toggle('long_range', 'beyond_range', true) });
    expect(wd(r)).toBe(12); // distance 0 still decides
  });
});

describe('batch 6: headshot bonuses (hero_haze, headshot rate 1)', () => {
  it('Headshot Booster: 45 flat headshot bullet damage, 9 s cooldown, no crit (rev 204468, A60)', () => {
    // perHit.final at 0 m: 45 (flat, no falloff, no crit, no resist). Rate = min(hps x 1 x 100%, 1/9) = 1/9 -> 5.0/s.
    const r = run('headshot_booster', { combat: { distanceMeters: 0, headshotRate: 1 } });
    const s = r.sources.find((x) => x.id === 'upgrade_headshot_booster.headshot_bonus')!;
    expect(s.perHit.final).toBe(45);
    expect(near(s.perSecond!, 45 / 9)).toBe(true);
    // The page says the bonus follows damage falloff: midway between 19.99 m and 46 m the scale is 1 - 0.9 x 0.5 = 0.55.
    const far = run('headshot_booster', { combat: { distanceMeters: 19.99 + 26.01 / 2, headshotRate: 1 } });
    expect(near(far.sources.find((x) => x.id === 'upgrade_headshot_booster.headshot_bonus')!.perHit.final, 45 * 0.55)).toBe(true);
  });

  it('Headhunter: 75 + 4 per boon, 8 s cooldown (rev 204472)', () => {
    // 10 boons: 75 + 4 x 10 = 115 (A15 boon scaling); 115 / 8 = 14.375 per second at headshot rate 1.
    const r = run('headhunter', { boons: 10, combat: { distanceMeters: 0, headshotRate: 1 } });
    const s = r.sources.find((x) => x.id === 'upgrade_headhunter.headshot_bonus')!;
    expect(s.perHit.final).toBe(115);
    expect(near(s.perSecond!, 115 / 8)).toBe(true);
    // innate BaseAttackDamagePercent 5 stays (cost 3200 -> investment 18)
    expect(wd(r)).toBe(18 + 5);
  });

  it('Spirit Rend: base -8% then stacks of -7% multiply (rev 204549)', () => {
    // headshot rate 0.5: stacks (default 4 = MaxStacks) active: 100 x (1 - (1 - 0.08) x (1 - 0.07 x 4)) = 33.76
    const on = run('spellslinger_headshots', { combat: { distanceMeters: 0, headshotRate: 0.5 } });
    expect(near(on.stats.spirit_resist_shred.value, 33.76)).toBe(true);
    // headshot rate 0: the stack modifier requires headshots, only the base 8% remains
    expect(near(run('spellslinger_headshots').stats.spirit_resist_shred.value, 8)).toBe(true);
    // 0 stacks with headshots: base only
    const none = run('spellslinger_headshots', { combat: { distanceMeters: 0, headshotRate: 0.5 }, conditions: toggle('spellslinger_headshots', 'headshot_stacks', 0) });
    expect(near(none.stats.spirit_resist_shred.value, 8)).toBe(true);
  });
});

describe('batch 6: stacks', () => {
  it('Intensifying Magazine: +45% at full ramp by default (rev 245040)', () => {
    // cost 1600 -> 12; +45 x 1 stack. 0 stacks: 12.
    expect(wd(run('intensifying_clip'))).toBe(12 + 45);
    expect(wd(run('intensifying_clip', { conditions: toggle('intensifying_clip', 'ramp', 0) }))).toBe(12);
    const item = dsFor('upgrade_intensifying_clip').items.find((i) => i.key === 'upgrade_intensifying_clip')!;
    const c = item.conditions[0]!;
    expect(c.kind === 'stacks' && c.ramp?.secondsToMax).toEqual({ prop: 'ShootDurationForMax' });
    expect(c.label).toMatch(/assumes full stacks/);
  });

  it('Split Shot: 0 stacks by default (needs 2+ heroes hit), 8% per stack up to 5 (rev 204556)', () => {
    expect(wd(run('split_shot'))).toBe(12); // cost 1600 -> 12 only
    expect(wd(run('split_shot', { conditions: toggle('split_shot', 'heroes_hit', 5) }))).toBe(12 + 8 * 5);
    expect(dsFor('upgrade_split_shot').items.find((i) => i.key === 'upgrade_split_shot')!.conditions[0]!.label).toMatch(/2\+ heroes/);
  });

  it('Ballistic Enchantment: cap 3 from the page, default 1 stack of 20% (rev 244360)', () => {
    // cost 3200 -> 18. Default 1 stack: 18 + 20 = 38. Full 3: 18 + 60 = 78.
    expect(wd(run('bulletshredimbue'))).toBe(18 + 20);
    expect(wd(run('bulletshredimbue', { conditions: toggle('bulletshredimbue', 'hero_stacks', 3) }))).toBe(18 + 60);
    const c = dsFor('upgrade_bulletshredimbue').items.find((i) => i.key === 'upgrade_bulletshredimbue')!.conditions[0]!;
    expect(c.kind === 'stacks' && c.max).toEqual({ const: 3 });
    expect(c.kind === 'stacks' && c.default).toBe(1);
  });

  it('Berserker: damage-taken stacks default 0, 7% each up to 10 (rev 245437)', () => {
    // cost 3200 -> 18. 0 stacks: 18. 10 stacks: 18 + 70.
    expect(wd(run('berserker'))).toBe(18);
    expect(wd(run('berserker', { conditions: toggle('berserker', 'damage_stacks', 10) }))).toBe(18 + 70);
  });

  it('Spellslinger: 6 stacks of +11% fire rate and 10% reload each (rev 246606)', () => {
    // fire rate 11 x 6 = 66; reload_time_pct +10 x 6 = 60 (the data value is -10 per stack, the stat is positive = shorter).
    const r = run('enchanted_holsters');
    expect(r.stats.fire_rate_pct.value).toBe(66);
    expect(r.stats.reload_time_pct.value).toBe(60);
    // Sustained DPS reload cycle: 25 / (9.5238 x 1.66) + 2.35 x 0.4
    const rps = 9.5238 * 1.66;
    const perBullet = 5.26 * (1 + 54 / 100); // cost 6400 -> investment 54
    const expected = (25 * perBullet) / (25 / rps + 2.35 * 0.4);
    expect(near(r.summary.weaponSustainedDps, expected, 1e-6)).toBe(true);
    const zero = run('enchanted_holsters', { conditions: toggle('enchanted_holsters', 'spell_stacks', 0) });
    expect(zero.stats.fire_rate_pct.value).toBe(0);
    expect(zero.stats.reload_time_pct.value).toBe(0);
  });

  it('Glass Cannon: kill stacks default 0, 7% fire rate each up to 8 (rev 204464)', () => {
    // innate +85% weapon damage, cost 6400 -> 54
    expect(wd(run('glass_cannon'))).toBe(54 + 85);
    expect(run('glass_cannon').stats.fire_rate_pct.value).toBe(0);
    expect(run('glass_cannon', { conditions: toggle('glass_cannon', 'kill_stacks', 8) }).stats.fire_rate_pct.value).toBe(56);
  });
});

describe('batch 6: weapon toggle buffs (hero_haze)', () => {
  it('Active Reload: +25% fire rate while active (rev 204409)', () => {
    expect(run('active_reload').stats.fire_rate_pct.value).toBe(25);
    expect(run('active_reload', { conditions: toggle('active_reload', 'buff', false) }).stats.fire_rate_pct.value).toBe(0);
  });

  it('Kinetic Dash: +25% fire rate and +6 rounds (rev 204484, A61)', () => {
    const r = run('kinetic_sash');
    expect(r.stats.fire_rate_pct.value).toBe(25);
    expect(r.stats.clipSize.value).toBe(25 + 6);
    expect(run('kinetic_sash', { conditions: toggle('kinetic_sash', 'buff', false) }).stats.clipSize.value).toBe(25);
  });

  it('Kinetic Dash: a dash before each magazine, so the +25% fire rate and the +6 rounds are in every sustained cycle (A61)', () => {
    const r = run('kinetic_sash');
    const w = r.sources.find((x) => x.id === 'weapon')!;
    // cost 1600 -> +12% weapon damage: 5.26 x 1.12 = 5.8912; fire rate 9.5238 x 1.25 = 11.90475; clip 25 + 6 = 31
    const bullet = 5.26 * 1.12;
    const rps = 9.5238 * 1.25;
    expect(near(w.perUse!, 31 * bullet)).toBe(true);
    // sustained = 31 x 5.8912 / (31 / 11.90475 + 2.35)
    expect(near(w.sustainedPerSecond!, (31 * bullet) / (31 / rps + 2.35))).toBe(true);
    expect(w.perSecond!).toBeCloseTo(bullet * rps, 6);
    const m = batch6.upgrade_kinetic_sash!.modifiers.find((x) => x.stat === 'clip_size_flat')!;
    expect(m.magazineLimited).toBeUndefined();
  });

  it('Blood Tribute: +35% fire rate while toggled on (rev 204419)', () => {
    expect(run('blood_tribute').stats.fire_rate_pct.value).toBe(35);
  });

  it('Cultist Sacrifice: 10% + 0.8% per boon weapon damage, +1 charge (rev 218993, A64)', () => {
    // 10 boons: 10 + 0.8 x 10 = 18; cost 3200 -> 18; total 36
    const r = run('non_player_bonus_sacrifice', { boons: 10 });
    expect(near(wd(r), 18 + 18)).toBe(true);
    expect(r.stats.ability_charges.value).toBe(1);
    expect(near(wd(run('non_player_bonus_sacrifice', { boons: 10, conditions: toggle('non_player_bonus_sacrifice', 'buff', false) })), 18)).toBe(true);
  });

  it('Heroic Aura: +26% fire rate (rev 205023)', () => {
    expect(run('dps_aura').stats.fire_rate_pct.value).toBe(26);
  });

  it('Hollow Point: +10% bullet shred while your health is high (rev 204474)', () => {
    expect(near(run('hollow_point_rounds').stats.bullet_resist_shred.value, 10)).toBe(true); // |-10|
    expect(run('hollow_point_rounds', { conditions: { 'global.self_health_high': false } }).stats.bullet_resist_shred.value).toBe(0);
    // damage check: 5.26 x (1 + 0.53) at 0 m against 0 resist, shred 10% -> x1.1
    const r = run('hollow_point_rounds');
    expect(near(r.sources[0]!.perHit.final, 5.26 * 1.53 * 1.1)).toBe(true);
  });

  it('Shadow Weave: +50% weapon damage and +25 spirit power at full ambush (rev 222386, A65)', () => {
    // cost 3200 -> 18; haze has 0 spirit power per boon at 0 boons
    const r = run('cloaking_device_active');
    expect(wd(r)).toBe(18 + 50);
    expect(r.stats.spirit_power.value).toBe(25);
    expect(wd(run('cloaking_device_active', { conditions: toggle('cloaking_device_active', 'ambush', false) }))).toBe(18);
  });

  it('Spiritual Overflow: +25% fire rate and +30 spirit power, plus innate 8 (rev 204558, A67)', () => {
    const r = run('tech_overflow');
    expect(r.stats.fire_rate_pct.value).toBe(25);
    expect(r.stats.spirit_power.value).toBe(8 + 30);
  });

  it('Battle Vest: +22% weapon damage, +7% fire rate while your health is high (rev 204414)', () => {
    // vitality item: no weapon investment
    const r = run('regenerating_bullet_shield');
    expect(wd(r)).toBe(22);
    expect(r.stats.fire_rate_pct.value).toBe(7);
    const off = run('regenerating_bullet_shield', { conditions: { 'global.self_health_high': false } });
    expect(wd(off)).toBe(0);
    expect(off.stats.fire_rate_pct.value).toBe(0);
  });

  it('Fury Trance: +32% fire rate when active, default off (rev 214682)', () => {
    const base = run('fury_trance');
    expect(base.stats.fire_rate_pct.value).toBe(0);
    expect(wd(base)).toBe(10); // innate only
    expect(run('fury_trance', { conditions: toggle('fury_trance', 'active', true) }).stats.fire_rate_pct.value).toBe(32);
  });

  it('Colossus: +30% melee damage while active (rev 214661)', () => {
    const r = run('colossus');
    expect(r.stats.melee_damage_pct.value).toBe(30);
    expect(wd(r)).toBe(15); // innate
    expect(run('colossus', { conditions: toggle('colossus', 'active', false) }).stats.melee_damage_pct.value).toBe(0);
  });

  it('Healing Tempo: +35% fire rate after a heal, default off (rev 214649)', () => {
    expect(run('healbuff').stats.fire_rate_pct.value).toBe(0);
    expect(run('healbuff', { conditions: toggle('healbuff', 'healed', true) }).stats.fire_rate_pct.value).toBe(35);
  });

  it('Burst Fire: innate +10% plus +32% while triggered (rev 204423)', () => {
    const r = run('burst_fire');
    expect(r.stats.fire_rate_pct.value).toBe(10 + 32);
    expect(near(r.stats.roundsPerSecond.value, 9.5238 * 1.42)).toBe(true);
  });

  it('Frenzy: +40% fire rate below the health threshold, default off (rev 204459)', () => {
    expect(run('fervor').stats.fire_rate_pct.value).toBe(15); // innate only
    expect(run('fervor', { conditions: toggle('fervor', 'low_health', true) }).stats.fire_rate_pct.value).toBe(15 + 40);
  });

  it('Vampiric Burst: +34% fire rate while active (rev 204576)', () => {
    const r = run('surging_power');
    expect(r.stats.fire_rate_pct.value).toBe(34);
    expect(wd(r)).toBe(10); // innate
  });
});

describe('batch 6: spirit toggle buffs (hero_inferno)', () => {
  it('Ethereal Shift: +20 spirit power after the float (rev 204450)', () => {
    // spirit-slot item, cost 6400 -> spirit investment 45; 45 + 20 = 65
    expect(run('self_bubble', { hero: 'hero_inferno' }).stats.spirit_power.value).toBe(65);
    expect(run('self_bubble', { hero: 'hero_inferno', conditions: toggle('self_bubble', 'buff', false) }).stats.spirit_power.value).toBe(45);
  });

  it("Enchanter's Emblem: +15 spirit power and 5% cooldown reduction while your health is high (rev 204444)", () => {
    const r = run('magic_shield', { hero: 'hero_inferno' });
    expect(r.stats.spirit_power.value).toBe(15);
    expect(r.stats.ability_cooldown_pct.value).toBe(5);
    const off = run('magic_shield', { hero: 'hero_inferno', conditions: { 'global.self_health_high': false } });
    expect(off.stats.spirit_power.value).toBe(0);
    expect(off.stats.ability_cooldown_pct.value).toBe(0);
  });

  it('Counterspell: +20 spirit power after a parry, default off (rev 245415)', () => {
    expect(run('counterspell', { hero: 'hero_inferno' }).stats.spirit_power.value).toBe(5); // innate SpiritPowerInnate
    expect(run('counterspell', { hero: 'hero_inferno', conditions: toggle('counterspell', 'parried', true) }).stats.spirit_power.value).toBe(25);
  });

  it('Infuser: +30 spirit power while active, plus innate 8 (rev 214648)', () => {
    expect(run('infuser', { hero: 'hero_inferno' }).stats.spirit_power.value).toBe(8 + 30);
  });
});

describe('batch 6: Rebuttal', () => {
  it('+30% additive amp on all outgoing damage after a parry, default off (rev 245294, Damage Amplification rev 246656)', () => {
    const off = run('melee_rebuttal');
    expect(off.stats.amp_additive.value).toBe(0);
    expect(near(off.sources[0]!.perHit.final, 5.26)).toBe(true);
    const on = run('melee_rebuttal', { conditions: toggle('melee_rebuttal', 'parry_buff', true) });
    expect(on.stats.amp_additive.value).toBe(30);
    // 5.26 x (1 + 30/100) = 6.838 at 0 m (A22: additive pool)
    expect(near(on.sources[0]!.perHit.final, 5.26 * 1.3)).toBe(true);
  });
});
