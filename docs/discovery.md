# Discovery: deadlock.wiki as a data source

Status: **Step 1 complete. Revised 2026-11-26 with user decisions (see §0).**
Pulled: 2026-11-26. Latest game update per wiki: **24 November 2026** (`Data:LatestUpdate.json`).

---

## 0. User decisions (2026-11-26) and follow-up checks

| Decision | What it changes |
|---|---|
| **Baba and Violet are in the game.** | The roster comes from **`Data:HeroReleases.json`**: a hero is playable if it has a release `date`. The `InDevelopment` flag in HeroData is stale (Baba was released 2026-10-06 and Violet 2026-10-16, but both are still flagged `InDevelopment: true`), so we **don't use it**. |
| **Use only current, standard-mode data.** No Street Brawl or similar. | Ingest drops: items with `StreetBrawl: true`, Tier 5 / cost 9999 legendaries, unnamed placeholder items, `PropertyUpgrades` (Street Brawl "Enhanced"), `CorruptedUpgrades` (Broker, removed), `Data:StreetBrawlData.json`, and the `*.json/<build>` snapshot subpages. Non-hero entries are dropped (TargetDummy, Generic Person, Test Hero). `hero_werewolf_transformed` is kept only as Silver's ultimate form, not as a selectable hero. |
| **Wiki images are acceptable.** | Hero cards, hero icons, ability icons and item icons come from `cdn.deadlock.wiki` (see §2). |
| **Make sure the wiki is the up-to-date version.** | Verified below. Ingest also checks this on every run. |

### Freshness check: the wiki data matches the current game

- **Latest patch (Update:November 24, 2026):** only security fixes, Street Brawl item lists and soul-bag tweaks. **No hero, ability or item balance changes.** So HeroData and AbilityData being last edited on Nov 5 (build 6851) is expected. The bot only saves a new revision when the content changes. ItemData was re-saved at build 6866 (Nov 24).
- **Cross-check against deadlock-api** (client build **6868**, newer than every wiki page):

  | Compared | Count | Real mismatches |
  |---|---|---|
  | Released heroes: bullet damage, clip, reload, pellets, max health, per-boon bullet damage, spirit power and health | 44 heroes | **0** |
  | Shop items: cost plus every shared numeric property | 161 items | **0** (only unnamed placeholder entries differed, and ingest filters them out) |
  | Abilities of released heroes: every shared numeric property | 176 abilities, 2,865 values | **0**. All 27 differences are unit conversions (wiki in metres, API in game units; ×0.0254) on speeds and ranges, none on damage |

- **Conclusion: the wiki's Data pages reflect the current live build.**
- **The ingest pipeline will keep this guarantee on every run:**
  - record each page's `revid` and Deadbot build;
  - read `Data:LatestUpdate.json` and the matching `Update:` page;
  - run the deadlock-api cross-check by default, failing on any damage-relevant mismatch and logging the rest;
  - stamp the output with the game update date.

---

## TL;DR

1. **The wiki is MediaWiki 1.46 and already publishes the game data as JSON.** A bot called *Deadbot* datamines the game files and writes JSON pages in the `Data:` namespace (`Data:HeroData.json`, `Data:AbilityData.json`, `Data:ItemData.json`, `Data:AbilityCards.json`, and others). We fetch about 12 raw JSON pages with `index.php?action=raw`. **We don't need to scrape or parse any HTML.**
2. **Formulas are clearly documented** for spirit scaling, weapon damage, falloff, crits, resist and shred stacking, and the three kinds of damage amp. All of them come from wiki pages we can cite (see §4).
3. **The hard part is semantics, not fetching.** The data has numbers, but it doesn't say *how* each ability deals damage. There are about 250 different damage-ish field names (`DPS`, `ImpactDamage`, `DamagePerChain`, `BleedDPSPerStack`…). For the 43 playable heroes, 139 of 172 abilities show a damage stat, but only 62 use just the common keys. So we need a **hand-curated "damage profile" layer** on top of the raw data. That is where most of the engine work goes (see §6).
4. **Licence: CC BY-NC-SA 4.0.** The site must stay **non-commercial** (no ads, no paid tiers). The JSON we generate is a derivative and must also be **CC BY-NC-SA**. Wiki images are approved (see §2), with credit and text fallbacks.
5. **Cloudflare challenged one request** during discovery (HTTP 403 "Just a moment…"). The pipeline must detect this and fail loudly. It must never parse a challenge page as data.

