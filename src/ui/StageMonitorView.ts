import { BoothSync } from '../booth/BoothSync';
import { LeaderboardStore } from '../booth/LeaderboardStore';
import type { GameMode, LiveTelemetryPayload, MatchSummary } from '../types';

export class StageMonitorView {
  private root: HTMLElement;
  private store: LeaderboardStore;
  private sync: BoothSync;

  private activeMode: GameMode = 'ops90';
  private telemetry: LiveTelemetryPayload | null = null;
  private celebration: MatchSummary | null = null;
  private celebrationTimer = 0;
  private stationConnected = false;
  private lastStationPingAt = 0;

  constructor(root: HTMLElement, store: LeaderboardStore, sync: BoothSync) {
    this.root = root;
    this.store = store;
    this.sync = sync;
    this.mount();
    this.wire();
    this.renderLeaderboard();
    this.renderLivePanel();
  }

  private mount(): void {
    this.root.innerHTML = `
      <div class="stage-shell">
        <header class="stage-header">
          <div class="stage-brand">
            <span class="brand-dot lg"></span>
            <div>
              <h1>SKYLINE <span>OPS</span> // 3D FPS STAGE TV</h1>
              <p>CLOUD9 × JETBRAINS BOOTH ARENA · ZERO-WI-FI DUAL-SCREEN BROADCAST</p>
            </div>
          </div>
          <div class="stage-kpis" id="stage-kpis"></div>
          <div class="stage-right-ctrl">
            <span class="sync-badge" id="stage-sync-badge">
              <span class="sync-led"></span>
              <span id="stage-sync-text">LOCAL STANDALONE</span>
            </span>
            <button class="btn btn-ghost" id="btn-stage-mode">MODE: 90S FULL OPS</button>
          </div>
        </header>

        <main class="stage-grid">
          <section class="stage-board card-glass">
            <div class="stage-section-head">
              <h2 id="stage-lb-title">🏆 LIVE BOOTH LEADERBOARD · 90S FULL OPS</h2>
              <span class="offline-chip">INSTANT LOCAL SYNC</span>
            </div>
            <div class="stage-lb-table" id="stage-lb-table"></div>
          </section>

          <section class="stage-live card-glass" id="stage-live-panel"></section>
        </main>

        <div class="record-banner hidden" id="stage-record-banner"></div>
      </div>
    `;
  }

  private wire(): void {
    this.root.querySelector('#btn-stage-mode')?.addEventListener('click', () => {
      this.activeMode = this.activeMode === 'ops90' ? 'blitz45' : 'ops90';
      this.renderLeaderboard();
    });

    this.sync.subscribe((msg) => {
      if (msg.type === 'TELEMETRY') {
        this.stationConnected = true;
        this.lastStationPingAt = Date.now();
        this.telemetry = msg.payload;
        if (msg.payload.state === 'playing' && !msg.payload.isAttractMode) {
          this.activeMode = msg.payload.mode;
          this.renderLeaderboard();
        }
        this.renderLivePanel();
      } else if (msg.type === 'LEADERBOARD_UPDATED') {
        this.stationConnected = true;
        this.lastStationPingAt = Date.now();
        this.renderLeaderboard();
      } else if (msg.type === 'MATCH_COMPLETE') {
        this.stationConnected = true;
        this.lastStationPingAt = Date.now();
        this.activeMode = msg.payload.mode;
        this.renderLeaderboard();
        this.triggerCelebration(msg.payload);
      } else if (msg.type === 'PING' && msg.payload.from === 'station') {
        this.stationConnected = true;
        this.lastStationPingAt = Date.now();
        this.sync.send({ type: 'PONG', payload: { from: 'stage', at: Date.now() } });
      } else if (msg.type === 'PONG' && msg.payload.from === 'station') {
        this.stationConnected = true;
        this.lastStationPingAt = Date.now();
      }
      this.updateBadge();
    });

    this.sync.send({ type: 'PING', payload: { from: 'stage', at: Date.now() } });
    window.setInterval(() => {
      this.sync.send({ type: 'PING', payload: { from: 'stage', at: Date.now() } });
      if (this.stationConnected && Date.now() - this.lastStationPingAt > 8000) {
        this.stationConnected = false;
      }
      this.updateBadge();
    }, 3000);
  }

