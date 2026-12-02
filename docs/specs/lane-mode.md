# Lane mode (project 2b): design

Status: implemented (on branch `lane-mode`, 2026-12-02). Follows the build optimiser (project 2a, `docs/specs/build-optimiser.md`).

## 1. Intent

The user, in their words: "You add who you are laning with and versus, it provides best item recommendations." And on what
"best" means: lane mode is "to see if there is optimal builds to succeed in specific lane match ups, so this would be less
about pure dps etc and more like abrams is melee focused so maybe buy rebuttal to counter it".

So the question lane mode answers is **"what do I buy to win this particular lane?"**, not "what deals the most damage?"
(that is the Best build tab). An item is good in lane when it tips the trade between the two sides: it hurts these enemies
more, or blunts what these enemies do to you.

Decided with the user (2026-12-02):
- **Two signals, kept apart.** The engine's maths ranks and explains items. deadlock-api match data sits beside each item,
  and also brings up items the maths cannot value, marked as data-only.
- **The partner counts on your side of the trade:** their damage helps kill the enemies, and your shred applies to their
  damage too. The worst case stays: both enemies hit you.
- **A lighter recommender, not the Best build optimiser.** No branch-and-bound, no "proven best" claim. A ranked list of items
  and a suggested lane buy, every number explained.

## 2. Goals, non-goals, anti-goals

**Goals**
- **Inputs:** your hero (the current one), your lane partner, the two enemy laners, the lane soul budget, and the trade
  window.
- **Outputs:**
  - a **trade verdict** without items ("you lose this lane's trades: you take 52% of an enemy's health while they take 71% of
    yours in 10 s");
  - a **suggested lane buy** that fits the budget, with the verdict after it;
  - a **ranked list** of every affordable item by how much it improves the trade on its own, split into offence and defence,
    with a one-line "why" ("cuts Abrams's melee damage to you by 22%");
  - **match data** beside each item: its lane win rate for your hero against each enemy, with the number of games;
  - a **"players buy this vs X"** list: items with a clear win-rate lift against an enemy that the maths scores near zero,
    labelled data-only;
  - **Open in calculator** with the suggested buy, targeting enemy 1: it loads the items and tiers and sets My build's target
    to enemy 1's stats, replacing the user's target as Open does on the other tabs. "Same numbers" means the Build tab's
    report for the loaded build equals the report lane mode used for you against enemy 1, without teammates' debuffs (which
    the calculator can't hold). The Build tab has no fight card, so the lane results also show your sustained DPS and full
    combo against enemy 1, which the user can check there.
- Runs in a Web Worker; the first result in about a second.

**Non-goals**
- A proof of optimality.
- Healing, lifesteal, stuns, slows, mobility and anti-heal in the maths (they show up only through match data).
- Items you already own (locks) and excludes. Possible later.
- Later-game counter-building.
- Matchup win rates for heroes (who wins the lane), as opposed to items.

**Anti-goals**
- Mixing data-only items into the maths ranking, or presenting a win rate as if it were caused by the item.
- A recommendation with no reason the user can read.
- Numbers that change when the suggested buy is opened in the calculator.
- Sending anything but hero and item ids to deadlock-api.

## 3. Constraints

- Static site: everything runs in the browser. Match data is a live call to `api.deadlock-api.com` from the browser, as the
  Community builds tab already does.
- Scoring uses the existing engine (`computeBuild`, `fightDamage`, `computeTierVariants`). No second damage model.
- Item legality reuses the optimiser's rules (`packages/optimiser/src/problem.ts`): budget by listed cost, no item with its own
  component, no duplicates, 9 slots below 18,000 souls, `modelStatus: 'unmodelled'` excluded.
- A buy-order change is landing in `packages/optimiser/src/buyOrder.ts`, `apps/web/src/optimiser/BuyOrder.tsx` and
  `apps/web/src/optimiser/settings.ts` from another session. Lane mode does not edit those files.

## 4. Approaches

1. **Lighter recommender (chosen by the user).** A trade calculation in the engine, items ranked one at a time, and a suggested
   buy filled greedily with re-scoring after each pick. Fast, explainable, small. No proof.
2. **A fourth measure in the Best build optimiser.** Proves the best lane set, but the trade is a ratio of offence and
   defence, so it needs a new bound in `bound.ts` (the hardest code in the project), and it collides with the buy-order work.
   Rejected: a proof adds little at two or three lane items.
3. **Both.** Most work, for a proof the user said matters less than the counters. Rejected.

Also dropped: hand-tagging items with what they counter. The maths plus match data does that without a list to keep current
each patch.

## 5. The trade (engine)

A new engine function, `laneTrade`, with its own mechanics section (M41) and assumptions (A125 onward).

### 5.1 The four heroes
- **You:** the hero, the evaluated item set and ability tiers, the boons at the budget (M10).
- **Lane sizes:** the partner and enemy 2 are optional, so 1v1, 1v2 and 2v1 lanes work. A missing partner adds nothing to
  outgoing; a missing enemy 2 drops out of the mean and the incoming sum. The `l` share field carries empty slots from day one.
- **Partner and enemies:** each gets the Lane loadout of their most-played community build, walked to the same soul budget
  by the existing stage walker (`packages/builds/src/stages.ts`), from the bundled `data/builds.json` snapshot (no network).
  A hero with no build gets boons only, no items, and no ability tiers beyond what the walker gives a build-less hero
  *(builder: the default tier order for a hero with no build)*. The UI names each loadout and where it came from.
- Each side's conditions use curated defaults; distance and headshot rate come from My build.

### 5.2 One trade, window T (default 10 s, 3–30 s)
- **Outgoing into enemy i:** your `fightDamage` against enemy i as the target, plus your partner's `fightDamage` against enemy i
  with your debuffs on enemy i applied. The target is built from enemy i's resolved stats: max health and bullet, spirit,
  melee resist and crit reduction.
- **Debuffs cross between teammates, both ways, on both sides:** each hero's shred and target-debuff amps (amps that sit on
  the target, such as Escalating Exposure) also apply to their teammate's damage into that target. Self-amps do not cross.
  They combine by the engine's own rules (M8, `combineMultiplicative` for shred), through a new engine input for "debuffs
  already on the target", so the numbers match what the engine would give if one hero owned both sets. Which amps are
  target debuffs is read from the data; the builder lists them in M41.
