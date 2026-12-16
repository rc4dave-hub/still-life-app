import { drawObject, drawPerson, warmPeople, warmTurns } from "./draw-objects";
import { paintMap, smoothingQuality } from "./materials";
import { prefersTouch } from "./platform";
import { ZONE_LABEL } from "./map";
import {
  TILE,
  type MapData,
  type ObjKind,
  CONE_RANGE,
  CONE_FOV,
  AURA_RADIUS,
  PULSE_RADIUS,
  PULSE_COOLDOWN,
  PULSE_MARK,
  PULSE_MARK_R,
  pulseMarkOffset,
  inCone,
} from "./types";

export interface RenderActor {
  id: string;
  name: string;
  x: number;
  y: number;
  aim: number;
  role: "hunter" | "prop";
  alive: boolean;
  kind: ObjKind | null;
  ow: number;
  oh: number;
  rot: number;
  self: boolean;
  /** Catch-still cooldown left. Above `PULSE_COOLDOWN - PULSE_MARK` means the spin is showing. */
  pulse: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  r: number;
}

export interface Floater {
  x: number;
  y: number;
  text: string;
  life: number;
  color: string;
}

export interface Fx {
  shake: number;
  particles: Particle[];
  floaters: Floater[];
}

export function makeFx(): Fx {
  return { shake: 0, particles: [], floaters: [] };
}

export function burst(fx: Fx, x: number, y: number, color: string) {
  for (let i = 0; i < 14; i += 1) {
    const a = (Math.PI * 2 * i) / 14;
    const s = 40 + Math.random() * 90;
    fx.particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: 0.45,
      max: 0.45,
      color,
      r: 2 + Math.random() * 2.5,
    });
  }
  fx.shake = Math.max(fx.shake, 10);
}

export function floatText(fx: Fx, x: number, y: number, text: string, color: string) {
  fx.floaters.push({ x, y, text, life: 1.1, color });
}

export function updateFx(fx: Fx, dt: number) {
  fx.shake = Math.max(0, fx.shake - dt * 36);
  for (const p of fx.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  fx.particles = fx.particles.filter((p) => p.life > 0);
  for (const f of fx.floaters) {
    f.life -= dt;
    f.y -= 18 * dt;
  }
  fx.floaters = fx.floaters.filter((f) => f.life > 0);
}

let baked: {
  seed: number;
  area: string;
  cols: number;
  rows: number;
  canvas: HTMLCanvasElement;
} | null = null;

function bakeMap(map: MapData): HTMLCanvasElement {
  if (
    baked &&
    baked.seed === map.seed &&
    baked.area === map.area &&
    baked.cols === map.cols &&
    baked.rows === map.rows
  ) {
    return baked.canvas;
  }
  const worldW = map.cols * TILE;
  const worldH = map.rows * TILE;
  const canvas = document.createElement("canvas");
  canvas.width = worldW;
  canvas.height = worldH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  paintMap(ctx, map, TILE);
  ctx.font = "600 22px Outfit, sans-serif";
  ctx.fillStyle = "rgba(231,228,216,0.28)";
  ctx.textAlign = "left";
  const label = ZONE_LABEL[map.area].toUpperCase();
  ctx.fillText(label, 2 * TILE, 3 * TILE);
  ctx.fillText(label, Math.max(2, map.cols - 8) * TILE, Math.max(3, map.rows - 3) * TILE);
  const furniture = map.objects.slice().sort((a, b) => a.y - b.y);
  const seen = new Set<string>();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = smoothingQuality();
  for (const o of furniture) {
    const id = `${o.kind}|${Math.round(o.w * 10)}|${Math.round(o.h * 10)}`;
    if (!seen.has(id)) {
      seen.add(id);
      warmTurns(o.kind, o.w, o.h);
    }
    drawObject(ctx, o.kind, o.x, o.y, o.w, o.h, o.rot);
  }
  warmPeople();
  baked = { seed: map.seed, area: map.area, cols: map.cols, rows: map.rows, canvas };
  return canvas;
}

/** Build the floor picture and prop sprites before the first presented frame. */
export function prepareMap(map: MapData) {
  const canvas = bakeMap(map);
  const scratch = document.createElement("canvas");
  scratch.width = canvas.width;
  scratch.height = canvas.height;
  const ctx = scratch.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(canvas, 0, 0);
}

export function viewScale(viewW: number): number {
  const tiles = viewW < 520 ? 9 : viewW < 900 ? 11.5 : 13;
  return viewW / (tiles * TILE);
}

function litBy(self: RenderActor, actor: RenderActor): boolean {
  if (self.role !== "hunter") return true;
  if (actor.role !== "prop") return true;
  if (!self.alive) return false;
  return inCone(self.x, self.y, self.aim, actor.x, actor.y);
}

export interface RenderArgs {
  map: MapData;
  viewW: number;
  viewH: number;
  dpr: number;
  actors: RenderActor[];
  focusId: string;
  selfId: string;
  selfRole: "hunter" | "prop";
  selfAlive: boolean;
  highlight: { x: number; y: number; w: number; h: number; rot: number } | null;
  fx: Fx;
  dt: number;
}

let camFollow: { id: string; x: number; y: number } | null = null;

function followCamera(id: string, x: number, y: number, dt: number): { x: number; y: number } {
  if (!camFollow || camFollow.id !== id) {
    camFollow = { id, x, y };
    return camFollow;
  }
  const dx = x - camFollow.x;
  const dy = y - camFollow.y;
  if (dx * dx + dy * dy > 320 * 320) {
    camFollow.x = x;
    camFollow.y = y;
    return camFollow;
  }
  const k = 1 - Math.exp(-6.5 * Math.max(0, Math.min(dt, 0.05)));
  camFollow.x += dx * k;
  camFollow.y += dy * k;
  return camFollow;
}

function drawCatchMarks(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  pulse: number,
  scale: number,
) {
  if (pulse <= PULSE_COOLDOWN - PULSE_MARK) return;
  const elapsed = PULSE_COOLDOWN - pulse;
  const fadeIn = Math.min(1, elapsed / 0.12);
  const fadeOut = elapsed > PULSE_MARK - 0.28 ? Math.max(0, (PULSE_MARK - elapsed) / 0.28) : 1;
  const line = Math.max(2, 2.5 * scale);
  const radius = PULSE_MARK_R * scale - line / 2;
  ctx.save();
  ctx.globalAlpha = fadeIn * fadeOut;
  for (let i = 0; i < 2; i += 1) {
    const off = pulseMarkOffset(elapsed, i);
    const px = x + off.x * scale;
    const py = y + off.y * scale;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(1, radius), 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 59, 48, 0.22)";
    ctx.fill();
    ctx.lineWidth = line;
    ctx.strokeStyle = "#ff3b30";
    ctx.stroke();
  }
  ctx.restore();
}

