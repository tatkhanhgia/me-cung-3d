// =============================================================================
// Mê Cung 3D — Main Application Controller
// =============================================================================

import './style.css';
import {
  LEVELS,
  SPRAYS,
  computeScore,
  formatTime,
  generateRandomSeed,
} from './config.js';
import { generateMaze } from './maze/generator.js';
import { MazeEngine3D } from './engine/renderer3d.js';
import { SoundEngine } from './audio/sound.js';
import { RevealMapCanvas } from './ui/revealMap.js';
import { PortalBridge } from './sdk/portal.js';
import { MultiplayerClient } from './net/multiplayer.js';

const $ = (id) => document.getElementById(id);

const state = {
  selectedLevelId: 1,
  currentSeed: generateRandomSeed(),
  currentMaze: null,
  currentIsFreshSeed: true,
  activeLbLevelId: 1,
  toastTimer: null,
};

const sound = new SoundEngine();
const portal = new PortalBridge();
const revealMap = new RevealMapCanvas($('revealCanvas'), $('revealTooltip'));

const engine = new MazeEngine3D($('gameCanvas'), {
  onTick(elapsedMs) {
    $('hudTimeV').textContent = formatTime(elapsedMs);
  },
  onSprayChange({ activeSprayIdx, activeSpray, arrowDir, spraysUsed, maxSprays }) {
    $('hudSpraysV').textContent = `${spraysUsed} / ${maxSprays}`;
    document.querySelectorAll('.spray-slot').forEach((el, idx) => {
      el.classList.toggle('active', idx === activeSprayIdx);
    });
    const aimEl = $('aimDirection');
    const touchDirBtn = $('btnTouchDir');
    if (activeSpray.directional) {
      aimEl.textContent = `${arrowDir.label} (Q)`;
      aimEl.classList.remove('hidden');
      touchDirBtn.classList.remove('hidden');
    } else {
      aimEl.classList.add('hidden');
      touchDirBtn.classList.add('hidden');
    }
  },
  onSprayPlaced(record) {
    sound.playSpray();
    if (mp.isInRoom()) {
      mp.sendSprayPlace(record, engine.spraysUsed);
    }
  },
  onSprayErased(recordId) {
    sound.playErase();
    if (mp.isInRoom() && recordId) {
      mp.sendSprayErase(recordId);
    }
  },
  onPoseTick(x, y, z, yaw) {
    if (mp.isInRoom()) {
      mp.sendPose(x, y, z, yaw);
    }
  },
  onFootstep(sprint) {
    sound.playFootstep(sprint);
  },
  onToast(msg, kind = 'info') {
    showToast(msg, kind);
  },
  onPointerLockChange(locked) {
    $('hudLockHint').classList.toggle('hidden', locked);
  },
  onTogglePause() {
    if ($('settingsModal').classList.contains('hidden')) {
      openSettings(true);
    } else {
      closeSettings();
    }
  },
  async onVictory(result) {
    sound.playVictory();
    if (mp.isInRoom()) {
      mp.sendFinish(result.elapsedMs, result.spraysUsed);
    }
    await handleVictory(result);
  },
});

