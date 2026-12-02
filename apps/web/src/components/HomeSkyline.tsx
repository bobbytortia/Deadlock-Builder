import type { ReactNode } from 'react';
import shell from '../shell/Shell.module.css';
import css from './HomeSkyline.module.css';

/*
 * Original vector art (docs/specs/home-banner.md, amendment 2026-12-02): New York at night in the 1920s, drawn
 * in the site's own palette. Nothing here is traced from game art. Four depth layers of towers (far = lighter and
 * hazier, near = darker), a low moon behind thin cloud, rooftop water tanks, an elevated railway in front and a fog
 * band at street level. Lit windows come from a fixed hash, so the pattern is the same on every render.
 *
 * The scene is drawn on x 0-1600 and padded out to a 2400-wide viewBox (x -640 to 1760) so a wide, short banner
 * never crops the towers. The two spires sit right of the banner's text column on desktop and in the centre crop
 * on phones. The city is drawn 50 units low (SHIFT) so street level and the railway land at the banner's bottom edge.
 */

const X0 = -640;
const W = 2400;
const H = 600;
const SHIFT = 50;

/** A tier is one rectangle from `top` down to the ground: [x, top, width]. */
type Tier = readonly [x: number, top: number, w: number];

/** A tower: base x and width, base top, then setbacks as [inset from the base's left edge, top]. */
function tower(x: number, w: number, top: number, ...setbacks: ReadonlyArray<readonly [number, number]>): Tier[] {
  return [[x, top, w], ...setbacks.map(([inset, t]): Tier => [x + inset, t, w - 2 * inset])];
}

