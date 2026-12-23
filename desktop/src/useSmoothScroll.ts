import { useEffect, type RefObject } from "react";

/** Eases wheel input and treats page + glass sheet as one continuous scroll. */
export function useSmoothScroll(ref: RefObject<HTMLDivElement | null>, enabled: boolean) {
  useEffect(() => {
    const page = ref.current;
    const sheet = page?.querySelector<HTMLElement>(".sheet");
    if (!enabled || !page || !sheet) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const max = (el: HTMLElement) => el.scrollHeight - el.clientHeight;
    let frame = 0;
    let current = 0;
    let target = 0;
    let last = 0;

    function step(now: number) {
      const ease = 1 - Math.exp(-Math.max(now - last, 0) / 90);
      last = now;
      current += (target - current) * ease;
      if (Math.abs(target - current) < 0.5) current = target;
      page!.scrollTop = Math.min(current, max(page!));
      sheet!.scrollTop = Math.max(current - max(page!), 0);
      frame = current === target ? 0 : requestAnimationFrame(step);
    }

    function onWheel(e: WheelEvent) {
      if (e.ctrlKey) return; // zoom gesture
      e.preventDefault();
      if (!frame) {
        current = target = page!.scrollTop + sheet!.scrollTop;
        last = performance.now();
        frame = requestAnimationFrame(step);
      }
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      target = Math.min(Math.max(target + delta, 0), max(page!) + max(sheet!));
    }

    page.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      page.removeEventListener("wheel", onWheel);
      cancelAnimationFrame(frame);
    };
  }, [ref, enabled]);
}
