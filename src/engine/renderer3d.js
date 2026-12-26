// =============================================================================
// Mê Cung 3D — Three.js First-Person Renderer, Collision & Spray Decal Engine
// =============================================================================

import * as THREE from 'three';
import { ARROW_DIRS, SPRAYS } from '../config.js';
import {
  createCeilingTexture,
  createFloorTexture,
  createSlateWallTextures,
  getSprayTexture,
} from './textures.js';

const EYE_HEIGHT = 1.68;
const PLAYER_RADIUS = 0.44;
const WALK_SPEED = 4.6;
const SPRINT_SPEED = 7.4;
const SPRAY_REACH = 4.8;
const WALL_THICKNESS = 0.24;

export class MazeEngine3D {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.cb = callbacks;

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;

    // Scene & Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1a2332');
    this.scene.fog = new THREE.FogExp2('#1a2332', 0.019);

    this.camera = new THREE.PerspectiveCamera(
      74,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.08,
      95
    );
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Balanced physically-based lighting for Three.js r174+
    const ambient = new THREE.AmbientLight('#dce9ff', 1.15);
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight('#f0f7ff', '#64748b', 1.4);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight('#e8f2ff', 0.95);
    dirLight.position.set(14, 24, 10);
    this.scene.add(dirLight);

    this.headlamp = new THREE.PointLight('#f5faff', 18.0, 28, 1.35);
    this.headlamp.position.set(0, 0.15, 0);
    this.camera.add(this.headlamp);

    // Build shared PBR textures once
    this.wallTextures = createSlateWallTextures();
    this.floorTexture = createFloorTexture();
    this.ceilingTexture = createCeilingTexture();

    // First-person Spray Can Viewmodel attached to camera
    this.viewmodel = this._createSprayCanViewmodel();
    this.camera.add(this.viewmodel);

    // World container (cleared & rebuilt on each maze load)
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.wallMeshes = [];
    this.sprayMeshes = [];
    this.sprayRecords = [];
    this.particles = [];
    this.remotePlayers = new Map(); // playerId -> { group, targetPos, targetYaw, color, name }
    this.exitVisuals = null;

    // Gameplay state
    this.maze = null;
    this.playing = false;
    this.paused = false;
    this.won = false;
    this.elapsedMs = 0;
    this.playerPos = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.sensitivity = 1.0;

    // Spray state
    this.activeSprayIdx = 0; // index into SPRAYS
    this.arrowDirIdx = 0; // index into ARROW_DIRS
    this.spraysUsed = 0;
    this.maxSprays = 10;

    // Tracking for top-down reveal
    this.pathTrail = [];
    this.visitedCells = new Set();
    this.stepTransitions = 0;
    this.lastCellId = -1;
    this.lastTrailPos = { x: 0, z: 0 };

    // Animation state
    this.bobPhase = 0;
    this.stepAccum = 0;
    this.sprayRecoil = 0;

    // Input state
    this.keys = new Set();
    this.touchMove = { x: 0, y: 0 };
    this.touchSprint = false;
    this.isPointerLocked = false;
    this.isDraggingLook = false;
    this.lastDrag = { x: 0, y: 0 };

    this.raycaster = new THREE.Raycaster();
    this.rayCenter = new THREE.Vector2(0, 0);

    // Bind listeners
    this._onResize = this._onResize.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onMouseMove = this._onMouseMove.bind(this);
    this._onMouseDown = this._onMouseDown.bind(this);
    this._onMouseUp = this._onMouseUp.bind(this);
    this._onContextMenu = (e) => {
      if (this.playing && !this.paused) e.preventDefault();
    };
    this._onPointerLockChange = this._onPointerLockChange.bind(this);
    this._loop = this._loop.bind(this);

