# SKYLINE OPS 3.0 — Brutalist 3D WebGL Esports Booth FPS

> **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 3: Event Mini Game**  
> A zero-install, **60FPS Three.js WebGL 3D First-Person Tactical Shooter** set inside a weathered **Brutalist Concrete Testing Facility (`CLOUD9 // SECTOR 09`)** with **7 tri-tone Blender 5.3 industrial PBR `.glb` models**, articulated **first-person tactical gloved hands**, a **live rear-receiver OLED digital ammo display**, **12 shootable shatterable glass railings**, a custom **GLSL Hexagonal Energy Shield Boss**, and a zero-Wi-Fi **2nd-Monitor Stage TV Broadcast** (`3.13 kB gzip` — zero Three.js loaded on the spectator display!).

- **Live Playable 3D FPS Station (`/`)**: [https://dgh19981102-max.github.io/skyline-pulse/](https://dgh19981102-max.github.io/skyline-pulse/)
- **2nd-Monitor Live Stage TV (`/#stage`)**: [https://dgh19981102-max.github.io/skyline-pulse/#stage](https://dgh19981102-max.github.io/skyline-pulse/#stage)
- **Bonus Category Entry (*Best AI-Powered Workflow Story*)**: [`AI_SHOWCASE.md`](./AI_SHOWCASE.md)
- **License**: [MIT License](./LICENSE)

![SKYLINE OPS 3.0 — Gloved FPS Hands, Live OLED Ammo Counter, Brutalist Concrete & Skylight God Rays](./docs/media/skyline-ops-3d-arena.png)

---

## What's New in SKYLINE OPS 3.0 (`v16`)

1. **Articulated First-Person Tactical Gloved Hands & Live Diegetic OLED Ammo Display (`src/fps/WeaponViewModel.ts`, `src/fps/IndustrialTextures.ts`)**
   - Every weapon is gripped by sculpted **tactical gloved hands & forearms with an armored glowing wrist-pad**, rotating naturally during `[F]` weapon inspects.
   - Mounted directly on each weapon's rear receiver is a **live `256×128` `CanvasTexture` OLED digital ammo display** showing remaining rounds, weapon code (`MK-IX`, `V / 09`, `P / 12`), fire mode, and dynamic low-ammo / reload / overclock color alerts, paired with **stenciled industrial side-panel livery & barcodes**.
   - **Octagonal chamfered 3D holographic reflex sights** provide clean view-through ADS on the rifle and shotgun.

![OPERATOR V/09 10-Clamp Electromagnetic Rail Sniper — Live [F] Weapon Inspect](./docs/media/skyline-ops-v3-inspect.png)

2. **Custom GLSL Hexagonal Honeycomb Boss Shield & Shatterable 3D Glass Railings (`src/fps/HexShieldShader.ts`, `src/fps/FpsGameEngine.ts`)**
   - **APEX SENTINEL Boss** deploys inside an analytical **GLSL hexagonal energy shield** with Fresnel rim falloff, vertical scan waves, low-integrity crimson shift, and **real-time 3D bullet hit-point impact flares & shockwave ripples**. Shatter the shield first to expose its `2.5x` critical core!
   - **12 Shootable Tempered Glass Railings** along the upper catwalks shatter on impact into tumbling 3D triangular glass shards with Web Audio crystal-shatter SFX while bullets pierce cleanly through.

![APEX SENTINEL Boss with Custom GLSL Hexagonal Energy Shield & 3D Brass Shell Ejection](./docs/media/skyline-ops-v3-boss-shield.png)

3. **7 Tri-Tone Blender 5.3 Industrial PBR Models (`public/models/*.glb`)**
   - Sculpted in **Blender 5.3.1** (matte charcoal + satin white polymer + molten amber / Cloud9 cyan) and cached offline via versioned PWA URLs (`?v30`):

![7 Tri-Tone Blender 5.3 Industrial PBR Models Showcase](./docs/media/blender-models-showcase.png)

   - **`[1] VORTEX-9 (MK-IX)` (`vortex9.glb`)**: Slotted 7-clamp amber coil shroud, PEQ laser, octagonal holo sight, live rear OLED screen, side livery decals, and gloved FPS hands.
   - **`[2] OPERATOR (V / 09)` (`operator.glb`)**: 10-clamp exposed glowing electromagnetic coil rail barrel, stenciled `V / 09` armor panels, full-screen RMB scope, and piercing laser tracers.
   - **`[3] PULSE-12 (P / 12)` (`pulse12.glb`)**: Heavy breacher twin barrels, 4 visible crimson/brass side-saddle shells, octagonal holo sight, and rear OLED counter.
   - **4 Articulated Hostiles & Raid Boss**: `STRIKER` (`striker.glb`), `HEAVY TITAN` (`heavy.glb`, twin dorsal 6-cell missile pods & rotary Gatlings), `VALKYRIE DRONE` (`drone.glb`, V-tail twin rotors), and `APEX SENTINEL` (`boss.glb`, 72 meshes / 14,100 faces, twin 6-barrel missile pods, mechanical iris core & GLSL Hex Shield).

---

## Core Arena, Difficulty Economy & Booth Architecture

- **Brutalist 66m × 66m Testing Facility (`src/fps/ArenaBuilder.ts`)**: Procedural weathered concrete PBR maps (Albedo + Bump + Roughness), stenciled sector walls (`09`, `07`, `R/07`, `C9`), yellow-black hazard stripes, overhead coffered skylight grid with 6 diagonal volumetric god rays, golden **Sky Deck (`1.25x` High-Ground Bonus)**, 4 Jump Pads, 2 Speed Strips, 6 Explosive Barrels, and 3 shootable 3D Power-Ups (**🛡 Shield / 💥 EMP Clear / ⚡ Overclock**).
- **3-Tier Booth Difficulty & Anti-Farming Score Economy (`src/engine/ScoringSystem.ts`)**:
  - **🟢 ROOKIE (`1.0x`, Cap `12,000`)**: `Ground ≤3 / Air ≤1`, `150 HP`, auto-regen & gentle aim assist — walk-up fans score headshots in 10 seconds.
  - **🔵 VETERAN (`1.2x`, Cap `25,000`)**: `Ground ≤5 / Air ≤2`, `100 HP` — balanced esports pacing.
  - **🔴 NIGHTMARE (`1.5x`, Unlimited)**: `Ground ≤8 / Air ≤4`, `1.2x` enemy damage (`22`), **strictly zero HP healing**, shield pickups grant **8s temporary over-shield only** — true proving ground for the `#1` Booth Crown.
- **Zero-Wi-Fi Dual-Screen Broadcast & 12-Hour Kiosk Resilience (`src/booth/`)**:
  - Instant `<5ms` local sync between Play Station (`/`) and Stage TV (`/#stage`, **`3.13 kB gzip`, 0 KB Three.js**) over `BroadcastChannel` + `localStorage` + Network-First PWA Service Worker (`public/sw.js`).
  - Post-match **stage-alias signing**, **minimalist Idle Champion Display** showing only the `#1` champion, 1080×1350 PNG Combat Card export, CSV Ops export, native **Gamepad API**, pooled WebGL materials, and clean `pagehide`/`beforeunload` audio & GPU disposal.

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
