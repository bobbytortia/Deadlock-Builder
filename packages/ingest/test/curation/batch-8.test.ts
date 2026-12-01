/**
 * Item curation batch 8: ability bonuses, amps, shred, cooldown/duration, rest.
 * Every expected number is derived by hand from the dataset values (testdata/dataset-2026-11-30.json) and the page revid
 * in the comment. Heroes: hero_inferno for spirit items, hero_haze for weapon items. Boons 0, target 0 resist unless stated.
 *
 * Common numbers (dataset 2026-11-30):
 *   Inferno: bullet 5.72, Incendiary Projectile (slot 1) Damage 40 + 0.6 SP, cooldown 25, 1 charge;
 *            Flame Dash (slot 2) DPS 30 + 0.7 SP, 3 s, tick 0.5; Fire Bomb (slot 4) Damage 125 + 0.974938 SP, cooldown 190.
 *   Haze: bullet 5.26, heavy melee 116, crit bonus 0.65.
 *   Investment: weapon 800/1600/3200/6400 -> +9/+12/+18/+54 %, spirit -> +7/+11/+19/+45 spirit power.
 */
import { describe, expect, it } from 'vitest';
import { computeBuild } from '@dbm/engine';
import type { BuildInputDraft, BuildReport } from '@dbm/schema';
import { loadSnapshot1130, withCuration } from './helpers.ts';
import { registry } from '../../src/curation/index.ts';

const snap = loadSnapshot1130();
const ds = (keys: string[]) => withCuration(snap, keys);
const draft = (heroKey: string, items: string[], o: Partial<BuildInputDraft> = {}): BuildInputDraft => ({
  heroKey,
  boons: 0,
  abilities: [0, 0, 0, 0],
  items,
  ...o,
});
const run = (keys: string[], heroKey: string, o: Partial<BuildInputDraft> = {}): BuildReport =>
  computeBuild(ds(keys), draft(heroKey, keys, o));
const src = (r: BuildReport, id: string) => {
  const s = r.sources.find((x) => x.id === id);
  if (!s) throw new Error(`no source ${id}: ${r.sources.map((x) => x.id).join(', ')}`);
  return s;
};
const close = (a: number | null | undefined, b: number) => expect(a).toBeCloseTo(b, 4);

describe('batch 8: melee and heavy melee', () => {
  it('Melee Charge: heavy melee % (Melee Charge rev 204496, A23)', () => {
    const r = run(['upgrade_melee_charge'], 'hero_haze');
    // weapon spend 1600 -> +12% weapon damage; melee 10 (innate) + heavy 25 added (A23)
    // 116 x (1 + 0.5 x 12/100) x (1 + 35/100) = 116 x 1.06 x 1.35 = 165.996
    expect(r.stats.heavy_melee_damage_pct.value).toBe(25);
    close(src(r, 'melee.heavy').perHit.final, 165.996);
  });

  it('Crushing Fists: heavy melee % plus a bullet-resist shred that builds with melee (rev 204432, A23, A100)', () => {
    const r = run(['upgrade_crushing_fists'], 'hero_haze');
    // spend 6400 -> +54% weapon damage; melee 22 + heavy 25 = 47; 6 stacks x 5% = 30% shred -> taken 1.3
    // 116 x (1 + 0.27) x 1.47 x 1.3 = 281.52852
    close(src(r, 'melee.heavy').perHit.final, 281.52852);
    const none = run(['upgrade_crushing_fists'], 'hero_haze', { conditions: { 'item.upgrade_crushing_fists.stacks': 0 } });
    // 116 x 1.27 x 1.47 = 216.5604
    close(src(none, 'melee.heavy').perHit.final, 216.5604);
  });
});

