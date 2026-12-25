// =============================================================================
// Mê Cung 3D — Unified 3-Topology Maze Generator (Square, Polar/Circular, Hex)
// =============================================================================
// Outputs a unified geometry format:
//   - cells: [{ id, cx, cz, neighbors: number[] }]
//   - walls: [{ id, x1, z1, x2, z2, nx, nz, length, isOuter }]
//   - startCellId, exitCellId
//   - startPos: { x, z, yaw }
//   - exitPos: { x, z }
//   - bounds: { minX, maxX, minZ, maxZ }
//   - shortestPath: number[] (cell IDs from start to exit)
//   - cellSize, wallHeight, level, seed
// =============================================================================

import { createRng } from '../config.js';

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function bfsDistances(cells, startId) {
  const n = cells.length;
  const dist = new Int32Array(n).fill(-1);
  const parent = new Int32Array(n).fill(-1);
  const queue = [startId];
  dist[startId] = 0;
  let head = 0;
  let farthest = startId;

  while (head < queue.length) {
    const u = queue[head++];
    if (dist[u] > dist[farthest]) farthest = u;
    for (const v of cells[u].neighbors) {
      if (dist[v] === -1) {
        dist[v] = dist[u] + 1;
        parent[v] = u;
        queue.push(v);
      }
    }
  }
  return { dist, parent, farthest };
}

function reconstructPath(parent, startId, endId) {
  const path = [];
  let cur = endId;
  while (cur !== -1) {
    path.push(cur);
    if (cur === startId) break;
    cur = parent[cur];
  }
  path.reverse();
  return path;
}

function makeWall(id, x1, z1, x2, z2, isOuter = false) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const length = Math.hypot(dx, dz);
  const nx = length > 1e-6 ? -dz / length : 0;
  const nz = length > 1e-6 ? dx / length : 1;
  return { id, x1, z1, x2, z2, nx, nz, length, isOuter };
}

function computeStartYaw(cells, startId) {
  const c = cells[startId];
  if (!c.neighbors.length) return 0;
  const n = cells[c.neighbors[0]];
  // Three.js camera looks down -Z when yaw = 0: forward = (-sin(yaw), -cos(yaw))
  const dx = n.cx - c.cx;
  const dz = n.cz - c.cz;
  return Math.atan2(-dx, -dz);
}

