import dgram from "node:dgram";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const BEACON_PORT = 47878;
const LOBBY_TTL = 8_000;
const PEER_TTL = 30_000;
const SIGNAL_TTL = 60_000;

const wwwRoot = path.resolve(process.argv[2] || path.join(process.cwd(), "www"));
const preferPort = Number(process.env.STILL_PORT || 8787);

const lobbies = new Map();
const peers = new Map();
const signals = new Map();
const remotes = new Map();
const tickets = new Map();
let signalSeq = 1;
const TICKET_TTL = 120_000;

function now() {
  return Date.now();
}

function fresh(at, ttl) {
  return now() - at <= ttl;
}

function localV4() {
  const ips = new Set(["127.0.0.1"]);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === "IPv4") ips.add(net.address);
    }
  }
  return ips;
}

function isSelf(address) {
  return localV4().has(address);
}

function isPrivateHost(host) {
  if (host === "localhost" || host === "127.0.0.1") return true;
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a === 10 || a === 127) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 169 && b === 254) return true;
  return false;
}

function relayOrigin(value) {
  if (!value) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" || !isPrivateHost(url.hostname)) return null;
  return url.origin;
}

function broadcastAddrs() {
  const out = new Set(["255.255.255.255"]);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family !== "IPv4" || net.internal) continue;
      const ip = net.address.split(".").map(Number);
      const mask = net.netmask.split(".").map(Number);
      if (ip.length !== 4 || mask.length !== 4) continue;
      out.add(ip.map((octet, i) => ((octet & mask[i]) | (~mask[i] & 255)) >>> 0).join("."));
    }
  }
  return [...out];
}

function prune() {
  const t = now();
  for (const [k, v] of lobbies) if (t - v.at > LOBBY_TTL) lobbies.delete(k);
  for (const [k, v] of peers) if (t - v.at > PEER_TTL) peers.delete(k);
  for (const [k, v] of signals) if (t - v.at > SIGNAL_TTL) signals.delete(k);
  for (const [k, v] of remotes) if (t - v.at > LOBBY_TTL) remotes.delete(k);
  for (const [k, v] of tickets) if (t - v.at > TICKET_TTL) tickets.delete(k);
}

function lobbyJson(lobby, origin) {
  const row = {
    code: lobby.code,
    hostName: lobby.hostName,
    hunters: lobby.hunters,
    props: lobby.props,
    scoreLimit: lobby.scoreLimit,
    area: lobby.area,
    players: lobby.players,
    maxPlayers: lobby.maxPlayers,
    private: Boolean(lobby.private),
  };
  if (origin) row.origin = origin;
  return row;
}

function cleanPassword(raw) {
  return String(raw || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 32);
}

function roomCode(room) {
  const match = /^sl-([a-z0-9]{4})$/.exec(room);
  return match ? match[1] : null;
}

function issueTicket(code) {
  const ticket = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  tickets.set(ticket, { code, at: now() });
  return ticket;
}

function ticketOk(code, ticket) {
  const row = tickets.get(ticket);
  if (!row || row.code !== code || !fresh(row.at, TICKET_TTL)) return false;
  row.at = now();
  return true;
}

function joinError(lobby, password) {
  if (!lobby.private) return null;
  const expected = cleanPassword(lobby.password);
  const given = cleanPassword(password);
  if (!expected) return "This game is private, but the host has not set a password yet.";
  if (!given) return "This game is private. Enter the password to join.";
  if (given !== expected) return "That password is wrong.";
  return null;
}

function validCode(code) {
  return /^[a-z0-9]{4}$/.test(code);
}

function validId(id) {
  return /^[a-zA-Z0-9_-]{1,64}$/.test(id);
}

