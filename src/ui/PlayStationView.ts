import { SynthAudioEngine } from '../audio/SynthAudioEngine';
import { BoothSync } from '../booth/BoothSync';
import { LeaderboardStore } from '../booth/LeaderboardStore';
import { renderScoutCardDataUrl } from '../booth/ScoutCardRenderer';
import { GameEngine } from '../engine/GameEngine';
import type { GameMode, MatchSummary } from '../types';
import { ArenaCanvasRenderer } from './ArenaCanvasRenderer';
import { buildRadarSvg } from './RadarChart';

const RANDOM_TAGS = [
  'SKY_RONIN',
  'C9_BLADE',
  'JET_PARRY',
  'APEX_VEX',
  'CLOUD_ACE',
  'PULSE_KAI',
  'NEON_SLASH',
  'RIDER_ZED',
  'ZERO_CLUTCH',
  'NOVA_FANG',
];

export class PlayStationView {
  private root: HTMLElement;
  private store: LeaderboardStore;
  private sync: BoothSync;
  private audio: SynthAudioEngine;
  private engine: GameEngine;
  private renderer!: ArenaCanvasRenderer;

  private selectedMode: GameMode = 'gauntlet90';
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
            case 'slash':
              this.audio.playSlash();
              break;
            case 'parry':
              this.audio.playParry(ev.combo);
              break;
            case 'kill':
              this.audio.playKill(ev.combo);
              break;
            case 'multikill':
              this.audio.playMultiKill(ev.count);
              break;
            case 'dash':
              this.audio.playDash(ev.clutch);
              break;
            case 'overdrive':
              this.audio.playOverdrive();
              break;
            case 'sniperLock':
              this.audio.playSniperLock();
              break;
            case 'damage':
              this.audio.playDamage();
              break;
            case 'bossSpawn':
              this.audio.playBossSpawn();
              break;
            case 'bossKill':
              this.audio.playBossKill();
              break;
            case 'countdown':
              this.audio.playCountdown(ev.step);
              break;
            case 'finish':
              this.audio.playFinish(ev.victory);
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
              <div class="brand-title">CLUTCH PARRY</div>
              <div class="brand-sub">1v50 CYBER ARENA · OFFLINE-FIRST</div>
            </div>
          </div>

          <div class="hud-telemetry">
            <div class="hud-pill">
              <span class="pill-lbl">SCORE</span>
              <span class="pill-val accent" id="hud-score">0</span>
            </div>
            <div class="hud-pill">
              <span class="pill-lbl">TIME</span>
              <span class="pill-val" id="hud-time">90.0s</span>
            </div>
            <div class="hud-pill">
              <span class="pill-lbl">PARRIES / KILLS</span>
              <span class="pill-val gold" id="hud-pk">0 / 0</span>
            </div>
            <div class="hud-pill">
              <span class="pill-lbl">SHIELDS</span>
              <span class="pill-val" id="hud-hp">♦♦♦♦</span>
            </div>
          </div>

          <div class="hud-actions">
            <span class="sync-badge" id="sync-badge" title="Dual-Screen BroadcastChannel Status">
              <span class="sync-led"></span>
              <span id="sync-badge-text">OFFLINE READY</span>
            </span>
            <button class="btn btn-stage" id="btn-launch-stage">📺 Stage TV</button>
            <button class="btn btn-ghost" id="btn-attract">▶ AI Demo</button>
            <button class="btn btn-ghost" id="btn-mute">🔊</button>
            <button class="btn btn-ghost" id="btn-ops">⚙ Ops</button>
          </div>
        </header>

        <div class="timer-track"><div class="timer-fill" id="timer-fill"></div></div>

        <main class="arena-wrap">
          <canvas id="arena-canvas"></canvas>

          <div class="attract-banner hidden" id="attract-banner">
            <div class="attract-badge">LIVE AI BLADE MASTER SHOWCASE</div>
            <div class="attract-headline">SLAY OMEGA WARDEN · BEAT #<span id="attract-top-score">34,850</span></div>
            <button class="btn btn-primary btn-lg" id="btn-exit-attract">CLICK ANYWHERE TO STEP INTO THE ARENA</button>
          </div>

          <section class="overlay-panel" id="lobby-overlay">
            <div class="lobby-grid">
              <div class="lobby-main card-glass">
                <div class="kicker">CLOUD9 × JETBRAINS · EVENT MINI GAME</div>
                <h1 class="hero-title">CLUTCH <span>PARRY</span></h1>
                <p class="hero-desc">
                  High-octane 1v50 cyber blade survival built for live esports booths.
                  Deflect sniper lasers back through entire squads, chain <strong>SSS</strong> Style combos, and execute <strong>OMEGA WARDEN</strong>.
                </p>

