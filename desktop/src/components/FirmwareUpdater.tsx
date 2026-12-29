import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

let started = false; // one check per app start
let text = "";
let notify: (t: string) => void = () => {};

function publish(next: string) {
  text = next;
  notify(next);
}

async function update() {
  const stop = await listen<number>("firmware-progress", (e) =>
    publish(`Updating Deskbuddy… ${e.payload}% (keep it plugged in)`),
  );
  try {
    const version = await invoke<string | null>("update_firmware");
    if (version) {
      publish(`Deskbuddy updated to v${version}`);
      setTimeout(() => publish(""), 8000);
    }
  } catch (error) {
    console.error("Firmware update failed:", error);
    if (text) publish("Deskbuddy update failed. Restart the app to retry.");
  } finally {
    stop();
  }
}

/** Mounted once a Deskbuddy is connected. */
export function FirmwareUpdater() {
  const [current, setCurrent] = useState(text);

  useEffect(() => {
    notify = setCurrent;
    setCurrent(text);
    if (started || import.meta.env.DEV) return;
    started = true;
    update();
  }, []);

  return current ? <div className="update firmware glass" role="status">{current}</div> : null;
}
