/** Abilities (spec §5.3). */
import type { Ability, AbilityUpgradeTier, Hero, UpgradeDelta } from '@dbm/schema';
import { autoClassify } from '../auto-classify.ts';
import type { Curation } from '../curation/types.ts';
import { fail, type ReportSink } from '../errors.ts';
import {
  AbilityCardSlotRaw,
  AbilityCardsPage,
  AbilityDataEntry,
  AbilityDataPage,
  AbilityInfoRaw,
  parseRaw,
} from '../raw/index.ts';
import type { Lang } from './lang.ts';
import { normaliseProps, parseDelta, type CardMeta, type CardMetaMap } from './props.ts';
import { cleanText } from './text.ts';

const USAGE_CONDITIONAL = new Set(['ConditionallyApplied', 'ConditionallyEnemyApplied']);

export function metaFrom(p: { Name?: string | null; Type?: string | null; UsageFlags?: string | null }): CardMeta {
  return {
    label: p.Name ? p.Name : null,
    cardType: p.Type ? p.Type : null,
    conditional: p.UsageFlags ? USAGE_CONDITIONAL.has(p.UsageFlags) : false,
  };
}

export function addMeta(map: CardMetaMap, key: string, m: CardMeta) {
  const old = map.get(key);
  if (!old) map.set(key, m);
  else
    map.set(key, {
      label: old.label ?? m.label,
      cardType: old.cardType ?? m.cardType,
      conditional: old.conditional || m.conditional,
    });
}

/** Walk `Info*.Main.Props`, `Info*.Alt`, and every other object section (Headers, Move, Other, Duration, ...). */
export function abilityCardMeta(owner: string, slot: Record<string, unknown>): CardMetaMap {
  const map: CardMetaMap = new Map();
  const infoKeys = Object.keys(slot).filter((k) => /^Info\d+$/.test(k)).sort();
  for (const ik of infoKeys) {
    const info = parseRaw(`AbilityCards ${owner}.${ik}`, AbilityInfoRaw, slot[ik]);
    for (const p of info.Main.Props ?? []) addMeta(map, p.Key, metaFrom(p));
    for (const p of info.Alt ?? []) addMeta(map, p.Key, metaFrom(p));
  }
  for (const [sk, sv] of Object.entries(slot)) {
    if (/^Info\d+$/.test(sk) || sk === 'Upgrades') continue;
    if (typeof sv !== 'object' || sv === null || Array.isArray(sv)) continue;
    for (const [pk, pv] of Object.entries(sv as Record<string, unknown>)) {
      if (typeof pv === 'object' && pv !== null) addMeta(map, pk, metaFrom(pv as Record<string, never>));
    }
  }
  return map;
}

const TIER_COST = [1, 2, 5] as const;

/** The part of an Ability that curation or auto-classification decides. */
export type AbilityModel = Pick<Ability, 'damage' | 'modifiers' | 'conditions' | 'modelStatus' | 'modelNotes' | 'chargesStack'>;

/**
 * An ability's model fields. A curation replaces the automatic classification entirely (its auto rows are dropped, never
 * appended to). `modelStatus` is the curation's own (`no_damage` / `unmodelled`, R3/R4) or `curated`; a `no_damage` or
 * `unmodelled` curation must carry no damage rows or modifiers and must say why in `modelNotes`.
 * Exported so the batch test helper applies curations exactly as the ingest does.
 */
export function abilityModel(
  key: string,
  cur: Curation | undefined,
  auto: () => { damage: Ability['damage']; modelStatus: Ability['modelStatus']; modelNotes: string | null },
): AbilityModel {
  if (!cur) {
    const a = auto();
    return { damage: a.damage, modifiers: [], conditions: [], modelStatus: a.modelStatus, modelNotes: a.modelNotes };
  }
  if (cur.modelStatus !== undefined) {
    if (cur.damage.length || cur.modifiers.length) {
      fail(`${key}: a ${cur.modelStatus} ability curation must have no damage rows or modifiers`);
    }
    if (!cur.modelNotes) fail(`${key}: a ${cur.modelStatus} ability curation needs modelNotes saying why`);
  }
  return {
    damage: structuredClone(cur.damage),
    modifiers: structuredClone(cur.modifiers),
    conditions: structuredClone(cur.conditions),
    modelStatus: cur.modelStatus ?? 'curated',
    modelNotes: cur.modelNotes,
    ...(cur.chargesStack === false ? { chargesStack: false as const } : {}), // M53, S17
  };
}

