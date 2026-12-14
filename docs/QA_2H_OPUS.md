# 행성철거공사 — 2-Hour Expansion QA & Balance/Systems Audit (Opus)

**Date:** 2026-12-14 · **Scope:** read-only audit of the 2-hour content expansion. It covers 10 tiers, 53 materials, 41 bodies, 16 tools, 14 alien traits, 10 contract modifiers, 18 policies, 28 medals, 6 spin-off perks, bio-fusion, and the Lv12 and Lv20 endings.
**Method:**
- Ran the full verification suite.
- Read the simulation, save, render and UI source. Two read-only sub-reviews covered render/ and ui/, and I re-checked their key claims and line numbers against the source.
- Visually inspected all 16 screenshots: `v6_00`–`v6_13`, `field.png` and `expansion_sheet.png`.
- No game source files were modified.

---

## 1. Scores

| Area | Score | One-line verdict |
|---|---:|---|
| Simulation / Balance | **7.5 / 10** | All verifiers green, every route reaches Lv20 in ≈112 min. But the sim leaves out modifiers, medals and policies, so the real run will be noticeably faster. A few tools fade to nothing late in the game. |
| Systems / Saves | **8.0 / 10** | Robust save parsing and migration, and claim/prestige/fusion are all guarded. The remaining issues are bookkeeping: lost promotion notices, lifetime-stat share inflation, and debug credits counted as "earned". |
| 3D Visuals | **7.0 / 10** | All 25 GLBs present and wired, and entity scale follows tier. The slicer preview is a 40-unit translucent square (`field.png`), the bypass road is deliberately tilted, and the Dyson disc is oversized late. |
| UI / UX | **6.0 / 10** | Emoji 13/14 glyphs show as tofu on Windows 10, receipt modifier rows are crushed, the terminal drawer is cramped at 720p (hiding fusion and telemetry), and medals are hard to discover. |
| **Overall** | **7.1 / 10** | **No P0 blockers.** Fix the five P1 items before calling the expansion polished. |

---

## 2. Verified checks

| Check | Result |
|---|---|
| `npx tsc --noEmit` | ✅ exit 0, no diagnostics |
| `node scripts/verify-balance.ts` | ✅ exit 0. Integrity check passes (10 tiers, 53 materials, 41 bodies, 16 tools, 20 licences, 76 upgrades, 58 events). Standard route **112:05**, alt route **110:52**, both Lv20. |
| `node scripts/verify-balance.ts --skill=0.75` | ✅ exit 0. Standard **154:24.5**, alt **152:59.5**, both Lv20. No soft-locks and no forced unfrozen breaks. |
| `node scripts/verify-generation.ts 42 0 1 2` | ✅ `PASS 41 templates × 4 seeds`. Worst voxel deviation is −3.29% (`pulsar_system`, seed 2), well inside ±15%. |
| `node scripts/verify-gameplay.ts` | ✅ 45/45 PASS. This includes medal claim and buff, fusion, internship, spin-off retention, v1 migration, the Lv20 ending, the slicer, shredder, thumper and hive, and modifiers. |
| Simulation isolation scan (`\bthree\b\|\bdocument\b\|\bwindow\b` over core/world/entities/tools/actions) | ✅ 0 hits |
| Policy wiring | ✅ All 17 `PolicyStats` fields are read outside `policies.ts`, e.g. `Site.ts:155`, `Robot.ts:29`, `Thermal.ts:118`, `EntitySystem.ts:329`. |
| GLB coverage | ✅ All 25 GLBs in `src/assets/models` map 1:1 to the `AssetLoader.ts:11-88` keys, with a procedural fallback on load failure (`AssetLoader.ts:121-138`). |
| Hotkeys | ✅ `e.code` based (`UIRoot.ts:255-302`), so they work with the Korean IME active. |
| Deep-tier thermal | ✅ Worst case: `superheated_core` on T10 gives ambient 404 K and reheat 0.008×1.8. That is ≈5.8 K/s against 460 K/s per entropy inverter, so the µK freeze targets are reachable. |

### 2.1 Two-hour pacing analysis

**Simulated timeline (skill 1.0, standard route).**

