# AI-Powered Workflow Story — From 2D Aim Trainer to a 60FPS 3D WebGL Booth FPS

> **Bonus Category Entry**: *Best AI-Powered Workflow Story*  
> **Project**: **SKYLINE OPS** (*Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 3: Event Mini Game*)  
> **Live Demo**: [https://dgh19981102-max.github.io/skyline-pulse/](https://dgh19981102-max.github.io/skyline-pulse/) · **Stage TV**: [/#stage](https://dgh19981102-max.github.io/skyline-pulse/#stage)

---

## 1. The Turning Point: Why Human Playtesting + AI Killed Our First Two Prototypes

Most hackathon entries stop at their first working build. With an AI-accelerated engineering loop backed by **JetBrains WebStorm 2026.3.1** and strict TypeScript contracts, we threw away two working prototypes in a single day after real human playtesting:

1. **Prototype v1 (2D Aim Trainer)** — Shipped fast, worked offline, synced to a second monitor... and felt immediately generic during playtesting because dozens of booth entries look identical.
2. **Prototype v2 (2D Top-Down Parry Action)** — More energetic, but still lacked the instant *"stop-in-your-tracks"* VALORANT / esports FPS energy needed at a Cloud9 booth.
3. **Final Pivot (v3 → v8): True 60FPS Three.js WebGL 3D Booth FPS** — Because our booth bus (`BoothSync.ts`), offline storage (`LeaderboardStore.ts`), and Stage TV (`StageMonitorView.ts`) were decoupled behind strict TypeScript interfaces (`src/types.ts`), we replaced the entire gameplay engine with a procedural **Three.js 3D First-Person Shooter** without breaking a single byte of `<5ms` offline dual-screen sync.

![SKYLINE OPS 3D Arena with Real-Time Soft Shadows & Weapon Inspect](./docs/media/skyline-ops-3d-arena.png)

---

## 2. Six Real Playtest-Driven Iterations Enabled by AI + WebStorm

Each major jump came directly from hands-on playtesting feedback turned into modular TypeScript + Vitest verification within minutes:

| Iteration | Real Playtest Bottleneck | Architectural Solution |
|---|---|---|
| **v3 → v4** | Basic blocky targets felt flat; newcomers struggled while FPS veterans wanted chaos. | Built articulated 3D enemy rigs (`EnemyModelFactory.ts`) with animated legs, twin drone rotors & orbiting boss pylons; introduced **3 difficulty tiers** with independent **Ground / Air concurrent caps** (`3/1`, `5/2`, `8/4`), exact score multipliers (`1.0x / 1.2x / 1.5x`), and score caps (`12k / 25k / Unlimited`). |
| **v4 → v5** | Flat arena lacked vertical play and booth spectators needed a clean idle screen. | Expanded to a **66m × 66m interactive arena** with 4 smooth sloped ramps (`sampleRampHeight`), 4 Jump Pads, 2 Speed Strips, 6 shootable Explosive Cyber Barrels, 3 shootable 3D Power-Ups (Shield / EMP Clear / Overclock), post-match **stage-alias signing**, and a **minimalist Idle Champion Display** showing only the `#1` alias & score. |
| **v5 → v6** | Nightmare at `1.5x` enemy damage (`27`) felt slightly overtuned; arena needed brighter shadows and smaller chunks. | Tuned Nightmare to `1.2x` (`22` dmg) with **strict zero healing + 8s temporary shield only**; upgraded lighting to bright Cloud9 twilight + `2048×2048` `PCFSoftShadowMap` shadows; replaced `import * as THREE` with named imports + lazy route code-splitting so Stage TV loads **`3.13 kB gzip` (0 KB Three.js!)**. |
| **v6 → v7** | 12-hour expo kiosks need situational awareness, leak immunity, and idiot-proof controls. | Added a **36m rotating minimap radar**, **360° directional damage arc**, color-pooled `MeshBasicMaterial` particle pool (zero GPU material leak over marathon runs), two-click destructive reset guard, and one-click `start-booth.bat` dual-screen offline launcher. |
| **v7 → v8** | Final "booth wow-factor" polish for players and spectators. | Added the golden **Sky Deck `1.25x` High-Ground Zone** (`isInSkyDeckZone`), diegetic gun-side ammo energy rails, `[F]` weapon inspect flourish, `0.35s` Boss/ACE slow-motion finishers, and native **Gamepad API** support. |

---

## 3. Real Engineering Bugs Caught During the AI Workflow

AI is not magic — verifying every iteration in real browsers and **JetBrains WebStorm 2026.3.1** caught subtle production issues early:

- **PWA Stale Cache Blank Screen**: Our first Cache-First Service Worker served a cached `index.html` pointing to deleted hashed JS chunks after a GitHub Pages deploy. Refactoring `public/sw.js` to **Network-First for HTML navigation + Cache-First for hashed assets** fixed zero-blank-screen redeploys while keeping 100% offline booth reliability.
- **Restricted-Environment Pointer Lock Rejection**: Calling `canvas.requestPointerLock()` synchronously threw an uncaught `WrongDocumentError` in automated/sandboxed webviews. Wrapping it in `Promise.resolve(canvas.requestPointerLock?.()).catch(() => {})` with automatic drag-look fallback eliminated all runtime console errors (`0 Console / 0 Page / 0 WebGL errors`).
- **JetBrains WebStorm 2026.3.1 Verification Loop**: Opening the workspace in **WebStorm 2026.3.1** (`.idea/` committed to the repository) let us validate strict TypeScript types across the Three.js scene graph, run our **Vitest suite (`5/5 passed in 32ms`)** directly from the editor gutter, and verify zero-warning production builds.

![JetBrains WebStorm 2026.3.1 Running Vitest Suite on SKYLINE OPS](./docs/media/webstorm-vitest-workflow.jpg)

---

## 4. Measurable Outcome

- **Stage TV Bundle (`/#stage`)**: `3.13 kB gzip` (0 KB Three.js loaded on the spectator display)
- **Play Station Core (`PlayStationView.js`)**: `31.33 kB gzip` (+ `132.48 kB gzip` tree-shaken `three-core.js`)
- **Automated Verification**: `5 / 5 Vitest tests passing (32 ms)` + `tsc --noEmit` (`0 errors`) + `0 runtime Console / WebGL errors` verified live on GitHub Pages
- **Zero External Media**: 100% procedural 3D geometry, procedural `CanvasTexture` PBR materials, and pure Web Audio API synthesized sound effects — runs forever offline at any event booth.