// -----------------------------------------------------------------------------
// 1. SQUARE GRID GENERATOR (with optional braiding for loops)
// -----------------------------------------------------------------------------
function generateSquareMaze(level, rng) {
  const N = level.size;
  const cs = level.cellSize;
  const half = (N * cs) / 2;

  const cells = [];
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      cells.push({
        id: r * N + c,
        r,
        c,
        cx: c * cs + cs * 0.5 - half,
        cz: r * cs + cs * 0.5 - half,
        neighbors: [],
      });
    }
  }

  // Track open passages using undirected edge keys
  const openEdges = new Set();
  const edgeKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

  const visited = new Uint8Array(N * N);
  const stack = [0];
  visited[0] = 1;

  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const r = Math.floor(cur / N);
    const c = cur % N;
    const candidates = [];

    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < N && nc >= 0 && nc < N) {
        const nid = nr * N + nc;
        if (!visited[nid]) candidates.push(nid);
      }
    }

    if (candidates.length > 0) {
      const next = candidates[Math.floor(rng() * candidates.length)];
      visited[next] = 1;
      openEdges.add(edgeKey(cur, next));
      cells[cur].neighbors.push(next);
      cells[next].neighbors.push(cur);
      stack.push(next);
    } else {
      stack.pop();
    }
  }

  // Optional braiding: remove some dead-end walls to create loops
  if (level.braidRatio > 0) {
    const deadEnds = cells.filter((cell) => cell.neighbors.length === 1);
    shuffle(deadEnds, rng);
    const toOpen = Math.floor(deadEnds.length * level.braidRatio);
    for (let i = 0; i < toOpen; i++) {
      const cell = deadEnds[i];
      const closedAdj = [];
      for (const [dr, dc] of dirs) {
        const nr = cell.r + dr;
        const nc = cell.c + dc;
        if (nr >= 0 && nr < N && nc >= 0 && nc < N) {
          const nid = nr * N + nc;
          if (!openEdges.has(edgeKey(cell.id, nid))) {
            closedAdj.push(nid);
          }
        }
      }
      if (closedAdj.length > 0) {
        const pick = closedAdj[Math.floor(rng() * closedAdj.length)];
        openEdges.add(edgeKey(cell.id, pick));
        cells[cell.id].neighbors.push(pick);
        cells[pick].neighbors.push(cell.id);
      }
    }
  }

  // Build wall segments
  const walls = [];
  let wid = 0;

  // Outer perimeter
  for (let c = 0; c < N; c++) {
    const x1 = c * cs - half;
    const x2 = (c + 1) * cs - half;
    walls.push(makeWall(wid++, x1, -half, x2, -half, true)); // top
    walls.push(makeWall(wid++, x2, half, x1, half, true)); // bottom
  }
  for (let r = 0; r < N; r++) {
    const z1 = r * cs - half;
    const z2 = (r + 1) * cs - half;
    walls.push(makeWall(wid++, -half, z2, -half, z1, true)); // left
    walls.push(makeWall(wid++, half, z1, half, z2, true)); // right
  }

  // Interior walls
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const id = r * N + c;
      // Right wall
      if (c + 1 < N && !openEdges.has(edgeKey(id, id + 1))) {
        const x = (c + 1) * cs - half;
        const z1 = r * cs - half;
        const z2 = (r + 1) * cs - half;
        walls.push(makeWall(wid++, x, z1, x, z2, false));
      }
      // Bottom wall
      if (r + 1 < N && !openEdges.has(edgeKey(id, id + N))) {
        const z = (r + 1) * cs - half;
        const x1 = c * cs - half;
        const x2 = (c + 1) * cs - half;
        walls.push(makeWall(wid++, x1, z, x2, z, false));
      }
    }
  }

  const startCellId = 0;
  const { parent, farthest } = bfsDistances(cells, startCellId);
  const exitCellId = farthest;
  const shortestPath = reconstructPath(parent, startCellId, exitCellId);

  return {
    cells,
    walls,
    startCellId,
    exitCellId,
    shortestPath,
    bounds: { minX: -half, maxX: half, minZ: -half, maxZ: half },
  };
}

