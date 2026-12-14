# QA Report — 행성철거공사 (Planetary Demolition Corp.)

Independent review pass (Opus) · 2026-12-14 · review only, no game code modified

---

## 0. Scope & method

| Area | What was done |
|---|---|
| Screenshots | Looked at all 13 PNGs in `qa_screenshots/`, plus `assets/renders/asset_sheet.png` and `assets/renders/warning_buoy_preview.png`. |
| Source | Read `src/render/*` (Renderer, VoxelMesh, Effects, EntityRenderer, CameraRig, AssetLoader), `src/world/*` (BodyGenerator, Thermal, damage, Surface, Site, VoxelGrid), `src/tools/**`, `src/entities/*`, `src/ui/*` (ContractBoard, Hud, Shop, Bay, Telemetry, Toolbar, Receipt, Guide, SpeechBubbles, styles.css), `src/audio/AudioManager.ts`, `src/main.ts`, and the `Game.tick` path. |
| Automated suites | `npx tsc --noEmit` → **exit 0**. `node scripts/verify-balance.ts` → **exit 0** (integrity: 32 materials · 17 bodies · 11 tools · 46 upgrades · 16 events). `node scripts/verify-generation.ts` → **exit 0** (estimate vs. actual within ±2.7%). `node scripts/verify-gameplay.ts` → **15/15 PASS**. |
| Ad-hoc probes (scratch scripts, not committed) | (a) GLB bounding boxes for every model. (b) Voxels touching the grid boundary for each template. (c) Credits per voxel at level 0, to find `+0` labels. (d) Telemetry mass estimate compared with real masses. (e) Asteroid cross-section slices. |
| `dist/index.html` | 1.45 MB single file. All **13 GLBs inlined** as `data:model/gltf-binary` and every image inlined. No external `src`/`href`/`url()` references; the only `http://` strings are the XHTML/SVG namespaces. The `"../assets/models/*.glb"` strings are just `import.meta.glob` keys, not fetches. No `src/` file is newer than `dist/index.html`, so the build is current. ✅ |

---

## 1. Overall assessment

**Readiness score: 7.0 / 10**, a solid vertical slice with sound systems. The 3D presentation of a few hero mechanics is not yet sellable.

**What already works**
- **Systems.** The simulation is deterministic, fixed-step and well tested. All 11 tools, all 6 alien traits and all 6 tiers are implemented end to end, and `verify-gameplay` exercises each of them.
- **Progression.**
  - Standard route: **22:44**, licence 12.
  - Alternate shuffled route: **20:36**, licence 12.
  - Every tier is cleared on both routes, with no dead tier and no softlock.
  - Galaxy completion needs the Hawking freeze (licence 11). That upgrade becomes available exactly when T6 unlocks (`T6 · 11급`), so the chain closes.
- **Comedy and tone.** The 철거 notice, the 은건교 고시 numbers, "추신: 철거 계획은 인근 민원실에 50년간 공람되었으므로…", the receipt stamps (`철거 완료 / 공기 단축 / 주민 통지 완료`) and the alien one-liners ("산재 보험은 되나요?", "퇴직금은 무슨 화폐로 주나요?") land squarely in Hitchhiker's-Guide bureaucratic deadpan.
- **Look.** The paper/ink UI palette is cosy and consistent. The voxel art direction (rounded voxels, pastel palette, soft hemisphere lighting) is charming, and the effects are not harsh AAA spectacle.
- **Assets.** The asset sheet is high quality: 12 cute, readable, on-brand low-poly models plus the buoy.

**What holds it back** (details below)
1. **Hero objects are invisible or unreadable in play.**
   - The **Dyson siphon** is a flat 2.3 × 0.23 ring at scale 1.3 on a 27-voxel star, so it disappears edge-on.
   - The **cryo tower** is 1.6 voxels tall and ice-white on frozen white terrain.
   - Robots and aliens are 0.5–0.9 voxels.
   - None of the cooling devices appears in screenshots 04, 07 or 07b, even with the tool selected.