const mp = new MultiplayerClient({
  onConnectionChange(status) {
    if (status === 'disconnected') {
      showRoomError('Mất kết nối tới máy chủ phòng chơi.');
      exitMultiplayerUI();
    }
  },
  onError(message) {
    showRoomError(message);
  },
  onRoomJoined(room) {
    hideRoomError();
    showLobbyUI(room);
  },
  onRoomState(room) {
    renderLobby(room);
    renderOnlinePlayers(room);
    if (engine.playing) {
      engine.syncRemoteRoster(room.players, mp.selfId);
    }
    if (!$('winModal').classList.contains('hidden')) {
      renderWinPodium(room);
    }
  },
  onCountdown(value, levelId, seed) {
    const lvl = LEVELS.find((l) => l.id === levelId) || LEVELS[0];
    $('countdownSub').textContent = `LEVEL ${lvl.id}: ${lvl.name.toUpperCase()} · SEED #${seed}`;
    $('countdownNum').textContent = String(value);
    $('roomCountdown').classList.remove('hidden');
  },
  onMatchStart({ levelId, seed }) {
    $('roomCountdown').classList.add('hidden');
    startGame(levelId, seed, true);
    if (mp.room) {
      engine.syncRemoteRoster(mp.room.players, mp.selfId);
      renderOnlinePlayers(mp.room);
    }
    $('chatMessages').innerHTML = '';
    appendChatLine({ system: true, text: '🏁 Ván đấu bắt đầu! Hãy tìm lối thoát nhanh nhất!' });
  },
  onReturnLobby(room) {
    engine.stop();
    $('hudLayer').classList.add('hidden');
    $('touchLayer').classList.add('hidden');
    $('winModal').classList.add('hidden');
    $('settingsModal').classList.add('hidden');
    $('homeScreen').classList.remove('hidden');
    showLobbyUI(room);
  },
  onPlayerPose({ playerId, x, z, yaw }) {
    engine.updateRemotePose(playerId, x, z, yaw);
  },
  onPlayerLeft(playerId) {
    engine.removeRemotePlayer(playerId);
  },
  onRemoteSprayPlaced(spray) {
    engine.addRemoteSpray(spray);
  },
  onRemoteSprayErased(id) {
    engine.removeRemoteSpray(id);
  },
  onChatMessage(msg) {
    appendChatLine(msg);
  },
});

// -----------------------------------------------------------------------------
// UI HELPERS
// -----------------------------------------------------------------------------
function showToast(msg, kind = 'info') {
  const el = $('hudToast');
  el.textContent = msg;
  el.className = `hud-toast ${kind === 'warn' ? 'warn' : ''}`;
  el.classList.remove('hidden');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
}

function getSelectedLevel() {
  return LEVELS.find((l) => l.id === state.selectedLevelId) || LEVELS[0];
}

function applyTheme(theme) {
  const t = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', t);
  $('btnThemeToggle').textContent = t === 'light' ? '☀ Sáng' : '🌙 Tối';
  portal.save.settings.theme = t;
}

function renderLevelGrid() {
  const grid = $('levelGrid');
  grid.innerHTML = '';
  for (const lvl of LEVELS) {
    const best = portal.save.bestByLevel[lvl.id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `level-card ${lvl.id === state.selectedLevelId ? 'active' : ''}`;
    btn.innerHTML = `
      <div class="level-card-top">
        <span class="level-num">LEVEL ${lvl.id}</span>
        <span class="level-badge">${lvl.badge}</span>
      </div>
      <div class="level-name">${lvl.name}</div>
      <div class="level-desc">${lvl.shortDesc}</div>
      <div class="level-best">${best ? `⏱ Kỷ lục: ${formatTime(best.timeMs)}` : 'Chưa chinh phục'}</div>
    `;
    btn.addEventListener('click', () => {
      state.selectedLevelId = lvl.id;
      renderLevelGrid();
      updateHomeSeedUI();
    });
    grid.appendChild(btn);
  }
}

function updateHomeSeedUI() {
  const lvl = getSelectedLevel();
  const raw = $('seedInput').value.trim().toUpperCase();
  const effectiveSeed = raw || state.currentSeed;
  const played = portal.isSeedPlayed(lvl.id, effectiveSeed);

  $('sprayLimitInfo').textContent = `Giới hạn bình xịt: ${lvl.maxSprays}`;
  $('btnPlay').textContent = `▶ CHƠI LEVEL ${lvl.id} — ${lvl.name.toUpperCase()}`;

  const badge = $('seedBadge');
  if (played) {
    badge.className = 'badge badge-played';
    badge.textContent = `Seed #${effectiveSeed} đã chơi · Chế độ luyện tập`;
  } else {
    badge.className = 'badge badge-fresh';
    badge.textContent = `Seed #${effectiveSeed} · Hợp lệ xếp hạng`;
  }
}

function buildSprayBar() {
  const bar = $('sprayBar');
  bar.innerHTML = '';
  SPRAYS.forEach((sp, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `spray-slot ${idx === 0 ? 'active' : ''}`;
    btn.title = `[${sp.key}] ${sp.name}`;
    btn.style.setProperty('--slot-color', sp.color);
    btn.style.setProperty('--slot-glow', sp.glow);
    btn.innerHTML = `
      <span class="slot-key">${sp.key}</span>
      <svg viewBox="0 0 24 24">${sp.svg}</svg>
    `;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (idx === engine.activeSprayIdx && sp.directional) {
        engine.cycleArrowDir();
      } else {
        engine.setActiveSpray(idx);
      }
    });
    bar.appendChild(btn);
  });
}

