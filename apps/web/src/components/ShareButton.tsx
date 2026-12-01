import { useState } from 'react';
import { useData } from '../data/dataset';
import { encodeHash } from '../state/share';
import type { AppState } from '../state/build';
import { Button } from '../ui/Button';
import { useAnnounce } from './toast';

/** Copies the build link. "Link copied" is announced once, through the shared status region (not from the button). */
export function ShareButton({
  app,
  size = 'md',
  label = 'Share',
  variant = 'primary',
}: {
  app: AppState;
  size?: 'sm' | 'md';
  label?: string;
  variant?: 'primary' | 'default';
}) {
  const idx = useData();
  const announce = useAnnounce();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const url = `${location.origin}${location.pathname}${location.search}${encodeHash(idx, app)}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt('Copy this link', url);
    }
    setCopied(true);
    announce('Link copied');
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <Button variant={variant} size={size} onClick={copy} title="Copy a link to this build">
      {copied ? 'Link copied' : label}
    </Button>
  );
}
