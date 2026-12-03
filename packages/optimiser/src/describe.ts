import type { ConditionDef, Dataset, DamageProfile, Modifier, StatKey, ValueRef } from '@dbm/schema';

type Item = Dataset['items'][number];

/** Plain-text template per StatKey: the unit suffix and what the number is. Typed over every StatKey, so a new key fails to compile. */
const STAT: Record<StatKey, { unit: '%' | ''; text: string }> = {
  weapon_damage_pct: { unit: '%', text: 'weapon damage' },
  flat_weapon_damage: { unit: '', text: 'flat weapon damage per bullet' },
  headshot_flat_damage: { unit: '', text: 'flat headshot damage' },
  fire_rate_pct: { unit: '%', text: 'fire rate' },
  clip_size_pct: { unit: '%', text: 'ammo clip size' },
  clip_size_flat: { unit: '', text: 'rounds in the magazine' },
  bullet_speed_pct: { unit: '%', text: 'bullet speed' },
  falloff_range_pct: { unit: '%', text: 'weapon falloff range' },
  crit_bonus_scale_pct: { unit: '%', text: 'headshot crit bonus' },
  melee_damage_pct: { unit: '%', text: 'melee damage' },
  heavy_melee_damage_pct: { unit: '%', text: 'heavy melee damage' },
  reload_time_pct: { unit: '%', text: 'faster reload' },
  spirit_power: { unit: '', text: 'spirit power' },
  spirit_power_pct: { unit: '%', text: 'spirit power' },
  ability_duration_pct: { unit: '%', text: 'ability duration' },
  ability_range_pct: { unit: '%', text: 'ability range' },
  ability_cooldown_pct: { unit: '%', text: 'ability cooldown reduction' },
  ability_charges: { unit: '', text: 'ability charges' },
  item_cooldown_pct: { unit: '%', text: 'item cooldown reduction' },
  bullet_resist_shred: { unit: '%', text: 'bullet resist reduction' },
  spirit_resist_shred: { unit: '%', text: 'spirit resist reduction' },
  enemy_weapon_damage_pct: { unit: '%', text: 'weapon damage on the target' },
  enemy_fire_rate_pct: { unit: '%', text: 'fire rate on the target' },
  amp_additive: { unit: '%', text: 'damage amplification (additive)' },
  amp_multiplicative: { unit: '%', text: 'damage amplification (multiplicative)' },
  amp_instance: { unit: '%', text: 'damage amplification (instance)' },
  spirit_damage_reduction: { unit: '%', text: 'spirit damage dealt' },
  max_health: { unit: '', text: 'max health' },
  max_health_pct: { unit: '%', text: 'max health' },
  bullet_resist: { unit: '%', text: 'bullet resist' },
  spirit_resist: { unit: '%', text: 'spirit resist' },
  melee_resist: { unit: '%', text: 'melee resist' },
  bullet_lifesteal_pct: { unit: '%', text: 'bullet lifesteal' },
  spirit_lifesteal_pct: { unit: '%', text: 'spirit lifesteal' },
};

type Val = (r: ValueRef | null | undefined) => string;
type Kind = DamageProfile['kind'];
type Of<K extends Kind> = Extract<DamageProfile, { kind: K }>;

const TRIGGER = { bullet: 'bullet hit', headshot: 'headshot', melee: 'melee hit', ability_damage: 'ability damage' } as const;

/** Plain-text template per damage profile kind. */
const KINDS: { [K in Kind]: (p: Of<K>, v: Val) => string } = {
  instant: (p, v) => `${v(p.amount)} ${p.damageType} damage${v(p.hits) === '1' ? '' : ` × ${v(p.hits)} hits`}`,
  dot: (p, v) => `${v(p.dps)} ${p.damageType} damage per second for ${v(p.duration)} s`,
  pulse: (p, v) => `${v(p.perPulse)} ${p.damageType} damage every ${v(p.interval)} s${p.duration ? ` for ${v(p.duration)} s` : ''}`,
  percent_health: (p, v) => `${v(p.percentPerSecond)}% of the target's ${p.of} health per second as ${p.damageType} damage for ${v(p.duration)} s`,
  on_hit_proc: (p, v) => {
    const amount = p.amountPctOfHit ? `${v(p.amountPctOfHit)}% of the triggering hit as` : v(p.amount);
    const chance = p.procChancePct ? `${v(p.procChancePct)}% chance: ` : '';
    const cd = p.cooldown ? ` (${v(p.cooldown)} s cooldown)` : '';
    const extra = p.extraTargets ? `, hitting ${v(p.extraTargets)} extra targets` : '';
    return `on ${TRIGGER[p.trigger]}, ${chance}${amount} ${p.damageType} damage${extra}${cd}`;
  },
  build_up: (p, v) => `each ${p.trigger === 'bullet' ? 'bullet hit' : 'bullet or melee hit'} fills ${v(p.perHitPct)}% of a meter; at 100% it triggers ${p.onTrigger}`,
};

