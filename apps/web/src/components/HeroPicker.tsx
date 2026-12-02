import { useMemo, useState } from 'react';
import { useData } from '../data/dataset';
import { Img } from './Img';
import s from '../styles/ui.module.css';
import h from './HeroPicker.module.css';

export function HeroPicker({ onPick }: { onPick: (heroKey: string) => void }) {
  const { dataset } = useData();
  const [q, setQ] = useState('');
  const heroes = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return [...dataset.heroes]
      .sort((a, b) => a.name.localeCompare(b.name))
      .filter((x) => !needle || x.name.toLowerCase().includes(needle));
  }, [dataset, q]);
  return (
    <section aria-label="Hero picker" className={h.page}>
      <div className={h.head}>
        <div>
          <h2 className={h.title}>Choose a hero</h2>
          <p className={h.intro}>Pick a hero to start a build. Every number is calculated from the wiki data.</p>
        </div>
        <input
          className={`${s.input} ${h.search}`}
          type="search"
          placeholder="Search heroes"
          aria-label="Search heroes"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div className={h.grid}>
        {heroes.map((x) => (
          <button key={x.key} type="button" className={h.card} data-hero={x.key} data-hero-name={x.name} onClick={() => onPick(x.key)}>
            <Img src={x.images.card} name={x.name} alt="" className={h.art} />
            <span className={h.meta}>
              <span className={h.name}>{x.name}</span>{' '}
              <span className={h.date}>Released {x.releaseDate}</span>
            </span>
          </button>
        ))}
        {heroes.length === 0 ? <p className={h.empty}>No heroes match &ldquo;{q}&rdquo;.</p> : null}
      </div>
    </section>
  );
}
