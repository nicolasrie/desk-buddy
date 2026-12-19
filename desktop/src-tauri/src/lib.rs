use serde::Serialize;
use serialport::{ClearBuffer, SerialPort};
use std::{
    io::{ErrorKind, Write},
    sync::Mutex,
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager};

const BAUD_RATE: u32 = 115_200;
const PING: &[u8] = b"PING\n";
const PONG: &str = "PONG";

#[derive(Clone, Serialize)]
struct EspStatus {
    /// "connecting" or "connected"
    status: String,
    port: Option<String>,
}

struct EspState(Mutex<EspStatus>);

/// Store the new status and notify the frontend.
fn set_status(app: &AppHandle, status: &str, port: Option<String>) {
    let payload = EspStatus {
        status: status.to_string(),
        port,
    };
    *app.state::<EspState>().0.lock().unwrap() = payload.clone();
    let _ = app.emit("esp-status", payload);
}

/// Read one line (terminated by '\n') or give up after `timeout`.
fn read_line(port: &mut Box<dyn SerialPort>, timeout: Duration) -> Option<String> {
    let start = Instant::now();
    let mut buf = Vec::new();
    let mut byte = [0u8; 1];

    while start.elapsed() < timeout {
        match port.read(&mut byte) {
            Ok(1) => {
                if byte[0] == b'\n' {
                    return Some(String::from_utf8_lossy(&buf).trim().to_string());
                }
                buf.push(byte[0]);
            }
            Ok(_) => {}
            Err(e) if e.kind() == ErrorKind::TimedOut => {}
            Err(_) => return None,
        }
    }
    None
}

/// Send PING and wait up to 2 s for a PONG (other lines, e.g. boot logs, are ignored).
fn ping(port: &mut Box<dyn SerialPort>) -> bool {
    if port.write_all(PING).is_err() || port.flush().is_err() {
        return false;
    }
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(2) {
        if let Some(line) = read_line(port, Duration::from_millis(500)) {
            if line == PONG {
                return true;
            }
        }
    }
    false
}

/// Try every available serial port and return the first one that answers the handshake.
fn find_esp() -> Option<(String, Box<dyn SerialPort>)> {
    let ports = serialport::available_ports().ok()?;
    eprintln!("[esp] found ports: {:?}", ports.iter().map(|p| &p.port_name).collect::<Vec<_>>());

    for info in ports {
        let port = serialport::new(&info.port_name, BAUD_RATE)
            .timeout(Duration::from_millis(200))
            .open();
        let mut port = match port {
            Ok(p) => p,
            Err(e) => {
            eprintln!("[esp] cannot open {}: {e}", info.port_name);
            continue;
        }
    };
    eprintln!("[esp] opened {}, sending PING...", info.port_name);

        // Opening the port usually resets the ESP, so give it time to boot.
        thread::sleep(Duration::from_millis(2000));
        let _ = port.clear(ClearBuffer::Input);

        for _ in 0..3 {
            if ping(&mut port) {
                return Some((info.port_name.clone(), port));
            }
        }
    }
    None
}

/// Background loop: search -> confirm -> monitor -> search again if the ESP disappears.
fn esp_worker(app: AppHandle) {
    loop {
        set_status(&app, "connecting", None);

        if let Some((name, mut port)) = find_esp() {
            set_status(&app, "connected", Some(name));

            loop {
                thread::sleep(Duration::from_secs(2));
                if !ping(&mut port) {
                    break; // ESP unplugged or not responding
                }
            }
        }

        thread::sleep(Duration::from_secs(1));
    }
}

/// Lets the frontend fetch the current status right after it loads.
#[tauri::command]
fn get_esp_status(state: tauri::State<EspState>) -> EspStatus {
    state.0.lock().unwrap().clone()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(EspState(Mutex::new(EspStatus {
            status: "connecting".to_string(),
            port: None,
        })))
        .setup(|app| {
            let handle = app.handle().clone();
            thread::spawn(move || esp_worker(handle));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_esp_status])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}