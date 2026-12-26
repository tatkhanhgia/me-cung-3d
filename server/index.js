// =============================================================================
// Mê Cung 3D — Real-Time Multiplayer Room Server (WebSocket, max 4 players)
// =============================================================================

import http from 'node:http';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 4200);
const MAX_PLAYERS = 4;
const PLAYER_COLORS = ['#38bdf8', '#f43f5e', '#facc15', '#a855f7'];
const SEED_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const rooms = new Map(); // code -> Room

function randomSeed() {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += SEED_CHARS[Math.floor(Math.random() * SEED_CHARS.length)];
  }
  return out;
}

function generateRoomCode() {
  for (let attempt = 0; attempt < 50; attempt++) {
    const code = String(100000 + Math.floor(Math.random() * 900000));
    if (!rooms.has(code)) return code;
  }
  return String(Date.now()).slice(-6);
}

function sanitizeName(raw) {
  const s = String(raw || '').trim().slice(0, 20);
  return s || 'Người chơi';
}

function sanitizeChat(raw) {
  return String(raw || '').trim().slice(0, 120);
}

function send(ws, msg) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcast(room, msg, excludeId = null) {
  const payload = JSON.stringify(msg);
  for (const p of room.players.values()) {
    if (p.id !== excludeId && p.ws.readyState === 1) {
      p.ws.send(payload);
    }
  }
}

function serializeRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    levelId: room.levelId,
    seed: room.seed,
    phase: room.phase, // 'lobby' | 'countdown' | 'playing' | 'finished'
    startedAt: room.startedAt,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      ready: p.ready,
      finished: p.finished,
      finishTimeMs: p.finishTimeMs,
      spraysUsed: p.spraysUsed,
      rank: p.rank,
    })),
  };
}

function broadcastRoomState(room) {
  broadcast(room, { type: 'room_state', room: serializeRoom(room) });
}

function pickAvailableColor(room) {
  const used = new Set(Array.from(room.players.values()).map((p) => p.color));
  for (const c of PLAYER_COLORS) {
    if (!used.has(c)) return c;
  }
  return PLAYER_COLORS[room.players.size % PLAYER_COLORS.length];
}

function clearCountdown(room) {
  if (room.countdownTimer) {
    clearInterval(room.countdownTimer);
    room.countdownTimer = null;
  }
}

function startCountdown(room) {
  if (room.phase !== 'lobby') return;
  room.phase = 'countdown';
  room.seed = randomSeed();
  room.sprays = [];
  room.finishOrder = [];
  for (const p of room.players.values()) {
    p.finished = false;
    p.finishTimeMs = null;
    p.spraysUsed = 0;
    p.rank = null;
  }

  let count = 3;
  broadcastRoomState(room);
  broadcast(room, { type: 'countdown', value: count, levelId: room.levelId, seed: room.seed });

  room.countdownTimer = setInterval(() => {
    count--;
    if (count > 0) {
      broadcast(room, { type: 'countdown', value: count, levelId: room.levelId, seed: room.seed });
    } else {
      clearCountdown(room);
      room.phase = 'playing';
      room.startedAt = Date.now();
      broadcastRoomState(room);
      broadcast(room, {
        type: 'match_start',
        levelId: room.levelId,
        seed: room.seed,
        startedAt: room.startedAt,
      });
    }
  }, 1000);
}

function leaveRoom(client) {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;

  room.players.delete(client.id);
  broadcast(room, { type: 'player_left', playerId: client.id });

  if (room.players.size === 0) {
    clearCountdown(room);
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === client.id) {
    const nextHost = room.players.values().next().value;
    room.hostId = nextHost.id;
    nextHost.ready = true;
  }

  if (room.phase === 'countdown') {
    clearCountdown(room);
    room.phase = 'lobby';
  }

  room.lastActive = Date.now();
  broadcastRoomState(room);
}

