import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getSql, type Sql } from "@/lib/db";
import { cleanPassword, JOIN_ERRORS, roomCode } from "@/game/access";
import type { LobbyListing } from "@/game/types";

const CODE = z.string().regex(/^[a-z0-9]{4}$/);
const ID = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const TICKET = z.string().regex(/^[a-zA-Z0-9_-]{8,64}$/);

const beatSchema = z.object({
  op: z.literal("beat"),
  code: CODE,
  hostId: ID,
  hostName: z.string().trim().min(1).max(24),
  hunters: z.number().int().min(1).max(3),
  props: z.number().int().min(1).max(9),
  scoreLimit: z.number().int().min(100).max(20000),
  area: z.enum(["home", "office", "industrial", "warehouse"]).default("warehouse"),
  players: z.number().int().min(1).max(10),
  maxPlayers: z.number().int().min(1).max(10),
  private: z.boolean().optional().default(false),
  password: z.string().max(64).optional().default(""),
});

const closeSchema = z.object({
  op: z.literal("close"),
  code: CODE,
  hostId: ID,
});

const joinSchema = z.object({
  op: z.literal("join"),
  code: CODE,
  password: z.string().max(64).optional().default(""),
});

const postSchema = z.discriminatedUnion("op", [beatSchema, closeSchema, joinSchema]);

const TTL_SECONDS = 8;
const TICKET_TTL_SECONDS = 120;

const globalRef = globalThis as typeof globalThis & {
  __lobbySchemaPromise3__?: Promise<void>;
};

function hashPassword(password: string): string {
  const cleaned = cleanPassword(password);
  if (!cleaned) return "";
  return createHash("sha256").update(cleaned).digest("hex");
}

