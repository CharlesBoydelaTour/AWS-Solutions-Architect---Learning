// quiz.js — practice questions: multiple choice (single or "choose N") and
// typed answers (commands, keywords, code).
//
// Instant mode: each answer is marked immediately with an explanation.
// Exam-style:   answers are locked in silently and reviewed at the end.
// Option order is shuffled every time so you learn the answer, not its letter.
// Typed answers are matched leniently (whitespace, quotes, case); when the
// checker disagrees with you, "I was right" lets you self-grade.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;
  var UI = SH.ui;
  var esc = U.escapeHtml;
  var LETTERS = "ABCDEFGHI";
  var WORDS = ["", "ONE", "TWO", "THREE", "FOUR"];

  function render(container, ctx) {
    var certId = ctx.params[0];
    var meta = SH.library.getCert(certId);
    if (!meta) {
      container.innerHTML = UI.errorState("That certification doesn't exist.", "#/");
      return;
    }
    UI.setTitle("Quiz · " + meta.code);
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

  function isTyped(q) {
    return q.type === "input";
  }

  // Pick questions for this quiz and shuffle their options.
  //   opts: { domain, source: all|missed|unseen, format: all|choice|input, limit, rng }
  function buildQuiz(questions, record, opts) {
    var pool = questions.filter(function (q) {
      if (opts.domain && q.domain !== opts.domain) return false;
      if (opts.format === "choice" && isTyped(q)) return false;
      if (opts.format === "input" && !isTyped(q)) return false;
      var r = record.questions[q.id];
      if (opts.source === "missed") return r && !r.lastCorrect;
      if (opts.source === "unseen") return !r;
      return true;
    });
    var picked = U.shuffle(pool, opts.rng);
    if (opts.limit > 0) picked = picked.slice(0, opts.limit);
    return picked.map(function (q) {
      if (isTyped(q)) return { q: q, typed: "", locked: false, right: false, amended: false };
      var order = U.shuffle(
        q.options.map(function (_, i) { return i; }),
        opts.rng
      );
      return {
        q: q,
        order: order, // displayed position -> original option index
        correct: q.answer.map(function (a) { return order.indexOf(a); }).sort(),
        chosen: [],
        locked: false,
        right: false,
      };
    });
  }

  function sameSet(a, b) {
    if (a.length !== b.length) return false;
    var x = a.slice().sort();
    var y = b.slice().sort();
    return x.every(function (v, i) { return v === y[i]; });
  }

  function codeBlock(code) {
    return code ? '<pre class="code-block"><code>' + esc(code) + "</code></pre>" : "";
  }

  function start(container, ctx, content, cleanup) {
    var cert = content.cert;
    var domain = ctx.query.d || "";
    var exam = ctx.query.exam === "1";
    var backHref = UI.href(["cert", cert.id], { d: domain });
    var record = SH.store.cert(cert.id);
    var items = buildQuiz(content.questions, record, {
      domain: domain,
      source: ctx.query.src || "all",
      format: ctx.query.fmt || "all",
      limit: parseInt(ctx.query.n, 10) || 0,
    });

    if (!items.length) {
      container.innerHTML =
        '<div class="state"><h2>No questions match</h2><p>Try “All” questions, another format or a different focus area.</p>' +
        '<a class="btn primary" href="' + backHref + '">Back to ' + esc(cert.code) + "</a></div>";
      return;
    }

    var index = 0;
    var focusPos = -1; // keep keyboard focus on the option just toggled

    container.innerHTML =
      '<div class="session ' + UI.vendorClass(cert.vendor) + '">' +
      '<div class="session-bar">' +
      '<a class="btn ghost" href="' + backHref + '" aria-label="End quiz">✕ <span>End</span></a>' +
      '<div class="session-progress"><div class="meter thin"><span id="qz-meter"></span></div>' +
      '<span id="qz-count" class="muted small" aria-live="polite"></span></div>' +
      '<span class="eyebrow">' + esc(cert.code) + (exam ? " · exam-style" : "") + "</span></div>" +
      '<h1 class="visually-hidden">Practice quiz: ' + esc(cert.name) + "</h1>" +
      '<article class="question" id="qz-body" aria-live="polite"></article>' +
      '<div class="session-actions" id="qz-actions"></div>' +
      '<p class="kbd-hint muted small" id="qz-hint"></p>' +
      "</div>";

    var body = container.querySelector("#qz-body");
    var actions = container.querySelector("#qz-actions");
    var meterEl = container.querySelector("#qz-meter");
    var countEl = container.querySelector("#qz-count");
    var hintEl = container.querySelector("#qz-hint");

    function item() {
      return items[index];
    }

    function need() {
      return item().correct.length;
    }

    function header(q) {
      return (
        '<div class="face-meta"><span class="tag">' + esc(SH.library.domainName(cert, q.domain)) + "</span>" +
        (isTyped(q) ? '<span class="tag typed">Type the answer</span>' : "") +
        (q.topic ? '<span class="muted small">' + esc(q.topic) + "</span>" : "") + "</div>" +
        '<p class="q-prompt">' + esc(q.prompt) + "</p>"
      );
    }

    function draw() {
      var it = item();
      countEl.textContent = "Question " + (index + 1) + " of " + items.length;
      meterEl.style.width = (index / items.length) * 100 + "%";
      if (isTyped(it.q)) drawTyped(it);
      else drawChoice(it);
    }

    // ---- Multiple choice ------------------------------------------------------
    function drawChoice(it) {
      var q = it.q;
      var n = need();
      var reveal = it.locked && !exam;
      hintEl.innerHTML = "<kbd>A</kbd>–<kbd>D</kbd> or <kbd>1</kbd>–<kbd>4</kbd> choose · <kbd>Enter</kbd> submit / next · <kbd>Esc</kbd> end";
      body.innerHTML =
        header(q) + codeBlock(q.code) +
        (n > 1 ? '<p class="q-hint">Choose ' + (WORDS[n] || n) + ".</p>" : "") +
        '<div class="options" role="group" aria-label="Answer options">' +
        it.order
          .map(function (orig, pos) {
            var cls = "option";
            var picked = it.chosen.indexOf(pos) !== -1;
            if (picked) cls += " picked";
            if (reveal) {
              if (it.correct.indexOf(pos) !== -1) cls += " correct";
              else if (picked) cls += " wrong";
              else cls += " dim";
            }
            return (
              '<button type="button" class="' + cls + '" data-opt="' + pos + '" aria-pressed="' + picked + '"' +
              (it.locked ? " disabled" : "") + ">" +
              '<span class="opt-key">' + LETTERS[pos] + "</span>" +
              '<span class="opt-text">' + esc(q.options[orig]) + "</span>" +
              (reveal && it.correct.indexOf(pos) !== -1 ? '<span class="opt-mark" aria-label="correct answer">✓</span>' : "") +
              (reveal && picked && it.correct.indexOf(pos) === -1 ? '<span class="opt-mark" aria-label="your answer, incorrect">✕</span>' : "") +
              "</button>"
            );
          })
          .join("") +
        "</div>" +
        (reveal ? explainBox(it) : "");

      var last = index === items.length - 1;
      if (!it.locked) {
        var needsSubmit = n > 1 || exam;
        actions.innerHTML = needsSubmit
          ? '<button class="btn primary wide" type="button" data-act="submit"' + (it.chosen.length === n ? "" : " disabled") + ">" +
            (exam ? (last ? "Finish" : "Next") : "Submit") + "</button>"
          : "";
        if (focusPos !== -1) {
          var keep = body.querySelector('[data-opt="' + focusPos + '"]');
          if (keep) keep.focus({ preventScroll: true });
        }
      } else {
        nextButton(last);
      }
    }

    // ---- Typed answer ---------------------------------------------------------
    function drawTyped(it) {
      var q = it.q;
      var reveal = it.locked && !exam;
      var field = q.multiline
        ? '<textarea id="qz-input" class="answer-input mono" rows="6" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Your answer"' +
          (it.locked ? " readonly" : "") + ' placeholder="' + esc(q.placeholder || "Type your code here…") + '">' + esc(it.typed) + "</textarea>"
        : '<input id="qz-input" class="answer-input mono" type="text" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Your answer"' +
          (it.locked ? " readonly" : "") + ' placeholder="' + esc(q.placeholder || "Type your answer…") + '" value="' + esc(it.typed) + '">';
      hintEl.innerHTML = q.multiline
        ? "<kbd>Ctrl</kbd>+<kbd>Enter</kbd> submit / next · whitespace and quote style don't matter"
        : "<kbd>Enter</kbd> submit / next · whitespace and quote style don't matter" + (q.caseSensitive ? " (case does)" : "") +
          (q.anyOrder ? " · flags in any order" : "");

      body.innerHTML =
        header(q) + codeBlock(q.code) +
        '<div class="answer-wrap' + (reveal ? (it.right ? " ok" : " no") : "") + '">' + field + "</div>" +
        (reveal ? explainBox(it) : "");

      var input = body.querySelector("#qz-input");
      var last = index === items.length - 1;
      if (!it.locked) {
        actions.innerHTML =
          '<button class="btn primary wide" type="button" data-act="submit"' + (it.typed.trim() ? "" : " disabled") + ">" +
          (exam ? (last ? "Finish" : "Next") : "Check answer") + "</button>";
        input.addEventListener("input", function () {
          it.typed = input.value;
          actions.querySelector("[data-act='submit']").disabled = !input.value.trim();
        });
        input.addEventListener("keydown", function (e) {
          var submitKey = q.multiline ? e.key === "Enter" && (e.ctrlKey || e.metaKey) : e.key === "Enter";
          if (submitKey) {
            e.preventDefault();
            submit();
          } else if (q.multiline && e.key === "Tab" && !e.shiftKey) {
            // Insert indentation instead of leaving the field.
            e.preventDefault();
            var st = input.selectionStart;
            input.setRangeText("    ", st, input.selectionEnd, "end");
            it.typed = input.value;
          }
        });
        input.focus({ preventScroll: true });
      } else {
        nextButton(last, !it.right && !exam);
      }
    }

    function explainBox(it) {
      var q = it.q;
      var answerHtml = "";
      if (isTyped(q)) {
        answerHtml =
          '<div class="accepted"><span class="field-label">' + (q.accepted.length > 1 ? "Accepted answers" : "Answer") + "</span>" +
          q.accepted.slice(0, 3).map(function (a) { return codeBlock(a); }).join("") + "</div>";
      }
      return (
        '<div class="explain ' + (it.right ? "ok" : "no") + '"><strong>' +
        (it.amended ? "Marked correct." : it.right ? "Correct." : "Not quite.") + "</strong> " +
        esc(q.explanation || "") + answerHtml + "</div>"
      );
    }

    function nextButton(last, offerAmend) {
      actions.innerHTML =
        (offerAmend ? '<button class="btn" type="button" data-act="amend">I was right — count it</button>' : "") +
        '<button class="btn primary wide" type="button" data-act="next">' + (last ? "See results" : "Next question") + "</button>";
      actions.querySelector("[data-act='next']").focus({ preventScroll: true });
    }

    function choose(pos) {
      var it = item();
      if (isTyped(it.q) || it.locked || pos < 0 || pos >= it.order.length) return;
      var n = need();
      var at = it.chosen.indexOf(pos);
      if (n === 1) {
        it.chosen = [pos];
        if (!exam) return submit();
      } else if (at !== -1) {
        it.chosen.splice(at, 1);
      } else if (it.chosen.length < n) {
        it.chosen.push(pos);
      } else {
        it.chosen.shift();
        it.chosen.push(pos);
      }
      draw();
    }

    function submit() {
      var it = item();
      if (it.locked) return;
      if (isTyped(it.q)) {
        if (!it.typed.trim()) return;
        it.right = U.matchAnswer(it.typed, it.q.accepted, it.q.caseSensitive, it.q.anyOrder);
      } else {
        if (it.chosen.length !== need()) return;
        it.right = sameSet(it.chosen, it.correct);
      }
      it.locked = true;
      SH.store.answerQuestion(cert.id, it.q.id, it.right);
      if (exam) next();
      else draw();
    }

    function amend() {
      var it = item();
      if (!it.locked || it.right) return;
      it.right = true;
      it.amended = true;
      SH.store.amendAnswer(cert.id, it.q.id);
      draw();
    }

    function next() {
      if (!item().locked) return;
      if (index < items.length - 1) {
        index++;
        draw();
        body.scrollIntoView({ block: "nearest" });
      } else {
        finish();
      }
    }

    function finish() {
      if (cleanup.keys) cleanup.keys();
      cleanup.keys = null;
      var right = items.filter(function (x) { return x.right; }).length;
      SH.store.addSession(cert.id, { type: "quiz", total: items.length, correct: right, domain: domain, exam: exam });

      var byDomain = {};
      items.forEach(function (x) {
        var d = (byDomain[x.q.domain] = byDomain[x.q.domain] || { n: 0, r: 0, topics: {} });
        d.n++;
        if (x.right) d.r++;
        else if (x.q.topic) d.topics[x.q.topic] = (d.topics[x.q.topic] || 0) + 1;
      });
      var review = exam ? items : items.filter(function (x) { return !x.right; });
      var p = U.pct(right, items.length);
      var G = SH.grading;
      var band = G.grade(cert, p);
      // Card mastery per domain sharpens the advice ("start with flashcards" vs "retry missed").
      var cardStats = {};
      cert.domains.forEach(function (d) {
        var dc = content.cards.filter(function (c) { return c.domain === d.id; });
        var st = SH.scheduler.stats(dc, record.cards, U.dayKey());
        cardStats[d.id] = { mastered: st.mastered, total: st.total };
      });
      // Only rank areas this quiz actually covered.
      var tested = {};
      Object.keys(byDomain).forEach(function (k) { tested[k] = byDomain[k]; });
      var recs = G.recommend(cert, tested, cardStats).filter(function (r) { return r.pct !== null; });

      container.innerHTML =
        '<div class="summary ' + UI.vendorClass(cert.vendor) + '">' +
        '<header class="summary-head">' + UI.ring(p, "score") +
        '<div><p class="grade-pill b-' + band.id + '">' + esc(band.label) + "</p>" +
        "<h1>" + right + " of " + items.length + " correct</h1>" +
        '<p class="lede">' + esc(band.advice) + (exam ? " (Exam-style mode.)" : "") + "</p></div></header>" +
        '<section class="panel flat"><h2>Grading scale · ' + esc(cert.code) + "</h2>" + G.scaleHtml(cert, p) + "</section>" +
        '<section class="panel flat"><h2>Where to study next</h2>' +
        (items.length < 5 ? '<p class="muted small">Short quiz — take 10+ questions for a more reliable picture.</p>' : "") +
        G.recsHtml(cert, recs, 4) + "</section>" +
        SH.views.flashcards.domainRows(cert, byDomain) +
        (review.length
          ? '<section class="panel flat"><h2>' + (exam ? "Review every question" : "Review what you missed") + '</h2><div class="review-list">' +
            review.map(reviewItem).join("") + "</div></section>"
          : '<section class="panel flat center"><p>Perfect score — nothing to review. 🎯</p></section>') +
        '<div class="summary-actions">' +
        (right < items.length
          ? '<a class="btn primary" href="' + UI.href(["cert", cert.id, "quiz"], { d: domain, src: "missed", fmt: ctx.query.fmt, n: 0, exam: ctx.query.exam }) + '">Retry missed</a>'
          : "") +
        '<a class="btn' + (right < items.length ? "" : " primary") + '" href="' + UI.href(["cert", cert.id, "quiz"], ctx.query) + '" data-restart>New quiz</a>' +
        '<a class="btn" href="' + backHref + '">Back to ' + esc(cert.code) + "</a></div></div>";

      container.querySelector("[data-restart]").addEventListener("click", function (e) {
        e.preventDefault();
        SH.app.rerender();
      });
      UI.focusHeading(container);
    }

    function reviewItem(x) {
      var q = x.q;
      var detail;
      if (isTyped(q)) {
        detail =
          '<div class="rv-typed"><span class="field-label">Your answer</span>' + codeBlock(x.typed || "(blank)") +
          '<span class="field-label">' + (q.accepted.length > 1 ? "Accepted answers" : "Answer") + "</span>" +
          q.accepted.slice(0, 3).map(function (a) { return codeBlock(a); }).join("") + "</div>";
      } else {
        detail =
          '<ul class="rv-options">' +
          x.order
            .map(function (orig, pos) {
              var isRight = x.correct.indexOf(pos) !== -1;
              var picked = x.chosen.indexOf(pos) !== -1;
              return (
                '<li class="' + (isRight ? "correct" : picked ? "wrong" : "") + '">' +
                "<b>" + LETTERS[pos] + ".</b> " + esc(q.options[orig]) +
                (picked ? ' <span class="muted small">(your answer)</span>' : "") + "</li>"
              );
            })
            .join("") +
          "</ul>";
      }
      return (
        '<details class="review ' + (x.right ? "ok" : "no") + '"' + (x.right ? "" : " open") + ">" +
        "<summary><span class=\"rv-mark\">" + (x.right ? "✓" : "✕") + "</span>" + esc(q.prompt) + "</summary>" +
        codeBlock(q.code) + detail +
        (q.explanation ? '<p class="rv-explain">' + esc(q.explanation) + "</p>" : "") +
        "</details>"
      );
    }

    container.addEventListener("click", function (e) {
      var opt = e.target.closest("[data-opt]");
      if (opt) {
        focusPos = parseInt(opt.getAttribute("data-opt"), 10);
        choose(focusPos);
        focusPos = -1;
        return;
      }
      var act = e.target.closest("[data-act]");
      if (!act) return;
      var a = act.getAttribute("data-act");
      if (a === "submit") submit();
      else if (a === "amend") amend();
      else next();
    });

    // Global keys (ignored while typing in a field — UI.onKeys filters those).
    cleanup.keys = UI.onKeys(function (e) {
      var k = e.key.toLowerCase();
      if (k === "escape") return ctx.navigate(backHref);
      if (k === "enter") {
        // Let a focused button handle Enter itself (avoids double actions).
        if (document.activeElement && document.activeElement.tagName === "BUTTON") return;
        e.preventDefault();
        return item().locked ? next() : submit();
      }
      if (isTyped(item().q)) return;
      var pos = -1;
      if (/^[1-9]$/.test(k)) pos = Number(k) - 1;
      else if (k.length === 1 && LETTERS.toLowerCase().indexOf(k) !== -1) pos = LETTERS.toLowerCase().indexOf(k);
      if (pos !== -1) {
        e.preventDefault();
        choose(pos);
      }
    });

    draw();
  }

  SH.views = SH.views || {};
  SH.views.quiz = { render: render, buildQuiz: buildQuiz, sameSet: sameSet };
})(window);
