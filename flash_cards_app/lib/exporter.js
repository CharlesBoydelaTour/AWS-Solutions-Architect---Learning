// exporter.js — Markdown Progress_Summary generation + browser download.
//
// DOM-free for the testable part: `buildMarkdown` is a pure function of
// (deck, progressState, now) and is unit/property-tested under Node's built-in
// `node:test`. `download` is browser-only (Blob + temporary <a download> click)
// and is guarded so that merely requiring this module under Node never throws.
// No build step, no dependencies, no network. (Design D4; Requirements 10.x, 1.3)
//
// Public API:
//   FC.ProgressExporter.buildMarkdown(deck, progressState, now) -> string
//   FC.ProgressExporter.download(markdownString, filename)      -> boolean
//
// Dependencies (resolved lazily, dual-mode):
//   FC.DOMAINS                       (lib/domains.js)  — the four exam domains
//   FC.LeitnerScheduler.boxHistogram (lib/scheduler.js) — 5-box distribution
// In the browser these are present on the FC namespace (loaded by earlier
// <script> tags, see index.html order); under Node we `require` them. Resolution
// is lazy on each call so script load order in the browser never matters.
//
// Progress_State.stats shape consumed here (see design Data Models):
//   {
//     sessionsCompleted: number,
//     lastSessionAccuracy: number | null,        // percent, 1 dp, already rounded
//     perDomain: { [domain]: { correct, total } },// cumulative, lifetime
//     perTopic:  { [topic]:  { correct, total } } // cumulative, lifetime
//   }
//
// Accuracy convention (Req 10.2, 10.7): percentage in [0,100] rounded to one
// decimal place, computed as correct/total*100; reported as "N/A" when a
// domain/topic has no graded cards (total == 0 or the counter is absent).

