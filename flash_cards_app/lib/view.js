// view.js — presentation layer for the SAA-C03 Flashcard Game.
//
// This is the ONLY browser-facing module: it is allowed to touch the DOM
// (unlike the pure `lib/*.js` logic modules). It renders the three screens —
// Home, Study, Summary — into the nodes already defined in `index.html`, and
// binds keyboard / pointer / touch input for the reveal + self-grade flip
// interaction. (Design "View / app.js"; Requirements 5, 11, 12)
//
// Dual-mode export (Design D4): it attaches `FC.View` to the browser namespace
// and also assigns `module.exports`, but it runs primarily in the browser.
// ALL DOM access is guarded inside functions — simply `require`-ing this file
// under Node never touches `document`, so it loads without throwing.
//
// ---------------------------------------------------------------------------
// Public API (consumed by app.js — task 12.3)
// ---------------------------------------------------------------------------
//   FC.View.init(handlers)   -> bool
//     Cache DOM nodes and wire event listeners once. Returns true in a browser,
//     false under Node (no `document`). `handlers` is an object of optional
//     callbacks (see below). `FC.View.bind` is an alias.
//
//   Handlers (all optional; called only if a function):
//     onStartSession()          user pressed "Start study session"
//     onReveal()                user revealed the current card (key/tap/button)
//     onGrade("Correct"|"Incorrect")  user graded the current card
//     onExport()                user pressed "Export progress summary"
//     onReset()                 user pressed "Reset progress"
//     onBackHome()              user pressed "Back to home" (summary screen)
//     onFilterChange(selection) a Home filter control changed; `selection` is
//                               the value of getFilterSelection() (Req 6.9)
//
//   FC.View.renderHome(model)
//     model = {
//       dueTotal:          number,              // total cards due (Req 11.1)
//       dueByDomain:       { [domain]: count }, // per-domain due (Req 11.2)
//       lastAccuracy:      number|null,         // last session accuracy % (Req 11.3)
//       sessionsCompleted: number,              // optional
//       domains:           string[],            // optional; defaults to FC.DOMAINS
//       domainCounts:      { [domain]: count }, // optional filter counts (Req 6.9)
//       topics:            string[],            // optional topic filter options
//       selection:         { domains, topics, priorityOnly }, // optional initial
//     }
//     Renders Home and shows the Home screen.
//
//   FC.View.showStudy()              switch to the Study screen
//   FC.View.renderCard(model)
//     model = {
//       card:     { front, back, domain?, topic? },  // or pass front/back directly
//       revealed: bool,        // is the back shown? (Req 5.1, 5.2)
//       position: number,      // optional 1-based card index in the session
//       total:    number,      // optional session size
//     }
//     Renders the current card front/back, toggles the grade buttons, and
//     mirrors the reveal state used to guard grade input (Req 5.3, 12.5).
//
//   FC.View.renderSummary(sessionResult)
//     sessionResult = { correct, incorrect, total, accuracy, perDomain }
//     (the SessionController.SessionResult shape). Renders + shows Summary.
//
//   FC.View.renderMessages(issues)   render the inline message region; `issues`
//     is an array of { level: "error"|"warning"|"notice", message } or strings.
//     Pass an empty array / nothing to clear. (Req 3.3, 9.5, 9.7 — no alert())
//   FC.View.clearMessages()
//   FC.View.getFilterSelection()     -> { domains:[], topics:[], priorityOnly }
//   FC.View.showHome() / showSummary()
//
// ---------------------------------------------------------------------------
// Input mapping (the heart of this task) — Requirements 5.x, 12.x
// ---------------------------------------------------------------------------
//   * Keyboard: Space / Enter reveal; once revealed, 1 or J = Incorrect and
//     2 or K = Correct (Req 12.1–12.3).
//   * Pointer / touch: tap the card to reveal; tap the grade buttons to grade
//     (Req 12.4).
//   * Grades are IGNORED while the back is hidden — for keyboard, pointer, AND
//     touch — both by disabling the buttons and by guarding in the handler
//     (Req 5.3, 12.5).
//   * Card content is rendered as selectable TEXT nodes via textContent, never
//     as images (Req 12.7).
//   * Controls are native <button>s with accessible names from index.html;
//     visible focus comes from the CSS :focus-visible rule (Req 12.6, 12.8).
//   * Tab order is the natural DOM order and no handler traps focus or calls
//     preventDefault on Tab (Req 12.9).

