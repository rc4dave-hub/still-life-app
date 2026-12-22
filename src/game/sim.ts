import { blockedAt, distToAabb, distToFootprint, findSpawn, footprint, generateMap, hallOf, moveBody, nearestObject, pulseCircleTouches, type Body } from "./map.ts";
import { hash01, mulberry32 } from "./rng.ts";
import {
  bountyFor,
  CONE_RANGE,
  DISGUISE_REACH,
  DROP_STILL_SECONDS,
  areaSpan,
  disguiseRate,
  type EndReason,
  inCone,
  MOVE_SPEED,
  ROTATE_SECONDS,
  type MapData,
  mapExtent,
  MAX_PLAYERS,
  PLAYER_R,
  PULSE_COOLDOWN,
  PULSE_MARK,
  PULSE_RADIUS,
  pulseMarkOffset,
  type Role,
  ROUND_SECONDS,
  type RosterEntry,
  type Seat,
  type Settings,
  type Snap,
  type SnapPlayer,
  type Stick,
  slewAngle,
  speedFor,
  TILE,
  VOTE_SECONDS,
  wrapAngle,
  ZERO_STICK,
  type ObjKind,
} from "./types.ts";

const BOT_NAMES = [
  "Shift lead",
  "Night clerk",
  "Intern",
  "Janitor",
  "Shopper",
  "Auditor",
  "Loader",
  "Reception",
];

export interface Actor {
  id: string;
  name: string;
  bot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  aim: number;
  /** Radians per second the beam turned on the last step. Rendering only. */
  aimW: number;
  role: Role;
  alive: boolean;
  kind: ObjKind | null;
  label: string | null;
  ow: number;
  oh: number;
  rot: number;
  /** Radians still left in the current turn. Movement does not cancel it. */
  turn: number;
  /** Seconds spent still while disguised. Dropping needs `DROP_STILL_SECONDS`. */
  stillFor: number;
  score: number;
  hunted: number;
  cool: number;
  pulse: number;
  handicap: boolean;
  caughtBy: string | null;
  botTimer: number;
  botSeek: boolean;
  botTx: number;
  botTy: number;
  botAim: number;
  botStuck: number;
  botMarkX: number;
  botMarkY: number;
  botPath: { x: number; y: number }[];
  botHideId: string | null;
}

export interface Sim {
  map: MapData;
  actors: Actor[];
  seed: number;
  settings: Settings;
  phase: "play" | "vote" | "matchend";
  timeLeft: number;
  voteLeft: number;
  votes: Record<string, string>;
  round: number;
  winnerId: string | null;
  endReason: EndReason;
  hunterSlots: number;
  rng: () => number;
}

export function applyStandIns(seats: Seat[], settings: Settings): Seat[] {
  const humans = seats.filter((s) => !s.bot).slice(0, MAX_PLAYERS);
  if (!settings.fill) return humans;
  const total = Math.min(MAX_PLAYERS, Math.max(2, settings.hunters + settings.props));
  const need = Math.max(0, total - humans.length);
  const existing = seats.filter((s) => s.bot);
  const ordered = [...existing.filter((s) => s.hunter), ...existing.filter((s) => !s.hunter)];
  const bots = ordered.slice(0, need);
  let n = bots.reduce((max, s) => {
    const num = Number(s.id.slice(4));
    return Number.isFinite(num) ? Math.max(max, num) : max;
  }, 0);
  while (bots.length < need) {
    n += 1;
    const name = BOT_NAMES[(n - 1) % BOT_NAMES.length] ?? "Stand-in";
    const suffix = n > BOT_NAMES.length ? ` ${n}` : "";
    bots.push({ id: `bot-${n}`, name: `${name}${suffix}`, hunter: false, bot: true });
  }
  return [...humans, ...bots];
}

function rosterEntry(seat: Seat, role: Role): RosterEntry {
  return {
    id: seat.id,
    name: seat.name,
    bot: Boolean(seat.bot),
    role,
    handicap: Boolean(seat.handicap),
  };
}

