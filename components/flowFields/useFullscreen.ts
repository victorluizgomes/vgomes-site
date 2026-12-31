import { RefObject, useCallback, useEffect, useState } from "react";

const IDLE_MS = 3000;

/**
 * Fullscreen for one element. iPhone Safari cannot do that, so there `cover`
 * turns true instead and the element should lie over the whole page.
 * `idle` turns true after a few seconds without movement while fullscreen.
 */
export function useFullscreen(target: RefObject<HTMLElement>) {
  const [native, setNative] = useState(false);
  const [cover, setCover] = useState(false);
  const [idle, setIdle] = useState(false);
  const full = native || cover;

  useEffect(() => {
    const update = () => setNative(document.fullscreenElement !== null && document.fullscreenElement === target.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, [target]);

  useEffect(() => {
    if (!cover) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setCover(false); };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = before;
      window.removeEventListener("keydown", onKey);
    };
  }, [cover]);

  useEffect(() => {
    if (!full) return;
    let timer = 0;
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), IDLE_MS);
    };
    const events = ["pointermove", "pointerdown", "keydown", "focusin"];
    wake();
    events.forEach((name) => document.addEventListener(name, wake));
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => document.removeEventListener(name, wake));
      setIdle(false);
    };
  }, [full]);

  const toggle = useCallback(() => {
    const el = target.current;
    if (cover) setCover(false);
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (el?.requestFullscreen) el.requestFullscreen().catch(() => setCover(true));
    else setCover(true);
  }, [cover, target]);

  return { full, cover, idle, toggle };
}
