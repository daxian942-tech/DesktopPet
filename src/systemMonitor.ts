/**
 * DesktopPet system monitor (CPU + memory).
 *
 * Receives samples from the Rust `kuro-system-metrics` event and renders a
 * tiny always-on capsule near the pet. When a metric crosses a threshold it
 * asks the companion bubble system for one short line, with a cooldown so it
 * never spams. Also exposes the latest sample to the 3D/2D engines so the pet
 * can react physically (see `applySystemVibe`).
 */

export interface SystemMetrics {
  cpu: number;
  memUsed: number;
  memTotal: number;
  memPct: number;
  petRss: number;
}

export type SystemVibe = {
  /** 0..1 smoothed CPU pressure. */
  cpu: number;
  /** 0..1 smoothed memory pressure. */
  mem: number;
};

export interface SystemMonitorHooks {
  onMetrics?: (metrics: SystemMetrics, vibe: SystemVibe) => void;
  onWarn?: (text: string) => void;
}

const WARN_CPU = 90;
const WARN_MEM = 92;
const WARN_COOLDOWN_MS = 60_000;

export class SystemMonitor {
  private capsule: HTMLElement | null = null;
  private hooks: SystemMonitorHooks;
  private enabled = true;
  private latest: SystemMetrics = { cpu: 0, memUsed: 0, memTotal: 0, memPct: 0, petRss: 0 };
  private vibe: SystemVibe = { cpu: 0, mem: 0 };
  private lastWarnAt = 0;

  constructor(capsule: HTMLElement | null, hooks: SystemMonitorHooks = {}) {
    this.capsule = capsule;
    this.hooks = hooks;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.capsule?.classList.toggle('hidden', !enabled);
    if (!enabled) this.capsule?.classList.remove('is-hot');
  }

  getLatest(): SystemMetrics {
    return this.latest;
  }

  getVibe(): SystemVibe {
    return this.vibe;
  }

  handleSample(raw: SystemMetrics | null | undefined): void {
    if (!raw || !this.enabled) return;
    const m: SystemMetrics = {
      cpu: Math.max(0, Math.min(100, Number(raw.cpu) || 0)),
      memUsed: Number(raw.memUsed) || 0,
      memTotal: Number(raw.memTotal) || 0,
      memPct: Math.max(0, Math.min(100, Number(raw.memPct) || 0)),
      petRss: Number(raw.petRss) || 0,
    };
    this.latest = m;

    // Smooth towards the new sample: big enough to follow load, small enough
    // to avoid the pet twitching when the OS sample spikes.
    this.vibe.cpu += (m.cpu / 100 - this.vibe.cpu) * 0.35;
    this.vibe.mem += (m.memPct / 100 - this.vibe.mem) * 0.35;

    this.render(m);
    this.hooks.onMetrics?.(m, this.vibe);
    this.maybeWarn(m);
  }

  private render(m: SystemMetrics): void {
    const el = this.capsule;
    if (!el) return;
    el.textContent = `CPU ${Math.round(m.cpu)}% · 内存 ${Math.round(m.memPct)}%`;
    el.classList.toggle('is-hot', m.cpu >= WARN_CPU || m.memPct >= WARN_MEM);
    el.classList.remove('hidden');
  }

  private maybeWarn(m: SystemMetrics): void {
    const now = Date.now();
    if (now - this.lastWarnAt < WARN_COOLDOWN_MS) return;
    let text = '';
    if (m.cpu >= WARN_CPU) {
      text = m.cpu >= 97 ? 'CPU 快炸了，我快跑不动啦！' : 'CPU 好烫，我喘不上气…';
    } else if (m.memPct >= WARN_MEM) {
      text = '内存吃撑了，肚子好胀！';
    }
    if (!text) return;
    this.lastWarnAt = now;
    this.hooks.onWarn?.(text);
  }
}