export function planRoster(
  seats: Seat[],
  settings: Settings,
  fill: boolean,
): { ok: boolean; reason: string | null; roster: RosterEntry[] } {
  const humans = seats.filter((s) => !s.bot).slice(0, MAX_PLAYERS);
  if (!fill) {
    if (humans.length < 2) {
      return {
        ok: false,
        reason: "Wait for another player, or fill the empty seats.",
        roster: humans.map((h) => rosterEntry(h, h.hunter ? "hunter" : "prop")),
      };
    }
    let hCount = Math.min(settings.hunters, humans.length - 1);
    hCount = Math.max(1, hCount);
    const hunters: Seat[] = [];
    for (const seat of humans) {
      if (seat.hunter && hunters.length < hCount) hunters.push(seat);
    }
    for (const seat of humans) {
      if (hunters.length >= hCount) break;
      if (!hunters.includes(seat)) hunters.push(seat);
    }
    const ids = new Set(hunters.map((h) => h.id));
    return {
      ok: true,
      reason: null,
      roster: humans.map((h) => rosterEntry(h, ids.has(h.id) ? "hunter" : "prop")),
    };
  }
  const total = settings.hunters + settings.props;
  if (humans.length > total) {
    return {
      ok: false,
      reason: "More players than seats. Raise the hunter or prop count.",
      roster: [],
    };
  }
  const body = applyStandIns(seats, settings);
  const chosen: Seat[] = [];
  for (const seat of body) {
    if (seat.hunter && chosen.length < settings.hunters) chosen.push(seat);
  }
  for (const seat of body) {
    if (chosen.length >= settings.hunters) break;
    if (!chosen.includes(seat)) chosen.push(seat);
  }
  const ids = new Set(chosen.map((s) => s.id));
  if (body.length < 2) {
    return {
      ok: false,
      reason: "Wait for another player, or fill the empty seats.",
      roster: body.map((s) => rosterEntry(s, ids.has(s.id) ? "hunter" : "prop")),
    };
  }
  return {
    ok: true,
    reason: null,
    roster: body.map((s) => rosterEntry(s, ids.has(s.id) ? "hunter" : "prop")),
  };
}

function placeActors(map: MapData, roster: RosterEntry[], rng: () => number): Actor[] {
  const used: { x: number; y: number }[] = [];
  const hall = hallOf(map);
  let hi = 0;
  let pi = 0;
  return roster.map((r) => {
    let x = hall.x;
    let y = hall.y;
    if (r.role === "hunter") {
      x = hall.x + (hi - 0.5) * 36;
      y = hall.y;
      hi += 1;
    } else {
      const spot = findSpawn(map, rng, pi % 4, used);
      x = spot.x;
      y = spot.y;
      pi += 1;
    }
    used.push({ x, y });
    return {
      id: r.id,
      name: r.name,
      bot: r.bot,
      x,
      y,
      vx: 0,
      vy: 0,
      aim: -Math.PI / 2,
      aimW: 0,
      role: r.role,
      alive: true,
      kind: null,
      label: null,
      ow: 0,
      oh: 0,
      rot: 0,
      turn: 0,
      stillFor: 0,
      score: 0,
      hunted: r.role === "hunter" ? 1 : 0,
      cool: 0,
      pulse: 0,
      handicap: r.handicap,
      caughtBy: null,
      botTimer: 0,
      botSeek: false,
      botTx: x,
      botTy: y,
      botAim: rng() * Math.PI * 2,
      botStuck: 0,
      botMarkX: x,
      botMarkY: y,
      botPath: [],
      botHideId: null,
    };
  });
}