| Tier | T1 | T2 | T3 | T4 | T5 | T6 | T7 | T8 | T9 | T10 |
|---|---|---|---|---|---|---|---|---|---|---|
| Tier time | 7:51 | 10:00 | 11:40 | 11:23 | 11:02 | 11:46 | 12:03 | 10:46 | 12:27 | 13:04 |

- The first ending (Lv12) lands at about **57 min** (contract 27), and Lv20 at contract 47, about **104 min**.
- Tiers are evenly spaced, and no tier exceeds 13:05.
- Credits/min rises about 6.3×10⁵-fold from T1 to T10, so the idle "number go up" feel holds.

**Why the real run will be faster than 112 min.** This is finding **P1-4**. The sim (`scripts/verify-balance.ts`, DPS model from line 341) leaves out four XP and DPS sources:

- **Contract modifiers.** Every board offer carries 1 modifier at T1–3, 2 at T4–6 and 3 at T7+ (`modifiers.ts:172-177`). The expected XP multiplier is about ×1.05–1.09 per modifier, which is about **+20% at T4–6 and +31% at T7–10**. The expected reward multiplier is about +12% per modifier.
- **Medals.** The 28 medals grant **26,970 XP in total, 35% of the 77,600 XP curve**. About 10–14k of that is plausibly reachable in a first 2-hour run (estimate). They also add permanent damage, credit and XP buffs (+2% to +10% each).
- **Policies.** For example +10% damage and crit chance from 인체공학 곡괭이 (2급, 250 Cr).
- **Spin-off perks.** These apply only on a second run.

**Estimate:** a skilled first run reaches Lv20 in roughly **85–95 min**, and a 0.75-skill player in roughly **115–130 min**. The two-hour target is still met for average players, but the published 112:05 is an upper bound, not a prediction.

**Early-game wall (P2-1).**
- On the alt route, `pyrite_asteroid` (42,558 HP, licence 2, `celestialBodies.ts:1869-1882`) can be the third contract.
- At skill 1.0 it takes 3:33 against a 1:44 target. At skill 0.75 it takes **9:34**, 4% of the whole run on one T1 rock.
- `crystal_planet` takes 4:25 at 0.75 skill.

**Tool relevance** (`--breakdown`, contract-end DPS share):

| Tool | Early role | Late role |
|---|---|---|
| Drill | Main tool T1–T2 | Flat at about 2–3k DPS from T3 on. 22 of its 30 upgrade levels go unbought (drill_power 8/30). |
| Seismic thumper (진동기) | Peaks at about 4% of DPS at T3 | **<0.001%** by T9 (24.8만 of 500억). It effectively becomes a dead tool. |
| Nanite swarm | — | 0.3–2% of DPS throughout |
| Orbital laser | — | "주력" (main tool) T3–T9 (35 contracts) |
| Singularity crusher + hyperspace bypass | — | Actually carry T5+: about 30–40% each at T9 |
| Dimensional slicer | — | About 15–20% of DPS at T9–T10 |
| Reality shredder | — | Only marginally above crusher and bypass at T10 (351억 vs 306억) |

---

## 3. Findings

### P0 — Blockers

**None found.** No soft-locks, no progression dead ends, no save corruption paths, and no unguarded spend paths. Every spend goes through `Game.spend()` (`Game.ts:348`), plus the per-feature checks in `buyPolicy`, `fuseAliens`, `buyResource`, `rerollContractBoard` and `buyPrestigePerk`.

### P1 — High impact

#### P1-1 · Emoji 13/14 glyphs render as tofu (□) on Windows 10 Chrome/Edge

- **Evidence.**
  - `v6_09_guide_medals.png` shows blank boxes before 첫 출근, 자갈 계수원 and 소액 현금 출납 담당.
  - `v6_01_board_modifiers.png` shows "▯ 저예산 현장".
  - `v6_11_receipt_stamps.png` shows the 저예산 현장 row.
  - `field.png` shows HUD chips "▯ 저예산 현장" and "▯ 노조 입회 감사".
