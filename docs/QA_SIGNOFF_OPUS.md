# QA Sign-off — 행성철거공사 (Planetary Demolition Corp.)

> ## Verdict: APPROVED
> Zero P0 and zero P1 blockers remain. The open items below are minor and non-blocking.

Independent final audit (Opus) · 2026-12-14 · read-only on game code. The only build was a separate one written to the scratchpad, so `dist/` was not touched.
Baseline: [`QA_REPORT_OPUS.md`](./QA_REPORT_OPUS.md). That report scored the game 7.0 / 10 with 12 P1 items, 17 P2 items and no P0.

---

## 1. Score

| | Before (v1) | After (v2) |
|---|---|---|
| **Overall readiness** | 7.0 / 10 | **8.8 / 10** |
| Systems / progression | 9.0 | 9.0 (unchanged, still green) |
| 3D readability of hero objects | 4.5 | 8.5 |
| UI / UX polish | 7.0 | 9.0 |
| Astro fidelity (telemetry) | 6.0 | 9.0 |
| Audio | 6.0 | 8.0 |

**Why 8.8.**
- All 12 P1 issues are fixed, and every one I could check against a screenshot looks right in the v2 screenshots.
- The main remaining weaknesses are aesthetic tuning, not defects. The Dyson siphon is now arguably *over*-sized and clips into the star, and the T1 asteroid still reads somewhat crate-like.

---

## 2. Method

- **Screenshots.** I looked at all 14 v2 screenshots: `v2_01` … `v2_10c`, including `v2_07b` and `v2_09b`.
- **Code.** I read the code for every finding: `EntityRenderer`, `Effects`, `VoxelMesh`, `Renderer.pick`, `SpeechBubbles`, `ContractBoard`, `Telemetry`, `Toolbar`, `UIRoot`, `Bay`, `Shop`, `AudioManager`, `BodyGenerator`, `Guide`, `Receipt`, `Game.tick`, `Site`, `VoxelGrid`, `styles.css` and `data/materials.ts`.
- **Automated suites and build.** I re-ran every automated suite and rebuilt the single-file bundle into a scratch directory.

---

## 3. Resolution verification — P1 items