- **Incoming to you:** both enemies' `fightDamage` against you as the target (your resolved max health and resists), plus
  their **melee** (§5.3), both reduced by the debuffs you put on them (§5.4).
- **Scores:**
  - out = mean over the two enemies of (outgoing into enemy i ÷ enemy i's max health);
  - in = incoming ÷ your max health;
  - **trade = out ÷ in.** Above 1 your side wins the trade.
- **Item value:** trade with the item ÷ trade without it − 1, as a percentage. The split shown to the user: the offence part
  (out alone changes) and the defence part (in alone changes).

### 5.3 Melee (decided with the user: a per-hero list)
`fightDamage` leaves melee out (A121), and the engine gives every hero the same base melee, so without this the maths would
never single out Abrams. The trade adds heavy melee hits for all four heroes:
- **Everyone:** 1 heavy melee per 10 s of window (so 1 at the default T = 10 s), at that hero's `melee.heavy` final damage
  per hit against the target.
- **Melee-heavy heroes:** a short hand-kept list (Abrams and similar) throws 3 per 10 s instead. The list lives in a curation
  file with a one-line reason per hero, is an assumption (A125 or nearby), and is shown in the UI ("Abrams counted as
  melee-heavy"). The builder proposes the list; the user reviews it with the plan.
- Light melee is not counted (Claude's call: lane trades are heavy-melee punishes).
- Melee items count both ways: melee resist cuts incoming melee, melee damage items raise outgoing melee.

### 5.4 Items that cut what the enemy deals (decided with the user: include now)
Rusted Barrel, Disarming Hex and similar items weaken the enemy they hit. They are core counter items, so v1 values them.
- **Engine:** new target-debuff stats for the debuffed hero's own output, at least *enemy weapon damage %* and *enemy fire
  rate %*, plus any other kind the curation finds that the trade can value (for example enemy spirit damage). They reduce
  that enemy's damage to you in the trade, with uptime from the item's duration and cooldown over the window, cast from
  t = 0 as fight actives are (M38).
- **Curation:** the builder reads each candidate item's wiki page, adds the stats with citations and a hand-checked test per
  item, and lists them in `docs/item-effects.md`, as earlier curation did.
- **Cache:** the incoming side now depends on your max health, your resists and your debuffs on each enemy; the cache key
  includes all three.
- The why line names it: "Rusted Barrel cuts Haze's weapon damage to you by 18%".

### 5.5 What the trade ignores (assumptions)
- Healing, lifesteal, barriers and shields (as A122).
- Crowd control, slows, mobility, range and positioning.
- Creeps and farming.
- Enemy targeting: both enemies hit you for the whole window; your side splits its damage evenly between them.

## 6. The recommender

- **Candidates:** every legal, affordable item at the budget (optimiser rules, §3).
- **Ability tiers:** for each evaluated set, the tier set that maximises the trade, searched exhaustively over the valid tier
  sets at the budget (few at lane), via `computeTierVariants`.
- **Ranked list:** each candidate alone on the empty build, sorted by item value. Items with no effect on the trade are hidden
  behind a "show all" toggle.
- **Suggested buy:** greedy. Add the candidate with the best value gain per soul, re-score everything, repeat until nothing
  affordable helps; upgrades may replace their component. Then one pass of single swaps.
- **Why lines:** generated per item from which part of the trade moved most: "+14% damage into Haze (bullet shred applies to
  your partner too)", "cuts Abrams's melee damage to you by 22%", "+180 health: survive 0.9 s longer".
- **Performance:** about 150 candidates × a few picks × a few tier sets. The incoming side depends on your build only through
  your max health, resists and debuffs on the enemies, and the partner's side only through your debuffs on the target, so
  both can be cached by those values. The
  cached path must give the same numbers as the plain engine calls (a test).

## 7. Match data (deadlock-api)

- **Checked against the live API (2026-12-02):** `item-stats` takes `hero_id`, `enemy_hero_ids`, `same_lane_filter` and
  `max_bought_at_s`, and returns `wins`, `losses` and `matches` per `item_id` (Infernus vs Abrams: 90 items, the most-bought
  at 118,298 games). `same_lane_filter=true` does narrow the games to buyers in an enemy's assigned lane (checked
  2026-12-02, last 14 days: the top item falls from 145,200 to 50,133 games), so it stays.
- **It is a match win rate, labelled so:** "won 53% of games where it was bought by 10:00 vs Abrams". Not a lane outcome.
- **Per item:** `GET /v1/analytics/item-stats?hero_id={you}&enemy_hero_ids={enemy i}&same_lane_filter=true&max_bought_at_s={lane
  end}&min_unix_timestamp={since}`, once per enemy. Shown: win rate and games. Below a minimum number of games the cell shows
  "few games" instead of a rate.
- **Lift:** item win rate minus your hero's average win rate across all items bought in that window against that enemy (the
  weighted mean of the same response), so "53% vs a 51% baseline" reads as +2.
