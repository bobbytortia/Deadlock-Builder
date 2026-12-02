/** Automatic ability damage classification (spec §5.4). */
import type { DamageProfile, DamageType, ModelStatus, Prop, PropMap, UpgradeDelta } from '@dbm/schema';
import { inferUnit } from './normalise/units.ts';
import type { CardMetaMap } from './normalise/props.ts';

const DAMAGE_CARD_TYPES: Record<string, DamageType> = {
  tech_damage: 'spirit',
  bullet_damage: 'bullet',
  melee_damage: 'melee',
};
const INSTANT_KEYS = new Set([
  'Damage', 'ImpactDamage', 'ExplosionDamage', 'BaseDamage', 'PulseDamage', 'StompDamage', 'DamagePerProjectile',
]);
const DOT_KEYS = new Set(['DPS', 'DamagePerSecond']);
const DURATION_KEYS = ['AbilityDuration', 'BurnDuration', 'DotDuration', 'DebuffDuration'];
const TICK_KEYS = ['TickRate', 'TickInterval'];

export interface AutoResult {
  damage: DamageProfile[];
  modelStatus: ModelStatus;
  modelNotes: string | null;
}

export const lowerSnake = (key: string): string =>
  key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toLowerCase();

interface Candidate {
  key: string;
  prop: Prop | null;
  damageType: DamageType;
  minTier: 0 | 1 | 2 | 3;
  label: string | null;
}

export function autoClassify(
  props: PropMap,
  upgrades: Array<Record<string, UpgradeDelta>>,
  cards: CardMetaMap,
): AutoResult {
  const upgradeKeys = new Set(upgrades.flatMap((u) => Object.keys(u)));
  const known = (k: string) => k in props || upgradeKeys.has(k);

  const candidates: Candidate[] = [];
  const consider = (key: string, minTier: 0 | 1 | 2 | 3, prop: Prop | null) => {
    const cardType = prop?.cardType ?? cards.get(key)?.cardType ?? null;
    const dt = cardType ? DAMAGE_CARD_TYPES[cardType] : undefined;
    if (!dt) return;
    let unit = prop?.unit;
    if (!unit) {
      const d = upgrades.map((u) => u[key]).find(Boolean);
      unit = inferUnit({ key, suffix: null, scaleTypes: d ? d.scales.map((s) => s.type) : [], cardType });
    }
    if (unit !== 'flat' && unit !== 'per_second') return;
    candidates.push({ key, prop, damageType: dt, minTier, label: prop?.label ?? cards.get(key)?.label ?? null });
  };
  for (const [key, prop] of Object.entries(props)) consider(key, 0, prop);
  for (const key of upgradeKeys) {
    if (key in props) continue;
    const tierIdx = upgrades.findIndex((u) => key in u);
    consider(key, (tierIdx + 1) as 1 | 2 | 3, null);
  }

  if (candidates.length === 0) return { damage: [], modelStatus: 'no_damage', modelNotes: null };

  // M53, gate ruling S24 (A166): an ability charged by time (AbilityCharges >= 1 at some tier, not charged by events, S6)
  // casts once per charge, and each cast is counted as dealing its rows' damage on the one target.
  const timeCharged =
    (props.AbilityCharges?.value.base ?? 0) >= 1 || upgrades.some((u) => (u.AbilityCharges?.value ?? 0) > 0);
  const eventCharged = 'AbilityChargesConditionally' in props || (props.AbilityCooldown?.value.base ?? 1) <= 0;
  const assumptions = timeCharged && !eventCharged ? ['A166'] : [];

  const damage: DamageProfile[] = [];
  const uncovered: string[] = [];
  for (const c of candidates) {
    const common = {
      id: lowerSnake(c.key),
      condition: null,
      minTier: c.minTier,
      citation: 'spirit_power' as const,
      assumptions: [...assumptions],
      approximate: true,
      label: c.label ?? c.key,
      damageType: c.damageType,
      falloff: c.damageType === 'bullet',
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
    };
    if (INSTANT_KEYS.has(c.key)) {
      damage.push({ ...common, kind: 'instant', amount: { prop: c.key }, hits: { const: 1 } });
    } else if (DOT_KEYS.has(c.key)) {
      const dur = DURATION_KEYS.find(known);
      if (!dur) {
        uncovered.push(c.key);
        continue;
      }
      const tick = TICK_KEYS.find(known);
      damage.push({
        ...common,
        kind: 'dot',
        dps: { prop: c.key },
        duration: { prop: dur },
        tickInterval: tick ? { prop: tick } : null,
      });
    } else uncovered.push(c.key);
  }
  if (uncovered.length)
    return { damage, modelStatus: 'unmodelled', modelNotes: `Not modelled: ${uncovered.join(', ')}` };
  return { damage, modelStatus: 'auto', modelNotes: null };
}
