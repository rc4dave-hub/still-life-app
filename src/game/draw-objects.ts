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

function shadow(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(x, y + h * 0.38, Math.max(8, w * 0.38), Math.max(4, h * 0.14), 0, 0, Math.PI * 2);
  ctx.fill();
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

export function drawObject(
  ctx: CanvasRenderingContext2D,
  kind: ObjKind,
  x: number,
  y: number,
  w: number,
  h: number,
  rot = 0,
) {
  if (rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    drawObject(ctx, kind, 0, 0, w, h, 0);
    ctx.restore();
    return;
  }
  shadow(ctx, x, y, w, h);
  const l = x - w / 2;
  const t = y - h / 2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  switch (kind) {
    case "crate": {
      ctx.fillStyle = wood;
      rr(ctx, l, t, w, h, 4);
      ctx.fill();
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
      ctx.fillStyle = kind === "drum" ? "#3e4650" : "#8d4d32";
      ctx.beginPath();
      ctx.ellipse(x, y, w * 0.46, h * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();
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
      ctx.fillStyle = "#6b4424";
      rr(ctx, l, t + h * 0.72, w * 0.18, h * 0.22, 2);
      ctx.fill();
      rr(ctx, l + w * 0.41, t + h * 0.72, w * 0.18, h * 0.22, 2);
      ctx.fill();
      rr(ctx, l + w * 0.8, t + h * 0.72, w * 0.18, h * 0.22, 2);
      ctx.fill();
      ctx.fillStyle = "#c49255";
      for (let i = 0; i < 5; i += 1) {
        rr(ctx, l + 1, t + i * (h * 0.7 / 5) + 1, w - 2, h * 0.7 / 5 - 2, 1);
        ctx.fill();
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
      ctx.fillStyle = kind === "press" ? "#3c4148" : "#4a5158";
      rr(ctx, l, t + 6, w, h - 6, 4);
      ctx.fill();
      ctx.fillStyle = amber;
      rr(ctx, l + 8, t + 12, 14, 10, 2);
      ctx.fill();
      ctx.fillStyle = metal;
      rr(ctx, l + w * 0.45, t, w * 0.2, 14, 2);
      ctx.fill();
      break;
    }
    case "forklift": {
      ctx.fillStyle = "#c4543c";
      rr(ctx, l + w * 0.28, t + 8, w * 0.62, h - 16, 6);
      ctx.fill();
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
      ctx.fillStyle = cream;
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
      ctx.fillStyle = "#6b3d2a";
      rr(ctx, x - w * 0.22, t + h * 0.62, w * 0.44, h * 0.32, 3);
      ctx.fill();
      ctx.fillStyle = "#8d5338";
      ctx.fillRect(x - w * 0.26, t + h * 0.58, w * 0.52, h * 0.08);
      ctx.fillStyle = "#1f6b3d";
      ctx.beginPath();
      ctx.ellipse(x, t + h * 0.34, w * 0.28, h * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = leaf;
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
      ctx.fillStyle = "#1c2024";
      rr(ctx, l, t, w, h * 0.78, 4);
      ctx.fill();
      ctx.fillStyle = "#16342f";
      rr(ctx, l + w * 0.05, t + h * 0.08, w * 0.9, h * 0.6, 2);
      ctx.fill();
      ctx.fillStyle = screen;
      rr(ctx, l + w * 0.08, t + h * 0.12, w * 0.84, h * 0.5, 2);
      ctx.fill();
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
      ctx.fillStyle = kind === "desk" ? "#c8bba4" : kind === "conference" ? "#8d5a32" : wood;
      rr(ctx, l, t + h * 0.12, w, h * 0.62, kind === "conference" ? Math.min(18, h * 0.3) : 6);
      ctx.fill();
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
      ctx.fillStyle = kind === "walkin" ? "#c5d0d4" : "#e7e4da";
      rr(ctx, l, t, w, h, 5);
      ctx.fill();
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
      ctx.fillStyle = cloth;
      rr(ctx, l, t + h * 0.18, w, h * 0.72, Math.min(10, w * 0.16));
      ctx.fill();
      ctx.fillStyle = "#4a342c";
      rr(ctx, l, t, w, h * 0.34, 8);
      ctx.fill();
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
      ctx.fillStyle = cloth2;
      rr(ctx, l, t + h * 0.08, w, h * 0.78, Math.min(12, h * 0.2));
      ctx.fill();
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
      ctx.fillStyle = "#d9d0c3";
      rr(ctx, l, t + h * 0.1, w, h * 0.9, 8);
      ctx.fill();
      ctx.fillStyle = "#8e3d45";
      rr(ctx, l + w * 0.05, t + h * 0.32, w * 0.9, h * 0.6, 6);
      ctx.fill();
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
      ctx.fillStyle = wood;
      rr(ctx, l, t + h * 0.35, w, h * 0.65, 4);
      ctx.fill();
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
      ctx.fillStyle = "#4e5854";
      ctx.fillRect(l, t, w * 0.06, h);
      ctx.fillRect(l + w * 0.94, t, w * 0.06, h);
      ctx.fillStyle = "#6a736e";
      for (let row = 0; row < 3; row += 1) ctx.fillRect(l, t + h * (0.08 + row * 0.32), w, h * 0.06);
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
      ctx.fillStyle = "#d7d2c6";
      rr(ctx, l, t + 10, w, h - 10, 4);
      ctx.fill();
      ctx.fillStyle = "#2a2e28";
      rr(ctx, l + w * 0.15, t, w * 0.5, 16, 2);
      ctx.fill();
      ctx.fillStyle = screen;
      rr(ctx, l + w * 0.7, t + 14, 16, 12, 2);
      ctx.fill();
      break;
    }
    case "freezer": {
      ctx.fillStyle = "#d5e4ea";
      rr(ctx, l, t, w, h, 6);
      ctx.fill();
      ctx.strokeStyle = "#8aa4b0";
      ctx.lineWidth = 2;
      ctx.strokeRect(l + 6, t + 6, w - 12, h - 12);
      ctx.fillStyle = "#3fbf9a";
      ctx.fillRect(l + 10, y - 2, w - 20, 4);
      break;
    }
    case "chair": {
      ctx.fillStyle = "#3a4046";
      rr(ctx, x - w * 0.28, t + h * 0.02, w * 0.56, h * 0.42, 4);
      ctx.fill();
      ctx.fillStyle = "#2a3034";
      ctx.beginPath();
      ctx.ellipse(x, y + h * 0.08, w * 0.34, h * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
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
      ctx.fillStyle = "#202428";
      rr(ctx, l + 4, t, w - 8, h - 10, 3);
      ctx.fill();
      ctx.fillStyle = screen;
      rr(ctx, l + 8, t + 4, w - 16, h - 18, 2);
      ctx.fill();
      ctx.fillStyle = metalDark;
      rr(ctx, x - 4, t + h - 10, 8, 10, 1);
      ctx.fill();
      break;
    }
    case "cooler": {
      ctx.fillStyle = "#dfe7ea";
      rr(ctx, l + 4, t + 10, w - 8, h - 10, 6);
      ctx.fill();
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
      ctx.fillStyle = "#8d9398";
      rr(ctx, l, t, w, h, 3);
      ctx.fill();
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
      ctx.fillStyle = paper;
      rr(ctx, l, t + 8, w, h - 8, 4);
      ctx.fill();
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
      ctx.fillStyle = "#4e5962";
      rr(ctx, l, t, w, h, 3);
      ctx.fill();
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
      ctx.fillStyle = "#6d767c";
      ctx.beginPath();
      ctx.ellipse(x, y, w * 0.42, h * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#d0d5d8";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#3fbf9a";
      ctx.fillRect(x - 3, t + 6, 6, 10);
      break;
    }
    case "lathe": {
      ctx.fillStyle = "#3c4650";
      rr(ctx, l, t + 8, w, h - 12, 4);
      ctx.fill();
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
      ctx.fillStyle = "#2f3438";
      rr(ctx, l, t + 6, w, h - 10, 4);
      ctx.fill();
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
      ctx.fillStyle = "#c4543c";
      rr(ctx, l, t + 8, w, h - 8, 3);
      ctx.fill();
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
      ctx.fillStyle = "#8d949a";
      ctx.beginPath();
      ctx.arc(x, y, Math.min(w, h) * 0.28, 0, Math.PI * 2);
      ctx.fill();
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
      ctx.fillStyle = wood;
      rr(ctx, l, t, w, h, 4);
      ctx.fill();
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
      ctx.fillStyle = "#5c381f";
      rr(ctx, l, t, w, h, 3);
      ctx.fill();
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
      ctx.fillStyle = "#cbb89a";
      rr(ctx, l, t + 6, w, h - 6, 3);
      ctx.fill();
      ctx.fillStyle = "#f2efe4";
      ctx.beginPath();
      ctx.arc(x, t + 8, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "printer": {
      ctx.fillStyle = "#d9d5cc";
      rr(ctx, l, t + 8, w, h - 8, 3);
      ctx.fill();
      ctx.fillStyle = "#2a2e32";
      rr(ctx, l + 4, t, w - 8, 10, 2);
      ctx.fill();
      ctx.fillStyle = paper;
      rr(ctx, l + 8, t + h * 0.45, w - 16, 6, 1);
      ctx.fill();
      break;
    }
    case "whiteboard": {
      ctx.fillStyle = "#f4f1e8";
      rr(ctx, l, t, w, h, 2);
      ctx.fill();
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
      ctx.fillStyle = "#c5bfb2";
      rr(ctx, l, t, w, h, 3);
      ctx.fill();
      ctx.fillStyle = "#8a8478";
      ctx.fillRect(l, t + h - 6, w, 6);
      break;
    }
    default:
      ctx.fillStyle = paper;
      rr(ctx, l, t, w, h, 4);
      ctx.fill();
  }
}

export function drawPerson(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  aim: number,
  role: "hunter" | "prop",
  self: boolean,
) {
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(x, y + 12, 11, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = role === "hunter" ? "#e2a23a" : "#3fbf9a";
  ctx.beginPath();
  ctx.arc(x, y, 12, 0, Math.PI * 2);
  ctx.fill();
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
