let ctx: AudioContext | null = null;
let muted = false;
let resumeBound = false;

export function isMuted(): boolean {
  return muted;
}

export function setMuted(next: boolean) {
  muted = next;
}

function audioNeedsResume(audio: AudioContext): boolean {
  const state = audio.state as string;
  // iOS uses the non-standard "interrupted" state after calls, Siri, lock, or app switches.
  return state === "suspended" || state === "interrupted";
}

function preferPlaybackSession() {
  if (typeof navigator === "undefined") return;
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (!session) return;
  try {
    session.type = "playback";
  } catch {
    // Older WebKit builds reject unknown session types.
  }
}

export function unlockAudio() {
  if (typeof window === "undefined") return;
  preferPlaybackSession();
  if (!ctx) ctx = new AudioContext();
  if (audioNeedsResume(ctx)) void ctx.resume();
}

/** Re-arm sound after iOS suspends or interrupts the audio session. */
export function bindAudioResume() {
  if (typeof window === "undefined" || resumeBound) return;
  resumeBound = true;
  const resumeIfVisible = () => {
    if (document.visibilityState === "visible") unlockAudio();
  };
  document.addEventListener("visibilitychange", resumeIfVisible);
  window.addEventListener("pageshow", () => unlockAudio());
}

function beep(freq: number, dur: number, type: OscillatorType, gain: number, delay = 0) {
  if (muted || !ctx) return;
  if (audioNeedsResume(ctx)) void ctx.resume();
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export function playDisguise() {
  beep(520, 0.08, "sine", 0.05);
  beep(740, 0.1, "sine", 0.04, 0.06);
}

export function playCatch() {
  beep(180, 0.12, "triangle", 0.08);
  beep(90, 0.22, "sawtooth", 0.04, 0.05);
}

export function playRound() {
  beep(392, 0.1, "sine", 0.05);
  beep(523, 0.12, "sine", 0.05, 0.09);
  beep(659, 0.16, "sine", 0.05, 0.18);
}

export function playWin() {
  beep(523, 0.12, "sine", 0.06);
  beep(659, 0.12, "sine", 0.06, 0.1);
  beep(784, 0.22, "sine", 0.06, 0.2);
}

export function playTick() {
  beep(880, 0.05, "square", 0.03);
}

/** A hunter's step. `closeness` is 0 far away and 1 right on top of the listener. */
export function playFootstep(closeness: number) {
  const near = Math.max(0, Math.min(1, closeness));
  if (near < 0.04) return;
  const gain = 0.03 + near * near * 0.34;
  beep(78 + near * 26, 0.05, "sine", gain * 0.55);
  beep(42, 0.09, "triangle", gain, 0.012);
}
