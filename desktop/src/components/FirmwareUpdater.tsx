import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { autoUpdate, useAutoUpdate } from "../updateSettings";

let started = false; // one check per app start
let text = "";
let pending = ""; // newer version that waits for a click
let notify: (t: string) => void = () => {};

function publish(next: string) {
  text = next;
  notify(next);
}

async function update(install: boolean) {
  pending = "";
  publish("");
  const stop = await listen<number>("firmware-progress", (e) =>
    publish(`Updating Deskbuddy… ${e.payload}% (keep it plugged in)`),
  );
  try {
    const version = await invoke<string | null>("update_firmware", { install });
    if (version && !install) {
      pending = version;
      publish(`Update Deskbuddy to v${version}`);
    } else if (version) {
      publish(`Deskbuddy updated to v${version}`);
      setTimeout(() => publish(""), 8000);
    } else {
      publish("");
    }
  } catch (error) {
    console.error("Firmware update failed:", error);
    if (install && text.startsWith("Updating")) publish("Deskbuddy update failed. Restart the app to retry.");
    else publish("");
  } finally {
    stop();
  }
}

/** Mounted once a Deskbuddy is connected. */
export function FirmwareUpdater() {
  const [current, setCurrent] = useState(text);

  const auto = useAutoUpdate("firmware");

  useEffect(() => {
    if (auto && pending) update(true);
  }, [auto]);

  useEffect(() => {
    notify = setCurrent;
    setCurrent(text);
    if (started || import.meta.env.DEV) return;
    started = true;
    update(autoUpdate("firmware"));
  }, []);

  if (!current) return null;
  return pending ? (
    <button className="pill update glass shine" type="button" onClick={() => update(true)}>
      <span className="dot pending" />
      {current}
    </button>
  ) : (
    <div className="pill update" role="status">
      <span className={current.startsWith("Deskbuddy updated") ? "dot" : "dot pending"} />
      {current}
    </div>
  );
}
