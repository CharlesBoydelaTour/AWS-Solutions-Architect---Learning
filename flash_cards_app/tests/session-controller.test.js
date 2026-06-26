// session-controller.test.js — unit tests for lib/session-controller.js (Task 8.2).
//
// Zero external dependencies: uses Node's built-in `node:test` runner and
// `node:assert/strict`. Run from the flash_cards_app directory with:
//   node --test tests/session-controller.test.js
// (or from the workspace root: node --test flash_cards_app/tests/session-controller.test.js)
//
// SessionController is a DOM-free, dual-mode module. Under Node it is loaded via
// its CommonJS `module.exports`; it resolves its sibling logic modules
// (LeitnerScheduler, ScoreTracker, FilterController) lazily through `require`,
// so no `global.window`/FC setup is needed here.
//
// Public API exercised (as implemented):
//   FC.SessionController.start(deck, progressState, filterSelection, now)
//     -> Session                         when >=1 card is due AND in the filter
//     -> { error: "no-match" }           when the queue is empty (Req 6.8)
//   session.current()  -> { card, revealed } | null (null after the session ends)
//   session.reveal()   -> current() snapshot (no-op if already revealed)
//   session.grade(grade[, now])
//     -> { rejected: "not-revealed" }    grade attempted before reveal (Req 5.3)
//     -> { rejected: "already-graded" }  repeat grade for same card (Req 5.7 guard)
//     -> { rejected: "ended" }           grade attempted after the session ended
//     -> { rejected: "invalid-grade" }   grade value is not Correct/Incorrect
//     -> { advanced: Card }              recorded; more cards remain (Req 5.4)
//     -> { ended: SessionResult }        recorded; last card -> session ends (Req 5.5, 5.6)
//   session.isEnded() / session.result() / session.remaining() / session.size()
//
// Validates: Requirements 5.3, 5.5, 5.7, 6.8

const test = require("node:test");
const assert = require("node:assert/strict");

const SessionController = require("../lib/session-controller.js");
const { DOMAINS } = require("../lib/domains.js");

const D_SECURE = DOMAINS[0]; // "Design Secure Architectures"
const D_RESILIENT = DOMAINS[1]; // "Design Resilient Architectures"

// A fixed clock so the due calculation is deterministic. With lastReviewed=null
// every card is "never reviewed" and therefore always due (Req 7.8), so the
// queue is governed purely by the filter in these tests.
const NOW = Date.parse("2026-08-01T12:00:00.000Z");

// --- fixtures --------------------------------------------------------------

// Build a minimal Card. The session only reads id/domain/topic (+priority via
// the filter); front/back are included for realism.
function card(id, domain, topic, priority) {
  return {
    id: id,
    domain: domain,
    topic: topic,
    priority: priority === true,
    front: "Front " + id,
    back: "Back " + id,
  };
}

// A fresh, empty Progress_State. Every card is unseen -> due at any `now`.
function freshProgress() {
  return { schemaVersion: 1, cards: {}, stats: {} };
}

// Start a session and assert it actually began (returns a live Session, not an
// { error } sentinel), returning the Session for further driving.
function startOk(deck, progress, filter, now) {
  const s = SessionController.start(deck, progress, filter, now);
  assert.equal(typeof s.grade, "function", "expected a live Session, got: " + JSON.stringify(s));
  return s;
}

// ===========================================================================
// Req 5.3 — grade rejected while the back is hidden; same Card stays presented
// ===========================================================================

test("grade() before reveal() is rejected and keeps the same card presented (Req 5.3)", () => {
  const deck = [card("c1", D_SECURE, "IAM", false)];
  const progress = freshProgress();
  const session = startOk(deck, progress, {}, NOW);

  const before = session.current();
  assert.equal(before.card.id, "c1");
  assert.equal(before.revealed, false, "card starts with its back hidden (Req 5.1)");

  const res = session.grade("Correct");
  assert.deepEqual(res, { rejected: "not-revealed" }, "grade must be rejected before reveal");

  // The very same card is still presented, still not revealed, and the session
  // has not advanced or ended.
  const after = session.current();
  assert.equal(after.card.id, "c1");
  assert.equal(after.revealed, false);
  assert.equal(session.isEnded(), false);
  assert.equal(session.remaining(), 1);
});

