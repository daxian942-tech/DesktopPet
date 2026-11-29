/** Standalone system-monitor parameter window, opened from the capsule right-click menu. */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';

type SysStyle = 'classic' | 'compact' | 'speed';

interface Settings {
  systemMonitorEnabled?: boolean;
  systemMonitorInterval?: number;
  systemStyle?: SysStyle;
  systemShowCpu?: boolean;
  systemShowMem?: boolean;
  systemShowNet?: boolean;
  systemShowSessionTotal?: boolean;
}

let settings: Settings = {};
let hintTimer: number | null = null;

function flashSaved(): void {
  const hint = document.getElementById('saved-hint');
  if (!hint) return;
  hint.classList.add('show');
  if (hintTimer !== null) window.clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => hint.classList.remove('show'), 900);
}

function syncUI(): void {
  const style = settings.systemStyle || 'classic';
  document.querySelectorAll<HTMLButtonElement>('[data-style]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.style === style);
  });

  const toggles: Record<string, boolean> = {
    cpu: settings.systemShowCpu !== false,
    mem: settings.systemShowMem !== false,
    net: settings.systemShowNet !== false,
    total: settings.systemShowSessionTotal !== false,
  };
  document.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((btn) => {
    const on = toggles[btn.dataset.toggle || ''] === true;
    btn.setAttribute('aria-checked', String(on));
  });

  const interval = String(
    settings.systemMonitorInterval === 2 || settings.systemMonitorInterval === 5
      ? settings.systemMonitorInterval
      : 3,
  );
  document.querySelectorAll<HTMLButtonElement>('[data-interval]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.interval === interval);
  });
}

async function patch(next: Partial<Settings>): Promise<void> {
  settings = { ...settings, ...next };
  syncUI();
  try {
    settings = await invoke<Settings>('update_settings', { patch: settings });
    syncUI();
    flashSaved();
  } catch (err) {
    console.error('update_settings failed:', err);
  }
}

const managerWindow = getCurrentWindow();
let closing = false;
let hasFocused = false;

async function closeManager(): Promise<void> {
  if (closing) return;
  closing = true;
  try {
    // Prefer the Rust command: auxiliary windows are easy to forget in the
    // capability whitelist, and a denied close() would silently do nothing.
    await invoke('close_sysmon_manager');
  } catch (err) {
    console.error('close_sysmon_manager failed:', err);
    try {
      await managerWindow.close();
    } catch (err2) {
      console.error('close sysmon manager failed:', err2);
      try {
        await managerWindow.hide();
      } catch {
        // keep `closing` set only when every path failed
        closing = false;
        return;
      }
    }
  }
  // The window is hidden, not destroyed: it is reused on the next open.
  // Reset the guard so the second (and every later) close still works.
  closing = false;
}

document.getElementById('btn-close')?.addEventListener('mousedown', (e) => e.stopPropagation());
document.getElementById('btn-close')?.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  void closeManager();
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') void closeManager();
});
// A borderless tool window has no title bar: clicking anywhere outside it
// (another app, the desktop) should dismiss it like a popover.
void managerWindow.onFocusChanged(({ payload: focused }) => {
  if (focused) {
    hasFocused = true;
    // Reopened window reuses the same WebView instance; clear any stale guard.
    closing = false;
    return;
  }
  if (!hasFocused) return;
  window.setTimeout(() => void closeManager(), 120);
});

document.getElementById('btn-reset')?.addEventListener('click', () => {
  void patch({
    systemStyle: 'classic',
    systemShowCpu: true,
    systemShowMem: true,
    systemShowNet: true,
    systemShowSessionTotal: true,
    systemMonitorInterval: 3,
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-style]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const style = btn.dataset.style;
    if (style === 'classic' || style === 'compact' || style === 'speed') {
      void patch({ systemStyle: style });
    }
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.toggle;
    if (key === 'cpu') void patch({ systemShowCpu: settings.systemShowCpu === false });
    if (key === 'mem') void patch({ systemShowMem: settings.systemShowMem === false });
    if (key === 'net') void patch({ systemShowNet: settings.systemShowNet === false });
    if (key === 'total') void patch({ systemShowSessionTotal: settings.systemShowSessionTotal === false });
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-interval]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const value = Number(btn.dataset.interval);
    if (value === 2 || value === 3 || value === 5) void patch({ systemMonitorInterval: value });
  });
});

void listen<Settings>('kuro-settings', (ev) => {
  settings = ev.payload;
  syncUI();
});

void invoke<Settings>('get_settings')
  .then((loaded) => {
    settings = loaded;
    syncUI();
  })
  .catch((err) => console.error('get_settings failed:', err));
