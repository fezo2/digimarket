"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

// A horizontal row that never leaves an item awkwardly cut off:
// - edges that hide more items fade out, so a cut item reads as "more here";
// - arrow buttons (on screens with a mouse) page through the row;
// - with `auto`, the row drifts on its own and loops, pausing while people
//   hover, touch or focus it, and staying still for reduced motion.
// It stays a normal scroll row, so swiping always works.
export function AutoScrollRow({
  children,
  auto = true,
  className = "-mx-4 px-4 pb-1",
  gapClassName = "gap-3",
  speed = 30, // pixels per second
  label,
}: {
  children: ReactNode;
  auto?: boolean;
  className?: string;
  gapClassName?: string;
  speed?: number;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const resumeAt = useRef(0);
  const [overflows, setOverflows] = useState(false);
  const [loop, setLoop] = useState(false);
  // Which physical sides still hide items.
  const [edges, setEdges] = useState({ left: false, right: false });

  const rtl = () => !!ref.current && getComputedStyle(ref.current).direction === "rtl";

  const measureEdges = useCallback(() => {
    const row = ref.current;
    if (!row) return;
    const max = row.scrollWidth - row.clientWidth;
    const pos = Math.abs(row.scrollLeft); // distance from the start edge
    const startSide = max > 1 && pos > 1;
    const endSide = max > 1 && pos < max - 1;
    const isRtl = rtl();
    const left = isRtl ? endSide : startSide;
    const right = isRtl ? startSide : endSide;
    setEdges((e) => (e.left === left && e.right === right ? e : { left, right }));
  }, []);

  // Does the row hold more than it shows?
  useEffect(() => {
    const row = ref.current;
    const items = copyRef.current;
    if (!row || !items) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const check = () => {
      const more = items.scrollWidth > row.clientWidth + 8;
      setOverflows(more);
      setLoop(auto && more && !reduce.matches);
      measureEdges();
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(row);
    ro.observe(items);
    reduce.addEventListener("change", check);
    row.addEventListener("scroll", measureEdges, { passive: true });
    return () => {
      ro.disconnect();
      reduce.removeEventListener("change", check);
      row.removeEventListener("scroll", measureEdges);
    };
  }, [auto, measureEdges]);

  // The drift.
  useEffect(() => {
    const row = ref.current;
    const items = copyRef.current;
    if (!loop || !row || !items) return;
    const dir = rtl() ? -1 : 1; // in RTL scrollLeft runs from 0 down
    let paused = false;
    let last = 0;
    let carry = 0;
    let frame = 0;

    const hold = () => {
      paused = true;
    };
    const release = () => {
      paused = false;
      resumeAt.current = Math.max(resumeAt.current, performance.now() + 2500);
    };

    const step = (now: number) => {
      const dt = last ? Math.min(now - last, 100) : 0;
      last = now;
      if (!paused && now >= resumeAt.current && !document.hidden) {
        carry += (speed * dt) / 1000;
        const whole = Math.floor(carry);
        if (whole > 0) {
          carry -= whole;
          row.scrollLeft += dir * whole;
        }
      }
      // Past one full copy: jump back a copy, which looks identical.
      const span = items.offsetWidth;
      if (span > 0 && Math.abs(row.scrollLeft) >= span) row.scrollLeft -= dir * span;
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);

    row.addEventListener("pointerenter", hold);
    row.addEventListener("pointerleave", release);
    row.addEventListener("touchstart", hold, { passive: true });
    row.addEventListener("touchend", release);
    row.addEventListener("focusin", hold);
    row.addEventListener("focusout", release);
    return () => {
      cancelAnimationFrame(frame);
      row.removeEventListener("pointerenter", hold);
      row.removeEventListener("pointerleave", release);
      row.removeEventListener("touchstart", hold);
      row.removeEventListener("touchend", release);
      row.removeEventListener("focusin", hold);
      row.removeEventListener("focusout", release);
    };
  }, [loop, speed]);

  // Arrow buttons: move most of a screen toward that physical side.
  const page = (side: "left" | "right") => {
    const row = ref.current;
    const items = copyRef.current;
    if (!row || !items) return;
    resumeAt.current = performance.now() + 5000;
    const delta = row.clientWidth * 0.8 * (side === "left" ? -1 : 1);
    // Looping and already at the start: step one copy in first so there is
    // room to go back.
    if (loop) {
      const dir = rtl() ? -1 : 1;
      const towardStart = Math.sign(delta) !== dir;
      if (towardStart && Math.abs(row.scrollLeft) < Math.abs(delta)) row.scrollLeft += dir * items.offsetWidth;
    }
    row.scrollBy({ left: delta, behavior: "smooth" });
  };

  const fade = 40;
  const mask = `linear-gradient(to right, transparent 0, #000 ${edges.left ? fade : 0}px, #000 calc(100% - ${edges.right ? fade : 0}px), transparent 100%)`;

  return (
    <div className="group/row relative">
      <div
        ref={ref}
        aria-label={label}
        className={`no-scrollbar overflow-x-auto ${className}`}
        style={overflows ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
      >
        <div className="flex w-max">
          <div ref={copyRef} className={`flex ${gapClassName} ${loop ? "pe-3" : ""}`}>
            {children}
          </div>
          {loop && (
            <div aria-hidden inert className={`flex ${gapClassName} pe-3`}>
              {children}
            </div>
          )}
        </div>
      </div>
      {overflows &&
        (["left", "right"] as const).map((side) =>
          edges[side] ? (
            <button
              key={side}
              type="button"
              onClick={() => page(side)}
              aria-label={side === "left" ? "←" : "→"}
              tabIndex={-1}
              className={`absolute top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 opacity-0 shadow-md transition group-hover/row:opacity-100 hover:text-brand-600 pointer-fine:flex ${
                side === "left" ? "left-0" : "right-0"
              }`}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden>
                <path d={side === "left" ? "m15 6-6 6 6 6" : "m9 6 6 6-6 6"} />
              </svg>
            </button>
          ) : null,
        )}
    </div>
  );
}
