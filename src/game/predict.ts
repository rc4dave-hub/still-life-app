import type { Body } from "./map.ts";
import { applyLocomotion, type LocomotionState } from "./sim.ts";
import { type InputCmd, type MapData, type Phase, type Snap, type SnapPlayer, wrapAngle } from "./types.ts";

/** Shared with the host sim. Prediction steps this so a replay matches. */
export const FIXED_DT = 1 / 60;
/** Host snapshots. 30 Hz is a good fit for the unreliable data channel. */
export const SNAP_INTERVAL_S = 1 / 30;
/** Resend the latest inputs even when the stick is held still. */
export const INPUT_HEARTBEAT_S = 0.05;
/** How many recent ticks ride along so a dropped packet is repaired. */
export const INPUT_REDUNDANCY = 12;
/**
 * Hold a command this long before the host applies it. Absorbs Wi-Fi jitter
 * and the phase difference between the two 60 Hz clocks.
 */
export const INPUT_BUFFER_MS = 40;
/** Skip a missing sequence once it has been absent this many host ticks. */
export const GAP_GRACE_TICKS = 6;
/** Past this many queued ticks the host applies two commands in one tick. */
export const CATCHUP_DEPTH = 12;
/** Ignore commands that far ahead of what we have applied (bad peer). */
export const INPUT_FUTURE_CAP = 180;
/**
 * If a live tail jumps past the future cap, skip the hole instead of dropping
 * the rest of the match. A stuck lastApplied used to freeze every joiner.
 */
export const INPUT_RESYNC_CAP = 900;
const HISTORY_CAP = 120;

/** Visual correction larger than this snaps instead of easing. */
export const SNAP_POS = 80;
export const SNAP_AIM = 1.1;
/** Exponential rate for easing a small reconciliation error out. */
export const SMOOTH_RATE = 11;

const REMOTE_MIN_S = 1 / 40;
const REMOTE_MAX_S = 0.1;
const REMOTE_EXTRAP_S = 0.045;
const REMOTE_JUMP = 160;

export function quantizeInput(mx: number, my: number, ax: number, ay: number): Omit<InputCmd, "seq"> {
  const q = (n: number) => (Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0);
  return { mx: q(mx), my: q(my), ax: q(ax), ay: q(ay) };
}

export function sameInput(a: Omit<InputCmd, "seq">, b: Omit<InputCmd, "seq">): boolean {
  return a.mx === b.mx && a.my === b.my && a.ax === b.ax && a.ay === b.ay;
}

interface QueuedCmd extends InputCmd {
  at: number;
}

export interface InputBuffer {
  lastApplied: number;
  newest: number;
  pending: Map<number, QueuedCmd>;
  gapTicks: number;
  last: InputCmd | null;
  /** Per-peer host-side jitter delay, adapted from measured round-trip time. */
  bufferMs?: number;
}

export function createInputBuffer(): InputBuffer {
  return {
    lastApplied: 0,
    newest: 0,
    pending: new Map(),
    gapTicks: 0,
    last: null,
  };
}

export function clearPending(buf: InputBuffer): void {
  buf.pending.clear();
  buf.newest = buf.lastApplied;
  buf.gapTicks = 0;
}

function saneCmd(cmd: InputCmd): boolean {
  if (!Number.isInteger(cmd.seq) || cmd.seq <= 0) return false;
  for (const n of [cmd.mx, cmd.my, cmd.ax, cmd.ay]) {
    if (!Number.isFinite(n) || Math.abs(n) > 2) return false;
  }
  return true;
}

function resyncIfStranded(buf: InputBuffer, cmds: InputCmd[]): void {
  let oldest = Infinity;
  for (const cmd of cmds) {
    if (!cmd || !saneCmd(cmd)) continue;
    if (cmd.seq < oldest) oldest = cmd.seq;
  }
  if (!Number.isFinite(oldest)) return;
  if (oldest <= buf.lastApplied + INPUT_FUTURE_CAP) return;
  if (oldest > buf.lastApplied + INPUT_RESYNC_CAP) return;
  buf.pending.clear();
  buf.lastApplied = oldest - 1;
  buf.newest = buf.lastApplied;
  buf.gapTicks = 0;
}

/** Keep commands the host has not applied yet. Older and duplicate seqs drop. */
export function ingestInputs(buf: InputBuffer, cmds: InputCmd[], now: number): void {
  if (!Array.isArray(cmds)) return;
  resyncIfStranded(buf, cmds);
  for (const cmd of cmds) {
    if (!cmd || !saneCmd(cmd)) continue;
    if (cmd.seq <= buf.lastApplied) continue;
    if (cmd.seq > buf.lastApplied + INPUT_FUTURE_CAP) continue;
    if (buf.pending.has(cmd.seq)) continue;
    buf.pending.set(cmd.seq, {
      seq: cmd.seq,
      mx: cmd.mx,
      my: cmd.my,
      ax: cmd.ax,
      ay: cmd.ay,
      at: now,
    });
    if (cmd.seq > buf.newest) buf.newest = cmd.seq;
  }
}

