// progress-store.js — localStorage-backed persistence for Progress_State.
//
// DOM-free, dual-mode module: attaches `ProgressStore` to the browser `FC`
// namespace (via window/globalThis) and also exposes it through `module.exports`
// so it can be unit/property-tested under Node's built-in `node:test`.
// No build step, no dependencies, no network. (Design D4; Requirements 9.x, 4.x)
//
// ---------------------------------------------------------------------------
// Storage injection (IMPORTANT for tests)
// ---------------------------------------------------------------------------
// `localStorage` does not exist in Node, so the storage backend is INJECTABLE.
// Storage access always goes through `ProgressStore._storage`, which defaults to
// the real `localStorage` in the browser (or `null` when it is missing/blocked).
//
//   * Replace the backend globally:   ProgressStore.setStorage(myStub)
//   * Read the current backend:       ProgressStore._storage
//   * Per-call override:              every public method accepts an optional
//                                     trailing `storage` argument that takes
//                                     precedence over `_storage`.
//
// A storage stub only needs three methods, matching the Web Storage API subset
// used here:
//
//   getItem(key)            -> string | null
//   setItem(key, value)     -> void   (may throw to simulate quota/unavailable)
//   removeItem(key)         -> void
//
// Throwing a DOMException-like error whose `name` is "QuotaExceededError"
// (or code 22 / 1014) from `setItem` is reported by `save` as reason "quota";
// any other throw (or a missing backend) is reported as "unavailable".
// (Requirements 1.5, 9.7)
//
// ---------------------------------------------------------------------------
// Canonical serialization
// ---------------------------------------------------------------------------
// `save` writes a canonical JSON string: object keys AND card-id keys are
// emitted in sorted order (recursively). Two semantically-equal states therefore
// serialize to byte-identical strings, which gives us:
//   * Property 2 (round-trip, Req 9.3):  restore(save(s)).state deep-equals s
//   * Property 3 (idempotence, Req 9.4): save(s) is byte-stable across calls and
//                                         save(restore(save(s))) == save(s)