// -----------------------------------------------------------------------------
// 2. POLAR / CIRCULAR CONCENTRIC RINGS MAZE (Level 3)
// -----------------------------------------------------------------------------
function generatePolarMaze(level, rng) {
  const numRings = level.rings; // 5 rings around center room (ring 0..5)
  const dr = level.cellSize;

  // Sector count per ring (doubles when circumference gets wide)
  const ringCounts = [1];
  for (let r = 1; r <= numRings; r++) {
    if (r === 1) ringCounts.push(6);
    else {
      const prev = ringCounts[r - 1];
      const arc = (2 * Math.PI * (r * dr)) / prev;
      ringCounts.push(arc > dr * 1.65 ? prev * 2 : prev);
    }
  }

  // Create cells
  const cells = [];
  const ringOffset = [];
  for (let r = 0; r <= numRings; r++) {
    ringOffset.push(cells.length);
    const count = ringCounts[r];
    for (let s = 0; s < count; s++) {
      const a0 = (s / count) * Math.PI * 2;
      const a1 = ((s + 1) / count) * Math.PI * 2;
      const aMid = (a0 + a1) * 0.5;
      const rMid = r === 0 ? 0 : (r + 0.5) * dr;
      cells.push({
        id: cells.length,
        ring: r,
        sector: s,
        a0,
        a1,
        cx: r === 0 ? 0 : Math.cos(aMid) * rMid,
        cz: r === 0 ? 0 : Math.sin(aMid) * rMid,
        neighbors: [],
        adj: [], // potential graph neighbors
      });
    }
  }

  const cellAt = (r, s) => ringOffset[r] + ((s % ringCounts[r]) + ringCounts[r]) % ringCounts[r];

  // Build adjacency graph
  for (let r = 0; r <= numRings; r++) {
    const count = ringCounts[r];
    for (let s = 0; s < count; s++) {
      const id = cellAt(r, s);
      // Same ring clockwise / counter-clockwise
      if (r > 0) {
        cells[id].adj.push(cellAt(r, s + 1));
        cells[id].adj.push(cellAt(r, s - 1));
      }
      // Outward connections
      if (r < numRings) {
        const nextCount = ringCounts[r + 1];
        const ratio = nextCount / count;
        for (let k = 0; k < ratio; k++) {
          const outId = cellAt(r + 1, s * ratio + k);
          cells[id].adj.push(outId);
          cells[outId].adj.push(id);
        }
      }
    }
  }

  // Randomized DFS from center outward
  const openEdges = new Set();
  const edgeKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const visited = new Uint8Array(cells.length);
  const stack = [0];
  visited[0] = 1;

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const unvisited = cells[cur].adj.filter((nid) => !visited[nid]);
    if (unvisited.length > 0) {
      const next = unvisited[Math.floor(rng() * unvisited.length)];
      visited[next] = 1;
      openEdges.add(edgeKey(cur, next));
      cells[cur].neighbors.push(next);
      cells[next].neighbors.push(cur);
      stack.push(next);
    } else {
      stack.pop();
    }
  }

  // Light braiding on outer rings
  if (level.braidRatio > 0) {
    const deadEnds = cells.filter((c) => c.ring > 0 && c.neighbors.length === 1);
    shuffle(deadEnds, rng);
    const toOpen = Math.floor(deadEnds.length * level.braidRatio);
    for (let i = 0; i < toOpen; i++) {
      const cell = deadEnds[i];
      const closed = cell.adj.filter((nid) => !openEdges.has(edgeKey(cell.id, nid)));
      if (closed.length > 0) {
        const pick = closed[Math.floor(rng() * closed.length)];
        openEdges.add(edgeKey(cell.id, pick));
        cells[cell.id].neighbors.push(pick);
        cells[pick].neighbors.push(cell.id);
      }
    }
  }

  // Build wall segments (tessellated arcs + radial spokes)
  const walls = [];
  let wid = 0;

  function addArcWall(radius, a0, a1, isOuter) {
    const arcLen = radius * (a1 - a0);
    const segs = Math.max(2, Math.ceil(arcLen / 2.2));
    for (let i = 0; i < segs; i++) {
      const t0 = a0 + ((a1 - a0) * i) / segs;
      const t1 = a0 + ((a1 - a0) * (i + 1)) / segs;
      walls.push(
        makeWall(
          wid++,
          Math.cos(t0) * radius,
          Math.sin(t0) * radius,
          Math.cos(t1) * radius,
          Math.sin(t1) * radius,
          isOuter
        )
      );
    }
  }

  for (let r = 1; r <= numRings; r++) {
    const count = ringCounts[r];
    const rInner = r * dr;
    const rOuter = (r + 1) * dr;
    const prevCount = ringCounts[r - 1];
    const ratio = count / prevCount;

    for (let s = 0; s < count; s++) {
      const id = cellAt(r, s);
      const a0 = (s / count) * Math.PI * 2;
      const a1 = ((s + 1) / count) * Math.PI * 2;

      // Inner arc wall (between this cell and its inward parent)
      const inId = cellAt(r - 1, Math.floor(s / ratio));
      if (!openEdges.has(edgeKey(id, inId))) {
        addArcWall(rInner, a0, a1, false);
      }

      // Radial spoke wall (between sector s and s+1 at angle a1)
      const cwId = cellAt(r, s + 1);
      if (!openEdges.has(edgeKey(id, cwId))) {
        walls.push(
          makeWall(
            wid++,
            Math.cos(a1) * rInner,
            Math.sin(a1) * rInner,
            Math.cos(a1) * rOuter,
            Math.sin(a1) * rOuter,
            false
          )
        );
      }

      // Outer boundary of the outermost ring
      if (r === numRings) {
        addArcWall(rOuter, a0, a1, true);
      }
    }
  }

  // Exit at center (0), Start on outermost ring at farthest cell from center!
  const exitCellId = 0;
  const fromCenter = bfsDistances(cells, exitCellId);
  let startCellId = ringOffset[numRings];
  let bestDist = -1;
  for (let s = 0; s < ringCounts[numRings]; s++) {
    const id = cellAt(numRings, s);
    if (fromCenter.dist[id] > bestDist) {
      bestDist = fromCenter.dist[id];
      startCellId = id;
    }
  }
  const fromStart = bfsDistances(cells, startCellId);
  const shortestPath = reconstructPath(fromStart.parent, startCellId, exitCellId);

  const maxR = (numRings + 1) * dr;
  return {
    cells,
    walls,
    startCellId,
    exitCellId,
    shortestPath,
    bounds: { minX: -maxR, maxX: maxR, minZ: -maxR, maxZ: maxR },
  };
}

