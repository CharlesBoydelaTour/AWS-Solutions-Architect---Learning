// scheduler.test.js — unit tests for lib/scheduler.js (LeitnerScheduler).
//
// Zero external dependencies: uses Node's built-in `node:test` runner and
// `node:assert/strict`. Run from the workspace root with:
//   node --test flash_cards_app/tests/scheduler.test.js
//
// Validates Leitner scheduling acceptance criteria 7.2–7.9 (see requirements.md).
// The module under test is DOM-free and dual-mode; it is loaded via its
// CommonJS `module.exports`.

const test = require("node:test");
const assert = require("node:assert/strict");

const Scheduler = require("../lib/scheduler.js");

const MS_PER_DAY = 86400000;

// Interval table mirrors FC.BOX_INTERVAL_DAYS in lib/domains.js (Req 7.6).
const EXPECTED_DAYS = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 16 };

// Helper: build a minimal Progress_State with a single saved card entry.
function stateWith(cardId, entry) {
  const cards = {};
  if (entry !== undefined) cards[cardId] = entry;
  return { schemaVersion: 1, cards: cards, stats: {} };
}

// ---------------------------------------------------------------------------
// Default box — boxOf defaults to Box 1 when there is no saved entry (Req 7.2)
// ---------------------------------------------------------------------------
test("boxOf returns 1 for a card with no saved entry (Req 7.2)", () => {
  const state = stateWith("known", { box: 4, lastReviewed: null });
  assert.equal(Scheduler.boxOf(state, "unknown-card"), 1);
});

test("boxOf returns 1 for an empty progress state (Req 7.2)", () => {
  assert.equal(Scheduler.boxOf({ cards: {} }, "any"), 1);
});

test("boxOf returns 1 when the progress state is undefined (Req 7.2)", () => {
  assert.equal(Scheduler.boxOf(undefined, "any"), 1);
});

test("boxOf returns the saved in-range box when present (Req 7.2)", () => {
  const state = stateWith("c1", { box: 3, lastReviewed: null });
  assert.equal(Scheduler.boxOf(state, "c1"), 3);
});

// ---------------------------------------------------------------------------
// Promote / cap — "Correct" promotes box+1, capped at 5 (Req 7.3, 7.4)
// ---------------------------------------------------------------------------
test('applyGrade "Correct" promotes a card from box 1 to box 2 (Req 7.3)', () => {
  const state = stateWith("c1", { box: 1, lastReviewed: null });
  const next = Scheduler.applyGrade(state, "c1", "Correct", Date.now());
  assert.equal(Scheduler.boxOf(next, "c1"), 2);
});

test('applyGrade "Correct" promotes through each box 1->2->3->4->5 (Req 7.3)', () => {
  let state = stateWith("c1", { box: 1, lastReviewed: null });
  for (let expected = 2; expected <= 5; expected++) {
    state = Scheduler.applyGrade(state, "c1", "Correct", Date.now());
    assert.equal(Scheduler.boxOf(state, "c1"), expected);
  }
});

test('applyGrade "Correct" on a box-5 card stays at box 5 (Req 7.4)', () => {
  const state = stateWith("c1", { box: 5, lastReviewed: null });
  const next = Scheduler.applyGrade(state, "c1", "Correct", Date.now());
  assert.equal(Scheduler.boxOf(next, "c1"), 5);
});

// ---------------------------------------------------------------------------
// Reset on incorrect — "Incorrect" resets to Box 1 (Req 7.5)
// ---------------------------------------------------------------------------
test('applyGrade "Incorrect" resets a box-4 card to box 1 (Req 7.5)', () => {
  const state = stateWith("c1", { box: 4, lastReviewed: null });
  const next = Scheduler.applyGrade(state, "c1", "Incorrect", Date.now());
  assert.equal(Scheduler.boxOf(next, "c1"), 1);
});

test('applyGrade "Incorrect" on a box-1 card stays at box 1 (Req 7.5)', () => {
  const state = stateWith("c1", { box: 1, lastReviewed: null });
  const next = Scheduler.applyGrade(state, "c1", "Incorrect", Date.now());
  assert.equal(Scheduler.boxOf(next, "c1"), 1);
});

test('applyGrade "Incorrect" on a box-5 card resets to box 1 (Req 7.5)', () => {
  const state = stateWith("c1", { box: 5, lastReviewed: null });
  const next = Scheduler.applyGrade(state, "c1", "Incorrect", Date.now());
  assert.equal(Scheduler.boxOf(next, "c1"), 1);
});

