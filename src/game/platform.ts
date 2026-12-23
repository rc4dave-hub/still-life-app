export type TouchControlEnv = {
  userAgent?: string;
  maxTouchPoints?: number;
  platform?: string;
  pointerFine?: boolean;
  hoverHover?: boolean;
};

/**
 * Phones and tablets keep the sticks. Desktop browsers use the keyboard and
 * mouse, including touchscreen laptops that also report a coarse pointer.
 * `maxTouchPoints > 0` is not enough: some Windows desktops report touch
 * points for a pen tablet or a driver quirk, and iPadOS Safari uses a
 * Macintosh user agent.
 */
export function prefersTouchControls(env: TouchControlEnv): boolean {
  const ua = env.userAgent ?? "";
  const platform = env.platform ?? "";
  const points = env.maxTouchPoints ?? 0;

  if (isHandheldTouchDevice(ua, platform, points)) return true;
  if (isDesktopBrowser(ua, platform)) return false;

  const fine = env.pointerFine ?? false;
  const hover = env.hoverHover ?? false;
  return !(fine && hover);
}

/** Phones keep the sticks. Computers use the keyboard and mouse, even if they loaded a phone's page. */
export function prefersTouch(): boolean {
  if (typeof navigator === "undefined") return true;
  const media = typeof window === "undefined" ? undefined : window.matchMedia?.bind(window);
  return prefersTouchControls({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    platform: navigator.platform,
    pointerFine: media?.("(pointer: fine)")?.matches,
    hoverHover: media?.("(hover: hover)")?.matches,
  });
}

function isHandheldTouchDevice(ua: string, platform: string, maxTouchPoints: number): boolean {
  if (/Android|iPhone|iPod|iPad|Windows Phone|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return true;
  }
  if (/\bMobile\b|\bTablet\b/i.test(ua)) return true;
  // iPadOS 13+ Safari asks for the desktop site and reports Macintosh.
  const mac = /Macintosh|Mac OS X/i.test(ua) || platform === "MacIntel";
  return mac && maxTouchPoints > 1;
}

function isDesktopBrowser(ua: string, platform: string): boolean {
  if (/Windows NT|Win64|WOW64|Macintosh|Mac OS X|CrOS|X11|Linux/i.test(ua)) return true;
  return /^(Win32|Win64|MacIntel|Linux)/i.test(platform);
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
