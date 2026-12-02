# Uncounted-abilities warning and time in ground effects

Approved by the user on 2026-12-02 (small/medium change; short design). Part of the "spirit heroes get gun builds" fix.

## Why

The user found that Best build recommends gun builds for spirit heroes (Seven, Lady Geist, Kelvin, Dynamo) under the Fight and Sustained measures. Investigation (2026-12-02):

- 72 of 176 abilities are `modelStatus: 'unmodelled'` (the ingest auto-classifier could not read their damage props), so they deal 0 in every measure. Seven's Lightning Ball, Power Surge and Storm Cloud, and Lady Geist's Life Drain and Malice, are among them. Spirit items then have almost nothing to boost and gun items win. The real fix is a hand-curation pass over those abilities (a separate plan, piece 3).
- The user also pointed out that Alchemical Fire is counted as if the enemy stands in it for its whole duration: "realistically will only get a few ticks if they are cced or such".

## Piece 1: uncounted-abilities warning

- In the Best build panel, next to the existing "X is not modelled, so it is never recommended" note, add a note when the current hero has abilities with `modelStatus === 'unmodelled'`:
  "Not counted yet: Lightning Ball, Power Surge and Storm Cloud. Their damage isn't modelled, so spirit items score lower than they should for this hero."
  (names joined "A, B and C"; singular form "Not counted yet: X. Its damage isn't modelled, …").
- Shown for every measure (some unmodelled abilities are weapon buffs). Not shown when the hero has none. `no_damage` abilities are not mentioned.
- No change to the search itself.

## Piece 2: time in ground effects

- **Ground effects**: a damage profile that sits on the ground as an area the target can walk out of (Alchemical Fire's flask now; ground-area abilities are marked during the ability pass). Schema: optional `zone: true` on `dot` and `pulse` damage profiles. A condition whose effect only applies while the target stands in a ground area (Alchemical Fire's "Target stands in the flask" toggle, `item.upgrade_thermal_detonator.flask_active`) gets optional `zone: true` too.
- **New combat setting** `groundStaySeconds`: number, 0–30, **default 1.5**. Label in the Target panel: "Time in ground effects: 1.5 s", slider 0–10 s, step 0.5, with the hint "Raise it if they're stunned, rooted or slowed."
- **Engine (new mechanics section, new assumption)**: for a `zone` profile, the target takes damage only for the first `min(duration, groundStaySeconds)` seconds of each use: ticks landing in that time (tick k at k × interval from contact, first on contact, as M24/A5), with a ramp (M24) counted only over those ticks. This changes `perUse`, combo and fight damage for those profiles. Sustained figures that are per-second while active are unchanged.
- **Zone conditions in the fight measure**: a `zone` condition that is on helps only while the target stands in the area. In `fightDamage`, the damage that depends on it (the weapon and anything else the condition changes) counts the condition as on for the covered seconds — each cast's `min(duration, groundStaySeconds)` from its cast time, clipped to the window, overlaps merged — and off for the rest. Other measures keep the toggle as set (they are not over time).
- **Share link**: field `gs` (number), written only when not 1.5. Missing means 1.5. Older links therefore open with 1.5 s (an intended change: they used to imply the full duration).
- **Best build**: uses the Build tab's setting like the other combat settings; the result's "relied on" list mentions it when a zone effect is in the build, e.g. "assumes 1.5 s in ground effects".
- The optimiser's upper bound must stay valid (≥ every real value): soundness and bound-property tests must cover a zone profile and a zone condition.

## Non-goals

- No movement or pathing model; one number for all ground effects.
- No change to non-ground DoTs (burns that stick to the target still run their full duration).
- Piece 3 (curating the 72 abilities) is planned separately.

## Approaches considered

1. **One "time in ground effects" setting, default 1.5 s** (picked; the user agreed the default). Simple, visible, adjustable when the enemy is held.
2. Per-effect stay times in the data: rejected, no source for them and the user wants one honest knob.
3. Leave full duration and only warn: rejected by the user ("you can't just assume…").

## Left to the builder

- Exact engine placement and naming beyond the fields above; the mechanics section number and assumption number (next free ones on main, coordinating with lane-mode's A125–A133).
- Wording of the "relied on" line.
