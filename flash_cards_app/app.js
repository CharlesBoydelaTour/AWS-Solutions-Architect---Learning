// app.js — startup sequence + wiring for the SAA-C03 Flashcard Game.
//
// This is the application's composition root. It owns the single source of
// truth (the loaded Deck, the in-memory Progress_State, and the active
// Study_Session) and wires the pure logic modules to the View:
//
//     Filter → Session → Scheduler / ScoreTracker → View
//
// It is the ONLY place (besides view.js) that is browser-primary. Like every
// other module it uses the dual-mode pattern (browser `FC` namespace +
// `module.exports`), but ALL DOM / localStorage access is guarded inside
// functions that only run in a browser, so simply `require`-ing this file under
// Node never touches `document` / `window.FlashcardDeck` and never throws.
// (Design D1, D4; "Startup sequence" + "Study session flow" diagrams)
//
// ---------------------------------------------------------------------------
// Startup sequence (design "Startup sequence"; Req 2.6, 3.3, 9.2, 9.5, 11)
// ---------------------------------------------------------------------------
//   1. FC.View.init(handlers) — cache DOM nodes, bind input once.
//   2. DeckLoader.load(window.FlashcardDeck).
//        - !ok (unreadable deck Req 3.3, or one/more domains missing Req 2.6):
//          render the issues inline and render a Home that BLOCKS starting a
//          session (start button disabled + onStartSession re-shows the error);
//          stop here — no cards are created until the deck is complete.
//        - ok: continue.
//   3. ProgressStore.restore(deck) → reconcile(state, deck). On a restore error,
//      surface a non-blocking "saved progress could not be restored" notice
//      (Req 9.5). The reconciled state becomes the single source of truth.
//   4. Compute due totals + per-domain due counts (LeitnerScheduler) and render
//      Home with the most recent session accuracy (Req 11.1, 11.2, 11.3).
//
// Handlers wired into the View (design "View / app.js"):
//   onFilterChange → recompute per-domain counts, re-render Home (Req 6.9)
//   onStartSession → SessionController.start; "no-match" stays on Home (Req 6.8)
//   onReveal       → session.reveal() (Req 5.2)
//   onGrade        → session.grade(); advance or end + save + summary
//                    (Req 5.4, 5.5, 9.1, 9.7, 1.5)
//   onBackHome     → recompute due counts + render Home (Req 5.4, 5.5)
//   onExport       → ProgressExporter.buildMarkdown + download (Req 10.6)
//   onReset        → confirm, ProgressStore.reset, re-render Home (Req 9.6)
//
// Offline/security: no network calls anywhere; persistence is localStorage only
// (via ProgressStore). (Req 1.2, 1.3)

