"use strict";
(() => {
  // src/systemMonitor.ts
  var DEFAULT_SYSTEM_RESOURCES = {
    cpu: true,
    mem: true,
    net: true,
    sessionTotal: true
  };
  var WARN_CPU = 90;
  var WARN_MEM = 92;
  var WARN_COOLDOWN_MS = 6e4;
  function netActivityFromBps(bps) {
    if (!Number.isFinite(bps) || bps <= 0) return 0;
    if (bps < 8e3) return 0.05;
    if (bps < 64e3) return 0.25;
    if (bps < 512e3) return 0.45;
    if (bps < 2e6) return 0.65;
    if (bps < 16e6) return 0.85;
    return 1;
  }
  function formatSpeed(bps) {
    if (!Number.isFinite(bps) || bps <= 0) return "0";
    const kb = bps / 1024;
    if (kb < 1) return `${Math.round(bps)}B/s`;
    const mb = kb / 1024;
    if (mb < 1) return kb >= 100 ? `${Math.round(kb)}K/s` : `${kb.toFixed(1)}K/s`;
    const gb = mb / 1024;
    if (gb < 1) return mb >= 100 ? `${Math.round(mb)}M/s` : `${mb.toFixed(1)}M/s`;
    return `${gb.toFixed(2)}G/s`;
  }
  function formatTotal(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
    const kb = bytes / 1024;
    if (kb < 1024) return `${Math.round(kb)} KB`;
    const mb = kb / 1024;
    if (mb < 1024) return `${mb.toFixed(1)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  var SystemMonitor = class {
    dom;
    hooks;
    enabled = true;
    resources = { ...DEFAULT_SYSTEM_RESOURCES };
    latest = {
      cpu: 0,
      memUsed: 0,
      memTotal: 0,
      memPct: 0,
      petRss: 0,
      netDownBps: 0,
      netUpBps: 0,
      netSessDown: 0,
      netSessUp: 0
    };
    vibe = { cpu: 0, mem: 0, net: 0 };
    lastWarnAt = 0;
    constructor(dom, hooks = {}) {
      if (dom && "root" in dom) {
        this.dom = dom;
      } else {
        const root2 = dom ?? null;
        this.dom = {
          root: root2,
          cpuNum: root2?.querySelector("[data-sys-cpu-num]"),
          memNum: root2?.querySelector("[data-sys-mem-num]"),
          netDown: root2?.querySelector("[data-sys-net-down]"),
          netUp: root2?.querySelector("[data-sys-net-up]"),
          pendant: root2?.querySelector("[data-sys-pendant]"),
          pendantDown: root2?.querySelector("[data-sys-pendant-down]"),
          pendantUp: root2?.querySelector("[data-sys-pendant-up]")
        };
      }
      this.hooks = hooks;
    }
    setEnabled(enabled) {
      this.enabled = enabled;
      this.dom.root?.classList.toggle("hidden", !enabled);
      document.body.classList.toggle("has-sysmon", enabled);
      if (!enabled) this.dom.root?.classList.remove("is-hot");
      this.applyVisibility();
    }
    /** TrafficMonitor-style per-resource switches. Display-only: the pet still
     * reacts to hidden metrics so turning a row off never changes behavior. */
    setResources(resources) {
      this.resources = { ...this.resources, ...resources };
      this.applyVisibility();
    }
    getResources() {
      return { ...this.resources };
    }
    applyVisibility() {
      const el = this.dom.root;
      if (!el) return;
      const r = this.resources;
      el.classList.toggle("hide-cpu", r.cpu === false);
      el.classList.toggle("hide-mem", r.mem === false);
      el.classList.toggle("hide-net", r.net === false);
      el.classList.toggle("hide-total", r.sessionTotal === false);
    }
    getLatest() {
      return this.latest;
    }
    getVibe() {
      return this.vibe;
    }
    handleSample(raw) {
      if (!raw || !this.enabled) return;
      const m2 = {
        cpu: Math.max(0, Math.min(100, Number(raw.cpu) || 0)),
        memUsed: Number(raw.memUsed) || 0,
        memTotal: Number(raw.memTotal) || 0,
        memPct: Math.max(0, Math.min(100, Number(raw.memPct) || 0)),
        petRss: Number(raw.petRss) || 0,
        netDownBps: Math.max(0, Number(raw.netDownBps) || 0),
        netUpBps: Math.max(0, Number(raw.netUpBps) || 0),
        netSessDown: Math.max(0, Number(raw.netSessDown) || 0),
        netSessUp: Math.max(0, Number(raw.netSessUp) || 0)
      };
      this.latest = m2;
      this.vibe.cpu += (m2.cpu / 100 - this.vibe.cpu) * 0.35;
      this.vibe.mem += (m2.memPct / 100 - this.vibe.mem) * 0.35;
      this.vibe.net += (netActivityFromBps(Math.max(m2.netDownBps, m2.netUpBps)) - this.vibe.net) * 0.4;
      this.render(m2);
      this.hooks.onMetrics?.(m2, this.vibe);
      this.maybeWarn(m2);
    }
    render(m2) {
      const el = this.dom.root;
      if (!el) return;
      const cpu = Math.round(m2.cpu);
      const mem = Math.round(m2.memPct);
      if (this.dom.cpuNum) this.dom.cpuNum.textContent = `${cpu}%`;
      if (this.dom.memNum) this.dom.memNum.textContent = `${mem}%`;
      if (this.dom.netDown) this.dom.netDown.textContent = `\u2193${formatSpeed(m2.netDownBps)}`;
      if (this.dom.netUp) this.dom.netUp.textContent = `\u2191${formatSpeed(m2.netUpBps)}`;
      if (this.dom.pendantDown) this.dom.pendantDown.textContent = `\u2193 ${formatTotal(m2.netSessDown)}`;
      if (this.dom.pendantUp) this.dom.pendantUp.textContent = `\u2191 ${formatTotal(m2.netSessUp)}`;
      if (this.dom.pendant) {
        const dur = (4.6 - this.vibe.net * 3.9).toFixed(2);
        this.dom.pendant.style.setProperty("--net-pulse-dur", `${dur}s`);
        this.dom.pendant.style.setProperty("--net-glow", this.vibe.net.toFixed(2));
      }
      el.classList.toggle("is-hot", m2.cpu >= WARN_CPU || m2.memPct >= WARN_MEM);
      el.classList.remove("hidden");
    }
    maybeWarn(m2) {
      const now = Date.now();
      if (now - this.lastWarnAt < WARN_COOLDOWN_MS) return;
      let text = "";
      if (m2.cpu >= WARN_CPU) {
        text = m2.cpu >= 97 ? "CPU \u7206\u5566\uFF0C\u8DD1\u4E0D\u52A8\uFF01" : "CPU \u597D\u70EB\uFF0C\u5598\u4E0D\u8FC7\u6C14\uFF5E";
      } else if (m2.memPct >= WARN_MEM) {
        text = "\u5185\u5B58\u5403\u6491\u4E86\uFF01";
      }
      if (!text) return;
      this.lastWarnAt = now;
      this.hooks.onWarn?.(text);
    }
  };

  // tools/_probe_system.ts
  var root = document.createElement("div");
  root.id = "sys-capsule";
  root.innerHTML = `
  <div class="sys-line sys-line-metrics">
    <span class="sys-metric" data-sys-cpu-item><span class="sys-key">CPU</span><b class="sys-cpu-num" data-sys-cpu-num>0%</b></span>
    <span class="sys-metric" data-sys-mem-item><span class="sys-key">\u5185\u5B58</span><b class="sys-mem-num" data-sys-mem-num>0%</b></span>
  </div>
  <div class="sys-line sys-line-net" data-sys-net-row>
    <span class="sys-net-down" data-sys-net-down>\u2193 0</span>
    <span class="sys-net-up" data-sys-net-up>\u2191 0</span>
  </div>
  <div class="sys-pendant" data-sys-pendant>
    <span class="sys-pendant-down" data-sys-pendant-down>\u2193 0 KB</span>
    <span class="sys-pendant-up" data-sys-pendant-up>\u2191 0 KB</span>
  </div>
`;
  document.body.appendChild(root);
  var warns = [];
  var m = new SystemMonitor(root, { onWarn: (t) => warns.push(t) });
  m.setEnabled(true);
  var read = () => ({
    rootHidden: root.classList.contains("hidden"),
    bodyHasSysmon: document.body.classList.contains("has-sysmon"),
    cpuNum: root.querySelector("[data-sys-cpu-num]")?.textContent,
    memNum: root.querySelector("[data-sys-mem-num]")?.textContent,
    netDown: root.querySelector("[data-sys-net-down]")?.textContent,
    hot: root.classList.contains("is-hot"),
    hideCpu: root.classList.contains("hide-cpu"),
    warns: warns.slice()
  });
  m.handleSample({ cpu: 42, memUsed: 6e9, memTotal: 16e9, memPct: 38, petRss: 5e7 });
  var normal = read();
  m.setResources({ cpu: false });
  var cpuHidden = read();
  m.setResources({ cpu: true });
  m.handleSample({ cpu: 96, memUsed: 15e9, memTotal: 16e9, memPct: 94, petRss: 5e7 });
  var hot = read();
  m.handleSample({ cpu: 95, memUsed: 15e9, memTotal: 16e9, memPct: 94, petRss: 5e7 });
  var cooldown = { warns: warns.slice() };
  m.setEnabled(false);
  var disabled = read();
  console.log("PROBE:" + JSON.stringify({ normal, cpuHidden, hot, cooldown, disabled }));
})();
