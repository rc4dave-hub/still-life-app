import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ClientPredictor,
  createInputBuffer,
  drainInputs,
  FIXED_DT,
  ingestInputs,
  INPUT_BUFFER_MS,
  INPUT_REDUNDANCY,
  SNAP_INTERVAL_S,
  type InputBuffer,
} from "./predict.ts";
import { applyLocomotion, createMatch, planRoster, step, toBody, toSnap, type Sim } from "./sim.ts";
import { ZERO_STICK, type Settings, type Snap } from "./types.ts";

const SETTINGS: Settings = { hunters: 1, props: 3, scoreLimit: 3200, fill: false, area: "warehouse" };
const HOST = "host";
const JOINERS = ["j1", "j2", "j3"] as const;

function roster() {
  const planned = planRoster(
    [
      { id: HOST, name: "Host", hunter: true },
      { id: "j1", name: "J1", hunter: false },
      { id: "j2", name: "J2", hunter: false },
      { id: "j3", name: "J3", hunter: false },
    ],
    SETTINGS,
    false,
  );
  assert.equal(planned.ok, true);
  return planned.roster;
}

interface Joiner {
  id: (typeof JOINERS)[number];
  pred: ClientPredictor;
  buf: InputBuffer;
  stick: { mx: number; my: number; ax: number; ay: number };
}

function spawnOf(sim: Sim, id: string) {
  const actor = sim.actors.find((a) => a.id === id);
  assert.ok(actor);
  return { x: actor.x, y: actor.y };
}

/**
 * Host-authoritative round trip used by session.tsx: joiners predict and send a
 * redundant input tail, the host drains one tick at a time, then snapshots ack
 * the last applied sequence. Vote snapshots must not strip that redundancy.
 */
function runMatch(opts: { dropEvery: number; voteTicks: number; round2Ticks: number }) {
  const sim = createMatch(roster(), 11, SETTINGS);
  const joiners: Joiner[] = JOINERS.map((id, i) => ({
    id,
    pred: new ClientPredictor(),
    buf: createInputBuffer(),
    stick: i === 0 ? { mx: 1, my: 0, ax: 0, ay: 0 } : i === 1 ? { mx: 0, my: 1, ax: 0, ay: 0 } : { mx: -1, my: 0, ax: 0, ay: 0 },
  }));
  let snapSeq = 0;
  let now = 0;
  const packets = new Map<string, number>();

  const publish = () => {
    snapSeq += 1;
    const ack: Record<string, number> = {};
    for (const joiner of joiners) ack[joiner.id] = joiner.buf.lastApplied;
    const snap: Snap = toSnap(sim);
    for (const joiner of joiners) {
      joiner.pred.apply(snapSeq, ack, snap, joiner.id, sim.map);
    }
    return snap;
  };

  const sendTail = (joiner: Joiner) => {
    const packet = (packets.get(joiner.id) ?? 0) + 1;
    packets.set(joiner.id, packet);
    if (opts.dropEvery > 0 && packet % opts.dropEvery === 0) return;
    ingestInputs(joiner.buf, joiner.pred.tail(), now - INPUT_BUFFER_MS);
  };

  const tickJoiners = (moving: boolean) => {
    for (const joiner of joiners) {
      if (!joiner.pred.motion) continue;
      const stick = moving ? joiner.stick : { mx: 0, my: 0, ax: 0, ay: 0 };
      joiner.pred.push(stick.mx, stick.my, stick.ax, stick.ay);
      sendTail(joiner);
    }
  };

  const tickHost = (moving: boolean) => {
    const human = new Map<string, typeof ZERO_STICK>();
    human.set(HOST, { ...ZERO_STICK, mx: moving ? 1 : 0, my: 0, ax: 1, ay: 0 });
    for (const joiner of joiners) {
      const actor = sim.actors.find((a) => a.id === joiner.id);
      assert.ok(actor);
      const drained = drainInputs(joiner.buf, now);
      if (drained.length > 1) {
        for (let i = 0; i < drained.length - 1; i += 1) {
          applyLocomotion(actor, drained[i]!, FIXED_DT, sim.map, sim.actors.map(toBody));
        }
      }
      const analog = drained[drained.length - 1];
      human.set(joiner.id, {
        ...ZERO_STICK,
        mx: analog?.mx ?? 0,
        my: analog?.my ?? 0,
        ax: analog?.ax ?? 0,
        ay: analog?.ay ?? 0,
      });
    }
    step(sim, human, FIXED_DT);
  };

  publish();
  let snapAcc = 0;
  const run = (ticks: number, moving: boolean, endPlay = false) => {
    for (let i = 0; i < ticks; i += 1) {
      now += 1000 / 60;
      tickJoiners(moving);
      tickHost(moving);
      snapAcc += FIXED_DT;
      if (snapAcc >= SNAP_INTERVAL_S) {
        snapAcc -= SNAP_INTERVAL_S;
        publish();
      }
      if (endPlay && i === ticks - 2) sim.timeLeft = 0;
    }
  };

  run(90, true, true);
  let guard = 0;
  while (sim.phase === "play" && guard < 8) {
    now += 1000 / 60;
    tickJoiners(false);
    tickHost(false);
    publish();
    guard += 1;
  }
  assert.equal(sim.phase, "vote");
  assert.equal(sim.round, 1);

  run(opts.voteTicks, false);
  sim.voteLeft = 0;
  guard = 0;
  while (sim.phase === "vote" && guard < 8) {
    now += 1000 / 60;
    tickJoiners(false);
    tickHost(false);
    publish();
    guard += 1;
  }
  assert.equal(sim.phase, "play");
  assert.equal(sim.round, 2);

  const measure = (ticks: number) => {
    const spawn = new Map(JOINERS.map((id) => [id, spawnOf(sim, id)]));
    const hostSpawn = spawnOf(sim, HOST);
    publish();
    run(ticks, true);
    publish();
    return {
      hostMoved: Math.hypot(spawnOf(sim, HOST).x - hostSpawn.x, spawnOf(sim, HOST).y - hostSpawn.y),
      joinersMoved: JOINERS.map((id) => {
        const start = spawn.get(id)!;
        const nowPos = spawnOf(sim, id);
        return Math.hypot(nowPos.x - start.x, nowPos.y - start.y);
      }),
      predicted: joiners.map((joiner) => {
        const start = spawn.get(joiner.id)!;
        const motion = joiner.pred.motion;
        assert.ok(motion);
        return Math.hypot(motion.x - start.x, motion.y - start.y);
      }),
      lag: joiners.map((joiner) => joiner.pred.seq - joiner.buf.lastApplied),
    };
  };

  const round2 = measure(opts.round2Ticks);

  run(opts.round2Ticks, true, true);
  guard = 0;
  while (sim.phase === "play" && guard < 8) {
    now += 1000 / 60;
    tickJoiners(false);
    tickHost(false);
    publish();
    guard += 1;
  }
  assert.equal(sim.phase, "vote");
  assert.equal(sim.round, 2);
  run(opts.voteTicks, false);
  sim.voteLeft = 0;
  guard = 0;
  while (sim.phase === "vote" && guard < 8) {
    now += 1000 / 60;
    tickJoiners(false);
    tickHost(false);
    publish();
    guard += 1;
  }
  assert.equal(sim.phase, "play");
  assert.equal(sim.round, 3);
  const round3 = measure(opts.round2Ticks);

  return { sim, joiners, round2, round3 };
}

