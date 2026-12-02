# Ability pass Stage 2: Best build before and after

Task 8 of docs/plans/2026-12-03-ability-pass-stage2.md. "Before" is main at fe292e4 (Stage 1 merged, no Stage 2 engine or
curation), run in the `s2-b23` worktree; "after" is branch `ability-stage2` with the Stage 2 engine, the three curation batches,
the Task 8 rulings (S17–S24) and the regenerated dataset. The same throwaway script ran against both checkouts (each its own
optimiser, engine and `data/dataset.json`); it is not kept.

**Settings** (the Best build tab's defaults): Full souls (48,600), measure fight damage over 10 s, at least 3 green items,
default target (2,500 health at 100%, no resists, distance 0, no headshots, 1.5 s ground stay, every condition at its
default), bullet share 0.5, no locks or excludes, the web's 10 s budget (`timeLimitMs` 10,000) per run. Build type Any scores
the total, Gun the gun class and Spirit the spirit class (M43). "Abilities share" is the hero's own ability rows over the
build's fight total. Every ability ends at T3 in every run, before and after.

| Hero | Build type | Score before | Score after | Change | Abilities share before | after | Proven before / after |
|---|---|---|---|---|---|---|---|
| Seven | Any | 21,159 | 21,403 | +1.2% | 2.2% | 3.3% | no / no (gap 605.2% / 589.9%) |
| Seven | Gun | 20,689 | 20,689 | +0.0% | 2.2% | 3.3% | no / no (gap 496.4% / 496.4%) |
| Seven | Spirit | 12,131 | 12,932 | +6.6% | 58.2% | 60.8% | no / no (gap 170.2% / 141.6%) |
| Lady Geist | Any | 25,011 | 25,011 | +0.0% | 84.8% | 84.8% | no / no (gap 608% / 608%) |
| Lady Geist | Gun | 21,275 | 21,275 | +0.0% | 11.1% | 11.1% | no / no (gap 378% / 378%) |
| Lady Geist | Spirit | 25,287 | 25,287 | +0.0% | 83.9% | 83.9% | no / no (gap 206.4% / 206.4%) |
| Celeste | Any | 15,790 | 16,089 | +1.9% | 3.3% | 5.1% | no / no (gap 511.4% / 513.1%) |
| Celeste | Gun | 15,270 | 15,270 | +0.0% | 3.3% | 5.1% | no / no (gap 434.5% / 434.5%) |
| Celeste | Spirit | 7,650 | 9,379 | +22.6% | 23.3% | 47.0% | no / no (gap 204.8% / 170.9%) |
| Bebop | Any | 28,243 | 28,578 | +1.2% | 84.8% | 85.0% | no / no (gap 558% / 583.8%) |
| Bebop | Gun | 19,854 | 19,854 | +0.0% | 2.2% | 5.5% | no / no (gap 579.5% / 579.5%) |
| Bebop | Spirit | 28,243 | 28,578 | +1.2% | 84.8% | 85.0% | no / no (gap 99% / 134.6%) |
| Billy | Any | 19,867 | 19,950 | +0.4% | 2.7% | 10.3% | no / no (gap 627.2% / 617%) |
| Billy | Gun | 19,360 | 19,360 | +0.0% | 2.4% | 2.4% | no / no (gap 512.2% / 512.2%) |
| Billy | Spirit | 8,647 | 9,316 | +7.7% | 37.1% | 42.8% | no / no (gap 263.4% / 261.2%) |
| Viscous | Any | 19,794 | 21,907 | +10.7% | 2.4% | 17.6% | no / no (gap 537.3% / 545.3%) |
| Viscous | Gun | 19,317 | 19,317 | +0.0% | 2.4% | 9.4% | no / no (gap 453% / 453%) |
| Viscous | Spirit | 7,656 | 8,065 | +5.4% | 33.1% | 41.7% | no / no (gap 276.3% / 445.9%) |
| Yamato | Any | 24,884 | 25,767 | +3.5% | 0.7% | 4.1% | no / no (gap 746.2% / 732.6%) |
| Yamato | Gun | 24,699 | 24,699 | +0.0% | 0.7% | 4.1% | no / no (gap 610.1% / 610.1%) |
| Yamato | Spirit | 10,220 | 10,431 | +2.1% | 49.8% | 51.9% | no / no (gap 327.4% / 356.8%) |
| Venator | Any | 22,885 | 24,506 | +7.1% | 1.2% | 7.7% | no / no (gap 539.8% / 559.9%) |
| Venator | Gun | 22,620 | 22,620 | +0.0% | 1.2% | 7.7% | no / no (gap 485.9% / 485.9%) |
| Venator | Spirit | 6,637 | 9,285 | +39.9% | 16.6% | 43.9% | no / no (gap 215.4% / 286.6%) |
| Vyper | Any | 27,684 | 27,886 | +0.7% | 1.3% | 2.0% | no / no (gap 533.6% / 516.3%) |
| Vyper | Gun | 27,324 | 27,324 | +0.0% | 1.3% | 2.0% | no / no (gap 468.5% / 468.5%) |
| Vyper | Spirit | 7,669 | 8,804 | +14.8% | 23.5% | 32.1% | no / no (gap 264.6% / 177.5%) |
| McGinnis | Any | 25,518 | 26,173 | +2.6% | 0.6% | 3.1% | no / no (gap 584.7% / 584.5%) |
| McGinnis | Gun | 25,354 | 25,354 | +0.0% | 0.6% | 3.1% | no / no (gap 534.5% / 534.5%) |
| McGinnis | Spirit | 6,226 | 9,129 | +46.6% | 12.0% | 37.3% | no / no (gap 236.2% / 180.7%) |
| Shiv | Any | 22,000 | 22,590 | +2.7% | 3.8% | 6.4% | no / no (gap 645.3% / 627%) |
| Shiv | Gun | 21,155 | 21,155 | +0.0% | 3.8% | 6.4% | no / no (gap 567.2% / 567.2%) |
| Shiv | Spirit | 8,559 | 10,596 | +23.8% | 30.4% | 53.8% | no / no (gap 246.6% / 183.8%) |
| Paradox | Any | 22,143 | 22,541 | +1.8% | 0.8% | 2.5% | no / no (gap 595.5% / 595.7%) |
| Paradox | Gun | 21,634 | 21,634 | +0.0% | 1.0% | 2.6% | no / no (gap 546.5% / 546.5%) |
| Paradox | Spirit | 6,981 | 7,180 | +2.9% | 21.5% | 23.4% | no / no (gap 217% / 247.4%) |
No run is proven, before or after: at Full souls the 10 s budget ends with a large gap (the Stage 1 note: proofs are met at
Lane only). Every bound is finite (the M40.1 preconditions hold for all 44 heroes), so the gaps are search time, not a +∞
bound.

## Reading the table

- **Gun scores do not move.** The gun class is the weapon and bullet procs; Stage 2 changes ability rows only. The abilities
  share under Gun still rises where the build's own abilities now count more (charges, melee and weapon parts).
- **Spirit builds gain most where Stage 2 counts new casts or parts:** McGinnis +46.6% (Heavy Barrage is now counted, and Mini
  Turret's T2 charges), Venator +39.9% (Ira Domini, Gutshot, a second Snap Trap charge), Shiv +23.8% (four knives in 10 s from
  T2), Celeste +22.6% (Radiant Daggers' charges), Vyper +14.8% (Screwjab's three daggers; Lethal Venom unchanged at the
  default full-health target), Billy +7.7%, Seven +6.6% (Lightning Ball's second charge), Viscous +5.4% (Puddle Punch).
- **Lady Geist does not change:** Life Drain's T3 charges do not stack on one target (S17) and her other abilities have no
  Stage 2 part.
- **Ira Domini is cast only in Spirit builds.** Its 3.6 s weapon lock (S20) costs more gun damage than its stakes add, so the
  M49 choice leaves it uncast under Any and Gun (Venator's Any score is its Gun build plus the other abilities); under Spirit it
  is cast (stakes, blessed stakes) and the lock costs only the gun class.
- **Charge and heavy melee items appear.** Viscous, Any takes Crushing Fists and Cultist Sacrifice (a bonus charge): Puddle
  Punch now scales with heavy melee at T3 and casts once per charge, and Crushing Fists' heavy melee bonus counts on every
  Puddle Punch cast (A160, an over-count when it is cast more often than the bonus recharges). Billy, Any takes Crushing Fists
  for Bashdown's heavy slam; Billy, Spirit takes Extra Charge (Bashdown's charges); Celeste and Viscous, Spirit take Rapid
  Recharge.

## Builds whose makeup changed

Builds not listed kept the same items; bold entries changed two or more items (with the full list after).

- **Celeste, Spirit:** out Silence Wave, Phantom Strike, Alchemical Fire; in Rapid Recharge, Healing Nova, Boundless Spirit. After: Cold Front, Enchanter's Emblem, Spirit Sap, Rapid Recharge, Decay, Spirit Snatch, Torment Pulse, Scourge, Escalating Exposure, Infuser, Healing Nova, Boundless Spirit.
- **Billy, Any:** out Glass Cannon, Hunter's Aura, Bullet Resist Shredder; in Shadow Weave, Crushing Fists, Active Reload. After: Siphon Bullets, Shadow Weave, Intensifying Magazine, Titanic Magazine, Vampiric Burst, Spellslinger, Battle Vest, Lucky Shot, Crushing Fists, Burst Fire, Hollow Point, Active Reload.
- **Billy, Spirit:** out Cold Front, Improved Spirit, Quicksilver Reload; in Extra Charge, Extra Spirit, Silence Wave. After: Infuser, Phantom Strike, Diviner's Kevlar, Extra Charge, Decay, Escalating Exposure, Torment Pulse, Spirit Snatch, Scourge, Spirit Sap, Extra Spirit, Silence Wave.
- **Viscous, Any:** out Siphon Bullets, Glass Cannon, Hunter's Aura; in Cultist Sacrifice, Crushing Fists, Colossus. After: Active Reload, Kinetic Dash, Battle Vest, Titanic Magazine, Shadow Weave, Hollow Point, Cultist Sacrifice, Lucky Shot, Crushing Fists, Spellslinger, Vampiric Burst, Colossus.
- Viscous, Spirit: Silence Wave → Rapid Recharge (one swap).
- Yamato, Spirit: Alchemical Fire → Shadow Weave (one swap).
- **Venator, Spirit:** out Cold Front, Spirit Sap, Silence Wave, Enchanter's Emblem; in Phantom Strike, Shadow Weave. After: Phantom Strike, Diviner's Kevlar, Infuser, Torment Pulse, Escalating Exposure, Spirit Snatch, Scourge, Alchemical Fire, Shadow Weave, Decay.
- **McGinnis, Spirit:** out Enchanter's Emblem, Alchemical Fire; in Phantom Strike. After: Infuser, Phantom Strike, Diviner's Kevlar, Decay, Escalating Exposure, Torment Pulse, Spirit Snatch, Scourge, Spirit Sap, Cold Front, Silence Wave.
- **Shiv, Spirit:** out Silence Wave, Phantom Strike, Alchemical Fire; in Arcane Surge, Improved Spirit, Infuser. After: Arcane Surge, Cold Front, Improved Spirit, Spirit Sap, Decay, Spirit Snatch, Torment Pulse, Scourge, Diviner's Kevlar, Escalating Exposure, Infuser, Enchanter's Emblem.
