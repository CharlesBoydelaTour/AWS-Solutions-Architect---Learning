// progress-store.test.js — unit tests for lib/progress-store.js (Task 5.2).
//
// Node built-in test runner only: `node --test flash_cards_app/tests/progress-store.test.js`
// Zero external dependencies (node:test + node:assert).
//
// Covers:
//   - defaultState shape ........................... Req 9.5
//   - reconcile add/remove + preservation .......... Req 4.4, 4.5
//   - reset clears key + returns default ........... Req 9.6
//   - save failure handling (unavailable / quota) .. Req 9.7
//   - restore: missing key (clean) / corrupt JSON .. Req 9.5

const test = require("node:test");
const assert = require("node:assert/strict");

const ProgressStore = require("../lib/progress-store.js");
const Constants = require("../lib/domains.js");

const STORAGE_KEY = Constants.STORAGE_KEY;
const SCHEMA_VERSION = Constants.PROGRESS_SCHEMA_VERSION;

// --- test fixtures ---------------------------------------------------------

// A small deck of plain card objects; only `id` (and `domain` for realism) matter
// to ProgressStore, which keys everything by card id.
function makeDeck() {
  return [
    { id: "card-1", domain: "Design Secure Architectures", topic: "IAM" },
    { id: "card-2", domain: "Design Resilient Architectures", topic: "Multi-AZ" },
    {
      id: "card-3",
      domain: "Design Cost-Optimized Architectures",
      topic: "S3 storage classes",
    },
  ];
}

// In-memory Web Storage stub: getItem/setItem/removeItem over a Map.
function makeStorage(seed) {
  const map = new Map();
  if (seed) {
    for (const key of Object.keys(seed)) map.set(key, String(seed[key]));
  }
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    // test-only inspection helpers
    _map: map,
    _has(key) {
      return map.has(key);
    },
  };
}

// Storage stub whose setItem always throws the supplied error.
function makeThrowingStorage(err) {
  return {
    getItem() {
      return null;
    },
    setItem() {
      throw err;
    },
    removeItem() {},
  };
}

// --- defaultState (Req 9.5) ------------------------------------------------

test("defaultState: every deck card starts in Box 1 with no lastReviewed", () => {
  const deck = makeDeck();
  const state = ProgressStore.defaultState(deck);

  assert.equal(state.schemaVersion, SCHEMA_VERSION);
  assert.deepEqual(Object.keys(state.cards).sort(), ["card-1", "card-2", "card-3"]);
  for (const id of Object.keys(state.cards)) {
    assert.deepEqual(state.cards[id], { box: 1, lastReviewed: null });
  }
});

test("defaultState: statistics are fully zeroed", () => {
  const state = ProgressStore.defaultState(makeDeck());

  assert.deepEqual(state.stats, {
    sessionsCompleted: 0,
    lastSessionAccuracy: null,
    perDomain: {},
    perTopic: {},
  });
});

test("defaultState: empty / undefined deck yields no card entries but valid shape", () => {
  const empty = ProgressStore.defaultState([]);
  assert.deepEqual(empty.cards, {});
  assert.equal(empty.stats.sessionsCompleted, 0);
  assert.equal(empty.stats.lastSessionAccuracy, null);

  // Undefined deck must not throw and must produce the same clean shape.
  const noDeck = ProgressStore.defaultState();
  assert.deepEqual(noDeck.cards, {});
  assert.equal(noDeck.schemaVersion, SCHEMA_VERSION);
});

// --- reconcile add / remove (Req 4.4, 4.5) ---------------------------------

test("reconcile: adds default Box-1 entries for new deck card ids", () => {
  const deck = makeDeck();
  // Saved state knows only card-1; card-2 and card-3 are new in the deck.
  const saved = {
    schemaVersion: SCHEMA_VERSION,
    cards: { "card-1": { box: 4, lastReviewed: "2026-06-03T09:15:00.000Z" } },
    stats: { sessionsCompleted: 2, lastSessionAccuracy: 75, perDomain: {}, perTopic: {} },
  };

  const reconciled = ProgressStore.reconcile(saved, deck);

  assert.deepEqual(Object.keys(reconciled.cards).sort(), ["card-1", "card-2", "card-3"]);
  assert.deepEqual(reconciled.cards["card-2"], { box: 1, lastReviewed: null });
  assert.deepEqual(reconciled.cards["card-3"], { box: 1, lastReviewed: null });
});