describe('batch 8: shred, amps, penalties', () => {
  it('Spirit Shredder: spirit-resist reduction (rev 204553, PA3)', () => {
    const r = run(['upgrade_tech_defense_shredders'], 'hero_inferno', { target: { spiritResistPct: 20 } });
    // Fire Bomb 125 (0 SP: weapon item) x (1 - (20 - 8)/100) = 110
    close(src(r, 'ability_fire_bomb.damage').perHit.final, 110);
  });

  it('Mystic Vulnerability: spirit-resist reduction (rev 204508)', () => {
    const r = run(['upgrade_magic_vulnerability'], 'hero_inferno', { target: { spiritResistPct: 20 } });
    // spirit spend 1600 -> +11 SP; (125 + 0.974938 x 11) x (1 - 12/100) = 135.724318 x 0.88 = 119.43739984
    close(src(r, 'ability_fire_bomb.damage').perHit.final, 119.43739984);
  });

  it('Spirit Sap: spirit-resist reduction, on by default (rev 204551, PA4)', () => {
    const r = run(['upgrade_spirit_sap'], 'hero_inferno', { target: { spiritResistPct: 20 } });
    // spirit spend 1600 -> +11 SP; 135.724318 x (1 - 11/100) = 120.79464302
    close(src(r, 'ability_fire_bomb.damage').perHit.final, 120.79464302);
    const off = run(['upgrade_spirit_sap'], 'hero_inferno', { target: { spiritResistPct: 20 }, conditions: { 'item.upgrade_spirit_sap.active': false } });
    // 135.724318 x 0.8 = 108.5794544
    close(src(off, 'ability_fire_bomb.damage').perHit.final, 108.5794544);
  });

  it('Bullet Resist Shredder: bullet shred only while you deal spirit damage (rev 204422, E18)', () => {
    const r = run(['upgrade_bullet_resist_shredder'], 'hero_inferno');
    // weapon +9% (innate); 5.72 x 1.09 x (1 + 10/100) = 6.85828
    close(src(r, 'weapon').perHit.final, 6.85828);
    const locked = run(['upgrade_bullet_resist_shredder'], 'hero_inferno', { abilities: ['locked', 'locked', 'locked', 'locked'] });
    // no spirit source: no shred: 5.72 x 1.09 = 6.2348
    close(src(locked, 'weapon').perHit.final, 6.2348);
  });

  it('Weakening Headshot: bullet shred needs a headshot rate (rev 204579, E18)', () => {
    const r = run(['upgrade_headshot_booster2'], 'hero_haze', { combat: { headshotRate: 0.5 } });
    // spend 1600 -> +12%; crit blend 1 + 0.5 x 0.65 = 1.325; shred 12 -> 1.12
    // 5.26 x 1.12 x 1.325 x 1.12 = 8.7425408
    close(src(r, 'weapon').perHit.final, 8.7425408);
    const none = run(['upgrade_headshot_booster2'], 'hero_haze');
    // headshot rate 0: no shred, no crit blend: 5.26 x 1.12 = 5.8912
    close(src(none, 'weapon').perHit.final, 5.8912);
  });

  it('Crippling Headshot: bullet and spirit shred on a headshot rate (rev 205024, E18)', () => {
    const r = run(['upgrade_banshee_slugs'], 'hero_haze', { combat: { headshotRate: 0.5 } });
    // spend 6400 -> +54%; 5.26 x 1.54 x 1.325 x 1.16 = 12.4503148
    close(src(r, 'weapon').perHit.final, 12.4503148);
    expect(r.stats.spirit_resist_shred.value).toBeCloseTo(16, 6);
    const none = run(['upgrade_banshee_slugs'], 'hero_haze');
    expect(none.stats.spirit_resist_shred.value).toBe(0);
  });

  it("Hunter's Aura: bullet shred doubled with one enemy hero in range (rev 205020, A106)", () => {
    // weapon spend 3200 -> +18%; 5.26 x 1.18 = 6.2068
    const two = run(['upgrade_bullet_armor_reduction_aura'], 'hero_haze');
    // default 2 (single target): shred 10 x 2 = 20 -> 6.2068 x 1.2 = 7.44816
    close(src(two, 'weapon').perHit.final, 7.44816);
    const one = run(['upgrade_bullet_armor_reduction_aura'], 'hero_haze', { conditions: { 'item.upgrade_bullet_armor_reduction_aura.enemies': 1 } });
    close(src(one, 'weapon').perHit.final, 6.82748);
    const zero = run(['upgrade_bullet_armor_reduction_aura'], 'hero_haze', { conditions: { 'item.upgrade_bullet_armor_reduction_aura.enemies': 0 } });
    close(src(zero, 'weapon').perHit.final, 6.2068);
  });

  it('Rusted Barrel: bullet shred from the active, on by default (rev 221876, PA4)', () => {
    const r = run(['upgrade_withering_whip'], 'hero_haze');
    // spirit item: weapon 5.26 x (1 + 8/100) = 5.6808
    close(src(r, 'weapon').perHit.final, 5.6808);
    const off = run(['upgrade_withering_whip'], 'hero_haze', { conditions: { 'item.upgrade_withering_whip.active': false } });
    close(src(off, 'weapon').perHit.final, 5.26);
  });

  it('Disarming Hex: bullet shred from the active, on by default (rev 221877, PA4)', () => {
    const r = run(['upgrade_greater_withering_whip'], 'hero_haze');
    // 5.26 x 1.13 = 5.9438
    close(src(r, 'weapon').perHit.final, 5.9438);
  });

  it('Escalating Exposure: spirit amp per stack, full stacks by default (rev 204445, A22)', () => {
    const r = run(['upgrade_escalating_exposure'], 'hero_inferno');
    // spend 6400 -> 45 SP; Fire Bomb 125 + 0.974938 x 45 = 168.87221; 12 stacks x 4.5% = +54% additive
    // 168.87221 x 1.54 = 260.0632034
    close(src(r, 'ability_fire_bomb.damage').perHit.final, 260.0632034);
    const none = run(['upgrade_escalating_exposure'], 'hero_inferno', { conditions: { 'item.upgrade_escalating_exposure.stacks': 0 } });
    close(src(none, 'ability_fire_bomb.damage').perHit.final, 168.87221);
  });

  it('Cursed Relic: your outgoing damage penalty, off by default (rev 245121, A22, PA4)', () => {
    const off = run(['upgrade_glitch'], 'hero_inferno');
    close(src(off, 'ability_fire_bomb.damage').perHit.final, 168.87221);
    const on = run(['upgrade_glitch'], 'hero_inferno', { conditions: { 'item.upgrade_glitch.cursed': true } });
    // 168.87221 x (1 - 25/100) = 126.6541575
    close(src(on, 'ability_fire_bomb.damage').perHit.final, 126.6541575);
  });

  it('Cheat Death: outgoing damage penalty while death-immune, off by default (rev 214664, A22, PA4)', () => {
    const off = run(['upgrade_cheat_death'], 'hero_inferno');
    close(src(off, 'ability_fire_bomb.damage').perHit.final, 125);
    const on = run(['upgrade_cheat_death'], 'hero_inferno', { conditions: { 'item.upgrade_cheat_death.immune': true } });
    // vitality item: 0 SP; 125 x (1 - 60/100) = 50
    close(src(on, 'ability_fire_bomb.damage').perHit.final, 50);
  });
});

