"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

// A row that drifts on its own so the card cut off at the edge comes into
// view, and loops forever. It is still a normal scroll row: people can swipe
// or scroll it, and the drift stops while they hover, touch or focus it.
// When the row fits, or the visitor asked for reduced motion, it stays still.
export function AutoScrollRow({
  children,
  className = "",
  speed = 30, // pixels per second
}: {
  children: ReactNode;
  className?: string;
  speed?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const [loop, setLoop] = useState(false);

  // Loop only when the items are wider than the row.
  useEffect(() => {
    const row = ref.current;
    const items = copyRef.current;
    if (!row || !items) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const check = () => setLoop(!reduce.matches && items.scrollWidth > row.clientWidth + 8);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(row);
    reduce.addEventListener("change", check);
    return () => {
      ro.disconnect();
      reduce.removeEventListener("change", check);
    };
  }, []);

  useEffect(() => {
    const row = ref.current;
    const items = copyRef.current;
    if (!loop || !row || !items) return;
    // In right-to-left pages scrollLeft runs from 0 to negative numbers.
    const dir = getComputedStyle(row).direction === "rtl" ? -1 : 1;
    let paused = false;
    let resumeAt = 0;
    let last = 0;
    let carry = 0;
    let frame = 0;

    const hold = () => {
      paused = true;
    };
    const release = () => {
      paused = false;
      resumeAt = performance.now() + 2500;
    };

    const step = (now: number) => {
      const dt = last ? Math.min(now - last, 100) : 0;
      last = now;
      if (!paused && now >= resumeAt && !document.hidden) {
        carry += (speed * dt) / 1000;
        const whole = Math.floor(carry);
        if (whole > 0) {
          carry -= whole;
          row.scrollLeft += dir * whole;
        }
      }
      // One full copy wide: jump back by a copy, which looks identical.
      const span = items.offsetWidth;
      const pos = Math.abs(row.scrollLeft);
      if (span > 0 && pos >= span) row.scrollLeft -= dir * span;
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

  return (
    <div ref={ref} className={`no-scrollbar -mx-4 overflow-x-auto px-4 pb-1 ${className}`}>
      <div className="flex w-max">
        <div ref={copyRef} className="flex gap-3 pe-3">
          {children}
        </div>
        {loop && (
          <div aria-hidden inert className="flex gap-3 pe-3">
            {children}
          </div>
        )}
      </div>
    </div>
  );
}