// -----------------------------------------------------------------------------
// MULTIPLAYER UI HELPERS
// -----------------------------------------------------------------------------
function showRoomError(msg) {
  const el = $('roomError');
  el.textContent = msg;
  el.classList.remove('hidden');
}

function hideRoomError() {
  $('roomError').classList.add('hidden');
}

function showLobbyUI(room) {
  $('roomModes').classList.add('hidden');
  $('soloPanel').classList.add('hidden');
  $('roomLobby').classList.remove('hidden');
  renderLobby(room);
}

function exitMultiplayerUI() {
  $('roomCountdown').classList.add('hidden');
  $('roomLobby').classList.add('hidden');
  $('onlinePlayers').classList.add('hidden');
  $('roomChat').classList.add('hidden');
  $('winRoomPodium').classList.add('hidden');
  $('roomModes').classList.remove('hidden');
  $('soloPanel').classList.remove('hidden');
}

function renderLobby(room) {
  if (!room) return;
  $('roomCodeDisplay').textContent = room.code;
  $('roomPlayerCount').textContent = `${room.players.length} / 4 người`;

  const sel = $('roomLevelSelect');
  if (!sel.options.length) {
    for (const lvl of LEVELS) {
      const opt = document.createElement('option');
      opt.value = String(lvl.id);
      opt.textContent = `Level ${lvl.id} — ${lvl.name} (${lvl.badge})`;
      sel.appendChild(opt);
    }
  }
  sel.value = String(room.levelId);
  sel.disabled = room.hostId !== mp.selfId || room.phase !== 'lobby';

  const roster = $('roomRoster');
  roster.innerHTML = room.players
    .map((p) => {
      const isHost = p.id === room.hostId;
      const isSelf = p.id === mp.selfId;
      return `
        <div class="roster-item">
          <div class="roster-left">
            <span class="roster-dot" style="background:${p.color}"></span>
            <span class="roster-name">${isHost ? '👑 ' : ''}${escapeHtml(p.name)}${isSelf ? ' (Bạn)' : ''}</span>
          </div>
          <span class="roster-status ${p.ready ? 'ready' : 'wait'}">${p.ready ? 'Sẵn sàng' : 'Đang chờ'}</span>
        </div>
      `;
    })
    .join('');

  const self = room.players.find((p) => p.id === mp.selfId);
  const btnReady = $('btnRoomReady');
  if (self?.ready) {
    btnReady.textContent = '✕ Hủy sẵn sàng';
    btnReady.classList.remove('btn-primary');
  } else {
    btnReady.textContent = '✓ Sẵn sàng';
    btnReady.classList.add('btn-primary');
  }
  const readyCount = room.players.filter((p) => p.ready).length;
  $('roomStatusText').textContent =
    room.phase === 'countdown'
      ? 'Đang đếm ngược bắt đầu...'
      : `Đã sẵn sàng ${readyCount}/${room.players.length} người. Khi tất cả sẵn sàng ván đấu sẽ tự bắt đầu!`;
}

function renderOnlinePlayers(room) {
  const el = $('onlinePlayers');
  if (!room || !engine.playing) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  el.innerHTML = room.players
    .map((p) => {
      const status = p.finished
        ? `<span class="mono" style="color:#4ade80">🏁 #${p.rank} ${formatTime(p.finishTimeMs || 0)}</span>`
        : `<span style="color:#94a3b8">Đang tìm…</span>`;
      return `
        <div class="online-pill">
          <span style="display:inline-flex;align-items:center;gap:6px">
            <span class="roster-dot" style="background:${p.color};width:9px;height:9px"></span>
            ${escapeHtml(p.name)}
          </span>
          ${status}
        </div>
      `;
    })
    .join('');
}

