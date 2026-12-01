import { useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { cx } from './cx';
import type { Tone } from './cx';
import css from './Tabs.module.css';
import tones from './tone.module.css';

export interface TabItem<K extends string> {
  id: K;
  label: ReactNode;
  /** Colour of the underline/fill, e.g. an item category. Defaults to gold. */
  tone?: Tone;
  /** Extra content after the label (a count, an icon). */
  extra?: ReactNode;
  /** Accessible name when the label is not plain text. */
  ariaLabel?: string;
}

interface TabsProps<K extends string> {
  items: ReadonlyArray<TabItem<K>>;
  value: K;
  onChange: (id: K) => void;
  /** Accessible name of the tab list. */
  label: string;
  /** Shared prefix for tab and panel ids; pair with <TabPanel idBase=…>. */
  idBase: string;
  /** `primary`: display type with a gold underline. `segmented`: filled pills, coloured by tone. */
  variant?: 'primary' | 'segmented';
  className?: string;
}

export const tabId = (idBase: string, id: string) => `${idBase}-tab-${id}`;
export const panelId = (idBase: string, id: string) => `${idBase}-panel-${id}`;

/**
 * ARIA tabs with a roving tab index. Left/Right arrows move and select (wrapping); Home and End jump to the ends.
 * https://www.w3.org/WAI/ARIA/apg/patterns/tabs/
 */
export function Tabs<K extends string>({ items, value, onChange, label, idBase, variant = 'primary', className }: TabsProps<K>) {
  const refs = useRef(new Map<K, HTMLButtonElement>());
  const move = (to: number) => {
    const next = items[(to + items.length) % items.length];
    if (!next) return;
    onChange(next.id);
    refs.current.get(next.id)?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    switch (e.key) {
      case 'ArrowRight': move(i + 1); break;
      case 'ArrowLeft': move(i - 1); break;
      case 'Home': move(0); break;
      case 'End': move(items.length - 1); break;
      default: return;
    }
    e.preventDefault();
  };
  return (
    <div role="tablist" aria-label={label} aria-orientation="horizontal" className={cx(css.list, css[variant], className)}>
      {items.map((t, i) => {
        const selected = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => {
              if (el) refs.current.set(t.id, el);
              else refs.current.delete(t.id);
            }}
            type="button"
            role="tab"
            id={tabId(idBase, t.id)}
            aria-selected={selected}
            aria-controls={panelId(idBase, t.id)}
            aria-label={t.ariaLabel}
            tabIndex={selected ? 0 : -1}
            className={cx(css.tab, tones[t.tone ?? 'gold'])}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            <span className={css.label}>{t.label}</span>
            {t.extra}
          </button>
        );
      })}
    </div>
  );
}

interface TabPanelProps {
  idBase: string;
  id: string;
  active: boolean;
  /** `always` keeps the content mounted (hidden) when inactive, so its state survives a tab switch. */
  mount?: 'always' | 'active';
  className?: string;
  children?: ReactNode;
}

export function TabPanel({ idBase, id, active, mount = 'active', className, children }: TabPanelProps) {
  return (
    <div
      role="tabpanel"
      id={panelId(idBase, id)}
      aria-labelledby={tabId(idBase, id)}
      hidden={!active}
      className={className}
    >
      {active || mount === 'always' ? children : null}
    </div>
  );
}