test("rejected pre-reveal grades change no box/score state — only the later real grade counts (Req 5.3)", () => {
  const deck = [card("c1", D_SECURE, "IAM", false)];
  const progress = freshProgress();
  const snapshot = JSON.parse(JSON.stringify(progress));
  const session = startOk(deck, progress, {}, NOW);

  // Several attempts while the back is hidden are all rejected...
  assert.deepEqual(session.grade("Correct"), { rejected: "not-revealed" });
  assert.deepEqual(session.grade("Incorrect"), { rejected: "not-revealed" });
  assert.deepEqual(session.grade("Correct"), { rejected: "not-revealed" });

  // ...and the caller's Progress_State is never mutated by rejected attempts.
  assert.deepEqual(progress, snapshot, "input progressState must not be mutated");

  // Now a legitimate reveal + grade records exactly ONE result. If any rejected
  // attempt had counted, total would exceed 1.
  session.reveal();
  const res = session.grade("Correct");
  assert.ok(res.ended, "single-card session ends on the only grade");
  assert.equal(res.ended.correct, 1);
  assert.equal(res.ended.incorrect, 0);
  assert.equal(res.ended.total, 1);
});

// ===========================================================================
// Req 5.7 — only the first Self_Grade for a presented Card is recorded; repeats
// are ignored. A successful grade either advances (resetting state) or ends the
// session, so any follow-up grade for the same presentation is a no-op.
// ===========================================================================

test("a second grade after the session ends is rejected; only the first grade is recorded (Req 5.7)", () => {
  const deck = [card("c1", D_SECURE, "IAM", false)];
  const session = startOk(deck, freshProgress(), {}, NOW);

  session.reveal();
  const first = session.grade("Correct");
  assert.ok(first.ended, "single-card session ends after the first grade");
  assert.equal(first.ended.correct, 1);
  assert.equal(first.ended.incorrect, 0);
  assert.equal(first.ended.total, 1);

  // A repeat grade for that same (now-final) card is ignored...
  const repeat = session.grade("Incorrect");
  assert.deepEqual(repeat, { rejected: "ended" }, "repeat grade after end is rejected");

  // ...and the recorded result is unchanged: still exactly one Correct.
  const result = session.result();
  assert.equal(result.correct, 1);
  assert.equal(result.incorrect, 0);
  assert.equal(result.total, 1);
});

test("repeat grade across an advance does not double-count; each card is recorded once (Req 5.7)", () => {
  const deck = [
    card("c1", D_SECURE, "IAM", false),
    card("c2", D_RESILIENT, "DR", false),
  ];
  const session = startOk(deck, freshProgress(), {}, NOW);

  // Grade card 1: it advances to card 2 (back hidden again).
  session.reveal();
  const adv = session.grade("Correct");
  assert.deepEqual(adv, { advanced: deck[1] }, "advances to the next due card (Req 5.4)");

  // An immediate repeat grade now lands on card 2, whose back is hidden, so it
  // is rejected — card 2 is not recorded yet.
  assert.deepEqual(session.grade("Incorrect"), { rejected: "not-revealed" });

  // Properly grade card 2 to finish. Each card was graded exactly once, so the
  // totals reflect two grades, not three.
  session.reveal();
  const end = session.grade("Correct");
  assert.ok(end.ended);
  assert.equal(end.ended.correct, 2);
  assert.equal(end.ended.incorrect, 0);
  assert.equal(end.ended.total, 2);
});

// ===========================================================================
// Req 5.5 / 5.6 — grading the last due Card ends the session and emits a summary
// (correct, incorrect, accuracy, perDomain).
// ===========================================================================

