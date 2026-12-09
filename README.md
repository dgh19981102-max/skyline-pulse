# SKYLINE OPS — 3D WebGL Cyber Booth FPS

> **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 3: Event Mini Game**  
> A zero-install, **164 KB gzipped**, 60FPS **Three.js WebGL 3D First-Person Tactical Shooter** engineered for live esports event booths — complete with 3D procedural weapon viewmodels, true 3D headshot hitboxes, tactical slide & cyber jump pads, Bullet Time slow-motion, a floating 3D boss (**APEX SENTINEL**), and an offline-first **2nd-Monitor Stage TV Broadcast** (`BroadcastChannel` + `localStorage` + PWA).

- **Live Playable 3D FPS Demo**: [https://dgh19981102-max.github.io/skyline-pulse/](https://dgh19981102-max.github.io/skyline-pulse/)
- **2nd-Monitor Live Stage TV (`/#stage`)**: [https://dgh19981102-max.github.io/skyline-pulse/#stage](https://dgh19981102-max.github.io/skyline-pulse/#stage)
- **Bonus Prize Entry (AI-Powered Workflow Story)**: [`AI_SHOWCASE.md`](./AI_SHOWCASE.md)
- **License**: [MIT License](./LICENSE)

---

## Core Features

1. **True 60FPS 3D First-Person Shooter in 164 KB Gzipped (Zero External Assets)**
   - **Procedural 3D Arena (`src/fps/ArenaBuilder.ts`)**: Elevated central sniper platform, stepped ledges, neon cover pillars, cyber skyline towers, and **2 glowing Jump Pads** for high-flying mid-air trickshots (`AIRSHOT! +300`).
   - **3 Distinct 3D Weapon Viewmodels (`src/fps/WeaponViewModel.ts`)**:
     - **`[1] VORTEX-9`**: Automatic tactical rifle with crisp 2.8x headshot damage and muzzle-flash point lighting.
     - **`[2] SKYLINE OP`**: Piercing electromagnetic rail sniper with full-screen holographic **RMB Scope (ADS)** and golden laser tracers.
     - **`[3] PULSE-12`**: 8-pellet shock shotgun built for high-speed **`Shift` Tactical Slide** flanks (`SLIDE KILL! +250`).
   - **True 3D Headshot Hitboxes & Voxel Shatter Physics**: Independent glowing visor head meshes with 2.5x–2.8x critical multipliers, metallic headshot `DINK` Web Audio SFX, +5 shield heal on headshot, and bouncing 3D voxel debris on elimination.
   - **Bullet Time Ultimate (`[E]`)**: 4.2 seconds of 0.35x world slow-motion for chaining `TRIPLE / QUADRA / ACE!!` headshot streaks against strikers, heavies, aerial drones, and the final floating 3D Boss (**APEX SENTINEL**).

2. **Booth-Ready Dual-Screen, Zero-Wi-Fi Architecture**
   - **Screen 1 (`/`)**: Live orbital 3D arena lobby, instant Pointer Lock 360° aim (with drag-look fallback), dynamic crosshair & kill feed, 5-axis **FPS Scout Radar**, downloadable **1080×1350 PNG Combat Card**, `Shift+A` Booth Ops CSV exporter, and 30s idle **3D AI Pro Showcase**.
   - **Screen 2 (`/#stage`)**: Dedicated high-contrast TV leaderboard & real-time match telemetry (`HS%`, active weapon, Boss HP bar, `#1` score chase) synced in `<5ms` offline via `BroadcastChannel` + `localStorage` + Network-First PWA Service Worker (`public/sw.js`).

---

## Run & Test Locally

```bash
npm install
npm test        # Vitest unit tests (weapon specs, FPS scout metrics, offline leaderboard & CSV)
npm run dev     # Vite dev server
npm run build   # Strict tsc + production WebGL bundle
```

---

## Live Event Booth Operations & Hardware Resilience

Engineered specifically to run 8–12 hours continuously on a tournament booth PC with zero Wi-Fi:

- **Zero-Wi-Fi Dual-Monitor Boot (`start-booth.bat`)**: Double-click `start-booth.bat` (or run `npm run booth`) to serve the built bundle on `http://127.0.0.1:4173` and automatically open both **Screen 1 (Player Station)** and **Screen 2 (`#stage` Live TV)** — avoiding `file://` CORS restrictions completely.
- **12-Hour Zero-Leak WebGL Pool**: Debris & impact spark particles reuse a color-keyed shared `MeshBasicMaterial` pool so GPU memory stays flat across hundreds of consecutive booth matches.
- **Kiosk Guardrails**:
  - Destructive leaderboard wipe in `⚙ Ops` requires a **two-click confirmation** to prevent walk-by players from accidentally erasing the day's scores.
  - **Minimalist Idle Champion Display**: Automatically enters Idle Showcase after 30s in Lobby or 45s on Summary, displaying **only the all-time Booth Champion's stage name & highest score** to attract the next challenger.
- **3-Tier Balanced Economy**:
  - **ROOKIE (`1.0x`, Cap `12,000`)**: `Ground ≤3 / Air ≤1`, `150 HP`, auto-regen & gentle headshot assist — anyone in line can score satisfying headshots within 10 seconds.
  - **VETERAN (`1.2x`, Cap `25,000`)**: `Ground ≤5 / Air ≤2`, `100 HP` — balanced esports pacing.
  - **NIGHTMARE (`1.5x`, Unlimited)**: `Ground ≤8 / Air ≤4`, `1.5x` enemy damage (`27`), **zero healing**, **8s temporary shield pickups only**, zero aim assist — the true proving ground for the #1 Booth Crown.
