import { useCallback, useEffect, useRef, useState } from "react";
import { reduced } from "../lib/gsap";

/**
 * Minimal play button: slowly walks the whole page from top to bottom.
 *
 * - driven by rAF + window.scrollBy so ScrollTrigger pins/scrubs stay in sync
 * - never hijacks: any wheel / touch / key / link press hands control back
 * - stops at the bottom and turns into a "replay from the top" control
 * - the ring around the button doubles as whole-page progress
 */

type Phase = "idle" | "playing" | "done";

/** Whole-site run-time target, clamped to sane speeds for very short/long pages. */
const RUN_SECONDS = 300;
const speedFor = (max: number) => {
  const base = Math.min(150, Math.max(36, max / RUN_SECONDS));
  return reduced ? Math.min(base, 90) : base; // gentler under reduced motion
};

const SCROLL_KEYS = new Set([
  "ArrowDown",
  "ArrowUp",
  "PageDown",
  "PageUp",
  "Home",
  "End",
  " ",
  "Spacebar",
]);

export default function AutoPlay() {
  const [phase, setPhase] = useState<Phase>("idle");
  const phaseRef = useRef<Phase>("idle");
  const setBoth = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);

  const raf = useRef(0);
  const last = useRef(0);
  const carry = useRef(0);
  const ring = useRef<SVGCircleElement>(null);
  const btn = useRef<HTMLButtonElement>(null);

  const maxY = () =>
    Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

  const drawProgress = useCallback(() => {
    const c = ring.current;
    if (!c) return;
    const len = c.r.baseVal.value * 2 * Math.PI;
    const max = maxY();
    const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    c.style.strokeDasharray = `${len}`;
    c.style.strokeDashoffset = `${len * (1 - p)}`;
  }, []);

  // --- the slow walk -------------------------------------------------------
  useEffect(() => {
    if (phase !== "playing") {
      cancelAnimationFrame(raf.current);
      return;
    }
    last.current = performance.now();
    carry.current = 0;

    const step = (t: number) => {
      if (phaseRef.current !== "playing") return;
      const max = maxY();
      const speed = speedFor(max);
      const dt = Math.min(0.06, (t - last.current) / 1000);
      last.current = t;

      carry.current += speed * dt;
      const whole = Math.floor(carry.current);
      if (whole > 0) {
        carry.current -= whole;
        const y = window.scrollY;
        if (y >= max - 1) {
          setBoth("done");
          drawProgress();
          return;
        }
        window.scrollBy(0, Math.min(whole, max - y));
        drawProgress();
      }
      raf.current = requestAnimationFrame(step);
    };

    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [phase, drawProgress, setBoth]);

  // --- progress ring tracking (also for normal manual scrolling) -----------
  useEffect(() => {
    let queued = false;
    const onChange = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        drawProgress();
        // user took over after finishing → back to a play button
        if (phaseRef.current === "done" && window.scrollY < maxY() - 8) {
          setBoth("idle");
        }
      });
    };
    drawProgress();
    window.addEventListener("scroll", onChange, { passive: true });
    window.addEventListener("resize", onChange);
    window.addEventListener("load", onChange);
    return () => {
      window.removeEventListener("scroll", onChange);
      window.removeEventListener("resize", onChange);
      window.removeEventListener("load", onChange);
    };
  }, [drawProgress, setBoth]);

  // --- hand control back the moment the visitor scrolls themselves ---------
  useEffect(() => {
    const stop = () => {
      if (phaseRef.current === "playing") setBoth("idle");
    };
    const fromOurUi = (e: Event) => {
      const t = e.target as HTMLElement | null;
      return !!(t?.closest && t.closest("[data-autoplay]"));
    };

    const onWheel = () => stop();
    const onTouch = () => stop();
    const onKey = (e: KeyboardEvent) => {
      if (!SCROLL_KEYS.has(e.key)) return;
      if (fromOurUi(e)) return;
      stop();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (fromOurUi(e)) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("a, button, [role='dialog']")) stop();
    };

    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchmove", onTouch, { passive: true });
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchmove", onTouch);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [setBoth]);

  const toggle = () => {
    if (phaseRef.current === "playing") {
      setBoth("idle");
      return;
    }
    // replay from the beginning once we've reached the end
    if (window.scrollY >= maxY() - 2) window.scrollTo(0, 0);
    last.current = performance.now();
    carry.current = 0;
    setBoth("playing");
  };

  const playing = phase === "playing";

  return (
    <div data-autoplay className="autoplay-in fixed bottom-6 right-5 z-[98] md:bottom-8 md:right-8">
      <button
        ref={btn}
        type="button"
        onClick={toggle}
        aria-pressed={playing}
        aria-label={
          playing
            ? "Pause the slow auto-scroll"
            : phase === "done"
              ? "Replay the site from the top"
              : "Play: slowly scroll through the whole site"
        }
        title={
          playing
            ? "Pause"
            : phase === "done"
              ? "Replay from the top"
              : "Auto-scroll slowly"
        }
        className="group relative grid h-11 w-11 place-items-center rounded-full border border-paper/20 bg-ink/45 text-paper/75 backdrop-blur-[2px] transition-[color,border-color,transform] duration-300 hover:border-amber hover:text-amber focus-visible:border-amber focus-visible:text-amber active:scale-95 md:h-12 md:w-12"
      >
        {/* progress ring */}
        <svg
          viewBox="0 0 44 44"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
        >
          <circle
            ref={ring}
            cx="22"
            cy="22"
            r="20.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            strokeLinecap="round"
            className="text-amber/90"
            style={{ strokeDasharray: 128.8, strokeDashoffset: 128.8 }}
          />
        </svg>

        <span className="relative block h-3 w-3">
          {playing ? (
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="currentColor">
              <rect x="2.4" y="1.2" width="2.4" height="9.6" rx="0.6" />
              <rect x="7.2" y="1.2" width="2.4" height="9.6" rx="0.6" />
            </svg>
          ) : phase === "done" ? (
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M2 4.6a4.2 4.2 0 1 1-.3 2.6" />
              <path d="M2.2 1.4v3.1h3.1" />
            </svg>
          ) : (
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="currentColor">
              <path d="M3 1.3c0-.5.55-.8.97-.53l6.4 4.2a.62.62 0 0 1 0 1.06l-6.4 4.2A.62.62 0 0 1 3 10.7V1.3Z" />
            </svg>
          )}
        </span>
      </button>

      <span className="sr-only" role="status" aria-live="polite">
        {playing
          ? "Auto-scrolling. Press the button again, or scroll, to stop."
          : phase === "done"
            ? "Reached the end of the page."
            : ""}
      </span>
    </div>
  );
}
