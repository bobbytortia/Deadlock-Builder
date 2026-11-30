# Spec: `packages/ingest` (step 3)

**Owner:** scraper subagent (sonnet). **Reviewer:** architect.
**Goal:** `pnpm ingest` turns the current deadlock.wiki `Data:*.json` pages into `data/dataset.json`, which
passes `Dataset.parse` from `@dbm/schema`, plus the downloaded images and reports. The run is re-runnable after every game patch and
**fails loudly** on any structural surprise.

Read first: `docs/discovery.md` (especially §0, §1, §2), `packages/schema/src/*.ts`, `docs/mechanics.md`, `docs/assumptions.md`.

---

## 1. Files you own

```
packages/ingest/
  package.json            name @dbm/ingest; deps: @dbm/schema workspace:*, zod; dev: typescript, vitest, tsx, @types/node
  tsconfig.json           extends ../../tsconfig.base.json, types ["node"]
  src/
    cli.ts                entry: parses flags, runs the pipeline, prints a summary, sets the exit code
    http.ts               rate-limited, cached, challenge-detecting fetcher
    wiki.ts               getRawPage(title), getRevisions(titles[]), getImageInfo(titles[])
    raw/                  zod schemas for the RAW shapes we read (hero, ability, item, cards, releases, soul unlock, investment, lang)
    normalise/
      heroes.ts  abilities.ts  items.ts  levels.ts  investment.ts  units.ts  props.ts  text.ts
    stat-map.ts           innate item stat key → StatKey (and the explicit IGNORE list)
    auto-classify.ts      ability damage auto-classification (§5.4)
    curation/
      index.ts            registry: { abilities: Record<key, Curation>, items: Record<key, Curation>, global: ConditionDef[] }
      types.ts            the Curation type (damage, modifiers, conditions, modelNotes, source page + revid)
      global.ts
      abilities/<ability_key>.ts
      items/<item_key>.ts
    images.ts             resolve + download + manifest
    crosscheck.ts         deadlock-api comparison
    meta.ts               revisions, deadbot builds, mixed-build warning, mechanics.md revid drift check
    write.ts              stable JSON writer, change detection
  test/                   vitest; small raw fixtures copied from real responses (trimmed), never the full files
  .cache/                 git-ignored raw HTTP cache
data/dataset.json  data/images.json  data/ingest-report.json  data/crosscheck-report.json   (generated, committed)
apps/web/public/img/{heroes,abilities,items,ui}/*.png                                       (generated, committed)
```

Root `package.json` already has `"ingest": "pnpm --filter @dbm/ingest run ingest"`. Your package script: `"ingest": "tsx src/cli.ts"`.
Also add `"typecheck"` and `"test"` scripts.

## 2. CLI

`pnpm ingest [--offline] [--no-crosscheck] [--no-images] [--force]`

| Flag | Effect |
|---|---|
| `--offline` | Use `.cache` only. Missing cache entry → fail. |
| `--no-crosscheck` | Skip deadlock-api. `meta.crosscheck.ran = false`. |
| `--no-images` | Keep existing image files and manifest. Resolve nothing. |
| `--force` | Ignore the revid cache and re-download everything (still rate-limited). |

Exit code is 0 on success, 1 on any failure. Never leave half-written output: write to `*.tmp`, validate, then rename.
At the end, print a summary like: `heroes 44 · abilities 176 · items 156 · curated A/I · auto · unmodelled · warnings N`.

## 3. HTTP rules (`http.ts`)

- User-Agent: `DeadlockBuildMaker/0.1 (non-commercial fan build calculator; https://deadlock.wiki credited)`
- At most **1 request per 1.2 s per host**, enforced globally, even across concurrent calls (use a queue).
- Allowed hosts: `deadlock.wiki`, `cdn.deadlock.wiki`, `api.deadlock-api.com`. Any other host → throw.
- **Cloudflare / HTML guard:**
  - A request expecting JSON (api.php, `action=raw` of a `.json` page, deadlock-api) that gets a `text/html` content-type, a status ≠ 200, or a body starting with `<` is a failure.
  - Retry twice with backoff (5 s, then 30 s), then throw `ChallengeError` with the URL.
  - Never try to solve a challenge.