test("reconcile: drops entries for ids no longer present in the deck (Req 4.5)", () => {
  const deck = makeDeck();
  const saved = {
    schemaVersion: SCHEMA_VERSION,
    cards: {
      "card-1": { box: 2, lastReviewed: null },
      "card-2": { box: 1, lastReviewed: null },
      "card-3": { box: 1, lastReviewed: null },
      "removed-card": { box: 5, lastReviewed: "2026-01-01T00:00:00.000Z" },
    },
    stats: { sessionsCompleted: 0, lastSessionAccuracy: null, perDomain: {}, perTopic: {} },
  };

  const reconciled = ProgressStore.reconcile(saved, deck);

  assert.ok(!Object.prototype.hasOwnProperty.call(reconciled.cards, "removed-card"));
  assert.deepEqual(Object.keys(reconciled.cards).sort(), ["card-1", "card-2", "card-3"]);
});

test("reconcile: preserves box and lastReviewed of surviving cards (Req 4.4)", () => {
  const deck = makeDeck();
  const reviewedAt = "2026-06-03T09:15:00.000Z";
  const saved = {
    schemaVersion: SCHEMA_VERSION,
    cards: {
      "card-1": { box: 3, lastReviewed: reviewedAt },
      "card-2": { box: 5, lastReviewed: null },
    },
    stats: { sessionsCompleted: 1, lastSessionAccuracy: 50, perDomain: {}, perTopic: {} },
  };

  const reconciled = ProgressStore.reconcile(saved, deck);

  assert.deepEqual(reconciled.cards["card-1"], { box: 3, lastReviewed: reviewedAt });
  assert.deepEqual(reconciled.cards["card-2"], { box: 5, lastReviewed: null });
  // card-3 was absent from saved state -> added fresh in Box 1.
  assert.deepEqual(reconciled.cards["card-3"], { box: 1, lastReviewed: null });
});

test("reconcile: does not mutate the input state", () => {
  const deck = makeDeck();
  const saved = {
    schemaVersion: SCHEMA_VERSION,
    cards: { "removed-card": { box: 5, lastReviewed: null } },
    stats: { sessionsCompleted: 0, lastSessionAccuracy: null, perDomain: {}, perTopic: {} },
  };

  ProgressStore.reconcile(saved, deck);

  // Original state is untouched: removed-card still present, no deck ids injected.
  assert.deepEqual(Object.keys(saved.cards), ["removed-card"]);
});

// --- reset (Req 9.6) -------------------------------------------------------

test("reset: clears the storage key and returns the default state", () => {
  const deck = makeDeck();
  const storage = makeStorage({ [STORAGE_KEY]: '{"some":"old-progress"}' });
  assert.ok(storage._has(STORAGE_KEY)); // precondition

  const state = ProgressStore.reset(deck, storage);

  assert.ok(!storage._has(STORAGE_KEY), "storage key should be removed");
  assert.deepEqual(state, ProgressStore.defaultState(deck));
});

test("reset: returns default state even when no storage backend is provided", () => {
  const deck = makeDeck();
  // No backend (Node default _storage is null); should not throw.
  const state = ProgressStore.reset(deck, null);
  assert.deepEqual(state, ProgressStore.defaultState(deck));
});

// --- save failure handling (Req 9.7) ---------------------------------------

test("save: returns {ok:false, reason:'unavailable'} when there is no backend", () => {
  const result = ProgressStore.save(ProgressStore.defaultState(makeDeck()), null);
  assert.deepEqual(result, { ok: false, reason: "unavailable" });
});

test("save: generic setItem failure is reported as 'unavailable'", () => {
  const storage = makeThrowingStorage(new Error("storage write rejected"));
  const result = ProgressStore.save(ProgressStore.defaultState(makeDeck()), storage);
  assert.deepEqual(result, { ok: false, reason: "unavailable" });
});

test("save: QuotaExceededError (by name) is reported as 'quota'", () => {
  const quotaErr = new Error("quota exceeded");
  quotaErr.name = "QuotaExceededError";
  const storage = makeThrowingStorage(quotaErr);

  const result = ProgressStore.save(ProgressStore.defaultState(makeDeck()), storage);
  assert.deepEqual(result, { ok: false, reason: "quota" });
});

