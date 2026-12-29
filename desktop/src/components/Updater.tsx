import { useEffect, useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { autoUpdate, useAutoUpdate } from "../updateSettings";

type State = { phase: "idle" } | { phase: "available"; found: Update } | { phase: "downloading"; percent: number } | { phase: "ready"; version: string };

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
  if (autoUpdate("dashboard")) await install(found);
  else publish({ phase: "available", found });
}

async function install(found: Update) {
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

function fail(error: unknown) {
  console.error("Update failed:", error); // e.g. offline; try again on next start
  publish({ phase: "idle" });
}

/** Looks for a newer GitHub release on start, installs it and offers a restart. */
export function Updater() {
  const [current, setCurrent] = useState(state);

  const auto = useAutoUpdate("dashboard");

  // Switching automatic updates on installs a waiting update.
  useEffect(() => {
    if (auto && state.phase === "available") install(state.found).catch(fail);
  }, [auto]);

  useEffect(() => {
    notify = setCurrent;
    setCurrent(state);
    // Skipped in `tauri dev`: the local version is always older than the releases.
    if (started || import.meta.env.DEV) return;
    started = true;
    update().catch(fail);
  }, []);

  if (current.phase === "idle") return null;
  if (current.phase === "available") {
    return (
      <button className="pill update glass shine" type="button" onClick={() => install(current.found).catch(fail)}>
        <span className="dot pending" />
        Install dashboard v{current.found.version}
      </button>
    );
  }
  if (current.phase === "downloading") {
    return (
      <div className="pill update" role="status">
        <span className="dot pending" />
        Downloading update… {current.percent > 0 && `${current.percent}%`}
      </div>
    );
  }
  return (
    <button className="pill update glass shine" type="button" onClick={() => relaunch().catch(console.error)}>
      <span className="dot pending" />
      Restart to update to v{current.version}
    </button>
  );
}
