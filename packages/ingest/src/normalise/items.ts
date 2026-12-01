/** Items (spec §5.5). */
import type { Item, ItemActivation, ItemSection, ItemSlot, Modifier } from '@dbm/schema';
import type { Curation } from '../curation/types.ts';
import { fail, type ReportSink } from '../errors.ts';
import { IGNORED_INNATE, STAT_MAP } from '../stat-map.ts';
import { ItemCardsPage, ItemDataPage, ItemInfoRaw, ItemRaw, parseRaw } from '../raw/index.ts';
import { lowerSnake } from '../auto-classify.ts';
import type { Lang } from './lang.ts';
import { addMeta, metaFrom } from './abilities.ts';
import { normaliseProps, type CardMetaMap } from './props.ts';
import { cleanText } from './text.ts';

const SLOT: Record<string, ItemSlot> = { Weapon: 'weapon', Tech: 'spirit', Armor: 'vitality' };
const ACTIVATION: Record<string, ItemActivation> = {
  Passive: 'passive',
  InstantCast: 'active',
  Press: 'active',
  InstantCastToggle: 'toggle',
};
const COSTS = new Set([800, 1600, 3200, 6400]);
const DAMAGE_CARD_TYPES = new Set(['tech_damage', 'bullet_damage', 'melee_damage']);

/** Why an entry is excluded, or null when it is included. A single entry may have several reasons; the first one is used. */
export function exclusionReason(raw: ItemRaw): string | null {
  if (raw.Name === null) return 'unnamed';
  if (raw.IsDisabled) return 'disabled';
  if (raw.StreetBrawl) return 'street_brawl';
  if (raw.Tier === null || ![1, 2, 3, 4].includes(raw.Tier)) return `tier_${raw.Tier}`;
  if (raw.Cost === null || !COSTS.has(raw.Cost)) return `cost_${raw.Cost}`;
  return null;
}

export function normaliseItems(
  itemDataRaw: unknown,
  itemCardsRaw: unknown,
  lang: Lang,
  curation: Record<string, Curation>,
  report: ReportSink,
): { items: Item[] } {
  const data = parseRaw('Data:ItemData.json', ItemDataPage, itemDataRaw);
  const cards = parseRaw('Data:ItemCards.json', ItemCardsPage, itemCardsRaw);

  const included = new Map<string, ItemRaw>();
  for (const [key, v] of Object.entries(data)) {
    const raw = parseRaw(`Data:ItemData.json ${key}`, ItemRaw, v);
    const why = exclusionReason(raw);
    if (why) (report.excludedItems[why] ??= []).push(key);
    else included.set(key, raw);
  }

  const items: Item[] = [];
  for (const [key, raw] of included) {
    const card = cards[key];
    if (!card) {
      fail(`ItemCards has no entry for ${key}`);
      continue;
    }
    const meta: CardMetaMap = new Map();
    const sections: ItemSection[] = [];
    const innateKeys: string[] = [];
    const infoKeys = Object.keys(card)
      .filter((k) => /^Info\d+$/.test(k))
      .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)));
    const sectionPropKeys = new Set<string>();
    for (const ik of infoKeys) {
      const info = parseRaw(`ItemCards ${key}.${ik}`, ItemInfoRaw, card[ik]);
      let type: ItemSection['type'];
      if (info.Type === null) {
        type = 'passive';
        report.nullTypeSections.push({ item: key, section: ik });
      } else type = info.Type.toLowerCase() as ItemSection['type'];
      const propKeys = [...info.Main, ...info.Alt].map((p) => p.Key);
      for (const p of [...info.Main, ...info.Alt]) {
        addMeta(meta, p.Key, metaFrom(p));
        sectionPropKeys.add(p.Key);
      }
      if (type === 'innate') innateKeys.push(...propKeys);
      let description: string | null = null;
      if (info.DescKey) {
        const t = lang(info.DescKey);
        if (t === null) report.unresolvedDescriptions.push({ owner: `${key}.${ik}`, descKey: info.DescKey });
        else description = cleanText(t);
      }
      sections.push({ type, description, cooldown: info.Cooldown ?? null, propKeys });
    }
    const other = card.Other;
    if (typeof other === 'object' && other !== null) {
      for (const [pk, pv] of Object.entries(other as Record<string, unknown>))
        if (typeof pv === 'object' && pv !== null) addMeta(meta, pk, metaFrom(pv as Record<string, never>));
    }

    const props = normaliseProps(key, data[key] as Record<string, unknown>, meta, report);

    // Innate modifiers (never conditional).
    const modifiers: Modifier[] = [];
    const seen = new Set<string>();
    for (const pk of innateKeys) {
      if (seen.has(pk)) continue;
      seen.add(pk);
      if (meta.get(pk)?.conditional) continue;
      const map = STAT_MAP[pk];
      if (!map) {
        if (!IGNORED_INNATE.has(pk)) fail(`${key}: innate stat "${pk}" is in neither the stat map nor the ignore list (new stat after a patch?)`);
        report.ignoredInnate.push({ item: key, key: pk });
        continue;
      }
      if (!props[pk]) {
        report.missingInnateProps.push({ item: key, key: pk });
        continue;
      }
      modifiers.push({
        id: `innate_${lowerSnake(pk)}`,
        stat: map.stat,
        target: 'self',
        value: { prop: pk },
        scope: map.scope,
        condition: null,
        minTier: 0,
        citation: 'items',
        assumptions: map.assumptions,
        approximate: false,
      });
    }

    const cur = curation[key];
    let modelStatus: Item['modelStatus'];
    let modelNotes: string | null = null;
    if (cur) {
      modelStatus = cur.modelStatus ?? 'curated';
      modelNotes = cur.modelNotes;
    } else {
      const innateSet = new Set(innateKeys);
      const flagged = Object.values(props)
        .filter((p) => !innateSet.has(p.key) || p.conditional)
        .filter((p) => (p.cardType !== null && DAMAGE_CARD_TYPES.has(p.cardType)) || p.key in STAT_MAP)
        .map((p) => p.key);
      if (flagged.length) {
        modelStatus = 'unmodelled';
        modelNotes = `Not modelled: ${flagged.join(', ')}`;
      } else modelStatus = 'no_damage';
    }

    const components = raw.Components ?? [];
    for (const c of components) if (!included.has(c)) fail(`${key}: component ${c} is not an included item`);
    const activation = ACTIVATION[raw.Activation ?? ''] ?? fail(`${key}: unknown Activation ${raw.Activation}`);
    const slot = SLOT[raw.Slot ?? ''] ?? fail(`${key}: unknown Slot ${raw.Slot}`);

    items.push({
      id: raw.Id ?? fail(`${key}: Id is null`),
      key,
      name: raw.Name as string,
      slot,
      tier: raw.Tier as 1 | 2 | 3 | 4,
      cost: raw.Cost as 800 | 1600 | 3200 | 6400,
      activation,
      components,
      isImbue: raw.IsImbue,
      image: `/img/items/${key}.png`,
      description: raw.Description ? cleanText(raw.Description) : null,
      sections,
      props,
      modifiers: [...modifiers, ...(cur ? cur.modifiers : [])],
      damage: cur ? cur.damage : [],
      conditions: cur ? cur.conditions : [],
      modelStatus,
      modelNotes,
    });
  }
  const slotOrder: Record<ItemSlot, number> = { weapon: 0, spirit: 1, vitality: 2 };
  items.sort((a, b) => slotOrder[a.slot] - slotOrder[b.slot] || a.tier - b.tier || a.name.localeCompare(b.name));
  return { items };
}
