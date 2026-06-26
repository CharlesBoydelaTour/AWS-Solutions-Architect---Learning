// score-tracker.test.js — unit tests for lib/score-tracker.js (Task 4.2).
//
// Uses Node's built-in test runner (`node:test`) and assertions (`node:assert`)
// with zero external dependencies. Run from the workspace root with:
//   node --test flash_cards_app/tests/score-tracker.test.js
//
// Covers ScoreTracker counts, streak increment/reset, session-start zeroing,
// commit increments, and cumulative per-domain/per-topic roll-up, plus accuracy
// rounding and the no-graded-cards N/A (null) case.
// Validates: Requirements 8.1, 8.2, 8.4, 8.5, 8.6, 8.7, 8.8, 10

const test = require("node:test");
const assert = require("node:assert");

const ScoreTracker = require("../lib/score-tracker.js");

const D_SECURE = "Design Secure Architectures";
const D_RESILIENT = "Design Resilient Architectures";

// --- newSession / session-start zeroing (Req 8.7) -------------------------

test("newSession returns fully zeroed stats with empty counter maps (Req 8.7)", () => {
  const s = ScoreTracker.newSession();
  assert.strictEqual(s.correct, 0);
  assert.strictEqual(s.incorrect, 0);
  assert.strictEqual(s.streak, 0);
  assert.deepStrictEqual(s.perDomain, {});
  assert.deepStrictEqual(s.perTopic, {});
});

test("newSession returns a fresh object each call (no shared references)", () => {
  const a = ScoreTracker.newSession();
  const b = ScoreTracker.newSession();
  assert.notStrictEqual(a, b);
  assert.notStrictEqual(a.perDomain, b.perDomain);
  assert.notStrictEqual(a.perTopic, b.perTopic);
});

// --- record: counts increment by exactly one (Req 8.1) --------------------

test("record increments correct by exactly one on a Correct grade (Req 8.1)", () => {
  const s0 = ScoreTracker.newSession();
  const s1 = ScoreTracker.record(s0, D_SECURE, "Correct", "IAM");
  assert.strictEqual(s1.correct, 1);
  assert.strictEqual(s1.incorrect, 0);
});

test("record increments incorrect by exactly one on an Incorrect grade (Req 8.1)", () => {
  const s0 = ScoreTracker.newSession();
  const s1 = ScoreTracker.record(s0, D_SECURE, "Incorrect", "IAM");
  assert.strictEqual(s1.correct, 0);
  assert.strictEqual(s1.incorrect, 1);
});

test("record accumulates counts across a mixed sequence (Req 8.1)", () => {
  let s = ScoreTracker.newSession();
  s = ScoreTracker.record(s, D_SECURE, "Correct", "IAM");
  s = ScoreTracker.record(s, D_SECURE, "Incorrect", "KMS");
  s = ScoreTracker.record(s, D_RESILIENT, "Correct", "Multi-AZ");
  assert.strictEqual(s.correct, 2);
  assert.strictEqual(s.incorrect, 1);
});

test("record is immutable: it does not mutate the input stats (Req 8.1)", () => {
  const s0 = ScoreTracker.newSession();
  const s1 = ScoreTracker.record(s0, D_SECURE, "Correct", "IAM");
  // Input untouched.
  assert.strictEqual(s0.correct, 0);
  assert.strictEqual(s0.incorrect, 0);
  assert.strictEqual(s0.streak, 0);
  assert.deepStrictEqual(s0.perDomain, {});
  assert.deepStrictEqual(s0.perTopic, {});
  // Returned object is new.
  assert.notStrictEqual(s0, s1);
  assert.notStrictEqual(s0.perDomain, s1.perDomain);
});

test("record accumulates perDomain and perTopic {correct,total} buckets", () => {
  let s = ScoreTracker.newSession();
  s = ScoreTracker.record(s, D_SECURE, "Correct", "IAM");
  s = ScoreTracker.record(s, D_SECURE, "Incorrect", "IAM");
  assert.deepStrictEqual(s.perDomain[D_SECURE], { correct: 1, total: 2 });
  assert.deepStrictEqual(s.perTopic["IAM"], { correct: 1, total: 2 });
});

// --- streak increment / reset (Req 8.4, 8.5) ------------------------------