function handleLobby(method, raw) {
  prune();
  if (method === "GET") {
    const games = [];
    for (const lobby of lobbies.values()) {
      if (fresh(lobby.at, LOBBY_TTL)) games.push(lobbyJson(lobby));
    }
    for (const remote of remotes.values()) {
      if (fresh(remote.at, LOBBY_TTL) && !isSelf(remote.address)) games.push(lobbyJson(remote, `http://${remote.address}:${remote.httpPort}`));
    }
    return { status: 200, body: { games } };
  }
  if (method !== "POST") return { status: 405, body: { error: "method not allowed" } };
  let msg;
  try {
    msg = JSON.parse(raw.toString("utf8") || "{}");
  } catch {
    return { status: 400, body: { error: "invalid JSON" } };
  }
  const code = String(msg.code || "");
  if (msg.op === "join") {
    if (!validCode(code)) return { status: 400, body: { error: "invalid request" } };
    const lobby = lobbies.get(code);
    if (!lobby || !fresh(lobby.at, LOBBY_TTL)) return { status: 404, body: { error: "That game is no longer on the air.", private: false } };
    const err = joinError(lobby, msg.password);
    if (err) return { status: 403, body: { error: err, private: true } };
    if (!lobby.private) return { status: 200, body: { ok: true, private: false } };
    return { status: 200, body: { ok: true, private: true, ticket: issueTicket(code) } };
  }
  const hostId = String(msg.hostId || "");
  if (!validCode(code) || !validId(hostId)) return { status: 400, body: { error: "invalid request" } };
  if (msg.op === "close") {
    const cur = lobbies.get(code);
    if (cur && cur.hostId === hostId) {
      lobbies.delete(code);
      for (const [ticket, row] of tickets) if (row.code === code) tickets.delete(ticket);
    }
    return { status: 200, body: { ok: true } };
  }
  if (msg.op !== "beat") return { status: 400, body: { error: "invalid request" } };
  const hunters = Number(msg.hunters);
  const props = Number(msg.props);
  const scoreLimit = Number(msg.scoreLimit);
  const players = Number(msg.players);
  const maxPlayers = Number(msg.maxPlayers);
  let area = String(msg.area || "warehouse");
  const hostName = String(msg.hostName || "").trim();
  if (hunters < 1 || hunters > 3 || props < 1 || props > 9 || hunters + props > 10) {
    return { status: 400, body: { error: "too many seats" } };
  }
  if (scoreLimit < 100 || scoreLimit > 20000 || players < 1 || players > 10 || maxPlayers < 1 || maxPlayers > 10) {
    return { status: 400, body: { error: "invalid request" } };
  }
  if (!hostName || hostName.length > 24) return { status: 400, body: { error: "invalid request" } };
  if (!["home", "office", "industrial", "warehouse"].includes(area)) area = "warehouse";
  const cur = lobbies.get(code);
  const isPrivate = Boolean(msg.private);
  const password = isPrivate ? cleanPassword(msg.password) : "";
  if (!cur || cur.hostId === hostId) {
    if (cur && (Boolean(cur.private) !== isPrivate || cleanPassword(cur.password) !== password)) {
      for (const [ticket, row] of tickets) if (row.code === code) tickets.delete(ticket);
    }
    lobbies.set(code, {
      code,
      hostId,
      hostName,
      hunters,
      props,
      scoreLimit,
      area,
      players,
      maxPlayers,
      private: isPrivate,
      password,
      at: now(),
    });
  }
  return { status: 200, body: { ok: true } };
}

function queryMap(search) {
  const out = new Map();
  const q = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  for (const [k, v] of q) out.set(k, v);
  return out;
}

