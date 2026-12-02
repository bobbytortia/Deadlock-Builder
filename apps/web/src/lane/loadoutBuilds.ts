/** The most-played community build per partner/enemy hero, from the bundled snapshot (lane-mode spec §7). */
import type { CommunityBuild, CommunityBuildsFile } from '@dbm/schema';
import type { DatasetIndex } from '../data/dataset';

/** The build of `heroId` with the most matches (a build with no stats counts as 0); ties go to the lowest id. */
export function mostPlayedBuild(builds: CommunityBuild[], heroId: number): CommunityBuild | null {
  let best: CommunityBuild | null = null;
  let bestN = -1;
  for (const b of builds) {
    if (b.heroId !== heroId) continue;
    const n = b.stats?.matches ?? 0;
    if (n > bestN || (n === bestN && best !== null && b.id < best.id)) {
      best = b;
      bestN = n;
    }
  }
  return best;
}

/** `LaneRequest.builds` for these hero keys: null for a hero with no build (or an unknown key). */
export function pickLoadoutBuilds(idx: DatasetIndex, builds: CommunityBuild[], heroKeys: string[]): Record<string, CommunityBuild | null> {
  const out: Record<string, CommunityBuild | null> = {};
  for (const k of heroKeys) {
    const h = idx.heroByKey.get(k);
    out[k] = h ? mostPlayedBuild(builds, h.id) : null;
  }
  return out;
}

/** Loads the snapshot (its own lazy chunk) and picks. A failed load gives all-null builds (boons only), never throws. */
export async function loadLoadoutBuilds(idx: DatasetIndex, heroKeys: string[]): Promise<Record<string, CommunityBuild | null>> {
  try {
    const mod = await import('@data/builds.json');
    const file = mod.default as unknown as CommunityBuildsFile;
    return pickLoadoutBuilds(idx, file.builds, heroKeys);
  } catch {
    return pickLoadoutBuilds(idx, [], heroKeys);
  }
}