- **Cache:** `.cache/<sha1(url)>.{body,meta.json}`.
  - Data pages are cached by `(title, revid)`. A run first fetches revisions for all titles in **one** `prop=revisions` call (at most 50 titles per call), then downloads only pages whose revid changed.
  - deadlock-api responses are cached for 24 h.

## 4. Pages read

Data pages, fetched at the exact revision through the MediaWiki API
(`api.php?action=query&prop=revisions&revids=<revid>&rvprop=ids|content&rvslots=main`). Since 2026-12-01 the wiki's
Cloudflare challenges revision-pinned `index.php?oldid=…&action=raw` requests from tools; the API serves the same content.
The response's revid and title must match the request, or the run fails:
`Data:HeroData.json`, `Data:AbilityData.json`, `Data:AbilityCards.json`, `Data:ItemData.json`, `Data:ItemCards.json`,
`Data:HeroReleases.json`, `Data:SoulUnlockData.json`, `Data:ItemInvestmentData.json`, `Data:LatestUpdate.json`, `Data:Lang en.json`.

Do **not** read the `Data:*.json/<number>` snapshot subpages or `Data:StreetBrawlData.json`.

Revisions only (for `meta.wikiPages` and drift detection): every page in `CITATIONS` (`packages/schema/src/citations.ts`),
plus the wiki page of every curated ability or item (§6).

## 5. Normalisation rules

Validate each raw page with a zod schema in `src/raw/` **before** normalising. Make raw schemas strict about the fields we use
and lenient (passthrough) about the rest. Any raw validation error fails the run with the page title and the zod path.

### 5.1 Heroes (`Hero`)
- **Roster** = entries of `HeroReleases.heroes` that have a `date`, joined to HeroData by `id` ⇄ `Id`.
  - A dated hero missing from HeroData → fail.
  - Expected today: 44 heroes, including Baba (`hero_baba`) and Violet (`hero_artist`). **Ignore `InDevelopment`.**
- `releaseDate` = the release `date`.
- `name` = HeroData `Name`.
- `key` = the HeroData object key.
- `base`: map `MaxHealth`, `LightMeleeDamage`, `HeavyMeleeDamage`, `CritDamageBonusPercent`, `CritDamageReceivedPercent`,
  `BaseWeaponDamageIncrease`, `WeaponPowerScale`, `HeroBulletLifestealEffectiveness`, `HeroSpiritLifestealEffectiveness`.
  - `bulletResist` / `spiritResist`: use the hero's starting `BulletResist` / `TechResist` if present, else 0. Report which heroes have them.
- `perBoon` from `LevelScaling`:

  | Raw key | Field |
  |---|---|
  | `BulletDamage` | `bulletDamage` |
  | `BulletDamageAltFire` | `bulletDamageAltFire` |
  | `MaxHealth` | `maxHealth` |
  | `TechPower` | `spiritPower` |
  | `LightMeleeDamage` | `lightMelee` |
  | `HeavyMeleeDamage` | `heavyMelee` |
  | `BulletResist` | `bulletResist` |
  | `TechResist` | `spiritResist` |
  | `BonusAttackRange` | `attackRange` |
  | `DPS` | `oracleDps` |
  | `SustainedDPS` | `oracleSustainedDps` |

  Missing keys become 0. `PowerIncreases` is ignored. **Any other key → fail** (new mechanic).
