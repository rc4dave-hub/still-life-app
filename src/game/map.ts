import {
  type AreaId,
  DISGUISE_REACH,
  type MapData,
  type MapObject,
  type ObjKind,
  PLAYER_R,
  PULSE_MARK_R,
  TILE,
  type ZoneId,
} from "./types.ts";
import { mulberry32 } from "./rng.ts";

const ZONE_INDEX: Record<ZoneId, number> = {
  hall: 0,
  warehouse: 1,
  office: 2,
  home: 3,
  industrial: 4,
};

interface Spec {
  kind: ObjKind;
  label: string;
  w: number;
  h: number;
}

const POOLS: Record<AreaId, Spec[]> = {
  warehouse: [
    { kind: "crate", label: "Crate", w: 32, h: 32 },
    { kind: "crate", label: "Crate", w: 44, h: 44 },
    { kind: "crate", label: "Crate stack", w: 48, h: 62 },
    { kind: "barrel", label: "Barrel", w: 34, h: 40 },
    { kind: "drum", label: "Oil drum", w: 40, h: 44 },
    { kind: "pallet", label: "Pallet", w: 70, h: 50 },
    { kind: "forklift", label: "Forklift", w: 86, h: 52 },
    { kind: "shelf", label: "Rack", w: 92, h: 36 },
    { kind: "cart", label: "Hand truck", w: 36, h: 52 },
    { kind: "locker", label: "Locker", w: 40, h: 72 },
  ],
  industrial: [
    { kind: "pipes", label: "Pipe stack", w: 76, h: 32 },
    { kind: "generator", label: "Generator", w: 66, h: 46 },
    { kind: "press", label: "Hydraulic press", w: 100, h: 62 },
    { kind: "drum", label: "Chemical drum", w: 40, h: 44 },
    { kind: "tank", label: "Tank", w: 64, h: 64 },
    { kind: "lathe", label: "Lathe", w: 96, h: 40 },
    { kind: "conveyor", label: "Conveyor", w: 112, h: 36 },
    { kind: "toolbox", label: "Toolbox", w: 46, h: 30 },
    { kind: "valve", label: "Valve", w: 36, h: 36 },
  ],
  home: [
    { kind: "lamp", label: "Floor lamp", w: 26, h: 40 },
    { kind: "plant", label: "House plant", w: 32, h: 44 },
    { kind: "tv", label: "Television", w: 64, h: 34 },
    { kind: "dining", label: "Dining table", w: 72, h: 48 },
    { kind: "fridge", label: "Fridge", w: 44, h: 72 },
    { kind: "armchair", label: "Armchair", w: 48, h: 48 },
    { kind: "sofa", label: "Sofa", w: 100, h: 44 },
    { kind: "bed", label: "Bed", w: 70, h: 108 },
    { kind: "dresser", label: "Dresser", w: 64, h: 40 },
    { kind: "bookshelf", label: "Bookshelf", w: 46, h: 90 },
    { kind: "nightstand", label: "Nightstand", w: 34, h: 34 },
  ],
  office: [
    { kind: "chair", label: "Office chair", w: 34, h: 34 },
    { kind: "monitor", label: "Monitor", w: 50, h: 36 },
    { kind: "cooler", label: "Water cooler", w: 34, h: 56 },
    { kind: "cabinet", label: "Filing cabinet", w: 48, h: 76 },
    { kind: "desk", label: "Desk", w: 84, h: 48 },
    { kind: "copier", label: "Copier", w: 60, h: 60 },
    { kind: "conference", label: "Conference table", w: 116, h: 64 },
    { kind: "printer", label: "Printer", w: 42, h: 36 },
    { kind: "whiteboard", label: "Whiteboard", w: 84, h: 16 },
    { kind: "partition", label: "Partition", w: 18, h: 78 },
    { kind: "plant", label: "Office plant", w: 32, h: 44 },
  ],
};

interface Grid {
  cols: number;
  rows: number;
}

function idx(cols: number, c: number, r: number): number {
  return r * cols + c;
}

