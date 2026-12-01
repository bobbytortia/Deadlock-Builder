/**
 * Item curation batch 5: on-hit procs, build-ups, percent-health (assumptions A40-A59).
 * Every expected number is derived by hand in the comment above it, from testdata/dataset-2026-11-30.json values and the
 * wiki page revision named in the comment. Snapshot facts used throughout:
 *   hero_haze: bullet 5.26, 9.5238 rounds/s, 1 pellet, clip 25, reload 2.35, falloff 19.99 m -> 46 m (1 -> 0.1), no per-boon at 0 boons
 *   weapon investment by owned weapon-item cost: 1600 -> +12%, 3200 -> +18%, 6400 -> +54%
 *   spirit investment: 800 -> +7 SP, 3200 -> +19 SP
 *   default target: 2500 max health, 100% health, no resist
 */
import { describe, expect, it } from 'vitest';
import { computeBuild } from '@dbm/engine';
import type { BuildInputDraft, DamageSourceResult } from '@dbm/schema';
import { registry } from '../../src/curation/index.ts';
import { loadSnapshot1130, withCuration } from './helpers.ts';

const snap = loadSnapshot1130();

function run(heroKey: string, keys: string[], over: Partial<BuildInputDraft> = {}) {
  const ds = withCuration(snap, keys);
  return computeBuild(ds, { heroKey, boons: 0, abilities: [0, 0, 0, 0], items: keys, ...over });
}
function src(report: { sources: DamageSourceResult[] }, id: string): DamageSourceResult {
  const s = report.sources.find((x) => x.id === id);
  if (!s) throw new Error(`no source ${id}; have ${report.sources.map((x) => x.id).join(', ')}`);
  return s;
}
const close = (actual: number | null, expected: number, digits = 4) => expect(actual).toBeCloseTo(expected, digits);
const itemProp = (key: string, prop: string) => snap.items.find((i) => i.key === key)!.props[prop]!.value.base;

const HAZE_HPS = 9.5238;
const FORGE_HPS = 11.904761904761903; // roundsPerSecondAtMaxSpin (M4: spin-up weapons fire at max spin)
const SHIV_HPS = 1.8141 * 6; // 1.8141 rounds/s x 6 pellets, primary weapon (the alt fire is 0.79365 x 12 and is not the trigger)
const LOCKED = ['locked', 'locked', 'locked', 'locked'] as const;

