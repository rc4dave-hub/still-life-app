package life.still.app;

import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;

/** Local web server for the packaged game: the page, the lobby, and WebRTC signaling. */
public final class GameServer {
    public static final int HTTP_PORT = 8787;
    public static final int BEACON_PORT = 47878;
    private static final long LOBBY_TTL_MS = 8_000;
    private static final long PEER_TTL_MS = 30_000;
    private static final long SIGNAL_TTL_MS = 60_000;

    private final File root;
    private final int port;
    private volatile boolean running = true;
    private ServerSocket http;
    private DatagramSocket beacon;
    private final ExecutorService pool = Executors.newCachedThreadPool(r -> {
        Thread t = new Thread(r, "still-life");
        t.setDaemon(true);
        return t;
    });

    private final Map<String, Lobby> lobbies = new ConcurrentHashMap<>();
    private final Map<String, Peer> peers = new ConcurrentHashMap<>();
    private final Map<Long, Signal> signals = new ConcurrentHashMap<>();
    private final Map<String, Remote> remotes = new ConcurrentHashMap<>();
    private final Map<String, Ticket> tickets = new ConcurrentHashMap<>();
    private final AtomicLong signalSeq = new AtomicLong(1);
    private static final long TICKET_TTL_MS = 120_000;

    public GameServer(File root, int port) {
        this.root = root;
        this.port = port;
    }

    public int port() {
        return port;
    }

    public void start() throws IOException {
        http = new ServerSocket();
        http.setReuseAddress(true);
        http.bind(new InetSocketAddress("0.0.0.0", port));
        pool.execute(this::acceptLoop);
        try {
            beacon = new DatagramSocket(null);
            beacon.setReuseAddress(true);
            beacon.setBroadcast(true);
            beacon.bind(new InetSocketAddress(BEACON_PORT));
            pool.execute(this::listenBeacon);
            pool.execute(this::announceLoop);
        } catch (IOException ignored) {
            beacon = null;
        }
    }

    public void stop() {
        running = false;
        try {
            if (http != null) http.close();
        } catch (IOException ignored) {
        }
        if (beacon != null) beacon.close();
        pool.shutdownNow();
    }

    private void acceptLoop() {
        while (running) {
            try {
                Socket socket = http.accept();
                pool.execute(() -> handle(socket));
            } catch (IOException e) {
                if (running) continue;
                return;
            }
        }
    }

    private void handle(Socket socket) {
        try {
            socket.setSoTimeout(8000);
            InputStream in = socket.getInputStream();
            ByteArrayOutputStream head = new ByteArrayOutputStream();
            int prev = 0;
            while (true) {
                int b = in.read();
                if (b < 0) return;
                head.write(b);
                if (prev == '\r' && b == '\n' && head.toString(StandardCharsets.US_ASCII).contains("\r\n\r\n")) break;
                prev = b;
                if (head.size() > 65536) return;
            }
            String header = new String(head.toByteArray(), StandardCharsets.US_ASCII);
            String[] lines = header.split("\r\n");
            if (lines.length == 0) return;
            String[] req = lines[0].split(" ");
            if (req.length < 2) return;
            String method = req[0];
            String target = req[1];
            int q = target.indexOf('?');
            String path = q >= 0 ? target.substring(0, q) : target;
            String query = q >= 0 ? target.substring(q + 1) : "";
            int length = 0;
            for (String line : lines) {
                int c = line.indexOf(':');
                if (c > 0 && line.substring(0, c).trim().equalsIgnoreCase("content-length")) {
                    length = Integer.parseInt(line.substring(c + 1).trim());
                }
            }
            byte[] body = new byte[Math.max(0, Math.min(length, 1_000_000))];
            int got = 0;
            while (got < body.length) {
                int n = in.read(body, got, body.length - got);
                if (n < 0) break;
                got += n;
            }
            byte[] response;
            if ("/api/lobby".equals(path)) response = lobby(method, body);
            else if ("/api/rtc".equals(path)) response = rtc(method, query, body);
            else response = file(path);
            OutputStream out = socket.getOutputStream();
            out.write(response);
            out.flush();
        } catch (Exception ignored) {
        } finally {
            try {
                socket.close();
            } catch (IOException ignored) {
            }
        }
    }