test("streak increases by one on each consecutive Correct (Req 8.4)", () => {
  let s = ScoreTracker.newSession();
  s = ScoreTracker.record(s, D_SECURE, "Correct", "IAM");
  assert.strictEqual(s.streak, 1);
  s = ScoreTracker.record(s, D_SECURE, "Correct", "KMS");
  assert.strictEqual(s.streak, 2);
  s = ScoreTracker.record(s, D_RESILIENT, "Correct", "Multi-AZ");
  assert.strictEqual(s.streak, 3);
});

test("streak resets to zero on an Incorrect grade (Req 8.5)", () => {
  let s = ScoreTracker.newSession();
  s = ScoreTracker.record(s, D_SECURE, "Correct", "IAM");
  s = ScoreTracker.record(s, D_SECURE, "Correct", "KMS");
  assert.strictEqual(s.streak, 2);
  s = ScoreTracker.record(s, D_SECURE, "Incorrect", "VPC");
  assert.strictEqual(s.streak, 0);
});

test("streak counts only consecutive Correct since the last Incorrect (Req 8.4, 8.5)", () => {
  let s = ScoreTracker.newSession();
  s = ScoreTracker.record(s, D_SECURE, "Correct", "IAM"); // streak 1
  s = ScoreTracker.record(s, D_SECURE, "Incorrect", "KMS"); // streak 0
  s = ScoreTracker.record(s, D_SECURE, "Correct", "VPC"); // streak 1
  s = ScoreTracker.record(s, D_SECURE, "Correct", "S3"); // streak 2
  assert.strictEqual(s.streak, 2);
  assert.strictEqual(s.correct, 3);
  assert.strictEqual(s.incorrect, 1);
});

// --- sessionAccuracy: rounding & N/A (Req 8.2, 8.8) ------------------------

test("sessionAccuracy returns null when no cards graded (Req 8.8)", () => {
  const s = ScoreTracker.newSession();
  assert.strictEqual(ScoreTracker.sessionAccuracy(s), null);
});

test("sessionAccuracy returns 100 for all-correct session (Req 8.2)", () => {
  let s = ScoreTracker.newSession();
  s = ScoreTracker.record(s, D_SECURE, "Correct", "IAM");
  s = ScoreTracker.record(s, D_SECURE, "Correct", "KMS");
  assert.strictEqual(ScoreTracker.sessionAccuracy(s), 100);
});

test("sessionAccuracy rounds to one decimal place (Req 8.2)", () => {
  let s = ScoreTracker.newSession();
  // 1 of 3 correct -> 33.333... -> 33.3
  s = ScoreTracker.record(s, D_SECURE, "Correct", "IAM");
  s = ScoreTracker.record(s, D_SECURE, "Incorrect", "KMS");
  s = ScoreTracker.record(s, D_SECURE, "Incorrect", "VPC");
  assert.strictEqual(ScoreTracker.sessionAccuracy(s), 33.3);
});

test("sessionAccuracy rounds 2-of-3 to 66.7 (Req 8.2)", () => {
  let s = ScoreTracker.newSession();
  s = ScoreTracker.record(s, D_SECURE, "Correct", "IAM");
  s = ScoreTracker.record(s, D_SECURE, "Correct", "KMS");
  s = ScoreTracker.record(s, D_SECURE, "Incorrect", "VPC");
  assert.strictEqual(ScoreTracker.sessionAccuracy(s), 66.7);
});

// --- perDomainAccuracy (Req 8.3) ------------------------------------------

test("perDomainAccuracy reports per-domain percentages at 1 dp (Req 8.3)", () => {
  let s = ScoreTracker.newSession();
  s = ScoreTracker.record(s, D_SECURE, "Correct", "IAM");
  s = ScoreTracker.record(s, D_SECURE, "Incorrect", "KMS"); // secure: 1/2 -> 50
  s = ScoreTracker.record(s, D_RESILIENT, "Correct", "Multi-AZ"); // resilient: 1/1 -> 100
  const acc = ScoreTracker.perDomainAccuracy(s);
  assert.strictEqual(acc[D_SECURE], 50);
  assert.strictEqual(acc[D_RESILIENT], 100);
});

test("perDomainAccuracy returns an empty map for a fresh session (Req 8.3)", () => {
  const s = ScoreTracker.newSession();
  assert.deepStrictEqual(ScoreTracker.perDomainAccuracy(s), {});
});

