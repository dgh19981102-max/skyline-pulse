import { SynthAudioEngine } from '../audio/SynthAudioEngine';
import { BoothSync } from '../booth/BoothSync';
import { LeaderboardStore } from '../booth/LeaderboardStore';
import { renderScoutCardDataUrl } from '../booth/ScoutCardRenderer';
import { DIFFICULTIES, WEAPONS } from '../engine/ScoringSystem';
import { FpsGameEngine } from '../fps/FpsGameEngine';
import type { DifficultyId, GameMode, MatchSummary } from '../types';
import { buildRadarSvg } from './RadarChart';

const RANDOM_TAGS = [
  'C9_VORTEX',
  'SKY_OP',
  'JET_ACE',
  'APEX_ONE',
  'CLOUD_HS',
  'PULSE_KAI',
  'RIDER_ZED',
  'ZERO_FLICK',
  'NOVA_SNIPE',
  'STRIKER_9',
];

const SENS_KEY = 'skyline_ops_mouse_sens_v1';

export class PlayStationView {
  private root: HTMLElement;
  private store: LeaderboardStore;
  private sync: BoothSync;
  private audio: SynthAudioEngine;
  private engine!: FpsGameEngine;

  private selectedMode: GameMode = 'ops90';
  private selectedDifficulty: DifficultyId = 'rookie';
  private lastSummary: MatchSummary | null = null;
  private stageMonitorConnected = false;
  private lastStagePongAt = 0;
  private autoAttractEnabled = true;
  private lastUserActivityAt = Date.now();
  private rafId = 0;
  private lastFrameMs = 0;
  private opsOpen = false;
  private pointerLocked = false;
  private dragLooking = false;
  private lastDragX = 0;
  private lastDragY = 0;

  private hitMarkerTimer = 0;
  private dmgPopTimer = 0;
  private bannerTimer = 0;
  private damageFlashTimer = 0;

