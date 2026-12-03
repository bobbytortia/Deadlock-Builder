# Handoff: ability pass Stage 3 (2026-12-04)

Stage 3 of the ability pass is part-way through. This note says where things stand and what to do next. Read it with:

- the plan: `docs/plans/2026-12-03-ability-pass-stage3.md`. Read the "Amendments at the Task 1 gate" section; rulings G1–G24 and Tasks 3 and 4 there bind everything.
- the research: `docs/ability-pass/stage3-research.md` (worklist, section 3; detail, section 4; gate questions, section 6).
- the rulings summary: `docs/ability-effects.md`, "Stage 3 gate rulings".
- `docs/mechanics.md`: M56 (ability modifiers under the bound), M57 (timed conditions), M58 (bullet rows owned by abilities), M59 and M60 (on branch `s3-ae9`), and M40 (the optimiser bound).

## Branches (both pushed to GitHub; main is untouched at 889bfbe, Stage 2)

| Branch | Local worktree | What it holds |
|---|---|---|
| `ability-stage3` | `.claude/worktrees/ability-pass` | Plan, research, gate rulings; Task 2 (M56, merged from `s3-ae5`, reviewed and approved); Task 3 (M57, M58) plus its review-fix commit `b924ae7` (**not verified**, see step 1) |
| `s3-ae9` | `.claude/worktrees/s2-b45` | Task 4 (M59, M60): commits `9323f41`, `ce63ad0`, `0d21700` on top of `7582538`. **Review not finished**, see step 2 |

`s3-ae5` is fully merged into `ability-stage3` and can be deleted.

## Next steps, in order

1. **Verify Task 3's fix commit `b924ae7`.** The agent that made it was stopped before it finished checking; its last note said the optimiser tests needed a clean re-run. On `ability-stage3`, run `pnpm -r typecheck`, then each package's tests **one at a time**: `pnpm --filter ./packages/schema test`, then `builds`, `engine`, `ingest`, `optimiser`, then `pnpm --filter ./apps/web test`. Running them all at once makes some ingest tests time out; that is a known load flake. Then run `pnpm ingest --offline`; `data/` must not change. The fix answers these review findings, so confirm each is really done:
   - **C1:** an ability bullet row's chance or cooldown with a spirit scale. Spirit power given through `appliesTo` (Surge of Power, Extra Charge, Rapid Recharge, Arcane Surge) made the bound fall below the truth. The fix is either a ceiling or an M40.1 precondition. Test case: Infernus, Incendiary Projectile with a bullet proc of amount 30 and chance `5 + 1 × spirit power`, weapon measure, 3,200 souls, pool {Surge of Power}. The bound must be ≥ 241.94.
   - **C2:** a row fired by a bullet row must take the `skip` role in the fight whatever its parent's state. Before the fix, a timed build-up switched off made its triggered hit count as a cast.
   - **I1:** rows a timed modifier reaches are `approximate`, with A168; a timed bullet row has A170.
   - **I2:** tests now kill these mutations: the M42 mask × windows, the pre-pass using the ability's own stats, the five `isCast` filters, `castless` in `hitRatio`, and `heroHasBulletRow`. The relevance test is rewritten, and there are new tests for `computeTierVariants` = `computeBuild` and for pellets.
   - **Minors:** no bullet row on an ability that has a channel row (Dataset check); the M57 "exactly" wording; `breakdown.ts` `abilityRows`; stale M15, M40.5 and M43 text.

   Then have a fresh reviewer give a scoped re-review of `7582538..b924ae7`.