// ---------------------------------------------------------------------------
// Interval values — intervalMs returns ms for boxes 1..5 (Req 7.6)
// ---------------------------------------------------------------------------
test("intervalMs returns the correct milliseconds for boxes 1..5 (Req 7.6)", () => {
  for (let box = 1; box <= 5; box++) {
    assert.equal(
      Scheduler.intervalMs(box),
      EXPECTED_DAYS[box] * MS_PER_DAY,
      `box ${box} should be ${EXPECTED_DAYS[box]} day(s)`
    );
  }
});

test("intervalMs concrete values: 1/2/4/8/16 days (Req 7.6)", () => {
  assert.equal(Scheduler.intervalMs(1), 86400000);
  assert.equal(Scheduler.intervalMs(2), 172800000);
  assert.equal(Scheduler.intervalMs(3), 345600000);
  assert.equal(Scheduler.intervalMs(4), 691200000);
  assert.equal(Scheduler.intervalMs(5), 1382400000);
});

// ---------------------------------------------------------------------------
// Due / not-due across interval boundaries (Req 7.7, 7.8)
// ---------------------------------------------------------------------------
const LAST_REVIEWED_ISO = "2026-06-03T09:15:00.000Z";
const LAST_REVIEWED_MS = Date.parse(LAST_REVIEWED_ISO);

test("a card reviewed exactly one interval ago is due (elapsed == interval) (Req 7.7)", () => {
  for (let box = 1; box <= 5; box++) {
    const state = stateWith("c1", { box: box, lastReviewed: LAST_REVIEWED_ISO });
    const now = LAST_REVIEWED_MS + Scheduler.intervalMs(box); // elapsed == interval
    assert.equal(
      Scheduler.isDue(state, "c1", now),
      true,
      `box ${box}: exactly interval elapsed should be due`
    );
  }
});

test("a card reviewed just under one interval ago is not due (elapsed < interval) (Req 7.7)", () => {
  for (let box = 1; box <= 5; box++) {
    const state = stateWith("c1", { box: box, lastReviewed: LAST_REVIEWED_ISO });
    const now = LAST_REVIEWED_MS + Scheduler.intervalMs(box) - 1; // elapsed = interval - 1
    assert.equal(
      Scheduler.isDue(state, "c1", now),
      false,
      `box ${box}: just under interval should not be due`
    );
  }
});

test("a card reviewed well past its interval is due (Req 7.7)", () => {
  const state = stateWith("c1", { box: 2, lastReviewed: LAST_REVIEWED_ISO });
  const now = LAST_REVIEWED_MS + Scheduler.intervalMs(2) + MS_PER_DAY;
  assert.equal(Scheduler.isDue(state, "c1", now), true);
});

test("a never-reviewed card (no lastReviewed) is due (Req 7.8)", () => {
  const state = stateWith("c1", { box: 3, lastReviewed: null });
  assert.equal(Scheduler.isDue(state, "c1", LAST_REVIEWED_MS), true);
});

test("a card with no saved entry at all is due (Req 7.8)", () => {
  assert.equal(Scheduler.isDue({ cards: {} }, "missing", LAST_REVIEWED_MS), true);
});

test("isDue accepts now as a Date, epoch millis, and ISO string at the boundary (Req 7.7)", () => {
  const state = stateWith("c1", { box: 1, lastReviewed: LAST_REVIEWED_ISO });
  const dueMs = LAST_REVIEWED_MS + Scheduler.intervalMs(1);
  assert.equal(Scheduler.isDue(state, "c1", dueMs), true, "epoch millis");
  assert.equal(Scheduler.isDue(state, "c1", new Date(dueMs)), true, "Date");
  assert.equal(
    Scheduler.isDue(state, "c1", new Date(dueMs).toISOString()),
    true,
    "ISO string"
  );
});

// ---------------------------------------------------------------------------
// lastReviewed update — applyGrade sets lastReviewed to `now` as ISO (Req 7.9)
// ---------------------------------------------------------------------------
test("applyGrade sets lastReviewed to `now` as an ISO 8601 string (Req 7.9)", () => {
  const state = stateWith("c1", { box: 1, lastReviewed: null });
  const nowMs = Date.parse("2026-07-01T12:00:00.000Z");
  const next = Scheduler.applyGrade(state, "c1", "Correct", nowMs);
  assert.equal(next.cards["c1"].lastReviewed, "2026-07-01T12:00:00.000Z");
});

test("applyGrade normalizes a Date `now` to the same ISO string (Req 7.9)", () => {
  const state = stateWith("c1", { box: 1, lastReviewed: null });
  const nowDate = new Date("2026-07-01T12:00:00.000Z");
  const next = Scheduler.applyGrade(state, "c1", "Incorrect", nowDate);
  assert.equal(next.cards["c1"].lastReviewed, nowDate.toISOString());
});