| # | Finding (v1) | Fix found in code | Screenshot evidence | Status |
|---|---|---|---|---|
| P1-1 | Dyson siphon invisible (flat 2.3-unit ring at a fixed ×1.3) | `EntityRenderer.ts:48-53`: `scale = max(3.2, R·0.42)`, hovers `max(2.6, R·0.28)` off the surface, slow yaw and bob. Decorative orbital `halo` group (rim and trim) at `R·1.28` (`:115-127, :202-205`). Emissive ice/aqua parts (`:165`). | **v2_07, v2_07b**: large orange/cyan siphon arrays and a dashed cyan orbital ring are clearly visible. | ✅ Resolved (see note N1) |
| P1-2 | Cryo tower tiny and white-on-white | `:54-57`: `scale = max(2, size/10)` with an `aura` sphere at `auraRadius`. Snow `Points` particles (`:73, :101-102`). Navy/brass collar kept (`:168`). | **v2_04**: two towers with translucent aura discs are readable on the ocean world. | ✅ Resolved |
| P1-3 | Barge covers the body's limb and clips at close zoom; clicks pass through it | `Effects.ts:466-487`: perspective-correct limb calculation, `lateral = max(R·1.28+2, limb+1.65·scale)` on the camera's −X axis, and `clampLength(R+2.6)`. `blocksPick()` (`:219-221`) is used in `Renderer.ts:116-118`, so a ray hitting the barge or buoy returns `null`. | **All 9 site screenshots**: the barge sits on the left, fully outside the silhouette and clear of the right-hand drawer. | ✅ Resolved |
| P1-4 | Stars are flat yellow discs; all frozen fluids share one colour | Additive radial `corona` sprite at `2.6·R`, tinted by `emissiveHex`, with opacity ∝ remaining hot plasma, so it fades as the star cools (`Effects.ts:50-58, 262-268, 496-498`). Glow and dense batches now `depthWrite:true` at 0.95 (`VoxelMesh.ts:30-44`), with per-voxel `hashInt` jitter and pulse. Distinct frozen palettes: water `#6ec9ee`, methane/ammonia `#c4b5f5` (lilac), H/He and nebula `#e8d0ba` (peach), stellar plasma `#5577cc`, horizon `#2a1b4d`. | **v2_07b, v2_08**: warm halo around the G2 V star, which now reads as luminous. **v2_07**: the frozen supergiant is periwinkle, clearly not ocean-cyan. | ✅ Resolved (see note N2) |
| P1-5 | Speech bubbles overlap | `SpeechBubbles.ts:40-75`: back-side culling (dot product of the surface normal and the camera vector), a viewport clamp that respects the HUD, drawer and toolbar rects, and a greedy screen-space placer that tries alternative y slots and hides a bubble if none fits. | **v2_08**: three bubbles stack cleanly with no overlap. **v2_03, v2_04**: single bubbles are fully legible. | ✅ Resolved |
| P1-6 | Every contract card shows the same ringed planet | `ContractBoard.ts:20-85`: per-structure SVG for `star_system` (orbits), `galaxy` (spiral/ring/elliptical by `morphology`), `potato`, `bilobed`, sphere, star and so on, with seeded rotation. | **v2_10a**: lumpy cratered asteroids (S-type green, C-type grey-brown). No Saturns. | ✅ Resolved |
| P1-7 | `+0` credit labels on regolith | `Effects.ts:572`: values below 10 are shown with one decimal. | **v2_02** `+0.6`. **v2_03** `+1.2 / +2.4 / +0.6`. | ✅ Resolved |
| P1-8 | No guidance when a galaxy is ≥ threshold but the black hole blocks completion | `Game.ts:598-605`: a one-time `horizonGuidance` toast (`flavorText.ts:844`) fires when progress ≥ threshold *or* only horizon and dark-matter voxels remain. The HUD `🔒 블랙홀` chip is now a button that opens Shop → Dyson (`Hud.ts:32-34`), and `UIRoot.ts:106` surfaces the Hawking upgrade. **Perf:** `eventHorizonRemaining()` reads the `VoxelGrid.materialCounts` cache, which is O(1) and maintained on set and clear (`VoxelGrid.ts:34-36, 111-122`), instead of scanning 29,791 cells every tick. | **v2_09, v2_09b**: the lock chip is visible next to the progress bar. | ✅ Resolved |
| P1-9 | Telemetry composition unsorted; mass off by up to 10²³ | `Telemetry.ts:60-64`: rows are sorted by share descending, and anything under 0.05% is hidden. `:70`: `realMassKg × remaining / initial`, with `realMassKg` present on all 17 templates. | **v2_06**: H/He 62.1% → metallic H 24.1% → NH₃ → H₂O …, mass 1.90e+27 kg, which is Jupiter. **v2_07**: 4.00e+31 kg, which is correct for a blue supergiant (was 9.5e41). | ✅ Resolved |
| P1-10 | Light default scrollbars on dark panels | `styles.css:1321-1325`: global amber thin scrollbar with a WebKit thumb and transparent track. `.paper` gets a brown-ink thumb. | **v2_03, v2_06, v2_07** drawer and **v2_10c** guide: a slim amber thumb, no white track. | ✅ Resolved |
| P1-11 | No stack picker for abduction drop mode | `Toolbar.ts:63-69, 118, 153`: `◀ ● name ×count ▶` picker with a trait-coloured dot, and `보관함 비어 있음` when empty. `Q` cycles (`UIRoot.ts:277`). `Bay.ts:7-10`: a slot grid of filled and empty squares. | **v2_05**: `납치 모드 | 투하 모드 ◀ ● 블랍비족 ×2 ▶`, and the bay shows `격리 구획 4/4` with four squares. | ✅ Resolved (see note N5) |
| P1-12 | Entities tiny; bombs don't blink | Robots, aliens and bombs use `scale = max(e.scale·1.15, size/14)`. Bombs are snapped to the cube support face (`cubeSupport`, `:46`). Contact shadow is shown only when grounded (`:229-232`). Bombs pulse on a log-countdown curve (`:47`) and have blink materials. | **v2_03**: the robot and bomb are clearly readable on the asteroid. **v2_04, v2_05, v2_06, v2_08**: aliens are readable as characters. | ✅ Resolved |

