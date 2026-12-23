import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FIXED_DT } from "./predict.ts";
import { blockedAt, nearestObject } from "./map.ts";
import { createMatch, planRoster, step, toSnap, type Actor, type Sim } from "./sim.ts";
import {
  CATCH_BOUNTY,
  DROP_STILL_SECONDS,
  MOVE_SPEED,
  PLAYER_R,
  ZERO_STICK,
  bountyFor,
  dropDisguiseControlLabel,
  dropStillLabel,
  dropStillLeft,
  type Settings,
  type Stick,
} from "./types.ts";

const SETTINGS: Settings = { hunters: 1, props: 1, scoreLimit: 3200, fill: false, area: "warehouse" };

function match(): { sim: Sim; prop: Actor; hunter: Actor } {
  const planned = planRoster(
    [
      { id: "h", name: "Hunter", hunter: true },
      { id: "p", name: "Prop", hunter: false },
    ],
    SETTINGS,
    false,
  );
  assert.equal(planned.ok, true);
  const sim = createMatch(planned.roster, 7, SETTINGS);
  const prop = sim.actors.find((a) => a.id === "p");
  const hunter = sim.actors.find((a) => a.id === "h");
  assert.ok(prop && hunter);
  const spot = standSpot(sim);
  prop.x = spot.x;
  prop.y = spot.y;
  hunter.x = 24;
  hunter.y = 24;
  hunter.aim = Math.PI;
  return { sim, prop, hunter };
}

function standSpot(sim: Sim): { x: number; y: number } {
  for (const obj of sim.map.objects) {
    for (const [dx, dy] of [
      [0, 36],
      [0, -36],
      [36, 0],
      [-36, 0],
    ] as const) {
      const x = obj.x + dx;
      const y = obj.y + dy;
      if (blockedAt(sim.map, x, y, PLAYER_R + 2)) continue;
      if (!nearestObject(sim.map, x, y)) continue;
      if (blockedAt(sim.map, x + 20, y, PLAYER_R + 2) && blockedAt(sim.map, x - 20, y, PLAYER_R + 2)) continue;
      return { x, y };
    }
  }
  throw new Error("no walkable disguise spot");
}

function tick(sim: Sim, propId: string, stick: Partial<Stick> = {}) {
  step(sim, new Map([[propId, { ...ZERO_STICK, ...stick }]]), FIXED_DT);
}

function disguise(sim: Sim, prop: Actor) {
  tick(sim, prop.id, { disguise: true });
  assert.ok(prop.kind);
}

function standStill(sim: Sim, prop: Actor, seconds: number) {
  const ticks = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < ticks; i += 1) tick(sim, prop.id);
}

