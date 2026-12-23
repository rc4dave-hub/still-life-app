export const TILE = 48;
export const MAX_PLAYERS = 10;
export const COLS = 48;
export const ROWS = 38;
export const WORLD_W = COLS * TILE;
export const WORLD_H = ROWS * TILE;
export const PLAYER_R = 13;
/** Hunter pace. Props are faster out of disguise and slower while disguised. */
export const BASE_SPEED = 178;
export const HUNTER_SPEED = BASE_SPEED;
export const ROUND_SECONDS = 240;
export const VOTE_SECONDS = 20;
export const CONE_RANGE = 620;
export const CONE_FOV = 1.45;
/** Light that sits on the hunter, not the beam. Twice the old pocket. */
export const AURA_RADIUS = 52;
/** Still or moving, a catch circle can grab anyone it touches inside this reach. */
export const PULSE_RADIUS = AURA_RADIUS * 1.5;
export const PULSE_COOLDOWN = 20;
/** How long the spinning marks stay up after Catch still. */
export const PULSE_MARK = 2;
/** Each red circle. Its outer edge sits on `PULSE_RADIUS`. */
export const PULSE_MARK_R = PULSE_RADIUS / 2;
const PULSE_SPIN = Math.PI * 3;

export function pulseMarkOffset(elapsed: number, index: number): { x: number; y: number } {
  const orbit = PULSE_RADIUS - PULSE_MARK_R;
  const a = elapsed * PULSE_SPIN + index * Math.PI;
  return { x: Math.cos(a) * orbit, y: Math.sin(a) * orbit };
}
export const MOVE_SPEED = 18;
/** A disguise quarter-turn takes this long, and it keeps going while you walk. */
export const ROTATE_SECONDS = 0.5;
/** A disguised prop must stay still this long before they can drop the disguise. */
export const DROP_STILL_SECONDS = 0.5;
export const DISGUISE_REACH = 40;
export const SCORE_OPTIONS = [800, 1200, 2000, 3200] as const;

export type Role = "hunter" | "prop";
export type Phase = "lobby" | "play" | "vote" | "matchend";
export type AreaId = "home" | "office" | "industrial" | "warehouse";
export type ZoneId = "hall" | AreaId;
export type EndReason = "time" | "cleared" | "score" | null;

export const AREAS: { id: AreaId; label: string; hint: string }[] = [
  { id: "home", label: "Home", hint: "Beds, sofas, lamps" },
  { id: "office", label: "Office", hint: "Desks, chairs, copiers" },
  { id: "industrial", label: "Industrial", hint: "Presses, tanks, pipes" },
  { id: "warehouse", label: "Warehouse", hint: "Crates, pallets, shelves" },
];

export type ObjKind =
  | "crate"
  | "barrel"
  | "drum"
  | "pallet"
  | "pipes"
  | "generator"
  | "forklift"
  | "press"
  | "lamp"
  | "plant"
  | "tv"
  | "dining"
  | "fridge"
  | "armchair"
  | "sofa"
  | "bed"
  | "produce"
  | "cart"
  | "shelf"
  | "checkout"
  | "freezer"
  | "display"
  | "walkin"
  | "chair"
  | "monitor"
  | "cooler"
  | "cabinet"
  | "desk"
  | "copier"
  | "conference"
  | "locker"
  | "tank"
  | "lathe"
  | "conveyor"
  | "toolbox"
  | "valve"
  | "dresser"
  | "bookshelf"
  | "nightstand"
  | "printer"
  | "whiteboard"
  | "partition";

export interface MapObject {
  id: string;
  kind: ObjKind;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  zone: ZoneId;
}

export interface MapData {
  seed: number;
  area: AreaId;
  cols: number;
  rows: number;
  blocked: Uint8Array;
  zones: Uint8Array;
  objects: MapObject[];
}

/** Fewer players get a smaller floor. Ten players use the largest building. */
export function mapExtent(players: number): { cols: number; rows: number } {
  const n = Math.max(2, Math.min(MAX_PLAYERS, Math.round(players) || 2));
  const t = (n - 2) / 6;
  const cols = Math.round(24 + t * 18);
  const rows = Math.round(18 + t * 14);
  return { cols: cols + (cols % 2), rows: rows + (rows % 2) };
}

export interface Settings {
  hunters: number;
  props: number;
  scoreLimit: number;
  fill: boolean;
  area: AreaId;
}

export interface Seat {
  id: string;
  name: string;
  hunter: boolean;
  bot?: boolean;
  handicap?: boolean;
}

export interface RosterEntry {
  id: string;
  name: string;
  bot: boolean;
  role: Role;
  handicap: boolean;
}

export interface Stick {
  mx: number;
  my: number;
  ax: number;
  ay: number;
  disguise: boolean;
  drop: boolean;
  rotate: boolean;
  pulse: boolean;
  vote: string | null;
}

export const ZERO_STICK: Stick = {
  mx: 0,
  my: 0,
  ax: 0,
  ay: 0,
  disguise: false,
  drop: false,
  rotate: false,
  pulse: false,
  vote: null,
};

export interface SnapPlayer {
  id: string;
  name: string;
  bot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  aim: number;
  role: Role;
  alive: boolean;
  kind: ObjKind | null;
  label: string | null;
  ow: number;
  oh: number;
  rot: number;
  score: number;
  hunted: number;
  pulse: number;
  /** Seconds spent still while disguised. Dropping needs `DROP_STILL_SECONDS`. */
  stillFor: number;
  handicap: boolean;
}