- **Cause.**
  - `--font-ui: 'Pretendard', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif` (`src/ui/styles.css:12`) has no `@font-face`, so Pretendard is never loaded, and no emoji font is named.
  - Windows 10 Segoe UI Emoji stops at Emoji 12, and Chromium does not bundle an emoji font. The audit machine is Windows 10 (19045).
- **Glyphs that reach the screen:**

| File:line | Glyph | Where it appears |
|---|---|---|
| `src/data/achievements.ts:61` | 🪖 U+1FA96 | `first_day` |
| `src/data/achievements.ts:72` | 🪨 U+1FAA8 | `gravel_counter` |
| `src/data/achievements.ts:83` | 🪙 U+1FA99 | `petty_cash` |
| `src/data/modifiers.ts:117` | 🪧 U+1FAA7 | `union_audit` |
| `src/data/modifiers.ts:137` | 🪙 | `low_budget` |
| `src/data/aliens.ts:392` | 🪨 | lithovore |
| `src/data/aliens.ts:432` | 🫧 U+1FAE7 | breeder |
| `src/data/aliens.ts:675` | 🫠 U+1FAE0 | quantum slime |
| `src/data/policies.ts:248` | 🪞 U+1FA9E | `orbital_mirror_tax` |

- **Latent (not rendered today):** `materials.ts:1090` 🪨, `flavorText.ts:1920` 🪖, `policies.ts:95` 🪪, `upgrades.ts:347` 🫙.
- **Repro:** Windows 10 + Chrome → 은하 도감 → 공로 훈장. Or accept any contract with 저예산 현장 or 노조 입회 감사.
- **Fix:**
  - Replace the glyphs with Emoji ≤12 equivalents: 🪖→⛑️, 🪨→⛰️, 🪙→💰, 🪧→📢, 🫧→🧼, 🫠→😵, 🪞→🔭, 🪪→📇, 🫙→🧪.
  - Also append `'Segoe UI Emoji','Segoe UI Symbol','Apple Color Emoji','Noto Color Emoji'` to `--font-ui`.
  - Add a lint step in `verify-balance.ts` that rejects code points ≥ U+1FA70.

#### P1-2 · Receipt modifier rows crush their labels to a 1-character column

- **Evidence:** in `v6_11_receipt_stamps.png` the labels wrap one syllable per line ("저/예/산/현장", "급행/발주"), next to a right-aligned bold paragraph. There is also a page-level scrollbar, and the stamps and confirm button are cut off below the fold.
- **Cause:**
  - `src/ui/Receipt.ts:39-42` renders each modifier as `metric(glyph + ' ' + nameKo, descKo)`. That is a label/value row (`src/ui/dom.ts:50-54`) holding a ~110-character sentence as the "value".
  - `.metric` is `display:flex; justify-content:space-between` (`styles.css:158-175`), and neither child has `flex-shrink:0` or a min-width.
  - `body { overflow-wrap:anywhere }` (`styles.css:38`) shrinks each child's min-content width to one character, so flex squeezes the short label down to about 25px.
  - `.metric strong { text-align:right }` (`styles.css:683`) right-aligns the description.
  - With up to 3 modifiers (`MAX_MODIFIERS_PER_CONTRACT`, `modifiers.ts:169`) the sheet grows taller than about 900px. `.receipt` (`styles.css:991`) has no max-height, so `.modal-back` (`styles.css:718-731`) scrolls the whole page.
- **Scope:** every contract except the intro gets at least one modifier, so this hits **every receipt from contract 2 onward**.
- **Fix:**
  - Render modifiers in a dedicated block above the net total: `<section class="receipt-mods">` with a `<b>` line for glyph and name and a `<small>` line for the description, set to `display:block`.
  - Or add `.metric > span { flex:none; max-width:45% }` and `.receipt .metric strong { font-weight:400; font-size:12px; text-align:left }`.
  - Give `.receipt` `max-height: calc(100dvh - 48px); overflow:auto` and a sticky confirm button.

#### P1-3 · The slicer preview is a giant translucent square slab (the "tilted square plane" in `field.png`)

- **Evidence:**
  - In `field.png` (T10 `bureaucratic_archive_universe`, slicer chip C active) a pale square much larger than the body sits behind and around the cube, tilted.
  - The Dyson cooler shows `0/1` in that shot, which rules out the Dyson disc as the source.