- **Data-only list:** per enemy, the top 5 items by lift (with enough games) whose maths value is near zero, labelled "players
  buy this vs Abrams: +4.1% win rate, 18,200 games. Not in the maths: it works through effects the calculator doesn't model."
- **No partner filter:** the API can filter item stats by enemies, not allies. Said in the UI.
- **Failures:** if the API is unreachable, the maths still works and the match-data columns say so. No snapshot (it would be
  44 × 43 hero pairs).
- **Privacy:** only hero and item ids go out.

## 8. UI

A fourth tab next to **My build**, **Community builds** and **Best build**: **Lane**.

```
┌ Lane · Infernus ────────────────────────────────────────────────────────┐
│ With [Partner ▾]   vs [Enemy 1 ▾] [Enemy 2 ▾]                             │
│ Souls [3,000]   Trade window [10 s]                                       │
│ Loadouts: Haze, Abrams, Lash from their most-played builds (Lane, 3k)     │
├───────────────────────────────────────────────────────────────────────────┤
│ Without items: you lose trades: you take 52%, they take 71% (10 s)        │
│ Suggested buy: [icon][icon][icon]  → you win trades: 61% vs 55%           │
│ [Open in calculator]  [Copy link]                                         │
├───────────────────────────────────────────────────────────────────────────┤
│ Item          Trade   Offence  Defence  Why                  vs Abrams  vs Lash │
│ Rebuttal      +19%    +2%      +17%     cuts Abrams's melee… 54% (+3)  51% (0)  │
│ ...                                                                         │
├───────────────────────────────────────────────────────────────────────────┤
│ Players buy this (not in the maths): Debuff Remover vs Lash +4.1% …       │
│ Assumptions this rests on                                                  │
└───────────────────────────────────────────────────────────────────────────┘
```

