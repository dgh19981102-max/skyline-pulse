# AI-Powered Workflow Story — Building a 164 KB 3D WebGL Booth FPS

> **Bonus Category Entry**: *Best AI-Powered Workflow Story*  
> **Project**: **SKYLINE OPS** (*Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 3: Event Mini Game*)

## 1. The Product Insight: Beating Aim-Trainer Saturation with True 3D FPS
Live tournament booth games need instant visual magnetism from 20 feet away. When playtesting early 2D prototypes, we saw that standard target-clickers felt repetitive — whereas a **true 60FPS 3D First-Person Tactical Shooter** running directly in the browser with 3D weapons, sniper scoping, jump pads, and bouncing voxel shatter physics instantly commands attention at a Cloud9 VALORANT/esports booth.

## 2. How Modular Architecture + AI Tooling Made 3D Possible at ~164 KB Gzipped
- **Zero External 3D Models or Textures**: Using procedural Three.js geometry builders (`ArenaBuilder.ts`, `WeaponViewModel.ts`) and offscreen `CanvasTexture` PBR maps eliminated megabytes of `.glb` downloads and guaranteed 100% offline PWA reliability.
- **Zero External Audio Files**: `SynthAudioEngine.ts` synthesizes distinct rifle cracks, electromagnetic sniper blasts, shotgun booms, metallic headshot dinks, reload clicks, and jump-pad whooshes in pure Web Audio API code.
- **Real-World PWA Bug Caught & Solved**: During rapid redeployment to GitHub Pages, an initial Cache-First Service Worker cached a stale `index.html` pointing to an older hashed JS bundle. We immediately refactored `public/sw.js` to **Network-First for HTML navigation + Cache-First for content-hashed assets**, guaranteeing zero blank screens across updates while preserving 100% offline booth resilience.
- **Dual-Screen Booth Bus Reuse**: Because `BoothSync.ts`, `LeaderboardStore.ts`, and `StageMonitorView.ts` communicate over typed `LiveTelemetryPayload` contracts (`src/types.ts`), upgrading the entire game engine to Three.js 3D WebGL took minutes while keeping `<5ms` offline second-monitor TV sync intact.

## 3. Verification Metrics
- **Production Bundle**: `164 KB gzipped` (complete Three.js 3D FPS + procedural textures + synth SFX + dual-screen TV)
- **TypeScript Strict Mode**: `0 errors` (`tsc --noEmit`)
- **Automated Tests**: `4 / 4 Vitest suites passing in 7ms` + CI/CD GitHub Pages deployment
