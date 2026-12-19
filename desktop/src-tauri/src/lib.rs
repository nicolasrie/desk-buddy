use serde::Serialize;
use serialport::{ClearBuffer, SerialPort, SerialPortType};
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

/// Send PING and wait up to `timeout` for a PONG (other lines, e.g. boot logs, are ignored).
fn ping(port: &mut Box<dyn SerialPort>, timeout: Duration) -> bool {
    if port.write_all(PING).is_err() || port.flush().is_err() {
        return false;
    }
    let start = Instant::now();
    while start.elapsed() < timeout {
        if let Some(line) = read_line(port, Duration::from_millis(250)) {
            if line == PONG {
                return true;
            }
        }
    }
    false
}

/// All candidate ports as (name, is_usb): USB ports first, `last_port` at the very front.
fn candidate_ports(last_port: Option<&str>) -> Vec<(String, bool)> {
    let mut ports = serialport::available_ports().unwrap_or_default();

    // On macOS every port exists as cu.* and tty.*; cu.* is enough.
    ports.retain(|p| !p.port_name.starts_with("/dev/tty."));

    // Stable sort: USB ports (key = false) come before everything else.
    ports.sort_by_key(|p| !matches!(p.port_type, SerialPortType::UsbPort(_)));

    let mut list: Vec<(String, bool)> = ports
        .into_iter()
        .map(|p| {
            let is_usb = matches!(p.port_type, SerialPortType::UsbPort(_));
            (p.port_name, is_usb)
        })
        .collect();

    // Try the port that worked last time first.
    if let Some(last) = last_port {
        if let Some(pos) = list.iter().position(|(name, _)| name == last) {
            let entry = list.remove(pos);
            list.insert(0, entry);
        }
    }
    list
}

/// Open one port and run the PING/PONG handshake. USB ports get a full check,
/// all other ports only a quick one.
fn try_port(name: &str, is_usb: bool) -> Option<Box<dyn SerialPort>> {
    let mut port = match serialport::new(name, BAUD_RATE)
        .timeout(Duration::from_millis(200))
        .open()
    {
        Ok(p) => p,
        Err(e) => {
            eprintln!("[esp] cannot open {name}: {e}");
            return None;
        }
    };

    if is_usb {
        // Native USB-CDC boards only send data when DTR is asserted.
        let _ = port.write_data_terminal_ready(true);
        // Opening the port usually resets the ESP, so give it time to boot.
        thread::sleep(Duration::from_millis(1500));
        let _ = port.clear(ClearBuffer::Input);

        eprintln!("[esp] USB port {name}: sending PING...");
        for _ in 0..2 {
            if ping(&mut port, Duration::from_secs(2)) {
                return Some(port);
            }
        }
    } else {
        let _ = port.clear(ClearBuffer::Input);
        eprintln!("[esp] fallback port {name}: quick PING...");
        if ping(&mut port, Duration::from_millis(500)) {
            return Some(port);
        }
    }

    eprintln!("[esp] no PONG from {name}");
    None
}

/// Go through the ports in order (last working port, then USB, then the rest).
fn find_esp(last_port: Option<&str>) -> Option<(String, Box<dyn SerialPort>)> {
    let ports = candidate_ports(last_port);
    eprintln!("[esp] candidates: {:?}", ports);

    for (name, is_usb) in ports {
        if let Some(port) = try_port(&name, is_usb) {
            return Some((name, port));
        }
    }
    None
}

/// Background loop: search -> confirm -> monitor -> search again if the ESP disappears.
fn esp_worker(app: AppHandle) {
    let mut last_port: Option<String> = None;

    loop {
        set_status(&app, "connecting", None);

        if let Some((name, mut port)) = find_esp(last_port.as_deref()) {
            eprintln!("[esp] connected on {name}");
            last_port = Some(name.clone());
            set_status(&app, "connected", Some(name));

            loop {
                thread::sleep(Duration::from_secs(2));
                if !ping(&mut port, Duration::from_secs(2)) {
                    eprintln!("[esp] connection lost");
                    break; // ESP unplugged or not responding
                }
            }
        }

        thread::sleep(Duration::from_millis(500));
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