describe('batch 8: cooldown, duration and the ability filter', () => {
  it('Superior Cooldown: ability cooldown reduction (rev 204560)', () => {
    const r = run(['upgrade_cooldown_reduction'], 'hero_inferno');
    // spend 3200 -> 19 SP; Fire Bomb (125 + 0.974938 x 19) / (190 x 0.8) = 143.523822 / 152 = 0.94423567
    expect(r.stats.ability_cooldown_pct.value).toBe(20);
    close(src(r, 'ability_fire_bomb.damage').sustainedPerSecond, 0.9442356710526315);
  });

  it('Superior Duration: ability duration, scaling item and ability durations (rev 204563, E16)', () => {
    const r = run(['upgrade_imbued_duration_extender'], 'hero_inferno');
    // spend 3200 -> 19 SP; Flame Dash dps 30 + 0.7 x 19 = 43.3; duration 3 x 1.28 = 3.84 -> floor(7.68) = 7 ticks x 0.5 s
    // 43.3 x 0.5 x 7 = 151.55
    expect(r.stats.ability_duration_pct.value).toBe(28);
    close(src(r, 'ability_flame_dash.dps').perUse, 151.55);
  });

  it('Transcendent Cooldown: ability and item cooldown reduction (rev 204572)', () => {
    const r = run(['upgrade_transcendent_cooldown'], 'hero_inferno');
    // spend 6400 -> 45 SP; 168.87221 / (190 x 0.75) = 1.18506814
    expect(r.stats.ability_cooldown_pct.value).toBe(25);
    expect(r.stats.item_cooldown_pct.value).toBe(25);
    close(src(r, 'ability_fire_bomb.damage').sustainedPerSecond, 1.1850681403508772);
  });

  it('Compress Cooldown: cooldown reduction on the imbued slot only (rev 204429, PA9)', () => {
    const r = run(['upgrade_magic_tempo'], 'hero_inferno');
    // spend 1600 -> 11 SP; slot 1: (40 + 0.6 x 11) / (25 x (1 - 18/100)) = 46.6 / 20.5 = 2.27317073
    close(src(r, 'ability_incendiary_projectile.damage').sustainedPerSecond, 2.2731707317073173);
    expect(src(r, 'ability_incendiary_projectile.damage').cooldownSeconds).toBeCloseTo(20.5, 6);
    // slot 4 is untouched: cooldown 190
    expect(src(r, 'ability_fire_bomb.damage').cooldownSeconds).toBe(190);
  });

  it('Duration Extender: duration on the imbued slot (rev 204438, PA9)', () => {
    const r = run(['upgrade_arcane_extension'], 'hero_inferno', { conditions: { 'item.upgrade_arcane_extension.slot': 2 } });
    // spend 1600 -> 11 SP; Flame Dash dps 37.7; duration 3 x 1.22 = 3.66 -> floor(7.32) = 7 ticks; 37.7 x 0.5 x 7 = 131.95
    close(src(r, 'ability_flame_dash.dps').perUse, 131.95);
    // global stat untouched
    expect(r.stats.ability_duration_pct.value).toBe(0);
  });

  it('Surge of Power: spirit power on the imbued slot, fire rate buff on (rev 204567, PA9, PA4)', () => {
    const r = run(['upgrade_magic_storm'], 'hero_inferno');
    // spend 3200 -> 19 SP + 28 on slot 1 = 47: 40 + 0.6 x 47 = 68.2; fire rate +20
    close(src(r, 'ability_incendiary_projectile.damage').perHit.final, 68.2);
    expect(r.stats.fire_rate_pct.value).toBe(20);
    // Fire Bomb keeps 19 SP: 125 + 0.974938 x 19
    close(src(r, 'ability_fire_bomb.damage').perHit.final, 143.523822);
  });

  it('Arcane Surge: spirit power on the chosen ability while the buff is on (rev 204410, PA4, A107)', () => {
    const r = run(['upgrade_arcane_surge'], 'hero_inferno');
    // spend 1600 -> 11 SP + 20 on slot 1 = 31: 40 + 0.6 x 31 = 58.6; Fire Bomb 125 + 0.974938 x 11 = 135.724318
    close(src(r, 'ability_incendiary_projectile.damage').perHit.final, 58.6);
    close(src(r, 'ability_fire_bomb.damage').perHit.final, 135.724318);
    const s4 = run(['upgrade_arcane_surge'], 'hero_inferno', { conditions: { 'item.upgrade_arcane_surge.slot': 4 } });
    // 125 + 0.974938 x 31 = 155.223078
    close(src(s4, 'ability_fire_bomb.damage').perHit.final, 155.223078);
    const off = run(['upgrade_arcane_surge'], 'hero_inferno', { conditions: { 'item.upgrade_arcane_surge.dash_jumped': false } });
    // no buff: 40 + 0.6 x 11 = 46.6
    close(src(off, 'ability_incendiary_projectile.damage').perHit.final, 46.6);
  });

  it("Diviner's Kevlar: ultimate cooldown reduction and the after-ult spirit power, not on the ultimate itself (rev 214655, PA4, not_ultimate)", () => {
    const r = run(['upgrade_diviners_kevlar'], 'hero_inferno');
    // vitality item: 0 investment; +40 SP while the buff is on: Incendiary 40 + 0.6 x 40 = 64
    close(src(r, 'ability_incendiary_projectile.damage').perHit.final, 64);
    // Fire Bomb (the ult) is left out of the buff: 125 flat at 0 SP; cooldown 190 x (1 - 10/100) = 171; sustained 125 / 171
    const bomb = src(r, 'ability_fire_bomb.damage');
    close(bomb.perHit.final, 125);
    expect(bomb.cooldownSeconds).toBeCloseTo(171, 6);
    close(bomb.sustainedPerSecond, 0.7309941520467836);
    // slot 1 cooldown is not reduced: only the ultimate is
    expect(src(r, 'ability_incendiary_projectile.damage').cooldownSeconds).toBe(25);
    const mod = registry.items['upgrade_diviners_kevlar']!.modifiers.find((m) => m.stat === 'spirit_power')!;
    expect(mod.exceptUltimate).toBe(true); // build-wide, but the ult's own cast is left out
    expect(mod.appliesTo).toBeUndefined();
    expect(mod.assumptions).not.toContain('A104');
    expect(r.stats.spirit_power.value).toBe(40);
    const off = run(['upgrade_diviners_kevlar'], 'hero_inferno', { conditions: { 'item.upgrade_diviners_kevlar.after_ult': false } });
    // no buff: Incendiary 40, Fire Bomb 125 / 171 = 0.73099415
    close(src(off, 'ability_incendiary_projectile.damage').perHit.final, 40);
    close(src(off, 'ability_fire_bomb.damage').sustainedPerSecond, 0.7309941520467836);
  });

  it("Diviner's Kevlar: the +40 spirit power still reaches items, the shown stat and spirit-scaled weapons", () => {
    // Spirit Burn (6400 spirit = 45 SP): burn dps 24 + 0.06 x SP, 14 ticks of 0.5 s -> per tick (24 + 0.06 x 85) x 0.5 = 14.55 with Kevlar's +40
    const both = ['upgrade_diviners_kevlar', 'upgrade_spirit_burn'];
    const on = run(both, 'hero_inferno');
    expect(on.stats.spirit_power.value).toBe(85);
    close(src(on, 'upgrade_spirit_burn.burn').perHit.final, 14.55);
    const off = run(both, 'hero_inferno', { conditions: { 'item.upgrade_diviners_kevlar.after_ult': false } });
    close(src(off, 'upgrade_spirit_burn.burn').perHit.final, 13.35); // (24 + 0.06 x 45) x 0.5
    // Orion's weapon scales with spirit power: bullet 24.45 + 0.08 x 40 = 27.65 (vitality item: no weapon investment)
    const orion = run(['upgrade_diviners_kevlar'], 'hero_orion');
    close(orion.stats.bulletDamage.value, 24.45 + 0.08 * 40);
    // the ult itself stays without it
    close(src(on, 'ability_fire_bomb.damage').perHit.final, 125 + 0.974938 * 45);
  });

  it('Extra Charge: spirit power on abilities that have charges only (rev 204452, E19)', () => {
    const r = run(['upgrade_extra_charge'], 'hero_inferno');
    // spend 800 -> 7 SP; Incendiary has a charge: 7 + 7 = 14 SP: 40 + 0.6 x 14 = 48.4
    close(src(r, 'ability_incendiary_projectile.damage').perHit.final, 48.4);
    // Fire Bomb has none: 125 + 0.974938 x 7 = 131.824566
    close(src(r, 'ability_fire_bomb.damage').perHit.final, 131.824566);
  });

  it('Rapid Recharge: spirit power and cooldown reduction on charged abilities (rev 204521, E19)', () => {
    const r = run(['upgrade_rapid_recharge'], 'hero_inferno');
    // spend 3200 -> 19 SP + 14 = 33: 40 + 0.6 x 33 = 59.8; cooldown 25 x (1 - 14/100) = 21.5; 59.8 / 21.5 = 2.78139535
    const s = src(r, 'ability_incendiary_projectile.damage');
    close(s.perHit.final, 59.8);
    close(s.sustainedPerSecond, 2.781395348837209);
    // Fire Bomb: 19 SP, full cooldown
    expect(src(r, 'ability_fire_bomb.damage').cooldownSeconds).toBe(190);
  });
});