describe("multi-round joiner sync", () => {
  it("keeps a full input tail after a vote snapshot so lost packets can be repaired", () => {
    const sim = createMatch(roster(), 11, SETTINGS);
    const pred = new ClientPredictor();
    pred.apply(1, { j1: 0 }, toSnap(sim), "j1", sim.map);
    for (let i = 0; i < 20; i += 1) pred.push(1, 0, 0, 0);
    sim.phase = "vote";
    sim.timeLeft = 0;
    pred.apply(2, { j1: 20 }, toSnap(sim), "j1", sim.map);
    for (let i = 0; i < 4; i += 1) pred.push(0, 0, 0, 0);
    pred.apply(3, { j1: 20 }, toSnap(sim), "j1", sim.map);
    pred.push(0, 0, 0, 0);
    const tail = pred.tail();
    assert.equal(tail.length, INPUT_REDUNDANCY);
    assert.equal(tail[tail.length - 1]?.seq, pred.seq);
    assert.equal(tail[0]?.seq, pred.seq - INPUT_REDUNDANCY + 1);
  });

  it("lets every joiner leave spawn in rounds 2 and 3 after a lossy vote, without rubber-banding home", () => {
    const result = runMatch({ dropEvery: 3, voteTicks: 240, round2Ticks: 90 });
    for (const [label, round] of [
      ["round 2", result.round2],
      ["round 3", result.round3],
    ] as const) {
      assert.ok(round.hostMoved > 5, `${label}: host should still move, moved ${round.hostMoved}`);
      for (const [i, id] of JOINERS.entries()) {
        const hostDist = round.joinersMoved[i]!;
        const predDist = round.predicted[i]!;
        const lag = round.lag[i]!;
        assert.ok(lag < 30, `${label} ${id} input lag ${lag} should stay well under the future-cap`);
        assert.ok(hostDist > 20, `${label} ${id} should leave spawn on the host, moved ${hostDist}`);
        assert.ok(Math.abs(predDist - hostDist) < 8, `${label} ${id} prediction ${predDist} drifted from host ${hostDist}`);
      }
    }
  });
});