export function createMatch(roster: RosterEntry[], seed: number, settings: Settings): Sim {
  const extent = mapExtent(roster.length);
  const map = generateMap(seed, settings.area, extent.cols, extent.rows);
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const actors = placeActors(map, roster, rng);
  return {
    map,
    actors,
    seed,
    settings,
    phase: "play",
    timeLeft: ROUND_SECONDS,
    voteLeft: 0,
    votes: {},
    round: 1,
    winnerId: null,
    endReason: null,
    hunterSlots: Math.max(1, roster.filter((r) => r.role === "hunter").length),
    rng,
  };
}

function applyDisguise(actor: Actor, map: MapData) {
  const near = nearestObject(map, actor.x, actor.y);
  if (!near) return;
  actor.kind = near.kind;
  actor.label = near.label;
  actor.ow = near.w;
  actor.oh = near.h;
  actor.rot = near.rot;
  actor.turn = 0;
  actor.stillFor = 0;
  actor.botHideId = near.id;
}

function clearDisguise(actor: Actor) {
  actor.kind = null;
  actor.label = null;
  actor.ow = 0;
  actor.oh = 0;
  actor.rot = 0;
  actor.turn = 0;
  actor.stillFor = 0;
}

function canDropDisguise(actor: Actor): boolean {
  return Boolean(actor.kind) && actor.stillFor + 1e-9 >= DROP_STILL_SECONDS;
}

function segmentClear(map: MapData, x0: number, y0: number, x1: number, y1: number): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 16));
  for (let s = 1; s <= steps; s += 1) {
    const t = s / steps;
    if (blockedAt(map, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, PLAYER_R - 1)) return false;
  }
  return true;
}

function tileWalkable(map: MapData, c: number, r: number): boolean {
  if (c < 0 || r < 0 || c >= map.cols || r >= map.rows) return false;
  return !blockedAt(map, (c + 0.5) * TILE, (r + 0.5) * TILE, PLAYER_R);
}