    private byte[] lobby(String method, byte[] raw) throws Exception {
        prune();
        if ("GET".equals(method)) {
            JSONArray games = new JSONArray();
            for (Lobby lobby : lobbies.values()) {
                if (fresh(lobby.at, LOBBY_TTL_MS)) games.put(lobby.json(null));
            }
            for (Remote remote : remotes.values()) {
                if (fresh(remote.at, LOBBY_TTL_MS) && !isSelf(remote.address)) games.put(remote.json());
            }
            return json(200, new JSONObject().put("games", games).toString());
        }
        if (!"POST".equals(method)) return json(405, "{\"error\":\"method not allowed\"}");
        JSONObject msg;
        try {
            msg = new JSONObject(new String(raw, StandardCharsets.UTF_8));
        } catch (Exception e) {
            return json(400, "{\"error\":\"invalid JSON\"}");
        }
        String op = msg.optString("op", "");
        String code = msg.optString("code", "");
        if ("join".equals(op)) {
            if (!code.matches("^[a-z0-9]{4}$")) return json(400, "{\"error\":\"invalid request\"}");
            Lobby lobby = lobbies.get(code);
            if (lobby == null || !fresh(lobby.at, LOBBY_TTL_MS)) {
                return json(404, "{\"error\":\"That game is no longer on the air.\",\"private\":false}");
            }
            String err = joinError(lobby, msg.optString("password", ""));
            if (err != null) {
                return json(403, new JSONObject().put("error", err).put("private", true).toString());
            }
            if (!lobby.priv) return json(200, "{\"ok\":true,\"private\":false}");
            String ticket = issueTicket(code);
            return json(200, new JSONObject().put("ok", true).put("private", true).put("ticket", ticket).toString());
        }
        String hostId = msg.optString("hostId", "");
        if (!code.matches("^[a-z0-9]{4}$") || !hostId.matches("^[a-zA-Z0-9_-]{1,64}$")) {
            return json(400, "{\"error\":\"invalid request\"}");
        }
        if ("close".equals(op)) {
            Lobby cur = lobbies.get(code);
            if (cur != null && cur.hostId.equals(hostId)) {
                lobbies.remove(code);
                tickets.entrySet().removeIf(e -> e.getValue().code.equals(code));
            }
            return json(200, "{\"ok\":true}");
        }
        if (!"beat".equals(op)) return json(400, "{\"error\":\"invalid request\"}");
        int hunters = msg.optInt("hunters", 0);
        int props = msg.optInt("props", 0);
        int scoreLimit = msg.optInt("scoreLimit", 0);
        int players = msg.optInt("players", 0);
        int maxPlayers = msg.optInt("maxPlayers", 0);
        String area = msg.optString("area", "warehouse");
        String hostName = msg.optString("hostName", "").trim();
        if (hunters < 1 || hunters > 3 || props < 1 || props > 9 || hunters + props > 10) {
            return json(400, "{\"error\":\"too many seats\"}");
        }
        if (scoreLimit < 100 || scoreLimit > 20000 || players < 1 || players > 10 || maxPlayers < 1 || maxPlayers > 10) {
            return json(400, "{\"error\":\"invalid request\"}");
        }
        if (hostName.isEmpty() || hostName.length() > 24) return json(400, "{\"error\":\"invalid request\"}");
        if (!area.equals("home") && !area.equals("office") && !area.equals("industrial") && !area.equals("warehouse")) {
            area = "warehouse";
        }
        boolean priv = msg.optBoolean("private", false);
        String password = priv ? cleanPassword(msg.optString("password", "")) : "";
        Lobby next = new Lobby(code, hostId, hostName, hunters, props, scoreLimit, area, players, maxPlayers, priv, password, System.currentTimeMillis());
        Lobby cur = lobbies.get(code);
        if (cur == null || cur.hostId.equals(hostId)) {
            if (cur != null && (cur.priv != priv || !cur.password.equals(password))) {
                tickets.entrySet().removeIf(e -> e.getValue().code.equals(code));
            }
            lobbies.put(code, next);
        }
        return json(200, "{\"ok\":true}");
    }

