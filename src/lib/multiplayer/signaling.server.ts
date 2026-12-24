/**
 * WebRTC signaling over the app database (Neon deployed, PGLite in preview).
 * Only rendezvous traffic passes through here — roster + SDP/ICE relay while a
 * mesh forms; game data then flows peer-to-peer.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getSql, type Sql } from "@/lib/db";
import { assertRtcJoin } from "@/lib/game/lobby.server";
import type { PeerRow, RtcPollResponse, SignalRow } from "./p2p";

const ID = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const SESSION_TOKEN = z.string().regex(/^[a-zA-Z0-9_-]{43}$/);
const signalSchema = z.object({
  op: z.literal("signal"),
  room: ID,
  from: ID,
  to: ID,
  kind: z.enum(["offer", "answer", "ice"]),
  payload: z.unknown().refine((v) => v !== undefined && JSON.stringify(v).length <= 32_768, {
    message: "payload too large",
  }),
  token: SESSION_TOKEN,
});
const leaveSchema = z.object({ op: z.literal("leave"), room: ID, peer: ID, token: SESSION_TOKEN });
const postSchema = z.discriminatedUnion("op", [signalSchema.strict(), leaveSchema.strict()]);

const PEER_TTL_SECONDS = 30;
const SIGNAL_TTL_SECONDS = 60;

const globalRef = globalThis as typeof globalThis & {
  __rtcSchemaPromise__?: Promise<void>;
};

function ensureSchema(sql: Sql): Promise<void> {
  globalRef.__rtcSchemaPromise__ ??= (async () => {
    await sql.query(
      `CREATE TABLE IF NOT EXISTS webrtc_peers (
         room TEXT NOT NULL,
         peer_id TEXT NOT NULL,
         name TEXT NOT NULL DEFAULT '',
         session_token_hash TEXT NOT NULL DEFAULT '',
         last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
         PRIMARY KEY (room, peer_id)
       )`,
    );
    await sql.query(
      `ALTER TABLE webrtc_peers ADD COLUMN IF NOT EXISTS session_token_hash TEXT NOT NULL DEFAULT ''`,
    );
    await sql.query(
      `CREATE TABLE IF NOT EXISTS webrtc_signals (
         id BIGSERIAL PRIMARY KEY,
         room TEXT NOT NULL,
         to_peer TEXT NOT NULL,
         from_peer TEXT NOT NULL,
         kind TEXT NOT NULL,
         payload JSONB NOT NULL,
         created_at TIMESTAMPTZ NOT NULL DEFAULT now()
       )`,
    );
    await sql.query(
      `CREATE INDEX IF NOT EXISTS webrtc_signals_inbox
         ON webrtc_signals (room, to_peer, id)`,
    );
  })().catch((err) => {
    globalRef.__rtcSchemaPromise__ = undefined;
    throw err;
  });
  return globalRef.__rtcSchemaPromise__;
}

function configuredIceServers(room: string, peer: string): RTCIceServer[] {
  const urls = (process.env.TURN_URLS ?? "").split(",").map((url) => url.trim()).filter(Boolean);
  const secret = process.env.TURN_SHARED_SECRET;
  if (!urls.length || !secret) return [];
  // coturn REST API credentials expire; never expose the long-lived shared
  // secret to browsers. Configure TURN_URLS and TURN_SHARED_SECRET server-side.
  const expiry = Math.floor(Date.now() / 1000) + 60 * 60;
  const username = `${expiry}:${room}:${peer}`;
  const credential = createHmac("sha1", secret).update(username).digest("base64");
  return [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] },
    { urls, username, credential },
  ];
}

async function roster(sql: Sql, room: string): Promise<PeerRow[]> {
  const rows = await sql.query<{ peer_id: string; name: string }>(
    `SELECT peer_id, name FROM webrtc_peers
     WHERE room = $1 AND last_seen > now() - make_interval(secs => $2)
     ORDER BY peer_id LIMIT 32`,
    [room, PEER_TTL_SECONDS],
  );
  return rows.map((r) => ({ id: r.peer_id, name: r.name }));
}

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function secureEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

async function touchPeer(sql: Sql, room: string, peer: string, name: string, suppliedToken: string): Promise<string | null> {
  // A first-time peer receives a random bearer token. Existing peers must
  // present it on every poll, preventing another client from reusing a peer ID.
  const token = suppliedToken || randomBytes(32).toString("base64url");
  const hash = tokenHash(token);
  const rows = await sql.query<{ session_token_hash: string }>(
    `INSERT INTO webrtc_peers (room, peer_id, name, session_token_hash, last_seen)
     VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (room, peer_id)
     DO UPDATE SET last_seen = now(), name = EXCLUDED.name,
       session_token_hash = CASE
         WHEN webrtc_peers.session_token_hash = '' THEN EXCLUDED.session_token_hash
         ELSE webrtc_peers.session_token_hash
       END
     RETURNING session_token_hash`,
    [room, peer, name, hash],
  );
  return rows[0] && secureEqual(rows[0].session_token_hash, hash) ? token : null;
}

async function prune(sql: Sql) {
  await Promise.all([
    sql.query(`DELETE FROM webrtc_signals WHERE created_at < now() - make_interval(secs => $1)`, [
      SIGNAL_TTL_SECONDS,
    ]),
    sql.query(`DELETE FROM webrtc_peers WHERE last_seen < now() - make_interval(secs => $1)`, [
      PEER_TTL_SECONDS,
    ]),
  ]);
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

async function handleGet(url: URL): Promise<Response> {
  const parsed = z
    .object({
      room: ID,
      peer: ID,
      name: z.string().max(64).default(""),
      since: z.coerce.number().int().min(0).default(0),
      ticket: z.string().max(64).optional().default(""),
      token: SESSION_TOKEN.or(z.literal("")).default(""),
    })
    .safeParse({
      room: url.searchParams.get("room"),
      peer: url.searchParams.get("peer"),
      name: url.searchParams.get("name") ?? "",
      since: url.searchParams.get("since") ?? 0,
      ticket: url.searchParams.get("ticket") ?? "",
      token: url.searchParams.get("token") ?? "",
    });
  if (!parsed.success) return json({ error: "invalid query" }, 400);
  const { room, peer, name, since, ticket, token } = parsed.data;
  const gate = await assertRtcJoin({ room, peer, ticket: ticket || undefined });
  if (!gate.ok) return json({ error: gate.error, private: true }, gate.status);

  const sql = await getSql();
  await ensureSchema(sql);
  if (since === 0 || Math.random() < 0.02) await prune(sql);
  const sessionToken = await touchPeer(sql, room, peer, name, token);
  if (!sessionToken) return json({ error: "invalid peer session; reconnect to the room" }, 403);
  const rows = await sql.query<{
    id: number;
    from_peer: string;
    kind: SignalRow["kind"];
    payload: unknown;
  }>(
    `SELECT id, from_peer, kind, payload FROM webrtc_signals
     WHERE room = $1 AND to_peer = $2 AND id > $3
     ORDER BY id LIMIT 200`,
    [room, peer, since],
  );
  const body: RtcPollResponse = {
    peers: await roster(sql, room),
    signals: rows.map((r) => ({
      id: r.id,
      from: r.from_peer,
      kind: r.kind,
      payload: r.payload,
    })),
    iceServers: configuredIceServers(room, peer),
    sessionToken,
  };
  return json(body);
}

async function handlePost(request: Request): Promise<Response> {
  let body: unknown;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > 65_536) return json({ error: "request too large" }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: "invalid JSON" }, 400);
  }
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return json({ error: "invalid request" }, 400);
  const msg = parsed.data;
  const sql = await getSql();
  await ensureSchema(sql);

  // Only peers that have recently registered through the gated GET/join path
  // may participate in the room. This also prevents stale signals from being
  // injected into arbitrary room IDs or delivered to absent recipients.
  const sender = msg.op === "signal" ? msg.from : msg.peer;
  const members = await sql.query<{ peer_id: string; session_token_hash: string }>(
    `SELECT peer_id, session_token_hash FROM webrtc_peers
     WHERE room = $1 AND peer_id = ANY($2::text[])
       AND last_seen > now() - make_interval(secs => $3)`,
    [msg.room, msg.op === "signal" ? [msg.from, msg.to] : [msg.peer], PEER_TTL_SECONDS],
  );
  const senderRow = members.find((row) => row.peer_id === sender);
  if (!senderRow || !secureEqual(senderRow.session_token_hash, tokenHash(msg.token))) {
    return json({ error: "invalid peer session" }, 403);
  }
  const active = new Set(members.map((row) => row.peer_id));
  if (msg.op === "signal" && !active.has(msg.to)) {
    return json({ error: "recipient is not an active room member" }, 403);
  }

  if (msg.op === "signal") {
    await sql.query(`INSERT INTO webrtc_signals (room, to_peer, from_peer, kind, payload)
       VALUES ($1, $2, $3, $4, $5)`,
      [msg.room, msg.to, msg.from, msg.kind, JSON.stringify(msg.payload)],
    );
  } else {
    await sql.query(`DELETE FROM webrtc_peers WHERE room = $1 AND peer_id = $2`, [
      msg.room,
      msg.peer,
    ]);
  }
  return json({ ok: true });
}

export async function handleSignaling(request: Request): Promise<Response> {
  try {
    if (request.method === "GET") return await handleGet(new URL(request.url));
    if (request.method === "POST") return await handlePost(request);
    return json({ error: "method not allowed" }, 405);
  } catch (error) {
    console.error("[rtc] signaling error:", error);
    return json({ error: "signaling failed" }, 500);
  }
}
