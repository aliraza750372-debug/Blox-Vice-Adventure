import type { C2SMsg, S2CMsg } from './protocol';

export class CityNet {
  private ws: WebSocket | null = null;
  private listeners = new Set<(m: S2CMsg) => void>();
  private statusListeners = new Set<(c: boolean) => void>();
  private retryTimer = 0;
  private destroyed = false;
  public clientId: string | null = null;
  public connected = false;

  public connect(): void {
    if (this.destroyed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    this.ws = ws;

    ws.onopen = () => {
      this.connected = true;
      this.statusListeners.forEach((fn) => fn(true));
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as S2CMsg;
        if (msg.type === 'connected') this.clientId = msg.clientId;
        this.listeners.forEach((fn) => fn(msg));
      } catch {
        // ignore invalid packets
      }
    };

    ws.onclose = () => {
      this.connected = false;
      this.ws = null;
      this.statusListeners.forEach((fn) => fn(false));
      if (!this.destroyed) {
        window.clearTimeout(this.retryTimer);
        this.retryTimer = window.setTimeout(() => this.connect(), 1600);
      }
    };
  }

  public send(msg: C2SMsg): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  public onMessage(fn: (m: S2CMsg) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  public onStatus(fn: (c: boolean) => void): () => void {
    this.statusListeners.add(fn);
    fn(this.connected);
    return () => this.statusListeners.delete(fn);
  }

  public destroy(): void {
    this.destroyed = true;
    window.clearTimeout(this.retryTimer);
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.listeners.clear();
    this.statusListeners.clear();
  }
}
