# CLUTCH PARRY — 1v50 Cyber Blade & Boss Booth Arena

> **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 3: Event Mini Game**  
> Skip the generic target-clicking aim trainers. **CLUTCH PARRY** is a 90-second, offline-first, dual-screen top-down cyber action arena built for live esports booths — featuring Sekiro-style projectile parries, 72ms hitstop crunch, Devil May Cry `D → SSS` style grading, multikill callouts, and an apex mechanical boss (**OMEGA WARDEN**).

- **Live Playable Demo (Screen 1 — Booth Station)**: [https://dgh19981102-max.github.io/skyline-pulse/](https://dgh19981102-max.github.io/skyline-pulse/)
- **2nd-Monitor Stage TV Display (Screen 2 — Live Broadcast)**: [https://dgh19981102-max.github.io/skyline-pulse/#stage](https://dgh19981102-max.github.io/skyline-pulse/#stage)
- **Bonus Prize Entry (AI-Powered Workflow Story)**: [`AI_SHOWCASE.md`](./AI_SHOWCASE.md)
- **License**: [MIT License](./LICENSE)

---

## Why CLUTCH PARRY Stands Out on the Tournament Floor

1. **Real Action-Game Feel, Zero Tutorial Needed**
   - **Single-Hand Mouse Play (or WASD + Mouse)**: Avatar glides effortlessly toward the cursor (or follows WASD/Arrows), so any walk-by booth visitor plays fluently in 2 seconds.
   - **Left Click (`ARC SLASH & PARRY`)**: Cleave swarming runners or deflect enemy orange plasma orbs & sniper laser locks into **3x-speed piercing electric rail bolts** that tear through entire squads (`DOUBLE / TRIPLE / QUADRA / PENTA KILL!!`) with **72ms Hitstop freeze-frames**, instant Dash cooldown resets, and +1 Shield restore every 4 parries.
   - **Right Click / Space (`PHASE DASH`)**: Invulnerable neon blink with thunder afterimages and `CLUTCH DODGE!` graze bonuses.
   - **Q / E / Middle Click (`SKYLINE OVERDRIVE`)**: At 100% charge, reflect every enemy projectile on screen simultaneously in slow-motion thunder shockwaves.
   - **Final Boss Showdown (`OMEGA WARDEN`)**: Appears in the final wave with spiral barrages, 7-orb fans, and sniper volleys — parry its own firepower back to execute it for `+5,000` bonus points.

2. **True Dual-Screen, Zero-Wi-Fi Booth Architecture**
   - **Player Station (`/`)**: Full 60/120Hz scaled `1280×720` combat arena, real-time `D → SSS` style badge, 5-axis **Combat Scout Radar**, one-click downloadable **1080×1350 PNG Combat Card**, Booth Ops Admin Drawer (`Shift+A`), and **30s idle AI Blade Master Attract Mode** that plays live parries & dashes to draw crowds.
   - **Stage Monitor TV (`/#stage`)**: Click **`📺 Stage TV`** and drag onto a booth monitor. Streams live score, blazing `SSS` style letter, active **OMEGA WARDEN Boss HP bar**, parry/kill counters, intensity telemetry bars, and fullscreen **`🏆 NEW BOOTH #1 RECORD!`** / **`⚔ OMEGA WARDEN EXECUTED!`** banners in `<5ms` with **zero Wi-Fi** via `BroadcastChannel` + `localStorage` fallback + PWA Service Worker.

3. **100% Original Procedural Audio & Visuals**
   - Zero copyrighted sprites, zero Riot IP assets, zero external audio files.
   - Custom **Web Audio API Combat Synthesizer** (`SynthAudioEngine.ts`) generates metallic parry CLANGS, bass sub-impacts, sword slashes, multikill chords, sniper lock-on chimes, and boss explosions entirely in code (~28 KB gzipped total app size).

---

## Quick Start & Tests

```bash
npm install
npm test        # 7 Vitest suites (Style grading, Parry reflection + hitstop, Clutch Dodge, Boss spawn, Offline CSV)
npm run dev     # Run local dev server
npm run build   # Strict TypeScript typecheck + production bundle
```
