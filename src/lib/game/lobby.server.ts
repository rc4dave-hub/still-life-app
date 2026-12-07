import { z } from "zod";
import { getSql, type Sql } from "@/lib/db";
import type { LobbyListing } from "@/game/types";

const CODE = z.string().regex(/^[a-z0-9]{4}$/);
const ID = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);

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
});

const closeSchema = z.object({
  op: z.literal("close"),
  code: CODE,
  hostId: ID,
});

const postSchema = z.discriminatedUnion("op", [beatSchema, closeSchema]);

const TTL_SECONDS = 8;

const globalRef = globalThis as typeof globalThis & {
  __lobbySchemaPromise2__?: Promise<void>;
};

function ensureSchema(sql: Sql): Promise<void> {
  globalRef.__lobbySchemaPromise2__ ??= sql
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
    .then(() => undefined)
    .catch((err) => {
      globalRef.__lobbySchemaPromise2__ = undefined;
      throw err;
    });
  return globalRef.__lobbySchemaPromise2__;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

export type { LobbyListing };

async function handleGet(): Promise<Response> {
  const sql = await getSql();
  await ensureSchema(sql);
  await sql.query(`DELETE FROM prop_lobbies WHERE last_seen < now() - make_interval(secs => $1)`, [
    TTL_SECONDS,
  ]);
  const rows = await sql.query<{
    code: string;
    host_name: string;
    hunters: number;
    props: number;
    score_limit: number;
    player_count: number;
    max_players: number;
    area: string;
  }>(
    `SELECT code, host_name, hunters, props, score_limit, player_count, max_players, area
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
  }));
  return json({ games });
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
    return json({ ok: true });
  }
  if (msg.hunters + msg.props > 10) return json({ error: "too many seats" }, 400);
  await sql.query(
    `INSERT INTO prop_lobbies
       (code, host_id, host_name, hunters, props, score_limit, player_count, max_players, area, last_seen)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
     ON CONFLICT (code) DO UPDATE SET
       host_id = EXCLUDED.host_id,
       host_name = EXCLUDED.host_name,
       hunters = EXCLUDED.hunters,
       props = EXCLUDED.props,
       score_limit = EXCLUDED.score_limit,
       player_count = EXCLUDED.player_count,
       max_players = EXCLUDED.max_players,
       area = EXCLUDED.area,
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
    ],
  );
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