test("save: quota error signalled by DOMException code 22 is reported as 'quota'", () => {
  const quotaErr = new Error("quota exceeded");
  quotaErr.code = 22;
  const storage = makeThrowingStorage(quotaErr);

  const result = ProgressStore.save(ProgressStore.defaultState(makeDeck()), storage);
  assert.deepEqual(result, { ok: false, reason: "quota" });
});

test("save: success path writes to storage and returns {ok:true}", () => {
  const deck = makeDeck();
  const storage = makeStorage();
  const state = ProgressStore.defaultState(deck);

  const result = ProgressStore.save(state, storage);

  assert.deepEqual(result, { ok: true });
  assert.ok(storage._has(STORAGE_KEY));
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)), state);
});

test("save: honors the globally injected backend via setStorage", () => {
  const deck = makeDeck();
  const storage = makeStorage();
  const previous = ProgressStore._storage;
  ProgressStore.setStorage(storage);
  try {
    const result = ProgressStore.save(ProgressStore.defaultState(deck));
    assert.deepEqual(result, { ok: true });
    assert.ok(storage._has(STORAGE_KEY));
  } finally {
    ProgressStore.setStorage(previous); // restore to avoid cross-test leakage
  }
});

// --- restore edge cases (Req 9.5) ------------------------------------------

test("restore: missing key returns a clean default with no error", () => {
  const deck = makeDeck();
  const storage = makeStorage(); // nothing stored yet (first launch)

  const result = ProgressStore.restore(deck, storage);

  assert.equal(result.error, undefined, "absent key is not an error");
  assert.deepEqual(result.state, ProgressStore.defaultState(deck));
});

test("restore: corrupt JSON returns the default state plus an error", () => {
  const deck = makeDeck();
  const storage = makeStorage({ [STORAGE_KEY]: "{ this is not valid json" });

  const result = ProgressStore.restore(deck, storage);

  assert.deepEqual(result.state, ProgressStore.defaultState(deck));
  assert.equal(typeof result.error, "string");
  assert.ok(result.error.length > 0, "a human-readable error message is provided");
});

test("restore: no backend returns default state plus an unavailable error", () => {
  const deck = makeDeck();
  const result = ProgressStore.restore(deck, null);

  assert.deepEqual(result.state, ProgressStore.defaultState(deck));
  assert.equal(typeof result.error, "string");
  assert.ok(result.error.length > 0);
});

// ---------------------------------------------------------------------------
// Property test (Task 5.3) — Property 2: Progress round-trip.
//
// FOR ALL valid Progress_State s, ProgressStore.restore(ProgressStore.save(s))
// deep-equals s.
//
// save() canonicalizes (sorted object + card-id keys) and restore() RECONCILES
// the parsed state against the deck it is given (adding default Box-1 entries
// for deck ids missing from the state, dropping entries for ids not in the
// deck). To make the round-trip lossless we derive the deck from EXACTLY the
// card ids present in s.cards, so reconcile neither adds nor drops anything.
// Generated states are kept in the normalized shape ({box, lastReviewed} per
// card; {correct, total} per counter; numeric/null scalars) so reconcile and
// normalizeStats are no-ops and the comparison is exact.
//
// Implemented as a randomized loop with an inline generator (no external
// library). A fresh in-memory storage stub is built per iteration.
//
// Validates: Requirements 9.3
// ---------------------------------------------------------------------------