    private byte[] rtc(String method, String query, byte[] raw) throws Exception {
        prune();
        if ("GET".equals(method)) {
            Map<String, String> q = query(query);
            String room = q.getOrDefault("room", "");
            String peer = q.getOrDefault("peer", "");
            String name = q.getOrDefault("name", "");
            long since = 0;
            try {
                since = Long.parseLong(q.getOrDefault("since", "0"));
            } catch (NumberFormatException ignored) {
            }
            if (!room.matches("^[a-zA-Z0-9_-]{1,64}$") || !peer.matches("^[a-zA-Z0-9_-]{1,64}$") || name.length() > 64) {
                return json(400, "{\"error\":\"invalid query\"}");
            }
            String code = roomCode(room);
            Lobby lobby = code == null ? null : lobbies.get(code);
            boolean alreadyIn = peers.containsKey(room + "\0" + peer);
            if (lobby != null && lobby.priv && fresh(lobby.at, LOBBY_TTL_MS) && !peer.equals(lobby.hostId) && !alreadyIn) {
                if (!ticketOk(code, q.getOrDefault("ticket", ""))) {
                    return json(403, "{\"error\":\"This game is private. Enter the password to join.\",\"private\":true}");
                }
            }
            peers.put(room + "\0" + peer, new Peer(room, peer, name, System.currentTimeMillis()));
            JSONArray roster = new JSONArray();
            for (Peer p : peers.values()) {
                if (p.room.equals(room) && fresh(p.at, PEER_TTL_MS)) {
                    roster.put(new JSONObject().put("id", p.id).put("name", p.name));
                }
            }
            JSONArray inbox = new JSONArray();
            List<Signal> mine = new ArrayList<>();
            for (Signal s : signals.values()) {
                if (s.room.equals(room) && s.to.equals(peer) && s.id > since && fresh(s.at, SIGNAL_TTL_MS)) mine.add(s);
            }
            mine.sort((a, b) -> Long.compare(a.id, b.id));
            int n = Math.min(200, mine.size());
            for (int i = 0; i < n; i += 1) {
                Signal s = mine.get(i);
                Object payload;
                try {
                    payload = new JSONTokener(s.payload).nextValue();
                } catch (Exception e) {
                    payload = s.payload;
                }
                inbox.put(new JSONObject().put("id", s.id).put("from", s.from).put("kind", s.kind).put("payload", payload));
            }
            return json(200, new JSONObject().put("peers", roster).put("signals", inbox).toString());
        }
        if (!"POST".equals(method)) return json(405, "{\"error\":\"method not allowed\"}");
        JSONObject msg;
        try {
            msg = new JSONObject(new String(raw, StandardCharsets.UTF_8));
        } catch (Exception e) {
            return json(400, "{\"error\":\"invalid JSON\"}");
        }
        String op = msg.optString("op", "");
        if ("leave".equals(op)) {
            String room = msg.optString("room", "");
            String peer = msg.optString("peer", "");
            peers.remove(room + "\0" + peer);
            return json(200, "{\"ok\":true}");
        }
        if (!"signal".equals(op)) return json(400, "{\"error\":\"invalid request\"}");
        String room = msg.optString("room", "");
        String from = msg.optString("from", "");
        String to = msg.optString("to", "");
        String kind = msg.optString("kind", "");
        if (!room.matches("^[a-zA-Z0-9_-]{1,64}$") || !from.matches("^[a-zA-Z0-9_-]{1,64}$") || !to.matches("^[a-zA-Z0-9_-]{1,64}$")) {
            return json(400, "{\"error\":\"invalid request\"}");
        }
        if (!kind.equals("offer") && !kind.equals("answer") && !kind.equals("ice")) {
            return json(400, "{\"error\":\"invalid request\"}");
        }
        String payload;
        try {
            payload = String.valueOf(msg.get("payload"));
        } catch (Exception e) {
            return json(400, "{\"error\":\"invalid request\"}");
        }
        if (payload.length() > 32768) return json(400, "{\"error\":\"invalid request\"}");
        long id = signalSeq.getAndIncrement();
        signals.put(id, new Signal(id, room, to, from, kind, payload, System.currentTimeMillis()));
        return json(200, "{\"ok\":true}");
    }

