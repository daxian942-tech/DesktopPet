/**
 * 系统监控网速验收页入口：用真实 SystemMonitor 渲染模拟采样，
 * 以便无头 Chrome 截图验证 DOM / 格式化 / 吊牌发光变量是否真的生效。
 *
 * 参数：
 *   ?state=idle|busy|hot   模拟采样
 *   &chart=off             收起图表（只留百分比）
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
  monitor.setChartVisible(params.get('chart') !== 'off');
}
if (caption) {
  const labels: Record<string, string> = {
    idle: '空闲 · ↓320B/s ↑96B/s · 会话累计 2.29 MB',
    busy: '下载中 · ↓8.2M ↑1.1M · 会话累计 1.38 GB',
    hot: '高负载 + 高速 · CPU 96% / 内存 94% · ↓40M',
  };
  const extra = params.get('chart') === 'off' ? ' · 图表已收起' : '';
  caption.textContent = (labels[state] || labels.idle) + extra;
}
