// =============================================================================
// Mê Cung 3D — Procedural WebAudio BGM (Calm / Rain / Dawn) & Foley SFX
// =============================================================================

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmMode = 'calm'; // 'calm' | 'rain' | 'dawn' | 'off'
    this.bgmVolume = 0.4;
    this.sfxVolume = 0.7;

    this.bgmGain = null;
    this.sfxGain = null;
    this.bgmNodes = [];
    this.bgmTimer = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();

      this.bgmGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.bgmGain.connect(this.ctx.destination);
      this.sfxGain.connect(this.ctx.destination);
      this._applyVolumes();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _applyVolumes() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.bgmGain.gain.setTargetAtTime(this.muted ? 0 : this.bgmVolume * 0.35, now, 0.08);
    this.sfxGain.gain.setTargetAtTime(this.muted ? 0 : this.sfxVolume, now, 0.04);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._applyVolumes();
  }

  setBgmVolume(pct) {
    this.bgmVolume = Math.max(0, Math.min(1, pct / 100));
    this._applyVolumes();
  }

  setSfxVolume(pct) {
    this.sfxVolume = Math.max(0, Math.min(1, pct / 100));
    this._applyVolumes();
  }

  setBgmMode(mode) {
    this.bgmMode = mode;
    this.stopBgm();
    if (mode !== 'off') {
      this.startBgm();
    }
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    for (const n of this.bgmNodes) {
      try {
        n.stop?.();
        n.disconnect?.();
      } catch {
        // ignore
      }
    }
    this.bgmNodes = [];
  }

  startBgm() {
    if (this.bgmMode === 'off') return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.stopBgm();

    if (this.bgmMode === 'rain') {
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.95 * b2 + w * 0.048;
        data[i] = (b0 + b1 + b2) * 0.55;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1100;
      src.connect(filter);
      filter.connect(this.bgmGain);
      src.start();
      this.bgmNodes.push(src, filter);
      return;
    }

    // Ambient chord pads for 'calm' or 'dawn'
    const chords =
      this.bgmMode === 'dawn'
        ? [
            [220.0, 277.18, 329.63], // A maj
            [246.94, 293.66, 369.99], // B min
            [196.0, 246.94, 293.66], // G maj
            [220.0, 277.18, 329.63],
          ]
        : [
            [146.83, 220.0, 261.63], // Dm7 feel
            [130.81, 196.0, 246.94], // Cmaj7
            [110.0, 164.81, 220.0], // Am
            [116.54, 174.61, 220.0], // Bbmaj7
          ];

    let chordIdx = 0;
    const playChord = () => {
      if (!this.ctx || this.bgmMode === 'off') return;
      const now = this.ctx.currentTime;
      const notes = chords[chordIdx % chords.length];
      chordIdx++;
      for (const freq of notes) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = this.bgmMode === 'dawn' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.14, now + 1.4);
        gain.gain.linearRampToValueAtTime(0.0001, now + 5.2);
        osc.connect(gain);
        gain.connect(this.bgmGain);
        osc.start(now);
        osc.stop(now + 5.4);
      }
    };

    playChord();
    this.bgmTimer = setInterval(playChord, 4600);
  }

  playSpray() {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const dur = 0.24;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(3400, now);
    filter.Q.value = 0.9;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.42, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + dur);
  }

  playErase() {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.16);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playFootstep(sprint = false) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const base = sprint ? 115 : 92;
    osc.frequency.setValueAtTime(base + Math.random() * 22, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.065);
    gain.gain.setValueAtTime(sprint ? 0.14 : 0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playVictory() {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.24, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }
}
