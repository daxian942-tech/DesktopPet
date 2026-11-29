//! File-eater backend: move files/directories to the Recycle Bin (undoable).
//! Mirrors the C# original's SHFileOperationW + FOF_ALLOWUNDO path, but runs
//! off the UI thread so the transparent window stays responsive.

use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecycleResult {
    pub moved: usize,
    pub failed: Vec<String>,
}

/// Remove paths to the Recycle Bin. Never permanently deletes on Windows.
#[tauri::command]
pub async fn recycle_files(paths: Vec<String>) -> Result<RecycleResult, String> {
    if paths.is_empty() {
        return Err("no files selected".into());
    }
    // Guard against pathological input (the Tauri IPC payload is user-controlled).
    if paths.len() > 64 {
        return Err("too many files at once (max 64)".into());
    }
    let valid: Vec<String> = paths
        .into_iter()
        .filter(|p| {
            let trimmed = p.trim();
            !trimmed.is_empty() && trimmed.len() < 32768 && Path::new(trimmed).exists()
        })
        .collect();
    if valid.is_empty() {
        return Err("files no longer exist".into());
    }

    tauri::async_runtime::spawn_blocking(move || recycle_blocking(&valid))
        .await
        .map_err(|e| format!("recycle task failed: {e}"))?
}

fn recycle_blocking(paths: &[String]) -> Result<RecycleResult, String> {
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::Shell::{
            SHFileOperationW, SHFILEOPSTRUCTW, FO_DELETE, FOF_ALLOWUNDO, FOF_NOCONFIRMATION,
            FOF_NOERRORUI, FOF_SILENT,
        };

        // SHFileOperationW expects a double-NUL-terminated, multi-string buffer.
        let mut names: Vec<u16> = Vec::new();
        for p in paths {
            for unit in p.encode_utf16() {
                names.push(unit);
            }
            names.push(0);
        }
        names.push(0);

        let mut op = SHFILEOPSTRUCTW {
            hwnd: std::ptr::null_mut(),
            wFunc: FO_DELETE,
            pFrom: names.as_mut_ptr(),
            pTo: std::ptr::null_mut(),
            fFlags: (FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI) as u16,
            fAnyOperationsAborted: 0,
            hNameMappings: std::ptr::null_mut(),
            lpszProgressTitle: std::ptr::null_mut(),
        };
        // SAFETY: `names` outlives the call and is double-NUL terminated.
        let rc = unsafe { SHFileOperationW(&mut op) };
        if rc != 0 || op.fAnyOperationsAborted != 0 {
            return Err(format!("recycle operation failed (code {rc})"));
        }

        let still_there: Vec<String> = paths
            .iter()
            .filter(|p| Path::new(p.as_str()).exists())
            .cloned()
            .collect();
        Ok(RecycleResult {
            moved: paths.len() - still_there.len(),
            failed: still_there,
        })
    }
    #[cfg(not(windows))]
    {
        let mut failed = Vec::new();
        let mut moved = 0usize;
        for p in paths {
            let path = Path::new(p.as_str());
            let ok = if path.is_dir() {
                std::fs::remove_dir_all(path).is_ok()
            } else {
                std::fs::remove_file(path).is_ok()
            };
            if ok {
                moved += 1;
            } else {
                failed.push(p.clone());
            }
        }
        Ok(RecycleResult { moved, failed })
    }
}