export interface AbilitiesResult {
  abilities: Ability[];
}

export function normaliseAbilities(
  abilityDataRaw: unknown,
  abilityCardsRaw: unknown,
  heroes: Hero[],
  lang: Lang,
  curation: Record<string, Curation>,
  report: ReportSink,
): AbilitiesResult {
  const data = parseRaw('Data:AbilityData.json', AbilityDataPage, abilityDataRaw);
  const cards = parseRaw('Data:AbilityCards.json', AbilityCardsPage, abilityCardsRaw);
  const abilities: Ability[] = [];

  for (const hero of heroes) {
    const heroCards = cards[hero.key];
    if (!heroCards) {
      fail(`AbilityCards has no entry for ${hero.key}`);
      continue;
    }
    hero.abilityKeys.forEach((key, idx) => {
      const slot = (idx + 1) as 1 | 2 | 3 | 4;
      const entryRaw = data[key];
      if (!entryRaw) return fail(`AbilityData has no entry ${key} (${hero.key} slot ${slot})`);
      const entry = parseRaw(`Data:AbilityData.json ${key}`, AbilityDataEntry, entryRaw);
      const slotRaw = heroCards[String(slot)];
      if (!slotRaw) return fail(`AbilityCards ${hero.key} has no slot ${slot}`);
      const card = parseRaw(`Data:AbilityCards.json ${hero.key}.${slot}`, AbilityCardSlotRaw, slotRaw);
      if (card.Key !== key) fail(`AbilityCards ${hero.key} slot ${slot} is ${card.Key}, expected ${key}`);
      const meta = abilityCardMeta(`${hero.key}.${slot}`, slotRaw as Record<string, unknown>);

      const props = normaliseProps(key, entryRaw, meta, report);

      if (entry.Upgrades.length !== 3) fail(`${key}: expected 3 upgrade tiers, found ${entry.Upgrades.length}`);
      const cardUpgrades = card.Upgrades ?? [];
      const deltaTiers: Array<Record<string, UpgradeDelta>> = entry.Upgrades.map((u) => {
        const d: Record<string, UpgradeDelta> = {};
        for (const [k, v] of Object.entries(u)) {
          const delta = parseDelta(key, k, v);
          if (delta) d[k] = delta;
        }
        return d;
      });
      const tierDesc = (i: number): string | null => {
        const dk = (cardUpgrades[i]?.DescKey as string | undefined) ?? (entry.Upgrades[i]?.DescKey as string | undefined) ?? null;
        if (!dk) return null;
        const t = lang(dk);
        if (t === null) report.unresolvedDescriptions.push({ owner: `${key} T${i + 1}`, descKey: dk });
        return t === null ? null : cleanText(t);
      };
      const upgrades = TIER_COST.map(
        (cost, i): AbilityUpgradeTier => ({
          tier: (i + 1) as 1 | 2 | 3,
          cost,
          deltas: deltaTiers[i] ?? {},
          description: tierDesc(i),
        }),
      ) as Ability['upgrades'];

      const descKey = card.DescKey ?? (slotRaw as Record<string, { DescKey?: string }>).Info1?.DescKey ?? null;
      let description: string | null = null;
      if (descKey) {
        const t = lang(descKey);
        if (t === null) report.unresolvedDescriptions.push({ owner: key, descKey });
        else description = cleanText(t);
      } else report.unresolvedDescriptions.push({ owner: key, descKey: null });

      const cur = curation[key];
      const model = abilityModel(key, cur, () => autoClassify(props, deltaTiers, meta));
      abilities.push({
        id: null, // set by applyApiAbilityIds (api-ids.ts)
        key,
        name: entry.Name,
        heroKey: hero.key,
        slot,
        isUltimate: slot === 4,
        image: `/img/abilities/${key}.png`,
        description,
        props,
        upgrades,
        ...model,
      });
    });
  }
  abilities.sort((a, b) => (a.heroKey === b.heroKey ? a.slot - b.slot : a.heroKey.localeCompare(b.heroKey)));
  return { abilities };
}
