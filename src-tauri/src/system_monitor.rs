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
//!
//! Network speed (TrafficMonitor-style): sysinfo `Networks::received()` /
//! `transmitted()` already report the **byte delta since the previous refresh**,
//! so summing all non-loopback interfaces and dividing by the actual elapsed
//! time yields bytes/sec. The same deltas are accumulated into session totals
//! for the pendant display. The NIC list is primed once at startup; sysinfo's
//! `refresh()` does not pick up newly added adapters, which is fine here because
//! re-running `refresh_list()` would reset the delta baselines and cause a spike.

use crate::config::AppSettings;
use serde::Serialize;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use sysinfo::{Networks, Pid, ProcessesToUpdate, System};
use tauri::{AppHandle, Emitter};

/// Cached latest sample. Atomics avoid holding any lock on the UI thread.
static LAST_CPU: AtomicU64 = AtomicU64::new(0); // cpu percent * 100
static LAST_MEM_USED: AtomicU64 = AtomicU64::new(0);
static LAST_MEM_TOTAL: AtomicU64 = AtomicU64::new(0);
static LAST_PET_RSS: AtomicU64 = AtomicU64::new(0);
static LAST_NET_DOWN_BPS: AtomicU64 = AtomicU64::new(0);
static LAST_NET_UP_BPS: AtomicU64 = AtomicU64::new(0);
static NET_SESS_DOWN: AtomicU64 = AtomicU64::new(0);
static NET_SESS_UP: AtomicU64 = AtomicU64::new(0);
static ENABLED: AtomicBool = AtomicBool::new(true);
static INTERVAL_MS: AtomicU64 = AtomicU64::new(2500);

/// Cap absurd values (e.g. a stale counter after sleep) at 10 GB/s.
const MAX_BPS: u64 = 10_000_000_000;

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
    /// Download speed in bytes/sec, all non-loopback NICs combined.
    pub net_down_bps: u64,
    /// Upload speed in bytes/sec, all non-loopback NICs combined.
    pub net_up_bps: u64,
    /// Cumulative received bytes since the app started (session total).
    pub net_sess_down: u64,
    /// Cumulative transmitted bytes since the app started (session total).
    pub net_sess_up: u64,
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
        net_down_bps: LAST_NET_DOWN_BPS.load(Ordering::Relaxed),
        net_up_bps: LAST_NET_UP_BPS.load(Ordering::Relaxed),
        net_sess_down: NET_SESS_DOWN.load(Ordering::Relaxed),
        net_sess_up: NET_SESS_UP.load(Ordering::Relaxed),
    }
}

/// Refresh NIC counters and convert the deltas into bytes/sec. `Networks` must
/// have been primed with `new_with_refreshed_list()` so the first tick yields a
/// sane delta instead of the adapter's lifetime total.
fn sample_network(networks: &mut Networks, elapsed_secs: f64) {
    networks.refresh();
    let mut rx = 0u64;
    let mut tx = 0u64;
    for (name, data) in &*networks {
        if name.to_ascii_lowercase().contains("loopback") {
            continue; // local loopback traffic is not "network speed"
        }
        rx = rx.saturating_add(data.received());
        tx = tx.saturating_add(data.transmitted());
    }
    // Guard against a near-zero interval (settings change / clock anomaly) so
    // we never divide a large delta into a nonsensical GB/s spike.
    let elapsed = if elapsed_secs.is_finite() && elapsed_secs > 0.2 {
        elapsed_secs
    } else {
        0.2
    };
    let down_bps = ((rx as f64) / elapsed).round().max(0.0) as u64;
    let up_bps = ((tx as f64) / elapsed).round().max(0.0) as u64;
    NET_SESS_DOWN.fetch_add(rx, Ordering::Relaxed);
    NET_SESS_UP.fetch_add(tx, Ordering::Relaxed);
    LAST_NET_DOWN_BPS.store(down_bps.min(MAX_BPS), Ordering::Relaxed);
    LAST_NET_UP_BPS.store(up_bps.min(MAX_BPS), Ordering::Relaxed);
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
            let mut networks = Networks::new_with_refreshed_list();
            let self_pid = Pid::from_u32(std::process::id());
            // First CPU sample is always 0 on most platforms; prime it once.
            sys.refresh_cpu_all();
            // Prime the NIC delta baselines so the first tick reads ~0.
            networks.refresh();
            let mut net_tick = Instant::now();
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
                    // Keep the NIC deltas rolling while paused so re-enabling
                    // does not emit one huge spike covering the paused window.
                    networks.refresh();
                    net_tick = Instant::now();
                    continue;
                }
                if crate::APP_SHUTTING_DOWN.load(Ordering::Acquire) {
                    break;
                }

                sys.refresh_cpu_all();
                sys.refresh_memory();
                sys.refresh_processes(ProcessesToUpdate::Some(&[self_pid]), true);

                let elapsed_secs = net_tick.elapsed().as_secs_f64();
                net_tick = Instant::now();
                sample_network(&mut networks, elapsed_secs);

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
