// Temporary smoke test for session-controller.js — exercises start/current/reveal/grade
// flow, rejections, repeat-grade ignore, and the SessionResult shape. Deleted after run.
const SessionController = require("./lib/session-controller.js");

function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exitCode = 1;
  } else {
    console.log("ok:", msg);
  }
}

const deck = [
  { id: "c1", front: "f1", back: "b1", domain: "Design Cost-Optimized Architectures", topic: "S3", tags: [], source: "x", priority: false },
  { id: "c2", front: "f2", back: "b2", domain: "Design Secure Architectures", topic: "IAM", tags: [], source: "y", priority: false },
];
const progress = { schemaVersion: 1, cards: {}, stats: {} };
const now = Date.parse("2026-01-01T00:00:00.000Z");

// no-match: filter selecting a domain with no cards
const noMatch = SessionController.start(deck, progress, { domains: ["Design Resilient Architectures"] }, now);
assert(noMatch && noMatch.error === "no-match", "empty queue returns {error:'no-match'} (Req 6.8)");

// start a real session (no filter -> both due cards)
const session = SessionController.start(deck, progress, {}, now);
assert(session && typeof session.current === "function", "start returns a Session object");
assert(session.size() === 2, "queue has 2 cards");

let cur = session.current();
assert(cur && cur.card.id === "c1" && cur.revealed === false, "current() shows first card, not revealed (Req 5.1)");

let r = session.grade("Correct");
assert(r && r.rejected === "not-revealed", "grade before reveal rejected (Req 5.3)");
assert(session.current().card.id === "c1", "same card stays presented after rejected grade (Req 5.3)");

let rev = session.reveal();
assert(rev.revealed === true, "reveal() reveals the back (Req 5.2)");
assert(session.reveal().revealed === true, "reveal() is idempotent no-op (Req 5.2)");

r = session.grade("Correct");
assert(r && r.advanced && r.advanced.id === "c2", "valid first grade advances to next card (Req 5.4)");
assert(session.current().card.id === "c2" && session.current().revealed === false, "next card front-up, hidden (Req 5.4)");

assert(session.grade("Incorrect").rejected === "not-revealed", "grade c2 before reveal rejected (Req 5.3)");
session.reveal();
r = session.grade("Incorrect");
assert(r && r.ended, "grading last card ends the session (Req 5.5)");

const result = r.ended;
assert(result.correct === 1 && result.incorrect === 1 && result.total === 2, "result counts correct (Req 5.6)");
assert(result.accuracy === 50, "session accuracy 50.0 (Req 5.6/8.2)");
assert(result.perDomain && typeof result.perDomain === "object", "result has perDomain (Req 5.6)");
assert(result.progressState && result.progressState.stats.sessionsCompleted === 1, "committed progressState exposed, sessionsCompleted+1 (Req 5.6/8.6)");
assert(result.progressState.cards.c1.box === 2, "c1 promoted to box 2 (Req 7.3)");
assert(result.progressState.cards.c2.box === 1, "c2 reset/stays box 1 (Req 7.5)");

assert(session.current() === null, "current() null after end");
assert(session.grade("Correct").rejected === "ended", "grade after end rejected");

// repeat-grade ignore (Req 5.7): single-card session
const single = SessionController.start([deck[0]], { schemaVersion: 1, cards: {}, stats: {} }, {}, now);
single.reveal();
const first = single.grade("Correct");
assert(first.ended, "single-card grade ends session");
assert(single.grade("Incorrect").rejected === "ended", "repeat grade after end ignored (Req 5.7)");
assert(first.ended.correct === 1 && first.ended.incorrect === 0, "only first grade counted (Req 5.7)");

// post-advance grade guarded by reveal
const two = SessionController.start(deck, { schemaVersion: 1, cards: {}, stats: {} }, {}, now);
two.reveal();
two.grade("Correct");
assert(two.grade("Correct").rejected === "not-revealed", "post-advance grade guarded by reveal (Req 5.7/5.3)");

// invalid grade value rejected
const inv = SessionController.start([deck[0]], { schemaVersion: 1, cards: {}, stats: {} }, {}, now);
inv.reveal();
assert(inv.grade("Maybe").rejected === "invalid-grade", "invalid grade value rejected");

console.log(process.exitCode ? "\nSOME CHECKS FAILED" : "\nALL CHECKS PASSED");