// HTTP healthcheck server
const server = http.createServer((req, res) => {
  if (req.url === '/health' || req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        service: 'me-cung-3d-mp',
        rooms: rooms.size,
      })
    );
    return;
  }
  res.writeHead(404);
  res.end('Not Found');
});

const wss = new WebSocketServer({ server });

let nextPlayerId = 1;

wss.on('connection', (ws) => {
  const client = {
    id: `p_${nextPlayerId++}_${Math.random().toString(36).slice(2, 6)}`,
    ws,
    roomCode: null,
    name: 'Người chơi',
    alive: true,
  };

  send(ws, { type: 'welcome', playerId: client.id });

  ws.on('pong', () => {
    client.alive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }

    switch (msg.type) {
      case 'create_room': {
        leaveRoom(client);
        const code = generateRoomCode();
        const levelId = Math.max(1, Math.min(6, Number(msg.levelId) || 1));
        client.name = sanitizeName(msg.name);

        const room = {
          code,
          hostId: client.id,
          levelId,
          seed: randomSeed(),
          phase: 'lobby',
          startedAt: null,
          countdownTimer: null,
          sprays: [],
          finishOrder: [],
          lastActive: Date.now(),
          players: new Map(),
        };

        room.players.set(client.id, {
          id: client.id,
          ws,
          name: client.name,
          color: PLAYER_COLORS[0],
          ready: false,
          finished: false,
          finishTimeMs: null,
          spraysUsed: 0,
          rank: null,
          x: 0,
          y: 1.68,
          z: 0,
          yaw: 0,
        });

        rooms.set(code, room);
        client.roomCode = code;
        send(ws, { type: 'room_joined', room: serializeRoom(room), selfId: client.id });
        break;
      }

      case 'join_room': {
        const code = String(msg.code || '').replace(/\D/g, '').slice(0, 6);
        const room = rooms.get(code);
        if (!room) {
          send(ws, { type: 'error', message: `Không tìm thấy phòng #${code || '------'}.` });
          return;
        }
        if (room.players.size >= MAX_PLAYERS) {
          send(ws, { type: 'error', message: 'Phòng đã đầy (tối đa 4 người).' });
          return;
        }
        if (room.phase === 'playing' || room.phase === 'countdown') {
          send(ws, { type: 'error', message: 'Phòng đang trong ván chơi, vui lòng chờ ván mới.' });
          return;
        }

        leaveRoom(client);
        client.name = sanitizeName(msg.name);
        client.roomCode = code;
        room.lastActive = Date.now();

        room.players.set(client.id, {
          id: client.id,
          ws,
          name: client.name,
          color: pickAvailableColor(room),
          ready: false,
          finished: false,
          finishTimeMs: null,
          spraysUsed: 0,
          rank: null,
          x: 0,
          y: 1.68,
          z: 0,
          yaw: 0,
        });

        send(ws, { type: 'room_joined', room: serializeRoom(room), selfId: client.id });
        broadcastRoomState(room);
        break;
      }

      case 'leave_room': {
        leaveRoom(client);
        break;
      }

      case 'set_level': {
        const room = rooms.get(client.roomCode);
        if (!room || room.hostId !== client.id || room.phase !== 'lobby') return;
        room.levelId = Math.max(1, Math.min(6, Number(msg.levelId) || 1));
        room.lastActive = Date.now();
        broadcastRoomState(room);
        break;
      }

      case 'toggle_ready': {
        const room = rooms.get(client.roomCode);
        if (!room || room.phase !== 'lobby') return;
        const player = room.players.get(client.id);
        if (!player) return;
        player.ready = !player.ready;
        room.lastActive = Date.now();
        broadcastRoomState(room);

        // Auto-start countdown when all players are ready (works for 1–4 players)
        const allReady = Array.from(room.players.values()).every((p) => p.ready);
        if (allReady && room.players.size >= 1) {
          startCountdown(room);
        }
        break;
      }

      case 'rematch': {
        const room = rooms.get(client.roomCode);
        if (!room || room.hostId !== client.id) return;
        clearCountdown(room);
        room.phase = 'lobby';
        for (const p of room.players.values()) {
          p.ready = false;
          p.finished = false;
          p.finishTimeMs = null;
          p.spraysUsed = 0;
          p.rank = null;
        }
        room.lastActive = Date.now();
        broadcast(room, { type: 'return_lobby', room: serializeRoom(room) });
        break;
      }

      case 'pose': {
        const room = rooms.get(client.roomCode);
        if (!room || room.phase !== 'playing') return;
        const player = room.players.get(client.id);
        if (!player) return;
        player.x = Number(msg.x) || 0;
        player.y = Number(msg.y) || 1.68;
        player.z = Number(msg.z) || 0;
        player.yaw = Number(msg.yaw) || 0;
        broadcast(
          room,
          {
            type: 'player_pose',
            playerId: client.id,
            x: player.x,
            y: player.y,
            z: player.z,
            yaw: player.yaw,
          },
          client.id
        );
        break;
      }

      case 'spray_place': {
        const room = rooms.get(client.roomCode);
        if (!room || room.phase !== 'playing') return;
        const player = room.players.get(client.id);
        if (!player) return;
        player.spraysUsed = Number(msg.spraysUsed) || player.spraysUsed + 1;
        const spray = {
          id: String(msg.id || ''),
          playerId: client.id,
          playerName: player.name,
          sprayId: String(msg.sprayId || 'check'),
          arrowDir: msg.arrowDir || 'right',
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 1.6,
          z: Number(msg.z) || 0,
          nx: Number(msg.nx) || 0,
          ny: Number(msg.ny) || 0,
          nz: Number(msg.nz) || 1,
        };
        room.sprays.push(spray);
        broadcast(room, { type: 'spray_placed', spray }, client.id);
        break;
      }

      case 'spray_erase': {
        const room = rooms.get(client.roomCode);
        if (!room || room.phase !== 'playing') return;
        const id = String(msg.id || '');
        room.sprays = room.sprays.filter((s) => s.id !== id);
        broadcast(room, { type: 'spray_erased', id }, client.id);
        break;
      }

      case 'player_finish': {
        const room = rooms.get(client.roomCode);
        if (!room || room.phase !== 'playing') return;
        const player = room.players.get(client.id);
        if (!player || player.finished) return;

        player.finished = true;
        player.finishTimeMs = Math.max(0, Number(msg.elapsedMs) || Date.now() - (room.startedAt || Date.now()));
        player.spraysUsed = Number(msg.spraysUsed) || 0;
        room.finishOrder.push(client.id);
        player.rank = room.finishOrder.length;
        room.lastActive = Date.now();

        broadcast(room, {
          type: 'chat_message',
          system: true,
          text: `🏁 ${player.name} đã về đích hạng #${player.rank}!`,
        });

        const allDone = Array.from(room.players.values()).every((p) => p.finished);
        if (allDone) {
          room.phase = 'finished';
        }
        broadcastRoomState(room);
        break;
      }

      case 'chat': {
        const room = rooms.get(client.roomCode);
        if (!room) return;
        const player = room.players.get(client.id);
        const text = sanitizeChat(msg.text);
        if (!player || !text) return;
        room.lastActive = Date.now();
        broadcast(room, {
          type: 'chat_message',
          playerId: client.id,
          name: player.name,
          color: player.color,
          text,
        });
        break;
      }
    }
  });

  ws.on('close', () => {
    leaveRoom(client);
  });
});

// Heartbeat & stale room cleanup
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.readyState === 1) ws.ping();
  }
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [code, room] of rooms.entries()) {
    if (room.players.size === 0 || room.lastActive < cutoff) {
      clearCountdown(room);
      rooms.delete(code);
    }
  }
}, 25000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[me-cung-3d-mp] WebSocket server listening on :${PORT}`);
});