/** Walk the open tiles to a spot beside a piece of furniture, not through it. */
function planHide(sim: Sim, actor: Actor) {
  const map = sim.map;
  const cols = map.cols;
  const rows = map.rows;
  const sc = Math.max(0, Math.min(cols - 1, Math.floor(actor.x / TILE)));
  const sr = Math.max(0, Math.min(rows - 1, Math.floor(actor.y / TILE)));
  const dist = new Int16Array(cols * rows);
  dist.fill(-1);
  const parent = new Int32Array(cols * rows);
  const q: number[] = [];
  const seed = (c: number, r: number, d: number) => {
    if (!tileWalkable(map, c, r)) return;
    const i = r * cols + c;
    if (dist[i] !== -1) return;
    dist[i] = d;
    parent[i] = i;
    q.push(i);
  };
  seed(sc, sr, 0);
  if (q.length === 0) {
    for (let r = sr - 2; r <= sr + 2; r += 1) {
      for (let c = sc - 2; c <= sc + 2; c += 1) seed(c, r, 1);
    }
  }
  let qi = 0;
  while (qi < q.length) {
    const i = q[qi]!;
    qi += 1;
    const c = i % cols;
    const r = (i / cols) | 0;
    const d = dist[i]!;
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nc = c + dc;
      const nr = r + dr;
      if (!tileWalkable(map, nc, nr)) continue;
      if (!segmentClear(map, (c + 0.5) * TILE, (r + 0.5) * TILE, (nc + 0.5) * TILE, (nr + 0.5) * TILE)) continue;
      const ni = nr * cols + nc;
      if (dist[ni] !== -1) continue;
      dist[ni] = d + 1;
      parent[ni] = i;
      q.push(ni);
    }
  }

  const hunters = sim.actors.filter((a) => a.role === "hunter" && a.alive);
  const reach = DISGUISE_REACH - 2;
  let bestTile = -1;
  let bestObj: (typeof map.objects)[number] | null = null;
  let bestScore = -Infinity;
  for (const o of map.objects) {
    if (o.id === actor.botHideId) continue;
    const box = footprint(o.w, o.h, o.rot);
    const c0 = Math.max(0, Math.floor((o.x - box.w / 2 - reach) / TILE));
    const c1 = Math.min(cols - 1, Math.floor((o.x + box.w / 2 + reach) / TILE));
    const r0 = Math.max(0, Math.floor((o.y - box.h / 2 - reach) / TILE));
    const r1 = Math.min(rows - 1, Math.floor((o.y + box.h / 2 + reach) / TILE));
    let tile = -1;
    let tileCost = 1e9;
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        const i = r * cols + c;
        if (dist[i] < 0) continue;
        const edge = distToAabb((c + 0.5) * TILE, (r + 0.5) * TILE, o);
        if (edge > reach) continue;
        const cost = dist[i]! * 48 + edge;
        if (cost < tileCost) {
          tileCost = cost;
          tile = i;
        }
      }
    }
    if (tile < 0) continue;
    const steps = dist[tile]!;
    const away = hunters.reduce((m, h) => Math.min(m, Math.hypot(h.x - o.x, h.y - o.y)), 4000);
    const travel = steps < 2 ? -120 : Math.min(steps, 26) * 7;
    const score = away * 0.2 + travel + sim.rng() * 40;
    if (score > bestScore) {
      bestScore = score;
      bestTile = tile;
      bestObj = o;
    }
  }

  if (!bestObj || bestTile < 0) {
    actor.botHideId = null;
    actor.botPath = [];
    const hall = hallOf(map);
    actor.botTx = hall.x + (sim.rng() - 0.5) * TILE * 2;
    actor.botTy = hall.y + (sim.rng() - 0.5) * TILE * 2;
    return;
  }

  const path: { x: number; y: number }[] = [];
  let i = bestTile;
  for (let n = 0; n < cols * rows && parent[i] !== i; n += 1) {
    const c = i % cols;
    const r = (i / cols) | 0;
    path.push({ x: (c + 0.5) * TILE, y: (r + 0.5) * TILE });
    i = parent[i]!;
  }
  path.reverse();
  while (path.length && Math.hypot(path[0]!.x - actor.x, path[0]!.y - actor.y) < 22) path.shift();
  actor.botPath = path;
  actor.botTx = bestObj.x;
  actor.botTy = bestObj.y;
}

