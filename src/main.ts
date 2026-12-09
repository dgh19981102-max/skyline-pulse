import './styles.css';
import { BoothSync } from './booth/BoothSync';
import { LeaderboardStore } from './booth/LeaderboardStore';

async function boot(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;

  const store = new LeaderboardStore();
  const sync = new BoothSync();

  const isStage = window.location.hash.toLowerCase().includes('stage');
  if (isStage) {
    document.title = 'SKYLINE OPS // 3D FPS STAGE TV';
    const { StageMonitorView } = await import('./ui/StageMonitorView');
    new StageMonitorView(root, store, sync);
  } else {
    const { PlayStationView } = await import('./ui/PlayStationView');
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

void boot();
