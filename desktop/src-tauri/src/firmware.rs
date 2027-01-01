//! Updates the Deskbuddy firmware over the open serial connection.
use std::io::{ErrorKind, Read, Write};
use std::time::{Duration, Instant};

use serialport::{ClearBuffer, SerialPort};
use tauri::Emitter;

use crate::Link;

const BASE: &str = "https://github.com/nicolasrie/desk-buddy/releases/latest/download";
const CHUNK: usize = 1024;

type Port = Box<dyn SerialPort>;

#[derive(serde::Deserialize)]
struct Manifest {
    version: String,
    size: usize,
    md5: String,
}

fn parse(version: &str) -> Option<(u32, u32, u32)> {
    let mut parts = version.split('.').map(|p| p.parse().ok());
    Some((parts.next()??, parts.next()??, parts.next()??))
}

/// Waits for a line starting with `prefix` and returns the rest of it.
pub(crate) fn expect(port: &mut Port, prefix: &str, wait: Duration) -> Result<String, String> {
    let start = Instant::now();
    let mut line = Vec::new();
    let mut byte = [0u8];
    while start.elapsed() < wait {
        match port.read(&mut byte) {
            Ok(1) if byte[0] == b'\n' => {
                let text = String::from_utf8_lossy(&line).trim().to_string();
                if let Some(rest) = text.strip_prefix(prefix) {
                    return Ok(rest.to_string());
                }
                if text.starts_with("ERR") {
                    return Err(text);
                }
                line.clear();
            }
            Ok(1) => line.push(byte[0]),
            Ok(_) => {}
            Err(e) if e.kind() == ErrorKind::TimedOut => {}
            Err(e) => return Err(e.to_string()),
        }
    }
    Err(format!("no \"{prefix}\" from device"))
}

/// Only a real Deskbuddy answers INFO with "DESKBUDDY <version>".
fn device_version(link: &Link) -> Result<String, String> {
    let mut current = link.lock().map_err(|e| e.to_string())?;
    let port = current.as_mut().ok_or("not connected")?;
    port.clear(ClearBuffer::Input).map_err(|e| e.to_string())?;
    port.write_all(b"INFO\n").map_err(|e| e.to_string())?;
    expect(port, "DESKBUDDY ", Duration::from_secs(1))
}

fn flash(port: &mut Port, image: &[u8], md5: &str, progress: impl Fn(usize)) -> Result<(), String> {
    let wait = Duration::from_secs(10);
    port.clear(ClearBuffer::Input).map_err(|e| e.to_string())?;
    port.write_all(format!("UPDATE {} {md5}\n", image.len()).as_bytes()).map_err(|e| e.to_string())?;
    expect(port, "READY", wait)?;
    let mut sent = 0;
    for chunk in image.chunks(CHUNK) {
        port.write_all(chunk).map_err(|e| e.to_string())?;
        expect(port, "OK", wait)?;
        sent += chunk.len();
        progress(sent * 100 / image.len());
    }
    expect(port, "DONE", wait).map(|_| ())
}

/// Returns the newer version, if there is one. Flashes it only when `install` is set.
fn run(app: tauri::AppHandle, link: Link, install: bool) -> Result<Option<String>, String> {
    let installed = device_version(&link)?;
    let http = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?;
    let get = |name: &str| {
        http.get(format!("{BASE}/{name}"))
            .send()
            .and_then(|r| r.error_for_status())
            .and_then(|r| r.bytes())
            .map_err(|e| e.to_string())
    };

    let manifest: Manifest = serde_json::from_slice(&get("firmware.json")?).map_err(|e| e.to_string())?;
    if parse(&manifest.version).ok_or("bad release version")? <= parse(&installed).ok_or("bad device version")? {
        return Ok(None);
    }
    if !install {
        return Ok(Some(manifest.version));
    }
    let image = get("desk-buddy-firmware.bin")?;
    if image.len() != manifest.size {
        return Err("incomplete download".into());
    }

    device_version(&link)?; // still a Deskbuddy on this port?
    let mut current = link.lock().map_err(|e| e.to_string())?;
    let port = current.as_mut().ok_or("not connected")?;
    flash(port, &image, &manifest.md5, |percent| {
        let _ = app.emit("firmware-progress", percent);
    })?;
    *current = None; // the board restarts; scan again
    Ok(Some(manifest.version))
}

#[tauri::command]
pub async fn firmware_version(link: tauri::State<'_, Link>) -> Result<String, String> {
    let link = link.inner().clone();
    tauri::async_runtime::spawn_blocking(move || device_version(&link))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn update_firmware(install: bool, app: tauri::AppHandle, link: tauri::State<'_, Link>) -> Result<Option<String>, String> {
    let link = link.inner().clone();
    tauri::async_runtime::spawn_blocking(move || run(app, link, install))
        .await
        .map_err(|e| e.to_string())?
}
