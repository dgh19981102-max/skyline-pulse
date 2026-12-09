import type { BoothMessage } from '../types';

const CHANNEL_NAME = 'skyline-pulse-booth-v1';
const FALLBACK_STORAGE_KEY = 'skyline_pulse_sync_bus_v1';

export type BoothMessageListener = (msg: BoothMessage) => void;

/**
 * Dual-redundancy zero-Wi-Fi booth synchronization layer:
 * Uses native BroadcastChannel API for <5ms multi-window sync across
 * dual monitors, with localStorage `storage` event fallback.
 */
export class BoothSync {
  private channel: BroadcastChannel | null = null;
  private listeners = new Set<BoothMessageListener>();
  private lastEnvelopeId = '';

  constructor() {
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        this.channel.onmessage = (ev: MessageEvent) => {
          const data = ev.data as { id?: string; msg?: BoothMessage } | null;
          if (data?.msg && data.id !== this.lastEnvelopeId) {
            this.lastEnvelopeId = data.id ?? '';
            this.dispatch(data.msg);
          }
        };
      } catch {
        this.channel = null;
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', this.onStorageEvent);
    }
  }

  private onStorageEvent = (ev: StorageEvent): void => {
    if (ev.key !== FALLBACK_STORAGE_KEY || !ev.newValue) return;
    try {
      const parsed = JSON.parse(ev.newValue) as { id?: string; msg?: BoothMessage };
      if (parsed?.msg && parsed.id !== this.lastEnvelopeId) {
        this.lastEnvelopeId = parsed.id ?? '';
        this.dispatch(parsed.msg);
      }
    } catch {
      // Ignore malformed storage frames
    }
  };

  private dispatch(msg: BoothMessage): void {
    for (const fn of this.listeners) {
      fn(msg);
    }
  }

  subscribe(listener: BoothMessageListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  send(msg: BoothMessage): void {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this.lastEnvelopeId = id;
    const envelope = { id, msg };

    if (this.channel) {
      try {
        this.channel.postMessage(envelope);
      } catch {
        // Fallback below handles delivery
      }
    }

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(envelope));
      } catch {
        // Quota full or restricted mode
      }
    }
  }

  destroy(): void {
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', this.onStorageEvent);
    }
    this.listeners.clear();
  }
}
