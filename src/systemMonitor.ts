/**
 * DesktopPet system monitor (CPU + memory + network speed).
 *
 * Receives samples from the Rust `kuro-system-metrics` event and renders a
 * tiny always-on capsule near the pet: percent row + net row (↓/↑ speed) +
 * bars, plus a dangling "pendant" tag showing session cumulative traffic.
 * When a metric crosses a threshold it asks the companion bubble system for
 * one short line, with a cooldown so it never spams. Also exposes the latest
 * sample to the 3D/2D engines so the pet can react physically (see
 * `applySystemVibe`); `vibe.net` drives tail/ear activity when traffic is hot.
 */

export interface SystemMetrics {
  cpu: number;
  memUsed: number;
  memTotal: number;
  memPct: number;
  petRss: number;
  netDownBps: number;
  netUpBps: number;
  netSessDown: number;
  netSessUp: number;
}

export type SystemVibe = {
  /** 0..1 smoothed CPU pressure. */
  cpu: number;
  /** 0..1 smoothed memory pressure. */
  mem: number;
  /** 0..1 smoothed network activity (piecewise log scale). */
  net: number;
};

export interface SystemMonitorHooks {
  onMetrics?: (metrics: SystemMetrics, vibe: SystemVibe) => void;
  onWarn?: (text: string) => void;
}

/** TrafficMonitor-style "显示设置": which resources are visible in the capsule. */
export type SystemResources = {
  cpu: boolean;
  mem: boolean;
  net: boolean;
  sessionTotal: boolean;
};

export const DEFAULT_SYSTEM_RESOURCES: SystemResources = {
  cpu: true,
  mem: true,
  net: true,
  sessionTotal: true,
};

const WARN_CPU = 90;
const WARN_MEM = 92;
const WARN_COOLDOWN_MS = 60_000;

/** Piecewise bps → 0..1 activity. 8KB/s barely counts, 16MB/s+ is max hype. */
function netActivityFromBps(bps: number): number {
  if (!Number.isFinite(bps) || bps <= 0) return 0;
  if (bps < 8_000) return 0.05;
  if (bps < 64_000) return 0.25;
  if (bps < 512_000) return 0.45;
  if (bps < 2_000_000) return 0.65;
  if (bps < 16_000_000) return 0.85;
  return 1;
}

/** Compact speed label: 0 / 35K / 1.2M / 3.4G (bytes per second). */
function formatSpeed(bps: number): string {
  if (!Number.isFinite(bps) || bps <= 0) return '0';
  const kb = bps / 1024;
  if (kb < 1) return `${Math.round(bps)}B`;
  const mb = kb / 1024;
  if (mb < 1) return kb >= 100 ? `${Math.round(kb)}K` : `${kb.toFixed(1)}K`;
  const gb = mb / 1024;
  if (gb < 1) return mb >= 100 ? `${Math.round(mb)}M` : `${mb.toFixed(1)}M`;
  return `${gb.toFixed(2)}G`;
}

/** Session total label: 0 KB / 12.3 MB / 1.42 GB. */
function formatTotal(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export interface SystemMonitorDom {
  root: HTMLElement | null;
  cpuNum?: HTMLElement | null;
  memNum?: HTMLElement | null;
  cpuBar?: HTMLElement | null;
  memBar?: HTMLElement | null;
  netDown?: HTMLElement | null;
  netUp?: HTMLElement | null;
  pendant?: HTMLElement | null;
  pendantDown?: HTMLElement | null;
  pendantUp?: HTMLElement | null;
}

export class SystemMonitor {
  private dom: SystemMonitorDom;
  private hooks: SystemMonitorHooks;
  private enabled = true;
  private chartVisible = true;
  private resources: SystemResources = { ...DEFAULT_SYSTEM_RESOURCES };
  private latest: SystemMetrics = {
    cpu: 0, memUsed: 0, memTotal: 0, memPct: 0, petRss: 0,
    netDownBps: 0, netUpBps: 0, netSessDown: 0, netSessUp: 0,
  };
  private vibe: SystemVibe = { cpu: 0, mem: 0, net: 0 };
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
        netDown: root?.querySelector<HTMLElement>('[data-sys-net-down]'),
        netUp: root?.querySelector<HTMLElement>('[data-sys-net-up]'),
        pendant: root?.querySelector<HTMLElement>('[data-sys-pendant]'),
        pendantDown: root?.querySelector<HTMLElement>('[data-sys-pendant-down]'),
        pendantUp: root?.querySelector<HTMLElement>('[data-sys-pendant-up]'),
      };
    }
    this.hooks = hooks;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.dom.root?.classList.toggle('hidden', !enabled);
    document.body.classList.toggle('has-sysmon', enabled);
    if (!enabled) this.dom.root?.classList.remove('is-hot');
    this.applyVisibility();
  }

  /** Head-bar 📊 switch: hide only the CPU/memory bars, keep numeric rows. */
  setChartVisible(visible: boolean): void {
    this.chartVisible = Boolean(visible);
    this.applyVisibility();
  }

  getChartVisible(): boolean {
    return this.chartVisible;
  }

  /** TrafficMonitor-style per-resource switches. Display-only: the pet still
   * reacts to hidden metrics so turning a row off never changes behavior. */
  setResources(resources: Partial<SystemResources>): void {
    this.resources = { ...this.resources, ...resources };
    this.applyVisibility();
  }

  getResources(): SystemResources {
    return { ...this.resources };
  }

  private applyVisibility(): void {
    const el = this.dom.root;
    if (!el) return;
    const r = this.resources;
    el.classList.toggle('hide-chart', !this.chartVisible);
    el.classList.toggle('hide-cpu', r.cpu === false);
    el.classList.toggle('hide-mem', r.mem === false);
    el.classList.toggle('hide-net', r.net === false);
    el.classList.toggle('hide-total', r.sessionTotal === false);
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
      netDownBps: Math.max(0, Number(raw.netDownBps) || 0),
      netUpBps: Math.max(0, Number(raw.netUpBps) || 0),
      netSessDown: Math.max(0, Number(raw.netSessDown) || 0),
      netSessUp: Math.max(0, Number(raw.netSessUp) || 0),
    };
    this.latest = m;

    // Smooth towards the new sample: big enough to follow load, small enough
    // to avoid the pet twitching when the OS sample spikes.
    this.vibe.cpu += (m.cpu / 100 - this.vibe.cpu) * 0.35;
    this.vibe.mem += (m.memPct / 100 - this.vibe.mem) * 0.35;
    this.vibe.net += (netActivityFromBps(Math.max(m.netDownBps, m.netUpBps)) - this.vibe.net) * 0.4;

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
    if (this.dom.netDown) this.dom.netDown.textContent = `↓${formatSpeed(m.netDownBps)}`;
    if (this.dom.netUp) this.dom.netUp.textContent = `↑${formatSpeed(m.netUpBps)}`;
    if (this.dom.pendantDown) this.dom.pendantDown.textContent = `↓ ${formatTotal(m.netSessDown)}`;
    if (this.dom.pendantUp) this.dom.pendantUp.textContent = `↑ ${formatTotal(m.netSessUp)}`;
    // Pulse speed follows activity: busy network → faster breathing glow.
    if (this.dom.pendant) {
      const dur = (4.6 - this.vibe.net * 3.9).toFixed(2);
      this.dom.pendant.style.setProperty('--net-pulse-dur', `${dur}s`);
      this.dom.pendant.style.setProperty('--net-glow', this.vibe.net.toFixed(2));
    }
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
