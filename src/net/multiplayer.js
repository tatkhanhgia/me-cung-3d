// =============================================================================
// Mê Cung 3D — Browser WebSocket Multiplayer Client
// =============================================================================

export class MultiplayerClient {
  constructor(handlers = {}) {
    this.h = handlers;
    this.ws = null;
    this.selfId = null;
    this.room = null;
    this.connected = false;
    this.lastPoseSent = 0;
  }

  getServerUrl() {
    const loc = window.location;
    if (loc.hostname === 'localhost' || loc.hostname === '127.0.0.1') {
      return 'ws://127.0.0.1:4200';
    }
    const proto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${loc.host}/me-cung-3d-ws/`;
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const url = this.getServerUrl();
      let settled = false;
      const ws = new WebSocket(url);
      this.ws = ws;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { ws.close(); } catch {}
          reject(new Error('Không thể kết nối máy chủ phòng chơi.'));
        }
      }, 7000);

      ws.onopen = () => {
        clearTimeout(timer);
        this.connected = true;
        this.h.onConnectionChange?.('connected');
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        this._handleMessage(msg);
      };

      ws.onerror = () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(new Error('Lỗi kết nối WebSocket phòng chơi.'));
        }
      };

      ws.onclose = () => {
        clearTimeout(timer);
        const wasConnected = this.connected;
        this.connected = false;
        this.ws = null;
        if (wasConnected && this.room) {
          this.room = null;
          this.h.onConnectionChange?.('disconnected');
        }
      };
    });
  }

  _send(msg) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  _handleMessage(msg) {
    switch (msg.type) {
      case 'welcome':
        this.selfId = msg.playerId;
        break;
      case 'room_joined':
        this.selfId = msg.selfId || this.selfId;
        this.room = msg.room;
        this.h.onRoomJoined?.(msg.room, this.selfId);
        break;
      case 'room_state':
        this.room = msg.room;
        this.h.onRoomState?.(msg.room);
        break;
      case 'countdown':
        this.h.onCountdown?.(msg.value, msg.levelId, msg.seed);
        break;
      case 'match_start':
        this.h.onMatchStart?.(msg);
        break;
      case 'return_lobby':
        this.room = msg.room;
        this.h.onReturnLobby?.(msg.room);
        break;
      case 'player_pose':
        this.h.onPlayerPose?.(msg);
        break;
      case 'player_left':
        this.h.onPlayerLeft?.(msg.playerId);
        break;
      case 'spray_placed':
        this.h.onRemoteSprayPlaced?.(msg.spray);
        break;
      case 'spray_erased':
        this.h.onRemoteSprayErased?.(msg.id);
        break;
      case 'chat_message':
        this.h.onChatMessage?.(msg);
        break;
      case 'error':
        this.h.onError?.(msg.message);
        break;
    }
  }

  async createRoom(name, levelId = 1) {
    await this.connect();
    this._send({ type: 'create_room', name, levelId });
  }

  async joinRoom(code, name) {
    await this.connect();
    this._send({ type: 'join_room', code, name });
  }

  leaveRoom() {
    this._send({ type: 'leave_room' });
    this.room = null;
  }

  setLevel(levelId) {
    this._send({ type: 'set_level', levelId });
  }

  toggleReady() {
    this._send({ type: 'toggle_ready' });
  }

  requestRematch() {
    this._send({ type: 'rematch' });
  }

  sendPose(x, y, z, yaw) {
    if (!this.room || !this.connected) return;
    const now = performance.now();
    if (now - this.lastPoseSent < 50) return; // 20 Hz throttle
    this.lastPoseSent = now;
    this._send({
      type: 'pose',
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      z: Math.round(z * 100) / 100,
      yaw: Math.round(yaw * 1000) / 1000,
    });
  }

  sendSprayPlace(record, spraysUsed) {
    if (!this.room || !this.connected) return;
    this._send({
      type: 'spray_place',
      id: record.id,
      sprayId: record.sprayId,
      arrowDir: record.arrowDir || 'right',
      x: record.x,
      y: record.y,
      z: record.z,
      nx: record.nx,
      ny: record.ny,
      nz: record.nz,
      spraysUsed,
    });
  }

  sendSprayErase(id) {
    if (!this.room || !this.connected) return;
    this._send({ type: 'spray_erase', id });
  }

  sendFinish(elapsedMs, spraysUsed) {
    if (!this.room || !this.connected) return;
    this._send({ type: 'player_finish', elapsedMs: Math.round(elapsedMs), spraysUsed });
  }

  sendChat(text) {
    if (!this.room || !this.connected) return;
    this._send({ type: 'chat', text });
  }

  isInRoom() {
    return Boolean(this.room);
  }

  isHost() {
    return Boolean(this.room && this.room.hostId === this.selfId);
  }
}