describe('batch 8: imbued and charge-up spirit damage', () => {
  it('Quicksilver Reload: first-hit spirit damage and a fire rate buff (rev 204516, A101)', () => {
    const r = run(['upgrade_quick_silver'], 'hero_inferno');
    // spend 1600 -> 11 SP; Damage 44 + 0.16 x 11 = 45.76; fire rate +10
    close(src(r, 'upgrade_quick_silver.damage').perHit.final, 45.76);
    expect(r.stats.fire_rate_pct.value).toBe(10);
  });

  it('Mercurial Magnum: ability bonus plus a bullet bonus of base bullet damage (rev 204498, A101, A103)', () => {
    const r = run(['upgrade_ethereal_bullets'], 'hero_inferno');
    // spend 6400 -> 45 + innate 7 = 52 SP; Damage 60 + 0.16 x 52 = 68.32
    close(src(r, 'upgrade_ethereal_bullets.damage').perHit.final, 68.32);
    // bullets: (20 + 0.38 x 52)% = 39.76% of base bullet 5.72 = 2.274272
    close(src(r, 'upgrade_ethereal_bullets.bullets').perHit.final, 2.274272);
    expect(r.stats.fire_rate_pct.value).toBe(22);
    // M35 magazine limit: clip floor(27 x 1.2) = 32 bullets; perSecond while firing stays per bullet: 9.5238 x 1.22 x 2.274272
    const b = src(r, 'upgrade_ethereal_bullets.bullets');
    expect(r.stats.clipSize.value).toBe(32);
    close(b.perSecond, 9.5238 * 1.22 * 2.274272);
    // sustained = one magazine / the 15 s cooldown (a charge-up item takes no cooldown reduction): 32 x 2.274272 / 15 = 4.851780
    close(b.hitsPerUse, 32);
    close(b.perUse, 32 * 2.274272);
    close(b.sustainedPerSecond, (32 * 2.274272) / 15);
    // procDps is the firing figure (per bullet, 9.5238 x 1.22 x 2.274272); procSustainedDps the one magazine / 15 s
    close(r.summary.procDps, 9.5238 * 1.22 * 2.274272);
    close(r.summary.procSustainedDps, (32 * 2.274272) / 15);
  });

  it('Lightning Scroll: ultimate spirit damage once per combo (rev 230392, A102)', () => {
    const only4 = ['locked', 'locked', 'locked', 0] as const;
    const r = run(['upgrade_ultimate_burst'], 'hero_inferno', { abilities: [...only4] });
    // spend 6400 -> 45 SP; Damage 150 + 0.35 x 45 = 165.75; combo = Fire Bomb 168.87221 + 165.75 = 334.62221
    close(src(r, 'upgrade_ultimate_burst.damage').perHit.final, 165.75);
    close(r.summary.fullComboDamage, 334.62221);
    const off = run(['upgrade_ultimate_burst'], 'hero_inferno', { abilities: [...only4], conditions: { 'item.upgrade_ultimate_burst.ult_cast': false } });
    close(off.summary.fullComboDamage, 168.87221);
  });

  it('Mystic Reverb: a % of the imbued hit, when it reaches the threshold (rev 245086, A25, A30, A105)', () => {
    const r = run(['upgrade_mystic_reverb'], 'hero_inferno', { conditions: { 'item.upgrade_mystic_reverb.slot': 4 } });
    // spend 6400 -> 45 SP; Fire Bomb hit 168.87221 >= 100; reverb = 50% x 168.87221 = 84.436105, once (it has a cooldown)
    const row = src(r, 'upgrade_mystic_reverb.reverb');
    close(row.perHit.final, 84.436105);
    close(row.perUse, 84.436105);
    // slot 1 imbued with only Incendiary unlocked: its hit is 40 + 0.6 x 45 = 67, below the threshold of 100
    const low = run(['upgrade_mystic_reverb'], 'hero_inferno', { abilities: [0, 'locked', 'locked', 'locked'] });
    // no cast qualifies -> perUse 0; the row's per-hit still shows 50% x 67 = 33.5
    expect(src(low, 'upgrade_mystic_reverb.reverb').perUse).toBe(0);
    close(src(low, 'upgrade_mystic_reverb.reverb').perHit.final, 33.5);
  });
});

