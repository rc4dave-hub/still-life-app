/**
 * Procedural surfaces for the canvas renderer.
 * Patterns are built once in memory. No third-party image files are shipped.
 */

import { prefersTouch } from "./platform";

export type VisualTier = "low" | "high";

let tier: VisualTier | null = null;
const patterns = new Map<string, CanvasPattern>();
const gaps: number[] = [];
let pace60 = false;
let ease = 2;

export function visualTier(): VisualTier {
  if (tier) return tier;
  if (typeof navigator === "undefined") {
    tier = "high";
    return tier;
  }
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (typeof mem === "number") {
    tier = mem <= 4 ? "low" : "high";
    return tier;
  }
  const cores = navigator.hardwareConcurrency ?? 8;
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  tier = coarse && cores <= 4 ? "low" : "high";
  return tier;
}

/** Cap backing-store resolution. Low-memory devices stay near 1x. */
export function visualDpr(deviceDpr: number): number {
  const mem =
    typeof navigator === "undefined"
      ? undefined
      : (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  let cap = 2;
  if (visualTier() === "low") cap = typeof mem === "number" && mem <= 2 ? 1 : 1.25;
  else if (prefersTouch()) cap = ease;
  const dpr = deviceDpr > 0 ? deviceDpr : 1;
  return Math.min(cap, dpr);
}

export function smoothingQuality(): ImageSmoothingQuality {
  return visualTier() === "low" ? "low" : "high";
}

/**
 * Phones present on a 60 Hz cadence when a 120 Hz panel is dropping frames.
 * Returns the minimum milliseconds between paints, or 0 to paint every callback.
 */
export function frameIntervalMs(): number {
  return pace60 ? 15 : 0;
}

/**
 * Watch presentation gaps. A 120 Hz panel that cannot finish a frame shows a
 * mix of short callbacks and skipped vsyncs; lock paints to 60 Hz so motion
 * stays even. If 60 Hz still will not hold, step the resolution cap down once.
 * Returns true when the canvas backing store should be resized.
 */
export function noteFrameGap(ms: number): boolean {
  if (!prefersTouch() || visualTier() === "low") return false;
  if (ms > 48) return false;
  gaps.push(ms);
  if (gaps.length > 72) gaps.shift();
  if (gaps.length < 36) return false;
  let under = 0;
  let over = 0;
  let sum = 0;
  for (const g of gaps) {
    sum += g;
    if (g < 11) under += 1;
    if (g > 18) over += 1;
  }
  const n = gaps.length;
  const avg = sum / n;
  if (under > n * 0.35 && over > n * 0.12) pace60 = true;
  if (pace60 && avg > 22 && ease > 1.25) {
    ease = ease <= 1.5 ? 1.25 : 1.5;
    gaps.length = 0;
    return true;
  }
  return false;
}

function hash2(x: number, y: number): number {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function rgb(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}

function makeCanvas(
  w: number,
  h: number,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d");
  return { canvas, ctx };
}

function grit(ctx: CanvasRenderingContext2D, w: number, h: number, amp: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const n = (hash2(x >> 1, y >> 1) - 0.5) * amp;
      d[i] = Math.max(0, Math.min(255, d[i]! + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1]! + n * 0.92));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2]! + n * 0.8));
    }
  }
  ctx.putImageData(img, 0, 0);
}

function asPattern(canvas: HTMLCanvasElement): CanvasPattern {
  const ctx = canvas.getContext("2d");
  const pattern = ctx?.createPattern(canvas, "repeat");
  if (!pattern) throw new Error("pattern");
  return pattern;
}

