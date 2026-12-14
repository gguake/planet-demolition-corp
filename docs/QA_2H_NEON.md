# 행성철거공사 — 2-Hour Expansion Visual, UX & Cozy-Indie QA Audit

**Auditor:** Independent Review Sub-Agent (Read-Only QA Pass)  
**Target:** `D:\dev\planet-demolition-corp` (post-2H expansion, 1280×720 baseline + responsive CSS inspection)  
**Inputs Reviewed:** All 14 `verify_v6` gameplay captures (`v6_00`–`v6_13`), `field.png`, `assets/renders/expansion_sheet.png`, `src/render/*`, `src/ui/*`, `src/data/*`, `src/world/BodyGenerator.ts`, `src/world/Site.ts`, `src/entities/*`, `src/tools/actions/*`.

---

## Executive Scorecard

| Dimension | Score | Summary |
| :--- | :---: | :--- |
| **Cozy Indie Identity & Bureaucratic Humor** | **8.5 / 10** | Writing, paper dispatch craft (`v6_12_ending_lv20.png`), and the 8 new chamfered-toy GLBs (`expansion_sheet.png`) are genuinely standout. Held back by Unicode 13/14 tofu boxes (`□`) and crushed receipt typography. |
| **3D Diorama & Assets** | **6.8 / 10** | `laniakea_filament`, `archive_cube` ledger textures, and Chrono Turtle shine, but `dimensional_slicer`'s screen-facing untextured quad creates a stray translucent rectangle (`field.png`), `wormhole_throat` reads as a solid spotted ball, `virgo_cluster` nodes fuse over their bridges, new devices/shredder are underscaled or blink out on release, and `filament` emissive + unfrozen fluid translucency are dead. |
| **HUD, Toolbar & Drawer UX** | **7.2 / 10** | Fitting all 16 tools on one clean row at 1280×720 (`v6_02`) and shifting the barge for the drawer are strong wins. Hurt by a real `Hud.ts` `noticeNumber` cache bug (missing ticks/modifiers across `v6_03`–`v6_06`), an overly cramped `29vh` drawer pane cutting off Policy card #1 and burying Bay Fusion, and a `1600px+` toolbar width bug. |
| **Modals & Typography** | **6.5 / 10** | Lv20 Ending (`v6_12`) is 10/10 ship-ready. However, `Receipt.ts` (`v6_11`) breaks badly with 3 modifiers (crushed vertical labels + off-screen stamps/CTA), `Guide.ts` (`v6_09`) makes claimable medals look identical to locked ones, and `.modal-back` triggers unnecessary full-viewport scrollbars. |
| **Overall Rating** | **7.3 / 10** | **High-craft expansion with a handful of clear, surgical Step 6 fixes separating it from a 9.0+ release.** |

---

## Highlights Worth Preserving

- **Lv20 Multiverse Ending (`v6_12_ending_lv20.png`):** Split navy dispatch cover with hazard-stripe trim + warm cream letter, gold award callout, neat stats table, subtle multiplied wax seal, zero scrollbar at 1280×720. This is the exact visual north star for the entire UI.
- **8 New Voxel GLB Models (`assets/renders/expansion_sheet.png`):** Exceptional cohesion with the existing industrial-cozy toy aesthetic. `Alien Bureaucrat Crab` (stamp + clipboard + spectacles), `Alien Chrono Turtle` (pocket-watch shell), `Reality Shredder` (document feeding into rollers), and `Alien Quantum Slime` are memorable signature assets.
- **16-Tool Single-Row Dock at 1280×720 (`v6_02_toolbar_16tools.png`):** All 16 tools sit on a single crisp row with hotkeys, costs, and `placed/limit` badges without crowding the central 3D diorama.
- **Barge Drawer Avoidance (`v6_07`, `v6_08`, `v6_13`):** `renderer.effects.drawerInset` (`src/ui/UIRoot.ts:110`) cleanly slides the demolition barge and warning buoy clear of the open right drawer.

---

## P0 — Critical Visual / UX Defects (Must Fix Before Release)

### P0-1. Receipt Modal Crushes Modifier Rows & Pushes Stamps / Primary CTA Off-Screen at 1280×720
- **Screenshot:** `v6_11_receipt_stamps.png`
- **Code References:**
  - `src/ui/Receipt.ts:39-42` (`metric(m.glyph + ' ' + m.nameKo, m.descKo)`)
  - `src/ui/styles.css:158, 171, 676-685` (`.metric` flex row + `strong { text-align: right }`)
  - `src/ui/styles.css:714-724, 991-1024` (`.modal-back`, `.receipt`)