function frac(size: number, p: number): number {
  return Math.round(p * (size - 1));
}

function border(g: Grid, c: number, r: number): boolean {
  return c === 0 || r === 0 || c === g.cols - 1 || r === g.rows - 1;
}

function spine(g: Grid, c: number, r: number): boolean {
  const cx = Math.floor(g.cols / 2);
  const cy = Math.floor(g.rows / 2);
  if ((c === cx - 1 || c === cx) && r >= 1 && r <= g.rows - 2) return true;
  if ((r === cy - 1 || r === cy) && c >= 1 && c <= g.cols - 2) return true;
  return false;
}

function plaza(g: Grid, c: number, r: number): boolean {
  const cx = g.cols / 2;
  const cy = g.rows / 2;
  return Math.abs(c + 0.5 - cx) <= 2.2 && Math.abs(r + 0.5 - cy) <= 2.2;
}

function warehouseWall(g: Grid, c: number, r: number): boolean {
  if (border(g, c, r) || plaza(g, c, r) || spine(g, c, r)) return border(g, c, r);
  if (c % 4 !== 0 || c < 4 || c > g.cols - 5) return false;
  const gapA = frac(g.rows, 0.28);
  const gapB = frac(g.rows, 0.72);
  if (Math.abs(r - gapA) <= 1 || Math.abs(r - gapB) <= 1) return false;
  return true;
}

function homeWall(g: Grid, c: number, r: number): boolean {
  if (border(g, c, r)) return true;
  if (plaza(g, c, r) || spine(g, c, r)) return false;
  const cA = frac(g.cols, 0.3);
  const cB = frac(g.cols, 0.7);
  const rA = frac(g.rows, 0.3);
  const rB = frac(g.rows, 0.7);
  const doorC = (n: number) => Math.abs(n - frac(g.cols, 0.16)) <= 1 || Math.abs(n - frac(g.cols, 0.84)) <= 1 || Math.abs(n - g.cols / 2) <= 1;
  const doorR = (n: number) => Math.abs(n - frac(g.rows, 0.16)) <= 1 || Math.abs(n - frac(g.rows, 0.84)) <= 1 || Math.abs(n - g.rows / 2) <= 1;
  if ((c === cA || c === cB) && !doorR(r)) return true;
  if ((r === rA || r === rB) && !doorC(c)) return true;
  return false;
}

function officeWall(g: Grid, c: number, r: number): boolean {
  if (border(g, c, r)) return true;
  if (plaza(g, c, r) || spine(g, c, r)) return false;
  const bands = [0.22, 0.4, 0.6, 0.78].map((p) => frac(g.rows, p));
  if (!bands.includes(r)) return false;
  const gaps = [0.18, 0.38, 0.62, 0.82].map((p) => frac(g.cols, p));
  return !gaps.some((gap) => Math.abs(c - gap) <= 1);
}

function industrialWall(g: Grid, c: number, r: number): boolean {
  if (border(g, c, r)) return true;
  if (plaza(g, c, r) || spine(g, c, r)) return false;
  const rooms = [
    { c1: frac(g.cols, 0.3), r1: frac(g.rows, 0.28), c0: 1, r0: 1 },
    { c0: frac(g.cols, 0.7), c1: g.cols - 2, r1: frac(g.rows, 0.28), r0: 1 },
    { c1: frac(g.cols, 0.3), r0: frac(g.rows, 0.72), r1: g.rows - 2, c0: 1 },
    { c0: frac(g.cols, 0.7), c1: g.cols - 2, r0: frac(g.rows, 0.72), r1: g.rows - 2 },
  ];
  for (const room of rooms) {
    const doorC = Math.round((room.c0 + room.c1) / 2);
    const doorR = Math.round((room.r0 + room.r1) / 2);
    if (c === room.c1 && r >= room.r0 && r <= room.r1 && Math.abs(r - doorR) > 1) return true;
    if (r === room.r1 && c >= room.c0 && c <= room.c1 && Math.abs(c - doorC) > 1) return true;
  }
  const pillarsC = [0.22, 0.42, 0.58, 0.78].map((p) => frac(g.cols, p));
  const pillarsR = [0.42, 0.58].map((p) => frac(g.rows, p));
  return pillarsC.includes(c) && pillarsR.includes(r);
}