    window.addEventListener('resize', this._onResize);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    canvas.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    canvas.addEventListener('contextmenu', this._onContextMenu);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);

    this._lastTime = performance.now();
    this._rafId = requestAnimationFrame(this._loop);
  }

  _createSprayCanViewmodel() {
    const group = new THREE.Group();
    group.position.set(0.36, -0.34, -0.54);
    group.rotation.set(0.14, -0.18, 0.06);

    // Matte-black cylinder body
    const bodyGeo = new THREE.CylinderGeometry(0.044, 0.046, 0.21, 20);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#2d3748',
      roughness: 0.38,
      metalness: 0.45,
    });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    group.add(body);

    // Glowing color accent band (updates when switching sprays!)
    const bandGeo = new THREE.CylinderGeometry(0.0455, 0.0455, 0.028, 20);
    this.canBandMat = new THREE.MeshStandardMaterial({
      color: SPRAYS[0].color,
      emissive: SPRAYS[0].color,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });
    const band = new THREE.Mesh(bandGeo, this.canBandMat);
    band.position.y = 0.055;
    group.add(band);

    // Metallic dome shoulder
    const domeGeo = new THREE.SphereGeometry(0.044, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    const domeMat = new THREE.MeshStandardMaterial({
      color: '#64748b',
      roughness: 0.28,
      metalness: 0.8,
    });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.position.y = 0.105;
    group.add(dome);

    // Spray nozzle cap
    const capGeo = new THREE.CylinderGeometry(0.014, 0.015, 0.026, 14);
    const capMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.5 });
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.y = 0.155;
    group.add(cap);

    // Stylized dark tactical glove grip
    const gloveGeo = new THREE.BoxGeometry(0.088, 0.11, 0.095);
    const gloveMat = new THREE.MeshStandardMaterial({ color: '#14181f', roughness: 0.88 });
    const glove = new THREE.Mesh(gloveGeo, gloveMat);
    glove.position.set(0.02, -0.055, 0.02);
    group.add(glove);

    return group;
  }

  loadMaze(maze) {
    this._onResize();
    this.maze = maze;
    this.clearWorld();

    const { bounds, wallHeight, walls, cells, startPos, exitPos, level } = maze;
    const width = bounds.maxX - bounds.minX + 12;
    const depth = bounds.maxZ - bounds.minZ + 12;
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cz = (bounds.minZ + bounds.maxZ) * 0.5;

    // 1. Floor
    const floorTex = this.floorTexture.clone();
    floorTex.needsUpdate = true;
    floorTex.repeat.set(width / 3.6, depth / 3.6);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.62,
      metalness: 0.18,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, 0, cz);
    this.worldGroup.add(floor);

    // 2. Ceiling
    const ceilTex = this.ceilingTexture.clone();
    ceilTex.needsUpdate = true;
    ceilTex.repeat.set(width / 3.6, depth / 3.6);
    const ceilMat = new THREE.MeshStandardMaterial({
      map: ceilTex,
      roughness: 0.9,
      metalness: 0.05,
    });
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), ceilMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(cx, wallHeight, cz);
    this.worldGroup.add(ceiling);

    // 3. Recessed square LED ceiling panels (InstancedMesh for ultra-high FPS!)
    const lightCells = cells.filter((_, idx) => idx % 2 === 0 || cells.length <= 65);
    const panelGeo = new THREE.PlaneGeometry(0.95, 0.95);
    const panelMat = new THREE.MeshBasicMaterial({ color: '#e8f3ff' });
    const panelInst = new THREE.InstancedMesh(panelGeo, panelMat, lightCells.length);
    const dummy = new THREE.Object3D();
    lightCells.forEach((cell, i) => {
      dummy.position.set(cell.cx, wallHeight - 0.015, cell.cz);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      panelInst.setMatrixAt(i, dummy.matrix);
    });
    panelInst.instanceMatrix.needsUpdate = true;
    this.worldGroup.add(panelInst);

    // 4. Walls (each wall segment is a clean textured BoxMesh for crisp raycasting)
    const wallMatBase = new THREE.MeshStandardMaterial({
      map: this.wallTextures.map,
      bumpMap: this.wallTextures.bumpMap,
      bumpScale: 0.05,
      roughness: 0.78,
      metalness: 0.1,
    });

    for (const w of walls) {
      const segLen = w.length + WALL_THICKNESS * 0.85;
      const geo = new THREE.BoxGeometry(segLen, wallHeight, WALL_THICKNESS);
      // Scale UVs horizontally by wall length so stone blocks never stretch
      const uv = geo.attributes.uv;
      const repeatX = Math.max(0.5, segLen / 3.4);
      for (let i = 0; i < uv.count; i++) {
        uv.setX(i, uv.getX(i) * repeatX);
      }
      uv.needsUpdate = true;

      const mesh = new THREE.Mesh(geo, wallMatBase);
      const midX = (w.x1 + w.x2) * 0.5;
      const midZ = (w.z1 + w.z2) * 0.5;
      const angle = Math.atan2(w.z2 - w.z1, w.x2 - w.x1);
      mesh.position.set(midX, wallHeight * 0.5, midZ);
      mesh.rotation.y = -angle;
      mesh.userData = { isWall: true, wallId: w.id };
      this.worldGroup.add(mesh);
      this.wallMeshes.push(mesh);
    }

    // 5. Start Marker (subtle glowing cyan ring on floor)
    const startRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.72, 32),
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      })
    );
    startRing.rotation.x = -Math.PI / 2;
    startRing.position.set(startPos.x, 0.02, startPos.z);
    this.worldGroup.add(startRing);

    // 6. Exit Portal Beacon (glowing emerald pillar + rotating ring + point light)
    const exitGroup = new THREE.Group();
    exitGroup.position.set(exitPos.x, 0, exitPos.z);

    const floorPad = new THREE.Mesh(
      new THREE.CircleGeometry(1.05, 36),
      new THREE.MeshBasicMaterial({
        color: '#10b981',
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      })
    );
    floorPad.rotation.x = -Math.PI / 2;
    floorPad.position.y = 0.025;
    exitGroup.add(floorPad);

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.75, wallHeight, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#34d399',
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.position.y = wallHeight * 0.5;
    exitGroup.add(beam);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.66, 0.055, 14, 36),
      new THREE.MeshBasicMaterial({ color: '#6ee7b7' })
    );
    ring.position.y = 1.45;
    exitGroup.add(ring);

    const exitLight = new THREE.PointLight('#34d399', 4.5, 14, 1.4);
    exitLight.position.set(0, 1.8, 0);
    exitGroup.add(exitLight);

    this.worldGroup.add(exitGroup);
    this.exitVisuals = { group: exitGroup, ring, beam };

    // Reset player state
    this.playerPos.set(startPos.x, EYE_HEIGHT, startPos.z);
    this.yaw = startPos.yaw;
    this.pitch = 0;
    this.camera.position.copy(this.playerPos);
    this.camera.rotation.set(this.pitch, this.yaw, 0);

    this.spraysUsed = 0;
    this.maxSprays = level.maxSprays;
    this.sprayRecords = [];
    this.sprayMeshes = [];
    this.elapsedMs = 0;
    this.won = false;
    this.paused = false;
    this.playing = true;

    this.pathTrail = [{ x: startPos.x, z: startPos.z }];
    this.lastTrailPos = { x: startPos.x, z: startPos.z };
    this.visitedCells = new Set([maze.startCellId]);
    this.lastCellId = maze.startCellId;
    this.stepTransitions = 0;

    this.setActiveSpray(0);
    this._emitSprayState();
  }

  clearWorld() {
    while (this.worldGroup.children.length > 0) {
      const obj = this.worldGroup.children[0];
      this.worldGroup.remove(obj);
      if (obj.geometry) obj.geometry.dispose();
    }
    this.wallMeshes = [];
    this.sprayMeshes = [];
    this.particles = [];
    this.remotePlayers.clear();
    this.exitVisuals = null;
  }

  // ---------------------------------------------------------------------------
  // MULTIPLAYER REMOTE AVATARS & REMOTE SPRAY SYNC
  // ---------------------------------------------------------------------------
  _createNameTagSprite(name, colorHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(10, 16, 28, 0.82)';
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(6, 8, 244, 48, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 26px Inter, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(name || 'Player').slice(0, 14), 128, 33);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.35, 0.34, 1);
    sprite.position.y = 2.15;
    return sprite;
  }

  syncRemoteRoster(players, selfId) {
    const activeIds = new Set();
    for (const p of players) {
      if (p.id === selfId) continue;
      activeIds.add(p.id);
      if (!this.remotePlayers.has(p.id)) {
        const group = new THREE.Group();
        const color = p.color || '#38bdf8';

        // Glowing capsule runner body
        const body = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.28, 0.72, 6, 14),
          new THREE.MeshStandardMaterial({
            color,
            emissive: color,
            emissiveIntensity: 0.35,
            roughness: 0.35,
          })
        );
        body.position.y = 0.85;
        group.add(body);

        // Head + glowing visor (shows look direction!)
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.24, 16, 12),
          new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.3 })
        );
        head.position.y = 1.56;
        group.add(head);

        const visor = new THREE.Mesh(
          new THREE.BoxGeometry(0.3, 0.11, 0.14),
          new THREE.MeshBasicMaterial({ color })
        );
        visor.position.set(0, 1.57, -0.2);
        group.add(visor);

        // Floor glow ring
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.34, 0.46, 24),
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.55,
            side: THREE.DoubleSide,
          })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.03;
        group.add(ring);

        // Floating name tag
        group.add(this._createNameTagSprite(p.name, color));

        const startX = this.maze ? this.maze.startPos.x : 0;
        const startZ = this.maze ? this.maze.startPos.z : 0;
        group.position.set(startX, 0, startZ);
        this.worldGroup.add(group);

        this.remotePlayers.set(p.id, {
          group,
          targetPos: new THREE.Vector3(startX, 0, startZ),
          targetYaw: 0,
          color,
          name: p.name,
        });
      }
    }

    // Remove departed players
    for (const [id, rp] of this.remotePlayers.entries()) {
      if (!activeIds.has(id)) {
        this.worldGroup.remove(rp.group);
        this.remotePlayers.delete(id);
      }
    }
  }

  updateRemotePose(playerId, x, z, yaw) {
    const rp = this.remotePlayers.get(playerId);
    if (!rp) return;
    rp.targetPos.set(x, 0, z);
    rp.targetYaw = yaw;
  }

  removeRemotePlayer(playerId) {
    const rp = this.remotePlayers.get(playerId);
    if (!rp) return;
    this.worldGroup.remove(rp.group);
    this.remotePlayers.delete(playerId);
  }

  addRemoteSpray(spray) {
    if (!this.maze) return;
    if (this.sprayRecords.some((r) => r.id === spray.id)) return;
    const sprayDef = SPRAYS.find((s) => s.id === spray.sprayId) || SPRAYS[0];
    const tex = getSprayTexture(sprayDef.id, spray.arrowDir || 'right');
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(0.88, 0.88),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    const pos = new THREE.Vector3(spray.x, spray.y, spray.z);
    const normal = new THREE.Vector3(spray.nx, spray.ny, spray.nz).normalize();
    decal.position.copy(pos);
    decal.lookAt(pos.clone().add(normal));

    const record = {
      id: spray.id,
      sprayId: sprayDef.id,
      name: `${spray.playerName || 'Bạn'}: ${sprayDef.name}`,
      color: sprayDef.color,
      arrowDir: spray.arrowDir || null,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      nx: normal.x,
      ny: normal.y,
      nz: normal.z,
      timeMs: this.elapsedMs,
      mesh: decal,
      remote: true,
    };
    decal.userData = { isSpray: true, recordId: record.id };
    this.worldGroup.add(decal);
    this.sprayMeshes.push(decal);
    this.sprayRecords.push(record);
    this._spawnSprayPuff(pos, normal, sprayDef.color);
  }

  removeRemoteSpray(recordId) {
    const mesh = this.sprayMeshes.find((m) => m.userData.recordId === recordId);
    if (!mesh) return;
    this.worldGroup.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
    this.sprayMeshes = this.sprayMeshes.filter((m) => m !== mesh);
    this.sprayRecords = this.sprayRecords.filter((r) => r.id !== recordId);
  }

  setPaused(paused) {
    this.paused = paused;
    this.keys.clear();
    if (paused && document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
  }

  stop() {
    this.playing = false;
    this.paused = false;
    this.keys.clear();
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
  }

  setSensitivity(pct) {
    this.sensitivity = Math.max(0.3, Math.min(2.5, pct / 100));
  }

  setTouchMove(x, y) {
    this.touchMove.x = x;
    this.touchMove.y = y;
  }

  setTouchSprint(active) {
    this.touchSprint = active;
  }

  applyTouchLook(dx, dy) {
    if (!this.playing || this.paused || this.won) return;
    const factor = 0.0042 * this.sensitivity;
    this.yaw -= dx * factor;
    this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - dy * factor));
  }

  requestPointerLock() {
    if (this.isTouchDevice()) return;
    try {
      const p = this.canvas.requestPointerLock?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // Fallback drag-to-look works even if iframe blocks pointer lock
    }
  }

  isTouchDevice() {
    return window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
  }

  setActiveSpray(idx) {
    if (idx < 0 || idx >= SPRAYS.length) return;
    this.activeSprayIdx = idx;
    const def = SPRAYS[idx];
    this.canBandMat.color.set(def.color);
    this.canBandMat.emissive.set(def.color);
    this._emitSprayState();
  }

  cycleArrowDir() {
    this.arrowDirIdx = (this.arrowDirIdx + 1) % ARROW_DIRS.length;
    this._emitSprayState();
  }

  _emitSprayState() {
    this.cb.onSprayChange?.({
      activeSprayIdx: this.activeSprayIdx,
      activeSpray: SPRAYS[this.activeSprayIdx],
      arrowDir: ARROW_DIRS[this.arrowDirIdx],
      spraysUsed: this.spraysUsed,
      maxSprays: this.maxSprays,
    });
  }

  trySpray() {
    if (!this.playing || this.paused || this.won) return;
    if (this.spraysUsed >= this.maxSprays) {
      this.cb.onToast?.('Hết bình xịt! Bạn đã dùng hết giới hạn cho màn này.', 'warn');
      return;
    }

    this.raycaster.setFromCamera(this.rayCenter, this.camera);
    this.raycaster.far = SPRAY_REACH;
    const hits = this.raycaster.intersectObjects(this.wallMeshes, false);
    if (!hits.length) {
      this.cb.onToast?.('Hãy tiến lại gần tường hơn để xịt dấu.', 'info');
      return;
    }

    const hit = hits[0];
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
    // Ignore top/bottom faces
    if (Math.abs(normal.y) > 0.5) return;

    const sprayDef = SPRAYS[this.activeSprayIdx];
    const arrowDir = ARROW_DIRS[this.arrowDirIdx].id;
    const tex = getSprayTexture(sprayDef.id, arrowDir);

    const decalSize = 0.88;
    const geo = new THREE.PlaneGeometry(decalSize, decalSize);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const decal = new THREE.Mesh(geo, mat);

    const pos = hit.point.clone().addScaledVector(normal, 0.028);
    // Keep decal cleanly within wall vertical bounds
    pos.y = Math.max(0.65, Math.min(this.maze.wallHeight - 0.65, pos.y));
    decal.position.copy(pos);

    const target = pos.clone().add(normal);
    decal.lookAt(target);

    const record = {
      id: `sp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sprayId: sprayDef.id,
      name: sprayDef.name,
      color: sprayDef.color,
      arrowDir: sprayDef.directional ? arrowDir : null,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      nx: normal.x,
      ny: normal.y,
      nz: normal.z,
      timeMs: this.elapsedMs,
      mesh: decal,
    };
    decal.userData = { isSpray: true, recordId: record.id };

    this.worldGroup.add(decal);
    this.sprayMeshes.push(decal);
    this.sprayRecords.push(record);
    this.spraysUsed++;
    this.sprayRecoil = 1.0;

    this._spawnSprayPuff(pos, normal, sprayDef.color);
    this._emitSprayState();
    this.cb.onSprayPlaced?.(record);
  }

  tryErase() {
    if (!this.playing || this.paused || this.won) return;
    if (!this.sprayMeshes.length) {
      this.cb.onToast?.('Chưa có dấu xịt nào để xóa.', 'info');
      return;
    }

    this.raycaster.setFromCamera(this.rayCenter, this.camera);
    this.raycaster.far = SPRAY_REACH + 0.5;
    const hits = this.raycaster.intersectObjects(this.sprayMeshes, false);
    if (!hits.length) {
      this.cb.onToast?.('Hãy ngắm thẳng vào dấu xịt gần tường để xóa.', 'info');
      return;
    }

    const mesh = hits[0].object;
    const recordId = mesh.userData.recordId;
    this.worldGroup.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();

    this.sprayMeshes = this.sprayMeshes.filter((m) => m !== mesh);
    this.sprayRecords = this.sprayRecords.filter((r) => r.id !== recordId);
    // Note: Erasing does NOT refund spray count (matching mazegame.app rule!)
    this.cb.onSprayErased?.(recordId);
    this.cb.onToast?.('Đã xóa dấu xịt (không hoàn lại bình xịt).', 'info');
  }

  _spawnSprayPuff(origin, normal, colorHex) {
    const geo = new THREE.SphereGeometry(0.032, 6, 6);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
    });
    for (let i = 0; i < 10; i++) {
      const p = new THREE.Mesh(geo, mat.clone());
      p.position.copy(origin);
      const vel = normal
        .clone()
        .multiplyScalar(0.8 + Math.random() * 1.2)
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 1.4,
            (Math.random() - 0.5) * 1.4,
            (Math.random() - 0.5) * 1.4
          )
        );
      this.worldGroup.add(p);
      this.particles.push({ mesh: p, vel, life: 0.35 + Math.random() * 0.18, maxLife: 0.53 });
    }
  }

  // ---------------------------------------------------------------------------
  // SMOOTH CIRCLE-VS-SEGMENT COLLISION (works for Square, Polar & Hex walls!)
  // ---------------------------------------------------------------------------
  _resolveCollisions(pos) {
    if (!this.maze) return;
    const walls = this.maze.walls;
    const rad = PLAYER_RADIUS + WALL_THICKNESS * 0.5;

    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        const vx = w.x2 - w.x1;
        const vz = w.z2 - w.z1;
        const len2 = vx * vx + vz * vz;
        let t = 0;
        if (len2 > 1e-6) {
          t = ((pos.x - w.x1) * vx + (pos.z - w.z1) * vz) / len2;
          t = Math.max(0, Math.min(1, t));
        }
        const cx = w.x1 + vx * t;
        const cz = w.z1 + vz * t;
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const dist2 = dx * dx + dz * dz;
        if (dist2 < rad * rad) {
          const dist = Math.sqrt(dist2);
          if (dist > 1e-5) {
            const push = rad - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
          } else {
            pos.x += w.nx * rad;
            pos.z += w.nz * rad;
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // INPUT HANDLERS
  // ---------------------------------------------------------------------------
  _onResize() {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  _onPointerLockChange() {
    this.isPointerLocked = document.pointerLockElement === this.canvas;
    this.cb.onPointerLockChange?.(this.isPointerLocked);
  }

  _onKeyDown(e) {
    if (!this.playing) return;
    // Ignore typing inside input fields
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.code === 'Escape') {
      if (!this.won) this.cb.onTogglePause?.();
      return;
    }
    if (this.paused || this.won) return;

    this.keys.add(e.code);

    // Spray hotkeys 1-9, 0
    if (e.key >= '1' && e.key <= '9') {
      this.setActiveSpray(Number(e.key) - 1);
      return;
    }
    if (e.key === '0') {
      this.setActiveSpray(9);
      return;
    }

    if (e.code === 'KeyF' || e.code === 'Space') {
      e.preventDefault();
      this.trySpray();
    } else if (e.code === 'KeyE') {
      this.tryErase();
    } else if (e.code === 'KeyQ' || e.code === 'KeyR') {
      if (SPRAYS[this.activeSprayIdx].directional) {
        this.cycleArrowDir();
      } else {
        // Switch directly to arrow & cycle
        this.setActiveSpray(1);
        this.cycleArrowDir();
      }
    }
  }

  _onKeyUp(e) {
    this.keys.delete(e.code);
  }

  _onMouseDown(e) {
    if (!this.playing || this.paused || this.won) return;
    if (e.button === 0) {
      if (!this.isPointerLocked && !this.isTouchDevice()) {
        this.requestPointerLock();
        this.isDraggingLook = true;
        this.lastDrag = { x: e.clientX, y: e.clientY };
      } else if (this.isPointerLocked) {
        this.trySpray();
      }
    } else if (e.button === 2) {
      if (SPRAYS[this.activeSprayIdx].directional) {
        this.cycleArrowDir();
      } else {
        this.tryErase();
      }
    }
  }

  _onMouseUp() {
    this.isDraggingLook = false;
  }

  _onMouseMove(e) {
    if (!this.playing || this.paused || this.won) return;
    const factor = 0.0022 * this.sensitivity;
    if (this.isPointerLocked) {
      this.yaw -= e.movementX * factor;
      this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - e.movementY * factor));
    } else if (this.isDraggingLook) {
      const dx = e.clientX - this.lastDrag.x;
      const dy = e.clientY - this.lastDrag.y;
      this.lastDrag = { x: e.clientX, y: e.clientY };
      this.yaw -= dx * factor * 1.4;
      this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - dy * factor * 1.4));
    }
  }

  // ---------------------------------------------------------------------------
  // MAIN GAME LOOP
  // ---------------------------------------------------------------------------
  _loop(now) {
    this._rafId = requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this._lastTime) / 1000));
    this._lastTime = now;

    // Animate exit beacon
    if (this.exitVisuals) {
      this.exitVisuals.ring.rotation.y += dt * 1.6;
      this.exitVisuals.ring.rotation.x = Math.sin(now * 0.002) * 0.35;
      this.exitVisuals.ring.position.y = 1.45 + Math.sin(now * 0.003) * 0.16;
    }

    // Animate spray particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.worldGroup.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
      } else {
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.material.opacity = (p.life / p.maxLife) * 0.85;
        p.mesh.scale.setScalar(1 + (1 - p.life / p.maxLife) * 1.6);
      }
    }

    // Interpolate remote multiplayer avatars smoothly
    for (const rp of this.remotePlayers.values()) {
      rp.group.position.lerp(rp.targetPos, Math.min(1, dt * 14));
      let diff = rp.targetYaw - rp.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      rp.group.rotation.y += diff * Math.min(1, dt * 14);
    }

    if (this.playing && !this.paused && !this.won && this.maze) {
      this.elapsedMs += dt * 1000;
      this._updatePlayer(dt);
      this.cb.onTick?.(this.elapsedMs);
      this.cb.onPoseTick?.(this.playerPos.x, this.playerPos.y, this.playerPos.z, this.yaw);
    }

    // Idle subtle camera sway on Home screen
    if (!this.playing) {
      this.camera.position.set(Math.sin(now * 0.0003) * 1.5, EYE_HEIGHT, Math.cos(now * 0.0003) * 1.5);
      this.camera.rotation.set(0, now * 0.00018, 0);
      this.viewmodel.visible = false;
    } else {
      this.viewmodel.visible = true;
    }

    this.renderer.render(this.scene, this.camera);
  }

  _updatePlayer(dt) {
    let moveF = 0;
    let moveR = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveF += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveF -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveR += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveR -= 1;

    // Combine touch joystick
    moveF -= this.touchMove.y;
    moveR += this.touchMove.x;

    const len = Math.hypot(moveF, moveR);
    const sprinting =
      this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint;
    const speed = sprinting ? SPRINT_SPEED : WALK_SPEED;

    if (len > 0.04) {
      const scale = Math.min(1, len);
      const nf = (moveF / len) * scale;
      const nr = (moveR / len) * scale;

      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      // Forward = (-sinY, -cosY), Right = (cosY, -sinY)
      const dx = (-sinY * nf + cosY * nr) * speed * dt;
      const dz = (-cosY * nf - sinY * nr) * speed * dt;

      this.playerPos.x += dx;
      this.playerPos.z += dz;
      this._resolveCollisions(this.playerPos);

      // Head bob & footstep cadence
      const bobSpeed = sprinting ? 13.5 : 9.2;
      this.bobPhase += dt * bobSpeed;
      this.stepAccum += dt * (sprinting ? 2.8 : 1.9);
      if (this.stepAccum >= 1) {
        this.stepAccum -= 1;
        this.cb.onFootstep?.(sprinting);
      }

      // Record trail breadcrumb every ~0.45m
      if (Math.hypot(this.playerPos.x - this.lastTrailPos.x, this.playerPos.z - this.lastTrailPos.z) > 0.45) {
        this.lastTrailPos = { x: this.playerPos.x, z: this.playerPos.z };
        this.pathTrail.push(this.lastTrailPos);
      }

      // Track cell visits
      const cid = this.maze.findNearestCell(this.playerPos.x, this.playerPos.z);
      if (cid !== this.lastCellId) {
        this.lastCellId = cid;
        this.visitedCells.add(cid);
        this.stepTransitions++;
      }
    } else {
      this.bobPhase = 0;
    }

    // Apply camera position + subtle head bob
    const bobY = len > 0.04 ? Math.sin(this.bobPhase) * 0.045 : 0;
    this.camera.position.set(this.playerPos.x, EYE_HEIGHT + bobY, this.playerPos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);

    // Spray can viewmodel sway & recoil
    this.sprayRecoil = Math.max(0, this.sprayRecoil - dt * 5.5);
    const swayX = len > 0.04 ? Math.cos(this.bobPhase * 0.5) * 0.014 : 0;
    const swayY = len > 0.04 ? Math.abs(Math.sin(this.bobPhase * 0.5)) * 0.016 : 0;
    this.viewmodel.position.set(
      0.35 + swayX,
      -0.34 - swayY + this.sprayRecoil * 0.04,
      -0.54 + this.sprayRecoil * 0.055
    );
    this.viewmodel.rotation.x = 0.14 + this.sprayRecoil * 0.24;

    // Check exit collision!
    const distToExit = Math.hypot(
      this.playerPos.x - this.maze.exitPos.x,
      this.playerPos.z - this.maze.exitPos.z
    );
    if (distToExit < 1.15) {
      this.won = true;
      this.keys.clear();
      if (document.pointerLockElement === this.canvas) {
        document.exitPointerLock();
      }
      this.pathTrail.push({ x: this.maze.exitPos.x, z: this.maze.exitPos.z });
      const shortestSteps = Math.max(1, this.maze.shortestPath.length - 1);
      const actualSteps = Math.max(shortestSteps, this.stepTransitions);
      const efficiency = Math.min(100, Math.round((shortestSteps / actualSteps) * 100));
      this.cb.onVictory?.({
        elapsedMs: this.elapsedMs,
        spraysUsed: this.spraysUsed,
        maxSprays: this.maxSprays,
        steps: actualSteps,
        shortestSteps,
        efficiency,
        pathTrail: this.pathTrail,
        sprayRecords: this.sprayRecords,
      });
    }
  }

  destroy() {
    cancelAnimationFrame(this._rafId);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mouseup', this._onMouseUp);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    this.renderer.dispose();
  }
}
