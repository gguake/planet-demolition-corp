# 행성철거공사 (Planetary Demolition Corp.) — Visual, UX & Indie-Product QA Audit

- **Auditor Role**: Cozy Indie Game Art Director & UX Reviewer
- **Scope**: Visual inspection of all 13 gameplay screenshots (`qa_screenshots/01_intro_notice.png` .. `10c_guide.png`), 3D asset renders (`assets/renders/asset_sheet.png`, `warning_buoy_preview.png`), and source audit of `src/ui/*`, `src/render/*`, `src/world/*`, `src/entities/*`, and `src/data/*`.

---

## Overall Visual & UX Rating: **6.8 / 10**

| Pillar | Score | Summary |
| :--- | :---: | :--- |
| **Cozy Indie Identity & Bureaucratic Charm** | **8.5 / 10** | Warm parchment notices, tilted stamps, emblem badge, and deadpan Hitchhiker-style Korean copy feel genuinely handcrafted and sellable. |
| **3D Asset Craft (`asset_sheet.png`)** | **8.5 / 10** | Chunky, beveled, toy-diorama Blender models (`Slave Robot`, `Demolition Barge`, `Dyson Cooler`, 6 `Alien` types) have irresistible indie appeal. |
| **In-Game 3D Diorama Readability** | **5.5 / 10** | Undercut by the demolition barge clipping into every celestial body, tiny/sunk placed entities, depth-sorting mud on translucent fluids, and chalky/unlit stars. |
| **HUD, Modals & UX Polish** | **6.5 / 10** | Good 75–82% 3D viewport dominance and clean color hierarchy, but hurt by stacked/unreadable speech bubbles, compressed log-scale thermometer ticks, bright OS scrollbars, and generic contract card previews. |

### Cozy Indie Vibe Assessment
The game **already has a winning, sellable indie soul**. `01_intro_notice.png` and `10b_receipt.png` look like a polished Steam Next Fest standout: warm cream stationery (`#fff8e7`) against twilight navy (`#1d2340`), construction-amber accents (`#f5b700`), hazard stripes, and dry Korean civil-service humor (`src/data/flavorText.ts`) that lands every single joke without feeling over-written or machine-translated. Likewise, `asset_sheet.png` proves the 3D toy-voxel art direction is cohesive and adorable.

However, **the in-game 3D scene currently fails to showcase that craft**. Players barely see their adorable robots, aliens, cryo towers, or Dyson coolers because they are too small or half-sunk into voxels; the giant yellow barge photobombs and clips into the top-right edge of every single planet and star; speech bubbles pile into unreadable stacks; and Tier 3–6 spectacles (gas giants, stars, spiral galaxies) lose their magic to flat/muddy shading and translucent box-overlap artifacts. Fixing the P0 and P1 issues below will bridge the gap from "promising prototype" to **8.5+/10 shippable cozy indie gem**.

---

## P0 — Critical Defects

### P0-1. Demolition Barge Severely Clips Into Celestial Bodies & Collides With the Right Drawer
- **Screenshots**: `02_tier1_asteroid.png`, `03_chain_bombs_robots.png`, `04_tier2_ocean_cities_cryo.png`, `05_aliens_abduction_magma.png`, `06_tier3_gas_giant_rings.png`, `07_tier4_star_dyson.png`, `07b_yellow_star.png`, `08_tier5_star_system.png`, `09_tier6_galaxy_bypass.png`
- **Code Locations**: `src/render/Effects.ts:298-310`
- **Observation**:
  - In **every single gameplay screenshot (`02`–`09`)**, `demolition_barge.glb` overlaps or directly penetrates the upper-right quadrant of the target celestial body (`02` bows straight into asteroid voxels; `03` looms huge across the top-right third of the asteroid; `06` intersects the planetary ring; `08` sits directly over the asteroid belt; `07`/`07b`/`09` cut into the star/galaxy silhouette).
  - When `현장 단말기` is open (`03`, `05`, `06`), the barge's stern/crane clips directly *behind* the drawer panel.
  - Because `barge.position` is placed along `-cameraDirection` at `dist = min(size * 1.4, r * 0.63)` (only `37%` of camera distance away from the lens) with unscaled model size and narrow screen offsets (`0.17..0.26` across, `0.16..0.20` up), it projects oversized on Tier 1 asteroids and hovers right in front of the playable target instead of framing it from safe orbital distance.
  - `warning_buoy.glb` uses fixed world offsets (`-1.3` up, `+2` across) relative to the barge (`Effects.ts:306-310`), causing inconsistent relative spacing across Tier 1 (`size=15`) vs Tier 6 (`size=31`).