describe('batch 8: extra casts (E20)', () => {
  const two = [0, 'locked', 'locked', 0] as const;
  it('Refresher: a second cast of every ability, off by default (rev 204523, A26)', () => {
    const off = run(['upgrade_ability_refresher'], 'hero_inferno', { abilities: [...two] });
    // spend 6400 -> 45 SP: Incendiary 67 + Fire Bomb 168.87221 = 235.87221
    close(off.summary.fullComboDamage, 235.87221);
    const on = run(['upgrade_ability_refresher'], 'hero_inferno', { abilities: [...two], conditions: { 'item.upgrade_ability_refresher.used': true } });
    // one more of each: 2 x 235.87221 = 471.74442; sustained extra / cooldown 300
    close(on.summary.fullComboDamage, 471.74442);
    const extra = src(on, 'upgrade_ability_refresher.extra_cast');
    close(extra.perUse, 235.87221);
    close(extra.sustainedPerSecond, 235.87221 / 300);
  });

  it('Echo Shard: a second cast of the imbued ability, off by default (rev 204443, A26)', () => {
    const off = run(['upgrade_ability_power_shard'], 'hero_inferno', { abilities: [0, 'locked', 'locked', 'locked'] });
    close(off.summary.fullComboDamage, 67);
    const on = run(['upgrade_ability_power_shard'], 'hero_inferno', {
      abilities: [0, 'locked', 'locked', 'locked'],
      conditions: { 'item.upgrade_ability_power_shard.used': true },
    });
    // spend 6400 -> 45 SP; slot 1: 40 + 0.6 x 45 = 67; combo 67 + 67 = 134; sustained 67 / 30 = 2.2333
    close(on.summary.fullComboDamage, 134);
    close(src(on, 'upgrade_ability_power_shard.extra_cast').sustainedPerSecond, 67 / 30);
    // slot 4 is not allowed (the tooltip says non-ultimate): a value of 4 falls back to the default slot 1, so the ultimate is not recast
    const s4 = run(['upgrade_ability_power_shard'], 'hero_inferno', {
      abilities: [...two],
      conditions: { 'item.upgrade_ability_power_shard.used': true, 'item.upgrade_ability_power_shard.slot': 4 },
    });
    // Incendiary 67 + Fire Bomb 168.87221 + one more Incendiary 67 = 302.87221 (the old test doubled Fire Bomb: 404.74442)
    close(s4.summary.fullComboDamage, 302.87221);
    const cond = registry.items['upgrade_ability_power_shard']!.conditions.find((c) => c.kind === 'ability_slot')!;
    expect(cond).toMatchObject({ allowUltimate: false });
  });

  it('Recharging Rush: a second cast of charged abilities only, off by default (rev 214692, E19, E20)', () => {
    const abilities = [0, 'locked', 'locked', 0] as const;
    const off = run(['upgrade_rechargingbullets'], 'hero_inferno', { abilities: [...abilities] });
    // weapon item: 0 SP; Incendiary 40 + Fire Bomb 125 = 165
    close(off.summary.fullComboDamage, 165);
    const on = run(['upgrade_rechargingbullets'], 'hero_inferno', { abilities: [...abilities], conditions: { 'item.upgrade_rechargingbullets.triggered': true } });
    // only Incendiary has a charge: 165 + 40 = 205; sustained 40 / 25 = 1.6
    close(on.summary.fullComboDamage, 205);
    close(src(on, 'upgrade_rechargingbullets.extra_cast').sustainedPerSecond, 1.6);
  });
});

