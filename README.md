# SKYLINE OPS 2.0 — 3D WebGL Esports Mega-Stadium Booth FPS

> **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 3: Event Mini Game**  
> A zero-install, **60FPS Three.js WebGL 3D First-Person Tactical Shooter** with **7 original Blender 5.3 hard-surface PBR `.glb` models** (`1.0 MB` total), PMREM metallic reflections, a 360° **Esports Mega-Stadium** with floating holographic Jumbotron & sweeping volumetric searchlights, selective `UnrealBloomPass` glow, 3D physical shell ejection, and a zero-Wi-Fi **2nd-Monitor Stage TV Broadcast** (`3.13 kB gzip` — zero Three.js loaded on the spectator display!).

- **Live Playable 3D FPS Station (`/`)**: [https://dgh19981102-max.github.io/skyline-pulse/](https://dgh19981102-max.github.io/skyline-pulse/)
- **2nd-Monitor Live Stage TV (`/#stage`)**: [https://dgh19981102-max.github.io/skyline-pulse/#stage](https://dgh19981102-max.github.io/skyline-pulse/#stage)
- **Bonus Category Entry (*Best AI-Powered Workflow Story*)**: [`AI_SHOWCASE.md`](./AI_SHOWCASE.md)
- **License**: [MIT License](./LICENSE)

![SKYLINE OPS 2.0 Mega-Stadium with Floating Jumbotron, Grandstands & Blender PULSE-12 Side-Saddle Shells](./docs/media/skyline-ops-3d-arena.png)

---

## 7 Original Blender 5.3 Hard-Surface PBR Models (`public/models/*.glb`)

Built natively in **Blender 5.3.1** (`bmesh` multi-segment bevels, notched Picatinny rails, translucent holo optics, hydraulics, dorsal missile pods, and rune-studded gyro rings) and cached offline in the PWA Service Worker (`public/sw.js`):

![7 Original Blender 5.3 Hard-Surface PBR Models Showcase](./docs/media/blender-models-showcase.png)

- **`[1] VORTEX-9 Pulse Rifle` (`vortex9.glb`, 170 KB)**: Under-barrel angled foregrip, right-side green PEQ laser module, notched Picatinny rail, open-frame holographic reflex sight, chrome stepped barrel, trigger guard, glowing energy mag, and live diegetic `AmmoRail` + `[F]` VALORANT-style inspect.
- **`[2] SKYLINE OP Rail Sniper` (`operator.glb`, 131 KB)**: Skeletonized sniper stock, folded tactical bipod, 7 gold electromagnetic accelerator coils, elevation/windage scope turrets, full-screen RMB holographic scope, and piercing laser tracers.
- **`[3] PULSE-12 Combat Shotgun` (`pulse12.glb`, 120 KB)**: Twin heavy chrome barrels, perforated top heat shield, ribbed pump forend, ghost-ring iron sight, and **4 visible crimson/brass 12-gauge shells mounted on a side-saddle carrier**.
- **4 Articulated Mechs & Raid Boss**: `CYBER STRIKER` (`striker.glb`, 82 KB — V-armor, waist pistons, dual-antenna aero helmet), `AEGIS TITAN HEAVY` (`heavy.glb`, 136 KB — twin dorsal 6-cell missile pods, 6-barrel rotary Gatlings & gold T-visor), `VALKYRIE DRONE` (`drone.glb`, 144 KB — swept V-tail fins, iris camera gimbal, 4-strut ducted rotors), and `APEX SENTINEL` (`boss.glb`, 224 KB, 10,584 faces — 6 opening armor petals, 8-node rune-studded dual gyro rings, 4 obelisk pylons & pulsing golden `2.5x` crit core).

---

## Core Arena, Combat & Booth Features

1. **66m × 66m Interactive 3D Esports Mega-Stadium (`src/fps/ArenaBuilder.ts`)**
   - **High-Contrast Anti-Glare Lighting**: Calibrated `PMREMGenerator` + `RoomEnvironment` (`environmentIntensity: 0.36`), `2048×2048` `PCFSoftShadowMap` shadows, and selective `EffectComposer + UnrealBloomPass + OutputPass` (`threshold: 0.98`) so metallic bevels and neon rings pop without glare.
   - **Grand Finals Atmosphere**: 360° tiered spectator grandstands with shimmering crowd LEDs, slowly rotating 4-sided floating **Holographic Jumbotron**, overhead neon sky ring & steel trusses, and 4 sweeping additive volumetric searchlights.
   - **Tactical Verticality & Interactive Props**: 4 smooth walkable/slideable ramps (`sampleRampHeight`), golden **Central Sky Deck (`1.25x` High-Ground Score Multiplier)**, 4 Jump Pads, 2 Speed Boost Strips, 6 shootable Explosive Cyber Barrels (`9.5m` AoE, `14s` respawn), and 3 shootable 3D Power-Ups (**🛡 Shield / 💥 EMP Clear / ⚡ Overclock**).
   - **Tactile Gunplay**: Spinning **3D physical brass & crimson shotgun shell ejection**, rising muzzle smoke puffs, **36m rotating minimap radar**, **360° directional damage arc**, **`[E]` Bullet Time**, `0.35s` **Boss/ACE cinematic slow-mo finishers**, pure Web Audio synthesized SFX, and **plug-and-play USB Gamepad API** support.

2. **3-Tier Booth Difficulty & Balanced Leaderboard Economy (`src/engine/ScoringSystem.ts`)**
   - **🟢 ROOKIE (`1.0x`, Cap `12,000`)**: `Ground ≤3 / Air ≤1`, `150 HP`, auto-regen, generous headshot hitbox & gentle aim assist — walk-up fans score headshots within 10 seconds.
   - **🔵 VETERAN (`1.2x`, Cap `25,000`)**: `Ground ≤5 / Air ≤2`, `100 HP` — balanced esports pacing.
   - **🔴 NIGHTMARE (`1.5x`, Unlimited)**: `Ground ≤8 / Air ≤4`, `1.2x` enemy damage (`22`), **strictly zero HP healing**, shield pickups grant **8s temporary over-shield only** — the proving ground for the `#1` Booth Crown.

3. **Zero-Wi-Fi Dual-Screen Broadcast & 12-Hour Kiosk Resilience (`src/booth/`)**
   - **Screen 1 (`/`) & Screen 2 (`/#stage`)**: Instant `<5ms` local sync over `BroadcastChannel` + `localStorage` fallback + Network-First PWA Service Worker (`public/sw.js` caching all 7 `.glb` models offline!), with one-click offline dual-screen launcher (`start-booth.bat` / `npm run booth`).
   - **Code-Split Efficiency**: `StageMonitorView.js` loads only **`3.13 kB gzip` (0 KB Three.js)**; `PlayStationView.js` is **`34.32 kB gzip`** (`+ 165.19 kB gzip` `three-core` including `GLTFLoader`, `RoomEnvironment`, and `UnrealBloomPass`).
   - **Kiosk Guardrails**: Post-match **stage-alias signing**, **minimalist Idle Champion Display** showing only the `#1` champion's alias & score, 1080×1350 PNG Combat Card export, CSV Ops export, two-click destructive wipe confirmation, color-pooled WebGL materials, and clean `pagehide`/`beforeunload` audio & GPU disposal.

---

## Built & Verified with JetBrains WebStorm 2026.3.1

Genuine JetBrains project configuration (`.idea/`) created and verified in **JetBrains WebStorm 2026.3.1** (strict `tsc --noEmit` 0 errors, integrated Vitest runner `5/5 passed`).

![JetBrains WebStorm 2026.3.1 Running Vitest Suite on SKYLINE OPS](./docs/media/webstorm-vitest-workflow.jpg)

---

## Run, Test & Launch Booth Locally

```bash
npm install
npm test        # Vitest unit tests (difficulty caps, ramp math, Sky Deck zone, leaderboard alias)
npm run dev     # Vite dev server
npm run build   # Strict tsc --noEmit + code-split production WebGL bundle
npm run booth   # Offline kiosk preview server (or double-click start-booth.bat for dual-screen)
```
