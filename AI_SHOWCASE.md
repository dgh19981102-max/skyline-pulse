# AI-Powered Workflow Story — From 2D Aim Trainer to a Brutalist AAA-Grade 3D WebGL FPS

> **Bonus Category Entry**: *Best AI-Powered Workflow Story*  
> **Project**: **SKYLINE OPS 3.0** (*Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 3: Event Mini Game*)  
> **Live Demo**: [https://dgh19981102-max.github.io/skyline-pulse/](https://dgh19981102-max.github.io/skyline-pulse/) · **Stage TV**: [/#stage](https://dgh19981102-max.github.io/skyline-pulse/#stage)

---

## 1. The Turning Point: Why Human Playtesting + AI Killed Two Prototypes & Pushed Through 16 Versions

Most hackathon entries stop at their first working build. With an AI-accelerated engineering loop backed by **JetBrains WebStorm 2026.3.1**, **Blender 5.3.1**, and strict TypeScript contracts, we threw away two working prototypes and executed **sixteen playtest-driven iterations** across three major architectural generations:

1. **Prototype v1 (2D Aim Trainer)** — Shipped fast, worked offline, synced to a second monitor... and felt immediately generic during playtesting because dozens of booth entries look identical.
2. **Prototype v2 (2D Top-Down Parry Action)** — More energetic, but still lacked the *"stop-in-your-tracks"* VALORANT / esports FPS magnetism needed at a Cloud9 booth.
3. **Generation 2.0 (v3 → v13): True 60FPS Blender-Powered 3D Mega-Stadium FPS** — Because our booth bus (`BoothSync.ts`), offline storage (`LeaderboardStore.ts`), and Stage TV (`StageMonitorView.ts`) were decoupled behind strict TypeScript interfaces (`src/types.ts`), we upgraded to full Three.js + Blender PBR without breaking a single byte of `<5ms` offline dual-screen sync.
4. **Generation 3.0 (v14 → v16): Brutalist Industrial Overhaul** — Comparing our 2.0 build against modern showcase Three.js FPS benchmarks exposed five visual gaps: floating weapons without hands, flat neon walls, static cover without destructibility, and a Boss without reactive shader shields. We overhauled the entire rendering, shader, and Blender asset pipeline to close every single gap.

![SKYLINE OPS 3.0 Live Gameplay — Gloved Hands, OLED Ammo Counter & Skylight God Rays](./docs/media/skyline-ops-3d-arena.png)

---

## 2. Playtest-Driven Evolution Enabled by AI + WebStorm + Blender

| Iteration | Real Playtest Finding | Architectural Solution |
|---|---|---|
| **v3 → v5** | Blocky flat arena lacked depth; walk-ups needed approachability while pros wanted high stakes. | Built a **66m × 66m multi-level arena** with 4 walkable ramps (`sampleRampHeight`), 4 Jump Pads, 2 Speed Strips, 6 Explosive Barrels, 3 shootable 3D Power-Ups, **3-tier difficulty economy** (`1.0x Cap 12K / 1.2x Cap 25K / 1.5x Unlimited` with independent Ground/Air caps `3/1`, `5/2`, `8/4`), stage-alias signing, and a **minimalist `#1` Idle Champion Display**. |
| **v6 → v8** | Needed stronger combat telemetry, high-ground incentives, and marathon booth stability. | Tuned Nightmare to `1.2x` enemy damage (`22`) with **strict zero healing + 8s temporary shield only**; added **36m rotating minimap radar**, **360° directional damage arc**, golden **Sky Deck `1.25x` High-Ground Zone**, `[F]` weapon inspect, Boss/ACE slow-mo finishers, native **Gamepad API**, and route code-splitting (`StageMonitorView` = `3.13 kB gzip`, **0 KB Three.js**). |
| **v9 → v13** | Primitive code geometry couldn't match dedicated 3D game studio silhouettes; IBL triple-stacking initially caused wall glare. | Scripted a **Blender 5.3.1 `bpy` hard-surface asset pipeline** exporting 7 beveled `.glb` models with named animation pivots; calibrated `scene.environmentIntensity = 0.36`, exposure `0.94`, selective `UnrealBloomPass` threshold `0.98`, 3D brass shell ejection, and clean `pagehide`/`beforeunload` Web Audio + WebGL teardown. |
| **v14 → v16 (3.0)** | Side-by-side visual review showed floating guns, flat neon grids, and a static Boss lacked AAA industrial weight. | Resculpted all 7 Blender `.glb` assets into a **matte charcoal + satin white + molten amber** tri-tone system with **articulated FPS gloved hands, armored wrist-pad, octagonal holo sights, 10-clamp EM coils, and a 14,100-face twin-pod Boss**; added **procedural weathered concrete PBR maps + skylight god rays**, **live rear-receiver OLED `CanvasTexture` ammo counter**, **12 shatterable 3D glass railings**, and a **custom GLSL hexagonal honeycomb Boss energy shield** with real-time 3D hit-point impact waves. |

![APEX SENTINEL Boss with Custom GLSL Hexagonal Energy Shield](./docs/media/skyline-ops-v3-boss-shield.png)

---

## 3. Real Production Bugs Caught & Resolved Along the Way

- **Service Worker Cache Interception on `.glb` Upgrades (`v14 → v15`)**: Live screenshot QA caught that first-time visits after a redeploy still received cached 2.0 `.glb` models while the new Service Worker installed in the background. Adding explicit versioned asset URLs (`?v30` in `ModelLibrary.ts` + `public/sw.js`) guaranteed immediate cache-busting on first load while preserving 100% offline kiosk caching.
- **glTF vs. `CanvasTexture` UV `flipY` Orientation (`v15 → v16`)**: Visual inspection of the live `[F]` weapon inspect screenshot caught inverted `V / 09` stenciled side decals caused by glTF top-left UV conventions conflicting with Three.js's default `CanvasTexture.flipY = true`. Setting `tex.flipY = false` exclusively on weapon livery textures (while preserving standard orientation on architectural walls) fixed it immediately.
- **Triple-Stacked IBL Glare & 12-Hour GPU Stability**: Calibrating `scene.environmentIntensity = 0.36`, pooling particle/shard/casing materials, and adding explicit `pagehide`/`beforeunload` teardown eliminated glare, memory drift, and Electron/browser tab-close hangs.
- **JetBrains WebStorm 2026.3.1 Verification Loop**: Strict TypeScript diagnostics (`tsc --noEmit` — 0 errors) and the built-in **Vitest** runner (`5/5 passed in 32ms`) inside WebStorm (`.idea/` committed to the repo) caught strict type narrowing and audio parameter bugs immediately as we scaled across 16 iterations.

![JetBrains WebStorm 2026.3.1 Running Vitest Suite on SKYLINE OPS](./docs/media/webstorm-vitest-workflow.jpg)

---

## 4. Measurable Outcome

- **7 Tri-Tone Blender 5.3 PBR `.glb` Assets**: Cached 100% offline (`?v30` in PWA v16), including a `72-mesh / 14,100-face` Boss
- **Stage TV Bundle (`/#stage`)**: `3.13 kB gzip` (**0 KB Three.js** loaded on the spectator display)
- **Play Station App Code**: `38.87 kB gzip` (`+ 165.21 kB gzip` tree-shaken `three-core` with `GLTFLoader`, `RoomEnvironment`, `UnrealBloomPass` & custom GLSL shaders)
- **Automated Verification**: `5 / 5 Vitest tests passing` + `tsc --noEmit` (`0 errors`) + `0 runtime Console / Page / WebGL errors` verified live on GitHub Pages
