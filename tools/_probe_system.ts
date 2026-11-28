import { SystemMonitor } from '../src/systemMonitor';

const root = document.createElement('div');
root.id = 'sys-capsule';
root.innerHTML = `
  <div class="sys-row">
    <span class="sys-ttl">系统</span>
    <span class="sys-cpu-num" data-sys-cpu-num>0%</span>
    <span class="sys-sep">·</span>
    <span class="sys-mem-num" data-sys-mem-num>0%</span>
  </div>
  <div class="sys-gauges" data-sys-gauges>
    <svg viewBox="0 0 36 36"><circle data-sys-arc-cpu cx="18" cy="18" r="14"></circle></svg>
    <svg viewBox="0 0 36 36"><circle data-sys-arc-mem cx="18" cy="18" r="14"></circle></svg>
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
  cpuArc: (root.querySelector('[data-sys-arc-cpu]') as HTMLElement).style.strokeDashoffset,
  memArc: (root.querySelector('[data-sys-arc-mem]') as HTMLElement).style.strokeDashoffset,
  hot: root.classList.contains('is-hot'),
  warns: warns.slice(),
});

(m as any).handleSample({ cpu: 42, memUsed: 6e9, memTotal: 16e9, memPct: 38, petRss: 5e7 });
const normal = read();
(m as any).handleSample({ cpu: 96, memUsed: 15e9, memTotal: 16e9, memPct: 94, petRss: 5e7 });
const hot = read();
(m as any).handleSample({ cpu: 95, memUsed: 15e9, memTotal: 16e9, memPct: 94, petRss: 5e7 });
const cooldown = { warns: warns.slice() };
m.setEnabled(false);
const disabled = read();

console.log('PROBE:' + JSON.stringify({ normal, hot, cooldown, disabled }));
