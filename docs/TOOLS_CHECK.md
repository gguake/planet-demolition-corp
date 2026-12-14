# Tool availability check

Checked on 2026-12-14 from the Step 1 implementation sub-agent session (Claude Code harness, model `claude-fable-5-2`, non-interactive, Windows 10 Pro 10.0.19045).

Everything below describes **this session's tool context only**. Another agent, provider, or thread may see a different tool list, so re-check before depending on any of it.

## 1. Tripo MCP tools

**Yes, Tripo tools are available in this session.** Two Tripo MCP servers are connected and a third is listed but not usable.

| Server | What it is | State in this session |
|---|---|---|
| `tripo` | Tripo Studio MCP (connected personal Studio account) | Connected. Read-only probe succeeded. |
| `tripo-mcp` | "MCP for Tripo Blender addon" | Connected, but the Blender side is not reachable (see probe). |
| `tripo-studio-mcp` | Separate server entry | **Not available**: listed as requiring authentication, and this non-interactive session cannot run the OAuth flow. It exposes no tools here. |

A skill named `tripo-studio-mcp:tripo-studio-mcp` is also listed in this session ("Use the connected Tripo Studio MCP to create 3D models from text or images, edit geometry and materials, rig or animate models, import or export files, and track or recover Tripo tasks"). It was not invoked.

All Tripo tools are *deferred* in this harness: only their names are visible until the schemas are loaded with `ToolSearch` (`select:<name>`), after which they are callable.

### 1.1 `tripo` server — 39 tools (prefix `mcp__tripo__`)

Generation and editing:
`tripo_text_to_model`, `tripo_image_to_model`, `tripo_multiview_to_model`, `tripo_generate_multiview_images`, `tripo_complete_model`, `tripo_texture_model`, `tripo_generate_pbr`, `tripo_texture_upscale`, `tripo_upscale_image`, `tripo_split_image`, `tripo_remesh_model`, `tripo_smart_low_poly_model`, `tripo_segment_model`, `tripo_uv_unwrap`, `tripo_rig_model`, `tripo_retarget_model`, `tripo_text_to_motion`

Import, export, upload:
`tripo_import_model`, `tripo_export_model`, `tripo_copy_model`, `tripo_create_image_upload_grant`, `tripo_create_model_upload_grant`

Task tracking:
`tripo_get_model_task`, `tripo_get_model_task_progress`, `tripo_get_model_task_by_idempotency_key`, `tripo_get_image_task`, `tripo_get_image_task_by_idempotency_key`, `tripo_list_model_tasks`, `tripo_list_active_model_tasks`, `tripo_cancel_model_task`

Asset reads:
`tripo_get_model_asset`, `tripo_get_model_export`, `tripo_get_image_asset`, `tripo_get_motion_asset`, `tripo_list_model_assets`, `tripo_list_model_exports`, `tripo_list_image_assets`, `tripo_list_motion_assets`, `tripo_list_motion_presets`