/** FNV-style hash of a few integers to [0, 1). Deterministic: no Math.random. */
function hash(...n: number[]): number {
  let h = 2166136261;
  for (const v of n) h = Math.imul(h ^ (v | 0), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

interface Layer {
  seed: number;
  fill: string;
  towers: Tier[][];
  /** Window cell size (w, h) and grid step (x, y). */
  win: readonly [w: number, h: number, sx: number, sy: number];
  /** Share of windows lit, before the left-side calming. */
  density: number;
  /** Lowest y that gets windows (fog and railway cover the rest). */
  floor: number;
}

/** The title sits on the left, so windows thin out there: 15% at x <= 160, full at x >= 760. */
function calm(x: number): number {
  const t = Math.min(1, Math.max(0, (x - 160) / 600));
  return 0.15 + 0.85 * t * t;
}

function tiersPath(towers: Tier[][]): string {
  let d = '';
  for (const t of towers) for (const [x, top, w] of t) d += `M${x} ${top}h${w}V${H}h${-w}z`;
  return d;
}

/** Lit windows of one layer as two path strings: ordinary gold, and a few brighter ones. */
function windows(layer: Layer): [string, string] {
  const [ww, wh, sx, sy] = layer.win;
  let warm = '';
  let hot = '';
  layer.towers.forEach((tiers, b) => {
    tiers.forEach(([x, top, w], ti) => {
      if (w < 16) return; // masts and needles stay dark
      const later = tiers.slice(ti + 1);
      const cols = Math.floor((w - 6) / sx);
      const x0 = x + (w - (cols - 1) * sx - ww) / 2;
      for (let r = 0; ; r++) {
        const y = top + 7 + r * sy;
        if (y > layer.floor) break;
        // Some floors are busy, most are quiet: gives runs of light instead of noise.
        const busy = hash(layer.seed, b, ti, r, -1, 99) < 0.22 ? 2.6 : 0.6;
        for (let c = 0; c < cols; c++) {
          const wx = x0 + c * sx;
          if (later.some(([lx, , lw]) => wx + ww > lx && wx < lx + lw)) continue; // a taller tier covers it
          const roll = hash(layer.seed, b, ti, r, c);
          if (roll >= layer.density * busy * calm(wx)) continue;
          const rect = `M${+wx.toFixed(1)} ${y}h${ww}v${wh}h${-ww}z`;
          if (roll < layer.density * 0.12) hot += rect;
          else warm += rect;
        }
      }
    });
  });
  return [warm, hot];
}

/* ───── the city, back to front ───── */

const FAR: Layer = {
  seed: 1,
  fill: '#281f16',
  win: [2, 3, 7, 9],
  density: 0.07,
  floor: 440,
  towers: [
    tower(0, 70, 372), tower(60, 50, 350), tower(105, 80, 386), tower(180, 40, 336, [8, 312]), tower(215, 90, 378),
    tower(300, 60, 352), tower(355, 40, 362), tower(390, 70, 344, [12, 320]), tower(455, 40, 318, [8, 292], [14, 274]),
    tower(490, 90, 382), tower(575, 60, 356), tower(630, 80, 372), tower(705, 50, 340), tower(750, 100, 366),
    tower(845, 60, 334, [10, 312]), tower(900, 90, 376), tower(985, 70, 350), tower(1050, 60, 328), tower(1105, 100, 370),
    tower(1200, 60, 346, [10, 322]), tower(1255, 80, 384), tower(1330, 50, 356), tower(1375, 90, 366),
    tower(1440, 40, 322, [8, 300], [14, 284]), tower(1475, 70, 376), tower(1540, 60, 350),
    tower(-640, 70, 370), tower(-575, 90, 352), tower(-490, 60, 380), tower(-435, 80, 340, [12, 318]),
    tower(-360, 100, 372), tower(-265, 60, 355), tower(-210, 90, 385), tower(-125, 50, 345), tower(-80, 85, 375),
    tower(1595, 70, 366), tower(1660, 50, 340, [8, 318]), tower(1705, 60, 378),
  ],
};

/** Empire-like: four setbacks, then a mast. */
const EMPIRE = tower(930, 160, 345, [18, 305], [38, 268], [54, 242], [70, 222], [74, 200]);

const MID: Layer = {
  seed: 2,
  fill: '#1a1510',
  win: [3, 4, 9, 12],
  density: 0.09,
  floor: 450,
  towers: [
    tower(20, 90, 398), tower(120, 70, 372, [12, 352]), tower(250, 100, 392), tower(360, 60, 362), tower(430, 80, 388),
    tower(540, 70, 352, [10, 332]), tower(620, 60, 378), tower(700, 80, 392), tower(840, 70, 372), EMPIRE,
    tower(1100, 80, 366, [12, 342]), tower(1190, 60, 386), tower(1245, 100, 352, [14, 322], [26, 298], [36, 278]),
    tower(1360, 90, 382), tower(1460, 70, 362, [12, 340]), tower(1530, 70, 392),
    tower(-640, 100, 395), tower(-535, 70, 372), tower(-470, 90, 388), tower(-380, 60, 360, [10, 340]),
    tower(-315, 110, 392), tower(-200, 80, 375), tower(-115, 60, 398), tower(-60, 85, 380),
    tower(1595, 80, 372, [12, 350]), tower(1680, 80, 395),
  ],
};

/** Chrysler-like: a setback shaft carrying a crown of nested arches. */
const CHRYSLER_X = 760;
const CHRYSLER = tower(690, 140, 382, [20, 342], [38, 300]);
const CROWN = [32, 24, 16, 9].map((r, k) => ({ y: 300 - 13 * k, r }));

const NEAR: Layer = {
  seed: 3,
  fill: '#120f0b',
  win: [4, 5, 11, 14],
  density: 0.12,
  floor: 470,
  towers: [
    tower(0, 120, 420), tower(130, 90, 402, [14, 384]), tower(240, 80, 430), tower(330, 110, 406),
    tower(450, 90, 396, [15, 374]), tower(580, 100, 416), CHRYSLER, tower(860, 100, 410), tower(965, 70, 386),
    tower(1040, 110, 400, [16, 378]), tower(1160, 80, 420), tower(1245, 90, 392, [14, 370]), tower(1345, 120, 412),
    tower(1470, 70, 396), tower(1540, 60, 426),
    tower(-640, 110, 418), tower(-525, 90, 404), tower(-430, 120, 425), tower(-305, 80, 398, [12, 380]),
    tower(-220, 110, 415), tower(-105, 100, 408), tower(1600, 90, 404), tower(1690, 70, 420),
  ],
};

const FRONT: Layer = {
  seed: 4,
  fill: '#0d0b09',
  win: [5, 6, 13, 16],
  density: 0.16,
  floor: 470,
  towers: [
    tower(0, 150, 452), tower(160, 110, 440), tower(280, 90, 462), tower(380, 130, 432), tower(520, 80, 458),
    tower(610, 120, 444), tower(740, 90, 466), tower(840, 140, 436), tower(990, 100, 458), tower(1100, 130, 440),
    tower(1240, 80, 464), tower(1330, 140, 432), tower(1480, 120, 450),
    tower(-640, 140, 450), tower(-495, 100, 438), tower(-390, 120, 460), tower(-265, 110, 444), tower(-150, 140, 456),
    tower(1600, 90, 440), tower(1690, 70, 458),
  ],
};

/** Water tanks on the roofs: [centre x, roof y, scale]. */
const NEAR_TANKS: ReadonlyArray<readonly [number, number, number]> = [[280, 430, 0.8], [612, 416, 0.75], [1200, 420, 0.8]];
const TANKS: ReadonlyArray<readonly [number, number, number]> = [
  [90, 452, 0.9], [430, 432, 1], [655, 444, 0.9], [880, 436, 1.1], [945, 436, 0.85], [1185, 440, 1], [1375, 432, 1.1],
  [1555, 450, 0.9], [-445, 438, 0.9], [1645, 440, 0.9],
];

function tank(cx: number, roof: number, s: number): string {
  const legH = 10 * s;
  const bw = 20 * s;
  const bh = 17 * s;
  const top = roof - legH - bh;
  const n = (v: number) => +v.toFixed(1);
  const legs = [-0.42, -0.14, 0.14, 0.42]
    .map((f) => `M${n(cx + f * bw - 0.8)} ${n(roof - legH)}h1.6v${n(legH)}h-1.6z`)
    .join('');
  return (
    legs +
    `M${n(cx - bw / 2 - 1)} ${n(roof - legH - 1.5)}h${n(bw + 2)}v2h${n(-bw - 2)}z` + // platform
    `M${n(cx - bw / 2)} ${n(top)}h${n(bw)}v${n(bh)}h${n(-bw)}z` + // barrel
    `M${n(cx - bw / 2 - 1.5)} ${n(top)}L${n(cx)} ${n(top - 8 * s)}L${n(cx + bw / 2 + 1.5)} ${n(top)}z` // cone roof
  );
}

/** Elevated railway: Warren-truss deck on paired posts. */
const RAIL_TOP = 474;
const RAIL_BOT = 494;
function railway(): { solid: string; lattice: string } {
  const bar = (y: number, h: number) => `M${X0} ${y}h${W}v${h}h${-W}z`;
  let solid = bar(RAIL_TOP - 4, 4) + bar(RAIL_TOP, 3) + bar(RAIL_BOT - 3, 4);
  for (let x = X0 + 4; x < X0 + W; x += 14) solid += `M${x} ${RAIL_TOP - 7}h7v3h-7z`; // ties
  for (let x = X0 + 30; x < X0 + W + 40; x += 170) {
    solid += `M${x - 9} ${RAIL_BOT}h6v${H - RAIL_BOT}h-6zM${x + 3} ${RAIL_BOT}h6v${H - RAIL_BOT}h-6z`; // posts
    solid += `M${x - 16} ${RAIL_BOT}h32v5h-32z`; // cap
  }
  let lattice = '';
  const step = 20;
  for (let x = X0; x < X0 + W; x += step) {
    lattice += `M${x} ${RAIL_BOT - 2}L${x + step / 2} ${RAIL_TOP + 2}L${x + step} ${RAIL_BOT - 2}`;
  }
  for (let x = X0 + 30; x < X0 + W + 40; x += 170) {
    lattice += `M${x - 6} ${RAIL_BOT + 14}L${x + 6} ${RAIL_BOT + 44}M${x + 6} ${RAIL_BOT + 14}L${x - 6} ${RAIL_BOT + 44}`;
    lattice += `M${x - 6} ${RAIL_BOT + 54}L${x + 6} ${RAIL_BOT + 84}M${x + 6} ${RAIL_BOT + 54}L${x - 6} ${RAIL_BOT + 84}`;
  }
  return { solid, lattice };
}

/** One crown level: a block up to the level below, topped by an arch. Each level hides the middle of the last. */
function crownLevel(k: number): string {
  const { y, r } = CROWN[k]!;
  const cx = CHRYSLER_X;
  const block = k > 0 ? `M${cx - r} ${y}h${2 * r}v${CROWN[k - 1]!.y - y}h${-2 * r}z` : '';
  return block + `M${cx - r} ${y}A${r} ${r * 0.95} 0 0 1 ${cx + r} ${y}z`;
}

/** The sunburst: a dashed gold arc just inside each arch, so its shoulders show rows of little windows. */
function crownLights(k: number): string {
  const { y, r } = CROWN[k]!;
  const cx = CHRYSLER_X;
  const ri = r - 3.5;
  return `M${cx - ri} ${y}A${ri} ${ri * 0.95} 0 0 1 ${cx + ri} ${y}`;
}

const CROWN_TOP = CROWN[CROWN.length - 1]!.y - CROWN[CROWN.length - 1]!.r * 0.9;

/** The point the city is lit from behind: rim light goes on the tower edges that face it. */
const GLOW_X = 890;

/** A faint gold rim on each tier's exposed roof ledge and the upper part of the side facing the glow. */
function rims(towers: Tier[][], crowned?: Tier[]): string {
  let d = '';
  for (const tiers of towers) {
    tiers.forEach(([x, top, w], i) => {
      const up = tiers[i + 1];
      if (!up && tiers === crowned) {
        // the crown sits on this roof, so no ledge
      } else if (up) {
        if (up[0] > x) d += `M${x} ${top}H${up[0]}`;
        if (up[0] + up[2] < x + w) d += `M${up[0] + up[2]} ${top}H${x + w}`;
      } else d += `M${x} ${top}h${w}`;
      const side = x + w / 2 < GLOW_X ? x + w : x;
      d += `M${side} ${top}v${Math.min(36, H - top)}`;
    });
  }
  return d;
}

function needle(cx: number, base: number, tip: number, w: number): string {
  return `M${cx - w / 2} ${base}L${cx} ${tip}L${cx + w / 2} ${base}z`;
}

function Scene() {
  const lit = [windows(FAR), windows(MID), windows(NEAR), windows(FRONT)] as const;
  const rail = railway();
  return (
    <svg
      className={css.svg}
      viewBox={`${X0} 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMax slice"
      xmlns="http://www.w3.org/2000/svg"
      focusable="false"
    >
      <defs>
        <linearGradient id="sky-air" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#110f0c" />
          <stop offset="0.2" stopColor="#1c1612" />
          <stop offset="0.45" stopColor="#2a2118" />
          <stop offset="0.7" stopColor="#3a2c1d" />
          <stop offset="0.85" stopColor="#433321" />
          <stop offset="1" stopColor="#17140f" />
        </linearGradient>
        <radialGradient id="sky-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#c8a463" stopOpacity="0.22" />
          <stop offset="1" stopColor="#c8a463" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="sky-backlight" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#c8a463" stopOpacity="0.3" />
          <stop offset="0.55" stopColor="#c8a463" stopOpacity="0.12" />
          <stop offset="1" stopColor="#c8a463" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="sky-fog" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4a3a26" stopOpacity="0" />
          <stop offset="0.55" stopColor="#4a3a26" stopOpacity="0.55" />
          <stop offset="1" stopColor="#4a3a26" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sky-calm" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#0f0d0b" stopOpacity="0.7" />
          <stop offset="0.5" stopColor="#0f0d0b" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect x={X0} width={W} height={H} fill="url(#sky-air)" />
      <g transform={`translate(0 ${SHIFT})`}>
        {/* city glow on the horizon, warmer right of centre */}
        <ellipse cx="980" cy="440" rx="900" ry="170" fill="url(#sky-glow)" />
        <ellipse cx="980" cy="450" rx="620" ry="110" fill="url(#sky-glow)" />
        {/* backlight behind the two tall towers, so they read as crisp silhouettes */}
        <ellipse cx={GLOW_X} cy="300" rx="400" ry="210" fill="url(#sky-backlight)" />
  
        {/* low moon behind thin cloud */}
        <circle cx="1300" cy="262" r="120" fill="url(#sky-glow)" />
        <circle cx="1300" cy="262" r="30" fill="#d9c08d" opacity="0.5" />
        <g fill="#241c14">
          <rect x="1168" y="252" width="236" height="6" rx="3" opacity="0.85" />
          <rect x="1236" y="268" width="190" height="4" rx="2" opacity="0.7" />
          <rect x="1110" y="282" width="150" height="3" rx="1.5" opacity="0.5" />
        </g>
        <g fill="#4a3a26" opacity="0.35">
          <rect x="1020" y="214" width="210" height="3" rx="1.5" />
          <rect x="1352" y="236" width="170" height="3" rx="1.5" />
          <rect x="860" y="190" width="140" height="2" rx="1" />
        </g>
  
        {/* far */}
        <path d={tiersPath(FAR.towers)} fill={FAR.fill} />
        <path d={needle(475, 274, 246, 4) + needle(1460, 284, 262, 3)} fill={FAR.fill} />
        <path d={lit[0][0] + lit[0][1]} fill="#c8a463" opacity="0.22" />
        <rect x={X0} y="380" width={W} height="110" fill="url(#sky-fog)" opacity="0.6" />
  
        {/* middle, with the Empire-like mast */}
        <path d={tiersPath(MID.towers) + needle(1010, 200, 160, 3) + needle(1295, 278, 246, 4)} fill={MID.fill} />
        <path d={lit[1][0]} fill="#c8a463" opacity="0.4" />
        <path d={lit[1][1]} fill="#e0bd78" opacity="0.5" />
        <path d={rims([EMPIRE])} fill="none" stroke="#c8a463" strokeWidth="1.2" opacity="0.3" />
        <rect x={X0} y="410" width={W} height="100" fill="url(#sky-fog)" opacity="0.7" />
  
        {/* near, with the Chrysler-like crown */}
        <path
          d={tiersPath(NEAR.towers) + NEAR_TANKS.map(([x, y, s]) => tank(x, y, s)).join('') + needle(CHRYSLER_X, CROWN_TOP, 178, 6)}
          fill={NEAR.fill}
        />
        {CROWN.map((_, k) => (
          <g key={k}>
            <path d={crownLevel(k)} fill={NEAR.fill} />
            <path d={crownLights(k)} fill="none" stroke="#c8a463" strokeWidth="2.2" strokeDasharray="2.5 3" opacity="0.6" />
          </g>
        ))}
        <path d={lit[2][0]} fill="#c8a463" opacity="0.62" />
        <path d={lit[2][1]} fill="#e0bd78" opacity="0.75" />
        <path d={rims(NEAR.towers, CHRYSLER)} fill="none" stroke="#c8a463" strokeWidth="1.2" opacity="0.26" />
        <rect x={X0} y="430" width={W} height="90" fill="url(#sky-fog)" />
  
        {/* front blocks and water tanks */}
        <path d={tiersPath(FRONT.towers) + TANKS.map(([x, y, s]) => tank(x, y, s)).join('')} fill={FRONT.fill} />
        <path d={lit[3][0]} fill="#c8a463" opacity="0.85" />
        <path d={lit[3][1]} fill="#e0bd78" opacity="0.95" />
        <rect x={X0} y="468" width={W} height="80" fill="url(#sky-fog)" opacity="0.8" />
  
        {/* elevated railway */}
        <g fill="#090706">
          <path d={rail.solid} />
        </g>
        <path d={rail.lattice} fill="none" stroke="#090706" strokeWidth="2" />
      </g>

      {/* the title side stays calm and dark */}
      <rect x={X0} width={W} height={H} fill="url(#sky-calm)" />
    </svg>
  );
}

/**
 * The home page's top: the skyline runs full-width behind `children` (the banner) and ends just below it, so
 * `below` (the hero picker) sits on the plain page. Decorative only.
 */
export function HomeStage({ children, below }: { children: ReactNode; below: ReactNode }) {
  return (
    <>
      <div className={css.stage}>
        <div className={css.sky} aria-hidden="true" data-testid="home-skyline">
          <Scene />
        </div>
        <div className={`${shell.container} ${css.top}`}>{children}</div>
      </div>
      <div className={`${shell.container} ${css.below}`}>{below}</div>
    </>
  );
}
