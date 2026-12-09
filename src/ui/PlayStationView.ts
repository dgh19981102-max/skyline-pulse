import { SynthAudioEngine } from '../audio/SynthAudioEngine';
import { BoothSync } from '../booth/BoothSync';
import { LeaderboardStore } from '../booth/LeaderboardStore';
import { renderScoutCardDataUrl } from '../booth/ScoutCardRenderer';
import { GameEngine } from '../engine/GameEngine';
import type { GameMode, MatchSummary } from '../types';
import { buildRadarSvg } from './RadarChart';
import { ArenaCanvasRenderer } from './ArenaCanvasRenderer';

const RANDOM_TAGS = [
  'SKY_VEX',
  'C9_STRIKE',
  'JET_SPARK',
  'APEX_LYNX',
  'CLOUD_ACE',
  'PULSE_KAI',
  'NEON_DRIFT',
  'RIDER_ZED',
  'ZERO_FLICK',
  'NOVA_CLUTCH',
];

export class PlayStationView {
  private root: HTMLElement;
  private store: LeaderboardStore;
  private sync: BoothSync;
  private audio: SynthAudioEngine;
  private engine: GameEngine;
  private renderer!: ArenaCanvasRenderer;

  private selectedMode: GameMode = 'blitz60';
  private lastSummary: MatchSummary | null = null;
  private stageMonitorConnected = false;
  private lastStagePongAt = 0;
  private autoAttractEnabled = true;
  private lastUserActivityAt = Date.now();
  private rafId = 0;
  private lastFrameMs = 0;
  private opsOpen = false;

  constructor(root: HTMLElement, store: LeaderboardStore, sync: BoothSync) {
    this.root = root;
    this.store = store;
    this.sync = sync;
    this.audio = new SynthAudioEngine();

    this.engine = new GameEngine(
      {
        onSound: (ev) => {
          switch (ev.kind) {
            case 'hit':
              this.audio.playHit(ev.streak, ev.isCrit, ev.targetKind);
              break;
            case 'syncComplete':
              this.audio.playSyncComplete(ev.streak);
              break;
            case 'coreShatter':
              this.audio.playCoreShatter();
              break;
            case 'miss':
              this.audio.playMiss();
              break;
            case 'decoy':
              this.audio.playDecoy();
              break;
            case 'countdown':
              this.audio.playCountdown(ev.step);
              break;
            case 'phase':
              this.audio.playPhase(ev.phase);
              break;
            case 'tick':
              this.audio.playTick();
              break;
            case 'finish':
              this.audio.playFinish(ev.isNewRecord);
              break;
          }
        },
        onTelemetry: (payload) => {
          this.sync.send({ type: 'TELEMETRY', payload });
        },
        onMatchComplete: (summary) => {
          const { rank, entries } = this.store.recordMatch(summary);
          const finalized: MatchSummary = { ...summary, leaderboardRank: rank };
          this.lastSummary = finalized;
          this.sync.send({ type: 'MATCH_COMPLETE', payload: finalized });
          this.sync.send({
            type: 'LEADERBOARD_UPDATED',
            payload: { entries, totalMatchesToday: this.store.getTotalMatchesToday() },
          });
          this.renderSummaryModal(finalized);
          this.renderMiniLeaderboard();
        },
      },
      () => this.store.getTopScore(this.selectedMode)
    );

    this.mountShell();
    this.wireEvents();
    this.startLoop();
  }

