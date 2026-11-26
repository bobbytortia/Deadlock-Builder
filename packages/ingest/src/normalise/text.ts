/** Turn wiki / Lang markup into readable plain text (spec §5.3, §5.5). */

const ENTITIES: Record<string, string> = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'" };

/** `BonusWeaponDamage` → `Bonus Weapon Damage`; `bonus_weapon_damage` → `Bonus Weapon Damage`. */
export function splitWords(id: string): string {
  return id
    .replace(/[_\s]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .trim()
    .replace(/\b([a-z])/g, (c) => c.toUpperCase());
}

export function cleanText(input: string): string {
  let s = input;
  // {g:citadel_inline_attribute:'BonusWeaponDamage'} → "Bonus Weapon Damage"
  s = s.replace(/\{g:citadel_inline_attribute:'([^']*)'\}/g, (_m, x: string) => splitWords(x));
  // any other {g:...} / {s:...} placeholder carries no readable value → drop
  s = s.replace(/\{[a-z]:[^}]*\}/gi, '');
  s = s.replace(/<br\s*\/?>/gi, ' ');
  s = s.replace(/<[^>]+>/g, '');
  s = s.replace(/&(nbsp|amp|lt|gt|quot|apos|#39);/g, (m) => ENTITIES[m] ?? m);
  return s.replace(/\s+/g, ' ').trim();
}
