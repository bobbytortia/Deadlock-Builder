/** Normalises deadlock-api community build payloads into the stored `CommunityBuild` shape. Pure; drops all author data. */
import { z } from 'zod';
import type { BuildStats, CommunityBuild } from '@dbm/schema';

export class CommunityDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CommunityDataError';
  }
}

const NAME_MAX = 80;
const DESCRIPTION_MAX = 500;
const CATEGORY_NAME_MAX = 80;
const ANNOTATION_MAX = 200;

/** Optional-category heuristic (spec §6.2, assumption A19). */
const OPTIONAL_RE = /option|situational|alternative|\balt\b|swap|counter|if /i;
export const isOptionalCategory = (name: string): boolean => OPTIONAL_RE.test(name);

// Private schemas of the API shape. Unknown keys (including author fields) are stripped by zod's default object mode.
const ApiMod = z.object({
  ability_id: z.number().int(),
  annotation: z.string().nullish(),
  imbue_target_ability_id: z.number().int().nullish(),
});
const ApiCategory = z.object({ name: z.string(), mods: z.array(ApiMod).nullish() });
const ApiBuild = z.object({
  hero_build: z.object({
    hero_id: z.number().int(),
    hero_build_id: z.number().int(),
    last_updated_timestamp: z.number().int(),
    name: z.string(),
    description: z.string().nullish(),
    language: z.number().int().nonnegative(),
    version: z.number().int(),
    details: z.object({
      mod_categories: z.array(ApiCategory).nullish(),
      ability_order: z
        .object({
          currency_changes: z
            .array(z.object({ ability_id: z.number().int(), currency_type: z.number().int() }))
            .nullish(),
        })
        .nullish(),
    }),
  }),
  num_favorites: z.number().int().nonnegative().nullish(),
});

const ApiStats = z.array(
  z.object({
    hero_build_id: z.number().int(),
    wins: z.number().int().nonnegative(),
    matches: z.number().int().nonnegative(),
  }),
);

const clip = (s: string, max: number): string => s.trim().slice(0, max);

export function normaliseBuild(raw: unknown, stats: BuildStats | null): CommunityBuild | null {
  const p = ApiBuild.safeParse(raw);
  if (!p.success) return null;
  const hb = p.data.hero_build;
  const updatedMs = hb.last_updated_timestamp * 1000;
  if (!Number.isFinite(new Date(updatedMs).getTime())) return null;

  const abilityOrder: CommunityBuild['abilityOrder'] = [];
  // ASSUMPTION(A21): currency_type 2 = ability unlock, 1 = ability upgrade (observed on build 256053).
  for (const c of hb.details.ability_order?.currency_changes ?? []) {
    if (c.currency_type === 2) abilityOrder.push({ abilityId: c.ability_id, kind: 'unlock' });
    else if (c.currency_type === 1) abilityOrder.push({ abilityId: c.ability_id, kind: 'upgrade' });
  }

  return {
    id: hb.hero_build_id,
    version: hb.version,
    heroId: hb.hero_id,
    name: clip(hb.name, NAME_MAX),
    description: hb.description == null ? null : clip(hb.description, DESCRIPTION_MAX),
    language: hb.language,
    updatedAt: new Date(updatedMs).toISOString(),
    favorites: p.data.num_favorites ?? 0,
    stats,
    categories: (hb.details.mod_categories ?? []).map((c) => ({
      name: clip(c.name, CATEGORY_NAME_MAX),
      optional: isOptionalCategory(c.name),
      items: (c.mods ?? []).map((m) => ({
        itemId: m.ability_id,
        imbueAbilityId: m.imbue_target_ability_id ?? null,
        annotation: m.annotation ? m.annotation.slice(0, ANNOTATION_MAX) : null,
      })),
    })),
    abilityOrder,
  };
}

export function topBuildIds(
  rawStats: unknown,
  n = 10,
): Array<{ id: number; stats: Omit<BuildStats, 'windowDays'> }> {
  const p = ApiStats.safeParse(rawStats);
  if (!p.success) throw new CommunityDataError(`unexpected hero-build-stats shape: ${p.error.message.slice(0, 200)}`);
  return [...p.data]
    .sort((a, b) => b.matches - a.matches)
    .slice(0, n)
    .map((r) => ({ id: r.hero_build_id, stats: { matches: r.matches, wins: r.wins } }));
}
