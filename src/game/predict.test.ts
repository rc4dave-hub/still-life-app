import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MapData } from "./types.ts";
import { applyLocomotion, type LocomotionState } from "./sim.ts";
import {
  CATCHUP_DEPTH,
  ClientPredictor,
  consumeCommand,
  createInputBuffer,
  drainInputs,
  FIXED_DT,
  GAP_GRACE_TICKS,
  ingestInputs,
  INPUT_BUFFER_MS,
  pushRemoteSample,
  sampleRemote,
  SNAP_POS,
  type InputBuffer,
} from "./predict.ts";
import { type InputCmd, type Snap, type SnapPlayer } from "./types.ts";

function openMap(): MapData {
  const cols = 10;
  const rows = 10;
  return {
    seed: 1,
    area: "warehouse",
    cols,
    rows,
    blocked: new Uint8Array(cols * rows),
    zones: new Uint8Array(cols * rows),
    objects: [],
  };
}

function player(over: Partial<SnapPlayer> = {}): SnapPlayer {
  return {
    id: "c",
    name: "C",
    bot: false,
    x: 200,
    y: 180,
    vx: 0,
    vy: 0,
    aim: -Math.PI / 2,
    role: "hunter",
    alive: true,
    kind: null,
    label: null,
    ow: 0,
    oh: 0,
    rot: 0,
    score: 0,
    hunted: 1,
    pulse: 0,
    stillFor: 0,
    handicap: false,
    ...over,
  };
}

function makeSnap(players: SnapPlayer[], over: Partial<Snap> = {}): Snap {
  return {
    phase: "play",
    timeLeft: 200,
    voteLeft: 0,
    seed: 1,
    area: "warehouse",
    cols: 10,
    rows: 10,
    round: 1,
    limit: 1200,
    hunterSlots: 1,
    votes: {},
    winnerId: null,
    endReason: null,
    players,
    ...over,
  };
}

function cloneMotion(motion: LocomotionState): LocomotionState {
  return { ...motion };
}

/** Client predicts immediately. Host applies the same ticks after a delay. */
function runPair(delayMs: number, ticks: number, burst: number, stick: { mx: number; my: number; ax: number; ay: number }) {
  const map = openMap();
  const pred = new ClientPredictor();
  assert.equal(pred.apply(1, { c: 0 }, makeSnap([player()]), "c", map), true);
  const host = cloneMotion(pred.motion!);
  const buf = createInputBuffer();
  const waiting: { cmd: InputCmd; arrive: number; sent: boolean }[] = [];
  let t = 0;
  const deliver = (now: number) => {
    const due: InputCmd[] = [];
    let at = now;
    for (const packet of waiting) {
      if (packet.sent || packet.arrive > now) continue;
      packet.sent = true;
      due.push(packet.cmd);
      at = packet.arrive;
    }
    if (due.length) ingestInputs(buf, due, at);
  };
  for (let i = 0; i < ticks; i += 1) {
    t += 1000 / 60;
    const cmd = pred.push(stick.mx, stick.my, stick.ax, stick.ay);
    if (burst <= 1) waiting.push({ cmd, arrive: t + delayMs, sent: false });
    else waiting.push({ cmd, arrive: Infinity, sent: false });
    if (burst > 1 && i % burst === burst - 1) {
      for (const packet of waiting) {
        if (!packet.sent && packet.arrive === Infinity) packet.arrive = t + delayMs;
      }
    }
    deliver(t);
    for (const c of drainInputs(buf, t)) applyLocomotion(host, c, FIXED_DT, map, []);
  }
  return { map, pred, host, buf, t, waiting, deliver };
}

function flush(pair: ReturnType<typeof runPair>) {
  let guard = 0;
  let t = pair.t;
  while (guard < 40) {
    const pending = pair.waiting.some((p) => !p.sent) || pair.buf.pending.size > 0;
    if (!pending) break;
    t += 1000 / 60;
    for (const packet of pair.waiting) {
      if (packet.arrive === Infinity) packet.arrive = t;
    }
    pair.deliver(t);
    for (const c of drainInputs(pair.buf, t)) applyLocomotion(pair.host, c, FIXED_DT, pair.map, []);
    guard += 1;
  }
  pair.t = t;
}

