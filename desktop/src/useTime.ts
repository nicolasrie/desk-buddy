import { useEffect, useState } from "react";

const read = () => ({ text: new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) });

/** Local time as "HH:MM". Returns a new object every second. */
export function useTime() {
  const [time, setTime] = useState(read);

  useEffect(() => {
    const timer = window.setInterval(() => setTime(read()), 1000);
    return () => clearInterval(timer);
  }, []);

  return time;
}
