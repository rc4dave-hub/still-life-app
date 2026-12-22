import { useEffect, useState } from "react";
import { Flashlight, Radio, Users } from "lucide-react";
import { bindAudioResume, unlockAudio } from "@/game/audio";
import { cleanName, makeCode, type LobbyListing, type Settings } from "@/game/types";
import { canRelayToOrigin, shouldOpenListedRoom } from "@/game/platform";
import { requestJoin } from "@/game/lobby-client";
import { Session } from "./session";

type Screen =
  | { id: "home" }
  | { id: "join" }
  | {
      id: "session";
      role: "host" | "client";
      code: string;
      settings: Settings;
      relay?: string;
      password?: string;
      ticket?: string;
    }
  | { id: "gate"; code: string; name: string; relay?: string; privateGame: boolean; error?: string };

const DEFAULT_SETTINGS: Settings = { hunters: 1, props: 4, scoreLimit: 1200, fill: false, area: "warehouse" };

export function StillLife() {
  const [screen, setScreen] = useState<Screen>({ id: "home" });
  const [name, setName] = useState("Player");
  const [rules, setRules] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("still-life-name");
    if (saved) setName(cleanName(saved));
    const q = new URLSearchParams(window.location.search);
    const join = q.get("join");
    if (!join || !/^[a-z0-9]{4}$/.test(join)) return;
    const named = q.get("name");
    const cleanedName = named ? cleanName(named) : cleanName(saved || "Player");
    if (named) {
      setName(cleanedName);
      window.localStorage.setItem("still-life-name", cleanedName);
    }
    window.history.replaceState(null, "", window.location.pathname);
    void requestJoin({ code: join }).then((result) => {
      if (result.ok) {
        setScreen({
          id: "session",
          role: "client",
          code: join,
          settings: DEFAULT_SETTINGS,
          ticket: result.ticket,
        });
        return;
      }
      if (result.private) {
        setScreen({ id: "gate", code: join, name: cleanedName, privateGame: true, error: result.error });
        return;
      }
      setScreen({ id: "session", role: "client", code: join, settings: DEFAULT_SETTINGS });
    });
  }, []);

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

  function remember(next: string) {
    const cleaned = cleanName(next);
    setName(next);
    window.localStorage.setItem("still-life-name", cleaned);
    return cleaned;
  }

  if (screen.id === "session") {
    return (
      <Session
        key={`${screen.role}-${screen.code}-${cleanName(name)}`}
        role={screen.role}
        code={screen.code}
        name={cleanName(name)}
        initialSettings={screen.settings}
        signalRelay={screen.relay}
        password={screen.password}
        ticket={screen.ticket}
        onLeave={(reason) => {
          if (reason) setNotice(reason);
          setScreen({ id: "home" });
        }}
      />
    );
  }

  return (
    <main className="floor-grid relative min-h-dvh overflow-y-auto text-fg">
      <div className="torch pointer-events-none absolute inset-x-0 top-0 h-80" />
      <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col px-[max(1.25rem,env(safe-area-inset-left))] pt-[max(2rem,env(safe-area-inset-top))] pr-[max(1.25rem,env(safe-area-inset-right))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        {screen.id === "home" && (
          <div className="flex flex-1 flex-col">
            <p className="text-xs font-medium tracking-widest text-amber uppercase">Online match · up to 10</p>
            <h1 className="font-display mt-4 text-7xl leading-none">
              Still
              <br />
              Life
            </h1>
            <p className="mt-4 max-w-xs text-base leading-relaxed text-muted">
              A prop hunt for phones and computers. Tap Host to open a lobby, then friends can join online.
            </p>
            {notice && <p className="mt-3 text-sm text-clay">{notice}</p>}
            <div className="mt-auto grid gap-3 pt-10">
              <button
                type="button"
                onClick={() => {
                  remember(name);
                  setScreen({ id: "session", role: "host", code: makeCode(), settings: DEFAULT_SETTINGS });
                }}
                className="flex h-16 items-center justify-between rounded-2xl bg-amber px-5 text-lg font-semibold text-amber-ink"
              >
                Host
                <Radio className="size-5" />
              </button>
              <button
                type="button"
                onClick={() => setScreen({ id: "join" })}
                className="flex h-16 items-center justify-between rounded-2xl border border-line bg-surface px-5 text-lg font-semibold"
              >
                Join
                <Users className="size-5" />
              </button>
              <button type="button" onClick={() => setRules(true)} className="h-12 text-sm text-muted">
                How a round works
              </button>
            </div>
          </div>
        )}

        {screen.id === "gate" && (
          <PasswordGate
            code={screen.code}
            name={screen.name}
            error={screen.error}
            onBack={() => setScreen({ id: "join" })}
            onJoin={async (password) => {
              const result = await requestJoin({ code: screen.code, password, relay: screen.relay });
              if (!result.ok) return result.error;
              setScreen({
                id: "session",
                role: "client",
                code: screen.code,
                settings: DEFAULT_SETTINGS,
                relay: screen.relay,
                password,
                ticket: result.ticket,
              });
              return null;
            }}
          />
        )}

        {screen.id === "join" && (
          <JoinScreen
            name={name}
            onName={remember}
            onBack={() => setScreen({ id: "home" })}
            onJoin={async (game, password) => {
              const cleaned = remember(name);
              const roomOrigin = game.origin;
              if (roomOrigin && shouldOpenListedRoom(roomOrigin)) {
                const url = new URL("/", roomOrigin);
                url.searchParams.set("join", game.code);
                url.searchParams.set("name", cleaned);
                window.location.assign(url.toString());
                return null;
              }
              const relay = canRelayToOrigin(roomOrigin) ? roomOrigin : undefined;
              const result = await requestJoin({ code: game.code, password, relay });
              if (!result.ok && (game.private || result.private)) return result.error;
              setNotice(null);
              setScreen({
                id: "session",
                role: "client",
                code: game.code,
                settings: DEFAULT_SETTINGS,
                relay,
                password,
                ticket: result.ok ? result.ticket : undefined,
              });
              return null;
            }}
          />
        )}
      </div>

      {rules && (
        <div className="absolute inset-0 z-20 flex items-end bg-bg/75 px-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <div className="w-full max-w-md rounded-3xl border border-line bg-surface p-5">
            <div className="mb-3 flex items-center gap-2 text-amber">
              <Flashlight className="size-5" />
              <span className="text-xs tracking-widest uppercase">Rules</span>
            </div>
            <ul className="grid gap-3 text-sm leading-relaxed text-muted">
              <li>Hunters sweep a flashlight. On a phone the right stick turns it and the left stick walks. On a computer the mouse aims it and WASD or the arrow keys walk. The beam takes a second and a half to spin all the way around. You only see a prop when that light is on them. Props hear your footsteps, louder when you are close. If the host marked you with a handicap, your own screen shows a red light in the corner while you are the hunter. It blinks slowly with no prop nearby and faster as you get closer to one.</li>
              <li>Touch a prop to catch them, unless they are a still disguise. A moving prop is caught on contact. Still disguises are solid — you can’t walk through them. Catch still sends two red circles spinning around you for 2 seconds. Their outer edge is the grab range. If a circle touches a prop, disguised or not, that prop is caught. Then it waits 20 seconds, counting down on the Catch still control. On a phone that control is the button. On a computer the same countdown sits in the corner, and a left click fires it. Props become furniture with the button, or a left click, and can rotate while they walk. The piece turns to the new angle over half a second. On a phone that is the Rotate button. On a computer it is a right click.</li>
              <li>Props stand next to furniture and become it, then rotate it so it sits like the rest of the room. You only score while you are disguised. Walking around as yourself earns nothing. That object multiplies your score against the other furniture here. The smallest piece stays at ×1. The largest, held the whole round, is worth 700. Bigger disguises also slow your walk, down to 35% under a hunter’s pace. Out of disguise you are a tenth faster than the hunter. The floor is smaller with a short roster and opens up as more players join. Rounds last 4 minutes, or until every prop is caught.</li>
              <li>Then everyone votes for the next hunter. Whoever held the light last round is greyed out and can’t be picked. The match ends when someone hits the host’s score.</li>
            </ul>
            <button type="button" onClick={() => setRules(false)} className="mt-5 h-12 w-full rounded-full bg-amber font-semibold text-amber-ink">
              Got it
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

function JoinScreen({
  name,
  onName,
  onBack,
  onJoin,
}: {
  name: string;
  onName: (n: string) => string;
  onBack: () => void;
  onJoin: (game: LobbyListing, password: string) => Promise<string | null>;
}) {
  const [games, setGames] = useState<LobbyListing[] | null>(null);
  const [error, setError] = useState(false);
  const [pending, setPending] = useState<LobbyListing | null>(null);
  const [password, setPassword] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch("/api/lobby");
        if (!res.ok) throw new Error("scan failed");
        const body = (await res.json()) as { games?: LobbyListing[] };
        if (!stop) {
          setGames(body.games ?? []);
          setError(false);
        }
      } catch {
        if (!stop) setError(true);
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), 1500);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, []);

  return (
    <div className="flex flex-1 flex-col gap-5">
      <button type="button" onClick={onBack} className="self-start text-sm text-muted">
        Back
      </button>
      <div>
        <p className="text-xs tracking-widest text-amber uppercase">Join</p>
        <h1 className="font-display text-5xl leading-none">Scanning</h1>
        <p className="font-display mt-4 text-4xl leading-tight">
          Please turn up your volume to make the game more fun
        </p>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Looking for an open lobby. Friends can find hosted games online. Tap a game to join.
        </p>
      </div>
      <div className="flex items-center gap-4">
        <div className="relative size-16 overflow-hidden rounded-full border border-line bg-surface">
          <div className="radar-sweep absolute inset-0" />
          <div className="absolute top-1/2 left-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber" />
        </div>
        <div className="text-sm text-muted">
          {error ? "The scan hiccuped. It will try again." : games === null ? "Listening…" : games.length === 0 ? "No games on the air yet." : `${games.length} game${games.length === 1 ? "" : "s"} found`}
        </div>
      </div>
      <ul className="grid gap-2">
        {(games ?? []).map((game) => (
          <li key={`${game.origin ?? "here"}-${game.code}`}>
            <button
              type="button"
              onClick={() => {
                setPending(game);
                setPassword("");
                setJoinError(null);
              }}
              className="flex w-full items-center justify-between rounded-2xl border border-line bg-surface px-4 py-3 text-left"
            >
              <span>
                <span className="block font-medium">{game.hostName}</span>
                <span className="block text-sm text-muted">
                  {game.private ? "Private · " : ""}
                  {game.area === "home" ? "Home" : game.area === "office" ? "Office" : game.area === "industrial" ? "Industrial" : "Warehouse"} · {game.hunters} hunter{game.hunters === 1 ? "" : "s"} · {game.props} props · to {game.scoreLimit}
                </span>
              </span>
              <span className="text-sm text-amber tabular-nums">
                {game.players}/{game.maxPlayers}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {pending && (
        <div className="absolute inset-0 z-10 flex items-end bg-bg/75 px-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <form
            className="w-full rounded-3xl border border-line bg-surface p-5"
            onSubmit={(e) => {
              e.preventDefault();
              onName(name);
              setJoining(true);
              setJoinError(null);
              void onJoin(pending, password).then((err) => {
                setJoining(false);
                if (err) setJoinError(err);
              });
            }}
          >
            <p className="text-xs tracking-widest text-muted uppercase">Join {pending.hostName}</p>
            <h2 className="font-display text-4xl">Your name</h2>
            <input
              value={name}
              maxLength={16}
              onChange={(e) => onName(e.target.value)}
              className="mt-4 h-12 w-full rounded-xl border border-line bg-bg px-4"
            />
            {pending.private && (
              <label className="mt-3 grid gap-2 text-sm">
                <span className="font-medium">Password</span>
                <input
                  type="password"
                  value={password}
                  maxLength={32}
                  autoComplete="off"
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-12 w-full rounded-xl border border-line bg-bg px-4"
                />
              </label>
            )}
            {joinError && <p className="mt-3 text-sm text-clay">{joinError}</p>}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setPending(null);
                  setPassword("");
                  setJoinError(null);
                }}
                className="h-12 rounded-full border border-line"
              >
                Cancel
              </button>
              <button type="submit" disabled={joining} className="h-12 rounded-full bg-amber font-semibold text-amber-ink disabled:opacity-40">
                Enter
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function PasswordGate({
  code,
  name,
  error,
  onBack,
  onJoin,
}: {
  code: string;
  name: string;
  error?: string;
  onBack: () => void;
  onJoin: (password: string) => Promise<string | null>;
}) {
  const [password, setPassword] = useState("");
  const [joinError, setJoinError] = useState<string | null>(error ?? null);
  const [joining, setJoining] = useState(false);

  return (
    <div className="flex flex-1 flex-col gap-5">
      <button type="button" onClick={onBack} className="self-start text-sm text-muted">
        Back
      </button>
      <div>
        <p className="text-xs tracking-widest text-amber uppercase">Private game</p>
        <h1 className="font-display text-5xl leading-none">Password</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          {name} is joining a locked lobby. Enter the password the host assigned.
        </p>
      </div>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setJoining(true);
          setJoinError(null);
          void onJoin(password).then((err) => {
            setJoining(false);
            if (err) setJoinError(err);
          });
        }}
      >
        <input
          type="password"
          value={password}
          maxLength={32}
          autoComplete="off"
          onChange={(e) => setPassword(e.target.value)}
          className="h-12 w-full rounded-xl border border-line bg-surface px-4"
          aria-label={`Password for game ${code}`}
        />
        {joinError && <p className="text-sm text-clay">{joinError}</p>}
        <button type="submit" disabled={joining} className="h-12 rounded-full bg-amber font-semibold text-amber-ink disabled:opacity-40">
          Enter
        </button>
      </form>
    </div>
  );
}