function renderWinPodium(room) {
  const el = $('winRoomPodium');
  if (!room) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  const sorted = [...room.players].sort((a, b) => {
    if (a.finished && !b.finished) return -1;
    if (!a.finished && b.finished) return 1;
    return (a.finishTimeMs ?? Infinity) - (b.finishTimeMs ?? Infinity);
  });
  el.innerHTML =
    `<div class="section-label" style="margin-bottom:2px">Bảng Đua Phòng #${room.code}</div>` +
    sorted
      .map(
        (p) => `
      <div class="podium-row">
        <span style="display:inline-flex;align-items:center;gap:6px">
          <span class="roster-dot" style="background:${p.color};width:9px;height:9px"></span>
          ${p.finished ? `#${p.rank}` : '…'} ${escapeHtml(p.name)}
        </span>
        <span class="mono" style="color:${p.finished ? '#4ade80' : 'var(--text-muted)'}">
          ${p.finished ? formatTime(p.finishTimeMs || 0) : 'Đang trong mê cung'}
        </span>
      </div>`
      )
      .join('');
}

function appendChatLine(msg) {
  const box = $('chatMessages');
  const line = document.createElement('div');
  line.className = `chat-line ${msg.system ? 'system' : ''}`;
  if (msg.system) {
    line.textContent = msg.text;
  } else {
    line.innerHTML = `<strong style="color:${msg.color || '#38bdf8'}">${escapeHtml(msg.name)}:</strong> ${escapeHtml(msg.text)}`;
  }
  box.appendChild(line);
  while (box.children.length > 20) box.removeChild(box.firstChild);
  box.scrollTop = box.scrollHeight;
}

// -----------------------------------------------------------------------------
// GAME LIFECYCLE
// -----------------------------------------------------------------------------
function startGame(levelId, customSeed, isMultiplayer = false) {
  state.selectedLevelId = levelId;
  const lvl = getSelectedLevel();
  const seed = (customSeed || $('seedInput').value.trim() || state.currentSeed || generateRandomSeed())
    .toUpperCase()
    .slice(0, 12);

  state.currentSeed = seed;
  $('seedInput').value = seed;
  state.currentIsFreshSeed = !portal.isSeedPlayed(lvl.id, seed);

  const maze = generateMaze(lvl, seed);
  state.currentMaze = maze;

  // Hide home & modals, show HUD
  $('homeScreen').classList.add('hidden');
  $('winModal').classList.add('hidden');
  $('settingsModal').classList.add('hidden');
  $('leaderboardModal').classList.add('hidden');
  $('profileModal').classList.add('hidden');
  $('hudLayer').classList.remove('hidden');
  $('roomChat').classList.toggle('hidden', !isMultiplayer);
  $('onlinePlayers').classList.toggle('hidden', !isMultiplayer);

  if (engine.isTouchDevice()) {
    $('touchLayer').classList.remove('hidden');
  } else {
    $('touchLayer').classList.add('hidden');
  }

  $('hudLevelK').textContent = `LVL ${lvl.id}`;
  $('hudMazeName').textContent = lvl.name;
  $('hudSeedV').textContent = `#${seed}`;
  $('hudTimeV').textContent = '00:00.0';
  $('hudReplayTag').classList.toggle('hidden', state.currentIsFreshSeed);
  $('hudLockHint').classList.remove('hidden');

  engine.loadMaze(maze);
  sound.startBgm();
  if (!engine.isTouchDevice()) {
    engine.requestPointerLock();
  }
}

function goHome() {
  engine.stop();
  if (mp.isInRoom()) {
    mp.leaveRoom();
    exitMultiplayerUI();
  }
  $('hudLayer').classList.add('hidden');
  $('touchLayer').classList.add('hidden');
  $('settingsModal').classList.add('hidden');
  $('winModal').classList.add('hidden');
  $('homeScreen').classList.remove('hidden');
  renderLevelGrid();
  updateHomeSeedUI();
}

async function handleVictory(result) {
  const lvl = getSelectedLevel();
  const score = computeScore(lvl, result.elapsedMs, result.spraysUsed, result.efficiency);
  const { isNewBest, portalRank } = await portal.recordCompletion({
    levelId: lvl.id,
    seed: state.currentSeed,
    elapsedMs: result.elapsedMs,
    spraysUsed: result.spraysUsed,
    efficiency: result.efficiency,
    score,
    isFreshSeed: state.currentIsFreshSeed,
  });

  $('touchLayer').classList.add('hidden');
  $('winSub').textContent = `Level ${lvl.id}: ${lvl.name} · Seed #${state.currentSeed}`;
  $('valWinTime').textContent = formatTime(result.elapsedMs);
  $('valWinSprays').textContent = `${result.spraysUsed} / ${result.maxSprays}`;
  $('valWinSteps').textContent = String(result.steps);
  $('valWinShortest').textContent = String(result.shortestSteps);
  $('valWinEff').textContent = `${result.efficiency}%`;
  $('valWinScore').textContent = score.toLocaleString('vi-VN');

  const banner = $('winLbBanner');
  if (!state.currentIsFreshSeed) {
    banner.className = 'status-banner status-info';
    banner.textContent = 'Chế độ luyện tập (Seed đã chơi trước đó) — Đổi bản đồ mới để ghi điểm xếp hạng!';
  } else if (portalRank) {
    banner.className = 'status-banner status-ok';
    banner.textContent = `🏆 Đã đồng bộ ZingMe! Hạng hiện tại: #${portalRank}${isNewBest ? ' · Kỷ lục mới!' : ''}`;
  } else if (isNewBest) {
    banner.className = 'status-banner status-ok';
    banner.textContent = '🌟 Kỷ lục thời gian mới cho cấp độ này! Đã lưu thành tích.';
  } else {
    banner.className = 'status-banner status-ok';
    banner.textContent = '✅ Hoàn thành xuất sắc! Thành tích đã được lưu.';
  }

  const nextLvl = LEVELS.find((l) => l.id === lvl.id + 1);
  if (mp.isInRoom()) {
    renderWinPodium(mp.room);
    $('btnWinNext').textContent = mp.isHost() ? '🔄 Ván mới (Về phòng chờ)' : 'Chờ chủ phòng mở ván mới…';
    $('btnWinNext').disabled = !mp.isHost();
    $('btnWinNewSeed').classList.add('hidden');
  } else {
    $('winRoomPodium').classList.add('hidden');
    $('btnWinNext').disabled = false;
    $('btnWinNext').textContent = nextLvl ? `Level ${nextLvl.id}: ${nextLvl.name} →` : 'Chơi lại Level 1 →';
    $('btnWinNewSeed').classList.remove('hidden');
  }

  $('toggleShortest').checked = false;
  revealMap.setShowShortest(false);
  $('winModal').classList.remove('hidden');

  // Render top-down map after modal becomes visible
  requestAnimationFrame(() => {
    revealMap.setData(state.currentMaze, result.pathTrail, result.sprayRecords);
  });
}

// -----------------------------------------------------------------------------
// SETTINGS / PAUSE / PROFILE / LEADERBOARD MODALS
// -----------------------------------------------------------------------------
function syncSettingsUI() {
  const s = portal.save.settings;
  $('bgmVolumeRange').value = s.bgmVolume;
  $('bgmValue').textContent = `${s.bgmVolume}%`;
  $('sfxVolumeRange').value = s.sfxVolume;
  $('sfxValue').textContent = `${s.sfxVolume}%`;
  $('sensRange').value = s.sensitivity;
  $('sensValue').textContent = `${s.sensitivity}%`;
  $('btnMuteAudio').textContent = s.muted ? '🔇 Đang tắt' : '🔊 Đang bật';
  document.querySelectorAll('#bgmButtons button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.bgm === s.bgmMode);
  });

  sound.setMuted(s.muted);
  sound.setBgmVolume(s.bgmVolume);
  sound.setSfxVolume(s.sfxVolume);
  sound.bgmMode = s.bgmMode;
  engine.setSensitivity(s.sensitivity);
}