Server notes that matter for a pipeline (from the server's own instructions):

- `tripo_get_model_asset` returns a preview image, part names and signed animation URLs, **never a model file**. To get a GLB: `tripo_export_model` → `tripo_get_model_export(task.export_id)`.
- Tasks are polled with `tripo_get_model_task` / `tripo_get_image_task` until terminal; `status="submit"` only means the submission was accepted.
- Use one stable `idempotency_key` per intent.

### 1.2 `tripo-mcp` server — 15 tools (prefix `mcp__tripo-mcp__`)

`create_3d_model_from_text`, `get_task_status`, `import_tripo_glb_model`, `execute_blender_code`, `get_scene_info`, `get_object_info`, `create_object`, `modify_object`, `delete_object`, `set_material`, `set_texture`, `get_polyhaven_status`, `get_polyhaven_categories`, `search_polyhaven_assets`, `download_polyhaven_asset`

### 1.3 Probes actually run

Only read-only calls were made. **No generation task was submitted**, so no Tripo credits were spent and end-to-end generation is unverified.

| Call | Result |
|---|---|
| `ToolSearch` for the Tripo tool schemas | Schemas loaded; tools became callable. |
| `mcp__tripo__tripo_list_model_assets` with `page_size: 1` | Success. The connected Studio account returned one asset. (Asset details and signed URLs are deliberately not recorded here.) |
| `mcp__tripo-mcp__get_scene_info` | Failed with: `Could not connect to Blender. Make sure the Blender addon is running.` |

What this means in practice:

- The **Studio path works** from this session for listing, and the generate → export → download chain is exposed. Downloading an exported GLB needs an ordinary HTTP GET of a signed URL from the shell.
- The **Blender-addon path does not work right now**. It needs a running Blender GUI instance with the Tripo addon's MCP server started. Headless `blender -b` does not provide it.

## 2. Local toolchain

| Tool | Path | Version |
|---|---|---|
| Node.js | `C:\Program Files\nodejs\node.exe` | v24.18.1 |
| npm | `C:\Program Files\nodejs\npm.ps1` (PowerShell shim; `npm.cmd` sits next to it) | 11.16.0 |
| npx | `C:\Program Files\nodejs\npx.ps1` | bundled with npm 11.16.0 |
| Blender (on `PATH`) | `C:\Users\User\AppData\Local\Programs\Blender Foundation\Blender 4.5\blender.exe` | 4.5.10 LTS |
| Blender (second install) | `C:\Program Files\Blender Foundation\Blender 4.5\blender.exe` | 4.5.10 LTS |

Project packages as installed (`npm ls --depth=0`):

```
planet-demolition-corp@0.1.0
+-- @types/three@0.172.0
+-- three@0.172.0
+-- typescript@7.0.2
+-- vite-plugin-singlefile@2.3.4
`-- vite@8.4.2
```

Node 24 runs TypeScript files directly (type stripping), which is how `node scripts/verify-balance.ts` works with no build step. This is why the data files use `.ts` import extensions, `import type`, and no enums.

## 3. Assets already in the tree

These were present when this check ran. They were produced by `scripts/blender/generate_assets.py` (headless Blender), not by Tripo and not by this sub-agent.

- `src/assets/models/*.glb` — 12 files, 12–34 kB each: `slave_robot`, `bomb`, `cryo_bomb`, `cryo_tower`, `dyson_cooler`, `demolition_barge`, `alien_intelligent`, `alien_entropy`, `alien_predator`, `alien_lithovore`, `alien_breeder`, `alien_boomer`
- `src/assets/images/` — `logo_emblem.png`, `bureaucracy_seal.png`, `space_backdrop.jpg`
- `assets/renders/asset_sheet.png` — contact sheet of the 12 models

Measured GLB facts (parsed from the files): glTF 2.0 from "Khronos glTF Blender I/O v4.5.51", one node and one mesh per file, 6–13 flat-color PBR materials, `POSITION` attribute only (no normals, UVs, vertex colors, textures or animations), Y-up, origin at the base for everything except `demolition_barge` and `dyson_cooler` (centered), roughly 1 unit wide and 1.0–1.6 units tall. `docs/ARCHITECTURE.md` §7 covers how to load them.

## 4. Single-file build check

Verified with Vite 8.4.2 and vite-plugin-singlefile 2.3.4 using this repo's `vite.config.ts`:

- `npm run build` (`tsc && vite build`) exits 0 and emits only `dist/index.html`, with one inline `<script>` and no external references.
- A GLB imported as `import url from './x.glb?url'`, as bare `import url from './x.glb'`, or through `import.meta.glob('./assets/models/*.glb', { eager: true, query: '?url', import: 'default' })` is inlined as `data:model/gltf-binary;base64,…`. All 12 existing models inlined this way gave a 455 kB `index.html` (132 kB gzip) together with the Step 1 stub.
