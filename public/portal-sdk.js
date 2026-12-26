/**
 * ZingMe GTK Portal SDK (v1.0.0)
 * Zero-dependency UMD/IIFE browser client for HTML5 games hosted in ZingMe GTK.
 *
 * Exposes `window.ZingMeSDK` and alias `window.PortalSDK`.
 * Communicates with the parent portal via `window.postMessage` using structured
 * request/response envelopes (`{ channel: 'zingme-gtk-sdk', id, type, payload }`).
 * Automatically degrades gracefully to localStorage when opened standalone outside an iframe.
 */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    var api = factory();
    root.ZingMeSDK = api;
    root.PortalSDK = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var CHANNEL = 'zingme-gtk-sdk';
  var VERSION = '1.0.0';
  var DEFAULT_TIMEOUT_MS = 8000;

  var state = {
    initialized: false,
    portalOrigin: '*',
    timeoutMs: DEFAULT_TIMEOUT_MS,
    debug: false,
    listenerAttached: false,
    seq: 0,
    pending: Object.create(null),
    eventHandlers: Object.create(null),
  };

  function log() {
    if (!state.debug || typeof console === 'undefined' || !console.debug) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift('[ZingMeSDK]');
    console.debug.apply(console, args);
  }

  function isBrowser() {
    return typeof window !== 'undefined' && typeof document !== 'undefined';
  }

  function isEmbedded() {
    if (!isBrowser()) return false;
    try {
      return window.self !== window.top && !!window.parent;
    } catch (_err) {
      // Cross-origin access to window.top throws SecurityError, which means we ARE embedded.
      return true;
    }
  }

  function inferPortalOrigin() {
    if (!isBrowser()) return '*';
    try {
      if (document.referrer) {
        var parsed = new URL(document.referrer);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          return parsed.origin;
        }
      }
    } catch (_err) {
      // Fall through to wildcard in local dev / file:// / empty referrer
    }
    return '*';
  }

  function getStandaloneStorageKey(suffix) {
    var path = isBrowser() && window.location ? window.location.pathname : 'standalone';
    return 'zingme_sdk_standalone:' + path + ':' + suffix;
  }

  function safeLocalStorageGet(key) {
    if (!isBrowser()) return null;
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (_err) {
      return null;
    }
  }

  function safeLocalStorageSet(key, value) {
    if (!isBrowser()) return false;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_err) {
      return false;
    }
  }

  function emitEvent(eventName, payload) {
    var list = state.eventHandlers[eventName];
    if (!list || !list.length) return;
    for (var i = 0; i < list.length; i++) {
      try {
        list[i](payload);
      } catch (err) {
        if (typeof console !== 'undefined' && console.error) {
          console.error('[ZingMeSDK] Event handler error for "' + eventName + '":', err);
        }
      }
    }
  }

  function handleMessage(event) {
    if (!isBrowser()) return;
    if (event.source !== window.parent) return;

    if (state.portalOrigin && state.portalOrigin !== '*') {
      if (event.origin !== state.portalOrigin) {
        log('Ignored message from unexpected origin:', event.origin, 'expected:', state.portalOrigin);
        return;
      }
    }

    var msg = event.data;
    if (!msg || typeof msg !== 'object' || msg.channel !== CHANNEL) return;

    // Handle portal-initiated push events (no pending request id)
    if (msg.type && !msg.id) {
      log('Received portal event:', msg.type, msg.payload);
      emitEvent(msg.type, msg.payload);
      return;
    }

    if (!msg.id || !state.pending[msg.id]) return;

    var entry = state.pending[msg.id];
    delete state.pending[msg.id];
    if (entry.timer) clearTimeout(entry.timer);

    log('Received response:', msg.id, msg);

    if (msg.ok === false || msg.error) {
      entry.reject(new Error(msg.error || 'Portal SDK request failed'));
    } else {
      entry.resolve(msg.data !== undefined ? msg.data : msg.payload);
    }
  }

  function ensureInitialized() {
    if (!state.initialized) {
      init({});
    }
  }

  function nextRequestId() {
    state.seq += 1;
    return 'zm_' + Date.now().toString(36) + '_' + state.seq.toString(36);
  }

  function sendRequest(type, payload, timeoutOverrideMs) {
    ensureInitialized();

    return new Promise(function (resolve, reject) {
      if (!isEmbedded()) {
        reject(new Error('STANDALONE_MODE'));
        return;
      }

      var id = nextRequestId();
      var timeoutMs = typeof timeoutOverrideMs === 'number' && timeoutOverrideMs > 0
        ? timeoutOverrideMs
        : state.timeoutMs;

      var timer = setTimeout(function () {
        if (state.pending[id]) {
          delete state.pending[id];
          reject(new Error('Portal SDK request "' + type + '" timed out after ' + timeoutMs + 'ms'));
        }
      }, timeoutMs);

      state.pending[id] = {
        resolve: resolve,
        reject: reject,
        timer: timer,
      };

      var envelope = {
        channel: CHANNEL,
        id: id,
        type: type,
        payload: payload || {},
      };

      log('Sending request:', envelope);
      try {
        window.parent.postMessage(envelope, state.portalOrigin || '*');
      } catch (err) {
        clearTimeout(timer);
        delete state.pending[id];
        reject(err);
      }
    });
  }

  /**
   * Initialize the SDK and optionally pin the expected parent portal origin.
   * @param {{ portalOrigin?: string, timeoutMs?: number, debug?: boolean }} [options]
   */
  function init(options) {
    var opts = options && typeof options === 'object' ? options : {};

    if (typeof opts.portalOrigin === 'string' && opts.portalOrigin.trim()) {
      state.portalOrigin = opts.portalOrigin.trim();
    } else if (!state.initialized) {
      state.portalOrigin = inferPortalOrigin();
    }

    if (typeof opts.timeoutMs === 'number' && opts.timeoutMs > 0) {
      state.timeoutMs = opts.timeoutMs;
    }

    if (typeof opts.debug === 'boolean') {
      state.debug = opts.debug;
    }

    if (isBrowser() && !state.listenerAttached) {
      window.addEventListener('message', handleMessage, false);
      state.listenerAttached = true;
    }

    state.initialized = true;
    log('Initialized', {
      portalOrigin: state.portalOrigin,
      embedded: isEmbedded(),
      timeoutMs: state.timeoutMs,
    });

    return {
      version: VERSION,
      portalOrigin: state.portalOrigin,
      embedded: isEmbedded(),
    };
  }

  /**
   * Notify the parent portal that the game has finished loading.
   * @returns {Promise<{ ok: boolean, standalone?: boolean }>}
   */
  function ready() {
    ensureInitialized();
    if (!isEmbedded()) {
      return Promise.resolve({ ok: true, standalone: true });
    }
    return sendRequest('READY', { version: VERSION, timestamp: Date.now() }, 4000)
      .then(function (res) {
        return res && typeof res === 'object' ? res : { ok: true };
      })
      .catch(function () {
        // Never break game startup if parent doesn't acknowledge READY
        return { ok: true, fallback: true };
      });
  }

  /**
   * Retrieve the currently authenticated portal player, or null if guest / standalone.
   * @returns {Promise<{ id: string, username: string, displayName: string, avatarUrl: string | null } | null>}
   */
  function getUser() {
    ensureInitialized();
    if (!isEmbedded()) {
      return Promise.resolve(null);
    }
    return sendRequest('GET_USER', {})
      .then(function (data) {
        if (!data || typeof data !== 'object' || !data.id) return null;
        return {
          id: String(data.id),
          username: String(data.username || ''),
          displayName: String(data.displayName || data.username || 'Player'),
          avatarUrl: data.avatarUrl ? String(data.avatarUrl) : null,
        };
      })
      .catch(function (err) {
        log('getUser fallback to null:', err && err.message);
        return null;
      });
  }

  /**
   * Ask the parent portal to open the login modal or redirect to sign-in.
   * @returns {Promise<{ ok: boolean, standalone?: boolean }>}
   */
  function requestLogin() {
    ensureInitialized();
    if (!isEmbedded()) {
      return Promise.resolve({ ok: false, standalone: true });
    }
    return sendRequest('REQUEST_LOGIN', {})
      .then(function (res) {
        return res && typeof res === 'object' ? res : { ok: true };
      })
      .catch(function (err) {
        log('requestLogin failed:', err && err.message);
        return { ok: false, error: err ? err.message : 'Unable to request login' };
      });
  }

  /**
   * Save a JSON-serializable object to portal Cloud Save (falls back to localStorage standalone).
   * @param {object} data
   * @returns {Promise<{ ok: boolean, standalone?: boolean }>}
   */
  function saveData(data) {
    ensureInitialized();
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      return Promise.reject(new TypeError('PortalSDK.saveData(data) requires a plain JSON object'));
    }

    var cloned;
    try {
      cloned = JSON.parse(JSON.stringify(data));
    } catch (_err) {
      return Promise.reject(new TypeError('PortalSDK.saveData(data) data must be JSON-serializable'));
    }

    if (!isEmbedded()) {
      var saved = safeLocalStorageSet(getStandaloneStorageKey('cloud_save'), cloned);
      return Promise.resolve({ ok: saved, standalone: true });
    }

    return sendRequest('SAVE_DATA', { data: cloned })
      .then(function (res) {
        if (res && typeof res === 'object' && typeof res.ok === 'boolean') {
          return res;
        }
        return { ok: true };
      })
      .catch(function (err) {
        log('saveData failed, falling back to localStorage:', err && err.message);
        var saved = safeLocalStorageSet(getStandaloneStorageKey('cloud_save'), cloned);
        return { ok: saved, fallback: true };
      });
  }

  /**
   * Load the player's JSON save object from portal Cloud Save (falls back to localStorage standalone).
   * @returns {Promise<object | null>}
   */
  function loadData() {
    ensureInitialized();
    if (!isEmbedded()) {
      return Promise.resolve(safeLocalStorageGet(getStandaloneStorageKey('cloud_save')));
    }

    return sendRequest('LOAD_DATA', {})
      .then(function (res) {
        if (!res || typeof res !== 'object') return null;
        if (res.data !== undefined && Object.keys(res).length <= 2 && ('ok' in res || 'updatedAt' in res)) {
          return res.data && typeof res.data === 'object' ? res.data : null;
        }
        return res;
      })
      .catch(function (err) {
        log('loadData failed, falling back to localStorage:', err && err.message);
        return safeLocalStorageGet(getStandaloneStorageKey('cloud_save'));
      });
  }

  /**
   * Submit a numeric score to the game's portal leaderboard.
   * @param {number} score
   * @param {object} [metadata]
   * @returns {Promise<{ ok: boolean, rank?: number, standalone?: boolean }>}
   */
  function submitScore(score, metadata) {
    ensureInitialized();
    var numericScore = Number(score);
    if (!isFinite(numericScore) || numericScore < 0) {
      return Promise.reject(new TypeError('PortalSDK.submitScore(score) requires a non-negative finite number'));
    }
    var cleanScore = Math.floor(numericScore);
    var cleanMeta = metadata && typeof metadata === 'object' ? JSON.parse(JSON.stringify(metadata)) : undefined;

    if (!isEmbedded()) {
      var key = getStandaloneStorageKey('best_score');
      var prev = safeLocalStorageGet(key);
      var prevBest = prev && typeof prev.score === 'number' ? prev.score : 0;
      if (cleanScore >= prevBest) {
        safeLocalStorageSet(key, { score: cleanScore, metadata: cleanMeta, updatedAt: Date.now() });
      }
      return Promise.resolve({ ok: true, rank: 1, standalone: true });
    }

    return sendRequest('SUBMIT_SCORE', { score: cleanScore, metadata: cleanMeta })
      .then(function (res) {
        if (res && typeof res === 'object') {
          var out = { ok: res.ok !== false };
          if (typeof res.rank === 'number') out.rank = res.rank;
          return out;
        }
        return { ok: true };
      })
      .catch(function (err) {
        log('submitScore failed:', err && err.message);
        return { ok: false, error: err ? err.message : 'Unable to submit score' };
      });
  }

  /**
   * Subscribe to optional portal push events (e.g., 'USER_CHANGED', 'PAUSE', 'RESUME').
   */
  function on(eventName, handler) {
    if (typeof eventName !== 'string' || typeof handler !== 'function') return function () {};
    ensureInitialized();
    if (!state.eventHandlers[eventName]) state.eventHandlers[eventName] = [];
    state.eventHandlers[eventName].push(handler);
    return function unsubscribe() {
      off(eventName, handler);
    };
  }

  function off(eventName, handler) {
    var list = state.eventHandlers[eventName];
    if (!list) return;
    var idx = list.indexOf(handler);
    if (idx !== -1) list.splice(idx, 1);
  }

  return {
    CHANNEL: CHANNEL,
    VERSION: VERSION,
    init: init,
    ready: ready,
    getUser: getUser,
    requestLogin: requestLogin,
    saveData: saveData,
    loadData: loadData,
    submitScore: submitScore,
    isEmbedded: isEmbedded,
    on: on,
    off: off,
  };
});