2. **The barge covers the body's top-right edge** in all 9 site screenshots. It sits between the camera and the body, and at minimum zoom it physically clips into the body.
3. **Unfrozen stars do not read as stars.** Plasma is a flat, unlit, 83%-opaque yellow with no glow, halo or corona (07b, 08). Frozen stars are a uniform golf-ball white (07). Frozen water, methane and plasma all collapse to the same pale cyan-white.
4. **Speech bubbles overlap** and become unreadable (03, 05, 08). There is no screen-space de-collision.
5. **Contract card art is the same ringed planet for every body type** (10a: three ringed "Saturns" for C/S-type asteroids). This is misleading.
6. **Small readability bugs:** floating `+0`, receipt `−0 Cr`, telemetry composition in catalogue order rather than by share, and default light scrollbars on dark panels.

**No P0 (blocking) defects were found.** The compile and all three suites are green, there is no crash path in the reviewed code, and the progression math closes.

---

## 2. P0 — Critical / blocking

**None confirmed.**

Closest-to-P0 risks, all rated P1 below:
- P1-1: the Dyson/cryo devices are practically invisible.
- P1-8: there is no in-game guidance when a galaxy reaches 92% but the black hole still blocks completion. A player who skipped `dyson_hawking` sees a stuck contract with only a small `🔒 블랙홀` chip to explain it.

---

## 3. P1 — Major polish / visual / UX bugs

### P1-1 · Dyson siphon is effectively invisible on stars (07, 07b)
- **Evidence.** `dyson_cooler.glb` measures **2.30 × 0.23 × 2.30** (a flat ring). `EntityRenderer.ts:30-35` forces `pose.scale = 1.3`, which ignores `e.scale`, and orbits it by only 0.28 units. `EntitySystem.ts:127` hovers it `DYSON_HOVER_HEIGHT = 2` voxels above the clicked face. On a 27-voxel star that gives a 3-unit-wide, 0.3-unit-thick ring, seen nearly edge-on from the default polar angle of 68°. Screenshots 07 and 07b show no device at all.
- **Impact.** The single most comedic, sellable object in the game ("we built a Dyson sphere to *cool* a star so we can *mine* it") cannot be seen.
- **Fix.**
  - Scale to the body, not to a constant. For example, in `entityPose`, `pose.scale = siteRadius * 0.55` (pass the radius in via the render context).
  - Alternatively, render a *second*, decorative instance: a ring centred on `gravityCenterAt(pos)`, radius ≈ 1.25 × body radius, tilted toward the camera, slowly rotating.
  - Keep the gameplay emitter where it is.
  - Add an emissive cyan material (`emissive: 0x6fd6c8, emissiveIntensity: 0.6`) and a subtle additive "frost halo" sprite.

### P1-2 · Cryo tower is too small and camouflaged on frozen terrain (04)
- **Evidence.** `cryo_tower.glb` is **0.99 × 1.58 × 0.89**. It is placed at scale 1 (`EntitySystem.ts:125-127`), and its materials are ice/white/frost. On the 23-voxel ocean world it is about 1.6 voxels tall and white-on-white. Screenshot 04 has `냉각탑` selected and no tower visible.
- **Fix.**
  - Scale to about 2.2 (`EntityRenderer.entityPose`: `else if (e.kind === 'cryo_tower') pose.scale = 2.2`).
  - Give the base a dark navy/yellow hazard collar, which the GLB already has. Keep that, but do not tint the whole model.
  - While active, draw a persistent translucent aura sphere with radius `auraRadius`. Reuse `Effects.ghost` with a pulsing opacity of 0.06–0.10 so players see the local-cold zone.
  - Add a few drifting "snow" particles from the cap.

