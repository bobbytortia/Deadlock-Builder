import { useMemo } from 'react';
import { useData } from '../data/dataset';
import css from './HomeBanner.module.css';

const STRIP_SIZE = 8;

const NOTES: ReadonlyArray<readonly [string, string]> = [
  ['Build calculator', 'Every stat and damage number, worked out live.'],
  ['Best build and buy order', 'The strongest items for your souls, step by step.'],
  ['Community builds', 'Popular builds from real matches.'],
  ['Compare', 'Two builds side by side.'],
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-30" -> "30 Nov 2026" (UTC, so the day never shifts); null when it is not a real date. */
export function formatGameUpdate(iso: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return `${d} ${MONTHS[mo - 1]} ${y}`;
}

export function HomeBanner() {
  const { dataset } = useData();
  const art = useMemo(() => {
    const withArt = [...dataset.heroes]
      .filter((h) => h.images.card)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (withArt.length <= STRIP_SIZE) return withArt;
    // An even spread across the A-Z roster.
    return Array.from({ length: STRIP_SIZE }, (_, i) => withArt[Math.floor((i * withArt.length) / STRIP_SIZE)]!);
  }, [dataset]);
  const updated = formatGameUpdate(dataset.meta.gameUpdate ?? '');
  return (
    <section className={css.banner} aria-labelledby="home-banner-title">
      <div className={css.strip} aria-hidden="true">
        {art.map((h) => (
          <img key={h.key} className={css.portrait} src={h.images.card!} alt="" loading="eager" draggable={false} />
        ))}
      </div>
      <div className={css.shade} aria-hidden="true" />
      <div className={css.content}>
        <h1 id="home-banner-title" className={css.title}>
          <span className={css.titleA}>Deadlock</span> <span className={css.titleB}>Build Maker</span>
        </h1>
        <p className={css.tagline}>Plan item builds for any hero and see the real numbers.</p>
        <ul className={css.notes}>
          {NOTES.map(([title, text]) => (
            <li key={title} className={css.note}>
              <strong className={css.noteTitle}>{title}</strong> <span className={css.noteText}>{text}</span>
            </li>
          ))}
        </ul>
        {updated ? <p className={css.date}>Game data: update of {updated}</p> : null}
      </div>
    </section>
  );
}