- **What Happens:**
  1. Passing full 60–80 character modifier descriptions (`m.descKo`) as the `value` argument to `metric()` squeezes the left `<span>` label to ~36px wide, breaking Korean titles vertically into unreadable stacks (`□ / 저예 / 산 / 현장`, `⏩ / 급행 / 발주`) while rendering 3-line prose in bold right-aligned `<strong>` text.
  2. Three verbose modifier rows add ~260px of vertical height, blowing past the 720px viewport: the celebratory ink stamps (`결재 확인`, etc.) are sliced in half at the bottom edge, and both `.receipt-quote` and the primary `다음 계약 게시판 열기` CTA button are pushed **completely off-screen below the fold**, forcing an unsightly full-viewport scrollbar on `.modal-back`.
- **Actionable Fix:**
  1. Replace the `metric(name, descKo)` loop in `Receipt.ts:39-42` with a compact `.chips` row of `modifierChip(id)` badges (keeping full `descKo` as hover `title`) plus a single concise net-effect summary line (e.g., `적용 특약 · 보상 ×0.98 · 경험 ×1.45 · 소모품 ×0.84`).
  2. Tighten `.receipt` vertical rhythm (`padding: 20px 26px; gap: 8px`) and cap `.receipt` height (`max-height: calc(100dvh - 32px)`) with internal body scroll only if needed, so header + accounting table + modifier chips + stamps + quote + primary CTA **always fit 100% above the fold at 1280×720**.

### P0-2. Unicode 13.0/14.0 Emoji Glyphs Render as Tofu Boxes (`□`) Across Modifiers, Medals & Policies
- **Screenshots:** `v6_01_board_modifiers.png` (`□ 저예산 현장`), `v6_09_guide_medals.png` (`□ 첫 출근`, `□ 자갈 계수원`, `□ 소액 현금 출납 담당`), `v6_11_receipt_stamps.png` (`□ 저예산 현장`), `field.png` (`□ 저예산 현장`, `□ 노조 입회 감사`)
- **Code References (Complete Inventory of `U+1FA70`–`U+1FAFF` Glyphs Failing on Windows Segoe UI Emoji / Chromium):**
  - `src/data/modifiers.ts:117` — `'🪧'` (`U+1FAA7`, `union_audit`)
  - `src/data/modifiers.ts:137` — `'🪙'` (`U+1FA99`, `low_budget`)
  - `src/data/achievements.ts:61` — `'🪖'` (`U+1FA96`, `first_day`)
  - `src/data/achievements.ts:72` — `'🪨'` (`U+1FAA8`, `gravel_counter`)
  - `src/data/achievements.ts:83` — `'🪙'` (`U+1FA99`, `petty_cash`)
  - `src/data/policies.ts:95` — `'🪪'` (`U+1FAAA`, `hr` category meta)
  - `src/data/policies.ts:248` — `'🪞'` (`U+1FA9E`, `orbital_mirror_tax`)
  - `src/data/aliens.ts:392` (`'🪨'` `U+1FAA8`), `src/data/aliens.ts:432` (`'🫧'` `U+1FAE7`), `src/data/aliens.ts:675` (`'🫠'` `U+1FAE0`)
  - `src/data/materials.ts:1090` — `'🪨'` (`U+1FAA8`, `silicate`)
  - `src/data/flavorText.ts:1920` — `'🪖'` (`U+1FA96`, intern rank)
  - `src/data/upgrades.ts:347` — `'🫙'` (`U+1FAD9`)
- **Actionable Fix:**
  - Replace all Unicode 13.0/14.0 (`U+1FAxx`) glyphs with universally supported Unicode 6.0–11.0 symbols (e.g., `⛑️`/`🎓` for helmet, `⛰️`/`◆` for rock, `💰`/`¤` for coin, `📋`/`🚩` for audit sign, `🪪`→`📋`, `🪞`→`🔆`, `🫧`→`⚪`, `🫠`→`💠`, `🫙`→`📦`), **or** (even better for cozy-indie consistency) map modifier/medal/policy glyphs to crisp monochrome/tinted inline SVGs in `src/ui/icons.ts` so UI typography never depends on OS emoji font versions.

