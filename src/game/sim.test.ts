import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { blockedAt, nearestObject } from "./map.ts";
import { FIXED_DT } from "./predict.ts";
import { createMatch, step, toSnap, type Actor, type Sim } from "./sim.ts";
import {
  CATCH_BOUNTY,
  DROP_STILL_SECONDS,
  MOVE_SPEED,
  PLAYER_R,
  bountyFor,
  ZERO_STICK,
  dropStillLabel,
  dropStillLeft,
  type Settings,
  type Stick,
} from "./types.ts";

const SETTINGS: Settings = {
  hunters: 1,
  props: 1,
  scoreLimit: 1200,
  fill: false,
  area: "warehouse",
};

function match(): Sim {
  return createMatch(
    [
      { id: "h", name: "H", bot: false, role: "hunter", handicap: false },
      { id: "p", name: "P", bot: false, role: "prop", handicap: false },
    ],
    7,
    SETTINGS,
  );
}

function stick(over: Partial<Stick> = {}): Stick {
  return { ...ZERO_STICK, ...over };
}

function tick(sim: Sim, prop: Partial<Stick> = {}) {
  step(
    sim,
    new Map([
      ["h", stick()],
      ["p", stick(prop)],
    ]),
    FIXED_DT,
  );
}

function standByFurniture(sim: Sim) {
  const prop = sim.actors.find((a) => a.id === "p")!;
  const hunter = sim.actors.find((a) => a.id === "h")!;
  hunter.x = 80;
  hunter.y = 80;
  for (const obj of sim.map.objects) {
    const spots = [
      { x: obj.x, y: obj.y + obj.h / 2 + 16 },
      { x: obj.x, y: obj.y - obj.h / 2 - 16 },
      { x: obj.x + obj.w / 2 + 16, y: obj.y },
      { x: obj.x - obj.w / 2 - 16, y: obj.y },
    ];
    for (const spot of spots) {
      prop.x = spot.x;
      prop.y = spot.y;
      if (nearestObject(sim.map, prop.x, prop.y) && !blockedAt(sim.map, prop.x, prop.y, PLAYER_R)) return prop;
    }
  }
  throw new Error("no furniture stand");
}

function disguise(sim: Sim) {
  const prop = standByFurniture(sim);
  tick(sim, { disguise: true });
  assert.ok(prop.kind, "prop should take a disguise");
  return prop;
}

function walk(sim: Sim) {
  const prop = sim.actors.find((a) => a.id === "p")!;
  const dirs: Partial<Stick>[] = [{ mx: 1 }, { mx: -1 }, { my: 1 }, { my: -1 }];
  for (const dir of dirs) {
    const x = prop.x;
    const y = prop.y;
    tick(sim, dir);
    if (Math.hypot(prop.vx, prop.vy) > MOVE_SPEED) return dir;
    prop.x = x;
    prop.y = y;
    prop.vx = 0;
    prop.vy = 0;
  }
  throw new Error("prop could not walk");
}

function holdStill(sim: Sim, ticks: number) {
  for (let i = 0; i < ticks; i += 1) tick(sim);
}

describe("drop disguise still delay", () => {
  it("ignores a drop while the disguised prop is moving", () => {
    const sim = match();
    const prop = disguise(sim);
    const dir = walk(sim);
    tick(sim, { ...dir, drop: true });
    assert.ok(prop.kind);
  });

  it("ignores a drop before the prop has been still for half a second", () => {
    const sim = match();
    const prop = disguise(sim);
    walk(sim);
    holdStill(sim, Math.round(DROP_STILL_SECONDS / FIXED_DT) - 2);
    tick(sim, { drop: true });
    assert.ok(prop.kind);
  });

  it("drops the disguise after the prop has been still for half a second", () => {
    const sim = match();
    const prop = disguise(sim);
    walk(sim);
    holdStill(sim, Math.round(DROP_STILL_SECONDS / FIXED_DT));
    tick(sim, { drop: true });
    assert.equal(prop.kind, null);
  });

  it("resets the still timer when the disguised prop starts moving again", () => {
    const sim = match();
    const prop = disguise(sim);
    holdStill(sim, Math.round(DROP_STILL_SECONDS / FIXED_DT));
    walk(sim);
    tick(sim, { drop: true });
    assert.ok(prop.kind);
    holdStill(sim, Math.round(DROP_STILL_SECONDS / FIXED_DT));
    tick(sim, { drop: true });
    assert.equal(prop.kind, null);
  });

  it("reports still time on the snapshot so the drop wait can count down", () => {
    const sim = match();
    disguise(sim);
    walk(sim);
    const moving = toSnap(sim).players.find((p) => p.id === "p")!;
    assert.equal(moving.stillFor, 0);
    holdStill(sim, Math.round(DROP_STILL_SECONDS / FIXED_DT));
    const ready = toSnap(sim).players.find((p) => p.id === "p")!;
    assert.ok(ready.stillFor >= DROP_STILL_SECONDS);
  });

  it("counts the drop wait down in tenths from half a second", () => {
    const sim = match();
    disguise(sim);
    const opening = toSnap(sim).players.find((p) => p.id === "p") ?? null;
    assert.equal(dropStillLabel(dropStillLeft(opening)), "0.5s");

    const seen = [dropStillLabel(dropStillLeft(opening))];
    for (let i = 0; i < Math.round(DROP_STILL_SECONDS / FIXED_DT); i += 1) {
      tick(sim);
      const self = toSnap(sim).players.find((p) => p.id === "p") ?? null;
      const left = dropStillLeft(self);
      if (left <= 0) break;
      const label = dropStillLabel(left);
      if (label !== seen[seen.length - 1]) seen.push(label);
    }
    assert.deepEqual(seen, ["0.5s", "0.4s", "0.3s", "0.2s", "0.1s"]);
    const ready = toSnap(sim).players.find((p) => p.id === "p") ?? null;
    assert.equal(dropStillLeft(ready), 0);
  });
});

function actors(sim: Sim): { hunter: Actor; prop: Actor } {
  const hunter = sim.actors.find((a) => a.id === "h");
  const prop = sim.actors.find((a) => a.id === "p");
  assert.ok(hunter && prop);
  return { hunter, prop };
}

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
    const sim = match();
    const { hunter, prop } = actors(sim);
    assert.equal(prop.kind, null);
    assert.equal(catchByTouch(sim, hunter, prop), 100);
  });

  it("awards 100 points for capturing a small disguised prop", () => {
    const sim = match();
    const prop = disguise(sim);
    const { hunter } = actors(sim);
    prop.ow = 32;
    prop.oh = 32;
    assert.equal(catchByStill(sim, hunter, prop), 100);
  });

  it("awards 100 points for capturing a huge disguised prop", () => {
    const sim = match();
    const prop = disguise(sim);
    const { hunter } = actors(sim);
    prop.ow = 120;
    prop.oh = 80;
    assert.equal(catchByStill(sim, hunter, prop), 100);
  });
});
