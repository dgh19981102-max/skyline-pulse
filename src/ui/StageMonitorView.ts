import { BoothSync } from '../booth/BoothSync';
import { LeaderboardStore } from '../booth/LeaderboardStore';
import type { GameMode, LiveTelemetryPayload, MatchSummary } from '../types';

/**
 * Dedicated 2nd-Monitor Booth TV Display (#stage):
 * High-contrast, large-typography live leaderboard + real-time match telemetry
 * synchronized offline via BroadcastChannel + localStorage with zero Wi-Fi.
 */
export class StageMonitorView {
  private root: HTMLElement;
  private store: LeaderboardStore;
  private sync: BoothSync;

  private activeMode: GameMode = 'blitz60';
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
              <h1>SKYLINE <span>PULSE</span> // LIVE BOOTH STAGE</h1>
              <p>CLOUD9 × JETBRAINS EVENT ARENA · ZERO-WI-FI LOCAL DISPLAY</p>
            </div>
          </div>
          <div class="stage-kpis" id="stage-kpis"></div>
          <div class="stage-right-ctrl">
            <span class="sync-badge" id="stage-sync-badge">
              <span class="sync-led"></span>
              <span id="stage-sync-text">LISTENING LOCAL BUS</span>
            </span>
            <button class="btn btn-ghost" id="btn-stage-mode">MODE: 60S BLITZ</button>
          </div>
        </header>

        <main class="stage-grid">
          <section class="stage-board card-glass">
            <div class="stage-section-head">
              <h2 id="stage-lb-title">🏆 LIVE BOOTH LEADERBOARD · 60S BLITZ</h2>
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
      this.activeMode = this.activeMode === 'blitz60' ? 'sprint30' : 'blitz60';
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

    // Announce Stage Monitor presence immediately & periodically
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

    const label = this.activeMode === 'blitz60' ? '60S BLITZ' : '30S SPRINT';
    titleEl.textContent = `🏆 LIVE BOOTH LEADERBOARD · ${label}`;
    modeBtn.textContent = `MODE: ${label}`;

    const hl = this.store.getBoothHighlights();
    kpiEl.innerHTML = `
      <div class="kpi-chip"><span>MATCHES TODAY</span><strong>${hl.totalMatchesToday}</strong></div>
      <div class="kpi-chip"><span>FASTEST AVG</span><strong>${hl.fastestReactionMs ? `${hl.fastestReactionMs}ms` : '—'}</strong></div>
      <div class="kpi-chip"><span>MAX STREAK</span><strong>${hl.maxStreak ? `${hl.maxStreak}x` : '—'}</strong></div>
    `;

    const entries = this.store.getEntriesByMode(this.activeMode).slice(0, 10);
    if (entries.length === 0) {
      tableEl.innerHTML = `<div class="empty-lb lg">Waiting for first challenger on the booth station...</div>`;
      return;
    }

    tableEl.innerHTML = entries
      .map(
        (e, i) => `
        <div class="stage-row ${i === 0 ? 'rank-1' : i === 1 ? 'rank-2' : i === 2 ? 'rank-3' : ''} ${this.celebration?.id === e.id ? 'just-scored' : ''}">
          <div class="st-rank">${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`}</div>
          <div class="st-player">
            <strong>${this.escapeHtml(e.playerName)}</strong>
            <small>${e.rank} · ${e.archetype}</small>
          </div>
          <div class="st-metric"><span>REACT</span><strong>${e.avgReactionMs > 0 ? `${e.avgReactionMs}ms` : '—'}</strong></div>
          <div class="st-metric"><span>ACC</span><strong>${e.accuracyPct}%</strong></div>
          <div class="st-metric"><span>STREAK</span><strong>${e.maxStreak}x</strong></div>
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
          <div class="kicker">BOOTH STATION READY</div>
          <h2>STEP UP TO PLAY!</h2>
          <p>60 seconds. Mouse-only reflexes. Beat <strong>${topScore.toLocaleString()}</strong> to claim the #1 Booth Crown.</p>
          <div class="standby-pills">
            <div>⚡ 3-Phase Escalation</div>
            <div>🎯 Pro Reaction Radar</div>
            <div>🏆 Instant PNG Scout Card</div>
          </div>
        </div>
      `;
      return;
    }

    const gap = Math.max(0, topScore - t.score);
    const pctToTop = topScore > 0 ? Math.min(100, Math.round((t.score / topScore) * 100)) : 100;
    const remSec = (t.timeRemainingMs / 1000).toFixed(1);

    const bars = (t.recentHits.length ? t.recentHits : [340, 290, 260, 240, 275])
      .map((ms) => {
        const h = Math.max(18, Math.min(100, Math.round(115 - (ms - 160) * 0.22)));
        const fast = ms <= 280;
        return `<div class="wave-bar ${fast ? 'fast' : ''}" style="height:${h}%" title="${ms}ms"></div>`;
      })
      .join('');

    el.innerHTML = `
      <div class="live-feed">
        <div class="live-head">
          <span class="live-dot"></span>
          <span>${t.isAttractMode ? 'AI SHOWCASE DEMO' : 'LIVE ON BOOTH STATION'}</span>
          <span class="phase-tag phase-${t.phase.toLowerCase()}">${t.phase}</span>
        </div>

        <div class="live-player-name">${this.escapeHtml(t.playerName)}</div>

        <div class="live-score-row">
          <div class="live-score">${t.score.toLocaleString()}</div>
          <div class="live-timer ${t.timeRemainingMs <= 10000 ? 'danger' : ''}">${remSec}s</div>
        </div>

        <div class="record-chase">
          <div class="chase-labels">
            <span>${gap === 0 && t.score > 0 ? '🔥 BEATING #1 RECORD!' : `${gap.toLocaleString()} PTS TO #1`}</span>
            <span>${pctToTop}%</span>
          </div>
          <div class="chase-bar"><div class="chase-fill" style="width:${pctToTop}%"></div></div>
        </div>

        <div class="live-mini-stats">
          <div class="lm-card"><span>STREAK</span><strong class="gold">${t.streak}x</strong></div>
          <div class="lm-card"><span>MULTIPLIER</span><strong class="accent">${t.multiplier}x</strong></div>
          <div class="lm-card"><span>AVG REACT</span><strong>${t.avgReactionMs > 0 ? `${t.avgReactionMs}ms` : '—'}</strong></div>
          <div class="lm-card"><span>ACCURACY</span><strong>${t.accuracyPct}%</strong></div>
        </div>

        <div class="wave-box">
          <div class="wave-title">REACTION PULSE TELEMETRY (RECENT HITS)</div>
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
      <div class="rec-inner ${summary.isNewRecord ? 'new-rec' : ''}">
        <div class="rec-tag">${summary.isNewRecord ? '🏆 NEW BOOTH #1 RECORD!' : `MATCH FINISHED · RANK #${summary.leaderboardRank}`}</div>
        <div class="rec-name">${this.escapeHtml(summary.playerName)}</div>
        <div class="rec-score">${summary.score.toLocaleString()} PTS</div>
        <div class="rec-meta">${summary.metrics.rank} · ${summary.metrics.archetype} · ${summary.metrics.avgReactionMs}ms AVG · ${summary.metrics.accuracyPct}% ACC</div>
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
