import type { AssumptionId, DamageProfile, DamageSourceResult, ValueRef } from '@dbm/schema';
import { falloffScale, mitigate } from '../mitigation.ts';
import { resolveValue } from '../resolve/index.ts';
import { Trace, uniq } from '../trace.ts';
import { NON_APPROX, effectivePellets } from './weapon.ts';
import type { Env, Owner, Resolved } from '../types.ts';

const hasProp = (o: Owner, key: string): boolean =>
  key in o.props || o.upgrades.some((u) => key in u.deltas);

/**
 * M23: relative tolerance for the page_chain floor. roundsPerSecond is stored to 3-4 decimals (Haze 9.5238, true 9.5238095;
 * 13.605 elsewhere), so a product that is a whole number in the game, such as Haze × 1.05 = 10, arrives as 9.99999, and
 * 13.605 × 1.47 × 0.2 + 5 = 8.99987. A rounded rate is off by up to 5e-5 relative, so the product fire rate × cooldown gets
 * that much slack (plus 1e-9 for float noise).
 */
const PAGE_CHAIN_REL_EPS = 5e-5;

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/**
 * M42: ticks of a zone profile that land while the target stands in it. Tick k lands k × interval after contact (the first on
 * contact); the target stays `min(duration, stay)` seconds and a tick landing exactly at the end still counts, so at most
 * floor(stay / interval) + 1 of the profile's `ticks`. ASSUMPTION(A134).
 */
export function zoneTicks(ticks: number, interval: number, stay: number): number {
  return Math.min(ticks, Math.floor(Math.max(0, stay) / interval + 1e-9) + 1);
}

function originOf(o: Owner): DamageSourceResult['origin'] {
  return o.kind === 'ability' && o.slot !== null
    ? { kind: 'ability', key: o.key, slot: o.slot }
    : { kind: 'item', key: o.key };
}

/** Builds a source result for every active damage profile of an owner. `isOn` gates conditions. */
export function profileSources(env: Env, o: Owner, isOn: (cond: string | null) => boolean): DamageSourceResult[] {
  const out: DamageSourceResult[] = [];
  for (const p of o.damage as DamageProfile[]) {
    if (p.minTier > o.state || !isOn(p.condition)) continue;
    out.push(profileSource(env, o, p, isOn));
  }
  return out;
}

