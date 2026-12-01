# Test snapshots

`dataset-2026-11-26.json` is a frozen copy of `data/dataset.json` (offline ingest of the 2026-11-26 wiki data). The
architect's hand-checked cases (engine spec §4.3 R1–R10, the web R3 integration test) assert exact numbers, so they read
this snapshot. That way a game patch, which legitimately changes `data/dataset.json`, can't break them.

Tests that should follow every patch keep reading the live `data/dataset.json`: the Deadbot DPS oracle for all heroes,
`Dataset.parse`, and the counts.

Licence: same as `data/` (CC BY-NC-SA 4.0, derived from https://deadlock.wiki). See `data/LICENSE`.

`dataset-2026-11-30.json` is a frozen pre-curation copy of `data/dataset.json` (post-patch 2026-11-30, no item curation
applied). Item-curation tests (`packages/ingest/test/curation/`) read it through `loadSnapshot1130()` and layer curations
on with `withCuration()`, so later patches or other batches can't change their expected numbers.