function botStick(sim: Sim, actor: Actor, dt: number): Stick {
  const stick: Stick = { ...ZERO_STICK };
  if (!actor.alive) return stick;
  if (actor.role === "prop") {
    if (actor.botTimer > 0 && actor.kind) {
      actor.botTimer -= dt;
      actor.botStuck = 0;
      actor.botMarkX = actor.x;
      actor.botMarkY = actor.y;
      if (actor.botTimer <= 0) {
        stick.drop = true;
        actor.botSeek = false;
        actor.botPath = [];
      }
      return stick;
    }
    const near = nearestObject(sim.map, actor.x, actor.y);
    if (!actor.kind && near && near.id !== actor.botHideId) {
      stick.disguise = true;
      actor.botTimer = 2.6 + sim.rng() * 3.6;
      actor.botSeek = false;
      actor.botPath = [];
      actor.botStuck = 0;
      return stick;
    }
    const shifted = Math.hypot(actor.x - actor.botMarkX, actor.y - actor.botMarkY);
    if (shifted > 14) {
      actor.botStuck = 0;
      actor.botMarkX = actor.x;
      actor.botMarkY = actor.y;
    } else {
      actor.botStuck += dt;
    }
    const arrived = actor.botPath.length === 0 && Math.hypot(actor.botTx - actor.x, actor.botTy - actor.y) < 22;
    if (!actor.botSeek || arrived || actor.botStuck > 0.55) {
      planHide(sim, actor);
      actor.botSeek = true;
      actor.botStuck = 0;
    }
    if (actor.botPath.length) {
      const wp = actor.botPath[0]!;
      if (Math.hypot(wp.x - actor.x, wp.y - actor.y) < 20) actor.botPath.shift();
    }
    const next = actor.botPath[0];
    const tx = next ? next.x : actor.botTx;
    const ty = next ? next.y : actor.botTy;
    const dx = tx - actor.x;
    const dy = ty - actor.y;
    const mag = Math.hypot(dx, dy) || 1;
    stick.mx = dx / mag;
    stick.my = dy / mag;
    return stick;
  }
  actor.botTimer -= dt;
  actor.botAim += dt * 0.9;
  let prey: Actor | null = null;
  let preyD = CONE_RANGE;
  for (const other of sim.actors) {
    if (other.role !== "prop" || !other.alive) continue;
    const d = Math.hypot(other.x - actor.x, other.y - actor.y);
    const moving = Math.hypot(other.vx, other.vy) > 28;
    const seen = inCone(actor.x, actor.y, actor.aim, other.x, other.y) && (!other.kind || moving);
    if (seen && d < preyD) {
      prey = other;
      preyD = d;
    }
  }
  if (prey) {
    const dx = prey.x - actor.x;
    const dy = prey.y - actor.y;
    const dist = Math.hypot(dx, dy) || 1;
    stick.mx = dx / dist;
    stick.my = dy / dist;
    stick.ax = dx / dist;
    stick.ay = dy / dist;
    return stick;
  }
  if (actor.botTimer <= 0 || Math.hypot(actor.botTx - actor.x, actor.botTy - actor.y) < 22) {
    const objs = sim.map.objects;
    const o = objs[Math.floor(sim.rng() * objs.length)];
    if (o) {
      actor.botTx = o.x + (sim.rng() - 0.5) * 30;
      actor.botTy = o.y + (sim.rng() - 0.5) * 30;
    } else {
      const hall = hallOf(sim.map);
      actor.botTx = hall.x;
      actor.botTy = hall.y;
    }
    actor.botTimer = 3 + sim.rng() * 4;
  }
  const dx = actor.botTx - actor.x;
  const dy = actor.botTy - actor.y;
  const dist = Math.hypot(dx, dy) || 1;
  stick.mx = dx / dist;
  stick.my = dy / dist;
  const aim = Math.atan2(dy, dx) + Math.sin(actor.botAim) * 0.7;
  stick.ax = Math.cos(aim);
  stick.ay = Math.sin(aim);
  if (actor.pulse <= 0) {
    const close = sim.actors.some(
      (other) => other.role === "prop" && other.alive && Math.hypot(other.x - actor.x, other.y - actor.y) <= PULSE_RADIUS,
    );
    if (close) stick.pulse = true;
  }
  return stick;
}

export function toBody(a: LocomotionState): Body {
  return {
    id: a.id,
    x: a.x,
    y: a.y,
    alive: a.alive,
    role: a.role,
    kind: a.kind,
    ow: a.ow,
    oh: a.oh,
    rot: a.rot,
  };
}

/** Fields locomotion reads and writes. `Actor` satisfies this. */
export interface LocomotionState {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  aim: number;
  aimW: number;
  role: Role;
  alive: boolean;
  kind: ObjKind | null;
  ow: number;
  oh: number;
  rot: number;
}

/**
 * Move and aim one body for `dt` seconds. Host ticks and client prediction both
 * call this so a replay of the same sticks reproduces the host path.
 */
