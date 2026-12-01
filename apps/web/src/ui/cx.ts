/** Join class names, skipping falsy values. */
export function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(' ');
}

export type Category = 'weapon' | 'vitality' | 'spirit';
export type Tone = Category | 'gold' | 'neutral' | 'danger' | 'approx';