- **Recommended Fix**:
  - Anchor the barge and buoy in **safe peripheral orbit outside the celestial body's bounding sphere** (e.g., at radius `~size * 0.85..1.05` on the upper-left or top-right margin, or scaled proportionally to `size` and pushed horizontally clear of both the body silhouette and the open right drawer).
  - Orient the barge cleanly at a charming 3/4 side profile facing toward the planet (like `asset_sheet.png` #06) instead of pitching nearly top-down into the planet edge.

### P0-2. Floating Speech Bubbles Stack Directly On Top of Each Other & Lack Backside Occlusion
- **Screenshots**: `03_chain_bombs_robots.png`, `04_tier2_ocean_cities_cryo.png`, `05_aliens_abduction_magma.png`, `08_tier5_star_system.png`
- **Code Locations**: `src/ui/SpeechBubbles.ts:30-42`, `src/ui/styles.css:1102-1122`, `src/render/Effects.ts:368-380`
- **Observation**:
  - In `03_chain_bombs_robots.png`, three robot bubbles at the bottom of the asteroid pile directly on top of one another, truncating `"연산 능력의 0.0001%면 충분하..."` and `"...어지겠네요. 저처럼."` behind `"근로계약서는 받은 적이 없습니다."`.
  - In `05_aliens_abduction_magma.png`, `"여긴 열이 싱싱하네"` collides with `"후루룩."`, and floating `"+6"` credit text collides behind `"이 돌, 우리 집 뒷산이랑 닮았네요."`.
  - In `08_tier5_star_system.png`, four bubbles on the inhabited planet form an illegible 4-layer stack.
  - In `04_tier2_ocean_cities_cryo.png`, `"한 삽 뜰 때마다 고향 생각이 나요."` floats over bare ice with no visible speaker because `worldToScreen` does not check whether the entity is on the camera-facing hemisphere (`dot(e.up, toCamera) > 0`), so entities on the far side of the planet still emit foreground bubbles!
- **Recommended Fix**:
  - Cull or dim bubbles whose speaker is occluded behind the planet (`dot(e.pos - bodyCenter, cameraPos - e.pos) < 0` or raycast occlusion against the voxel grid).
  - Add a lightweight screen-space AABB repulsion pass (nudge overlapping bubbles vertically/horizontally by 8–12px apart, or enforce a minimum screen-space distance when spawning/updating bubbles) and clamp bubbles within viewport bounds (below HUD, above toolbar, left of open drawer).
  - Give floating credit labels (`Effects.ts:99-100`) a lower `z-index` or subtle vertical offset so they don't clash with speech bubbles.

### P0-3. Placed 3D Entities (Robots, Aliens, Bombs, Cryo Towers, Dyson Coolers) Are Too Tiny, Unreadable, or Sunk Into Voxels
- **Screenshots**: `03_chain_bombs_robots.png`, `04_tier2_ocean_cities_cryo.png`, `05_aliens_abduction_magma.png`, `06_tier3_gas_giant_rings.png`, `07_tier4_star_dyson.png`, `07b_yellow_star.png`
- **Code Locations**: `src/render/EntityRenderer.ts:18-35, 99-119`, `src/world/Surface.ts:21-26`, `src/entities/EntitySystem.ts:127, 134`
- **Observation**:
  - The charming models from `asset_sheet.png` are almost invisible in actual gameplay!
  - In `03_chain_bombs_robots.png` (supposedly showing chain bombs and robots), only a single tiny dark upside-down silhouette at 6 o'clock and an orange sliver on the left rim can be spotted.
  - In `04_tier2_ocean_cities_cryo.png`, cryo towers are reduced to tiny stubby feet barely poking off the bottom silhouette.
  - In `05_aliens_abduction_magma.png`, the purple `alien_entropy` models are half-submerged inside orange magma cubes.
  - In `07_tier4_star_dyson.png` and `07b_yellow_star.png`, the `dyson_cooler` (hardcoded `pose.scale = 1.3` on a 25-voxel-wide star!) is completely lost — only a 4-pixel grey nub peeks out near 11:30 on `07b_yellow_star.png`.
  - **Root causes**:
    1. `EntityRenderer.ts:23,28` shrinks robots, aliens, and bombs (`scale *= 0.8`), and `dyson_cooler` stays fixed at `scale = 1.3` regardless of `grid.size` (`15`..`31`).
    2. `Surface.ts:25` lands entities at `offset(p, radialUp, 0.5)` from the voxel center. Because a unit cube extends up to `0.866` units along diagonal corners, radial `0.5` embeds entities into voxel corners whenever `radialUp` is not axis-aligned. Furthermore, `AssetLoader.ts` does not normalize GLB pivot origins to `minY = 0` (`Box3`), so any centered mesh sinks halfway into the ground.
- **Recommended Fix**:
  - Normalize every loaded GLB in `AssetLoader.preloadAll` so its bounding-box bottom rests cleanly at `y = 0` and its reference height is standardized.
  - Compute surface offset along `e.up` using the voxel's support distance `0.5 * (|ux| + |uy| + |uz|)` (exact half-extent of a unit cube along unit vector `u`!) so feet ALWAYS rest flush on voxel corners/faces with zero clipping.
  - Scale entity visibility gracefully with `grid.size` (e.g., `baseScale * (1 + (grid.size - 15) * 0.04)` for units, and make `dyson_cooler` dramatically larger — e.g., `scale 3.0–4.5` or an orbiting ring halo with visible cooling beams — so Tier 4/5 megastructures feel truly monumental!).

---

## P1 — High-Impact Visual & UX Defects

### P1-1. Stars Look Chalky/Matte Instead of Luminous, and Frozen Blue Supergiant Reads as a Plain White Snowball
- **Screenshots**: `07_tier4_star_dyson.png`, `07b_yellow_star.png`
- **Code Locations**: `src/render/VoxelMesh.ts:19-25, 118-135`, `src/data/celestialBodies.ts:1320-1323`
- **Observation**:
  - In `07b_yellow_star.png` (`5,165 K`, unfrozen), `stellar_plasma` uses `MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false })`. Without bloom, a radial corona sprite, or surface granulation contrast, it reads as a flat, semi-transparent mustard-yellow plastic ball with faint internal overlapping cube faces.
  - In `07_tier4_star_dyson.png` (`blue_supergiant` cooled to `50.7 K`), the frozen surface turns `#e3efff` lerped `0.22` toward `#c9f9ff` in matte `roughness: 0.78` opaque shading — losing all blue-supergiant identity and looking like a flat grey-white styrofoam sphere.
- **Recommended Fix**:
  - Render unfrozen plasma/stars with an **opaque emissive-bright core** (`depthWrite: true`, warm/cool core-to-limb color variation) paired with a soft **billboarded radial corona glow sprite** behind the star (`AdditiveBlending`, subtle pulse) and a soft scene point light.
  - Give `blue_supergiant`'s `frozenColorHex` a richer glacial cerulean (`#7ec8ff` / `#62b2ff`) and lower `roughness` (e.g. `0.32–0.42`) or subtle crystal specular on frozen fluid voxels so frozen stars look like **faceted sapphire/amber ice glass** ("항성 유리") rather than chalk.

### P1-2. Frozen Ocean World (`Gaia-III`) Loses Continent, Ocean & City Readability
- **Screenshots**: `04_tier2_ocean_cities_cryo.png`
- **Code Locations**: `src/data/materials.ts:484-499, 583-597`, `src/render/VoxelMesh.ts:118-124`, `src/world/BodyGenerator.ts:192-200, 346-349`
- **Observation**:
  - At `255 K` (just below water's `273.15 K` freeze point), the entire 68% ocean turns pale ice-white (`#d6f1ff` + `#c9f9ff` lerp) directly underneath pale-cyan `air` cloud cubes (`#a9d8ff`). Continents, pastel voxel cities (`city_block`), and ocean merge into a single bleached pale-grey-white mass; only a handful of green/grey squares and 2 tiny pastel blocks at the bottom rim remain legible.
- **Recommended Fix**:
  - Separate luminance/saturation between **frozen ocean** (crisp translucent-looking glacial turquoise/cerulean `#6ec9ee`), **polar caps** (bright white snow `#f4fbff`), and **continents** (vibrant cozy meadow green `#6fd17e` + warm tan shores).
  - Make `air` atmosphere voxels noticeably smaller/softer (e.g. lower opacity `0.22–0.28` or slightly inset/cloud-tuft scale `0.85`) and increase city tower height/warm window brightness slightly so cities clearly read as charming miniature towns on the continents.

### P1-3. Translucent Fluid Voxels Show Muddy Internal Box-Overlap Artifacts (`Gas Giant`, `Star System`, `Galaxy`)
- **Screenshots**: `06_tier3_gas_giant_rings.png`, `08_tier5_star_system.png`, `09_tier6_galaxy_bypass.png`
- **Code Locations**: `src/render/VoxelMesh.ts:12-25, 62-74`, `src/render/Effects.ts:72, 350-359`, `src/data/celestialBodies.ts:1515-1598`
- **Observation**:
  - `VoxelMesh.ts:12-18` renders all unfrozen fluids (`hydrogen_helium`, `water`, `magma`, `nebula_gas`, `dark_matter`) with `transparent: true, opacity: 0.55, depthWrite: false` inside a single unsorted `InstancedMesh`. Every exposed cube's back and side faces bleed through neighboring cubes, creating noisy grid ghosting on the Jupiter bands (`06`), blurring the tiny planets in the star system (`08`), and muddying the spiral galaxy (`09`).
  - On `09_tier6_galaxy_bypass.png`, the central supermassive black hole (`event_horizon`) is completely buried inside beige bulge cubes (invisible!), and the `hyperspace_bypass` corridor (`Effects.ts:72`) renders as a flat, muddy olive-yellow translucent slab with no road/lane detail.
- **Recommended Fix**:
  - Render dense fluids (`magma`, `hydrogen_helium`, `stellar_plasma`) with `depthWrite: true` and higher opacity (`0.88–0.95`) — or a two-pass depth prepass for the `fluid` batch — so only the frontmost cozy-beveled surface reads cleanly while keeping a distinct glossy/wavy sheen vs crisp opaque frozen solids!
  - On `spiral_galaxy` (`09`), expose or clear a small inner eye around the central `event_horizon` with bright warm-orange `accretion_disk` voxels framing a jet-black core, and upgrade the `hyperspace_bypass` preview mesh with glowing yellow edge rails / chevron lane lines instead of a flat solid box.

### P1-4. Contract Board Card Previews Show Identical Ringed Spheres for Ringless Asteroids
- **Screenshots**: `10a_contract_board.png`
- **Code Locations**: `src/ui/ContractBoard.ts:57-59`, `src/ui/styles.css:917-965`
- **Observation**:
  - All three Tier 1 contracts (`탄소질 C형 소행성`, `규산염 S형 소행성`, `탄소질 C형 소행성`) are ringless potato-shaped asteroids, yet every card displays a smooth banded planet **with a dashed planetary ring (`.orbit`)** in the exact same beige tier color (`COSMIC_TIERS[t.tier - 1].accentHex`).
- **Recommended Fix**:
  - Pass `t.archetype` (e.g. `data-archetype="asteroid"`) and a body-specific palette (primary + secondary material colors from `t.structure` / `paletteOverrides`) to `.survey-art`.
  - Hide `.orbit` when `t.hasRingsChance === 0`; render archetype-accurate miniature CSS/SVG silhouettes (craggy irregular asteroid silhouette for `asteroid`, bilobed comet with tail for `comet`, continents/lava cracks for T2 planets, ringed orb for `gas_giant`, radiant star for `star`, mini orrery for `star_system`, spiral swirl for `galaxy_spiral`).

### P1-5. Kelvin Thermometer (`현장 온도`) Scale Compresses Tier 2–5 Freeze Ticks Into the Right Edge & Overflows With CMB Banner
- **Screenshots**: `02_tier1_asteroid.png`, `04_tier2_ocean_cities_cryo.png`, `06_tier3_gas_giant_rings.png`, `07_tier4_star_dyson.png`, `07b_yellow_star.png`, `08_tier5_star_system.png`, `09_tier6_galaxy_bypass.png`
- **Code Locations**: `src/ui/Hud.ts:94-97, 105-123`, `src/data/balance.ts:70`, `src/ui/styles.css:330-374, 1311-1339`
- **Observation**:
  - `Hud.ts:95-96` maps temperature logarithmically against the global `MIN_TEMPERATURE_K = 0.001` (`balance.ts:70`) on **every** tier. Consequently:
    - On `04_tier2_ocean_cities_cryo.png` (`288 K`), the `273 K` water tick sits at **99.6%** and `63 K` air sits at **88%**, cramming both ticks against the right edge.
    - On `07_tier4_star_dyson.png` (`11,500 K → 50.7 K`), cooling a star by **99.5%** only drops the bar from 100% to ~67%, still looking warm yellow-orange!
    - On `08_tier5_star_system.png`, all 5 freeze ticks pile on top of each other in the right 25% of the bar, making hover tooltips nearly impossible to separate.
    - On `02_tier1_asteroid.png` (`160 K`, all solid), the bar is 100% full cyan-to-red, falsely signaling extreme heat on a chilly 160 K rock.
  - On `09_tier6_galaxy_bypass.png` (`0.325 K`), the `.cmb` warning badge (`열역학 제2법칙 위반 과태료 고지 예정`) juts out below the HUD border (`top: 100%`) over the 3D play area like a detached tooltip.
- **Recommended Fix**:
  - Compute a **site-scoped log floor** for the thermometer: if the site contains `event_horizon` or `dark_matter`, use `MIN_TEMPERATURE_K`; otherwise use `Math.max(1, Math.min(...site.freezeStagesK) * 0.35)` (and for solid-only sites with no freeze stages, show a clean static temperature readout or muted neutral bar instead of a "100% hot" red gradient).
  - Add a crisp **current-temperature indicator pip/needle** on the track and turn each freeze tick cyan/glowing once `tempK <= stageK` so players immediately celebrate crossing each freeze threshold.
  - Anchor the `.cmb` warning cleanly as an inline micro-badge or smoothly tucked pill with proper margin/border so it feels intentional rather than overflowing the HUD frame.

### P1-6. Duplicated Sound/Speaker Icons in Top-Right HUD Navigation
- **Screenshots**: `02_tier1_asteroid.png` .. `09_tier6_galaxy_bypass.png`
- **Code Locations**: `src/ui/Hud.ts:56-70`, `src/ui/UIRoot.ts:40-46`, `src/ui/styles.css:399-422`
- **Observation**:
  - The top-right nav bar displays **two identical speaker icons** (`소리/BGM` with label, then `설정`, `포기`, a divider, and a second unlabeled speaker icon). Visually it reads like a duplicated button bug.
  - Worse, the unlabeled mute button (`UIRoot.ts:40-46`) only mutes `sfxVolume`, leaving `music` (BGM) playing!
- **Recommended Fix**:
  - Remove the redundant `소리/BGM` top-level nav button (keep audio controls inside `설정`, or place a single clearly styled master mute toggle with an explicit muted-X SVG icon right beside `설정`), and have quick-mute silence both SFX and BGM (or label it clearly).

### P1-7. Bright Default Browser Scrollbars Clash With Dark Navy Panels
- **Screenshots**: `03_chain_bombs_robots.png`, `05_aliens_abduction_magma.png`, `06_tier3_gas_giant_rings.png`, `10c_guide.png`
- **Code Locations**: `src/ui/styles.css:603, 705, 972`
- **Observation**:
  - Stark bright-white OS scrollbars run down the right side of the dark navy `현장 단말기` drawer (`03`, `05`, `06`) and `은하 도감` modal (`10c_guide.png`), breaking the cozy handcrafted look.
- **Recommended Fix**:
  - Add `color-scheme: dark;` to `:root` (and `color-scheme: light;` to `.paper`), plus `scrollbar-color: rgba(245, 183, 0, 0.4) rgba(11, 15, 32, 0.35);` and matching `::-webkit-scrollbar` styles (`width: 6px`, rounded amber-tinted thumb, transparent track).

### P1-8. Drawer Pane Truncates Cards Mid-Button & Shows Raw 3-Decimal Stat Floats
- **Screenshots**: `03_chain_bombs_robots.png`, `05_aliens_abduction_magma.png`, `06_tier3_gas_giant_rings.png`
- **Code Locations**: `src/ui/styles.css:599-604`, `src/ui/Shop.ts:54-55`, `src/ui/Toolbar.ts:82`
- **Observation**:
  - `.drawer-pane` caps height at `clamp(205px, 40vh, 440px)`, leaving large unused space below it while awkwardly slicing the `행성에 투하` button in half (`05`), cutting `다연발 기폭기` mid-line (`03`), and cutting `초고압 철 핵` mid-row with no scroll-fade cue (`06`).
  - Upgrade previews in `03_chain_bombs_robots.png` print raw 3-decimal floats (`위력 19.929 → 26.904`) via `Number(v.current.toFixed(3))` (`Shop.ts:54-55`), which feels debuggy rather than cozy.
- **Recommended Fix**:
  - Increase `.drawer-pane` max-height to `clamp(240px, calc(100vh - 250px), 540px)` and add a subtle bottom gradient fade mask when scrollable.
  - Format stat previews cleanly by magnitude (e.g., `>= 10` → 1 decimal or integer; `< 10` → max 2 decimals).

### P1-9. Toolbar Price Formatter Breaks on Non-Integer Costs >= 1,000 & Red Prices Show on Locked Tools
- **Screenshots**: `02_tier1_asteroid.png`, `09_tier6_galaxy_bypass.png`
- **Code Locations**: `src/ui/dom.ts:70-72`, `src/ui/Toolbar.ts:113-125`, `src/ui/styles.css:470-490`
- **Observation**:
  - On `09_tier6_galaxy_bypass.png`, tool 8 (`궤도 레이저`) displays `1,369.85 Cr`, overflowing/cramping its 68px slot while neighbors show compact `18.8만 Cr` / `25.9만 Cr`. This happens because `priceLabel(n)` (`dom.ts:70-71`) only calls `formatCredits(n)` when `Number.isInteger(n)`.
  - On `02_tier1_asteroid.png`, locked tools (e.g., `다이슨` requiring 7급) display their credit cost in coral-red (`150 Cr`), competing visually with the lock badge when the player cannot even buy/select the tool yet.
- **Recommended Fix**:
  - Use `formatCredits(Math.round(n))` for `n >= 100` in `priceLabel(n)` (keep 2 decimals only for small fractional per-tick laser rates `< 100`, e.g., `0.25 Cr`, `8.75 Cr`, `22.26 Cr`).
  - For locked tools (`data-locked="true"`), replace the credit cost row with `면허 N급` (or keep it muted neutral grey instead of coral-red) and dim the card opacity slightly so unlocked tools pop cleanly.

---

## P2 — Polish & Charm Enhancements

### P2-1. Compendium (`은하 도감`) Material Formula Chips Have Low Contrast for Dark Materials & Lack Visual Swatches
- **Screenshots**: `10c_guide.png`
- **Code Locations**: `src/ui/Guide.ts:93`, `src/ui/dom.ts:37-41`, `src/ui/styles.css:966-993`
- **Observation**:
  - `Guide.ts:93` applies raw `material.colorHex` directly as the **text color** of the formula `.chip` on a dark `#10152c` card (`현무암` `#6f7f96` is already dim in `10c_guide.png`; `carbonaceous_chondrite` `#5b5566`, `dark_matter` `#5a4fb0`, and `event_horizon` `#120a24` become virtually unreadable!).
- **Recommended Fix**:
  - Render a charming **colored rounded-square voxel swatch** (`12×12px` with subtle bevel/border) next to the specimen name or inside the chip, and keep formula text a consistent crisp high-contrast color (`#dfe5f5`).

### P2-2. Receipt Polish: Avoid `−0 Cr`, Vary Rubber Stamp Rotations & Unify "계약 게시판" Copy
- **Screenshots**: `10b_receipt.png`, `01_intro_notice.png`
- **Code Locations**: `src/ui/Receipt.ts:32, 38-47`, `src/data/flavorText.ts:620-704`, `src/ui/styles.css:857-866, 1014-1021`
- **Observation**:
  - `10b_receipt.png` is gorgeous, with three tiny rough edges:
    1. `소모품 사용료` shows `−0 Cr` when zero spend occurred (`Receipt.ts:32`); display `0 Cr` without a minus sign when `r.consumableSpend === 0`.
    2. All three stamps (`철거 완료`, `공기 단축`, `주민 통지 완료`) share the exact same rigid `-5deg` CSS tilt even though `flavorText.ts:620` already defines bespoke `rotationDeg: [min, max]` per stamp! Applying each stamp's rotation (and subtle top offset jitter) will make them look truly hand-stamped.
    3. The CTA button says `"다음 계약 보드 열기"` (loanword `보드`) whereas the board itself is `"철거 계약 게시판"` (`10a_contract_board.png`); changing it to `"다음 계약 게시판 열기"` keeps the Korean civil-service voice 100% pure.
  - On `01_intro_notice.png`, `.notice-seal` (`opacity: 0.23`) is almost invisible; raising it to `~0.38–0.42` lets the lovely `bureaucracy_seal.png` artwork read clearly.

### P2-3. Intro Notice Backdrop & Abduction Mode Pill Clarity
- **Screenshots**: `01_intro_notice.png`, `05_aliens_abduction_magma.png`
- **Code Locations**: `src/render/Renderer.ts:49-53`, `src/ui/Toolbar.ts:59-64`, `src/ui/styles.css:514-530`
- **Observation**:
  - `01_intro_notice.png` shows a flat solid `#14182d` void behind the 채용 확정 통지서 instead of the atmospheric painterly nebula (`space_backdrop.jpg`) seen behind `10a`/`10b`/`10c`. Preloading `space_backdrop.jpg` before hiding the loading splash guarantees a cozy first impression on frame 1.
  - In `05_aliens_abduction_magma.png`, the abduction pill (`납치 모드` | `투하 모드` | `그룽코족`) displays the selected species `그룽코족` as bare text next to two mode buttons, making it look like a third unselected button. Adding a vertical divider, a compact species chip (`투하 대상: 그룽코족 ×2`), and a `[Q]` hint clarifies its role immediately.

### P2-4. Diorama Lighting Contrast, Hover Reticle & Star-System Orrery Rings
- **Screenshots**: `02_tier1_asteroid.png`, `03_chain_bombs_robots.png`, `08_tier5_star_system.png`
- **Code Locations**: `src/render/Renderer.ts:54-58`, `src/render/Effects.ts:42-45`
- **Observation**:
  - `HemisphereLight` intensity `1.55` (`Renderer.ts:58`) slightly washes out shading contrast on the shadow hemisphere of asteroids and planets; gently dialing fill down (`~1.05–1.15`) while warming the key light gives the rounded beveled voxels richer tabletop-diorama depth without going dark.
  - The voxel hover wireframe (`Effects.ts:42-45`, thin 1px `#ffedaa`) is subtle on bright icy/metallic surfaces (`02`); pairing it with a soft translucent face highlight (`opacity: 0.14`) makes click targeting feel crisp and tactile.
  - On `08_tier5_star_system.png`, adding gossamer thin orbital guide rings around the central star would elevate the Tier 5 star system into an unforgettable miniature toy orrery.

### P2-5. `warning_buoy.glb` Top Cap Mesh Pinching
- **Screenshots**: `assets/renders/warning_buoy_preview.png`
- **Code Locations**: `assets/models/warning_buoy.glb`
- **Observation**:
  - While charming in silhouette, `warning_buoy_preview.png` exhibits triangulated mesh pinching on its dark-navy upper cap (with a small yellow triangle artifact poking through the cap surface), slightly less crisp than the 12 clean voxel-beveled models in `asset_sheet.png`. Cleaning up that top cap face in Blender will make the entire 13-model roster 100% cohesive.

---

## Korean Copy & Hitchhiker Humor Spot-Check
- **Verdict: Standout Strength (9.0 / 10)**.
- `src/data/flavorText.ts`, `src/data/materials.ts`, and `src/data/celestialBodies.ts` maintain an impressively disciplined deadpan bureaucratic voice across notices, events, robot speech, receipt stamps, and scientific trivia (e.g., `"분류에 이의가 있으면 먼지에게 직접 제기하면 된다"`, `"초광속 여행을 발명하지 못한 것은 주민 귀책 사유다"`, `"우주배경복사는 2.725 K입니다. 그보다 차갑게 만드는 것은 불법이지만 단속 인력이 없습니다"`).
- **Only minor nit**: Replace `"계약 보드"` in `src/ui/Receipt.ts:47` with `"계약 게시판"` for terminology consistency with `ContractBoard.ts:16`, and audit whether unused legacy keys in `UI_TEXT` (`flavorText.ts:843-893`) should either be wired up or pruned so copy edits don't drift.

---

## Suggested Fix Priority Order
1. **Fix Barge Orbit & Scale (`Effects.ts`) + Entity Grounding & Tier-Aware Scaling (`AssetLoader.ts`, `Surface.ts`, `EntityRenderer.ts`)** — instantly transforms every gameplay screenshot (`02`–`09`) by removing clutter/clipping and letting the adorable 3D models shine.
2. **Add Speech Bubble Backside Culling & Screen-Space Collision Repulsion (`SpeechBubbles.ts`)** — immediately restores readability of the game's best humor (`03`, `05`, `08`).
3. **Upgrade Star Glow/Ice Shading & Fluid Depth Rendering (`VoxelMesh.ts`, `celestialBodies.ts`, `materials.ts`)** — makes Tier 2 ocean worlds, Tier 3 gas giants, Tier 4 stars, and Tier 6 galaxies pop with cozy diorama clarity (`04`, `06`, `07`, `07b`, `09`).
4. **Polish HUD & Modals (`Hud.ts`, `ContractBoard.ts`, `styles.css`, `dom.ts`, `Shop.ts`, `Guide.ts`, `Receipt.ts`)** — site-scoped Kelvin thermometer, archetype-specific contract card thumbnails, dark scrollbars, deduplicated mute control, clean stat/price formatting, and voxel swatches in the compendium.