function handleRtc(method, search, raw) {
  prune();
  if (method === "GET") {
    const q = queryMap(search);
    const room = q.get("room") || "";
    const peer = q.get("peer") || "";
    const name = q.get("name") || "";
    const since = Number(q.get("since") || "0") || 0;
    if (!validId(room) || !validId(peer) || name.length > 64) return { status: 400, body: { error: "invalid query" } };
    const code = roomCode(room);
    const lobby = code ? lobbies.get(code) : null;
    const alreadyIn = peers.has(`${room}\0${peer}`);
    if (lobby && lobby.private && fresh(lobby.at, LOBBY_TTL) && peer !== lobby.hostId && !alreadyIn) {
      const ticket = q.get("ticket") || "";
      if (!ticketOk(code, ticket)) {
        return { status: 403, body: { error: "This game is private. Enter the password to join.", private: true } };
      }
    }
    peers.set(`${room}\0${peer}`, { room, id: peer, name, at: now() });
    const roster = [];
    for (const p of peers.values()) {
      if (p.room === room && fresh(p.at, PEER_TTL)) roster.push({ id: p.id, name: p.name });
    }
    const mine = [];
    for (const s of signals.values()) {
      if (s.room === room && s.to === peer && s.id > since && fresh(s.at, SIGNAL_TTL)) mine.push(s);
    }
    mine.sort((a, b) => a.id - b.id);
    const inbox = mine.slice(0, 200).map((s) => {
      let payload = s.payload;
      try {
        payload = JSON.parse(s.payload);
      } catch {
        /* already a string */
      }
      return { id: s.id, from: s.from, kind: s.kind, payload };
    });
    return { status: 200, body: { peers: roster, signals: inbox } };
  }
  if (method !== "POST") return { status: 405, body: { error: "method not allowed" } };
  let msg;
  try {
    msg = JSON.parse(raw.toString("utf8") || "{}");
  } catch {
    return { status: 400, body: { error: "invalid JSON" } };
  }
  if (msg.op === "leave") {
    peers.delete(`${msg.room}\0${msg.peer}`);
    return { status: 200, body: { ok: true } };
  }
  if (msg.op !== "signal") return { status: 400, body: { error: "invalid request" } };
  const room = String(msg.room || "");
  const from = String(msg.from || "");
  const to = String(msg.to || "");
  const kind = String(msg.kind || "");
  if (!validId(room) || !validId(from) || !validId(to)) return { status: 400, body: { error: "invalid request" } };
  if (!["offer", "answer", "ice"].includes(kind)) return { status: 400, body: { error: "invalid request" } };
  const payload = JSON.stringify(msg.payload ?? null);
  if (payload.length > 32768) return { status: 400, body: { error: "invalid request" } };
  const id = signalSeq++;
  signals.set(id, { id, room, to, from, kind, payload, at: now() });
  return { status: 200, body: { ok: true } };
}

function mime(name) {
  const n = name.toLowerCase();
  if (n.endsWith(".html")) return "text/html; charset=utf-8";
  if (n.endsWith(".js") || n.endsWith(".mjs")) return "application/javascript; charset=utf-8";
  if (n.endsWith(".css")) return "text/css; charset=utf-8";
  if (n.endsWith(".json") || n.endsWith(".webmanifest")) return "application/json";
  if (n.endsWith(".svg")) return "image/svg+xml";
  if (n.endsWith(".png")) return "image/png";
  if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
  if (n.endsWith(".webp")) return "image/webp";
  if (n.endsWith(".woff2")) return "font/woff2";
  if (n.endsWith(".wasm")) return "application/wasm";
  if (n.endsWith(".ico")) return "image/x-icon";
  return "application/octet-stream";
}

function readFileSafe(urlPath) {
  let rel = decodeURIComponent(urlPath.split("?")[0] || "/");
  if (rel === "/") rel = "/index.html";
  rel = rel.replace(/^\/+/, "");
  if (rel.includes("..")) return null;
  const base = path.resolve(wwwRoot);
  const target = path.resolve(base, rel);
  if (!target.startsWith(base + path.sep) && target !== base) return null;
  let file = target;
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) file = path.join(base, "index.html");
  if (!fs.existsSync(file)) return null;
  return file;
}

function ingestBeacon(line, address) {
  const p = line.split("\t");
  if ((p.length !== 10 && p.length !== 11) || p[0] !== "SL1") return;
  const httpPort = Number(p[1]);
  if (!validCode(p[2]) || !Number.isFinite(httpPort) || httpPort < 1 || httpPort > 65535) return;
  if (isSelf(address)) return;
  remotes.set(`${address}:${httpPort}/${p[2]}`, {
    address,
    httpPort,
    code: p[2],
    hostName: p[3],
    hunters: Number(p[4]),
    props: Number(p[5]),
    scoreLimit: Number(p[6]),
    area: p[7],
    players: Number(p[8]),
    maxPlayers: Number(p[9]),
    private: p[10] === "1",
    at: now(),
  });
}