function hardwood(): CanvasPattern {
  const w = 192;
  const h = 96;
  const plank = 24;
  const { canvas, ctx } = makeCanvas(w, h);
  for (let i = 0; i < h / plank; i += 1) {
    const y = i * plank;
    const tint = (hash2(i, 3) - 0.5) * 22;
    ctx.fillStyle = rgb(112 + tint, 74 + tint * 0.55, 46 + tint * 0.25);
    ctx.fillRect(0, y, w, plank);
    ctx.strokeStyle = "rgba(48,26,12,0.28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 0; k < 3; k += 1) {
      const gy = y + 5 + hash2(i, k + 4) * (plank - 10);
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy + (hash2(i, k + 11) - 0.5) * 1.5);
    }
    ctx.stroke();
    ctx.fillStyle = "rgba(28,14,8,0.55)";
    ctx.fillRect(0, y + plank - 2, w, 2);
    const joint = Math.floor(hash2(i, 9) * (w - 4));
    ctx.fillRect(joint, y, 2, plank - 2);
    ctx.fillStyle = "rgba(255,226,196,0.09)";
    ctx.fillRect(0, y, w, 1);
  }
  for (let k = 0; k < 5; k += 1) {
    ctx.fillStyle = "rgba(62,32,16,0.4)";
    ctx.beginPath();
    ctx.ellipse(hash2(k, 2) * w, hash2(k, 6) * h, 5, 3, hash2(k, 1) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  grit(ctx, w, h, 14);
  return asPattern(canvas);
}

function concrete(base: [number, number, number], stains: string): CanvasPattern {
  const w = 128;
  const h = 128;
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.fillStyle = rgb(base[0], base[1], base[2]);
  ctx.fillRect(0, 0, w, h);
  grit(ctx, w, h, 12);
  ctx.fillStyle = stains;
  ctx.beginPath();
  ctx.ellipse(w * 0.32, h * 0.58, 14, 7, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.04)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.35);
  ctx.lineTo(w, h * 0.48);
  ctx.moveTo(0, h * 0.72);
  ctx.lineTo(w, h * 0.66);
  ctx.stroke();
  return asPattern(canvas);
}

function carpet(): CanvasPattern {
  const w = 64;
  const h = 64;
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.fillStyle = rgb(74, 86, 94);
  ctx.fillRect(0, 0, w, h);
  grit(ctx, w, h, 12);
  ctx.strokeStyle = "rgba(255,255,255,0.04)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const y = (i + 0.5) * (h / 8);
    ctx.moveTo(0, y);
    ctx.lineTo(w, y + 1);
  }
  ctx.stroke();
  return asPattern(canvas);
}

function stone(): CanvasPattern {
  const s = 48;
  const { canvas, ctx } = makeCanvas(s, s);
  ctx.fillStyle = rgb(58, 56, 50);
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = rgb(108, 104, 94);
  ctx.fillRect(2, 2, s - 4, s - 4);
  grit(ctx, s, s, 16);
  ctx.strokeStyle = "rgba(255,248,236,0.06)";
  ctx.strokeRect(3.5, 3.5, s - 7, s - 7);
  return asPattern(canvas);
}

function plaster(): CanvasPattern {
  const s = 64;
  const { canvas, ctx } = makeCanvas(s, s);
  ctx.fillStyle = rgb(62, 56, 52);
  ctx.fillRect(0, 0, s, s);
  grit(ctx, s, s, 12);
  return asPattern(canvas);
}

function drywall(): CanvasPattern {
  const s = 48;
  const { canvas, ctx } = makeCanvas(s, s);
  ctx.fillStyle = rgb(54, 58, 64);
  ctx.fillRect(0, 0, s, s);
  grit(ctx, s, s, 8);
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.fillRect(0, 0, 1, s);
  return asPattern(canvas);
}

function corrugated(): CanvasPattern {
  const s = 48;
  const { canvas, ctx } = makeCanvas(s, s);
  for (let x = 0; x < s; x += 4) {
    const ridge = (x / 4) % 2 === 0;
    ctx.fillStyle = ridge ? rgb(78, 84, 90) : rgb(42, 46, 52);
    ctx.fillRect(x, 0, 4, s);
  }
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fillRect(0, 0, s, 2);
  return asPattern(canvas);
}

function brick(): CanvasPattern {
  const w = 48;
  const h = 48;
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.fillStyle = rgb(46, 40, 38);
  ctx.fillRect(0, 0, w, h);
  const course = 12;
  for (let row = 0; row < h / course; row += 1) {
    const y = row * course;
    const offset = row % 2 === 0 ? 0 : 12;
    for (let x = -24 + offset; x < w; x += 24) {
      ctx.fillStyle = rgb(92 + (hash2(x, row) - 0.5) * 16, 58, 50);
      ctx.fillRect(x + 1, y + 1, 22, course - 2);
    }
  }
  grit(ctx, w, h, 10);
  return asPattern(canvas);
}

function pattern(key: string, build: () => CanvasPattern): CanvasPattern {
  const hit = patterns.get(key);
  if (hit) return hit;
  const next = build();
  patterns.set(key, next);
  return next;
}

function floorPattern(area: string, hall: boolean): CanvasPattern {
  if (hall) return pattern("floor-hall", stone);
  if (area === "home") return pattern("floor-home", hardwood);
  if (area === "office") return pattern("floor-office", carpet);
  if (area === "industrial")
    return pattern("floor-industrial", () => concrete([78, 82, 86], "rgba(20,24,20,0.28)"));
  return pattern("floor-warehouse", () => concrete([118, 110, 98], "rgba(70,56,40,0.22)"));
}

