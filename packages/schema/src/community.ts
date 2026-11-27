/** Community builds (docs/specs/community-builds.md §5.2). Personal fields are never stored, so schemas are strict. */
import { z } from 'zod';

export const STAGE_IDS = ['lane', 'early', 'mid', 'late', 'full'] as const;
export type StageId = (typeof STAGE_IDS)[number];

export const BuildStats = z
  .object({ matches: z.number().int().nonnegative(), wins: z.number().int().nonnegative(), windowDays: z.number().int().nonnegative() })
  .strict();
export type BuildStats = z.infer<typeof BuildStats>;

export const CommunityBuild = z
  .object({
    id: z.number().int().positive(),
    version: z.number().int().positive(),
    heroId: z.number().int(),
    name: z.string().max(80),
    description: z.string().max(500).nullable(),
    language: z.number().int().nonnegative(),
    updatedAt: z.string().datetime(),
    favorites: z.number().int().nonnegative(),
    stats: BuildStats.nullable(),
    categories: z.array(
      z
        .object({
          name: z.string().max(80),
          optional: z.boolean(),
          items: z.array(
            z
              .object({
                itemId: z.number().int(),
                imbueAbilityId: z.number().int().nullable(),
                annotation: z.string().max(200).nullable(),
              })
              .strict(),
          ),
        })
        .strict(),
    ),
    abilityOrder: z.array(
      z.object({ abilityId: z.number().int(), kind: z.enum(['unlock', 'upgrade']) }).strict(),
    ),
  })
  .strict();
export type CommunityBuild = z.infer<typeof CommunityBuild>;

export const CommunityBuildsFile = z
  .object({
    meta: z
      .object({ fetchedAt: z.string().datetime(), windowDays: z.literal(14), source: z.literal('deadlock-api') })
      .strict(),
    builds: z.array(CommunityBuild),
  })
  .strict()
  .superRefine((f, ctx) => {
    const ids = new Set<number>();
    const perHero = new Map<number, number>();
    for (const b of f.builds) {
      if (ids.has(b.id)) ctx.addIssue({ code: 'custom', message: `duplicate build id: ${b.id}` });
      ids.add(b.id);
      const n = (perHero.get(b.heroId) ?? 0) + 1;
      perHero.set(b.heroId, n);
      if (n === 11) ctx.addIssue({ code: 'custom', message: `more than 10 builds for hero ${b.heroId}` });
    }
  });
export type CommunityBuildsFile = z.infer<typeof CommunityBuildsFile>;