function profileSource(env: Env, o: Owner, p: DamageProfile, isOn: (cond: string | null) => boolean): DamageSourceResult {
  const rs: Resolved[] = [];
  const val = (ref: ValueRef): number => {
    const r = resolveValue(o, ref, env.ctx);
    rs.push(r);
    return r.value;
  };
  const optVal = (ref: ValueRef | null): number | null => (ref === null ? null : val(ref));
  const assumptions: AssumptionId[] = [...p.assumptions];
  const listedOnly: AssumptionId[] = [];
  let approximate = p.approximate || o.modelStatus === 'auto' || o.modelStatus === 'unmodelled';

  // M18: item_cooldown_pct § items only, never charge-up items (those with AbilityChargeUpTime)
  const itemCdPct = o.kind === 'item' && !hasProp(o, 'AbilityChargeUpTime') ? env.stats.item_cooldown_pct.value : 0;
  const itemCd = (seconds: number): number => (itemCdPct === 0 ? seconds : seconds * Math.max(0, 1 - itemCdPct / 100));

  // cooldown: the owner's AbilityCooldown with A14 applied
  let cooldown: number | null = null;
  if (hasProp(o, 'AbilityCooldown')) {
    const c = resolveValue(o, { prop: 'AbilityCooldown' }, env.ctx);
    const reduced = itemCd(c.value); // M18
    cooldown = reduced > 0 ? reduced : null;
    listedOnly.push(...c.assumptions); // A14 on the cooldown only affects sustained: listed, not approximate
  }

  // M29: an item's profile duration is lengthened by ability_duration_pct (Superior Duration: "abilities and items").
  // A prop that already carries a duration scale is scaled by resolveValue (A14), so it is not scaled twice.
  const durPct = o.kind === 'item' ? env.stats.ability_duration_pct.value : 0;
  let durScaled = false;
  const durVal = (ref: ValueRef): number => {
    const v = val(ref);
    if (durPct === 0) return v;
    if ('prop' in ref && o.props[ref.prop]?.value.scales.some((sc) => sc.type === 'duration')) return v;
    durScaled = true;
    assumptions.push('A14'); // ASSUMPTION(A14): × (1 + stat%/100)
    return v * (1 + durPct / 100);
  };

  // M42: a zone profile counts only the first min(duration, stay) seconds of each use
  const zone = (p.kind === 'dot' || p.kind === 'pulse') && p.zone === true;
  const stay = env.input.combat.groundStaySeconds;
  const zoneStep = (what: string, value: number, d: number) => {
    assumptions.push('A134'); // ASSUMPTION(A134): the target stays groundStaySeconds in the area, then leaves
    trace.set(`In the ground effect for min(${round4(d)}, ${round4(stay)}) = ${round4(Math.min(d, stay))} s: ${what}`, value, { sourceKey: o.key, citation: 'items', assumption: 'A134' });
  };

  const finish = (
    amountPerHit: number,
    trace0: Trace,
    flat = 0,
    noAmps = false,
  ) => mitigate(
    {
      damageType: p.damageType,
      scaled: amountPerHit - flat,
      flat,
      falloff: p.falloff,
      canCrit: p.canCrit,
      critBonusPct: p.critBonusPct ? val(p.critBonusPct) : null,
      additiveAmpsApply: p.additiveAmpsApply,
      ignoresResist: p.ignoresResist === true,
      ignoresAmps: p.ignoresAmps === true || noAmps, // M28
    },
    env.mit,
    trace0,
  );
  /** Mitigated damage of one unit: every step after scaling is linear in the amount, so ramps and sums scale by it. */
  const unitFinal = (): number => finish(1, new Trace('unit', 1)).final;

  const traceFor = (label: string, amount: number, from: Resolved | undefined): Trace =>
    from ? Trace.from(from.trace, amount) : new Trace(label, amount, { sourceKey: o.key });

  /**
   * M51: the row's percent bonuses: each entry whose tier is reached and whose condition is on multiplies the scaled amount by
   * (1 + pct / 100), before amps and mitigation. `k` is their product (1 with none); `apply` adds one trace step per entry.
   * Called after the amount's own ref is resolved (the amount's trace is read from `rs[0]`).
   */
  const pctBonus = (): { k: number; apply: (t: Trace) => void } => {
    const steps: Array<[string, number]> = [];
    let k = 1;
    for (const m of p.multipliers ?? []) {
      if (m.minTier > o.state || !isOn(m.condition)) continue;
      const pct = val(m.pct);
      k *= 1 + pct / 100;
      steps.push([`Percent bonus ${pct >= 0 ? '+' : ''}${round4(pct)}%${m.condition === null ? '' : ` (${m.condition})`} (M51)`, 1 + pct / 100]);
    }
    return { k, apply: (t) => { for (const [label, f] of steps) t.mul(label, f, { sourceKey: o.key, citation: 'scaling' }); } };
  };

  let perHit = { raw: 0, afterAmps: 0, final: 0 };
  let hitsPerUse: number | null = null;
  let perUse: number | null = null;
  let perSecond: number | null = null;
  let sustained: number | null = null;
  let duration: number | null = null;
  let extraTargets: DamageSourceResult['extraTargets'] = null;
  let shots: number | null = null;
  let trace: Trace;
  let useCooldownForSustained = false;

  switch (p.kind) {
    case 'instant': {
      const tgt = env.input.target;
      if (p.amountPctOfHealth !== undefined) {
        // M52: percent / 100 × (max health, max × current health % / 100, or (S10) max × (1 − current health % / 100) missing),
        // in place of `amount` (not read); amps, resist, ignoresResist and ignoresAmps then apply exactly as on a percent_health
        // row (the same `finish`)
        const pct = val(p.amountPctOfHealth.percent);
        const of = p.amountPctOfHealth.of;
        const base = of === 'max' ? tgt.maxHealth : of === 'current' ? (tgt.maxHealth * tgt.currentHealthPct) / 100 : tgt.maxHealth * (1 - tgt.currentHealthPct / 100);
        trace = new Trace(`${round4(pct)}% of ${of} health (${round4(base)}) (M52)`, (pct / 100) * base, { sourceKey: o.key, citation: 'spirit_power' });
      } else {
        const amount0 = val(p.amount);
        trace = traceFor(p.label, amount0, rs[0]);
        if (p.healthScaling !== undefined) {
          // M51 (AE8): `amount` at target health % ≥ fromPct, `maxAmount` at ≤ toPct, linear in between
          const max = val(p.healthScaling.maxAmount);
          const from = val(p.healthScaling.fromPct);
          const to = val(p.healthScaling.toPct);
          const h = tgt.currentHealthPct;
          const frac = h >= from ? 0 : h <= to ? 1 : (from - h) / (from - to);
          trace.add(`Health scaling: target at ${round4(h)}% (full ${round4(from)}%, max ${round4(to)}%): ${round4(frac)} × (${round4(max)} − ${round4(amount0)}) (M51)`, frac * (max - amount0), { sourceKey: o.key, citation: 'scaling' });
        }
      }
      const hits = val(p.hits);
      pctBonus().apply(trace); // M51
      const amount = trace.value;
      const hit = finish(amount, trace);
      perHit = { raw: hit.raw, afterAmps: hit.afterAmps, final: hit.final };
      assumptions.push(...hit.assumptions);
      hitsPerUse = hits;
      perUse = hit.final * hits;
      useCooldownForSustained = true;
      break;
    }
    case 'dot': {
      const dps0 = val(p.dps);
      const dpsRes = rs[0];
      duration = durVal(p.duration);
      const interval = optVal(p.tickInterval);
      trace = traceFor(p.label, dps0, dpsRes);
      // M51: the bonus multiplies the dps (and, on a ramp, every tick: the increase and the cap too)
      const bonus = pctBonus();
      bonus.apply(trace);
      const dps = trace.value;
      const hit = finish(dps, trace);
      assumptions.push(...hit.assumptions);
      if (p.ramp !== undefined && interval !== null && interval > 0) {
        // M24: ramping DoT. ASSUMPTION(A29): ticks = floor(duration / interval), the first on contact (k = 0);
        // tick k deals min(dps + k × increase, cap) × interval. Resist, amps and falloff are linear, so one unit factor applies.
        const inc = val(p.ramp.increasePerTick) * bonus.k;
        const cap = Math.max(val(p.ramp.cap) * bonus.k, dps);
        const ticks = Math.floor(duration / interval + 1e-9);
        const tickSum = (n: number): number => {
          let sum = 0;
          for (let k = 0; k < n; k++) sum += Math.min(dps + k * inc, cap);
          return sum;
        };
        const sum = tickSum(ticks);
        const unit = dps > 0 ? hit.final / dps : unitFinal();
        assumptions.push('A29'); // A5 (each tick = dps × interval) does not hold for a ramp, so it is not listed
        perHit = { raw: hit.raw * interval, afterAmps: hit.afterAmps * interval, final: hit.final * interval };
        hitsPerUse = ticks;
        perUse = unit * sum * interval;
        trace.set(`Ramp: ${ticks} ticks, ${round4(dps)} + ${round4(inc)} per tick, cap ${round4(cap)}: Σ dps = ${round4(sum)}, after mitigation`, perUse, { citation: 'items', assumption: 'A29' });
        // per second while active stays the full-duration figure (M42 changes the damage per use only)
        perSecond = duration > 0 ? perUse / duration : hit.final;
        const n = zone ? zoneTicks(ticks, interval, Math.min(duration, stay)) : ticks;
        if (n < ticks) {
          // M42: the ramp (M24) counts only the ticks that land while the target stands in the area
          const zsum = tickSum(n);
          hitsPerUse = n;
          perUse = unit * zsum * interval;
          zoneStep(`${n} of ${ticks} ticks, Σ dps = ${round4(zsum)}`, perUse, duration);
        } else if (zone) zoneStep(`all ${ticks} ticks`, perUse, duration);
      } else if (interval !== null && interval > 0) {
        // ASSUMPTION(A5): floor(duration / interval) ticks, each dps × interval
        const ticks = Math.floor(duration / interval + 1e-9);
        assumptions.push('A5');
        perHit = { raw: hit.raw * interval, afterAmps: hit.afterAmps * interval, final: hit.final * interval };
        hitsPerUse = ticks;
        perUse = hit.final * ticks * interval;
        if (zone) {
          // M42: only the ticks that land while the target stands in the area (the first on contact)
          const n = zoneTicks(ticks, interval, Math.min(duration, stay));
          hitsPerUse = n;
          perUse = hit.final * n * interval;
          zoneStep(`${n} of ${ticks} ticks`, perUse, duration);
        }
      } else {
        perHit = { raw: hit.raw, afterAmps: hit.afterAmps, final: hit.final };
        perUse = hit.final * duration;
        if (zone) {
          // M42: a continuous DoT deals its rate for the seconds the target stands in the area
          perUse = hit.final * Math.min(duration, Math.max(0, stay));
          zoneStep(`${round4(hit.final)} per second`, perUse, duration);
        }
      }
      if (perSecond === null) perSecond = hit.final;
      useCooldownForSustained = true;
      break;
    }
    case 'pulse': {
      const per0 = val(p.perPulse);
      const perRes = rs[0];
      const interval = val(p.interval);
      const endless = p.duration === undefined || p.duration === null;
      duration = endless ? null : durVal(p.duration as ValueRef);
      trace = traceFor(p.label, per0, perRes);
      pctBonus().apply(trace); // M51: on the per-pulse amount
      const hit = finish(trace.value, trace);
      assumptions.push(...hit.assumptions);
      perHit = { raw: hit.raw, afterAmps: hit.afterAmps, final: hit.final };
      if (endless) {
        // M30: a passive pulse with no end: one pulse per use, perSecond = sustained = perPulse ÷ interval
        hitsPerUse = 1;
        perUse = hit.final;
        if (interval > 0) {
          perSecond = hit.final / interval;
          sustained = perSecond;
        }
        break;
      }
      if (duration !== null && interval > 0) {
        const pulses = Math.floor(duration / interval + 1e-9);
        assumptions.push('A5'); // ASSUMPTION(A5): same floor rule as DoT ticks
        hitsPerUse = pulses;
        perUse = hit.final * pulses;
        perSecond = hit.final / interval;
        if (zone) {
          // M42: only the pulses that land while the target stands in the area (the first on contact)
          const n = zoneTicks(pulses, interval, Math.min(duration, stay));
          hitsPerUse = n;
          perUse = hit.final * n;
          zoneStep(`${n} of ${pulses} pulses`, perUse, duration);
        }
      }
      useCooldownForSustained = true;
      break;
    }
    case 'percent_health': {
      const pct0 = val(p.percentPerSecond);
      // M51: the bonus multiplies the rate (inside the exponent for a compounding row)
      const bonus = pctBonus();
      const pct = pct0 * bonus.k;
      duration = durVal(p.duration);
      const interval = optVal(p.tickInterval);
      const t = env.input.target;
      // percent_health: percentPerSecond/100 × (max health, or current health)
      let base = p.of === 'max' ? t.maxHealth : (t.maxHealth * t.currentHealthPct) / 100;
      // M33: afterTrigger: the health left once the triggering hit has landed (Tankbuster page: calculated after the triggering damage)
      const trigFinal = p.afterTrigger === true && p.of === 'current' ? (env.triggerHit?.abilityFinal ?? 0) : null;
      if (trigFinal !== null) base = Math.max(0, base - trigFinal);
      if (p.compounding === true && p.of === 'current') {
        // M25: each second takes the rate of the health left. Health falls by the damage actually dealt, so the
        // mitigation factor f of one unit of damage sits inside the exponent: total = base × (1 − (1 − f × p)^T).
        // ASSUMPTION(A28): the non-lethal floor is ignored, and the base is the health at the start.
        const rate = pct / 100;
        const ticks = interval !== null && interval > 0 ? Math.floor(duration / interval + 1e-9) : null;
        const eff = ticks !== null ? ticks * (interval as number) : duration;
        const rawTotal = base * (1 - (1 - rate) ** eff);
        trace = new Trace(`${pct}%/s of current health (${base}), compounding over ${round4(eff)} s`, rawTotal, { sourceKey: o.key, citation: 'spirit_power', assumption: 'A28' });
        if (bonus.k !== 1) trace.note(`Rate ${round4(pct0)}%/s × ${round4(bonus.k)} percent bonus (M51)`, { sourceKey: o.key, citation: 'scaling' });
        assumptions.push('A28');
        const hit = finish(rawTotal, trace);
        assumptions.push(...hit.assumptions);
        const f = unitFinal();
        const keep = 1 - f * rate;
        perUse = base * (1 - keep ** eff);
        trace.set(`Mitigation ×${round4(f)} inside the exponent: ${round4(base)} × (1 − (1 − ${round4(f * rate)})^${round4(eff)})`, perUse, { citation: 'spirit_power', assumption: 'A28' });
        if (ticks !== null) {
          assumptions.push('A5');
          const firstFinal = base * (1 - keep ** (interval as number));
          perHit = { raw: base * (1 - (1 - rate) ** (interval as number)), afterAmps: rawTotal > 0 ? hit.afterAmps * (base * (1 - (1 - rate) ** (interval as number)) / rawTotal) : 0, final: firstFinal };
          hitsPerUse = ticks;
        } else {
          perHit = { raw: hit.raw, afterAmps: hit.afterAmps, final: perUse };
        }
        perSecond = eff > 0 ? perUse / eff : perUse;
        useCooldownForSustained = true;
        break;
      }
      trace = new Trace(`${pct0}%/s of ${p.of} health (${base})`, (pct0 / 100) * base, { sourceKey: o.key, citation: 'spirit_power', assumption: null });
      bonus.apply(trace); // M51
      const dps = trace.value;
      if (trigFinal !== null) trace.note(`Health base after the triggering hit: ${round4(t.maxHealth * t.currentHealthPct / 100)} − ${round4(trigFinal)} (M33)`, { sourceKey: o.key, citation: 'items' });
      // A2 (max vs current health) is a curation choice: it comes from the profile's own `assumptions` list, never added here
      const hit = finish(dps, trace);
      assumptions.push(...hit.assumptions);
      if (interval !== null && interval > 0) {
        const ticks = Math.floor(duration / interval + 1e-9);
        assumptions.push('A5'); // ASSUMPTION(A5)
        perHit = { raw: hit.raw * interval, afterAmps: hit.afterAmps * interval, final: hit.final * interval };
        hitsPerUse = ticks;
        perUse = hit.final * ticks * interval;
      } else {
        perHit = { raw: hit.raw, afterAmps: hit.afterAmps, final: hit.final };
        perUse = hit.final * duration;
      }
      perSecond = hit.final;
      useCooldownForSustained = true;
      break;
    }
    case 'on_hit_proc': {
      const pctOfHit = p.amountPctOfHit ?? null;
      let amount: number;
      if (pctOfHit !== null) {
        // M22 + ASSUMPTION(A30): pct of the triggering hit after amps, before mitigation; the hit is the weapon bullet
        // (bullet, headshot), light melee, or the first ability hit
        const pct = val(pctOfHit);
        const th = env.triggerHit;
        const base = th === undefined ? 0 : p.amountPctOf === 'base_bullet' ? th.baseBullet : p.trigger === 'melee' ? (th.melee ?? 0) : p.trigger === 'ability_damage' ? (th.ability ?? 0) : th.bullet;
        amount = (pct / 100) * base;
        trace = new Trace(`${pct}% of ${p.amountPctOf === 'base_bullet' ? 'base bullet damage' : 'the triggering hit'} (${round4(base)}${p.amountPctOf === 'base_bullet' ? '' : ' after amps'})`, amount, { sourceKey: o.key, citation: 'damage_amplification', assumption: 'A30' });
        assumptions.push('A30');
      } else {
        amount = val(p.amount);
        trace = traceFor(p.label, amount, rs[0]);
      }
      // M51: the bonus multiplies the proc's own amount (also a % of hit amount); nested onTrigger rows carry their own
      pctBonus().apply(trace);
      amount = trace.value;
      const chance = p.procChancePct === null ? 100 : val(p.procChancePct);
      const cd0 = optVal(p.cooldown);
      const cd = cd0 === null ? null : itemCd(cd0); // M18: the proc's own cooldown is an item cooldown
      const extra = optVal(p.extraTargets);
      const hit = finish(amount, trace, 0, pctOfHit !== null && p.amountPctOf !== 'base_bullet'); // M22: the amps are already in the hit
      assumptions.push(...hit.assumptions);
      // M26: nested profiles this proc fires; their damage per trigger joins this row's rate
      let nestedUse = 0;
      let nestedDuration: number | null = null;
      for (const id of p.onTrigger ?? []) {
        const n = (o.damage as DamageProfile[]).find((d) => d.id === id);
        if (!n || n.id === p.id || n.minTier > o.state || !isOn(n.condition)) continue;
        const nr = profileSource(env, o, n, isOn);
        nestedUse += nr.perUse ?? 0;
        if (nr.durationSeconds !== null && nr.durationSeconds > (nestedDuration ?? 0)) nestedDuration = nr.durationSeconds;
        assumptions.push(...nr.assumptions);
        if (nr.approximate) approximate = true;
      }
      // M22: extraTargetsOnly: the main target takes nothing, the damage is the extra-target row
      const mainOnly = p.extraTargetsOnly === true ? 0 : 1;
      perHit = mainOnly === 1 ? { raw: hit.raw, afterAmps: hit.afterAmps, final: hit.final } : { raw: 0, afterAmps: 0, final: 0 };
      hitsPerUse = 1;
      perUse = hit.final * mainOnly;
      if (p.trigger === 'bullet' || p.trigger === 'headshot') {
        const hps = p.trigger === 'headshot' ? env.weaponHps * env.mit.headshotRate : env.weaponHps;
        let rate: number;
        if (p.rateModel === 'page_chain' && cd !== null && cd > 0 && chance > 0) {
          // M23: Tesla Bullets / Capacitor page: procs per second = fire rate ÷ floor(fire rate × cooldown + 1 ÷ chance)
          const hc = hps * cd;
          rate = hps > 0 ? hps / Math.max(1, Math.floor(hc + 100 / chance + PAGE_CHAIN_REL_EPS * hc + 1e-9)) : 0;
          trace.note(`Page rate: ${round4(hps)} / floor(${round4(hps)} × ${round4(cd)} + ${round4(100 / chance)}) = ${round4(rate)} procs/s`, { citation: 'items' });
        } else {
          // ASSUMPTION(A11): perSecond = min(hitsPerSecond × procChance, 1 / cooldown) × amount
          rate = hps * (chance / 100);
          if (cd !== null && cd > 0) rate = Math.min(rate, 1 / cd);
          assumptions.push('A11');
        }
        if (nestedDuration !== null && nestedDuration > 0 && rate > 1 / nestedDuration) {
          rate = 1 / nestedDuration; // ASSUMPTION(A24): a triggered effect can't re-trigger while it is active
          assumptions.push('A24');
        }
        perSecond = rate * (hit.final * mainOnly + nestedUse);
        if (p.magazineLimited === true) {
          // M35: per use the bonus covers at most one magazine: clip (after clip modifiers) × pellets bullets, × the chance
          // (and the headshot rate for a headshot trigger). Sustained = that magazine's bonus ÷ the item's cooldown, else its charge-up.
          // ASSUMPTION(A13): sustained = per-use damage / cooldown (here the cooldown or charge-up of the item)
          const bullets = env.stats.clipSize.value * effectivePellets(env.hero.weapon);
          const procs = bullets * (p.trigger === 'headshot' ? env.mit.headshotRate : 1) * (chance / 100);
          hitsPerUse = procs;
          perUse = procs * (hit.final * mainOnly + nestedUse);
          const divisor = cooldown !== null ? cooldown : hasProp(o, 'AbilityChargeUpTime') ? resolveValue(o, { prop: 'AbilityChargeUpTime' }, env.ctx).value : null;
          if (divisor !== null && divisor > 0) {
            sustained = perUse / divisor;
            assumptions.push('A13');
          }
          trace.note(`One magazine: ${round4(bullets)} bullets × ${round4(chance)}% = ${round4(procs)} procs, ${divisor !== null && divisor > 0 ? `÷ ${round4(divisor)} s = ${round4(sustained ?? 0)} per second sustained` : 'no cooldown or charge-up: no sustained value'}`, { sourceKey: o.key, citation: 'items' });
        }
      }
      // melee and ability_damage triggers have no rate: perSecond stays null
      if (extra !== null && extra > 0) extraTargets = { count: extra, perTarget: hit.final };
      break;
    }
    case 'build_up': {
      const per = val(p.perHitPct);
      // M12: build_up § falloff scales build-up per shot
      const fs = p.falloff ? falloffScale(env.mit.falloff, env.mit.distance) : 1;
      if (p.falloff && fs !== 1) assumptions.push('A3'); // ASSUMPTION(A3)
      const eff = per * fs;
      shots = eff > 0 ? Math.ceil(100 / eff - 1e-9) : null;
      trace = new Trace(`Build-up per hit ${per}% × falloff ${fs.toFixed(4)}`, eff, { sourceKey: o.key, citation: 'build_up' });
      if (shots !== null) trace.set(`Shots to trigger: ceil(100 / ${eff.toFixed(4)})`, shots, { citation: 'build_up' });
      break;
    }
  }

  if (useCooldownForSustained && perUse !== null && cooldown !== null) {
    // ASSUMPTION(A13): sustained = per-cast damage / cooldown
    sustained = perUse / cooldown;
    assumptions.push('A13');
  }
  if (durScaled) trace.note(`Duration × (1 + ${durPct}%) (ability_duration_pct)`, { citation: 'spirit_power', assumption: 'A14' });
  for (const r of rs) {
    assumptions.push(...r.assumptions);
    if (r.approximate) approximate = true;
  }
  const finalAssumptions = uniq([...assumptions, ...listedOnly]);
  const changing = assumptions;
  if (changing.some((a) => !NON_APPROX.has(a))) approximate = true;

  return {
    id: `${o.key}.${p.id}`,
    label: p.label === 'Damage' ? o.name : `${o.name} — ${p.label}`,
    origin: originOf(o),
    damageType: p.damageType,
    profileKind: p.kind,
    perHit,
    hitsPerUse,
    perUse,
    perSecond,
    sustainedPerSecond: sustained,
    durationSeconds: duration,
    cooldownSeconds: cooldown,
    extraTargets,
    shotsToTrigger: shots,
    approximate,
    modelStatus: o.modelStatus,
    assumptions: finalAssumptions,
    trace: trace.steps,
  };
}
