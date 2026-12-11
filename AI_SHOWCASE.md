# AI-Powered Workflow Story — From 2D Aim Trainer to a Blender-Powered 3D Esports Mega-Stadium FPS

> **Bonus Category Entry**: *Best AI-Powered Workflow Story*  
> **Project**: **SKYLINE OPS 2.0** (*Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 3: Event Mini Game*)  
> **Live Demo**: [https://dgh19981102-max.github.io/skyline-pulse/](https://dgh19981102-max.github.io/skyline-pulse/) · **Stage TV**: [/#stage](https://dgh19981102-max.github.io/skyline-pulse/#stage)

---

## 1. The Turning Point: Why Human Playtesting + AI Killed Our First Two Prototypes

Most hackathon entries stop at their first working build. With an AI-accelerated engineering loop backed by **JetBrains WebStorm 2026.3.1**, **Blender 5.3.1**, and strict TypeScript contracts, we threw away two working prototypes and completed **nine playtest-driven iterations**:

1. **Prototype v1 (2D Aim Trainer)** — Shipped fast, worked offline, synced to a second monitor... and felt immediately generic during playtesting because dozens of booth entries look identical.
2. **Prototype v2 (2D Top-Down Parry Action)** — More energetic, but still lacked the *"stop-in-your-tracks"* VALORANT / esports FPS magnetism needed at a Cloud9 booth.
3. **Final Pivot (v3 → v13): True 60FPS Blender-Powered Three.js 3D Mega-Stadium FPS** — Because our booth bus (`BoothSync.ts`), offline storage (`LeaderboardStore.ts`), and Stage TV (`StageMonitorView.ts`) were decoupled behind strict TypeScript interfaces (`src/types.ts`), we upgraded the entire gameplay & 3D rendering pipeline without breaking a single byte of `<5ms` offline dual-screen sync.

![SKYLINE OPS 2.0 Mega-Stadium Live Gameplay](./docs/media/skyline-ops-3d-arena.png)

---

## 2. Playtest-Driven Evolution Enabled by AI + WebStorm + Blender

| Iteration | Real Playtest Finding | Architectural Solution |
|---|---|---|
| **v3 → v5** | Blocky flat arena lacked depth; walk-ups needed approachability while pros wanted high stakes. | Built a **66m × 66m multi-level arena** with 4 walkable ramps (`sampleRampHeight`), 4 Jump Pads, 2 Speed Strips, 6 Explosive Barrels, 3 shootable 3D Power-Ups, **3-tier difficulty economy** (`1.0x Cap 12K / 1.2x Cap 25K / 1.5x Unlimited` with independent Ground/Air caps `3/1`, `5/2`, `8/4`), stage-alias signing, and a **minimalist `#1` Idle Champion Display**. |
| **v6 → v8** | Needed stronger combat telemetry, high-ground incentives, and marathon booth stability. | Tuned Nightmare to `1.2x` enemy damage (`22`) with **strict zero healing + 8s temporary shield only**; added **36m rotating minimap radar**, **360° directional damage arc**, golden **Sky Deck `1.25x` High-Ground Zone**, diegetic ammo rails, `[F]` weapon inspect, Boss/ACE slow-mo finishers, native **Gamepad API**, and route code-splitting (`StageMonitorView` = `3.13 kB gzip`, **0 KB Three.js**). |
| **v9 → v10** | Primitive code geometry couldn't match dedicated 3D game studio silhouettes. | Scripted an original **Blender 5.3.1 `bpy` hard-surface asset pipeline** exporting 7 multi-material beveled `.glb` models (`vortex9`, `operator`, `pulse12`, `striker`, `heavy`, `drone`, `boss`) with named animation pivots (`AmmoRail`, `LeftLeg`, `RightLeg`, `HeadGroup`, `RotorL/R`, `Ring1/2`, `Pylons`, `CoreGroup`), integrated via `GLTFLoader` + `PMREMGenerator` (`RoomEnvironment`) + **3D Esports Mega-Stadium** (360° grandstands, floating Jumbotron, volumetric searchlights) + `UnrealBloomPass` + **3D physical shell ejection**. |
| **v11 → v13** | Playtesting revealed IBL + sun light triple-stacking caused glare, weapons/mechs could carry richer micro-detail, and tab unload needed clean audio teardown. | Resculpted all 7 Blender `.glb` models (`1.0 MB` total: PEQ laser, angled foregrip, skeleton sniper stock & folded bipod, **4 side-saddle 12G shotgun shells**, dorsal 6-cell missile pods, 6-barrel Gatlings, V-tail drone fins & 10,584-face rune Boss); calibrated `environmentIntensity: 0.36`, exposure `0.94`, and selective bloom threshold `0.98`; added clean `pagehide`/`beforeunload` Web Audio + WebGL disposal. |

![7 Original Blender 5.3 Hard-Surface PBR Models](./docs/media/blender-models-showcase.png)

---

## 3. Real Production Bugs Caught & Resolved Along the Way

- **PWA Stale Cache Blank Screen**: Refactored `public/sw.js` from Cache-First to **Network-First for HTML navigation + Cache-First for hashed chunks & offline `.glb` models**, eliminating blank screens after redeploys while keeping 100% offline booth readiness.
- **Triple-Stacked IBL Glare**: Adding `RoomEnvironment` IBL on top of bright stadium lights initially over-exposed mid-tone walls. Calibrating `scene.environmentIntensity = 0.36` preserved razor-sharp specular highlights on brushed titanium and chrome barrels while keeping the midnight-blue esports stadium crisp and comfortable for long sessions.
- **Clean Tab Unload & 12-Hour GPU Stability**: Pooled particle/casing materials prevent GPU RAM drift over 12-hour expo runs, and explicit `pagehide`/`beforeunload` cleanup cleanly closes `AudioContext`, `EffectComposer`, `BroadcastChannel`, and Pointer Lock.
- **JetBrains WebStorm 2026.3.1 Verification Loop**: Strict TypeScript diagnostics (`tsc --noEmit` — 0 errors) and the built-in **Vitest** runner (`5/5 passed in 32ms`) inside WebStorm (`.idea/` committed to the repo) caught type narrowing issues immediately as we scaled from pure procedural meshes to async `GLTFLoader` PBR assets.

![JetBrains WebStorm 2026.3.1 Running Vitest Suite on SKYLINE OPS](./docs/media/webstorm-vitest-workflow.jpg)

---

## 4. Measurable Outcome

- **7 Original Blender 5.3 PBR `.glb` Assets**: `1.0 MB` total (`public/models/*.glb`, cached offline in PWA v13)
- **Stage TV Bundle (`/#stage`)**: `3.13 kB gzip` (**0 KB Three.js** loaded on the spectator display)
- **Play Station App Code**: `34.32 kB gzip` (`+ 165.19 kB gzip` tree-shaken `three-core` with `GLTFLoader`, `RoomEnvironment` & `UnrealBloomPass`)
- **Automated Verification**: `5 / 5 Vitest tests passing` + `tsc --noEmit` (`0 errors`) + `0 runtime Console / Page / WebGL errors` verified live on GitHub Pages