describe("input sequencing", () => {
  it("drops stale and duplicate commands and applies a reordered pair in order", () => {
    const buf = createInputBuffer();
    const cmd = (seq: number): InputCmd => ({ seq, mx: seq / 10, my: 0, ax: 0, ay: 0 });
    ingestInputs(buf, [cmd(2)], 0);
    assert.equal(consumeCommand(buf, INPUT_BUFFER_MS), null);
    ingestInputs(buf, [cmd(1), cmd(1)], 0);
    assert.deepEqual(consumeCommand(buf, INPUT_BUFFER_MS), cmd(1));
    assert.deepEqual(consumeCommand(buf, INPUT_BUFFER_MS), cmd(2));
    ingestInputs(buf, [cmd(2)], INPUT_BUFFER_MS);
    assert.equal(consumeCommand(buf, INPUT_BUFFER_MS * 2), null);
    assert.equal(buf.lastApplied, 2);
  });

  it("skips a sequence that never arrives", () => {
    const buf = createInputBuffer();
    ingestInputs(buf, [
      { seq: 1, mx: 1, my: 0, ax: 0, ay: 0 },
      { seq: 3, mx: 0, my: 1, ax: 0, ay: 0 },
    ], 0);
    assert.equal(consumeCommand(buf, INPUT_BUFFER_MS)?.seq, 1);
    for (let i = 0; i < GAP_GRACE_TICKS - 1; i += 1) {
      assert.equal(consumeCommand(buf, INPUT_BUFFER_MS), null);
    }
    assert.equal(consumeCommand(buf, INPUT_BUFFER_MS)?.seq, 3);
    assert.equal(buf.lastApplied, 3);
    assert.equal(buf.pending.size, 0);
  });

  it("holds a short queue until it is ripe, and applies two when the queue is deep", () => {
    const buf = createInputBuffer();
    ingestInputs(buf, [
      { seq: 1, mx: 1, my: 0, ax: 0, ay: 0 },
      { seq: 2, mx: 1, my: 0, ax: 0, ay: 0 },
      { seq: 3, mx: 1, my: 0, ax: 0, ay: 0 },
    ], 1000);
    assert.equal(drainInputs(buf, 1000).length, 0);
    assert.equal(drainInputs(buf, 1000 + INPUT_BUFFER_MS).map((c) => c.seq).join(","), "1");

    const deep = createInputBuffer();
    const cmds: InputCmd[] = [];
    for (let seq = 1; seq <= CATCHUP_DEPTH + 3; seq += 1) {
      cmds.push({ seq, mx: 1, my: 0, ax: 0, ay: 0 });
    }
    ingestInputs(deep, cmds, 1000);
    const burst = drainInputs(deep, 1000);
    assert.deepEqual(burst.map((c) => c.seq), [1, 2, 3, 4, 5, 6]);
  });

  it("resyncs when a live tail jumps past the future cap", () => {
    const buf = createInputBuffer();
    buf.lastApplied = 40;
    buf.newest = 40;
    const cmds: InputCmd[] = [];
    for (let seq = 400; seq <= 411; seq += 1) cmds.push({ seq, mx: 1, my: 0, ax: 0, ay: 0 });
    ingestInputs(buf, cmds, 0);
    assert.equal(buf.lastApplied, 399);
    assert.equal(consumeCommand(buf, INPUT_BUFFER_MS)?.seq, 400);
  });
});

