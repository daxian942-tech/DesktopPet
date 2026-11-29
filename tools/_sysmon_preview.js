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
    if (kb < 1) return `${Math.round(bps)}B`;
    const mb = kb / 1024;
    if (mb < 1) return kb >= 100 ? `${Math.round(kb)}K` : `${kb.toFixed(1)}K`;
    const gb = mb / 1024;
    if (gb < 1) return mb >= 100 ? `${Math.round(mb)}M` : `${mb.toFixed(1)}M`;
    return `${gb.toFixed(2)}G`;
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
    chartVisible = true;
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
          cpuBar: root2?.querySelector("[data-sys-bar-cpu]"),
          memBar: root2?.querySelector("[data-sys-bar-mem]"),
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
    /** Head-bar 📊 switch: hide only the CPU/memory bars, keep numeric rows. */
    setChartVisible(visible) {
      this.chartVisible = Boolean(visible);
      this.applyVisibility();
    }
    getChartVisible() {
      return this.chartVisible;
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
      el.classList.toggle("hide-chart", !this.chartVisible);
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
      const m = {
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
      this.latest = m;
      this.vibe.cpu += (m.cpu / 100 - this.vibe.cpu) * 0.35;
      this.vibe.mem += (m.memPct / 100 - this.vibe.mem) * 0.35;
      this.vibe.net += (netActivityFromBps(Math.max(m.netDownBps, m.netUpBps)) - this.vibe.net) * 0.4;
      this.render(m);
      this.hooks.onMetrics?.(m, this.vibe);
      this.maybeWarn(m);
    }
    render(m) {
      const el = this.dom.root;
      if (!el) return;
      const cpu = Math.round(m.cpu);
      const mem = Math.round(m.memPct);
      if (this.dom.cpuNum) this.dom.cpuNum.textContent = `${cpu}%`;
      if (this.dom.memNum) this.dom.memNum.textContent = `${mem}%`;
      if (this.dom.cpuBar) this.dom.cpuBar.style.height = `${m.cpu}%`;
      if (this.dom.memBar) this.dom.memBar.style.height = `${m.memPct}%`;
      if (this.dom.netDown) this.dom.netDown.textContent = `\u2193${formatSpeed(m.netDownBps)}`;
      if (this.dom.netUp) this.dom.netUp.textContent = `\u2191${formatSpeed(m.netUpBps)}`;
      if (this.dom.pendantDown) this.dom.pendantDown.textContent = `\u2193 ${formatTotal(m.netSessDown)}`;
      if (this.dom.pendantUp) this.dom.pendantUp.textContent = `\u2191 ${formatTotal(m.netSessUp)}`;
      if (this.dom.pendant) {
        const dur = (4.6 - this.vibe.net * 3.9).toFixed(2);
        this.dom.pendant.style.setProperty("--net-pulse-dur", `${dur}s`);
        this.dom.pendant.style.setProperty("--net-glow", this.vibe.net.toFixed(2));
      }
      el.classList.toggle("is-hot", m.cpu >= WARN_CPU || m.memPct >= WARN_MEM);
      el.classList.remove("hidden");
    }
    maybeWarn(m) {
      const now = Date.now();
      if (now - this.lastWarnAt < WARN_COOLDOWN_MS) return;
      let text = "";
      if (m.cpu >= WARN_CPU) {
        text = m.cpu >= 97 ? "CPU \u7206\u5566\uFF0C\u8DD1\u4E0D\u52A8\uFF01" : "CPU \u597D\u70EB\uFF0C\u5598\u4E0D\u8FC7\u6C14\uFF5E";
      } else if (m.memPct >= WARN_MEM) {
        text = "\u5185\u5B58\u5403\u6491\u4E86\uFF01";
      }
      if (!text) return;
      this.lastWarnAt = now;
      this.hooks.onWarn?.(text);
    }
  };

  // tools/_sysmon_preview.ts
  var params = new URLSearchParams(location.search);
  var state = params.get("state") || "idle";
  if (params.has("micro")) document.body.classList.add("force-micro");
  var SAMPLES = {
    idle: {
      cpu: 12,
      memUsed: 4e9,
      memTotal: 16e9,
      memPct: 25,
      petRss: 5e7,
      netDownBps: 320,
      netUpBps: 96,
      netSessDown: 24e5,
      netSessUp: 38e4
    },
    busy: {
      cpu: 38,
      memUsed: 7e9,
      memTotal: 16e9,
      memPct: 44,
      petRss: 6e7,
      netDownBps: 86e5,
      netUpBps: 12e5,
      netSessDown: 148e7,
      netSessUp: 21e7
    },
    hot: {
      cpu: 96,
      memUsed: 15e9,
      memTotal: 16e9,
      memPct: 94,
      petRss: 8e7,
      netDownBps: 42e6,
      netUpBps: 18e6,
      netSessDown: 52e8,
      netSessUp: 11e8
    }
  };
  var root = document.getElementById("sys-capsule");
  var caption = document.getElementById("caption");
  if (root) {
    const monitor = new SystemMonitor(root);
    monitor.setEnabled(true);
    const sample = SAMPLES[state] || SAMPLES.idle;
    for (let i = 0; i < 10; i += 1) monitor.handleSample(sample);
    monitor.setChartVisible(params.get("chart") !== "off" && params.get("bars") !== "off");
    monitor.setResources({
      cpu: params.get("cpu") !== "off",
      mem: params.get("mem") !== "off",
      net: params.get("net") !== "off",
      sessionTotal: params.get("total") !== "off"
    });
  }
  if (caption) {
    const labels = {
      idle: "\u7A7A\u95F2 \xB7 \u2193320B/s \u219196B/s \xB7 \u4F1A\u8BDD\u7D2F\u8BA1 2.29 MB",
      busy: "\u4E0B\u8F7D\u4E2D \xB7 \u21938.2M \u21911.1M \xB7 \u4F1A\u8BDD\u7D2F\u8BA1 1.38 GB",
      hot: "\u9AD8\u8D1F\u8F7D + \u9AD8\u901F \xB7 CPU 96% / \u5185\u5B58 94% \xB7 \u219340M"
    };
    const hidden = [];
    if (params.get("cpu") === "off") hidden.push("CPU");
    if (params.get("mem") === "off") hidden.push("\u5185\u5B58");
    if (params.get("net") === "off") hidden.push("\u5B9E\u65F6\u7F51\u901F");
    if (params.get("total") === "off") hidden.push("\u7D2F\u8BA1\u540A\u724C");
    if (params.get("chart") === "off" || params.get("bars") === "off") hidden.push("\u67F1\u72B6\u56FE");
    const extra = hidden.length ? ` \xB7 \u5DF2\u9690\u85CF\uFF1A${hidden.join(" / ")}` : "";
    caption.textContent = (labels[state] || labels.idle) + extra;
  }
})();