function announce(socket) {
  prune();
  const targets = broadcastAddrs();
  for (const lobby of lobbies.values()) {
    if (!fresh(lobby.at, LOBBY_TTL)) continue;
    const name = lobby.hostName.replace(/[\t\n\r]/g, " ");
    const line = ["SL1", preferBound, lobby.code, name, lobby.hunters, lobby.props, lobby.scoreLimit, lobby.area, lobby.players, lobby.maxPlayers, lobby.private ? "1" : "0"].join("\t");
    const data = Buffer.from(line);
    for (const host of targets) {
      try {
        socket.send(data, BEACON_PORT, host);
      } catch {
        /* some interfaces refuse a broadcast */
      }
    }
  }
}

let preferBound = preferPort;

function forward(origin, path, method, search, raw) {
  const url = new URL(`${path}${search}`, origin);
  url.searchParams.delete("relay");
  return new Promise((resolve) => {
    const req = http.request(
      url,
      { method, headers: { "content-type": "application/json", "content-length": raw.length }, timeout: 4000 },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode || 502, raw: Buffer.concat(chunks), type: res.headers["content-type"] || "application/json" }));
      },
    );
    req.on("error", () => resolve({ status: 502, raw: Buffer.from('{"error":"relay"}'), type: "application/json" }));
    req.on("timeout", () => {
      req.destroy();
      resolve({ status: 502, raw: Buffer.from('{"error":"relay"}'), type: "application/json" });
    });
    req.end(raw);
  });
}

function listenHttp(port) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url || "/", "http://127.0.0.1");
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const raw = Buffer.concat(chunks);
        const relay =
          url.pathname === "/api/rtc" || url.pathname === "/api/lobby" ? relayOrigin(url.searchParams.get("relay")) : null;
        if (relay) {
          const proxied = await forward(relay, url.pathname, req.method || "GET", url.search, raw);
          res.writeHead(proxied.status, { "content-type": proxied.type, "cache-control": "no-store" });
          res.end(proxied.raw);
          return;
        }
        if (url.pathname === "/api/lobby") {
          const result = handleLobby(req.method || "GET", raw);
          const body = JSON.stringify(result.body);
          res.writeHead(result.status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
          res.end(body);
          return;
        }
        if (url.pathname === "/api/rtc") {
          const result = handleRtc(req.method || "GET", url.search, raw);
          const body = JSON.stringify(result.body);
          res.writeHead(result.status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
          res.end(body);
          return;
        }
        const file = readFileSafe(url.pathname);
        if (!file) {
          res.writeHead(404, { "content-type": "application/json" });
          res.end('{"error":"missing"}');
          return;
        }
        const cache = path.basename(file) === "index.html" ? "no-store" : "public, max-age=31536000";
        res.writeHead(200, { "content-type": mime(file), "cache-control": cache });
        fs.createReadStream(file).pipe(res);
      } catch {
        res.writeHead(500, { "content-type": "application/json" });
        res.end('{"error":"server"}');
      }
    });
    server.once("error", reject);
    server.listen(port, "0.0.0.0", () => resolve(server));
  });
}

async function bindHttp() {
  for (let port = preferPort; port < preferPort + 20; port += 1) {
    try {
      const server = await listenHttp(port);
      preferBound = port;
      return server;
    } catch (err) {
      if (err && err.code !== "EADDRINUSE") throw err;
    }
  }
  throw new Error("no free port");
}

const httpServer = await bindHttp();
const beacon = dgram.createSocket({ type: "udp4", reuseAddr: true });
beacon.on("error", () => {});
beacon.on("message", (msg, rinfo) => {
  try {
    ingestBeacon(msg.toString("utf8"), rinfo.address);
  } catch {
    /* ignore malformed beacons */
  }
});
await new Promise((resolve) => {
  const done = () => resolve();
  beacon.once("listening", done);
  beacon.once("error", done);
  try {
    beacon.bind(BEACON_PORT);
  } catch {
    done();
  }
});
try {
  beacon.setBroadcast(true);
} catch {
  /* still receive directed packets */
}
setInterval(() => announce(beacon), 1000);

process.stdout.write(`READY ${preferBound}\n`);

function shutdown() {
  beacon.close();
  httpServer.close();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