function openSettings(inGame) {
  if (inGame) {
    engine.setPaused(true);
    const lvl = getSelectedLevel();
    $('settingsTitle').textContent = 'Tạm Dừng & Cài Đặt';
    $('pauseSummary').classList.remove('hidden');
    $('pauseSeedPanel').classList.remove('hidden');
    $('pauseActions').classList.remove('hidden');
    $('pauseLevelTitle').textContent = `Level ${lvl.id} · ${lvl.name}`;
    $('pauseTime').textContent = formatTime(engine.elapsedMs);
    $('pauseSprays').textContent = `${engine.spraysUsed} / ${engine.maxSprays} bình xịt`;
    $('pauseCurrentSeed').textContent = `#${state.currentSeed}`;
    $('pauseSeedInput').value = '';
  } else {
    $('settingsTitle').textContent = 'Cài Đặt';
    $('pauseSummary').classList.add('hidden');
    $('pauseSeedPanel').classList.add('hidden');
    $('pauseActions').classList.add('hidden');
  }
  syncSettingsUI();
  $('settingsModal').classList.remove('hidden');
}

function closeSettings() {
  $('settingsModal').classList.add('hidden');
  portal.persistSave();
  if (engine.playing && !engine.won) {
    engine.setPaused(false);
    if (!engine.isTouchDevice()) engine.requestPointerLock();
  }
}

