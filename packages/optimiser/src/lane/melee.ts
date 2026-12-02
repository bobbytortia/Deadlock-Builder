/**
 * Melee-heavy heroes (spec lane-mode §5.3, ASSUMPTION(A126)): they throw 3 heavy melee per 10 s of the trade window instead of
 * 1. Hero key → why it is on the list. Contents approved by the user at plan review (ruling R1).
 */
export const MELEE_HEAVY: Readonly<Record<string, string>> = {
  hero_atlas: 'Abrams: melee playstyle and melee items',
  hero_punkgoat: 'Billy: Bashdown, Blasted',
  hero_nano: 'Calico: Leaping Slash',
  hero_yamato: 'Yamato: Flying Slash',
};

/** ASSUMPTION(A126): heavy melee hits per 10 s of window. */
export const heavyMeleePer10s = (heroKey: string, list: Readonly<Record<string, string>> = MELEE_HEAVY): number => (heroKey in list ? 3 : 1);
