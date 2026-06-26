// session-controller.js — owns a single Study_Session for the SAA-C03 Flashcard
// Game: builds the review queue, presents one card at a time, handles the
// reveal/grade flip interaction, and ends with a summary.
//
// DOM-free, dual-mode module: attaches `FC.SessionController` to the browser
// `FC` namespace (via window/globalThis) and also exposes it through
// `module.exports` so the session state-machine rules can be unit-tested under
// Node's built-in `node:test`. No build step, no dependencies, no network.
// (Design D4; Requirements 5.1–5.7, 6.8)
//
// Dependencies (resolved lazily so script load order and standalone `require`
// both work):
//   - FC.LeitnerScheduler (lib/scheduler.js) — due calculation + immutable box updates
//   - FC.ScoreTracker     (lib/score-tracker.js) — immutable count/streak/stat updates
//   - FC.FilterController (lib/filter-controller.js) — active filter set
//
// Immutability note: LeitnerScheduler.applyGrade, ScoreTracker.record, and
// ScoreTracker.commit all return NEW state and never mutate their inputs. The
// session therefore keeps its own working `progressState`/`sessionStats`
// references and reassigns them to each function's return value as grades come
// in. The caller's original Progress_State object is never mutated.
//
// Time convention: `now` is captured once at `start` (used for the due
// calculation and as the default review timestamp for grades). `grade` accepts
// an optional `now` override so the View can stamp each grade with the real
// wall-clock time (Req 7.9) while tests stay deterministic by default.

