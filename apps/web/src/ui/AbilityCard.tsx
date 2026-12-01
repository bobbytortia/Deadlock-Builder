import type { ReactNode } from 'react';
import type { AbilityState } from '@dbm/schema';
import { Img } from '../components/Img';
import { cx } from './cx';
import css from './AbilityCard.module.css';

interface AbilityCardProps {
  name: string;
  image: string | null;
  state: AbilityState;
  /** Without it the pips are read-only. */
  onChange?: (state: AbilityState) => void;
  ultimate?: boolean;
  /** Status badges next to the name (approximate, utility). */
  badges?: ReactNode;
  /** Description, tier list and so on. */
  children?: ReactNode;
  /** Highest upgrade tier. */
  maxTier?: number;
  'data-testid'?: string;
}

/**
 * An ability with its state pips: a lock, the unlocked base, then one diamond per upgrade tier.
 * Each pip is a toggle button (aria-pressed is true for the current state); pips up to the current tier are lit.
 */
export function AbilityCard({ name, image, state, onChange, ultimate = false, badges, children, maxTier = 3, 'data-testid': testId }: AbilityCardProps) {
  const level = state === 'locked' ? -1 : state;
  const options: Array<{ value: AbilityState; label: string; kind: 'lock' | 'base' | 'tier' }> = [
    { value: 'locked', label: 'Locked', kind: 'lock' },
    { value: 0, label: 'Base', kind: 'base' },
    ...Array.from({ length: maxTier }, (_, i) => ({ value: (i + 1) as AbilityState, label: `T${i + 1}`, kind: 'tier' as const })),
  ];
  return (
    <div className={cx(css.card, state === 'locked' && css.isLocked, ultimate && css.ultimate)} data-testid={testId}>
      <div className={css.head}>
        <span className={css.icon}>
          <Img src={image} name={name} width={44} />
        </span>
        <span className={css.titleBox}>
          <strong className={css.name}>{name}</strong>
          {ultimate || badges ? (
            <span className={css.badges}>
              {ultimate ? <span className={css.ultMark}>Ultimate</span> : null}
              {badges}
            </span>
          ) : null}
        </span>
      </div>
      <div className={css.pips} role="group" aria-label={`${name} state`}>
        {options.map((o) => {
          const lit = o.kind === 'lock' ? state === 'locked' : o.value !== 'locked' && level >= o.value;
          return (
            <button
              key={String(o.value)}
              type="button"
              className={cx(css.pip, css[o.kind], lit && css.lit)}
              aria-pressed={state === o.value}
              aria-label={o.kind === 'tier' ? `Tier ${String(o.value)}` : o.label}
              title={o.kind === 'tier' ? `Tier ${String(o.value)}` : o.label}
              disabled={!onChange}
              onClick={() => onChange?.(o.value)}
            >
              <span aria-hidden="true" className={css.shape} />
            </button>
          );
        })}
        <span className={css.stateText} aria-hidden="true">
          {state === 'locked' ? 'Locked' : state === 0 ? 'Base' : `Tier ${state}`}
        </span>
      </div>
      {children ? <div className={css.body}>{children}</div> : null}
    </div>
  );
}
