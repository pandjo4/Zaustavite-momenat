const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" }, maxHttpBufferSize: 2e6 });
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_req, res) => res.json({ ok: true }));

const rooms = new Map();
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function cleanName(n) {
  return String(n || "").replace(/\s+/g, " ").trim().slice(0, 18) || "Igrač";
}

function makeCode() {
  let code;
  do {
    code = Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
  } while (rooms.has(code));
  return code;
}

function safePlayer(player) {
  return {
    id: player.id,
    name: player.name,
    score: player.score,
    submitted: Boolean(player.submitted),
    color: player.color || null,
    similarity: player.similarity ?? null,
    gained: player.gained || 0
  };
}

function resultPlayer(player) {
  return { ...safePlayer(player), photo: player.photo || null };
}

function roomSnapshot(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    status: room.status,
    round: room.round,
    totalRounds: room.totalRounds,
    seconds: room.seconds,
    target: room.target,
    players: [...room.players.values()].map(safePlayer),
    deadline: room.deadline,
    startIn: room.startsAt ? Math.max(0, room.startsAt - Date.now()) : 0,
    remaining: room.deadline ? Math.max(0, room.deadline - Date.now()) : 0
  };
}

function emitRoom(room) {
  io.to(room.code).emit("room:update", roomSnapshot(room));
}

function finishRound(room) {
  if (room.status !== "playing") return;
  room.status = "results";
  if (room.timer) clearTimeout(room.timer);
  room.timer = null;
  const ranking = [...room.players.values()]
    .filter(p => p.submitted)
    .sort((a, b) => (b.similarity || 0) - (a.similarity || 0));
  const bonus = [20, 10, 5];
  ranking.forEach((p, i) => {
    p.gained = Math.round(p.similarity || 0) + (bonus[i] || 0);
    p.score += p.gained;
  });
  io.to(room.code).emit("round:results", {
    round: room.round,
    target: room.target,
    ranking: ranking.map((p, i) => ({ ...resultPlayer(p), place: i + 1 })),
    players: [...room.players.values()].map(safePlayer),
    totalRounds: room.totalRounds
  });
  emitRoom(room);
}

function startRound(room) {
  if (room.timer) clearTimeout(room.timer);
  room.round += 1;
  room.status = "playing";
  room.target = randomColor();
  room.startsAt = Date.now() + 4000;
  room.deadline = room.startsAt + room.seconds * 1000;
  for (const p of room.players.values()) {
    p.gained = 0;
    p.submitted = false;
    p.photo = null;
    p.color = null;
    p.similarity = null;
  }
  emitRoom(room);
  room.timer = setTimeout(() => finishRound(room), room.deadline - Date.now() + 1500);
}

function randomColor() {
  // Keep colors away from near-black and near-white while covering the full hue wheel.
  const h = Math.floor(Math.random() * 360);
  const s = 48 + Math.floor(Math.random() * 43);
  const l = 31 + Math.floor(Math.random() * 39);
  return { h, s, l, hex: hslToHex(h, s, l) };
}

