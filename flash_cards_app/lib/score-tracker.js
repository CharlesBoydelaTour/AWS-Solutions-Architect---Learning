// score-tracker.js — session and cumulative scoring for the SAA-C03 Flashcard Game.
//
// DOM-free, dual-mode module: attaches `FC.ScoreTracker` to the browser `FC`
// namespace (via window/globalThis) and also exposes it through `module.exports`
// so it can be unit-tested under Node's built-in `node:test`. No dependencies,
// no DOM, no network. (Design D4; Requirements 8.1–8.8, 10)
//
// Immutability contract: every function that "updates" state (record, commit)
// returns a NEW object and never mutates its inputs. This keeps callers free of
// aliasing bugs and makes the accuracy/round-trip property tests deterministic.

(function (root) {
  root.FC = root.FC || {};

  // --- internal helpers -----------------------------------------------------

  // Round to one decimal place. Using Math.round(x*10)/10 keeps results in the
  // same [0,100] range as the input ratio and avoids representing more than one
  // fractional digit. (Req 8.2, 8.3; Correctness Property 6)
  function round1(x) {
    return Math.round(x * 10) / 10;
  }

  // Deep-copy a {key: {correct, total}} counter map so callers never share
  // nested references with the returned state.
  function cloneCounts(counts) {
    var out = {};
    if (counts) {
      var keys = Object.keys(counts);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        out[k] = { correct: counts[k].correct, total: counts[k].total };
      }
    }
    return out;
  }

  // Increment a single {correct, total} bucket in place. `counts` is always a
  // freshly cloned map owned by the caller, so this never mutates shared state.
  function bump(counts, key, isCorrect) {
    if (!counts[key]) {
      counts[key] = { correct: 0, total: 0 };
    }
    counts[key].total += 1;
    if (isCorrect) {
      counts[key].correct += 1;
    }
  }

  // Accumulate every bucket from `source` into `target` (cumulative roll-up at
  // commit time). `target` is a freshly cloned map owned by the caller.
  function rollUp(target, source) {
    if (!source) return;
    var keys = Object.keys(source);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (!target[k]) {
        target[k] = { correct: 0, total: 0 };
      }
      target[k].correct += source[k].correct;
      target[k].total += source[k].total;
    }
  }

  // Compute accuracy from a {correct, total} pair, rounded to 1 dp, or null when
  // there are no graded items. (Req 8.2, 8.8)
  function ratioAccuracy(correct, total) {
    if (!total) {
      return null;
    }
    return round1((correct / total) * 100);
  }

  // --- public API -----------------------------------------------------------

  var ScoreTracker = {
    // Fresh per-session stats with all counters zeroed. (Req 8.7)
    // perTopic is tracked alongside perDomain so the topic of each graded card
    // can flow through to the cumulative counters at commit (design note, Req 10.4).
    newSession: function () {
      return { correct: 0, incorrect: 0, streak: 0, perDomain: {}, perTopic: {} };
    },

    // Record a single Self_Grade for a card. Returns a NEW sessionStats; the
    // input is never mutated.
    //   - increments correct or incorrect by exactly one (Req 8.1)
    //   - streak +1 on "Correct", reset to 0 on "Incorrect" (Req 8.4, 8.5)
    //   - accumulates per-domain and per-topic {correct, total} for the session
    // `topic` is optional; when provided it feeds the per-topic counters so
    // commit can roll them into the cumulative lifetime stats (Req 10.4).
    record: function (sessionStats, domain, grade, topic) {
      var isCorrect = grade === "Correct";
      var next = {
        correct: sessionStats.correct + (isCorrect ? 1 : 0),
        incorrect: sessionStats.incorrect + (isCorrect ? 0 : 1),
        streak: isCorrect ? sessionStats.streak + 1 : 0,
        perDomain: cloneCounts(sessionStats.perDomain),
        perTopic: cloneCounts(sessionStats.perTopic),
      };
      if (domain) {
        bump(next.perDomain, domain, isCorrect);
      }
      if (topic) {
        bump(next.perTopic, topic, isCorrect);
      }
      return next;
    },

    // Session accuracy as a percent in [0,100] rounded to 1 dp, or null when no
    // cards were graded (N/A — no division performed). (Req 8.2, 8.8)
    sessionAccuracy: function (sessionStats) {
      return ratioAccuracy(sessionStats.correct, sessionStats.incorrect + sessionStats.correct);
    },

    // Per-domain accuracy map {domain: pct|null}; each value in [0,100] at 1 dp,
    // or null for a domain with no graded cards. (Req 8.3)
    perDomainAccuracy: function (sessionStats) {
      var out = {};
      var perDomain = sessionStats.perDomain || {};
      var domains = Object.keys(perDomain);
      for (var i = 0; i < domains.length; i++) {
        var d = domains[i];
        out[d] = ratioAccuracy(perDomain[d].correct, perDomain[d].total);
      }
      return out;
    },

    // Fold a finished session into the cumulative Progress_State. Returns a NEW
    // progressState; the input is never mutated.
    //   - stats.sessionsCompleted + 1 (Req 8.6)
    //   - stats.lastSessionAccuracy = sessionAccuracy(sessionStats)
    //   - cumulative perDomain & perTopic correct/total roll-up (Req 10)
    // Other progressState fields (schemaVersion, cards, ...) are preserved.
    commit: function (progressState, sessionStats) {
      var prevStats = (progressState && progressState.stats) || {};
      var nextPerDomain = cloneCounts(prevStats.perDomain);
      var nextPerTopic = cloneCounts(prevStats.perTopic);
      rollUp(nextPerDomain, sessionStats.perDomain);
      rollUp(nextPerTopic, sessionStats.perTopic);

      var nextStats = {
        sessionsCompleted: (prevStats.sessionsCompleted || 0) + 1,
        lastSessionAccuracy: ScoreTracker.sessionAccuracy(sessionStats),
        perDomain: nextPerDomain,
        perTopic: nextPerTopic,
      };

      return Object.assign({}, progressState, { stats: nextStats });
    },
  };

  root.FC.ScoreTracker = ScoreTracker;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = ScoreTracker;
  }
})(typeof window !== "undefined" ? window : globalThis);