/**
 * Take the next command in order, or null when it has not arrived or is still
 * inside the jitter buffer. A hole that outlives the grace period is skipped.
 */
export function consumeCommand(buf: InputBuffer, now: number, force = false): InputCmd | null {
  const nextSeq = buf.lastApplied + 1;
  const next = buf.pending.get(nextSeq);
  if (!next) {
    if (buf.newest > nextSeq) {
      buf.gapTicks += 1;
      if (buf.gapTicks >= GAP_GRACE_TICKS) {
        let seq = nextSeq;
        while (seq < buf.newest && !buf.pending.has(seq)) seq += 1;
        buf.lastApplied = seq - 1;
        buf.gapTicks = 0;
        return consumeCommand(buf, now, force);
      }
    } else {
      buf.gapTicks = 0;
    }
    return null;
  }
  if (!force && now - next.at < (buf.bufferMs ?? INPUT_BUFFER_MS)) return null;
  buf.pending.delete(nextSeq);
  buf.lastApplied = nextSeq;
  buf.gapTicks = 0;
  const cmd: InputCmd = { seq: next.seq, mx: next.mx, my: next.my, ax: next.ax, ay: next.ay };
  buf.last = cmd;
  return cmd;
}

/** Commands the host may apply in one tick when a joiner has fallen behind. */
export const CATCHUP_BURST = 6;

/** One command per host tick, or a short burst when the client clock has run ahead. */
export function drainInputs(buf: InputBuffer, now: number): InputCmd[] {
  const behind = buf.pending.size > CATCHUP_DEPTH;
  const first = consumeCommand(buf, now, behind);
  if (!first) return [];
  const out = [first];
  while (behind && out.length < CATCHUP_BURST) {
    const next = consumeCommand(buf, now, true);
    if (!next) break;
    out.push(next);
  }
  return out;
}

export interface RemoteSample {
  x: number;
  y: number;
  aim: number;
  rot: number;
  vx: number;
  vy: number;
}

export interface RemoteTrack {
  from: RemoteSample;
  to: RemoteSample;
  arrivedAt: number;
  duration: number;
  lastSeq: number;
}

export function remoteFromPlayer(p: SnapPlayer): RemoteSample {
  return { x: p.x, y: p.y, aim: p.aim, rot: p.rot, vx: p.vx, vy: p.vy };
}

function lerpAngle(a: number, b: number, t: number): number {
  return wrapAngle(a + wrapAngle(b - a) * t);
}

export function sampleRemote(track: RemoteTrack, now: number): RemoteSample {
  if (track.duration <= 0) return track.to;
  const u = (now - track.arrivedAt) / 1000 / track.duration;
  if (u <= 0) return track.from;
  if (u >= 1) {
    const extra = Math.min(REMOTE_EXTRAP_S, (u - 1) * track.duration);
    return {
      ...track.to,
      x: track.to.x + track.to.vx * extra,
      y: track.to.y + track.to.vy * extra,
    };
  }
  return {
    x: track.from.x + (track.to.x - track.from.x) * u,
    y: track.from.y + (track.to.y - track.from.y) * u,
    aim: lerpAngle(track.from.aim, track.to.aim, u),
    rot: lerpAngle(track.from.rot, track.to.rot, u),
    vx: track.to.vx,
    vy: track.to.vy,
  };
}

/** Blend from wherever the body is on screen toward the new snapshot. */
export function pushRemoteSample(track: RemoteTrack | null, sample: RemoteSample, seq: number, now: number): RemoteTrack {
  if (track && seq <= track.lastSeq) return track;
  if (!track) {
    return { from: sample, to: sample, arrivedAt: now, duration: 0, lastSeq: seq };
  }
  const shown = sampleRemote(track, now);
  if (Math.hypot(sample.x - shown.x, sample.y - shown.y) > REMOTE_JUMP) {
    return { from: sample, to: sample, arrivedAt: now, duration: 0, lastSeq: seq };
  }
  const gapS = Math.min(REMOTE_MAX_S, Math.max(REMOTE_MIN_S, (now - track.arrivedAt) / 1000));
  return {
    from: { ...shown, vx: sample.vx, vy: sample.vy },
    to: sample,
    arrivedAt: now,
    duration: gapS,
    lastSeq: seq,
  };
}

function bodiesFrom(snap: Snap): Body[] {
  return snap.players.map((p) => ({
    id: p.id,
    x: p.x,
    y: p.y,
    alive: p.alive,
    role: p.role,
    kind: p.kind,
    ow: p.ow,
    oh: p.oh,
    rot: p.rot,
  }));
}

function motionFrom(player: SnapPlayer): LocomotionState {
  return {
    id: player.id,
    x: player.x,
    y: player.y,
    vx: player.vx,
    vy: player.vy,
    aim: player.aim,
    aimW: 0,
    role: player.role,
    alive: player.alive,
    kind: player.kind,
    ow: player.ow,
    oh: player.oh,
    rot: player.rot,
  };
}

