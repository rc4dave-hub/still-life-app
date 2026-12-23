import assert from "node:assert/strict";
import test from "node:test";
import {
  canRelayToOrigin,
  isMixedContentOrigin,
  prefersTouch,
  prefersTouchControls,
  shouldOpenListedRoom,
} from "./platform.ts";

const desktopChrome =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const desktopLinux =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const desktopMac =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const iPhoneSafari =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const iPadSafari =
  "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const iPadOsDesktop =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const androidPhone =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const androidTablet =
  "Mozilla/5.0 (Linux; Android 14; SM-X810) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

test("desktop browsers hide touch sticks, even with a touchscreen or extra touch points", () => {
  assert.equal(
    prefersTouchControls({
      userAgent: desktopChrome,
      platform: "Win32",
      maxTouchPoints: 0,
      pointerFine: true,
      hoverHover: true,
    }),
    false,
  );
  assert.equal(
    prefersTouchControls({
      userAgent: desktopChrome,
      platform: "Win32",
      maxTouchPoints: 10,
      pointerFine: false,
      hoverHover: false,
    }),
    false,
  );
  assert.equal(
    prefersTouchControls({
      userAgent: desktopLinux,
      platform: "Linux x86_64",
      maxTouchPoints: 1,
      pointerFine: false,
      hoverHover: false,
    }),
    false,
  );
  assert.equal(
    prefersTouchControls({
      userAgent: desktopMac,
      platform: "MacIntel",
      maxTouchPoints: 0,
      pointerFine: true,
      hoverHover: true,
    }),
    false,
  );
  assert.equal(
    prefersTouchControls({
      userAgent: desktopChrome,
      platform: "Win32",
      maxTouchPoints: 1,
      pointerFine: true,
      hoverHover: true,
    }),
    false,
  );
});

test("phones and tablets keep the on-screen sticks", () => {
  assert.equal(prefersTouchControls({ userAgent: iPhoneSafari, platform: "iPhone", maxTouchPoints: 5 }), true);
  assert.equal(prefersTouchControls({ userAgent: iPadSafari, platform: "iPad", maxTouchPoints: 5 }), true);
  assert.equal(
    prefersTouchControls({
      userAgent: iPadOsDesktop,
      platform: "MacIntel",
      maxTouchPoints: 5,
      pointerFine: false,
      hoverHover: false,
    }),
    true,
  );
  assert.equal(prefersTouchControls({ userAgent: androidPhone, platform: "Linux armv8l", maxTouchPoints: 5 }), true);
  assert.equal(prefersTouchControls({ userAgent: androidTablet, platform: "Linux armv8l", maxTouchPoints: 5 }), true);
});

test("prefersTouch reads the live browser and treats a touch desktop as a computer", () => {
  const previousWindow = globalThis.window;
  const previousNavigator = globalThis.navigator;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      matchMedia: (query: string) => ({
        matches: query.includes("pointer: fine") || query.includes("hover: hover") ? false : true,
      }),
    },
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      userAgent: desktopLinux,
      platform: "Linux x86_64",
      maxTouchPoints: 1,
    },
  });
  try {
    assert.equal(prefersTouch(), false);
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        userAgent: iPhoneSafari,
        platform: "iPhone",
        maxTouchPoints: 5,
      },
    });
    assert.equal(prefersTouch(), true);
  } finally {
    Object.defineProperty(globalThis, "window", { configurable: true, value: previousWindow });
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: previousNavigator });
  }
});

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
  const previousNavigator = globalThis.navigator;
  Object.defineProperty(globalThis, "window", { configurable: true, value: stub });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { userAgent: "iPhone", platform: "iPhone", maxTouchPoints: 5 },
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
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: previousNavigator });
  }
});
