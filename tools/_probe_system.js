"use strict";
(() => {
  // KuroCat/src/systemMonitor.ts
  var WARN_CPU = 90;
  var WARN_MEM = 92;
  var WARN_COOLDOWN_MS = 6e4;
  var SystemMonitor = class {
    dom;
    hooks;
    enabled = true;
    chartVisible = true;
    latest = { cpu: 0, memUsed: 0, memTotal: 0, memPct: 0, petRss: 0 };
    vibe = { cpu: 0, mem: 0 };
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
          memBar: root2?.querySelector("[data-sys-bar-mem]")
        };
      }
      this.hooks = hooks;
    }
    setEnabled(enabled) {
      this.enabled = enabled;
      this.dom.root?.classList.toggle("hidden", !enabled);
      document.body.classList.toggle("has-sysmon", enabled);
      if (!enabled) this.dom.root?.classList.remove("is-hot");
      this.applyChartVisibility();
    }
    /** Head-bar switch: hide only the two bars, keep the CPU/memory numbers. */
    setChartVisible(visible) {
      this.chartVisible = Boolean(visible);
      this.applyChartVisibility();
    }
    getChartVisible() {
      return this.chartVisible;
    }
    applyChartVisibility() {
      this.dom.root?.classList.toggle("hide-chart", !this.chartVisible);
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
        petRss: Number(raw.petRss) || 0
      };
      this.latest = m2;
      this.vibe.cpu += (m2.cpu / 100 - this.vibe.cpu) * 0.35;
      this.vibe.mem += (m2.memPct / 100 - this.vibe.mem) * 0.35;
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
      if (this.dom.cpuBar) this.dom.cpuBar.style.height = `${m2.cpu}%`;
      if (this.dom.memBar) this.dom.memBar.style.height = `${m2.memPct}%`;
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

  // KuroCat/tools/_probe_system.ts
  var root = document.createElement("div");
  root.id = "sys-capsule";
  root.innerHTML = `
  <div class="sys-row">
    <span class="sys-ttl">\u7CFB\u7EDF</span>
    <span class="sys-cpu-num" data-sys-cpu-num>0%</span>
    <span class="sys-sep">\xB7</span>
    <span class="sys-mem-num" data-sys-mem-num>0%</span>
  </div>
  <div class="sys-bars" data-sys-bars>
    <div class="sys-bar-track"><div class="sys-bar" data-sys-bar-cpu></div></div>
    <div class="sys-bar-track"><div class="sys-bar" data-sys-bar-mem></div></div>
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
    cpuBar: root.querySelector("[data-sys-bar-cpu]").style.height,
    memBar: root.querySelector("[data-sys-bar-mem]").style.height,
    hot: root.classList.contains("is-hot"),
    hideChart: root.classList.contains("hide-chart"),
    warns: warns.slice()
  });
  m.handleSample({ cpu: 42, memUsed: 6e9, memTotal: 16e9, memPct: 38, petRss: 5e7 });
  var normal = read();
  m.setChartVisible(false);
  var chartHidden = read();
  m.setChartVisible(true);
  m.handleSample({ cpu: 96, memUsed: 15e9, memTotal: 16e9, memPct: 94, petRss: 5e7 });
  var hot = read();
  m.handleSample({ cpu: 95, memUsed: 15e9, memTotal: 16e9, memPct: 94, petRss: 5e7 });
  var cooldown = { warns: warns.slice() };
  m.setEnabled(false);
  var disabled = read();
  console.log("PROBE:" + JSON.stringify({ normal, chartHidden, hot, cooldown, disabled }));
})();
