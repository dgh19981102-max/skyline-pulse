# AI-Powered Workflow Story — Building SKYLINE PULSE

> **Bonus Category Entry**: *Best AI-Powered Workflow Story*  
> **Project**: **SKYLINE PULSE** (*Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 3: Event Mini Game*)

---

## 1. The Challenge: Booth-Grade Reliability Under Extreme Time Pressure

Event mini-games fail on tournament floors for predictable engineering reasons:
1. **Venue Wi-Fi collapses**, breaking cloud leaderboards and remote audio/image CDNs.
2. **Players hesitate** when forced to read tutorials or sign in, stalling booth queues.
3. **Spectators lose interest** unless a second monitor visibly broadcasts live stakes and record-chasing drama.

Our goal was to ship a **zero-dependency, dual-screen, offline-first esports reflex arena** with deterministic core logic, procedural Web Audio SFX, automated unit tests, and an instant downloadable PNG Scout Card — in a single high-velocity sprint.

---

## 2. How Our AI + JetBrains Workflow Accelerated Every Engineering Stage

### Stage A — Requirements Distillation → Strict TypeScript Contracts First
Instead of jumping straight into tangled Canvas spaghetti code, we used our AI-assisted workflow to extract every explicit and implicit constraint from the official hackathon specification and encode them immediately into `src/types.ts`:
- Discriminated unions for `BoothMessage` (`TELEMETRY`, `MATCH_COMPLETE`, `LEADERBOARD_UPDATED`, `PING`, `PONG`) guaranteed compile-time safety across the dual-monitor sync boundary.
- Clean separation between **pure simulation (`src/engine/`)**, **offline persistence (`src/booth/`)**, **procedural audio (`src/audio/`)**, and **DOM/Canvas presentation (`src/ui/`)** enabled strict `tsc --noEmit` verification and headless Vitest testing without mocking browser canvases.

### Stage B — Solving the Hardest Technical Problem: Zero-Wi-Fi Dual-Screen Sync
To satisfy the booth requirement (*"local live leaderboard on a separate monitor, stored and updated locally without Wi-Fi"*), we designed a dual-redundancy message bus in `src/booth/BoothSync.ts`:
- Primary transport: **`BroadcastChannel('skyline-pulse-booth-v1')`** for `<5ms` telemetry streaming between the Player Station (`/`) and Stage Monitor (`/#stage`).
- Fallback transport: **`localStorage` `storage` event envelopes** with message ID deduplication, ensuring synchronization survives restrictive browser contexts.
- Bidirectional `PING`/`PONG` heartbeat automatically illuminates the `STAGE MONITOR LIVE` / `PLAY STATION LINKED` status badges on both displays.

### Stage C — Procedural Web Audio & Zero-Asset Footprint
Rather than risking copyright strikes or broken offline audio downloads, we engineered `SynthAudioEngine.ts` using pure Web Audio oscillators:
- Pentatonic frequency escalation tied directly to active hit streaks (`C5 → E7`) turns consecutive flicks into musical momentum.
- Distinct timbres for crits, moving drones, Sync Duo chains, red firewall penalties, Clutch heartbeats, and new-record fanfares.
- Total production bundle size: **~23 KB gzipped** (`index.js` 19.22 kB + `index.css` 4.13 kB) — cached instantaneously by `public/sw.js` for 100% offline operation.

### Stage D — Automated Verification & End-to-End Dual-Screen QA
1. **Unit Testing (`tests/engine.test.ts`)**: 6 Vitest suites validate phase escalation, Overdrive multiplier math, 5-axis Pro Scout radar calculation, decoy penalty streak resets, full match lifecycle completion, and offline CSV leaderboard export in **13ms**.
2. **Real Browser Dual-Monitor QA**: End-to-end automated browser verification opened both `/` and `/#stage` simultaneously at `1280×800`, confirmed zero console errors, verified live Attract AI Bot aiming, tested real gameplay scoring and `#stage` live telemetry mirroring, and surfaced a subtle `1280px` HUD button text-wrap issue that was fixed immediately in CSS (`white-space: nowrap` tightening).

### Stage E — JetBrains IDE Integration & Final Polish
- Built with strict TypeScript + Vite + Vitest project structure tailored for **JetBrains WebStorm / Rider** (TypeScript inspections, integrated Vitest runner, and refactoring workflows).
- Ready for final JetBrains IDE inspection pass & `.idea/` configuration check-in prior to Devpost lock.

---

## 3. Measurable Engineering Outcomes

| Metric | Result |
|---|---|
| **Production Bundle Size (gzipped)** | **23.35 kB total** (Zero external media/CDN dependencies) |
| **Offline Capability** | **100%** (PWA Service Worker + LocalStorage + BroadcastChannel) |
| **TypeScript Strict Check (`tsc --noEmit`)** | **0 errors** |
| **Vitest Automated Suite** | **6 / 6 passing in 13ms** |
| **Dual-Screen Sync Latency** | **< 5ms local** (Zero network hops) |
| **End-to-End Console Errors** | **0** |
