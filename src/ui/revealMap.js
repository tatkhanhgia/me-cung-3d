// =============================================================================
// Mê Cung 3D — Interactive Top-Down Map Reveal (Zoom, Pan, Shortest Path, Replay)
// =============================================================================

import { formatTime } from '../config.js';

export class RevealMapCanvas {
  constructor(canvas, tooltipEl) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.tooltip = tooltipEl;

    this.maze = null;
    this.pathTrail = [];
    this.sprayRecords = [];
    this.showShortest = false;

    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.dragging = false;
    this.lastPtr = { x: 0, y: 0 };

    this.replayProgress = 1; // 0..1
    this.replayRaf = null;

    this._bindEvents();
  }

  _bindEvents() {
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.16 : 0.86;
        this.zoom = Math.max(0.6, Math.min(5.5, this.zoom * factor));
        this.draw();
      },
      { passive: false }
    );

    this.canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastPtr = { x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture?.(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.dragging) {
        this.panX += e.clientX - this.lastPtr.x;
        this.panY += e.clientY - this.lastPtr.y;
        this.lastPtr = { x: e.clientX, y: e.clientY };
        this.draw();
        return;
      }
      this._updateTooltip(e);
    });

    const endDrag = () => {
      this.dragging = false;
    };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointerleave', () => {
      this.dragging = false;
      if (this.tooltip) this.tooltip.classList.add('hidden');
    });
  }

  setData(maze, pathTrail, sprayRecords) {
    this.maze = maze;
    this.pathTrail = pathTrail || [];
    this.sprayRecords = sprayRecords || [];
    this.resetView();
    this.replayProgress = 1;
    this.resize();
    this.draw();
  }

  setShowShortest(show) {
    this.showShortest = Boolean(show);
    this.draw();
  }

  resetView() {
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.draw();
  }

  replayPath() {
    if (this.replayRaf) cancelAnimationFrame(this.replayRaf);
    this.replayProgress = 0;
    const start = performance.now();
    const duration = 2600;
    const step = (now) => {
      this.replayProgress = Math.min(1, (now - start) / duration);
      this.draw();
      if (this.replayProgress < 1) {
        this.replayRaf = requestAnimationFrame(step);
      } else {
        this.replayRaf = null;
      }
    };
    this.replayRaf = requestAnimationFrame(step);
  }

  resize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(260, Math.floor(rect?.width || 480));
    const h = Math.max(240, Math.floor(rect?.height || 360));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.viewW = w;
    this.viewH = h;
    this.dpr = dpr;
  }

  _worldToScreen(wx, wz) {
    const b = this.maze.bounds;
    const mw = Math.max(1, b.maxX - b.minX);
    const mh = Math.max(1, b.maxZ - b.minZ);
    const pad = 28;
    const baseScale = Math.min((this.viewW - pad * 2) / mw, (this.viewH - pad * 2) / mh);
    const scale = baseScale * this.zoom;
    const midX = (b.minX + b.maxX) * 0.5;
    const midZ = (b.minZ + b.maxZ) * 0.5;
    return {
      x: this.viewW * 0.5 + (wx - midX) * scale + this.panX,
      y: this.viewH * 0.5 + (wz - midZ) * scale + this.panY,
      scale,
    };
  }

  _updateTooltip(e) {
    if (!this.maze || !this.tooltip || !this.sprayRecords.length) return;
    const rect = this.canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let found = null;
    for (const sp of this.sprayRecords) {
      const p = this._worldToScreen(sp.x, sp.z);
      if (Math.hypot(p.x - mx, p.y - my) < 12) {
        found = { sp, x: p.x, y: p.y };
        break;
      }
    }
    if (found) {
      this.tooltip.textContent = `${found.sp.name} · ${formatTime(found.sp.timeMs)}`;
      this.tooltip.style.left = `${Math.min(this.viewW - 140, Math.max(8, found.x + 10))}px`;
      this.tooltip.style.top = `${Math.max(8, found.y - 28)}px`;
      this.tooltip.classList.remove('hidden');
    } else {
      this.tooltip.classList.add('hidden');
    }
  }

  draw() {
    if (!this.maze || !this.viewW) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Dark blueprint canvas background
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Subtle grid dots
    ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
    for (let x = 20; x < this.viewW; x += 24) {
      for (let y = 20; y < this.viewH; y += 24) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }

    // 1. Shortest path (BFS) if toggled
    if (this.showShortest && this.maze.shortestPath.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = Math.max(2, 2.8 * Math.sqrt(this.zoom));
      ctx.setLineDash([7, 5]);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      this.maze.shortestPath.forEach((cid, idx) => {
        const c = this.maze.cells[cid];
        const p = this._worldToScreen(c.cx, c.cz);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // 2. Player walked path trail (supports Replay Path animation!)
    if (this.pathTrail.length > 1) {
      const count = Math.max(2, Math.floor(this.pathTrail.length * this.replayProgress));
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(2.2, 3.2 * Math.sqrt(this.zoom));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(56, 189, 248, 0.55)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const pt = this.pathTrail[i];
        const p = this._worldToScreen(pt.x, pt.z);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();

      // Moving dot during replay
      if (this.replayProgress < 1) {
        const head = this.pathTrail[count - 1];
        const hp = this._worldToScreen(head.x, head.z);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(hp.x, hp.y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Maze walls
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = Math.max(1.5, 2.1 * Math.sqrt(this.zoom));
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const w of this.maze.walls) {
      const p1 = this._worldToScreen(w.x1, w.z1);
      const p2 = this._worldToScreen(w.x2, w.z2);
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
    }
    ctx.stroke();

    // 4. Placed spray markers
    for (const sp of this.sprayRecords) {
      const p = this._worldToScreen(sp.x, sp.z);
      ctx.save();
      ctx.fillStyle = sp.color;
      ctx.shadowColor = sp.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(4, 4.6 * Math.sqrt(this.zoom)), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    // 5. Start & Exit markers
    const sp = this._worldToScreen(this.maze.startPos.x, this.maze.startPos.z);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    const ep = this._worldToScreen(this.maze.exitPos.x, this.maze.exitPos.z);
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(ep.x, ep.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
  }
}
