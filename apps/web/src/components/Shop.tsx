import { Fragment, useMemo, useState } from 'react';
import type { Item, Prop } from '@dbm/schema';
import { useData } from '../data/dataset';
import { fmtInt } from '../format';
import { canAdd } from '../state/build';
import type { BuildAction, BuildState, Category } from '../state/build';
import { CATEGORY_COLOR, CATEGORY_LABEL } from './ItemSlots';
import { Img } from './Img';
import { Tip } from './Tip';
import { useToast } from './toast';
import s from '../styles/ui.module.css';

const TIERS = [800, 1600, 3200, 6400] as const;
const CATEGORIES: Category[] = ['weapon', 'spirit', 'vitality'];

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
  return <img className={s.img} style={{ width: 18, height: 18 }} src={`/img/ui/${cat}.png`} alt="" onError={() => setFailed(true)} />;
}

export function Shop({ build, dispatch }: { build: BuildState; dispatch: (a: BuildAction) => void }) {
  const { dataset } = useData();
  const toast = useToast();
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

  return (
    <section className={s.panel} aria-label="Shop">
      <h2>Shop</h2>
      <div className={s.row} style={{ marginBottom: 10 }}>
        <input
          className={`${s.input} ${s.search}`}
          type="search"
          placeholder="Search all items"
          aria-label="Search items"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div className={s.tabs} role="tablist" aria-label="Item category">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            role="tab"
            aria-selected={tab === c}
            className={s.tab}
            style={{ ['--tabColor' as string]: CATEGORY_COLOR[c] }}
            onClick={() => setTab(c)}
          >
            <TabIcon cat={c} /> {CATEGORY_LABEL[c]}
            {q ? <span className={s.small}>({counts[c]})</span> : null}
          </button>
        ))}
      </div>
      <div className={s.tierCols} role="tabpanel" style={{ ['--tabColor' as string]: CATEGORY_COLOR[tab] }}>
        {TIERS.map((cost, ti) => {
          const items = filtered.filter((i) => i.slot === tab && i.cost === cost);
          return (
            <div key={cost} className={s.tierCol} data-testid={`tier-col-${ti + 1}`}>
              <h3>Tier {ti + 1} &middot; {fmtInt(cost)}</h3>
              <div className={s.tierItems}>
                {items.map((item) => {
                  const owned = build.items.includes(item.key);
                  return (
                    <Fragment key={item.key}>
                      <Tip focusable={false} content={<ItemTooltip item={item} />}>
                        <button className={s.tile} disabled={owned} onClick={() => add(item)} aria-label={`${item.name}, ${item.cost} souls${owned ? ' (owned)' : ''}`}>
                          {item.image ? <Img src={item.image} name={item.name} width={32} /> : null}
                          <span className={s.tileName}>{item.name}</span>
                        </button>
                      </Tip>
                    </Fragment>
                  );
                })}
                {items.length === 0 ? <span className={`${s.muted} ${s.small}`}>None</span> : null}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
