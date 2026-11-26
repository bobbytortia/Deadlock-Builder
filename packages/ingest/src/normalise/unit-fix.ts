/**
 * Props whose wiki value was left in game units although the unit says metres (data-qa finding).
 * Detected with deadlock-api: that API reports game units as a bare number, and metres with an "m" suffix.
 * - API bare value equals the wiki value → the wiki was not converted → multiply by 0.0254 and list it.
 * - API has no value for the prop → never guess; list as suspect when > 200 m or > 100 m/s.
 */
import type { Ability, Item, Prop } from '@dbm/schema';
import { apiNumber } from '../crosscheck.ts';
import type { ReportSink } from '../errors.ts';
import { parseNumericString } from './props.ts';

type Json = Record<string, unknown>;
export const GAME_UNIT_TO_METRE = 0.0254;
/**
 * Only genuine length/speed keys are candidates. A unit label can be wrong for angles, multipliers and the like
 * (e.g. LockonConeAngle, TechRadiusMultiplier), and for those an API value equal to the wiki value says nothing.
 */
const DISTANCE_KEY = /(Range|Radius|Distance|Height|Width|Length|Speed)$/;
const NOT_A_LENGTH = /(Multiplier|Angle|Scale|Time|Targets|Count|Percent)/;
export const isLengthKey = (key: string) => DISTANCE_KEY.test(key) && !NOT_A_LENGTH.test(key);
const round = (n: number) => Math.round(n * 1e6) / 1e6;

export function fixUnits(
  owners: Array<Ability | Item>,
  apiByClass: Map<string, Json> | null,
  report: ReportSink,
): void {
  for (const o of owners) {
    const api = (apiByClass?.get(o.key)?.properties ?? null) as Json | null;
    for (const prop of Object.values(o.props) as Prop[]) {
      if (prop.unit !== 'meters' && prop.unit !== 'meters_per_second') continue;
      if (!isLengthKey(prop.key)) continue;
      const base = prop.value.base;
      const a = api?.[prop.key] as Json | undefined;
      const raw = a?.value;
      if (a && raw !== undefined && raw !== null && raw !== '') {
        const parsed = typeof raw === 'string' ? parseNumericString(raw) : null;
        const hasMetreSuffix = parsed !== null && (parsed.suffix === 'm' || parsed.suffix === 'm/s');
        const v = apiNumber(raw);
        if (!hasMetreSuffix && v !== null && base !== 0 && Math.abs(v - base) <= Math.max(0.01, 0.002 * Math.abs(base))) {
          const to = round(base * GAME_UNIT_TO_METRE);
          report.unitConverted.push({ owner: o.key, key: prop.key, from: base, to, unit: prop.unit });
          prop.value = { ...prop.value, base: to };
          // Raw upgrade deltas of the same key are in the same raw units: convert additive ones (a multiply is a factor).
          for (const tier of (o as Ability).upgrades ?? []) {
            const d = tier.deltas[prop.key];
            if (d && d.op === 'add') tier.deltas[prop.key] = { ...d, value: round(d.value * GAME_UNIT_TO_METRE) };
          }
        }
        continue;
      }
      const limit = prop.unit === 'meters' ? 200 : 100;
      if (Math.abs(base) > limit) report.unitSuspect.push({ owner: o.key, key: prop.key, value: base, unit: prop.unit });
    }
  }
}