- `spiritScaling` from `SpiritScaling`:

  | Raw key | Field |
  |---|---|
  | `BulletDamage` | `bulletDamage` |
  | `RoundsPerSecond` | `roundsPerSecond` |
  | `FireRate` | `fireRatePct` |
  | `ClipSize` | `clipSize` |
  | `BulletResist` | `bulletResist` |
  | `TechResist` | `spiritResist` |
  | `HeavyMeleeDamage` | `heavyMelee` |
  | `MaxMoveSpeed` | `maxMoveSpeed` |
  | `SprintSpeed` | `sprintSpeed` |
  | `BaseHealthRegen` | `baseHealthRegen` |
  | `DPS` | `oracleDps` |
  | `SustainedDPS` | `oracleSustainedDps` |

  Missing keys become 0. Any other key → fail.
- `weapon` from `Weapon`: field names as in the schema; `falloff.*` from the `Falloff*` keys; `oracle` from `DPS` / `SustainedDPS`.
  - `ammoPerShot` = `AmmoConsumedPerShot`.
  - `weaponTypes` = `WeaponTypes`, or `[]` if missing.
  - `BulletsPerShot` / `BulletsPerBurst` of 0 or missing become 1.
- `altFire`: when `Weapon.AltFire` exists (Shiv, Viscous, Yamato), inspect its real shape and map it the same way. Missing fields fall back to the primary weapon's values, and the ingest report lists each fallback. Otherwise null.
- `abilityKeys` = `BoundAbilities["1".."4"].Key`. A missing slot → fail.
- `forms`: for `hero_werewolf` (Silver) add `hero_werewolf_transformed`, with `activatedByAbility` = Silver's slot-4 ability key. No other hero gets forms unless HeroData has another `*_transformed` key. If it does, fail with a message so the architect can decide.
- `images.card` = wiki file `<Name> card.png`; `images.icon` = `<Name>.png` (§7).

### 5.2 Props (`Prop`), shared by abilities and items (`normalise/props.ts`)
- **Include** each top-level field whose value is:
  - a number,
  - an object with numeric `Value` (and optional `Scale`, which may be an object or an array), or
  - a **numeric string with a unit suffix** (`"8m"`, `"0.5s"`, `"25%"`).
- **Skip:** booleans, nested modifier objects (anything with `Class`), arrays (except `Scale`), `Key`, `Name`, `Id`, `Upgrades`, `BehaviourBits`, `IsDisabled`, `Description`, `PropertyUpgrades`, `CorruptedUpgrades`, `Components`, `TargetTypes`, `ShopFilters`, `Cost`, `Tier`, `Slot`, `Activation`, `StreetBrawl`, `IsImbue`.
- A string that isn't numeric-with-known-suffix → **fail**, naming the owner and key.
- `Scale`: map each entry to `{ type, coef: Value, multiply: !!Multiply }`. A `Type` not in `ScaleType` → **fail**. A top-level `Multiply: true` on the prop (seen in upgrades) applies to the delta (§5.3).
- `label` / `cardType` / `conditional` come from the cards (§5.3 / §5.5): `conditional = UsageFlags ∈ {ConditionallyApplied, ConditionallyEnemyApplied}`. Not on the card → `null` / `null` / `false`.
- **Unit (`normalise/units.ts`)**: deterministic. The first matching rule wins. Unit-test every rule.
  1. String suffix: `m` → meters, `s` → seconds, `%` → percent, `m/s` → meters_per_second.
  2. Any scale of type `duration` / `cooldown` / `charge_cooldown` → seconds; `range` / `radius` → meters.
  3. Key matches `/(Percent|Pct|Percentage|Chance)$/` or contains `Percent` → percent.
  4. Key matches `/(DPS|PerSecond|PerSec)$/` → per_second.
  5. `cardType ∈ {duration, cooldown, charge_cooldown, cast, time}`, or key matches `/(Duration|Cooldown|Delay|Time|Interval|TickRate|Lifetime)$/` → seconds.
  6. `cardType ∈ {distance, range, radius}`, or key matches `/(Range|Radius|Distance|Height|Width|Length)$/` → meters.
  7. Key matches `/Speed$/` → meters_per_second.
  8. Key matches `/(Stacks|Charges|Count|Bullets|Targets|Shots|Pulses|Chains)$/` → count.
  9. `cardType ∈ {tech_damage, bullet_damage, melee_damage, health, healing, combat_barrier}`, or key matches `/(Damage|Health|Barrier|Heal|Amount|Power)$/` → flat.
  10. Otherwise unknown. **List every unknown in the ingest report.** Unknowns are allowed, but data-qa reviews them.

