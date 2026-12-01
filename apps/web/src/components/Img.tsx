import { useState } from 'react';
import { hueOf } from '../format';
import s from '../styles/ui.module.css';

interface Props {
  src: string | null;
  /** Alt text, and the text label shown when there is no image. */
  name: string;
  /**
   * Overrides the alt text. `''` marks the image decorative, for when the name is already visible next to it (a hero card):
   * the image gets an empty alt and no title, and the text fallback is hidden from assistive technology.
   */
  alt?: string;
  width?: number;
  height?: number;
  className?: string;
}

/** Image from the dataset, or a coloured tile with the name when the image is null or fails to load. */
export function Img({ src, name, alt, width = 40, height = width, className }: Props) {
  const [failed, setFailed] = useState(false);
  const style = className ? undefined : { width, height };
  if (!src || failed) {
    return (
      <span
        className={`${s.fallback} ${className ?? ''}`}
        style={{ ...style, flex: 'none', background: `hsl(${hueOf(name)} 35% 32%)` }}
        {...(alt === '' ? { 'aria-hidden': true } : { role: 'img', 'aria-label': alt ?? name })}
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
      alt={alt ?? name}
      title={alt === '' ? undefined : name}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
