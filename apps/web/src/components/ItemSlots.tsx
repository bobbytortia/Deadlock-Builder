import { Fragment } from 'react';
import { useData } from '../data/dataset';
import { fmtInt } from '../format';
import { BASE_SLOTS, investmentBonus, MAX_ITEMS, spendByCategory } from '../state/build';
import type { BuildAction, BuildState, Category } from '../state/build';
import { Img } from './Img';
import s from '../styles/ui.module.css';

export const CATEGORY_LABEL: Record<Category, string> = { weapon: 'Weapon', spirit: 'Spirit', vitality: 'Vitality' };
export const CATEGORY_COLOR: Record<Category, string> = { weapon: '#e08a3c', spirit: '#a070e0', vitality: '#62b35a' };
const BONUS_UNIT: Record<Category, string> = { weapon: '% weapon damage', spirit: ' spirit power', vitality: '% max health' };

export function ItemSlots({ build, dispatch }: { build: BuildState; dispatch: (a: BuildAction) => void }) {
  const { dataset, itemByKey } = useData();
  const total = build.items.reduce((sum, k) => sum + (itemByKey.get(k)?.cost ?? 0), 0);
  const spend = spendByCategory(dataset, build.items);
  return (
    <section className={s.panel} aria-label="Item slots">
      <h2>
        Items <span className={`${s.muted} ${s.small}`} style={{ fontWeight: 400 }}>{build.items.length} / {MAX_ITEMS}</span>
      </h2>
      <div className={s.slotGrid}>
        {Array.from({ length: MAX_ITEMS }, (_, i) => {
          const key = build.items[i];
          const item = key ? itemByKey.get(key) : undefined;
          const extra = i >= BASE_SLOTS;
          return (
            <Fragment key={i}>
              {i === BASE_SLOTS ? <div key="extra-label" className={s.slotLabel}>Extra (after Walkers)</div> : null}
              <div
                className={`${s.slot} ${item ? s.slotFull : ''} ${extra ? s.slotExtra : ''}`}
                data-testid={`slot-${i}`}
              >
                {item ? (
                  <>
                    {item.image ? <Img src={item.image} name={item.name} width={36} /> : null}
                    <span className={s.slotName}>
                      {item.name}
                      <br />
                      <span className={`${s.badge}`} style={{ borderColor: CATEGORY_COLOR[item.slot] }}>{fmtInt(item.cost)}</span>
                    </span>
                    <button className={s.removeBtn} aria-label={`Remove ${item.name}`} onClick={() => dispatch({ type: 'removeItem', key: item.key })}>
                      &times;
                    </button>
                  </>
                ) : (
                  <span className={`${s.muted} ${s.small}`}>{extra ? 'Extra slot' : `Slot ${i + 1}`} (empty)</span>
                )}
              </div>
            </Fragment>
          );
        })}
      </div>
      <div className={s.spend}>
        <span>Total souls spent: <strong>{fmtInt(total)}</strong></span>
        {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => {
          const bonus = investmentBonus(dataset, c, spend[c]);
          return (
            <span key={c} style={{ color: CATEGORY_COLOR[c] }}>
              {CATEGORY_LABEL[c]}: {fmtInt(spend[c])} &rarr; +{bonus}{BONUS_UNIT[c]}
            </span>
          );
        })}
      </div>
    </section>
  );
}
