# Ability Pass Stage 3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the four engine pieces Stage 1 deferred to last (AE5 ability modifiers with the optimiser bound kept sound, AE4 timed bullet-proc windows, AE3 abilities that fire the weapon, AE9 per-bullet stacks and cooldown-limited build-ups), settle or close the eight open-question abilities, and curate every ability part that waits for them, so the "Not counted yet" list is as short as the wiki allows.

**Architecture:** As Stage 2: research and a worklist first (gate), engine additions each with the bound kept sound, curation in the existing per-batch modules, then re-ingest and verification. AE5's bound work does not depend on the research and starts at once in its own worktree.

**Tech Stack:** TypeScript strict, zod, vitest; `packages/schema`, `packages/engine`, `packages/optimiser` (bound, relevance, always-on), `packages/ingest` (curation), `apps/web` (conditions and row display).

**Spec:** `docs/specs/ability-pass.md`. Classification, AE definitions and rulings R1–R12, S1–S24: `docs/ability-effects.md`. Earlier plans: `docs/plans/2026-12-02-ability-pass.md`, `docs/plans/2026-12-03-ability-pass-stage2.md`.

**Branch and worktree:** branch `ability-stage3`, worktree `.claude/worktrees/ability-pass`. Task 2 works on branch `s3-ae5` in `.claude/worktrees/s2-b23` and is merged back before Task 3.

## Global Constraints

- Stay inside the worktree folder you are given: no files or commands outside it (no `~`, no `/tmp`, no scratchpad), no `npx` for tools that are not installed. Never switch branches in the shared checkout.
- Never disable TLS verification; never work around a Cloudflare challenge (stop and report it). Network only through the ingest's own `HttpClient`.
- Wiki page text stays in `packages/ingest/.cache`; nothing copied into the repo. Summaries in our own words.
- No invented numbers: every value is a `ValueRef` to a prop on the ability in `data/dataset.json`, or a literal the wiki page states (cited, with revid). Where page and props do not settle a unit or mechanic, the part stays "Not counted" with the reason (R5).
- New mechanics sections from **M56**; new assumptions from **A168** (M55 / A167 are the latest on main). Research and batch notes propose text without numbers; the controller assigns them.
- The optimiser bound must stay ≥ every real value: `packages/optimiser/test/soundness.test.ts` and `bound-property.test.ts` are extended for every new shape, and M40's text in `docs/mechanics.md` is updated in the same task as the code. A hero the bound cannot cover must fail a stated M40.1 precondition (bound +∞, nothing proven), never produce a wrong proof.
- Builds that use none of the new forms give exactly the same numbers as before (regression pins).
- Commits end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- Known load flakes: `packages/ingest` tests can time out when all packages run at once; run packages one at a time (`pnpm --filter ./packages/<name> test`, `pnpm --filter ./apps/web test`).

## Review Focus

- A timed self-buff counted as permanent without saying so: every buff behind a toggle states its duration and cooldown in the toggle's label or note, and its default follows the gate's rule.
- An ability's stat modifier feeding its own rows twice (once as a modifier, once inside the row's amount), or a buff that the wiki says affects only that ability's bullets being applied to the whole build.
- Enemy debuffs (shred, damage taken) applied from an ability the hero has not unlocked, or below the tier that grants them.
- The bound with ability modifiers: a modifier that lowers a higher-is-better stat counts as 0; a modifier value that falls with spirit power fails the precondition; the spirit power ceiling includes spirit power the abilities themselves give.
- A timed proc window in the fight counting firing time while the weapon is locked by a channel, or windows of back-to-back casts counted twice where they overlap.
- A weapon-fire ability's bullets counted on top of the hero's normal firing over the same seconds (the weapon cannot fire twice at once).
- Per-bullet stacks counting pellets or misses the page says do not count.

---

### Task 1: Research and curation worklist (gate)

**Owner:** scraper. **Files:** create `docs/ability-pass/stage3-research.md`; may extend `packages/ingest/scripts/show-ability-page.ts`, `show-wiki-page.ts`, or add `packages/ingest/scripts/stage3-worklist.ts`. No edits to shared docs, curation modules or the dataset.

