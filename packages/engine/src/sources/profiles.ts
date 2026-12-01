import type { AssumptionId, DamageProfile, DamageSourceResult, ValueRef } from '@dbm/schema';
import { falloffScale, mitigate } from '../mitigation.ts';
import { resolveValue } from '../resolve/index.ts';
import { Trace, uniq } from '../trace.ts';
import { NON_APPROX } from './weapon.ts';
import type { Env, Owner, Resolved } from '../types.ts';

const hasProp = (o: Owner, key: string): boolean =>
  key in o.props || o.upgrades.some((u) => key in u.deltas);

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
    out.push(profileSource(env, o, p));
  }
  return out;
}

function profileSource(env: Env, o: Owner, p: DamageProfile): DamageSourceResult {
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

  const finish = (
    amountPerHit: number,
    trace0: Trace,
    flat = 0,
  ) => mitigate(
    {
      damageType: p.damageType,
      scaled: amountPerHit - flat,
      flat,
      falloff: p.falloff,
      canCrit: p.canCrit,
      critBonusPct: p.critBonusPct ? val(p.critBonusPct) : null,
      additiveAmpsApply: p.additiveAmpsApply,
    },
    env.mit,
    trace0,
  );

  const traceFor = (label: string, amount: number, from: Resolved | undefined): Trace =>
    from ? Trace.from(from.trace, amount) : new Trace(label, amount, { sourceKey: o.key });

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
      const amount = val(p.amount);
      const hits = val(p.hits);
      trace = traceFor(p.label, amount, rs[0]);
      const hit = finish(amount, trace);
      perHit = { raw: hit.raw, afterAmps: hit.afterAmps, final: hit.final };
      assumptions.push(...hit.assumptions);
      hitsPerUse = hits;
      perUse = hit.final * hits;
      useCooldownForSustained = true;
      break;
    }
    case 'dot': {
      const dps = val(p.dps);
      const dpsRes = rs[0];
      duration = val(p.duration);
      const interval = optVal(p.tickInterval);
      trace = traceFor(p.label, dps, dpsRes);
      const hit = finish(dps, trace);
      assumptions.push(...hit.assumptions);
      if (interval !== null && interval > 0) {
        // ASSUMPTION(A5): floor(duration / interval) ticks, each dps × interval
        const ticks = Math.floor(duration / interval + 1e-9);
        assumptions.push('A5');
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
    case 'pulse': {
      const per = val(p.perPulse);
      const perRes = rs[0];
      const interval = val(p.interval);
      duration = val(p.duration);
      trace = traceFor(p.label, per, perRes);
      const hit = finish(per, trace);
      assumptions.push(...hit.assumptions);
      perHit = { raw: hit.raw, afterAmps: hit.afterAmps, final: hit.final };
      if (interval > 0) {
        const pulses = Math.floor(duration / interval + 1e-9);
        assumptions.push('A5'); // ASSUMPTION(A5): same floor rule as DoT ticks
        hitsPerUse = pulses;
        perUse = hit.final * pulses;
        perSecond = hit.final / interval;
      }
      useCooldownForSustained = true;
      break;
    }
    case 'percent_health': {
      const pct = val(p.percentPerSecond);
      duration = val(p.duration);
      const interval = optVal(p.tickInterval);
      const t = env.input.target;
      // percent_health: percentPerSecond/100 × (max health, or current health)
      const base = p.of === 'max' ? t.maxHealth : (t.maxHealth * t.currentHealthPct) / 100;
      const dps = (pct / 100) * base;
      trace = new Trace(`${pct}%/s of ${p.of} health (${base})`, dps, { sourceKey: o.key, citation: 'spirit_power', assumption: p.of === 'max' ? 'A2' : null });
      if (p.of === 'max') assumptions.push('A2'); // ASSUMPTION(A2)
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
      const amount = val(p.amount);
      const amountRes = rs[0];
      const chance = p.procChancePct === null ? 100 : val(p.procChancePct);
      const cd0 = optVal(p.cooldown);
      const cd = cd0 === null ? null : itemCd(cd0); // M18: the proc's own cooldown is an item cooldown
      const extra = optVal(p.extraTargets);
      trace = traceFor(p.label, amount, amountRes);
      const hit = finish(amount, trace);
      assumptions.push(...hit.assumptions);
      perHit = { raw: hit.raw, afterAmps: hit.afterAmps, final: hit.final };
      hitsPerUse = 1;
      perUse = hit.final;
      if (p.trigger === 'bullet' || p.trigger === 'headshot') {
        // ASSUMPTION(A11): perSecond = min(hitsPerSecond × procChance, 1 / cooldown) × amount
        const hps = p.trigger === 'headshot' ? env.weaponHps * env.mit.headshotRate : env.weaponHps;
        let rate = hps * (chance / 100);
        if (cd !== null && cd > 0) rate = Math.min(rate, 1 / cd);
        perSecond = rate * hit.final;
        assumptions.push('A11');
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
