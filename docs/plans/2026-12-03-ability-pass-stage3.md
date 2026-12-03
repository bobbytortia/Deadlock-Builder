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