                <div class="legend-strip">
                  <div class="legend-item">
                    <span class="dot dot-pulse"></span>
                    <div><strong>Mouse Move (or WASD)</strong><small>Zero-tutorial single-hand flow</small></div>
                  </div>
                  <div class="legend-item">
                    <span class="dot dot-core"></span>
                    <div><strong>Left Click: Slash & Parry</strong><small>Deflect bullets into 3x piercing bolts</small></div>
                  </div>
                  <div class="legend-item">
                    <span class="dot dot-sync"></span>
                    <div><strong>Right Click / Space: Dash</strong><small>Invulnerable blink + resets on Parry</small></div>
                  </div>
                  <div class="legend-item">
                    <span class="dot dot-decoy"></span>
                    <div><strong>Q / E: Skyline Overdrive</strong><small>Reflect all bullets + shockwave burst</small></div>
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
                      <button class="mode-btn active" data-mode="gauntlet90">
                        <strong>90s BOSS GAUNTLET</strong>
                        <span>3 Waves + Omega Warden</span>
                      </button>
                      <button class="mode-btn" data-mode="blitz45">
                        <strong>45s BLITZ RUSH</strong>
                        <span>Fast Queue Boss Sprint</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div class="cta-row">
                  <button class="btn btn-primary btn-xl" id="btn-start-match">
                    ⚔ ENTER ARENA
                  </button>
                  <button class="btn btn-outline" id="btn-lobby-stage">
                    📺 Open 2nd-Monitor Stage TV
                  </button>
                </div>
              </div>

              <aside class="lobby-side card-glass">
                <div class="side-header">
                  <div>
                    <div class="kicker">OFFLINE BOOTH LEADERBOARD</div>
                    <h2 id="mini-lb-title">TOP 5 · 90S GAUNTLET</h2>
                  </div>
                  <span class="offline-chip">NO WI-FI REQUIRED</span>
                </div>
                <div class="mini-lb-list" id="mini-lb-list"></div>
                <div class="side-footer" id="mini-lb-footer"></div>
              </aside>
            </div>
          </section>

          <section class="overlay-panel hidden" id="summary-overlay"></section>

          <aside class="ops-drawer hidden" id="ops-drawer">
            <div class="ops-head">
              <h3>⚙ Booth Ops Console</h3>
              <button class="btn btn-ghost btn-sm" id="btn-ops-close">✕</button>
            </div>
            <p class="ops-note">All scores persist locally via <code>localStorage</code> and sync to Stage TV via <code>BroadcastChannel</code> with zero internet.</p>
            <div class="ops-list">
              <label class="ops-toggle">
                <input type="checkbox" id="chk-auto-attract" checked />
                <span>Auto-start AI Blade Demo after 30s idle</span>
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
      if (e.shiftKey && e.key.toLowerCase() === 'a' && document.activeElement !== nameInput) {
        this.toggleOps();
        return;
      }
      if (document.activeElement === nameInput) return;