(function (root) {
  "use strict";

  root.FC = root.FC || {};

  var DEFAULT_FILENAME = "flashcard-progress-summary.md";

  // --- dependency resolution (lazy, dual-mode) ------------------------------

  // Resolve the four official domains from the FC namespace (browser) or via
  // `require` (Node). Returns [] if neither is available so the table still
  // renders (empty) rather than throwing. (Design D4)
  function resolveDomains() {
    if (root.FC && Array.isArray(root.FC.DOMAINS) && root.FC.DOMAINS.length) {
      return root.FC.DOMAINS;
    }
    if (typeof require !== "undefined") {
      try {
        var mod = require("./domains.js");
        if (mod && Array.isArray(mod.DOMAINS)) return mod.DOMAINS;
      } catch (e) {
        /* not running under Node, or domains.js not resolvable */
      }
    }
    return [];
  }

  // Resolve LeitnerScheduler the same way so we can reuse its canonical
  // boxHistogram (Req 10.3). Returns null when unavailable; callers fall back to
  // a local histogram computation.
  function resolveScheduler() {
    if (root.FC && root.FC.LeitnerScheduler) {
      return root.FC.LeitnerScheduler;
    }
    if (typeof require !== "undefined") {
      try {
        return require("./scheduler.js");
      } catch (e) {
        /* not running under Node, or scheduler.js not resolvable */
      }
    }
    return null;
  }

  // --- internal helpers -----------------------------------------------------

  // Round to one decimal place (round-half-up), matching ScoreTracker so the
  // exporter and the live session summary report identical figures. (Req 10.2)
  function round1(x) {
    return Math.round(x * 10) / 10;
  }

  // Format an already-rounded accuracy number as "NN.N%", or "N/A" when null.
  // (Req 10.2, 10.7, 10.8)
  function fmtPct(value) {
    if (value == null || typeof value !== "number" || isNaN(value)) {
      return "N/A";
    }
    return value.toFixed(1) + "%";
  }

  // Accuracy for a {correct, total} counter, rounded to 1 dp, or null when there
  // are no graded cards (total 0 or counter absent). (Req 10.7)
  function counterAccuracy(counter) {
    if (counter && typeof counter.total === "number" && counter.total > 0) {
      var correct = typeof counter.correct === "number" ? counter.correct : 0;
      return round1((correct / counter.total) * 100);
    }
    return null;
  }

  // Normalize a `now` value (Date | epoch millis | ISO string) to an ISO 8601
  // string for the generated-at header, keeping output deterministic given the
  // inputs. Falls back to the wall clock when nothing usable is supplied.
  function toIso(now) {
    if (now instanceof Date) return now.toISOString();
    if (typeof now === "number") return new Date(now).toISOString();
    if (typeof now === "string") {
      var parsed = Date.parse(now);
      if (!isNaN(parsed)) return new Date(parsed).toISOString();
    }
    return new Date().toISOString();
  }

  // Local fallback for the 5-box histogram, used only when LeitnerScheduler is
  // not resolvable. Mirrors LeitnerScheduler.boxOf's default-to-1 behavior so
  // every box is represented with explicit zeros. (Req 10.3)
  function fallbackHistogram(deck, progressState) {
    var hist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    var list = Array.isArray(deck) ? deck : [];
    var cards = (progressState && progressState.cards) || {};
    for (var i = 0; i < list.length; i++) {
      var card = list[i];
      var entry = card ? cards[card.id] : undefined;
      var box = entry && entry.box;
      if (!(typeof box === "number" && box >= 1 && box <= 5)) box = 1;
      hist[box] += 1;
    }
    return hist;
  }

  // Unique, name-sorted list of topics present in the deck. Used for the
  // focus-area list when no topic has recorded accuracy data. (Req 10.5)
  function deckTopics(deck) {
    var seen = {};
    var list = Array.isArray(deck) ? deck : [];
    for (var i = 0; i < list.length; i++) {
      var topic = list[i] && list[i].topic;
      if (typeof topic === "string" && topic.trim() !== "") {
        seen[topic] = true;
      }
    }
    return Object.keys(seen).sort();
  }

  // Topics that have recorded accuracy data, each as { topic, accuracy },
  // sorted by ASCENDING accuracy then ASCENDING topic name. (Req 10.4)
  function rankedTopics(perTopic) {
    var out = [];
    var keys = Object.keys(perTopic || {});
    for (var i = 0; i < keys.length; i++) {
      var topic = keys[i];
      var acc = counterAccuracy(perTopic[topic]);
      if (acc != null) {
        out.push({ topic: topic, accuracy: acc });
      }
    }
    out.sort(function (a, b) {
      if (a.accuracy !== b.accuracy) return a.accuracy - b.accuracy;
      if (a.topic < b.topic) return -1;
      if (a.topic > b.topic) return 1;
      return 0;
    });
    return out;
  }

  // --- section builders -----------------------------------------------------

  function buildSessionsSection(stats) {
    var sessions =
      typeof stats.sessionsCompleted === "number" ? stats.sessionsCompleted : 0;
    var lastAcc =
      typeof stats.lastSessionAccuracy === "number" ? stats.lastSessionAccuracy : null;
    return [
      "## Sessions",
      "",
      "- Completed sessions: " + sessions,
      "- Most recent session accuracy: " + fmtPct(lastAcc),
    ];
  }

  function buildPerDomainSection(stats) {
    var domains = resolveDomains();
    var perDomain = stats.perDomain || {};
    var lines = ["## Per-Domain Accuracy", "", "| Domain | Accuracy |", "| --- | --- |"];
    // Always emit a row for each of the four official domains, in canonical
    // order, reporting N/A where the domain has no graded cards. (Req 10.2, 10.7, 10.8)
    for (var i = 0; i < domains.length; i++) {
      var domain = domains[i];
      var acc = counterAccuracy(perDomain[domain]);
      lines.push("| " + domain + " | " + fmtPct(acc) + " |");
    }
    return lines;
  }

  function buildBoxSection(deck, progressState) {
    var scheduler = resolveScheduler();
    var hist =
      scheduler && typeof scheduler.boxHistogram === "function"
        ? scheduler.boxHistogram(deck, progressState)
        : fallbackHistogram(deck, progressState);
    var lines = ["## Leitner Box Distribution", "", "| Box | Cards |", "| --- | --- |"];
    // Always render boxes 1..5, with explicit zeros for empty boxes. (Req 10.3)
    for (var box = 1; box <= 5; box++) {
      var count = hist && typeof hist[box] === "number" ? hist[box] : 0;
      lines.push("| " + box + " | " + count + " |");
    }
    return lines;
  }

  function buildFocusSection(deck, stats) {
    var lines = ["## Recommended Focus Areas", ""];
    var ranked = rankedTopics(stats.perTopic);

    if (ranked.length > 0) {
      // Up to five lowest-accuracy topics, ascending accuracy then name. (Req 10.4)
      var top = ranked.slice(0, 5);
      for (var i = 0; i < top.length; i++) {
        lines.push(i + 1 + ". " + top[i].topic + " — " + fmtPct(top[i].accuracy));
      }
    } else {
      // No recorded accuracy data: list ALL deck topics (no cap). (Req 10.5)
      var topics = deckTopics(deck);
      if (topics.length === 0) {
        lines.push("_No topics available._");
      } else {
        for (var j = 0; j < topics.length; j++) {
          lines.push(j + 1 + ". " + topics[j]);
        }
      }
    }
    return lines;
  }

  // --- public API -----------------------------------------------------------

  var ProgressExporter = {
    /**
     * Build the Markdown Progress_Summary. Pure and deterministic given
     * (deck, progressState, now). (Req 10.1)
     *
     * Sections:
     *   - Sessions: cumulative session count + most-recent accuracy (N/A when
     *     null / no completed session). (Req 10.2, 10.8)
     *   - Per-Domain Accuracy: one row per official domain, N/A where ungraded.
     *     (Req 10.2, 10.7, 10.8)
     *   - Leitner Box Distribution: boxes 1..5 with explicit zeros. (Req 10.3)
     *   - Recommended Focus Areas: up to five lowest-accuracy topics (ascending
     *     accuracy, then ascending name), OR all deck topics when no accuracy
     *     data exists. (Req 10.4, 10.5)
     */
    buildMarkdown: function (deck, progressState, now) {
      var stats = (progressState && progressState.stats) || {};

      var lines = [];
      lines.push("# SAA-C03 Flashcard Progress Summary");
      lines.push("");
      lines.push("_Generated: " + toIso(now) + "_");
      lines.push("");
      lines = lines.concat(buildSessionsSection(stats));
      lines.push("");
      lines = lines.concat(buildPerDomainSection(stats));
      lines.push("");
      lines = lines.concat(buildBoxSection(deck, progressState));
      lines.push("");
      lines = lines.concat(buildFocusSection(deck, stats));
      lines.push("");

      return lines.join("\n");
    },

    /**
     * Trigger a client-side download of the given Markdown string as a file,
     * using an in-memory Blob and a temporary <a download> click. No network is
     * involved. (Req 10.6, 1.3)
     *
     * Browser-only: guarded so that calling it under Node (where document/Blob/
     * URL do not exist) is a safe no-op returning false rather than throwing.
     *
     * Returns true when the download was initiated, false when the environment
     * cannot perform a client-side download.
     */
    download: function (markdownString, filename) {
      if (
        typeof document === "undefined" ||
        typeof Blob === "undefined" ||
        typeof URL === "undefined" ||
        typeof URL.createObjectURL !== "function"
      ) {
        return false;
      }

      var name = filename || DEFAULT_FILENAME;
      var blob = new Blob([markdownString], { type: "text/markdown;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = name;
      // Append so the click is dispatched reliably across browsers, then clean up.
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      if (typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(url);
      }
      return true;
    },
  };

  root.FC.ProgressExporter = ProgressExporter;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = ProgressExporter;
  }
})(typeof window !== "undefined" ? window : globalThis);