describe('batch 8: Witchmail and the no_damage items', () => {
  it('Witchmail (rev 214635): curated with its innate stats kept and the incoming-damage part noted', () => {
    const d = ds(['upgrade_absorbing_armor']);
    const item = d.items.find((i) => i.key === 'upgrade_absorbing_armor')!;
    expect(item.modelStatus).toBe('curated');
    expect(item.modelNotes).toMatch(/incoming/i);
    expect(item.modelNotes).toMatch(/CooldownReduction/);
    expect(item.modifiers.map((m) => m.stat).sort()).toEqual(['spirit_power', 'spirit_resist']);
    const r = computeBuild(d, draft('hero_inferno', ['upgrade_absorbing_armor']));
    // vitality item: no investment; innate TechPower 14
    expect(r.stats.spirit_power.value).toBe(14);
  });

  const noDamage = [
    'upgrade_proc_silence', 'upgrade_magic_reach', 'upgrade_soaring_spirit', 'upgrade_tech_range', 'upgrade_spirit_bubble',
    'upgrade_weapon_shielding', 'upgrade_warp_stone', 'upgrade_inhibitor', 'upgrade_spellbreaker',
  ];
  it.each(noDamage)('%s is registered as no_damage with a reason', (key) => {
    const cur = registry.items[key]!;
    expect(cur.modelStatus).toBe('no_damage');
    expect(cur.modelNotes).toBeTruthy();
    expect(cur.damage).toEqual([]);
    const item = ds([key]).items.find((i) => i.key === key)!;
    expect(item.modelStatus).toBe('no_damage');
  });

  it('Return Fire is registered as unmodelled with a reason, no effects, and its innate stats kept (rev 215726)', () => {
    const cur = registry.items['upgrade_return_fire']!;
    expect(cur.modelStatus).toBe('unmodelled');
    expect(cur.modelNotes).toBe('damage depends on incoming damage; project 2');
    expect(cur.damage).toEqual([]);
    expect(cur.modifiers).toEqual([]);
    expect(cur.conditions).toEqual([]);
    const item = ds(['upgrade_return_fire']).items.find((i) => i.key === 'upgrade_return_fire')!;
    expect(item.modelStatus).toBe('unmodelled');
    expect(item.modelNotes).toBe('damage depends on incoming damage; project 2');
    expect(item.modifiers.map((m) => m.stat)).toEqual(['bullet_resist']); // the automatic innate modifier survives
    const r = computeBuild(ds(['upgrade_return_fire']), draft('hero_inferno', ['upgrade_return_fire']));
    expect(r.unmodelled.map((u) => u.origin.key)).toContain('upgrade_return_fire');
    expect(r.unmodelled.find((u) => u.origin.key === 'upgrade_return_fire')!.notes).toBe('damage depends on incoming damage; project 2');
    expect(r.approximate).toBe(true);
  });
});
