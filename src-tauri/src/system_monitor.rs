//! Lightweight system metrics sampler for the desktop pet.
//!
//! - Samples global CPU usage, physical memory (used/total), and the pet's own RSS.
//! - Runs on one dedicated thread at a configurable interval (default 2.5s).
//! - Pushes `kuro-system-metrics` to the frontend via Tauri events; also exposes
//!   a `get_system_metrics` command so a freshly opened window can pull once.
//! - No temperature: Windows has no reliable per-CPU temperature API without
//!   admin/WMI sensors, so we deliberately keep this to CPU + memory only.
//!
//! Sampling cost: `refresh_cpu_all()` + `refresh_memory()` only (no process
//! enumeration), plus one `refresh_processes(Some(self))` for the pet RSS.

use crate::config::AppSettings;
use serde::Serialize;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use sysinfo::{Pid, ProcessesToUpdate, System};
use tauri::{AppHandle, Emitter};

/// Cached latest sample. A macro to avoid holding the sysinfo lock on the UI thread.
static LAST_CPU: AtomicU64 = AtomicU64::new(0); // cpu percent * 100
static LAST_MEM_USED: AtomicU64 = AtomicU64::new(0);
static LAST_MEM_TOTAL: AtomicU64 = AtomicU64::new(0);
static LAST_PET_RSS: AtomicU64 = AtomicU64::new(0);
static ENABLED: AtomicBool = AtomicBool::new(true);
static INTERVAL_MS: AtomicU64 = AtomicU64::new(2500);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemMetrics {
    /// 0..100
    pub cpu: f32,
    pub mem_used: u64,
    pub mem_total: u64,
    /// 0..100
    pub mem_pct: f32,
    /// Bytes resident set of this process (the pet itself).
    pub pet_rss: u64,
}

fn snapshot() -> SystemMetrics {
    let cpu = LAST_CPU.load(Ordering::Relaxed) as f32 / 100.0;
    let mem_used = LAST_MEM_USED.load(Ordering::Relaxed);
    let mem_total = LAST_MEM_TOTAL.load(Ordering::Relaxed);
    let mem_pct = if mem_total > 0 {
        (mem_used as f64 / mem_total as f64 * 100.0) as f32
    } else {
        0.0
    };
    SystemMetrics {
        cpu,
        mem_used,
        mem_total,
        mem_pct,
        pet_rss: LAST_PET_RSS.load(Ordering::Relaxed),
    }
}

/// Start the sampler thread. Safe to call once from `setup`.
pub fn start(app: AppHandle, settings: Arc<Mutex<AppSettings>>) {
    // Seed defaults from persisted settings.
    {
        let s = settings.lock().unwrap();
        ENABLED.store(s.system_monitor_enabled, Ordering::Relaxed);
        let secs = s.system_monitor_interval.clamp(1, 30) as u64;
        INTERVAL_MS.store(secs * 1000, Ordering::Relaxed);
    }

    std::thread::Builder::new()
        .name("system-metrics".to_string())
        .spawn(move || {
            let mut sys = System::new();
            let self_pid = Pid::from_u32(std::process::id());
            // First CPU sample is always 0 on most platforms; prime it once.
            sys.refresh_cpu_all();
            std::thread::sleep(Duration::from_millis(120));

            loop {
                let interval = Duration::from_millis(INTERVAL_MS.load(Ordering::Relaxed));
                std::thread::sleep(interval);

                // Re-read the switch every tick so settings changes take effect.
                if let Ok(s) = settings.lock() {
                    ENABLED.store(s.system_monitor_enabled, Ordering::Relaxed);
                    let secs = s.system_monitor_interval.clamp(1, 30) as u64;
                    INTERVAL_MS.store(secs * 1000, Ordering::Relaxed);
                }
                if !ENABLED.load(Ordering::Relaxed) {
                    continue;
                }
                if crate::APP_SHUTTING_DOWN.load(Ordering::Acquire) {
                    break;
                }

                sys.refresh_cpu_all();
                sys.refresh_memory();
                sys.refresh_processes(ProcessesToUpdate::Some(&[self_pid]), true);

                let cpu = sys.global_cpu_usage().clamp(0.0, 100.0);
                LAST_CPU.store((cpu * 100.0) as u64, Ordering::Relaxed);
                LAST_MEM_USED.store(sys.used_memory(), Ordering::Relaxed);
                LAST_MEM_TOTAL.store(sys.total_memory(), Ordering::Relaxed);
                LAST_PET_RSS.store(
                    sys.process(self_pid).map(|p| p.memory()).unwrap_or(0),
                    Ordering::Relaxed,
                );

                let _ = app.emit("kuro-system-metrics", snapshot());
            }
        })
        .expect("failed to spawn system metrics thread");
}

#[tauri::command]
pub fn get_system_metrics() -> SystemMetrics {
    snapshot()
}

#[tauri::command]
pub fn set_system_monitor_enabled(enabled: bool) {
    ENABLED.store(enabled, Ordering::Relaxed);
}

