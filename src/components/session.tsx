import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ArrowLeft, RotateCw, Volume2, VolumeX } from "lucide-react";
import { useP2PRoom } from "@/lib/multiplayer";
import { bindAudioResume, isMuted, playCatch, playDisguise, playFootstep, playRound, playTick, playWin, setMuted, unlockAudio } from "@/game/audio";
import "@/game/controls-probe";
import { disguisePrompt, distToFootprint, generateMap, nearestObject, ZONE_LABEL, zoneAt } from "@/game/map";
import {
  burst,
  floatText,
  makeFx,
  prepareMap,
  renderFrame,
  updateFx,
  type Fx,
  type RenderActor,
} from "@/game/render";
import { frameIntervalMs, noteFrameGap, visualDpr } from "@/game/materials";
import { captureGameKeyDown, isEditableKeyboardTarget } from "@/game/keyboard";
import { onAppResume, prefersTouch } from "@/game/platform";
import {
  ClientPredictor,
  clearPending,
  createInputBuffer,
  drainInputs,
  FIXED_DT,
  ingestInputs,
  INPUT_HEARTBEAT_S,
  INPUT_BUFFER_MS,
  pushRemoteSample,
  remoteFromPlayer,
  sampleRemote,
  sameInput,
  SNAP_INTERVAL_S,
  type InputBuffer,
  type RemoteTrack,
} from "@/game/predict";
import { applyLocomotion, applyStandIns, createMatch, planRoster, step, toBody, toSnap, type Actor, type Sim } from "@/game/sim";
import { applyKick, canKick, checkJoinPassword, cleanPassword, JOIN_ERRORS } from "@/game/access";
import {
  cleanName,
  formatClock,
  formatRate,
  mapExtent,
  MAX_PLAYERS,
  areaSpan,
  disguiseMultiplier,
  dropDisguiseControlLabel,
  dropStillLabel,
  dropStillLeft,
  roomId,
  SCORE_OPTIONS,
  AREAS,
  type EndReason,
  type InputCmd,
  type LobbyView,
  type NetMsg,
  type Phase,
  type Role,
  type Seat,
  type Settings,
  type Snap,
  type SnapPlayer,
  type Stick,
  wrapAngle,
  ZERO_STICK,
} from "@/game/types";
import { Joystick } from "./joystick";
import { applyHunterCount, applyPropCount, AreaPicker, Stepper } from "./setup-fields";

interface Hud {
  phase: Phase;
  timeLeft: number;
  voteLeft: number;
  round: number;
  limit: number;
  players: SnapPlayer[];
  votes: Record<string, string>;
  self: SnapPlayer | null;
  zone: string;
  propsLeft: number;
  action: { mode: "disguise" | "drop" | "none"; label: string };
  banner: { title: string; sub: string } | null;
  endReason: EndReason;
}

interface Memory {
  alive: boolean;
  kind: string | null;
  score: number;
}

interface Cam {
  camX: number;
  camY: number;
  scale: number;
  viewW: number;
  viewH: number;
}