test("Property 2: restore(save(s)).state deep-equals s for random valid Progress_State (Validates: Requirements 9.3)", () => {
  // Deterministic PRNG (mulberry32) seeded per iteration so any counterexample
  // is reproducible from the reported seed. Declared inside the test to avoid
  // any module-scope name collisions.
  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randInt(rng, minInclusive, maxInclusive) {
    return minInclusive + Math.floor(rng() * (maxInclusive - minInclusive + 1));
  }

  // Fresh in-memory Web Storage stub (getItem/setItem/removeItem) per iteration.
  function makeMemoryStorage() {
    return {
      _m: {},
      getItem(k) {
        return k in this._m ? this._m[k] : null;
      },
      setItem(k, v) {
        this._m[k] = String(v);
      },
      removeItem(k) {
        delete this._m[k];
      },
    };
  }

  const BASE_MS = Date.parse("2026-01-01T00:00:00.000Z");
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const DOMAIN_POOL = [
    "Design Secure Architectures",
    "Design Resilient Architectures",
    "Design High-Performing Architectures",
    "Design Cost-Optimized Architectures",
  ];
  const TOPIC_POOL = ["IAM", "Multi-AZ", "S3", "EC2", "VPC", "RDS"];

  // Random cumulative {correct, total} counter map keyed from `pool` (a random
  // subset of distinct keys). Entries hold exactly {correct, total} so
  // cloneCounters reproduces them verbatim.
  function genCounters(rng, pool) {
    const out = {};
    const shuffled = pool.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = randInt(rng, 0, i);
      const tmp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = tmp;
    }
    const n = randInt(rng, 0, pool.length);
    for (let i = 0; i < n; i++) {
      out[shuffled[i]] = {
        correct: randInt(rng, 0, 50),
        total: randInt(rng, 0, 100),
      };
    }
    return out;
  }

  // Generate a valid Progress_State in the canonical normalized shape.
  function genState(rng) {
    const cardCount = randInt(rng, 0, 8);
    const cards = {};
    for (let i = 0; i < cardCount; i++) {
      const id = "card-" + i + "-" + randInt(rng, 0, 1000000);
      const lastReviewed =
        rng() < 0.5
          ? null
          : new Date(BASE_MS + randInt(rng, 0, 365) * MS_PER_DAY).toISOString();
      cards[id] = { box: randInt(rng, 1, 5), lastReviewed: lastReviewed };
    }
    const lastSessionAccuracy =
      rng() < 0.5 ? null : Math.round(rng() * 1000) / 10; // [0,100] at 1 dp
    return {
      schemaVersion: SCHEMA_VERSION,
      cards: cards,
      stats: {
        sessionsCompleted: randInt(rng, 0, 500),
        lastSessionAccuracy: lastSessionAccuracy,
        perDomain: genCounters(rng, DOMAIN_POOL),
        perTopic: genCounters(rng, TOPIC_POOL),
      },
    };
  }

  // Derive a deck containing EXACTLY the card ids in the state so restore's
  // reconcile is a no-op (adds nothing, drops nothing).
  function deckFromState(state) {
    return Object.keys(state.cards).map((id) => ({ id: id }));
  }

  const ITERATIONS = 250;
  for (let iter = 0; iter < ITERATIONS; iter++) {
    const seed = (iter + 1) * 2654435761;
    const rng = makeRng(seed);

    const state = genState(rng);
    const deck = deckFromState(state);
    const storage = makeMemoryStorage(); // fresh stub per iteration

    const saveResult = ProgressStore.save(state, storage);
    assert.deepStrictEqual(
      saveResult,
      { ok: true },
      `iter ${iter} (seed ${seed}): save should succeed`
    );

    const restored = ProgressStore.restore(deck, storage);
    assert.equal(
      restored.error,
      undefined,
      `iter ${iter} (seed ${seed}): a valid saved state must restore without error`
    );
    assert.deepStrictEqual(
      restored.state,
      state,
      `iter ${iter} (seed ${seed}): restore(save(s)).state must deep-equal s`
    );
  }
});

// ---------------------------------------------------------------------------
// Property 3: Save idempotence (Task 5.4)
// **Validates: Requirements 9.4**
//
//   (a) save(s) writes a byte-identical stored string on every call.
//   (b) save(restore(save(s))) equals save(s) byte-for-byte.
//   (extra) canonical serialization is key-order independent: two states with
//           identical content but different key insertion order store the same
//           string (proves the sorted-key canonical form behind idempotence).
//
// Implemented as a randomized loop with an inline generator (no external lib).
// A fresh in-memory storage stub is used per save, and the stored string is read
// back via stub.getItem(STORAGE_KEY) for byte-level comparison. To keep the
// save∘restore∘save check a true no-op, the deck passed to restore carries the
// exact card ids present in the generated state (so reconcile neither adds nor
// drops entries).
// ---------------------------------------------------------------------------

