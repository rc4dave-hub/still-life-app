import type { Seat } from "./types";

export const MAX_PASSWORD = 32;

export const JOIN_ERRORS = {
  missing: "This game is private. Enter the password to join.",
  wrong: "That password is wrong.",
  unset: "This game is private, but the host has not set a password yet.",
  gone: "That game is no longer on the air.",
  kicked: "The host removed you from the game.",
} as const;

export function cleanPassword(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_PASSWORD);
}

export type JoinCheck = { ok: true } | { ok: false; error: string };

/** Host/server password gate. Public games ignore the password field. */
export function checkJoinPassword(opts: {
  private: boolean;
  expected: string;
  given?: string | null;
}): JoinCheck {
  if (!opts.private) return { ok: true };
  const expected = cleanPassword(opts.expected);
  const given = cleanPassword(opts.given ?? "");
  if (!expected) return { ok: false, error: JOIN_ERRORS.unset };
  if (!given) return { ok: false, error: JOIN_ERRORS.missing };
  if (given !== expected) return { ok: false, error: JOIN_ERRORS.wrong };
  return { ok: true };
}

export function canKick(opts: {
  actorId: string;
  hostId: string;
  targetId: string;
  seats: Pick<Seat, "id" | "bot">[];
}): boolean {
  if (!opts.actorId || opts.actorId !== opts.hostId) return false;
  if (!opts.targetId || opts.targetId === opts.hostId) return false;
  const seat = opts.seats.find((s) => s.id === opts.targetId);
  return Boolean(seat && !seat.bot);
}

export function applyKick<T extends Pick<Seat, "id">>(seats: T[], targetId: string): T[] {
  return seats.filter((s) => s.id !== targetId);
}

export function roomCode(room: string): string | null {
  const match = /^sl-([a-z0-9]{4})$/.exec(room);
  return match?.[1] ?? null;
}
