import { useMemo, useState } from 'react';
import { useData } from '../data/dataset';
import { Img } from './Img';
import s from '../styles/ui.module.css';

export function HeroPicker({ onPick }: { onPick: (heroKey: string) => void }) {
  const { dataset } = useData();
  const [q, setQ] = useState('');
  const heroes = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return [...dataset.heroes]
      .sort((a, b) => a.name.localeCompare(b.name))
      .filter((h) => !needle || h.name.toLowerCase().includes(needle));
  }, [dataset, q]);
  return (
    <section aria-label="Hero picker">
      <h1>Choose a hero</h1>
      <p className={s.muted}>Pick a hero to start a build.</p>
      <input
        className={`${s.input} ${s.search}`}
        type="search"
        placeholder="Search heroes"
        aria-label="Search heroes"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className={s.heroGrid}>
        {heroes.map((h) => (
          <button key={h.key} className={s.heroCard} onClick={() => onPick(h.key)}>
            <Img src={h.images.card} name={h.name} className={s.heroCardImg} />
            <span className={s.heroName}>{h.name}</span>
            <span className={`${s.muted} ${s.small}`}>Released {h.releaseDate}</span>
          </button>
        ))}
        {heroes.length === 0 ? <p className={s.muted}>No heroes match &ldquo;{q}&rdquo;.</p> : null}
      </div>
    </section>
  );
}
