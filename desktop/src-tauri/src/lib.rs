mod firmware;

use std::io::{Read, Write};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serialport::{ClearBuffer, SerialPort, SerialPortType};

/// Open connection to the Deskbuddy. Kept open because reopening can reset the ESP.
type Link = Arc<Mutex<Option<Box<dyn SerialPort>>>>;

/// Sends "PING" until the device answers "PONG" or the time is up.
fn ping(port: &mut Box<dyn SerialPort>, wait: Duration) -> bool {
    let start = Instant::now();
    let mut reply = Vec::new();
    let mut buf = [0u8; 64];
    let mut last_send: Option<Instant> = None;
    let _ = port.clear(ClearBuffer::Input);

    while start.elapsed() < wait {
        if last_send.is_none_or(|t| t.elapsed() > Duration::from_millis(300)) {
            if port.write_all(b"PING\n").is_err() {
                return false;
            }
            last_send = Some(Instant::now());
        }
        match port.read(&mut buf) {
            Ok(n) => reply.extend_from_slice(&buf[..n]),
            Err(e) if e.kind() == std::io::ErrorKind::TimedOut => {}
            Err(_) => return false,
        }
        if reply.windows(4).any(|w| w == b"PONG") {
            return true;
        }
    }
    false
}

/// Tries every USB serial port and returns the first one that answers.
fn scan() -> Option<Box<dyn SerialPort>> {
    for info in serialport::available_ports().ok()? {
        // macOS lists each device twice; the tty.* variant can block.
        if !matches!(info.port_type, SerialPortType::UsbPort(_)) || info.port_name.starts_with("/dev/tty.") {
            continue;
        }
        let Ok(mut port) = serialport::new(&info.port_name, 115_200)
            .timeout(Duration::from_millis(100))
            .open()
        else {
            continue;
        };
        let _ = port.write_data_terminal_ready(true);
        // Long enough for a board that reboots when the port opens.
        if ping(&mut port, Duration::from_millis(2500)) {
            return Some(port);
        }
    }
    None
}

#[tauri::command]
async fn find_buddy(link: tauri::State<'_, Link>) -> Result<bool, String> {
    let link = link.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut current = link.lock().map_err(|e| e.to_string())?;
        if let Some(port) = current.as_mut() {
            if ping(port, Duration::from_millis(1000)) {
                return Ok(true);
            }
        }
        *current = None; // close a dead port before scanning again
        *current = scan();
        Ok(current.is_some())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Sends a screen command ("FACE", "FISH" or "CLOCK ...") to the device.
#[tauri::command]
async fn set_display(line: String, link: tauri::State<'_, Link>) -> Result<(), String> {
    let link = link.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        // Busy (for example while updating): skip, the app repeats every second.
        let Ok(mut current) = link.try_lock() else {
            return Ok(());
        };
        if let Some(port) = current.as_mut() {
            port.write_all(format!("{line}\n").as_bytes()).map_err(|e| e.to_string())?;
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Asks the device whether it was shaken since the last question.
#[tauri::command]
async fn poll_shake(link: tauri::State<'_, Link>) -> Result<bool, String> {
    let link = link.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        // Busy (ping or update): ask again next time.
        let Ok(mut current) = link.try_lock() else {
            return Ok(false);
        };
        let Some(port) = current.as_mut() else {
            return Ok(false);
        };
        port.clear(ClearBuffer::Input).map_err(|e| e.to_string())?;
        port.write_all(b"SHAKE?\n").map_err(|e| e.to_string())?;
        // Older firmware does not answer, which counts as "not shaken".
        let reply = firmware::expect(port, "SHAKE ", Duration::from_millis(200));
        Ok(reply.is_ok_and(|r| r == "1"))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(Link::default())
        .invoke_handler(tauri::generate_handler![find_buddy, set_display, poll_shake, firmware::update_firmware, firmware::firmware_version])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}