export interface PredictorView {
  x: number;
  y: number;
  aim: number;
}

/**
 * Joining client: simulate the local body immediately, keep every tick, and
 * when the host snapshot names the last tick it applied, replay the rest on
 * top of that pose. Small disagreement eases out. Teleports, deaths, and
 * round changes snap.
 */
export class ClientPredictor {
  seq = 0;
  history: InputCmd[] = [];
  /** Recent ticks kept for packet repair. Vote/death snapshots must not wipe this. */
  outbox: InputCmd[] = [];
  motion: LocomotionState | null = null;
  map: MapData | null = null;
  bodies: Body[] = [];
  phase: Exclude<Phase, "lobby"> | null = null;
  round = 0;
  lastSnapSeq = 0;
  lastAck = 0;
  errX = 0;
  errY = 0;
  errAim = 0;

  /** @returns false when `seq` is older than a snapshot already applied. */
  apply(seq: number, ack: Record<string, number> | undefined, snap: Snap, selfId: string, map: MapData): boolean {
    if (!Number.isInteger(seq) || seq <= this.lastSnapSeq) return false;
    const player = snap.players.find((p) => p.id === selfId);
    if (!player) {
      this.lastSnapSeq = seq;
      return true;
    }
    const prevPhase = this.phase;
    const prevRound = this.round;
    const prevAlive = this.motion?.alive ?? null;
    const prevRole = this.motion?.role ?? null;
    const rendered = this.view();

    this.lastSnapSeq = seq;
    this.phase = snap.phase;
    this.round = snap.round;
    this.map = map;
    this.bodies = bodiesFrom(snap);

    const ackSeq = ack && Number.isFinite(ack[selfId]) ? Math.max(0, Math.floor(ack[selfId]!)) : 0;
    this.lastAck = ackSeq;
    this.history = this.history.filter((c) => c.seq > ackSeq);

    const base = motionFrom(player);
    const replay = snap.phase === "play" && player.alive;
    if (replay && this.map) {
      for (const cmd of this.history) {
        applyLocomotion(base, cmd, FIXED_DT, this.map, this.bodies);
      }
    } else {
      this.history = [];
    }
    this.motion = base;

    const hard =
      !rendered ||
      prevRound !== snap.round ||
      prevPhase !== snap.phase ||
      prevAlive !== player.alive ||
      (prevRole !== null && prevRole !== player.role);
    if (hard) {
      this.errX = 0;
      this.errY = 0;
      this.errAim = 0;
      return true;
    }
    const dx = rendered.x - base.x;
    const dy = rendered.y - base.y;
    const da = wrapAngle(rendered.aim - base.aim);
    if (Math.hypot(dx, dy) > SNAP_POS || Math.abs(da) > SNAP_AIM) {
      this.errX = 0;
      this.errY = 0;
      this.errAim = 0;
    } else {
      this.errX = dx;
      this.errY = dy;
      this.errAim = da;
    }
    return true;
  }

  push(mx: number, my: number, ax: number, ay: number): InputCmd {
    this.seq += 1;
    const q = quantizeInput(mx, my, ax, ay);
    const cmd: InputCmd = { seq: this.seq, ...q };
    this.history.push(cmd);
    if (this.history.length > HISTORY_CAP) this.history.splice(0, this.history.length - HISTORY_CAP);
    this.outbox.push(cmd);
    if (this.outbox.length > INPUT_REDUNDANCY) this.outbox.splice(0, this.outbox.length - INPUT_REDUNDANCY);
    if (this.motion && this.motion.alive && this.phase === "play" && this.map) {
      applyLocomotion(this.motion, cmd, FIXED_DT, this.map, this.bodies);
    }
    return cmd;
  }

  tail(): InputCmd[] {
    const from = this.seq - INPUT_REDUNDANCY + 1;
    return this.outbox.filter((c) => c.seq >= from);
  }

  decay(dt: number): void {
    if (this.errX === 0 && this.errY === 0 && this.errAim === 0) return;
    const keep = Math.exp(-SMOOTH_RATE * Math.max(0, dt));
    this.errX *= keep;
    this.errY *= keep;
    this.errAim *= keep;
    if (Math.abs(this.errX) < 0.04) this.errX = 0;
    if (Math.abs(this.errY) < 0.04) this.errY = 0;
    if (Math.abs(this.errAim) < 0.0008) this.errAim = 0;
  }

  view(): PredictorView | null {
    if (!this.motion) return null;
    return {
      x: this.motion.x + this.errX,
      y: this.motion.y + this.errY,
      aim: wrapAngle(this.motion.aim + this.errAim),
    };
  }

  /** Drop the predicted body but keep sequence clocks so a new round stays ordered. */
  clearRound(): void {
    this.history = [];
    this.outbox = [];
    this.motion = null;
    this.phase = null;
    this.round = 0;
    this.errX = 0;
    this.errY = 0;
    this.errAim = 0;
  }
}
