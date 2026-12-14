# 행성철거공사 (Planetary Demolition Corp.) — Architecture spec

Audience: the Step 3 implementer (`gpt-6.2-astra`). Step 1 delivered the data layer in `src/data/`, the balance simulator, and this spec. Step 3 builds the playable game on top of it.

Section numbers are referenced from code comments (`§3` boot order, `§5` voxel and thermal rules, `§7` assets, `§9` balance). Keep them stable when editing.

---

## §1 Scope and ground rules

**What the game is.** An incremental demolition game. The player takes a demolition contract for a celestial body, destroys its voxels with 11 tools, sells the rubble, buys upgrades, earns license XP, and moves up six cosmic tiers (asteroids → rocky planets → giants → stars → a star system → galaxies). A full run from license level 1 to 12 is designed to take 25–35 minutes.

**Stack (installed and verified).** three 0.172.0, TypeScript 7.0.2, Vite 8.4.2, vite-plugin-singlefile 2.3.4, Node 24.18.1. No UI framework, no other runtime dependency. `npm run build` must keep producing exactly one file, `dist/index.html`, that runs from `file://`.

**Rules that are not negotiable.**

1. **`src/data/` is the single source of truth for every number and every Korean string.** Game code reads stats through the data layer's functions and never hardcodes a copy. If a number is wrong, change it in `src/data/` and rerun the simulator (§9).
2. **Compute through the provided functions**, not by re-deriving formulas:

   | Need | Call |
   |---|---|
   | Current tool stat | `getToolStat` / `requireToolStat(toolId, stat, levels)` |
   | Consumable price on this site | `getToolUsageCost(toolId, levels, template.siteCostMult)` |
   | Upgrade price | `getUpgradeCost(id, currentLevel)` |
   | Global stat (yield, bay size, reward mult) | `getGlobalStat(stat, levels)` |
   | Voxel max HP | `getVoxelMaxHp(material, frozen, template.hpScale)` |
   | Voxel payout | `getVoxelCredits(...)`, `getVoxelResourceUnits(...)` |
   | Temperature step, freeze test | `stepTemperature(...)`, `getEffectiveTemp(...)`, `resolveFrozen(...)` |
   | Contract payout | `getContractReward(template, rewardMult, elapsedSec)` |
   | License level from XP | `getLicenseLevelForXp(xp)`, `getLicenseProgress(xp)` |
   | Resource exchange price | `getResourceExchangePrice(category, getPriceIndexForLicense(level))` |
   | Number formatting | `formatCredits(n)` (만/억/조), `formatTemp(k)` |

3. **Every tool's `mechanicsKo` array in `tools.ts` is the behavioral spec for that tool.** Implement each line literally. §6.5 only adds the shared plumbing.
4. **TypeScript settings are strict and use `verbatimModuleSyntax`.** Import with explicit `.ts` extensions, use `import type` for types, and do not use `enum` or parameter properties (Node runs these files by type stripping).
5. **The simulation layer must not import three.js or touch the DOM** (§2). That keeps it runnable under Node, which is how the balance simulator works.

**The player can never be stuck.** These guarantees must hold in the final game:

- Pickaxe and drill are free, so damage is always available.
- Credits never go below zero. A consumable the player cannot afford is refused with the `notEnoughCredits` toast.
- Any missing upgrade resource can be bought at the resource exchange.
- A contract can be abandoned at any time ("계약 포기": no reward, no XP, nothing refunded, back to the board).

---

## §2 Directory layout and dependency rules

Files marked ✅ exist. The rest are the Step 3 work list. File names are a recommendation; the interfaces in §6 are the contract.

```
index.html                     ✅ #app mount, font stack, module script
vite.config.ts                 ✅ singlefile, base './', assetsInclude ['**/*.glb']
scripts/
  verify-balance.ts            ✅ integrity checks + balance simulation (§9)
  blender/generate_assets.py   ✅ regenerates the 12 GLB models (headless Blender 4.5)
src/
  main.ts                      ✅ stub — replace with the boot sequence in §3
  vite-env.d.ts                ✅ vite/client types + '*.glb' module declaration
  assets/
    models/*.glb               ✅ 12 models (§7)
    images/*.png|jpg           ✅ logo_emblem.png, bureaucracy_seal.png, space_backdrop.jpg
  data/                        ✅ READ-ONLY for Step 3 except for balance fixes
    index.ts                      barrel — import everything from './data/index.ts'
    materials.ts                  32 materials
    celestialBodies.ts            6 tiers, 17 templates, name generators
    tools.ts                      11 tools + their upgrade definitions
    aliens.ts                     6 traits, species generator
    upgrades.ts                   cost curves, global upgrades, license levels, stat math
    balance.ts                    constants, thermal model, payout formulas, estimator
    flavorText.ts                 notices, popup events, speech, stamps, ranks, UI strings
  core/
    rng.ts                     mulberry32 seeded RNG + integer hash
    EventBus.ts                typed pub/sub (§6.1)
    GameState.ts               persistent player state + mutators (§6.2)
    SaveSystem.ts              localStorage load/save/migrate (§10)
    Game.ts                    phase machine, fixed-step loop, contract flow (§6.8)
  world/
    VoxelGrid.ts               typed-array storage and index math (§4, §6.3)
    noise.ts                   3D value noise
    BodyGenerator.ts           template + seed → Site contents (§6.4)
    Thermal.ts                 global temperature, aura field, freeze pass (§5.3)
    damage.ts                  the one damage pipeline (§5.2)
    Site.ts                    one active contract: grid, thermal, entities, stats
  tools/
    ToolSystem.ts              selection, cooldowns, charging, dispatch (§6.5)
    actions/<toolId>.ts        one file per tool
  entities/
    EntitySystem.ts            update loop, surface walking, falling (§6.6)
    Robot.ts  Alien.ts  Device.ts  Charge.ts
  render/
    Renderer.ts                scene, lights, backdrop, resize, frame
    CameraRig.ts               orbit camera
    Picking.ts                 voxel DDA raycast (§4.4)
    VoxelMesh.ts               instanced voxel batches (§6.7)
    AssetLoader.ts             GLB registry with procedural fallback (§7)
    Effects.ts                 particles, beams, previews, floating numbers
  ui/
    UiStore.ts                 UI state snapshot + subscribe (§8.1)
    UIRoot.ts  Hud.ts  Toolbar.ts  ContractBoard.ts  Shop.ts  Bay.ts
    Receipt.ts  EventPopup.ts  Notice.ts  Toast.ts  SpeechBubbles.ts  Guide.ts
    styles.css                 one stylesheet, imported from main.ts (inlined by the build)
  debug/
    GameDebug.ts               window.__GAME_DEBUG__ (§8.3)
```

**Dependency direction** (an arrow means "may import from"):

```
ui, render, debug  ──►  tools, entities, world, core  ──►  data
```

- `data` imports nothing outside `data`.
- `core`, `world`, `tools`, `entities` are the **simulation layer**: no `three`, no `document`, no `window`. They use plain numbers and `{x, y, z}` objects.
- `render` and `ui` observe the simulation through `EventBus` and read-only accessors. They change state only by calling `Game` actions (§6.8).
- `main.ts` is the only file that wires concrete classes together.

---

## §3 Boot order and main loop

### 3.1 Boot sequence (`src/main.ts`)

Run these steps in order. Each one must be safe to fail without leaving a blank page: catch, log to `__GAME_DEBUG__.errors` (§8.3), and show the error text in `#app`.

1. **Mount.** Find `#app`. Create `<canvas data-ui="canvas">` and `<div id="ui">` inside it. Show the loading screen: `logo_emblem.png` plus one random line from `LOADING_TIPS`.
2. **Assets.** `await assets.preloadAll()` (§7). A model that fails to load falls back to its procedural version; boot continues.
3. **Save.** `SaveSystem.load()` → `GameState`. Missing or invalid save → `GameState.createNew()` (`START_CREDITS`, all levels 0, XP 0).
4. **Renderer.** Create `Renderer` (WebGL), `CameraRig`, `VoxelMesh`, `Effects`. Use `space_backdrop.jpg` as the scene background.
5. **Simulation.** Create `EventBus`, `Game`, `ToolSystem`, `EntitySystem`.
6. **UI.** Create `UiStore` and the panels. They subscribe to the store and the bus.
7. **Debug.** Install `window.__GAME_DEBUG__` (§8.3). This happens in production builds too.
8. **First phase.**
   - New game → `intro` phase showing `INTRO_NOTICE`. Confirming it starts the first contract directly on `asteroid_c` (no board).
   - Existing save → `board` phase with the saved offers.
9. **Start the loop**, set `__GAME_DEBUG__.ready = true`, set `document.body.dataset.ready = '1'`.

### 3.2 Game phases

```ts
type GamePhase = 'loading' | 'intro' | 'board' | 'site' | 'receipt' | 'ending';
```

```
loading → intro → site → receipt → board → site → receipt → board → …
                                      └→ ending (first time license 12 is reached) → board
```

`document.body.dataset.phase` always mirrors the current phase.

### 3.3 Main loop