// --- commit: increments + cumulative roll-up (Req 8.6, 10) ----------------

test("commit increments sessionsCompleted by one and sets lastSessionAccuracy (Req 8.6)", () => {
  let session = ScoreTracker.newSession();
  session = ScoreTracker.record(session, D_SECURE, "Correct", "IAM");
  session = ScoreTracker.record(session, D_SECURE, "Incorrect", "KMS"); // 1/2 -> 50

  const progress = { schemaVersion: 1, cards: {}, stats: { sessionsCompleted: 3 } };
  const next = ScoreTracker.commit(progress, session);

  assert.strictEqual(next.stats.sessionsCompleted, 4);
  assert.strictEqual(next.stats.lastSessionAccuracy, 50);
});

test("commit starts sessionsCompleted from zero when stats are absent (Req 8.6)", () => {
  let session = ScoreTracker.newSession();
  session = ScoreTracker.record(session, D_SECURE, "Correct", "IAM");

  const next = ScoreTracker.commit({}, session);
  assert.strictEqual(next.stats.sessionsCompleted, 1);
  assert.strictEqual(next.stats.lastSessionAccuracy, 100);
});

test("commit sets lastSessionAccuracy to null for a zero-graded session (Req 8.8)", () => {
  const session = ScoreTracker.newSession();
  const next = ScoreTracker.commit({ stats: { sessionsCompleted: 0 } }, session);
  assert.strictEqual(next.stats.sessionsCompleted, 1);
  assert.strictEqual(next.stats.lastSessionAccuracy, null);
});

test("commit rolls session perDomain/perTopic into cumulative stats counters (Req 8.6, 10)", () => {
  let session = ScoreTracker.newSession();
  session = ScoreTracker.record(session, D_SECURE, "Correct", "IAM");
  session = ScoreTracker.record(session, D_SECURE, "Incorrect", "KMS");

  const progress = {
    stats: {
      sessionsCompleted: 1,
      lastSessionAccuracy: 100,
      perDomain: { [D_SECURE]: { correct: 5, total: 8 } },
      perTopic: { IAM: { correct: 2, total: 3 } },
    },
  };

  const next = ScoreTracker.commit(progress, session);

  // Cumulative roll-up: prior + this session.
  assert.deepStrictEqual(next.stats.perDomain[D_SECURE], { correct: 6, total: 10 });
  assert.deepStrictEqual(next.stats.perTopic["IAM"], { correct: 3, total: 4 });
  assert.deepStrictEqual(next.stats.perTopic["KMS"], { correct: 0, total: 1 });
});

test("commit seeds cumulative counters from empty prior stats (Req 10)", () => {
  let session = ScoreTracker.newSession();
  session = ScoreTracker.record(session, D_RESILIENT, "Correct", "Multi-AZ");

  const next = ScoreTracker.commit({ stats: {} }, session);
  assert.deepStrictEqual(next.stats.perDomain[D_RESILIENT], { correct: 1, total: 1 });
  assert.deepStrictEqual(next.stats.perTopic["Multi-AZ"], { correct: 1, total: 1 });
});

test("commit is immutable: it does not mutate progressState or sessionStats (Req 8.6)", () => {
  let session = ScoreTracker.newSession();
  session = ScoreTracker.record(session, D_SECURE, "Correct", "IAM");

  const progress = {
    schemaVersion: 1,
    stats: {
      sessionsCompleted: 2,
      perDomain: { [D_SECURE]: { correct: 5, total: 8 } },
      perTopic: { IAM: { correct: 2, total: 3 } },
    },
  };

  const next = ScoreTracker.commit(progress, session);

  // Original progress untouched.
  assert.strictEqual(progress.stats.sessionsCompleted, 2);
  assert.deepStrictEqual(progress.stats.perDomain[D_SECURE], { correct: 5, total: 8 });
  assert.deepStrictEqual(progress.stats.perTopic["IAM"], { correct: 2, total: 3 });
  // Session stats untouched.
  assert.strictEqual(session.correct, 1);
  // New object with nested maps not shared with the input.
  assert.notStrictEqual(next, progress);
  assert.notStrictEqual(next.stats, progress.stats);
  assert.notStrictEqual(next.stats.perDomain, progress.stats.perDomain);
});