(function (root) {
  "use strict";

  // Resolve shared constants in both environments. Under Node we `require`
  // domains.js (same directory); in the browser it has already been loaded onto
  // the FC namespace by an earlier <script> tag (see index.html order).
  var Constants;
  if (typeof module !== "undefined" && module.exports) {
    Constants = require("./domains.js");
  } else {
    Constants = (root.FC || {});
  }

  function storageKey() {
    return Constants.STORAGE_KEY;
  }

  function schemaVersion() {
    return Constants.PROGRESS_SCHEMA_VERSION;
  }

  // --- internal helpers ----------------------------------------------------

  // Detect the default storage backend without throwing. Accessing
  // `localStorage` can itself throw in some browser privacy modes, so guard it.
  function detectDefaultStorage() {
    try {
      if (typeof localStorage !== "undefined" && localStorage) {
        return localStorage;
      }
    } catch (e) {
      // Access denied (e.g., disabled cookies / privacy mode) -> unavailable.
    }
    return null;
  }

  // Recursively rebuild a value with all object keys in sorted order so that
  // JSON.stringify emits a canonical, deterministic string.
  function canonicalize(value) {
    if (Array.isArray(value)) {
      return value.map(canonicalize);
    }
    if (value && typeof value === "object") {
      var out = {};
      var keys = Object.keys(value).sort();
      for (var i = 0; i < keys.length; i++) {
        out[keys[i]] = canonicalize(value[keys[i]]);
      }
      return out;
    }
    return value;
  }

  function canonicalStringify(value) {
    return JSON.stringify(canonicalize(value));
  }

  // Classify a write failure as a quota error vs. a generic "unavailable" error.
  function isQuotaError(err) {
    if (!err) return false;
    var name = err.name;
    var code = err.code;
    return (
      name === "QuotaExceededError" ||
      name === "NS_ERROR_DOM_QUOTA_REACHED" ||
      code === 22 ||
      code === 1014
    );
  }

  // Faithful clone of cumulative {domain|topic: {correct, total}} counters.
  function cloneCounters(obj) {
    var out = {};
    if (obj && typeof obj === "object") {
      var keys = Object.keys(obj);
      for (var i = 0; i < keys.length; i++) {
        var v = obj[keys[i]] || {};
        out[keys[i]] = { correct: v.correct, total: v.total };
      }
    }
    return out;
  }

  // Normalize a stats object to the documented shape, filling defaults.
  function normalizeStats(stats) {
    var s = stats || {};
    return {
      sessionsCompleted:
        typeof s.sessionsCompleted === "number" ? s.sessionsCompleted : 0,
      lastSessionAccuracy:
        typeof s.lastSessionAccuracy === "number" ? s.lastSessionAccuracy : null,
      perDomain: cloneCounters(s.perDomain),
      perTopic: cloneCounters(s.perTopic),
    };
  }

  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  // Validate that parsed localStorage content matches the Progress_State shape.
  // Used to detect a corrupt/outdated schema at restore time. (Req 9.5)
  function isValidProgressShape(parsed) {
    if (!isPlainObject(parsed)) return false;
    if (parsed.schemaVersion !== schemaVersion()) return false;
    if (!isPlainObject(parsed.cards)) return false;
    if (!isPlainObject(parsed.stats)) return false;
    var stats = parsed.stats;
    if (typeof stats.sessionsCompleted !== "number") return false;
    if (
      stats.lastSessionAccuracy !== null &&
      typeof stats.lastSessionAccuracy !== "number"
    ) {
      return false;
    }
    if (!isPlainObject(stats.perDomain)) return false;
    if (!isPlainObject(stats.perTopic)) return false;
    return true;
  }

  // --- public API ----------------------------------------------------------

  var ProgressStore = {
    // Injectable storage backend. Defaults to real localStorage in the browser,
    // null under Node (tests inject an in-memory stub via setStorage).
    _storage: detectDefaultStorage(),

    /**
     * Replace the storage backend used by all methods.
     * Pass an object implementing getItem/setItem/removeItem, or null/undefined
     * to simulate the absence of storage.
     */
    setStorage: function (storage) {
      ProgressStore._storage = storage || null;
      return ProgressStore._storage;
    },

    /**
     * Build a fresh Progress_State: every deck card in Box 1 with no review
     * timestamp, and all statistics zeroed. (Req 9.5, 9.6)
     */
    defaultState: function (deck) {
      var cards = {};
      var list = deck || [];
      for (var i = 0; i < list.length; i++) {
        var card = list[i];
        if (card && card.id != null) {
          cards[card.id] = { box: 1, lastReviewed: null };
        }
      }
      return {
        schemaVersion: schemaVersion(),
        cards: cards,
        stats: {
          sessionsCompleted: 0,
          lastSessionAccuracy: null,
          perDomain: {},
          perTopic: {},
        },
      };
    },

    /**
     * Reconcile a saved state against the current deck (Req 4.1, 4.4, 4.5):
     *   - add a default Box-1 entry for every deck card id missing from state
     *   - drop entries for ids no longer present in the deck
     * Existing entries keep their box and lastReviewed. Statistics are carried
     * over unchanged (normalized). Returns a NEW state (input not mutated).
     */
    reconcile: function (state, deck) {
      var list = deck || [];
      var srcCards = (state && state.cards) || {};
      var cards = {};
      for (var i = 0; i < list.length; i++) {
        var card = list[i];
        if (!card || card.id == null) continue;
        var id = card.id;
        if (Object.prototype.hasOwnProperty.call(srcCards, id)) {
          var entry = srcCards[id] || {};
          cards[id] = {
            box: typeof entry.box === "number" ? entry.box : 1,
            lastReviewed: entry.lastReviewed != null ? entry.lastReviewed : null,
          };
        } else {
          // New card id present in deck but not in saved state. (Req 4.1, 4.4)
          cards[id] = { box: 1, lastReviewed: null };
        }
      }
      // Entries for removed card ids are dropped: we only copied deck ids. (Req 4.5)
      return {
        schemaVersion: schemaVersion(),
        cards: cards,
        stats: normalizeStats(state && state.stats),
      };
    },

    /**
     * Read and parse the saved Progress_State from storage, then reconcile it
     * against the deck. (Req 9.2)
     *
     * Returns: { state: Progress_State, error?: string }
     *   - success ............ { state } (no error) — saved state reconciled,
     *                          OR a clean default when nothing was ever saved.
     *   - corrupt/unreadable . { state: default(deck), error } so the caller can
     *                          notify "saved progress could not be restored". (Req 9.5)
     *
     * A simply-absent key (first launch) is the normal "none" case and is NOT an
     * error, matching the startup sequence in the design.
     */
    restore: function (deck, storage) {
      var target = storage || ProgressStore._storage;
      var fallback = function () {
        return ProgressStore.defaultState(deck);
      };

      if (!target) {
        return {
          state: fallback(),
          error: "Storage is unavailable; saved progress could not be restored.",
        };
      }

      var raw;
      try {
        raw = target.getItem(storageKey());
      } catch (e) {
        return {
          state: fallback(),
          error: "Storage could not be read; saved progress could not be restored.",
        };
      }

      // No saved state yet -> clean first launch (not an error).
      if (raw === null || raw === undefined) {
        return { state: fallback() };
      }

      var parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (e) {
        return {
          state: fallback(),
          error: "Saved progress was corrupt and could not be parsed.",
        };
      }

      if (!isValidProgressShape(parsed)) {
        return {
          state: fallback(),
          error: "Saved progress had an unexpected format and was discarded.",
        };
      }

      // Success: reconcile the valid saved state against the current deck.
      return { state: ProgressStore.reconcile(parsed, deck) };
    },

    /**
     * Serialize the state canonically and write it to storage. (Req 9.1, 9.7)
     *
     * Returns:
     *   { ok: true }
     *   { ok: false, reason: "quota" }        — storage write exceeded quota
     *   { ok: false, reason: "unavailable" }  — no backend / write rejected
     */
    save: function (progressState, storage) {
      var target = storage || ProgressStore._storage;
      if (!target) {
        return { ok: false, reason: "unavailable" };
      }

      var serialized = canonicalStringify(progressState);
      try {
        target.setItem(storageKey(), serialized);
        return { ok: true };
      } catch (e) {
        return { ok: false, reason: isQuotaError(e) ? "quota" : "unavailable" };
      }
    },

    /**
     * Clear the saved Progress_State and return a fresh default state with all
     * cards back in Box 1, timestamps cleared, and statistics zeroed. (Req 9.6)
     */
    reset: function (deck, storage) {
      var target = storage || ProgressStore._storage;
      if (target) {
        try {
          target.removeItem(storageKey());
        } catch (e) {
          // Best-effort clear; we still return the in-memory default state.
        }
      }
      return ProgressStore.defaultState(deck);
    },

    // Exposed for canonical-serialization tests (Property 3, Req 9.4).
    _canonicalStringify: canonicalStringify,
  };

  root.FC = root.FC || {};
  root.FC.ProgressStore = ProgressStore;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = ProgressStore;
  }
})(typeof window !== "undefined" ? window : globalThis);