    private byte[] file(String path) {
        try {
            String rel = path.startsWith("/") ? path.substring(1) : path;
            rel = rel.replace('\\', '/');
            if (rel.contains("..")) return json(403, "{\"error\":\"forbidden\"}");
            File base = root.getCanonicalFile();
            File target = rel.isEmpty() ? new File(base, "index.html") : new File(base, rel);
            File canon = target.getCanonicalFile();
            if (!canon.getPath().startsWith(base.getPath() + File.separator) && !canon.equals(base)) return json(403, "{\"error\":\"forbidden\"}");
            if (canon.isDirectory()) canon = new File(canon, "index.html");
            if (!canon.isFile()) canon = new File(base, "index.html");
            if (!canon.isFile()) return json(404, "{\"error\":\"missing\"}");
            byte[] bytes = read(canon);
            String type = mime(canon.getName());
            String cache = canon.getName().equals("index.html") ? "no-store" : "public, max-age=31536000";
            return raw(200, type, cache, bytes);
        } catch (IOException e) {
            return json(500, "{\"error\":\"file\"}");
        }
    }

    private void announceLoop() {
        while (running && beacon != null) {
            try {
                Thread.sleep(1000);
                prune();
                for (Lobby lobby : lobbies.values()) {
                    if (!fresh(lobby.at, LOBBY_TTL_MS)) continue;
                    String name = lobby.hostName.replace('\t', ' ').replace('\n', ' ');
                    String line = "SL1\t" + port + "\t" + lobby.code + "\t" + name + "\t" + lobby.hunters + "\t" + lobby.props
                            + "\t" + lobby.scoreLimit + "\t" + lobby.area + "\t" + lobby.players + "\t" + lobby.maxPlayers
                            + "\t" + (lobby.priv ? "1" : "0");
                    byte[] data = line.getBytes(StandardCharsets.UTF_8);
                    DatagramPacket packet = new DatagramPacket(data, data.length, InetAddress.getByName("255.255.255.255"), BEACON_PORT);
                    beacon.send(packet);
                }
            } catch (Exception ignored) {
            }
        }
    }

    private void listenBeacon() {
        byte[] buf = new byte[1024];
        while (running && beacon != null) {
            try {
                DatagramPacket packet = new DatagramPacket(buf, buf.length);
                beacon.receive(packet);
                String line = new String(packet.getData(), packet.getOffset(), packet.getLength(), StandardCharsets.UTF_8);
                String[] p = line.split("\t");
                if ((p.length != 10 && p.length != 11) || !"SL1".equals(p[0])) continue;
                int httpPort = Integer.parseInt(p[1]);
                if (!p[2].matches("^[a-z0-9]{4}$")) continue;
                InetAddress from = packet.getAddress();
                if (isSelf(from)) continue;
                remotes.put(from.getHostAddress() + ":" + httpPort + "/" + p[2], new Remote(
                        from, httpPort, p[2], p[3], Integer.parseInt(p[4]), Integer.parseInt(p[5]),
                        Integer.parseInt(p[6]), p[7], Integer.parseInt(p[8]), Integer.parseInt(p[9]),
                        p.length == 11 && "1".equals(p[10]), System.currentTimeMillis()));
            } catch (Exception ignored) {
            }
        }
    }