---

## 4. Resolution verification — high-impact P2 items

| # | Finding | Fix | Evidence | Status |
|---|---|---|---|---|
| P2-1 | Receipt `−0 Cr` | `Receipt.ts:33`: shows `없음` when zero. Stamps use seeded `rotate(...)`. Closing line "이의 신청은 철거된 천체의 관할 민원실로 방문 접수하십시오." | **v2_10b**: `소모품 사용료 없음`. Three stamps are tilted at varied angles. | ✅ |
| P2-2 | Boxy potato asteroids | `BodyGenerator.ts:210-237`: anisotropic potato branch plus craters scaled by the potato's local length. | **v2_02**: irregular, lumpy silhouette with crater bites. | ✅ (see note N3) |
| P2-3 | Bypass preview looks like a flashlight cone | `Effects.ts:67, 117, 155-163, 184+, 499`: road-stripe canvas texture with scrolling offset and side rails. | **v2_09b**: short gold "road slab" with lane chevrons that does not run off-screen. | ✅ |
| P2-4 | Missing SFX | `AudioManager.ts:70-116`: abduction chord, speech blip, robot, cryo and Dyson chimes, crusher, bypass, and cryo-detonation chord. | Code only, since audio can't be checked from screenshots. | ✅ |
| P2-5 | Grating laser tick | `AudioManager.ts:170-201`: one sustained triangle oscillator with an LFO tremolo. It stops on `tool:released` (emitted by `ToolSystem.ts:153`), on `tool:selected` and on `phase:changed`. | Code only. | ✅ |
| P2-8 | Blank `???` guide cards | `Guide.ts:29`: teasers. Unfreezable materials show "첫 표본 한 삽이면 열람 허가!"; freezable ones show "<T> 이하로 식혀 제출하세요." `:98-100`: colour swatch on the formula chip. | **v2_10c**: swatches on unlocked cards, teaser text on locked cards. | ✅ |
| P2-9 | Shop only shows upgrades for the selected tool | `Shop.ts:24-34`: icon tab row (`shop-tools`) that browses any tool. `:21` `statValue` shows clean decimals: 1 decimal at 10 or above, 2 decimals below. | **v2_03**: tool tabs, `위력 6 → 8.1`, `반경 2.2 → 2.55`. | ✅ |
| P2-7 | Spectral chip `O9.5` read as `09.5` | The chip text is unchanged, but it reads as `O9.5–B8 Ⅰa` in v2_07's HUD and telemetry. | v2_07 | ✅ acceptable |

P2-6 and P2-10 to P2-17 were nice-to-haves. I did not re-audit them in detail and they do not affect sign-off.

---

## 5. Build & automated test status

| Check | Result |
|---|---|
| `npx tsc --noEmit` | **exit 0** |
| `node scripts/verify-balance.ts` | **exit 0**: integrity passes (32 materials · 17 bodies · 11 tools · 46 upgrades · 16 events). The final route gets `dyson_hawking 1/1`. |
| `node scripts/verify-generation.ts` | **exit 0**: estimate vs. actual within ±0.71% (yellow star and blue supergiant exact). |
| `node scripts/verify-gameplay.ts` | **exit 0: 16/16 PASS**, up from 15/15. No FAIL lines in any log. |
| Fresh `vite build` (to the scratch dir) | **exit 0**, 1,474.44 kB (gzip 534.84 kB). `vite-plugin-singlefile` inlined the JS and CSS. |
| `dist/index.html` integrity | **Byte-identical** to the fresh build (`cmp`), so `dist` is current. No `src/` file is newer than `dist/index.html`. There is 1 inline `<script>`, and all **13 GLBs** are inlined as `data:model/gltf-binary`. No external `src`/`href`/`url()` references remain; the only `http://` strings are the XHTML and SVG namespaces. ✅ |

