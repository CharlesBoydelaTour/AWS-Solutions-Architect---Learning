// flashcards.js — a flip-card study session with Leitner grading.
//
// Only a card's FIRST grade in a session is saved to progress. Missed cards are
// sent to the back of the queue so you see them again before the session ends.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;
  var UI = SH.ui;
  var esc = U.escapeHtml;

  function render(container, ctx) {
    var certId = ctx.params[0];
    var meta = SH.library.getCert(certId);
    if (!meta) {
      container.innerHTML = UI.errorState("That certification doesn't exist.", "#/");
      return;
    }
    UI.setTitle("Flashcards · " + meta.code);
    container.innerHTML = UI.loading();

    var cleanup = { alive: true, keys: null };
    SH.library
      .load(certId)
      .then(function (content) {
        if (cleanup.alive) start(container, ctx, content, cleanup);
      })
      .catch(function (err) {
        if (cleanup.alive) container.innerHTML = UI.errorState(err.message, "#/");
      });

    return function () {
      cleanup.alive = false;
      if (cleanup.keys) cleanup.keys();
    };
  }

  function start(container, ctx, content, cleanup) {
    var cert = content.cert;
    var domain = ctx.query.d || "";
    var mode = ctx.query.mode || "due";
    var limit = parseInt(ctx.query.n, 10) || 0;
    var backHref = UI.href(["cert", cert.id], { d: domain });
    var record = SH.store.cert(cert.id);

    var pool = domain ? content.cards.filter(function (c) { return c.domain === domain; }) : content.cards;
    var queue = SH.scheduler.buildQueue(pool, record.cards, { mode: mode, limit: limit });
    var total = queue.length;

    if (!total) {
      container.innerHTML =
        '<div class="state"><h2>Nothing to review right now</h2>' +
        "<p>You're all caught up for this selection. Try “All” cards or another focus area.</p>" +
        '<a class="btn primary" href="' + backHref + '">Back to ' + esc(cert.code) + "</a></div>";
      return;
    }

    var first = {}; // cardId -> boolean (first grade)
    var promoted = 0;
    var revealed = false;
    var done = 0; // unique cards graded

    container.innerHTML =
      '<div class="session ' + UI.vendorClass(cert.vendor) + '">' +
      '<div class="session-bar">' +
      '<a class="btn ghost" href="' + backHref + '" aria-label="End session">✕ <span>End</span></a>' +
      '<div class="session-progress"><div class="meter thin"><span id="fc-meter"></span></div>' +
      '<span id="fc-count" class="muted small" aria-live="polite"></span></div>' +
      '<span class="eyebrow">' + esc(cert.code) + "</span></div>" +
      '<h1 class="visually-hidden">Flashcards: ' + esc(cert.name) + "</h1>" +
      '<div class="flip" id="fc-card" aria-live="polite">' +
      '<div class="flip-inner">' +
      '<div class="face front"><div class="face-meta"><span id="fc-domain" class="tag"></span><span id="fc-topic" class="muted small"></span></div>' +
      '<p id="fc-front" class="face-text"></p><div id="fc-diagram"></div><p class="face-hint muted small">Tap the card or press Space to reveal</p></div>' +
      '<div class="face back"><div class="face-meta"><span class="tag answer">Answer</span></div>' +
      '<p id="fc-back" class="face-text"></p></div>' +
      "</div></div>" +
      '<div class="session-actions" id="fc-actions"></div>' +
      '<p class="kbd-hint muted small">Space reveal · <kbd>1</kbd> missed it · <kbd>2</kbd> got it · <kbd>Esc</kbd> end</p>' +
      "</div>";

    var el = {
      card: container.querySelector("#fc-card"),
      front: container.querySelector("#fc-front"),
      back: container.querySelector("#fc-back"),
      diagram: container.querySelector("#fc-diagram"),
      domain: container.querySelector("#fc-domain"),
      topic: container.querySelector("#fc-topic"),
      actions: container.querySelector("#fc-actions"),
      meter: container.querySelector("#fc-meter"),
      count: container.querySelector("#fc-count"),
    };

    function current() {
      return queue[0];
    }

    function show() {
      var card = current();
      revealed = false;
      el.card.classList.remove("flipped");
      el.front.textContent = card.front;
      el.diagram.innerHTML = card.diagram && SH.diagram ? SH.diagram.block(card.diagram) : "";
      el.back.textContent = card.back;
      el.back.classList.toggle("mono", !!card.code);
      el.domain.textContent = SH.library.domainName(cert, card.domain);
      el.topic.textContent = (card.topic || "") + (card.priority ? " · high-yield" : "");
      var again = Object.prototype.hasOwnProperty.call(first, card.id);
      el.count.textContent = (again ? "Again · " : "") + Math.min(done + 1, total) + " of " + total;
      el.meter.style.width = (done / total) * 100 + "%";
      el.actions.innerHTML = '<button class="btn primary wide" type="button" data-act="reveal">Show answer</button>';
      el.actions.querySelector("button").focus({ preventScroll: true });
    }

    function reveal() {
      if (revealed) return;
      revealed = true;
      el.card.classList.add("flipped");
      el.actions.innerHTML =
        '<button class="btn grade bad" type="button" data-act="miss"><kbd>1</kbd> Missed it</button>' +
        '<button class="btn grade good" type="button" data-act="hit"><kbd>2</kbd> Got it</button>';
      el.actions.querySelector("[data-act='hit']").focus({ preventScroll: true });
    }

    function grade(correct) {
      if (!revealed) return;
      var card = queue.shift();
      if (!Object.prototype.hasOwnProperty.call(first, card.id)) {
        first[card.id] = correct;
        done++;
        var before = (record.cards[card.id] && record.cards[card.id].box) || 0;
        var after = SH.store.gradeCard(cert.id, card.id, correct).box;
        if (after > before) promoted++;
      }
      if (!correct) queue.push(card);
      if (queue.length) show();
      else finish();
    }

    function finish() {
      if (cleanup.keys) cleanup.keys();
      cleanup.keys = null;
      var ids = Object.keys(first);
      var right = ids.filter(function (id) { return first[id]; }).length;
      SH.store.addSession(cert.id, { type: "cards", total: ids.length, correct: right, domain: domain });

      var byDomain = {};
      var missedCards = [];
      pool.forEach(function (c) {
        if (!Object.prototype.hasOwnProperty.call(first, c.id)) return;
        var d = (byDomain[c.domain] = byDomain[c.domain] || { n: 0, r: 0 });
        d.n++;
        if (first[c.id]) d.r++;
        else missedCards.push(c);
      });

      container.innerHTML =
        '<div class="summary ' + UI.vendorClass(cert.vendor) + '">' +
        '<header class="summary-head">' + UI.ring(U.pct(right, ids.length), "first try") +
        "<div><h1>Session complete</h1>" +
        '<p class="lede">' + right + " of " + ids.length + " cards right on the first try · " +
        U.plural(promoted, "card") + " moved up a box.</p></div></header>" +
        domainRows(cert, byDomain) +
        (missedCards.length
          ? '<section class="panel flat"><h2>Cards to revisit</h2><div class="review-list">' +
            missedCards
              .map(function (c) {
                return '<details class="review"><summary>' + esc(c.front) + "</summary><p>" + esc(c.back) + "</p></details>";
              })
              .join("") +
            "</div></section>"
          : "") +
        '<div class="summary-actions">' +
        '<a class="btn primary" href="' + UI.href(["cert", cert.id, "cards"], ctx.query) + '" data-restart>Study again</a>' +
        '<a class="btn" href="' + backHref + '">Back to ' + esc(cert.code) + "</a></div></div>";

      if (SH.celebrate) {
        var all = SH.scheduler.stats(content.cards, SH.store.cert(cert.id).cards, U.dayKey());
        if (all.total && all.mastered === all.total && SH.celebrate.once("mastered:" + cert.id)) {
          SH.celebrate({ size: "big", icon: "🧠", title: "Deck mastered!", message: "All " + all.total + " " + cert.code + " flashcards are mastered." });
        } else if (ids.length >= 10 && right === ids.length) {
          SH.celebrate({ size: "small", icon: "✨", title: "Perfect session!", message: ids.length + " of " + ids.length + " on the first try." });
        }
      }

      // Same hash → hashchange won't fire, so restart explicitly.
      container.querySelector("[data-restart]").addEventListener("click", function (e) {
        e.preventDefault();
        SH.app.rerender();
      });
      UI.focusHeading(container);
    }

    container.addEventListener("click", function (e) {
      var act = e.target.closest("[data-act]");
      if (act) {
        var a = act.getAttribute("data-act");
        if (a === "reveal") reveal();
        else if (a === "hit") grade(true);
        else if (a === "miss") grade(false);
        return;
      }
      if (e.target.closest("#fc-card") && !revealed) reveal();
    });

    cleanup.keys = UI.onKeys(function (e) {
      var k = e.key.toLowerCase();
      if ((k === " " || k === "enter") && !revealed) {
        e.preventDefault();
        reveal();
      } else if (revealed && (k === "1" || k === "j")) {
        e.preventDefault();
        grade(false);
      } else if (revealed && (k === "2" || k === "k")) {
        e.preventDefault();
        grade(true);
      } else if (k === "escape") {
        ctx.navigate(backHref);
      }
    });

    show();
  }

  function domainRows(cert, byDomain) {
    var keys = cert.domains.filter(function (d) { return byDomain[d.id]; });
    if (keys.length < 2) return "";
    return (
      '<section class="panel flat"><h2>By ' + esc(cert.domainLabel || "domain") + '</h2><ul class="bars">' +
      keys
        .map(function (d) {
          var x = byDomain[d.id];
          var p = U.pct(x.r, x.n);
          return '<li><span class="bars-label">' + esc(d.name) + "</span>" + UI.meter(p) + '<span class="bars-val">' + x.r + "/" + x.n + "</span></li>";
        })
        .join("") +
      "</ul></section>"
    );
  }

  SH.views = SH.views || {};
  SH.views.flashcards = { render: render, domainRows: domainRows };
})(window);