(function (root) {
  "use strict";

  root.FC = root.FC || {};

  // ---- single source of truth (module-private) ----------------------------
  var deps = null; // resolved logic modules + View (see resolveDeps)
  var View = null; // FC.View (browser render surface)
  var DOMAINS = []; // the four official domains (for Home / blocked model)

  var deck = []; // the loaded, validated Deck (Card[])
  var progressState = null; // the live Progress_State (boxes + stats)
  var session = null; // the active Study_Session, or null when on Home/Summary

  // When the deck is unreadable or incomplete we block session start and keep
  // the blocking issues around so they survive a Home re-render / reset. (Req 2.6, 3.3)
  var sessionBlocked = false;
  var blockingIssues = [];

  // The last known filter selection, used to keep per-domain counts and the
  // rendered filter controls in sync across Home re-renders. (Req 6.9)
  var lastFilterSelection = { domains: [], topics: [], priorityOnly: false };

  // ---- environment guards --------------------------------------------------

  function hasDocument() {
    return typeof document !== "undefined" && document != null;
  }

  // Resolve a dependency from the FC namespace (browser) or via require (Node).
  // In the browser every lib has loaded onto FC before app.js runs (see the
  // <script> order in index.html); the require fallback keeps app.js usable in
  // a Node context too. Resolution never throws.
  function pick(fc, name, path) {
    if (fc && fc[name]) return fc[name];
    if (typeof require !== "undefined") {
      try {
        return require(path);
      } catch (e) {
        /* not running under Node, or module not resolvable */
      }
    }
    return null;
  }

  function resolveDeps() {
    var fc = root.FC || {};
    var domains = fc.DOMAINS;
    if (!Array.isArray(domains) && typeof require !== "undefined") {
      try {
        var mod = require("./lib/domains.js");
        if (mod && Array.isArray(mod.DOMAINS)) domains = mod.DOMAINS;
      } catch (e) {
        /* ignore */
      }
    }
    return {
      View: pick(fc, "View", "./lib/view.js"),
      DeckLoader: pick(fc, "DeckLoader", "./lib/deck-loader.js"),
      ProgressStore: pick(fc, "ProgressStore", "./lib/progress-store.js"),
      LeitnerScheduler: pick(fc, "LeitnerScheduler", "./lib/scheduler.js"),
      FilterController: pick(fc, "FilterController", "./lib/filter-controller.js"),
      SessionController: pick(fc, "SessionController", "./lib/session-controller.js"),
      ProgressExporter: pick(fc, "ProgressExporter", "./lib/exporter.js"),
      DOMAINS: Array.isArray(domains) ? domains : [],
    };
  }

  // ---- small helpers -------------------------------------------------------

  // Unique, name-sorted topics present in the deck, used to populate the
  // optional topic filter control on Home.
  function uniqueTopics(deckArr) {
    var seen = {};
    var list = Array.isArray(deckArr) ? deckArr : [];
    for (var i = 0; i < list.length; i++) {
      var t = list[i] && list[i].topic;
      if (typeof t === "string" && t.trim() !== "") seen[t] = true;
    }
    return Object.keys(seen).sort();
  }

  // Enable/disable the Start button in the DOM (guarded). This complements the
  // onStartSession guard so a blocked deck visibly cannot start a session.
  function setStartDisabled(disabled) {
    if (!hasDocument()) return;
    var btn = document.getElementById("start-session-btn");
    if (btn) btn.disabled = disabled === true;
  }

  // The accuracy of the most recent completed session, or null. (Req 11.3)
  function lastAccuracyOf(state) {
    var stats = (state && state.stats) || {};
    return typeof stats.lastSessionAccuracy === "number"
      ? stats.lastSessionAccuracy
      : null;
  }

  // Render the Home screen from the current deck + progressState: total due,
  // per-domain due counts, last session accuracy, and the live filter controls
  // with per-domain counts. (Req 11.1, 11.2, 11.3, 6.9)
  function renderHomeScreen() {
    if (!View) return;
    var now = Date.now();
    var Scheduler = deps.LeitnerScheduler;
    var Filter = deps.FilterController;

    var dueByDomain = Scheduler.dueCountsByDomain(deck, progressState, now); // Req 11.2
    var dueTotal = Scheduler.dueCards(deck, progressState, now).length; // Req 11.1
    var domainCounts = Filter.domainCounts(deck, lastFilterSelection); // Req 6.9
    var stats = (progressState && progressState.stats) || {};

    View.renderHome({
      dueTotal: dueTotal,
      dueByDomain: dueByDomain,
      lastAccuracy: lastAccuracyOf(progressState), // Req 11.3
      sessionsCompleted: stats.sessionsCompleted || 0,
      domains: DOMAINS,
      domainCounts: domainCounts,
      topics: uniqueTopics(deck),
      selection: lastFilterSelection,
    });
  }

  // Home model used while session start is blocked: everything zeroed so the
  // user sees a coherent (empty) Home above the blocking error. No cards are
  // presented as due, honoring "no cards until the deck is complete". (Req 2.6)
  function blockedHomeModel() {
    var zeros = {};
    for (var i = 0; i < DOMAINS.length; i++) zeros[DOMAINS[i]] = 0;
    return {
      dueTotal: 0,
      dueByDomain: zeros,
      lastAccuracy: null,
      sessionsCompleted: 0,
      domains: DOMAINS,
      domainCounts: zeros,
      topics: [],
      selection: { domains: [], topics: [], priorityOnly: false },
    };
  }

  // Re-render Home in whichever mode we're in (normal or blocked), preserving
  // the blocking error display when blocked.
  function refreshHome() {
    if (sessionBlocked) {
      View.renderMessages(blockingIssues);
      View.renderHome(blockedHomeModel());
    } else {
      renderHomeScreen();
    }
  }

  // Render the currently-presented card (front, plus back when revealed) with
  // its 1-based position in the session. (Req 5.1, 5.2)
  function renderCurrentCard() {
    if (!session) return;
    var cur = session.current();
    if (!cur) return;
    var total = session.size();
    var position = total - session.remaining() + 1; // index (0-based) + 1
    View.renderCard({
      card: cur.card,
      revealed: cur.revealed,
      position: position,
      total: total,
    });
  }

  // ---- handlers (wired into the View) --------------------------------------

  // A Home filter control changed. Update our cached selection and re-render so
  // the per-domain counts reflect the active topic/priority filters. (Req 6.9)
  function onFilterChange(selection) {
    if (sessionBlocked) return; // no usable deck to filter
    lastFilterSelection = selection || lastFilterSelection;
    renderHomeScreen();
  }

  // Start a Study_Session from the active filter selection. The queue is
  // due ∩ filter, computed once by SessionController.start. An empty queue does
  // not start a session and keeps the user on Home with their selection. (Req 6.8)
  function onStartSession() {
    if (sessionBlocked) {
      // Deck unreadable / incomplete — re-surface why we can't start. (Req 2.6, 3.3)
      View.renderMessages(blockingIssues);
      return;
    }

    var selection = View.getFilterSelection();
    lastFilterSelection = selection; // retain for adjustment (Req 6.8)

    var result = deps.SessionController.start(deck, progressState, selection, Date.now());

    if (result && result.error) {
      if (result.error === "no-match") {
        // Req 6.8 — inline notice, stay on Home, selection retained.
        View.renderMessages([
          {
            level: "notice",
            message:
              "No cards match the current filter selection. Adjust your filters and try again.",
          },
        ]);
      } else {
        View.renderMessages([
          {
            level: "error",
            message: "The session could not be started (" + result.error + ").",
          },
        ]);
      }
      return;
    }

    // Live session is now the single source of truth for presentation.
    session = result;
    View.clearMessages();
    View.showStudy();
    renderCurrentCard();
  }

  // Reveal the current card's back. (Req 5.2)
  function onReveal() {
    if (!session) return;
    session.reveal();
    renderCurrentCard();
  }

  // Record a Self_Grade for the presented card.
  //   - rejected (not revealed / repeat / ended) → ignore (Req 5.3, 5.7)
  //   - advanced → present the next card (Req 5.4)
  //   - ended → adopt the committed Progress_State, persist it, surface any
  //     save failure, and show the summary (Req 5.5, 5.6, 9.1, 9.7, 1.5)
  function onGrade(grade) {
    if (!session) return;

    var outcome = session.grade(grade);
    if (!outcome || outcome.rejected) return; // Req 5.3, 5.7 — ignore

    if (outcome.advanced) {
      renderCurrentCard(); // Req 5.4 — next card, front-up
      return;
    }

    if (outcome.ended) {
      var result = outcome.ended;

      // Adopt the committed state so due counts/stats update on return Home
      // (Req 5.4, 5.5). The committed state lives on the SessionResult.
      progressState = result.progressState;

      // Persist on session end (Req 9.1). On failure keep the in-memory state
      // for this session and notify; do not block the summary. (Req 1.5, 9.7)
      var saved = deps.ProgressStore.save(progressState);
      if (saved && saved.ok === false) {
        var msg =
          saved.reason === "quota"
            ? "Browser storage is full, so this session's progress could not be saved. Your results below are kept until you close the page."
            : "Progress could not be saved because browser storage is unavailable. Your results below are kept until you close the page.";
        View.renderMessages([{ level: "notice", message: msg }]);
      } else {
        View.clearMessages();
      }

      session = null;
      View.renderSummary(result); // Req 5.6
    }
  }

  // Return to Home from the summary; recompute due counts so the freshly
  // committed boxes are reflected. (Req 5.4, 5.5, 11)
  function onBackHome() {
    session = null;
    View.clearMessages();
    refreshHome();
  }

  // Export the cumulative progress as a downloadable Markdown summary. Works
  // even with no completed sessions (Req 10.8) and in degraded/blocked mode.
  function onExport() {
    var markdown = deps.ProgressExporter.buildMarkdown(deck, progressState, Date.now());
    var ok = deps.ProgressExporter.download(markdown, "flashcard-progress-summary.md"); // Req 10.6
    if (ok === false) {
      View.renderMessages([
        {
          level: "notice",
          message: "A progress summary download could not be started in this environment.",
        },
      ]);
    }
  }

  // Reset all progress after explicit user confirmation (window.confirm is an
  // acceptable destructive-action gate per Req 9.6). Clears storage and returns
  // every card to Box 1 with zeroed stats, then re-renders Home.
  function onReset() {
    var confirmed = true;
    if (typeof root.confirm === "function") {
      confirmed = root.confirm(
        "Reset all progress? This clears your saved boxes, review history, and statistics. This cannot be undone.",
      );
    }
    if (!confirmed) return;

    session = null;
    progressState = deps.ProgressStore.reset(deck); // Req 9.6

    if (sessionBlocked) {
      // Keep the blocking error visible; note the reset alongside it.
      View.renderMessages(
        blockingIssues.concat([
          { level: "notice", message: "Progress has been reset." },
        ]),
      );
      View.renderHome(blockedHomeModel());
    } else {
      View.renderMessages([
        {
          level: "notice",
          message: "Progress has been reset. All cards are back in Box 1.",
        },
      ]);
      renderHomeScreen();
    }
  }

  var handlers = {
    onFilterChange: onFilterChange,
    onStartSession: onStartSession,
    onReveal: onReveal,
    onGrade: onGrade,
    onBackHome: onBackHome,
    onExport: onExport,
    onReset: onReset,
  };

  // ---- startup sequence ----------------------------------------------------

  function init() {
    // Node-safe: no DOM means nothing to render/wire. (Verified by the load
    // smoke test: requiring app.js under Node returns here without throwing.)
    if (!hasDocument()) return false;

    deps = resolveDeps();
    View = deps.View;
    DOMAINS = deps.DOMAINS || [];

    // Without the View there is no render surface; bail defensively.
    if (!View || typeof View.init !== "function") return false;

    // 1. Wire the View once (caches DOM nodes, binds keyboard/pointer input).
    View.init(handlers);

    // 2. Load + validate the deck from window.FlashcardDeck (set by deck.js).
    var loaded = deps.DeckLoader.load(root.FlashcardDeck);
    deck = loaded.deck || [];

    if (!loaded.ok) {
      // Unreadable deck (Req 3.3) or one/more of the four domains missing
      // (Req 2.6): show the errors inline and block session start. No cards are
      // made available for study until the deck is complete.
      sessionBlocked = true;
      blockingIssues =
        loaded.issues && loaded.issues.length
          ? loaded.issues
          : [
              {
                level: "error",
                message: "The deck could not be loaded.",
              },
            ];
      progressState = null;
      setStartDisabled(true);
      View.renderMessages(blockingIssues);
      View.renderHome(blockedHomeModel());
      return true;
    }

    sessionBlocked = false;
    blockingIssues = [];
    setStartDisabled(false);

    // 3. Restore saved progress and reconcile it against the current deck so
    //    new cards get a default Box-1 entry and removed cards are dropped
    //    (Req 4.1, 4.4, 4.5, 9.2). A restore error is non-blocking. (Req 9.5)
    var restored = deps.ProgressStore.restore(deck);
    progressState = deps.ProgressStore.reconcile(restored.state, deck);

    var startupMessages = [];
    if (restored.error) {
      startupMessages.push({
        level: "notice",
        message: "Saved progress could not be restored, so you're starting fresh. " + restored.error,
      });
    }
    // Surface any non-blocking deck validation warnings (excluded/duplicate
    // cards) so the hand-editing user can fix them. (Req 3.4, 3.5, 3.7)
    if (loaded.issues && loaded.issues.length) {
      for (var i = 0; i < loaded.issues.length; i++) {
        if (loaded.issues[i] && loaded.issues[i].level === "warning") {
          startupMessages.push(loaded.issues[i]);
        }
      }
    }

    if (startupMessages.length) View.renderMessages(startupMessages);
    else View.clearMessages();

    // 4. Compute due counts and render Home (last accuracy included). (Req 11)
    renderHomeScreen();
    return true;
  }

  // ---- auto-start on DOM ready (browser only) ------------------------------
  // Guard: if the document has already finished parsing, run immediately;
  // otherwise wait for DOMContentLoaded. Under Node (no document) this is a
  // no-op so requiring the file never throws.
  function autoStart() {
    if (!hasDocument()) return;
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () {
        init();
      });
    } else {
      init();
    }
  }

  var App = {
    init: init,
    // Exposed for diagnostics/testing; not part of the runtime contract.
    _handlers: handlers,
  };

  root.FC.App = App;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = App;
  }

  autoStart();
})(typeof window !== "undefined" ? window : globalThis);