interface LoopState {
  role: "host" | "client";
  selfId: string;
  phase: Phase;
  settings: Settings;
  seats: Seat[];
  sim: Sim | null;
  map: ReturnType<typeof generateMap> | null;
  snap: Snap | null;
  snapAt: number;
  poses: Map<string, { x: number; y: number; aim: number; rot: number }>;
  poseRound: number;
  inputs: Map<string, Stick>;
  buffers: Map<string, InputBuffer>;
  predictor: ClientPredictor;
  remotes: Map<string, RemoteTrack>;
  snapSeq: number;
  keys: Set<string>;
  move: { x: number; y: number };
  look: { x: number; y: number };
  disguise: boolean;
  drop: boolean;
  rotate: boolean;
  pulse: boolean;
  vote: string | null;
  actionPrev: boolean;
  rotPrev: boolean;
  pulsePrev: boolean;
  mouseOn: boolean;
  mouseAim: number;
  cam: Cam | null;
  viewW: number;
  viewH: number;
  dpr: number;
  fx: Fx;
  memory: Map<string, Memory>;
  seenRound: number;
  banner: { title: string; sub: string; until: number } | null;
  winPlayed: boolean;
  lastBeep: number;
  footAcc: Map<string, number>;
  lightEl: HTMLDivElement | null;
  lightFlash: number;
  peers: { id: string; connectionState: string; rttMs: number | null }[];
  hostId: string;
  sawHost: boolean;
  hostGoneFor: number;
  hostName: string;
  privateGame: boolean;
  password: string;
  kicked: Set<string>;
  admitted: Set<string>;
  broadcast: (data: unknown) => void;
  send: (data: unknown, peerId?: string) => void;
  sendState: (data: unknown, peerId: string) => void;
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function validSnap(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const snap = value as Record<string, unknown>;
  if (
    !["play", "vote", "matchend"].includes(String(snap.phase)) ||
    !finite(snap.timeLeft) || !finite(snap.voteLeft) ||
    !Number.isInteger(snap.seed) || !["home", "office", "industrial", "warehouse"].includes(String(snap.area)) ||
    !Number.isInteger(snap.cols) || !Number.isInteger(snap.rows) ||
    !Number.isInteger(snap.round) || !Number.isInteger(snap.limit) ||
    !Number.isInteger(snap.hunterSlots) || !Array.isArray(snap.players) ||
    snap.players.length > MAX_PLAYERS || !snap.votes || typeof snap.votes !== "object"
  ) return false;
  return snap.players.every((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const player = entry as Record<string, unknown>;
    return typeof player.id === "string" && player.id.length <= 64 &&
      typeof player.name === "string" && player.name.length <= 64 &&
      ["hunter", "prop"].includes(String(player.role)) &&
      ["x", "y", "vx", "vy", "aim", "ow", "oh", "rot", "score", "hunted", "pulse", "stillFor"].every((key) => finite(player[key])) &&
      typeof player.alive === "boolean" && typeof player.bot === "boolean" &&
      typeof player.handicap === "boolean";
  });
}

function asMsg(data: unknown): NetMsg | null {
  if (!data || typeof data !== "object" || !("t" in data)) return null;
  const msg = data as Record<string, unknown>;
  switch (msg.t) {
    case "hello":
      return typeof msg.name === "string" && msg.name.length <= 64 &&
        (msg.password === undefined || (typeof msg.password === "string" && msg.password.length <= 64))
        ? data as NetMsg : null;
    case "in": {
      if (!Number.isInteger(msg.seq) || !Array.isArray(msg.cmds) || msg.cmds.length > 16) return null;
      const valid = msg.cmds.every((entry) => {
        if (!entry || typeof entry !== "object") return false;
        const cmd = entry as Record<string, unknown>;
        return Number.isInteger(cmd.seq) && finite(cmd.mx) && Math.abs(cmd.mx) <= 2 &&
          finite(cmd.my) && Math.abs(cmd.my) <= 2 && finite(cmd.ax) && Math.abs(cmd.ax) <= 2 &&
          finite(cmd.ay) && Math.abs(cmd.ay) <= 2;
      });
      return valid ? data as NetMsg : null;
    }
    case "act":
      return ["disguise", "drop", "rotate", "pulse", "vote"].includes(String(msg.kind)) &&
        (msg.target === undefined || (typeof msg.target === "string" && msg.target.length <= 64))
        ? data as NetMsg : null;
    case "snap": {
      if (!Number.isInteger(msg.seq) || !msg.ack || typeof msg.ack !== "object" || !validSnap(msg.snap)) return null;
      const ack = Object.values(msg.ack as Record<string, unknown>);
      return ack.length <= MAX_PLAYERS && ack.every((v) => Number.isInteger(v) && Number(v) >= 0)
        ? data as NetMsg : null;
    }
    case "lobby":
      return Boolean(msg.lobby && typeof msg.lobby === "object") ? data as NetMsg : null;
    case "reset":
      return data as NetMsg;
    case "deny":
    case "kicked":
      return typeof msg.reason === "string" && msg.reason.length <= 256 ? data as NetMsg : null;
    default:
      return null;
  }
}

function readStick(s: LoopState): Stick {
  let mx = s.move.x;
  let my = s.move.y;
  if (mx === 0 && my === 0) {
    if (s.keys.has("KeyA") || s.keys.has("ArrowLeft")) mx -= 1;
    if (s.keys.has("KeyD") || s.keys.has("ArrowRight")) mx += 1;
    if (s.keys.has("KeyW") || s.keys.has("ArrowUp")) my -= 1;
    if (s.keys.has("KeyS") || s.keys.has("ArrowDown")) my += 1;
    const mag = Math.hypot(mx, my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }
  }
  let ax = s.look.x;
  let ay = s.look.y;
  if (Math.hypot(ax, ay) < 0.2 && s.mouseOn) {
    ax = Math.cos(s.mouseAim);
    ay = Math.sin(s.mouseAim);
  }
  return { mx, my, ax, ay, disguise: s.disguise, drop: s.drop, rotate: s.rotate, pulse: s.pulse, vote: s.vote };
}

function clearEdges(s: LoopState) {
  s.disguise = false;
  s.drop = false;
  s.rotate = false;
  s.pulse = false;
  s.vote = null;
  for (const stick of s.inputs.values()) {
    stick.disguise = false;
    stick.drop = false;
    stick.rotate = false;
    stick.pulse = false;
    stick.vote = null;
  }
}

function ensureBuffer(s: LoopState, id: string): InputBuffer {
  let buf = s.buffers.get(id);
  if (!buf) {
    buf = createInputBuffer();
    s.buffers.set(id, buf);
  }
  return buf;
}

function publishSnap(s: LoopState) {
  if (!s.sim) return;
  s.snapSeq += 1;
  const ack: Record<string, number> = {};
  for (const actor of s.sim.actors) {
    if (actor.bot || actor.id === s.selfId) continue;
    ack[actor.id] = s.buffers.get(actor.id)?.lastApplied ?? 0;
  }
  const msg: NetMsg = { t: "snap", seq: s.snapSeq, ack, snap: toSnap(s.sim) };
  s.broadcast(msg);
}

function reactTo(
  s: LoopState,
  prev: Memory | undefined,
  next: { id: string; alive: boolean; kind: string | null; x: number; y: number; score: number; caughtBy?: string | null },
  hunterScore: (id: string) => { score: number; prev: number } | null,
) {
  if (prev && prev.alive && !next.alive) {
    burst(s.fx, next.x, next.y, "#e2a23a");
    const hunter = next.caughtBy ? hunterScore(next.caughtBy) : null;
    const gain = hunter ? hunter.score - hunter.prev : 0;
    if (gain > 0) floatText(s.fx, next.x, next.y - 24, `+${gain}`, "#e2a23a");
    if (next.id === s.selfId || next.caughtBy === s.selfId) {
      playCatch();
      if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(28);
    }
  }
  if (next.id === s.selfId && prev && prev.kind !== next.kind && next.kind) {
    playDisguise();
    if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(12);
  }
}

const HEAR_RADIUS = 720;
const STEP_EVERY = 0.36;
const SENSE_RADIUS = 720;
const BLINK_FAR = 1.15;
const BLINK_NEAR = 0.16;

function paintLight(s: LoopState, opacity: number) {
  const el = s.lightEl;
  if (!el) return;
  const shown = opacity > 0.03 ? opacity : 0;
  el.style.opacity = String(shown);
  if (!shown) {
    el.style.boxShadow = "none";
    return;
  }
  const glow = Math.round(6 + shown * 16);
  el.style.boxShadow = `0 0 ${glow}px ${Math.round(2 + shown * 5)}px rgba(255, 42, 42, ${0.35 + shown * 0.5})`;
}

/** Local living props hear each hunter. Louder as that hunter gets closer. */
function hearFootsteps(s: LoopState, dt: number) {
  let lx = 0;
  let ly = 0;
  const hunters: { id: string; x: number; y: number; speed: number }[] = [];
  if (s.sim) {
    const me = s.sim.actors.find((a) => a.id === s.selfId);
    if (!me || me.role !== "prop" || !me.alive || s.sim.phase !== "play") return;
    lx = me.x;
    ly = me.y;
    for (const h of s.sim.actors) {
      if (h.role !== "hunter" || !h.alive) continue;
      hunters.push({ id: h.id, x: h.x, y: h.y, speed: Math.hypot(h.vx, h.vy) });
    }
  } else if (s.snap && s.phase === "play") {
    const me = s.snap.players.find((p) => p.id === s.selfId);
    const pose = s.poses.get(s.selfId);
    if (!me || me.role !== "prop" || !me.alive || !pose) return;
    lx = pose.x;
    ly = pose.y;
    for (const h of s.snap.players) {
      if (h.role !== "hunter" || !h.alive) continue;
      const hp = s.poses.get(h.id);
      hunters.push({ id: h.id, x: hp?.x ?? h.x, y: hp?.y ?? h.y, speed: Math.hypot(h.vx, h.vy) });
    }
  } else {
    return;
  }
  const heard = new Set<string>();
  for (const h of hunters) {
    if (h.speed < 30) continue;
    const dist = Math.hypot(h.x - lx, h.y - ly);
    if (dist > HEAR_RADIUS) continue;
    heard.add(h.id);
    const near = 1 - dist / HEAR_RADIUS;
    const acc = (s.footAcc.get(h.id) ?? STEP_EVERY) + dt;
    if (acc >= STEP_EVERY) {
      s.footAcc.set(h.id, acc - STEP_EVERY);
      playFootstep(near);
    } else {
      s.footAcc.set(h.id, acc);
    }
  }
  for (const id of s.footAcc.keys()) {
    if (!heard.has(id)) s.footAcc.delete(id);
  }
}

/** Handicap light, only on that hunter's screen. Slow blink alone, faster as a prop gets closer. */
function handicapBlink(s: LoopState, dt: number) {
  let hx = 0;
  let hy = 0;
  let marked = false;
  const props: { x: number; y: number; kind: string | null; ow: number; oh: number; rot: number }[] = [];
  if (s.sim && s.sim.phase === "play") {
    const me = s.sim.actors.find((a) => a.id === s.selfId);
    marked = Boolean(me && me.role === "hunter" && me.alive && me.handicap);
    if (marked && me) {
      hx = me.x;
      hy = me.y;
      for (const p of s.sim.actors) {
        if (p.role !== "prop" || !p.alive) continue;
        props.push({ x: p.x, y: p.y, kind: p.kind, ow: p.ow, oh: p.oh, rot: p.rot });
      }
    }
  } else if (s.snap && s.phase === "play") {
    const me = s.snap.players.find((p) => p.id === s.selfId);
    const pose = s.poses.get(s.selfId);
    marked = Boolean(me && me.role === "hunter" && me.alive && me.handicap && pose);
    if (marked && me && pose) {
      hx = pose.x;
      hy = pose.y;
      for (const p of s.snap.players) {
        if (p.role !== "prop" || !p.alive) continue;
        const pp = s.poses.get(p.id);
        props.push({ x: pp?.x ?? p.x, y: pp?.y ?? p.y, kind: p.kind, ow: p.ow, oh: p.oh, rot: p.rot });
      }
    }
  }
  if (!marked) {
    s.lightFlash = 0;
    paintLight(s, 0);
    return;
  }
  let best = Infinity;
  for (const p of props) {
    const dist = p.kind && p.ow > 0 && p.oh > 0 ? distToFootprint(hx, hy, p.x, p.y, p.ow, p.oh, p.rot) : Math.hypot(p.x - hx, p.y - hy);
    if (dist < best) best = dist;
  }
  const near = best >= SENSE_RADIUS ? 0 : 1 - best / SENSE_RADIUS;
  const period = BLINK_FAR + (BLINK_NEAR - BLINK_FAR) * near * near;
  s.lightFlash += dt;
  if (s.lightFlash >= period) s.lightFlash %= period;
  paintLight(s, s.lightFlash < Math.min(0.12, period * 0.42) ? 1 : 0);
}

export function Session({
  role,
  code,
  name,
  initialSettings,
  signalRelay,
  password: joinPassword,
  ticket,
  onLeave,
}: {
  role: "host" | "client";
  code: string;
  name: string;
  initialSettings: Settings;
  signalRelay?: string;
  password?: string;
  ticket?: string;
  onLeave: (reason?: string) => void;
}) {
  const touch = prefersTouch();
  const p2p = useP2PRoom({ room: roomId(code), name, signalRelay, ticket });
  const [settings, setSettings] = useState(initialSettings);
  const [displayName, setDisplayName] = useState(name);
  const [seats, setSeats] = useState<Seat[]>([{ id: p2p.selfId, name, hunter: true }]);
  const [phase, setPhase] = useState<Phase>("lobby");
  const [hud, setHud] = useState<Hud | null>(null);
  const [clientLobby, setClientLobby] = useState<LobbyView | null>(null);
  const [hostLeft, setHostLeft] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [muted, setMutedUi] = useState(false);
  const [privateGame, setPrivateGame] = useState(false);
  const [hostPassword, setHostPassword] = useState("");
  const [kickMode, setKickMode] = useState(false);
  const [removed, setRemoved] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lightRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef<LoopState | null>(null);
  if (!stateRef.current) {
    stateRef.current = {
      role,
      selfId: p2p.selfId,
      phase: "lobby",
      settings: initialSettings,
      seats: [{ id: p2p.selfId, name, hunter: true }],
      sim: null,
      map: null,
      snap: null,
      snapAt: 0,
      poses: new Map(),
      poseRound: 0,
      inputs: new Map(),
      buffers: new Map(),
      predictor: new ClientPredictor(),
      remotes: new Map(),
      snapSeq: 0,
      keys: new Set(),
      move: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      disguise: false,
      drop: false,
      rotate: false,
      pulse: false,
      vote: null,
      actionPrev: false,
      rotPrev: false,
      pulsePrev: false,
      mouseOn: false,
      mouseAim: -Math.PI / 2,
      cam: null,
      viewW: 390,
      viewH: 780,
      dpr: 1,
      fx: makeFx(),
      memory: new Map(),
      seenRound: 0,
      banner: null,
      winPlayed: false,
      lastBeep: 99,
      footAcc: new Map(),
      lightEl: null,
      lightFlash: 0,
      peers: [],
      hostId: role === "host" ? p2p.selfId : "",
      sawHost: false,
      hostGoneFor: 0,
      hostName: name,
      privateGame: false,
      password: "",
      kicked: new Set(),
      admitted: new Set(role === "host" ? [p2p.selfId] : []),
      broadcast: () => {},
      send: () => {},
      sendState: () => {},
    };
  }
  const loop = stateRef.current;
  loop.lightEl = lightRef.current;
  loop.role = role;
  loop.selfId = p2p.selfId;
  loop.settings = settings;
  loop.seats = seats;
  loop.peers = p2p.peers.map((p) => ({ id: p.id, connectionState: p.connectionState, rttMs: p.rttMs }));
  loop.broadcast = p2p.broadcast;
  loop.send = (data, peerId) => p2p.send(data, peerId ?? (role === "client" && loop.hostId ? loop.hostId : undefined));
  loop.sendState = p2p.sendState;
  loop.hostName = cleanName(displayName);
  loop.privateGame = privateGame;
  loop.password = hostPassword;
  if (role === "host") loop.hostId = p2p.selfId;

  useEffect(() => {
    bindAudioResume();
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("touchstart", unlock, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("touchstart", unlock);
    };
  }, []);

  useEffect(() => {
    return onAppResume(() => {
      unlockAudio();
      loop.hostGoneFor = 0;
      p2p.resume();
    });
  }, [loop, p2p.resume]);

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (captureGameKeyDown(loop.keys, { code: e.code, target: e.target, active: document.activeElement })) {
        e.preventDefault();
      }
    };
    const onUp = (e: KeyboardEvent) => loop.keys.delete(e.code);
    const onBlur = () => loop.keys.clear();
    const onFocusIn = (e: FocusEvent) => {
      if (isEditableKeyboardTarget(e.target)) loop.keys.clear();
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focusin", onFocusIn);
    if (import.meta.env.DEV) {
      const self = (): Actor | null => loop.sim?.actors.find((a) => a.id === loop.selfId) ?? null;
      window.__controlsTest = {
        getYaw: () => self()?.aim ?? 0,
        getSpeed: () => {
          const a = self();
          return a ? Math.hypot(a.vx, a.vy) : 0;
        },
        getX: () => self()?.x ?? 0,
        getY: () => self()?.y ?? 0,
        setKeys: (codes) => {
          loop.keys = new Set(codes);
        },
      };
    }
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focusin", onFocusIn);
      if (import.meta.env.DEV) delete window.__controlsTest;
    };
  }, [loop]);

  useEffect(() => {
    if (role !== "client" || !p2p.joined || removed) return;
    const hello = () => p2p.send({ t: "hello", name, password: joinPassword }, loop.hostId || undefined);
    hello();
    const id = window.setInterval(() => {
      if (clientLobby?.seats.some((s) => s.id === p2p.selfId)) return;
      hello();
    }, 700);
    const stopResume = onAppResume(() => hello());
    return () => {
      stopResume();
      window.clearInterval(id);
    };
  }, [role, p2p.joined, p2p.send, p2p.selfId, name, joinPassword, removed, clientLobby]);

  useEffect(
    () =>
      p2p.onMessage((from, data) => {
        const msg = asMsg(data);
        if (!msg) return;
        if (msg.t === "hello" && role === "host" && loop.phase === "lobby") {
          if (loop.kicked.has(from)) {
            p2p.send({ t: "kicked", reason: JOIN_ERRORS.kicked }, from);
            return;
          }
          const gate = checkJoinPassword({
            private: loop.privateGame,
            expected: loop.password,
            given: msg.password,
          });
          if (!gate.ok) {
            p2p.send({ t: "deny", reason: gate.error }, from);
            return;
          }
          loop.admitted.add(from);
          setSeats((prev) => {
            const humans = prev.filter((s) => !s.bot);
            const existing = humans.some((s) => s.id === from);
            const nextHumans = existing
              ? humans.map((s) => (s.id === from ? { ...s, name: cleanName(msg.name) } : s))
              : humans.length >= MAX_PLAYERS
                ? humans
                : [...humans, { id: from, name: cleanName(msg.name), hunter: false }];
            const next = applyStandIns([...nextHumans, ...prev.filter((s) => s.bot)], loop.settings);
            loop.seats = next;
            return next;
          });
        }
        if (msg.t === "lobby" && role === "client") {
          loop.hostId = msg.lobby.hostId;
          setClientLobby((prev) => {
            if (prev?.seats.some((s) => s.id === loop.selfId) && !msg.lobby.seats.some((s) => s.id === loop.selfId)) {
              setRemoved(JOIN_ERRORS.kicked);
            }
            return msg.lobby;
          });
        }
        if ((msg.t === "deny" || msg.t === "kicked") && role === "client") {
          setRemoved(msg.reason);
        }
        if (msg.t === "reset" && role === "client") {
          loop.snap = null;
          loop.sim = null;
          loop.phase = "lobby";
          loop.seenRound = 0;
          loop.winPlayed = false;
          loop.predictor.clearRound();
          loop.remotes.clear();
          loop.poses.clear();
          loop.poseRound = 0;
          setPhase("lobby");
        }
        if (msg.t === "in" && role === "host") {
          if (!loop.admitted.has(from)) return;
          const buffer = ensureBuffer(loop, from);
          const rtt = loop.peers.find((peer) => peer.id === from)?.rttMs;
          // A quarter of the measured RTT approximates one-way path variation;
          // keep the jitter hold bounded so high-latency peers don't feel sluggish.
          buffer.bufferMs = rtt === null || rtt === undefined
            ? INPUT_BUFFER_MS
            : Math.max(25, Math.min(80, 20 + rtt * 0.25));
          ingestInputs(buffer, msg.cmds, performance.now());
        }
        if (msg.t === "act" && role === "host") {
          if (!loop.admitted.has(from)) return;
          const stick = loop.inputs.get(from) ?? { ...ZERO_STICK };
          if (msg.kind === "disguise") stick.disguise = true;
          if (msg.kind === "drop") stick.drop = true;
          if (msg.kind === "rotate") stick.rotate = true;
          if (msg.kind === "pulse") stick.pulse = true;
          if (msg.kind === "vote" && msg.target) stick.vote = msg.target;
          loop.inputs.set(from, stick);
        }
        if (msg.t === "snap" && role === "client") {
          if (!Number.isInteger(msg.seq) || msg.seq <= loop.predictor.lastSnapSeq) return;
          const fallback = mapExtent(Math.max(2, msg.snap.players.length));
          const cols = msg.snap.cols || fallback.cols;
          const rows = msg.snap.rows || fallback.rows;
          if (
            !loop.map ||
            loop.map.seed !== msg.snap.seed ||
            loop.map.area !== msg.snap.area ||
            loop.map.cols !== cols ||
            loop.map.rows !== rows
          ) {
            loop.map = generateMap(msg.snap.seed, msg.snap.area, cols, rows);
            prepareMap(loop.map);
          }
          if (!loop.map) return;
          if (msg.snap.round !== loop.poseRound) {
            loop.poses.clear();
            loop.remotes.clear();
            loop.poseRound = msg.snap.round;
          }
          const applied = loop.predictor.apply(msg.seq, msg.ack, msg.snap, loop.selfId, loop.map);
          if (!applied) return;
          const now = performance.now();
          for (const player of msg.snap.players) {
            if (player.id === loop.selfId) continue;
            const prev = loop.remotes.get(player.id) ?? null;
            loop.remotes.set(player.id, pushRemoteSample(prev, remoteFromPlayer(player), msg.seq, now));
          }
          loop.snap = msg.snap;
          loop.snapAt = now;
          if (loop.phase !== msg.snap.phase) {
            loop.phase = msg.snap.phase;
            setPhase(msg.snap.phase);
          }
        }
      }),
    [p2p.onMessage, p2p.send, role, loop],
  );

  useEffect(() => {
    if (role !== "host" || phase !== "lobby") return;
    setSeats((prev) => {
      const live = new Set([p2p.selfId, ...p2p.peers.map((p) => p.id)]);
      let humans = prev.filter((s) => !s.bot && live.has(s.id) && !loop.kicked.has(s.id));
      if (!humans.some((s) => s.id === p2p.selfId)) {
        humans = [{ id: p2p.selfId, name, hunter: true }, ...humans];
      }
      for (const peer of p2p.peers) {
        if (loop.kicked.has(peer.id)) continue;
        if (loop.privateGame && !loop.admitted.has(peer.id)) continue;
        if (!humans.some((s) => s.id === peer.id) && humans.length < MAX_PLAYERS) {
          humans = [...humans, { id: peer.id, name: cleanName(peer.name || "Player"), hunter: false }];
        }
      }
      const next = applyStandIns([...humans, ...prev.filter((s) => s.bot)], loop.settings);
      const same =
        next.length === prev.length &&
        next.every((s, i) => s.id === prev[i]?.id && s.name === prev[i]?.name && s.hunter === prev[i]?.hunter && s.bot === prev[i]?.bot);
      if (same) return prev;
      loop.seats = next;
      return next;
    });
  }, [p2p.peers, p2p.selfId, phase, role, name, loop, privateGame]);

  useEffect(() => {
    if (role !== "host" || phase === "lobby") return;
    const sim = loop.sim;
    if (!sim) return;
    const live = new Set([p2p.selfId, ...p2p.peers.map((p) => p.id)]);
    for (const actor of sim.actors) {
      if (!actor.bot && actor.id !== p2p.selfId && !live.has(actor.id)) {
        const seen = p2p.peers.length > 0 || loop.peers.some((p) => p.id === actor.id);
        if (!seen && !live.has(actor.id)) {
          const wasLinked = loop.inputs.has(actor.id);
          if (wasLinked) actor.bot = true;
        }
      }
    }
  }, [p2p.peers, p2p.selfId, phase, role, loop]);

  useEffect(() => {
    if (role !== "host") return;
    let stop = false;
    const beat = () => {
      if (stop || loop.phase !== "lobby") return;
      const plan = planRoster(loop.seats, loop.settings, loop.settings.fill);
      void fetch("/api/lobby", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          op: "beat",
          code,
          hostId: p2p.selfId,
          hostName: loop.hostName,
          hunters: loop.settings.hunters,
          props: loop.settings.props,
          scoreLimit: loop.settings.scoreLimit,
          area: loop.settings.area,
          players: Math.max(1, loop.seats.length),
          maxPlayers: loop.settings.fill ? loop.settings.hunters + loop.settings.props : Math.max(2, plan.roster.length || MAX_PLAYERS),
          private: loop.privateGame,
          password: loop.privateGame ? cleanPassword(loop.password) : "",
        }),
      }).catch(() => {});
      const lobby: LobbyView = {
        code,
        hostId: p2p.selfId,
        settings: loop.settings,
        seats: loop.seats,
        roster: plan.roster,
        canStart: plan.ok,
        reason: plan.reason,
        private: loop.privateGame,
      };
      p2p.send({ t: "lobby", lobby });
    };
    beat();
    const id = window.setInterval(beat, 1500);
    const stopResume = onAppResume(() => beat());
    return () => {
      stop = true;
      stopResume();
      window.clearInterval(id);
      void fetch("/api/lobby", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ op: "close", code, hostId: p2p.selfId }),
        keepalive: true,
      }).catch(() => {});
    };
  }, [role, code, p2p.send, p2p.selfId, loop]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent || phase === "lobby") return;
    const apply = () => {
      const rect = parent.getBoundingClientRect();
      const dpr = visualDpr(window.devicePixelRatio || 1);
      loop.viewW = Math.max(1, rect.width);
      loop.viewH = Math.max(1, rect.height);
      loop.dpr = dpr;
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [phase, loop]);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let sendAcc = 0;
    let lastSent: InputCmd | null = null;
    let sentRound = -1;
    let hudAcc = 0;
    let mounted = true;
    let pacePhase = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = loop;
      const stick = readStick(s);
      const actionDown = s.keys.has("KeyE") || s.keys.has("Space");
      if (actionDown && !s.actionPrev) s.disguise = true;
      s.actionPrev = actionDown;
      const rotDown = s.keys.has("KeyR");
      if (rotDown && !s.rotPrev) s.rotate = true;
      s.rotPrev = rotDown;
      const pulseDown = s.keys.has("KeyF");
      if (pulseDown && !s.pulsePrev) s.pulse = true;
      s.pulsePrev = pulseDown;

      if (s.role === "host" && s.sim) {
        acc += dt;
        while (acc >= FIXED_DT) {
          const human = new Map<string, Stick>();
          const tickNow = performance.now();
          for (const actor of s.sim.actors) {
            if (actor.bot) continue;
            if (actor.id === s.selfId) {
              const local = readStick(s);
              const prompt = disguisePrompt(s.sim.map, actor.x, actor.y, actor.kind, actor.ow, actor.oh);
              if (s.disguise && prompt.mode === "drop") local.drop = true;
              else if (s.disguise && prompt.mode === "disguise") local.disguise = true;
              if (s.drop) local.drop = true;
              if (s.vote) local.vote = s.vote;
              human.set(actor.id, local);
            } else {
              const buf = ensureBuffer(s, actor.id);
              const drained = drainInputs(buf, tickNow);
              if (drained.length > 1) {
                const bodies = s.sim.actors.map(toBody);
                for (let i = 0; i < drained.length - 1; i += 1) {
                  applyLocomotion(actor, drained[i]!, FIXED_DT, s.sim.map, bodies);
                }
              }
              const analog = drained[drained.length - 1];
              const edge = s.inputs.get(actor.id) ?? ZERO_STICK;
              human.set(actor.id, {
                mx: analog?.mx ?? 0,
                my: analog?.my ?? 0,
                ax: analog?.ax ?? 0,
                ay: analog?.ay ?? 0,
                disguise: edge.disguise,
                drop: edge.drop,
                rotate: edge.rotate,
                pulse: edge.pulse,
                vote: edge.vote,
              });
            }
          }
          step(s.sim, human, FIXED_DT);
          clearEdges(s);
          for (const actor of s.sim.actors) {
            const prev = s.memory.get(actor.id);
            reactTo(s, prev, actor, (id) => {
              const hunter = s.sim?.actors.find((a) => a.id === id);
              const mem = s.memory.get(id);
              if (!hunter || !mem) return null;
              return { score: Math.floor(hunter.score), prev: mem.score };
            });
          }
          for (const actor of s.sim.actors) {
            s.memory.set(actor.id, {
              alive: actor.alive,
              kind: actor.kind,
              score: Math.floor(actor.score),
            });
          }
          if (s.sim.phase !== s.phase) {
            s.phase = s.sim.phase;
            if (mounted) setPhase(s.sim.phase);
          }
          acc -= FIXED_DT;
        }
        sendAcc += dt;
        if (sendAcc >= SNAP_INTERVAL_S) {
          sendAcc = Math.min(sendAcc - SNAP_INTERVAL_S, SNAP_INTERVAL_S);
          publishSnap(s);
        }
        if (s.sim.phase === "play" && s.sim.round !== s.seenRound) {
          s.seenRound = s.sim.round;
          const me = s.sim.actors.find((a) => a.id === s.selfId);
          s.banner = {
            title: `Round ${s.sim.round}`,
            sub: me?.role === "hunter" ? "You carry the light." : "Become the furniture.",
            until: performance.now() + 2800,
          };
          playRound();
        }
        if (s.sim.phase === "matchend" && !s.winPlayed) {
          s.winPlayed = true;
          playWin();
        }
        if (s.sim.phase === "play") {
          const ceil = Math.ceil(s.sim.timeLeft);
          if (ceil <= 5 && ceil > 0 && ceil !== s.lastBeep) {
            s.lastBeep = ceil;
            playTick();
          }
          if (ceil > 5) s.lastBeep = 99;
        }
      }

      if (s.role === "client" && s.snap && s.map) {
        if (s.predictor.motion) {
          acc += dt;
          if (s.predictor.round !== sentRound) {
            sentRound = s.predictor.round;
            lastSent = null;
          }
          let changed = lastSent === null;
          let produced = false;
          while (acc >= FIXED_DT) {
            const cmd = s.predictor.push(stick.mx, stick.my, stick.ax, stick.ay);
            produced = true;
            if (!lastSent || !sameInput(cmd, lastSent)) changed = true;
            acc -= FIXED_DT;
          }
          sendAcc += dt;
          // Send changed input at up to 30 Hz; idle input heartbeats at 20 Hz.
          // Each packet carries a redundant command tail to repair packet loss.
          if (s.phase !== "lobby" && produced && ((changed && sendAcc >= 1 / 30) || sendAcc >= INPUT_HEARTBEAT_S)) {
            const cmds = s.predictor.tail();
            const newest = cmds[cmds.length - 1];
            if (newest) {
              sendAcc = 0;
              lastSent = newest;
              if (s.hostId) s.sendState({ t: "in", seq: newest.seq, cmds }, s.hostId);
            }
          }
          s.predictor.decay(dt);
        }
        const lead = Math.max(0, Math.min(acc, FIXED_DT));
        const view = s.predictor.view();
        const motion = s.predictor.motion;
        for (const p of s.snap.players) {
          let pose = s.poses.get(p.id);
          if (!pose) {
            pose = { x: p.x, y: p.y, aim: p.aim, rot: p.rot };
            s.poses.set(p.id, pose);
          }
          if (p.id === s.selfId && view && motion) {
            pose.x = view.x + motion.vx * lead;
            pose.y = view.y + motion.vy * lead;
            pose.aim = wrapAngle(view.aim + motion.aimW * lead);
            const spin = 1 - Math.exp(-dt / 0.05);
            pose.rot = wrapAngle(pose.rot + wrapAngle(p.rot - pose.rot) * spin);
          } else if (p.id === s.selfId) {
            pose.x = p.x;
            pose.y = p.y;
            pose.aim = p.aim;
            pose.rot = p.rot;
          } else {
            const track = s.remotes.get(p.id);
            const sample = track ? sampleRemote(track, now) : remoteFromPlayer(p);
            pose.x = sample.x;
            pose.y = sample.y;
            pose.aim = sample.aim;
            pose.rot = sample.rot;
          }
        }
        if (s.phase !== "lobby" && (s.disguise || s.drop || s.rotate || s.pulse || s.vote)) {
          const me = s.snap.players.find((p) => p.id === s.selfId);
          const selfPose = s.poses.get(s.selfId);
          if (me && selfPose) {
            const prompt = disguisePrompt(s.map, selfPose.x, selfPose.y, me.kind, me.ow, me.oh);
            if (s.vote) s.send({ t: "act", kind: "vote", target: s.vote });
            else if (s.pulse && me.role === "hunter") s.send({ t: "act", kind: "pulse" });
            else if (s.rotate && me.kind) s.send({ t: "act", kind: "rotate" });
            else if (s.drop || (s.disguise && prompt.mode === "drop")) s.send({ t: "act", kind: "drop" });
            else if (s.disguise && prompt.mode === "disguise") s.send({ t: "act", kind: "disguise" });
            clearEdges(s);
          }
        }
        if (s.snap.phase === "play" && s.seenRound !== s.snap.round) {
          const me = s.snap.players.find((p) => p.id === s.selfId);
          s.seenRound = s.snap.round;
          s.banner = {
            title: `Round ${s.snap.round}`,
            sub: me?.role === "hunter" ? "You carry the light." : "Become the furniture.",
            until: performance.now() + 2800,
          };
          playRound();
        }
        if (s.snap.phase === "matchend" && !s.winPlayed) {
          s.winPlayed = true;
          playWin();
        }
        const prevPlayers = s.memory;
        for (const p of s.snap.players) {
          const prev = prevPlayers.get(p.id);
          const caughtBy = s.snap.players.find(
            (h) => h.role === "hunter" && Math.floor(h.score) > (prevPlayers.get(h.id)?.score ?? h.score),
          )?.id;
          reactTo(s, prev, { ...p, caughtBy: caughtBy ?? null }, (id) => {
            const hunter = s.snap?.players.find((a) => a.id === id);
            const mem = prevPlayers.get(id);
            if (!hunter || !mem) return null;
            return { score: hunter.score, prev: mem.score };
          });
        }
        for (const p of s.snap.players) {
          prevPlayers.set(p.id, { alive: p.alive, kind: p.kind, score: p.score });
        }
        if (s.phase === "play") {
          const ceil = Math.ceil(s.snap.timeLeft);
          if (ceil <= 5 && ceil > 0 && ceil !== s.lastBeep) {
            s.lastBeep = ceil;
            playTick();
          }
          if (ceil > 5) s.lastBeep = 99;
        }
        if (s.hostId && s.phase !== "lobby") {
          const present = s.peers.some((p) => p.id === s.hostId);
          if (present) s.sawHost = true;
          if (typeof document !== "undefined" && document.visibilityState !== "visible") {
            s.hostGoneFor = 0;
          } else if (s.sawHost && !present) s.hostGoneFor += dt;
          else s.hostGoneFor = 0;
          // A brief iPhone app switch can drop the host for a few seconds while ICE recovers.
          if (s.hostGoneFor > 6 && mounted) setHostLeft(true);
        }
      }

      updateFx(s.fx, dt);
      hearFootsteps(s, dt);
      handicapBlink(s, dt);
      const map = s.sim?.map ?? s.map;
      const canvas = canvasRef.current;
      if (noteFrameGap(dt * 1000) && canvas) {
        const dprNow = visualDpr(window.devicePixelRatio || 1);
        if (dprNow !== s.dpr) {
          s.dpr = dprNow;
          canvas.width = Math.max(1, Math.floor(s.viewW * dprNow));
          canvas.height = Math.max(1, Math.floor(s.viewH * dprNow));
        }
      }
      // A 15 ms wall-clock lock does not divide a 120 Hz vsync, so paints land
      // on uneven 8/16/24 ms gaps. Count vsyncs instead, and never skip a
      // callback that is already late.
      const gapMs = dt * 1000;
      let present = true;
      if (frameIntervalMs() > 0 && gapMs > 0 && gapMs < 12) {
        pacePhase ^= 1;
        present = pacePhase === 0;
      } else {
        pacePhase = 0;
      }
      if (map && canvas && s.phase !== "lobby" && present) {
        const ctx = canvas.getContext("2d");
        const actors = visualActors(s, s.role === "host" ? acc : 0);
        if (ctx && actors.length) {
          const self = actors.find((a) => a.self);
          const focus = self && self.alive ? self : (actors.find((a) => a.role === "hunter" && a.alive) ?? self);
          const near =
            self && self.alive && self.role === "prop"
              ? nearestObject(map, self.x, self.y)
              : null;
          const cam = renderFrame(ctx, {
            map,
            viewW: s.viewW,
            viewH: s.viewH,
            dpr: s.dpr,
            actors,
            focusId: focus?.id ?? s.selfId,
            selfId: s.selfId,
            selfRole: self?.role ?? "prop",
            selfAlive: self?.alive ?? false,
            highlight: near ? { x: near.x, y: near.y, w: near.w, h: near.h, rot: near.rot } : null,
            fx: s.fx,
            dt,
          });
          s.cam = cam;
        }
      }

      hudAcc += dt;
      const dropSelf = s.sim
        ? s.sim.actors.find((a) => a.id === s.selfId)
        : s.snap?.players.find((p) => p.id === s.selfId);
      // Tenths need a faster HUD tick than the usual 10 Hz readout, on host
      // play and on joining clients that only see snapshot still time.
      const hudEvery = dropStillLeft(dropSelf ?? null) > 0 ? 0.05 : 0.1;
      if (import.meta.env.DEV && s.sim) {
        const sim = s.sim;
        const dbg = window as unknown as {
          __still?: unknown;
          __endRound?: () => void;
          __endVote?: () => void;
        };
        dbg.__still = {
          objects: sim.map.objects.length,
          phase: sim.phase,
          time: Math.ceil(sim.timeLeft),
          actors: sim.actors.map(
            (a) =>
              `${a.role === "hunter" ? "H" : "P"}${a.alive ? "" : "x"} ${a.name} ${a.kind ?? "person"} ${Math.round(a.score)} @${Math.round(a.x)},${Math.round(a.y)}`,
          ),
        };
        dbg.__endRound = () => {
          if (sim.phase === "play") sim.timeLeft = 0.02;
        };
        dbg.__endVote = () => {
          if (sim.phase === "vote") sim.voteLeft = 0.02;
        };
      }
      if (hudAcc >= hudEvery && mounted) {
        hudAcc = 0;
        setHud(buildHud(s));
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      mounted = false;
      cancelAnimationFrame(raf);
    };
  }, [loop]);

  function publishLobby() {
    if (role !== "host" || loop.phase !== "lobby") return;
    const plan = planRoster(loop.seats, loop.settings, loop.settings.fill);
    const lobby: LobbyView = {
      code,
      hostId: p2p.selfId,
      settings: loop.settings,
      seats: loop.seats,
      roster: plan.roster,
      canStart: plan.ok,
      reason: plan.reason,
      private: loop.privateGame,
    };
    p2p.send({ t: "lobby", lobby });
  }

  function updateSettings(next: Settings) {
    const synced = applyStandIns(loop.seats, next);
    loop.settings = next;
    loop.seats = synced;
    setSettings(next);
    setSeats(synced);
    publishLobby();
  }

  function toggleHunter(id: string) {
    const prev = loop.seats;
    const seat = prev.find((s) => s.id === id);
    if (!seat) return;
    let next = prev;
    if (!seat.hunter && prev.filter((s) => s.hunter).length >= settings.hunters) {
      const first = prev.find((s) => s.hunter);
      if (first) next = next.map((s) => (s.id === first.id ? { ...s, hunter: false } : s));
    }
    next = next.map((s) => (s.id === id ? { ...s, hunter: !seat.hunter } : s));
    loop.seats = next;
    setSeats(next);
    publishLobby();
  }

  function toggleHandicap(id: string) {
    const next = loop.seats.map((s) => (s.id === id ? { ...s, handicap: !s.handicap } : s));
    loop.seats = next;
    setSeats(next);
    publishLobby();
  }

  function kickPlayer(id: string) {
    if (role !== "host") return;
    if (!canKick({ actorId: p2p.selfId, hostId: p2p.selfId, targetId: id, seats: loop.seats })) return;
    loop.kicked.add(id);
    loop.admitted.delete(id);
    loop.inputs.delete(id);
    loop.buffers.delete(id);
    const next = applyStandIns(applyKick(loop.seats, id), loop.settings);
    loop.seats = next;
    setSeats(next);
    p2p.send({ t: "kicked", reason: JOIN_ERRORS.kicked }, id);
    publishLobby();
    setKickMode(false);
  }

  function startMatch() {
    const plan = planRoster(loop.seats, loop.settings, loop.settings.fill);
    if (!plan.ok) return;
    const seed = (Math.random() * 0xffffffff) >>> 0;
    const sim = createMatch(plan.roster, seed, loop.settings);
    loop.sim = sim;
    loop.map = sim.map;
    prepareMap(sim.map);
    loop.memory.clear();
    loop.seenRound = 0;
    loop.winPlayed = false;
    loop.phase = "play";
    setPhase("play");
    const snap = toSnap(sim);
    loop.snapSeq += 1;
    const ack: Record<string, number> = {};
    for (const actor of sim.actors) {
      if (actor.bot || actor.id === loop.selfId) continue;
      ack[actor.id] = loop.buffers.get(actor.id)?.lastApplied ?? 0;
    }
    const opening: NetMsg = { t: "snap", seq: loop.snapSeq, ack, snap };
    p2p.send(opening);
    p2p.broadcast(opening);
    void fetch("/api/lobby", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ op: "close", code, hostId: p2p.selfId }),
    }).catch(() => {});
  }

  function backToLobby() {
    loop.sim = null;
    loop.snap = null;
    loop.phase = "lobby";
    loop.seenRound = 0;
    loop.winPlayed = false;
    loop.memory.clear();
    for (const buf of loop.buffers.values()) clearPending(buf);
    setPhase("lobby");
    p2p.send({ t: "reset" });
  }

  function doAction() {
    unlockAudio();
    const s = loop;
    const map = s.sim?.map ?? s.map;
    const self = currentSelf(s);
    if (!map || !self) return;
    const prompt = disguisePrompt(map, self.x, self.y, self.kind, self.ow, self.oh);
    if (prompt.mode === "none") return;
    if (prompt.mode === "drop" && dropStillLeft(hud?.self ?? null) > 0) return;
    if (role === "host") {
      if (prompt.mode === "drop") s.drop = true;
      else s.disguise = true;
    } else {
      p2p.send({ t: "act", kind: prompt.mode === "drop" ? "drop" : "disguise" });
    }
  }

  function doRotate() {
    unlockAudio();
    const self = currentSelf(loop);
    if (!self?.kind) return;
    if (role === "host") loop.rotate = true;
    else p2p.send({ t: "act", kind: "rotate" });
  }

  function doPulse() {
    unlockAudio();
    const self = currentSelf(loop);
    if (!self || self.role !== "hunter") return;
    if ((hud?.self?.pulse ?? 0) > 0) return;
    if (role === "host") loop.pulse = true;
    else p2p.send({ t: "act", kind: "pulse" });
  }

  function castVote(id: string) {
    if (role === "host") loop.vote = id;
    else p2p.send({ t: "act", kind: "vote", target: id });
  }

  const plan = planRoster(seats, settings, settings.fill);
  const lobby: LobbyView | null =
    role === "host"
      ? {
          code,
          hostId: p2p.selfId,
          settings,
          seats,
          roster: plan.roster,
          canStart: plan.ok,
          reason: plan.reason,
          private: privateGame,
        }
      : clientLobby;

  const linked = p2p.peers.filter((p) => p.connectionState === "connected").length;
  const trouble = p2p.peers.some((p) => p.connectionState === "failed");
  const furniture = areaSpan((loop.sim?.map ?? loop.map)?.objects ?? []);
  const playing = phase !== "lobby";
  const selfHud = hud?.self ?? null;
  const showMove = playing && selfHud?.alive && phase === "play";
  const showLook = showMove && selfHud?.role === "hunter";
  const showAction = showMove && selfHud?.role === "prop";
  const showMoveTouch = showMove && touch;
  const showLookTouch = showLook && touch;
  const showActionTouch = showAction && touch;
  const dropWait = hud?.action.mode === "drop" ? dropStillLeft(selfHud) : 0;

  return (
    <div className="game-root relative h-dvh w-full overflow-hidden bg-bg text-fg" style={{ touchAction: "none" }}>
      {playing && (
        <div className="absolute inset-0">
          <canvas
            ref={canvasRef}
            className="h-full w-full"
            onPointerMove={(e) => {
              if (e.pointerType !== "mouse" || !loop.cam) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const sx = e.clientX - rect.left;
              const sy = e.clientY - rect.top;
              const worldX = (sx - loop.cam.viewW / 2) / loop.cam.scale + loop.cam.camX;
              const worldY = (sy - loop.cam.viewH / 2) / loop.cam.scale + loop.cam.camY;
              const self = currentSelf(loop);
              if (!self) return;
              loop.mouseAim = Math.atan2(worldY - self.y, worldX - self.x);
              loop.mouseOn = true;
            }}
            onPointerLeave={() => {
              loop.mouseOn = false;
            }}
            onPointerDown={(e) => {
              if (touch || e.button !== 0) return;
              const self = currentSelf(loop);
              if (!self?.alive) return;
              if (self.role === "hunter") doPulse();
              else doAction();
            }}
            onContextMenu={(e) => {
              if (touch) return;
              e.preventDefault();
              doRotate();
            }}
          />
        </div>
      )}

      {playing && phase === "play" && (
        <div
          ref={(el) => {
            lightRef.current = el;
            loop.lightEl = el;
          }}
          className="pointer-events-none absolute top-[calc(3.5rem+env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] z-30 size-3.5 rounded-full bg-[#ff2a2a]"
          style={{ opacity: 0 }}
          aria-hidden
        />
      )}

      {playing && hud && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))]">
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                className="flex size-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-fg"
                onClick={() => setConfirmLeave(true)}
                aria-label="Leave match"
              >
                <ArrowLeft className="size-5" />
              </button>
              <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-full border border-line bg-surface px-3 py-1.5">
                <div className={`shrink-0 font-display text-xl leading-none tabular-nums ${hud.timeLeft <= 10 && hud.phase === "play" ? "text-clay" : "text-fg"}`}>
                  {hud.phase === "vote" ? formatClock(hud.voteLeft) : formatClock(hud.timeLeft)}
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-widest uppercase ${selfHud?.role === "hunter" ? "bg-amber text-amber-ink" : "bg-teal text-teal-ink"}`}>
                  {selfHud?.alive === false ? "Caught" : selfHud?.role === "hunter" ? "Hunter" : "Prop"}
                </span>
                <div className="flex min-w-0 flex-1 gap-3 overflow-x-auto">
                  {hud.players
                    .slice()
                    .sort((a, b) => b.score - a.score)
                    .map((p) => (
                      <span key={p.id} className={`shrink-0 text-xs tabular-nums ${p.id === p2p.selfId ? "text-fg" : "text-muted"}`}>
                        {p.name} {p.score}
                        {p.id === p2p.selfId && selfHud?.role === "prop" && selfHud.kind
                          ? ` ×${formatRate(disguiseMultiplier(selfHud.ow * selfHud.oh, furniture.min))}`
                          : ""}
                        {p.role === "hunter" ? "" : p.alive ? "" : " out"}
                      </span>
                    ))}
                </div>
              </div>
              <button
                type="button"
                className="flex size-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-fg"
                onClick={() => {
                  const next = !isMuted();
                  setMuted(next);
                  setMutedUi(next);
                }}
                aria-label={muted ? "Unmute" : "Mute"}
              >
                {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
              </button>
            </div>
          </div>
          {hud.banner && (
            <div className="pointer-events-none absolute inset-x-0 top-[calc(4rem+env(safe-area-inset-top))] z-10 px-6 text-center">
              <div className="font-display text-4xl text-fg">{hud.banner.title}</div>
              <div className="mt-1 text-sm text-muted">{hud.banner.sub}</div>
            </div>
          )}
          {selfHud && !selfHud.alive && phase === "play" && (
            <div className="pointer-events-none absolute inset-x-0 top-[calc(4rem+env(safe-area-inset-top))] z-10 text-center">
              <span className="inline-block rounded-full border border-line bg-surface px-4 py-2 text-sm text-muted">
                Caught. You can still vote when the round ends.
              </span>
            </div>
          )}
        </>
      )}

      {showMoveTouch && (
        <div className="absolute bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] z-10">
          <Joystick
            label="Move"
            tone="amber"
            onChange={(x, y) => {
              loop.move.x = x;
              loop.move.y = y;
            }}
          />
        </div>
      )}
      {showLookTouch && (
        <>
          <TouchButton
            disabled={(selfHud?.pulse ?? 0) > 0}
            onPress={doPulse}
            className="absolute right-[max(1rem,env(safe-area-inset-right))] bottom-[calc(13rem+env(safe-area-inset-bottom))] z-10 flex h-14 min-w-28 items-center justify-center rounded-full bg-amber px-4 text-sm font-semibold text-amber-ink disabled:opacity-40"
          >
            {catchStillLabel(selfHud?.pulse ?? 0)}
          </TouchButton>
          <div className="absolute right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-10">
            <Joystick
              label="Look"
              tone="amber"
              onChange={(x, y) => {
                loop.look.x = x;
                loop.look.y = y;
                if (Math.hypot(x, y) > 0.2) loop.mouseOn = false;
              }}
            />
          </div>
        </>
      )}
      {showActionTouch && hud && (
        <div className="absolute right-[max(1rem,env(safe-area-inset-right))] bottom-[max(2rem,env(safe-area-inset-bottom))] z-10 flex flex-col items-end gap-3">
          {selfHud?.kind && (
            <TouchButton
              onPress={doRotate}
              ariaLabel="Rotate disguise"
              className="flex h-14 items-center gap-2 rounded-full border border-teal bg-surface px-4 text-sm font-semibold text-teal"
            >
              <RotateCw className="size-5" />
              Rotate
            </TouchButton>
          )}
          <TouchButton
            disabled={hud.action.mode === "none" || dropWait > 0}
            onPress={doAction}
            className="flex h-16 w-36 items-center justify-center overflow-hidden rounded-full bg-teal px-3 text-center text-sm leading-tight font-semibold text-teal-ink tabular-nums disabled:opacity-40"
          >
            {dropWait > 0 ? dropStillLabel(dropWait) : hud.action.label}
          </TouchButton>
        </div>
      )}

      {showLook && !touch && (
        <button
          type="button"
          onClick={doPulse}
          disabled={(selfHud?.pulse ?? 0) > 0}
          aria-label={catchStillLabel(selfHud?.pulse ?? 0)}
          className="absolute right-[max(1rem,env(safe-area-inset-right))] bottom-[max(5rem,calc(1.25rem+env(safe-area-inset-bottom)))] z-10 flex h-14 min-w-28 items-center justify-center rounded-full bg-amber px-4 text-sm font-semibold text-amber-ink tabular-nums disabled:opacity-40"
        >
          {catchStillLabel(selfHud?.pulse ?? 0)}
        </button>
      )}

      {showAction && !touch && hud?.action.mode === "drop" && (
        <button
          type="button"
          onClick={doAction}
          disabled={dropWait > 0}
          aria-label={dropDisguiseControlLabel(dropWait)}
          className="absolute right-[max(1rem,env(safe-area-inset-right))] bottom-[max(5rem,calc(1.25rem+env(safe-area-inset-bottom)))] z-10 flex h-16 w-36 items-center justify-center overflow-hidden rounded-full bg-teal px-3 text-center text-sm leading-tight font-semibold text-teal-ink tabular-nums disabled:opacity-40"
        >
          {dropDisguiseControlLabel(dropWait)}
        </button>
      )}

      {playing && phase === "play" && !touch && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 px-[max(0.75rem,env(safe-area-inset-left))] text-center text-xs text-muted">
          {selfHud?.role === "hunter"
            ? "WASD or arrows to move · mouse aims the light · left click catches still"
            : "WASD or arrows to move · left click disguises · right click rotates, even while walking"}
        </div>
      )}

      {phase === "vote" && hud && (
        <div className="absolute inset-x-0 bottom-0 z-20 max-h-[70%] overflow-y-auto rounded-t-3xl border border-line bg-surface px-[max(1rem,env(safe-area-inset-left))] pt-5 pr-[max(1rem,env(safe-area-inset-right))] pb-[max(2rem,env(safe-area-inset-bottom))]">
          <div className="text-xs tracking-widest text-muted uppercase">
            {hud.endReason === "cleared" ? "Every prop was caught" : "The clock ran out"}
          </div>
          <h2 className="font-display text-3xl">Who hunts next?</h2>
          <p className="mt-1 mb-4 text-sm text-muted">
            Everyone votes. Whoever held the light last round can’t be picked.
          </p>
          <div className="grid gap-2">
            {hud.players.map((p) => {
              const votes = Object.values(hud.votes).filter((id) => id === p.id).length;
              const mine = hud.votes[p2p.selfId] === p.id;
              const locked = p.role === "hunter";
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={locked}
                  onClick={() => castVote(p.id)}
                  className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-left ${locked ? "border-line opacity-40" : mine ? "border-amber bg-surface-2" : "border-line"}`}
                >
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {p.name} <span className="tabular-nums text-muted">· {p.score}</span>
                  </span>
                  <span className="text-sm text-muted tabular-nums">{locked ? "Last hunter" : `${votes} vote${votes === 1 ? "" : "s"}`}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {phase === "matchend" && hud && (
        <div className="absolute inset-0 z-20 flex items-end bg-bg/80">
          <div className="w-full rounded-t-3xl border border-line bg-surface px-[max(1.25rem,env(safe-area-inset-left))] pt-6 pr-[max(1.25rem,env(safe-area-inset-right))] pb-[max(2rem,env(safe-area-inset-bottom))]">
            <div className="text-xs tracking-widest text-amber uppercase">Match over</div>
            <h2 className="font-display text-3xl leading-tight">The match winner is</h2>
            <p className="font-display mt-1 text-5xl text-amber">{winnerName(hud)}</p>
            <p className="mt-1 mb-4 text-sm text-muted">First to {hud.limit}</p>
            <ol className="mb-5 grid gap-2">
              {hud.players
                .slice()
                .sort((a, b) => b.score - a.score)
                .map((p, i) => (
                  <li key={p.id} className="flex items-center justify-between rounded-xl border border-line px-3 py-2">
                    <span>
                      {i + 1}. {p.name}
                    </span>
                    <span className="tabular-nums">{p.score}</span>
                  </li>
                ))}
            </ol>
            {role === "host" ? (
              <button type="button" onClick={backToLobby} className="h-14 w-full rounded-full bg-amber font-semibold text-amber-ink">
                New match
              </button>
            ) : (
              <p className="text-sm text-muted">Waiting for the host to open a new match.</p>
            )}
          </div>
        </div>
      )}

      {phase === "lobby" && (
        <div className="floor-grid absolute inset-0 overflow-y-auto">
          <div className="mx-auto flex min-h-full w-full max-w-md flex-col gap-5 px-[max(1.25rem,env(safe-area-inset-left))] pt-[max(1.5rem,env(safe-area-inset-top))] pr-[max(1.25rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between">
              <button type="button" onClick={() => onLeave()} className="text-sm text-muted">
                Leave
              </button>
              <div className="text-xs tracking-widest text-amber uppercase">{role === "host" ? "Broadcasting" : "Joining"}</div>
            </div>
            <div>
              <h1 className="font-display text-5xl leading-none">{role === "host" ? "On the air" : "In the lobby"}</h1>
              <p className="mt-2 text-sm text-muted">
                {role === "host"
                  ? "This lobby is open. Friends open Still Life HD and tap Join."
                  : "Stay on this screen until the host starts the round."}
              </p>
            </div>
            <div className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm">
              {p2p.joined
                ? linked === 0
                  ? "Just you so far"
                  : `${linked} player${linked === 1 ? "" : "s"} linked`
                : "Finding the air…"}
              {trouble ? " · one player couldn’t link. Check the connection and try again." : ""}
            </div>
            {role === "client" && lobby && (
              <div className="grid gap-2 rounded-3xl border border-line bg-surface p-4 text-sm">
                <div className="text-xs tracking-widest text-muted uppercase">Match settings</div>
                <div className="flex items-center justify-between">
                  <span className="text-muted">Hunters</span>
                  <span className="tabular-nums">{lobby.settings.hunters}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted">Props</span>
                  <span className="tabular-nums">{lobby.settings.props}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted">Map</span>
                  <span>{AREAS.find((a) => a.id === lobby.settings.area)?.label ?? lobby.settings.area}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted">Score to win</span>
                  <span className="tabular-nums">{lobby.settings.scoreLimit}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted">Stand-ins</span>
                  <span>{lobby.settings.fill ? "Filling empty seats" : "Off"}</span>
                </div>
              </div>
            )}
            {role === "host" && (
              <div className="grid gap-4 rounded-3xl border border-line bg-surface p-4">
                <label className="grid gap-2 text-sm">
                  <span className="font-medium">Your name</span>
                  <input
                    value={displayName}
                    maxLength={16}
                    onChange={(e) => {
                      const next = e.target.value;
                      setDisplayName(next);
                      const cleaned = cleanName(next);
                      window.localStorage.setItem("still-life-name", cleaned);
                      setSeats((prev) => {
                        const next = prev.map((s) => (s.id === p2p.selfId ? { ...s, name: cleaned } : s));
                        loop.seats = next;
                        return next;
                      });
                    }}
                    className="h-12 rounded-xl border border-line bg-surface-2 px-4"
                  />
                </label>
                <Stepper
                  label="Hunters"
                  hint="Flashlights"
                  value={settings.hunters}
                  min={1}
                  max={Math.min(3, MAX_PLAYERS - 1)}
                  onChange={(n) => updateSettings(applyHunterCount(settings, n))}
                />
                <Stepper
                  label="Props"
                  hint="Hiders"
                  value={settings.props}
                  min={1}
                  max={MAX_PLAYERS - settings.hunters}
                  onChange={(n) => updateSettings(applyPropCount(settings, n))}
                />
                <AreaPicker value={settings.area} onChange={(area) => updateSettings({ ...settings, area })} />
                <label className="grid gap-2 text-sm">
                  <span className="font-medium">Score to win</span>
                  <select
                    className="h-12 rounded-xl border border-line bg-surface-2 px-3"
                    value={settings.scoreLimit}
                    onChange={(e) => updateSettings({ ...settings, scoreLimit: Number(e.target.value) })}
                  >
                    {SCORE_OPTIONS.map((n) => (
                      <option key={n} value={n}>
                        {n} points
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => updateSettings({ ...settings, fill: !settings.fill })}
                  className="h-12 rounded-full border border-line font-medium"
                >
                  {settings.fill ? "Remove stand-ins" : "Fill with stand-ins"}
                </button>
                <button
                  type="button"
                  aria-pressed={privateGame}
                  onClick={() => {
                    const next = !privateGame;
                    setPrivateGame(next);
                    loop.privateGame = next;
                    if (!next) {
                      setHostPassword("");
                      loop.password = "";
                    }
                    publishLobby();
                  }}
                  className={`h-12 rounded-full font-medium ${privateGame ? "bg-amber text-amber-ink" : "border border-line"}`}
                >
                  {privateGame ? "Private game on" : "Make game private"}
                </button>
                {privateGame && (
                  <label className="grid gap-2 text-sm">
                    <span className="font-medium">Game password</span>
                    <input
                      type="text"
                      value={hostPassword}
                      maxLength={32}
                      autoComplete="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      onChange={(e) => {
                        const next = e.target.value;
                        setHostPassword(next);
                        loop.password = next;
                      }}
                      className="h-12 rounded-xl border border-line bg-surface-2 px-4"
                    />
                    <span className="text-muted">Joiners need this password. WASD, space, and arrows type here as usual.</span>
                  </label>
                )}
              </div>
            )}
            {role === "client" && lobby?.private && (
              <p className="text-sm text-muted">This lobby is private.</p>
            )}
            <div className="flex items-start gap-2">
              {role === "host" && (
                <button
                  type="button"
                  aria-pressed={kickMode}
                  onClick={() => setKickMode((on) => !on)}
                  className={`mt-6 h-11 shrink-0 rounded-full px-3 text-xs font-semibold tracking-wide uppercase ${kickMode ? "bg-clay text-white" : "border border-line text-fg"}`}
                >
                  Kick
                </button>
              )}
              <div className="min-w-0 flex-1">
              <div className="mb-2 text-xs tracking-widest text-muted uppercase">This round</div>
              <ul className="grid gap-2">
                {(lobby?.roster ?? []).map((r) => {
                  const kickable = role === "host" && kickMode && canKick({ actorId: p2p.selfId, hostId: p2p.selfId, targetId: r.id, seats });
                  return (
                  <li key={r.id} className={`flex items-center gap-2 rounded-2xl border bg-surface px-3 py-2 ${kickable ? "border-clay" : "border-line"}`}>
                    <div className="min-w-0 flex-1">
                      {role === "host" ? (
                        <button
                          type="button"
                          onClick={() => (kickable ? kickPlayer(r.id) : toggleHunter(r.id))}
                          className="w-full text-left"
                        >
                          <span className={`block truncate ${r.bot ? "text-muted" : ""}`}>
                            {r.name}
                            {r.bot ? " · stand-in" : ""}
                          </span>
                          <span className={`text-xs tracking-widest uppercase ${r.role === "hunter" ? "text-amber" : "text-teal"}`}>{r.role}</span>
                        </button>
                      ) : (
                        <div>
                          <span className={`block truncate ${r.bot ? "text-muted" : ""}`}>
                            {r.name}
                            {r.bot ? " · stand-in" : ""}
                          </span>
                          <span className={`text-xs tracking-widest uppercase ${r.role === "hunter" ? "text-amber" : "text-teal"}`}>{r.role}</span>
                        </div>
                      )}
                    </div>
                    {role === "host" ? (
                      kickable ? (
                        <button
                          type="button"
                          onClick={() => kickPlayer(r.id)}
                          className="h-11 shrink-0 rounded-full bg-clay px-3 text-xs font-semibold tracking-wide text-white uppercase"
                        >
                          Kick
                        </button>
                      ) : (
                      <button
                        type="button"
                        aria-pressed={r.handicap}
                        onClick={() => toggleHandicap(r.id)}
                        className={`h-11 shrink-0 rounded-full px-3 text-xs font-semibold tracking-wide uppercase ${r.handicap ? "bg-clay text-white" : "border border-line text-muted"}`}
                      >
                        {r.handicap ? "Handicap on" : "Handicap off"}
                      </button>
                      )
                    ) : (
                      <span className={`shrink-0 text-xs tracking-widest uppercase ${r.handicap ? "text-clay" : "text-muted"}`}>
                        {r.handicap ? "Handicap" : "No handicap"}
                      </span>
                    )}
                  </li>
                  );
                })}
                {role === "client" && !lobby && <li className="text-sm text-muted">Waiting for the host…</li>}
              </ul>
              {role === "host" && <p className="mt-2 text-sm text-muted">{kickMode ? "Tap a joined player to remove them from the game." : "Tap a name, including a stand-in, to hand them the light. Handicap gives that player a red light on their own screen, only while they are the hunter. It blinks slowly until a prop is close, then faster."}</p>}
              </div>
            </div>
            {role === "host" && (
              <button
                type="button"
                disabled={!plan.ok}
                onClick={startMatch}
                className="h-14 rounded-full bg-amber text-base font-semibold text-amber-ink disabled:opacity-40"
              >
                Start round
              </button>
            )}
            {role === "host" && plan.reason && <p className="text-sm text-clay">{plan.reason}</p>}
          </div>
        </div>
      )}

      {confirmLeave && (
        <div className="absolute inset-0 z-30 flex items-end bg-bg/70 px-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(2rem,env(safe-area-inset-bottom))]">
          <div className="w-full rounded-3xl border border-line bg-surface p-5">
            <h2 className="font-display text-3xl">Leave this match?</h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setConfirmLeave(false)} className="h-12 rounded-full border border-line">
                Stay
              </button>
              <button type="button" onClick={() => onLeave()} className="h-12 rounded-full bg-amber font-semibold text-amber-ink">
                Leave
              </button>
            </div>
          </div>
        </div>
      )}

      {hostLeft && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-bg/80 px-[max(1.5rem,env(safe-area-inset-left))] pt-[env(safe-area-inset-top)] pr-[max(1.5rem,env(safe-area-inset-right))] pb-[env(safe-area-inset-bottom)] text-center">
          <div>
            <h2 className="font-display text-4xl">The host left</h2>
            <button type="button" onClick={() => onLeave()} className="mt-4 h-12 rounded-full bg-amber px-6 font-semibold text-amber-ink">
              Back home
            </button>
          </div>
        </div>
      )}

      {(removed || p2p.rejected) && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-bg/80 px-[max(1.5rem,env(safe-area-inset-left))] pt-[env(safe-area-inset-top)] pr-[max(1.5rem,env(safe-area-inset-right))] pb-[env(safe-area-inset-bottom)] text-center">
          <div>
            <h2 className="font-display text-4xl">{removed === JOIN_ERRORS.kicked ? "Removed" : "Can’t join"}</h2>
            <p className="mt-3 text-sm text-muted">{removed ?? p2p.rejected}</p>
            <button
              type="button"
              onClick={() => onLeave(removed ?? p2p.rejected ?? undefined)}
              className="mt-4 h-12 rounded-full bg-amber px-6 font-semibold text-amber-ink"
            >
              Back home
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Same readout as the phone button. Desktop hides that button, so it needs its own. */
function catchStillLabel(pulse: number): string {
  return pulse > 0 ? `${Math.ceil(pulse)}s` : "Catch still";
}

function TouchButton({
  disabled,
  onPress,
  className,
  ariaLabel,
  children,
}: {
  disabled?: boolean;
  onPress: () => void;
  className: string;
  ariaLabel?: string;
  children: ReactNode;
}) {
  const pointer = useRef<number | null>(null);
  function clear(e: ReactPointerEvent<HTMLButtonElement>) {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }
  function end(e: ReactPointerEvent<HTMLButtonElement>) {
    if (pointer.current !== e.pointerId) return;
    clear(e);
    if (disabled) return;
    const box = e.currentTarget.getBoundingClientRect();
    const inside =
      e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
    if (!inside) return;
    onPress();
  }
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={ariaLabel}
      className={className}
      onPointerDown={(e) => {
        if (disabled || pointer.current != null) return;
        pointer.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerUp={end}
      onPointerCancel={clear}
      onLostPointerCapture={(e) => {
        if (pointer.current === e.pointerId) pointer.current = null;
      }}
    >
      {children}
    </button>
  );
}

function visualActors(s: LoopState, lead: number): RenderActor[] {
  const t = Math.max(0, Math.min(lead, 1 / 30));
  if (s.role === "host" && s.sim) {
    return s.sim.actors.map((a) => ({
      id: a.id,
      name: a.name,
      x: a.x + a.vx * t,
      y: a.y + a.vy * t,
      aim: wrapAngle(a.aim + a.aimW * t),
      role: a.role,
      alive: a.alive,
      kind: a.kind,
      ow: a.ow,
      oh: a.oh,
      rot: a.rot,
      self: a.id === s.selfId,
      pulse: a.pulse,
    }));
  }
  if (!s.snap) return [];
  return s.snap.players.map((p) => {
    const pose = s.poses.get(p.id);
    return {
      id: p.id,
      name: p.name,
      x: pose?.x ?? p.x,
      y: pose?.y ?? p.y,
      aim: pose?.aim ?? p.aim,
      role: p.role,
      alive: p.alive,
      kind: p.kind,
      ow: p.ow,
      oh: p.oh,
      rot: pose?.rot ?? p.rot,
      self: p.id === s.selfId,
      pulse: p.pulse,
    };
  });
}

function currentSelf(s: LoopState): { x: number; y: number; kind: SnapPlayer["kind"]; ow: number; oh: number; role: Role; alive: boolean } | null {
  if (s.sim) {
    const a = s.sim.actors.find((p) => p.id === s.selfId);
    return a ?? null;
  }
  const p = s.snap?.players.find((player) => player.id === s.selfId);
  if (!p) return null;
  const pose = s.poses.get(p.id);
  return { ...p, x: pose?.x ?? p.x, y: pose?.y ?? p.y };
}

function buildHud(s: LoopState): Hud | null {
  const snap = s.sim ? toSnap(s.sim) : s.snap;
  const map = s.sim?.map ?? s.map;
  if (!snap || !map || s.phase === "lobby") return null;
  const self = currentSelf(s);
  const snapSelf = snap.players.find((p) => p.id === s.selfId) ?? null;
  const zone = self ? ZONE_LABEL[zoneAt(map, self.x, self.y)] : "";
  const action = self ? disguisePrompt(map, self.x, self.y, self.kind, self.ow, self.oh) : { mode: "none" as const, label: "Stand by an object" };
  const banner = s.banner && performance.now() < s.banner.until ? { title: s.banner.title, sub: s.banner.sub } : null;
  return {
    phase: snap.phase,
    timeLeft: snap.timeLeft,
    voteLeft: snap.voteLeft,
    round: snap.round,
    limit: snap.limit,
    players: snap.players.map((p) => ({ ...p, ...(s.role === "client" ? {} : {}) })),
    votes: snap.votes,
    self: snapSelf,
    zone,
    propsLeft: snap.players.filter((p) => p.role === "prop" && p.alive).length,
    action,
    banner,
    endReason: snap.endReason,
  };
}

function winnerName(hud: Hud): string {
  const top = hud.players.slice().sort((a, b) => b.score - a.score)[0];
  return top ? top.name : "Draw";
}