function wallAt(area: AreaId, g: Grid, c: number, r: number): boolean {
  if (area === "warehouse") return warehouseWall(g, c, r);
  if (area === "home") return homeWall(g, c, r);
  if (area === "office") return officeWall(g, c, r);
  return industrialWall(g, c, r);
}

function isCorridor(area: AreaId, g: Grid, c: number, r: number): boolean {
  if (spine(g, c, r) || plaza(g, c, r)) return true;
  if (area === "warehouse") {
    const gapA = frac(g.rows, 0.28);
    const gapB = frac(g.rows, 0.72);
    if (Math.abs(r - gapA) <= 1 || Math.abs(r - gapB) <= 1) return true;
  }
  if (area === "home") {
    const rA = frac(g.rows, 0.3);
    const rB = frac(g.rows, 0.7);
    const cA = frac(g.cols, 0.3);
    const cB = frac(g.cols, 0.7);
    const doorC = Math.abs(c - frac(g.cols, 0.16)) <= 1 || Math.abs(c - frac(g.cols, 0.84)) <= 1;
    const doorR = Math.abs(r - frac(g.rows, 0.16)) <= 1 || Math.abs(r - frac(g.rows, 0.84)) <= 1;
    if ((r === rA || r === rB) && doorC) return true;
    if ((c === cA || c === cB) && doorR) return true;
  }
  if (area === "office") {
    const bands = [0.22, 0.4, 0.6, 0.78].map((p) => frac(g.rows, p));
    const gaps = [0.18, 0.38, 0.62, 0.82].map((p) => frac(g.cols, p));
    if (bands.includes(r) && gaps.some((gap) => Math.abs(c - gap) <= 1)) return true;
  }
  return false;
}

export function footprint(w: number, h: number, rot: number): { w: number; h: number } {
  const turns = Math.round(rot / (Math.PI / 2));
  return Math.abs(turns) % 2 === 1 ? { w: h, h: w } : { w, h };
}

function rectFits(map: MapData, x: number, y: number, w: number, h: number, area: AreaId): boolean {
  const pad = 4;
  const x0 = x - w / 2 - pad;
  const y0 = y - h / 2 - pad;
  const x1 = x + w / 2 + pad;
  const y1 = y + h / 2 + pad;
  const c0 = Math.floor(x0 / TILE);
  const c1 = Math.floor((x1 - 0.01) / TILE);
  const r0 = Math.floor(y0 / TILE);
  const r1 = Math.floor((y1 - 0.01) / TILE);
  const zi = ZONE_INDEX[area];
  for (let r = r0; r <= r1; r += 1) {
    for (let c = c0; c <= c1; c += 1) {
      if (c < 0 || r < 0 || c >= map.cols || r >= map.rows) return false;
      const i = idx(map.cols, c, r);
      if (map.blocked[i]) return false;
      if (map.zones[i] !== zi) return false;
    }
  }
  return true;
}

function overlaps(objects: MapObject[], x: number, y: number, w: number, h: number): boolean {
  const gap = 32;
  for (const a of objects) {
    const box = footprint(a.w, a.h, a.rot);
    if (Math.abs(a.x - x) < (box.w + w) / 2 + gap && Math.abs(a.y - y) < (box.h + h) / 2 + gap) return true;
  }
  return false;
}

function pickSpec(pool: Spec[], rng: () => number): Spec {
  let total = 0;
  const weights = pool.map((spec) => {
    const weight = 9000 / (spec.w * spec.h);
    total += weight;
    return weight;
  });
  let t = rng() * total;
  for (let i = 0; i < pool.length; i += 1) {
    t -= weights[i] ?? 0;
    if (t <= 0) return pool[i] ?? pool[0]!;
  }
  return pool[pool.length - 1] ?? pool[0]!;
}