- [ ] **Worklist.** One row per ability part still not counted: the 22 `unmodelled` abilities (list in `docs/ability-effects.md`, "Still `unmodelled` (22)") and every curated ability whose `modelNotes` names AE3, AE4, AE5, AE9 or an open question (grep `packages/ingest/src/curation/abilities/batch*.ts`). Per row: key, hero, batch file, page and revid, the part not counted, the props it needs (they must exist in `data/dataset.json`; values, scales and card units per tier), and what the page says about it in our own words.
- [ ] **Modifiers (AE5).** For every buff or debuff part: the stat it changes (name it in the schema's `Modifier` vocabulary; say so when no stat fits), whose stat (self, the enemy hit, allies), the value prop and unit (percent or flat), what switches it on (on cast, on hit, while channelling, passive, per stack and how stacks are gained and capped), how long it lasts and the ability's cooldown at each tier (so uptime = duration ÷ cooldown can be stated), which tier grants it, and whether the page limits it to the ability's own damage or bullets.
- [ ] **Timed bullet procs (AE4)** for Power Surge, Flight, Full Auto, Threadsap, Shocking Reanimation T1 and any other the worklist finds: the window prop, what each bullet adds (amount prop, damage type, whether it scales, whether pellets each trigger it, a per-target cooldown if any).
- [ ] **Weapon-fire abilities (AE3)** for Bullet Dance, Slam Fire and Living Ink's unsettled parts: how many bullets or for how long, at what rate, the per-bullet damage (weapon damage times what), whether crits, falloff and bullet procs apply, whether the hero's own firing is replaced for that time.
- [ ] **AE9** for Fixation, Love Bites, Djinn's Mark: how stacks or marks are gained per bullet, what the proc deals and when, any per-target cooldown.
- [ ] **Open questions (R5)** for Flow State, Lil Helpers, Flawless Advance, Aura of Suffering, Djinn's Mark, Rat Swarm, Card Trick, Scrap Grenade, plus the parked ones (Nox Nostra bats, Light Eater's mark, Ground Strike T3, Paradoxical Swap T3 and Borrowed Decree T3 damage types): fetch the current revision of each page through the ingest client (cached; record old and new revid) and say whether it now settles the question, with the evidence. Where it does not, list the candidate readings.
- [ ] **What the code supports today** (read only, with file and line): how `Ability.modifiers` are applied (`packages/engine/src/stats.ts`), which condition kinds and `minTier` gating a modifier can use, whether an ability can own a `proc` or `build_up` row with a bullet trigger and how the weapon measure, the fight and the combo count it, and how the item pass curated timed buffs from item actives (toggle or not, default on or off, three examples with file names).
- [ ] A self-check script (run, output pasted in the doc) confirms every prop named in the worklist exists on its ability.
- [ ] Commit `docs: ability pass Stage 3 research and worklist`.
- [ ] **Gate:** the controller reads the doc, rules on every unsettled item and on the default state of ability buffs, and amends Tasks 3–9 below before they start.

### Task 2: AE5 — ability modifiers under the bound

**Owner:** engine. Independent of Task 1. **Worktree:** `.claude/worktrees/s2-b23`, branch `s3-ae5`. **Files:** `packages/optimiser/src/bound.ts`, `relevance.ts`, `alwaysOn.ts`, `describe.ts` where they read modifiers; `packages/optimiser/test/soundness.test.ts`, `bound-property.test.ts` and their helpers; `packages/engine/src/stats.ts` and engine tests only if a gap is found (report it first in the handback); `packages/schema/src/dataset.ts` for validation; `apps/web` only where an ability's modifier or its toggle does not show; `docs/mechanics.md` (M56, M40.1, M40.2, M40.5 text).

**Today:** the schema and the engine already apply `Ability.modifiers` (condition, tier gating, `target: 'self' | 'enemy'`), no ability in the dataset has one, and `bound.ts` returns +∞ for any hero whose ability carries one ("ability modifiers would make one ability's tier change another's rows").

**Intended model.** An ability's modifiers become ingredients exactly as an item's do (M40.2: conditions are settings and taken exactly, penalties count as 0, values taken at the larger end of the spirit power range, combination rules per stat), except that they cost nothing and depend on the ability's tier:

- Per ability and per ingredient, take the largest contribution over the tiers the problem can reach (0–3, and absent when the ability cannot be unlocked); sum over the hero's abilities. This vector is added to x(P) at every node. It is ≥ the contribution of any valid tier set, ingredient by ingredient.
- The optimistic engine pass (M40.4, D⁺) runs with every ability's modifiers removed (the boosters carry them), so nothing is counted twice and M40.5's rule "an ability's rows depend only on its own tier and the stats" holds again.
- The spirit power ceiling SP̄ (M40.2.2) includes flat spirit power and spirit power % that abilities give, and the per-node cooldown check (`cooldownsStayPositive`) includes ability-given cooldown reduction.
- Preconditions (M40.1) replacing "no ability carries a stat modifier": an ability modifier's value is affine in spirit power with a coefficient ≥ 0 for a higher-is-better stat (as items: only spirit power and boons scale it; a weapon or melee scale on a modifier value fails), its condition is a toggle, stacks or context condition fixed by the settings, a stack cap does not scale, and it is not a magazine-limited clip modifier. Any stat the bound has no ingredient for fails the precondition rather than being ignored.

- [ ] Read how items become ingredients and how D⁺ is built; write down in the handback any place the engine treats an ability's modifier differently from an item's (scope, `appliesTo`, self-only amps, `requires`).
- [ ] Tests first. Soundness: a synthetic hero (extend the existing synthetic helpers) whose abilities carry, at different tiers, a self weapon % buff behind a toggle, a self spirit amp from tier 2, an enemy spirit-resist shred that scales with spirit power, a fire-rate buff with stacks, flat spirit power, and ability cooldown reduction; brute force over small pools for the weapon, combo and fight measures (any, gun, spirit) with every valid tier set; one failing case per new precondition (bound +∞). Bound-property: the same hero in random problems. The existing "ability modifier ⇒ +∞" test is replaced by these.
- [ ] Implement; `relevance.ts` keeps items whose value depends on a stat an ability modifier gives (for example weapon items for a hero whose ability gives fire rate); `alwaysOn.ts` treats an ability's toggled modifier as it treats an item's.
- [ ] Web: with a synthetic or test dataset, an ability modifier's toggle appears in the Conditions panel and its stat line names the ability as the source; add a component test.
- [ ] `pnpm -r typecheck`; each package's tests one at a time; `pnpm ingest --offline` leaves `data/dataset.json` unchanged apart from `meta.pulledAt` (no ability has a modifier yet); regression pins unchanged.
- [ ] Docs: M56 (ability modifiers: how they apply, tier and condition gating, what the bound does), M40.1 / M40.2 / M40.5 text. Commit `optimiser: ability modifiers under the bound (M56)`.

### Tasks 3–5: engine pieces defined at the gate

Intended shapes, to be confirmed or replaced from Task 1's findings:

- **Task 3, AE4 timed bullet-proc windows and ability-owned bullet procs.** A bullet-triggered row owned by an ability with `window: ValueRef` seconds: live only for the window after each cast of its ability. Weapon measure: its rate × min(1, window ÷ cooldown). Fight: firing seconds inside the union of the windows (the engine's cast times, charges included), not while the weapon is locked. Combo: as an unwindowed proc. Bound: the row's unwindowed envelope capped by casts × window × its per-second ceiling.
- **Task 4, AE3 weapon-fire abilities.** The smallest form that expresses the worklist's rows: either a ValueRef to the build's per-bullet damage used in an ordinary `instant` with `hits`, or a new row kind, as the research shows is needed (crits, falloff, procs, replacing the hero's own fire).
- **Task 5, AE9.** A per-bullet stack counter with a proc every N stacks, and a build-up whose trigger has a per-target cooldown (rate = min(bullets per second × per-shot % ÷ 100, 1 ÷ cooldown)), each only if the research shows the page settles it.

### Tasks 6–8: Curation (parallel, one worktree each; file sets do not overlap)

**Owner:** scraper. After the engine tasks. Worklist rows from Task 1 as ruled at the gate; batch file sets as in Stage 2 (Task 6: `batch2.ts`, `batch3.ts`; Task 7: `batch4.ts`, `batch5.ts`; Task 8: `batch6.ts`, `batch7.ts`, plus `batch1.ts` if the worklist has a row there), each with its tests and a notes file `docs/ability-pass/stage3-batchN.md`. Per ability: read the cached page, add the modifiers, rows and conditions the worklist names, update `modelNotes`, set `approximate` to false only when nothing is left out, move an ability from `unmodelled` to curated when it gains a row or a modifier. Each changed ability gets a test that pins the new part's props and one hand-computed number at a stated tier and stats.

### Task 9: Integrate and verify

**Owner:** controller with scraper / data-qa / engine as needed.

- [ ] Merge the batch branches; assign M and A numbers; `pnpm ingest --offline`; data-qa agent on the dataset.
- [ ] Data checks as in Stage 2 (rows and modifiers are exactly the curation's; no NaN, infinite or negative figure for all heroes at T3 with 0 and 100 spirit power, default conditions and every toggle on, target health 100% and 20%).
- [ ] Optimiser soundness and bound-property over the real dataset; list every hero whose bound is +∞ and why.
- [ ] Before/after Best build table (Any, Gun, Spirit; Full; fight 10 s; min green 3) for the Stage 2 twelve plus the heroes with a newly curated ability.
- [ ] Update `docs/ability-effects.md` ("Stage 3 gate rulings", "Stage 3 outcome", what is still unmodelled and why), `docs/progress.md`, README counts, the "Not counted yet" wording.
- [ ] Whole-branch review (fresh reviewer), one fix wave, browser check of two heroes.

---

## Amendments at the Task 1 gate (2026-12-03)

Evidence: `docs/ability-pass/stage3-research.md` (sections 2, 4, 5, 6). These rulings bind Tasks 3–9 and replace the "Tasks 3–5" sketch above. Order: Task 2 (merged) → Task 3 → Task 4 → Tasks 6–8 → Task 9. There is no Task 5: AE3 needs no engine form (G12, G13).

### Rulings (G1–G24)

**How buffs and debuffs count**

- **G1 Timed conditions.** A buff or debuff that starts with a cast of its ability (or with that cast's hit) and has a duration prop is gated by a condition with `lasts: <the duration prop>`. Its effect is weighted by the share of time it is up: in a fight, the share of [0, T) covered by the windows [cast, cast + lasts) of the engine's own cast times (charges included, overlapping windows merged); everywhere else (stat panel, sustained figures, the combo) the steady share min(1, lasts ÷ the ability's cooldown). This generalises M42's zone toggles and replaces the proposed "below 20% uptime defaults off" rule. Time-averaging a stat is exact for damage that is linear in it and an approximation otherwise (two buffs up at the same moment multiply; the average does not): stated as an assumption, rows `approximate`.
- **G2 Defaults (AP2 / A137 kept).** On: started by the hero's own cast or hit. Off: needs an enemy action, a positioning choice, a revive or a death (Time Wall, Flow State T3, Rain of Arrows, Shocking Reanimation's revive parts). Aura of Suffering's T3 amp is on (the aura's own damage row already assumes the target stands inside it). Every label names what starts the buff and, for a timed one, the duration prop's meaning ("for 6 s after a cast").
- **G3 Stats.** Outgoing and incoming amps are `amp_additive`, `target: 'enemy'` (the engine drops a self amp); shreds use `bullet_resist_shred` / `spirit_resist_shred` (read by absolute value). The wiki's reworked amp categories (26 Nov 2026) are not modelled: one assumption says so.
- **G4 Flat or percent weapon damage** as the research table (4.1): percent for Exploding Uppercut, Slam Fire, Time Wall, Assassinate; flat for Shoulder Charge, Grapple, Rain of Arrows, Bullet Dance, Fixation. Bloodscent's per-kill stat and Essence Theft are unit-open: not curated. Bloodscent's amp is curated behind a context condition on target health at `LowHealthThreshold` (the card's reading; off at 100%), with the page's "isolated" wording noted.
- **G5 No schema equivalent: left out with a "Not counted" note.** Item range and duration, barrier, multishot, evasion, lifesteal, unlimited ammo, instant reload, double weapon range, spin-up, Flow State's ramp (its T3 amp counts at the full value behind its default-off toggle).
- **G6 Kill and pickup stacks** are stacks conditions with default 0 (A141): Guided Owl, Assassinate, Leech Therapy T2 spirit power (its fire rate per leech is unit-open: out).
- **G7 No "own rows" scope filter.** Time Wall is a build-wide, default-off timed toggle; Slam Fire T1's weapon % is not counted.
- **G8 A buff-only ability that gains a modifier becomes `curated`** and leaves the "Not counted yet" list; what is still left out stays in `modelNotes`.
- **G9 Stack defaults.** A stack count one cast applies, when the page states it, is the default (capped by the max); otherwise 1. A stacks condition may also be timed (G1).

**Bullet-triggered rows owned by abilities**

- **G10 They count as an item's do** (weapon measure, combo, fight), with the delivery class an item's bullet proc has (M43). Shocking Reanimation T1's per-bullet damage and fire rate ride the existing "Victor has just revived" toggle. Love Bites' passive is a permanent bullet proc with a +50% headshot bonus.
- **G11 Timed bullet procs** (Power Surge, Flight, Full Auto, Threadsap) are bullet procs gated by a timed toggle (G1): in a fight they count the firing seconds inside the windows (not while the weapon is locked); elsewhere rate × the steady share. Threadsap applies to every target (the card says every bullet). **Power Surge fires once per burst** (the card's wording, and the lower reading): chance = 1 ÷ the weapon's bullets per burst, a literal pinned by a test against the hero's weapon data, `approximate`.
- **G12 Bullet Dance needs no weapon-fire form.** The dance is Haze's own gun firing faster with a flat bonus: a timed toggle of `AbilityDuration` gating `fire_rate_pct` (`BonusFireRate`) and `flat_weapon_damage` (`WeaponDamageBonus`). Crit and falloff as her normal bullets; evasion and ammo use not counted; `approximate`.
- **G13 Slam Fire:** one `instant`, bullet damage, `amountPctOfHealth` = `CurrentHealthDamagePercentage` of current health, `hits` = `MaxShots`, per shot not per pellet (the lower reading), plus the T3 percent once (`minTier: 3`). Its fire-rate burst, reload and T1 weapon % are not counted (G5, G7). No engine work.
- **G14 Living Ink:** the empowered bullets' extra stays not counted (1.2× or 2.2× is still open, and no form expresses a share of a bullet); its T2 fire rate per Empower stack is a stacks condition (default 1, timed by `StackDuration`). The 20% slow while empowered is not counted (it lasts three bullets).

**AE9**

- **G15 Love Bites' bite:** a `build_up` on bullets with `BuildUpPerShot`, the nested `BonusDamage` hit, and a per-target cooldown `PerTargetCooldown` that starts at each bite ("initial" read as the base value before T3; assumption). The T3 fire rate after a bite is a plain toggle, default on.
- **G16 Fixation:** a stacks condition whose stacks build per bullet hit (one per hit; headshots add `HeadshotStacks` − 1 at the settings' headshot rate), max `MaxStacks`, gating `flat_weapon_damage` = `DamageBonusFixedPerStack` per stack. The T1 spirit hit is counted once each time the count first reaches a multiple of `ProcDamageStackCount` up to the cap (the lower reading): `instant` rows whose `hits` literals are `MaxStacks` ÷ `ProcDamageStackCount` at the tier, pinned by a test.
- **G17 Card Trick:** the starting hand (one `instant` of `Damage` with `hits` = `AbilityCharges`) plus a bullets-only `build_up` whose per-hit percent is `CardResourceGenPctScale` × `CardResourcePerBulletHit` × 0.01 and whose nested row is `Damage`. Body-shot rate only, no melee, no spade bonus, no jokers: a floor, `approximate`. Needs the bound to accept the `cooldown` scale on that prop (Task 4).
- **G18 Lethal Venom T3's build-up and Essence Theft** stay not counted (trigger cooldown and per-bullet rate not stated). **Djinn's Mark and Scrap Grenade stay `unmodelled`.**

**Open questions**

- **G19 Floors on the Light Eater precedent (M45), each `approximate`:** Flow State one `MinDamage` hit per cast; Flawless Advance one `BaseDamage` hit per cast; Aura of Suffering a dot at `MinDPS` for `AbilityDuration` (not a zone: it travels with Victor) plus the T3 amp; Rat Swarm one rat (`DamagePerBite` every `BiteInterval` for `AbilityDuration`; its shred not counted, the cap is not stated).
- **G20 Lil Helpers is `no_damage`:** the current page (Rem rev 247553) says the helpers' damage is dealt while following troopers.
- **G21 Aura of Suffering's `MinDps` key (R10)** is fixed in the ingest with a one-line, test-covered alias to `MinDPS`, in the batch that owns Victor.
- **G22 Unchanged:** Nox Nostra bats, Light Eater's mark, Ground Strike T3, Paradoxical Swap T3, Borrowed Decree T3, Boot Kick's bonus, Still Life, Alchemical Flask's weapon debuff (inert for the hero's own damage).
- **G23 Grapple's weapon bonus refreshes** (one buff, the page's section), it does not stack.
- **G24 Pulse Grenade's amp** is a timed stacks condition, default 1 (one pulse lands in the default ground-stay time), max the pulse count the props give.

### Task 3: Timed conditions and ability-owned bullet rows (AE4, G1, G10, G11)

**Owner:** engine. After Task 2 is merged. **Files:** `packages/schema/src/effects.ts`, `dataset.ts`, schema tests; `packages/engine/src/stats.ts`, `compute.ts`, `fight.ts`, `sources/profiles.ts`, `delivery.ts`, new `packages/engine/test/timed-conditions.test.ts` and `ability-bullet-rows.test.ts`; `packages/optimiser/src/bound.ts`, `relevance.ts`, `alwaysOn.ts` and the soundness / bound-property tests; `apps/web` where the Conditions panel or a stat line must show the share; `docs/mechanics.md` (M57, M58; M40 text), `docs/assumptions.md` (text proposed, numbers from A168).

**Interfaces (produces):**

```ts
// effects.ts, ConditionDef: `toggle` and `stacks` gain
/** G1: the effect lasts this many seconds after each cast of the condition's ability. Ability conditions only. */
lasts: ValueRef.optional()
```

- **Dataset check:** `lasts` only on a condition owned by an ability; not together with `zone`; a modifier gated by a timed condition may not give `ability_cooldown_pct`, `ability_duration_pct`, `ability_charges` or `item_cooldown_pct` (they would move the windows they depend on); a timed condition may gate modifiers and bullet-triggered rows (`on_hit_proc` with trigger `bullet` or `headshot`, `build_up`) only.
- **Share.** Steady share = min(1, lasts ÷ cooldown) with the ability's resolved cooldown (1 when the ability has no cooldown). Fight share = covered seconds of ∪[t_k, t_k + lasts) ∩ [0, T) ÷ T from `abilityCastTimes`. `lasts` resolves with the build's stats (a duration scale reads duration %). A modifier's value is multiplied by the share (and by the stack count for a stacks condition); the trace shows the share. A timed condition that is off contributes nothing.
- **Bullet-triggered rows.** Widen the three item-only loops (`compute.ts` build-up, `procDps`, the fight roles) so an ability-owned `on_hit_proc` (bullet or headshot trigger) or `build_up` row counts exactly as an item's: weapon measure, combo, fight rate rows, the same delivery class. Gated by a timed condition: per-second × the steady share outside the fight; in the fight, the firing seconds that fall inside the windows (use the M42 mask and M49 lock machinery).
- **Reuse M42.** Read how a `zone` toggle is masked in the fight first; `lasts` should be the same mechanism with a different window length, not a parallel one.
- **Bound.** A timed condition counts as plainly on (share ≤ 1, so the ceiling holds; say so in M40.2). Ability-owned bullet rows take the item-row envelopes of M40.6–M40.8 with the ability's tier handled as M40.5 does (each reachable tier; the row's props follow the M40.1 rules for damage inputs). New preconditions return +∞, each with a failing test. Relevance: weapon items stay relevant for a hero with an ability-owned bullet row in every build type that weighs it.

- [ ] Schema and Dataset-check tests first (each rule above has a failing case).
- [ ] Engine tests first, hand-computed on a synthetic hero: a timed toggle's steady share and fight share (one cast, two casts whose windows overlap, a charged ability, a window longer than the fight); a timed stacks condition; a timed weapon % buff changes the fight total by exactly value × share on a weapon-only build; an ability-owned bullet proc equals the same proc owned by an item (weapon measure, combo, fight; any / gun / spirit); a windowed proc counts no firing seconds inside a channel lock or outside its windows; tier gating of an ability-owned proc; a timed condition off.
- [ ] Implement; bound, relevance, always-on; soundness by brute force and bound-property with a synthetic hero carrying a timed buff, a windowed bullet proc and an untimed ability-owned proc at different tiers.
- [ ] Web: the timed toggle shows in the Conditions panel; the stat tooltip shows the share (component test).
- [ ] Regression: `pnpm ingest --offline` leaves the dataset unchanged; pins unchanged; `pnpm -r typecheck`; each package's tests one at a time.
- [ ] Docs: M57 (timed conditions), M58 (bullet-triggered rows owned by abilities), M40 text, proposed assumption text in the handback. Commit `engine: timed conditions and ability-owned bullet rows (M57, M58)`.

### Task 4: Build-up cooldown, stacks per bullet hit, cooldown-scaled inputs (AE9, G15–G17)

**Owner:** engine. After Task 3. **Files:** as Task 3, tests in `packages/engine/test/ae9.test.ts`; `docs/mechanics.md` (M59, M60; M40 text).

**Interfaces (produces):**

```ts
// effects.ts, `build_up`: G15. The status cannot fire again on the target for this many seconds after it fires. Ability rows only.
cooldown: ValueRef.nullable().optional()

// effects.ts, stacks `ramp`: a third way to build, G16. Stacks gained per bullet that hits (the engine's hits per second,
// pellets as it counts them); `headshotBonus` extra stacks on a headshot, weighted by the settings' headshot rate.
// Exactly one of perSecond, secondsToMax, perHit. Ability conditions only.
perHit: ValueRef.optional(), headshotBonus: ValueRef.optional()
```

- **Build-up with a cooldown.** Trigger rate = min(bullets per second × perHitPct ÷ 100, 1 ÷ cooldown); in the fight the first trigger comes when the meter fills and the next no sooner than the cooldown after it and a refill. Not with `refreshOnHit`.
- **Stacks per hit.** The ramp's per-second rate is hits per second × (perHit + headshotBonus × headshot rate); the fight averages it as M38 does every ramp; outside the fight the condition reads as existing ramps do. Dataset check: a modifier gated by a per-hit ramp may not give `fire_rate_pct`, `clip_size_pct`, `clip_size_flat` or `reload_time_pct` (no cycle).
- **`cooldown` scale on a damage input.** Card Trick's `CardResourceGenPctScale` carries a `cooldown` scale that makes the value rise with cooldown reduction. State in M40.1 exactly when such an input is non-decreasing in the boosters and accept it then; otherwise it fails the precondition. Test with a synthetic prop shaped like Card Trick's.
- **Bound** for each form (the build-up's rate cap is non-decreasing in fire rate and cooldown reduction; a per-hit ramp counts at min(cap, max) as stored ramps do), with soundness and bound-property tests and one failing case per new precondition.

- [ ] Tests first (hand-computed): a build-up limited by its cooldown in the weapon measure and in a 10 s fight (first trigger time, second trigger time); stacks per hit reaching the cap mid-fight and its average; headshot bonus at a 50% headshot rate; the cooldown-scaled input at 0% and 30% cooldown reduction.
- [ ] Implement; bound and tests; regression as Task 3.
- [ ] Docs: M59 (build-up with a cooldown), M60 (stacks per bullet hit), M40 text. Commit `engine: build-up cooldown and stacks per bullet hit (M59, M60)`.

### Tasks 6–8 (curation) — amended

Worklist: `docs/ability-pass/stage3-research.md` sections 3 and 4, as ruled by G1–G24. Batch file sets as written above; worktrees `.claude/worktrees/s2-b23` (Task 6), `s2-b45` (Task 7), `s2-b67` (Task 8), each on a new branch from `ability-stage3` after Task 4. Every modifier's `minTier` is the tier that adds its prop. Every timed condition's `lasts` is a prop. A part the rulings leave out is named in `modelNotes` with the ruling's reason. Task 6 also makes the G21 ingest fix.