function openProfile() {
  $('valProfileId').textContent = portal.getUserIdLabel();
  $('valProfilePlayed').textContent = String(portal.save.totalCleared || 0);
  $('profileNameInput').value = portal.getDisplayName();
  $('profileNameInput').disabled = Boolean(portal.user);
  $('btnSaveProfile').classList.toggle('hidden', Boolean(portal.user));
  $('profileSub').textContent = portal.user
    ? 'Đang đăng nhập bằng tài khoản ZingMe GTK'
    : 'Chế độ khách · Lưu trên trình duyệt hiện tại';
  $('profileModal').classList.remove('hidden');
}

function openLeaderboard(levelId = state.selectedLevelId) {
  state.activeLbLevelId = levelId;
  const tabs = $('lbTabs');
  tabs.innerHTML = '';
  for (const lvl of LEVELS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn btn-sm ${lvl.id === levelId ? 'active' : ''}`;
    b.textContent = `LVL ${lvl.id}`;
    b.addEventListener('click', () => openLeaderboard(lvl.id));
    tabs.appendChild(b);
  }

  const rows = portal.getLocalLeaderboard(levelId);
  const tbody = $('lbTbody');
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:20px">Chưa có thành tích cho Level ${levelId}. Hãy là người đầu tiên chinh phục!</td></tr>`;
  } else {
    tbody.innerHTML = rows
      .map(
        (r, i) => `
      <tr>
        <td class="mono"><strong>#${i + 1}</strong></td>
        <td>${escapeHtml(r.name)}</td>
        <td class="mono" style="color:#4ade80;font-weight:700">${formatTime(r.timeMs)}</td>
        <td class="mono">${r.sprays}</td>
        <td class="mono" style="color:var(--text-muted)">#${escapeHtml(r.seed || '-')}</td>
      </tr>`
      )
      .join('');
  }
  $('leaderboardModal').classList.remove('hidden');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// -----------------------------------------------------------------------------
// MOBILE DUAL-STICK TOUCH CONTROLS
// -----------------------------------------------------------------------------
function setupMobileControls() {
  const base = $('joystickBase');
  const knob = $('joystickKnob');
  let joyId = null;
  const maxR = 38;

  base.addEventListener('pointerdown', (e) => {
    joyId = e.pointerId;
    base.setPointerCapture(e.pointerId);
    updateJoy(e);
  });
  base.addEventListener('pointermove', (e) => {
    if (e.pointerId === joyId) updateJoy(e);
  });
  const resetJoy = (e) => {
    if (e.pointerId !== joyId) return;
    joyId = null;
    knob.style.transform = 'translate(-50%, -50%)';
    engine.setTouchMove(0, 0);
  };
  base.addEventListener('pointerup', resetJoy);
  base.addEventListener('pointercancel', resetJoy);

  function updateJoy(e) {
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dy = (dy / d) * maxR;
    }
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    engine.setTouchMove(dx / maxR, dy / maxR);
  }

  // Right look drag zone
  const lookZone = $('touchLookZone');
  let lookId = null;
  let lastLook = { x: 0, y: 0 };

  lookZone.addEventListener('pointerdown', (e) => {
    lookId = e.pointerId;
    lastLook = { x: e.clientX, y: e.clientY };
    lookZone.setPointerCapture(e.pointerId);
  });
  lookZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId) return;
    const dx = e.clientX - lastLook.x;
    const dy = e.clientY - lastLook.y;
    lastLook = { x: e.clientX, y: e.clientY };
    engine.applyTouchLook(dx, dy);
  });
  const endLook = (e) => {
    if (e.pointerId === lookId) lookId = null;
  };
  lookZone.addEventListener('pointerup', endLook);
  lookZone.addEventListener('pointercancel', endLook);

  // Action buttons
  $('btnTouchSpray').addEventListener('click', () => engine.trySpray());
  $('btnTouchErase').addEventListener('click', () => engine.tryErase());
  $('btnTouchDir').addEventListener('click', () => engine.cycleArrowDir());
  $('btnTouchSprint').addEventListener('click', () => {
    const active = !engine.touchSprint;
    engine.setTouchSprint(active);
    $('btnTouchSprint').classList.toggle('active', active);
  });
}