function hashesMatch(stored: string, given: string): boolean {
  const a = Buffer.from(stored);
  const b = Buffer.from(hashPassword(given));
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function ensureSchema(sql: Sql): Promise<void> {
  globalRef.__lobbySchemaPromise3__ ??= sql
    .query(
      `CREATE TABLE IF NOT EXISTS prop_lobbies (
         code TEXT PRIMARY KEY,
         host_id TEXT NOT NULL,
         host_name TEXT NOT NULL,
         hunters INT NOT NULL,
         props INT NOT NULL,
         score_limit INT NOT NULL,
         player_count INT NOT NULL,
         max_players INT NOT NULL,
         area TEXT NOT NULL DEFAULT 'warehouse',
         last_seen TIMESTAMPTZ NOT NULL DEFAULT now()
       )`,
    )
    .then(() =>
      sql.query(
        `ALTER TABLE prop_lobbies ADD COLUMN IF NOT EXISTS area TEXT NOT NULL DEFAULT 'warehouse'`,
      ),
    )
    .then(() =>
      sql.query(`ALTER TABLE prop_lobbies ADD COLUMN IF NOT EXISTS private BOOLEAN NOT NULL DEFAULT false`),
    )
    .then(() =>
      sql.query(`ALTER TABLE prop_lobbies ADD COLUMN IF NOT EXISTS password_hash TEXT NOT NULL DEFAULT ''`),
    )
    .then(() =>
      sql.query(
        `CREATE TABLE IF NOT EXISTS prop_lobby_tickets (
           ticket TEXT PRIMARY KEY,
           code TEXT NOT NULL,
           expires_at TIMESTAMPTZ NOT NULL
         )`,
      ),
    )
    .then(() => undefined)
    .catch((err) => {
      globalRef.__lobbySchemaPromise3__ = undefined;
      throw err;
    });
  return globalRef.__lobbySchemaPromise3__;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

export type { LobbyListing };

type LobbyRow = {
  code: string;
  host_id: string;
  host_name: string;
  hunters: number;
  props: number;
  score_limit: number;
  player_count: number;
  max_players: number;
  area: string;
  private: boolean | string | number;
  password_hash: string;
};

function asBool(value: unknown): boolean {
  return value === true || value === "t" || value === "true" || value === 1;
}

async function liveLobby(sql: Sql, code: string): Promise<LobbyRow | null> {
  const rows = await sql.query<LobbyRow>(
    `SELECT code, host_id, host_name, hunters, props, score_limit, player_count, max_players, area, private, password_hash
     FROM prop_lobbies
     WHERE code = $1 AND last_seen > now() - make_interval(secs => $2)
     LIMIT 1`,
    [code, TTL_SECONDS],
  );
  return rows[0] ?? null;
}

async function issueTicket(sql: Sql, code: string): Promise<string> {
  const ticket = randomBytes(18).toString("base64url");
  await sql.query(
    `INSERT INTO prop_lobby_tickets (ticket, code, expires_at)
     VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [ticket, code, TICKET_TTL_SECONDS],
  );
  return ticket;
}

async function ticketOk(sql: Sql, code: string, ticket: string): Promise<boolean> {
  if (!TICKET.safeParse(ticket).success) return false;
  const rows = await sql.query<{ ticket: string }>(
    `SELECT ticket FROM prop_lobby_tickets
     WHERE ticket = $1 AND code = $2 AND expires_at > now()
     LIMIT 1`,
    [ticket, code],
  );
  if (!rows[0]) return false;
  await sql.query(
    `UPDATE prop_lobby_tickets SET expires_at = now() + make_interval(secs => $2) WHERE ticket = $1`,
    [ticket, TICKET_TTL_SECONDS],
  );
  return true;
}

/** Gate WebRTC registration for a private lobby. Host and public rooms pass through. */
export async function assertRtcJoin(opts: {
  room: string;
  peer: string;
  ticket?: string;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const code = roomCode(opts.room);
  if (!code) return { ok: true };
  const sql = await getSql();
  await ensureSchema(sql);
  const lobby = await liveLobby(sql, code);
  if (!lobby || !asBool(lobby.private)) return { ok: true };
  if (opts.peer === lobby.host_id) return { ok: true };
  try {
    const present = await sql.query<{ peer_id: string }>(
      `SELECT peer_id FROM webrtc_peers
       WHERE room = $1 AND peer_id = $2 AND last_seen > now() - make_interval(secs => 30)
       LIMIT 1`,
      [opts.room, opts.peer],
    );
    if (present[0]) return { ok: true };
  } catch {
    /* Signaling creates this table on first poll. */
  }
  if (opts.ticket && (await ticketOk(sql, code, opts.ticket))) return { ok: true };
  return { ok: false, error: JOIN_ERRORS.missing, status: 403 };
}

async function handleGet(): Promise<Response> {
  const sql = await getSql();
  await ensureSchema(sql);
  await sql.query(`DELETE FROM prop_lobbies WHERE last_seen < now() - make_interval(secs => $1)`, [
    TTL_SECONDS,
  ]);
  await sql.query(`DELETE FROM prop_lobby_tickets WHERE expires_at < now()`);
  const rows = await sql.query<{
    code: string;
    host_name: string;
    hunters: number;
    props: number;
    score_limit: number;
    player_count: number;
    max_players: number;
    area: string;
    private: boolean | string | number;
  }>(
    `SELECT code, host_name, hunters, props, score_limit, player_count, max_players, area, private
     FROM prop_lobbies
     WHERE last_seen > now() - make_interval(secs => $1)
     ORDER BY last_seen DESC
     LIMIT 16`,
    [TTL_SECONDS],
  );
  const games: LobbyListing[] = rows.map((r) => ({
    code: r.code,
    hostName: r.host_name,
    hunters: Number(r.hunters),
    props: Number(r.props),
    scoreLimit: Number(r.score_limit),
    area:
      r.area === "home" || r.area === "office" || r.area === "industrial" || r.area === "warehouse"
        ? r.area
        : "warehouse",
    players: Number(r.player_count),
    maxPlayers: Number(r.max_players),
    private: asBool(r.private),
  }));
  return json({ games });
}

async function handleJoin(sql: Sql, code: string, password: string): Promise<Response> {
  const lobby = await liveLobby(sql, code);
  if (!lobby) return json({ error: JOIN_ERRORS.gone, private: false }, 404);
  if (!asBool(lobby.private)) return json({ ok: true, private: false });
  const given = cleanPassword(password);
  if (!lobby.password_hash) return json({ error: JOIN_ERRORS.unset, private: true }, 403);
  if (!given) return json({ error: JOIN_ERRORS.missing, private: true }, 403);
  if (!hashesMatch(lobby.password_hash, given)) {
    return json({ error: JOIN_ERRORS.wrong, private: true }, 403);
  }
  const ticket = await issueTicket(sql, code);
  return json({ ok: true, private: true, ticket });
}

async function handlePost(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid JSON" }, 400);
  }
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return json({ error: "invalid request" }, 400);
  const msg = parsed.data;
  const sql = await getSql();
  await ensureSchema(sql);
  if (msg.op === "close") {
    await sql.query(`DELETE FROM prop_lobbies WHERE code = $1 AND host_id = $2`, [
      msg.code,
      msg.hostId,
    ]);
    await sql.query(`DELETE FROM prop_lobby_tickets WHERE code = $1`, [msg.code]);
    return json({ ok: true });
  }
  if (msg.op === "join") return handleJoin(sql, msg.code, msg.password);
  if (msg.hunters + msg.props > 10) return json({ error: "too many seats" }, 400);
  const isPrivate = Boolean(msg.private);
  const passwordHash = isPrivate ? hashPassword(msg.password) : "";
  const previous = await liveLobby(sql, msg.code);
  await sql.query(
    `INSERT INTO prop_lobbies
       (code, host_id, host_name, hunters, props, score_limit, player_count, max_players, area, private, password_hash, last_seen)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())
     ON CONFLICT (code) DO UPDATE SET
       host_id = EXCLUDED.host_id,
       host_name = EXCLUDED.host_name,
       hunters = EXCLUDED.hunters,
       props = EXCLUDED.props,
       score_limit = EXCLUDED.score_limit,
       player_count = EXCLUDED.player_count,
       max_players = EXCLUDED.max_players,
       area = EXCLUDED.area,
       private = EXCLUDED.private,
       password_hash = EXCLUDED.password_hash,
       last_seen = now()
     WHERE prop_lobbies.host_id = EXCLUDED.host_id`,
    [
      msg.code,
      msg.hostId,
      msg.hostName,
      msg.hunters,
      msg.props,
      msg.scoreLimit,
      msg.players,
      msg.maxPlayers,
      msg.area,
      isPrivate,
      passwordHash,
    ],
  );
  if (
    previous &&
    previous.host_id === msg.hostId &&
    (asBool(previous.private) !== isPrivate || previous.password_hash !== passwordHash)
  ) {
    await sql.query(`DELETE FROM prop_lobby_tickets WHERE code = $1`, [msg.code]);
  }
  return json({ ok: true });
}

export async function handleLobby(request: Request): Promise<Response> {
  try {
    if (request.method === "GET") return await handleGet();
    if (request.method === "POST") return await handlePost(request);
    return json({ error: "method not allowed" }, 405);
  } catch (error) {
    console.error("[lobby] error:", error);
    return json({ error: "lobby failed" }, 500);
  }
}
