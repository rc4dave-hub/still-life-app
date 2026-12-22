import assert from "node:assert/strict";
import test from "node:test";
import { canRelayToOrigin, isMixedContentOrigin, shouldOpenListedRoom } from "./platform.ts";

test("HTTPS pages treat a listed HTTP room as mixed content", () => {
  assert.equal(isMixedContentOrigin("http://192.168.1.20:8787", "https:"), true);
  assert.equal(isMixedContentOrigin("https://still-life.example", "https:"), false);
  assert.equal(isMixedContentOrigin("http://192.168.1.20:8787", "http:"), false);
});

test("touch redirect stays on for same-protocol LAN rooms and skips HTTPS to HTTP", () => {
  const previous = globalThis.window;
  const stub = {
    location: { origin: "https://still-life.example", protocol: "https:" },
    matchMedia: () => ({ matches: false }),
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: stub });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { userAgent: "iPhone" },
  });
  try {
    assert.equal(shouldOpenListedRoom("http://192.168.1.20:8787"), false);
    assert.equal(canRelayToOrigin("http://192.168.1.20:8787"), false);
    assert.equal(shouldOpenListedRoom("https://other.example"), true);
    stub.location = { origin: "http://192.168.1.8:8787", protocol: "http:" };
    assert.equal(shouldOpenListedRoom("http://192.168.1.20:8787"), true);
    assert.equal(canRelayToOrigin("http://192.168.1.20:8787"), true);
  } finally {
    Object.defineProperty(globalThis, "window", { configurable: true, value: previous });
  }
});
