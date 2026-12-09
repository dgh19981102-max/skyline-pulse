import { BoothSync } from '../booth/BoothSync';
import { LeaderboardStore } from '../booth/LeaderboardStore';
import { getStyleColor } from '../engine/ScoringSystem';
import type { GameMode, LiveTelemetryPayload, MatchSummary } from '../types';

export class StageMonitorView {
  private root: HTMLElement;
  private store: LeaderboardStore;
  private sync: BoothSync;

  private activeMode: GameMode = 'gauntlet90';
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
              <h1>CLUTCH <span>PARRY</span> // LIVE BOOTH STAGE TV</h1>
              <p>1v50 CYBER ARENA · ZERO-WI-FI DUAL-SCREEN BROADCAST</p>
            </div>
          </div>
          <div class="stage-kpis" id="stage-kpis"></div>
          <div class="stage-right-ctrl">
            <span class="sync-badge" id="stage-sync-badge">
              <span class="sync-led"></span>
              <span id="stage-sync-text">LOCAL STANDALONE</span>
            </span>
            <button class="btn btn-ghost" id="btn-stage-mode">MODE: 90S GAUNTLET</button>
          </div>
        </header>

        <main class="stage-grid">
          <section class="stage-board card-glass">
            <div class="stage-section-head">
              <h2 id="stage-lb-title">🏆 LIVE BOOTH LEADERBOARD · 90S GAUNTLET</h2>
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
      this.activeMode = this.activeMode === 'gauntlet90' ? 'blitz45' : 'gauntlet90';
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

    const label = this.activeMode === 'gauntlet90' ? '90S GAUNTLET' : '45S BLITZ';
    titleEl.textContent = `🏆 LIVE BOOTH LEADERBOARD · ${label}`;
    modeBtn.textContent = `MODE: ${label}`;

    const hl = this.store.getBoothHighlights();
    kpiEl.innerHTML = `
      <div class="kpi-chip"><span>MATCHES TODAY</span><strong>${hl.totalMatchesToday}</strong></div>
      <div class="kpi-chip"><span>TOP PARRIES</span><strong>${hl.mostParries}</strong></div>
      <div class="kpi-chip"><span>BOSS SLAYS</span><strong>${hl.bossSlays}</strong></div>
    `;

    const entries = this.store.getEntriesByMode(this.activeMode).slice(0, 10);
    if (entries.length === 0) {
      tableEl.innerHTML = `<div class="empty-lb lg">Waiting for first blade challenger on the booth station...</div>`;
      return;
    }

    tableEl.innerHTML = entries
      .map(
        (e, i) => `
        <div class="stage-row ${i === 0 ? 'rank-1' : i === 1 ? 'rank-2' : i === 2 ? 'rank-3' : ''} ${this.celebration?.id === e.id ? 'just-scored' : ''}">
          <div class="st-rank">${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`}</div>
          <div class="st-player">
            <strong>${this.escapeHtml(e.playerName)} ${e.bossDefeated ? '⚔' : ''}</strong>
            <small>${e.rank} · ${e.archetype}</small>
          </div>
          <div class="st-metric"><span>STYLE</span><strong style="color:${getStyleColor(e.peakStyle)}">${e.peakStyle}</strong></div>
          <div class="st-metric"><span>PARRY</span><strong>${e.parries}</strong></div>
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
          <div class="kicker">BOOTH ARENA OPEN</div>
          <h2>STEP UP & PARRY!</h2>
          <p>Deflect sniper lasers, hit <strong>SSS</strong> Style, and execute <strong>OMEGA WARDEN</strong> to beat <strong>${topScore.toLocaleString()}</strong>.</p>
          <div class="standby-pills">
            <div>⚔ 1v50 Cyber Blade Action</div>
            <div>⚡ Sekiro-Style Bullet Parries</div>
            <div>🏆 Instant 1080×1350 Combat Card</div>
          </div>
        </div>
      `;
      return;
    }

    const gap = Math.max(0, topScore - t.score);
    const pctToTop = topScore > 0 ? Math.min(100, Math.round((t.score / topScore) * 100)) : 100;
    const remSec = (t.timeRemainingMs / 1000).toFixed(1);
    const sColor = getStyleColor(t.styleGrade);

    const bars = (t.recentIntensity.length ? t.recentIntensity : [24, 38, 52, 66, 48, 74])
      .map((val) => {
        const h = Math.max(16, Math.min(100, val));
        return `<div class="wave-bar ${val >= 65 ? 'fast' : ''}" style="height:${h}%"></div>`;
      })
      .join('');

    el.innerHTML = `
      <div class="live-feed">
        <div class="live-head">
          <span class="live-dot"></span>
          <span>${t.isAttractMode ? 'AI BLADE MASTER DEMO' : 'LIVE ON BOOTH STATION'}</span>
          <span class="phase-tag ${t.bossHpPct !== null ? 'phase-clutch' : ''}">${t.phase}</span>
        </div>

        <div class="live-score-row">
          <div>
            <div class="live-player-name">${this.escapeHtml(t.playerName)}</div>
            <div class="live-score">${t.score.toLocaleString()}</div>
          </div>
          <div style="text-align:right">
            <div style="font-size:52px;font-weight:900;line-height:1;color:${sColor};text-shadow:0 0 22px ${sColor}">${t.styleGrade}</div>
            <div class="live-timer ${t.timeRemainingMs <= 15000 ? 'danger' : ''}">${remSec}s</div>
          </div>
        </div>

        ${
          t.bossHpPct !== null
            ? `
            <div class="record-chase">
              <div class="chase-labels" style="color:#ff3b5c">
                <span>⚠ OMEGA WARDEN BOSS HP</span>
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
          <div class="lm-card"><span>PARRIES</span><strong class="gold">${t.parries}</strong></div>
          <div class="lm-card"><span>KILLS</span><strong class="accent">${t.kills}</strong></div>
          <div class="lm-card"><span>COMBO</span><strong>${t.combo}x (${t.styleMultiplier.toFixed(1)}x)</strong></div>
          <div class="lm-card"><span>OVERDRIVE</span><strong class="${t.overdriveCharge >= 100 ? 'gold' : ''}">${t.overdriveCharge}%</strong></div>
        </div>

        <div class="wave-box">
          <div class="wave-title">COMBAT INTENSITY TELEMETRY</div>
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
              ? '⚔ OMEGA WARDEN EXECUTED!'
              : `RUN COMPLETE · RANK #${summary.leaderboardRank}`
        }</div>
        <div class="rec-name">${this.escapeHtml(summary.playerName)}</div>
        <div class="rec-score">${summary.score.toLocaleString()} PTS</div>
        <div class="rec-meta">${summary.metrics.peakStyle} STYLE · ${summary.metrics.parries} PARRIES · ${summary.metrics.kills} KILLS · ${summary.metrics.archetype}</div>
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
