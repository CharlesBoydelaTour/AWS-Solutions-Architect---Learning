// exporter.test.js — unit tests for lib/exporter.js (FC.ProgressExporter).
//
// Zero external dependencies: uses Node's built-in `node:test` runner and
// `node:assert/strict`. Run from the flash_cards_app directory with:
//   node --test tests/exporter.test.js
//
// Validates Progress_Summary acceptance criteria 10.2, 10.3, 10.4, 10.5, 10.7,
// and 10.8 (see requirements.md). Only the pure, DOM-free `buildMarkdown` is
// exercised here; `download` is browser-only and intentionally not tested under
// Node. The module under test is dual-mode and loaded via its CommonJS
// `module.exports`; it lazily resolves lib/domains.js and lib/scheduler.js via
// `require`, so no FC globals need to be configured in this test setup.

const test = require("node:test");
const assert = require("node:assert/strict");

const Exporter = require("../lib/exporter.js");
// DOMAINS is the canonical four-domain list the exporter reports on, in order.
const { DOMAINS } = require("../lib/domains.js");

// A fixed `now` so the "Generated" header is deterministic across runs.
const NOW_ISO = "2026-07-01T12:00:00.000Z";

// ---------------------------------------------------------------------------
// Small fixture helpers
// ---------------------------------------------------------------------------

// Build a Progress_State with the documented shape. `cards` drives the box
// histogram; `stats` drives the sessions, per-domain and focus-area sections.
function stateOf(stats, cards) {
  return {
    schemaVersion: 1,
    cards: cards || {},
    stats: stats || {},
  };
}

// Build a minimal deck card. Only `id` (box histogram) and `topic` (focus-area
// fallback) are read by the exporter; `domain` is included for realism.
function card(id, topic, domain) {
  return {
    id: id,
    topic: topic || "Topic " + id,
    domain: domain || DOMAINS[0],
    front: "front " + id,
    back: "back " + id,
  };
}

// Return only the numbered focus-area list lines ("1. ...", "2. ...", ...).
function focusListLines(markdown) {
  return markdown.split("\n").filter((line) => /^\d+\.\s/.test(line));
}