  private updateBadge(): void {
    const badge = this.root.querySelector('#stage-sync-badge');
    const text = this.root.querySelector('#stage-sync-text');
    if (!badge || !text) return;
    badge.classList.toggle('connected', this.stationConnected);
    text.textContent = this.stationConnected ? 'PLAY STATION LINKED' : 'LOCAL STANDALONE';
  }

  private renderLeaderboard(): void {
    const tableEl = this.root.querySelector('#stage-lb-table');
    const titleEl = this.root.querySelector('#stage-lb-title');
    const modeBtn = this.root.querySelector('#btn-stage-mode');
    const kpiEl = this.root.querySelector('#stage-kpis');
    if (!tableEl || !titleEl || !modeBtn || !kpiEl) return;

    const label = this.activeMode === 'ops90' ? '90S FULL OPS' : '45S BLITZ OPS';
    titleEl.textContent = `🏆 LIVE BOOTH LEADERBOARD · ${label}`;
    modeBtn.textContent = `MODE: ${label}`;

    const hl = this.store.getBoothHighlights();
    kpiEl.innerHTML = `
      <div class="kpi-chip"><span>MATCHES TODAY</span><strong>${hl.totalMatchesToday}</strong></div>
      <div class="kpi-chip"><span>TOP HS %</span><strong>${hl.bestHsPct}%</strong></div>
      <div class="kpi-chip"><span>BOSS SLAYS</span><strong>${hl.bossSlays}</strong></div>
    `;

    const entries = this.store.getEntriesByMode(this.activeMode).slice(0, 10);
    if (entries.length === 0) {
      tableEl.innerHTML = `<div class="empty-lb lg">Waiting for first 3D FPS challenger on the booth station...</div>`;
      return;
    }

    tableEl.innerHTML = entries
      .map(
        (e, i) => `
        <div class="stage-row ${i === 0 ? 'rank-1' : i === 1 ? 'rank-2' : i === 2 ? 'rank-3' : ''} ${this.celebration?.id === e.id ? 'just-scored' : ''}">
          <div class="st-rank">${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`}</div>
          <div class="st-player">
            <strong>${this.escapeHtml(e.playerName)} <span class="diff-chip diff-${e.difficulty}">${e.difficulty.toUpperCase()}</span> ${e.bossDefeated ? '🎯' : ''}</strong>
            <small>${e.rank} · ${e.archetype}</small>
          </div>
          <div class="st-metric"><span>HS%</span><strong style="color:#fbbf24">${e.headshotPct}%</strong></div>
          <div class="st-metric"><span>ACC</span><strong>${e.accuracyPct}%</strong></div>
          <div class="st-metric"><span>KILLS</span><strong>${e.kills}</strong></div>
          <div class="st-score">${e.score.toLocaleString()}</div>
        </div>
      `
      )
      .join('');
  }

  private renderLivePanel(): void {
    const el = this.root.querySelector('#stage-live-panel');
    if (!el) return;

    const t = this.telemetry;
    const topScore = this.store.getTopScore(this.activeMode);

    if (!t || t.state === 'lobby') {
      el.innerHTML = `
        <div class="stage-standby">
          <div class="kicker">3D BOOTH STATION READY</div>
          <h2>DROP IN & FRAG!</h2>
          <p>60FPS WebGL 3D FPS. Hit crisp headshots, scope the Rail Sniper, and beat <strong>${topScore.toLocaleString()}</strong>.</p>
          <div class="standby-pills">
            <div>🎯 True 3D Headshot Hitboxes</div>
            <div>⚡ Slide + Cyber Jump Pads + Bullet Time</div>
            <div>🏆 Instant 1080×1350 Combat Card</div>
          </div>
        </div>
      `;
      return;
    }

    const gap = Math.max(0, topScore - t.score);
    const pctToTop = topScore > 0 ? Math.min(100, Math.round((t.score / topScore) * 100)) : 100;
    const remSec = (t.timeRemainingMs / 1000).toFixed(1);

    const bars = (t.recentIntensity.length ? t.recentIntensity : [22, 40, 56, 70, 48, 82])
      .map((val) => `<div class="wave-bar ${val >= 65 ? 'fast' : ''}" style="height:${Math.max(16, Math.min(100, val))}%"></div>`)
      .join('');

    el.innerHTML = `
      <div class="live-feed">
        <div class="live-head">
          <span class="live-dot"></span>
          <span>${t.isAttractMode ? 'LIVE 3D AI SHOWCASE' : 'LIVE ON 3D BOOTH STATION'}</span>
          <span class="phase-tag ${t.bossHpPct !== null ? 'phase-clutch' : ''}">${t.difficulty.toUpperCase()} · W${t.wave} · ${t.weaponName}</span>
        </div>

        <div class="live-score-row">
          <div>
            <div class="live-player-name">${this.escapeHtml(t.playerName)}</div>
            <div class="live-score">${t.score.toLocaleString()}</div>
          </div>
          <div style="text-align:right">
            <div style="font-size:20px;font-weight:900;color:#fbbf24">${t.headshotPct}% HS</div>
            <div class="live-timer ${t.timeRemainingMs <= 15000 ? 'danger' : ''}">${remSec}s</div>
          </div>
        </div>

        ${
          t.bossHpPct !== null
            ? `
            <div class="record-chase">
              <div class="chase-labels" style="color:#ff3b5c">
                <span>⚠ APEX SENTINEL 3D BOSS HP</span>
                <span>${t.bossHpPct}%</span>
              </div>
              <div class="chase-bar"><div class="chase-fill" style="width:${t.bossHpPct}%;background:linear-gradient(90deg,#ff2e63,#fb7185)"></div></div>
            </div>
          `
            : `
            <div class="record-chase">
              <div class="chase-labels">
                <span>${gap === 0 && t.score > 0 ? '🔥 BEATING #1 BOOTH RECORD!' : `${gap.toLocaleString()} PTS TO #1`}</span>
                <span>${pctToTop}%</span>
              </div>
              <div class="chase-bar"><div class="chase-fill" style="width:${pctToTop}%"></div></div>
            </div>
          `
        }

        <div class="live-mini-stats">
          <div class="lm-card"><span>KILLS / STREAK</span><strong class="accent">${t.kills} (${t.streak}x)</strong></div>
          <div class="lm-card"><span>HEADSHOTS</span><strong class="gold">${t.headshots} (${t.headshotPct}%)</strong></div>
          <div class="lm-card"><span>ACCURACY</span><strong>${t.accuracyPct}%</strong></div>
          <div class="lm-card"><span>AMMO / SHLD</span><strong>${t.ammo}/${t.maxAmmo} · ${t.hp}HP</strong></div>
        </div>

        <div class="wave-box">
          <div class="wave-title">LIVE COMBAT TELEMETRY</div>
          <div class="wave-bars">${bars}</div>
        </div>

        ${
          t.lastEvent
            ? `<div class="live-ticker tone-${t.lastEvent.tone}">${this.escapeHtml(t.lastEvent.text)}</div>`
            : ''
        }
      </div>
    `;
  }

  private triggerCelebration(summary: MatchSummary): void {
    this.celebration = summary;
    const banner = this.root.querySelector('#stage-record-banner');
    if (!banner) return;

    banner.innerHTML = `
      <div class="rec-inner ${summary.isNewRecord || summary.metrics.bossDefeated ? 'new-rec' : ''}">
        <div class="rec-tag">${
          summary.isNewRecord
            ? '🏆 NEW BOOTH #1 RECORD!'
            : summary.metrics.bossDefeated
              ? '🎯 APEX SENTINEL DESTROYED!'
              : `OPS COMPLETE · RANK #${summary.leaderboardRank}`
        }</div>
        <div class="rec-name">${this.escapeHtml(summary.playerName)}</div>
        <div class="rec-score">${summary.score.toLocaleString()} PTS</div>
        <div class="rec-meta">${summary.metrics.kills} KILLS · ${summary.metrics.headshotPct}% HEADSHOTS · ${summary.metrics.accuracyPct}% ACC · ${summary.metrics.archetype}</div>
      </div>
    `;
    banner.classList.remove('hidden');
    window.clearTimeout(this.celebrationTimer);
    this.celebrationTimer = window.setTimeout(() => {
      banner.classList.add('hidden');
      this.celebration = null;
      this.renderLeaderboard();
    }, 7000);
  }

  private escapeHtml(s: string): string {
    return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
  }
}
