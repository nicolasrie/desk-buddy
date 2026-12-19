import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import "./App.css";

type EspStatus = {
  status: "connecting" | "connected";
  port: string | null;
};

function App() {
  const [esp, setEsp] = useState<EspStatus>({ status: "connecting", port: null });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    invoke<EspStatus>("get_esp_status")
      .then((s) => {
        console.log("initial esp status:", s);
        setEsp(s);
      })
      .catch((e) => setError(`invoke failed: ${String(e)}`));

    listen<EspStatus>("esp-status", (event) => {
      console.log("esp-status event:", event.payload);
      setEsp(event.payload);
    })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch((e) => setError(`listen failed: ${String(e)}`));

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  const connected = esp.status === "connected";

  return (
    <main className="container">
      <h1>Desk Buddy</h1>
      <p className={`esp-status ${connected ? "connected" : "connecting"}`}>
        <span className="dot" />
        {connected ? `ESP connected (${esp.port})` : "Connecting to ESP…"}
      </p>
      {error && <p style={{ color: "crimson" }}>{error}</p>}
    </main>
  );
}

export default App;