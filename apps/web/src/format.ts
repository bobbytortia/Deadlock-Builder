const THIN = ' ';

function group(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, THIN);
}

/** 1 decimal place, thin-space thousands. null/NaN → em dash. */
export function fmt(n: number | null | undefined, decimals = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const neg = n < 0 ? '−' : '';
  const [i = '0', f] = Math.abs(n).toFixed(decimals).split('.');
  return neg + group(i) + (f ? '.' + f : '');
}

/** Per-hit values below 10 get 2 decimals. */
export function fmtHit(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return fmt(n, Math.abs(n) < 10 ? 2 : 1);
}

export function fmtInt(n: number): string {
  return fmt(n, 0);
}

export function fmtSigned(n: number | null | undefined, decimals = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return (n > 0 ? '+' : '') + fmt(n, decimals);
}

/** Stable hue for the text-fallback tiles. */
export function hueOf(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
  return h;
}
