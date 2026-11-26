import { useState } from 'react';
import { useData } from '../data/dataset';
import { encodeHash } from '../state/share';
import type { AppState } from '../state/build';
import s from '../styles/ui.module.css';

export function ShareButton({ app }: { app: AppState }) {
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
    <button className={`${s.btn} ${s.btnPrimary}`} onClick={copy}>
      {copied ? 'Copied' : 'Copy link'}
    </button>
  );
}