test("applyGrade records lastReviewed for a previously unseen card (Req 7.2, 7.9)", () => {
  const nowMs = Date.parse("2026-07-02T00:00:00.000Z");
  const next = Scheduler.applyGrade({ cards: {} }, "new-card", "Correct", nowMs);
  // Unseen card defaults to box 1, then "Correct" promotes to box 2.
  assert.equal(next.cards["new-card"].box, 2);
  assert.equal(next.cards["new-card"].lastReviewed, "2026-07-02T00:00:00.000Z");
});

// ---------------------------------------------------------------------------
// Immutability — applyGrade returns a new state and never mutates the input
// ---------------------------------------------------------------------------
test("applyGrade does not mutate the input progress state", () => {
  const original = stateWith("c1", { box: 2, lastReviewed: LAST_REVIEWED_ISO });
  const snapshot = JSON.parse(JSON.stringify(original));
  const next = Scheduler.applyGrade(original, "c1", "Correct", Date.now());

  // Input is unchanged...
  assert.deepEqual(original, snapshot);
  // ...and the returned state is a distinct object with a distinct entry.
  assert.notEqual(next, original);
  assert.notEqual(next.cards, original.cards);
  assert.notEqual(next.cards["c1"], original.cards["c1"]);
});

test("applyGrade preserves other cards' entries in the new state", () => {
  const state = {
    schemaVersion: 1,
    cards: {
      c1: { box: 1, lastReviewed: null },
      c2: { box: 4, lastReviewed: LAST_REVIEWED_ISO },
    },
    stats: {},
  };
  const next = Scheduler.applyGrade(state, "c1", "Correct", Date.now());
  assert.equal(Scheduler.boxOf(next, "c2"), 4);
  assert.equal(next.cards["c2"].lastReviewed, LAST_REVIEWED_ISO);
});

// ===========================================================================
// Property 5: Box bounds (property-based test)
//
// FOR ALL grade sequences applied via LeitnerScheduler.applyGrade, every card's
// box stays within 1..5 — never below 1, never above 5.
//
// Validates: Requirements 7.1, 7.3, 7.4, 7.5
//
// Implemented as a randomized loop with an inline generator (no external
// dependency). Each iteration folds a random-length sequence of random grades
// over a small set of card ids, asserting boxOf is an integer in [1,5] after
// every applyGrade and again for all touched cards after the full sequence.
// ===========================================================================

// Tiny deterministic-ish PRNG seeded from the iteration index keeps failures
// reproducible while still exploring a wide range of sequences. (mulberry32)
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

test("Property 5: every card's box stays within 1..5 across random grade sequences (Req 7.1, 7.3, 7.4, 7.5)", () => {
  const ITERATIONS = 400;
  const CARD_IDS = ["a", "b", "c", "d"]; // small fixed set so cards are revisited
  const GRADES = ["Correct", "Incorrect"];

  for (let iter = 0; iter < ITERATIONS; iter++) {
    const rng = makeRng(iter + 1);

    // Start from an empty progress state so unseen cards default to box 1.
    let state = { schemaVersion: 1, cards: {}, stats: {} };
    const touched = new Set();

    // Vary sequence length randomly between 1 and 40 grades.
    const sequenceLength = randInt(rng, 1, 40);
    // A monotonically advancing clock keeps lastReviewed values realistic.
    let nowMs = Date.parse("2026-01-01T00:00:00.000Z") + iter * MS_PER_DAY;

    for (let step = 0; step < sequenceLength; step++) {
      const cardId = CARD_IDS[randInt(rng, 0, CARD_IDS.length - 1)];
      const grade = GRADES[randInt(rng, 0, GRADES.length - 1)];
      nowMs += randInt(rng, 1, 3 * MS_PER_DAY); // advance the clock

      state = Scheduler.applyGrade(state, cardId, grade, nowMs);
      touched.add(cardId);

      // After EACH grade the affected card's box must be an integer in [1,5].
      const box = Scheduler.boxOf(state, cardId);
      assert.ok(
        Number.isInteger(box) && box >= 1 && box <= 5,
        `iter ${iter}, step ${step}: card "${cardId}" box ${box} out of [1,5] ` +
          `after grade "${grade}"`
      );
    }

    // After the full sequence, every touched card must still be in [1,5].
    for (const cardId of touched) {
      const box = Scheduler.boxOf(state, cardId);
      assert.ok(
        Number.isInteger(box) && box >= 1 && box <= 5,
        `iter ${iter}: card "${cardId}" final box ${box} out of [1,5]`
      );
    }
  }
});
