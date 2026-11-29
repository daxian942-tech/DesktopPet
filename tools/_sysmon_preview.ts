/**
 * 系统监控网速验收页入口：用真实 SystemMonitor 渲染模拟采样，
 * 以便无头 Chrome 截图验证 DOM / 格式化 / 吊牌发光变量是否真的生效。
 *
 * 参数：
 *   ?state=idle|busy|hot   模拟采样
 *   &style=classic|compact|speed  样式预设（右键菜单验收）
 *   &cpu=off&mem=off&net=off&total=off  逐项隐藏资源（显示设置验收）
 *   小窗口由 --window-size 触发真实 media query
 */
import { SystemMonitor, type SystemMetrics } from '../src/systemMonitor';

const params = new URLSearchParams(location.search);
const state = params.get('state') || 'idle';
if (params.has('micro')) document.body.classList.add('force-micro');

const SAMPLES: Record<string, SystemMetrics> = {
  idle: {
    cpu: 12, memUsed: 4e9, memTotal: 16e9, memPct: 25, petRss: 5e7,
    netDownBps: 320, netUpBps: 96,
    netSessDown: 2_400_000, netSessUp: 380_000,
  },
  busy: {
    cpu: 38, memUsed: 7e9, memTotal: 16e9, memPct: 44, petRss: 6e7,
    netDownBps: 8_600_000, netUpBps: 1_200_000,
    netSessDown: 1_480_000_000, netSessUp: 210_000_000,
  },
  hot: {
    cpu: 96, memUsed: 15e9, memTotal: 16e9, memPct: 94, petRss: 8e7,
    netDownBps: 42_000_000, netUpBps: 18_000_000,
    netSessDown: 5_200_000_000, netSessUp: 1_100_000_000,
  },
};

const root = document.getElementById('sys-capsule');
const caption = document.getElementById('caption');
if (root) {
  const monitor = new SystemMonitor(root);
  monitor.setEnabled(true);
  const sample = SAMPLES[state] || SAMPLES.idle;
  // Feed several frames so the smoothed `vibe.net` (and thus the pendant glow)
  // reaches a stable value instead of the first-frame transient.
  for (let i = 0; i < 10; i += 1) monitor.handleSample(sample);
  monitor.setStyle(params.get('style') || 'classic');
  monitor.setResources({
    cpu: params.get('cpu') !== 'off',
    mem: params.get('mem') !== 'off',
    net: params.get('net') !== 'off',
    sessionTotal: params.get('total') !== 'off',
  });
}
if (caption) {
  const labels: Record<string, string> = {
    idle: '空闲 · ↓320B/s ↑96B/s · 本次累计 2.29 MB',
    busy: '下载中 · ↓8.2M/s ↑1.1M/s · 本次累计 1.38 GB',
    hot: '高负载 + 高速 · CPU 96% / 内存 94% · ↓40M/s',
  };
  const hidden: string[] = [];
  if (params.get('cpu') === 'off') hidden.push('CPU');
  if (params.get('mem') === 'off') hidden.push('内存');
  if (params.get('net') === 'off') hidden.push('实时网速');
  if (params.get('total') === 'off') hidden.push('累计吊牌');
  const styleLabels: Record<string, string> = { classic: '经典双行', compact: '单行紧凑', speed: '只看网速' };
  const styleParam = params.get('style');
  const extra = hidden.length ? ` · 已隐藏：${hidden.join(' / ')}` : '';
  const styleText = styleParam && styleLabels[styleParam] ? ` · ${styleLabels[styleParam]}` : '';
  caption.textContent = (labels[state] || labels.idle) + styleText + extra;
}