describe("drop disguise still delay", () => {
  it("ignores a drop until the disguised prop has been still for half a second", () => {
    const { sim, prop } = match();
    disguise(sim, prop);
    tick(sim, prop.id, { drop: true });
    assert.ok(prop.kind);

    standStill(sim, prop, DROP_STILL_SECONDS);
    tick(sim, prop.id, { drop: true });
    assert.equal(prop.kind, null);
  });

  it("does not drop while the disguised prop is moving", () => {
    const { sim, prop } = match();
    disguise(sim, prop);
    standStill(sim, prop, DROP_STILL_SECONDS);
    tick(sim, prop.id, { mx: 1, drop: true });
    assert.ok(Math.hypot(prop.vx, prop.vy) > MOVE_SPEED);
    assert.ok(prop.kind);
  });

  it("resets the still timer when the disguised prop moves", () => {
    const { sim, prop } = match();
    disguise(sim, prop);
    standStill(sim, prop, DROP_STILL_SECONDS);
    tick(sim, prop.id, { mx: 1 });
    assert.ok(Math.hypot(prop.vx, prop.vy) > MOVE_SPEED);
    tick(sim, prop.id, { drop: true });
    assert.ok(prop.kind);

    standStill(sim, prop, DROP_STILL_SECONDS);
    tick(sim, prop.id, { drop: true });
    assert.equal(prop.kind, null);
  });

  it("puts still time on the snapshot so joining players can count down the drop wait", () => {
    const { sim, prop } = match();
    disguise(sim, prop);
    const opening = toSnap(sim).players.find((p) => p.id === prop.id);
    assert.ok(opening);
    assert.ok(opening.stillFor < DROP_STILL_SECONDS);

    standStill(sim, prop, 0.2);
    const waiting = toSnap(sim).players.find((p) => p.id === prop.id);
    assert.ok(waiting);
    assert.ok(waiting.stillFor > 0);
    assert.ok(waiting.stillFor < DROP_STILL_SECONDS);

    tick(sim, prop.id, { mx: 1 });
    const moving = toSnap(sim).players.find((p) => p.id === prop.id);
    assert.ok(moving);
    assert.equal(moving.stillFor, 0);
  });

  it("counts the drop wait down in tenths from half a second", () => {
    const { sim, prop } = match();
    disguise(sim, prop);
    const opening = toSnap(sim).players.find((p) => p.id === prop.id) ?? null;
    assert.equal(dropStillLabel(dropStillLeft(opening)), "0.5s");

    const seen = [dropStillLabel(dropStillLeft(opening))];
    for (let i = 0; i < Math.round(DROP_STILL_SECONDS / FIXED_DT); i += 1) {
      tick(sim, prop.id);
      const self = toSnap(sim).players.find((p) => p.id === prop.id) ?? null;
      const left = dropStillLeft(self);
      if (left <= 0) break;
      const label = dropStillLabel(left);
      if (label !== seen[seen.length - 1]) seen.push(label);
    }
    assert.deepEqual(seen, ["0.5s", "0.4s", "0.3s", "0.2s", "0.1s"]);
    const ready = toSnap(sim).players.find((p) => p.id === prop.id) ?? null;
    assert.equal(dropStillLeft(ready), 0);
  });

  it("labels the desktop drop control with the same tenths countdown, then Drop disguise", () => {
    const { sim, prop } = match();
    disguise(sim, prop);
    const opening = toSnap(sim).players.find((p) => p.id === prop.id) ?? null;
    assert.equal(dropDisguiseControlLabel(dropStillLeft(opening)), "0.5s");

    standStill(sim, prop, 0.2);
    const waiting = toSnap(sim).players.find((p) => p.id === prop.id) ?? null;
    assert.equal(dropDisguiseControlLabel(dropStillLeft(waiting)), "0.3s");

    standStill(sim, prop, DROP_STILL_SECONDS);
    const ready = toSnap(sim).players.find((p) => p.id === prop.id) ?? null;
    assert.equal(dropStillLeft(ready), 0);
    assert.equal(dropDisguiseControlLabel(dropStillLeft(ready)), "Drop disguise");
  });
});

function catchByTouch(sim: Sim, hunter: Actor, prop: Actor) {
  hunter.x = prop.x;
  hunter.y = prop.y + PLAYER_R + 2;
  hunter.aim = -Math.PI / 2;
  hunter.cool = 0;
  const before = hunter.score;
  step(sim, new Map(), FIXED_DT);
  assert.equal(prop.alive, false);
  assert.equal(prop.caughtBy, hunter.id);
  return hunter.score - before;
}

function catchByStill(sim: Sim, hunter: Actor, prop: Actor) {
  hunter.x = prop.x;
  hunter.y = prop.y;
  hunter.cool = 0;
  hunter.pulse = 0;
  const before = hunter.score;
  step(sim, new Map([[hunter.id, { ...ZERO_STICK, pulse: true }]]), FIXED_DT);
  assert.equal(prop.alive, false);
  assert.equal(prop.caughtBy, hunter.id);
  return hunter.score - before;
}

describe("hunter capture bounty", () => {
  it("always awards 100 points", () => {
    assert.equal(CATCH_BOUNTY, 100);
    assert.equal(bountyFor(), 100);
  });

  it("awards 100 points for capturing an undisguised prop", () => {
    const { sim, prop, hunter } = match();
    assert.equal(prop.kind, null);
    assert.equal(catchByTouch(sim, hunter, prop), 100);
  });

  it("awards 100 points for capturing a small disguised prop", () => {
    const { sim, prop, hunter } = match();
    disguise(sim, prop);
    prop.ow = 32;
    prop.oh = 32;
    assert.equal(catchByStill(sim, hunter, prop), 100);
  });

  it("awards 100 points for capturing a huge disguised prop", () => {
    const { sim, prop, hunter } = match();
    disguise(sim, prop);
    prop.ow = 120;
    prop.oh = 80;
    assert.equal(catchByStill(sim, hunter, prop), 100);
  });
});
