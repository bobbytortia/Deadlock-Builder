import type { ReactNode } from 'react';
import { Img } from '../components/Img';
import { fmtInt } from '../format';
import { cx } from './cx';
import type { Category } from './cx';
import css from './ItemTile.module.css';
import tones from './tone.module.css';

export type ItemTileState = 'default' | 'owned' | 'affordable' | 'disabled';

interface ItemTileProps {
  name: string;
  image: string | null;
  category: Category;
  /** 1–4; shown as a roman numeral. */
  tier?: number;
  cost?: number;
  state?: ItemTileState;
  /** Makes the tile a button. Owned and disabled tiles are disabled buttons. */
  onClick?: () => void;
  /** Accessible name; defaults to the item name plus cost and state. */
  label?: string;
  size?: 'sm' | 'md';
  /** Show the name under the image (the image alt carries it either way). */
  showName?: boolean;
  /** Extra content in the corner, e.g. a remove button for a slot. */
  children?: ReactNode;
  'data-testid'?: string;
}

const ROMAN = ['', 'I', 'II', 'III', 'IV'];

export function ItemTile({
  name,
  image,
  category,
  tier,
  cost,
  state = 'default',
  onClick,
  label,
  size = 'md',
  showName = true,
  children,
  'data-testid': testId,
}: ItemTileProps) {
  const cls = cx(css.tile, css[size], tones[category], state !== 'default' && css[state]);
  const accessibleName = label ?? `${name}${cost !== undefined ? `, ${cost} souls` : ''}${state === 'owned' ? ' (owned)' : ''}`;
  const body = (
    <>
      <span className={css.art}>
        <Img src={image} name={name} width={size === 'sm' ? 36 : 48} />
        {tier ? <span className={css.tier} aria-hidden="true">{ROMAN[tier] ?? tier}</span> : null}
        {state === 'owned' ? <span className={css.check} aria-hidden="true">&#10003;</span> : null}
      </span>
      {showName ? <span className={css.name}>{name}</span> : null}
      {cost !== undefined ? <span className={css.cost}>{fmtInt(cost)}</span> : null}
    </>
  );
  if (onClick) {
    return (
      <span className={css.wrap} data-testid={testId}>
        <button
          type="button"
          className={cls}
          onClick={onClick}
          disabled={state === 'owned' || state === 'disabled'}
          aria-label={accessibleName}
          data-state={state}
          data-category={category}
        >
          {body}
        </button>
        {children}
      </span>
    );
  }
  return (
    <span className={css.wrap} data-testid={testId}>
      <span className={cls} data-state={state} data-category={category}>{body}</span>
      {children}
    </span>
  );
}

/** An empty build slot: a dashed frame with a short label. */
export function EmptyTile({ label, size = 'md', 'data-testid': testId }: { label: string; size?: 'sm' | 'md'; 'data-testid'?: string }) {
  return (
    <span className={cx(css.tile, css.empty, css[size])} data-testid={testId}>
      <span className={css.emptyLabel}>{label}</span>
    </span>
  );
}