    private void prune() {
        long now = System.currentTimeMillis();
        lobbies.values().removeIf(l -> now - l.at > LOBBY_TTL_MS);
        peers.values().removeIf(p -> now - p.at > PEER_TTL_MS);
        signals.values().removeIf(s -> now - s.at > SIGNAL_TTL_MS);
        remotes.values().removeIf(r -> now - r.at > LOBBY_TTL_MS);
        tickets.values().removeIf(t -> now - t.at > TICKET_TTL_MS);
    }

    private static String cleanPassword(String raw) {
        String cleaned = raw == null ? "" : raw.replaceAll("\\s+", " ").trim();
        return cleaned.length() > 32 ? cleaned.substring(0, 32) : cleaned;
    }

    private static String roomCode(String room) {
        if (room != null && room.matches("^sl-[a-z0-9]{4}$")) return room.substring(3);
        return null;
    }

    private String issueTicket(String code) {
        String ticket = Long.toHexString(System.nanoTime()) + Long.toHexString(signalSeq.getAndIncrement());
        tickets.put(ticket, new Ticket(code, System.currentTimeMillis()));
        return ticket;
    }

    private boolean ticketOk(String code, String ticket) {
        if (ticket == null || ticket.isEmpty()) return false;
        Ticket row = tickets.get(ticket);
        if (row == null || !row.code.equals(code) || !fresh(row.at, TICKET_TTL_MS)) return false;
        row.at = System.currentTimeMillis();
        return true;
    }

    private static String joinError(Lobby lobby, String password) {
        if (!lobby.priv) return null;
        String expected = cleanPassword(lobby.password);
        String given = cleanPassword(password);
        if (expected.isEmpty()) return "This game is private, but the host has not set a password yet.";
        if (given.isEmpty()) return "This game is private. Enter the password to join.";
        if (!given.equals(expected)) return "That password is wrong.";
        return null;
    }

    private static boolean fresh(long at, long ttl) {
        return System.currentTimeMillis() - at <= ttl;
    }

    private static boolean isSelf(InetAddress address) {
        if (address.isAnyLocalAddress() || address.isLoopbackAddress()) return true;
        try {
            Enumeration<NetworkInterface> ifs = NetworkInterface.getNetworkInterfaces();
            while (ifs.hasMoreElements()) {
                Enumeration<InetAddress> addrs = ifs.nextElement().getInetAddresses();
                while (addrs.hasMoreElements()) {
                    InetAddress local = addrs.nextElement();
                    if (local instanceof Inet4Address && local.equals(address)) return true;
                }
            }
        } catch (SocketException ignored) {
        }
        return false;
    }

    private static Map<String, String> query(String query) {
        Map<String, String> out = new ConcurrentHashMap<>();
        if (query == null || query.isEmpty()) return out;
        for (String part : query.split("&")) {
            int eq = part.indexOf('=');
            String key = eq >= 0 ? part.substring(0, eq) : part;
            String value = eq >= 0 ? part.substring(eq + 1) : "";
            out.put(decode(key), decode(value));
        }
        return out;
    }

    private static String decode(String s) {
        try {
            return java.net.URLDecoder.decode(s, "UTF-8");
        } catch (Exception e) {
            return s;
        }
    }