2. **Finish the Task 4 review (`7582538..0d21700` on `s3-ae9`).** The reviewer stopped part-way and left throwaway probe files in that worktree, all untracked: `packages/engine/src/zzold/`, `packages/engine/test/zz-ae9-probe.test.ts`, `packages/optimiser/test/zz-ae9-probe.test.ts`, `packages/optimiser/zz-out1.txt`. Delete them, then run a full review against plan Task 4 and G15–G17. Points to check:
   - The bound caps: weapon is min(hits/s ÷ shots, 1 ÷ the smallest cooldown); fight is min(hits ÷ shots, ⌈T ÷ the smallest cooldown⌉) × the per-use damage.
   - Per-hit ramps counted at min(cap, max) have no brute-force case. Build one.
   - The M40.1 condition for a `cooldown`-scaled damage input (Card Trick's `CardResourceGenPctScale`).
   - An item build-up, or one with no cooldown, must give exactly the same numbers as before.
   - An open point to rule on: the engine reads the cooldown scale as ×(1 + CDR/100), but the wiki gives +(100 − 10000/(100 + CDR))%. They agree only at 0% cooldown reduction.
   Fix the findings, then **merge `s3-ae9` into `ability-stage3`**: it was cut from `7582538`, before `b924ae7`, so expect conflicts in `compute.ts`, `bound.ts`, `dataset.ts` and `mechanics.md`. Re-run every suite after the merge.
3. **Write `docs/assumptions.md` entries A168–A172.** The texts are proposed in the agents' reports:
   - A168: a timed buff or debuff is time-averaged, value × share of time it is up. This is exact only for damage linear in the stat.
   - A169: the steady share is min(1, lasts ÷ the ability's cooldown), ignoring charges and refresh-on-hit. The fight share uses the engine's own cast times.
   - A170: a timed bullet row counts its rate over the firing seconds inside its windows in a fight, and rate × the steady share elsewhere. The combo counts one hit.
   - A171: a build-up's per-target cooldown. The meter keeps filling during the cooldown, and the next trigger is the first hit after the cooldown ends with the meter full. The cooldown is the prop's base value; cooldown reduction applies only through a `cooldown` scale on the prop.
   - A172: stacks per bullet hit rise linearly in firing time at hits/s × (perHit + headshotBonus × headshot rate) up to the cap, with no decay. Card Trick's rate uses the engine's A14 reading, not the page's formula.
4. **Curation, Tasks 6–8.** Run them in parallel, one worktree each, every branch cut from `ability-stage3` after steps 1–2. Split by batch file:
   - Task 6: `batch2.ts` + `batch3.ts`, plus the G21 `MinDps` → `MinDPS` ingest alias.
   - Task 7: `batch4.ts` + `batch5.ts`.
   - Task 8: `batch6.ts` + `batch7.ts`, plus `batch1.ts` if the worklist has a row there.

   Each batch edits only its own batch files, their tests, and `docs/ability-pass/stage3-batchN.md`. The worklist is research section 3 and table 4.1, as ruled by G1–G24. Other rules:
   - every modifier's `minTier` is the tier that adds its prop;
   - every timed condition's `lasts` is a prop;
   - toggle labels say what starts the buff and how long it lasts;
   - each changed ability gets a test with one hand-computed number.
5. **Task 9: integrate and verify.**
   - Merge the batches and run `pnpm ingest --offline`, then run the data-qa agent.
   - Data checks: no NaN, infinite or negative figure for all 44 heroes at T3, with 0 and 100 spirit power, toggles on, and target health at 100% and 20%.
   - Optimiser soundness on the real data; list every hero whose bound is +∞ and why.
   - Before/after Best build table: Any, Gun and Spirit; Full; 10 s; min green 3. Cover the Stage 2 twelve heroes plus the heroes with newly curated abilities.
   - Update `docs/ability-effects.md` (Stage 3 outcome), `docs/progress.md` and the README counts.
   - A whole-branch review by a fresh reviewer, one fix wave, and a browser check of two heroes.
6. **Ask the user** before merging `ability-stage3` to main and pushing. Push main once only: each push to main costs a Netlify build credit.

## Standing rules (from the user)

- Stay inside the repo folder: no `~`, no `/tmp`, no scratchpad, and no `npx` for tools that aren't installed. Tell every subagent this.
- Never switch branches in the shared checkout (the main folder); use worktrees under `.claude/worktrees/`.
- Never disable TLS verification and never work around a Cloudflare challenge. The network is used only through the ingest's own `HttpClient`.
- No invented numbers. Every value is a prop in `data/dataset.json` or a literal the wiki states (cite the revid). No copied wiki prose in the repo.
- The optimiser bound must stay ≥ every real value. A case the bound can't cover becomes an M40.1 precondition that returns +∞, with a failing test.
- Ask before merging or pushing to main, and batch pushes to main.
- Never `git worktree remove --force` without asking.
- Commits end with a `Co-Authored-By:` trailer for the model that wrote them.
- The user prefers subagent-driven work: an implementer, then an independent reviewer, then a fix round, then a scoped re-review.

## Housekeeping waiting on a yes from the user

- Old worktrees: `lane-mode` and `s2-b67`.
- Merged local branches: `ability-pass`, `ab-b1`..`ab-b7`, `test-flakes`, `lane-mode`, `ability-stage2`, `s2-b23`, `s2-b45`, `s2-b67`, `s3-ae5`.