function wallPattern(area: string): CanvasPattern {
  if (area === "home") return pattern("wall-home", plaster);
  if (area === "office") return pattern("wall-office", drywall);
  if (area === "industrial") return pattern("wall-industrial", brick);
  return pattern("wall-warehouse", corrugated);
}

const TRIM: Record<string, string> = {
  home: "#6b4a32",
  office: "#4c545c",
  industrial: "#3e444a",
  warehouse: "#6a5034",
};

interface BakeMap {
  cols: number;
  rows: number;
  seed: number;
  area: string;
  blocked: Uint8Array;
  zones: Uint8Array;
}

function blockedAt(map: BakeMap, c: number, r: number): boolean {
  if (c < 0 || r < 0 || c >= map.cols || r >= map.rows) return true;
  return map.blocked[r * map.cols + c] === 1;
}

export function paintMap(ctx: CanvasRenderingContext2D, map: BakeMap, tile: number) {
  for (let r = 0; r < map.rows; r += 1) {
    for (let c = 0; c < map.cols; c += 1) {
      const i = r * map.cols + c;
      const x = c * tile;
      const y = r * tile;
      if (map.blocked[i]) {
        ctx.fillStyle = wallPattern(map.area);
        ctx.fillRect(x, y, tile, tile);
        ctx.fillStyle = "rgba(255,248,240,0.1)";
        ctx.fillRect(x, y, tile, 6);
        ctx.fillStyle = "rgba(0,0,0,0.4)";
        ctx.fillRect(x, y + tile - 4, tile, 4);
        continue;
      }
      const hall = map.zones[i] === 0;
      ctx.fillStyle = floorPattern(map.area, hall);
      ctx.fillRect(x, y, tile, tile);
      if (
        !hall &&
        (map.area === "warehouse" || map.area === "industrial") &&
        (c % 4 === 0 || r % 4 === 0)
      ) {
        ctx.fillStyle = "rgba(0,0,0,0.2)";
        if (c % 4 === 0) ctx.fillRect(x, y, 2, tile);
        if (r % 4 === 0) ctx.fillRect(x, y, tile, 2);
      }
      if (hash2(c * 5 + map.seed, r * 9) > 0.94) {
        ctx.fillStyle = "rgba(0,0,0,0.1)";
        ctx.beginPath();
        ctx.ellipse(
          x + tile * 0.45,
          y + tile * 0.5,
          tile * 0.2,
          tile * 0.08,
          hash2(c, r) * 3,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      const trim = TRIM[map.area] ?? TRIM.warehouse!;
      const depth = 18;
      const sides: Array<"n" | "s" | "e" | "w"> = [];
      if (blockedAt(map, c, r - 1)) sides.push("n");
      if (blockedAt(map, c, r + 1)) sides.push("s");
      if (blockedAt(map, c - 1, r)) sides.push("w");
      if (blockedAt(map, c + 1, r)) sides.push("e");
      for (const side of sides) {
        let gx = x;
        let gy = y;
        let gw = tile;
        let gh = tile;
        let x0 = x;
        let y0 = y;
        let x1 = x;
        let y1 = y;
        if (side === "n") {
          gh = depth;
          y1 = y + depth;
        } else if (side === "s") {
          gy = y + tile - depth;
          gh = depth;
          y0 = y + tile;
          y1 = y + tile - depth;
        } else if (side === "w") {
          gw = depth;
          x1 = x + depth;
        } else {
          gx = x + tile - depth;
          gw = depth;
          x0 = x + tile;
          x1 = x + tile - depth;
        }
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, "rgba(0,0,0,0.5)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(gx, gy, gw, gh);
        ctx.fillStyle = trim;
        const t = 5;
        if (side === "n") ctx.fillRect(x, y, tile, t);
        if (side === "s") ctx.fillRect(x, y + tile - t, tile, t);
        if (side === "w") ctx.fillRect(x, y, t, tile);
        if (side === "e") ctx.fillRect(x + tile - t, y, tile, t);
      }
    }
  }
  const worldW = map.cols * tile;
  const worldH = map.rows * tile;
  const glow = ctx.createRadialGradient(
    worldW / 2,
    worldH / 2,
    tile * 2,
    worldW / 2,
    worldH / 2,
    Math.max(worldW, worldH) * 0.55,
  );
  glow.addColorStop(0, "rgba(255,236,214,0.07)");
  glow.addColorStop(0.5, "rgba(0,0,0,0)");
  glow.addColorStop(1, "rgba(0,0,0,0.14)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, worldW, worldH);
}