test("commit preserves unrelated progressState fields (Req 8.6)", () => {
  const session = ScoreTracker.newSession();
  const progress = { schemaVersion: 2, cards: { c1: { box: 3 } }, stats: {} };
  const next = ScoreTracker.commit(progress, session);
  assert.strictEqual(next.schemaVersion, 2);
  assert.deepStrictEqual(next.cards, { c1: { box: 3 } });
});

// ---------------------------------------------------------------------------
// Property test (Task 4.3) — Property 6: Accuracy range.
//
// For random session stats with >=1 graded card, sessionAccuracy and every
// perDomainAccuracy value lie in [0,100] and are rounded to one decimal place;
// with zero graded cards sessionAccuracy is null (N/A). Implemented as a
// randomized loop with a small inline generator (no external library).
//
// Validates: Requirements 8.2, 8.3, 8.8
// ---------------------------------------------------------------------------

test("Property 6: accuracy values lie in [0,100] at 1 dp, or null with zero graded cards (Validates: Requirements 8.2, 8.3, 8.8)", () => {
  // Deterministic, seedable PRNG (mulberry32) so any counterexample is
  // reproducible from the reported seed.
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const DOMAINS = [
    "Design Secure Architectures",
    "Design Resilient Architectures",
    "Design High-Performing Architectures",
    "Design Cost-Optimized Architectures",
  ];
  const TOPICS = ["IAM", "KMS", "VPC", "S3", "Multi-AZ", "Auto Scaling", "Glacier"];

  // A value is at most 1 dp when re-rounding to 1 dp leaves it unchanged.
  function isOneDecimal(v) {
    return Math.round(v * 10) / 10 === v;
  }

  const ITERATIONS = 400;

  for (let iter = 0; iter < ITERATIONS; iter++) {
    const seed = (iter + 1) * 2654435761;
    const rand = mulberry32(seed);

    // ~10% of cases generate zero records to exercise the N/A (null) branch;
    // otherwise apply 1..30 random graded cards.
    const forceEmpty = rand() < 0.1;
    const count = forceEmpty ? 0 : 1 + Math.floor(rand() * 30);

    const sequence = [];
    let session = ScoreTracker.newSession();
    for (let i = 0; i < count; i++) {
      const domain = DOMAINS[Math.floor(rand() * DOMAINS.length)];
      const grade = rand() < 0.5 ? "Correct" : "Incorrect";
      const topic = TOPICS[Math.floor(rand() * TOPICS.length)];
      sequence.push({ domain, grade, topic });
      session = ScoreTracker.record(session, domain, grade, topic);
    }

    const example = `seed=${seed}, count=${count}, sequence=${JSON.stringify(sequence)}`;
    const totalGraded = session.correct + session.incorrect;
    const acc = ScoreTracker.sessionAccuracy(session);
    const perDomain = ScoreTracker.perDomainAccuracy(session);

    if (totalGraded === 0) {
      // Zero graded cards -> N/A, no division performed (Req 8.8).
      assert.strictEqual(acc, null, `expected null sessionAccuracy with zero graded cards (${example})`);
      // No domain had a graded card, so the per-domain map is empty.
      assert.deepStrictEqual(perDomain, {}, `expected empty perDomainAccuracy with zero graded cards (${example})`);
    } else {
      // Session accuracy is a number in [0,100] at 1 dp (Req 8.2).
      assert.strictEqual(typeof acc, "number", `expected numeric sessionAccuracy (${example})`);
      assert.ok(acc >= 0 && acc <= 100, `sessionAccuracy ${acc} out of [0,100] (${example})`);
      assert.ok(isOneDecimal(acc), `sessionAccuracy ${acc} not at 1 dp (${example})`);

      // Every per-domain accuracy is a number in [0,100] at 1 dp; each present
      // domain had at least one graded card, so none are null (Req 8.3).
      const domains = Object.keys(perDomain);
      for (let d = 0; d < domains.length; d++) {
        const v = perDomain[domains[d]];
        assert.strictEqual(typeof v, "number", `expected numeric perDomainAccuracy for ${domains[d]} (${example})`);
        assert.ok(v >= 0 && v <= 100, `perDomainAccuracy ${v} for ${domains[d]} out of [0,100] (${example})`);
        assert.ok(isOneDecimal(v), `perDomainAccuracy ${v} for ${domains[d]} not at 1 dp (${example})`);
      }
    }
  }
});