function hslToHex(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => {
    const c = l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return Math.round(255 * c).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
}

io.on("connection", socket => {
  socket.on("room:create", ({ name, seconds, rounds }, cb = () => {}) => {
    const code = makeCode();
    const player = {
      id: socket.id,
      name: cleanName(name),
      score: 0, submitted: false, photo: null, color: null, similarity: null
    };
    const room = {
      code, hostId: socket.id, players: new Map([[socket.id, player]]),
      status: "lobby", round: 0,
      totalRounds: Math.max(1, Math.min(10, Number(rounds) || 5)),
      seconds: Math.max(20, Math.min(180, Number(seconds) || 60)),
      target: null, deadline: null, timer: null
    };
    rooms.set(code, room);
    socket.join(code);
    cb({ ok: true, code, room: roomSnapshot(room) });
    emitRoom(room);
  });

  socket.on("room:join", ({ code, name }, cb = () => {}) => {
    code = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
    const room = rooms.get(code);
    if (!room) return cb({ ok: false, error: "Soba nije pronađena. Provjeri kod." });
    if (room.status !== "lobby") return cb({ ok: false, error: "Igra je već počela." });
    if (room.players.size >= 12) return cb({ ok: false, error: "Soba je puna (maksimalno 12 igrača)." });
    const player = {
      id: socket.id, name: cleanName(name),
      score: 0, submitted: false, photo: null, color: null, similarity: null
    };
    room.players.set(socket.id, player);
    socket.join(code);
    cb({ ok: true, room: roomSnapshot(room) });
    emitRoom(room);
  });

  socket.on("room:start", ({ code }, cb = () => {}) => {
    const room = rooms.get(String(code || "").toUpperCase());
    if (!room || room.hostId !== socket.id) return cb({ ok: false, error: "Samo domaćin može pokrenuti igru." });
    if (room.status !== "lobby") return cb({ ok: false, error: "Igra je već počela." });
    if (room.players.size < 1) return cb({ ok: false, error: "Nema igrača." });
    startRound(room);
    cb({ ok: true });
  });

  socket.on("round:submit", ({ code, similarity, photo, color }, cb = () => {}) => {
    const room = rooms.get(String(code || "").toUpperCase());
    if (!room || room.status !== "playing") return cb({ ok: false, error: "Runda nije aktivna." });
    const player = room.players.get(socket.id);
    if (!player || player.submitted) return cb({ ok: false, error: "Već si predao fotografiju." });
    if (Date.now() > room.deadline + 1200) return cb({ ok: false, error: "Vrijeme je isteklo." });
    const score = Math.max(0, Math.min(100, Number(similarity) || 0));
    player.submitted = true;
    player.similarity = score;
    player.photo = typeof photo === "string" && photo.length < 900000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo) ? photo : null;
    player.color = /^#[0-9A-Fa-f]{6}$/.test(String(color || "")) ? String(color).toUpperCase() : "";
    cb({ ok: true });
    emitRoom(room);
    if ([...room.players.values()].every(p => p.submitted)) finishRound(room);
  });

  socket.on("round:next", ({ code }, cb = () => {}) => {
    const room = rooms.get(String(code || "").toUpperCase());
    if (!room || room.hostId !== socket.id) return cb({ ok: false, error: "Samo domaćin može nastaviti." });
    if (room.status !== "results") return cb({ ok: false, error: "Runda još traje." });
    if (room.round >= room.totalRounds) {
      room.status = "finished";
      emitRoom(room);
      io.to(room.code).emit("game:finished", {
        players: [...room.players.values()].map(safePlayer).sort((a, b) => b.score - a.score)
      });
      return cb({ ok: true, finished: true });
    }
    startRound(room);
    cb({ ok: true });
  });

  socket.on("room:reset", ({ code }, cb = () => {}) => {
    const room = rooms.get(String(code || "").toUpperCase());
    if (!room || room.hostId !== socket.id) return cb({ ok: false, error: "Samo domaćin može pokrenuti novu igru." });
    if (room.status !== "finished") return cb({ ok: false, error: "Igra još traje." });
    if (room.timer) clearTimeout(room.timer);
    room.timer = null; room.status = "lobby"; room.round = 0; room.target = null; room.deadline = null; room.startsAt = null;
    for (const p of room.players.values()) { p.score = 0; p.gained = 0; p.submitted = false; p.photo = null; p.color = null; p.similarity = null; }
    emitRoom(room);
    cb({ ok: true });
  });

  function leave(code) {
    const room = rooms.get(code);
    if (!room || !room.players.has(socket.id)) return;
    room.players.delete(socket.id);
    socket.leave(code);
    if (room.players.size === 0) {
      if (room.timer) clearTimeout(room.timer);
      rooms.delete(code);
      return;
    }
    if (room.hostId === socket.id) room.hostId = room.players.keys().next().value;
    emitRoom(room);
    if (room.status === "playing" && [...room.players.values()].every(p => p.submitted)) finishRound(room);
  }

  socket.on("room:leave", ({ code }) => leave(String(code || "").toUpperCase()));

  socket.on("disconnect", () => {
    for (const code of [...rooms.keys()]) leave(code);
  });
});

server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