### P0-3. `Hud.ts` Keying on `site.noticeNumber` Causes Stale/Missing Freeze Ticks, `▶ 동결점`, and Modifier Chips
- **Screenshots:** `v6_03_t7_virgo_cluster.png`, `v6_04_t8_laniakea_filament.png`, `v6_05_t9_wormhole_aliens.png`, `v6_06_t10_archive_shredder.png` (all missing `▶ 동결점`, missing freeze ticks on the heat bar, and missing HUD modifier chips — contrast with `field.png`, which shows all three on the same `ARC-401` template!)
- **Code References:**
  - `src/world/Site.ts:45-52` (`createOffer` derives `noticeNumber` solely from `seed`)
  - `src/ui/Hud.ts:114-141` (`if (lastId !== site.noticeNumber)`)
  - `src/ui/UIRoot.ts:119` (`drawerKey` also keys on `s.site?.noticeNumber`)
- **Root Cause:** Whenever two sites share a `noticeNumber` (e.g., deterministic seed reuse, replay, or collision in `createOffer`), `Hud.ts:114` skips rebuilding `modifiers`, `ticks`, `list`, and `thresholds.hidden`. Because the initial T1 site (`asteroid_c`) sets `thresholds.hidden = true` and `ticks = []`, every subsequent site with the same `noticeNumber` keeps `▶ 동결점` hidden, renders zero freeze tick markers on the temperature gauge, and hides its contract modifier chips — even when `v6_11_receipt_stamps.png` confirms the site had 3 active modifiers and 2 freeze thresholds!
- **Actionable Fix:**
  - Assign each `Site` instance a monotonic `instanceId` (or key `Hud.ts:114` and `UIRoot.ts:119` on `${site.templateId}|${site.noticeNumber}|${site.modifiers.join(',')}|${site.freezeStagesK.join(',')}`).

### P0-4. Faint Tilted Translucent Square Artifact Behind `bureaucratic_archive_universe` (`dimensional_slicer` Cut/Preview Plane)
- **Screenshot:** `field.png` (large ~420×420px faint tilted lavender-grey square floating behind/through the Archive Cube)
- **Code References:**
  - `src/tools/actions/dimensional_slicer.ts:8` (`const n = ray(ctx, pick), p = pick.point`)
  - `src/render/Effects.ts:111-112` (`previewPlane` / `cutPlane` as untextured `new THREE.BoxGeometry(1, 1, 1)` with `beamMaterial(..., 0.13 / 0.55)`)
  - `src/render/Effects.ts:381-384, 506-510, 961-968, 1092-1094` (`placeSlice` scales the box to `span = grid.size * 1.2` = 39.6×39.6 units with normal `this.axis = normalize(hit - cameraOrigin)`)
- **Root Cause:** Because `dimensional_slicer` defines the cut plane normal along the camera-to-hit ray (`n = ray(ctx, pick)`), the slice plane faces **almost head-on toward the camera**. `placeSlice()` orients an untextured `39.6 × 39.6` square `BoxGeometry` with `quaternion.setFromUnitVectors(zAxis, this.axis)`, which rolls the square ~7–8° off-axis. As `cutTime` fades (`opacity = cutTime * 1.1`) or during hover (`previewPlane` `opacity = 0.13`), it looks exactly like a stray broken translucent quad / skybox artifact sitting behind the cube.
- **Actionable Fix:**
  1. Replace the untextured solid square `BoxGeometry` on `previewPlane` and `cutPlane` with a **circular energy disc + glowing laser rim** (radial alpha falloff texture that fades to `0` at the radius edge + crisp `TorusGeometry` / `LineLoop` perimeter ring with `AdditiveBlending`) so hard square quad edges can **never** appear against the space backdrop.
  2. Consider orienting the slice plane **oblique/edge-on** (e.g., bisecting plane orthogonal to screen-up or camera-right, toggleable or tilted ~45° from view ray) so the player visually sees a sharp dimensional laser blade slicing *through* the planet rather than a flat coronal screen-facing sheet.
  3. Clear `cutTime = 0` immediately on `tool:selected` when switching away from `dimensional_slicer` if a stale fade would otherwise linger under another tool.

---

## P1 — High-Impact Visual, Diorama & UX Issues (Should Fix in Step 6)