// -----------------------------------------------------------------------------
// 3. HEXAGONAL HONEYCOMB MAZE (Level 4 — 61 cells, 6 directions!)
// -----------------------------------------------------------------------------
function generateHexMaze(level, rng) {
  const R = level.radius; // R = 4 => 1 + 3*4*5 = 61 cells!
  // Hex circumradius such that flat-to-flat corridor width ~ cellSize
  const hexSize = level.cellSize / Math.sqrt(3);

  // Pointy-top axial coordinates (q, r) with |q| <= R, |r| <= R, |q + r| <= R
  const cells = [];
  const coordMap = new Map();

  for (let q = -R; q <= R; q++) {
    for (let r = -R; r <= R; r++) {
      const s = -q - r;
      if (Math.abs(s) <= R) {
        const cx = hexSize * Math.sqrt(3) * (q + r / 2);
        const cz = hexSize * 1.5 * r;
        const id = cells.length;
        cells.push({ id, q, r, cx, cz, neighbors: [] });
        coordMap.set(`${q},${r}`, id);
      }
    }
  }

  // 6 pointy-top directions matching edge indices (i -> vertex i to i+1)
  // Vertices of pointy-top hex at angles: 30°, 90°, 150°, 210°, 270°, 330°
  // Edge i connects vertex i to (i+1)%6; outward normal is at 60° + i*60°:
  // i=0 (60°):  (+0, +1)  -> (q, r+1)
  // i=1 (120°): (-1, +1)  -> (q-1, r+1)
  // i=2 (180°): (-1,  0)  -> (q-1, r)
  // i=3 (240°): ( 0, -1)  -> (q, r-1)
  // i=4 (300°): (+1, -1)  -> (q+1, r-1)
  // i=5 (0°):   (+1,  0)  -> (q+1, r)
  const hexDirs = [
    [0, 1],
    [-1, 1],
    [-1, 0],
    [0, -1],
    [1, -1],
    [1, 0],
  ];

  const openEdges = new Set();
  const edgeKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

  const visited = new Uint8Array(cells.length);
  const stack = [0];
  visited[0] = 1;

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const cell = cells[cur];
    const candidates = [];
    for (const [dq, dr] of hexDirs) {
      const nid = coordMap.get(`${cell.q + dq},${cell.r + dr}`);
      if (nid !== undefined && !visited[nid]) candidates.push(nid);
    }
    if (candidates.length > 0) {
      const next = candidates[Math.floor(rng() * candidates.length)];
      visited[next] = 1;
      openEdges.add(edgeKey(cur, next));
      cells[cur].neighbors.push(next);
      cells[next].neighbors.push(cur);
      stack.push(next);
    } else {
      stack.pop();
    }
  }

  if (level.braidRatio > 0) {
    const deadEnds = cells.filter((c) => c.neighbors.length === 1);
    shuffle(deadEnds, rng);
    const toOpen = Math.floor(deadEnds.length * level.braidRatio);
    for (let i = 0; i < toOpen; i++) {
      const cell = deadEnds[i];
      const closed = [];
      for (const [dq, dr] of hexDirs) {
        const nid = coordMap.get(`${cell.q + dq},${cell.r + dr}`);
        if (nid !== undefined && !openEdges.has(edgeKey(cell.id, nid))) {
          closed.push(nid);
        }
      }
      if (closed.length > 0) {
        const pick = closed[Math.floor(rng() * closed.length)];
        openEdges.add(edgeKey(cell.id, pick));
        cells[cell.id].neighbors.push(pick);
        cells[pick].neighbors.push(cell.id);
      }
    }
  }

  // Build unique walls
  const walls = [];
  let wid = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const cell of cells) {
    for (let i = 0; i < 6; i++) {
      const [dq, dr] = hexDirs[i];
      const nid = coordMap.get(`${cell.q + dq},${cell.r + dr}`);
      const isOuter = nid === undefined;

      // Avoid duplicating interior walls: only emit if outer OR cell.id < nid
      if (!isOuter && cell.id > nid) continue;
      if (!isOuter && openEdges.has(edgeKey(cell.id, nid))) continue;

      const a0 = ((60 * i + 30) * Math.PI) / 180;
      const a1 = ((60 * ((i + 1) % 6) + 30) * Math.PI) / 180;
      const x1 = cell.cx + hexSize * Math.cos(a0);
      const z1 = cell.cz + hexSize * Math.sin(a0);
      const x2 = cell.cx + hexSize * Math.cos(a1);
      const z2 = cell.cz + hexSize * Math.sin(a1);

      minX = Math.min(minX, x1, x2);
      maxX = Math.max(maxX, x1, x2);
      minZ = Math.min(minZ, z1, z2);
      maxZ = Math.max(maxZ, z1, z2);

      walls.push(makeWall(wid++, x1, z1, x2, z2, isOuter));
    }
  }

  // Pick diameter endpoints (farthest from 0, then farthest from that) for epic path length
  const pass1 = bfsDistances(cells, 0);
  const startCellId = pass1.farthest;
  const pass2 = bfsDistances(cells, startCellId);
  const exitCellId = pass2.farthest;
  const shortestPath = reconstructPath(pass2.parent, startCellId, exitCellId);

  return {
    cells,
    walls,
    startCellId,
    exitCellId,
    shortestPath,
    bounds: { minX, maxX, minZ, maxZ },
  };
}

