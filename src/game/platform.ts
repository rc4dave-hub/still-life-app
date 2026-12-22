/** Phones keep the sticks. Computers use the keyboard and mouse, even if they loaded a phone's page. */
export function prefersTouch(): boolean {
  if (typeof navigator === "undefined") return true;
  if (/Android/i.test(navigator.userAgent)) return true;
  const fine = window.matchMedia?.("(pointer: fine)")?.matches ?? false;
  const hover = window.matchMedia?.("(hover: hover)")?.matches ?? false;
  return !(fine && hover);
}

/** HTTPS pages must not follow a listed room onto plain HTTP, where iOS blocks WebRTC. */
export function isMixedContentOrigin(
  origin: string,
  pageProtocol = typeof window === "undefined" ? "" : window.location.protocol,
): boolean {
  try {
    return pageProtocol === "https:" && new URL(origin).protocol === "http:";
  } catch {
    return true;
  }
}

/** Touch clients open a listed room on its own origin, unless that would downgrade HTTPS to HTTP. */
export function shouldOpenListedRoom(origin: string | undefined): boolean {
  if (!origin || typeof window === "undefined") return false;
  if (origin === window.location.origin) return false;
  if (!prefersTouch()) return false;
  if (isMixedContentOrigin(origin)) return false;
  try {
    const protocol = new URL(origin).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/** Relay signaling to another host only when the browser will allow that origin. */
export function canRelayToOrigin(origin: string | undefined): boolean {
  if (!origin || typeof window === "undefined") return false;
  if (origin === window.location.origin) return false;
  return !isMixedContentOrigin(origin);
}

/** Fire when the page comes back from the background, bfcache, or an app switch. */
export function onAppResume(fn: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onVisible = () => {
    if (document.visibilityState === "visible") fn();
  };
  const onShow = () => fn();
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("pageshow", onShow);
  return () => {
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("pageshow", onShow);
  };
}
