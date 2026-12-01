# UI overhaul: design (Claude's take; the user said "dive in")

Status: 2026-12-01. The user asked for a complete redesign. The site feels lackluster and doesn't flow. The look should
draw on Deadlock's own visual style and on statlocker.gg. This is folded into the build-optimiser project: the Best
build tab is built once, in the new look.

## 1. Intent

The site should feel like a Deadlock tool: dark, art-deco, confident, with the important numbers impossible to miss and
an obvious path from picking a hero to seeing what a build does.

**Inspiration only.** No Statlocker or Valve logos, fonts or layouts are copied. Hero and item images stay as they are
(© Valve, credited).

## 2. Problems with today's UI (observed)

- One long scrolling page of equal-weight boxes. Nothing leads the eye, and the headline numbers sit halfway down.
- Shop, build, abilities and results are stacked, so changing an item means scrolling away from the result it changes.
- Tabs (My build, Community builds) look like buttons, not navigation.
- Item categories aren't colour-coded, so the shop reads as a list.
- Typography is uniform: there are no display headings and no big-number treatment.

## 3. Visual language

- **Palette:**
  - near-black warm charcoal (`#0f0d0b` page, `#17140f` panel, `#211c15` raised);
  - brass/gold accent (`#c8a463`, hover `#e0bd78`);
  - cream text (`#efe6d2`, muted `#a89f8c`);
  - hairlines in `#3a3226`.
- **Item categories** (Deadlock convention), used for frames, tabs and chips:
  - weapon: orange `#e08a3c`;
  - vitality: green `#62b35a`;
  - spirit: purple `#a070e0`.
- **States:** danger `#d4574a`; approximate amber `#d9a441`.
- **Type:**
  - display: **Oswald** (condensed, uppercase, letter-spacing 0.06em) for headings, tabs and stat labels;
  - body: **Inter**;
  - numbers: tabular figures.

  Both are self-hosted through `@fontsource` packages, so there are no external requests.
- **Art-deco details:**
  - thin double hairlines under section headings;
  - small chevron and diamond separators;
  - corner brackets on headline stat cards;
  - a subtle vertical gradient vignette.

  Restrained, never busy.
- **Hero banner:** the current hero's card art as a blurred, darkened background behind the header, as Statlocker does
  with city art.
- **Motion:** 150 ms ease on hover and tab changes; numbers cross-fade on change; `prefers-reduced-motion` respected.
- **Accessibility:** contrast ≥ 4.5:1 for text; visible focus rings in gold; every control reachable by keyboard; real
  ARIA tabs.

## 4. Layout and flow

**App shell.** A slim top bar with the wordmark "DEADLOCK BUILD MAKER" (text, in Oswald) on the left. In the centre,
the hero switcher (portrait plus name, click to change). On the right: Share, Compare. Below it, the hero banner holds
the hero name, three primary tabs in display type (**BUILD · COMMUNITY · BEST BUILD**) with a gold underline, and the
souls/boons slider.

**Hero picker** (no hero chosen):
- a full-width grid of tall hero cards (art, name, release date);
- hover lifts and glows gold;
- a search box and A–Z;
- a short intro line;
- the cards are the page.

**Build tab, desktop (≥ 1200 px), three columns:**

```
┌ SHOP (sticky, scrolls) ┐┌ BUILD ─────────────────────┐┌ RESULTS (sticky) ─────┐
│ [Weapon|Vitality|Spirit]││ ITEMS  12 slots, coloured   ││ WEAPON DPS   412      │
│ Tier I  ▢▢▢▢▢          ││  frames, empty = dashed     ││ SUSTAINED    268      │
│ Tier II ▢▢▢▢▢▢         ││ souls spent · investment    ││ COMBO      3,180      │
│ Tier III …             ││ ABILITIES  4 cards, tier pips││ EHP        4,850      │
│ search                 ││ CONDITIONS · TARGET (fold)  ││ ── breakdown ──       │
└────────────────────────┘└─────────────────────────────┘│ top sources + "all"  │
                                                         └───────────────────────┘
```

- Below 1200 px: two columns, with the shop as a drawer.
- Below 768 px: one column, and a **sticky bottom bar** showing Weapon DPS and Combo that opens the results sheet.
- The charts and the full breakdown table sit under the three columns, full width.

**Stat cards** carry the big numbers:
- the label in small Oswald uppercase;
- the value large, with tabular figures;
- a small delta when something changes ("+38 ▲" for 2 s after an item is added);
- the approximate badge as a small amber dot with a tooltip.

**Community and Best build tabs** use the same panel, stat-card and stage-strip components:
- **Community:** build cards as horizontal rows: name, language, matches, win-rate bar, late-game DPS and combo, and
  an expand button.
- **Best build:** a settings bar, a result hero card with the proven badge, the buy-order strip and item cards.

**Compare** puts two builds' results side by side using the same stat cards, with deltas.

## 5. Components (one system, `apps/web/src/ui/`)

- `Panel`, `PanelHeader` (deco hairline)
- `Tabs` (ARIA)
- `Button` (primary/ghost)
- `IconButton`
- `Chip`
- `StatCard`
- `ItemTile` (category frame, tier, cost, states: owned, affordable, disabled)
- `AbilityCard` (tier pips)
- `Badge` (approximate, proven)
- `Drawer` and `Sheet` (mobile)
- `Tooltip` (reuse Tip)
- `SectionTitle`
- `Divider`
- `Skeleton`

Tokens live in `styles/tokens.css` as CSS variables, and components use CSS modules. **No new UI framework.**

## 6. Goals, non-goals, anti-goals

**Goals**
- The new look across the hero picker, Build, Community, Best build and Compare.
- The three-column build flow with sticky results.
- Mobile with a sticky stat bar.
- The same features and numbers as today.

**Non-goals**
- A light theme.
- New features beyond the layout.
- Changing any engine numbers.

**Anti-goals**
- Copying Statlocker's or Valve's branding.
- A slower first load: fonts are subset and self-hosted, the main JS chunk grows by no more than 15%, and images are
  lazy.
- Breaking share links or tests.
- Hurting accessibility.

## 7. Delivery

The tasks are in docs/plans/2026-12-01-build-optimiser.md under "Amendment: UI overhaul".
- U1 (the foundation) goes first.
- Then U2 (picker), U3 (build layout) and U5 (community) run in parallel.
- U4 (results) follows U3.
- U6 is the Best build tab, replacing Task 7, built on the new components.
- A browser check on desktop and at 375 px ends every task.
