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

export interface SystemMonitorDom {
  root: HTMLElement | null;
  cpuNum?: HTMLElement | null;
  memNum?: HTMLElement | null;
  cpuBar?: HTMLElement | null;
  memBar?: HTMLElement | null;
}

export class SystemMonitor {
  private dom: SystemMonitorDom;
  private hooks: SystemMonitorHooks;
  private enabled = true;
  private chartVisible = true;
  private latest: SystemMetrics = { cpu: 0, memUsed: 0, memTotal: 0, memPct: 0, petRss: 0 };
  private vibe: SystemVibe = { cpu: 0, mem: 0 };
  private lastWarnAt = 0;

  constructor(dom: SystemMonitorDom | HTMLElement | null, hooks: SystemMonitorHooks = {}) {
    if (dom && 'root' in dom) {
      this.dom = dom as SystemMonitorDom;
    } else {
      const root = (dom ?? null) as HTMLElement | null;
      this.dom = {
        root,
        cpuNum: root?.querySelector<HTMLElement>('[data-sys-cpu-num]'),
        memNum: root?.querySelector<HTMLElement>('[data-sys-mem-num]'),
        cpuBar: root?.querySelector<HTMLElement>('[data-sys-bar-cpu]'),
        memBar: root?.querySelector<HTMLElement>('[data-sys-bar-mem]'),
      };
    }
    this.hooks = hooks;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.dom.root?.classList.toggle('hidden', !enabled);
    document.body.classList.toggle('has-sysmon', enabled);
    if (!enabled) this.dom.root?.classList.remove('is-hot');
    this.applyChartVisibility();
  }

  /** Head-bar switch: hide only the two bars, keep the CPU/memory numbers. */
  setChartVisible(visible: boolean): void {
    this.chartVisible = Boolean(visible);
    this.applyChartVisibility();
  }

  getChartVisible(): boolean {
    return this.chartVisible;
  }

  private applyChartVisibility(): void {
    this.dom.root?.classList.toggle('hide-chart', !this.chartVisible);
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
    const el = this.dom.root;
    if (!el) return;
    const cpu = Math.round(m.cpu);
    const mem = Math.round(m.memPct);
    if (this.dom.cpuNum) this.dom.cpuNum.textContent = `${cpu}%`;
    if (this.dom.memNum) this.dom.memNum.textContent = `${mem}%`;
    if (this.dom.cpuBar) this.dom.cpuBar.style.height = `${m.cpu}%`;
    if (this.dom.memBar) this.dom.memBar.style.height = `${m.memPct}%`;
    el.classList.toggle('is-hot', m.cpu >= WARN_CPU || m.memPct >= WARN_MEM);
    el.classList.remove('hidden');
  }

  private maybeWarn(m: SystemMetrics): void {
    const now = Date.now();
    if (now - this.lastWarnAt < WARN_COOLDOWN_MS) return;
    let text = '';
    if (m.cpu >= WARN_CPU) {
      text = m.cpu >= 97 ? 'CPU 爆啦，跑不动！' : 'CPU 好烫，喘不过气～';
    } else if (m.memPct >= WARN_MEM) {
      text = '内存吃撑了！';
    }
    if (!text) return;
    this.lastWarnAt = now;
    this.hooks.onWarn?.(text);
  }
}