    private static byte[] read(File file) throws IOException {
        try (InputStream in = new FileInputStream(file); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }

    private static String mime(String name) {
        String n = name.toLowerCase();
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

    private static byte[] json(int status, String body) {
        return raw(status, "application/json; charset=utf-8", "no-store", body.getBytes(StandardCharsets.UTF_8));
    }

    private static byte[] raw(int status, String type, String cache, byte[] body) {
        String head = "HTTP/1.1 " + status + " " + reason(status) + "\r\n"
                + "Content-Type: " + type + "\r\n"
                + "Content-Length: " + body.length + "\r\n"
                + "Cache-Control: " + cache + "\r\n"
                + "Connection: close\r\n\r\n";
        byte[] prefix = head.getBytes(StandardCharsets.US_ASCII);
        byte[] all = new byte[prefix.length + body.length];
        System.arraycopy(prefix, 0, all, 0, prefix.length);
        System.arraycopy(body, 0, all, prefix.length, body.length);
        return all;
    }

    private static String reason(int status) {
        if (status == 200) return "OK";
        if (status == 400) return "Bad Request";
        if (status == 403) return "Forbidden";
        if (status == 404) return "Not Found";
        if (status == 405) return "Method Not Allowed";
        return "Error";
    }

    private static final class Lobby {
        final String code, hostId, hostName, area;
        final int hunters, props, scoreLimit, players, maxPlayers;
        final boolean priv;
        final String password;
        final long at;

        Lobby(String code, String hostId, String hostName, int hunters, int props, int scoreLimit, String area, int players, int maxPlayers, boolean priv, String password, long at) {
            this.code = code;
            this.hostId = hostId;
            this.hostName = hostName;
            this.hunters = hunters;
            this.props = props;
            this.scoreLimit = scoreLimit;
            this.area = area;
            this.players = players;
            this.maxPlayers = maxPlayers;
            this.priv = priv;
            this.password = password;
            this.at = at;
        }

        JSONObject json(String origin) throws Exception {
            JSONObject o = new JSONObject()
                    .put("code", code)
                    .put("hostName", hostName)
                    .put("hunters", hunters)
                    .put("props", props)
                    .put("scoreLimit", scoreLimit)
                    .put("area", area)
                    .put("players", players)
                    .put("maxPlayers", maxPlayers)
                    .put("private", priv);
            if (origin != null) o.put("origin", origin);
            return o;
        }
    }

    private static final class Remote {
        final InetAddress address;
        final int httpPort;
        final String code, hostName, area;
        final int hunters, props, scoreLimit, players, maxPlayers;
        final boolean priv;
        final long at;

        Remote(InetAddress address, int httpPort, String code, String hostName, int hunters, int props, int scoreLimit, String area, int players, int maxPlayers, boolean priv, long at) {
            this.address = address;
            this.httpPort = httpPort;
            this.code = code;
            this.hostName = hostName;
            this.hunters = hunters;
            this.props = props;
            this.scoreLimit = scoreLimit;
            this.area = area;
            this.players = players;
            this.maxPlayers = maxPlayers;
            this.priv = priv;
            this.at = at;
        }

        JSONObject json() throws Exception {
            return new JSONObject()
                    .put("code", code)
                    .put("hostName", hostName)
                    .put("hunters", hunters)
                    .put("props", props)
                    .put("scoreLimit", scoreLimit)
                    .put("area", area)
                    .put("players", players)
                    .put("maxPlayers", maxPlayers)
                    .put("private", priv)
                    .put("origin", "http://" + address.getHostAddress() + ":" + httpPort);
        }
    }

    private static final class Ticket {
        final String code;
        long at;

        Ticket(String code, long at) {
            this.code = code;
            this.at = at;
        }
    }

    private static final class Peer {
        final String room, id, name;
        final long at;

        Peer(String room, String id, String name, long at) {
            this.room = room;
            this.id = id;
            this.name = name;
            this.at = at;
        }
    }

    private static final class Signal {
        final long id;
        final String room, to, from, kind, payload;
        final long at;

        Signal(long id, String room, String to, String from, String kind, String payload, long at) {
            this.id = id;
            this.room = room;
            this.to = to;
            this.from = from;
            this.kind = kind;
            this.payload = payload;
            this.at = at;
        }
    }
}
