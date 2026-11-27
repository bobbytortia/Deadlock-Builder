import { useState } from 'react';
import { hueOf } from '../format';
import s from '../styles/ui.module.css';

interface Props {
  src: string | null;
  /** Alt text, and the text label shown when there is no image. */
  name: string;
  width?: number;
  height?: number;
  className?: string;
}

/** Image from the dataset, or a coloured tile with the name when the image is null or fails to load. */
export function Img({ src, name, width = 40, height = width, className }: Props) {
  const [failed, setFailed] = useState(false);
  const style = className ? undefined : { width, height };
  if (!src || failed) {
    return (
      <span
        className={`${s.fallback} ${className ?? ''}`}
        style={{ ...style, flex: 'none', background: `hsl(${hueOf(name)} 35% 32%)` }}
        role="img"
        aria-label={name}
        data-testid="img-fallback"
      >
        {name}
      </span>
    );
  }
  return (
    <img
      className={`${s.img} ${className ?? ''}`}
      style={style}
      src={src}
      alt={name}
      title={name}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
