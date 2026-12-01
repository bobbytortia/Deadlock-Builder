import { useData } from '../data/dataset';
import { fmtInt } from '../format';
import { BASE_SLOTS, investmentBonus, MAX_ITEMS, spendByCategory } from '../state/build';
import type { BuildAction, BuildState, Category } from '../state/build';
import { Button, IconButton } from '../ui/Button';
import { cx } from '../ui/cx';
import { EmptyTile, ItemTile } from '../ui/ItemTile';
import { Panel, PanelHeader } from '../ui/Panel';
import tones from '../ui/tone.module.css';
import css from './ItemSlots.module.css';

export const CATEGORY_LABEL: Record<Category, string> = { weapon: 'Weapon', spirit: 'Spirit', vitality: 'Vitality' };
const CATEGORY_ORDER: Category[] = ['weapon', 'vitality', 'spirit'];
const BONUS_UNIT: Record<Category, string> = { weapon: '% weapon damage', spirit: ' spirit power', vitality: '% max health' };

interface ItemSlotsProps {
  build: BuildState;
  dispatch: (a: BuildAction) => void;
  /** When the shop is in a drawer, a button in the header opens it. */
  onOpenShop?: () => void;
}

/** The build's 12 item slots (9 base, 3 extra after Walkers), framed by category, with the souls/investment line. */
export function ItemSlots({ build, dispatch, onOpenShop }: ItemSlotsProps) {
  const { dataset, itemByKey } = useData();
  const total = build.items.reduce((sum, k) => sum + (itemByKey.get(k)?.cost ?? 0), 0);
  const spend = spendByCategory(dataset, build.items);

  const slot = (i: number) => {
    const key = build.items[i];
    const item = key ? itemByKey.get(key) : undefined;
    const extra = i >= BASE_SLOTS;
    if (!item) {
      return (
        <div key={i} className={css.slot} data-testid={`slot-${i}`} data-empty="true">
          <EmptyTile label={extra ? `Extra ${i - BASE_SLOTS + 1}` : `Slot ${i + 1}`} />
        </div>
      );
    }
    return (
      <div key={i} className={css.slot} data-testid={`slot-${i}`}>
        <ItemTile name={item.name} image={item.image} category={item.slot} tier={item.tier} cost={item.cost}>
          <IconButton label={`Remove ${item.name}`} size="sm" className={css.remove} onClick={() => dispatch({ type: 'removeItem', key: item.key })}>
            &times;
          </IconButton>
        </ItemTile>
      </div>
    );
  };

  return (
    <Panel label="Item slots">
      <PanelHeader
        title="Items"
        meta={`${build.items.length} / ${MAX_ITEMS}`}
        actions={
          onOpenShop ? (
            <Button size="sm" variant="primary" aria-haspopup="dialog" onClick={onOpenShop} icon="+">
              Open shop
            </Button>
          ) : null
        }
      />
      <div className={css.grid}>{Array.from({ length: BASE_SLOTS }, (_, i) => slot(i))}</div>
      <div className={css.extraLabel}>Extra (after Walkers)</div>
      <div className={cx(css.grid, css.extra)}>{Array.from({ length: MAX_ITEMS - BASE_SLOTS }, (_, i) => slot(BASE_SLOTS + i))}</div>
      <div className={css.spend}>
        <span className={css.total}>
          Total souls spent: <strong>{fmtInt(total)}</strong>
        </span>
        {CATEGORY_ORDER.map((c) => {
          const bonus = investmentBonus(dataset, c, spend[c]);
          return (
            <span key={c} className={cx(css.invest, tones[c])} data-testid={`invest-${c}`} data-category={c}>
              {CATEGORY_LABEL[c]}: {fmtInt(spend[c])} &rarr; +{bonus}{BONUS_UNIT[c]}
            </span>
          );
        })}
      </div>
    </Panel>
  );
}
