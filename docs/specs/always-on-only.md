# Best build: "Always-on only" (design)

Agreed 2026-12-02. A small change to the build optimiser (spec build-optimiser.md §6.2, §7).

## Intent

The Best build result is an all-in ideal case: Infernus with full souls, measured by sustained DPS incl. procs, reads 1,337 DPS
and rests on several conditions (full stacks, buffs assumed active, range and health checks). The option gives a realistic floor:
the best build when only effects that need no condition count.

## Goals, non-goals, anti-goals

- Goal: a Best build setting that scores every build with every condition off, apart from the ramp rule below.
- Goal: "Proven best" stays honest with the option on: the proof covers exactly what is scored.
- Goal: every figure the result shows (value, approx flag, buy order, item cards, alternatives) is scored the same way.
- Non-goal: a hand-picked list of which conditions count. Every condition is treated alike, so new data needs no judgement call.
- Non-goal: changing the Build tab. "Open" keeps the user's own Build-tab settings.
- Anti-goal: a "Proven" label on a result whose proof ran under other settings than its score.

## Behaviour

With "Always-on only" on, the optimiser scores under this condition state:

- Every `toggle` is off, the two globals included ("Target parried", "Your health is above the item thresholds").
- Every `stacks` count is 0, except a stack with a stored ramp (today only Intensifying Magazine), below.
- Every `context` check (distance, target health) is false, whatever the Target and distance settings say.
- `ability_slot` choices are kept: they say which ability an item imbues, not a condition.
- An active item's own damage still counts (the measures already assume actives are used); only its conditional follow-ons
  ("target stands in the flask", "buff active") go.
- Ramps: the user's own stack count for a ramp is ignored.
  - Fight measure: the ramp builds from 0 over the fight window (M38), as it does today when the count is unset.
  - Sustained DPS and full combo: the same M38 time average, over the fight-window setting (default 10 s). The window field
    shows for these measures while the option is on.
- Combat settings that are not conditions (distance falloff, headshot rate, target stats) are unchanged.

## Approaches

- **A. Score a "conditions off" copy (chosen).** `optimise` derives a dataset and request with the state above (condition
  defaults off, context defs replaced by off toggles, the ramp's count stated as its average for non-fight measures) and runs
  unchanged on it. One exported helper gives the web the same copy for the result card, buy order and item cards. The bound and
  phase 2 read conditions only from the dataset and request, so the proof covers what is scored with no change to them.
  `conditionsRelied` already flips conditions the same way.
- B. An always-on flag read by the engine, `bound.ts`, `phase2.ts` and `conditionsRelied`. Same result, many more touch points,
  including the bound's own condition reads: more risk to the proof.
- C. A hand-picked list of conditions to switch off. Flexible, but every new item needs a call and the list can drift.

## UI and sharing

- `SettingsBar`: a "Conditions" field with two chips, "As set" (default) and "Always-on only".
- Share link: `o.a = 1` only when the option is on (left out at the default, like every other `o` field).
- Result card: with the option on, the relied-on conditions list is replaced by "Counts always-on effects only", the "Proven
  best" detail reads "for always-on effects", and a note says Open uses your Build-tab settings, so the Build tab may show more.
- A new assumption (A124) records the rule in docs/assumptions.md.

## Left to the builder

- Where the helper lives in `packages/optimiser` and its name.
- How the ramp's average is resolved for non-fight measures (props resolve at the run's boons, as `conditionsRelied` does).
- Tests: the copy's condition state, a brute-force soundness check with the option on, share-link round trip, UI chip.