### 5.3 Abilities (`Ability`)
- One ability per `abilityKeys` entry of a rostered hero: 44 × 4 = **176**. Forms add **no** abilities, since they
  only carry stats and a weapon. If a form's BoundAbilities differ from its hero's, list the difference in the report.
  Don't add them.
- `slot` comes from BoundAbilities; `isUltimate = slot === 4`; `heroKey` is the owning hero.
- `props` per §5.2, from the AbilityData entry. Labels, card types and usage flags come from `AbilityCards[heroKey][slot]`:
  walk `Info*.Main.Props`, `Info*.Alt`, `Headers`, `Move` and `Other`, and match by `Key`.
- `upgrades`: exactly 3 tiers, with `cost` 1, 2, 5. Each raw upgrade field becomes an `UpgradeDelta`:
  - number → `{op:'add', value, scales:[]}`
  - `{Value, Scale}` → `{op:'add', value: Value, scales}`
  - `Multiply: true` (top level or in Scale) → `op:'multiply'`
  - numeric string → number per §5.2
  - `DescKey` is not a delta. It resolves the tier `description` via Lang en, or is null.

  Fewer or more than 3 upgrades → fail. (Per **A6**, the engine interprets these deltas, not you.)
- `description`: AbilityCards `DescKey` → `Data:Lang en.json`, run through `normalise/text.ts` (strip HTML tags and `{g:...}` placeholders → readable text). Unresolvable → null; count it in the report.
- `image`: wiki file `<Ability Name>.png` (§7).
- `damage` / `modifiers` / `conditions` / `modelStatus` / `modelNotes`:
  - If a curation file exists (§6), use it. `modelStatus: 'curated'`.
  - Else run auto-classification (§5.4).

### 5.4 Auto-classification (`auto-classify.ts`)
Look at props with `cardType ∈ {tech_damage, bullet_damage, melee_damage}` **and** unit `flat` or `per_second`. Include props that first appear in an upgrade tier; those profiles get `minTier` = that tier. `damageType`: tech_damage → spirit, bullet_damage → bullet, melee_damage → melee.

| Key | Profile |
|---|---|
| `Damage`, `ImpactDamage`, `ExplosionDamage`, `BaseDamage`, `PulseDamage`, `StompDamage`, `DamagePerProjectile` | `instant`, `hits: {const: 1}` |
| `DPS`, `DamagePerSecond` | `dot`, `duration` = first existing prop of `AbilityDuration`, `BurnDuration`, `DotDuration`, `DebuffDuration`; `tickInterval` = `TickRate` or `TickInterval` if present, else null. No duration prop → that key is uncovered. |

Every auto profile has:
`approximate: true`, `citation: 'spirit_power'`, `assumptions: []`, `condition: null`,
`falloff: damageType === 'bullet'`, `canCrit: false`, `critBonusPct: null`, `additiveAmpsApply: true`,
`id` = lower-snake of the key, `label` = card label or key.

`modelStatus`:
- `'no_damage'` if there are no qualifying props;
- `'auto'` if every qualifying prop is covered;
- `'unmodelled'` otherwise. Still emit the covered profiles, and set `modelNotes` = `"Not modelled: <keys>"`.

Auto never produces modifiers or conditions.