  private mountShell(): void {
    const randomTag = RANDOM_TAGS[Math.floor(Math.random() * RANDOM_TAGS.length)];
    this.root.innerHTML = `
      <div class="station-shell">
        <header class="hud-bar">
          <div class="hud-brand">
            <span class="brand-dot"></span>
            <div>
              <div class="brand-title">SKYLINE PULSE</div>
              <div class="brand-sub">BOOTH REFLEX ARENA · OFFLINE-FIRST</div>
            </div>
          </div>

          <div class="hud-telemetry" id="hud-telemetry">
            <div class="hud-pill">
              <span class="pill-lbl">SCORE</span>
              <span class="pill-val accent" id="hud-score">0</span>
            </div>
            <div class="hud-pill">
              <span class="pill-lbl">TIME</span>
              <span class="pill-val" id="hud-time">60.0s</span>
            </div>
            <div class="hud-pill">
              <span class="pill-lbl">STREAK</span>
              <span class="pill-val gold" id="hud-streak">0x (1x)</span>
            </div>
            <div class="hud-pill phase-pill">
              <span class="pill-lbl">PHASE</span>
              <span class="pill-val" id="hud-phase">STANDBY</span>
            </div>
          </div>

          <div class="hud-actions">
            <span class="sync-badge" id="sync-badge" title="Dual-Screen BroadcastChannel Status">
              <span class="sync-led"></span>
              <span id="sync-badge-text">LOCAL READY</span>
            </span>
            <button class="btn btn-stage" id="btn-launch-stage" title="Open live leaderboard on second monitor">
              📺 Launch Stage Monitor
            </button>
            <button class="btn btn-ghost" id="btn-attract" title="Toggle live AI booth attract mode">
              ▶ Attract
            </button>
            <button class="btn btn-ghost" id="btn-mute" title="Toggle Web Audio Synth">
              🔊
            </button>
            <button class="btn btn-ghost" id="btn-ops" title="Booth Admin Controls (Shift+A)">
              ⚙ Ops
            </button>
          </div>
        </header>

        <div class="timer-track"><div class="timer-fill" id="timer-fill"></div></div>

        <main class="arena-wrap">
          <canvas id="arena-canvas"></canvas>

          <!-- Attract Mode Banner -->
          <div class="attract-banner hidden" id="attract-banner">
            <div class="attract-badge">LIVE BOOTH AI SHOWCASE</div>
            <div class="attract-headline">CAN YOU BEAT #<span id="attract-top-score">18,940</span>?</div>
            <button class="btn btn-primary btn-lg" id="btn-exit-attract">CLICK ANYWHERE OR PRESS PLAY TO CHALLENGE</button>
          </div>

          <!-- Lobby Overlay -->
          <section class="overlay-panel" id="lobby-overlay">
            <div class="lobby-grid">
              <div class="lobby-main card-glass">
                <div class="kicker">CLOUD9 × JETBRAINS · EVENT MINI GAME</div>
                <h1 class="hero-title">SKYLINE <span>PULSE</span></h1>
                <p class="hero-desc">
                  Zero-tutorial 60-second esports reflex challenge built for live tournament booths.
                  Mouse-only precision flicks, overdrive streaks, and dual-screen offline leaderboards.
                </p>

                <div class="legend-strip">
                  <div class="legend-item">
                    <span class="dot dot-pulse"></span>
                    <div><strong>Pulse / Drone</strong><small>Center hit = 2x Crit</small></div>
                  </div>
                  <div class="legend-item">
                    <span class="dot dot-sync"></span>
                    <div><strong>Sync Duo</strong><small>Chain both for +500</small></div>
                  </div>
                  <div class="legend-item">
                    <span class="dot dot-decoy"></span>
                    <div><strong>Red Firewall</strong><small>DO NOT CLICK (-200)</small></div>
                  </div>
                  <div class="legend-item">
                    <span class="dot dot-core"></span>
                    <div><strong>Skyline Core</strong><small>3x hits in Clutch!</small></div>
                  </div>
                </div>

                <div class="setup-row">
                  <div class="field-group">
                    <label for="player-name-input">PLAYER GAMERTAG</label>
                    <div class="input-row">
                      <input id="player-name-input" type="text" maxlength="14" value="${randomTag}" placeholder="ENTER TAG..." autocomplete="off" />
                      <button class="btn btn-ghost" id="btn-random-tag" title="Random Gamertag">🎲</button>
                    </div>
                  </div>
                  <div class="field-group">
                    <label>BOOTH FORMAT</label>
                    <div class="mode-toggle">
                      <button class="mode-btn active" data-mode="blitz60">
                        <strong>60s BLITZ</strong>
                        <span>3-Phase Full Match</span>
                      </button>
                      <button class="mode-btn" data-mode="sprint30">
                        <strong>30s SPRINT</strong>
                        <span>Fast Queue Drill</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div class="cta-row">
                  <button class="btn btn-primary btn-xl" id="btn-start-match">
                    ⚡ ENTER ARENA
                  </button>
                  <button class="btn btn-outline" id="btn-lobby-stage">
                    📺 Open 2nd-Monitor Stage Display
                  </button>
                </div>
              </div>

              <aside class="lobby-side card-glass">
                <div class="side-header">
                  <div>
                    <div class="kicker">OFFLINE LOCAL LEADERBOARD</div>
                    <h2 id="mini-lb-title">TOP 5 · 60S BLITZ</h2>
                  </div>
                  <span class="offline-chip">NO WI-FI REQUIRED</span>
                </div>
                <div class="mini-lb-list" id="mini-lb-list"></div>
                <div class="side-footer" id="mini-lb-footer"></div>
              </aside>
            </div>
          </section>

          <!-- Summary / Pro Scout Card Overlay -->
          <section class="overlay-panel hidden" id="summary-overlay"></section>

          <!-- Booth Ops Admin Drawer -->
          <aside class="ops-drawer hidden" id="ops-drawer">
            <div class="ops-head">
              <h3>⚙ Booth Ops Console</h3>
              <button class="btn btn-ghost btn-sm" id="btn-ops-close">✕</button>
            </div>
            <p class="ops-note">All scores persist locally via <code>localStorage</code> and stream to the Stage Monitor via <code>BroadcastChannel</code> with zero internet.</p>
            <div class="ops-list">
              <label class="ops-toggle">
                <input type="checkbox" id="chk-auto-attract" checked />
                <span>Auto-start Attract Showcase after 30s idle</span>
              </label>
              <button class="btn btn-stage full" id="btn-ops-stage">📺 Launch Stage Monitor Window</button>
              <button class="btn btn-outline full" id="btn-ops-csv">⬇ Export Booth Scores (CSV)</button>
              <button class="btn btn-outline full" id="btn-ops-seed">✨ Restore Demo Seed Leaderboard</button>
              <button class="btn btn-danger full" id="btn-ops-clear">🗑 Reset Leaderboard to Empty</button>
              <button class="btn btn-ghost full" id="btn-ops-abort">⏹ Return to Lobby / Clean Reset</button>
            </div>
          </aside>
        </main>
      </div>
    `;

    const canvas = this.root.querySelector<HTMLCanvasElement>('#arena-canvas');
    if (!canvas) throw new Error('Missing arena canvas');
    this.renderer = new ArenaCanvasRenderer(canvas);
    this.renderMiniLeaderboard();
  }

