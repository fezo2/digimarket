import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
// Explicit so the JSX also renders outside Next (tests run it through tsx).
import React from "react";

// Product picture for an auto-added supplier product, in the same style as
// the hand-made cloudcart images: brand colour gradient, a thin rounded
// frame, the brand, a short subtitle, an "INSTANT DELIVERY 24/7" pill and
// the store name. 800×800 PNG.

const W = 800;
const FONT_DIR = path.join(process.cwd(), "src/lib/fonts");
let fonts: Promise<[Buffer, Buffer]> | null = null;
const loadFonts = () =>
  (fonts ??= Promise.all([
    readFile(path.join(FONT_DIR, "Inter-Bold.otf")),
    readFile(path.join(FONT_DIR, "Inter-SemiBold.otf")),
  ]));

const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const css = ([r, g, b]: number[]) => `rgb(${r}, ${g}, ${b})`;
const lum = ([r, g, b]: number[]) => 0.299 * r + 0.587 * g + 0.114 * b;

export function safeColor(color: string | null | undefined) {
  return /^#[0-9a-f]{6}$/i.test(color ?? "") ? color!.toLowerCase() : null;
}

// A stable colour for a brand without a known one.
const PALETTE = ["#4d6bfe", "#d97757", "#10a37f", "#e20a17", "#a259ff", "#0696d7", "#ff6a00", "#1e7b85"];
export function fallbackColor(brand: string) {
  let h = 0;
  for (const c of brand) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

// Approximate Inter width, to shrink long text to fit like the Python
// generator did (it measured each string).
function fitSize(text: string, maxWidth: number, start: number, bold: boolean) {
  const per = bold ? 0.55 : 0.52;
  let size = start;
  while (size > 20 && text.length * size * per > maxWidth) size -= 2;
  return size;
}

// Keep only what the Latin font can draw.
const latin = (s: string, max: number) =>
  s.replace(/[^\x20-\x7E·]/g, "").replace(/\s+/g, " ").trim().slice(0, max);

export async function renderSupplierImage(input: {
  brand: string;
  subtitle: string;
  color: string;
  store?: string;
}) {
  const brand = latin(input.brand, 28) || "Digital";
  const subtitle = latin(input.subtitle, 40);
  const base = rgb(safeColor(input.color) ?? fallbackColor(brand));
  const dark = base.map((v) => Math.max(0, Math.round(v * 0.55)));
  const light = lum(base) > 170;
  const fg = light ? [20, 20, 20] : [255, 255, 255];
  const soft = light ? [60, 60, 60] : [235, 235, 245];
  const pillText = light ? [255, 255, 255] : base;
  const [bold, semi] = await loadFonts();
  const res = new ImageResponse(
    (
      <div
        style={{
          width: W,
          height: W,
          display: "flex",
          position: "relative",
          background: `linear-gradient(180deg, ${css(base)}, ${css(dark)})`,
          fontFamily: "Inter",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 40,
            top: 40,
            width: W - 80,
            height: W - 80,
            border: `3px solid ${css(fg)}`,
            borderRadius: 36,
            display: "flex",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 260,
            width: W,
            height: 140,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: fitSize(brand, W - 160, 120, true),
            fontWeight: 700,
            color: css(fg),
          }}
        >
          {brand}
        </div>
        {subtitle && (
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 405,
              width: W,
              height: 70,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: fitSize(subtitle, W - 160, 52, false),
              fontWeight: 600,
              color: css(soft),
            }}
          >
            {subtitle}
          </div>
        )}
        <div
          style={{
            position: "absolute",
            left: (W - 470) / 2,
            top: 590,
            width: 470,
            height: 74,
            borderRadius: 37,
            background: css(fg),
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 30,
            fontWeight: 700,
            color: css(pillText),
          }}
        >
          INSTANT DELIVERY 24/7
        </div>
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 695,
            width: W,
            height: 40,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 26,
            fontWeight: 600,
            color: css(soft),
          }}
        >
          {latin(input.store ?? "CloudCart", 30)}
        </div>
      </div>
    ),
    {
      width: W,
      height: W,
      fonts: [
        { name: "Inter", data: bold, weight: 700, style: "normal" },
        { name: "Inter", data: semi, weight: 600, style: "normal" },
      ],
    },
  );
  return new Uint8Array(await res.arrayBuffer());
}