export const fmtNum = (n: number): string => String(Math.round(n * 100) / 100);

function valueText(item: Item): Val {
  return (r) => {
    if (!r) return '?';
    if ('const' in r) return fmtNum(r.const);
    if ('product' in r) return r.product.map((f) => valueText(item)(f)).join(' × ');
    const sv = item.props[r.prop]?.value;
    if (!sv) return '?';
    const base = r.negate ? -sv.base : sv.base;
    const sp = sv.scales.filter((s) => s.type === 'spirit' && !s.multiply);
    return fmtNum(base) + sp.map((s) => ` + ${fmtNum(s.coef)}×spirit power`).join('');
  };
}

/**
 * A condition's human-readable label: the item's own definition, else the dataset's global one (both are what the Build tab's
 * Conditions panel shows), else the id made readable ("item.upgrade_x.some_state" → "some state").
 */
function conditionLabel(item: Item, id: string, globals: ReadonlyArray<ConditionDef>): string {
  const def = item.conditions.find((c) => c.id === id) ?? globals.find((c) => c.id === id);
  if (def) return def.label;
  const rest = id.replace(/^global\./, '').replace(/^(item|ability)\.[a-z0-9_]+\./, '');
  return rest.replace(/[._]+/g, ' ').trim();
}

function modifierText(item: Item, m: Modifier, globals: ReadonlyArray<ConditionDef>): string {
  const t = STAT[m.stat];
  const raw = 'const' in m.value ? m.value.const : 'product' in m.value ? NaN : (item.props[m.value.prop]?.value.base ?? NaN);
  const n = 'prop' in m.value && m.value.negate ? -raw : raw;
  const num = Number.isNaN(n) ? '?' : `${n >= 0 ? '+' : '−'}${fmtNum(Math.abs(n))}`;
  let s = `${m.target === 'enemy' ? 'Enemy: ' : ''}${num}${t.unit} ${t.text}`;
  if (m.scope !== 'all' && /amp|shred/.test(m.stat)) s += ` (${m.scope} damage)`;
  if (m.appliesTo) s += m.appliesTo.kind === 'ultimate' ? ' (ultimate only)' : m.appliesTo.kind === 'not_ultimate' ? ' (abilities 1-3)' : ' (selected ability)';
  if (m.condition) s += ` while ${conditionLabel(item, m.condition, globals)}`;
  return s;
}

function profileText(item: Item, p: DamageProfile, globals: ReadonlyArray<ConditionDef>): string {
  const v = valueText(item);
  const body = (KINDS[p.kind] as (p: DamageProfile, v: Val) => string)(p, v);
  const cond = p.condition ? ` while ${conditionLabel(item, p.condition, globals)}` : '';
  return `${p.label}: ${body}${cond}`;
}

/**
 * What an item does, as plain text: its own description first (when the data has one), then one line per modifier and damage
 * profile. `globals` (the dataset's `globalConditions`) names the global conditions an item reads.
 */
export function describeItem(item: Item, globals: ReadonlyArray<ConditionDef> = []): string[] {
  const out: string[] = [];
  if (item.description) out.push(item.description);
  for (const m of item.modifiers) out.push(modifierText(item, m, globals));
  for (const p of item.damage) out.push(profileText(item, p, globals));
  return out;
}

export const STAT_KEYS = Object.keys(STAT) as StatKey[];
export const PROFILE_KINDS = Object.keys(KINDS) as Kind[];
