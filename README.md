# SKYLINE PULSE — Cloud9 Booth Reflex Arena

> **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 3: Event Mini Game**  
> An offline-first, dual-screen, 60-second esports reflex arena engineered for live tournament booths. Zero tutorials, zero Wi-Fi dependency, instant replayability.

- **Live Playable Demo**: [https://dgh19981102-max.github.io/skyline-pulse/](https://dgh19981102-max.github.io/skyline-pulse/)
- **2nd-Monitor Stage Display**: [https://dgh19981102-max.github.io/skyline-pulse/#stage](https://dgh19981102-max.github.io/skyline-pulse/#stage)
- **AI-Powered Workflow Story (Bonus Entry)**: [`AI_SHOWCASE.md`](./AI_SHOWCASE.md)
- **License**: [MIT License](./LICENSE)

---

## Why SKYLINE PULSE Wins on the Tournament Floor

Live esports booths are loud, crowded, and notorious for congested or unavailable Wi-Fi. **SKYLINE PULSE** is purpose-built from the ground up for real booth operations:

1. **Zero-Tutorial, Mouse-Only Instant Thrill (Under 60s)**
   - **60s BOOTH BLITZ** (3 escalating phases: *Calibration* → *Overdrive* → *Clutch Finale*) and **30s PRO SPRINT** (fast queue throughput).
   - Pure point-and-click (and touchscreen-compatible) mechanics that test real competitive skills: **Reaction Speed (ms)**, **Flick Precision**, **Overdrive Streaks**, **Firewall Decoy Discipline**, and **15s Clutch Performance**.
2. **True Dual-Screen, Zero-Wi-Fi Architecture**
   - **Screen 1 — Player Station (`/`)**: Full-screen 60/120Hz Canvas arena, 3-2-1 crisp start, 5-axis **Pro Scout Radar** summary, one-click downloadable **1080×1350 PNG Scout Card**, and **30s idle Attract Mode** with live AI Bot showcase to draw walk-by crowds.
   - **Screen 2 — Live Stage Monitor (`/#stage`)**: Click **`📺 Launch Stage Monitor`** and drag the window onto a booth TV. Synchronized locally in `<5ms` with **zero internet** via dual-redundancy **`BroadcastChannel` + `localStorage`**, displaying a live Top 10 leaderboard, real-time challenger score & reaction waveform, `#1` gap chase bar, and fullscreen **`🏆 NEW BOOTH RECORD!`** celebrations.
   - **Offline PWA**: Service Worker (`public/sw.js`) caches the entire ~23 KB gzipped bundle locally so the booth runs uninterrupted even if venue Wi-Fi drops completely.
3. **Booth Ops Console (`⚙ Ops` or `Shift + A`)**
   - Clean one-click reset between players (`Next Player`), export all booth runs as **CSV**, toggle auto-attract showcase, or wipe/restore demo seed data in seconds.
4. **100% Original Audio & Visuals**
   - All visuals are procedurally rendered on high-DPI Canvas 2D with zero third-party copyrighted sprites or Riot IP assets.
   - All audio is synthesized in real time via the **Web Audio API** (`SynthAudioEngine`) with pentatonic streak-escalating pitch, clutch heartbeat pulses, and victory fanfares — zero external audio files, zero copyright risks, zero offline asset failures.

---

## System Architecture

```mermaid
flowchart LR
  subgraph Station["Screen 1: Player Station (/)"]
    Engine["GameEngine + ScoringSystem\n(Pure TS, Zero DOM Coupling)"]
    Canvas["ArenaCanvasRenderer\n(High-DPI 2D Canvas)"]
    Audio["SynthAudioEngine\n(Web Audio Procedural SFX)"]
    Card["ScoutCardRenderer\n(1080x1350 PNG Export)"]
  end

  subgraph OfflineBus["Zero-Wi-Fi Local Persistence & Sync"]
    Store["LeaderboardStore\n(localStorage + CSV Export)"]
    Bus["BoothSync\n(BroadcastChannel + Storage Fallback)"]
    SW["PWA Service Worker\n(Offline Cache)"]
  end

  subgraph Stage["Screen 2: Stage Monitor (/#stage)"]
    TV["StageMonitorView\n(Live Top 10 + Match Telemetry + Record Banner)"]
  end

  Engine --> Canvas
  Engine --> Audio
  Engine --> Store
  Engine --> Bus
  Store --> Bus
  Bus <--> TV
  Engine --> Card
```

---

## Gameplay Mechanics at a Glance

| Target | Visual Cue | Mechanic |
|---|---|---|
| **Pulse Target** | Electric-blue shrinking ring | Click to score; hit inner bullseye for **2x CRIT** + reaction-speed bonus |
| **Apex Drone** | Cyan orbiting-wing moving orb | Glides and bounces across the arena — tests micro-tracking & flick accuracy |
| **Sync Duo** | Paired cyan targets with dashed tether | Clear both within 1.4s to trigger **SYNC CHAIN (+500 base)** |
| **Red Firewall Decoy** | Red rotated diamond with bold `✕` | **DO NOT CLICK** — penalizes `-200` pts and breaks active streak |
| **Skyline Core** | Golden 3-HP hexagon (Clutch Finale) | Rapid 3-hit shatter for massive **SKYLINE BURST** finale points |

---

## Running Locally & Testing

### Prerequisites
- Node.js 20+ (and any JetBrains IDE such as **WebStorm** or **Rider** for inspection, debugging, and Vitest test runner integration)

### Commands
```bash
npm install
npm test        # Runs Vitest suite (scoring, physics loop, decoy penalties, offline CSV store)
npm run dev     # Starts local dev server (default http://localhost:5173)
npm run build   # Strict TypeScript typecheck + production bundle into dist/
npm run preview # Preview production build locally
```

### Testing Dual-Screen Sync Locally
1. Open `http://localhost:5173/` (or the live GitHub Pages URL).
2. Click **`📺 Launch Stage Monitor`** in the top-right HUD (or open `/#stage` in a second browser window side-by-side).
3. Verify the green **`STAGE MONITOR LIVE` / `PLAY STATION LINKED`** indicator lights up automatically.
4. Click **`⚡ ENTER ARENA`** on Screen 1 and watch Screen 2 stream live score, reaction pulse bars, and `#1` record-chase progress in real time — even with your network switched to **Offline** in DevTools!

---

## Project Structure

```text
skyline-pulse/
├── public/
│   ├── icon.svg                 # Vector PWA & favicon icon
│   ├── manifest.webmanifest     # Fullscreen kiosk PWA manifest
│   └── sw.js                    # Offline-first Service Worker cache
├── src/
│   ├── audio/
│   │   └── SynthAudioEngine.ts  # Procedural Web Audio synthesizer
│   ├── booth/
│   │   ├── BoothSync.ts         # BroadcastChannel + localStorage dual sync bus
│   │   ├── LeaderboardStore.ts  # Offline persistence, highlights & CSV export
│   │   └── ScoutCardRenderer.ts # Client-side 1080x1350 PNG card generator
│   ├── engine/
│   │   ├── GameEngine.ts        # Core game loop, entity physics & Attract AI Bot
│   │   └── ScoringSystem.ts     # Phase scaling, multipliers & 5-axis Pro Scout metrics
│   ├── ui/
│   │   ├── ArenaCanvasRenderer.ts
│   │   ├── PlayStationView.ts
│   │   ├── RadarChart.ts
│   │   └── StageMonitorView.ts
│   ├── main.ts                  # Route switcher (Station vs #stage) + SW registration
│   ├── styles.css               # High-contrast esports neon UI theme
│   └── types.ts                 # Shared strict TypeScript contracts
├── tests/
│   └── engine.test.ts           # Vitest unit tests (scoring, game loop, offline store)
├── AI_SHOWCASE.md               # Bonus Prize: AI-Powered Workflow Story
└── LICENSE                      # MIT License
```
