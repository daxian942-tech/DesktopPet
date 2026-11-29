import { SystemMonitor } from '../src/systemMonitor';

const root = document.createElement('div');
root.id = 'sys-capsule';
root.innerHTML = `
  <div class="sys-line sys-line-metrics">
    <span class="sys-metric" data-sys-cpu-item><span class="sys-key">CPU</span><b class="sys-cpu-num" data-sys-cpu-num>0%</b></span>
    <span class="sys-metric" data-sys-mem-item><span class="sys-key">内存</span><b class="sys-mem-num" data-sys-mem-num>0%</b></span>
  </div>
  <div class="sys-line sys-line-net" data-sys-net-row>
    <span class="sys-net-down" data-sys-net-down>↓ 0</span>
    <span class="sys-net-up" data-sys-net-up>↑ 0</span>
  </div>
  <div class="sys-pendant" data-sys-pendant>
    <span class="sys-pendant-down" data-sys-pendant-down>↓ 0 KB</span>
    <span class="sys-pendant-up" data-sys-pendant-up>↑ 0 KB</span>
  </div>
`;
document.body.appendChild(root);
const warns: string[] = [];
const m = new SystemMonitor(root, { onWarn: (t) => warns.push(t) });
m.setEnabled(true);

const read = () => ({
  rootHidden: root.classList.contains('hidden'),
  bodyHasSysmon: document.body.classList.contains('has-sysmon'),
  cpuNum: root.querySelector('[data-sys-cpu-num]')?.textContent,
  memNum: root.querySelector('[data-sys-mem-num]')?.textContent,
  netDown: root.querySelector('[data-sys-net-down]')?.textContent,
  hot: root.classList.contains('is-hot'),
  hideCpu: root.classList.contains('hide-cpu'),
  warns: warns.slice(),
});

(m as any).handleSample({ cpu: 42, memUsed: 6e9, memTotal: 16e9, memPct: 38, petRss: 5e7 });
const normal = read();
m.setResources({ cpu: false });
const cpuHidden = read();
m.setResources({ cpu: true });
(m as any).handleSample({ cpu: 96, memUsed: 15e9, memTotal: 16e9, memPct: 94, petRss: 5e7 });
const hot = read();
(m as any).handleSample({ cpu: 95, memUsed: 15e9, memTotal: 16e9, memPct: 94, petRss: 5e7 });
const cooldown = { warns: warns.slice() };
m.setEnabled(false);
const disabled = read();

console.log('PROBE:' + JSON.stringify({ normal, cpuHidden, hot, cooldown, disabled }));
