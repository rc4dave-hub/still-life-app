import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyKick,
  canKick,
  checkJoinPassword,
  cleanPassword,
  JOIN_ERRORS,
  roomCode,
} from "./access.ts";

describe("checkJoinPassword", () => {
  it("lets anyone join a public game, with or without a password", () => {
    assert.deepEqual(checkJoinPassword({ private: false, expected: "", given: "" }), { ok: true });
    assert.deepEqual(checkJoinPassword({ private: false, expected: "secret", given: "" }), { ok: true });
    assert.deepEqual(checkJoinPassword({ private: false, expected: "secret", given: "nope" }), { ok: true });
  });

  it("accepts the matching password on a private game", () => {
    assert.deepEqual(checkJoinPassword({ private: true, expected: "wasd", given: "wasd" }), { ok: true });
    assert.deepEqual(checkJoinPassword({ private: true, expected: "  hide  ", given: "hide" }), { ok: true });
  });

  it("rejects a missing password on a private game", () => {
    assert.deepEqual(checkJoinPassword({ private: true, expected: "lantern", given: "" }), {
      ok: false,
      error: JOIN_ERRORS.missing,
    });
    assert.deepEqual(checkJoinPassword({ private: true, expected: "lantern", given: "   " }), {
      ok: false,
      error: JOIN_ERRORS.missing,
    });
    assert.deepEqual(checkJoinPassword({ private: true, expected: "lantern" }), {
      ok: false,
      error: JOIN_ERRORS.missing,
    });
  });

  it("rejects a wrong password on a private game", () => {
    assert.deepEqual(checkJoinPassword({ private: true, expected: "lantern", given: "Lantern" }), {
      ok: false,
      error: JOIN_ERRORS.wrong,
    });
    assert.deepEqual(checkJoinPassword({ private: true, expected: "lantern", given: "crate" }), {
      ok: false,
      error: JOIN_ERRORS.wrong,
    });
  });

  it("rejects joins while a private game has no password yet", () => {
    assert.deepEqual(checkJoinPassword({ private: true, expected: "", given: "anything" }), {
      ok: false,
      error: JOIN_ERRORS.unset,
    });
  });
});

describe("cleanPassword", () => {
  it("keeps spaces inside the password and caps the length", () => {
    assert.equal(cleanPassword("  open  sesame  "), "open sesame");
    assert.equal(cleanPassword("a".repeat(40)).length, 32);
  });
});

describe("host kick", () => {
  const seats = [
    { id: "host", name: "Host", hunter: true },
    { id: "p-guest", name: "Guest", hunter: false },
    { id: "bot-1", name: "Stand-in", hunter: false, bot: true },
  ];

  it("lets the host kick a joined non-host player", () => {
    assert.equal(canKick({ actorId: "host", hostId: "host", targetId: "p-guest", seats }), true);
    assert.deepEqual(
      applyKick(seats, "p-guest").map((s) => s.id),
      ["host", "bot-1"],
    );
  });

  it("does not let the host kick themselves or a stand-in", () => {
    assert.equal(canKick({ actorId: "host", hostId: "host", targetId: "host", seats }), false);
    assert.equal(canKick({ actorId: "host", hostId: "host", targetId: "bot-1", seats }), false);
  });

  it("does not let a joiner kick anyone", () => {
    assert.equal(canKick({ actorId: "p-guest", hostId: "host", targetId: "host", seats }), false);
    assert.equal(canKick({ actorId: "p-guest", hostId: "host", targetId: "p-guest", seats }), false);
  });

  it("leaves the roster unchanged when the target is already gone", () => {
    assert.equal(canKick({ actorId: "host", hostId: "host", targetId: "missing", seats }), false);
    assert.deepEqual(
      applyKick(seats, "missing").map((s) => s.id),
      ["host", "p-guest", "bot-1"],
    );
  });
});

describe("roomCode", () => {
  it("reads the lobby code out of a Still Life room id", () => {
    assert.equal(roomCode("sl-ab12"), "ab12");
    assert.equal(roomCode("room-preview"), null);
  });
});
