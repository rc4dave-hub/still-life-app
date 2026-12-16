import { visualTier } from "./materials";
import type { ObjKind } from "./types";

const wood = "#a56b3a";
const woodDark = "#6b4122";
const metal = "#a0a7ae";
const metalDark = "#5b646c";
const cloth = "#6e5448";
const cloth2 = "#3d5c55";
const leaf = "#2f8a52";
const cream = "#e4dece";
const paper = "#d4cebf";
const screen = "#8fd0c8";
const amber = "#e2a23a";
const ink = "#1a1c16";

function shift(hex: string, amt: number): string {
  const n = hex.slice(1);
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt)));
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}

function lit(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  if (!color.startsWith("#") || (color.length !== 7 && color.length !== 4)) {
    ctx.fillStyle = color;
    return;
  }
  const g = ctx.createLinearGradient(x, y, x + w * 0.18, y + h);
  g.addColorStop(0, shift(color.length === 4 ? expandHex(color) : color, 48));
  g.addColorStop(0.42, color.length === 4 ? expandHex(color) : color);
  g.addColorStop(1, shift(color.length === 4 ? expandHex(color) : color, -36));
  ctx.fillStyle = g;
}

function expandHex(hex: string): string {
  if (hex.length !== 4) return hex;
  return `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
}

function fillRound(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: string,
) {
  lit(ctx, x, y, w, h, color);
  rr(ctx, x, y, w, h, r);
  ctx.fill();
}

function fillBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  lit(ctx, x, y, w, h, color);
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.fill();
}

function fillEllipse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
) {
  lit(ctx, x - rx, y - ry, rx * 2, ry * 2, color);
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function shadow(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const rx = Math.max(8, w * 0.38);
  const ry = Math.max(4, h * 0.14);
  const cy = y + h * 0.38;
  ctx.save();
  ctx.translate(x, cy);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, "rgba(0,0,0,0.4)");
  g.addColorStop(0.55, "rgba(0,0,0,0.16)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

function sw(w: number, h: number): number {
  return Math.max(1.35, Math.min(w, h) * 0.06);
}

function bevel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.strokeStyle = "rgba(255,246,228,0.55)";
  ctx.lineWidth = Math.max(1, Math.min(w, h) * 0.045);
  ctx.beginPath();
  ctx.moveTo(x + w * 0.08, y + h * 0.82);
  ctx.lineTo(x + w * 0.08, y + h * 0.12);
  ctx.lineTo(x + w * 0.88, y + h * 0.12);
  ctx.stroke();
  ctx.strokeStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.moveTo(x + w * 0.14, y + h * 0.9);
  ctx.lineTo(x + w * 0.92, y + h * 0.9);
  ctx.lineTo(x + w * 0.92, y + h * 0.2);
  ctx.stroke();
  ctx.restore();
}

function paintObject(
  ctx: CanvasRenderingContext2D,
  kind: ObjKind,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  shadow(ctx, x, y, w, h);
  const l = x - w / 2;
  const t = y - h / 2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  switch (kind) {
    case "crate": {
      fillRound(ctx, l, t, w, h, 4, wood);
      bevel(ctx, l, t, w, h);
      ctx.strokeStyle = woodDark;
      ctx.lineWidth = sw(w, h);
      ctx.strokeRect(l + w * 0.08, t + h * 0.08, w * 0.84, h * 0.84);
      ctx.beginPath();
      ctx.moveTo(l + w * 0.16, t + h * 0.16);
      ctx.lineTo(l + w * 0.84, t + h * 0.84);
      ctx.moveTo(l + w * 0.84, t + h * 0.16);
      ctx.lineTo(l + w * 0.16, t + h * 0.84);
      ctx.moveTo(l + w * 0.5, t + h * 0.1);
      ctx.lineTo(l + w * 0.5, t + h * 0.9);
      ctx.stroke();
      ctx.fillStyle = "#e7c07a";
      for (const [nx, ny] of [
        [0.18, 0.18],
        [0.82, 0.18],
        [0.18, 0.82],
        [0.82, 0.82],
      ]) {
        ctx.beginPath();
        ctx.arc(l + w * nx, t + h * ny, Math.max(1.2, Math.min(w, h) * 0.045), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "barrel":
    case "drum": {
      const hoop = kind === "drum" ? "#c9a24a" : "#4a2a18";
      fillEllipse(ctx, x, y, w * 0.46, h * 0.46, kind === "drum" ? "#3e4650" : "#8d4d32");
      ctx.strokeStyle = hoop;
      ctx.lineWidth = sw(w, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(x, y - h * 0.16, w * 0.4, h * 0.1, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(x, y + h * 0.16, w * 0.4, h * 0.1, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (kind === "drum") {
        ctx.strokeStyle = "#d24a2a";
        ctx.lineWidth = Math.max(2, h * 0.08);
        ctx.beginPath();
        ctx.moveTo(l + w * 0.22, t + h * 0.28);
        ctx.lineTo(l + w * 0.78, t + h * 0.72);
        ctx.moveTo(l + w * 0.78, t + h * 0.28);
        ctx.lineTo(l + w * 0.22, t + h * 0.72);
        ctx.stroke();
      } else {
        ctx.strokeStyle = "rgba(255,220,180,0.45)";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        for (let i = 0; i < 5; i += 1) {
          const a = -0.9 + i * 0.45;
          ctx.moveTo(x + Math.cos(a) * w * 0.08, y + Math.sin(a) * h * 0.08);
          ctx.lineTo(x + Math.cos(a) * w * 0.4, y + Math.sin(a) * h * 0.4);
        }
        ctx.stroke();
      }
      break;
    }
    case "pallet": {
      fillRound(ctx, l, t + h * 0.72, w * 0.18, h * 0.22, 2, "#6b4424");
      fillRound(ctx, l + w * 0.41, t + h * 0.72, w * 0.18, h * 0.22, 2, "#6b4424");
      fillRound(ctx, l + w * 0.8, t + h * 0.72, w * 0.18, h * 0.22, 2, "#6b4424");
      for (let i = 0; i < 5; i += 1) {
        fillRound(ctx, l + 1, t + i * ((h * 0.7) / 5) + 1, w - 2, (h * 0.7) / 5 - 2, 1, "#c49255");
      }
      ctx.strokeStyle = woodDark;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(l + 1, t + 1, w - 2, h * 0.68);
      break;
    }
    case "pipes": {
      const colors = ["#c5ccd2", "#8d98a2", "#e0b15a"];
      for (let i = 0; i < 3; i += 1) {
        const yy = t + h * (0.22 + i * 0.26);
        ctx.strokeStyle = colors[i]!;
        ctx.lineWidth = Math.max(4, h * 0.16);
        ctx.beginPath();
        ctx.moveTo(l + w * 0.06, yy);
        ctx.lineTo(l + w * 0.94, yy);
        ctx.stroke();
        ctx.strokeStyle = "#2c3238";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(l + w * 0.06, yy);
        ctx.lineTo(l + w * 0.94, yy);
        ctx.stroke();
        ctx.fillStyle = "#d7dde2";
        rr(ctx, l, yy - h * 0.12, w * 0.08, h * 0.24, 1);
        ctx.fill();
        rr(ctx, l + w * 0.92, yy - h * 0.12, w * 0.08, h * 0.24, 1);
        ctx.fill();
      }
      break;
    }
    case "generator":
    case "press": {
      fillRound(ctx, l, t + 6, w, h - 6, 4, kind === "press" ? "#3c4148" : "#4a5158");
      ctx.fillStyle = amber;
      rr(ctx, l + 8, t + 12, 14, 10, 2);
      ctx.fill();
      ctx.fillStyle = metal;
      rr(ctx, l + w * 0.45, t, w * 0.2, 14, 2);
      ctx.fill();
      break;
    }
    case "forklift": {
      fillRound(ctx, l + w * 0.28, t + 8, w * 0.62, h - 16, 6, "#c4543c");
      ctx.fillStyle = "#2a2e32";
      rr(ctx, l, t + 4, 10, h - 10, 2);
      ctx.fill();
      ctx.fillStyle = amber;
      rr(ctx, l + 4, t + 8, 8, 8, 2);
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(l + w * 0.42, t + h - 6, 6, 0, Math.PI * 2);
      ctx.arc(l + w * 0.78, t + h - 6, 6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "lamp": {
      ctx.strokeStyle = metalDark;
      ctx.lineWidth = Math.max(2, w * 0.08);
      ctx.beginPath();
      ctx.moveTo(x, t + h * 0.98);
      ctx.lineTo(x, t + h * 0.32);
      ctx.stroke();
      ctx.fillStyle = "#2a2e32";
      ctx.beginPath();
      ctx.ellipse(x, t + h * 0.96, w * 0.28, h * 0.06, 0, 0, Math.PI * 2);
      ctx.fill();
      lit(ctx, l, t, w, h, cream);
      ctx.beginPath();
      ctx.moveTo(x - w * 0.42, t + h * 0.38);
      ctx.lineTo(x + w * 0.42, t + h * 0.38);
      ctx.lineTo(x + w * 0.22, t + h * 0.04);
      ctx.lineTo(x - w * 0.22, t + h * 0.04);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = woodDark;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = amber;
      ctx.beginPath();
      ctx.arc(x, t + h * 0.42, Math.max(2, w * 0.1), 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "plant": {
      fillRound(ctx, x - w * 0.22, t + h * 0.62, w * 0.44, h * 0.32, 3, "#6b3d2a");
      ctx.fillStyle = "#8d5338";
      ctx.fillRect(x - w * 0.26, t + h * 0.58, w * 0.52, h * 0.08);
      fillEllipse(ctx, x, t + h * 0.34, w * 0.28, h * 0.28, "#1f6b3d");
      lit(ctx, x - w * 0.44, t + h * 0.22, w * 0.44, h * 0.4, leaf);
      ctx.beginPath();
      ctx.ellipse(x - w * 0.22, t + h * 0.42, w * 0.22, h * 0.2, -0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3cb36a";
      ctx.beginPath();
      ctx.ellipse(x + w * 0.2, t + h * 0.38, w * 0.2, h * 0.18, 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#145c34";
      ctx.beginPath();
      ctx.ellipse(x + w * 0.02, t + h * 0.22, w * 0.14, h * 0.2, 0.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "tv": {
      fillRound(ctx, l, t, w, h * 0.78, 4, "#1c2024");
      fillRound(ctx, l + w * 0.05, t + h * 0.08, w * 0.9, h * 0.6, 2, "#16342f");
      fillRound(ctx, l + w * 0.08, t + h * 0.12, w * 0.84, h * 0.5, 2, screen);
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.fillRect(l + w * 0.14, t + h * 0.18, w * 0.18, h * 0.08);
      ctx.fillStyle = metalDark;
      rr(ctx, x - w * 0.06, t + h * 0.76, w * 0.12, h * 0.12, 1);
      ctx.fill();
      ctx.fillStyle = "#121416";
      rr(ctx, x - w * 0.22, t + h * 0.88, w * 0.44, h * 0.1, 2);
      ctx.fill();
      break;
    }
    case "dining":
    case "conference":
    case "desk": {
      ctx.fillStyle = woodDark;
      const leg = Math.max(3, w * 0.05);
      ctx.fillRect(l + w * 0.08, t + h * 0.15, leg, h * 0.75);
      ctx.fillRect(l + w * 0.88, t + h * 0.15, leg, h * 0.75);
      fillRound(
        ctx,
        l,
        t + h * 0.12,
        w,
        h * 0.62,
        kind === "conference" ? Math.min(18, h * 0.3) : 6,
        kind === "desk" ? "#c8bba4" : kind === "conference" ? "#8d5a32" : wood,
      );
      bevel(ctx, l, t + h * 0.12, w, h * 0.62);
      if (kind === "desk") {
        ctx.fillStyle = "#243038";
        rr(ctx, x - w * 0.16, t + h * 0.22, w * 0.32, h * 0.28, 2);
        ctx.fill();
        ctx.fillStyle = screen;
        rr(ctx, x - w * 0.13, t + h * 0.26, w * 0.26, h * 0.18, 1);
        ctx.fill();
      }
      if (kind === "dining") {
        ctx.fillStyle = cream;
        ctx.beginPath();
        ctx.ellipse(x, y, w * 0.12, h * 0.1, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "fridge":
    case "walkin": {
      fillRound(ctx, l, t, w, h, 5, kind === "walkin" ? "#c5d0d4" : "#e7e4da");
      bevel(ctx, l, t, w, h);
      ctx.strokeStyle = "#9a9588";
      ctx.lineWidth = sw(w, h) * 0.7;
      ctx.beginPath();
      ctx.moveTo(l + w * 0.08, y);
      ctx.lineTo(l + w * 0.92, y);
      ctx.stroke();
      ctx.fillStyle = metalDark;
      rr(ctx, l + w * 0.84, t + h * 0.16, w * 0.06, h * 0.22, 2);
      ctx.fill();
      rr(ctx, l + w * 0.84, t + h * 0.62, w * 0.06, h * 0.22, 2);
      ctx.fill();
      ctx.fillStyle = kind === "walkin" ? "#7eb8c4" : "#bfc6c2";
      rr(ctx, l + w * 0.1, t + h * 0.08, w * 0.28, h * 0.08, 2);
      ctx.fill();
      break;
    }
    case "armchair": {
      fillRound(ctx, l, t + h * 0.18, w, h * 0.72, Math.min(10, w * 0.16), cloth);
      fillRound(ctx, l, t, w, h * 0.34, 8, "#4a342c");
      rr(ctx, l, t + h * 0.16, w * 0.18, h * 0.7, 6);
      ctx.fill();
      rr(ctx, l + w * 0.82, t + h * 0.16, w * 0.18, h * 0.7, 6);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      rr(ctx, l + w * 0.24, t + h * 0.4, w * 0.52, h * 0.36, 6);
      ctx.fill();
      ctx.fillStyle = "#2a1c16";
      rr(ctx, l + w * 0.12, t + h * 0.88, w * 0.12, h * 0.12, 2);
      ctx.fill();
      rr(ctx, l + w * 0.76, t + h * 0.88, w * 0.12, h * 0.12, 2);
      ctx.fill();
      break;
    }
    case "sofa": {
      ctx.fillStyle = "#243833";
      rr(ctx, l, t + h * 0.55, w * 0.08, h * 0.38, 2);
      ctx.fill();
      rr(ctx, l + w * 0.92, t + h * 0.55, w * 0.08, h * 0.38, 2);
      ctx.fill();
      fillRound(ctx, l, t + h * 0.08, w, h * 0.78, Math.min(12, h * 0.2), cloth2);
      bevel(ctx, l, t + h * 0.08, w, h * 0.78);
      ctx.fillStyle = "#1c2c28";
      rr(ctx, l, t, w, h * 0.28, 8);
      ctx.fill();
      rr(ctx, l, t + h * 0.08, w * 0.12, h * 0.7, 6);
      ctx.fill();
      rr(ctx, l + w * 0.88, t + h * 0.08, w * 0.12, h * 0.7, 6);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      const cushions = 3;
      const cw = (w * 0.72) / cushions;
      for (let i = 0; i < cushions; i += 1) {
        rr(ctx, l + w * 0.14 + i * cw, t + h * 0.34, cw - w * 0.03, h * 0.42, 6);
        ctx.fill();
      }
      break;
    }
    case "bed": {
      ctx.fillStyle = "#6a3a2c";
      rr(ctx, l, t, w, h * 0.16, 4);
      ctx.fill();
      fillRound(ctx, l, t + h * 0.1, w, h * 0.9, 8, "#d9d0c3");
      fillRound(ctx, l + w * 0.05, t + h * 0.32, w * 0.9, h * 0.6, 6, "#8e3d45");
      ctx.strokeStyle = "rgba(255,255,255,0.25)";
      ctx.lineWidth = Math.max(1.2, w * 0.02);
      ctx.beginPath();
      ctx.moveTo(l + w * 0.12, t + h * 0.48);
      ctx.quadraticCurveTo(x, t + h * 0.62, l + w * 0.88, t + h * 0.5);
      ctx.stroke();
      ctx.fillStyle = cream;
      rr(ctx, l + w * 0.08, t + h * 0.14, w * 0.36, h * 0.18, 4);
      ctx.fill();
      rr(ctx, l + w * 0.5, t + h * 0.14, w * 0.38, h * 0.18, 4);
      ctx.fill();
      ctx.fillStyle = "#cbb89a";
      rr(ctx, l + w * 0.12, t + h * 0.18, w * 0.28, h * 0.08, 3);
      ctx.fill();
      break;
    }
    case "produce":
    case "display": {
      fillRound(ctx, l, t + h * 0.35, w, h * 0.65, 4, wood);
      ctx.fillStyle = "#d4533a";
      ctx.beginPath();
      ctx.arc(x - 8, t + h * 0.32, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e2a23a";
      ctx.beginPath();
      ctx.arc(x + 6, t + h * 0.28, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = leaf;
      ctx.beginPath();
      ctx.arc(x, t + h * 0.4, 7, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "cart": {
      ctx.strokeStyle = metal;
      ctx.lineWidth = 3;
      ctx.strokeRect(l + 6, t + 8, w - 12, h - 20);
      ctx.beginPath();
      ctx.moveTo(l + 8, t + h - 8);
      ctx.lineTo(l + w - 6, t + h - 8);
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(l + 12, t + h - 6, 4, 0, Math.PI * 2);
      ctx.arc(l + w - 12, t + h - 6, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "shelf": {
      fillBox(ctx, l, t, w * 0.06, h, "#4e5854");
      fillBox(ctx, l + w * 0.94, t, w * 0.06, h, "#4e5854");
      for (let row = 0; row < 3; row += 1)
        fillBox(ctx, l, t + h * (0.08 + row * 0.32), w, h * 0.06, "#6a736e");
      const colors = ["#d4533a", "#e2a23a", "#3fbf9a", "#e4dece", "#6e8cae", "#c47d4a"];
      for (let i = 0; i < 6; i += 1) {
        const col = i % 3;
        const row = Math.floor(i / 3);
        ctx.fillStyle = colors[i]!;
        rr(ctx, l + w * (0.12 + col * 0.28), t + h * (0.16 + row * 0.32), w * 0.2, h * 0.18, 2);
        ctx.fill();
      }
      break;
    }
    case "checkout": {
      fillRound(ctx, l, t + 10, w, h - 10, 4, "#d7d2c6");
      ctx.fillStyle = "#2a2e28";
      rr(ctx, l + w * 0.15, t, w * 0.5, 16, 2);
      ctx.fill();
      ctx.fillStyle = screen;
      rr(ctx, l + w * 0.7, t + 14, 16, 12, 2);
      ctx.fill();
      break;
    }
    case "freezer": {
      fillRound(ctx, l, t, w, h, 6, "#d5e4ea");
      ctx.strokeStyle = "#8aa4b0";
      ctx.lineWidth = 2;
      ctx.strokeRect(l + 6, t + 6, w - 12, h - 12);
      ctx.fillStyle = "#3fbf9a";
      ctx.fillRect(l + 10, y - 2, w - 20, 4);
      break;
    }
    case "chair": {
      fillRound(ctx, x - w * 0.28, t + h * 0.02, w * 0.56, h * 0.42, 4, "#3a4046");
      fillEllipse(ctx, x, y + h * 0.08, w * 0.34, h * 0.22, "#2a3034");
      ctx.strokeStyle = metal;
      ctx.lineWidth = Math.max(1.5, w * 0.06);
      ctx.beginPath();
      ctx.moveTo(x, y + h * 0.16);
      ctx.lineTo(x, t + h * 0.78);
      ctx.moveTo(x - w * 0.22, t + h * 0.86);
      ctx.lineTo(x + w * 0.22, t + h * 0.86);
      ctx.stroke();
      ctx.fillStyle = ink;
      for (const [nx, ny] of [
        [-0.24, 0.4],
        [0.24, 0.4],
        [-0.24, -0.02],
        [0.24, -0.02],
      ]) {
        ctx.beginPath();
        ctx.arc(x + w * nx, y + h * ny, Math.max(1.6, w * 0.07), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "monitor": {
      fillRound(ctx, l + 4, t, w - 8, h - 10, 3, "#202428");
      fillRound(ctx, l + 8, t + 4, w - 16, h - 18, 2, screen);
      ctx.fillStyle = metalDark;
      rr(ctx, x - 4, t + h - 10, 8, 10, 1);
      ctx.fill();
      break;
    }
    case "cooler": {
      fillRound(ctx, l + 4, t + 10, w - 8, h - 10, 6, "#dfe7ea");
      ctx.fillStyle = "#7ec8e0";
      ctx.beginPath();
      ctx.arc(x, t + 8, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3fbf9a";
      rr(ctx, x - 3, t + h * 0.45, 6, 10, 2);
      ctx.fill();
      break;
    }
    case "cabinet": {
      fillRound(ctx, l, t, w, h, 3, "#8d9398");
      bevel(ctx, l, t, w, h);
      ctx.strokeStyle = "#5c656c";
      ctx.lineWidth = sw(w, h) * 0.55;
      ctx.beginPath();
      ctx.moveTo(l + w * 0.08, t + h / 3);
      ctx.lineTo(l + w * 0.92, t + h / 3);
      ctx.moveTo(l + w * 0.08, t + (2 * h) / 3);
      ctx.lineTo(l + w * 0.92, t + (2 * h) / 3);
      ctx.stroke();
      ctx.fillStyle = ink;
      for (const ny of [0.14, 0.48, 0.8]) {
        rr(ctx, l + w * 0.78, t + h * ny, w * 0.08, h * 0.08, 1);
        ctx.fill();
      }
      break;
    }
    case "copier": {
      fillRound(ctx, l, t + 8, w, h - 8, 4, paper);
      ctx.fillStyle = "#2c3134";
      rr(ctx, l + 6, t, w - 12, 14, 2);
      ctx.fill();
      ctx.fillStyle = "#3fbf9a";
      ctx.beginPath();
      ctx.arc(l + 14, t + h * 0.62, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "locker": {
      fillRound(ctx, l, t, w, h, 3, "#4e5962");
      ctx.strokeStyle = "#2c343b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, t + 4);
      ctx.lineTo(x, t + h - 4);
      ctx.stroke();
      ctx.fillStyle = amber;
      ctx.fillRect(x - 8, y - 3, 4, 8);
      ctx.fillRect(x + 4, y - 3, 4, 8);
      break;
    }
    case "tank": {
      fillEllipse(ctx, x, y, w * 0.42, h * 0.42, "#6d767c");
      ctx.strokeStyle = "#d0d5d8";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#3fbf9a";
      ctx.fillRect(x - 3, t + 6, 6, 10);
      break;
    }
    case "lathe": {
      fillRound(ctx, l, t + 8, w, h - 12, 4, "#3c4650");
      ctx.fillStyle = metal;
      ctx.beginPath();
      ctx.arc(l + 16, y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = amber;
      rr(ctx, l + w - 22, t + 12, 12, 8, 2);
      ctx.fill();
      break;
    }
    case "conveyor": {
      fillRound(ctx, l, t + 6, w, h - 10, 4, "#2f3438");
      ctx.strokeStyle = metal;
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i += 1) {
        ctx.beginPath();
        ctx.moveTo(l + 8 + i * ((w - 16) / 5), t + 10);
        ctx.lineTo(l + 8 + i * ((w - 16) / 5), t + h - 8);
        ctx.stroke();
      }
      break;
    }
    case "toolbox": {
      fillRound(ctx, l, t + 8, w, h - 8, 3, "#c4543c");
      ctx.strokeStyle = "#6b2418";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x - 8, t + 8);
      ctx.lineTo(x - 8, t + 2);
      ctx.lineTo(x + 8, t + 2);
      ctx.lineTo(x + 8, t + 8);
      ctx.stroke();
      break;
    }
    case "valve": {
      fillEllipse(ctx, x, y, Math.min(w, h) * 0.28, Math.min(w, h) * 0.28, "#8d949a");
      ctx.strokeStyle = "#d7dbe0";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.36, y);
      ctx.lineTo(x + w * 0.36, y);
      ctx.moveTo(x, y - h * 0.36);
      ctx.lineTo(x, y + h * 0.36);
      ctx.stroke();
      break;
    }
    case "dresser": {
      fillRound(ctx, l, t, w, h, 4, wood);
      bevel(ctx, l, t, w, h);
      ctx.strokeStyle = woodDark;
      ctx.lineWidth = sw(w, h) * 0.65;
      ctx.beginPath();
      ctx.moveTo(l + w * 0.08, t + h * 0.34);
      ctx.lineTo(l + w * 0.92, t + h * 0.34);
      ctx.moveTo(l + w * 0.08, t + h * 0.67);
      ctx.lineTo(l + w * 0.92, t + h * 0.67);
      ctx.stroke();
      ctx.fillStyle = amber;
      for (const ny of [0.2, 0.5, 0.82]) {
        rr(ctx, x - w * 0.08, t + h * ny, w * 0.16, h * 0.06, 1);
        ctx.fill();
      }
      break;
    }
    case "bookshelf": {
      fillRound(ctx, l, t, w, h, 3, "#5c381f");
      ctx.fillStyle = "#3d2414";
      ctx.fillRect(l, t, w * 0.08, h);
      ctx.fillRect(l + w * 0.92, t, w * 0.08, h);
      const tones = ["#d4533a", "#2f4f6e", "#e2a23a", "#3d5c55", "#f4efe4", "#6e3b4a"];
      for (let row = 0; row < 4; row += 1) {
        const top = t + h * (0.06 + row * 0.24);
        let cursor = l + w * 0.12;
        for (let i = 0; i < 4; i += 1) {
          const bw = w * (0.14 + ((row + i) % 3) * 0.04);
          ctx.fillStyle = tones[(row * 3 + i) % tones.length]!;
          rr(ctx, cursor, top, bw, h * 0.16, 1);
          ctx.fill();
          cursor += bw + w * 0.02;
        }
      }
      break;
    }
    case "nightstand": {
      fillRound(ctx, l, t + 6, w, h - 6, 3, "#cbb89a");
      ctx.fillStyle = "#f2efe4";
      ctx.beginPath();
      ctx.arc(x, t + 8, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "printer": {
      fillRound(ctx, l, t + 8, w, h - 8, 3, "#d9d5cc");
      ctx.fillStyle = "#2a2e32";
      rr(ctx, l + 4, t, w - 8, 10, 2);
      ctx.fill();
      ctx.fillStyle = paper;
      rr(ctx, l + 8, t + h * 0.45, w - 16, 6, 1);
      ctx.fill();
      break;
    }
    case "whiteboard": {
      fillRound(ctx, l, t, w, h, 2, "#f4f1e8");
      ctx.strokeStyle = "#8d9398";
      ctx.lineWidth = 3;
      ctx.strokeRect(l, t, w, h);
      ctx.strokeStyle = "#3f7cac";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(l + 8, y);
      ctx.lineTo(l + w * 0.55, y);
      ctx.stroke();
      break;
    }
    case "partition": {
      fillRound(ctx, l, t, w, h, 3, "#c5bfb2");
      ctx.fillStyle = "#8a8478";
      ctx.fillRect(l, t + h - 6, w, 6);
      break;
    }
    default:
      ctx.fillStyle = paper;
      rr(ctx, l, t, w, h, 4);
      ctx.fill();
  }
  decorate(ctx, kind, x, y, w, h);
}

function woodGrain(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  vertical = false,
) {
  if (w < 8 || h < 8) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = "rgba(62,30,12,0.4)";
  ctx.lineWidth = Math.max(0.8, Math.min(w, h) * 0.03);
  ctx.beginPath();
  const n = Math.max(3, Math.round((vertical ? w : h) / 8));
  for (let i = 1; i < n; i += 1) {
    const t = i / n;
    if (vertical) {
      const gx = x + t * w;
      ctx.moveTo(gx, y);
      ctx.lineTo(gx + (i % 2 === 0 ? 0.6 : -0.4), y + h);
    } else {
      const gy = y + t * h;
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w, gy + (i % 2 === 0 ? 0.5 : -0.35));
    }
  }
  ctx.stroke();
  ctx.restore();
}

function inkLines(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.strokeStyle = "rgba(40,24,12,0.7)";
  ctx.lineWidth = Math.max(0.7, h * 0.1);
  ctx.beginPath();
  ctx.moveTo(x + w * 0.12, y + h * 0.38);
  ctx.lineTo(x + w * 0.88, y + h * 0.38);
  ctx.moveTo(x + w * 0.12, y + h * 0.68);
  ctx.lineTo(x + w * 0.7, y + h * 0.68);
  ctx.stroke();
}

function plate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
) {
  ctx.fillStyle = fill;
  rr(ctx, x, y, w, h, Math.min(2, h / 3));
  ctx.fill();
  inkLines(ctx, x, y, w, h);
}

function screenFace(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = "rgba(255,255,255,0.34)";
  ctx.fillRect(x + w * 0.08, y + h * 0.1, w * 0.2, h * 0.14);
  ctx.fillStyle = "rgba(16,50,58,0.4)";
  ctx.fillRect(x, y + h * 0.62, w, h * 0.38);
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(x + w * 0.12, y + h * 0.7, w * 0.46, h * 0.08);
  ctx.restore();
}

function slots(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  count: number,
) {
  ctx.fillStyle = "rgba(12,14,16,0.55)";
  const gap = h / (count * 2);
  for (let i = 0; i < count; i += 1) {
    ctx.fillRect(x, y + i * gap * 2, w, Math.max(1.2, gap * 0.7));
  }
}

function decorate(
  ctx: CanvasRenderingContext2D,
  kind: ObjKind,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const l = x - w / 2;
  const t = y - h / 2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  switch (kind) {
    case "crate": {
      woodGrain(ctx, l + w * 0.1, t + h * 0.1, w * 0.8, h * 0.8);
      ctx.strokeStyle = "rgba(48,24,10,0.65)";
      ctx.lineWidth = Math.max(1.4, h * 0.045);
      ctx.beginPath();
      for (let i = 1; i <= 3; i += 1) {
        const gy = t + (i / 4) * h;
        ctx.moveTo(l + w * 0.1, gy);
        ctx.lineTo(l + w * 0.9, gy);
      }
      ctx.stroke();
      plate(ctx, l + w * 0.22, t + h * 0.62, w * 0.56, h * 0.2, "#e7d3a4");
      break;
    }
    case "barrel": {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x, y, w * 0.42, h * 0.42, 0, 0, Math.PI * 2);
      ctx.clip();
      woodGrain(ctx, l, t, w, h, true);
      ctx.strokeStyle = "rgba(255,220,180,0.7)";
      ctx.lineWidth = Math.max(1.4, w * 0.045);
      ctx.beginPath();
      ctx.ellipse(
        x - w * 0.06,
        y - h * 0.08,
        w * 0.2,
        h * 0.12,
        -0.5,
        Math.PI * 1.05,
        Math.PI * 1.75,
      );
      ctx.stroke();
      ctx.fillStyle = "#3a2416";
      ctx.beginPath();
      ctx.ellipse(x + w * 0.1, y, w * 0.055, h * 0.04, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
    case "drum": {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x, y, w * 0.42, h * 0.42, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      ctx.beginPath();
      ctx.ellipse(x - w * 0.1, y - h * 0.12, w * 0.16, h * 0.08, -0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#d24a2a";
      ctx.fillRect(l + w * 0.18, y - h * 0.04, w * 0.64, Math.max(2, h * 0.06));
      plate(ctx, l + w * 0.3, t + h * 0.58, w * 0.4, h * 0.16, "#d9d3c4");
      ctx.restore();
      break;
    }
    case "pallet": {
      woodGrain(ctx, l, t, w, h * 0.7);
      break;
    }
    case "pipes": {
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.lineWidth = Math.max(1, h * 0.035);
      ctx.beginPath();
      for (let i = 0; i < 3; i += 1) {
        const yy = t + h * (0.18 + i * 0.26);
        ctx.moveTo(l + w * 0.14, yy);
        ctx.lineTo(l + w * 0.86, yy);
      }
      ctx.stroke();
      break;
    }
    case "generator":
    case "press": {
      slots(ctx, l + w * 0.52, t + h * 0.28, w * 0.32, h * 0.4, 4);
      ctx.fillStyle = "#d5dbe0";
      for (const [nx, ny] of [
        [0.18, 0.72],
        [0.32, 0.72],
        [0.18, 0.86],
        [0.32, 0.86],
      ]) {
        ctx.beginPath();
        ctx.arc(l + w * nx, t + h * ny, Math.max(1.3, w * 0.02), 0, Math.PI * 2);
        ctx.fill();
      }
      if (kind === "press") {
        ctx.strokeStyle = "rgba(0,0,0,0.45)";
        ctx.lineWidth = Math.max(1, w * 0.02);
        ctx.strokeRect(l + w * 0.2, t + h * 0.28, w * 0.22, h * 0.36);
      }
      break;
    }
    case "forklift": {
      ctx.fillStyle = "rgba(186,224,232,0.7)";
      rr(ctx, l + w * 0.46, t + h * 0.22, w * 0.26, h * 0.28, 2);
      ctx.fill();
      ctx.strokeStyle = "#3a221c";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "#d5d8dc";
      ctx.beginPath();
      ctx.arc(l + w * 0.42, t + h - 6, 2.4, 0, Math.PI * 2);
      ctx.arc(l + w * 0.78, t + h - 6, 2.4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "lamp": {
      ctx.strokeStyle = "rgba(90,60,30,0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.12, t + h * 0.08);
      ctx.lineTo(x - w * 0.22, t + h * 0.34);
      ctx.moveTo(x + w * 0.12, t + h * 0.08);
      ctx.lineTo(x + w * 0.22, t + h * 0.34);
      ctx.stroke();
      break;
    }
    case "plant": {
      ctx.fillStyle = "#2a1a12";
      ctx.beginPath();
      ctx.ellipse(x, t + h * 0.62, w * 0.16, h * 0.045, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(8,40,20,0.55)";
      ctx.lineWidth = Math.max(0.8, w * 0.03);
      ctx.beginPath();
      ctx.moveTo(x, t + h * 0.58);
      ctx.lineTo(x, t + h * 0.24);
      ctx.moveTo(x, t + h * 0.42);
      ctx.lineTo(x - w * 0.16, t + h * 0.4);
      ctx.moveTo(x, t + h * 0.4);
      ctx.lineTo(x + w * 0.14, t + h * 0.36);
      ctx.stroke();
      ctx.fillStyle = "#1d6b40";
      ctx.beginPath();
      ctx.ellipse(x + w * 0.02, t + h * 0.34, w * 0.1, h * 0.11, -0.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "tv":
      screenFace(ctx, l + w * 0.1, t + h * 0.14, w * 0.8, h * 0.46);
      break;
    case "dining":
    case "conference":
    case "desk": {
      woodGrain(ctx, l + w * 0.04, t + h * 0.16, w * 0.92, h * 0.52);
      if (kind === "desk") {
        ctx.fillStyle = "#1a2024";
        rr(ctx, x - w * 0.2, t + h * 0.46, w * 0.4, h * 0.12, 1);
        ctx.fill();
        ctx.fillStyle = "#3c474c";
        for (let i = 0; i < 6; i += 1) {
          ctx.fillRect(x - w * 0.16 + i * w * 0.055, t + h * 0.49, w * 0.03, h * 0.045);
        }
      }
      if (kind === "conference") {
        ctx.strokeStyle = "rgba(255,220,180,0.25)";
        ctx.lineWidth = Math.max(1, h * 0.03);
        ctx.beginPath();
        ctx.moveTo(l + w * 0.15, y);
        ctx.lineTo(l + w * 0.85, y);
        ctx.stroke();
      }
      break;
    }
    case "fridge":
    case "walkin": {
      plate(
        ctx,
        l + w * 0.12,
        t + h * 0.22,
        w * 0.34,
        h * 0.1,
        kind === "walkin" ? "#e7f2f4" : "#f4f1e6",
      );
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = Math.max(1, w * 0.03);
      ctx.beginPath();
      ctx.moveTo(l + w * 0.86, t + h * 0.18);
      ctx.lineTo(l + w * 0.86, t + h * 0.36);
      ctx.moveTo(l + w * 0.86, t + h * 0.64);
      ctx.lineTo(l + w * 0.86, t + h * 0.82);
      ctx.stroke();
      break;
    }
    case "armchair": {
      ctx.strokeStyle = "rgba(20,10,8,0.4)";
      ctx.lineWidth = Math.max(1, w * 0.025);
      ctx.beginPath();
      ctx.moveTo(l + w * 0.28, t + h * 0.48);
      ctx.lineTo(l + w * 0.72, t + h * 0.48);
      ctx.moveTo(x, t + h * 0.42);
      ctx.lineTo(x, t + h * 0.72);
      ctx.stroke();
      break;
    }
    case "sofa": {
      ctx.strokeStyle = "rgba(8,16,14,0.45)";
      ctx.lineWidth = Math.max(1.1, w * 0.012);
      ctx.beginPath();
      const cw = (w * 0.72) / 3;
      for (let i = 1; i < 3; i += 1) {
        const sx = l + w * 0.14 + i * cw;
        ctx.moveTo(sx, t + h * 0.36);
        ctx.lineTo(sx, t + h * 0.74);
      }
      ctx.moveTo(l + w * 0.14, t + h * 0.32);
      ctx.lineTo(l + w * 0.86, t + h * 0.32);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.beginPath();
      ctx.moveTo(l + w * 0.1, t + h * 0.2);
      ctx.lineTo(l + w * 0.9, t + h * 0.2);
      ctx.stroke();
      break;
    }
    case "bed": {
      woodGrain(ctx, l, t, w, h * 0.16, true);
      ctx.strokeStyle = "rgba(90,40,48,0.45)";
      ctx.lineWidth = Math.max(1, w * 0.02);
      ctx.beginPath();
      ctx.moveTo(l + w * 0.12, t + h * 0.55);
      ctx.quadraticCurveTo(x, t + h * 0.7, l + w * 0.88, t + h * 0.58);
      ctx.stroke();
      ctx.strokeStyle = "rgba(120,90,60,0.45)";
      ctx.beginPath();
      ctx.moveTo(l + w * 0.26, t + h * 0.16);
      ctx.lineTo(l + w * 0.26, t + h * 0.3);
      ctx.stroke();
      break;
    }
    case "produce":
    case "display": {
      woodGrain(ctx, l + 2, t + h * 0.4, w - 4, h * 0.55);
      ctx.strokeStyle = woodDark;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(l + w * 0.2, t + h * 0.48);
      ctx.lineTo(l + w * 0.8, t + h * 0.48);
      ctx.moveTo(l + w * 0.2, t + h * 0.7);
      ctx.lineTo(l + w * 0.8, t + h * 0.7);
      ctx.stroke();
      break;
    }
    case "cart": {
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(l + 8, t + 12, w - 16, h * 0.35);
      break;
    }
    case "shelf": {
      ctx.strokeStyle = "rgba(0,0,0,0.28)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const bx = l + w * (0.12 + col * 0.28);
        const by = t + h * (0.16 + row * 0.32);
        ctx.strokeRect(bx, by, w * 0.2, h * 0.18);
      }
      ctx.stroke();
      break;
    }
    case "checkout": {
      ctx.strokeStyle = "rgba(0,0,0,0.18)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < 4; i += 1) {
        const gx = l + w * (0.15 + i * 0.12);
        ctx.moveTo(gx, t + h * 0.35);
        ctx.lineTo(gx, t + h * 0.85);
      }
      ctx.stroke();
      break;
    }
    case "freezer": {
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(l + 10, t + h * 0.3);
      ctx.lineTo(l + w * 0.45, t + h * 0.42);
      ctx.moveTo(l + w * 0.4, t + h * 0.55);
      ctx.lineTo(l + w - 12, t + h * 0.7);
      ctx.stroke();
      break;
    }
    case "chair": {
      ctx.strokeStyle = "rgba(255,255,255,0.2)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.16, t + h * 0.14);
      ctx.lineTo(x + w * 0.16, t + h * 0.14);
      ctx.moveTo(x, t + h * 0.08);
      ctx.lineTo(x, t + h * 0.32);
      ctx.stroke();
      break;
    }
    case "monitor":
      screenFace(ctx, l + 10, t + 6, w - 20, h - 22);
      break;
    case "cooler": {
      ctx.strokeStyle = "rgba(80,140,170,0.7)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x, t + 16);
      ctx.lineTo(x, t + h * 0.42);
      ctx.stroke();
      ctx.fillStyle = "rgba(190,220,235,0.85)";
      ctx.fillRect(x - w * 0.12, t + h * 0.28, w * 0.24, h * 0.28);
      break;
    }
    case "cabinet": {
      for (const ny of [0.08, 0.4, 0.72])
        plate(ctx, l + w * 0.18, t + h * ny, w * 0.4, h * 0.1, "#c5ccd0");
      break;
    }
    case "copier": {
      ctx.fillStyle = "#2a2e32";
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(l + 14 + i * 10, t + h * 0.42, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = paper;
      ctx.fillRect(l + w * 0.2, t + h * 0.62, w * 0.6, h * 0.08);
      break;
    }
    case "locker": {
      slots(ctx, l + w * 0.18, t + h * 0.12, w * 0.22, h * 0.22, 4);
      slots(ctx, l + w * 0.6, t + h * 0.12, w * 0.22, h * 0.22, 4);
      break;
    }
    case "tank": {
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = Math.max(1.5, w * 0.04);
      ctx.beginPath();
      ctx.ellipse(
        x - w * 0.06,
        y - h * 0.08,
        w * 0.18,
        h * 0.12,
        -0.4,
        Math.PI * 1.1,
        Math.PI * 1.8,
      );
      ctx.stroke();
      ctx.strokeStyle = "#2c3438";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(x, y, w * 0.12, h * 0.08, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case "lathe": {
      ctx.strokeStyle = metal;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(l + w * 0.2, y);
      ctx.lineTo(l + w * 0.75, y);
      ctx.stroke();
      ctx.fillStyle = "#d7dbe0";
      ctx.beginPath();
      ctx.arc(l + 16, y, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "conveyor": {
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(l + 6, t + h * 0.35, w - 12, h * 0.18);
      break;
    }
    case "toolbox": {
      ctx.fillStyle = "#f0d24a";
      rr(ctx, x - w * 0.12, y - h * 0.02, w * 0.24, h * 0.16, 1);
      ctx.fill();
      ctx.fillStyle = "#6b2418";
      ctx.fillRect(x - 1.2, t + h * 0.35, 2.4, h * 0.28);
      break;
    }
    case "valve": {
      ctx.fillStyle = "#d7dbe0";
      ctx.beginPath();
      ctx.arc(x, y, Math.min(w, h) * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x, y, Math.min(w, h) * 0.22, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case "dresser": {
      woodGrain(ctx, l + w * 0.06, t + h * 0.06, w * 0.88, h * 0.88);
      break;
    }
    case "bookshelf": {
      ctx.fillStyle = "rgba(40,22,12,0.85)";
      for (let row = 0; row < 4; row += 1)
        ctx.fillRect(l + w * 0.1, t + h * (0.2 + row * 0.24), w * 0.8, Math.max(1.4, h * 0.025));
      break;
    }
    case "nightstand": {
      woodGrain(ctx, l + 2, t + 8, w - 4, h * 0.7);
      ctx.strokeStyle = woodDark;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(l + w * 0.15, y);
      ctx.lineTo(l + w * 0.85, y);
      ctx.stroke();
      break;
    }
    case "printer": {
      ctx.fillStyle = "#3fbf9a";
      ctx.beginPath();
      ctx.arc(l + w * 0.22, t + h * 0.4, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = amber;
      ctx.beginPath();
      ctx.arc(l + w * 0.38, t + h * 0.4, 2.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "whiteboard": {
      ctx.fillStyle = "#8d9398";
      ctx.fillRect(l + w * 0.15, t + h - 3, w * 0.7, 2.5);
      ctx.fillStyle = "#d4533a";
      ctx.fillRect(l + w * 0.2, t + h - 4, w * 0.08, 3);
      ctx.fillStyle = "#3f7cac";
      ctx.fillRect(l + w * 0.32, t + h - 4, w * 0.08, 3);
      break;
    }
    case "partition": {
      ctx.strokeStyle = "rgba(80,74,64,0.7)";
      ctx.lineWidth = Math.max(1.2, w * 0.12);
      ctx.strokeRect(l + w * 0.18, t + h * 0.06, w * 0.64, h * 0.78);
      break;
    }
    default:
      break;
  }
}

const SPRITE_PAD = 12;
const sprites = new Map<string, HTMLCanvasElement>();

function spriteScale(): number {
  return visualTier() === "low" ? 2 : 3;
}

function turnKey(kind: ObjKind, w: number, h: number, q: number): string {
  return `${kind}|${Math.round(w * 10)}|${Math.round(h * 10)}|${spriteScale()}|q${q}`;
}

/** Raster a prop and its quarter-turns so a disguise spin does not hitch mid-round. */
export function warmTurns(kind: ObjKind, w: number, h: number) {
  const base = raster(kind, w, h);
  for (let q = 1; q < 4; q += 1) turned(base, q, turnKey(kind, w, h, q));
}

function raster(kind: ObjKind, w: number, h: number): HTMLCanvasElement {
  const scale = spriteScale();
  const key = `${kind}|${Math.round(w * 10)}|${Math.round(h * 10)}|${scale}`;
  const hit = sprites.get(key);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil((w + SPRITE_PAD * 2) * scale));
  canvas.height = Math.max(1, Math.ceil((h + SPRITE_PAD * 2) * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    sprites.set(key, canvas);
    return canvas;
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  paintObject(ctx, kind, SPRITE_PAD + w / 2, SPRITE_PAD + h / 2, w, h);
  sprites.set(key, canvas);
  return canvas;
}

function turned(base: HTMLCanvasElement, q: number, key: string): HTMLCanvasElement {
  if (q === 0) return base;
  const hit = sprites.get(key);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  const swap = q % 2 === 1;
  canvas.width = swap ? base.height : base.width;
  canvas.height = swap ? base.width : base.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return base;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((q * Math.PI) / 2);
  ctx.drawImage(base, -base.width / 2, -base.height / 2);
  sprites.set(key, canvas);
  return canvas;
}

export function drawObject(
  ctx: CanvasRenderingContext2D,
  kind: ObjKind,
  x: number,
  y: number,
  w: number,
  h: number,
  rot = 0,
) {
  const base = raster(kind, w, h);
  const dw = w + SPRITE_PAD * 2;
  const dh = h + SPRITE_PAD * 2;
  const turns = rot / (Math.PI / 2);
  const nearest = Math.round(turns);
  const snapped = Math.abs(turns - nearest) < 0.001;
  if (!snapped) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.drawImage(base, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
    return;
  }
  const q = ((nearest % 4) + 4) % 4;
  const sprite = q === 0 ? base : turned(base, q, turnKey(kind, w, h, q));
  const swap = q % 2 === 1;
  const swidth = swap ? dh : dw;
  const sheight = swap ? dw : dh;
  ctx.drawImage(sprite, x - swidth / 2, y - sheight / 2, swidth, sheight);
}

const people = new Map<string, HTMLCanvasElement>();

function personSprite(role: "hunter" | "prop"): HTMLCanvasElement {
  const hit = people.get(role);
  if (hit) return hit;
  const scale = 2;
  const w = 40;
  const h = 44;
  const canvas = document.createElement("canvas");
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    people.set(role, canvas);
    return canvas;
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const x = 20;
  const y = 16;
  ctx.save();
  ctx.translate(x, y + 12);
  ctx.scale(11, 5);
  const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shade.addColorStop(0, "rgba(0,0,0,0.38)");
  shade.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  const body = role === "hunter" ? "#e2a23a" : "#3fbf9a";
  const g = ctx.createRadialGradient(x - 4, y - 5, 1, x + 1, y + 2, 13);
  g.addColorStop(0, shift(body, 55));
  g.addColorStop(1, shift(body, -32));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.4)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  people.set(role, canvas);
  return canvas;
}

export function warmPeople() {
  personSprite("hunter");
  personSprite("prop");
}

export function drawPerson(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  aim: number,
  role: "hunter" | "prop",
  self: boolean,
) {
  ctx.drawImage(personSprite(role), x - 20, y - 16, 40, 44);
  ctx.fillStyle = "#f3efe4";
  ctx.beginPath();
  ctx.arc(x + Math.cos(aim) * 4, y + Math.sin(aim) * 4, 5, 0, Math.PI * 2);
  ctx.fill();
  if (role === "hunter") {
    ctx.strokeStyle = "#2a1c08";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(aim) * 6, y + Math.sin(aim) * 6);
    ctx.lineTo(x + Math.cos(aim) * 16, y + Math.sin(aim) * 16);
    ctx.stroke();
  }
  if (self) {
    ctx.strokeStyle = "rgba(231,228,216,0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.stroke();
  }
}