### 5.5 Items (`Item`)
- **Include** an ItemData entry only if all of these hold:
  - `Name` is non-null;
  - `IsDisabled` is false;
  - `StreetBrawl` is false;
  - `Tier` is 1–4;
  - `Cost` is 800, 1600, 3200 or 6400.

  Expected today: **156** (corrected from 161, a miscount in discovery). List excluded entries in the report, grouped by reason.
- `slot`: Weapon → weapon, Tech → spirit, Armor → vitality.
- `activation`: Passive → passive; InstantCast, Press → active; InstantCastToggle → toggle. Anything else → fail.
- `components`: `Components` or `[]`. A component outside the included set → fail.
- `id`: `Id`. `isImbue`: `IsImbue`.
- `description`: ItemData `Description` through `text.ts`. Replace `{g:citadel_inline_attribute:'X'}` with X split into words ("Bonus Weapon Damage").
- `sections`: ItemCards `Info1..4` in order.
  - `Type` Innate / Passive / Active → innate / passive / active.
  - `Type: null` → passive. **List every such section in the report** (about 16 today).
  - `propKeys` = keys in Main then Alt. `cooldown` = section `Cooldown`. `description` via `DescKey` → Lang en.
- `props` per §5.2 from the ItemData entry, with labels and flags from ItemCards. **Never** read `PropertyUpgrades`, `Upgrades` or `CorruptedUpgrades`.
- `image`: wiki file `<Item Name>.png`.
- **Modifiers from innate stats** (`stat-map.ts`): for each prop listed in an **innate** section with no conditional usage flag, look up its key.

  **Map** (all `target: 'self'`; `scope` is `all` unless stated):

  | Raw key(s) | StatKey |
  |---|---|
  | `BonusHealth`, `BonusBaseHealth` | `max_health` |
  | `BaseAttackDamagePercent` | `weapon_damage_pct` (scope weapon) |
  | `BonusFireRate` | `fire_rate_pct` (scope bullet) |
  | `TechPower`, `SpiritPower`, `SpiritPowerInnate` | `spirit_power` (assumption **A7**: add `'A7'` to `assumptions` for the latter two) |
  | `TechPowerPercent` | `spirit_power_pct` |
  | `TechResist` | `spirit_resist` |
  | `BulletResist` | `bullet_resist` |
  | `MeleeResistPercent` | `melee_resist` |
  | `BonusClipSizePercent` | `clip_size_pct` (scope bullet) |
  | `BonusBulletSpeedPercent` | `bullet_speed_pct` (scope bullet) |
  | `BonusMeleeDamagePercent` | `melee_damage_pct` (scope melee) |
  | `BulletLifestealPercent` | `bullet_lifesteal_pct` |
  | `AbilityLifestealPercentHero`, `AbilityLifestealPercentHeroPassive` | `spirit_lifesteal_pct` |
  | `BonusAbilityDurationPercent` | `ability_duration_pct` |
  | `TechRangeMultiplier` | `ability_range_pct` (check its unit in the raw data; if it's a multiplier rather than a percent, stop and report) |
  | `BonusAttackRangePercent` | `falloff_range_pct` |
  | `BonusAbilityCharges` | `ability_charges` |
  | `CooldownReduction` | `ability_cooldown_pct` |
  | `OutgoingDamagePenaltyPercent` | `amp_additive` (keep the raw sign) |

  **Ignore** (kept in `props` for display, no modifier):
  `OutOfCombatHealthRegen BonusSprintSpeed BonusMoveSpeed StaminaCooldownReduction Stamina NonPlayerBonusWeaponPower NonPlayerBulletResist StatusResistancePercent InnateStatusResistancePercent BonusHealthRegen SlideScale MeleeDistanceScale ParryCooldownReduction BonusZoomPercent AirMoveIncreasePercent CooldownBetweenChargeReduction CooldownReductionOnChargedAbilities BonusSpiritForChargedAbilities MaxHealthLossPercent UltimateCooldownReduction GravityScale AirControlPercent HealAmpCastPercent SlowResistancePercent ReduceFootstepSound`.

  An innate key in **neither** list → **fail** (a new stat appeared after a patch).

  Each modifier gets: `id = 'innate_' + lower_snake(key)`, `value: {prop: key}`, `condition: null`, `minTier: 0`, `citation: 'items'`, `approximate: false`.
- **Item `modelStatus`** (no curation file):
  - `'unmodelled'` if any prop **outside** innate sections, or flagged conditional, has a damage `cardType`, or its key is in the stat map. Set `modelNotes` to list those keys.
  - Otherwise `'no_damage'`.

  Innate modifiers are still emitted either way. With a curation file, status is `'curated'`: curation supplies `damage`, `conditions` and **extra** modifiers, which are appended to the innate ones.

### 5.6 Levels and investment
- `levels` from SoulUnlockData. Index = level. `souls = RequiredSouls`. `boons`, `abilityUnlocks` and `abilityPoints` are **cumulative**.
  Expect 36 levels and 35 boons.
- `investment.{weapon,spirit,vitality}` from `ItemInvestments.{Weapon,Spirit,Vitality}`: `threshold = GoldThreshold`, `bonus = Bonus`.

### 5.7 Meta
- `gameUpdate`: LatestUpdate `{month, day, year}` → ISO.
- `wikiPages`: one entry per page read or cited (§4). `deadbotBuild` is parsed from the edit summary with `/Deadbot v[\d.]+-(\d+)/`, else null.
- `mixedBuilds`: true if HeroData, AbilityData, AbilityCards, ItemData and ItemCards don't all share one deadbot build. **Warn** and continue (user decision).
- **Drift check:** parse the revid table at the top of `docs/mechanics.md`. For every cited page whose live revid differs, warn: `"<page> changed since mechanics.md was pinned (X → Y): architect must re-read"`.

## 6. Curation (scope for this step)

Curation files are hand-written TypeScript objects, type-checked against `Curation` (`src/curation/types.ts`, built from schema types).

**Each file must:**
- Start with a header comment giving the wiki page URL **and the revid you read** (get it with `prop=revisions`, rate-limited).
- Use only props that exist on the owner, either in base props or in an upgrade delta. The schema's `Dataset` refinement checks this, and so should your unit test.
- Set `citation` to the mechanics page whose formula applies (`spirit_power` for SP scaling, `damage_amplification` for amps, `damage_resistance` for shred, `build_up` for build-up, `weapon_damage` for weapon effects).
- Never invent numbers. Use `{prop: ...}` references to data values. Use `{const: n}` only for numbers stated on the wiki page, and quote the sentence in a comment.
- When the page doesn't say how something works (tick timing, whether a proc can crit…), use an existing assumption id from `docs/assumptions.md` and set `approximate: true`. If none fits, **don't** invent one: write `modelNotes` explaining the gap, leave that part out, and list it in your report.

**Curate now** (these are the engine's test heroes and items; everything else stays auto):
- **Haze** (`hero_haze`): Sleep Dagger, Smoke Bomb, Fixation, Bullet Dance
- **Seven** (`hero_gigawatt`): all 4 abilities
- **Infernus** (`hero_inferno`): Napalm, Flame Dash, Afterburn, Concussive Combustion
- **Items:** Tesla Bullets, Toxic Bullets (A2), Mystic Shot, Headshot Booster, Opening Rounds, Spirit Strike, Mystic Burst, Intensifying Magazine, Escalating Exposure
- **`global.ts`:** `global.target_parried` (toggle, "Target parried (+25% damage)", default false). The engine handles the +25% amp per the Damage Amplification page. No modifier is needed in data.

Modifier and condition conventions:
- Conditions use ids `ability.<key>.<name>` / `item.<key>.<name>`, with clear user-facing labels ("Target is Napalmed", "Fixation stacks").
- Stacking effects use a `stacks` condition whose `max` references the max-stacks prop.
- Napalm's damage-taken effect is `amp_multiplicative`, target enemy, gated by its condition (Damage Amplification lists Napalm as multiplicative).

## 7. Images (`images.ts`)
- Expected file titles:
  - hero card `File:<Name> card.png`, hero icon `File:<Name>.png`
  - ability `File:<Ability Name>.png`, item `File:<Item Name>.png`
  - ui: `File:Weapon Icon.png`, `File:Spirit Icon.png`, `File:Vitality Icon.png`
- Resolve with `api.php?action=query&prop=imageinfo&iiprop=url|sha1|size|mime&titles=...`, up to 50 titles per request.
- Download only when `sha1` differs from `data/images.json`. Save as
  `apps/web/public/img/{heroes,abilities,items,ui}/<internal_key>[_card].png` (ui: `weapon.png`, `spirit.png`, `vitality.png`).
- Missing file → `image: null` and a report entry.
- Sanity checks: mime must be `image/png` or `image/jpeg` (anything else → treat as missing and report); width ≥ 32.
- `data/images.json` maps each local path → `{ title, url, sha1, width, height }`.
- Name collisions (two owners resolving to the same wiki file) go in the report.

## 7b. Images from the community API (user decision 2026-11-27; supersedes §7 as the default)
The wiki's Cloudflare blocks GitHub's runners, and this network intercepts the wiki, but `api.deadlock-api.com` and
`assets-bucket.deadlock-api.com` are reachable. So images come from the community API by default.

- **Flag:** `--images=api|wiki`, default `api`. Keep the §7 wiki code path working behind `--images=wiki`.
- **New mode `--images-only`:** load the existing `data/dataset.json` without fetching any wiki page. Resolve and download images, set the image fields, run `Dataset.parse`, and write the dataset, `data/images.json` and the report. Use it when the wiki is unreachable but the API isn't.
- **Source mapping** (deadlock-api `/v1/assets/heroes` and `/v1/assets/items`; reuse the cross-check's cached copies where fresh):

  | Owner | Join | Field (first that exists) | Local path |
  |---|---|---|---|
  | hero card | by `id` | `images.icon_hero_card_webp`, `images.icon_hero_card` | `/img/heroes/<key>_card.webp\|png` |
  | hero icon | by `id` | `images.icon_image_small_webp`, `images.icon_image_small` | `/img/heroes/<key>.webp\|png` |
  | ability | `class_name` = key | `image_webp`, `image` | `/img/abilities/<key>.webp\|png` |
  | item | `class_name` = key | `shop_image_webp`, `shop_image`, `image_webp`, `image` | `/img/items/<key>.webp\|png` |
  | ui icons | none | (skip; the UI falls back to text) | – |

- **Hosts:** add `assets-bucket.deadlock-api.com` to the allowed hosts. Keep the 1.2 s per-host limit and the descriptive User-Agent.
- **Change detection:** `data/images.json` records `{ source: 'deadlock-api', url, sha256, bytes, contentType }` per local path. Re-download only when the source URL changes, or with `--force`. Compute sha256 of the downloaded bytes yourself.
- **Sanity:** content-type must be `image/webp` or `image/png`, and size must be > 500 bytes. Otherwise treat it as missing, set `image: null` and add a report entry. Missing source fields → null plus a report entry (expected today: 7 items).
- **Remove stale files:** delete files under `apps/web/public/img/{heroes,abilities,items}` that no dataset owner references any more, and list them in the report.
- **Tests (mocked HTTP):** the mapping for each owner type, webp-then-png fallback, item `shop_image` preferred over `image`, a missing source field → null, a bad content-type → null, no re-download when the URL is unchanged, and stale-file cleanup.

## 8. Cross-check (`crosscheck.ts`)
Against `https://api.deadlock-api.com/v1/assets/heroes` and `/v1/assets/items`:

| Wiki | API |
|---|---|
| hero, by `id` | hero |
| hero weapon | API item `hero.items.weapon_primary` (`weapon_info`) |
| item / ability, by key | API `class_name` |

**Damage-relevant fields** (a mismatch here **fails** the run):
- weapon `bulletDamage`, `clipSize`, `reloadTime`, `bulletsPerShot`
- `perBoon.bulletDamage` (`MODIFIER_VALUE_BASE_BULLET_DAMAGE_FROM_LEVEL`), `perBoon.spiritPower` (`MODIFIER_VALUE_TECH_POWER`)
- item `cost`
- every ability or item prop whose `cardType` is a damage type or which has a `spirit` scale (compare `base`, and the spirit `coef` against `scale_function.stat_scale` when present)

All other shared numeric props: mismatch → log only.

**Units:**
- A mismatch where `|wiki − api × 0.0254| ≤ 0.01 × |wiki|` is a unit conversion → count as OK.
- Strip suffixes from API string values (`"8m"`, `"25%"`) before comparing.
- Tolerance: `max(0.01, 0.2%)`.
- Write `data/crosscheck-report.json`, with every mismatch listed, and fill `meta.crosscheck`.

Today's expected result (discovery §0): **0 damage mismatches**.

## 9. Output (`write.ts`)
- `data/dataset.json`: `Dataset.parse` must succeed. 2-space JSON, stable order:
  - heroes sorted by name; abilities by `heroKey`, then slot; items by slot, tier, name;
  - object keys in schema order.
- **Change detection:** if the new dataset equals the old one except for `meta.pulledAt`, don't rewrite it. Print `dataset unchanged`.
- `data/ingest-report.json` contains:
  - counts;
  - excluded items by reason;
  - unknown units;
  - null-type sections;
  - alt-fire fallbacks;
  - unresolved descriptions;
  - missing images and collisions;
  - `modelStatus` counts plus a list of `unmodelled` keys;
  - warnings (mixed builds, mechanics drift).

## 10. Tests (vitest, offline only, no network)
- `units.ts`: every rule in §5.2, with a real example each.
- `props.ts`: number / `{Value,Scale}` / Scale array / `Multiply` / `"8m"` string / bad string fails / unknown Scale type fails.
- `http.ts`: an HTML challenge body causes retries then `ChallengeError` (mock fetch, fake timers); the rate limiter spaces calls at least 1.2 s apart (fake timers); a disallowed host throws.
- Heroes: roster join (a dated hero missing from HeroData → throws; `InDevelopment: true` but dated → included); unknown `LevelScaling` key → throws.
- Items: the filter excludes a Street Brawl entry, a 9999 entry and an unnamed entry; an unknown innate key throws; a `PropertyUpgrades` block never appears in the output.
- Auto-classify: Napalm-like card (Damage `tech_damage`) → `instant`, spirit; Flame Dash-like (`DPS` + `AbilityDuration`) → `dot`; a card with `BleedDPSPerStack` → `unmodelled`, with `modelNotes`.
- Curation: every curated file's prop references exist on the real normalised owner (use the cached data in an integration test that is **skipped** when `.cache` is empty).
- End-to-end: running the pipeline on cached data produces a dataset that `Dataset.parse` accepts. Skipped when there's no cache.

## 11. Definition of done
1. `pnpm ingest` runs against the live wiki and finishes with exit 0. Summary: 44 heroes, 176 abilities, 156 items, 0 damage mismatches.
2. A second `pnpm ingest` run makes no new requests to data pages (only the one revisions call, plus deadlock-api if its cache is older than 24 h) and prints `dataset unchanged`.
3. `pnpm --filter @dbm/ingest test` and `pnpm -r typecheck` pass.
4. `data/dataset.json`, `data/images.json`, both reports and `apps/web/public/img/**` exist.
5. Report back with:
   - the real command output (summary line, test counts);
   - the `modelStatus` counts;
   - the list of curated profiles with the wiki revid each one cites;
   - every place you had to make a judgement call;
   - anything in this spec that turned out to be wrong about the real data.