### P1-3 · Demolition barge covers the body's limb and clips into it when zoomed in (02, 03, 04, 05, 06, 07, 07b, 08, 09)
- **Evidence.** `Effects.ts:298-305`:
  - `dist = min(size*1.4, |cam|*0.63)` places the barge on the camera→origin line, between the camera and the body.
  - The lateral offset is only `viewSpan*(0.08…0.26)`.
  - At the default zoom (1.9·size) the barge lands at about 14° off-axis, while the body's angular radius is about 15°. So it is always drawn over the top-right of the body.
  - At minimum zoom (`CameraRig.ts:128`, `0.7·size`), `dist = 0.44·size`. That is inside the radius of most bodies (≈0.41–0.43·size plus the barge's 2.8-unit length), so there is real 3D intersection.
- **Side effects.**
  - Picking (`Renderer.pick` → `pickVoxel`) ignores the barge, so clicks on the barge mine an invisible voxel behind it.
  - The open 현장 단말기 drawer (top-right, `styles.css:547-556`) covers the barge and buoy. The buoy peeks out at the drawer's edge in 06.
- **Fix.**
  - Place the barge in the plane through the origin perpendicular to the view, outside the silhouette. For example: `pos = across * (R*1.35 + 1.6) + up * (R*0.55)`, where `R` = body radius, or `size*0.5` for systems and galaxies. Optionally add a little `-cameraDirection * R*0.3` so it sits slightly in front.
  - Clamp so that `|pos| ≥ R + 2.5` at every zoom level.
  - Consider the upper-left quadrant so the right-hand drawer never covers it.
  - Add the barge to a "UI-blocking" raycast. If the cursor ray hits the barge first, show a tooltip ("철거 바지선 — 클릭 불가") instead of mining through it.

### P1-4 · Unfrozen stars look like flat yellow discs; frozen fluids share one colour (07, 07b, 08)
- **Evidence.**
  - `VoxelMesh.ts:19-25`: the plasma "glow" batch is `MeshBasicMaterial` at opacity 0.83 with `depthWrite:false`, with no bloom, no emissive falloff and no halo.
  - `VoxelMesh.ts:125-126`: the emissive accent is lerped in at only `0.09-0.14`.
  - `VoxelMesh.ts:118-122`: every frozen non-solid voxel uses `frozenColorHex ?? '#d9fbff'`, lerped a further 22% toward `#c9f9ff`.
- **Result.**
  - 5,165 K G2V (07b) and 5,800 K (08) read as matte cheese.
  - A frozen O-type supergiant (07) is an untextured white golf ball, indistinguishable from a frozen ocean (04) or frozen gas.
- **Fix (cheap, no post-processing needed).**
  1. Add a **billboarded additive halo sprite** behind every `role: 'star'`/`main` plasma body. Use a radial gradient texture, scale ≈ 2.6 × radius, colour = `emissiveHex`, opacity proportional to the fraction of plasma voxels still unfrozen. It should fade out as the star is cooled, which is a great "it's working" signal.
  2. Pulse the `glow` colour by `±6%` with a per-voxel phase (use `hashInt(i)` in `write`) for granulation.
  3. Give frozen plasma its own identity: a dark indigo/obsidian "ash" palette (`#3b3f6b → #8b90c9`) with faint cyan crack-lines, via a per-voxel jitter that is stronger than for ice. Then *frozen star ≠ frozen ocean ≠ frozen gas* at a glance. The `event_horizon` material already uses `frozenColorHex: '#2a1b4d'`; apply the same idea to `stellar_plasma` and the other plasmas in `data/materials.ts`.
  4. Keep the frozen-water palette pale cyan, give frozen methane/volatiles a pale lilac, and give frozen gases a frosted peach.

### P1-5 · Speech bubbles overlap and truncate each other (03, 05, 08)
- **Evidence.** `SpeechBubbles.ts:31-40` positions each bubble independently at `entity.pos + up`. `MAX_SPEECH_BUBBLES = 4` (`data/balance.ts:66`) is a global cap with no spatial check.
  - 08: four bubbles stacked into an unreadable pile.
  - 03: "근로계약서는 받은 적이 없습니다." covers "…어지겠네요. 저처럼."
  - 05: "여긴 열이 싱싱하네" is cut by "후루룩."
- **Fix.**
  - In `update()`, collect each visible bubble's rect after positioning. Sort by screen y. For each pair that intersects, push the later one up by `(overlap + 4px)`, and add a thin leader line from the bubble tail to the entity.
  - Alternatively, refuse a new bubble in `EntitySystem.say` (`EntitySystem.ts:100-108`) when another live bubble's *screen* anchor is within about 160 × 44 px. That needs a projected-position callback.
  - Also clamp bubbles inside the viewport (left ≥ 8px, right ≤ innerWidth − 8px) and keep them out of the drawer's and HUD's rects.

### P1-6 · Contract card previews are identical ringed planets for every body (10a)
- **Evidence.** `ContractBoard.ts:58-59` always renders `<i class="orbit"><i class="orb">`. The CSS (`styles.css:917-966`) draws a banded orb with a dashed orbit. Only `variant-(seed%3)` and the tier accent colour vary. In 10a, a C-type and an S-type asteroid both show a Saturn.
- **Fix.** Make a small per-structure SVG generator (≈60 lines) keyed by `template.structure.kind`/`shape`, using `paletteOverrides` and material colours:
  - **potato/bilobed:** a lumpy polygon with 2–3 crater circles.
  - **sphere:** a disc with an ocean/continent blob mask if `ocean`, plus city dots if `inhabited`.
  - **oblate + bands:** striped ellipses, with a ring only if `hasRingsChance > 0`.
  - **star:** a radial-gradient disc plus a corona ring in `emissiveHex`.
  - **star_system:** a central star, 3 orbit ellipses and a dotted belt.
  - **galaxy:** a log-spiral or ring or ellipse in `currentColor` with a dark core dot.

  Keep the existing grid background and notice number. That way the board previews *what you will demolish*, which is also great for the "uselessly detailed survey" joke.

### P1-7 · Floating credit labels show `+0` on the first asteroid (02, 03)
- **Evidence.**
  - `Effects.ts:377` shows `'+' + formatCredits(l.value)`, and `formatCredits` floors (`data/balance.ts:402-410`).
  - **Regolith pays 0.60 Cr/voxel** at level 0 (probe: `asteroid_c`, `asteroid_s` and `comet_nucleus` all have a regolith crust). The very first pickaxe hits of the game therefore pop `+0`.
  - `Effects.ts:143` only gates on `e.credits` being truthy, so `0.6` passes.
- **Fix.**
  - Option 1: show one decimal below 10 (`v < 10 ? v.toFixed(1) : formatCredits(v)`).
  - Option 2: keep accumulating in the label, and only reveal or create the DOM node once `value ≥ 1`.
  - Also enlarge the label (13px `#fff3ab` with a thin shadow is hard to read on pale voxels): 15–16px, weight 800, dark outline `-webkit-text-stroke: 3px #1c2140; paint-order: stroke`, and a little upward ease and scale-pop.

### P1-8 · No guidance when the galaxy is "done" but the event horizon blocks completion
- **Evidence.**
  - `Site.ts:120-125`: completion requires `eventHorizonRemaining() == 0`.
  - `event_horizon` freezes only at 0.01 K, which needs `dyson_hawking` (licence 11, 500,000 Cr, `data/tools.ts:811-819`).
  - The only cues are the HUD `🔒 블랙홀` chip (`Hud.ts:33-34, 90`) and the CMB warning.
  - `grep` finds no toast or event that explains *what to buy*.
- **Fix.**
  - When `progress ≥ COMPLETION_THRESHOLD && eventHorizonRemaining > 0`, emit a one-time toast/popup in the bureaucratic voice, for example: "은하 중심 블랙홀 미철거 — 「호킹 동결 인가」(다이슨 사이펀 개조, 11급) 후 사건의 지평선을 동결하십시오. 미철거 시 준공 검사 불가."
  - Make the lock chip a button that opens Shop → Dyson.
- **Minor perf item.** `Game.tick` calls `isComplete()` every step, and on galaxies that scans all 29,791 cells (`Site.ts:126-131`). Cache the horizon count from `voxel:destroyed` events instead.

### P1-9 · Telemetry "잔존 성분 분석" is not sorted by share; masses are wrong by up to 23 orders of magnitude (06)
- **Sorting.** `Telemetry.ts:33-41` builds rows in `MATERIALS` declaration order. For the Jupiter in 06 the top rows read `레골리스 0.6%`, `브리지마나이트 0.5%`, while H/He (62%) is somewhere below the fold.
  - **Fix:** sort `rows` by `composition[m.id]` descending, re-sorting at a low rate in `update`, and hide anything under 0.05%.
- **Wrong masses.** `Telemetry.ts:6` and `:66` compute mass as Σ(material density) × the tier's voxel volume. Probe results:

  | Body | Shown | Real | Off by |
  |---|---|---|---|
  | Blue supergiant | 9.5e41 kg | ~4e31 kg | ×10¹⁰ |
  | Star system | 8.4e38 kg | ~2e30 kg | ×10⁸ |
  | Galaxies | ~5e65 kg | ~1.5e42 kg | ×10²³ |

  Planets and stars T1–T4 (apart from the supergiant) are plausible. Since "uselessly detailed real astrophysics" is a selling point, an astronomer-player *will* notice this.
  - **Fix:** add a `realMassKg` (and optionally `realRadiusKm`) field to each template in `data/celestialBodies.ts`, and show `realMassKg × remainingVoxels / initialVoxelCount`. Keep the density metric, but for T5/T6 label it "평균 밀도 (성간 매질 포함)" and compute it from real mass over real volume.

### P1-10 · Scrollbars are default light-grey on dark panels (03, 05, 06, 10c)
- **Evidence.** `styles.css:599-604` (`.drawer-pane`), `698-706` (`.modal-back`) and `967-973` (`.catalog`) set only `scrollbar-width: thin`, with no `scrollbar-color` and no `::-webkit-scrollbar` rules. Windows draws a near-white track; the guide's (10c) is especially bright.
- **Fix (global):**
  ```css
  * { scrollbar-color: #f5b70066 transparent; }
  ::-webkit-scrollbar { width: 8px; height: 8px; }
  ::-webkit-scrollbar-thumb { background: #f5b70055; border-radius: 8px; border: 2px solid transparent; background-clip: padding-box; }
  ::-webkit-scrollbar-thumb:hover { background-color: #f5b700aa; }
  ::-webkit-scrollbar-track { background: transparent; }
  ```
  For `.paper` sheets, use a brown ink thumb (`#8a6d3b66`).

### P1-11 · Abduction "투하 모드" has no real bay-slot picker in the toolbar (05)
- **Evidence.**
  - `Toolbar.ts:59-63, 135-137`: the beam mode pill is `납치 모드 | 투하 모드 | <plain span "그룽코족">`. The species name looks like a third button but is inert.
  - There is no count, no trait chip and no way to cycle stacks.
  - To pick a stack you must open 현장 단말기 → 생물 보관함 → "행성에 투하" (`Bay.ts:23-31`).
- **Fix.**
  - Turn the span into a `<button>` with ◀ ▶ (or a popover). It should show the trait-colour dot, the name, `×count` and the slot cost.
  - Bind `Q`/`E` (or the mouse wheel while hovering) to cycle `selectedBayKey`.
  - Disable 투하 모드 with the hint "보관함 비어 있음" when the bay is empty.
  - In the bay drawer, show the slot grid as N filled/empty squares (the capacity is `4 / 4` in 05) instead of only a bar.

### P1-12 · Entities are tiny relative to bodies (03, 04, 05, 08)
- **Evidence.**
  - Alien `sizeVoxels` is 0.6–1.1 (`data/aliens.ts:181-364`), then ×0.8 in `EntityRenderer.ts:23`.
  - Robots are ×0.8 too.
  - On 19–25-voxel planets they are 6–12 px sprites. In 03 the robot and bomb are barely visible orange specks, and in 05 the aliens are hard to find.
- **Fix.**
  - Clamp the minimum rendered size to roughly `max(e.scale*0.8, size/16)` world units, or apply a screen-space minimum.
  - Add a soft contact shadow (a dark ellipse decal under each entity).
  - Optionally add a 1px outline via a back-face-scaled hull.
  - Bombs should blink red/yellow on each `charge:beep` (emissive flash), which also sells "delayed fuse".

---

## 4. P2 — Nice-to-have indie charm polish

| # | Item | Where | Suggestion |
|---|---|---|---|
| P2-1 | **Receipt `−0 Cr` and `0 Cr` rows** (10b) | `Receipt.ts:31-32` | When 0, show `없음` (or `—`) or hide the row. Don't prefix `−` to zero. |
| P2-2 | **"Potato" asteroids are boxy** (02 looks like a crate) | `BodyGenerator.ts:220-226`: `shape: 'potato'` has no code path, and the slice probe shows near-square cross-sections | Add an anisotropic scale for potato (`x/1.25, y/0.85, z/1.0` with a seeded rotation). Raise `lumpiness` to about 0.6. Add 2–3 craters by default for T1. |
| P2-3 | **Bypass corridor preview reads as a flashlight cone** (09) | `Effects.ts:350-358`: a flat yellow box at 25% opacity running toward the camera and cut by the HUD | Use a road look: two dashed yellow edge lines, chevrons scrolling toward the body, and a "공사 중" hazard texture. Clip the length to `2·R` around the body so it doesn't run off-screen. Add a 3-2-1 countdown stamp. |
| P2-4 | **Missing SFX** for robot drop, tower/siphon placement, singularity crusher charge, hyperspace bypass, alien speech blips and successful abduction | `AudioManager.ts:59-76` (the `tool:used` switch handles only drill/bomb/beam/laser) | Add a robot "beep-boop" plus a clunk, a hiss and crystal chime for cryo, a rising sine whoosh for the crusher before its implosion, a Vogon-style bureaucratic brass "ta-da" (3 detuned saws, low volume) for the bypass, and a pitch-randomised 2-note "blip" per speech bubble. |
| P2-5 | **Laser tick SFX** is a 190 Hz saw every tick, which can grate during long holds | `AudioManager.ts:72-74` | Use one sustained looping oscillator while held, with a gentle tremolo, and stop it on `pointerUp`. |
| P2-6 | **Hazard-trim fragment** floats above the collapsed drawer pill and the HUD (02, 04) | `styles.css:228-237`, `560-564` | Hide `::before` when `[data-open='false']`, or inset it inside the rounded border. |
| P2-7 | **Monospace spectral chip** turns `O9.5–B8 Ⅰa` into what reads as `09.5-B8 Ia` (07) | HUD `.code` chip | Use the UI font with `font-variant-numeric: tabular-nums` (or a monospace with a distinct slashed zero). |
| P2-8 | **Locked guide cards** are blank `???` (10c) | `Guide.ts:72` | Add a teaser line, e.g. "T2 해양 행성에서 채취 가능 · 동결 273 K" or "출현: 생물 흔적 12%". It motivates collection and adds jokes. |
| P2-9 | **Shop only shows upgrades for the *selected* tool** | `Shop.ts:21-27` | Add a tool tab row (icons) in the upgrade pane so players can shop without swapping tools. |
| P2-10 | **Juice on voxel break** | `Effects.ts:140-144`: 3 debris cubes, no screen shake, no hit-stop | Give a 1-frame white flash on hit (`FLAG_FLASH` already exists for cryo). Add a tiny camera shake for bombs scaled by `chainDepth`, capped low for cosy feel and respecting `reducedMotion`. Pop a "연쇄 ×N!" stamp that grows with depth (`.chain-banner` exists, so check that it fires per chain step). |
| P2-11 | **Tool variety late game** | `verify-balance` "주력": `orbital_laser` is the main DPS from T3 through T6 on both routes (10/17 contracts); the drill ends at `drill_power 7/30`; crusher and bypass are never the main tool | Give the crusher a niche: e.g. ×3 vs. `dark_matter`/dense cores, or yield bonus on star-system planets. Make the bypass cost-efficient on galaxy disks, e.g. a "도로 개통" yield bonus as a contract-reward multiplier. |
| P2-12 | **Speed-bonus misses on the alternate route** | Alt route: T1 S-type 1:19 vs. a 1:00 target, comet 1:09 vs. 1:00, elliptical galaxy 2:14 vs. 2:00 | Raise the first-contract target to 1:20, or make the onboarding asteroid slightly softer. That is fine for the "intern" joke but keeps the first receipt celebratory. |
| P2-13 | **Barge personality** | `Effects.ts:300-305` | Add a tiny idle crane bob, a blinking beacon, and a "speech" line from the foreman on contract start or completion. The buoy could flash its red lamp in sync with bomb beeps. |
| P2-14 | **Credits label merge region** is in screen pixels, `110×80` (`Effects.ts:276`) | | Fine, but the merged label stays at the *first* voxel's position. Average the positions so it doesn't drift off the work area. |
| P2-15 | **Toolbar recomputes `JSON.stringify(upgradeLevels)` every frame** | `Toolbar.ts:126` | Bump a version counter on `upgrade:purchased` instead. Micro-perf only. |
| P2-16 | **`DamageSource.ignoresFrozenState` is dead** | Set in `tools/actions/mining.ts:14` and never read in `world/damage.ts` | Remove it, or implement it. The tests treat "bypass preserves immunity" as intended, so removing is the safer choice. |
| P2-17 | **Asset previews vs. in-game** | `asset_sheet.png` shows the slave robot with a hard-hat and pickaxe, a cute bomb with a fuse, and the Dyson as a segmented ring; all are excellent | Re-use these turntable renders as tool icons or tooltips in the toolbar hover card (`Toolbar.ts:201-220`), so players connect the tiny in-world object with the cute model. |

---

## 5. Requirement checklist

| Requirement | Status | Notes |
|---|---|---|
| Hitchhiker's comedy, cozy indie vibe | ✅ | Strong writing. Soft lighting, pastel voxels and no harsh effects. |
| Pickaxe + carry | ✅ | `mining.ts swing`: overflow carries along gravity for up to `carryVoxels`. Tested. |
| Drill: wide AoE + depth | ✅ | Cylinder along gravity (single bodies) or the camera (systems/galaxies). The preview cylinder is shown. |
| Bomb: delayed fuse + chain | ✅ | `Charge.ts`: fuse 1.6 s, chain delay 0.12 s, `chainBonusPct`. Tested. Visual feedback is thin (P1-12, P2-10). |
| Slave robot uses pickaxe upgrades, 1 s swing | ✅ | `swingIntervalSec: 1`, power = pickaxe power × `powerMult`, carry inherited. Tested. |
| Cryo tower and Dyson siphon cool fluids before breaking | ✅ logic / ❌ visuals | Global plus aura cooling works (tested). Devices are nearly invisible (P1-1, P1-2). |
| Abduction beam: abduct + redeploy | ✅ logic / ⚠ UX | Works and is tested. Stack picking in the toolbar is weak (P1-11). |
| 6 alien traits | ✅ | intelligent (free miner), entropy_eater (cooler), predator (hunts, frenzy, crystals), lithovore (seeks hardest metal, armour pierce), breeder (mitosis, cap), boomer (swell → blast → chain). All tested. |
| 11 tools | ✅ | All present, hotkeys 1–0 and `-`. |
| 6 tiers asteroid → galaxy | ✅ | 17 templates, 4/4/2/3/1/3. |
| 30-minute progression, no softlocks or dead tiers | ✅ | 22:44 standard, 20:36 alternate. The galaxy needs Hawking (licence 11), which exists. Add guidance (P1-8). |
| Uselessly detailed real astrophysics | ⚠ | Formulas, densities, freezing ladders and trivia are excellent. Telemetry mass is wrong for supergiants, systems and galaxies, and composition is unsorted (P1-9). |
| `dist/index.html` single file | ✅ | 13 GLBs plus all images inlined, no external references, current build. |

---

## 6. Suggested fix order

1. **P1-1, P1-2, P1-12 (visibility of devices and entities).** These carry the most player-facing value, and the core comedy of the "cool the star" mechanic depends on them.
2. **P1-3 (move the barge outside the silhouette).** This affects every frame of play.
3. **P1-4 (star halo and a distinct frozen-plasma palette).** This is what sells T4–T5 screenshots and store capsule art.
4. **P1-5 and P1-7 (bubble de-collision, `+0`).** Small code, big polish.
5. **P1-6 (per-structure card art).** Do this together with P2-8 (guide teasers).
6. **P1-8 to P1-11, then the P2 items.**