- **Cause:**
  - `src/render/Effects.ts:111`: `previewPlane = new THREE.Mesh(new THREE.BoxGeometry(1,1,1), beamMaterial(0xc5a3ff, 0.13))`.
  - `Effects.ts:506-510`: the preview is shown on every hover while `dimensional_slicer` is selected.
  - `placeSlice` (`Effects.ts:961-968`): scaled `(grid.size*1.2, grid.size*1.2, thickness)`, which is about **39.6 units** on a 33-grid. Its normal is the camera→hit ray (matching the sim's `ray()` in `tools/actions/context.ts:27-29` and `dimensional_slicer.ts:8`), so it tilts whenever the cursor is off-centre.
  - It is a plain square with no radial alpha mask, so its corners stick out past the round silhouette.
  - The cut flash `cutPlane` (`Effects.ts:112`, `1092-1094`) shows the same square at about 0.42 opacity.
- **Repro:** licence ≥15 → press **C** → hover near the limb of any T7+ body.
- **Fix:**
  - Draw the real cross-section: a `CircleGeometry`/thin cylinder of radius `sqrt(max(0, R² − d²)) + 0.5`, where `d = |p·n|` and `R = site.radius`, plus a torus outline.
  - Or highlight the voxels that would be cut, as instanced ghost cubes.
  - Quick patch: swap the box for a circle with a `radialTexture` alpha map (`Diorama.ts:8`, as already used by the corona and the contact shadows).

#### P1-4 · Balance sim omits modifiers, medals and policies, so the "2-hour" figure is optimistic

- **Where:** `scripts/verify-balance.ts` (DPS model from line 341). Modifiers, policies and medals appear only in the integrity checks (lines 290-303). `EXPANSION_SPEC.md` §"50계약 검증 결과" also says that aliens, local cooling and popup bonuses are left out.
- **Impact:** see §2.1. The XP sources the sim ignores add up to about +20–31% per contract at T4+, plus up to 26,970 medal XP. The real first run is likely to land around 85–95 min, not 112.
- **Repro:** compare the sim's T7 contract XP (2,250) with the in-game receipts on T7 boards. Each T7 offer has 3 modifiers, with an expected ×1.31 XP.
- **Fix:**
  - Have the sim roll modifiers with `rollContractModifiers(tier, rng)` and apply `combineModifierEffects`.
  - Claim medals greedily as `isAchievementReached` turns true.
  - Buy affordable policies with a simple heuristic.
  - Then recalibrate `LICENSE_LEVELS.xpRequired` (`upgrades.ts:405-552`) for T5+, or trim the medal XP for `periodic_table_owner` (3,000), `ten_million_voxels` (5,000) and `trillion_ledger` (8,000).

#### P1-5 · Medals are hard to discover in real play

- **Cause:**
  - `achievement:unlocked` (`Game.ts:384`) has **no toast or sound listener**. Its only consumer is the UiStore refresh (`UiStore.ts:231`).
  - The HUD badge (`Hud.ts:60-89`) sits on 은하 도감, which opens `'compendium'` (`UIRoot.ts:57`) on the **materials** tab (`Guide.ts:138` → `show(0)`). ContractBoard's 은하 도감 button does the same (`ContractBoard.ts:222`).
  - The tab label "공로 훈장 0/28" (`Guide.ts:70`) counts **claimed** medals, so "0/28" next to 6 claimable medals reads as "nothing earned" (`v6_09`).
  - Locked and claimable cards both say '수령'; locked ones are only greyed out (`Guide.ts:91-92`).
- **Impact:** about a third of the XP curve and all the medal buffs sit behind a UI that never tells the player they exist.
- **Fix:**
  - Toast on `achievement:unlocked`.
  - Open the `'medals'` tab when `unclaimedAchievementsCount > 0`.
  - Label the tab "공로 훈장 · 수령 대기 N · 수령 M/28".
  - Use '진행 중' for locked cards.

### P2 — Polish

#### Simulation / Balance

- **P2-1 Pyrite and crystal early walls.**
  - `pyrite_asteroid` (licence 2, 42,558 HP, 20× an asteroid_c) can appear as the 2nd or 3rd contract. It takes 9:34 at skill 0.75 (alt route, row 3). `crystal_planet` takes 4:25.
  - Fix: raise pyrite's `unlockLicenseLevel` to 3, or cut its HP by about 40%.
- **P2-2 Dead tools late in the game.**
  - The seismic thumper falls below 0.001% of DPS from T6 on. The drill flatlines after T2, and 22 of its 30 upgrade levels are never bought.
  - Fix: give the thumper's pulse power a tier-scaling factor (as the nanite swarm does with `creditSharePct`), or make the thumper a stun/utility tool with a T7+ "aftershock" armour-shred.
  - Fix: cap `drill_power` at about 10 levels.
- **P2-3 Late-game boards fill with low-tier offers.**
  - `refreshBoard` (`Game.ts:219-227`) forces one max-tier card and fills the rest from **all** unlocked bodies. At Lv20 that is 41 templates.
  - So 2 of 3 cards are usually T1–T8 rocks worth nothing. `v6_01` at Lv12 shows T6/T2/T5.
  - Fix: weight the pool toward `maxTier` and `maxTier−1`, for example 60/30/10.
- **P2-4 Spin-off shares double-count lifetime stats.**
  - `calculateSpinOffShares` (`src/data/prestige.ts:155-166`) uses `s.stats` (contracts, voxels, credits). `Game.spinOff` (`Game.ts:404-435`) never resets these.
  - So every later spin-off at Lv10 again pays the whole lifetime credit, contract and voxel bonus (≈14 shares on top of the 4 from licence).
  - Fix: snapshot the stats at each spin-off and score the delta.
- **P2-5 Debug credits count as "earned".**
  - `Game.ts:124-128` adds every positive `credits:changed` to `totalCreditsEarned`, including `reason:'debug'` (`GameDebug.ts:215-216`).
  - Medal rewards (`reason:'achievement'`) also feed the credit medals.
  - Fix: skip `debug`, and probably `achievement`.

#### Systems / Saves

- **P2-6 Promotion notices lost when medal XP levels you up.**
  - `claimAchievement` (`Game.ts:394-398`) queues promotions only in the `receipt` phase. In the `site` phase the levels are granted silently.
  - In the `board` phase it calls `afterReceipt()`, which re-enters `board` and clears the toasts.
  - The `refreshBoard()` on that path also gives a free reroll mid-site.
  - Fix: always queue the promotions in `this.promotions` and show them when the overlay closes. Skip `refreshBoard` while in `site`.
- **P2-7 Legacy v1 saves with XP above the old Lv12 cap jump straight to Lv13–16.**
  - `SaveSystem.parse` keeps `licenseXp` raw (`SaveSystem.ts:186`).
  - A pre-expansion player who farmed past 15,900 XP loads at e.g. Lv16 (T8 board), with no promotion bonuses or letters for 13–16.
  - The test (`verify-gameplay.ts:1351`) only covers XP that is exactly at Lv12.
  - Unverified: the old curve is not in the repo, because there is no git history.
  - Fix: if the save lacks the expansion fields (`claimedAchievements` absent), clamp `licenseXp` to `getLicenseLevelDef(12).xpRequired`, or replay the promotions.
- **P2-8 Bio-fusion is not gated and gives no reason when blocked.**
  - The 유전자 병합 section always renders, even at licence 1–2, before the abduction beam unlocks (`Bay.ts:52-58`; beam unlock is licence 3, `tools.ts:533`).
  - When the merge would overflow the bay, the button is disabled with no reason given (`Bay.ts:72`).
  - The preview omits the resulting slot cost (`Bay.ts:73-74`).
  - The cost formula is duplicated (`Bay.ts:67` and `Game.ts:454`).
  - `compatible()` and `b.onchange` call `update(s)` with a stale snapshot (`Bay.ts:79`, `82`).

#### 3D Visuals

- **P2-9 Bypass road drawn off its real corridor.**
  - `Effects.ts:1195-1198`: `rotateX(-atan2(r*1.6, length))` tilts the 0.89-opacity road slab, which spans 2.2R for 0.8 s, away from the corridor that is actually destroyed.
  - It reads as a second "tilted plane".
  - Fix: drop the tilt, and lift the slab or use a camera-facing decal.
- **P2-10 Dyson cooler disc oversized late.**
  - `EntityRenderer.ts:78`: `scale = max(3.2, radius*0.42)`, which is about 14.5 units at R≈35. Its normal is blended 58% toward the camera, and a `radius*1.28` halo line is added on top.
  - Fix: `min(radius*0.42, ~6)` and a smaller blend toward the camera.
- **P2-11 Devices hard to see on T7+.**
  - In `v6_03` (T7, thumper 1/3 and hive 1/3 placed) and `v6_05` (T9, inverter 1/3) the placed devices can't be found.
  - Devices scale at `size/18` (`EntityRenderer.ts`), which is about 1.8 units on a 33-grid at a ~60-unit camera distance.
  - Fix: add a minimum on-screen size or a screen-space marker/ring for placed devices.
- **P2-12 VoxelMesh performance on 33³ grids.**
  - Damage flashes are not time-sliced (`VoxelMesh.ts:592-605`), and `Array.from(trembles.entries())` allocates every frame (`:578`).
  - 16 batches × full-grid capacity is about 44 MB CPU (+GPU) per T10 site (`:299-316`).
  - A single update range per batch re-uploads the whole buffer (`:506-510`).
  - Cracks silently cap at 4,096 per stage (`:30`, `:423`).
- **P2-13 Filament materials don't glow.** `VoxelMesh.ts:253-256` passes `emissiveMap`, but `emissive` stays black. Visual not confirmed in the screenshots.
- **P2-14 Per-frame allocations and layout reads.**
  - `EntityRenderer.ts:334` (new Set), `:379-385` (clones and object literals).
  - `Effects.ts:1101`, `:1111` (`gravityCenterAt` allocation, up to 640 times per frame).
  - `Effects.ts:1028-1033`: `getBoundingClientRect` for every credit popup.
  - Double picking per frame (`main.ts:68` and `Renderer.ts:178`).
- **P2-15 Camera.**
  - The aspect factor is applied only in `reset()` (`CameraRig.ts:134`), not on `Renderer.resize` (`Renderer.ts:162-172`). Rotating a portrait device crops the body.
  - The minimum zoom of `0.65×size` (`CameraRig.ts:128`, `139`) is below the 0.866×size half-diagonal, so the camera can clip into cube-filling bodies like the archive universe. Use about 0.9×size.
  - The 10-tier `distances` table (`CameraRig.ts:133`) is complete, and the T1–T10 framing in `v6_00`, `v6_03`–`v6_06` is good.
- **P2-16 Boot fragility.** `AssetLoader.ts:113-141` uses `Promise.all`, which rejects if the backdrop JPG fails, even though GLB failures are caught. Catch it and fall back to the clear colour.
- **P2-17 FX don't scale with tier.** Particle sizes and ring tubes are fixed world sizes while camera distance grows about 1.3× from T1 to T10. The crusher has no singularity core visual (`Effects.ts:983-1013`).

#### UI / UX

- **P2-18 Terminal drawer cramped at 720p.**
  - `@media (min-width:951px) and (max-height:800px) { .field .drawer-pane { max-height:29vh } }` (`styles.css:1391-1394`) gives about 209px at 720p.
  - `v6_07_tab_policies.png`: only one policy card is visible.
  - `v6_08_tab_bay_fusion.png`: the bay shows one species card, and **유전자 병합 is entirely below the fold**. It is appended last (`Bay.ts:53-55`).
  - `v6_13_telemetry.png`: the composition table is below the fold.
  - Fix: about 45–55vh, or let the drawer expand downward while the toolbar is hidden. Also move fusion to the top of the bay pane, or give it its own sub-tab.
- **P2-19 Telemetry composition and mass.**
  - Alien slag placed via `Site.placeDynamicVoxel` (`Site.ts:178-185`) emits no event. So `UiStore` counts stay at 0 for it, while `remainingVoxels` includes it, and the rows add up to less than 100% (`Telemetry.ts:64-72`).
  - Mass is `realMassKg × remaining / initial` (`Telemetry.ts:73`). That counts voxels and ignores per-material density.
  - Raw `toExponential(2)` output such as "6.90e+53 kg" (`v6_13`) looks out of place in the Korean UI. Use a `×10ⁿ` formatter.
- **P2-20 Speech bubbles.**
  - In `v6_04_t8_laniakea_filament.png`, four bubbles stack in a column. Two of them carry the identical line "이 계좌, 잔고가 싱싱하네.", and they hide the aliens and a credit popup.
  - In `v6_06`, a bubble covers the "+2,476만" credit numbers.
  - Overlap avoidance exists (`SpeechBubbles.ts:60-70`), but there is no de-duplication of the same line and no avoidance of credit labels.
  - Tails don't flip when a bubble is pushed below its anchor (`styles.css:1112`).
  - Fix: de-duplicate same-species lines within about 3 s, and limit to 2–3 bubbles once the body fills more than 40% of the screen.
- **P2-21 Medal bulk-claim churn.** 모두 수령 (`Guide.ts:76-78`) saves and fully rebuilds the guide for every claim (`Game.ts:401`, `UIRoot.ts:182`). Batch the claims and emit once.
- **P2-22 HUD target names truncated with no tooltip.**
  - "LAN-401 졸린고래자리 라니…" and "ARC-401 졸린고래자리 결재…" (`v6_04`, `v6_06`).
  - `Hud.ts:96` sets text only. Add `title = targetName`.
- **P2-23 Sub-credit tool prices.**
  - `v6_02` (Lv20 on a T1 rock) shows "궤도 레이저 0.07 Cr" and "현실 분쇄 0.92 Cr".
  - Fix: show "<1 Cr", or a per-second rate, for hold tools.
- **P2-24 Unused icons.** `policies`, `medals`, `fusion`, `reroll` and `star` in `icons.ts` are never used.

---

## 4. Notes requested by the brief

### Medal unlock and claim: real gameplay vs the Chrome test

**Real play.**
- Medal checks are event-driven. `checkMetric` (`Game.ts:380-386`) fires on these events:
  - `voxel:destroyed`, `credits:changed` (positive delta), `crit:hit`, `chain:record`
  - `bay:changed`, `entity:spawned`, `license:xp`, `site:completed`, `policy:bought`, `prestige:spinoff`
- `checkMetric` emits `achievement:unlocked` once per session (the `announced` set, re-seeded at construction and in `replaceState`).
- Claimability is re-derived every UI snapshot. `Game.unlockedAchievements()` (`Game.ts:376-379`) applies `isAchievementReached` to `state.metrics` (`GameState.ts:150-154`), so it always reflects the real stats.
- Claiming is manual, in the Guide's medals tab. It is guarded against double claims (`Game.ts:388`, `claimedAchievements.includes`) and against unmet targets (`:390`).
- Claimed medals persist through `SaveSystem` (`ids()` de-duplicates, `SaveSystem.ts:189`) and survive spin-off.
- What real play lacks is a visible signal (P1-5).

**Chrome test (`v6_09`).**
- The harness set 100조 Cr through `debug.addCredits` and licence 20 through `setLicenseLevel`.
- Both go through normal events. `credits(n,'debug')` counts as "earned" (P2-5), and `license:xp` lifts `maxLicenseLevel`. So exactly the 3 `totalCreditsEarned` medals and the 3 `maxLicenseLevel` medals became claimable. That is the HUD badge **6**.
- Every contract, voxel or alien medal shows 0 progress (e.g. "첫 출근 0/1"), because no real contracts were played.
- The tab's "0/28" counts claimed medals only.
- Medal unlock logic is therefore correct. The screenshot reflects debug-injected state, not a progression bug.

### Receipt modifier-row squeezing

Covered by P1-2. Root cause:
- Modifier descriptions are rendered as the *value* of a flex `label ↔ value` row.
- `body { overflow-wrap:anywhere }` (`styles.css:38`) lets the label column shrink to one glyph.
- The receipt has no max-height, so with 3 modifiers it overflows the 720p viewport.

### `□` missing glyphs

Covered by P1-1. These are Emoji 13/14 code points (U+1FA70–1FAFF) that Windows 10's Segoe UI Emoji doesn't contain, and the CSS font stack names no emoji fallback.
- Visible today: 9 code points across 3 medals, 2 modifiers, 3 alien traits and 1 policy.
- Latent: 4 more.

### `field.png` tilted square plane

Covered by P1-3. It is the dimensional slicer's hover preview:
- A `BoxGeometry` scaled to `grid.size×1.2` square at 13% opacity (`Effects.ts:111`, `506-510`, `961-968`).
- Oriented along the camera→cursor ray, so it is tilted whenever the cursor is off-centre.
- The same square flashes as `cutPlane` on each cut.

The Dyson disc (P2-10) and the bypass road tilt (P2-9) can produce similar "flat plane" reads, but `field.png` shows Dyson 0/1 and the slicer chip active.

---

## 5. Screenshot log

| File | Observations |
|---|---|
| `v6_00_lv1_start.png` | Clean Lv1 HUD and 2-tool rack. Correct framing. No issues. |
| `v6_01_board_modifiers.png` | Tofu in "▯ 저예산 현장" (P1-1). Board at Lv12 mixes T6/T2/T5 (P2-3). All three show "현장 진행 중" because a site is active (expected). |
| `v6_02_toolbar_16tools.png` | All 16 tools fit at 1280px, and the hotkeys `- = Z X C V` are labelled. Sub-1 Cr prices (P2-23). Medal badge 6 (debug state). |
| `v6_03_t7_virgo_cluster.png` | Cluster geometry reads well. The placed thumper and hive can't be found (P2-11). |
| `v6_04_t8_laniakea_filament.png` | Four stacked bubbles, two with the same line, hiding the aliens (P2-20). The mK readout and "CMB 미만" chip are correct. Truncated name (P2-22). |
| `v6_05_t9_wormhole_aliens.png` | Aliens are tiny at the limb and hard to read at T9. The placed inverter isn't visible (P2-11). |
| `v6_06_t10_archive_shredder.png` | A bubble covers the credit popups (P2-20). Archive cube framing is OK. |
| `v6_07_tab_policies.png` | Drawer about 300px tall at 720p, showing only one policy card (P2-18). |
| `v6_08_tab_bay_fusion.png` | Fusion section not visible, below the fold (P2-18, P2-8). |
| `v6_09_guide_medals.png` | Three tofu medal icons (P1-1). "0/28" vs 6 claimable (P1-5). Progress shown is debug-only. |
| `v6_10_prestige_spinoff.png` | Layout fine. 86 shares at Lv20 matches the formula (73.6 licence + 12 credits from 100조 + 0.5 contracts). Emoji render (all ≤ Emoji 12). |
| `v6_11_receipt_stamps.png` | Crushed modifier labels, a "▯" glyph, and a page scrollbar with the stamps and confirm button below the fold (P1-1, P1-2). |
| `v6_12_ending_lv20.png` | Lv20 ending renders cleanly. The stats (1 contract, 1,184 voxels) reflect the debug state. |
| `v6_13_telemetry.png` | Mass and radius are plausible for a universe (6.9e53 kg, 4e23 km), but in raw e-notation. The composition table is below the fold (P2-18, P2-19). |
| `field.png` | Large tilted translucent square from the slicer preview (P1-3). Tofu in the HUD modifier chips (P1-1). |
| `assets/renders/expansion_sheet.png` | All 8 expansion models (thumper, hive, inverter, shredder, void leech, quantum slime, chrono turtle, bureaucrat crab) are clean, consistent with the art style, and readable. No issues. |

---

## 6. Recommended fix order

1. **P1-1 glyphs.** A data-only swap plus the font stack; 15 minutes.
2. **P1-2 receipt layout.** CSS and markup.
3. **P1-3 slicer preview.** A disc or cross-section instead of the box.
4. **P1-5 medal toast and deep link.** Small UI change.
5. **P1-4 sim parity.** Model modifiers, medals and policies in `verify-balance.ts`, then retune the XP curve for T5+.
6. Then the P2 batch, starting with P2-18 (720p drawer), P2-6 (promotion notices) and P2-2 (thumper scaling).
