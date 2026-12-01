import type { ReactNode } from 'react';
import { assumptionInfo } from '../assumptions';
import { cx } from './cx';
import { Tooltip } from './Tooltip';
import css from './Badge.module.css';

/** Tooltip body for approximate numbers: every assumption id, with its text. */
export function ApproxDetails({ assumptions = [], status }: { assumptions?: readonly string[]; status?: string }) {
  return (
    <div>
      <strong>Approximate</strong>
      {assumptions.length ? (
        <ul className={css.list}>
          {assumptions.map((id) => {
            const a = assumptionInfo(id);
            return (
              <li key={id}>
                <strong>{a.id}</strong> {a.title ? `${a.title}: ` : ''}{a.text}
              </li>
            );
          })}
        </ul>
      ) : (
        <div>{status && status !== 'curated' ? `This source is ${status}; its numbers are estimates.` : 'Rests on a modelling assumption.'}</div>
      )}
    </div>
  );
}

type BadgeProps =
  | { kind: 'approximate'; assumptions?: readonly string[]; status?: string; children?: ReactNode; className?: string }
  | { kind: 'proven' | 'neutral' | 'utility'; tip?: ReactNode; children?: ReactNode; className?: string };

const DEFAULT_TEXT = { approximate: 'approximate', proven: 'proven', neutral: '', utility: 'utility' } as const;

/** Small status pill. `approximate` always carries a tooltip listing its assumption ids. */
export function Badge(props: BadgeProps) {
  const pill = (
    <span className={cx(css.badge, css[props.kind], props.className)} data-badge={props.kind}>
      {props.kind === 'proven' ? <span aria-hidden="true" className={css.mark}>&#9670;</span> : null}
      {props.children ?? DEFAULT_TEXT[props.kind]}
    </span>
  );
  if (props.kind === 'approximate') {
    return <Tooltip content={<ApproxDetails assumptions={props.assumptions} status={props.status} />}>{pill}</Tooltip>;
  }
  if (props.tip) return <Tooltip content={props.tip}>{pill}</Tooltip>;
  return pill;
}
