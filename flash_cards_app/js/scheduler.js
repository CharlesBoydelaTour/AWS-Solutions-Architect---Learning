// scheduler.js — Leitner spaced repetition (pure functions, no DOM/storage).
//
// Each card's progress is { box, due, seen, right, wrong, last }:
//   box   1..5 — a correct answer promotes one box, a miss drops back to box 1
//   due   "YYYY-MM-DD" — the card is due on or after this day
//   last  "YYYY-MM-DD" — the day it was last graded
// A card with no progress entry is "new".
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;

  var INTERVAL_DAYS = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 16 };
  var MAX_BOX = 5;
  var MASTERED_BOX = 4;

  function grade(state, correct, today) {
    var prev = state || { box: 0, seen: 0, right: 0, wrong: 0 };
    var box = correct ? Math.min(MAX_BOX, (prev.box || 0) + 1) : 1;
    return {
      box: box,
      due: U.addDays(today, INTERVAL_DAYS[box]),
      seen: (prev.seen || 0) + 1,
      right: (prev.right || 0) + (correct ? 1 : 0),
      wrong: (prev.wrong || 0) + (correct ? 0 : 1),
      last: today,
    };
  }

  function status(state) {
    if (!state || !state.seen) return "new";
    return state.box >= MASTERED_BOX ? "mastered" : "learning";
  }

  function isDue(state, today) {
    return !!state && !!state.seen && state.due <= today;
  }

  // Aggregate counts for a set of cards.
  function stats(cards, progress, today) {
    var s = { total: cards.length, fresh: 0, learning: 0, mastered: 0, due: 0 };
    cards.forEach(function (card) {
      var st = progress[card.id];
      var k = status(st);
      if (k === "new") s.fresh++;
      else if (k === "mastered") s.mastered++;
      else s.learning++;
      if (isDue(st, today)) s.due++;
    });
    return s;
  }

  // Build an ordered study queue.
  //   mode "due"      — due reviews (most overdue / lowest box first), then new cards
  //   mode "all"      — every card, shuffled
  //   mode "weak"     — cards already seen that sit in box 1–2
  //   mode "priority" — cards flagged as high-yield / commonly missed
  function buildQueue(cards, progress, opts) {
    var o = opts || {};
    var today = o.today || U.dayKey();
    var rng = o.rng;
    var limit = o.limit > 0 ? o.limit : Infinity;
    var picked;

    if (o.mode === "all") {
      picked = U.shuffle(cards, rng);
    } else if (o.mode === "weak") {
      picked = U.shuffle(
        cards.filter(function (c) {
          var st = progress[c.id];
          return st && st.seen && st.box <= 2;
        }),
        rng
      );
    } else if (o.mode === "priority") {
      picked = U.shuffle(
        cards.filter(function (c) {
          return c.priority;
        }),
        rng
      );
    } else {
      var due = cards
        .filter(function (c) {
          return isDue(progress[c.id], today);
        })
        .sort(function (a, b) {
          var sa = progress[a.id];
          var sb = progress[b.id];
          if (sa.due !== sb.due) return sa.due < sb.due ? -1 : 1;
          return sa.box - sb.box;
        });
      var fresh = U.shuffle(
        cards.filter(function (c) {
          return status(progress[c.id]) === "new";
        }),
        rng
      );
      picked = due.concat(fresh);
    }
    return picked.slice(0, limit);
  }

  SH.scheduler = {
    INTERVAL_DAYS: INTERVAL_DAYS,
    MAX_BOX: MAX_BOX,
    MASTERED_BOX: MASTERED_BOX,
    grade: grade,
    status: status,
    isDue: isDue,
    stats: stats,
    buildQueue: buildQueue,
  };
})(window);