// -----------------------------------------------------------------------------
// WIRE EVENTS & BOOT
// -----------------------------------------------------------------------------
function bindUIEvents() {
  $('btnThemeToggle').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    applyTheme(cur === 'dark' ? 'light' : 'dark');
    portal.persistSave();
  });

  $('seedInput').addEventListener('input', updateHomeSeedUI);
  $('btnRandomSeed').addEventListener('click', () => {
    state.currentSeed = generateRandomSeed();
    $('seedInput').value = state.currentSeed;
    updateHomeSeedUI();
  });

  $('btnPlay').addEventListener('click', () => {
    const seed = $('seedInput').value.trim() || state.currentSeed;
    startGame(state.selectedLevelId, seed);
  });

  $('btnOpenProfile').addEventListener('click', openProfile);
  $('btnOpenLeaderboard').addEventListener('click', () => openLeaderboard(state.selectedLevelId));
  $('btnOpenSettingsHome').addEventListener('click', () => openSettings(false));

  // HUD buttons
  $('btnHudPause').addEventListener('click', () => openSettings(true));
  $('btnHudFullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  // Settings / Pause modal
  $('btnCloseSettings').addEventListener('click', closeSettings);
  $('btnResume').addEventListener('click', closeSettings);
  $('btnPauseNewMap').addEventListener('click', () => {
    startGame(state.selectedLevelId, generateRandomSeed());
  });
  $('btnPauseHome').addEventListener('click', goHome);
  $('btnLoadSeed').addEventListener('click', () => {
    const s = $('pauseSeedInput').value.trim();
    if (s) startGame(state.selectedLevelId, s);
  });

  $('btnMuteAudio').addEventListener('click', () => {
    portal.save.settings.muted = !portal.save.settings.muted;
    syncSettingsUI();
  });

  document.querySelectorAll('#bgmButtons button').forEach((btn) => {
    btn.addEventListener('click', () => {
      portal.save.settings.bgmMode = btn.dataset.bgm;
      syncSettingsUI();
      sound.setBgmMode(btn.dataset.bgm);
    });
  });

  $('bgmVolumeRange').addEventListener('input', (e) => {
    portal.save.settings.bgmVolume = Number(e.target.value);
    syncSettingsUI();
  });
  $('sfxVolumeRange').addEventListener('input', (e) => {
    portal.save.settings.sfxVolume = Number(e.target.value);
    syncSettingsUI();
  });
  $('sensRange').addEventListener('input', (e) => {
    portal.save.settings.sensitivity = Number(e.target.value);
    syncSettingsUI();
  });

  // Profile modal
  $('btnCloseProfile').addEventListener('click', () => $('profileModal').classList.add('hidden'));
  $('btnDoneProfile').addEventListener('click', () => $('profileModal').classList.add('hidden'));
  $('btnSaveProfile').addEventListener('click', async () => {
    portal.save.nickname = $('profileNameInput').value.trim().slice(0, 20);
    $('userChip').textContent = portal.getDisplayName();
    await portal.persistSave();
    $('profileModal').classList.add('hidden');
  });

  // Leaderboard modal
  $('btnCloseLb').addEventListener('click', () => $('leaderboardModal').classList.add('hidden'));

  // Victory modal
  $('toggleShortest').addEventListener('change', (e) => {
    revealMap.setShowShortest(e.target.checked);
  });
  $('btnReplayPath').addEventListener('click', () => revealMap.replayPath());
  $('btnResetMap').addEventListener('click', () => revealMap.resetView());
  $('btnWinNext').addEventListener('click', () => {
    if (mp.isInRoom()) {
      if (mp.isHost()) mp.requestRematch();
      return;
    }
    const next = LEVELS.find((l) => l.id === state.selectedLevelId + 1) || LEVELS[0];
    startGame(next.id, generateRandomSeed());
  });
  $('btnWinNewSeed').addEventListener('click', () => {
    startGame(state.selectedLevelId, generateRandomSeed());
  });
  $('btnWinLb').addEventListener('click', () => openLeaderboard(state.selectedLevelId));
  $('btnWinHome').addEventListener('click', goHome);

  // Multiplayer Mode & Lobby events
  $('btnModeSolo').addEventListener('click', () => {
    $('soloPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  $('btnCreateRoom').addEventListener('click', async () => {
    hideRoomError();
    try {
      await mp.createRoom(portal.getDisplayName(), state.selectedLevelId);
    } catch (err) {
      showRoomError(err?.message || 'Không thể tạo phòng.');
    }
  });

  $('btnJoinRoom').addEventListener('click', async () => {
    hideRoomError();
    const code = $('roomCodeInput').value.replace(/\D/g, '').trim();
    if (code.length < 4) {
      showRoomError('Vui lòng nhập mã phòng 6 số hợp lệ.');
      return;
    }
    try {
      await mp.joinRoom(code, portal.getDisplayName());
    } catch (err) {
      showRoomError(err?.message || 'Không thể vào phòng.');
    }
  });

  $('roomCodeInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('btnJoinRoom').click();
  });

  $('btnCopyRoomCode').addEventListener('click', async () => {
    const code = $('roomCodeDisplay').textContent;
    try {
      await navigator.clipboard.writeText(code);
      $('btnCopyRoomCode').textContent = '✓ Đã sao chép!';
      setTimeout(() => ($('btnCopyRoomCode').textContent = '📋 Sao chép mã'), 1600);
    } catch {
      showToast(`Mã phòng: ${code}`, 'info');
    }
  });

  $('roomLevelSelect').addEventListener('change', (e) => {
    mp.setLevel(Number(e.target.value));
  });

  $('btnRoomReady').addEventListener('click', () => {
    mp.toggleReady();
  });

  $('btnRoomLeave').addEventListener('click', () => {
    mp.leaveRoom();
    exitMultiplayerUI();
  });

  // In-game chat toggle (button or T hotkey)
  const toggleChat = (open) => {
    const form = $('chatForm');
    const shouldOpen = open !== undefined ? open : form.classList.contains('hidden');
    form.classList.toggle('hidden', !shouldOpen);
    if (shouldOpen) {
      if (document.pointerLockElement) document.exitPointerLock();
      $('chatInput').focus();
    } else {
      $('chatInput').blur();
    }
  };

  $('btnChatToggle').addEventListener('click', () => toggleChat());
  $('chatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('chatInput').value.trim();
    if (text) {
      mp.sendChat(text);
      $('chatInput').value = '';
    }
    toggleChat(false);
  });

  window.addEventListener('keydown', (e) => {
    if (!engine.playing || !mp.isInRoom() || engine.paused || engine.won) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      if (e.code === 'Escape') toggleChat(false);
      return;
    }
    if (e.code === 'KeyT') {
      e.preventDefault();
      toggleChat(true);
    }
  });
}

async function boot() {
  buildSprayBar();
  setupMobileControls();
  bindUIEvents();

  await portal.init();
  $('userChip').textContent = portal.getDisplayName();
  applyTheme(portal.save.settings.theme);
  syncSettingsUI();

  $('seedInput').value = state.currentSeed;
  renderLevelGrid();
  updateHomeSeedUI();
}

boot();
