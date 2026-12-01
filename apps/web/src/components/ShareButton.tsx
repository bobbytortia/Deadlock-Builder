import { useState } from 'react';
import { useData } from '../data/dataset';
import { encodeHash } from '../state/share';
import type { AppState } from '../state/build';
import { Button } from '../ui/Button';

export function ShareButton({ app, size = 'md' }: { app: AppState; size?: 'sm' | 'md' }) {
  const idx = useData();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const url = `${location.origin}${location.pathname}${location.search}${encodeHash(idx, app)}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt('Copy this link', url);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <Button variant="primary" size={size} onClick={copy} title="Copy a link to this build">
      <span aria-live="polite">{copied ? 'Link copied' : 'Share'}</span>
    </Button>
  );
}