- Mobile: stacked, the table becomes cards, no horizontal scroll.
- Share: the lane settings go in the hash (`l`), optional, so old links are unchanged.
- The tab loads lazily, like Best build.

## 9. Testing

- **Trade:** hand-computed cases: a weapon-only matchup; melee resist against a melee-heavy hero's hits (Rebuttal rises
  against Abrams more than against a non-listed hero); Rusted Barrel cutting an enemy's weapon damage to you; your shred raising your partner's
  damage; the empty-build verdict.
- **Lane sizes:** 1v1, 1v2, 2v1 and 2v2 give the formula's cases.
- **Debuff crossing:** a partner's shred raises your damage by exactly what owning it yourself would.
- **Cache equality:** the cached incoming and partner paths equal plain engine calls on random builds.
- **Recommender:** legality (budget, components, slots); the suggested buy is no worse than any single item; deterministic
  order.
- **Match data:** parsing, lift, the few-games threshold, the data-only filter, the offline state. Fixtures only, no live
  calls in tests.
- **UI:** pickers, worker protocol, Open in calculator gives identical numbers, the share link round-trips.

## 10. Who builds what

- **engine:** `laneTrade`, the debuffs-on-target input, the melee term, the enemy-output debuff stats, M41 and A125+, tests.
- **curation (scraper):** the melee-heavy hero list and the enemy-output debuff items, with citations and tests.
- **optimiser package:** `lane/` module (candidates via the existing problem rules, tier search, ranking, greedy buy, why
  lines). New files only.
- **web:** the Lane tab, worker, match-data client, share field.

## 11. Decided after the builder check (2026-12-02)

- **Melee:** a per-hero list (§5.3).
- **Enemy-output debuff items:** valued in the maths now (§5.4).

## 12. Calls made by Claude

- The spec lives in `docs/specs/lane-mode.md`, beside the other specs.
- Soul budget default 3,000 (the Lane stage), range 800–9,000.
- Trade window default 10 s, the same as the fight measure.
- Lane end for match data: items bought by 600 s. Time window: since the last patch, or 14 days, as Community builds.
- Minimum games for a win rate: 200. Data-only lift threshold: +2 points.
- Partner and enemy 2 optional (builder check).
- Match win rate, labelled as such, not a lane outcome (builder check).
- Shred and target-debuff amps cross between teammates on both sides, combined by the engine's rules (builder check).
- Open in calculator replaces My build's target with enemy 1 (builder check).
- Loadouts for partner and enemies come from the bundled builds snapshot, not live.

## 13. Left to the builder

- The why-line templates.
- Cache keys and worker chunking.
- Component names and styling, within the existing design system.