export function applyLocomotion(
  motion: LocomotionState,
  stick: { mx: number; my: number; ax: number; ay: number },
  dt: number,
  map: MapData,
  bodies: Body[],
): void {
  if (!motion.alive) {
    motion.vx = 0;
    motion.vy = 0;
    return;
  }
  let mx = stick.mx;
  let my = stick.my;
  const mag = Math.hypot(mx, my);
  if (mag > 1) {
    mx /= mag;
    my /= mag;
  }
  const speed = speedFor(motion.role, Boolean(motion.kind), motion.ow, motion.oh);
  const beforeX = motion.x;
  const beforeY = motion.y;
  const moved = moveBody(map, toBody(motion), bodies, mx * speed * dt, my * speed * dt);
  motion.x = moved.x;
  motion.y = moved.y;
  motion.vx = (motion.x - beforeX) / dt;
  motion.vy = (motion.y - beforeY) / dt;
  const am = Math.hypot(stick.ax, stick.ay);
  const prevAim = motion.aim;
  if (motion.role === "hunter") {
    if (am > 0.2) motion.aim = slewAngle(motion.aim, Math.atan2(stick.ay, stick.ax), dt);
  } else if (mag > 0.2) {
    motion.aim = Math.atan2(my, mx);
  }
  motion.aimW = wrapAngle(motion.aim - prevAim) / Math.max(dt, 1e-4);
}

function integrate(sim: Sim, actor: Actor, stick: Stick, dt: number) {
  applyLocomotion(actor, stick, dt, sim.map, sim.actors.map(toBody));
  if (!actor.alive) return;
  // Turning is independent of walking. Each quarter-turn takes ROTATE_SECONDS
  // and extra presses queue instead of being dropped.
  if (stick.rotate && actor.kind) actor.turn += Math.PI / 2;
  if (actor.kind && actor.turn > 1e-4) {
    const stepTurn = Math.min(actor.turn, (Math.PI / 2 / ROTATE_SECONDS) * dt);
    actor.turn -= stepTurn;
    actor.rot = wrapAngle(actor.rot + stepTurn);
  } else {
    actor.turn = 0;
  }
  if (stick.disguise) applyDisguise(actor, sim.map);
  if (actor.kind) {
    if (movingOf(actor)) actor.stillFor = 0;
    else actor.stillFor += dt;
  } else {
    actor.stillFor = 0;
  }
  if (stick.drop && canDropDisguise(actor)) clearDisguise(actor);
  if (actor.cool > 0) actor.cool -= dt;
  if (actor.pulse > 0) actor.pulse = Math.max(0, actor.pulse - dt);
}

function captureRadius(actor: Actor): number {
  if (!actor.kind) return PLAYER_R;
  return Math.max(16, Math.min(actor.ow, actor.oh) * 0.42);
}

function movingOf(actor: Actor): boolean {
  return Math.hypot(actor.vx, actor.vy) > MOVE_SPEED;
}

function grantCatch(hunter: Actor, prop: Actor) {
  prop.alive = false;
  prop.caughtBy = hunter.id;
  prop.vx = 0;
  prop.vy = 0;
  hunter.score += bountyFor(prop.ow, prop.oh, Boolean(prop.kind));
  hunter.cool = 0.35;
}

function eligibleVote(sim: Sim, id: string): boolean {
  const target = sim.actors.find((a) => a.id === id);
  return Boolean(target && target.role !== "hunter");
}

function finishMatch(sim: Sim) {
  let best: Actor | null = null;
  for (const a of sim.actors) {
    if (!best || a.score > best.score || (a.score === best.score && a.id < best.id)) best = a;
  }
  sim.phase = "matchend";
  sim.winnerId = best?.id ?? null;
  sim.timeLeft = Math.max(0, sim.timeLeft);
}

function endRound(sim: Sim, reason: Exclude<EndReason, null>) {
  const leader = sim.actors.reduce((b, a) => (a.score > b.score ? a : b), sim.actors[0]!);
  if (leader && leader.score >= sim.settings.scoreLimit) {
    sim.endReason = "score";
    finishMatch(sim);
    return;
  }
  if (reason === "score") {
    sim.endReason = "score";
    finishMatch(sim);
    return;
  }
  sim.phase = "vote";
  sim.voteLeft = VOTE_SECONDS;
  sim.votes = {};
  sim.endReason = reason;
}