export function generateMap(seed: number, area: AreaId, cols: number, rows: number): MapData {
  const g = { cols, rows };
  const blocked = new Uint8Array(cols * rows);
  const zones = new Uint8Array(cols * rows);
  const room = ZONE_INDEX[area];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const i = idx(cols, c, r);
      const wall = wallAt(area, g, c, r);
      blocked[i] = wall ? 1 : 0;
      zones[i] = wall || isCorridor(area, g, c, r) ? ZONE_INDEX.hall : room;
    }
  }
  const map: MapData = { seed, area, cols, rows, blocked, zones, objects: [] };
  const rng = mulberry32(seed);
  const pool = POOLS[area];
  const density = area === "warehouse" ? 0.09 : area === "office" ? 0.075 : area === "home" ? 0.065 : 0.06;
  const cap = Math.max(18, Math.round(cols * rows * density));
  let n = 0;

  const tryPlace = (spec: Spec, x: number, y: number, rot: number): boolean => {
    if (map.objects.length >= cap) return false;
    const box = footprint(spec.w, spec.h, rot);
    if (!rectFits(map, x, y, box.w, box.h, area)) return false;
    if (overlaps(map.objects, x, y, box.w, box.h)) return false;
    map.objects.push({
      id: `o-${n}`,
      kind: spec.kind,
      label: spec.label,
      x,
      y,
      w: spec.w,
      h: spec.h,
      rot,
      zone: area,
    });
    n += 1;
    return true;
  };

  const spots: { c: number; r: number }[] = [];
  for (let r = 1; r < rows - 1; r += 1) {
    for (let c = 1; c < cols - 1; c += 1) {
      const i = idx(cols, c, r);
      if (map.blocked[i] || map.zones[i] !== room) continue;
      spots.push({ c, r });
    }
  }
  const stride = Math.max(2, Math.round(Math.sqrt(Math.max(1, spots.length) / cap)));
  const windows: { c: number; r: number }[] = [];
  for (let r0 = 1; r0 < rows - 1; r0 += stride) {
    for (let c0 = 1; c0 < cols - 1; c0 += stride) {
      windows.push({ c: c0, r: r0 });
    }
  }
  for (let i = windows.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = windows[i]!;
    windows[i] = windows[j]!;
    windows[j] = tmp;
  }
  const used = new Set<number>();
  const tryTile = (c: number, r: number): boolean => {
    if (map.objects.length >= cap) return false;
    if (c < 1 || r < 1 || c >= cols - 1 || r >= rows - 1) return false;
    const key = r * cols + c;
    if (used.has(key)) return false;
    const i = idx(cols, c, r);
    if (map.blocked[i] || map.zones[i] !== room) return false;
    const spec = pickSpec(pool, rng);
    const rot = Math.floor(rng() * 4) * (Math.PI / 2);
    const x = (c + 0.5) * TILE + (rng() - 0.5) * 10;
    const y = (r + 0.5) * TILE + (rng() - 0.5) * 10;
    if (!tryPlace(spec, x, y, rot)) return false;
    used.add(key);
    return true;
  };
  for (const w of windows) {
    if (map.objects.length >= cap) break;
    let placed = false;
    for (let k = 0; k < 6 && !placed; k += 1) {
      const c = w.c + Math.floor(rng() * stride);
      const r = w.r + Math.floor(rng() * stride);
      placed = tryTile(c, r);
    }
  }
  for (let i = spots.length - 1; i > 0 && map.objects.length < cap; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = spots[i]!;
    spots[i] = spots[j]!;
    spots[j] = tmp;
  }
  for (const spot of spots) {
    if (map.objects.length >= cap) break;
    tryTile(spot.c, spot.r);
  }

  return map;
}

export function hallOf(map: MapData): { x: number; y: number } {
  return { x: (map.cols / 2) * TILE, y: (map.rows / 2) * TILE };
}

