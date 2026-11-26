import type { AssumptionId, CitationId, TraceStep } from '@dbm/schema';

export interface StepMeta {
  sourceKey?: string | null;
  citation?: CitationId | null;
  assumption?: AssumptionId | null;
}

/** Local (per call) trace builder. Holds a running value and the steps that produced it. */
export class Trace {
  steps: TraceStep[];
  value: number;

  constructor(label: string, base: number, meta: StepMeta = {}) {
    this.value = base;
    this.steps = [mkStep(label, 'base', base, base, meta)];
  }

  static from(steps: TraceStep[], value: number): Trace {
    const t = new Trace('', 0);
    t.steps = steps.slice();
    t.value = value;
    return t;
  }

  add(label: string, n: number, meta: StepMeta = {}): this {
    this.value += n;
    this.steps.push(mkStep(label, 'add', n, this.value, meta));
    return this;
  }
  sub(label: string, n: number, meta: StepMeta = {}): this {
    this.value -= n;
    this.steps.push(mkStep(label, 'sub', n, this.value, meta));
    return this;
  }
  mul(label: string, f: number, meta: StepMeta = {}): this {
    this.value *= f;
    this.steps.push(mkStep(label, 'mul', f, this.value, meta));
    return this;
  }
  set(label: string, v: number, meta: StepMeta = {}): this {
    this.value = v;
    this.steps.push(mkStep(label, 'set', v, v, meta));
    return this;
  }
  /** A note that leaves the value unchanged (e.g. "scale type not applied"). */
  note(label: string, meta: StepMeta = {}): this {
    this.steps.push(mkStep(label, 'set', this.value, this.value, meta));
    return this;
  }
  clamp(label: string, v: number, meta: StepMeta = {}): this {
    this.value = v;
    this.steps.push(mkStep(label, 'clamp', v, v, meta));
    return this;
  }
}

export function mkStep(
  label: string,
  op: TraceStep['op'],
  operand: number,
  result: number,
  meta: StepMeta = {},
): TraceStep {
  return {
    label,
    op,
    operand,
    result,
    sourceKey: meta.sourceKey ?? null,
    citation: meta.citation ?? null,
    assumption: meta.assumption ?? null,
  };
}

export function uniq<T>(xs: T[]): T[] {
  return [...new Set(xs)];
}