---

## 6. Minor non-blocking notes (post-launch polish)

- **N1 · Dyson siphon is now over-scaled.**
  - In v2_07 and v2_07b the arrays cover about a third of the star's face and visibly interpenetrate its lower hemisphere.
  - Several siphons overlap one another, and one extends toward the toolbar in v2_07.
  - Suggestions: cap at about `R·0.32`, push the hover out to at least `R·0.45` from the surface, or fade the model to about 60% opacity once more than one siphon is active.
  - The decorative orbit ring alone already sells "we built a Dyson sphere".
- **N2 · Frozen-plasma palette.**
  - Frozen stellar plasma is `#5577cc`, which is distinct from water. However, `fusion_core_plasma` still freezes to plain `#ffffff`.
  - On the supergiant the light emissive lerp washes the result towards pale periwinkle.
  - The darker "obsidian/ash" look suggested in v1 would read even more as "dead star", but this is optional.
- **N3 · T1 asteroid is still somewhat crate-like.** The silhouette is now irregular, but at 10-ish voxels the rounded cubes still dominate (v2_02). A slight random per-voxel inset or scale (0.92–1.0) on T1 would break up the grid.
- **N4 · Telemetry row wrap.** Long names such as `핵융합 노심 플라스마 · ⁴He²⁺ + H⁺ (p-p chain)` push the percentage onto two lines (`7.5` / `%`) in v2_07. Add `white-space: nowrap` to the value cell.
- **N5 · Stack picker keys.** Only `Q` (forward) is bound. Consider `E` for backward, or wheel-while-hovering, as suggested in v1.
- **N6 · Bubble leader lines.** De-collision works, but displaced bubbles (v2_08) have no tail or leader back to their speaker. A thin 1px line would help when they are pushed away.
- **N7 · Contract-art coverage in screenshots.** v2_10a only shows T1 asteroid cards. The star, system and galaxy SVG branches are verified in code (`ContractBoard.ts:31-84`) but not in a screenshot. Capture one when T4+ is unlocked for the store page.
- **N8 · Receipt time `0분 0초`** in v2_10b comes from the harness force-completing the contract, not from a game bug.
- **N9 · Fluid batch** stays `depthWrite:false` at 0.55 opacity, which is correct for translucent liquids. Only the glow and dense batches were switched to depth-writing. No sorting artefacts are visible in v2_04 or v2_05.

---

## 7. Requirement checklist (delta from v1)

| Requirement | v1 | v2 |
|---|---|---|
| Cryo tower and Dyson siphon cool fluids before breaking | ✅ logic / ❌ visuals | ✅ / ✅ |
| Abduction beam: abduct + redeploy | ✅ / ⚠ UX | ✅ / ✅ |
| Uselessly detailed real astrophysics | ⚠ | ✅ (real masses, sorted composition) |
| 30-minute progression, no softlocks | ✅ (guidance missing) | ✅ (Hawking guidance toast + lock-chip shortcut) |
| `dist/index.html` single file | ✅ | ✅ (rebuilt byte-identical) |

The remaining v1 checklist items were ✅ and are unchanged.

---

> ## Verdict: APPROVED
> **8.8 / 10.** All P1 findings are resolved and verified in code and screenshots. All high-impact P2 items are resolved. TypeScript passes and all three automated suites are green (gameplay 16/16). The single-file `dist/index.html` is current and self-contained. The notes in N1–N9 are optional polish.
