import { SystemMonitor } from '../src/systemMonitor';

const el = document.createElement('div');
el.id = 'sys-capsule';
document.body.appendChild(el);
const warns: string[] = [];
const m = new SystemMonitor(el, { onWarn: (t) => warns.push(t) });

(m as any).handleSample({ cpu: 42, memUsed: 6e9, memTotal: 16e9, memPct: 38, petRss: 5e7 });
const normal = { text: el.textContent, cls: el.className, vibe: { ...m.getVibe() }, warns: warns.slice() };
(m as any).handleSample({ cpu: 96, memUsed: 15e9, memTotal: 16e9, memPct: 94, petRss: 5e7 });
const hot = { text: el.textContent, cls: el.className, vibe: { ...m.getVibe() }, warns: warns.slice() };
(m as any).handleSample({ cpu: 95, memUsed: 15e9, memTotal: 16e9, memPct: 94, petRss: 5e7 });
const cooldown = { warns: warns.slice() };

console.log('PROBE:' + JSON.stringify({ normal, hot, cooldown }));
