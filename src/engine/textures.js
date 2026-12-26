// =============================================================================
// Mê Cung 3D — Procedural Stone/Tile PBR Textures & 10 Neon Spray Decals
// =============================================================================

import * as THREE from 'three';
import { SPRAYS } from '../config.js';

function seededNoise(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createSlateWallTextures() {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');

  const rand = seededNoise(90210);

  // Mid-slate stone base (balanced for Three.js r174 SRGBColorSpace -> linear)
  ctx.fillStyle = '#6c7788';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Stone block coursing (4 rows x 2 columns offset)
  const rows = 4;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (size * 0.25);
    const cols = 2;
    const colW = size / cols;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const y = r * rowH;
      const shade = 102 + Math.floor(rand() * 26);
      const blue = shade + 14 + Math.floor(rand() * 10);
      ctx.fillStyle = `rgb(${shade}, ${shade + 7}, ${blue})`;
      ctx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);

      const bVal = 122 + Math.floor(rand() * 28);
      bctx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bctx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);
    }
  }

  // Fine mineral grain & subtle horizontal slate striations
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1 + rand() * 5;
    const h = 1 + rand() * 2;
    const light = rand() > 0.5;
    ctx.fillStyle = light ? 'rgba(226, 238, 255, 0.09)' : 'rgba(18, 24, 34, 0.12)';
    ctx.fillRect(x, y, w, h);
    bctx.fillStyle = light ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.09)';
    bctx.fillRect(x, y, w, h);
  }

  // Recessed mortar seams
  ctx.strokeStyle = 'rgba(20, 26, 36, 0.85)';
  ctx.lineWidth = 3;
  bctx.strokeStyle = 'rgb(28, 28, 28)';
  bctx.lineWidth = 4;
  for (let r = 0; r <= rows; r++) {
    const y = r * rowH;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(size, y);
    bctx.stroke();
  }
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (size * 0.25);
    const y0 = r * rowH;
    const y1 = (r + 1) * rowH;
    for (let c = 0; c <= 2; c++) {
      const x = (c * (size / 2) + offset) % size;
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.lineTo(x, y1);
      ctx.stroke();
      bctx.beginPath();
      bctx.moveTo(x, y0);
      bctx.lineTo(x, y1);
      bctx.stroke();
    }
  }

  // Subtle top/bottom ambient occlusion gradient on wall
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, 'rgba(12, 18, 28, 0.24)');
  grad.addColorStop(0.14, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(0.84, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(1, 'rgba(12, 18, 28, 0.30)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = 4;

  return { map, bumpMap };
}

export function createFloorTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = seededNoise(4242);

  ctx.fillStyle = '#525e70';
  ctx.fillRect(0, 0, size, size);

  const tiles = 4;
  const step = size / tiles;
  for (let r = 0; r < tiles; r++) {
    for (let c = 0; c < tiles; c++) {
      const v = 78 + Math.floor(rand() * 22);
      ctx.fillStyle = `rgb(${v}, ${v + 8}, ${v + 18})`;
      ctx.fillRect(c * step + 3, r * step + 3, step - 6, step - 6);
    }
  }

  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(225,238,255,0.07)' : 'rgba(12,18,28,0.11)';
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = 'rgba(18, 24, 34, 0.85)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= tiles; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createCeilingTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = seededNoise(777);

  ctx.fillStyle = '#475263';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.1)';
    ctx.fillRect(rand() * size, rand() * size, 3, 3);
  }

  ctx.strokeStyle = 'rgba(20, 26, 36, 0.72)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// -----------------------------------------------------------------------------
// PROCEDURAL NEON SPRAY PAINT DECAL TEXTURES (10 icons + splatter & drips)
// -----------------------------------------------------------------------------
const sprayTexCache = new Map();

