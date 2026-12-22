import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createMatch, step, type Sim } from "./sim.ts";
import {
  DROP_STILL_SECONDS,
  dropDisguiseLabel,
  dropStillWait,
  ZERO_STICK,
  type Stick,
} from "./types.ts";

const DT = 1 / 60;

function match(): Sim {
  return createMatch(
    [
      { id: "h", name: "Hunter", bot: false, role: "hunter", handicap: false },
      { id: "p", name: "Prop", bot: false, role: "prop", handicap: false },
    ],
    1,
    { hunters: 1, props: 1, scoreLimit: 800, fill: false, area: "warehouse" },
  );
}

function stick(over: Partial<Stick> = {}): Stick {
  return { ...ZERO_STICK, ...over };
}

function ticks(sim: Sim, n: number, prop: Stick) {
  const human = new Map<string, Stick>([
    ["h", stick()],
    ["p", prop],
  ]);
  for (let i = 0; i < n; i += 1) step(sim, human, DT);
}

function disguiseProp(sim: Sim) {
  const prop = sim.actors.find((a) => a.id === "p")!;
  const obj = sim.map.objects[0]!;
  prop.x = obj.x + obj.w / 2 + 18;
  prop.y = obj.y;
  prop.vx = 0;
  prop.vy = 0;
  step(sim, new Map([["h", stick()], ["p", stick({ disguise: true })]]), DT);
  assert.equal(prop.kind, obj.kind);
  return prop;
}

describe("drop disguise still delay", () => {
  it("ignores a drop until the disguised prop has stood still for half a second", () => {
    const sim = match();
    const prop = disguiseProp(sim);
    ticks(sim, 1, stick({ drop: true }));
    assert.ok(prop.kind);

    ticks(sim, 20, stick());
    ticks(sim, 1, stick({ drop: true }));
    assert.ok(prop.kind);
    assert.ok(prop.stillFor < DROP_STILL_SECONDS);

    ticks(sim, 12, stick());
    ticks(sim, 1, stick({ drop: true }));
    assert.equal(prop.kind, null);
  });

  it("resets the still timer when the disguised prop moves", () => {
    const sim = match();
    const prop = disguiseProp(sim);
    ticks(sim, Math.ceil(DROP_STILL_SECONDS / DT) + 2, stick());
    ticks(sim, 8, stick({ mx: 1 }));
    ticks(sim, 1, stick({ drop: true }));
    assert.ok(prop.kind);

    ticks(sim, Math.ceil(DROP_STILL_SECONDS / DT) + 2, stick());
    ticks(sim, 1, stick({ drop: true }));
    assert.equal(prop.kind, null);
  });

  it("does not drop while the disguised prop is still walking", () => {
    const sim = match();
    const prop = disguiseProp(sim);
    ticks(sim, Math.ceil(DROP_STILL_SECONDS / DT) + 8, stick({ mx: 1, drop: true }));
    assert.ok(prop.kind);
  });

  it("counts the drop wait down in tenths from half a second", () => {
    const sim = match();
    const prop = disguiseProp(sim);
    const opening = { kind: prop.kind, stillFor: prop.stillFor };
    assert.equal(dropDisguiseLabel(dropStillWait(opening)), "0.5s");

    const seen = [dropDisguiseLabel(dropStillWait(opening))];
    for (let i = 0; i < Math.round(DROP_STILL_SECONDS / DT); i += 1) {
      ticks(sim, 1, stick());
      const self = { kind: prop.kind, stillFor: prop.stillFor };
      const left = dropStillWait(self);
      if (left <= 0) break;
      const label = dropDisguiseLabel(left);
      if (label !== seen[seen.length - 1]) seen.push(label);
    }
    assert.deepEqual(seen, ["0.5s", "0.4s", "0.3s", "0.2s", "0.1s"]);
    assert.equal(dropStillWait({ kind: prop.kind, stillFor: prop.stillFor }), 0);
  });
});