describe('batch 5: on-hit procs, build-ups and percent-health', () => {
  // ---- Mystic Shot, Mystic Shot page rev 204504 ----
  it('upgrade_crackshot: bonus spirit bullet, 8 s cooldown, no falloff, cannot crit', () => {
    // SP = innate 7 (the weapon investment gives no SP). Hit = 40 + 0.9 x 7 = 46.3 (ProcBonusMagicDamage).
    // Rate = min(9.5238 hits/s x 100%, 1 / 8 s) = 0.125 -> 5.7875 per second. No falloff (PA7: the page never says it falls off).
    const r = run('hero_haze', ['upgrade_crackshot'], { combat: { distanceMeters: 40, headshotRate: 1 } });
    const s = src(r, 'upgrade_crackshot.proc');
    close(s.perHit.final, 46.3);
    close(s.perSecond, 5.7875);
    expect(s.damageType).toBe('spirit');
    expect(s.approximate).toBe(true);
    expect(s.assumptions).toContain('A11');
  });

  // ---- Stalker, page rev 204557 ----
  it('upgrade_weapon_backstabber: wound DoT once per 6 s within ProcRadius, plus the bullet-resist debuff', () => {
    // Wound = DPS 17 for AbilityDuration 5 s at TickRate 0.5 s = floor(5 / 0.5) = 10 ticks x 17 x 0.5 = 85 (no spirit scaling, SP 0).
    // Proc rate = min(9.5238, 1/6 s cooldown, 1/5 s while the wound lasts) = 1/6 -> 85 / 6 = 14.1667 per second.
    // Debuff: BulletResistReduction 6% -> bullets take x1.06; weapon bonus 8 (none) + investment 12% (1600): 5.26 x 1.12 x 1.06.
    const r = run('hero_haze', ['upgrade_weapon_backstabber'], { abilities: LOCKED as never, combat: { distanceMeters: 8, headshotRate: 0 } });
    const proc = src(r, 'upgrade_weapon_backstabber.proc');
    close(proc.perSecond, 85 / 6);
    close(src(r, 'upgrade_weapon_backstabber.wound').perUse, 85);
    close(r.summary.fullComboDamage, 85);
    close(src(r, 'weapon').perHit.final, 5.26 * 1.12 * 1.06);
    // ProcRadius 8 m is inclusive (PA2); beyond it the wound and the debuff are off.
    const far = run('hero_haze', ['upgrade_weapon_backstabber'], { combat: { distanceMeters: 8.01, headshotRate: 0 } });
    expect(far.sources.find((x) => x.id === 'upgrade_weapon_backstabber.proc')).toBeUndefined();
    close(src(far, 'weapon').perHit.final, 5.26 * 1.12);
  });

  // ---- Express Shot, page rev 204451 ----
  it('upgrade_express_shot: one empowered extra bullet per 8 s; bonus adds with weapon damage %; cannot crit', () => {
    // W = innate 8% + investment 18% (3200) = 26%. Normal hit = 5.26 x 1.26 = 6.6276.
    // Extra bullet = a normal hit + ProcBaseAttackDamagePercent 125% of base bullet = 6.6276 + 6.575 = 13.2026 = 5.26 x (1 + 0.26 + 1.25).
    // Rate = min(9.5238, 1/8) = 0.125 per row.
    const r = run('hero_haze', ['upgrade_express_shot'], { combat: { distanceMeters: 0, headshotRate: 1 } });
    const hit = src(r, 'upgrade_express_shot.proc');
    const bonus = src(r, 'upgrade_express_shot.bonus');
    close(hit.perHit.final, 5.26 * 1.26);
    close(bonus.perHit.final, 5.26 * 1.25);
    close((hit.perSecond ?? 0) + (bonus.perSecond ?? 0), 0.125 * 5.26 * 2.51);
    expect(hit.approximate && bonus.approximate).toBe(true);
    expect(hit.assumptions).toContain('A40');
    // At 10 boons: base bullet 5.26 + 10 x 0.143 = 6.69; ProcBaseAttackDamagePercent = 125 + 2 x 10 = 145 (boon scaling, A15).
    const r10 = run('hero_haze', ['upgrade_express_shot'], { boons: 10 });
    close(src(r10, 'upgrade_express_shot.proc').perHit.final + src(r10, 'upgrade_express_shot.bonus').perHit.final, 6.69 * (1 + 0.26 + 1.45));
  });

  // ---- Tesla Bullets, page rev 245434 ----
  it('upgrade_chain_lightning: shock with the page rate formula; jumps are extra targets', () => {
    // Hit = DamagePerChain 33 (+0.19 x SP 0). Chance 15%, ProcCooldown 0.2 s, 9.5238 hits/s.
    // Page: rate = 9.5238 / floor(9.5238 x 0.2 + 1/0.15) = 9.5238 / floor(1.90476 + 6.66667 = 8.571) = 9.5238 / 8 = 1.190475 -> x 33 = 39.2857.
    // ChainCount 4 = most extra targets (A41), each 33 (BonusPerChain equals DamagePerChain today).
    expect(itemProp('upgrade_chain_lightning', 'BonusPerChain')).toBe(itemProp('upgrade_chain_lightning', 'DamagePerChain'));
    const r = run('hero_haze', ['upgrade_chain_lightning']);
    const s = src(r, 'upgrade_chain_lightning.proc');
    close(s.perHit.final, 33);
    close(s.perSecond, (HAZE_HPS / 8) * 33);
    expect(s.extraTargets).toEqual({ count: 4, perTarget: 33 });
    close(r.summary.procDps, (HAZE_HPS / 8) * 33);
    expect(s.assumptions).toContain('A41');
    // Falloff applies to the shock (page): at 32.995 m the scale is 0.55 (halfway from 19.99 to 46 m: 1 - 0.9 x 0.5 = 0.55).
    const far = run('hero_haze', ['upgrade_chain_lightning'], { combat: { distanceMeters: 32.995, headshotRate: 0 } });
    close(src(far, 'upgrade_chain_lightning.proc').perHit.final, 33 * 0.55);
  });

  // ---- Toxic Bullets, page rev 218362 ----
  it('upgrade_toxic_bullets: build-up per shot (falloff-reduced) then a max-health bleed of 8 ticks x 0.95%', () => {
    // Build-up 1.28% per shot x hero ProcBuildUpRateScale 1 (A42) -> ceil(100 / 1.28) = ceil(78.125) = 79 shots.
    // Bleed (Q1: the data, not the page's stale 6 x 1.2%): 1.9%/s of 2500 = 47.5/s for 4 s at 0.5 s = 8 ticks x 23.75 = 190 (7.6%).
    // Final review (M37, controller ruling): later shots on a bleeding enemy refresh the bleed (page, "Buildup Per Shot"), so while firing
    // it stays up and the build-up row is the bleed's own per second: 190 / 4 s = 47.5 (was min(9.5238 / 79, 1/4) x 190 = 22.9053).
    const r = run('hero_haze', ['upgrade_toxic_bullets']);
    const bu = src(r, 'upgrade_toxic_bullets.meter');
    const bleed = src(r, 'upgrade_toxic_bullets.bleed');
    expect(bu.shotsToTrigger).toBe(79);
    close(bleed.perUse, 190);
    expect(bleed.hitsPerUse).toBe(8);
    close(bleed.perHit.final, 23.75);
    close(bu.perSecond, 47.5);
    // sustained = 47.5 x min(1, (25 / 9.5238 + 4) / (25 / 9.5238 + 2.35)) = 47.5 x min(1, 1.3316) = 47.5
    close(bu.sustainedPerSecond, 47.5);
    close(r.summary.procDps, 47.5);
    close(r.summary.procSustainedDps, 47.5);
    expect(bu.assumptions).toContain('A42');
    expect(bu.approximate).toBe(true);
    // Falloff reduces the build-up (page): at 32.995 m 1.28 x 0.55 = 0.704% per shot -> ceil(142.05) = 143 shots; the bleed is unchanged.
    const far = run('hero_haze', ['upgrade_toxic_bullets'], { combat: { distanceMeters: 32.995, headshotRate: 0 } });
    expect(src(far, 'upgrade_toxic_bullets.meter').shotsToTrigger).toBe(143);
    close(src(far, 'upgrade_toxic_bullets.bleed').perUse, 190);
  });

  // ---- Capacitor, page rev 241876 ----
  it('upgrade_capacitor: Tesla-style shock on the page rate, plus a 100 damage active once in the combo', () => {
    // Hero Forge (spin-up): 11.9048 x 1.05 (BonusFireRate 5%) = 12.5 hits/s. Chance 20%, ProcCooldown 0.2 s.
    // Page: 12.5 / floor(12.5 x 0.2 + 1/0.2) = 12.5 / floor(2.5 + 5 = 7.5) = 12.5 / 7 = 1.785714 procs/s x 37 = 66.0714.
    const r = run('hero_forge', ['upgrade_capacitor']);
    const s = src(r, 'upgrade_capacitor.proc');
    close(s.perHit.final, 37);
    close(s.perSecond, (12.5 / 7) * 37);
    expect(s.extraTargets).toEqual({ count: 6, perTarget: 37 });
    // Active: Damage 100 spirit, 40 s cooldown -> sustained 100 / 40 = 2.5; counted once in the combo.
    const a = src(r, 'upgrade_capacitor.active');
    close(a.perUse, 100);
    close(a.sustainedPerSecond, 2.5);
    // fullComboDamage: one shock trigger (37) plus the active once (100) = 137 (spec §6.1.7; engine M15, Task 13).
    close(run('hero_forge', ['upgrade_capacitor'], { abilities: LOCKED as never }).summary.fullComboDamage, 137);
  });

  // ---- Lucky Shot, page rev 238850 ----
  it('upgrade_critshot: 25% of bullets add a copy of their own non-crit damage', () => {
    // Weapon damage = 5.26 x (1 + 0.54) = 8.1004 (6400 investment). Bonus = 100% of that, no crit even at a 100% headshot rate.
    // Rate (A11) = 9.5238 x 25% = 2.38095 per second -> 19.2866 per second; the page: "on average a 1.25x multiplier".
    const r = run('hero_haze', ['upgrade_critshot'], { combat: { distanceMeters: 0, headshotRate: 1 } });
    const s = src(r, 'upgrade_critshot.proc');
    close(s.perHit.final, 5.26 * 1.54);
    close(s.perSecond, HAZE_HPS * 0.25 * 5.26 * 1.54);
    expect(s.assumptions).toContain('A30');
  });

  // ---- Ricochet, page rev 241902 ----
  it('upgrade_ricochet: 65% bounces to 2 extra targets; the main target takes nothing extra', () => {
    // Hit after amps = 5.26 x 1.54 (6400) = 8.1004; bounce = 65% = 5.26526 each, 2 targets, no headshots on bounces.
    const r = run('hero_haze', ['upgrade_ricochet'], { combat: { distanceMeters: 0, headshotRate: 1 } });
    const s = src(r, 'upgrade_ricochet.proc');
    expect(s.perHit.final).toBe(0);
    expect(s.perUse).toBe(0);
    expect(s.extraTargets?.count).toBe(2);
    close(s.extraTargets?.perTarget ?? 0, 0.65 * 5.26 * 1.54);
    close(r.summary.procDps, 0);
    // Bounces fall off with distance like the bullet: 0.55 at 32.995 m.
    const far = run('hero_haze', ['upgrade_ricochet'], { combat: { distanceMeters: 32.995, headshotRate: 0 } });
    close(src(far, 'upgrade_ricochet.proc').extraTargets?.perTarget ?? 0, 0.65 * 5.26 * 1.54 * 0.55);
  });

  // ---- Mystic Burst, page rev 218807 ----
  it('upgrade_magic_burst: once per charge-up when an ability hit reaches 80 base damage', () => {
    // Inferno, only Concussive Combustion unlocked: SP = 7 (800 investment); Damage = 125 + 0.974938 x 7 = 131.8246 >= 80 -> qualifies.
    // Mystic Burst adds Damage 40 once (charge-up item, A25). Combo = 131.8246 + 40.
    const r = run('hero_inferno', ['upgrade_magic_burst'], { abilities: ['locked', 'locked', 'locked', 0] });
    const s = src(r, 'upgrade_magic_burst.proc');
    close(s.perUse, 40);
    expect(s.hitsPerUse).toBe(1);
    close(r.summary.fullComboDamage, 125 + 0.974938 * 7 + 40);
    // With the ultimate locked nothing reaches 80 (Napalm 40 + 0.6 x 7 = 44.2): no bonus.
    const none = run('hero_inferno', ['upgrade_magic_burst'], { abilities: [0, 'locked', 'locked', 'locked'] });
    expect(src(none, 'upgrade_magic_burst.proc').perUse).toBe(0);
    close(none.summary.fullComboDamage, 40 + 0.6 * 7);
  });

  // ---- Spirit Strike, page rev 204555 ----
  it('upgrade_acolytes_glove: melee proc spirit damage and a spirit-resist debuff (toggle, default on)', () => {
    // SP = 7. SpiritDamage = 40 + 0.372 x 7 = 42.604. Debuff TechArmorDamageReduction 6% -> spirit damage takes x1.06 -> 45.16024.
    const r = run('hero_inferno', ['upgrade_acolytes_glove'], { abilities: LOCKED as never });
    close(src(r, 'upgrade_acolytes_glove.proc').perHit.final, 42.604 * 1.06);
    close(r.summary.fullComboDamage, 42.604 * 1.06); // PA6: counted once
    // Debuff off: the bare 42.604; it also lowers Napalm (40 + 0.6 x 7 = 44.2) by 6% when on.
    const off = run('hero_inferno', ['upgrade_acolytes_glove'], { abilities: LOCKED as never, conditions: { 'item.upgrade_acolytes_glove.debuff': false } });
    close(src(off, 'upgrade_acolytes_glove.proc').perHit.final, 42.604);
    const on = run('hero_inferno', ['upgrade_acolytes_glove']);
    close(src(on, 'ability_incendiary_projectile.damage').perHit.final, 44.2 * 1.06);
    expect(src(r, 'upgrade_acolytes_glove.proc').perSecond).toBeNull();
  });

  // ---- Spirit Snatch, page rev 241715 ----
  it('upgrade_spirit_snatch: melee proc, spirit-resist steal 12% and +25 spirit power (toggle, default on)', () => {
    // SP = 19 (3200 investment) + 25 (TechPowerGain) = 44. SpiritDamage = 50 + 0.84 x 44 = 86.96; debuff 12% -> x1.12 = 97.3952.
    const r = run('hero_inferno', ['upgrade_spirit_snatch'], { abilities: LOCKED as never });
    close(src(r, 'upgrade_spirit_snatch.proc').perHit.final, 86.96 * 1.12);
    // Steal off: SP = 19 -> 50 + 0.84 x 19 = 65.96, no debuff.
    const off = run('hero_inferno', ['upgrade_spirit_snatch'], { abilities: LOCKED as never, conditions: { 'item.upgrade_spirit_snatch.steal': false } });
    close(src(off, 'upgrade_spirit_snatch.proc').perHit.final, 65.96);
    expect(src(off, 'upgrade_spirit_snatch.proc').assumptions).toContain('A47');
  });

  // ---- Tankbuster, page rev 218884 ----
  it('upgrade_magic_shock: flat 40 + 7.5% of the health left after the hit, once per charge-up, ignoring spirit resist', () => {
    // Inferno, ultimate at tier 1 (Damage +100): SP = 19, hit = 225 + 0.974938 x 19 = 243.5238 >= 165 -> qualifies.
    // Bonus = 40 flat + 7.5% x (2500 - 243.5238) = 40 + 169.235715 (M33, health after the triggering hit; was 187.5 before it).
    // Combo = 243.5238 + 40 + 169.235715 = 452.759515.
    const ab = ['locked', 'locked', 'locked', 1] as const;
    const hit = 225 + 0.974938 * 19;
    const r = run('hero_inferno', ['upgrade_magic_shock'], { abilities: ab as never });
    close(src(r, 'upgrade_magic_shock.proc').perUse, 40);
    close(src(r, 'upgrade_magic_shock.current_health').perUse, 0.075 * (2500 - hit));
    close(src(r, 'upgrade_magic_shock.current_health').perUse, 169.235715);
    close(r.summary.fullComboDamage, hit + 40 + 0.075 * (2500 - hit));
    // Against 50% spirit resist the ability halves (121.7619, the final damage) but the threshold uses the pre-resist hit, and
    // Tankbuster ignores resist: 7.5% x (2500 - 121.7619) = 178.37..., combo = 121.7619 + 40 + 178.3678.
    const res = run('hero_inferno', ['upgrade_magic_shock'], { abilities: ab as never, target: { spiritResistPct: 50 } as never });
    close(res.summary.fullComboDamage, hit * 0.5 + 40 + 0.075 * (2500 - hit * 0.5));
    // ReProcLockoutTime (5 s) is shorter than the 14 s charge-up, so the charge-up sets the proc cadence (once per combo).
    expect(itemProp('upgrade_magic_shock', 'ReProcLockoutTime')).toBeLessThan(itemProp('upgrade_magic_shock', 'AbilityCooldown'));
    // Health below 100%: 40% health = 1000 -> 7.5% x (1000 - 243.5238) = 56.735715.
    const low = run('hero_inferno', ['upgrade_magic_shock'], { abilities: ab as never, target: { currentHealthPct: 40 } as never });
    close(src(low, 'upgrade_magic_shock.current_health').perUse, 0.075 * (1000 - hit));
    // A46 is narrowed away: the profile no longer relies on it
    expect(src(r, 'upgrade_magic_shock.current_health').assumptions).not.toContain('A46');
    expect(registry.items['upgrade_magic_shock']!.damage.find((d) => d.id === 'current_health')).toMatchObject({ afterTrigger: true });
  });

  // ---- Spirit Burn, rev 204546 (E12 accumulating trigger, M34, A120) ----
  it('upgrade_spirit_burn: explosion and burn once per combo when the combined spirit ability damage reaches 500', () => {
    // Inferno, Afterburn locked. Spirit investment 6400 -> 45 SP.
    //   Incendiary 40 + 0.6 x 45 = 67; Flame Dash 30 + 0.7 x 45 = 61.5 dps, 6 ticks x 0.5 s = 184.5; Fire Bomb 125 + 0.974938 x 45 = 168.87221.
    //   Sum = 420.37221 < DamageThreshold 500: no proc, combo = 420.37221 (no explosion, no burn).
    const ab = [0, 0, 'locked', 0] as const;
    const miss = run('hero_inferno', ['upgrade_spirit_burn'], { abilities: ab as never });
    close(miss.summary.fullComboDamage, 67 + 184.5 + 125 + 0.974938 * 45);
    expect(src(miss, 'upgrade_spirit_burn.proc').hitsPerUse).toBe(0);
    // The target is parried (+25% multiplicative on everything): sum = 420.37221 x 1.25 = 525.4652625 >= 500, so it fires once.
    //   Explosion 50 x 1.25 = 62.5; burn (24 + 0.06 x 45) = 26.7 dps x 1.25 = 33.375, 14 ticks (7 s / 0.5 s) x 0.5 s = 233.625.
    //   Combo = 525.4652625 + 62.5 + 233.625 = 821.5902625.
    const hit = run('hero_inferno', ['upgrade_spirit_burn'], { abilities: ab as never, conditions: { 'global.target_parried': true } });
    close(hit.summary.fullComboDamage, 525.4652625 + 62.5 + 233.625);
    close(src(hit, 'upgrade_spirit_burn.explosion').perUse, 62.5);
    close(src(hit, 'upgrade_spirit_burn.burn').perUse, 233.625);
    const p = src(hit, 'upgrade_spirit_burn.proc');
    expect(p.hitsPerUse).toBe(1);
    expect(p.assumptions).toContain('A120');
    expect(p.approximate).toBe(true);
    // The item's own damage is not summed: explosion + burn (295.5 even before amps) never help it reach the threshold.
    // Per-target cooldown and window are the item's own props.
    expect(itemProp('upgrade_spirit_burn', 'ImmunityDuration')).toBe(20);
    expect(itemProp('upgrade_spirit_burn', 'DamageThresholdDuration')).toBe(5);
    expect(itemProp('upgrade_spirit_burn', 'DamageThreshold')).toBe(500);
  });

  // ---- Siphon Bullets, page rev 246734 ----
  it('upgrade_siphon_bullets: 2.5% of max health per proc, once per 1.2 s, ignoring resist and amps, with falloff', () => {
    // 2.5% x 2500 = 62.5 per proc. Rate = min(9.5238, 1 / 1.2) = 0.83333 -> 52.0833 per second.
    const r = run('hero_haze', ['upgrade_siphon_bullets'], { target: { spiritResistPct: 50, bulletResistPct: 50 } as never });
    close(src(r, 'upgrade_siphon_bullets.steal').perUse, 62.5);
    close(src(r, 'upgrade_siphon_bullets.proc').perSecond, 62.5 / 1.2);
    close(r.summary.procDps, 62.5 / 1.2);
    // Falloff: 0.55 at 32.995 m -> 34.375 per proc.
    const far = run('hero_haze', ['upgrade_siphon_bullets'], { combat: { distanceMeters: 32.995, headshotRate: 0 } });
    close(src(far, 'upgrade_siphon_bullets.steal').perUse, 34.375);
  });

  // ---- Armor Piercer, page rev 204412 ----
  it('upgrade_aprounds: 60% of bullets ignore bullet resist (expected value)', () => {
    // Weapon damage = 5.26 x (1 + 0.08 + 0.54) = 8.5212. Target bullet resist 50%, no shred:
    // normal x0.5, proc x1 (resist ignored, no shred): 0.4 x 0.5 + 0.6 x 1 = 0.8 -> 6.81696.
    const r = run('hero_haze', ['upgrade_aprounds'], { target: { bulletResistPct: 50 } as never });
    const w = src(r, 'weapon');
    close(w.perHit.final, 5.26 * 1.62 * 0.8);
    expect(w.assumptions).toContain('A27');
    // With Stalker's 6% shred (owned too, target at 8 m) the proc form is 1 + 0.06 = 1.06 and the normal form 1 - (0.5 - 0.06) = 0.56:
    // 0.4 x 0.56 + 0.6 x 1.06 = 0.86. Weapon damage = 8 + 62 (8000 spent on weapon items) = 70% -> 5.26 x 1.7 x 0.86.
    const both = run('hero_haze', ['upgrade_aprounds', 'upgrade_weapon_backstabber'], { target: { bulletResistPct: 50 } as never, combat: { distanceMeters: 8, headshotRate: 0 } });
    close(src(both, 'weapon').perHit.final, 5.26 * 1.7 * 0.86);
  });

  // ---- required cross-item tests ----
  it('proc rate is capped by cooldown and uses the triggering weapon\'s hit rate', () => {
    // Mystic Shot (8 s cooldown, 100% chance): the cooldown binds on every weapon, rate 0.125 per second.
    for (const hero of ['hero_haze', 'hero_forge', 'hero_shiv']) {
      const r = run(hero, ['upgrade_crackshot']);
      const s = src(r, 'upgrade_crackshot.proc');
      close((s.perSecond ?? 0) / s.perHit.final, 0.125, 6);
    }
    // Lucky Shot (no cooldown, 25%): rate = 25% of the weapon's hit rate.
    // Forge (spin-up) fires at max spin 11.904762/s; Shiv's primary is 1.8141 x 6 pellets = 10.8846/s (alt fire not used).
    const lucky = (hero: string) => { const s = src(run(hero, ['upgrade_critshot']), 'upgrade_critshot.proc'); return (s.perSecond ?? 0) / s.perHit.final; };
    close(lucky('hero_haze'), HAZE_HPS * 0.25, 6);
    close(lucky('hero_forge'), 11.904761904761903 * 0.25, 6);
    close(lucky('hero_shiv'), SHIV_HPS * 0.25, 6);
    // Tesla (page formula, cooldown 0.2 s, 15%): rate = hps / floor(hps x 0.2 + 1/0.15).
    // Haze 9.5238 / floor(8.571) = 9.5238 / 8; Forge 11.904762 / floor(2.38095 + 6.66667 = 9.0476) = 11.904762 / 9;
    // Shiv 10.8846 / floor(2.17692 + 6.66667 = 8.8436) = 10.8846 / 8 (not the alt fire's 9.5238 / 8).
    const tesla = (hero: string) => { const s = src(run(hero, ['upgrade_chain_lightning']), 'upgrade_chain_lightning.proc'); return (s.perSecond ?? 0) / s.perHit.final; };
    close(tesla('hero_haze'), HAZE_HPS / 8, 6);
    close(tesla('hero_forge'), FORGE_HPS / 9, 6);
    close(tesla('hero_shiv'), SHIV_HPS / 8, 6);
    // The page rate is below A11's min(hps x chance, 1 / cooldown): Haze 9.5238 x 0.15 = 1.4286 > 1.19.
    expect(tesla('hero_haze')).toBeLessThan(HAZE_HPS * 0.15);
  });

  it('upgraded item\'s effect comes only from the owned item', () => {
    // Tankbuster (upgrades Mystic Burst) owned alone: only its own rows, with its own values (Damage 40, 165 threshold); none of Mystic Burst's.
    const ab = ['locked', 'locked', 'locked', 1] as const;
    const alone = run('hero_inferno', ['upgrade_magic_shock'], { abilities: ab as never });
    expect(alone.sources.filter((x) => x.id.startsWith('upgrade_magic_burst.'))).toHaveLength(0);
    close(src(alone, 'upgrade_magic_shock.proc').perUse, itemProp('upgrade_magic_shock', 'Damage'));
    // Capacitor owned alone: no Tesla Bullets row; its shock is Capacitor's own 37, not Tesla's 33.
    const cap = run('hero_haze', ['upgrade_capacitor']);
    expect(cap.sources.filter((x) => x.id.startsWith('upgrade_chain_lightning.'))).toHaveLength(0);
    close(src(cap, 'upgrade_capacitor.proc').perHit.final, 37);
    // Owning both pairs adds the two items' rows independently (components are separate items).
    const both = run('hero_haze', ['upgrade_capacitor', 'upgrade_chain_lightning']);
    close(src(both, 'upgrade_chain_lightning.proc').perHit.final, 33);
    close(src(both, 'upgrade_capacitor.proc').perHit.final, 37);
  });
});
