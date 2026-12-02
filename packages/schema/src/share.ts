/**
 * Compact build format stored in the URL hash: `#b=<base64url(JSON)>`.
 * It uses numeric hero and item ids (stable across patches) instead of keys, to keep links short.
 * The UI owns encode/decode; this schema validates the decoded JSON, since links are untrusted input.
 */
import { z } from 'zod';
import { STAGE_IDS } from './community.ts';

export const SHARE_VERSION = 1 as const;

/** Ability state in compact form: -1 = locked, 0 = base, 1–3 = tier. */
const CompactAbility = z.number().int().min(-1).max(3);

export const ShareableBuild = z.object({
  v: z.literal(SHARE_VERSION),
  h: z.number().int().positive(), // hero id
  b: z.number().int().min(0).max(35), // boons
  a: z.tuple([CompactAbility, CompactAbility, CompactAbility, CompactAbility]),
  i: z.array(z.number().int().positive()).max(12), // item ids, slot order
  c: z.record(z.string(), z.number().int().nonnegative()).optional(), // conditions; toggles as 0/1
  d: z.number().min(0).max(200).optional(), // distance (m)
  hs: z.number().min(0).max(1).optional(), // headshot rate
  gs: z.number().min(0).max(30).optional(), // time in ground effects (s); absent = 1.5
  /** Target: [maxHealth, currentHealthPct, bulletResistPct, spiritResistPct, meleeResistPct, critReductionPct]. */
  t: z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()]).optional(),
  /** Community build reference: build id, version, stage the build was viewed at. */
  cb: z.object({ id: z.number().int().positive(), v: z.number().int().positive(), s: z.enum(STAGE_IDS) }).optional(),
});
export type ShareableBuild = z.infer<typeof ShareableBuild>;

/** Hash payload for the compare view: `#c=<base64url(JSON)>` holding two builds. */
export const ShareableCompare = z.object({ v: z.literal(SHARE_VERSION), l: ShareableBuild, r: ShareableBuild });
export type ShareableCompare = z.infer<typeof ShareableCompare>;