(function (root) {
  root.FC = root.FC || {};

  // Resolve the three sibling logic modules robustly across environments:
  //   - Browser: the libs ran first and populated the FC namespace.
  //   - Node:    require the sibling modules directly.
  // Resolved lazily at call time so load order never matters.
  function resolveDeps() {
    var fc = root.FC || {};
    var Scheduler = fc.LeitnerScheduler;
    var Score = fc.ScoreTracker;
    var Filter = fc.FilterController;

    if (typeof require !== "undefined") {
      if (!Scheduler) {
        try {
          Scheduler = require("./scheduler.js");
        } catch (e) {
          /* leave undefined */
        }
      }
      if (!Score) {
        try {
          Score = require("./score-tracker.js");
        } catch (e) {
          /* leave undefined */
        }
      }
      if (!Filter) {
        try {
          Filter = require("./filter-controller.js");
        } catch (e) {
          /* leave undefined */
        }
      }
    }

    return { Scheduler: Scheduler, Score: Score, Filter: Filter };
  }

  // Build the session queue: the cards that are BOTH due at `now` and in the
  // active filter set, computed ONCE at session start (Req 6.8). Order follows
  // the due list (which preserves deck order). Intersection is keyed by card id
  // so it stays correct even if the two source lists are not reference-identical.
  function buildQueue(deck, progressState, filterSelection, now, deps) {
    var due = deps.Scheduler.dueCards(deck, progressState, now);
    var filtered = deps.Filter.apply(deck, filterSelection || {});

    var allowed = {};
    for (var i = 0; i < filtered.length; i++) {
      var fc = filtered[i];
      if (fc && fc.id != null) allowed[fc.id] = true;
    }

    var queue = [];
    for (var j = 0; j < due.length; j++) {
      var card = due[j];
      if (card && card.id != null && allowed[card.id]) {
        queue.push(card);
      }
    }
    return queue;
  }

  // Create the live Session object that the caller drives via current/reveal/grade.
  // `queue` is non-empty (the empty case is handled by start before we get here).
  function createSession(queue, initialProgressState, startNow, deps) {
    // Working state owned by the session. Reassigned (never mutated) on each grade.
    var progressState = initialProgressState;
    var sessionStats = deps.Score.newSession(); // zeroed counts/streak (Req 8.7)

    var index = 0; // position in the queue
    var revealed = false; // is the current card's back shown? (Req 5.1, 5.2)
    var graded = false; // has the current card already been graded? (Req 5.7 guard)
    var ended = false; // has the session finished?
    var result = null; // SessionResult, set once on end (Req 5.6)

    // Snapshot of the current card plus reveal state, or null once the session
    // has ended (no card is presented after the summary).
    function current() {
      if (ended) return null;
      return { card: queue[index], revealed: revealed };
    }

    // Reveal the current card's back. No-op if already revealed (Req 5.2).
    // Returns the resulting current() snapshot for convenient re-rendering.
    function reveal() {
      if (ended) return null;
      revealed = true;
      return current();
    }

    // Roll the finished session up into the cumulative Progress_State and build
    // the summary the caller persists/displays (Req 5.6).
    function buildResult() {
      // commit folds the session into stats (sessionsCompleted+1,
      // lastSessionAccuracy, cumulative perDomain/perTopic) while preserving the
      // box/lastReviewed updates already applied to `progressState.cards`.
      var committed = deps.Score.commit(progressState, sessionStats);
      return {
        correct: sessionStats.correct,
        incorrect: sessionStats.incorrect,
        total: sessionStats.correct + sessionStats.incorrect,
        accuracy: deps.Score.sessionAccuracy(sessionStats), // pct (1 dp) or null
        perDomain: deps.Score.perDomainAccuracy(sessionStats), // { domain: pct|null }
        progressState: committed, // caller saves this (Req 5.6, ProgressStore)
      };
    }

    // Record a Self_Grade ("Correct"/"Incorrect") for the presented card, then
    // advance to the next queued card or end the session.
    //   - rejected while the back is hidden (Req 5.3) — same card stays presented
    //   - only the FIRST grade per presented card is recorded (Req 5.7); because a
    //     successful grade advances and clears `revealed`, any repeat grade for the
    //     same card is naturally rejected by the not-revealed guard, and the
    //     explicit `graded` flag makes that intent unambiguous
    // `gradeNow` optionally overrides the review timestamp (defaults to the
    // session's start time so tests are deterministic).
    function grade(gradeValue, gradeNow) {
      if (ended) {
        return { rejected: "ended" };
      }
      if (!revealed) {
        return { rejected: "not-revealed" }; // Req 5.3 — keep same card presented
      }
      if (graded) {
        return { rejected: "already-graded" }; // Req 5.7 — ignore repeats
      }
      if (gradeValue !== "Correct" && gradeValue !== "Incorrect") {
        return { rejected: "invalid-grade" };
      }

      var when = gradeNow == null ? startNow : gradeNow;
      var card = queue[index];

      // Box update (immutable) — capture the returned state. (Req 5.4 box side,
      // Req 7.3/7.4/7.5/7.9 via the scheduler.)
      progressState = deps.Scheduler.applyGrade(progressState, card.id, gradeValue, when);
      // Counts/streak/per-domain+per-topic update (immutable). Pass BOTH domain
      // and topic so per-topic cumulative stats work at commit. (Req 8.1, 8.4, 8.5)
      sessionStats = deps.Score.record(sessionStats, card.domain, gradeValue, card.topic);
      graded = true;

      if (index + 1 < queue.length) {
        // More cards remain: present the next one front-up, back hidden (Req 5.4).
        index += 1;
        revealed = false;
        graded = false;
        return { advanced: queue[index] };
      }

      // No cards remain: end the session and emit the summary (Req 5.5, 5.6).
      ended = true;
      result = buildResult();
      return { ended: result };
    }

    return {
      current: current,
      reveal: reveal,
      grade: grade,
      // Read-only conveniences for the View/wiring (not required by the spec).
      isEnded: function () {
        return ended;
      },
      result: function () {
        return result;
      },
      remaining: function () {
        return ended ? 0 : queue.length - index;
      },
      size: function () {
        return queue.length;
      },
    };
  }

  var SessionController = {
    // start(deck, progressState, filterSelection, now)
    //   -> Session                  when at least one card is due AND in the filter
    //   -> { error: "no-match" }     when the queue is empty (Req 6.8)
    //
    // The queue (due ∩ active filter) is computed once, here, at session start.
    start: function (deck, progressState, filterSelection, now) {
      var deps = resolveDeps();
      if (!deps.Scheduler || !deps.Score || !deps.Filter) {
        // Dependencies must be loadable; surface a clear error rather than crash.
        return { error: "dependencies-unavailable" };
      }

      var queue = buildQueue(deck, progressState, filterSelection, now, deps);
      if (queue.length === 0) {
        return { error: "no-match" }; // Req 6.8 — do not start the session
      }

      return createSession(queue, progressState, now, deps);
    },
  };

  root.FC.SessionController = SessionController;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = SessionController;
  }
})(typeof window !== "undefined" ? window : globalThis);