      this.engine.setKey(e.code, true);
      if (e.code === 'Space') {
        e.preventDefault();
        if (this.engine.state === 'playing' && !this.engine.isAttractMode) {
          this.engine.triggerDash();
        }
      } else if (e.code === 'KeyQ' || e.code === 'KeyE') {
        if (this.engine.state === 'playing' && !this.engine.isAttractMode) {
          this.engine.triggerOverdrive();
        }
      } else if (e.key === 'Escape' && this.engine.state === 'playing') {
        this.engine.returnToLobby();
        this.syncOverlayVisibility();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.engine.setKey(e.code, false);
    });

    // Prevent right-click context menu on arena so RMB Phase Dash feels native!
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('pointermove', (e) => {
      if (this.engine.isAttractMode) return;
      const pt = this.renderer.clientToArena(e.clientX, e.clientY);
      this.engine.setPointer(pt.x, pt.y, true);
    });

    canvas.addEventListener('pointerleave', () => {
      if (!this.engine.isAttractMode) {
        this.engine.setPointer(this.engine.input.pointerX, this.engine.input.pointerY, false);
      }
    });

    canvas.addEventListener('pointerdown', (e) => {
      markActive();
      this.audio.unlock();
      if (this.engine.isAttractMode) {
        this.exitAttractToLobby();
        return;
      }
      if (this.engine.state !== 'playing') return;

      const pt = this.renderer.clientToArena(e.clientX, e.clientY);
      this.engine.setPointer(pt.x, pt.y, true);

      if (e.button === 2) {
        this.engine.triggerDash();
      } else if (e.button === 1) {
        e.preventDefault();
        this.engine.triggerOverdrive();
      } else {
        this.engine.triggerSlash();
      }
    });

    // Mode toggle
    this.root.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        markActive();
        this.selectedMode = (btn.dataset.mode as GameMode) || 'gauntlet90';
        this.root.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.renderMiniLeaderboard();
      });
    });

    this.root.querySelector('#btn-random-tag')?.addEventListener('click', () => {
      markActive();
      nameInput.value = RANDOM_TAGS[Math.floor(Math.random() * RANDOM_TAGS.length)];
    });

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

    const openStage = () => {
      markActive();
      const stageUrl = `${window.location.origin}${window.location.pathname}#stage`;
      window.open(stageUrl, 'ClutchParryStageTV', 'width=1360,height=820,menubar=no,toolbar=no');
      this.broadcastLeaderboard();
      this.sync.send({ type: 'PING', payload: { from: 'station', at: Date.now() } });
    };
    this.root.querySelector('#btn-launch-stage')?.addEventListener('click', openStage);
    this.root.querySelector('#btn-lobby-stage')?.addEventListener('click', openStage);
    this.root.querySelector('#btn-ops-stage')?.addEventListener('click', openStage);

    this.root.querySelector('#btn-attract')?.addEventListener('click', () => {
      markActive();
      if (this.engine.isAttractMode) this.exitAttractToLobby();
      else this.enterAttractMode();
    });
    this.root.querySelector('#btn-exit-attract')?.addEventListener('click', () => {
      markActive();
      this.exitAttractToLobby();
    });

    const muteBtn = this.root.querySelector<HTMLButtonElement>('#btn-mute')!;
    muteBtn.addEventListener('click', () => {
      const muted = this.audio.toggleMute();
      muteBtn.textContent = muted ? '🔇' : '🔊';
    });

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
      a.download = `clutch-parry-booth-scores-${new Date().toISOString().slice(0, 10)}.csv`;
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
    const top = this.store.getTopScore('gauntlet90');
    const el = this.root.querySelector('#attract-top-score');
    if (el) el.textContent = (top || 30000).toLocaleString();
    this.engine.startMatch('C9_BLADE_AI', 'gauntlet90', true);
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
    this.root.querySelector('#lobby-overlay')!.classList.toggle('hidden', this.engine.state !== 'lobby');
    this.root.querySelector('#summary-overlay')!.classList.toggle('hidden', this.engine.state !== 'summary');
    this.root.querySelector('#attract-banner')!.classList.toggle('hidden', !this.engine.isAttractMode);
  }

  private renderMiniLeaderboard(): void {
    const listEl = this.root.querySelector('#mini-lb-list');
    const titleEl = this.root.querySelector('#mini-lb-title');
    const footerEl = this.root.querySelector('#mini-lb-footer');
    if (!listEl || !titleEl || !footerEl) return;

    titleEl.textContent =
      this.selectedMode === 'gauntlet90' ? 'TOP 5 · 90S GAUNTLET' : 'TOP 5 · 45S BLITZ';
    const entries = this.store.getEntriesByMode(this.selectedMode).slice(0, 5);

    if (entries.length === 0) {
      listEl.innerHTML = `<div class="empty-lb">No booth runs yet. Step up and slay OMEGA WARDEN!</div>`;
    } else {
      listEl.innerHTML = entries
        .map(
          (e, i) => `
          <div class="mini-lb-row ${i === 0 ? 'top-one' : ''}">
            <span class="lb-rank">#${i + 1}</span>
            <div class="lb-player">
              <strong>${this.escapeHtml(e.playerName)} ${e.bossDefeated ? '⚔' : ''}</strong>
              <small>${e.peakStyle} STYLE · ${e.parries} PARRIES · ${e.kills} KILLS</small>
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
      <span>Boss Slays: <strong>${hl.bossSlays}</strong></span>
    `;
  }

  private renderSummaryModal(summary: MatchSummary): void {
    const el = this.root.querySelector('#summary-overlay');
    if (!el) return;

    const m = summary.metrics;
    const modeName = summary.mode === 'gauntlet90' ? '90S BOSS GAUNTLET' : '45S BLITZ RUSH';

    el.innerHTML = `
      <div class="summary-card card-glass">
        <div class="summary-top">
          <div>
            <div class="kicker">${modeName} · ${summary.survived ? 'ARENA CLEARED' : 'SHIELD DEPLETED'}</div>
            <h2 class="summary-player">${this.escapeHtml(summary.playerName)}</h2>
            <div class="tier-row">
              <span class="tier-badge tier-skyline-pro">${m.rank}</span>
              <span class="archetype-badge">${m.archetype}</span>
              <span class="archetype-badge">PEAK STYLE: ${m.peakStyle}</span>
              ${m.bossDefeated ? `<span class="record-badge">⚔ BOSS EXECUTED!</span>` : ''}
              ${summary.isNewRecord ? `<span class="record-badge">🏆 NEW BOOTH #1!</span>` : ''}
            </div>
          </div>
          <div class="summary-score-box">
            <div class="score-big">${summary.score.toLocaleString()}</div>
            <div class="score-rank">BOOTH RANK <strong>#${summary.leaderboardRank}</strong></div>
          </div>
        </div>

        <div class="summary-body">
          <div class="radar-panel">${buildRadarSvg(m)}</div>
          <div class="stats-panel">
            <div class="stat-grid">
              <div class="stat-box">
                <span>PERFECT PARRIES</span>
                <strong>${m.parries}</strong>
                <small>Parry Kills: ${m.parryKills}</small>
              </div>
              <div class="stat-box">
                <span>TOTAL KILLS</span>
                <strong>${m.kills}</strong>
                <small>Max Combo: ${m.maxCombo}x · Pentas: ${m.pentaKills}</small>
              </div>
              <div class="stat-box">
                <span>CLUTCH DODGES</span>
                <strong>${m.clutchDodges}</strong>
                <small>Hits Taken: ${m.damageTaken}</small>
              </div>
              <div class="stat-box">
                <span>OMEGA WARDEN</span>
                <strong>${m.bossDefeated ? 'SLAIN' : `${m.bossDamageDealt} DMG`}</strong>
                <small>Peak Style: ${m.peakStyle}</small>
              </div>
            </div>

            <div class="summary-actions">
              <button class="btn btn-primary btn-lg" id="btn-play-again">⚔ PLAY AGAIN</button>
              <button class="btn btn-outline" id="btn-next-player">👤 NEXT PLAYER (CLEAN RESET)</button>
              <button class="btn btn-stage" id="btn-download-card">⬇ SAVE COMBAT CARD (PNG)</button>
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
      a.download = `clutch-parry-${this.lastSummary.playerName.toLowerCase()}.png`;
      a.click();
    });
  }

  private updateHud(): void {
    const scoreEl = this.root.querySelector('#hud-score');
    const timeEl = this.root.querySelector('#hud-time');
    const pkEl = this.root.querySelector('#hud-pk');
    const hpEl = this.root.querySelector('#hud-hp');
    const fillEl = this.root.querySelector<HTMLElement>('#timer-fill');

    if (scoreEl) scoreEl.textContent = this.engine.score.toLocaleString();
    if (timeEl) {
      const rem =
        this.engine.state === 'lobby'
          ? this.selectedMode === 'gauntlet90'
            ? 90
            : 45
          : this.engine.getTimeRemainingMs() / 1000;
      timeEl.textContent = `${rem.toFixed(1)}s`;
      timeEl.classList.toggle('danger', this.engine.state === 'playing' && rem <= 15);
    }
    if (pkEl) pkEl.textContent = `${this.engine.parries} / ${this.engine.kills}`;
    if (hpEl) {
      const filled = '♦'.repeat(Math.max(0, this.engine.player.hp));
      const empty = '◇'.repeat(Math.max(0, this.engine.player.maxHp - this.engine.player.hp));
      hpEl.textContent = filled + empty;
      hpEl.classList.toggle('danger', this.engine.player.hp <= 1);
    }
    if (fillEl) {
      const pct =
        this.engine.state === 'playing'
          ? (this.engine.getTimeRemainingMs() / this.engine.getTotalDurationMs()) * 100
          : 100;
      fillEl.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      fillEl.classList.toggle('clutch', Boolean(this.engine.getActiveBoss()));
    }
  }

  private updateSyncBadge(): void {
    const badge = this.root.querySelector('#sync-badge');
    const text = this.root.querySelector('#sync-badge-text');
    if (!badge || !text) return;
    badge.classList.toggle('connected', this.stageMonitorConnected);
    text.textContent = this.stageMonitorConnected ? 'STAGE TV LIVE' : 'OFFLINE READY';
  }

  private startLoop(): void {
    const tick = (now: number) => {
      const dt = this.lastFrameMs ? now - this.lastFrameMs : 16.6;
      this.lastFrameMs = now;

      this.engine.update(dt);
      this.renderer.render(this.engine, now);
      this.updateHud();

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
