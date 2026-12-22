import { JOIN_ERRORS } from "./access";

export function lobbyApiPath(relay?: string): string {
  if (!relay) return "/api/lobby";
  return `/api/lobby?relay=${encodeURIComponent(relay)}`;
}

export type JoinResult =
  | { ok: true; private: boolean; ticket?: string }
  | { ok: false; error: string; private: boolean };

export async function requestJoin(opts: {
  code: string;
  password?: string;
  relay?: string;
}): Promise<JoinResult> {
  try {
    const res = await fetch(lobbyApiPath(opts.relay), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ op: "join", code: opts.code, password: opts.password ?? "" }),
    });
    const body = (await res.json()) as {
      ok?: boolean;
      private?: boolean;
      ticket?: string;
      error?: string;
    };
    if (res.ok && body.ok) {
      return { ok: true, private: Boolean(body.private), ticket: body.ticket };
    }
    return {
      ok: false,
      private: Boolean(body.private) || res.status === 403,
      error: body.error || (res.status === 404 ? JOIN_ERRORS.gone : JOIN_ERRORS.missing),
    };
  } catch {
    return { ok: false, private: false, error: "Could not reach that game. Try again." };
  }
}