---

## 1. Site structure and access method

| Check | Result |
|---|---|
| Engine | MediaWiki **1.46.2**. Scribunto (Lua), JsonConfig, Bucket, DynamicPageList4, CirrusSearch |
| API | `https://deadlock.wiki/api.php` works (`action=query`, `list=search`, `prop=revisions`, `list=categorymembers`) |
| Raw page content | `https://deadlock.wiki/index.php?title=<Page>&action=raw` returns the page source; JSON pages come back as plain JSON |
| Structured data | `Data:` namespace (ns 3002, JsonConfig) has **48 pages**. Bucket namespace has only `Bucket:Heroes`, `Bucket:Feedback` (not needed) |
| Lua modules | `Module:Abilities`, `Module:Abilities/card`, `Module:ItemData`, `Module:LevelTables`, `Module:SoulUnlock`, `Module:HeroDataArrays`… These only **read** the Data JSON to render tables. They hold no extra logic we need, so we read the JSON directly. |
| Infobox templates | Not needed. The infoboxes are rendered *from* the same Data JSON. |
| `Special:Export` | Not needed. `action=raw` is simpler and cheaper. |

### Data pages we will ingest

Revision IDs and bot build numbers as of 2026-11-26:

| Page | Size | Contents | Last bot edit |
|---|---|---|---|
| `Data:HeroData.json` | 174 KB | 68 hero entries: base stats, `Weapon{}`, `LevelScaling{}` (per-boon gains), `SpiritScaling{}`, `BoundAbilities` (slot 1–4 → ability key), crit modifiers, flags (`IsDisabled`, `InDevelopment`) | rev 218833, Deadbot v1.18.8-**6851** |
| `Data:AbilityData.json` | 510 KB | 393 abilities. Each property is either a number or `{Value, Scale:{Value, Type}}`. `Upgrades[3]` holds T1/T2/T3 deltas. `BehaviourBits` | rev 218832, build **6851** |
| `Data:AbilityCards.json` | 619 KB | Per-hero tooltip layout. Each displayed prop has a **semantic `Type`** (`tech_damage`, `bullet_damage`, `melee_damage`, `duration`, `bullet_armor_down`…) and a human label. **This is the hook for classifying damage.** | rev 218831, build **6851** |
| `Data:ItemData.json` | 236 KB | 280 items (168 normal shop items). `Cost`, `Tier`, `Slot` (Weapon/Tech/Armor = Weapon/Spirit/Vitality), `Activation`, `Components`, stats, `PropertyUpgrades` (Street Brawl "Enhanced"), `CorruptedUpgrades` (Broker, removed) | rev 245003, build **6866** |
| `Data:ItemCards.json` | 464 KB | Item tooltip layout, same shape as AbilityCards | rev 230367, build **6861** |
| `Data:ItemInvestmentData.json` | 2.7 KB | Investment bonus thresholds per category (Weapon / Vitality / Spirit) | rev 103902, build 6640 |
| `Data:SoulUnlockData.json` | 2.8 KB | 36 levels (0–35): soul thresholds, boon flag, ability unlocks and points | rev 87294, build 6601 |
| `Data:LatestUpdate.json` | 77 B | `{month, day, year}` of the latest game update | rev 244949 |
| `Data:Lang en.json` | (not pulled yet) | Localisation strings: `DescKey` → English descriptions | – |
| `Data:GenericData.json`, `Data:MiscData.json`, `Data:Convars.json` | – | Mostly cosmetic or map data. Not needed for v1, except perhaps a few convars. | – |

**Note:** the pages are on **different game builds** (HeroData and AbilityData on 6851, ItemData on 6866). Right after a patch, the bot may have updated some pages and not others. The pipeline will record each page's `revid` and Deadbot build, and **warn when builds differ**. We need to decide whether that warning is just a warning or blocks the run (see open questions).