test("grading the last card ends the session and emits a summary (Req 5.5, 5.6)", () => {
  const deck = [
    card("c1", D_SECURE, "IAM", false),
    card("c2", D_RESILIENT, "DR", false),
  ];
  const session = startOk(deck, freshProgress(), {}, NOW);

  // First card: correct -> advance (session not yet ended).
  session.reveal();
  assert.deepEqual(session.grade("Correct"), { advanced: deck[1] });
  assert.equal(session.isEnded(), false);

  // Last card: incorrect -> the session ends and returns the SessionResult.
  session.reveal();
  const res = session.grade("Incorrect");
  assert.ok(res.ended, "grading the final due card ends the session (Req 5.5)");

  const summary = res.ended;
  // Counts and totals (Req 5.6).
  assert.equal(summary.correct, 1);
  assert.equal(summary.incorrect, 1);
  assert.equal(summary.total, 2);
  // Session accuracy: 1 of 2 correct -> 50% (Req 5.6, 8.2).
  assert.equal(summary.accuracy, 50);
  // Per-domain accuracy is reported for each graded domain (Req 8.3).
  assert.equal(summary.perDomain[D_SECURE], 100); // c1 correct
  assert.equal(summary.perDomain[D_RESILIENT], 0); // c2 incorrect
  // Committed Progress_State is returned for the caller to persist (Req 5.6).
  assert.ok(summary.progressState, "summary carries the committed progressState");
  assert.equal(summary.progressState.stats.sessionsCompleted, 1);

  // After the summary, no card is presented and the session is finished.
  assert.equal(session.current(), null);
  assert.equal(session.isEnded(), true);
  assert.equal(session.remaining(), 0);
  assert.deepEqual(session.result(), summary);
});

test("a single-card session ends immediately on the only grade with an accurate summary (Req 5.5, 5.6)", () => {
  const deck = [card("only", D_SECURE, "IAM", false)];
  const session = startOk(deck, freshProgress(), {}, NOW);

  session.reveal();
  const res = session.grade("Correct");
  assert.ok(res.ended, "the only card ends the session when graded");
  assert.equal(res.ended.correct, 1);
  assert.equal(res.ended.incorrect, 0);
  assert.equal(res.ended.total, 1);
  assert.equal(res.ended.accuracy, 100);
  assert.equal(res.ended.perDomain[D_SECURE], 100);
});

// ===========================================================================
// Req 6.8 — when the active filter/due selection matches no Cards, the session
// does not start: start() returns { error: "no-match" } and no Session begins.
// ===========================================================================

test("start() returns no-match and does not begin a session when the domain filter matches nothing (Req 6.8)", () => {
  const deck = [
    card("c1", D_SECURE, "IAM", false),
    card("c2", D_RESILIENT, "DR", false),
  ];
  const res = SessionController.start(deck, freshProgress(), { domains: ["No Such Domain"] }, NOW);

  assert.deepEqual(res, { error: "no-match" });
  // No Session object: none of the driving methods exist on the sentinel.
  assert.equal(typeof res.current, "undefined");
  assert.equal(typeof res.grade, "undefined");
  assert.equal(typeof res.reveal, "undefined");
});

test("start() returns no-match when the priority filter excludes every card (Req 6.8)", () => {
  const deck = [
    card("c1", D_SECURE, "IAM", false),
    card("c2", D_RESILIENT, "DR", false),
  ];
  // No card is tagged priority, so a priority-only filter matches nothing.
  const res = SessionController.start(deck, freshProgress(), { priorityOnly: true }, NOW);
  assert.deepEqual(res, { error: "no-match" });
});

test("start() returns no-match for an empty deck (Req 6.8)", () => {
  const res = SessionController.start([], freshProgress(), {}, NOW);
  assert.deepEqual(res, { error: "no-match" });
});

test("start() returns no-match when every card is filtered out by not being due (Req 6.8)", () => {
  // One card in Box 1 (1-day interval) reviewed 1 hour before `now` -> not yet
  // due, so the due ∩ filter queue is empty even with an all-pass filter.
  const reviewedIso = new Date(NOW - 3600000).toISOString(); // 1 hour ago
  const deck = [card("c1", D_SECURE, "IAM", false)];
  const progress = {
    schemaVersion: 1,
    cards: { c1: { box: 1, lastReviewed: reviewedIso } },
    stats: {},
  };

  const res = SessionController.start(deck, progress, {}, NOW);
  assert.deepEqual(res, { error: "no-match" });
});
