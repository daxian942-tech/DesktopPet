"use strict";
(() => {
  // src/systemMonitor.ts
  var WARN_CPU = 90;
  var WARN_MEM = 92;
  var WARN_COOLDOWN_MS = 6e4;
  var SystemMonitor = class {
    capsule = null;
    hooks;
    enabled = true;
    latest = { cpu: 0, memUsed: 0, memTotal: 0, memPct: 0, petRss: 0 };
    vibe = { cpu: 0, mem: 0 };
    lastWarnAt = 0;
    constructor(capsule, hooks = {}) {
      this.capsule = capsule;
      this.hooks = hooks;
    }
    setEnabled(enabled) {
      this.enabled = enabled;
      this.capsule?.classList.toggle("hidden", !enabled);
      if (!enabled) this.capsule?.classList.remove("is-hot");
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
      const el2 = this.capsule;
      if (!el2) return;
      el2.textContent = `CPU ${Math.round(m2.cpu)}% \xB7 \u5185\u5B58 ${Math.round(m2.memPct)}%`;
      el2.classList.toggle("is-hot", m2.cpu >= WARN_CPU || m2.memPct >= WARN_MEM);
      el2.classList.remove("hidden");
    }
    maybeWarn(m2) {
      const now = Date.now();
      if (now - this.lastWarnAt < WARN_COOLDOWN_MS) return;
      let text = "";
      if (m2.cpu >= WARN_CPU) {
        text = m2.cpu >= 97 ? "CPU \u5FEB\u70B8\u4E86\uFF0C\u6211\u5FEB\u8DD1\u4E0D\u52A8\u5566\uFF01" : "CPU \u597D\u70EB\uFF0C\u6211\u5598\u4E0D\u4E0A\u6C14\u2026";
      } else if (m2.memPct >= WARN_MEM) {
        text = "\u5185\u5B58\u5403\u6491\u4E86\uFF0C\u809A\u5B50\u597D\u80C0\uFF01";
      }
      if (!text) return;
      this.lastWarnAt = now;
      this.hooks.onWarn?.(text);
    }
  };

  // tools/_probe_system.ts
  var el = document.createElement("div");
  el.id = "sys-capsule";
  document.body.appendChild(el);
  var warns = [];
  var m = new SystemMonitor(el, { onWarn: (t) => warns.push(t) });
  m.handleSample({ cpu: 42, memUsed: 6e9, memTotal: 16e9, memPct: 38, petRss: 5e7 });
  var normal = { text: el.textContent, cls: el.className, vibe: { ...m.getVibe() }, warns: warns.slice() };
  m.handleSample({ cpu: 96, memUsed: 15e9, memTotal: 16e9, memPct: 94, petRss: 5e7 });
  var hot = { text: el.textContent, cls: el.className, vibe: { ...m.getVibe() }, warns: warns.slice() };
  m.handleSample({ cpu: 95, memUsed: 15e9, memTotal: 16e9, memPct: 94, petRss: 5e7 });
  var cooldown = { warns: warns.slice() };
  console.log("PROBE:" + JSON.stringify({ normal, hot, cooldown }));
})();
