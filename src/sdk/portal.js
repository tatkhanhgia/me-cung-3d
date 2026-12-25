// =============================================================================
// Mê Cung 3D — ZingMe GTK Portal SDK Bridge + Local Standalone Fallback
// =============================================================================

const LOCAL_STORAGE_KEY = 'me_cung_3d_save_v1';
const LOCAL_LB_KEY = 'me_cung_3d_lb_v1';

const DEFAULT_SAVE = {
  nickname: '',
  totalCleared: 0,
  bestByLevel: {}, // { [levelId]: { timeMs, sprays, score, seed, updatedAt } }
  playedSeeds: {}, // { [`${levelId}:${seed}`]: true }
  settings: {
    bgmMode: 'calm',
    bgmVolume: 40,
    sfxVolume: 70,
    muted: false,
    sensitivity: 100,
    theme: 'dark',
  },
};

export class PortalBridge {
  constructor() {
    this.sdk = null;
    this.user = null;
    this.embedded = false;
    this.save = structuredClone(DEFAULT_SAVE);
  }

  async init() {
    this.sdk = window.PortalSDK || window.ZingMeSDK || null;
    if (this.sdk) {
      try {
        const info = this.sdk.init({ timeoutMs: 6000 });
        this.embedded = Boolean(info?.embedded);
        await this.sdk.ready();
        this.user = await this.sdk.getUser();
      } catch {
        this.user = null;
      }
    }

    await this.loadSave();
    return { user: this.user, embedded: this.embedded, save: this.save };
  }

  getDisplayName() {
    if (this.user?.displayName) return this.user.displayName;
    if (this.user?.username) return this.user.username;
    if (this.save.nickname) return this.save.nickname;
    return 'Khách Mê Cung';
  }

  getUserIdLabel() {
    if (this.user?.username) return `@${this.user.username}`;
    return 'Khách (Local)';
  }

  async loadSave() {
    let loaded = null;
    if (this.sdk) {
      try {
        loaded = await this.sdk.loadData();
      } catch {
        loaded = null;
      }
    }
    if (!loaded) {
      try {
        const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (raw) loaded = JSON.parse(raw);
      } catch {
        loaded = null;
      }
    }

    if (loaded && typeof loaded === 'object') {
      this.save = {
        ...structuredClone(DEFAULT_SAVE),
        ...loaded,
        bestByLevel: { ...(loaded.bestByLevel || {}) },
        playedSeeds: { ...(loaded.playedSeeds || {}) },
        settings: { ...DEFAULT_SAVE.settings, ...(loaded.settings || {}) },
      };
    }
    return this.save;
  }

  async persistSave() {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(this.save));
    } catch {
      // ignore quota error
    }
    if (this.sdk) {
      try {
        await this.sdk.saveData(this.save);
      } catch {
        // ignore network error
      }
    }
  }

  isSeedPlayed(levelId, seed) {
    return Boolean(this.save.playedSeeds[`${levelId}:${seed}`]);
  }

  async recordCompletion({ levelId, seed, elapsedMs, spraysUsed, efficiency, score, isFreshSeed }) {
    const key = `${levelId}:${seed}`;
    this.save.playedSeeds[key] = true;
    this.save.totalCleared = (this.save.totalCleared || 0) + 1;

    const prev = this.save.bestByLevel[levelId];
    let isNewBest = false;
    if (!prev || elapsedMs < prev.timeMs) {
      this.save.bestByLevel[levelId] = {
        timeMs: Math.round(elapsedMs),
        sprays: spraysUsed,
        score,
        seed,
        updatedAt: Date.now(),
      };
      isNewBest = true;
    }

    // Record in local per-level leaderboard table
    this._recordLocalLb(levelId, {
      name: this.getDisplayName(),
      timeMs: Math.round(elapsedMs),
      sprays: spraysUsed,
      score,
      seed,
      isSelf: true,
      at: Date.now(),
    });

    await this.persistSave();

    // Submit score to ZingMe GTK Portal Leaderboard
    let portalRank = null;
    if (this.sdk && isFreshSeed) {
      try {
        const res = await this.sdk.submitScore(score, {
          levelId,
          seed,
          timeMs: Math.round(elapsedMs),
          spraysUsed,
          efficiency,
        });
        if (res?.ok && res.rank) portalRank = res.rank;
      } catch {
        // ignore
      }
    }

    return { isNewBest, portalRank };
  }

  _recordLocalLb(levelId, entry) {
    try {
      const raw = localStorage.getItem(LOCAL_LB_KEY);
      const data = raw ? JSON.parse(raw) : {};
      const list = Array.isArray(data[levelId]) ? data[levelId] : [];
      list.push(entry);
      list.sort((a, b) => a.timeMs - b.timeMs || a.sprays - b.sprays);
      data[levelId] = list.slice(0, 15);
      localStorage.setItem(LOCAL_LB_KEY, JSON.stringify(data));
    } catch {
      // ignore
    }
  }

  getLocalLeaderboard(levelId) {
    try {
      const raw = localStorage.getItem(LOCAL_LB_KEY);
      const data = raw ? JSON.parse(raw) : {};
      return Array.isArray(data[levelId]) ? data[levelId] : [];
    } catch {
      return [];
    }
  }
}