export function zoneAt(map: MapData, x: number, y: number): ZoneId {
  const c = Math.floor(x / TILE);
  const r = Math.floor(y / TILE);
  if (c < 0 || r < 0 || c >= map.cols || r >= map.rows) return "hall";
  const names: ZoneId[] = ["hall", "warehouse", "office", "home", "industrial"];
  return names[map.zones[idx(map.cols, c, r)]] ?? "hall";
}

export const ZONE_LABEL: Record<ZoneId, string> = {
  hall: "Atrium",
  warehouse: "Warehouse",
  office: "Office",
  home: "Home",
  industrial: "Industrial",
};

function circleHitsAabb(x: number, y: number, r: number, left: number, top: number, w: number, h: number): boolean {
  const cx = Math.max(left, Math.min(x, left + w));
  const cy = Math.max(top, Math.min(y, top + h));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy < r * r;
}

export interface SolidBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Body {
  id: string;
  x: number;
  y: number;
  alive: boolean;
  role: string;
  kind: string | null;
  ow: number;
  oh: number;
  rot: number;
}

function hitsBoxes(x: number, y: number, r: number, boxes: SolidBox[]): boolean {
  for (const s of boxes) {
    if (circleHitsAabb(x, y, r, s.x - s.w / 2, s.y - s.h / 2, s.w, s.h)) return true;
  }
  return false;
}

/** Living disguises other than `selfId`. Skips a box the mover is already inside so they can step back out. */
export function disguiseBoxes(bodies: Body[], selfId: string, x: number, y: number): SolidBox[] {
  const boxes: SolidBox[] = [];
  for (const a of bodies) {
    if (a.id === selfId || !a.alive || a.role !== "prop" || !a.kind) continue;
    const box = footprint(a.ow, a.oh, a.rot);
    if (circleHitsAabb(x, y, PLAYER_R, a.x - box.w / 2, a.y - box.h / 2, box.w, box.h)) continue;
    boxes.push({ x: a.x, y: a.y, w: box.w, h: box.h });
  }
  return boxes;
}

/** A disguised prop's furniture must not newly overlap someone else. */
function disguiseSwallows(self: Body, x: number, y: number, bodies: Body[]): boolean {
  if (self.role !== "prop" || !self.kind) return false;
  const box = footprint(self.ow, self.oh, self.rot);
  const left = x - box.w / 2;
  const top = y - box.h / 2;
  const oldLeft = self.x - box.w / 2;
  const oldTop = self.y - box.h / 2;
  for (const other of bodies) {
    if (other.id === self.id || !other.alive) continue;
    const hit = circleHitsAabb(other.x, other.y, PLAYER_R, left, top, box.w, box.h);
    if (!hit) continue;
    const was = circleHitsAabb(other.x, other.y, PLAYER_R, oldLeft, oldTop, box.w, box.h);
    if (!was) return true;
  }
  return false;
}

function overlapArea(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number): number {
  const ox = Math.min(ax + aw, bx + bw) - Math.max(ax, bx);
  const oy = Math.min(ay + ah, by + bh) - Math.max(ay, by);
  if (ox <= 0 || oy <= 0) return 0;
  return ox * oy;
}

/** How much of a disguise rectangle sits in walls or off the map. */
function wallOverlap(map: MapData, x: number, y: number, w: number, h: number): number {
  const left = x - w / 2;
  const top = y - h / 2;
  const right = left + w;
  const bottom = top + h;
  const worldR = map.cols * TILE;
  const worldB = map.rows * TILE;
  const clipL = Math.max(0, left);
  const clipT = Math.max(0, top);
  const clipR = Math.min(worldR, right);
  const clipB = Math.min(worldB, bottom);
  const insideW = Math.max(0, clipR - clipL);
  const insideH = Math.max(0, clipB - clipT);
  let area = w * h - insideW * insideH;
  if (insideW <= 0 || insideH <= 0) return area;
  const minC = Math.floor(clipL / TILE);
  const maxC = Math.floor((clipR - 1e-4) / TILE);
  const minR = Math.floor(clipT / TILE);
  const maxR = Math.floor((clipB - 1e-4) / TILE);
  for (let row = minR; row <= maxR; row += 1) {
    for (let c = minC; c <= maxC; c += 1) {
      if (c < 0 || row < 0 || c >= map.cols || row >= map.rows) continue;
      if (!map.blocked[idx(map.cols, c, row)]) continue;
      area += overlapArea(clipL, clipT, insideW, insideH, c * TILE, row * TILE, TILE, TILE);
    }
  }
  return area;
}

