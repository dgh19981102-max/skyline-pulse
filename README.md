# SKYLINE OPS — 3D WebGL Cyber Booth FPS

> **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 3: Event Mini Game**  
> A zero-install, **code-split**, 60FPS **Three.js WebGL 3D First-Person Tactical Shooter** engineered specifically for live esports booths — featuring a bright 66m multi-level interactive stadium with real-time `PCFSoftShadowMap` shadows, articulated 3D enemies & boss, diegetic ammo rails & `[F]` weapon inspect, a golden **Sky Deck `1.25x` High-Ground Zone**, native **Gamepad API** support, and a zero-Wi-Fi **2nd-Monitor Stage TV Broadcast** (`3.13 kB gzip` — zero Three.js loaded on the TV screen!).

- **Live Playable 3D FPS Station (`/`)**: [https://dgh19981102-max.github.io/skyline-pulse/](https://dgh19981102-max.github.io/skyline-pulse/)
- **2nd-Monitor Live Stage TV (`/#stage`)**: [https://dgh19981102-max.github.io/skyline-pulse/#stage](https://dgh19981102-max.github.io/skyline-pulse/#stage)
- **Bonus Category Entry (*Best AI-Powered Workflow Story*)**: [`AI_SHOWCASE.md`](./AI_SHOWCASE.md)
- **License**: [MIT License](./LICENSE)

![SKYLINE OPS Live 3D Booth Arena with Soft Shadows, Golden Sky Deck & Weapon Inspect](./docs/media/skyline-ops-3d-arena.png)

---

## Why SKYLINE OPS Stands Out at a Live Esports Booth

1. **Instant Visual Magnetism (60FPS 3D FPS, Zero External Assets)**
   - **66m × 66m Multi-Level Cyber Stadium (`src/fps/ArenaBuilder.ts`)**: Bright Cloud9 twilight lighting with `2048×2048` `PCFSoftShadowMap` soft shadows, **4 walkable/slideable ramps**, elevated sniper balconies, **4 Cyber Jump Pads**, **2 Speed Boost Strips**, **6 shootable Explosive Cyber Barrels** (`9.5m` AoE blast, `14s` respawn), and the glowing golden **Central Sky Deck (`1.25x` High-Ground King-of-the-Hill Score Multiplier)**.
   - **Articulated 3D Enemies & Floating 3D Boss (`src/fps/EnemyModelFactory.ts`)**: Walking Strikers, twin-cannon Heavy Titans, twin-rotor Aerial Drones, and the **APEX SENTINEL** final boss with counter-rotating rings, 4 orbiting pylons, and a pulsing `2.5x` critical golden core.
   - **3 Procedural 3D Weapons (`src/fps/WeaponViewModel.ts`)**:
     - **`[1] VORTEX-9`**: Automatic tactical rifle with crisp `2.8x` headshots, diegetic side-rail ammo energy bar (blue → amber → red / gold during Overclock), and `[F]` VALORANT-style weapon inspect flourish.
     - **`[2] SKYLINE OP`**: Piercing rail sniper with full-screen RMB holographic scope.
     - **`[3] PULSE-12`**: 8-pellet shock shotgun built for `Shift` slide flanks (`SLIDE KILL +250`) and jump-pad `AIRSHOT +300`.
   - **3 Shootable / Walk-Up 3D Power-Ups**: **🛡 Aegis Shield**, **💥 EMP Nova Screen Clear**, and **⚡ Overclock Core** (`6s` infinite ammo + `1.35x` fire rate + `50%` Bullet Time).
   - **Esports Combat Feedback**: Rotating **36m Tactical Minimap Radar**, **360° directional damage arc**, `[E]` **Bullet Time** (`0.35x`), `0.35s` **cinematic slow-motion finishers** on Boss kill & ACE (5K), pure Web Audio synthesized SFX (`SynthAudioEngine.ts`), and **plug-and-play Gamepad API** support.

2. **3-Tier Booth Difficulty & Balanced Leaderboard Economy (`src/engine/ScoringSystem.ts`)**
   - **🟢 ROOKIE (`1.0x`, Cap `12,000`)**: `Ground ≤3 / Air ≤1`, `150 HP`, auto-regen, generous headshot hitbox & gentle aim assist — walk-up visitors score satisfying headshots within 10 seconds.
   - **🔵 VETERAN (`1.2x`, Cap `25,000`)**: `Ground ≤5 / Air ≤2`, `100 HP` — balanced competitive rhythm.
   - **🔴 NIGHTMARE (`1.5x`, Unlimited)**: `Ground ≤8 / Air ≤4`, `1.2x` enemy damage (`22`), **strictly zero HP healing**, shield pickups grant **8s temporary over-shield only**, zero aim assist — the true proving ground for the `#1` Booth Crown.

3. **True Zero-Wi-Fi Dual-Screen Booth Operations (`src/booth/`)**
   - **Screen 1 (`/`) & Screen 2 (`/#stage`)**: Instant `<5ms` local sync over `BroadcastChannel` + `localStorage` fallback + Network-First HTML PWA Service Worker (`public/sw.js`), with a one-click offline dual-screen launcher (`start-booth.bat` / `npm run booth`).
   - **Post-Match Stage Alias Signature & Minimalist Idle Champion Display**: Players can sign their real name or stage alias after finishing; after 30s idle in Lobby (or 45s on Summary), the station automatically transitions into an Idle Showcase displaying **only the all-time Booth Champion's alias and highest score** to attract the next challenger.
   - **12-Hour Hardware Resilience**: Color-pooled `MeshBasicMaterial` particles prevent GPU memory growth over marathon expo runs; destructive leaderboard reset in `⚙ Ops` requires a two-click confirmation; 1080×1350 PNG Combat Card download + CSV export work 100% offline.

---

## Code-Split Production Footprint

| Chunk | Raw | Gzipped | Purpose |
|---|---:|---:|---|
| `index.js` + `index.css` | 35.7 kB | **9.41 kB** | Router, theme, boot shell |
| `StageMonitorView.js` | 9.46 kB | **3.13 kB** | **2nd-Monitor Stage TV (loads 0 KB Three.js!)** |
| `PlayStationView.js` | 101.66 kB | **31.33 kB** | FPS engine, arena, bots, weapons, Web Audio SFX |
| `three-core.js` | 532.94 kB | **132.48 kB** | Tree-shaken named Three.js WebGL imports |

---

## Built & Verified with JetBrains WebStorm 2026.3.1

This repository includes genuine JetBrains project configuration (`.idea/`) created and verified in **JetBrains WebStorm 2026.3.1** (with strict TypeScript diagnostics, integrated Vitest runner, and JetBrains Air plugin integration).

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