  private wireEvents(): void {
    const canvas = this.root.querySelector<HTMLCanvasElement>('#arena-canvas')!;
    const nameInput = this.root.querySelector<HTMLInputElement>('#player-name-input')!;

    const markActive = () => {
      this.lastUserActivityAt = Date.now();
    };

    window.addEventListener('resize', () => this.renderer.resize());
    window.addEventListener('pointermove', markActive);
    window.addEventListener('keydown', (e) => {
      markActive();
      if (e.shiftKey && e.key.toLowerCase() === 'a') {
        this.toggleOps();
      }
      if (e.key === 'Escape' && this.engine.state === 'playing') {
        this.engine.returnToLobby();
        this.syncOverlayVisibility();
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      this.renderer.setPointer(nx, ny, true);
    });
    canvas.addEventListener('pointerleave', () => {
      this.renderer.setPointer(0.5, 0.5, false);
    });
    canvas.addEventListener('pointerdown', (e) => {
      markActive();
      this.audio.unlock();
      if (this.engine.isAttractMode) {
        this.exitAttractToLobby();
        return;
      }
      if (this.engine.state !== 'playing') return;
      const rect = canvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      this.renderer.setPointer(nx, ny, true);
      this.renderer.triggerClickPulse();
      this.engine.handlePointerDown(nx, ny, this.renderer.getAspectRatio());
    });

    // Mode toggle buttons
    this.root.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        markActive();
        this.selectedMode = (btn.dataset.mode as GameMode) || 'blitz60';
        this.root.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.renderMiniLeaderboard();
      });
    });

    // Random gamertag
    this.root.querySelector('#btn-random-tag')?.addEventListener('click', () => {
      markActive();
      nameInput.value = RANDOM_TAGS[Math.floor(Math.random() * RANDOM_TAGS.length)];
    });

    // Start match
    const startNow = () => {
      markActive();
      this.audio.unlock();
      this.engine.startMatch(nameInput.value, this.selectedMode, false);
      this.syncOverlayVisibility();
    };
    this.root.querySelector('#btn-start-match')?.addEventListener('click', startNow);
    nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') startNow();
    });

    // Launch Stage Monitor (2nd screen)
    const openStage = () => {
      markActive();
      const stageUrl = `${window.location.origin}${window.location.pathname}#stage`;
      window.open(stageUrl, 'SkylinePulseStageMonitor', 'width=1360,height=820,menubar=no,toolbar=no');
      this.sync.send({
        type: 'LEADERBOARD_UPDATED',
        payload: {
          entries: this.store.getAllEntries(),
          totalMatchesToday: this.store.getTotalMatchesToday(),
        },
      });
      this.sync.send({ type: 'PING', payload: { from: 'station', at: Date.now() } });
    };
    this.root.querySelector('#btn-launch-stage')?.addEventListener('click', openStage);
    this.root.querySelector('#btn-lobby-stage')?.addEventListener('click', openStage);
    this.root.querySelector('#btn-ops-stage')?.addEventListener('click', openStage);

    // Attract mode toggle
    this.root.querySelector('#btn-attract')?.addEventListener('click', () => {
      markActive();
      if (this.engine.isAttractMode) {
        this.exitAttractToLobby();
      } else {
        this.enterAttractMode();
      }
    });
    this.root.querySelector('#btn-exit-attract')?.addEventListener('click', () => {
      markActive();
      this.exitAttractToLobby();
    });

    // Mute toggle
    const muteBtn = this.root.querySelector<HTMLButtonElement>('#btn-mute')!;
    muteBtn.addEventListener('click', () => {
      const muted = this.audio.toggleMute();
      muteBtn.textContent = muted ? '🔇' : '🔊';
    });

    // Ops drawer controls
    this.root.querySelector('#btn-ops')?.addEventListener('click', () => this.toggleOps());
    this.root.querySelector('#btn-ops-close')?.addEventListener('click', () => this.toggleOps(false));
    this.root.querySelector<HTMLInputElement>('#chk-auto-attract')?.addEventListener('change', (e) => {
      this.autoAttractEnabled = (e.target as HTMLInputElement).checked;
    });
    this.root.querySelector('#btn-ops-csv')?.addEventListener('click', () => {
      const csv = this.store.exportCsv();
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `skyline-pulse-booth-scores-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });
    this.root.querySelector('#btn-ops-seed')?.addEventListener('click', () => {
      this.store.resetToDemoSeed();
      this.renderMiniLeaderboard();
      this.broadcastLeaderboard();
    });
    this.root.querySelector('#btn-ops-clear')?.addEventListener('click', () => {
      this.store.clearAll();
      this.renderMiniLeaderboard();
      this.broadcastLeaderboard();
    });
    this.root.querySelector('#btn-ops-abort')?.addEventListener('click', () => {
      this.engine.returnToLobby();
      this.syncOverlayVisibility();
      this.toggleOps(false);
    });

    // Listen for Stage Monitor Pings/Pongs
    this.sync.subscribe((msg) => {
      if (msg.type === 'PING' && msg.payload.from === 'stage') {
        this.stageMonitorConnected = true;
        this.lastStagePongAt = Date.now();
        this.sync.send({ type: 'PONG', payload: { from: 'station', at: Date.now() } });
        this.broadcastLeaderboard();
        this.sync.send({ type: 'TELEMETRY', payload: this.engine.getTelemetrySnapshot() });
      } else if (msg.type === 'PONG' && msg.payload.from === 'stage') {
        this.stageMonitorConnected = true;
        this.lastStagePongAt = Date.now();
      }
    });

    // Heartbeat ping every 3 seconds
    window.setInterval(() => {
      this.sync.send({ type: 'PING', payload: { from: 'station', at: Date.now() } });
      if (this.stageMonitorConnected && Date.now() - this.lastStagePongAt > 8000) {
        this.stageMonitorConnected = false;
      }
      this.updateSyncBadge();
    }, 3000);
  }

  private broadcastLeaderboard(): void {
    this.sync.send({
      type: 'LEADERBOARD_UPDATED',
      payload: {
        entries: this.store.getAllEntries(),
        totalMatchesToday: this.store.getTotalMatchesToday(),
      },
    });
  }

  private toggleOps(force?: boolean): void {
    this.opsOpen = force ?? !this.opsOpen;
    this.root.querySelector('#ops-drawer')?.classList.toggle('hidden', !this.opsOpen);
  }

  private enterAttractMode(): void {
    const top = this.store.getTopScore('blitz60');
    const el = this.root.querySelector('#attract-top-score');
    if (el) el.textContent = (top || 15000).toLocaleString();
    this.engine.startMatch('C9_AUTOBOT', 'blitz60', true);
    this.syncOverlayVisibility();
  }

  private exitAttractToLobby(): void {
    this.engine.returnToLobby();
    this.syncOverlayVisibility();
    const input = this.root.querySelector<HTMLInputElement>('#player-name-input');
    input?.focus();
    input?.select();
  }

  private syncOverlayVisibility(): void {
    const lobby = this.root.querySelector('#lobby-overlay')!;
    const summary = this.root.querySelector('#summary-overlay')!;
    const attract = this.root.querySelector('#attract-banner')!;

    lobby.classList.toggle('hidden', this.engine.state !== 'lobby');
    summary.classList.toggle('hidden', this.engine.state !== 'summary');
    attract.classList.toggle('hidden', !this.engine.isAttractMode);
  }

  private renderMiniLeaderboard(): void {
    const listEl = this.root.querySelector('#mini-lb-list');
    const titleEl = this.root.querySelector('#mini-lb-title');
    const footerEl = this.root.querySelector('#mini-lb-footer');
    if (!listEl || !titleEl || !footerEl) return;

    titleEl.textContent =
      this.selectedMode === 'blitz60' ? 'TOP 5 · 60S BLITZ' : 'TOP 5 · 30S SPRINT';
    const entries = this.store.getEntriesByMode(this.selectedMode).slice(0, 5);

    if (entries.length === 0) {
      listEl.innerHTML = `<div class="empty-lb">No booth runs yet. Step up and set the #1 record!</div>`;
    } else {
      listEl.innerHTML = entries
        .map(
          (e, i) => `
          <div class="mini-lb-row ${i === 0 ? 'top-one' : ''}">
            <span class="lb-rank">#${i + 1}</span>
            <div class="lb-player">
              <strong>${this.escapeHtml(e.playerName)}</strong>
              <small>${e.avgReactionMs > 0 ? `${e.avgReactionMs}ms` : '—'} · ${e.accuracyPct}% ACC · ${e.maxStreak}x</small>
            </div>
            <span class="lb-score">${e.score.toLocaleString()}</span>
          </div>
        `
        )
        .join('');
    }

    const hl = this.store.getBoothHighlights();
    footerEl.innerHTML = `
      <span>Matches Today: <strong>${hl.totalMatchesToday}</strong></span>
      <span>Fastest Avg: <strong>${hl.fastestReactionMs ? `${hl.fastestReactionMs}ms` : '—'}</strong></span>
    `;
  }

  private renderSummaryModal(summary: MatchSummary): void {
    const el = this.root.querySelector('#summary-overlay');
    if (!el) return;

    const m = summary.metrics;
    const modeName = summary.mode === 'blitz60' ? '60S BOOTH BLITZ' : '30S PRO SPRINT';

    el.innerHTML = `
      <div class="summary-card card-glass">
        <div class="summary-top">
          <div>
            <div class="kicker">${modeName} · MATCH COMPLETE</div>
            <h2 class="summary-player">${this.escapeHtml(summary.playerName)}</h2>
            <div class="tier-row">
              <span class="tier-badge tier-${m.rank.toLowerCase().replace(/\s+/g, '-')}">${m.rank}</span>
              <span class="archetype-badge">${m.archetype}</span>
              ${summary.isNewRecord ? `<span class="record-badge">🏆 NEW BOOTH RECORD!</span>` : ''}
            </div>
          </div>
          <div class="summary-score-box">
            <div class="score-big">${summary.score.toLocaleString()}</div>
            <div class="score-rank">BOOTH RANK <strong>#${summary.leaderboardRank}</strong></div>
          </div>
        </div>

        <div class="summary-body">
          <div class="radar-panel">
            ${buildRadarSvg(m)}
          </div>
          <div class="stats-panel">
            <div class="stat-grid">
              <div class="stat-box">
                <span>AVG REACTION</span>
                <strong>${m.avgReactionMs > 0 ? `${m.avgReactionMs} ms` : '—'}</strong>
                <small>Fastest: ${m.fastestReactionMs > 0 ? `${m.fastestReactionMs} ms` : '—'}</small>
              </div>
              <div class="stat-box">
                <span>ACCURACY / CRIT</span>
                <strong>${m.accuracyPct}%</strong>
                <small>Crit Rate: ${m.critRatePct}%</small>
              </div>
              <div class="stat-box">
                <span>MAX STREAK</span>
                <strong>${m.maxStreak}x</strong>
                <small>Sync Chains: ${m.syncChainsCompleted}</small>
              </div>
              <div class="stat-box">
                <span>CLUTCH & DISCIPLINE</span>
                <strong>+${m.clutchPoints.toLocaleString()}</strong>
                <small>Firewalls Avoided: ${m.decoysAvoided} / Hit: ${m.decoysHit}</small>
              </div>
            </div>

            <div class="summary-actions">
              <button class="btn btn-primary btn-lg" id="btn-play-again">⚡ PLAY AGAIN</button>
              <button class="btn btn-outline" id="btn-next-player">👤 NEXT PLAYER (CLEAN RESET)</button>
              <button class="btn btn-stage" id="btn-download-card">⬇ SAVE PRO SCOUT CARD (PNG)</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.syncOverlayVisibility();

    el.querySelector('#btn-play-again')?.addEventListener('click', () => {
      this.lastUserActivityAt = Date.now();
      this.audio.unlock();
      this.engine.startMatch(summary.playerName, summary.mode, false);
      this.syncOverlayVisibility();
    });

    el.querySelector('#btn-next-player')?.addEventListener('click', () => {
      this.lastUserActivityAt = Date.now();
      this.engine.returnToLobby();
      this.syncOverlayVisibility();
      const input = this.root.querySelector<HTMLInputElement>('#player-name-input');
      if (input) {
        input.value = RANDOM_TAGS[Math.floor(Math.random() * RANDOM_TAGS.length)];
        input.focus();
        input.select();
      }
    });

    el.querySelector('#btn-download-card')?.addEventListener('click', () => {
      if (!this.lastSummary) return;
      const dataUrl = renderScoutCardDataUrl(this.lastSummary);
      if (!dataUrl) return;
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `skyline-pulse-${this.lastSummary.playerName.toLowerCase()}.png`;
      a.click();
    });
  }

  private updateHud(): void {
    const scoreEl = this.root.querySelector('#hud-score');
    const timeEl = this.root.querySelector('#hud-time');
    const streakEl = this.root.querySelector('#hud-streak');
    const phaseEl = this.root.querySelector('#hud-phase');
    const fillEl = this.root.querySelector<HTMLElement>('#timer-fill');

    if (scoreEl) scoreEl.textContent = this.engine.score.toLocaleString();
    if (timeEl) {
      const rem = this.engine.state === 'lobby'
        ? this.selectedMode === 'blitz60' ? 60 : 30
        : this.engine.getTimeRemainingMs() / 1000;
      timeEl.textContent = `${rem.toFixed(1)}s`;
      timeEl.classList.toggle('danger', this.engine.state === 'playing' && rem <= 10);
    }
    if (streakEl) {
      streakEl.textContent = `${this.engine.streak}x (${this.engine.getMultiplier()}x)`;
    }
    if (phaseEl) {
      phaseEl.textContent =
        this.engine.state === 'playing'
          ? this.engine.isAttractMode
            ? 'AI SHOWCASE'
            : this.engine.getPhase()
          : this.engine.state === 'countdown'
            ? 'LOCKING...'
            : 'STANDBY';
    }
    if (fillEl) {
      const pct =
        this.engine.state === 'playing'
          ? (this.engine.getTimeRemainingMs() / this.engine.getTotalDurationMs()) * 100
          : 100;
      fillEl.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      fillEl.classList.toggle('clutch', this.engine.state === 'playing' && this.engine.getPhase() === 'CLUTCH');
    }
  }

  private updateSyncBadge(): void {
    const badge = this.root.querySelector('#sync-badge');
    const text = this.root.querySelector('#sync-badge-text');
    if (!badge || !text) return;
    badge.classList.toggle('connected', this.stageMonitorConnected);
    text.textContent = this.stageMonitorConnected ? 'STAGE MONITOR LIVE' : 'OFFLINE READY';
  }

  private startLoop(): void {
    const tick = (now: number) => {
      const dt = this.lastFrameMs ? now - this.lastFrameMs : 16.6;
      this.lastFrameMs = now;

      this.engine.update(dt);
      this.renderer.render(this.engine, now);
      this.updateHud();

      // Auto-attract mode for unattended booth kiosk
      if (
        this.autoAttractEnabled &&
        !this.opsOpen &&
        this.engine.state === 'lobby' &&
        Date.now() - this.lastUserActivityAt > 30_000
      ) {
        this.enterAttractMode();
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private escapeHtml(s: string): string {
    return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
  }

  destroy(): void {
    cancelAnimationFrame(this.rafId);
  }
}