- **Fixed simulation step of 1/30 s**, driven by an accumulator inside `requestAnimationFrame`. Clamp the real frame delta to 0.1 s so a background tab does not explode the simulation.
- The simulation advances only in the `site` phase and only while no blocking modal is open. Popup events (§6.9) are **not** blocking: the site keeps running while one is on screen.
- `timeScale` (default 1, set through the debug API) multiplies the delta before it enters the accumulator. Cap at 8 steps per frame.
- Order inside one step: `tools.update` → `entities.update` → `thermal.update` → `site.updateCompletion` → `game.updateEvents` → autosave timer.
- Rendering runs once per animation frame with the interpolation-free latest state. `VoxelMesh` rebuilds dirty batches at most once per frame.
- Pause the loop on `document.visibilitychange` (hidden) and resume on return.

---

## §4 Coordinate conventions

### 4.1 Grid and world

- A site is a cubic grid of `N = template.gridSize` voxels per axis. Voxel indices are integers `(i, j, k)` with `0 ≤ i, j, k ≤ N − 1`.
- **Voxel size is exactly 1.0 world unit.**
- Let `c = (N − 1) / 2`. **The center of voxel `(i, j, k)` is at world position `(i − c, j − c, k − c)`.** The grid is therefore centered on the world origin `(0, 0, 0)`.
- Every `gridSize` in the data is odd (15, 17, 19, 21, 23, 25, 27, 29, 31), so `c` is an integer and voxel `(c, c, c)` sits exactly on the origin.
- Axes follow three.js: right-handed, **+Y is up** (the rotation axis of single bodies, the normal of disks before tilt), +X right, +Z toward the default camera.

```ts
const c = (N - 1) / 2;
worldOf(i, j, k)  = { x: i - c, y: j - c, z: k - c };
voxelOf(x, y, z)  = { i: Math.round(x + c), j: Math.round(y + c), k: Math.round(z + c) };
indexOf(i, j, k)  = i + N * (j + N * k);          // linear index into the typed arrays
inBounds(i, j, k) = i >= 0 && i < N && j >= 0 && j < N && k >= 0 && k < N;
```

- **The site is never translated, rotated or scaled.** World space and grid space differ only by the constant offset `c`. Idle "rotation" is the camera orbiting; it is not the body spinning. All tilts (`planeTiltDeg`, ring `tiltDeg`, galaxy `tiltDeg`) are baked into voxel positions by the generator.

### 4.2 Radii in the data

- `radiusFrac` is a fraction of `c`. Body radius in voxels: `R = radiusFrac × c`.
- `LayerDef.rMin` / `rMax` are normalized to `R` (0 = center, 1 = surface). A voxel at distance `d` from the body center belongs to the layer with `rMin ≤ d / R < rMax`.
- `RingDef.innerRadiusFrac` / `outerRadiusFrac` are multiples of `R`.
- Fields ending in `Voxels` (`radiusVoxels`, `orbitRadiusVoxels`, `thicknessVoxels`, `depthVoxels`, …) are already in voxels.
- An atmosphere shell starts directly above the surface: it occupies `R < d ≤ R + thicknessVoxels`. The integrity check in §9 guarantees `R + thickness ≤ c + 0.5`.

### 4.3 "Toward the center" and gravity

Several mechanics say "천체 중심 방향" (toward the body center): pickaxe carry, drill axis, robots falling, devices settling.

- **Single bodies** (`structure.kind === 'single'`): the center is the origin. Direction at world position `p` is `−normalize(p)`.
- **Star systems and galaxies**: `Site.gravityCenterAt(p)` returns the center of the sub-body whose surface is nearest to `p` (the star, a planet, or the origin for the belt and for galaxies). Entities walk and fall relative to that. The **drill uses the camera view direction as its axis on these two archetypes**, as stated in its `mechanicsKo`.
- Stepping "one voxel toward the center" means: move from the voxel center by 1.0 along the direction, then round to the containing voxel. If rounding returns the same voxel, step again.

### 4.4 Picking

- Build the ray from the camera through the cursor. Traverse the grid with a 3D DDA (Amanatides–Woo) starting where the ray enters the grid's bounding box `[−c − 0.5, c + 0.5]³`.
- **The first non-empty voxel is the hit**, regardless of material or frozen state. Sparse atmospheres (`AtmosphereDef.coverage < 1`) are what let the player click through to the surface.
- `PickResult` carries the voxel index, the entered face normal (one of six axis directions), and the exact hit point. Placement tools put their object on the voxel adjacent to the hit face.
- Do not raycast against the instanced meshes. DDA on the grid is exact, cheap, and independent of what is rendered.

### 4.5 Camera

- Orbit camera around the origin. Right-drag (or two-finger drag) orbits, wheel zooms, no panning.
- Default distance `N × 1.9`, min `N × 0.7`, max `N × 3.2`, vertical field of view 45°, polar angle clamped to 8°–172°.
- Left mouse is always the selected tool. A left-press that starts on UI must not reach the tool system.

---

## §5 Voxel, damage and thermal rules

### 5.1 What a voxel is

Per voxel the grid stores (§6.3): material, current HP, flags (`FROZEN`, `FLASH`, `EXPOSED`), the flash-freeze expiry time, and an optional color override.

- A **solid** material (`state === 'solid'`) is always minable. Its `freezingPointK` is `null`.
- A **fluid** material (`liquid`, `gas`, `plasma`) is minable at full value only while **frozen**. It is frozen while its effective temperature is at or below `freezingPointK` (with hysteresis), or while a cryo bomb's flash freeze is active on it.
- The `FROZEN` flag means "currently behaves as a solid". For solid materials it is always set (`resolveFrozen` returns `true` for them), so game code can test one flag.
- A material with `requiresFreeze: true` (`dark_matter`, `event_horizon`, both freezing at 0.01 K) takes **no damage from anything** until frozen, and a flash freeze does not work on it. Only global temperature can freeze it, which needs the `dyson_hawking` upgrade.
- **Max HP** = `getVoxelMaxHp(material, frozen, template.hpScale)`: `frozenDurability × hpScale` for a frozen fluid, otherwise `durability × hpScale`.
- **When a voxel's frozen state flips, keep its damage ratio**: `hp = hp / oldMaxHp × newMaxHp`.

### 5.2 The damage pipeline

All damage goes through one function in `world/damage.ts`: tools, robots, aliens, explosions, events. Nothing else writes HP.

```ts
interface DamageSource {
  toolId: ToolId | null;         // null for alien-only sources
  fluid: ToolFluidRule;          // the tool's `fluid` rule; aliens use { damageMult: 0.15, yieldMult: 0 }
  armorPiercePct: number;        // 0 unless the source has it (laser, crusher, bypass, lithovore)
  yieldMult: number;             // 1 unless the source changes it (bypass stat, lithovore 1.25)
  ignoresFrozenState: boolean;   // true only for hyperspace_bypass
}

interface DamageResult { dealt: number; destroyed: boolean; overflow: number; immune: boolean }

function applyDamage(site: Site, index: number, basePower: number, src: DamageSource): DamageResult;
```

Steps, in this order:

1. Empty voxel → nothing.
2. `requiresFreeze` material and not frozen → `immune: true`, nothing else happens. (This applies to the bypass too; it "passes through".)
3. `unfrozenFluid = material is a fluid && !FROZEN`.
4. `damageMult = unfrozenFluid ? src.fluid.damageMult : 1`. If it is 0, stop.
5. `maxHp = getVoxelMaxHp(material, frozen, hpScale)`.
6. `damage = (basePower × site.damageMult + src.armorPiercePct × maxHp) × damageMult`, where
   `site.damageMult = getLicenseLevelDef(licenseLevel).globalDamageMult × (active event damage_mult, default 1)`.
   The license multiplier applies to the flat part only, not to the armor-pierce part. The simulator does the same.
7. Subtract. If HP ≤ 0 the voxel is destroyed and `overflow = −hp`.
8. On destruction, pay out with `finalYield = (unfrozenFluid ? src.fluid.yieldMult : 1) × src.yieldMult`:
   - credits += `getVoxelCredits(material, template.valueScale, getGlobalStat('voxelCreditMult', levels) × (event voxel_credit_mult), finalYield)`
   - `resources[material.category]` += `getVoxelResourceUnits(getGlobalStat('resourceYieldMult', levels), finalYield)`
   - then clear the voxel, set `EXPOSED` on its six neighbors, mark the render batches dirty, emit `voxel:destroyed`.

Defaults that follow from the data:

- A normal tool hitting an unfrozen fluid deals 15% damage and earns nothing (`UNFROZEN_DAMAGE_MULT`, `UNFROZEN_YIELD_MULT`; each tool's own `fluid` rule is authoritative).
- Orbital laser: 50% damage, zero yield on unfrozen fluid. Crusher: 100% damage, 50% yield. Bypass: 100% and 100%, then its `yieldMult` stat (0.7 base) on everything it breaks.
- Resources and credits are stored as floats. The UI floors them for display.

**Area falloff** (bomb, cryo bomb): `power × lerp(1, edgeFalloff, distance / aoeRadius)`, distance measured between voxel centers, voxels with `distance ≤ aoeRadius` are affected.

**Carry** (pickaxe, robots, intelligent aliens): when a hit destroys a voxel, the `overflow` goes to the next voxel toward the center (§4.3), up to `carryVoxels` further voxels. Overflow is already multiplied, so pass it back in with `site.damageMult` treated as 1.

### 5.3 Thermal model

There is **one global temperature per site**. The header of `celestialBodies.ts` explains why (budget).

- Start: `tempK = template.initialTempK`.
- Each simulation step:

  ```ts
  site.tempK = stepTemperature(site.tempK, template.ambientTempK, template.reheatRate, coolingSources, dt);
  ```

  which implements `dT/dt = −Σ(active cooling) + reheatRate × (ambientTempK − T)`, floored at 0.001 K.
- `coolingSources` (each `{ coolingKps, floorTempK }`; a source stops working at or below its floor):

  | Source | `coolingKps` | `floorTempK` |
  |---|---|---|
  | Each `cryo_tower` | `getToolStat('cryo_tower', 'coolingKps')` (4 base) | 8 K |
  | Each `dyson_cooler` | `getToolStat('dyson_cooler', 'coolingKps')` (200 base) | `getToolStat('dyson_cooler', 'floorTempK')`: 1 K, or 0.005 K with `dyson_hawking` |
  | Each `entropy_eater` alien | `(behavior.coolingKps + behavior.coolingPctOfAmbient × ambientTempK) × efficiency` (1 for natives, beam efficiency for deployed individuals) | `behavior.floorTempK` (0.005 K) |

- **Local aura.** A voxel inside the `auraRadius` of a cryo tower or Dyson siphon uses `effectiveTemp = getEffectiveTemp(tempK, auraFactor)`, where `auraFactor` is the **smallest** `auraTempFactor` among the devices covering it (0.5 for towers, 0.012 for the siphon; factors do not stack). Outside every aura the factor is 1. Aliens have no aura.
- **Freeze pass.** For every fluid voxel: `frozen = resolveFrozen(material, wasFrozen, effectiveTemp, flashActive)`. It freezes at `effectiveTemp ≤ freezingPointK` and thaws only above `freezingPointK × THAW_HYSTERESIS` (1.12). Run the pass at 5 Hz and immediately whenever a cooling device is placed, moved or removed, or a flash freeze starts or ends. Recompute the aura field only when devices change. At 31³ voxels a full pass is cheap.
- **Flash freeze** (cryo bomb): sets `FLASH` and an expiry time on unfrozen fluid voxels in range. While active the voxel counts as frozen whatever the temperature. On expiry the normal test decides. It never applies to `requiresFreeze` materials.
- **Initial state**: after generation, run one freeze pass at `initialTempK` so that, for example, a comet's water ice (273.15 K) starts frozen at 210 K while its ammonia (195.4 K) does not.
- **Presentation**: a frozen fluid uses `frozenNameKo` and `frozenColorHex`. While `tempK < CMB_TEMP_K` (2.725) the HUD shows `UI_TEXT.belowCmbWarning`. It is cosmetic.

The cooling ladder per body (which freezing points lie below the starting temperature) is `estimateBody(template).freezeStagesK`. Show it on the HUD thermometer as tick marks so the player sees what freezes next.

### 5.4 Completion

- `progress = destroyedVoxels / initialVoxelCount`.
- A contract completes when `progress ≥ COMPLETION_THRESHOLD` (0.92) **and**, for galaxies (`GALAXY_REQUIRES_BLACK_HOLE`), no `event_horizon` voxel remains.
- On completion, sweep the remaining voxels with a short effect. A swept voxel that is minable (solid or frozen) pays out at yield 1; an unfrozen fluid pays nothing.
- Then go to the `receipt` phase (§6.8).

---

## §6 Module interfaces

Signatures are the contract. Bodies, private helpers and extra methods are up to the implementer.

### 6.1 `core/EventBus.ts`

```ts
interface GameEvents {
  'phase:changed':      { from: GamePhase; to: GamePhase };
  'credits:changed':    { credits: number; delta: number; reason: CreditReason };
  'resources:changed':  { category: MaterialCategory; amount: number };
  'license:xp':         { xp: number; level: number };
  'license:levelup':    { level: number; def: LicenseLevelDef; rankChanged: boolean };
  'upgrade:bought':     { id: string; level: number };
  'tool:selected':      { toolId: ToolId };
  'tool:used':          { toolId: ToolId; index: number; cost: number };
  'tool:refused':       { toolId: ToolId; reason: 'cooldown' | 'credits' | 'limit' | 'locked' | 'disabled' | 'no_target' };
  'beam:mode':          { mode: AbductionMode };
  'voxel:damaged':      { index: number; hpRatio: number };
  'voxel:destroyed':    { index: number; material: MaterialId; credits: number; byToolId: ToolId | null };
  'voxel:frozen':       { count: number; thawed: number };
  'explosion':          { x: number; y: number; z: number; radius: number; kind: 'bomb' | 'cryo' | 'boomer' | 'crusher'; chainDepth: number };
  'temp:changed':       { tempK: number };
  'entity:spawned':     { id: number; kind: EntityKind };
  'entity:removed':     { id: number; kind: EntityKind; reason: 'recalled' | 'killed' | 'abducted' | 'expired' | 'bypassed' };
  'speech':             { entityId: number; textKo: string };
  'bay:changed':        { used: number; capacity: number };
  'site:started':       { templateId: string; seed: number; targetName: string };
  'site:completed':     { receipt: Receipt };
  'site:abandoned':     { templateId: string };
  'event:shown':        { event: BureaucraticEvent };
  'event:resolved':     { eventId: string; choice: 0 | 1; auto: boolean };
  'toast':              { textKo: string; tone: 'info' | 'good' | 'bad' };
  'save:written':       { at: number };
}

type CreditReason = 'voxel' | 'contract' | 'promotion' | 'bounty' | 'event' | 'consumable' | 'upgrade' | 'exchange' | 'debug';

class EventBus {
  on<K extends keyof GameEvents>(type: K, fn: (e: GameEvents[K]) => void): () => void;  // returns unsubscribe
  emit<K extends keyof GameEvents>(type: K, e: GameEvents[K]): void;
}
```

`voxel:damaged` and `voxel:destroyed` can fire thousands of times per second late in the game. Effects must pool and cap what they spawn; the UI must not subscribe to them directly (use `UiStore`, §8.1).

### 6.2 `core/GameState.ts`

```ts
interface BayStack {
  primary: AlienTraitId;
  secondary: AlienTraitId | null;
  nameKo: string;              // species name of the first capture in this stack
  count: number;
}

interface PlayerStats {
  contractsCompleted: number;
  voxelsDestroyed: number;
  totalCreditsEarned: number;
  playSec: number;
  completedByTemplate: Record<string, number>;
  introSeen: boolean;
  endingSeen: boolean;
}

interface GameState {
  credits: number;
  resources: Record<MaterialCategory, number>;
  licenseXp: number;                         // level is always derived: getLicenseLevelForXp(licenseXp)
  upgradeLevels: Record<string, number>;     // key = upgrade id; pass as `UpgradeLevels` to the data functions
  bay: Record<string, BayStack>;             // key = speciesStackKey(primary, secondary)
  board: ContractOffer[];
  stats: PlayerStats;
  settings: { reducedMotion: boolean; sfxVolume: number };
}
```

Mutators live in `Game` (§6.8) and always go through these checks:

- `spend(amount, reason)` returns `false` and changes nothing if `credits < amount`.
- `buyUpgrade(id)`: check `unlockLicenseLevel`, `maxLevel`, credits and the resource from `getUpgradeCost(id, level)`. Deduct both, increment the level, emit `upgrade:bought`.
- `buyResource(category, units)`: price per unit is `getResourceExchangePrice(category, getPriceIndexForLicense(level))`.
- Bay capacity is `getGlobalStat('bayCapacity', levels)`. Used slots = Σ `count × stats.baySlots` (use the larger `baySlots` of the two traits).

### 6.3 `world/VoxelGrid.ts`

```ts
// plain numeric flags (no enums, see §1)
const FLAG_FROZEN  = 1;   // behaves as a solid right now (always set for solid materials)
const FLAG_FLASH   = 2;   // cryo-bomb flash freeze active
const FLAG_EXPOSED = 4;   // has at least one empty or out-of-bounds 6-neighbor

class VoxelGrid {
  readonly size: number;                 // N
  readonly center: number;               // c = (N - 1) / 2
  readonly material: Uint8Array;         // 0 = empty, otherwise index into MATERIALS + 1
  readonly hp: Float64Array;             // current HP (max voxel HP reaches 4.56e7; totals reach 1e10)
  readonly flags: Uint8Array;
  readonly flashUntil: Float32Array;     // site time in seconds
  readonly colorOverride: Uint32Array;   // 0 = use the material color, otherwise 0xRRGGBB + 1 (band tint, palette)

  index(i: number, j: number, k: number): number;
  coords(index: number): { i: number; j: number; k: number };
  inBounds(i: number, j: number, k: number): boolean;
  worldOf(index: number): { x: number; y: number; z: number };
  voxelAtWorld(x: number, y: number, z: number): number;     // -1 if out of bounds
  isEmpty(index: number): boolean;
  materialDef(index: number): MaterialDef | null;
  set(index: number, material: MaterialId, hp: number): void;
  clear(index: number): void;                                 // also updates neighbor EXPOSED flags
  forEachInSphere(cx: number, cy: number, cz: number, r: number, fn: (index: number, dist: number) => void): void;
  forEachInCylinder(origin: Vec3, dir: Vec3, radius: number, depth: number, fn: (index: number) => void): void;
  forEachInCorridor(origin: Vec3, dir: Vec3, halfWidth: number, fn: (index: number) => void): void;
  stepToward(index: number, target: Vec3): number;            // next voxel toward target, -1 if none
  nearestExposed(from: Vec3, predicate: (index: number) => boolean, maxRadius: number): number;
  countNonEmpty(): number;
}
```

`const enum` is not allowed under the current compiler settings; use plain `const` numbers as shown. 31³ = 29,791 voxels, so every array is tiny and a full scan is acceptable wherever it is simpler.

### 6.4 `world/BodyGenerator.ts` and `world/Site.ts`

```ts
interface SiteMeta {
  bodies: Array<{ id: string; center: Vec3; radius: number; role: 'main' | 'star' | 'planet' }>;
  hasCities: boolean;
  hasRings: boolean;
  citySites: Vec3[];                       // cluster centers, for intelligent aliens' home wandering
  nativeSpecies: AlienSpecies | null;
  nativeSpawns: Vec3[];                    // surface positions for the initial aliens
  initialVoxelCount: number;
  compositionByMaterial: Partial<Record<MaterialId, number>>;
}

function generateBody(template: CelestialBodyTemplate, seed: number): { grid: VoxelGrid; meta: SiteMeta };
```

Requirements:

- **Deterministic**: the same `(template.id, seed)` always yields the same voxels. Use the seeded RNG for everything; never `Math.random()` here.
- **Faithful to the estimator**: total voxel count within ±15% of `estimateBody(template).voxelCount`, and each material above 50 expected voxels within ±30%. `__GAME_DEBUG__.compareEstimate()` (§8.3) reports this. If the generator cannot hit the numbers, fix the generator, not the template. The balance in §9 assumes these volumes.
- Everything is clipped to the grid.

Generation by `structure.kind`:

- **`single`**
  1. Shape: `sphere`; `oblate` (scale Y by `polarRatio`); `potato` (radius displaced by low-frequency noise scaled by `lumpiness`); `bilobed` (two overlapping lobes, comet duck shape). Aim for `fillFactor × sphere volume`.
  2. Layers: choose the layer by normalized radius, then a material by weight. `patchiness` blends between per-voxel random choice (0) and coherent blobs from 3D noise (1).
  3. `veins`: random walks of the given count and length inside `[rMin, rMax]`, overwriting with the vein material.
  4. `craters`: carve shallow spherical bites from the surface.
  5. `ocean`: replace surface voxels down to `depthVoxels` over `coverage` of the surface. `global` uses low areas of a noise field; `polar` restricts to high latitudes.
  6. `polarCaps`: add `thicknessVoxels` above the surface where `|latitude| ≥ minLatitudeDeg`.
  7. `atmosphere`: fill the shell above the surface at probability `coverage`.
  8. `rings` (roll `hasRingsChance`): an annulus in the tilted equatorial plane, filled at `density`.
  9. `cities` (roll `hasCitiesChance`): cluster centers on land, towers growing outward up to `maxHeightVoxels` in `blockMaterial`, plus `coresPerCluster` `coreMaterial` voxels buried under each cluster.
  10. `bands`: write a latitude-band tint into `colorOverride` (alternating `tintHexes`, boundary wobble by `turbulence`, a few `stormSpots`).
- **`star_system`**: the star at the origin; each planet (roll `spawnChance`) on a circle of `orbitRadiusVoxels` in a plane tilted by `planeTiltDeg`, at random angles at least `minAngularSeparationDeg` apart; the belt as `targetVoxels` scattered voxels in its annulus. Sub-bodies use the same layer, ocean, atmosphere, ring and city steps.
- **`galaxy`**: a sphere of `event_horizon` with radius `blackHoleRadiusVoxels` at the origin, then each component placed until it reaches its `targetVoxels`: `bulge`, `arms` (logarithmic spiral with `armCount`, `armWindingTurns`, `armWidthVoxels`), `disk`, `ring` (`ringInnerVoxels`–`ringOuterVoxels`), `ellipsoid` (`axisRatio`), `halo_filaments`, `globulars`, `accretion_disk`, `jet` (along the disk normal).

`paletteOverrides` on the template replaces material colors for that body (for example red plasma on a red dwarf).

**Aliens at generation.** Roll `alienChance`. If it hits: `generateAlienSpecies(template.allowedAlienTraits, meta.hasCities, rng)` (cities force the `intelligent` primary trait), and spawn a count drawn from `alienCount` on exposed minable surface voxels. Intelligent natives stay within `homeWanderRadius` of a city cluster.

```ts
class Site {
  readonly template: CelestialBodyTemplate;
  readonly seed: number;
  readonly targetName: string;          // generateTargetName(template, rng)
  readonly noticeNumber: string;        // generateNoticeNumber(rng)
  readonly reasonKo: string;
  readonly grid: VoxelGrid;
  readonly meta: SiteMeta;
  tempK: number;
  elapsedSec: number;
  destroyedVoxels: number;
  damageMult: number;                   // license × active event multiplier (§5.2)
  readonly tally: SiteTally;            // income, consumable spend, chain record, abductions… for the receipt and stamps

  gravityCenterAt(p: Vec3): Vec3;
  progress(): number;
  isComplete(): boolean;
  eventHorizonRemaining(): number;
}
```

### 6.5 `tools/ToolSystem.ts`

```ts
interface ToolContext {
  site: Site; state: GameState; bus: EventBus; entities: EntitySystem;
  levels: UpgradeLevels; licenseLevel: number; siteTime: number;
  camera: { origin: Vec3; forward: Vec3 };       // plain data handed over by the renderer each frame
}

interface ToolAction {
  readonly toolId: ToolId;
  /** Called once per accepted use. Return false to refuse (nothing is charged). */
  use(ctx: ToolContext, pick: PickResult): boolean;
  /** Per-step work for hold tools and pending previews. */
  update?(ctx: ToolContext, dt: number, held: boolean, pick: PickResult | null): void;
}

class ToolSystem {
  selected: ToolId;
  abductionMode: AbductionMode;
  select(id: ToolId): boolean;                 // false if license too low
  toggleAbductionMode(): void;                 // key 6 while the beam is selected, or Q
  selectBaySpecies(stackKey: string | null): void;
  pointerDown(pick: PickResult | null): void;
  pointerUp(): void;
  update(ctx: ToolContext, dt: number, pick: PickResult | null): void;
  cooldownRemaining(id: ToolId): number;       // seconds
  cooldownRatio(id: ToolId): number;           // 0 = ready, 1 = just used
  placedCount(id: ToolId): number;             // armed bombs, robots, towers, siphons
}
```

Shared behavior by `ToolDef.inputMode`:

- `click`: one use per press; while held, repeat every `cooldownSec` (pickaxe: `swingsPerSec` times per second).
- `hold`: continuous while held, evaluated `ticksPerSec` times per second (orbital laser).
- `place`: puts an object on the picked surface, subject to `maxArmed` / `maxUnits` and `cooldownSec`.

Charging by `ToolDef.costKind`: `free`; `per_use` and `per_unit` charge `getToolUsageCost(...)` once when the use is accepted; `per_tick` charges that amount on every tick and switches the beam off at zero credits. Event effect `free_uses` waives the next N charges of one tool.

Selection: keys from `hotkeyCode` (`Digit1`–`Digit9`, `Digit0`, `Minus`) via `getToolByHotkeyCode(event.code)`, and toolbar buttons. Locked tools (`unlockLicenseLevel` above the current level) show `formatUiText(UI_TEXT.lockedFmt, { level })`.

Model keys for placed tools and other visuals are in §7.3.

### 6.6 `entities/EntitySystem.ts`

```ts
type EntityKind = 'robot' | 'alien' | 'cryo_tower' | 'dyson_cooler' | 'bomb' | 'cryo_bomb';

interface EntityBase {
  id: number;
  kind: EntityKind;
  pos: Vec3;                 // world position of the entity's base point
  up: Vec3;                  // away from its gravity center; the renderer orients the model's +Y along this
  supportIndex: number;      // voxel it stands on, -1 if floating
  scale: number;
}

interface AlienEntity extends EntityBase {
  kind: 'alien';
  species: AlienSpecies;
  origin: 'native' | 'deployed';
  hp: number;
  meals: number;             // predator growth
  // …trait timers
}

class EntitySystem {
  update(ctx: ToolContext, dt: number): void;
  spawnRobot(at: PickResult): number | null;
  spawnDevice(kind: 'cryo_tower' | 'dyson_cooler', at: PickResult): number | null;
  armCharge(kind: 'bomb' | 'cryo_bomb', at: PickResult): number | null;
  spawnAlien(species: AlienSpecies, origin: 'native' | 'deployed', at: Vec3): number | null;   // respects MAX_ALIENS_PER_SITE
  aliensInSphere(center: Vec3, radius: number): AlienEntity[];
  coolingSources(levels: UpgradeLevels, ambientK: number): CoolingSource[];
  auraEmitters(levels: UpgradeLevels): Array<{ pos: Vec3; radius: number; factor: number }>;
  recallAll(): void;        // end of contract: robots and devices removed, deployed aliens go back to the bay
  all(): readonly EntityBase[];
  count(kind: EntityKind): number;
}
```

Rules shared by all surface entities:

- An entity stands on an exposed voxel. If its support voxel disappears it moves toward its gravity center until it finds the next non-empty voxel. Robots and aliens "fall" at 8 voxels/s; devices settle instantly. With nothing left below, the entity stays where it is and floats: robots and aliens go idle until a target is in reach again, devices keep working.
- Walking is along the surface: step to an adjacent exposed voxel that reduces the distance to the target. No pathfinding beyond greedy stepping with a random sidestep when blocked.
- **Robots**: exact behavior in `slave_robot.mechanicsKo`. Hit damage is `requireToolStat('pickaxe', 'power') × requireToolStat('slave_robot', 'powerMult')` through `applyDamage` with the pickaxe's `fluid` rule and carry. They target the nearest **minable** exposed voxel and ignore unfrozen fluids. Lines come from `ROBOT_SPEECH`.
- **Aliens**: branch on `ALIEN_TRAIT_BY_ID[trait].behavior.kind` (`miner`, `cooler`, `hunter`, `rock_eater`, `divider`, `exploder`). The field comments in `aliens.ts` define each number. Native miners, lithovores and entropy eaters work at base efficiency. Hunters hunt, dividers reproduce and volatile aliens react to impacts at either origin. Deployed aliens do their work, scaled by the beam's `efficiencyMult`. A species with a secondary trait runs both behaviors; stats merge as described in the `aliens.ts` header (larger HP and size, average speed).
- **Alien damage** goes through `applyDamage` with `{ damageMult: 0.15, yieldMult: 0 }` as the fluid rule; lithovores add `armorPiercePct` and `yieldMult` from their behavior.
- **Bounties and crystals** pay `captureBounty × siteCostMult` on abduction and `crystalValue × siteCostMult` per crystal.
- **Speech bubbles**: at most one per entity every `SPEECH_BUBBLE_MIN_INTERVAL_SEC`, visible for `SPEECH_BUBBLE_DURATION_SEC`, at most four on screen. Text comes from `AlienTraitDef.speech` and `ROBOT_SPEECH`.
- **Charges** (bomb, cryo bomb): fuse, chain detonation after `CHAIN_DETONATION_DELAY_SEC`, bonus per chain step capped at `MAX_CHAIN_DEPTH`. The cryo bomb's order is freeze first, then damage only to voxels that were already solid.

### 6.7 `render/`

```ts
class Renderer {
  constructor(canvas: HTMLCanvasElement, assets: AssetLoader);
  setSite(site: Site | null): void;            // rebuilds voxel batches, resets the camera distance to N × 1.9
  frame(dtReal: number): void;                 // draw; called once per animation frame
  pick(clientX: number, clientY: number): PickResult | null;
  cameraData(): { origin: Vec3; forward: Vec3 };
  worldToScreen(p: Vec3): { x: number; y: number; visible: boolean };   // for speech bubbles and floating numbers
  resize(): void;
  screenshot(): string;                        // PNG data URL; render then read in the same call
  perf(): { fps: number; drawCalls: number; voxelInstances: number; entities: number };
}

interface PickResult {
  index: number;                       // voxel hit
  i: number; j: number; k: number;
  normal: { x: number; y: number; z: number };   // face normal, axis aligned
  point: { x: number; y: number; z: number };    // exact hit position in world space
  adjacentIndex: number;               // empty voxel in front of the face, -1 if outside the grid
}
```

`VoxelMesh` draws **exposed voxels only**, as instanced unit cubes in three batches:

| Batch | Contents | Material |
|---|---|---|
| `opaque` | solids and frozen fluids | lit, `instanceColor`, flat shaded |
| `fluid` | unfrozen liquids and gases | transparent (≈0.55 opacity), `depthWrite: false`, drawn after `opaque` |
| `glow` | voxels whose material has `emissiveHex` and is not frozen (magma, plasma, star clusters) | unlit, `toneMapped: false`; optional bloom |

- Instance color: `colorOverride` if set, else `frozenColorHex` when a fluid is frozen, else `colorHex`; then a ±6% brightness jitter from a hash of the voxel index, and darkening by up to 35% as HP drops.
- When any voxel changes, set a dirty flag and rebuild the affected batch once in the next frame. A full rebuild of 30k instances is about a millisecond, so no incremental bookkeeping is needed.
- Unfrozen fluids should read as "not yet minable" at a glance: translucent and slowly pulsing. Freezing should be a visible event (color snap plus a frost particle burst).
- Entities are ordinary `Object3D` instances cloned from `AssetLoader`, positioned at `pos` and oriented so local +Y points along `up`.
- Effects needed by the tool specs: bomb and cryo explosions, the laser beam, the crusher's 0.4 s implosion, the bypass's 0.8 s translucent yellow corridor preview, floating credit numbers (batched: at most one label per 100 ms per screen region), frost burst, abduction beam cone.

### 6.8 `core/Game.ts` — phase machine and contract flow

```ts
interface ContractOffer {
  templateId: string;
  seed: number;
  targetName: string;
  noticeNumber: string;
  reasonKo: string;
}

interface Receipt {
  templateId: string; targetName: string; noticeNumber: string;
  elapsedSec: number; targetSec: number;
  voxelIncome: number; contractReward: number; speedBonus: boolean;
  consumableSpend: number; net: number;
  xpGained: number; levelUps: LicenseLevelDef[];
  stamps: ReceiptStamp[]; footerKo: string;
}

class Game {
  readonly state: GameState;
  readonly bus: EventBus;
  phase: GamePhase;
  site: Site | null;

  // actions — the only way UI and debug code change the game
  confirmIntro(): void;
  acceptOffer(indexOnBoard: number): void;
  abandonContract(): void;
  confirmReceipt(): void;
  confirmEnding(): void;
  buyUpgrade(id: string): boolean;
  buyResource(category: MaterialCategory, units: number): boolean;
  chooseEvent(choice: 0 | 1): void;
  resetSave(): void;

  update(dt: number): void;
}
```

**The board.** `CONTRACT_BOARD_SIZE` (3) offers drawn from `getAvailableBodies(licenseLevel)`:

- The very first contract of a new game is fixed to `asteroid_c` and skips the board. (Its `hpScale` is pinned in calibration and the early economy is tuned around it.)
- At least one offer comes from the highest unlocked tier. Do not repeat a template on one board unless fewer than three are available.
- `reasonKo`: with probability `GENERIC_REASON_CHANCE` a line from `DEMOLITION_NOTICE_REASONS`, otherwise `template.demolitionOrderReasonKo`.
- The board is regenerated after every completed or abandoned contract and stored in the save.
- An offer card shows: `targetName`, tier badge with `COSMIC_TIERS` accent color, `spectralCode`, `compositionSummaryKo`, the reason, `baseRewardCredits` after the reward multiplier, `targetClearSec`, `initialTempK`, and the freeze ladder from `estimateBody`.

**During a contract.** HUD: credits, license level and XP bar, temperature with ladder ticks, progress toward 92%, elapsed versus target time. The shop ("자재과"), bay and guide are overlays that do not pause the site.

**Completion.** When `site.isComplete()`:

1. Sweep leftovers (§5.4). `entities.recallAll()`.
2. `getContractReward(template, getGlobalStat('contractRewardMult', levels) × Π(event contract_reward_mult), elapsedSec)`. The speed bonus applies when `elapsedSec ≤ targetClearSec`.
3. Add `template.licenseXp` plus any event XP. For every level gained, pay `promotionBonusCredits` and queue a promotion notice (`perkKo`; when the rank changes also the `RANKS` entry's `promotionNoticeKo`).
4. Choose stamps: every `RECEIPT_STAMPS` entry whose `StampCondition` holds (`always`, `speed_bonus`, `slow` = over 2× target, `cities_demolished`, `aliens_abducted`, `big_chain` = chain depth ≥ 4, `wasteful` = at least 30% of fluid voxels destroyed unfrozen, `black_hole`, `frugal` = no consumable used, `below_cmb`). Show at most three, the `always` one first. One random `RECEIPT_FOOTERS` line.
5. Phase `receipt`. Confirming goes to `board`, or to `ending` the first time the license reaches level 12 (`ENDING_NOTICE`), after which play continues on the board without limit.

**Abandon.** Recall entities, no reward, no XP, no refund, new board.

### 6.9 Popup events

- At most `POPUP_EVENTS_PER_CONTRACT_MAX` (2) per contract. The first after `POPUP_FIRST_DELAY_SEC` (25 s), then a random interval inside `POPUP_INTERVAL_SEC` (40–70 s).
- Pick with `pickBureaucraticEvent({ tier, robotsDeployed, aliensPresent, citiesPresent, coolingActive, seen }, rng)`. `null` means skip.
- The site keeps running. If the player does not choose within `EVENT_AUTO_DISMISS_SEC` (20 s), apply choice index 1.
- Apply every `EventEffect` in the chosen `EventChoice.effects`. The comments on the `EventEffect` union define each kind. `credits_indexed` amounts are multiplied by `template.siteCostMult`. Credits never go below zero. Timed effects (`damage_mult`, `voxel_credit_mult`, `robots_disabled`, `robot_speed_mult`, `tools_disabled`) run on site time and show a countdown chip in the HUD.
- Show `resultKo` as a toast.

---

## §7 AssetLoader and GLB imports

### 7.1 How GLB imports work in this build (verified)

`vite.config.ts` sets `assetsInclude: ['**/*.glb']` and `assetsInlineLimit: 100000000`. With that, importing a GLB yields a **string URL**, and in the production build that string is a base64 data URI embedded in `dist/index.html`:

```
data:model/gltf-binary;base64,Z2xURgIAAAA…
```

Checked on Vite 8.4.2 with vite-plugin-singlefile 2.3.4, for all three forms:

```ts
import robotUrl from './assets/models/slave_robot.glb?url';   // typed by vite/client
import robotUrl2 from './assets/models/slave_robot.glb';      // typed by src/vite-env.d.ts
const urls = import.meta.glob<string>('../assets/models/*.glb', { eager: true, query: '?url', import: 'default' });
```

- `GLTFLoader.loadAsync(dataUri)` accepts the data URI directly. No `fetch` of a separate file ever happens, so the build works from `file://`.
- **Use the `import.meta.glob` form** in `AssetLoader`. A model file that does not exist is then simply absent from the map instead of being a build error, which is what makes the procedural fallback possible.
- In `npm run dev` the same imports return ordinary `/src/assets/...` URLs. Code must treat the value as an opaque URL.
- PNG and JPG imports behave the same way (`data:image/png;base64,…`, `data:image/jpeg;base64,…`).
- **Never** reference assets by string path (`'/models/x.glb'`, `new URL(...)` with a computed name, files in `public/`). Those are not inlined and break the single-file build.
- Import the loader as `import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';`. This resolves and type-checks with the installed versions.
- Reference size: the stub plus three.js, `GLTFLoader`, all 12 models and all 3 images builds to an 894 kB `index.html` (358 kB gzip).

### 7.2 Interface

```ts
type ModelKey =
  | 'slave_robot' | 'bomb' | 'cryo_bomb' | 'cryo_tower' | 'dyson_cooler' | 'demolition_barge'
  | 'alien_intelligent' | 'alien_entropy' | 'alien_predator' | 'alien_lithovore' | 'alien_breeder' | 'alien_boomer';

class AssetLoader {
  /** Loads every GLB found by the glob. Never rejects: failures are recorded and replaced by fallbacks. */
  preloadAll(onProgress?: (loaded: number, total: number) => void): Promise<void>;
  /** A fresh clone, ready to add to the scene. Falls back to a procedural voxel model for unknown or failed keys. */
  instantiate(key: ModelKey | string): THREE.Object3D;
  has(key: string): boolean;                  // true only if the GLB itself loaded
  status(): Record<string, 'glb' | 'procedural' | 'failed'>;
  imageUrl(name: 'logo_emblem' | 'bureaucracy_seal' | 'space_backdrop'): string;
}
```

- The key is the file's base name (`slave_robot.glb` → `slave_robot`).
- `instantiate` clones the cached scene (`scene.clone(true)`). Geometry and materials are shared between clones; clone a material before tinting one instance.
- **Procedural fallback**: for any key without a loaded GLB, build a small group of boxes from a table keyed by the same name (a few colored cubes, base at y = 0, about 1 unit tall). An unknown key gets a magenta cube and a console warning. The game must be fully playable with zero GLBs present.

### 7.3 The models that exist

Measured from the files in `src/assets/models/`:

| Key | Used for | Size (x × y × z units) | Origin |
|---|---|---|---|
| `slave_robot` | `slave_robot` units | 1.46 × 1.35 × 0.70 | base (y = 0) |
| `bomb` | armed `bomb` | 0.84 × 1.04 × 0.80 | base |
| `cryo_bomb` | armed `cryo_bomb` | 1.04 × 1.10 × 0.70 | base |
| `cryo_tower` | `cryo_tower` units | 0.98 × 1.58 × 0.90 | base |
| `dyson_cooler` | `dyson_cooler` units | 2.30 × 0.22 × 2.30 | center (a flat disc) |
| `demolition_barge` | the company ship: orbital-laser emitter, abduction beam source, title and loading art | 2.80 × 1.36 × 1.44 | center |
| `alien_intelligent` | trait `intelligent` | 1.00 × 1.36 × 0.60 | base |
| `alien_entropy` | trait `entropy_eater` | 0.94 × 1.29 × 0.82 | base |
| `alien_predator` | trait `predator` | 0.82 × 1.24 × 1.52 | base |
| `alien_lithovore` | trait `lithovore` | 1.74 × 1.01 × 1.18 | base |
| `alien_breeder` | trait `breeder` | 1.56 × 1.03 × 0.96 | base |
| `alien_boomer` | trait `boomer` | 1.44 × 1.11 × 0.92 | base |

- Alien keys come from `AlienTraitDef.modelKey`; they match the file names. A species with two traits uses the primary trait's model, tinted toward the secondary trait's `accentHex`.
- Pickaxe, drill, orbital laser, crusher and bypass have no model; they are effects only.
- **File facts that affect loading**: glTF 2.0, Y-up, one mesh per file with one primitive per material, 6–13 flat-color PBR materials (`baseColorFactor`, `metallicFactor`, `roughnessFactor`, `doubleSided`), **`POSITION` only**. There are no normals, UVs, textures, vertex colors or animations. three's `GLTFLoader` detects the missing normals and sets `flatShading = true` on the materials, which is the intended look. Do not call `computeVertexNormals()` expecting smooth shading. All motion (bobbing, swinging, swelling before a boomer explodes) is procedural transform animation in code.
- **Scale**: a model is authored at roughly one voxel wide. Draw entities at `scale = 0.8 × sizeVoxels` for aliens (`AlienStats.sizeVoxels`, growing with predator meals), `0.8` for robots and bombs, `1.0` for the cryo tower, `1.3` for the Dyson siphon, so they read clearly against 1.0-unit voxels without covering their neighbors.
- **Placement**: base-origin models sit with their origin at the center of the top face of the support voxel (`voxel center + 0.5 × up`). The Dyson siphon hovers 2 voxels above the surface, disc normal along `up`. The barge is not on the grid: park it at about `1.4 × N` from the origin on the camera's side.
- To regenerate the models: `blender -b --factory-startup --python-exit-code 1 --python scripts/blender/generate_assets.py` (see `docs/TOOLS_CHECK.md` for the Blender path).

---

## §8 UI state hooks and `window.__GAME_DEBUG__`

### 8.1 `ui/UiStore.ts`

The UI is plain DOM over the canvas. Panels never read simulation objects directly; they read one immutable snapshot.

```ts
interface UiState {
  phase: GamePhase;
  credits: number;
  resources: Record<MaterialCategory, number>;
  license: { level: number; xp: number; current: number; needed: number; progress: number; rank: RankId };
  upgradeLevels: Record<string, number>;
  tools: Array<{
    id: ToolId; unlocked: boolean; selected: boolean; affordable: boolean;
    cost: number;                 // getToolUsageCost on the current site, 0 if free
    cooldownRatio: number;        // 0 = ready
    placed: number; limit: number | null;
    disabled: boolean;            // event tools_disabled / robots_disabled
  }>;
  abductionMode: AbductionMode;
  bay: { used: number; capacity: number; stacks: BayStack[]; selectedKey: string | null };
  site: null | {
    templateId: string; tier: CosmicTier; targetName: string; noticeNumber: string;
    tempK: number; ambientTempK: number; freezeStagesK: number[]; belowCmb: boolean;
    progress: number; threshold: number;
    elapsedSec: number; targetSec: number;
    remainingVoxels: number; eventHorizonRemaining: number;
    effects: Array<{ kind: string; remainingSec: number }>;
    hover: null | { nameKo: string; formula: string; hpRatio: number; frozen: boolean; warningKo: string | null };
  };
  board: ContractOffer[];
  popup: null | { event: BureaucraticEvent; remainingSec: number };
  modal: null | { kind: 'intro' | 'promotion' | 'receipt' | 'ending'; payload: unknown };
}

class UiStore {
  getState(): UiState;
  subscribe(listener: (state: UiState, prev: UiState) => void): () => void;
  /** Subscribe to one slice; the listener runs only when the selected value changes (Object.is). */
  select<T>(selector: (s: UiState) => T, listener: (value: T, prev: T) => void): () => void;
}
```

- Discrete changes (phase, tool selection, purchases, popups, modals) publish immediately.
- Continuous values (credits, temperature, progress, cooldowns, hover) publish at most 10 times per second.
- `hover.warningKo` is `UI_TEXT.requiresFreezeWarning` for an unfrozen `requiresFreeze` voxel, `UI_TEXT.unfrozenWarning` for any other unfrozen fluid, else `null`.

### 8.2 DOM hooks

These attributes are a stable contract for automated checks. Keep them when restyling.

| Hook | Element |
|---|---|
| `body[data-ready="1"]` | boot finished |
| `body[data-phase]` | current `GamePhase` |
| `[data-ui="canvas"]` | the WebGL canvas |
| `[data-ui="hud-credits"]`, `hud-license`, `hud-temp`, `hud-progress`, `hud-timer` | HUD readouts (`data-value` holds the raw number) |
| `[data-ui="resource"][data-category="<MaterialCategory>"]` | resource counters |
| `[data-ui="tool-btn"][data-tool="<ToolId>"]` | toolbar buttons; also `data-selected`, `data-locked`, `data-cooldown` |
| `[data-ui="beam-mode"]` | abduction mode toggle (`data-mode`) |
| `[data-ui="board"]`, `[data-ui="offer"][data-index][data-template]`, `[data-ui="offer-accept"]` | contract board |
| `[data-ui="shop-open"]`, `[data-ui="shop"]`, `[data-ui="upgrade"][data-id]`, `[data-ui="upgrade-buy"][data-id]` | shop |
| `[data-ui="exchange-buy"][data-category]` | resource exchange |
| `[data-ui="bay"]`, `[data-ui="bay-stack"][data-key]` | containment bay |
| `[data-ui="popup"][data-event]`, `[data-ui="popup-choice"][data-choice="0\|1"]` | bureaucratic popup |
| `[data-ui="modal"][data-kind]`, `[data-ui="modal-confirm"]` | intro, promotion, receipt, ending |
| `[data-ui="abandon"]` | abandon contract |
| `[data-ui="toast"]` | toasts |

Keyboard: tool hotkeys as in `tools.ts`; `Q` toggles the abduction mode; `B` opens and closes the shop; `Escape` closes the top overlay. Ignore hotkeys while a text input has focus.

All visible text comes from `UI_TEXT`, the data definitions (`nameKo`, `descKo`, …) and `flavorText.ts`. The page font stack is already set in `index.html` (`--font-ui`). `logo_emblem.png` belongs on the loading screen and board header; `bureaucracy_seal.png` on notices and receipts.

### 8.3 `window.__GAME_DEBUG__`

Installed at boot step 7 in every build. It is the harness other agents use to test the game without playing it by hand, so it must stay working. All inputs and outputs are JSON-serializable except where noted.

```ts
interface GameDebugApi {
  readonly version: 1;
  ready: boolean;                               // true after boot step 9
  readonly errors: string[];                    // uncaught errors and unhandled rejections, newest last

  // ── read ──
  getState(): DebugSnapshot;
  getUiState(): UiState;
  listBodies(): Array<{ id: string; tier: number; unlockLicenseLevel: number; gridSize: number }>;
  getVoxel(i: number, j: number, k: number): null | { material: MaterialId; hp: number; maxHp: number; frozen: boolean; exposed: boolean };
  findVoxel(material?: MaterialId): null | { i: number; j: number; k: number };   // first exposed voxel, optionally of one material
  compareEstimate(): { templateId: string; expected: number; actual: number; ratio: number; byMaterial: Record<string, { expected: number; actual: number }> };
  getPerf(): { fps: number; drawCalls: number; voxelInstances: number; entities: number; simMsPerStep: number };

  // ── economy ──
  addCredits(amount: number): void;
  addResources(category: MaterialCategory | 'all', amount: number): void;
  setLicenseLevel(level: number): void;         // sets XP to that level's xpRequired; pays no bonuses
  setUpgradeLevel(id: string, level: number): void;
  maxUpgrades(): void;

  // ── contracts ──
  startContract(templateId: string, seed?: number): void;   // works from any phase; ignores license locks
  completeContract(): void;                     // force completion and go to the receipt
  abandonContract(): void;
  confirmModal(): void;                         // intro, promotion, receipt, ending

  // ── site ──
  setTemperature(tempK: number): void;
  destroyFraction(fraction: number): void;      // destroys that share of the remaining voxels, paying normally
  selectTool(id: ToolId): boolean;
  useToolAt(i: number, j: number, k: number): boolean;      // one use of the selected tool aimed at that voxel
  holdToolAt(i: number, j: number, k: number, seconds: number): void;   // hold tools; advances the simulation
  spawnAlien(trait: AlienTraitId, count?: number, secondary?: AlienTraitId): number;
  addToBay(trait: AlienTraitId, count?: number): void;
  triggerEvent(id: string): boolean;
  chooseEvent(choice: 0 | 1): void;

  // ── time ──
  setTimeScale(scale: number): void;            // 0 pauses
  step(seconds: number): void;                  // advance the simulation synchronously in fixed steps, no rendering

  // ── save ──
  save(): void;
  exportSave(): string;
  importSave(json: string): boolean;
  resetSave(): void;

  // ── view ──
  setCamera(azimuthDeg: number, polarDeg: number, distance?: number): void;
  screenshot(): string;                         // PNG data URL of the canvas
}

interface DebugSnapshot {
  phase: GamePhase;
  credits: number;
  resources: Record<MaterialCategory, number>;
  licenseLevel: number; licenseXp: number; rank: RankId;
  upgradeLevels: Record<string, number>;
  selectedTool: ToolId; abductionMode: AbductionMode;
  bay: { used: number; capacity: number; stacks: BayStack[] };
  site: null | {
    templateId: string; seed: number; targetName: string; tier: number; gridSize: number;
    tempK: number; ambientTempK: number;
    initialVoxels: number; remainingVoxels: number; progress: number; complete: boolean;
    elapsedSec: number; targetSec: number;
    frozenFluidVoxels: number; unfrozenFluidVoxels: number; eventHorizonRemaining: number;
    entities: Record<EntityKind, number>;
    aliens: { native: number; deployed: number; species: string | null };
    activeEffects: Array<{ kind: string; remainingSec: number }>;
    tally: { voxelIncome: number; consumableSpend: number; maxChainDepth: number; abducted: number };
  };
  popup: null | { eventId: string; remainingSec: number };
  stats: PlayerStats;
  assets: Record<string, 'glb' | 'procedural' | 'failed'>;
}
```

Behavioral requirements:

- `step(seconds)` must produce the same result as real time passing: it runs the same fixed-step update, just without waiting.
- `useToolAt` goes through the normal `ToolSystem` path (cooldown, cost, limits), so it can return `false`.
- Debug mutations emit the normal bus events so the UI stays in sync.
- A typical smoke test another agent will run:

  ```js
  const d = window.__GAME_DEBUG__;
  d.startContract('asteroid_c', 42);
  const v = d.findVoxel();
  d.selectTool('pickaxe');
  d.holdToolAt(v.i, v.j, v.k, 5);
  console.assert(d.getState().site.progress > 0);
  d.completeContract(); d.confirmModal();
  console.assert(d.getState().phase === 'board' && d.errors.length === 0);
  ```

---

## §9 Balance and verification

### 9.1 The simulator

```
node scripts/verify-balance.ts                # integrity checks + volume table + two simulated runs
node scripts/verify-balance.ts --breakdown    # adds the DPS share of each tool per contract
node scripts/verify-balance.ts --skill=0.6    # a slower player (aim efficiency × 0.6)
node scripts/verify-balance.ts --calibrate    # re-derives hpScale per body from targetClearSec
```

It exits with code 1 if any integrity check fails (dangling material ids, duplicate hotkeys, upgrades without a price curve, layers with gaps, structures that leave the grid, events without exactly two choices, and so on), if a route ends below license 12, or if any contract takes more than 30 simulated minutes (softlock). It warns if the simulated total leaves the 20–28 minute window.

The simulated player is diligent: always holding the best manual tool at 65–85% aim efficiency, using bombs, the crusher and the bypass on cooldown when they pay for themselves, filling robot and cooler slots at the start of each contract, buying the upgrade with the best DPS per credit as soon as it is affordable, and **never using aliens**. Aliens are a bonus on top of this curve. Real play is expected to be 15–25% slower.

**Run it after any change in `src/data/`** and update the summary comment at the bottom of `balance.ts` and the tables below.

### 9.2 Result of the current data (2026-12-14)

`무결성 검사 통과 (재질 32 · 천체 17 · 장비 11 · 업그레이드 46 · 이벤트 16)`

Total simulated time, license 1 → 12, including `BETWEEN_CONTRACT_SEC` (14 s) between contracts:

| Run | Total | Final license |
|---|---|---|
| Standard route (17 contracts) | **22:44** | 12 |
| Shuffled route (different order, other bodies) | **20:36** | 12 |
| Standard route, `--skill=0.6` | 31:54 | 12 |
| Shuffled route, `--skill=0.6` | 29:00 | 12 |

Per tier, standard route:

| Tier | Contracts | Time | Avg body HP | Avg DPS | Net income | Credits/min | License |
|---|---|---|---|---|---|---|---|
| T1 Asteroids | 4 | 4:03 | 7,856 | 158 | 8,919 | 2,202 | 1 → 3 |
| T2 Rocky planets | 3 | 4:04 | 160 k | 2,085 | 54,670 | 13,471 | 3 → 5 |
| T3 Giants | 2 | 3:09 | 4.93 M | 56,318 | 332 k | 105 k | 5 → 7 |
| T4 Stars | 3 | 4:20 | 14.9 M | 401 k | 3.80 M | 878 k | 7 → 9 |
| T5 Star system | 2 | 2:34 | 180 M | 5.69 M | 26.26 M | 10.23 M | 9 → 11 |
| T6 Galaxies | 3 | 4:35 | 5.39 B | 100 M | 310 M | 68.35 M | 11 → 12 |

Per body (volumes from `estimateBody`, times from the standard route; bodies marked † only appear in the shuffled route):

| Body | Grid | License | Voxels | Total HP | Max voxel HP | Rubble value | Base reward | Target | Simulated |
|---|---|---|---|---|---|---|---|---|---|
| `asteroid_c` | 15 | 1 | 650 | 1,200 | 3 | 748 | 300 | 1:00 | 0:48 |
| `asteroid_s` | 15 | 1 | 698 | 3,688 | 12 | 1,468 | 450 | 1:00 | 0:43 |
| `asteroid_m` | 17 | 2 | 879 | 12,621 | 26 | 3,066 | 900 | 1:10 | 0:56 |
| `comet_nucleus` | 17 | 2 | 769 | 13,918 | 24 | 1,259 | 600 | 1:00 | 0:40 |
| `desert_planet` | 19 | 3 | 2,091 | 39,677 | 123 | 7,460 | 4,000 | 1:15 | 0:57 |
| `lava_planet` | 21 | 3 | 2,572 | 109 k | 196 | 10,561 | 6,000 | 1:25 | 1:12 |
| `methane_moon` † | 19 | 3 | 2,216 | 36,938 | 42 | 7,191 | 4,500 | 1:15 | 0:58 |
| `ocean_world` | 23 | 4 | 3,428 | 331 k | 532 | 15,151 | 8,000 | 1:30 | 1:13 |
| `ice_giant` | 23 | 5 | 2,200 | 2.56 M | 22,000 | 86,043 | 45,000 | 1:40 | 1:20 |
| `gas_giant` | 25 | 6 | 2,170 | 7.29 M | 10,800 | 97,668 | 50,000 | 1:50 | 1:21 |
| `red_dwarf` | 25 | 7 | 2,483 | 9.25 M | 11,200 | 541 k | 280 k | 1:25 | 1:08 |
| `yellow_star` | 27 | 8 | 4,712 | 10.87 M | 5,950 | 604 k | 320 k | 1:30 | 1:14 |
| `blue_supergiant` | 27 | 8 | 7,166 | 24.61 M | 41,600 | 722 k | 400 k | 1:35 | 1:17 |
| `star_system` | 29 | 9 | 635 | 180 M | 1.33 M | 6.12 M | 3.0 M | 1:55 | 1:24, then 0:42 |
| `spiral_galaxy` | 31 | 11 | 1,529 | 1.89 B | 12.9 M | 40.4 M | 20 M | 1:50 | 1:22 |
| `ring_galaxy` | 31 | 11 | 1,275 | 3.86 B | 28.1 M | 40.4 M | 20 M | 1:45 | 1:15 |
| `elliptical_galaxy` | 31 | 11 | 1,687 | 10.4 B | 45.6 M | 45.6 M | 25 M | 2:00 | 1:16 |

How to read it:

- Each tier multiplies body HP by roughly 10–30× and income per minute by roughly 6–10×. Tool generations (drill → laser → crusher → bypass) and the license damage multiplier (1.0 → 1.8) close the gap. Staying in one tier to farm is deliberately a losing strategy.
- A repeated contract in the same tier is much faster than the first (the second star system takes 0:42). That is the intended "I got stronger" moment before the next tier.
- T4 and later include forced cooling waits of 15–46 s per contract in the simulation. In the real game the Dyson siphon's aura (factor 0.012) freezes plasma around it as soon as the global temperature is under about 4,000 K, so the player mines next to the siphon instead of waiting.
- End-state economy: about 300 M credits spent on upgrades and 47 M on consumables in both routes. Resource exchange purchases are 0.1% of upgrade spending on the standard route and 1.8% on the shuffled one. No route needed a resource that could not be obtained.

### 9.3 The knobs

| Knob | Where | Effect |
|---|---|---|
| `hpScale` | each template | Voxel HP multiplier. The main difficulty dial. `--calibrate` proposes values for `targetClearSec × 0.8`. |
| `valueScale` | each template | Rubble price multiplier. Sets income per contract. |
| `baseRewardCredits`, `licenseXp` | each template | Contract payout and how many contracts a tier takes. |
| `siteCostMult` | each template (1 / 5 / 35 / 260 / 2,200 / 16,000 by tier) | Scales consumable prices, bounties and indexed event amounts so they stay relevant in every tier. |
| `reheatRate`, `initialTempK`, `ambientTempK` | each template | How much cooling a site needs and how fast it warms back up. |
| `UPGRADE_COSTS`, `GLOBAL_UPGRADES[].cost` | `upgrades.ts` | Price curves. `cost = round2(baseCredits × creditGrowth^n)`. |
| `LICENSE_LEVELS` | `upgrades.ts` | XP thresholds, tier and tool gates, promotion bonuses, global damage multiplier. |
| `baseStats`, `upgrades[].perLevel` | `tools.ts` | Tool strength and growth. |

Known sensitivities: `asteroid_c` is pinned (first contract, `hpScale` 1) and everything early is tuned from it. Percent-of-max-HP damage (crusher, bypass) makes clear time insensitive to `hpScale` once those tools dominate, so calibrate T5 and T6 by their flat `power` and cooldowns rather than by `hpScale` alone.

### 9.4 What Step 3 must check against this

- `__GAME_DEBUG__.compareEstimate()` on every template: total voxels within ±15% of the "Voxels" column.
- A real first contract on `asteroid_c` with only the pickaxe and a few bombs should take about a minute.
- Playing normally, license 3 should arrive in roughly 4–6 minutes and license 12 in roughly 25–35 minutes.

---

## §10 Save format

- Storage: `localStorage[SAVE_KEY]` (`'pdc_save_v1'`), JSON. Valid v1 saves at `planet-demolition-corp/save/v1` migrate on load.
- Autosave every `AUTOSAVE_INTERVAL_SEC` (10 s) of real time, and immediately after a contract completes, a purchase, or a modal is confirmed. Wrap access in `try/catch`: storage can be unavailable on `file://` in some browsers, and the game must run without it.

```ts
interface SaveDataV1 {
  version: 1;
  savedAt: number;                              // Date.now()
  credits: number;
  resources: Record<MaterialCategory, number>;
  licenseXp: number;
  upgradeLevels: Record<string, number>;
  bay: Record<string, BayStack>;
  board: ContractOffer[];
  stats: PlayerStats;
  settings: { reducedMotion: boolean; sfxVolume: number };
}
```

- **The active site is not saved in v1.** Reloading during a contract returns to the board with the same offers; consumables spent on the unfinished contract are lost. Offers carry their `seed`, so the same body regenerates.
- On load, validate defensively: unknown upgrade ids are dropped, levels are clamped to `maxLevel`, missing resource categories become 0, a wrong `version` or malformed JSON starts a new game (keep the old string under `SAVE_KEY + '.bak'`).
- `resetSave` uses the `UI_TEXT.resetSave` / `resetConfirm` strings.

---

## §11 Performance and presentation budget

- Target 60 fps on integrated graphics at 1080p. The largest grid is 31³ = 29,791 cells, and the fullest body (`blue_supergiant`) has about 7,200 voxels, so instance counts are small. Draw calls should stay under about 60.
- Entity caps from the data: 28 aliens (`MAX_ALIENS_PER_SITE`), 12 robots, 5 cryo towers, 3 siphons, 7 armed bombs and 2 armed cryo bombs at maximum upgrades.
- Pool particles (cap about 2,000) and floating numbers (cap about 24). Late-game tools destroy hundreds of voxels in one frame; aggregate their feedback into one burst and one number.
- Respect `settings.reducedMotion`: no camera shake, no screen flashes.
- Set the renderer pixel ratio to `Math.min(devicePixelRatio, 2)`.
- Sound is optional. If added, synthesize it with WebAudio; do not add audio files.

---

## §12 Step 3 acceptance checklist

1. `npx tsc --noEmit` passes; `npm run build` produces a single `dist/index.html` that runs when opened from disk.
2. `node scripts/verify-balance.ts` still exits 0.
3. Boot follows §3; `body[data-ready="1"]` appears and `__GAME_DEBUG__.errors` is empty.
4. All 17 templates generate within the tolerances of §6.4 and are fully demolishable, including both `requiresFreeze` materials after `dyson_hawking`.
5. All 11 tools behave as their `mechanicsKo` says, with the hotkeys from `tools.ts`.
6. All 6 alien behaviors work natively and when deployed; abduct and deploy round-trip through the bay.
7. Thermal rules of §5.3 hold: freezing ladders, hysteresis, auras, flash freeze, floors.
8. Board → site → receipt → board works for a whole run to license 12 and the ending notice; abandon works; the resource exchange works.
9. Popup events appear, auto-dismiss to the second choice, and every `EventEffect` kind is implemented.
10. Save, reload, corrupted-save recovery and reset work.
11. The DOM hooks of §8.2 and the full `GameDebugApi` of §8.3 exist and behave as specified.
12. The game is playable with the `src/assets/models/` folder emptied (procedural fallbacks).