(function (root) {
  root.FC = root.FC || {};

  // ---- module-private state (NO DOM access at this top level) -------------
  // `els` stays null until init() runs in a browser, so requiring the file
  // under Node never reaches `document`.
  var els = null; // cached DOM nodes
  var handlers = {}; // registered callbacks
  var cardRevealed = false; // mirrors the current card's reveal state (input guard)
  var listenersBound = false; // attach DOM/keyboard listeners exactly once

  // The IDs the View renders into / binds to, exactly as defined in index.html.
  var ELEMENT_IDS = {
    messageRegion: "message-region",
    homeScreen: "home-screen",
    homeDueSummary: "home-due-summary",
    homeFilters: "home-filters",
    startSessionBtn: "start-session-btn",
    exportBtn: "export-progress-btn",
    resetBtn: "reset-progress-btn",
    studyScreen: "study-screen",
    studyProgress: "study-progress",
    cardRegion: "card-region",
    cardFront: "card-front",
    cardBack: "card-back",
    revealBtn: "reveal-btn",
    gradeIncorrectBtn: "grade-incorrect-btn",
    gradeCorrectBtn: "grade-correct-btn",
    summaryScreen: "summary-screen",
    summaryContent: "summary-content",
    backHomeBtn: "back-home-btn",
  };

  // ---- tiny DOM helpers (all called only after init, in a browser) --------

  function hasDocument() {
    return typeof document !== "undefined" && document != null;
  }

  // Resolve the four official domains for filter rendering. In the browser
  // lib/domains.js has populated FC.DOMAINS before this script runs.
  function officialDomains() {
    if (root.FC && Array.isArray(root.FC.DOMAINS)) return root.FC.DOMAINS;
    return [];
  }

  function setText(el, text) {
    if (el) el.textContent = text == null ? "" : String(text);
  }

  function setDisabled(el, disabled) {
    if (el) el.disabled = disabled === true;
  }

  function setHidden(el, hidden) {
    if (!el) return;
    if (hidden) el.setAttribute("hidden", "");
    else el.removeAttribute("hidden");
  }

  // Remove all children from a node (so re-renders never accumulate stale DOM).
  function clearChildren(el) {
    if (!el) return;
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  // Build an element with a class and selectable text content (Req 12.7).
  function makeEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = String(text);
    return el;
  }

  // Format an accuracy percentage (number|null) for display.
  function formatAccuracy(pct) {
    return pct == null ? "N/A" : pct.toFixed(1) + "%";
  }

  // ---- handler notification (single funnel so every input path is guarded) -

  function notifyReveal() {
    if (typeof handlers.onReveal === "function") handlers.onReveal();
  }

  // Grades are rejected while the back is hidden across EVERY input path
  // (keyboard, pointer, touch) — Req 5.3, 12.5. The buttons are also disabled,
  // but this guard makes the rule unconditional.
  function notifyGrade(grade) {
    if (!cardRevealed) return;
    if (typeof handlers.onGrade === "function") handlers.onGrade(grade);
  }

  // ---- keyboard handling (Req 12.1–12.3, 12.5, 12.9) ----------------------

  function isStudyActive() {
    return !!(els && els.studyScreen && !els.studyScreen.hasAttribute("hidden"));
  }

  function onKeyDown(event) {
    // Only act on the Study screen; Home/Summary keep default key behavior.
    if (!isStudyActive()) return;

    var target = event.target || {};
    var tag = target.tagName || "";

    // Never hijack typing in form fields (Req: keyboard shortcuts must not fire
    // while editing inputs). Home filters live on another screen, but guard
    // defensively regardless.
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    // Leave browser/OS shortcuts (Ctrl/Cmd/Alt combos) untouched.
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    var key = event.key;
    var isActivate = key === " " || key === "Spacebar" || key === "Enter";

    if (isActivate) {
      // If a <button> has focus, let its NATIVE activation fire (Space/Enter
      // activate buttons). Calling preventDefault here would suppress that, so
      // we bail and never preventDefault on a focused control. (Req 12.9)
      if (tag === "BUTTON") return;
      // Otherwise Space/Enter reveals the card. preventDefault stops the page
      // from scrolling on Space. Only meaningful before the reveal.
      if (!cardRevealed) {
        event.preventDefault();
        notifyReveal();
      }
      return;
    }

    // Grade shortcuts only once the back is shown (Req 12.5). These keys have no
    // native control behavior, so handling them anywhere on the screen is safe.
    if (!cardRevealed) return;
    if (key === "1" || key === "j" || key === "J") {
      event.preventDefault();
      notifyGrade("Incorrect"); // Req 12.3
    } else if (key === "2" || key === "k" || key === "K") {
      event.preventDefault();
      notifyGrade("Correct"); // Req 12.2
    }
  }

  // ---- event wiring (attached once) ---------------------------------------

  function on(el, type, fn) {
    if (el && typeof el.addEventListener === "function") {
      el.addEventListener(type, fn);
    }
  }

  function bindListeners() {
    if (listenersBound) return;

    on(els.startSessionBtn, "click", function () {
      if (typeof handlers.onStartSession === "function") handlers.onStartSession();
    });
    on(els.exportBtn, "click", function () {
      if (typeof handlers.onExport === "function") handlers.onExport();
    });
    on(els.resetBtn, "click", function () {
      if (typeof handlers.onReset === "function") handlers.onReset();
    });
    on(els.backHomeBtn, "click", function () {
      if (typeof handlers.onBackHome === "function") handlers.onBackHome();
    });

    // Reveal via the button (pointer/touch/keyboard activation of the button).
    on(els.revealBtn, "click", function () {
      if (!cardRevealed) notifyReveal();
    });
    // Tap-to-reveal anywhere on the card region (pointer/touch) — Req 12.4.
    // No-op once revealed so selecting the answer text doesn't re-trigger.
    on(els.cardRegion, "click", function () {
      if (!cardRevealed) notifyReveal();
    });

    // Grade via the buttons (pointer/touch/keyboard) — guarded by notifyGrade.
    on(els.gradeIncorrectBtn, "click", function () {
      notifyGrade("Incorrect");
    });
    on(els.gradeCorrectBtn, "click", function () {
      notifyGrade("Correct");
    });

    // Single document-level key listener; it self-gates to the Study screen.
    on(document, "keydown", onKeyDown);

    listenersBound = true;
  }

  // ---- screen switching ---------------------------------------------------

  function showScreen(name) {
    if (!els) return;
    setHidden(els.homeScreen, name !== "home");
    setHidden(els.studyScreen, name !== "study");
    setHidden(els.summaryScreen, name !== "summary");
  }

  // ---- Home rendering (Req 11.1, 11.2, 11.3) ------------------------------

  function renderDueSummary(model) {
    var box = els.homeDueSummary;
    clearChildren(box);

    var dueTotal = typeof model.dueTotal === "number" ? model.dueTotal : 0;

    // Total due (Req 11.1).
    box.appendChild(
      makeEl(
        "p",
        null,
        dueTotal === 1 ? "1 card due for review" : dueTotal + " cards due for review",
      ),
    );

    // Per-domain due counts (Req 11.2).
    var dueByDomain = model.dueByDomain || {};
    var domains = Array.isArray(model.domains) ? model.domains : officialDomains();
    var domainKeys = domains.length ? domains : Object.keys(dueByDomain);
    if (domainKeys.length) {
      var heading = makeEl("p", "muted", "Due by domain:");
      box.appendChild(heading);
      var list = makeEl("ul");
      for (var i = 0; i < domainKeys.length; i++) {
        var d = domainKeys[i];
        var count = typeof dueByDomain[d] === "number" ? dueByDomain[d] : 0;
        list.appendChild(makeEl("li", null, d + ": " + count));
      }
      box.appendChild(list);
    }

    // Last session accuracy (Req 11.3). Only meaningful once a session ended.
    var hasSessions =
      typeof model.sessionsCompleted === "number"
        ? model.sessionsCompleted > 0
        : model.lastAccuracy != null;
    if (hasSessions && model.lastAccuracy != null) {
      box.appendChild(
        makeEl("p", null, "Last session accuracy: " + formatAccuracy(model.lastAccuracy)),
      );
    } else {
      box.appendChild(makeEl("p", "muted", "No completed sessions yet."));
    }
  }

  // Filter controls: per-domain checkboxes (with live counts), an optional topic
  // multi-select, and a priority-only checkbox. Changing any control reports the
  // new selection so app.js can refresh per-domain counts within 1s (Req 6.9).
  function renderFilters(model) {
    var box = els.homeFilters;
    clearChildren(box);

    var domains = Array.isArray(model.domains) ? model.domains : officialDomains();
    var domainCounts = model.domainCounts || {};
    var selection = model.selection || {};
    var selectedDomains = toLookup(selection.domains);
    var selectedTopics = toLookup(selection.topics);

    var fieldset = makeEl("fieldset", "filter-group");
    fieldset.appendChild(makeEl("legend", null, "Filter cards (optional)"));

    // Domain checkboxes with counts.
    for (var i = 0; i < domains.length; i++) {
      var d = domains[i];
      var count = typeof domainCounts[d] === "number" ? domainCounts[d] : null;
      var labelText = count == null ? d : d + " (" + count + ")";
      fieldset.appendChild(
        makeCheckbox("filter-domain", d, labelText, selectedDomains[d] === true),
      );
    }

    // Priority-only checkbox (Req 6.5).
    fieldset.appendChild(
      makeCheckbox(
        "filter-priority",
        "priority",
        "Priority review only",
        selection.priorityOnly === true,
      ),
    );

    box.appendChild(fieldset);

    // Optional topic multi-select (rendered only when topics are supplied).
    if (Array.isArray(model.topics) && model.topics.length) {
      var wrap = makeEl("div", "filter-topics");
      var selId = "filter-topic-select";
      var lbl = makeEl("label", null, "Topics:");
      lbl.setAttribute("for", selId);
      var sel = document.createElement("select");
      sel.id = selId;
      sel.multiple = true;
      sel.setAttribute("data-filter-topic", "true");
      for (var t = 0; t < model.topics.length; t++) {
        var opt = document.createElement("option");
        opt.value = model.topics[t];
        opt.textContent = model.topics[t];
        if (selectedTopics[model.topics[t]] === true) opt.selected = true;
        sel.appendChild(opt);
      }
      on(sel, "change", emitFilterChange);
      wrap.appendChild(lbl);
      wrap.appendChild(sel);
      box.appendChild(wrap);
    }
  }

  function makeCheckbox(role, value, labelText, checked) {
    var id = role + "-" + slug(value);
    var wrap = makeEl("label", "filter-option");
    wrap.setAttribute("for", id);
    var input = document.createElement("input");
    input.type = "checkbox";
    input.id = id;
    input.value = value;
    input.checked = checked === true;
    input.setAttribute("data-filter-role", role);
    on(input, "change", emitFilterChange);
    wrap.appendChild(input);
    wrap.appendChild(document.createTextNode(" " + labelText));
    return wrap;
  }

  // Turn a value into a DOM-id-safe token.
  function slug(value) {
    return String(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
  }

  // Build a { value: true } lookup from a Set/Array selection (or nothing).
  function toLookup(selection) {
    var out = {};
    if (selection instanceof Set) {
      selection.forEach(function (v) {
        out[v] = true;
      });
    } else if (Array.isArray(selection)) {
      for (var i = 0; i < selection.length; i++) out[selection[i]] = true;
    }
    return out;
  }

  function emitFilterChange() {
    if (typeof handlers.onFilterChange === "function") {
      handlers.onFilterChange(getFilterSelection());
    }
  }

  // Read the current filter selection straight from the rendered controls so
  // app.js always sees the live values (Req 6.1–6.7 selection input).
  function getFilterSelection() {
    var selection = { domains: [], topics: [], priorityOnly: false };
    if (!els || !els.homeFilters) return selection;

    var inputs = els.homeFilters.querySelectorAll("input[data-filter-role]");
    for (var i = 0; i < inputs.length; i++) {
      var input = inputs[i];
      if (!input.checked) continue;
      var role = input.getAttribute("data-filter-role");
      if (role === "filter-domain") selection.domains.push(input.value);
      else if (role === "filter-priority") selection.priorityOnly = true;
    }

    var topicSelect = els.homeFilters.querySelector("select[data-filter-topic]");
    if (topicSelect) {
      var opts = topicSelect.options;
      for (var j = 0; j < opts.length; j++) {
        if (opts[j].selected) selection.topics.push(opts[j].value);
      }
    }
    return selection;
  }

  // ---- Study rendering (Req 5.1, 5.2, 12.x) -------------------------------

  function renderCard(model) {
    if (!els) return;
    model = model || {};
    var card = model.card || model;
    var revealed = model.revealed === true;
    cardRevealed = revealed;

    // Card content as selectable text nodes, never images (Req 12.7).
    setText(els.cardFront, card.front || "");
    setText(els.cardBack, card.back || "");

    // Keep the back hidden until revealed (Req 5.1, 5.2). The card region is
    // aria-live="polite" in index.html, so showing the back is announced.
    setHidden(els.cardBack, !revealed);

    // Toggle controls: reveal disabled once shown; grade buttons enabled ONLY
    // when the back is visible (Req 5.3, 12.5). The handler also guards.
    setDisabled(els.revealBtn, revealed);
    setDisabled(els.gradeIncorrectBtn, !revealed);
    setDisabled(els.gradeCorrectBtn, !revealed);

    // Progress text, e.g. "Card 3 of 12" (announced via aria-live).
    if (typeof model.position === "number" && typeof model.total === "number") {
      setText(els.studyProgress, "Card " + model.position + " of " + model.total);
    } else if (typeof model.total === "number") {
      setText(
        els.studyProgress,
        model.total === 1 ? "1 card in this session" : model.total + " cards in this session",
      );
    } else {
      setText(els.studyProgress, "");
    }

    // Gentle focus management for fast keyboard drilling, with no focus trap
    // (Req 12.9): a fresh card focuses Reveal so Space/Enter works; once
    // revealed, focus moves to a grade button (Reveal is now disabled and can't
    // hold focus). Guarded so it never throws and never focuses a disabled node.
    if (revealed) {
      focusSafely(els.gradeIncorrectBtn);
    } else {
      focusSafely(els.revealBtn);
    }
  }

  function focusSafely(el) {
    try {
      if (el && !el.disabled && typeof el.focus === "function") el.focus();
    } catch (e) {
      /* focusing is best-effort; never let it break rendering */
    }
  }

  // ---- Summary rendering (Req 5.6) ----------------------------------------

  function renderSummary(sessionResult) {
    if (!els) return;
    var result = sessionResult || {};
    var box = els.summaryContent;
    clearChildren(box);

    var correct = typeof result.correct === "number" ? result.correct : 0;
    var incorrect = typeof result.incorrect === "number" ? result.incorrect : 0;
    var total =
      typeof result.total === "number" ? result.total : correct + incorrect;

    box.appendChild(makeEl("p", null, "Correct: " + correct));
    box.appendChild(makeEl("p", null, "Incorrect: " + incorrect));
    box.appendChild(makeEl("p", null, "Cards graded: " + total));
    box.appendChild(
      makeEl("p", null, "Session accuracy: " + formatAccuracy(result.accuracy)),
    );

    // Per-domain accuracy breakdown when present.
    var perDomain = result.perDomain || {};
    var domains = Object.keys(perDomain);
    if (domains.length) {
      box.appendChild(makeEl("p", "muted", "Accuracy by domain:"));
      var list = makeEl("ul");
      for (var i = 0; i < domains.length; i++) {
        var d = domains[i];
        list.appendChild(makeEl("li", null, d + ": " + formatAccuracy(perDomain[d])));
      }
      box.appendChild(list);
    }

    showScreen("summary");
    // Land focus on the only action so keyboard users can continue (no trap).
    focusSafely(els.backHomeBtn);
  }

  // ---- message region (Req 3.3, 9.5, 9.7 — inline, no alert) --------------

  function renderMessages(issues) {
    if (!els || !els.messageRegion) return;
    clearChildren(els.messageRegion);
    if (!issues || !issues.length) return;

    for (var i = 0; i < issues.length; i++) {
      var item = issues[i];
      var level, message;
      if (typeof item === "string") {
        level = "notice";
        message = item;
      } else {
        level = item.level || "notice";
        message = item.message || "";
      }
      // Map levels to the two styles defined in index.html: errors are loud,
      // everything else (warning/notice/info) uses the softer notice style.
      var cls = level === "error" ? "message error" : "message notice";
      els.messageRegion.appendChild(makeEl("div", cls, message));
    }
  }

  function clearMessages() {
    if (els && els.messageRegion) clearChildren(els.messageRegion);
  }

  // ---- init / public surface ----------------------------------------------

  function cacheElements() {
    els = {};
    var keys = Object.keys(ELEMENT_IDS);
    for (var i = 0; i < keys.length; i++) {
      els[keys[i]] = document.getElementById(ELEMENT_IDS[keys[i]]);
    }
  }

  function init(newHandlers) {
    // Node-safe: with no DOM there is nothing to wire. Requiring this file under
    // Node therefore never touches `document`. (Verified by the load smoke test.)
    if (!hasDocument()) return false;

    handlers = newHandlers || {};
    cacheElements();
    bindListeners();
    return true;
  }

  var View = {
    init: init,
    bind: init, // alias — app.js may call either name
    setHandlers: function (newHandlers) {
      handlers = newHandlers || {};
    },
    renderHome: function (model) {
      if (!els) return;
      model = model || {};
      renderDueSummary(model);
      renderFilters(model);
      showScreen("home");
    },
    showHome: function () {
      showScreen("home");
    },
    showStudy: function () {
      showScreen("study");
    },
    showSummary: function () {
      showScreen("summary");
    },
    renderCard: renderCard,
    renderSummary: renderSummary,
    renderMessages: renderMessages,
    clearMessages: clearMessages,
    getFilterSelection: getFilterSelection,
  };

  root.FC.View = View;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = View;
  }
})(typeof window !== "undefined" ? window : globalThis);