export interface Snap {
  phase: Exclude<Phase, "lobby">;
  timeLeft: number;
  voteLeft: number;
  seed: number;
  area: AreaId;
  cols: number;
  rows: number;
  round: number;
  limit: number;
  hunterSlots: number;
  votes: Record<string, string>;
  winnerId: string | null;
  endReason: EndReason;
  players: SnapPlayer[];
}

export interface LobbyView {
  code: string;
  hostId: string;
  settings: Settings;
  seats: Seat[];
  roster: RosterEntry[];
  canStart: boolean;
  reason: string | null;
  private?: boolean;
}

/** One fixed simulation tick of analog input. `seq` is monotonic per client. */
export interface InputCmd {
  seq: number;
  mx: number;
  my: number;
  ax: number;
  ay: number;
}

export type NetMsg =
  | { t: "hello"; name: string; password?: string }
  | { t: "lobby"; lobby: LobbyView }
  | { t: "in"; seq: number; cmds: InputCmd[] }
  | { t: "act"; kind: "disguise" | "drop" | "rotate" | "pulse" | "vote"; target?: string }
  | { t: "snap"; seq: number; ack: Record<string, number>; snap: Snap }
  | { t: "reset" }
  | { t: "deny"; reason: string }
  | { t: "kicked"; reason: string };

/** A full round disguised as the largest object on the map. */
export const MAX_DISGUISE_SCORE = 700;

export function areaSpan(objects: { w: number; h: number }[]): { min: number; max: number } {
  let min = Infinity;
  let max = 0;
  for (const o of objects) {
    const area = o.w * o.h;
    if (area <= 0) continue;
    if (area < min) min = area;
    if (area > max) max = area;
  }
  if (!Number.isFinite(min) || max <= 0) return { min: 1, max: 1 };
  return { min, max };
}

/** Size bonus against this map. The smallest object is ×1 — no multiplier. */
export function disguiseMultiplier(area: number, minArea: number): number {
  if (minArea <= 0) return 1;
  return Math.max(1, area / minArea);
}

/** Points per second while disguised. The largest object pays out MAX_DISGUISE_SCORE over a full round. */
export function disguiseRate(area: number, maxArea: number): number {
  if (maxArea <= 0) return 0;
  return (MAX_DISGUISE_SCORE / ROUND_SECONDS) * clamp(area / maxArea, 0, 1);
}

/** Walk speed. Hunters set the pace. A bare prop is 10% faster. A disguise slows you by size, from 5% up to 35% under that pace. */
export function speedFor(role: Role, disguised: boolean, w = 0, h = 0): number {
  if (role === "hunter") return BASE_SPEED;
  if (!disguised) return BASE_SPEED * 1.1;
  const t = clamp((w * h - 1100) / 6300, 0, 1);
  return BASE_SPEED * (1 - (0.05 + 0.3 * t));
}

/** Hunter points for capturing any prop, disguised or not, by touch or Catch still. */
export const CATCH_BOUNTY = 100;

export function bountyFor(): number {
  return CATCH_BOUNTY;
}

export function formatRate(rate: number): string {
  return Number.isInteger(rate) ? String(rate) : rate.toFixed(1);
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

/** Seconds still left before a disguised prop can drop. Zero once the wait is done. */
export function dropStillLeft(self: { kind: unknown; stillFor: number } | null): number {
  if (!self?.kind) return 0;
  if (self.stillFor + 1e-6 >= DROP_STILL_SECONDS) return 0;
  return Math.max(0, DROP_STILL_SECONDS - self.stillFor);
}

/** Tenths countdown while the drop wait is running: 0.5s, 0.4s, … 0.1s. */
export function dropStillLabel(stillLeft: number): string {
  const tenths = Math.max(1, Math.ceil(stillLeft * 10 - 1e-6));
  return `${(tenths / 10).toFixed(1)}s`;
}

/** Desktop hides the phone action button, so the corner Drop disguise control needs its own readout. */
export function dropDisguiseControlLabel(stillLeft: number): string {
  return stillLeft > 0 ? dropStillLabel(stillLeft) : "Drop disguise";
}

export function wrapAngle(a: number): number {
  let v = a;
  while (v > Math.PI) v -= Math.PI * 2;
  while (v < -Math.PI) v += Math.PI * 2;
  return v;
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/** One full turn of the beam takes 1.5 seconds. */
export const AIM_TURN_RATE = (Math.PI * 2) / 1.5;

/** Turn toward `desired` at most `rate` radians per second. A full turn takes 1.5 seconds. */
export function slewAngle(current: number, desired: number, dt: number, rate = AIM_TURN_RATE): number {
  const delta = wrapAngle(desired - current);
  const max = Math.max(0, rate) * Math.max(0, dt);
  if (Math.abs(delta) <= max) return wrapAngle(desired);
  return wrapAngle(current + Math.sign(delta) * max);
}

export function inCone(hx: number, hy: number, aim: number, px: number, py: number): boolean {
  const dx = px - hx;
  const dy = py - hy;
  const dist = Math.hypot(dx, dy);
  if (dist > CONE_RANGE) return false;
  if (dist <= AURA_RADIUS) return true;
  return Math.abs(wrapAngle(Math.atan2(dy, dx) - aim)) < CONE_FOV / 2;
}

export interface LobbyListing {
  code: string;
  hostName: string;
  hunters: number;
  props: number;
  scoreLimit: number;
  area: AreaId;
  players: number;
  maxPlayers: number;
  /** True when the host locked the lobby with a password. */
  private?: boolean;
  /** Set when this listing lives on another phone. Joining opens that phone. */
  origin?: string;
}

export function makeCode(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  let code = "";
  for (let i = 0; i < 4; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export function roomId(code: string): string {
  return `sl-${code}`;
}

export function cleanName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim().slice(0, 16);
  return name.length > 0 ? name : "Player";
}