function resolveVotes(sim: Sim) {
  const tally = new Map<string, number>();
  for (const target of Object.values(sim.votes)) {
    tally.set(target, (tally.get(target) ?? 0) + 1);
  }
  const ranked = [...sim.actors]
    .filter((a) => a.role !== "hunter")
    .sort((a, b) => {
      const dv = (tally.get(b.id) ?? 0) - (tally.get(a.id) ?? 0);
      if (dv) return dv;
      if (a.hunted !== b.hunted) return a.hunted - b.hunted;
      if (a.score !== b.score) return a.score - b.score;
      return a.id < b.id ? -1 : 1;
    });
  const picks = ranked.slice(0, sim.hunterSlots);
  if (picks.length < sim.hunterSlots) {
    const leftovers = sim.actors
      .filter((a) => a.role === "hunter")
      .sort((a, b) => a.hunted - b.hunted || a.score - b.score || (a.id < b.id ? -1 : 1));
    for (const extra of leftovers) {
      if (picks.length >= sim.hunterSlots) break;
      picks.push(extra);
    }
  }
  const hunterIds = new Set(picks.map((a) => a.id));
  const hall = hallOf(sim.map);
  const used: { x: number; y: number }[] = [];
  let hi = 0;
  let pi = 0;
  for (const actor of sim.actors) {
    actor.role = hunterIds.has(actor.id) ? "hunter" : "prop";
    actor.alive = true;
    actor.caughtBy = null;
    clearDisguise(actor);
    actor.cool = 0;
    actor.pulse = 0;
    actor.vx = 0;
    actor.vy = 0;
    if (actor.role === "hunter") {
      actor.hunted += 1;
      actor.x = hall.x + (hi - 0.5) * 36;
      actor.y = hall.y;
      actor.aim = -Math.PI / 2;
      hi += 1;
    } else {
      const spot = findSpawn(sim.map, sim.rng, pi % 4, used);
      actor.x = spot.x;
      actor.y = spot.y;
      pi += 1;
    }
    used.push({ x: actor.x, y: actor.y });
    actor.botTimer = 0;
    actor.botSeek = false;
    actor.botStuck = 0;
    actor.botMarkX = actor.x;
    actor.botMarkY = actor.y;
    actor.botPath = [];
    actor.botHideId = null;
  }
  sim.round += 1;
  sim.timeLeft = ROUND_SECONDS;
  sim.voteLeft = 0;
  sim.votes = {};
  sim.phase = "play";
  sim.endReason = null;
}