// ===========================================================================
// Test 1 — Section contents (Req 10.2)
//
// The summary reports the cumulative completed-session count, the most-recent
// session accuracy, and per-domain accuracy, each accuracy as a percentage to
// one decimal place.
// ===========================================================================
test("section contents: session count, most-recent accuracy, per-domain accuracy (Req 10.2)", () => {
  const stats = {
    sessionsCompleted: 5,
    lastSessionAccuracy: 80.0,
    perDomain: {
      "Design Secure Architectures": { correct: 12, total: 20 }, // 60.0%
      "Design Resilient Architectures": { correct: 3, total: 7 }, // 42.857.. -> 42.9%
    },
    perTopic: {},
  };
  const md = Exporter.buildMarkdown([], stateOf(stats), NOW_ISO);

  // Sessions section.
  assert.match(md, /^## Sessions$/m);
  assert.match(md, /^- Completed sessions: 5$/m);
  assert.match(md, /^- Most recent session accuracy: 80\.0%$/m);

  // Per-domain accuracy, each percent to one decimal place.
  assert.match(md, /^## Per-Domain Accuracy$/m);
  assert.match(md, /^\| Design Secure Architectures \| 60\.0% \|$/m);
  assert.match(md, /^\| Design Resilient Architectures \| 42\.9% \|$/m);
});

// ===========================================================================
// Test 2 — Box zeros (Req 10.3)
//
// The 5-box histogram reports a count for each of the five boxes, including an
// explicit zero for boxes that contain no cards.
// ===========================================================================
test("box distribution reports all five boxes including explicit zeros (Req 10.3)", () => {
  const deck = [
    card("a", "Topic A"),
    card("b", "Topic B"),
    card("c", "Topic C"),
  ];
  // Two cards in box 1, one in box 3; boxes 2, 4, 5 are empty.
  const cards = {
    a: { box: 1, lastReviewed: null },
    b: { box: 1, lastReviewed: null },
    c: { box: 3, lastReviewed: null },
  };
  const md = Exporter.buildMarkdown(deck, stateOf({}, cards), NOW_ISO);

  assert.match(md, /^## Leitner Box Distribution$/m);
  assert.match(md, /^\| 1 \| 2 \|$/m);
  assert.match(md, /^\| 2 \| 0 \|$/m); // empty box -> explicit zero
  assert.match(md, /^\| 3 \| 1 \|$/m);
  assert.match(md, /^\| 4 \| 0 \|$/m); // empty box -> explicit zero
  assert.match(md, /^\| 5 \| 0 \|$/m); // empty box -> explicit zero
});

// ===========================================================================
// Test 3 — Domain N/A (Req 10.7)
//
// A domain with no graded cards across saved sessions (omitted from perDomain,
// or present with total 0) is reported as N/A.
// ===========================================================================
test("domain with no graded cards is reported as N/A (Req 10.7)", () => {
  const stats = {
    sessionsCompleted: 3,
    lastSessionAccuracy: 50.0,
    perDomain: {
      "Design Secure Architectures": { correct: 4, total: 8 }, // 50.0%
      "Design Resilient Architectures": { correct: 0, total: 0 }, // total 0 -> N/A
      // "Design High-Performing Architectures" omitted entirely -> N/A
      // "Design Cost-Optimized Architectures"  omitted entirely -> N/A
    },
    perTopic: {},
  };
  const md = Exporter.buildMarkdown([], stateOf(stats), NOW_ISO);

  assert.match(md, /^\| Design Secure Architectures \| 50\.0% \|$/m);
  assert.match(md, /^\| Design Resilient Architectures \| N\/A \|$/m); // present, total 0
  assert.match(md, /^\| Design High-Performing Architectures \| N\/A \|$/m); // omitted
  assert.match(md, /^\| Design Cost-Optimized Architectures \| N\/A \|$/m); // omitted
});

// ===========================================================================
// Test 4 — Focus-area ordering + up-to-five cap (Req 10.4)
//
// With recorded topic accuracy data, the summary lists up to five lowest-
// accuracy topics ordered by ascending accuracy, then ascending topic name.
// The tie at 30.0% between "Charlie" and "Echo" verifies the secondary sort by
// ascending topic name; "Foxtrot" and "Golf" verify the cap at five.
// ===========================================================================
test("focus areas list up to five lowest-accuracy topics, ascending accuracy then name (Req 10.4)", () => {
  const stats = {
    sessionsCompleted: 9,
    lastSessionAccuracy: 70.0,
    perDomain: {},
    perTopic: {
      Alpha: { correct: 1, total: 10 }, // 10.0%
      Bravo: { correct: 2, total: 10 }, // 20.0%
      Echo: { correct: 3, total: 10 }, // 30.0% (tie)
      Charlie: { correct: 3, total: 10 }, // 30.0% (tie, name < "Echo")
      Delta: { correct: 4, total: 10 }, // 40.0%
      Foxtrot: { correct: 5, total: 10 }, // 50.0% (beyond cap)
      Golf: { correct: 6, total: 10 }, // 60.0% (beyond cap)
    },
  };
  const md = Exporter.buildMarkdown([], stateOf(stats), NOW_ISO);

  assert.match(md, /^## Recommended Focus Areas$/m);

  const lines = focusListLines(md);
  // Exact ordering, with the secondary name sort breaking the 30.0% tie, and
  // capped at five entries (Foxtrot/Golf excluded).
  assert.deepEqual(lines, [
    "1. Alpha — 10.0%",
    "2. Bravo — 20.0%",
    "3. Charlie — 30.0%",
    "4. Echo — 30.0%",
    "5. Delta — 40.0%",
  ]);
  assert.equal(lines.length, 5); // up-to-five cap
  assert.doesNotMatch(md, /Foxtrot/);
  assert.doesNotMatch(md, /Golf/);
});

// ===========================================================================
// Test 5 — No-data-all-topics (Req 10.5)
//
// When no topic has recorded accuracy data, the summary lists ALL deck topics
// as focus areas (no cap, no accuracy figures), de-duplicated and name-sorted.
// ===========================================================================
test("with no topic accuracy data, all deck topics are listed as focus areas (Req 10.5)", () => {
  const deck = [
    card("c1", "Zeta"),
    card("c2", "Alpha"),
    card("c3", "Mike"),
    card("c4", "Alpha"), // duplicate topic -> listed once
  ];
  const stats = {
    sessionsCompleted: 0,
    lastSessionAccuracy: null,
    perDomain: {},
    perTopic: {}, // no recorded accuracy data
  };
  const md = Exporter.buildMarkdown(deck, stateOf(stats), NOW_ISO);

  const lines = focusListLines(md);
  assert.deepEqual(lines, ["1. Alpha", "2. Mike", "3. Zeta"]);
  // No accuracy is appended when there is no recorded data.
  assert.doesNotMatch(md, /^\d+\.\s.*%$/m);
});

// ===========================================================================
// Test 6 — No-completed-session summary (Req 10.8)
//
// With zero completed sessions, the summary reports no completed sessions, the
// most-recent accuracy as N/A, and every domain accuracy as N/A.
// ===========================================================================
test("no completed sessions: reports zero sessions and all domain accuracies as N/A (Req 10.8)", () => {
  const stats = {
    sessionsCompleted: 0,
    lastSessionAccuracy: null,
    perDomain: {}, // no graded cards anywhere
    perTopic: {},
  };
  const md = Exporter.buildMarkdown([], stateOf(stats), NOW_ISO);

  assert.match(md, /^- Completed sessions: 0$/m);
  assert.match(md, /^- Most recent session accuracy: N\/A$/m);

  // Every official domain row must be N/A.
  for (const domain of DOMAINS) {
    const rowPattern = new RegExp(
      "^\\| " + domain.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + " \\| N\\/A \\|$",
      "m"
    );
    assert.match(md, rowPattern);
  }
});