test("Property 3 (save idempotence): repeated save is byte-stable, save∘restore∘save is stable, and serialization is key-order independent", () => {
  const ITERATIONS = 200;

  // --- inline PRNG (mulberry32) so any failure is reproducible -------------
  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rng = makeRng(0xc03a11);
  const randInt = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));

  // --- fresh in-memory storage stub (Web Storage subset) -------------------
  function makeMemStorage() {
    return {
      _m: {},
      getItem(k) {
        return k in this._m ? this._m[k] : null;
      },
      setItem(k, v) {
        this._m[k] = String(v);
      },
      removeItem(k) {
        delete this._m[k];
      },
    };
  }

  // --- valid Progress_State generator --------------------------------------
  // Shapes mirror exactly what reconcile/normalizeStats emit (card entries are
  // {box, lastReviewed}; counters are {correct, total}) so save∘restore∘save is
  // byte-stable. schemaVersion is fixed to SCHEMA_VERSION so restore accepts it.
  const TOPIC_POOL = [
    "IAM",
    "S3 storage classes",
    "Multi-AZ",
    "CIDR math",
    "EBS types",
    "ElastiCache vs MemoryDB",
  ];

  function genLastReviewed() {
    if (rng() < 0.4) return null; // never-reviewed cards are common
    const ms =
      Date.UTC(2024, 0, 1) + randInt(0, 365 * 3) * 86400000 + randInt(0, 86399999);
    return new Date(ms).toISOString(); // ISO 8601, like real timestamps
  }

  // Build a {key: {correct, total}} map over a random sample of distinct keys.
  function genCounters(pool) {
    const out = {};
    const keys = pool.slice();
    const n = randInt(0, keys.length);
    for (let i = 0; i < n; i++) {
      const key = keys.splice(randInt(0, keys.length - 1), 1)[0];
      const total = randInt(0, 50);
      out[key] = { correct: randInt(0, total), total: total };
    }
    return out;
  }

  function genState() {
    const cards = {};
    const cardCount = randInt(0, 6);
    for (let i = 0; i < cardCount; i++) {
      cards["card-" + i] = { box: randInt(1, 5), lastReviewed: genLastReviewed() };
    }
    return {
      schemaVersion: SCHEMA_VERSION,
      cards: cards,
      stats: {
        sessionsCompleted: randInt(0, 100),
        lastSessionAccuracy: rng() < 0.3 ? null : Math.round(rng() * 1000) / 10,
        perDomain: genCounters(Constants.DOMAINS),
        perTopic: genCounters(TOPIC_POOL),
      },
    };
  }

  // Deep clone with object keys inserted in shuffled order, content unchanged.
  function reorderKeys(value) {
    if (Array.isArray(value)) return value.map(reorderKeys);
    if (value && typeof value === "object") {
      const keys = Object.keys(value);
      for (let i = keys.length - 1; i > 0; i--) {
        const j = randInt(0, i);
        const tmp = keys[i];
        keys[i] = keys[j];
        keys[j] = tmp;
      }
      const out = {};
      for (const k of keys) out[k] = reorderKeys(value[k]);
      return out;
    }
    return value;
  }

  for (let iter = 0; iter < ITERATIONS; iter++) {
    const s = genState();
    const fixture = () => `iter ${iter}: ${JSON.stringify(s)}`;

    // (a) save(s) yields a byte-identical stored string on every call.
    const storageA = makeMemStorage();
    ProgressStore.save(s, storageA);
    const first = storageA.getItem(STORAGE_KEY);
    ProgressStore.save(s, storageA);
    const second = storageA.getItem(STORAGE_KEY);
    ProgressStore.save(s, storageA);
    const third = storageA.getItem(STORAGE_KEY);
    assert.strictEqual(second, first, `save not byte-stable on 2nd call (${fixture()})`);
    assert.strictEqual(third, first, `save not byte-stable on 3rd call (${fixture()})`);

    // (b) save(restore(save(s))) equals save(s) byte-for-byte. The deck carries
    // the exact card ids in s so reconcile is a membership no-op.
    const deck = Object.keys(s.cards).map((id) => ({ id: id }));
    const storageB = makeMemStorage();
    ProgressStore.save(s, storageB);
    const savedOnce = storageB.getItem(STORAGE_KEY);
    const restored = ProgressStore.restore(deck, storageB).state;
    const storageC = makeMemStorage();
    ProgressStore.save(restored, storageC);
    const savedTwice = storageC.getItem(STORAGE_KEY);
    assert.strictEqual(
      savedTwice,
      savedOnce,
      `save(restore(save(s))) not equal to save(s) (${fixture()})`
    );

    // (extra) canonical serialization is key-order independent.
    const storageD = makeMemStorage();
    ProgressStore.save(reorderKeys(s), storageD);
    const shuffledStored = storageD.getItem(STORAGE_KEY);
    assert.strictEqual(
      shuffledStored,
      first,
      `serialization not key-order independent (${fixture()})`
    );
  }
});