  constructor(root: HTMLElement, store: LeaderboardStore, sync: BoothSync) {
    this.root = root;
    this.store = store;
    this.sync = sync;
    this.audio = new SynthAudioEngine();

    this.mountShell();
    const canvas = this.root.querySelector<HTMLCanvasElement>('#arena-canvas')!;
    this.engine = new FpsGameEngine(
      canvas,
      this.audio,
      {
        onHitMarker: (headshot, kill, dmg) => this.showHitMarker(headshot, kill, dmg),
        onBanner: (text, sub, tone) => this.showBanner(text, sub, tone),
        onKillFeed: (text, headshot) => this.pushKillFeed(text, headshot),
        onDamageFlash: () => this.triggerDamageVignette(),
        onTelemetry: (payload) => this.sync.send({ type: 'TELEMETRY', payload }),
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

    // Restore saved mouse sensitivity
    const savedSens = Number(window.localStorage.getItem(SENS_KEY));
    if (!Number.isNaN(savedSens) && savedSens >= 0.4 && savedSens <= 2.0) {
      this.engine.mouseSensitivity = savedSens;
      this.syncSensitivityInputs(savedSens);
    }

    this.wireEvents();
    this.renderMiniLeaderboard();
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
              <div class="brand-title">SKYLINE OPS · 3D FPS</div>
              <div class="brand-sub">WEBGL BOOTH ARENA · OFFLINE-FIRST</div>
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
              <span class="pill-lbl">KILLS / HS</span>
              <span class="pill-val gold" id="hud-khs">0 / 0%</span>
            </div>
            <div class="hud-pill">
              <span class="pill-lbl">HOSTILES (G/A)</span>
              <span class="pill-val" id="hud-caps">0/3 · 0/1</span>
            </div>
          </div>

          <div class="hud-actions">
            <span class="sync-badge" id="sync-badge">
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

          <div class="sniper-scope hidden" id="sniper-scope">
            <div class="scope-ring"></div>
            <div class="scope-h"></div>
            <div class="scope-v"></div>
            <div class="scope-dot"></div>
          </div>

          <div class="fx-vignette damage-vig hidden" id="damage-vig"></div>
          <div class="fx-vignette bt-vig hidden" id="bt-vig"></div>

          <div class="fps-crosshair hidden" id="fps-crosshair">
            <span class="ch-line ch-t" id="ch-t"></span>
            <span class="ch-line ch-b" id="ch-b"></span>
            <span class="ch-line ch-l" id="ch-l"></span>
            <span class="ch-line ch-r" id="ch-r"></span>
            <span class="ch-dot"></span>
            <div class="hit-marker hidden" id="hit-marker"></div>
            <div class="dmg-pop hidden" id="dmg-pop"></div>
          </div>

          <div class="fps-hud hidden" id="fps-hud">
            <div class="fps-boss-bar hidden" id="fps-boss-bar">
              <div class="boss-lbl">
                <span>⚠ APEX SENTINEL · SHOOT GOLDEN CORE (2.5x CRIT)</span>
                <span id="fps-boss-pct">100%</span>
              </div>
              <div class="boss-track"><div class="boss-fill" id="fps-boss-fill"></div></div>
            </div>

            <div class="fps-banner hidden" id="fps-banner">
              <div class="fps-banner-title" id="fps-banner-title"></div>
              <div class="fps-banner-sub" id="fps-banner-sub"></div>
            </div>

            <div class="kill-feed" id="kill-feed"></div>

            <div class="lock-hint hidden" id="lock-hint">
              CLICK ARENA TO LOCK 360° MOUSE AIM (OR DRAG TO LOOK) · ESC TO UNLOCK
            </div>

            <div class="fps-bottom-left">
              <div class="diff-pill-hud" id="fps-diff-pill">ROOKIE · 1.0x</div>
              <div class="hp-panel">
                <div class="hp-row"><span>SHIELD INTEGRITY</span><strong id="fps-hp-val">150</strong></div>
                <div class="hp-bar"><div class="hp-fill" id="fps-hp-fill"></div></div>
              </div>
              <div class="bt-panel" id="bt-panel">
                <div class="hp-row"><span>⚡ BULLET TIME [E]</span><strong id="fps-bt-val">40%</strong></div>
                <div class="hp-bar"><div class="bt-fill" id="fps-bt-fill"></div></div>
              </div>
            </div>

            <div class="fps-bottom-right">
              <div class="weapon-slots">
                <span class="w-slot active" data-w="vortex">[1] VORTEX-9</span>
                <span class="w-slot" data-w="operator">[2] SKYLINE OP</span>
                <span class="w-slot" data-w="pulse12">[3] PULSE-12</span>
              </div>
              <div class="ammo-box">
                <strong id="fps-ammo">30</strong>
                <span id="fps-ammo-max">/ 30</span>
                <small id="fps-reload-tag" class="hidden">RELOADING...</small>
              </div>
              <div class="controls-strip">WASD Move · SPACE Jump · SHIFT Slide · LMB Shoot · RMB Scope · R Reload · 1-3 Switch</div>
            </div>
          </div>

          <div class="attract-banner hidden" id="attract-banner">
            <div class="attract-badge">LIVE 3D WEBGL AI SHOWCASE</div>
            <div class="attract-headline">BEAT #<span id="attract-top-score">36,450</span> IN 3D BOOTH FPS</div>
            <button class="btn btn-primary btn-lg" id="btn-exit-attract">CLICK TO DROP INTO THE 3D ARENA</button>
          </div>

          <section class="overlay-panel" id="lobby-overlay">
            <div class="lobby-grid">
              <div class="lobby-main card-glass">
                <div class="kicker">CLOUD9 × JETBRAINS · 3D WEBGL EVENT MINI GAME</div>
                <h1 class="hero-title">SKYLINE <span>OPS</span></h1>
                <p class="hero-desc">
                  Accessible 60FPS 3D tactical FPS built for live booths. Pick <strong>ROOKIE</strong> for instant walk-up headshot fun, or push <strong>NIGHTMARE</strong> for 2.0x high-score bragging rights.
                </p>

                <div class="field-group">
                  <label>DIFFICULTY TIER (GROUND / AIR CONCURRENT CAPS)</label>
                  <div class="diff-grid">
                    <button class="diff-btn active diff-rookie" data-diff="rookie">
                      <div class="diff-head"><strong>🟢 ROOKIE</strong><span>1.0x PTS</span></div>
                      <small>Ground ≤3 · Air ≤1 · 150 HP · Auto-Heal & Aim Assist</small>
                    </button>
                    <button class="diff-btn diff-veteran" data-diff="veteran">
                      <div class="diff-head"><strong>🔵 VETERAN</strong><span>1.35x PTS</span></div>
                      <small>Ground ≤5 · Air ≤2 · 100 HP · Balanced Esports</small>
                    </button>
                    <button class="diff-btn diff-nightmare" data-diff="nightmare">
                      <div class="diff-head"><strong>🔴 NIGHTMARE</strong><span>2.0x PTS</span></div>
                      <small>Ground ≤8 · Air ≤4 · Zero Assist · Hardcore Swarm</small>
                    </button>
                  </div>
                </div>

                <div class="setup-row">
                  <div class="field-group">
                    <label for="player-name-input">OPERATOR CALLSIGN</label>
                    <div class="input-row">
                      <input id="player-name-input" type="text" maxlength="14" value="${randomTag}" placeholder="ENTER TAG..." autocomplete="off" />
                      <button class="btn btn-ghost" id="btn-random-tag" title="Random Callsign">🎲</button>
                    </div>
                  </div>
                  <div class="field-group">
                    <label>BOOTH FORMAT</label>
                    <div class="mode-toggle">
                      <button class="mode-btn active" data-mode="ops90">
                        <strong>90s FULL OPS</strong>
                        <span>3 Waves + 3D Boss</span>
                      </button>
                      <button class="mode-btn" data-mode="blitz45">
                        <strong>45s BLITZ OPS</strong>
                        <span>Fast Queue Sprint</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div class="sens-row">
                  <label for="lobby-sens">MOUSE SENSITIVITY: <strong id="lobby-sens-val">1.0x</strong></label>
                  <input id="lobby-sens" type="range" min="0.4" max="2.0" step="0.1" value="1.0" />
                </div>

                <div class="cta-row">
                  <button class="btn btn-primary btn-xl" id="btn-start-match">
                    🎯 DEPLOY INTO 3D ARENA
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
                    <h2 id="mini-lb-title">TOP 5 · 90S FULL OPS</h2>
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
            <p class="ops-note">100% client-side WebGL FPS + offline <code>localStorage</code> scores + zero-Wi-Fi <code>BroadcastChannel</code> Stage TV sync.</p>
            <div class="ops-list">
              <div class="sens-row compact">
                <label for="ops-sens">Mouse Sens: <strong id="ops-sens-val">1.0x</strong></label>
                <input id="ops-sens" type="range" min="0.4" max="2.0" step="0.1" value="1.0" />
              </div>
              <label class="ops-toggle">
                <input type="checkbox" id="chk-auto-attract" checked />
                <span>Auto-start 3D AI Showcase after 30s idle</span>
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
  }

  private syncSensitivityInputs(val: number): void {
    const str = `${val.toFixed(1)}x`;
    const lIn = this.root.querySelector<HTMLInputElement>('#lobby-sens');
    const oIn = this.root.querySelector<HTMLInputElement>('#ops-sens');
    const lVal = this.root.querySelector('#lobby-sens-val');
    const oVal = this.root.querySelector('#ops-sens-val');
    if (lIn) lIn.value = String(val);
    if (oIn) oIn.value = String(val);
    if (lVal) lVal.textContent = str;
    if (oVal) oVal.textContent = str;
  }

  private wireEvents(): void {
    const canvas = this.root.querySelector<HTMLCanvasElement>('#arena-canvas')!;
    const nameInput = this.root.querySelector<HTMLInputElement>('#player-name-input')!;

    const markActive = () => {
      this.lastUserActivityAt = Date.now();
    };

    window.addEventListener('resize', () => {
      this.engine.resize(canvas.clientWidth, canvas.clientHeight);
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === canvas;
      this.updateLockHint();
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('mousedown', (e) => {
      markActive();
      this.audio.unlock();

      if (this.engine.isAttractMode) {
        this.exitAttractToLobby();
        return;
      }
      if (this.engine.state !== 'playing') return;

      if (!this.pointerLocked) {
        try {
          Promise.resolve(canvas.requestPointerLock?.()).catch(() => {});
        } catch {
          // Fallback to drag-look
        }
        this.dragLooking = true;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
      }

      if (e.button === 0) {
        this.engine.triggerHeld = true;
        this.engine.fireOnce();
      } else if (e.button === 2) {
        this.engine.adsHeld = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      this.dragLooking = false;
      if (e.button === 0) this.engine.triggerHeld = false;
      if (e.button === 2) this.engine.adsHeld = false;
    });

    window.addEventListener('mousemove', (e) => {
      markActive();
      if (this.engine.state !== 'playing' || this.engine.isAttractMode) return;
      if (this.pointerLocked) {
        this.engine.applyMouseLook(e.movementX, e.movementY);
      } else if (this.dragLooking) {
        const dx = e.clientX - this.lastDragX;
        const dy = e.clientY - this.lastDragY;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        this.engine.applyMouseLook(dx * 1.4, dy * 1.4);
      }
    });

    window.addEventListener('wheel', (e) => {
      if (this.engine.state !== 'playing' || this.engine.isAttractMode) return;
      this.engine.cycleWeapon(e.deltaY > 0 ? 1 : -1);
    });

    window.addEventListener('keydown', (e) => {
      markActive();
      if (e.shiftKey && e.key.toLowerCase() === 'a' && document.activeElement !== nameInput && !this.pointerLocked) {
        this.toggleOps();
        return;
      }
      if (document.activeElement === nameInput) return;

      this.engine.setKey(e.code, true);
      if (this.engine.state === 'playing' && !this.engine.isAttractMode) {
        if (e.code === 'Space') e.preventDefault();
        if (e.code === 'Digit1') this.engine.selectWeapon('vortex');
        else if (e.code === 'Digit2') this.engine.selectWeapon('operator');
        else if (e.code === 'Digit3') this.engine.selectWeapon('pulse12');
        else if (e.code === 'KeyR') this.engine.triggerReload();
        else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.engine.triggerSlide();
        else if (e.code === 'KeyE' || e.code === 'KeyQ') this.engine.triggerBulletTime();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.engine.setKey(e.code, false);
    });

    // Difficulty tier buttons
    this.root.querySelectorAll<HTMLButtonElement>('.diff-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        markActive();
        this.selectedDifficulty = (btn.dataset.diff as DifficultyId) || 'rookie';
        this.root.querySelectorAll('.diff-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    // Mode selection
    this.root.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        markActive();
        this.selectedMode = (btn.dataset.mode as GameMode) || 'ops90';
        this.root.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.renderMiniLeaderboard();
      });
    });

    // Sensitivity sliders
    const onSensChange = (ev: Event) => {
      const val = Number((ev.target as HTMLInputElement).value);
      if (!Number.isNaN(val)) {
        this.engine.mouseSensitivity = val;
        window.localStorage.setItem(SENS_KEY, String(val));
        this.syncSensitivityInputs(val);
      }
    };
    this.root.querySelector('#lobby-sens')?.addEventListener('input', onSensChange);
    this.root.querySelector('#ops-sens')?.addEventListener('input', onSensChange);

    this.root.querySelector('#btn-random-tag')?.addEventListener('click', () => {
      markActive();
      nameInput.value = RANDOM_TAGS[Math.floor(Math.random() * RANDOM_TAGS.length)];
    });

    const deployNow = () => {
      markActive();
      this.audio.unlock();
      this.engine.startMatch(nameInput.value, this.selectedMode, this.selectedDifficulty, false);
      this.syncOverlayVisibility();
      try {
        Promise.resolve(canvas.requestPointerLock?.()).catch(() => {});
      } catch {
        // Optional
      }
    };
    this.root.querySelector('#btn-start-match')?.addEventListener('click', deployNow);
    nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') deployNow();
    });

    const openStage = () => {
      markActive();
      const stageUrl = `${window.location.origin}${window.location.pathname}#stage`;
      window.open(stageUrl, 'SkylineOpsStageTV', 'width=1360,height=820,menubar=no,toolbar=no');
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
      a.download = `skyline-ops-fps-scores-${new Date().toISOString().slice(0, 10)}.csv`;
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
      if (document.pointerLockElement) document.exitPointerLock();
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

  private showHitMarker(headshot: boolean, kill: boolean, dmg: number): void {
    const el = this.root.querySelector('#hit-marker');
    if (el) {
      el.className = `hit-marker ${headshot ? 'hs' : ''} ${kill ? 'kill' : ''}`;
      window.clearTimeout(this.hitMarkerTimer);
      this.hitMarkerTimer = window.setTimeout(() => el.classList.add('hidden'), headshot ? 210 : 120);
    }

    const pop = this.root.querySelector('#dmg-pop');
    if (pop) {
      pop.textContent = headshot ? `HEADSHOT -${dmg}` : `-${dmg}`;
      pop.className = `dmg-pop ${headshot ? 'hs' : ''}`;
      window.clearTimeout(this.dmgPopTimer);
      this.dmgPopTimer = window.setTimeout(() => pop.classList.add('hidden'), headshot ? 420 : 250);
    }
  }

  private showBanner(text: string, sub: string, tone: 'sky' | 'gold' | 'danger'): void {
    const el = this.root.querySelector('#fps-banner');
    const tEl = this.root.querySelector('#fps-banner-title');
    const sEl = this.root.querySelector('#fps-banner-sub');
    if (!el || !tEl || !sEl) return;
    tEl.textContent = text;
    sEl.textContent = sub;
    el.className = `fps-banner tone-${tone}`;
    window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => el.classList.add('hidden'), 2000);
  }

  private pushKillFeed(text: string, headshot: boolean): void {
    const feed = this.root.querySelector('#kill-feed');
    if (!feed) return;
    const item = document.createElement('div');
    item.className = `kf-item ${headshot ? 'hs' : ''}`;
    item.textContent = headshot ? `🎯 ${text}` : text;
    feed.prepend(item);
    while (feed.children.length > 5) {
      feed.lastElementChild?.remove();
    }
    window.setTimeout(() => item.remove(), 3800);
  }

  private triggerDamageVignette(): void {
    const el = this.root.querySelector('#damage-vig');
    if (!el) return;
    el.classList.remove('hidden');
    window.clearTimeout(this.damageFlashTimer);
    this.damageFlashTimer = window.setTimeout(() => el.classList.add('hidden'), 220);
  }

  private updateLockHint(): void {
    const hint = this.root.querySelector('#lock-hint');
    if (!hint) return;
    const show = this.engine.state === 'playing' && !this.engine.isAttractMode && !this.pointerLocked;
    hint.classList.toggle('hidden', !show);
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
    const top = this.store.getTopScore('ops90');
    const el = this.root.querySelector('#attract-top-score');
    if (el) el.textContent = (top || 36450).toLocaleString();
    this.engine.startMatch('C9_PRO_AI', 'ops90', 'veteran', true);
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
    const playing = this.engine.state === 'playing';
    this.root.querySelector('#lobby-overlay')!.classList.toggle('hidden', this.engine.state !== 'lobby');
    this.root.querySelector('#summary-overlay')!.classList.toggle('hidden', this.engine.state !== 'summary');
    this.root.querySelector('#attract-banner')!.classList.toggle('hidden', !this.engine.isAttractMode);
    this.root.querySelector('#fps-hud')!.classList.toggle('hidden', !playing);
    this.root.querySelector('#fps-crosshair')!.classList.toggle('hidden', !playing);
    this.updateLockHint();
  }

  private renderMiniLeaderboard(): void {
    const listEl = this.root.querySelector('#mini-lb-list');
    const titleEl = this.root.querySelector('#mini-lb-title');
    const footerEl = this.root.querySelector('#mini-lb-footer');
    if (!listEl || !titleEl || !footerEl) return;

    titleEl.textContent =
      this.selectedMode === 'ops90' ? 'TOP 5 · 90S FULL OPS' : 'TOP 5 · 45S BLITZ OPS';
    const entries = this.store.getEntriesByMode(this.selectedMode).slice(0, 5);

    if (entries.length === 0) {
      listEl.innerHTML = `<div class="empty-lb">No 3D Ops runs yet. Drop in and claim #1!</div>`;
    } else {
      listEl.innerHTML = entries
        .map(
          (e, i) => `
          <div class="mini-lb-row ${i === 0 ? 'top-one' : ''}">
            <span class="lb-rank">#${i + 1}</span>
            <div class="lb-player">
              <strong>
                ${this.escapeHtml(e.playerName)}
                <span class="diff-chip diff-${e.difficulty}">${e.difficulty.toUpperCase()}</span>
                ${e.bossDefeated ? '🎯' : ''}
              </strong>
              <small>${e.kills} KILLS · ${e.headshotPct}% HS · ${e.accuracyPct}% ACC</small>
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
      <span>Best HS%: <strong>${hl.bestHsPct}%</strong></span>
    `;
  }

  private renderSummaryModal(summary: MatchSummary): void {
    const el = this.root.querySelector('#summary-overlay');
    if (!el) return;
    const m = summary.metrics;
    const modeName = summary.mode === 'ops90' ? '90S FULL OPS' : '45S BLITZ OPS';
    const diffCfg = DIFFICULTIES[summary.difficulty];

    el.innerHTML = `
      <div class="summary-card card-glass">
        <div class="summary-top">
          <div>
            <div class="kicker">${modeName} · ${diffCfg.label} (${diffCfg.scoreMult}x) · ${summary.survived ? 'EXTRACTION COMPLETE' : 'OPERATOR DOWN'}</div>
            <h2 class="summary-player">${this.escapeHtml(summary.playerName)}</h2>
            <div class="tier-row">
              <span class="tier-badge tier-skyline-pro">${m.rank}</span>
              <span class="diff-chip diff-${summary.difficulty}">${diffCfg.label}</span>
              <span class="archetype-badge">${m.archetype}</span>
              ${m.bossDefeated ? `<span class="record-badge">🎯 BOSS ELIMINATED!</span>` : ''}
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
                <span>KILLS / HEADSHOTS</span>
                <strong>${m.kills} / ${m.headshotPct}%</strong>
                <small>Headshot Kills: ${m.headshots}</small>
              </div>
              <div class="stat-box">
                <span>ACCURACY / STREAK</span>
                <strong>${m.accuracyPct}%</strong>
                <small>Max Kill Streak: ${m.maxStreak}x</small>
              </div>
              <div class="stat-box">
                <span>STYLE KILLS</span>
                <strong>${m.slideKills + m.airKills}</strong>
                <small>Slide: ${m.slideKills} · Airshot: ${m.airKills}</small>
              </div>
              <div class="stat-box">
                <span>CLUTCH & BOSS</span>
                <strong>${m.bossDefeated ? 'SLAIN' : `${m.aces} ACES`}</strong>
                <small>Difficulty Multiplier: ${diffCfg.scoreMult}x</small>
              </div>
            </div>

            <div class="summary-actions">
              <button class="btn btn-primary btn-lg" id="btn-play-again">🎯 REDEPLOY (${diffCfg.label})</button>
              <button class="btn btn-outline" id="btn-next-player">👤 NEXT PLAYER / CHANGE DIFFICULTY</button>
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
      this.engine.startMatch(summary.playerName, summary.mode, summary.difficulty, false);
      this.syncOverlayVisibility();
      const canvas = this.root.querySelector<HTMLCanvasElement>('#arena-canvas');
      try {
        Promise.resolve(canvas?.requestPointerLock?.()).catch(() => {});
      } catch {
        // Optional
      }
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
      a.download = `skyline-ops-${this.lastSummary.playerName.toLowerCase()}.png`;
      a.click();
    });
  }

  private updateHud(): void {
    const t = this.engine.getTelemetrySnapshot();
    const diffCfg = DIFFICULTIES[this.engine.state === 'lobby' ? this.selectedDifficulty : t.difficulty];

    const scoreEl = this.root.querySelector('#hud-score');
    const timeEl = this.root.querySelector('#hud-time');
    const khsEl = this.root.querySelector('#hud-khs');
    const capsEl = this.root.querySelector('#hud-caps');
    const fillEl = this.root.querySelector<HTMLElement>('#timer-fill');

    if (scoreEl) scoreEl.textContent = t.score.toLocaleString();
    if (timeEl) {
      const rem =
        this.engine.state === 'lobby'
          ? this.selectedMode === 'ops90'
            ? 90
            : 45
          : t.timeRemainingMs / 1000;
      timeEl.textContent = `${rem.toFixed(1)}s`;
      timeEl.classList.toggle('danger', this.engine.state === 'playing' && rem <= 15);
    }
    if (khsEl) khsEl.textContent = `${t.kills} / ${t.headshotPct}%`;
    if (capsEl) {
      capsEl.textContent = `${t.groundAlive}/${diffCfg.maxGround} · ${t.airAlive}/${diffCfg.maxAir}`;
    }
    if (fillEl) {
      const pct =
        this.engine.state === 'playing' ? (t.timeRemainingMs / t.totalDurationMs) * 100 : 100;
      fillEl.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      fillEl.classList.toggle('clutch', t.bossHpPct !== null);
    }

    if (this.engine.state !== 'playing') return;

    // Dynamic crosshair bloom expansion
    const bloom = Math.round(this.engine.crosshairSpread * 12);
    const chT = this.root.querySelector<HTMLElement>('#ch-t');
    const chB = this.root.querySelector<HTMLElement>('#ch-b');
    const chL = this.root.querySelector<HTMLElement>('#ch-l');
    const chR = this.root.querySelector<HTMLElement>('#ch-r');
    if (chT && chB && chL && chR) {
      chT.style.transform = `translateY(${-bloom}px)`;
      chB.style.transform = `translateY(${bloom}px)`;
      chL.style.transform = `translateX(${-bloom}px)`;
      chR.style.transform = `translateX(${bloom}px)`;
    }

    const diffPill = this.root.querySelector('#fps-diff-pill');
    if (diffPill) {
      diffPill.textContent = `${diffCfg.label} · ${diffCfg.scoreMult}x · G≤${diffCfg.maxGround} A≤${diffCfg.maxAir}`;
      diffPill.className = `diff-pill-hud diff-${diffCfg.id}`;
    }

    const scoped = t.weaponId === 'operator' && t.adsActive && !t.reloading;
    this.root.querySelector('#sniper-scope')?.classList.toggle('hidden', !scoped);
    this.root.querySelector('#fps-crosshair')?.classList.toggle('hidden', scoped);
    this.root.querySelector('#bt-vig')?.classList.toggle('hidden', !t.bulletTimeActive);

    const bossBar = this.root.querySelector('#fps-boss-bar');
    if (bossBar) {
      bossBar.classList.toggle('hidden', t.bossHpPct === null);
      if (t.bossHpPct !== null) {
        const pctEl = this.root.querySelector('#fps-boss-pct');
        const bFill = this.root.querySelector<HTMLElement>('#fps-boss-fill');
        if (pctEl) pctEl.textContent = `${t.bossHpPct}%`;
        if (bFill) bFill.style.width = `${t.bossHpPct}%`;
      }
    }

    const hpVal = this.root.querySelector('#fps-hp-val');
    const hpFill = this.root.querySelector<HTMLElement>('#fps-hp-fill');
    if (hpVal) hpVal.textContent = `${t.hp} / ${t.maxHp}`;
    if (hpFill) {
      hpFill.style.width = `${Math.max(0, (t.hp / t.maxHp) * 100)}%`;
      hpFill.classList.toggle('low', t.hp <= t.maxHp * 0.3);
    }

    const btVal = this.root.querySelector('#fps-bt-val');
    const btFill = this.root.querySelector<HTMLElement>('#fps-bt-fill');
    const btPanel = this.root.querySelector('#bt-panel');
    if (btVal) btVal.textContent = t.bulletTimeActive ? 'ACTIVE!' : t.bulletTimeCharge >= 100 ? 'READY [E]' : `${t.bulletTimeCharge}%`;
    if (btFill) btFill.style.width = `${t.bulletTimeActive ? 100 : t.bulletTimeCharge}%`;
    btPanel?.classList.toggle('ready', t.bulletTimeCharge >= 100 || t.bulletTimeActive);

    const ammoEl = this.root.querySelector('#fps-ammo');
    const maxEl = this.root.querySelector('#fps-ammo-max');
    const relEl = this.root.querySelector('#fps-reload-tag');
    if (ammoEl) ammoEl.textContent = String(t.ammo);
    if (maxEl) maxEl.textContent = `/ ${WEAPONS[t.weaponId].magSize}`;
    relEl?.classList.toggle('hidden', !t.reloading);

    this.root.querySelectorAll<HTMLElement>('.w-slot').forEach((el) => {
      el.classList.toggle('active', el.dataset.w === t.weaponId);
    });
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