function maskLights(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  lights: { x: number; y: number; range: number; a0: number; a1: number; aura: number }[],
) {
  ctx.save();
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = "#000";
  ctx.beginPath();
  for (const light of lights) {
    ctx.moveTo(light.x, light.y);
    ctx.arc(light.x, light.y, light.range, light.a0, light.a1, false);
    ctx.closePath();
    ctx.moveTo(light.x + light.aura, light.y);
    ctx.arc(light.x, light.y, light.aura, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#060705";
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.restore();
}

export function renderFrame(ctx: CanvasRenderingContext2D, args: RenderArgs) {
  const { map, viewW, viewH, dpr, actors, fx } = args;
  const scale = viewScale(viewW);
  const focus = actors.find((a) => a.id === args.focusId) ?? actors[0];
  const worldW = map.cols * TILE;
  const worldH = map.rows * TILE;
  let camX = focus
    ? focus.x + Math.cos(focus.aim) * (focus.role === "hunter" && focus.alive ? 78 : 24)
    : worldW / 2;
  let camY = focus
    ? focus.y + Math.sin(focus.aim) * (focus.role === "hunter" && focus.alive ? 78 : 24)
    : worldH / 2;
  const halfW = viewW / (2 * scale);
  const halfH = viewH / (2 * scale);
  if (worldW > halfW * 2) camX = Math.max(halfW, Math.min(worldW - halfW, camX));
  else camX = worldW / 2;
  if (worldH > halfH * 2) camY = Math.max(halfH, Math.min(worldH - halfH, camY));
  else camY = worldH / 2;
  const followed = followCamera(focus?.id ?? "map", camX, camY, args.dt);
  camX = followed.x;
  camY = followed.y;
  if (fx.shake > 0) {
    camX += (Math.random() - 0.5) * fx.shake;
    camY += (Math.random() - 0.5) * fx.shake;
  }

  // Land the baked floor on whole device pixels. A fractional camera makes the
  // grain crawl while the view scrolls, which reads as judder on a phone.
  const pix = dpr * scale;
  let originX = dpr * (viewW / 2 - camX * scale);
  let originY = dpr * (viewH / 2 - camY * scale);
  if (pix > 0) {
    originX = Math.round(originX);
    originY = Math.round(originY);
    camX = (dpr * (viewW / 2) - originX) / pix;
    camY = (dpr * (viewH / 2) - originY) / pix;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, viewW, viewH);
  ctx.fillStyle = "#0c0e0b";
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.save();
  ctx.setTransform(pix, 0, 0, pix, originX, originY);
  ctx.imageSmoothingEnabled = true;
  // The floor picture is already detailed. Bicubic resampling of that whole
  // picture on every scroll is what a mid-range GPU drops frames on. Bilinear
  // on touch keeps the baked art and stays inside a 120 Hz budget.
  ctx.imageSmoothingQuality = prefersTouch() ? "low" : smoothingQuality();
  ctx.drawImage(bakeMap(map), 0, 0);
  if (args.highlight) {
    const h = args.highlight;
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(h.rot);
    ctx.strokeStyle = "#3fbf9a";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(-h.w / 2 - 4, -h.h / 2 - 4, h.w + 8, h.h + 8);
    ctx.setLineDash([]);
    ctx.restore();
  }
  const self = actors.find((a) => a.id === args.selfId);
  const disguises = actors
    .filter((a) => a.alive && a.role === "prop" && a.kind)
    .sort((a, b) => a.y - b.y);
  for (const a of disguises) {
    if (!a.kind) continue;
    drawObject(ctx, a.kind, a.x, a.y, a.ow, a.oh, a.rot);
  }
  if (self && args.selfRole === "prop" && self.alive && self.kind) {
    ctx.strokeStyle = "rgba(63,191,154,0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(self.x, self.y, Math.max(self.ow, self.oh) * 0.45, 0, Math.PI * 2);
    ctx.stroke();
  }
  const ordered = [...actors]
    .filter((a) => a.alive && !a.kind && (!self || litBy(self, a)))
    .sort((a, b) => a.y - b.y);
  for (const a of ordered) drawPerson(ctx, a.x, a.y, a.aim, a.role, a.self);
  ctx.font = "600 16px Outfit, sans-serif";
  ctx.textAlign = "center";
  for (const a of ordered) {
    if (a.kind && a.role === "prop") continue;
    if (
      self &&
      self.role === "hunter" &&
      self.alive &&
      !a.self &&
      !inCone(self.x, self.y, self.aim, a.x, a.y)
    )
      continue;
    ctx.fillStyle = "rgba(231,228,216,0.92)";
    ctx.fillText(a.name, a.x, a.y - (a.kind ? a.oh / 2 : 18) - 8);
  }
  for (const p of fx.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of fx.floaters) {
    ctx.globalAlpha = Math.max(0, f.life);
    ctx.fillStyle = f.color;
    ctx.font = "700 20px Outfit, sans-serif";
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  const toScreen = (x: number, y: number) => ({
    x: (x - camX) * scale + viewW / 2,
    y: (y - camY) * scale + viewH / 2,
  });
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const hunterVision = Boolean(self && self.role === "hunter" && self.alive);
  if (hunterVision && self) {
    const s = toScreen(self.x, self.y);
    const range = CONE_RANGE * scale;
    const aura = AURA_RADIUS * scale;
    const a0 = self.aim - CONE_FOV / 2;
    const a1 = self.aim + CONE_FOV / 2;
    maskLights(ctx, viewW, viewH, [{ x: s.x, y: s.y, range, a0, a1, aura }]);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.arc(s.x, s.y, range, a0, a1, false);
    ctx.closePath();
    ctx.clip();
    const g = ctx.createRadialGradient(s.x, s.y, 20, s.x, s.y, range);
    g.addColorStop(0, "rgba(255,228,196,0.2)");
    g.addColorStop(0.55, "rgba(226,176,110,0.05)");
    g.addColorStop(1, "rgba(0,0,0,0.55)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.arc(s.x, s.y, aura, 0, Math.PI * 2);
    ctx.clip();
    const body = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, aura);
    body.addColorStop(0, "rgba(255,220,180,0.32)");
    body.addColorStop(1, "rgba(255,220,180,0)");
    ctx.fillStyle = body;
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.restore();
    ctx.strokeStyle = "rgba(226,162,58,0.55)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.arc(s.x, s.y, PULSE_RADIUS * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    for (const a of actors) {
      if (a.role !== "hunter" || !a.alive) continue;
      const s = toScreen(a.x, a.y);
      const range = CONE_RANGE * scale;
      const aura = AURA_RADIUS * scale;
      const a0 = a.aim - CONE_FOV / 2;
      const a1 = a.aim + CONE_FOV / 2;
      const g = ctx.createRadialGradient(s.x, s.y, 10, s.x, s.y, range);
      g.addColorStop(0, "rgba(255,214,160,0.28)");
      g.addColorStop(1, "rgba(255,214,160,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.arc(s.x, s.y, range, a0, a1, false);
      ctx.closePath();
      ctx.fill();
      const body = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, aura);
      body.addColorStop(0, "rgba(255,214,160,0.4)");
      body.addColorStop(1, "rgba(255,214,160,0)");
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(s.x, s.y, aura, 0, Math.PI * 2);
      ctx.fill();
    }
    const vg = ctx.createRadialGradient(
      viewW / 2,
      viewH / 2,
      viewH * 0.2,
      viewW / 2,
      viewH / 2,
      viewH * 0.72,
    );
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.35)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, viewW, viewH);
  }
  for (const a of actors) {
    if (a.role !== "hunter" || !a.alive) continue;
    const s = toScreen(a.x, a.y);
    drawCatchMarks(ctx, s.x, s.y, a.pulse, scale);
  }
  return { camX, camY, scale, viewW, viewH };
}
