import { useId, useMemo, useState } from 'react';
import type { Item, Prop } from '@dbm/schema';
import { useData } from '../data/dataset';
import { fmtInt } from '../format';
import { canAdd, MAX_ITEMS } from '../state/build';
import type { BuildAction, BuildState, Category } from '../state/build';
import { cx } from '../ui/cx';
import { ItemTile } from '../ui/ItemTile';
import { Panel, PanelHeader } from '../ui/Panel';
import { TabPanel, Tabs } from '../ui/Tabs';
import tones from '../ui/tone.module.css';
import { CATEGORY_LABEL } from './ItemSlots';
import { Tip } from './Tip';
import { useToast } from './toast';
import s from '../styles/ui.module.css';
import css from './Shop.module.css';

const TIERS = [800, 1600, 3200, 6400] as const;
const ROMAN = ['I', 'II', 'III', 'IV'] as const;
/** Deadlock's own shop order. */
const CATEGORIES: Category[] = ['weapon', 'vitality', 'spirit'];

const num = (n: number) => String(Number(n.toFixed(2)));

export function formatProp(p: Prop): string {
  const v = p.value.base;
  let out: string;
  switch (p.unit) {
    case 'percent': out = `${num(v)}%`; break;
    case 'seconds': out = `${num(v)}s`; break;
    case 'meters': out = `${num(v)}m`; break;
    case 'meters_per_second': out = `${num(v)} m/s`; break;
    case 'per_second': out = `${num(v)}/s`; break;
    case 'multiplier': out = `×${num(v)}`; break;
    default: out = num(v);
  }
  const spirit = p.value.scales.find((x) => x.type === 'spirit');
  if (spirit) out += ` (+${num(spirit.coef)} × spirit power)`;
  return out;
}

export function ItemTooltip({ item }: { item: Item }) {
  const { itemByKey } = useData();
  return (
    <div className={s.itemTip}>
      <h4>{item.name} &middot; {fmtInt(item.cost)} souls</h4>
      {item.description ? <p>{item.description}</p> : null}
      {item.sections.map((sec, i) => (
        <div key={i}>
          <div className={s.sectionTag}>
            {sec.type}
            {sec.cooldown ? ` · ${num(sec.cooldown)}s cooldown` : ''}
          </div>
          {sec.description ? <p>{sec.description}</p> : null}
          <ul>
            {sec.propKeys.flatMap((k) => {
              const p = item.props[k];
              return p ? [<li key={k}>{p.label ?? k}: {formatProp(p)}</li>] : [];
            })}
          </ul>
        </div>
      ))}
      {item.components.length ? (
        <p className={s.muted}>Components: {item.components.map((k) => itemByKey.get(k)?.name ?? k).join(', ')}</p>
      ) : null}
    </div>
  );
}

function TabIcon({ cat }: { cat: Category }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  // Decorative: the text label stays beside it, and a missing file shows nothing.
  return <img className={css.tabIcon} src={`/img/ui/${cat}.png`} alt="" onError={() => setFailed(true)} />;
}

interface ShopProps {
  build: BuildState;
  dispatch: (a: BuildAction) => void;
  /** `bare` drops the panel frame and heading, for the shop drawer (which has its own title). */
  variant?: 'panel' | 'bare';
  /** Keep search and tabs pinned while the tiers scroll (when the shop sits in its own scroll box). */
  stickyControls?: boolean;
}

/**
 * The item shop: category tabs coloured by category, one row of tiles per tier, and a search across all items.
 * Clicking a tile adds the item; owned items are marked and disabled (remove them from the build's slots).
 */
export function Shop({ build, dispatch, variant = 'panel', stickyControls = false }: ShopProps) {
  const { dataset } = useData();
  const toast = useToast();
  const idBase = `shop-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [tab, setTab] = useState<Category>('weapon');
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return dataset.items
      .filter((i) => !needle || i.name.toLowerCase().includes(needle))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [dataset, q]);
  const counts = useMemo(() => {
    const c: Record<Category, number> = { weapon: 0, spirit: 0, vitality: 0 };
    for (const i of filtered) c[i.slot]++;
    return c;
  }, [filtered]);

  const add = (item: Item) => {
    const r = canAdd(build, item.key);
    if (r === 'full') toast('Your build is full (12 items). Remove one first.');
    else if (r === 'duplicate') toast(`${item.name} is already in your build.`);
    else dispatch({ type: 'addItem', key: item.key });
  };

  const tabs = CATEGORIES.map((c) => ({
    id: c,
    tone: c,
    label: (
      <>
        <TabIcon cat={c} />
        {CATEGORY_LABEL[c]}
      </>
    ),
    // While searching, each tab shows how many items match.
    extra: q ? <span className={css.count}>({counts[c]})</span> : undefined,
  }));

  const content = (
    <>
      <div className={cx(css.controls, stickyControls && css.sticky)}>
        <input
          className={css.search}
          type="search"
          placeholder="Search all items"
          aria-label="Search items"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Tabs idBase={idBase} label="Item category" variant="segmented" items={tabs} value={tab} onChange={setTab} />
      </div>
      {CATEGORIES.map((c) => (
        <TabPanel key={c} idBase={idBase} id={c} active={tab === c} className={cx(css.tiers, tones[c])}>
          {TIERS.map((cost, ti) => {
            const items = filtered.filter((i) => i.slot === c && i.cost === cost);
            return (
              <div key={cost} className={css.tierRow} data-testid={`tier-col-${ti + 1}`}>
                <h3 className={css.tierHead}>
                  <span>Tier {ROMAN[ti]}</span>
                  <span className={css.tierCost}>{fmtInt(cost)}</span>
                </h3>
                <div className={css.tiles}>
                  {items.map((item) => (
                    <Tip key={item.key} focusable={false} className={css.tipAnchor} content={<ItemTooltip item={item} />}>
                      <ItemTile
                        name={item.name}
                        image={item.image}
                        category={item.slot}
                        state={build.items.includes(item.key) ? 'owned' : 'default'}
                        size="sm"
                        onClick={() => add(item)}
                      />
                    </Tip>
                  ))}
                  {items.length === 0 ? <span className={css.none}>{q ? 'No match' : 'None'}</span> : null}
                </div>
              </div>
            );
          })}
        </TabPanel>
      ))}
    </>
  );

  if (variant === 'bare') return <div className={css.shop}>{content}</div>;
  return (
    <Panel label="Shop" className={css.shop}>
      <PanelHeader title="Shop" meta={`${build.items.length} / ${MAX_ITEMS} items`} />
      {content}
    </Panel>
  );
}
