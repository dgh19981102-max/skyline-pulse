# AI-Powered Workflow Story — Pivoting from Aim Trainer to CLUTCH PARRY

> **Bonus Category Entry**: *Best AI-Powered Workflow Story*  
> **Project**: **CLUTCH PARRY** (*Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 3: Event Mini Game*)

---

## 1. The Real-World Pivot That Made the Game

Our first rapid prototype was a classic 60-second aim trainer. During our own playtest and competitive review, we realized two critical truths:
1. Aim-trainer target clicking saturates esports hackathons and feels more like a utility drill than a hype crowd-pleasing arcade game.
2. Because we had already decoupled our **Offline Dual-Screen Sync Bus (`BoothSync.ts`)**, **Local Persistence (`LeaderboardStore.ts`)**, **Procedural Audio (`SynthAudioEngine.ts`)**, and **PNG Scout Card Renderer** behind strict TypeScript contracts (`src/types.ts`), we could **completely swap out the gameplay engine without breaking the booth infrastructure**.

Using our AI-assisted + JetBrains strict-TypeScript workflow, we pivoted in under 15 minutes from a static target clicker into **CLUTCH PARRY** — a full 1v50 top-down cyber blade action game with Sekiro-inspired bullet parries, 72ms Hitstop, `D → SSS` style scaling, and a multi-pattern boss fight (**OMEGA WARDEN**).

---

## 2. Architecture Decisions Accelerated by AI + JetBrains Tooling

- **Decoupled Deterministic Engine (`src/engine/GameEngine.ts`)**: All combat physics, parry angle checks, smart-lock projectile reflections, hitstop timers, sniper ray distances, and boss bullet patterns live in a pure `1280×720` logical coordinate simulation with zero DOM dependencies.
- **Zero-Wi-Fi Dual-Monitor Streaming (`src/booth/BoothSync.ts`)**: `BroadcastChannel` + `localStorage` event fallback streams live `StyleGrade`, `bossHpPct`, `parries`, `kills`, and intensity telemetry to the second monitor (`/#stage`) in `<5ms` offline.
- **Procedural Combat Sound Design (`src/audio/SynthAudioEngine.ts`)**: Synthesized metallic parry CLANG harmonics (inharmonic ratio `2.0x` + `3.17x` triangle/sine overtones layered over high-passed noise + sub-bass drop) deliver tactile game-feel with **0 KB** of external audio files.
- **Automated Regression Safety (`tests/engine.test.ts`)**: 7 Vitest suites execute in **26ms**, verifying parry deflection & dash-reset loops, clutch dodge detection, boss spawn progression, style multipliers, and offline CSV exports before every push via GitHub Actions.

---

## 3. Measurable Engineering Outcomes

| Metric | Result |
|---|---|
| **Total Production Bundle (gzipped)** | **28.4 kB** (100% self-contained, zero external media) |
| **TypeScript Strict Check (`tsc --noEmit`)** | **0 errors** |
| **Vitest Combat & Store Tests** | **7 / 7 passing in 26ms** |
| **Offline Dual-Screen Latency** | **< 5ms local** (`BroadcastChannel` + `localStorage` + PWA) |
| **End-to-End Pivot Velocity** | Full core gameplay genre swap with 100% booth infrastructure reuse |