// -----------------------------------------------------------------------------
// PUBLIC ENTRYPOINT
// -----------------------------------------------------------------------------
export function generateMaze(level, seedStr) {
  const rng = createRng(`${level.id}:${seedStr}`);
  let raw;
  if (level.type === 'polar') {
    raw = generatePolarMaze(level, rng);
  } else if (level.type === 'hex') {
    raw = generateHexMaze(level, rng);
  } else {
    raw = generateSquareMaze(level, rng);
  }

  const startCell = raw.cells[raw.startCellId];
  const exitCell = raw.cells[raw.exitCellId];

  const startPos = {
    x: startCell.cx,
    z: startCell.cz,
    yaw: computeStartYaw(raw.cells, raw.startCellId),
  };
  const exitPos = {
    x: exitCell.cx,
    z: exitCell.cz,
  };

  function findNearestCell(x, z) {
    let bestId = 0;
    let bestD2 = Infinity;
    for (let i = 0; i < raw.cells.length; i++) {
      const c = raw.cells[i];
      const dx = x - c.cx;
      const dz = z - c.cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestId = i;
      }
    }
    return bestId;
  }

  return {
    ...raw,
    startPos,
    exitPos,
    level,
    seed: seedStr,
    cellSize: level.cellSize,
    wallHeight: level.wallHeight,
    findNearestCell,
  };
}