describe("client prediction", () => {
  it("replays unacked ticks onto the host pose so the local body does not jump", () => {
    const pair = runPair(28, 36, 1, { mx: 1, my: 0, ax: 1, ay: 0 });
    const before = pair.pred.motion!;
    const predictedX = before.x;
    const predictedAim = before.aim;
    assert.ok(pair.buf.lastApplied > 0);
    assert.ok(pair.buf.lastApplied < pair.pred.seq);
    const hostPlayer = player({
      x: pair.host.x,
      y: pair.host.y,
      vx: pair.host.vx,
      vy: pair.host.vy,
      aim: pair.host.aim,
    });
    assert.equal(pair.pred.apply(2, { c: pair.buf.lastApplied }, makeSnap([hostPlayer]), "c", pair.map), true);
    assert.ok(Math.abs(pair.pred.motion!.x - predictedX) < 1e-4);
    assert.ok(Math.abs(pair.pred.motion!.y - before.y) < 1e-4);
    assert.ok(Math.abs(pair.pred.motion!.aim - predictedAim) < 1e-4);
    assert.ok(Math.abs(pair.pred.errX) < 1e-4);
    assert.ok(Math.abs(pair.pred.errAim) < 1e-4);
    const shown = pair.pred.view()!;
    assert.ok(Math.abs(shown.x - predictedX) < 1e-4);
    assert.ok(Math.abs(shown.aim - predictedAim) < 1e-4);
  });

  it("matches the host after a delayed burst is fully applied, including aim", () => {
    const pair = runPair(35, 48, 3, { mx: 0, my: 1, ax: 1, ay: 0 });
    flush(pair);
    assert.equal(pair.buf.pending.size, 0);
    assert.equal(pair.buf.lastApplied, pair.pred.seq);
    assert.ok(Math.abs(pair.host.x - pair.pred.motion!.x) < 1e-4);
    assert.ok(Math.abs(pair.host.y - pair.pred.motion!.y) < 1e-4);
    assert.ok(Math.abs(pair.host.aim - pair.pred.motion!.aim) < 1e-4);
    assert.notEqual(pair.host.aim, -Math.PI / 2);
  });

  it("eases a few pixels of drift and snaps a teleport", () => {
    const map = openMap();
    const pred = new ClientPredictor();
    pred.apply(1, { c: 0 }, makeSnap([player()]), "c", map);
    pred.motion!.x += 12;
    pred.apply(2, { c: pred.seq }, makeSnap([player({ x: 200 })]), "c", map);
    assert.ok(Math.abs(pred.errX - 12) < 1e-6);
    assert.equal(pred.motion!.x, 200);
    assert.ok(Math.abs(pred.view()!.x - 212) < 1e-6);

    pred.motion!.x = 200 + SNAP_POS + 40;
    pred.errX = 0;
    pred.apply(3, { c: pred.seq }, makeSnap([player({ x: 200 })]), "c", map);
    assert.equal(pred.errX, 0);
    assert.equal(pred.view()!.x, 200);
  });

  it("ignores an older snapshot", () => {
    const map = openMap();
    const pred = new ClientPredictor();
    pred.apply(2, { c: 0 }, makeSnap([player({ x: 50 })]), "c", map);
    assert.equal(pred.apply(2, { c: 0 }, makeSnap([player({ x: 10 })]), "c", map), false);
    assert.equal(pred.apply(1, { c: 0 }, makeSnap([player({ x: 0 })]), "c", map), false);
    assert.equal(pred.motion!.x, 50);
  });

  it("does not walk a dead body or a vote-phase body", () => {
    const map = openMap();
    const pred = new ClientPredictor();
    pred.apply(1, { c: 0 }, makeSnap([player({ x: 40, alive: false })]), "c", map);
    pred.push(1, 0, 0, 0);
    assert.equal(pred.motion!.x, 40);
    pred.apply(2, { c: 1 }, makeSnap([player({ x: 40 })], { phase: "vote" }), "c", map);
    pred.push(1, 0, 0, 0);
    assert.equal(pred.motion!.x, 40);
  });

  it("drops inputs that are not finite", () => {
    const buf: InputBuffer = createInputBuffer();
    ingestInputs(buf, [{ seq: 1, mx: Number.NaN, my: 0, ax: 0, ay: 0 }], 0);
    ingestInputs(buf, [{ seq: 0, mx: 1, my: 0, ax: 0, ay: 0 }], 0);
    assert.equal(buf.pending.size, 0);
  });
});

describe("remote interpolation", () => {
  it("blends between snapshots and ignores a late one", () => {
    let track = pushRemoteSample(null, { x: 0, y: 0, aim: 0, rot: 0, vx: 0, vy: 0 }, 1, 0);
    track = pushRemoteSample(track, { x: 60, y: 0, aim: 0, rot: 0, vx: 30, vy: 0 }, 2, 100);
    const mid = sampleRemote(track, 150);
    assert.ok(Math.abs(mid.x - 30) < 1e-6);
    const stale = pushRemoteSample(track, { x: 0, y: 0, aim: 0, rot: 0, vx: 0, vy: 0 }, 1, 180);
    assert.equal(stale.lastSeq, 2);
    assert.ok(Math.abs(sampleRemote(stale, 150).x - 30) < 1e-6);
  });

  it("snaps a respawn-sized jump instead of sliding across the floor", () => {
    const track = pushRemoteSample(
      pushRemoteSample(null, { x: 0, y: 0, aim: 0, rot: 0, vx: 0, vy: 0 }, 1, 0),
      { x: 400, y: 20, aim: 1, rot: 0, vx: 0, vy: 0 },
      2,
      40,
    );
    const shown = sampleRemote(track, 40);
    assert.equal(shown.x, 400);
    assert.equal(shown.y, 20);
  });
});