export function step(sim: Sim, human: Map<string, Stick>, dt: number) {
  if (sim.phase === "matchend") return;
  if (sim.phase === "vote") {
    sim.voteLeft -= dt;
    for (const actor of sim.actors) {
      const stick = actor.bot ? null : human.get(actor.id);
      if (stick?.vote && eligibleVote(sim, stick.vote)) sim.votes[actor.id] = stick.vote;
      if (actor.bot && !sim.votes[actor.id] && sim.voteLeft < VOTE_SECONDS - 1.4) {
        let best: Actor | null = null;
        let bestS = -Infinity;
        for (const other of sim.actors) {
          if (other.role === "hunter" || other.id === actor.id) continue;
          const s = -other.hunted * 2 + hash01(actor.id, other.id, sim.round);
          if (s > bestS) {
            bestS = s;
            best = other;
          }
        }
        if (best) sim.votes[actor.id] = best.id;
      }
    }
    if (sim.voteLeft <= 0) resolveVotes(sim);
    return;
  }

  const sticks = new Map<string, Stick>();
  for (const actor of sim.actors) {
    const stick = actor.bot ? botStick(sim, actor, dt) : (human.get(actor.id) ?? ZERO_STICK);
    sticks.set(actor.id, stick);
    integrate(sim, actor, stick, dt);
  }

  for (const hunter of sim.actors) {
    if (hunter.role !== "hunter" || !hunter.alive) continue;
    const stick = sticks.get(hunter.id) ?? ZERO_STICK;
    if (stick.pulse && hunter.pulse <= 0) hunter.pulse = PULSE_COOLDOWN;
    if (hunter.pulse > PULSE_COOLDOWN - PULSE_MARK) {
      const elapsed = PULSE_COOLDOWN - hunter.pulse;
      for (let i = 0; i < 2; i += 1) {
        const off = pulseMarkOffset(elapsed, i);
        const cx = hunter.x + off.x;
        const cy = hunter.y + off.y;
        for (const prop of sim.actors) {
          if (prop.role !== "prop" || !prop.alive) continue;
          if (pulseCircleTouches(cx, cy, prop.x, prop.y, prop.kind, prop.ow, prop.oh, prop.rot)) grantCatch(hunter, prop);
        }
      }
    }
    if (hunter.cool > 0) continue;
    let caught: Actor | null = null;
    let caughtD = Infinity;
    for (const prop of sim.actors) {
      if (prop.role !== "prop" || !prop.alive) continue;
      const disguised = Boolean(prop.kind);
      const moving = movingOf(prop);
      if (disguised && !moving) continue;
      const d = disguised
        ? distToFootprint(hunter.x, hunter.y, prop.x, prop.y, prop.ow, prop.oh, prop.rot)
        : Math.hypot(prop.x - hunter.x, prop.y - hunter.y);
      const reach = disguised ? PLAYER_R + 4 : PLAYER_R + captureRadius(prop) + 6;
      const seen = inCone(hunter.x, hunter.y, hunter.aim, prop.x, prop.y);
      if (d < reach && d < caughtD && (moving || seen)) {
        caught = prop;
        caughtD = d;
      }
    }
    if (caught) grantCatch(hunter, caught);
  }

  const maxArea = areaSpan(sim.map.objects).max;
  for (const actor of sim.actors) {
    const hiding = actor.role === "prop" && actor.alive && actor.kind != null && actor.ow > 0 && actor.oh > 0;
    if (!hiding) continue;
    actor.score += disguiseRate(actor.ow * actor.oh, maxArea) * dt;
  }

  if (sim.actors.some((a) => a.score >= sim.settings.scoreLimit)) {
    endRound(sim, "score");
    return;
  }
  sim.timeLeft -= dt;
  const propsLeft = sim.actors.some((a) => a.role === "prop" && a.alive);
  if (!propsLeft) {
    sim.timeLeft = 0;
    endRound(sim, "cleared");
    return;
  }
  if (sim.timeLeft <= 0) {
    sim.timeLeft = 0;
    endRound(sim, "time");
  }
}

export function toSnap(sim: Sim): Snap {
  const players: SnapPlayer[] = sim.actors.map((a) => ({
    id: a.id,
    name: a.name,
    bot: a.bot,
    x: Math.round(a.x * 10) / 10,
    y: Math.round(a.y * 10) / 10,
    vx: Math.round(a.vx * 10) / 10,
    vy: Math.round(a.vy * 10) / 10,
    aim: Math.round(a.aim * 1000) / 1000,
    role: a.role,
    alive: a.alive,
    kind: a.kind,
    label: a.label,
    ow: a.ow,
    oh: a.oh,
    rot: Math.round(a.rot * 1000) / 1000,
    score: Math.floor(a.score),
    hunted: a.hunted,
    pulse: Math.round(a.pulse * 10) / 10,
    stillFor: Math.round(a.stillFor * 100) / 100,
    handicap: a.handicap,
  }));
  return {
    phase: sim.phase,
    timeLeft: sim.timeLeft,
    voteLeft: sim.voteLeft,
    seed: sim.seed,
    area: sim.map.area,
    cols: sim.map.cols,
    rows: sim.map.rows,
    round: sim.round,
    limit: sim.settings.scoreLimit,
    hunterSlots: sim.hunterSlots,
    votes: { ...sim.votes },
    winnerId: sim.winnerId,
    endReason: sim.endReason,
    players,
  };
}

export function aimWrap(a: number): number {
  return wrapAngle(a);
}