export function getSprayTexture(sprayId, arrowDir = 'right') {
  const key = sprayId === 'arrow' ? `arrow:${arrowDir}` : sprayId;
  if (sprayTexCache.has(key)) return sprayTexCache.get(key);

  const def = SPRAYS.find((s) => s.id === sprayId) || SPRAYS[0];
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = seededNoise(sprayId.charCodeAt(0) * 997 + arrowDir.charCodeAt(0) * 31);

  ctx.clearRect(0, 0, size, size);

  // Soft aerosol overspray mist halo
  const halo = ctx.createRadialGradient(size / 2, size / 2, 18, size / 2, size / 2, 108);
  halo.addColorStop(0, def.color + '44');
  halo.addColorStop(0.55, def.color + '18');
  halo.addColorStop(1, def.color + '00');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  // Spray speckle droplets around center
  for (let i = 0; i < 240; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 28 + Math.pow(rand(), 0.75) * 86;
    const px = size / 2 + Math.cos(angle) * dist;
    const py = size / 2 + Math.sin(angle) * dist;
    const r = 0.7 + rand() * 2.2;
    ctx.fillStyle = def.color;
    ctx.globalAlpha = 0.16 + rand() * 0.55;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Draw crisp neon symbol with glow
  ctx.save();
  ctx.translate(size / 2, size / 2);
  if (sprayId === 'arrow') {
    if (arrowDir === 'left') ctx.rotate(Math.PI);
    else if (arrowDir === 'up') ctx.rotate(-Math.PI / 2);
  }

  ctx.strokeStyle = def.color;
  ctx.fillStyle = def.color;
  ctx.lineWidth = 20;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = def.glow;
  ctx.shadowBlur = 22;

  switch (sprayId) {
    case 'check':
      ctx.beginPath();
      ctx.moveTo(-64, 6);
      ctx.lineTo(-16, 54);
      ctx.lineTo(68, -48);
      ctx.stroke();
      break;
    case 'arrow':
      ctx.beginPath();
      ctx.moveTo(-68, 0);
      ctx.lineTo(54, 0);
      ctx.moveTo(12, -46);
      ctx.lineTo(62, 0);
      ctx.lineTo(12, 46);
      ctx.stroke();
      break;
    case 'cross':
      ctx.beginPath();
      ctx.moveTo(-56, -56);
      ctx.lineTo(56, 56);
      ctx.moveTo(56, -56);
      ctx.lineTo(-56, 56);
      ctx.stroke();
      break;
    case 'question':
      ctx.beginPath();
      ctx.arc(0, -28, 34, Math.PI * 1.05, Math.PI * 2.22);
      ctx.quadraticCurveTo(32, 6, 0, 22);
      ctx.lineTo(0, 34);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 66, 11, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'skull':
      ctx.beginPath();
      ctx.arc(0, -14, 54, Math.PI * 0.85, Math.PI * 2.15);
      ctx.lineTo(36, 48);
      ctx.lineTo(-36, 48);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(-20, -10, 14, 0, Math.PI * 2);
      ctx.arc(20, -10, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-16, 26, 8, 22);
      ctx.fillRect(-4, 26, 8, 22);
      ctx.fillRect(8, 26, 8, 22);
      ctx.globalCompositeOperation = 'source-over';
      break;
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 === 0 ? 68 : 30;
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'loop':
      ctx.lineWidth = 17;
      ctx.beginPath();
      ctx.arc(0, 0, 50, -Math.PI * 0.8, Math.PI * 0.05);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(50, -24);
      ctx.lineTo(50, 10);
      ctx.lineTo(20, 8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 50, Math.PI * 0.2, Math.PI * 1.05);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-50, 24);
      ctx.lineTo(-50, -10);
      ctx.lineTo(-20, -8);
      ctx.stroke();
      break;
    case 'steps':
      ctx.beginPath();
      ctx.ellipse(-28, -20, 18, 30, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-24, 28, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(28, 2, 18, 30, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(24, 50, 12, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'home':
      ctx.beginPath();
      ctx.moveTo(-66, -2);
      ctx.lineTo(0, -64);
      ctx.lineTo(66, -2);
      ctx.lineTo(48, -2);
      ctx.lineTo(48, 58);
      ctx.lineTo(14, 58);
      ctx.lineTo(14, 16);
      ctx.lineTo(-14, 16);
      ctx.lineTo(-14, 58);
      ctx.lineTo(-48, 58);
      ctx.lineTo(-48, -2);
      ctx.closePath();
      ctx.fill();
      break;
    case 'exit':
      ctx.lineWidth = 17;
      ctx.beginPath();
      ctx.moveTo(-12, -56);
      ctx.lineTo(-56, -56);
      ctx.lineTo(-56, 56);
      ctx.lineTo(-12, 56);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-16, 0);
      ctx.lineTo(58, 0);
      ctx.moveTo(26, -32);
      ctx.lineTo(60, 0);
      ctx.lineTo(26, 32);
      ctx.stroke();
      break;
  }

  // Paint drips (authentic street spray feel!)
  ctx.shadowBlur = 6;
  ctx.lineWidth = 3.5;
  for (let d = 0; d < 3; d++) {
    const dx = -38 + d * 38 + (rand() - 0.5) * 18;
    const dy = 24 + rand() * 20;
    const len = 18 + rand() * 34;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(dx, dy);
    ctx.lineTo(dx, dy + len);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(dx, dy + len, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  sprayTexCache.set(key, tex);
  return tex;
}
