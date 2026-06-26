// scheduler.js — Leitner spaced-repetition scheduling for the SAA-C03 Flashcard Game.
//
// DOM-free, dual-mode module: attaches `FC.LeitnerScheduler` to the browser `FC`
// namespace and also exposes the same object through `module.exports` so the pure
// logic can be unit-tested under Node's built-in `node:test`. No build step, no
// dependencies, no network. (Design D4, D6; Requirements 7, 10.3, 11)
//
// Depends on FC.BOX_INTERVAL_DAYS from lib/domains.js. In the browser, domains.js
// loads first and sets window.FC.BOX_INTERVAL_DAYS; under Node we `require` it.
//
// Time convention (Design D6):
//   - `now` is the current moment and may be passed as a Date, epoch milliseconds,
//     or an ISO 8601 string. It is normalized to epoch millis internally.
//   - A card's `lastReviewed` is stored as an ISO 8601 string (or null when the card
//     has never been reviewed) and compared via Date.parse.
//   - Intervals are derived from BOX_INTERVAL_DAYS (days) converted to milliseconds.

(function (root) {
  root.FC = root.FC || {};

  // Resolve the box→interval table from the FC namespace (browser) or via require (Node).
  var BOX_INTERVAL_DAYS =
    (root.FC && root.FC.BOX_INTERVAL_DAYS) ||
    (typeof require !== "undefined" ? require("./domains.js").BOX_INTERVAL_DAYS : null);

  var MS_PER_DAY = 86400000; // 24 * 60 * 60 * 1000

  // Normalize a `now` value (Date | epoch millis | ISO string) to epoch milliseconds.
  // Falls back to the wall clock when nothing usable is supplied.
  function toMillis(now) {
    if (now instanceof Date) return now.getTime();
    if (typeof now === "number") return now;
    if (typeof now === "string") {
      var parsed = Date.parse(now);
      return isNaN(parsed) ? Date.now() : parsed;
    }
    return Date.now();
  }

  // Safely read a card's saved progress entry ({ box, lastReviewed }) if present.
  function entryOf(progressState, cardId) {
    return progressState && progressState.cards ? progressState.cards[cardId] : undefined;
  }

  // The current Box (1..5) for a card. Defaults to Box 1 when there is no saved,
  // in-range box assignment. (Req 7.1, 7.2)
  function boxOf(progressState, cardId) {
    var entry = entryOf(progressState, cardId);
    var box = entry && entry.box;
    if (typeof box === "number" && box >= 1 && box <= 5) return box;
    return 1;
  }

  // Review interval for a Box, in milliseconds. (Req 7.6)
  // Out-of-range boxes fall back to the Box 1 interval defensively.
  function intervalMs(box) {
    var days = BOX_INTERVAL_DAYS[box];
    if (typeof days !== "number") days = BOX_INTERVAL_DAYS[1];
    return days * MS_PER_DAY;
  }

  // Whether a card is due for review at `now`. A never-reviewed card (no
  // lastReviewed) is always due (Req 7.8). Otherwise it is due when the elapsed
  // time since its last review is >= the interval of its current Box. (Req 7.7)
  function isDue(progressState, cardId, now) {
    var entry = entryOf(progressState, cardId);
    if (!entry || entry.lastReviewed == null) return true;
    var last = Date.parse(entry.lastReviewed);
    if (isNaN(last)) return true; // unparseable timestamp -> treat as due
    var elapsed = toMillis(now) - last;
    return elapsed >= intervalMs(boxOf(progressState, cardId));
  }

  // Apply a Self_Grade to a card and return a NEW, immutable Progress_State.
  // The input state is never mutated: a new top-level object, a new cards map, and
  // a new entry object are created. (Required for Property 5 — Box bounds.)
  //   "Correct":   promote one Box, capped at 5 (Req 7.3, 7.4)
  //   "Incorrect": reset to Box 1 (Req 7.5)
  // Sets lastReviewed to `now` as an ISO 8601 string (Req 7.9).
  function applyGrade(progressState, cardId, grade, now) {
    var currentBox = boxOf(progressState, cardId);
    var newBox = currentBox;
    if (grade === "Correct") {
      newBox = currentBox < 5 ? currentBox + 1 : 5;
    } else if (grade === "Incorrect") {
      newBox = 1;
    }
    // Clamp to the valid 1..5 range as a final safety net.
    if (newBox < 1) newBox = 1;
    if (newBox > 5) newBox = 5;

    var existing = entryOf(progressState, cardId) || {};
    var iso = new Date(toMillis(now)).toISOString();

    // Shallow-copy the existing cards map, then replace the target entry.
    var sourceCards = (progressState && progressState.cards) || {};
    var newCards = {};
    for (var k in sourceCards) {
      if (Object.prototype.hasOwnProperty.call(sourceCards, k)) {
        newCards[k] = sourceCards[k];
      }
    }
    newCards[cardId] = Object.assign({}, existing, { box: newBox, lastReviewed: iso });

    return Object.assign({}, progressState, { cards: newCards });
  }

  // All cards in the deck that are due for review at `now`. (Req 11.1)
  function dueCards(deck, progressState, now) {
    var cards = Array.isArray(deck) ? deck : [];
    return cards.filter(function (card) {
      return isDue(progressState, card.id, now);
    });
  }

  // Count of due cards per Domain, as { domain: count }. Every domain present in
  // the deck is represented (reporting zero when it has no due cards). (Req 11.2)
  function dueCountsByDomain(deck, progressState, now) {
    var cards = Array.isArray(deck) ? deck : [];
    var counts = {};
    cards.forEach(function (card) {
      if (!Object.prototype.hasOwnProperty.call(counts, card.domain)) {
        counts[card.domain] = 0;
      }
      if (isDue(progressState, card.id, now)) {
        counts[card.domain] += 1;
      }
    });
    return counts;
  }

  // Count of cards in each of the five Boxes, with explicit zeros for empty
  // boxes: { 1:n, 2:n, 3:n, 4:n, 5:n }. (Req 10.3)
  function boxHistogram(deck, progressState) {
    var cards = Array.isArray(deck) ? deck : [];
    var hist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    cards.forEach(function (card) {
      hist[boxOf(progressState, card.id)] += 1;
    });
    return hist;
  }

  var LeitnerScheduler = {
    boxOf: boxOf,
    intervalMs: intervalMs,
    isDue: isDue,
    applyGrade: applyGrade,
    dueCards: dueCards,
    dueCountsByDomain: dueCountsByDomain,
    boxHistogram: boxHistogram,
  };

  root.FC.LeitnerScheduler = LeitnerScheduler;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = LeitnerScheduler;
  }
})(typeof window !== "undefined" ? window : globalThis);