`Data:HeroData.json/6757` and similar subpages are snapshots from older builds. We ignore them, though they could support "compare across patches" later.

### Data shape examples (real)

```jsonc
// HeroData.hero_haze.Weapon (distances already in metres; game units / 39.37)
{ "BulletDamage": 5.26, "RoundsPerSecond": 9.5238, "ClipSize": 25, "ReloadTime": 2.35,
  "FalloffStartRange": 19.99, "FalloffEndRange": 46, "FalloffStartScale": 1, "FalloffEndScale": 0.1,
  "FalloffBias": 0.5, "BulletsPerShot": 1, "CanCrit": true, "DPS": 50.095, "SustainedDPS": 26.432 }
// HeroData.hero_haze.LevelScaling  (gain per boon)
{ "BulletDamage": 0.143, "MaxHealth": 33, "TechPower": 0.5, "LightMeleeDamage": 1.58, "HeavyMeleeDamage": 3.6656 }

// AbilityData.ability_sleep_dagger
"Damage": { "Value": 65, "Scale": { "Value": 2.2, "Type": "spirit" } },
"Upgrades": [ { "BulletResistReduction": -10, "BulletResistReductionDuration": 6 }, { "SleepDuration": 1 }, { "AbilityCooldown": -17 } ]

// ItemData.upgrade_chain_lightning (Tesla Bullets)
"DamagePerChain": { "Value": 33, "Scale": { "Value": 0.19, "Type": "spirit" } }, "ProcChance": 15, "ChainCount": 4
```

**Built-in test oracle:** `Weapon.DPS` and `Weapon.SustainedDPS` are precomputed in the data. For Haze, 5.26 × 9.5238 = 50.095 ✔. Then 25 × 5.26 / (25/9.5238 + 2.35) = 26.432 ✔. The engine's no-item weapon DPS must reproduce these for every hero. That gives us 40+ free regression cases.