### P1-1. Right Drawer Squeezed to `29vh` (~208px) at 1280×720 — Cuts Off Policy #1 CTA, Buries Bay Fusion & Telemetry Below Fold
- **Screenshots:** `v6_07_tab_policies.png`, `v6_08_tab_bay_fusion.png`, `v6_13_telemetry.png`
- **Code References:**
  - `src/ui/styles.css:1368-1369, 1391-1394` (`@media (min-width: 951px) and (max-height: 800px) { .field .drawer-pane { max-height: 29vh; } }`)
  - `src/ui/Bay.ts:8-11, 52-85` (40-pip `.bay-slots` grid at top + `유전자 병합` section appended at very bottom)
  - `src/ui/Policies.ts:30-55` (heading + summary + 2-row 5-pill filter bar eating ~105px before card #1)
- **What Happens:**
  - At 720px height, `29vh` is only **208.8px** tall, leaving ~220px of empty dark sky above the toolbar while crippling all 3 tabs:
    - **Policies (`v6_07`):** Card #1 (`인체공학 곡괭이 보급 규정`) is sliced mid-flavor-text and its **`결재` buy button is completely off-screen** without scrolling.
    - **Bay (`v6_08`):** The 40 tiny capacity squares take 3 full rows (`48px`), followed by `이전 종 / 다음 종` and half of species card #1 (`즈르그족`). Both `행성에 투하` and the entire **`유전자 병합` (Genetic Fusion)** module are completely invisible below the fold with zero cue that fusion exists.
    - **Telemetry (`v6_13`):** Only 6 top rows show; `철거 사유`, the colorful `잔존 성분 분석` bar, `전역 동결 단계`, and `토착 생물 조사` are all hidden.
- **Viewport Budget Check (`>= 70%` Unobstructed 3D Viewport at 1280×720):**
  - Currently HUD (`1256×74` ≈ 10.1%) + 16-tool Toolbar (`1136×79` ≈ 9.7%) + Drawer (`272×310` ≈ 9.1%) = **28.9% covered (71.1% unobstructed)**. That explains why `29vh` was chosen as a tight cap.
- **Actionable Fix (Preserves `>= 70%` Unobstructed Area):**
  1. Reclaim vertical/area budget cleanly: trim HUD `min-height` slightly (`58px` when no modifiers, `padding: 6px 12px`), toolbar tool height at `max-height: 800px` from `69px` to `62px`, and drawer width to `264px` → allows `.drawer-pane` to expand to **`38vh`–`42vh` (~275–302px)** while staying safely at **~70.5–72% unobstructed 3D viewport**.
  2. **Bay (`Bay.ts`):** Replace the 40-box `.bay-slots` grid (3 rows!) with a sleek 1-line `meter()` progress bar (`3 / 40`), and add a 2-pill sub-view toggle (`수용 목록 (3)` / `유전자 병합`) or collapsible compact Fusion bar **at the top** of the Bay tab so Genetic Fusion is immediately visible and 1-click accessible above the fold.
  3. **Policies (`Policies.ts`):** Remove the redundant `<h3>사내 규정</h3>` title (already highlighted on the active tab!), shorten filter labels to fit **1 single row** (`전체`, `운영`, `냉각`, `인사`, `재무`), and move the `결재` button inline with the card header or cost chips so 1–2 full policy cards + buy buttons fit without scrolling.
  4. **Drawer Tabs (`styles.css:1368`):** Fix the awkward 3+2 orphan cell in `.drawer-tabs` (`repeat(3, 1fr)` leaves an empty 6th slot) using a 6-column grid (`grid-column: span 2` for top 3, `span 3` for bottom 2) or a clean single-row 5-icon+short-label strip.

### P1-2. Claimable Medal Button in Compendium Looks Identical to Disabled/Locked Buttons
- **Screenshot:** `v6_09_guide_medals.png` (Card 3 `소액 현금 출납 담당` is 10,000/10,000 claimable, yet its `수령` button looks almost identical to disabled `수령` on Cards 1 & 2)
- **Code References:**
  - `src/ui/Guide.ts:70-74` (tab counter shows `공로 훈장 0/28` with no unclaimed badge despite HUD showing yellow `6`)
  - `src/ui/Guide.ts:90-97` (`const claim = button(..., 'minor')` — uses `'minor'` even when unlocked/claimable!)
  - `src/ui/styles.css:632-641, 971-986` (`.entry` grid doesn't pin bottom CTA to card floor, causing staggered button heights)
- **Actionable Fix:**
  1. Use `'primary'` class (bright gold CTA) on claimable medal buttons (`const claimable = s.unlockedAchievements.includes(a.id); button(..., claimable ? 'primary' : 'minor')`) and add `card.dataset.claimable = String(claimable)` with a warm gold border (`border-color: #f5b70088; background: #2c283088`).
  2. Show the unclaimed count directly on the tab pill when > 0 (e.g., `공로 훈장 0/28` + gold `.medal-pill` `+6` badge) and sort claimable medals to the top of the list (or highlight them first) so players don't hunt through 28 cards.
  3. Switch `.entry` to `display: flex; flex-direction: column` with `button { margin-top: auto }` so every card's bottom action button aligns cleanly across rows (fixes both `Guide.ts` and `Prestige.ts`).

### P1-3. New Devices (`seismic_thumper`, `nanite_hive`, `entropy_inverter`) & `reality_shredder` Are Invisible or Underscaled in Gameplay
- **Screenshots:** `v6_03_t7_virgo_cluster.png` (`지진추 1/3`, `나노 군집 1/3` placed — barely a brown speck), `v6_05_t9_wormhole_aliens.png` (`역전기 1/3` placed — invisible), `v6_06_t10_archive_shredder.png` (`현실 분쇄` active/just fired — model gone), `field.png` (`지진추 1/1`, `나노 군집 1/1`, `역전기 1/1` — all invisible) vs `expansion_sheet.png` (stunning models!)
- **Code References:**
  - `src/render/EntityRenderer.ts:84` (`pose.scale = Math.max(1.1, size / (e.kind === 'cryo_tower' ? 10 : 18))`)
  - `src/render/EntityRenderer.ts:137-142` (`auraMat` `opacity: 0.08` — barely perceptible on `entropy_inverter`)
  - `src/render/Effects.ts:391-394` (`if (toolId === 'reality_shredder') this.shredderTime = 0;` hard-cuts visibility on release)
  - `src/render/Effects.ts:1085` (`this.shredder.scale.setScalar(this.site.grid.size / 21)` — tiny 1.57 scale on a 33-voxel cube!)
- **Actionable Fix:**
  1. Scale `seismic_thumper`, `nanite_hive`, and `entropy_inverter` to match `cryo_tower` (`size / 11` instead of `size / 18` — ~64% larger, immediately showcasing the GLBs on T7–T10 33³ bodies!).
  2. Give `entropy_inverter`'s aura a subtle equatorial ring (`LineLoop`, cyan/lavender) and slightly stronger translucency (`0.12`) so its cooling field reads clearly.
  3. Scale `reality_shredder` to `Math.max(1.8, this.site.grid.size / 11)` and replace the instant `this.shredderTime = 0` cut on `tool:released` with a smooth `0.35s` wind-down tail (`Math.min(this.shredderTime, 0.35)` + fading `shredderRay` opacity) so players actually see the gorgeous orbiting paper shredder GLB and fluttering paper debris!

### P1-4. T7–T10 3D Diorama Silhouette & Material Rendering Issues (`wormhole_throat`, `virgo_cluster`, Dead `filament` Emissive, Opaque Unfrozen Fluids)
- **Screenshots:** `v6_03_t7_virgo_cluster.png`, `v6_04_t8_laniakea_filament.png`, `v6_05_t9_wormhole_aliens.png`, `v6_06_t10_archive_shredder.png`
- **Code References:**
  - `src/data/balance.ts:334-360` (`cluster` node spacing) & `src/data/celestialBodies.ts:2636` (`virgo_cluster`: `nodeCount: 6, nodeRadiusRange: [3.5, 4.3], spreadRadiusVoxels: 10`)
  - `src/data/balance.ts:391` (`wormhole`: vertical Y-axis bore `rho < 0.48 * R`) & `src/render/CameraRig.ts:135` (`polarDeg = 68°`, nearly equatorial)
  - `src/render/VoxelMesh.ts:33-50, 253-256` (`filament` `emissive` left at default black `0x000000`; T8–T10 gas/liquid/plasma materials bypass translucent batches)
- **What Happens:**
  1. **`wormhole_throat` (`v6_05`):** The tunnel runs straight up/down along the Y-axis while the default camera sits nearly at the equator (`polar = 68°`), so players stare side-on at a **solid spotted red-and-tan sphere** and cannot see into the wormhole throat or its 3 `higgs_condensate` portal rings at all!
  2. **`virgo_cluster` (`v6_03`):** Six nodes at `spreadRadius: 10` with radii `3.5–4.3` + 1-voxel halo have neighbor chord distance `10` vs summed radii `~10`, fusing all 6 galaxies into a single bubblegum-pink/blue clump that buries the 5 golden `dyson_panel` bridges.
  3. **Dead `filament` `emissiveMap` (`VoxelMesh.ts:253-256`):** `VoxelTextures.ts:565-613` authors a glowing cosmic-web `emissiveMap`, but `VoxelMesh.ts:253` creates `MeshStandardMaterial` without setting `emissive` (defaults to `0x000000`), silently disabling the entire emissive map!
  4. **Opaque Unfrozen Expansion Fluids (`VoxelMesh.ts:33-50`):** Because `switch (m.id)` runs before the `frozen` / `state !== 'solid'` fluid checks, unfrozen `chronon_lattice` (gas), `axion_mist` (gas), `higgs_condensate` (liquid), and `cosmic_web_strand` (plasma) render 100% opaque — removing the frozen vs unfrozen visual tell (notice opaque dark-teal `chronon_lattice` patches on `v6_06` at 38.2 mK when its freezing point is 0.15 mK).
- **Actionable Fix:**
  1. **`wormhole_throat`:** Tilt the wormhole bore axis ~55° toward the default camera (rotate sampling coords `(x, y, z)` around X/Z before checking `rho`) and flare the entry/exit rims with bright `higgs_condensate` portal rings so the player immediately looks *into* a luminous hyperbolic wormhole throat on spawn!
  2. **`virgo_cluster`:** Slightly tighten `nodeRadiusRange` to `[2.7, 3.5]` and bump `spreadRadiusVoxels` to `11.2` (with thinner `haloCoverage: 0.22`) so the 6 distinct galaxy nodes and the 5 golden `dyson_panel` bridges read cleanly against space.
  3. **`VoxelMesh.ts:253-256`:** Add `emissive: key === 'filament' ? 0xc8beff : 0x000000, emissiveIntensity: key === 'filament' ? 0.65 : 0` to activate the authored cosmic-web glow.
  4. **`VoxelMesh.ts:33-50`:** Route unfrozen `axion_mist`, `higgs_condensate`, and `chronon_lattice` to translucent materials (or give `filament`/`higgs`/`clockwork` transparent unfrozen variants when `!frozen && m.state !== 'solid'`) so freeze transitions pop visibly.

### P1-5. Speech Bubble Clutter, Duplicate Simultaneous Lines & Overlap Over Credit Popups
- **Screenshots:** `v6_04_t8_laniakea_filament.png` (4 large opaque white bubbles stacked across the filament center, with `"이 계좌, 잔고가 싱싱하네."` repeated **twice simultaneously**), `v6_06_t10_archive_shredder.png` (bubble occluding `+3,10...` credit label)
- **Code References:**
  - `src/entities/EntitySystem.ts:169-177` (no deduplication of active speech strings; up to `MAX_SPEECH_BUBBLES` simultaneous)
  - `src/ui/SpeechBubbles.ts:58-78` (6px vertical margin allows the 5px `::after` tail to nearly touch the bubble below)
  - `src/render/Effects.ts:210-212` (`this.overlay` appended under `#app` below `#ui`'s `z-index: 2`, so speech bubbles always cover credit/crit labels)
- **Actionable Fix:**
  1. Track active speech texts in `EntitySystem` / `SpeechBubbles` and pick a non-duplicate line when another bubble is already displaying that string.
  2. Reduce simultaneous visible bubbles on screen from 4 to **2** (or cap to 2 when within 260px of each other) and increase vertical separation margin from `6px` to `12px` so the 5px pointer tail has clean breathing room.
  3. Give `Effects`'s `this.overlay` `z-index: 3` (above `.world-labels` / `.bubble` or give `.credit-label` higher stacking order) so damage/credit/crit readouts are never sliced in half by speech bubbles.

### P1-6. 16-Tool Toolbar Wraps to 2 Rows on `>= 1600px` Monitors (1080p/1440p Regression)
- **Code Reference:** `src/ui/styles.css:1159-1162` (`@media (min-width: 1600px) { .toolbar { width: 935px; bottom: 18px; } }`) combined with `styles.css:1365-1366` (`.rack { flex-wrap: wrap }`, `.tool { width: clamp(50px, 5.15vw, 72px) }`)
- **What Happens:** While 1280×720 renders all 16 tools on a single sleek row (`v6_02`), any desktop monitor `>= 1600px` wide (e.g., 1920×1080) hits the legacy `width: 935px` rule from the 11-tool era. At `72px` per tile × 16 = `1,216px > 935px`, the toolbar unexpectedly wraps onto **two rows**, blocking the bottom of the 3D viewport!
- **Actionable Fix:** Change `.toolbar { width: 935px; }` at `styles.css:1160` to `width: max-content; max-width: 94vw;` (matching the 1280×720 rule at `styles.css:430-431`).

---

## P2 — Polish & Delight Improvements (High-Value Step 6 Finishing Touches)

### P2-1. `crit:hit` Feedback Is Too Subtle at High Tiers
- **Code References:** `src/render/Effects.ts:395-408`, `src/ui/styles.css:1357, 1389`
- **Issue:** `.credit-label.critical` uses the exact same `15px` font size and near-identical pale yellow (`#ffdb63` vs `#fff3ab`) as standard credit popups, and spawns a fixed `1.5`-unit pulse ring (tiny on 33-voxel T7–T10 bodies).
- **Fix:** Style `.credit-label.critical` at `18px` coral-gold (`#ffae33` with deep crimson-navy stroke + scale-pop keyframe), render `'치명타!'`, and scale the crit ring to `Math.max(1.5, this.site.grid.size * 0.085)`.

### P2-2. Contract Board SVG Art Gaps (`ringed_megagiant`, `binary_system`) & Outer Modal Scrollbar at 720p
- **Screenshot:** `v6_01_board_modifiers.png`
- **Code References:**
  - `src/ui/ContractBoard.ts:32-38` (`star_system` always draws 1 star, even for `binary_system` `G5 V + K2 V` in `v6_01` card 3!)
  - `src/ui/ContractBoard.ts:107-124` + `src/data/celestialBodies.ts:2518-2536` (`ringed_megagiant` lacks `s.bands`, so `surveyPreview` falls into the terrestrial continent branch and draws **continents with NO ring**!)
  - `src/ui/styles.css:721, 741` (`.modal-back { padding: 24px }` + `.sheet { padding: clamp(20px, 3vw, 38px) }` makes `v6_01` and `v6_10` overflow 720px by ~15–30px, creating a redundant right-edge outer scrollbar!)
- **Fix:**
  1. In `ContractBoard.ts:35`, draw a companion red-dwarf circle when `t.id === 'binary_system'` (and a pulsar beam for `pulsar_system`, collector ring for `dyson_swarm_system`).
  2. In `ContractBoard.ts:107-124`, move `(t.hasRingsChance > 0 ? orbit(40, 7, '#e5cea5', 3) : '')` so it also applies to `gas_giant` / `ice_giant` archetypes without `s.bands` (or add `bands` to `hot_jupiter` & `ringed_megagiant`).
  3. At `@media (max-height: 760px)`, reduce `.modal-back { padding: 12px }` and `.sheet { padding: 18px 26px; gap: 10px }` so `ContractBoard` (`v6_01`) and `Prestige` (`v6_10`) fit cleanly inside 720p with **zero outer scrollbar**. Also note that at Lv20 (T1–T10 = 11 filter buttons) or 4–5 board cards (`styles.css:1382`), keeping `.offer-body` compact (`padding: 10px; gap: 6px`) prevents vertical overflow.

### P2-3. Top HUD Tight Clearance & Truncated Target Names at Lv20 with 3 Modifiers
- **Screenshots:** `v6_03`, `v6_04`, `v6_06`, `field.png`
- **Code References:** `src/ui/styles.css:214-227, 263-269, 376-389, 569`, `src/ui/Hud.ts:24-25`
- **Issue:**
  - `ARC-401 졸린고래자리 결재 기록 우주` and `LAN-401 졸린고래자리 라니아케아 필라멘트` truncate to `...결재...` / `...라니...` right before the distinctive noun.
  - When 3 modifier chips wrap onto a 3rd row inside `.brand` (`field.png`), `.hud` grows to ~84px tall, nearly colliding with `.drawer { top: 88px }`.
- **Fix:** Give `.hud`'s first column slightly more weight (`minmax(250px, 1.25fr)`), give `.target` a `title` tooltip with the full name, and position `.drawer` / `.popup` dynamically or at `top: 96px` when modifiers are present (or keep modifier chips inline as compact icon+short-tag tooltips in the HUD).

### P2-4. Archive Cube Surface Pattern & Ending / Prestige Micro-Polish
- **Screenshots:** `v6_06_t10_archive_shredder.png`, `v6_10_prestige_spinoff.png`, `v6_12_ending_lv20.png`, `v6_13_telemetry.png`
- **Polish Items:**
  1. **`bureaucratic_archive_universe` (`v6_06`):** Currently `chronon_lattice` forms random teal noise blotches on the beige paperwork cube (`BodyGenerator.ts:509`). Structuring `archive_cube` with subtle horizontal shelf bands or corner-frame accents (and translucent unfrozen `chronon_lattice` per P1-4) will make it read unmistakably as a cosmic bureaucratic filing monolith rather than speckled camouflage.
  2. **Lv20 Ending Buttons (`v6_12`):** `법인 분사 검토` (`.primary`) is ~5px taller than `계속 자유 철거` (`.minor`) next to it (`styles.css:63, 192`). Wrapping them in `.actions` with unified `padding: 0.58rem 1rem` aligns them cleanly.
  3. **Prestige Carryover vs Reset Callout (`v6_10`, `Prestige.ts:11-12`):** Tint `승계` in mint and `재등록` in soft coral/amber chips/boxes for instant scannability; when `review()` expands the spin-off resolution inline (`Prestige.ts:23-30`), replace/collapse `.catalog` instead of appending beneath it so the confirm button stays above the fold on 720p.
  4. **Toolbar Hotkey/Icon Legibility (`v6_02`, `src/ui/icons.ts:16-17`):** At 66px tile width, `=` (`지진추`) looks nearly identical to `-` (`우회도로`), `1,529만 Cr` (`v6_06`) kisses tile edges (add `padding: 3px 2px; font-size: 9.5px` on `.tool-cost` for 6+ char costs), and `dimensional_slicer` / `reality_shredder` SVG paths can be made crisper (e.g., diagonal laser plane splitting a cube for slicer; paper sheet entering shredder teeth for shredder).
  5. **Telemetry Label Breathing Room (`v6_13`, `Telemetry.ts:16`):** Shorten `평균 밀도 (성간 매질 포함)` to `평균 밀도 (성간 포함)` so it doesn't crowd `2.57e-30 g/cm³` inside the 272px drawer.

---

## Prioritized Fix Checklist for Step 6 Polish

1. **[P0] Fix `Receipt.ts` (`v6_11`):** Render modifiers as compact `.chips` + 1-line net summary instead of `metric(name, descKo)`; tighten `.receipt` vertical spacing so stamps, footer quote, and `다음 계약 게시판 열기` always sit cleanly above the fold at 1280×720.
2. **[P0] Eliminate All Tofu Glyphs (`□`):** Replace all 13 `U+1FA70`–`U+1FAFF` glyphs in `modifiers.ts`, `achievements.ts`, `policies.ts`, `aliens.ts`, `materials.ts`, `flavorText.ts`, and `upgrades.ts` with safe Unicode <=11.0 symbols or inline SVGs from `icons.ts`.
3. **[P0] Fix `Hud.ts:114` & `UIRoot.ts:119` Site Cache Key:** Key HUD/drawer site-refresh on unique site instance / composite signature (`templateId + noticeNumber + modifiers`) instead of `noticeNumber` alone so freeze ticks, `▶ 동결점`, and modifier chips never go stale.
4. **[P0] Fix `dimensional_slicer` Artifact (`field.png`):** Replace the untextured solid square `BoxGeometry` in `Effects.ts:111-112, 961-968` with a radial-faded circular laser disc + crisp glowing rim (and/or oblique cut orientation) so no faint tilted translucent square ever appears behind the body.
5. **[P1] Fix Right Drawer Usability at 720p (`v6_07`, `v6_08`, `v6_13`):** Reclaim HUD/toolbar pixels to lift `.drawer-pane` from `29vh` to `~38–40vh` (maintaining `>= 70%` unobstructed viewport); replace Bay's 40-box slot grid with a 1-line meter and surface `유전자 병합` above the fold; compact Policies header/filters so card #1 + `결재` button are immediately visible; balance the 5-tab `.drawer-tabs` grid.
6. **[P1] Fix Medal Claim Affordance (`v6_09`):** Style claimable medal buttons as `.primary` gold CTAs + highlight claimable cards, show unclaimed badge count on the `공로 훈장` tab, and bottom-align card buttons in `.entry`.
7. **[P1] Showcase New 3D GLBs (`v6_03`, `v6_05`, `v6_06`, `field.png`):** Raise `seismic_thumper`, `nanite_hive`, `entropy_inverter` scale from `size / 18` to `size / 11` (`EntityRenderer.ts:84`); raise `reality_shredder` scale from `size / 21` to `size / 11` with a `0.35s` release fade-out (`Effects.ts:393, 1085`).
8. **[P1] Polish T7–T10 3D Readability:** Tilt `wormhole_throat`'s bore toward the default camera with luminous portal rings; slightly increase `virgo_cluster` node separation so golden bridges read; enable `emissive` on `VoxelMesh.ts:253` `filament` material; keep unfrozen T8–T10 fluids/gases translucent.
9. **[P1] De-Clutter Speech Bubbles (`v6_04`, `v6_06`):** Deduplicate simultaneous speech lines, cap to 2–3 well-spaced bubbles (`12px` gap), and layer credit/crit labels above bubbles (`z-index: 3`).
10. **[P1] Fix `1600px+` Toolbar Wrapping (`styles.css:1160`):** Replace hardcoded `.toolbar { width: 935px }` with `width: max-content; max-width: 94vw`.
11. **[P2] Final Polish Pass:** Punch up `crit:hit` typography/ring scaling, fix `ContractBoard.ts` SVGs (`binary_system`, `ringed_megagiant`), remove `.modal-back` overflow on `v6_01`/`v6_10`, match Ending button heights (`v6_12`), and refine `archive_cube` / `Telemetry` / `Prestige` micro-details.