function bodyOverlap(left: number, top: number, w: number, h: number, other: Body): number {
  if (other.role === "prop" && other.kind && other.ow > 0 && other.oh > 0) {
    const box = footprint(other.ow, other.oh, other.rot);
    return overlapArea(left, top, w, h, other.x - box.w / 2, other.y - box.h / 2, box.w, box.h);
  }
  return overlapArea(left, top, w, h, other.x - PLAYER_R, other.y - PLAYER_R, PLAYER_R * 2, PLAYER_R * 2);
}

const OVERLAP_SLOP = 1;

/** True when a disguise rectangle pushes deeper into a wall, prop, or player. */
function disguiseDeeper(map: MapData, fromX: number, fromY: number, x: number, y: number, w: number, h: number, bodies: Body[], selfId: string): boolean {
  if (wallOverlap(map, x, y, w, h) > wallOverlap(map, fromX, fromY, w, h) + OVERLAP_SLOP) return true;
  const left = x - w / 2;
  const top = y - h / 2;
  const oldLeft = fromX - w / 2;
  const oldTop = fromY - h / 2;
  for (const o of map.objects) {
    const box = footprint(o.w, o.h, o.rot);
    const now = overlapArea(left, top, w, h, o.x - box.w / 2, o.y - box.h / 2, box.w, box.h);
    const was = overlapArea(oldLeft, oldTop, w, h, o.x - box.w / 2, o.y - box.h / 2, box.w, box.h);
    if (now > was + OVERLAP_SLOP) return true;
  }
  for (const other of bodies) {
    if (other.id === selfId || !other.alive) continue;
    const now = bodyOverlap(left, top, w, h, other);
    const was = bodyOverlap(oldLeft, oldTop, w, h, other);
    if (now > was + OVERLAP_SLOP) return true;
  }
  return false;
}

/** Slide on the map. A disguise collides as its full furniture shape. */
export function moveBody(map: MapData, self: Body, bodies: Body[], dx: number, dy: number): { x: number; y: number } {
  const boxes = disguiseBoxes(bodies, self.id, self.x, self.y);
  const shape = self.role === "prop" && self.kind && self.ow > 0 && self.oh > 0 ? footprint(self.ow, self.oh, self.rot) : null;
  let nx = self.x + dx;
  let ny = self.y + dy;
  const hitX =
    blockedAt(map, nx, self.y, PLAYER_R) ||
    hitsBoxes(nx, self.y, PLAYER_R, boxes) ||
    (shape ? disguiseDeeper(map, self.x, self.y, nx, self.y, shape.w, shape.h, bodies, self.id) : disguiseSwallows(self, nx, self.y, bodies));
  if (hitX) nx = self.x;
  const hitY =
    blockedAt(map, nx, ny, PLAYER_R) ||
    hitsBoxes(nx, ny, PLAYER_R, boxes) ||
    (shape
      ? disguiseDeeper(map, nx, self.y, nx, ny, shape.w, shape.h, bodies, self.id)
      : disguiseSwallows(self, nx, ny, bodies));
  if (hitY) ny = self.y;
  return { x: nx, y: ny };
}

