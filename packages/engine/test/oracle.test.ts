import { describe, expect, it } from 'vitest';
import { computeBuild } from '../src/index.ts';
import { build, hasDataset, loadDataset, near } from './helpers.ts';

/**
 * Heroes the engine cannot match from the dataset fields. `it.fails` documents them and
 * flips to a failure when the data or engine is fixed.
 */
const KNOWN_MISMATCH: Record<string, string> = {
  // None: Forge/Frank need `weapon.spin` in the dataset (M4); Warden is fixed by A8.
};

describe.skipIf(!hasDataset)('oracle: every hero', () => {
  const ds = hasDataset ? loadDataset() : (undefined as never);
  const heroes = hasDataset ? ds.heroes : [];
  for (const h of heroes) {
    const check = () => {
      for (const boons of [0, 10, 35]) {
        const r = computeBuild(ds, build(h.key, { boons, abilities: ['locked', 'locked', 'locked', 'locked'] }));
        const w = r.sources.find((s) => s.id === 'weapon')!;
        // The oracle also grows with spirit power (spiritScaling.oracle*), SP = perBoon.spiritPower x boons with no items.
        const sp = h.perBoon.spiritPower * boons;
        let dps = h.weapon.oracle.dps + h.perBoon.oracleDps * boons + h.spiritScaling.oracleDps * sp;
        if (h.spiritScaling.roundsPerSecond !== 0) {
          // Warden: bullet damage and rate both grow, so the linear oracle projection drifts by the cross term
          // (2.6% at 35 boons). Compare against the exact product, after checking the linear form at <= 10 boons.
          const w0 = h.weapon;
          const exact = (w0.bulletDamage + h.perBoon.bulletDamage * boons) * (w0.roundsPerSecond + h.spiritScaling.roundsPerSecond * sp) * (w0.hitOnceAcrossAllBullets ? 1 : w0.bulletsPerShot);
          if (boons <= 10) expect(near(exact, dps, 0.005)).toBe(true);
          dps = exact;
        }
        expect(near(w.perSecond!, dps, 0.005), `${h.key}@${boons} dps ${w.perSecond} vs ${dps}`).toBe(true);
        const sus = h.weapon.oracle.sustainedDps + h.perBoon.oracleSustainedDps * boons + h.spiritScaling.oracleSustainedDps * sp;
        const ss = h.spiritScaling;
        const spiritScaledSustained = ss.clipSize !== 0 || ss.roundsPerSecond !== 0 || ss.fireRatePct !== 0;
        // A8 heroes (clip floor / rate scaling): sustained is only asserted at 0 boons, as the spec allows.
        if (!spiritScaledSustained || boons === 0) {
          expect(near(w.sustainedPerSecond!, sus, 0.005), `${h.key}@${boons} sustained ${w.sustainedPerSecond} vs ${sus}`).toBe(true);
        }
      }
    };
    const reason = KNOWN_MISMATCH[h.key] ?? (h.key === 'hero_forge' || h.key === 'hero_frank' ? (h.weapon.spin ? undefined : 'dataset has no weapon.spin yet') : undefined);
    if (reason) it.fails(`${h.key} KNOWN MISMATCH: ${reason}`, check);
    else it(`${h.key} no items`, check);
  }
});
