import { useEffect, useState } from "react";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";

type State = { phase: "idle" } | { phase: "downloading"; percent: number } | { phase: "ready"; version: string };

let state: State = { phase: "idle" };
let notify: (s: State) => void = () => {};
let started = false; // one check per app start, also under StrictMode

function publish(next: State) {
  state = next;
  notify(next);
}

async function update() {
  const found = await check({ timeout: 15_000 });
  if (!found) return;

  let total = 0;
  let received = 0;
  publish({ phase: "downloading", percent: 0 });
  await found.downloadAndInstall((event) => {
    if (event.event === "Started") total = event.data.contentLength ?? 0;
    if (event.event === "Progress") {
      received += event.data.chunkLength;
      publish({ phase: "downloading", percent: total ? Math.round((received / total) * 100) : 0 });
    }
  });
  publish({ phase: "ready", version: found.version });
}

/** Looks for a newer GitHub release on start, installs it and offers a restart. */
export function Updater() {
  const [current, setCurrent] = useState(state);

  useEffect(() => {
    notify = setCurrent;
    setCurrent(state);
    // Skipped in `tauri dev`: the local version is always older than the releases.
    if (started || import.meta.env.DEV) return;
    started = true;
    update().catch((error) => {
      console.error("Update failed:", error); // e.g. offline; try again on next start
      publish({ phase: "idle" });
    });
  }, []);

  if (current.phase === "idle") return null;
  if (current.phase === "downloading") {
    return (
      <div className="update glass" role="status">
        Downloading update… {current.percent > 0 && `${current.percent}%`}
      </div>
    );
  }
  return (
    <button className="update glass" type="button" onClick={() => relaunch().catch(console.error)}>
      Restart to update to v{current.version}
    </button>
  );
}