Scale `Type` values found in AbilityData: `spirit` (331), `duration`, `cooldown`, `range`, `radius`, `max_charges`, `charge_cooldown`, `power_increase` (boon scaling, 30), `healing`, `melee`, `weapon_damage_increase` (10), `weapon_damage` (4), `heavy_melee`, `weapon_power`, `damage`, `parry_cd`. Upgrade entries are usually additive numbers. 93 of them are `{Value, Scale}` objects, some with `"Multiply": true` (for example Baba's Hexing Brew T3 ×1.3333).

---

## 2. Robots, licence, politeness

- **robots.txt:** `User-agent: *` → `Allow: /`, with the Cloudflare content signal `search=yes, ai-train=no, use=reference`. Named AI *training* crawlers are blocked (GPTBot, ClaudeBot, CCBot…). Our ingest is a normal Node script that fetches structured game data for a fan tool. It is not AI training, so it fits the signals. It must not send an AI-crawler User-Agent.
- **Licence:** `rightsinfo` = **Creative Commons Attribution-NonCommercial-ShareAlike 4.0** (`https://creativecommons.org/licenses/by-nc-sa/4.0/`). What that means for us:
  - **Attribution:** the site footer credits "The Deadlock Wiki" with a link, the licence name and link, and "data modified/normalised". The README does the same.
  - **NonCommercial:** no ads, sponsorships, paid features or donation-gated content.
  - **ShareAlike:** the committed JSON in `data/` is licensed CC BY-NC-SA 4.0 via `data/LICENSE`. The code itself can use a separate licence (for example MIT).
  - Also: "unofficial, not affiliated with Valve" notice.
- **Images (user approved wiki images):**
  - Files are served from `cdn.deadlock.wiki`. The naming pattern was verified with `prop=imageinfo`:

    | Image | File name | Size |
    |---|---|---|
    | Hero card | `<Hero Name> card.png` (e.g. `Mo_%26_Krill_card.png`, `Baba_card.png`, `Violet_card.png`) | 280×380 |
    | Hero icon | `<Hero Name>.png` | 128×128 |
    | Ability icon | `<Ability Name>.png` (e.g. `Sleep_Dagger.png`) | 137×137 |
    | Item icon | `<Item Name>.png` (e.g. `Tesla_Bullets.png`) | 200×200 |
    | Category icons | `Weapon_Icon.png`, `Spirit_Icon.png`, `Vitality_Icon.png` | – |

  - Ingest resolves every expected file through `prop=imageinfo`, 50 titles per request (about 8 requests for ~400 images). It downloads them **once** into `apps/web/public/img/` (cached, re-fetched only when the file's `sha1` changes), so the deployed site doesn't hotlink the wiki's CDN.
  - A missing file falls back to a text label and is reported to data-qa.
  - The footer credits images to the wiki and to Valve (the images are game assets; `File:` pages carry no separate licence).
- **Politeness:** at most 1 request per 1.2 s (discovery used this), with a descriptive User-Agent (`DeadlockBuildMaker/<ver> (non-commercial fan build calculator)`, no personal contact details unless you want them added). Raw responses are cached to `packages/ingest/.cache/` and keyed by `revid`. On re-runs, one cheap `prop=revisions` query covering every page decides whether any page needs to be downloaded again. A full fresh ingest is about 12 requests.
- **Cloudflare:** 1 of about 40 requests got a 403 JS challenge (on a large `list=allpages` query). The fetcher will:
  - treat any non-JSON or `text/html` response to a JSON request as a **hard failure** with a clear message;
  - retry at most twice with backoff (5 s, 30 s), then abort;
  - never try to solve or bypass the challenge.

---

## 3. Community API cross-check (deadlock-api)

- `assets.deadlock-api.com` **no longer resolves**. The assets now live at `https://api.deadlock-api.com/v1/assets/*` (`/heroes`, `/items`, `/generic-data`…; OpenAPI spec at `/openapi.json`).
- It's large: heroes 1.2 MB, items 6.5 MB. It uses raw game units (for example falloff `787` units vs the wiki's `19.99` m, and `cycle_time` 0.105 s vs `RoundsPerSecond`).
- **Spot check, Haze:** bullet damage 5.26 ✔, per-boon bullet damage 0.143 ✔, spirit power per boon 0.5 ✔, falloff 787/1811 units = 19.99/46.0 m ✔. **Tesla Bullets:** 33 base, 0.19 spirit ✔.
- **Full cross-check results are in §0:** zero real mismatches. The cross-check runs **by default** in `pnpm ingest` (skip with `--no-crosscheck`, for example when offline). It compares heroes, weapons, items and abilities after converting units (`× 0.0254` for game units to metres; weapons joined via the API hero's `items.weapon_primary`), then writes `data/crosscheck-report.json`.
  - The wiki is the source of truth. Disagreements are never auto-resolved.
  - A mismatch on a damage-relevant field **fails** the ingest, because it likely means the wiki hasn't caught up with a patch yet. Any other mismatch is logged.

---

## 4. Damage mechanics (with sources)

Every formula below comes from a wiki page. Page revision IDs get pinned in `docs/mechanics.md` during step 2.

### 4.1 Spirit power scaling ([Spirit Power](https://deadlock.wiki/Spirit_Power), [Scaling](https://deadlock.wiki/Scaling))
- `value = base + SpiritPower × coefficient`. This is linear and applies to any property whose `Scale.Type == "spirit"`, including durations and ranges, not only damage.
- **Total spirit power** = hero base (`LevelScaling.TechPower × boons`) + flat item SP + Spirit investment bonus. That total is then multiplied by % SP sources (Boundless Spirit). Multiple % sources **stack multiplicatively** with each other.
- The wiki notes that in-game coefficients are *displayed* rounded to 0.1, but the data has full precision.

### 4.2 Weapon damage ([Weapon Damage](https://deadlock.wiki/Weapon_Damage), [Damage Amplification](https://deadlock.wiki/Damage_Amplification))
- Base bullet damage = `Weapon.BulletDamage + boons × LevelScaling.BulletDamage`. *(The per-boon tables are generated by `Module:LevelTables`. Step 2 verifies the formula is linear against that module.)*
- Full formula, from the Damage Amplification page, which extends the simpler one on the Weapon Damage page:
  `bullet = [ (BaseBullet × WeaponMult) × (1 + ΣAdditiveAmps) + FlatBonus ] × ΠMultAmps × ΠInstanceAmps × Falloff × ResistFactor × CritMult`
- `WeaponMult = 1 + weapon damage %`. The % comes from items (`BaseAttackDamagePercent`) plus the Weapon investment bonus. **How multiple % sources combine (adding vs multiplying) isn't stated. ASSUMPTION: they add.**
- **Flat weapon damage** is *not* multiplied by weapon %. It *is* affected by falloff, resists and crits. Additive amps don't apply to it.
- **Pellets:** shotguns and similar calculate damage per pellet (`BulletsPerShot`). Exceptions: Drifter, Grey Talon (Rain of Arrows) and Split Shot deal the same damage however many pellets hit.
- **Melee** counts as weapon damage and scales with weapon damage % **at 50%**. Bullet resist applies to it, and so does melee resist.
- Abilities that "scale with weapon damage" use *bonus* weapon damage only (Kinetic Carbine is the exception).

### 4.3 Falloff ([Falloff Range](https://deadlock.wiki/Falloff_Range))
- Linear from 100% at `FalloffStartRange` down to `FalloffEndScale` (10%) at `FalloffEndRange`, and flat beyond that.
- Exceptions: Apollo and Graves have no falloff and do zero damage past max range. Bebop and Drifter do zero damage past max range.
- Build-up per shot is also reduced by falloff. Explosive alt-fire does 50% at the edge of the explosion radius, multiplied by falloff.
- **ASSUMPTION:** the data includes `FalloffBias: 0.5`, and the wiki says "linear". We use linear and ignore the bias. In the UI, distance is an input (default: inside falloff start, so falloff = 1).

### 4.4 Headshots and crits ([Weapon Damage § Crit Multiplier](https://deadlock.wiki/Weapon_Damage#Crit_Multiplier))
- `CritMult = 1 + 0.65 × (1 + CritBonusScale) × (1 + CritResist)`. Hero fields: `CritDamageBonusPercent` (attacker, for example Violet −20) and `CritDamageReceivedPercent` (target).
- Heroes that can't crit: `Weapon.CanCrit == false` (Danny, Graves, Paige, plus some alt-fires).
- A few abilities have their own crit % that replaces the 0.65 (Kinetic Carbine, Ira Domini, Assassinate).
- Headshot items (Headshot Booster, Headhunter) add **flat** weapon damage on a headshot, on a cooldown.

### 4.5 Resist and shred ([Damage Resistance](https://deadlock.wiki/Damage_Resistance))
- `TotalResist = 1 − Π(1 − Rᵢ)` and `TotalShred = 1 − Π(1 − rᵢ)`, so `FinalResist = TotalResist − TotalShred`. The result **can go negative**, which amplifies damage.
- Bullet resist covers all weapon damage, including melee and weapon-damage abilities. Spirit resist covers spirit damage. Melee resist covers melee only. Pure damage resist (Rat King) covers everything.
- Hero starting resists can scale with boons or spirit power (`SpiritScaling.TechResist` on Baba, Dynamo's boon bullet resist). Those add together **before** the multiplicative stacking.

### 4.6 Damage amplification ([Damage Amplification](https://deadlock.wiki/Damage_Amplification))
- **Additive amps** (Air Drop, Killing Blow, Rebuttal, plus most damage *reductions* such as Inhibitor) sum into one pool `(1 + Σ)`.
- **Multiplicative amps** (Napalm, parry +25%, Hook) multiply one by one.
- **Instance amps** (Malice, Pulse Grenade, Bloodscent) multiply, and create a separate damage instance.
- **Exceptions:**
  - Spirit-specific reduction (Silencer, Afterburn T2) adds with itself, then multiplies against everything else.
  - Billy's Blasted is a post-mitigation true-damage amp.
  - Celeste's Radiant Daggers behaves as a multiplicative amp with additive-amp bugs.
  - Additive amps skip flat values and bonus-weapon-scaling abilities.
- The page notes a *planned* change (May 22 2026 patch notes) to make reductions stack with diminishing returns, but live testing shows they still add. **We follow the tested behaviour and cite it.**
- For v1, **amps are toggles** on the target ("target is Napalmed", "parried"). They are not computed automatically from the build.

### 4.7 Boons and levels ([Boon](https://deadlock.wiki/Boon), `Data:SoulUnlockData.json`)
- There are 36 levels (0–35) and **35 boons**, with soul thresholds from 0 to 48,600. Unlocks come at levels 0, 2, 4 and 7. Every other level gives 1 ability point.
- An ability's tiers cost **1, 2 and 5** ability points.
- Each boon adds `LevelScaling.*` to bullet damage, max health, melee and spirit power. Some heroes gain other stats too (resists).
- UI input: **souls** or **boon level**. Souls drive both the boon level and the ability points available, which lets the UI warn about upgrade combos that aren't possible yet.

### 4.8 Item investment bonuses ([Items § Investment](https://deadlock.wiki/Items), `Data:ItemInvestmentData.json`)
- Stepped bonuses by total souls spent per category, up to 28,800. For example, Weapon spend of 800 gives +9%, and 4,800 gives +46% (the "4.8k spike").
- The numbers in the data are unit-less `Bonus` values. Working assumption: **Weapon gives weapon damage %, Spirit gives flat spirit power, Vitality gives % health.** We confirm the units against the `Module:ItemInvestmentTable` rendering in step 2.
- **Components:** buying an upgrade consumes its component and refunds its cost. For investment purposes, the open question is whether the consumed component's cost still counts. **We'll check this in step 2**, and if the wiki doesn't say, it becomes an assumption.

### 4.9 DoT, ticks, build-up, stacks ([Build-Up](https://deadlock.wiki/Build-Up), [Stack](https://deadlock.wiki/Stack), [Status Effects](https://deadlock.wiki/Status_Effects))
- DoT abilities give `DPS` with a duration (`AbilityDuration`, `BurnDuration`, `DotDuration`…) and a `TickRate` or `TickInterval`. Total = DPS × duration, delivered as `duration / tick` ticks of `DPS × tick`. **ASSUMPTION:** the number of ticks rounds down, and there is no tick at t=0. We'll flag this unless a page says otherwise.
- Build-up is a meter: each hit adds a %, reduced by falloff. It decays after 2 s at 20%/s, and triggers at 100%. For v1 we show "shots to trigger" and damage once triggered, not a time simulation.
- **Wiki disagreement found:** the Spirit Power page says Toxic Bullets deals damage "based on current health", but the item's own description says "Max Health". We'll log it, follow the item data, and flag it as approximate.

### 4.10 Conditional item effects
Proc and conditional items store their numbers in ItemData (`ProcChance`, `ProcCooldown`, `HeadShotBonusDamage`, `MinimumDamage`, `EnemyLifeThreshold`…). Their *trigger logic*, though, is only described in prose with `{g:citadel_inline_attribute:'X'}` placeholders. Each one needs a curated profile: Tesla Bullets, Toxic Bullets, Mystic Shot, Mystic Burst, Headshot Booster/Headhunter, Spirit Strike, Opening Rounds, Intensifying Magazine, Berserker, Escalating Exposure, Spirit Rend, Lucky Shot, Torment Pulse, Alchemical Fire, and so on. The UI shows these as toggles ("assume proc", "target above 50% HP", "N stacks").

---

## 5. What this means for the architecture

The proposed layout holds up. Here is what I'd change or add:

1. **Add `packages/schema`.** It holds the zod schemas and the inferred TS types for the *normalised* data, plus the engine I/O types. `ingest`, `engine` and `web` all import it. This keeps `engine` free of I/O while sharing types, and stops `engine` from depending on `ingest`.
2. **Ingest becomes simpler.** It fetches about 12 JSON pages, then validates the raw shapes with zod: `.strict()` on the fields we use, `.passthrough()` elsewhere. Then it normalises:
   - item `Slot` Tech/Armor becomes Spirit/Vitality;
   - percentages get explicit units;
   - every value becomes `{base, scale: [{type, coef}]}`;
   - non-playable heroes and Street Brawl items are filtered out.

   It writes `data/<build>/…json` and `data/latest.json`. **No HTML parsing.** The wiki mechanics pages are fetched only to record their `revid` for citations, and to detect when a cited page changed so a human can re-check it.
3. **Add a curation layer.** `packages/ingest/curation/abilities/*.ts` and `items/*.ts` hold hand-written damage profiles. Each one references raw data keys (for example `{ kind: "dot", dps: "DPS", duration: "BurnDuration", tick: "TickRate", damageType: "spirit" }`). Ingest **fails loudly** when a curated key disappears after a patch. That's the "page structure changed" alarm.
   - Abilities with no curated profile are **auto-classified** from AbilityCards prop `Type`s when they match standard keys (`Damage`, `DPS`+duration, `ImpactDamage`, `ExplosionDamage`…). They are marked approximate.
   - Anything else shows its scaled stat values with an "approximate / not modelled" badge.
4. **Patch stamp.** Each output file carries `{ gameUpdate: "2026-11-24", wikiRevids: {...}, deadbotBuilds: {...}, pulledAt }`, shown in the site footer.
5. **Tooling.** Node 25 no longer bundles corepack, and **pnpm isn't installed**, so step 2 needs `npm i -g pnpm` (needs your OK). The folder isn't a git repo yet. I'll propose `git init` at step 2.

---

## 6. Scope reality check

| Thing | Count | Effort |
|---|---|---|
| Released heroes (have a date in `Data:HeroReleases.json`, including Baba and Violet) | 44 | Data is uniform. Easy |
| Their abilities | 176 | About 140 show a damage stat; about 62 use only standard keys. **~80 need hand-curated profiles** |
| Standard shop items (named, not Street Brawl, T1–T4) | **156** (corrected 2026-11-27; discovery first said 161) | Stat-only items are easy. **~40 proc/conditional items need curation** |
| Weapon DPS for every hero | 44 | Easy, with a built-in oracle (`DPS`, `SustainedDPS`) |

**Proposal for v1:**
- **Fully modelled:** weapon DPS (burst and sustained) for all heroes, all stat items, and auto-classified abilities, plus every ability and proc item needed for the 3 test heroes.
- **Everything else:** shown with the "approximate" badge, then curated over time.
- **Test heroes:** **Haze** (gun), **Sinclair** or **Seven** (spirit), **Infernus** (hybrid: Afterburn build-up DoT, Napalm amp, Flame Dash DoT).

---

## 7. Open questions for you

1. ~~Hero roster~~: **answered**. Released heroes per `Data:HeroReleases.json`, which includes Baba and Violet.
2. ~~Enhanced and Corrupted items~~: **answered**. Excluded, along with everything else Street Brawl. These fields are **not** carried into the normalised JSON.
3. ~~Images~~: **answered**. Wiki images, downloaded at ingest time.
4. **Mixed bot builds** across data pages after a patch: warn and continue, or block the ingest?
5. **Test heroes:** are Haze, Seven and Infernus okay?
6. **Code licence** for the repo (data will be CC BY-NC-SA regardless): MIT?
7. OK to install **pnpm** globally (`npm i -g pnpm`) and run `git init` in step 2?

---

## Appendix: discovery method

All requests used curl with UA `DeadlockBuildMaker-discovery/0.1 (personal non-commercial fan tool; 1 req/s)`, a 1.2 s delay between requests, and caching to a scratch directory. There were about 45 requests to deadlock.wiki and 4 to deadlock-api.com.

Mechanics pages read: Spirit Power, Weapon Damage, Damage Resistance, Damage Amplification, Boon, Scaling, Build-Up, Falloff Range, Items, The Broker. Lua modules skimmed: `Module:Abilities`, `Module:Abilities/card`.