export function blockedAt(map: MapData, x: number, y: number, r: number): boolean {
  const minC = Math.floor((x - r) / TILE);
  const maxC = Math.floor((x + r) / TILE);
  const minR = Math.floor((y - r) / TILE);
  const maxR = Math.floor((y + r) / TILE);
  for (let row = minR; row <= maxR; row += 1) {
    for (let c = minC; c <= maxC; c += 1) {
      if (c < 0 || row < 0 || c >= map.cols || row >= map.rows) return true;
      if (!map.blocked[idx(map.cols, c, row)]) continue;
      if (circleHitsAabb(x, y, r, c * TILE, row * TILE, TILE, TILE)) return true;
    }
  }
  for (const o of map.objects) {
    const box = footprint(o.w, o.h, o.rot);
    if (circleHitsAabb(x, y, r, o.x - box.w / 2, o.y - box.h / 2, box.w, box.h)) return true;
  }
  return false;
}

export function tryMove(map: MapData, x: number, y: number, r: number, dx: number, dy: number): { x: number; y: number } {
  let nx = x + dx;
  let ny = y + dy;
  if (blockedAt(map, nx, y, r)) nx = x;
  if (blockedAt(map, nx, ny, r)) ny = y;
  return { x: nx, y: ny };
}

export function distToFootprint(px: number, py: number, x: number, y: number, w: number, h: number, rot: number): number {
  const box = footprint(w, h, rot);
  const cx = Math.max(x - box.w / 2, Math.min(px, x + box.w / 2));
  const cy = Math.max(y - box.h / 2, Math.min(py, y + box.h / 2));
  return Math.hypot(px - cx, py - cy);
}

export function distToAabb(px: number, py: number, o: MapObject): number {
  return distToFootprint(px, py, o.x, o.y, o.w, o.h, o.rot);
}

/** A catch circle touches a person, or the furniture shape when they are disguised. */
export function pulseCircleTouches(cx: number, cy: number, x: number, y: number, kind: string | null, ow: number, oh: number, rot: number): boolean {
  if (kind && ow > 0 && oh > 0) return distToFootprint(cx, cy, x, y, ow, oh, rot) <= PULSE_MARK_R;
  return Math.hypot(x - cx, y - cy) <= PULSE_MARK_R + PLAYER_R;
}

export function nearestObject(map: MapData, x: number, y: number, maxDist = DISGUISE_REACH): MapObject | null {
  let best: MapObject | null = null;
  let bestD = maxDist;
  for (const o of map.objects) {
    const d = distToAabb(x, y, o);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

export function disguisePrompt(
  map: MapData,
  x: number,
  y: number,
  kind: ObjKind | null,
  ow: number,
  oh: number,
): { mode: "disguise" | "drop" | "none"; label: string } {
  const near = nearestObject(map, x, y);
  if (near && (kind !== near.kind || ow !== near.w || oh !== near.h)) {
    return { mode: "disguise", label: `Become ${near.label.toLowerCase()}` };
  }
  if (kind) return { mode: "drop", label: "Drop disguise" };
  return { mode: "none", label: "Stand by an object" };
}

export function findSpawn(map: MapData, rng: () => number, quad: number, used: { x: number; y: number }[]): { x: number; y: number } {
  const regions = [
    { c0: 2, c1: map.cols * 0.42, r0: 2, r1: map.rows * 0.42 },
    { c0: map.cols * 0.58, c1: map.cols - 2, r0: 2, r1: map.rows * 0.42 },
    { c0: 2, c1: map.cols * 0.42, r0: map.rows * 0.58, r1: map.rows - 2 },
    { c0: map.cols * 0.58, c1: map.cols - 2, r0: map.rows * 0.58, r1: map.rows - 2 },
  ];
  const b = regions[quad % regions.length] ?? regions[0]!;
  for (let i = 0; i < 50; i += 1) {
    const x = (b.c0 + rng() * (b.c1 - b.c0)) * TILE + TILE * 0.5;
    const y = (b.r0 + rng() * (b.r1 - b.r0)) * TILE + TILE * 0.5;
    if (blockedAt(map, x, y, PLAYER_R + 4)) continue;
    if (used.some((u) => Math.hypot(u.x - x, u.y - y) < 56)) continue;
    return { x, y };
  }
  return hallOf(map);
}