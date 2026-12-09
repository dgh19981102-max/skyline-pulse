import './styles.css';
import { BoothSync } from './booth/BoothSync';
import { LeaderboardStore } from './booth/LeaderboardStore';
import { PlayStationView } from './ui/PlayStationView';
import { StageMonitorView } from './ui/StageMonitorView';

function boot(): void {
  const root = document.getElementById('app');
  if (!root) return;

  const store = new LeaderboardStore();
  const sync = new BoothSync();

  const isStage = window.location.hash.toLowerCase().includes('stage');
  if (isStage) {
    document.title = 'SKYLINE OPS // 3D FPS STAGE TV';
    new StageMonitorView(root, store, sync);
  } else {
    new PlayStationView(root, store, sync);
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Ignore if blocked
      });
    });
  }
}

boot();
