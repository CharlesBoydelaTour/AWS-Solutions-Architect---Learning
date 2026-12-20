// cert.js — a certification's overview: pick a domain, then flashcards or a quiz.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;
  var UI = SH.ui;
  var esc = U.escapeHtml;

  // Remembered per page load so returning from a session keeps your choices.
  var prefs = { cardMode: "due", cardLimit: "20", quizCount: "10", quizSource: "all", quizFormat: "all", quizExam: "0", problemLevel: "", problemSource: "all" };

  function inDomain(items, domain) {
    return domain ? items.filter(function (x) { return x.domain === domain; }) : items;
  }

  function quizStats(questions, record) {
    var seen = 0, right = 0, missed = 0, unseen = 0;
    questions.forEach(function (q) {
      var r = record.questions[q.id];
      if (!r) { unseen++; return; }
      seen += r.seen;
      right += r.right;
      if (!r.lastCorrect) missed++;
    });
    return { attempts: seen, right: right, missed: missed, unseen: unseen, accuracy: U.pct(right, seen) };
  }

  function segmented(name, value, options) {
    return (
      '<div class="segmented" role="radiogroup" aria-label="' + esc(options.label) + '">' +
      options.items
        .map(function (o) {
          var id = name + "-" + o.value;
          return (
            '<input type="radio" id="' + id + '" name="' + name + '" value="' + esc(o.value) + '"' +
            (String(value) === String(o.value) ? " checked" : "") + (o.disabled ? " disabled" : "") + ">" +
            '<label for="' + id + '">' + esc(o.label) +
            (o.count !== undefined ? ' <span class="count">' + o.count + "</span>" : "") + "</label>"
          );
        })
        .join("") +
      "</div>"
    );
  }

  function factsHtml(cert) {
    var e = cert.exam || {};
    var facts = [];
    if (e.questions) facts.push(["Questions", e.questions]);
    if (e.minutes) facts.push(["Time", e.minutes + " min"]);
    if (e.passing) facts.push(["Passing", e.passing]);
    if (e.format) facts.push(["Format", e.format]);
    if (!facts.length) return "";
    return (
      '<dl class="facts">' +
      facts.map(function (f) { return "<div><dt>" + esc(f[0]) + "</dt><dd>" + esc(f[1]) + "</dd></div>"; }).join("") +
      "</dl>"
    );
  }

  function domainChips(cert, active, cards, questions) {
    function chip(id, label, weight, n) {
      var on = (active || "") === (id || "");
      return (
        '<button type="button" class="domain-chip" data-domain="' + esc(id || "") + '" aria-pressed="' + on + '">' +
        '<span class="dc-name">' + esc(label) + "</span>" +
        '<span class="dc-meta">' + (weight ? weight + "% · " : "") + n + " items</span></button>"
      );
    }
    return (
      '<div class="domain-chips" role="group" aria-label="Focus area">' +
      chip("", "All " + (cert.domainLabel || "domain") + "s", null, cards.length + questions.length) +
      cert.domains
        .map(function (d) {
          return chip(d.id, d.name, d.weight, inDomain(cards, d.id).length + inDomain(questions, d.id).length);
        })
        .join("") +
      "</div>"
    );
  }

  function breakdownTable(cert, cards, questions, record, today) {
    var rows = cert.domains
      .map(function (d) {
        var dc = inDomain(cards, d.id);
        var st = SH.scheduler.stats(dc, record.cards, today);
        var qs = quizStats(inDomain(questions, d.id), record);
        var mastered = U.pct(st.mastered, st.total);
        return (
          "<tr><th scope=\"row\">" + esc(d.name) + (d.weight ? ' <span class="muted">' + d.weight + "%</span>" : "") + "</th>" +
          '<td><div class="cell-meter">' + UI.meter(mastered) + "<span>" + st.mastered + "/" + st.total + "</span></div></td>" +
          "<td>" + (st.due ? '<span class="pill warn">' + st.due + " due</span>" : '<span class="muted">—</span>') + "</td>" +
          "<td>" + (qs.attempts ? qs.accuracy + "%" : '<span class="muted">—</span>') + "</td></tr>"
        );
      })
      .join("");
    return (
      '<div class="table-wrap"><table class="breakdown"><thead><tr>' +
      '<th scope="col">' + esc(cert.domainLabel ? cert.domainLabel[0].toUpperCase() + cert.domainLabel.slice(1) : "Domain") + "</th>" +
      '<th scope="col">Cards mastered</th><th scope="col">Due</th><th scope="col">Quiz accuracy</th>' +
      "</tr></thead><tbody>" + rows + "</tbody></table></div>"
    );
  }

  // Overall readiness: exam-weighted quiz accuracy on the grading scale + study suggestions.
  function readinessHtml(cert, content, record, today) {
    var G = SH.grading;
    var per = G.lifetime(content.questions, record);
    var score = G.weightedScore(cert, per);
    var cardStats = {};
    cert.domains.forEach(function (d) {
      var st = SH.scheduler.stats(inDomain(content.cards, d.id), record.cards, today);
      cardStats[d.id] = { mastered: st.mastered, total: st.total };
    });
    var band = score === null ? null : G.grade(cert, score);
    return (
      '<section class="panel flat readiness" aria-labelledby="rd-h">' +
      '<div class="panel-head"><div><h2 id="rd-h">Exam readiness</h2>' +
      '<p class="muted">' +
      (score === null
        ? "Take a practice quiz to get a grade on this exam's scale."
        : "Based on all your quiz answers, weighted by how much each " + esc(cert.domainLabel || "domain") + " counts.") +
      "</p></div>" +
      (band ? '<p class="grade-pill b-' + band.id + '">' + esc(band.label) + "</p>" : "") + "</div>" +
      G.scaleHtml(cert, score) +
      (band ? '<p class="readiness-advice">' + esc(band.advice) + "</p>" : "") +
      '<h3 class="tier">Where to study next</h3>' +
      G.recsHtml(cert, G.recommend(cert, per, cardStats), 3) +
      "</section>"
    );
  }

  function recentSessions(cert, record) {
    var list = record.sessions.slice(-6).reverse();
    if (!list.length) return '<p class="muted">No sessions yet — your history will show up here.</p>';
    return (
      '<ul class="history">' +
      list
        .map(function (s) {
          var label = s.type === "quiz" ? (s.exam ? "Exam-style quiz" : "Practice quiz") : s.type === "problems" ? "Coding problems" : "Flashcards";
          var where = s.domain ? SH.library.domainName(cert, s.domain) : "All " + (cert.domainLabel || "domain") + "s";
          return (
            '<li><span class="h-type ' + (s.type === "cards" ? "cards" : "quiz") + '">' + esc(label) + "</span>" +
            '<span class="h-where">' + esc(where) + "</span>" +
            '<span class="h-score">' + s.correct + "/" + s.total + " · " + U.pct(s.correct, s.total) + "%</span>" +
            '<span class="muted">' + esc(U.relativeDay(s.day)) + "</span></li>"
          );
        })
        .join("") +
      "</ul>"
    );
  }

  // "Part of a stack" panel: the core exam plus the concentrations to choose from.
  function stackPanel(cert) {
    var st = SH.library.stackOf(cert);
    if (!st) return "";
    var members = SH.library.stackMembers(st.id);
    var core = members.filter(function (c) { return c.stackRole === "core"; });
    var focus = members.filter(function (c) { return c.stackRole !== "core"; });
    function row(c) {
      var rec = SH.store.peek(c.id);
      var s = rec && rec.summary ? rec.summary : null;
      var p = s ? U.pct(s.mastered || 0, s.cards || 0) : 0;
      var here = c.id === cert.id;
      return (
        '<li class="sp-item' + (here ? " here" : "") + '">' +
        (here ? '<span class="sp-link" aria-current="page">' : '<a class="sp-link" href="' + UI.href(["cert", c.id]) + '">') +
        '<span class="sp-code">' + esc(c.code) + "</span>" +
        '<span class="sp-name">' + esc(c.name) + "</span>" +
        '<span class="sp-pct">' + (SH.celebrate && SH.celebrate.passed(c.id) ? "🎓 passed" : SH.library.isPlanned(c) ? "planned" : p + "% mastered") + "</span>" +
        (here ? "</span>" : "</a>") +
        "</li>"
      );
    }
    var bestFocus = focus.reduce(function (m, c) {
      var rec = SH.store.peek(c.id);
      return Math.max(m, rec && rec.summary ? U.pct(rec.summary.mastered || 0, rec.summary.cards || 0) : 0);
    }, 0);
    return (
      '<section class="panel flat stack-panel" aria-labelledby="sp-h">' +
      '<p class="eyebrow">Certification stack</p>' +
      '<h2 id="sp-h">' + esc(st.name) + "</h2>" +
      '<p class="muted">' + esc(st.rule || "") + "</p>" +
      '<div class="sp-cols"><div><h3 class="tier">Core exam · required</h3><ul class="sp-list">' + core.map(row).join("") + "</ul></div>" +
      "<div><h3 class=\"tier\">Concentrations · pick one" + (focus.length ? ' <span class="muted small">(best so far ' + bestFocus + "% mastered)</span>" : "") + "</h3>" +
      '<ul class="sp-list">' + focus.map(row).join("") + "</ul></div></div>" +
      "</section>"
    );
  }

  // A catalog entry whose study content hasn't been written yet.
  function drawPlanned(container, cert) {
    container.innerHTML =
      '<div class="cert ' + UI.vendorClass(cert.vendor) + '">' +
      '<nav class="crumbs" aria-label="Breadcrumb"><a href="#/">← All courses</a></nav>' +
      '<header class="cert-head"><div class="cert-title">' +
      '<p class="eyebrow"><span class="badge">' + esc(cert.vendor) + "</span> " + esc(cert.code) + (cert.tier ? " · " + esc(cert.tier) : "") + "</p>" +
      "<h1>" + esc(cert.name) + "</h1>" +
      '<p class="lede">' + esc(cert.summary) + "</p>" + factsHtml(cert) +
      "</div></header>" + stackPanel(cert) +
      '<section class="panel flat" aria-labelledby="pl-h"><h2 id="pl-h">Content coming soon</h2>' +
      '<p class="muted">This certification is listed in the catalog, but its built-in flashcards and questions haven\'t been added yet.</p>' +
      '<div class="callout"><div><strong>Build it from the official objectives</strong>' +
      '<p class="muted small">Download the exam objectives document' + (cert.link ? ' from the <a href="' + esc(cert.link) + '" target="_blank" rel="noopener">official exam page ↗</a>' : "") +
      ", then generate a deck from it: flashcards and practice questions for every domain and objective, saved in this browser.</p></div>" +
      '<a class="btn primary" href="#/decks/generate">Generate a deck</a></div>' +
      '<p class="muted small">Developers can also add built-in content: create <code>data/certs/' + esc(cert.id) + ".js</code>, set its <code>file</code> in " +
      "<code>data/catalog.js</code> and remove <code>status: \"planned\"</code>.</p>" +
      '<h3 class="tier">' + esc(cert.domainLabel ? cert.domainLabel + "s" : "Exam domains") + "</h3>" +
      '<ul class="plain-list">' +
      cert.domains
        .map(function (d) {
          return "<li>" + esc(d.name) + (d.weight ? ' <span class="muted">' + d.weight + "%</span>" : "") + "</li>";
        })
        .join("") +
      "</ul></section>" +
      (cert.link
        ? '<footer class="page-foot"><div class="foot-actions"><a class="link" href="' + esc(cert.link) +
          '" target="_blank" rel="noopener">Official exam page ↗</a></div></footer>'
        : "") +
      "</div>";
  }

  function render(container, ctx) {
    var certId = ctx.params[0];
    var meta = SH.library.getCert(certId);
    if (!meta) {
      container.innerHTML = UI.errorState("That certification doesn't exist.", "#/");
      return;
    }
    UI.setTitle(meta.code);
    if (SH.library.isPlanned(meta)) {
      drawPlanned(container, meta);
      return;
    }
    container.innerHTML = UI.loading("Loading " + meta.name + "…");

    var alive = true;
    SH.library
      .load(certId)
      .then(function (content) {
        if (alive) draw(container, ctx, content);
      })
      .catch(function (err) {
        if (alive) container.innerHTML = UI.errorState(err.message, "#/");
      });

    return function () {
      alive = false;
    };
  }

  function draw(container, ctx, content) {
    var cert = content.cert;
    var domain = ctx.query.d && cert.domains.some(function (d) { return d.id === ctx.query.d; }) ? ctx.query.d : "";
    var today = U.dayKey();
    var record = SH.store.cert(cert.id);

    var allStats = SH.scheduler.stats(content.cards, record.cards, today);
    SH.store.setSummary(cert.id, {
      cards: content.cards.length,
      questions: content.questions.length,
      mastered: allStats.mastered,
    });

    var cards = inDomain(content.cards, domain);
    // Coding problems have their own panel; the quiz panel counts the rest.
    var isProblem = function (q) { return q.type === "problem"; };
    var allProblems = content.questions.filter(isProblem);
    var problems = inDomain(allProblems, domain);
    var questions = inDomain(content.questions.filter(function (q) { return !isProblem(q); }), domain);
    var ps = quizStats(problems, record);
    var levelSizes = { "": problems.length };
    SH.library.LEVELS.forEach(function (l) {
      levelSizes[l] = problems.filter(function (q) { return q.level === l; }).length;
    });
    if (!levelSizes[prefs.problemLevel]) prefs.problemLevel = "";
    var problemSizes = { all: problems.length, missed: ps.missed, unseen: ps.unseen };
    if (!problemSizes[prefs.problemSource]) prefs.problemSource = "all";
    var cs = SH.scheduler.stats(cards, record.cards, today);
    var qs = quizStats(questions, record);
    var weak = cards.filter(function (c) {
      var st = record.cards[c.id];
      return st && st.seen && st.box <= 2;
    }).length;
    var priority = cards.filter(function (c) { return c.priority; }).length;
    var queueSizes = { due: cs.due + cs.fresh, all: cards.length, weak: weak, priority: priority };
    if (!queueSizes[prefs.cardMode]) prefs.cardMode = queueSizes.due ? "due" : "all";
    var quizSizes = { all: questions.length, missed: qs.missed, unseen: qs.unseen };
    if (!quizSizes[prefs.quizSource]) prefs.quizSource = "all";
    var typedCount = questions.filter(function (q) { return q.type === "input"; }).length;
    var formatSizes = { all: questions.length, choice: questions.length - typedCount, input: typedCount };
    if (!formatSizes[prefs.quizFormat]) prefs.quizFormat = "all";

    var lastQuiz = record.sessions.filter(function (s) { return s.type === "quiz"; }).slice(-1)[0];
    var focusName = domain ? SH.library.domainName(cert, domain) : "all " + (cert.domainLabel || "domain") + "s";

    container.innerHTML =
      '<div class="cert ' + UI.vendorClass(cert.vendor) + '">' +
      '<nav class="crumbs" aria-label="Breadcrumb"><a href="#/">← All courses</a></nav>' +
      '<header class="cert-head">' +
      '<div class="cert-title">' +
      '<p class="eyebrow"><span class="badge">' + esc(cert.vendor) + "</span> " + esc(cert.code) + (cert.tier ? " · " + esc(cert.tier) : "") + "</p>" +
      "<h1>" + esc(cert.name) + "</h1>" +
      '<p class="lede">' + esc(cert.summary) + "</p>" +
      factsHtml(cert) +
      (cert.custom
        ? '<div class="deck-actions">' +
          '<a class="btn small" href="' + UI.href(["decks", cert.id, "edit"]) + '">Edit deck</a>' +
          '<button class="btn small" type="button" data-action="export-deck">Export deck</button>' +
          '<button class="btn small danger-outline" type="button" data-action="delete-deck">Delete deck</button>' +
          "</div>" +
          (content.cards.length + content.questions.length === 0
            ? '<p class="note">This deck is empty. <a href="' + UI.href(["decks", cert.id, "edit"]) + '">Add cards and questions</a> to start studying.</p>'
            : "")
        : "") +
      (cert.note ? '<p class="note">' + esc(cert.note) + "</p>" : "") +
      (SH.celebrate && SH.celebrate.passed(cert.id) ? '<p class="passed-note">🎓 Passed in practice — best score ' + SH.celebrate.passed(cert.id).best + "%" + (SH.celebrate.passed(cert.id).exam ? " (exam mode)" : "") + "</p>" : "") +
      "</div>" +
      '<div class="cert-ring">' + UI.ring(U.pct(allStats.mastered, allStats.total), "mastered") +
      '<p class="muted small">' + allStats.mastered + " of " + allStats.total + " cards</p></div>" +
      "</header>" +

      stackPanel(cert) +

      '<section aria-labelledby="focus-h"><h2 id="focus-h" class="section-label">Focus area</h2>' +
      domainChips(cert, domain, content.cards, content.questions) + "</section>" +

      '<div class="modes">' +
      // ---- Flashcards panel
      '<section class="panel" aria-labelledby="fc-h">' +
      '<div class="panel-head"><div><h2 id="fc-h">Flashcards</h2>' +
      '<p class="muted">' + U.plural(cards.length, "card") + " in " + esc(focusName) + "</p></div>" +
      '<div class="kpi"><strong>' + cs.due + '</strong><span>due today</span></div></div>' +
      UI.stackedBar(
        [
          { value: cs.mastered, cls: "s-mastered", label: "Mastered" },
          { value: cs.learning, cls: "s-learning", label: "Learning" },
          { value: cs.fresh, cls: "s-new", label: "New" },
        ],
        cs.total
      ) +
      '<ul class="legend"><li><i class="s-mastered"></i>Mastered ' + cs.mastered + "</li>" +
      '<li><i class="s-learning"></i>Learning ' + cs.learning + "</li>" +
      '<li><i class="s-new"></i>New ' + cs.fresh + "</li></ul>" +
      '<div class="field"><span class="field-label">Cards</span>' +
      segmented("cardMode", prefs.cardMode, {
        label: "Which cards",
        items: [
          { value: "due", label: "Due & new", count: queueSizes.due, disabled: !queueSizes.due },
          { value: "all", label: "All", count: queueSizes.all, disabled: !queueSizes.all },
          { value: "weak", label: "Weak spots", count: queueSizes.weak, disabled: !queueSizes.weak },
          { value: "priority", label: "High-yield", count: queueSizes.priority, disabled: !queueSizes.priority },
        ],
      }) +
      "</div>" +
      '<div class="field"><span class="field-label">Session size</span>' +
      segmented("cardLimit", prefs.cardLimit, {
        label: "Session size",
        items: [{ value: "10", label: "10" }, { value: "20", label: "20" }, { value: "50", label: "50" }, { value: "0", label: "All" }],
      }) +
      "</div>" +
      '<button class="btn primary block" type="button" data-start="cards"' + (cards.length ? "" : " disabled") + ">Study flashcards</button>" +
      "</section>" +

      // ---- Quiz panel
      '<section class="panel" aria-labelledby="qz-h">' +
      '<div class="panel-head"><div><h2 id="qz-h">Practice questions</h2>' +
      '<p class="muted">' + U.plural(questions.length, "question") + " in " + esc(focusName) + "</p></div>" +
      '<div class="kpi"><strong>' + (qs.attempts ? qs.accuracy + "%" : "—") + '</strong><span>accuracy</span></div></div>' +
      UI.stackedBar(
        [
          { value: questions.length - qs.unseen - qs.missed, cls: "s-mastered", label: "Last answered correctly" },
          { value: qs.missed, cls: "s-missed", label: "Last answered wrong" },
          { value: qs.unseen, cls: "s-new", label: "Unseen" },
        ],
        questions.length
      ) +
      '<ul class="legend"><li><i class="s-mastered"></i>Correct ' + (questions.length - qs.unseen - qs.missed) + "</li>" +
      '<li><i class="s-missed"></i>Missed ' + qs.missed + "</li>" +
      '<li><i class="s-new"></i>Unseen ' + qs.unseen + "</li></ul>" +
      '<div class="field"><span class="field-label">Questions</span>' +
      segmented("quizSource", prefs.quizSource, {
        label: "Which questions",
        items: [
          { value: "all", label: "All", count: quizSizes.all, disabled: !quizSizes.all },
          { value: "missed", label: "Missed", count: quizSizes.missed, disabled: !quizSizes.missed },
          { value: "unseen", label: "Unseen", count: quizSizes.unseen, disabled: !quizSizes.unseen },
        ],
      }) +
      "</div>" +
      (typedCount
        ? '<div class="field"><span class="field-label">Format</span>' +
          segmented("quizFormat", prefs.quizFormat, {
            label: "Question format",
            items: [
              { value: "all", label: "Mixed", count: formatSizes.all },
              { value: "choice", label: "Multiple choice", count: formatSizes.choice, disabled: !formatSizes.choice },
              { value: "input", label: "Type the answer", count: formatSizes.input },
            ],
          }) +
          "</div>"
        : "") +
      '<div class="field-row">' +
      '<div class="field"><span class="field-label">Length</span>' +
      segmented("quizCount", prefs.quizCount, {
        label: "Quiz length",
        items: [{ value: "10", label: "10" }, { value: "20", label: "20" }, { value: "0", label: "All" }],
      }) +
      "</div>" +
      '<div class="field"><span class="field-label">Feedback</span>' +
      segmented("quizExam", prefs.quizExam, {
        label: "Feedback mode",
        items: [{ value: "0", label: "Instant" }, { value: "1", label: "Exam-style" }],
      }) +
      "</div></div>" +
      '<button class="btn primary block" type="button" data-start="quiz"' + (questions.length ? "" : " disabled") + ">Start quiz</button>" +
      (lastQuiz ? '<p class="muted small center">Last quiz: ' + lastQuiz.correct + "/" + lastQuiz.total + " (" + U.pct(lastQuiz.correct, lastQuiz.total) + "%) " + esc(U.relativeDay(lastQuiz.day)) + "</p>" : "") +
      "</section>" +
      (allProblems.length ? problemsPanel() : "") +
      "</div>" +
      (cert.game && SH.gameKit ? gamePanel() : "") +
      (SH.views.tabletop && (content.cards.length >= 4 || questions.length) ? tabletopPanel() : "") +

      readinessHtml(cert, content, record, today) +

      '<section class="panel flat" aria-labelledby="bd-h"><h2 id="bd-h">Progress by ' + esc(cert.domainLabel || "domain") + "</h2>" +
      breakdownTable(cert, content.cards, content.questions, record, today) + "</section>" +

      '<section class="panel flat" aria-labelledby="hist-h"><h2 id="hist-h">Recent sessions</h2>' +
      recentSessions(cert, record) + "</section>" +

      '<footer class="page-foot"><div class="foot-actions">' +
      (cert.link ? '<a class="link" href="' + esc(cert.link) + '" target="_blank" rel="noopener">Official exam page ↗</a>' : "") +
      '<button class="link danger" type="button" data-action="reset">Reset progress for ' + esc(cert.code) + "</button>" +
      "</div>" +
      (content.issues.length ? '<p class="muted small">' + content.issues.length + " content issue(s) skipped — see the browser console.</p>" : "") +
      "</footer></div>";

    function gamePanel() {
      var gp = SH.gameKit.profile(cert.id).get();
      var li = SH.gameKit.levelInfo(gp.xp);
      var lang = SH.lang.dialect(cert.game).name;
      return (
        '<section class="panel game-panel" aria-labelledby="gm-h">' +
        '<div class="gp-text"><p class="eyebrow">Game mode · played in ' + esc(lang) + "</p>" +
        '<h2 id="gm-h">Code Arcade</h2>' +
        '<p class="muted">Four games you control only by typing ' + esc(lang) + ": <b>Code Racer</b> (neon racing; checkpoint questions charge your nitro), <b>Syntax Quest</b> (an adventure where spells only land if you answer correctly) , <b>Byte Tamers</b> (catch and battle code creatures) and <b>Ashen Wilds</b> (a first-person hack-and-slash). Answers count toward your quiz stats.</p>" +
        '<div class="gp-stats"><span class="gp-lv">Lv ' + li.level + '</span><span class="xpbar"><i style="width:' + li.pct + '%"></i></span><span>' + gp.xp + " XP · ◎ " + gp.coins + "</span></div></div>" +
        '<div class="gp-side"><code class="gp-code">' + esc(SH.lang.format(cert.game, "arcade", "play", ["race"])) + "</code>" +
        '<a class="btn primary" href="' + UI.href(["cert", cert.id, "game"]) + '">Open the arcade</a></div>' +
        "</section>"
      );
    }

    function tabletopPanel() {
      var tr = {};
      try { tr = (JSON.parse(localStorage.getItem("studyhub/tabletop/v1") || "{}") || {})[cert.id] || {}; } catch (e) { /* storage blocked */ }
      return (
        '<section class="panel tabletop-panel" aria-labelledby="tt-h">' +
        '<div class="gp-text"><p class="eyebrow">Game mode · tabletop RPG</p>' +
        '<h2 id="tt-h">Dungeon Tabletop</h2>' +
        '<p class="muted">A card-driven dungeon crawl narrated by a Game Master, who can read the story aloud. Pick a hero, choose doors, roll the d20 and battle with a deck of ability cards. Answer course questions to gain advantage and unleash LORE cards. Answers count toward your quiz stats.</p>' +
        (tr.runs ? '<p class="tt-panel-rec">' + tr.runs + " adventures · " + (tr.wins || 0) + " victories · deepest floor " + (tr.best || 0) + "</p>" : "") +
        "</div>" +
        '<div class="gp-side"><span class="tt-panel-dice" aria-hidden="true">🎲🧙🂠</span>' +
        '<a class="btn primary" href="' + UI.href(["cert", cert.id, "tabletop"]) + '">' + (tr.save ? "Continue adventure" : "Sit at the table") + "</a></div>" +
        "</section>"
      );
    }

    function problemsPanel() {
      var solved = problems.length - ps.unseen - ps.missed;
      return (
        '<section class="panel" aria-labelledby="cp-h">' +
        '<div class="panel-head"><div><h2 id="cp-h">Coding problems</h2>' +
        '<p class="muted">' + U.plural(problems.length, "problem") + " in " + esc(focusName) + " · write the code, compare with a reference, grade yourself</p></div>" +
        '<div class="kpi"><strong>' + solved + '</strong><span>solved</span></div></div>' +
        UI.stackedBar(
          [
            { value: solved, cls: "s-mastered", label: "Solved" },
            { value: ps.missed, cls: "s-missed", label: "Not yet" },
            { value: ps.unseen, cls: "s-new", label: "Unseen" },
          ],
          problems.length
        ) +
        '<ul class="legend"><li><i class="s-mastered"></i>Solved ' + solved + "</li>" +
        '<li><i class="s-missed"></i>Not yet ' + ps.missed + "</li>" +
        '<li><i class="s-new"></i>Unseen ' + ps.unseen + "</li></ul>" +
        '<div class="field"><span class="field-label">Level</span>' +
        segmented("problemLevel", prefs.problemLevel, {
          label: "Problem level",
          items: [{ value: "", label: "All", count: levelSizes[""], disabled: !levelSizes[""] }].concat(
            SH.library.LEVELS.map(function (l) {
              return { value: l, label: l.charAt(0).toUpperCase() + l.slice(1), count: levelSizes[l], disabled: !levelSizes[l] };
            })
          ),
        }) +
        "</div>" +
        '<div class="field"><span class="field-label">Problems</span>' +
        segmented("problemSource", prefs.problemSource, {
          label: "Which problems",
          items: [
            { value: "all", label: "All", count: problemSizes.all, disabled: !problemSizes.all },
            { value: "missed", label: "Not yet", count: problemSizes.missed, disabled: !problemSizes.missed },
            { value: "unseen", label: "Unseen", count: problemSizes.unseen, disabled: !problemSizes.unseen },
          ],
        }) +
        "</div>" +
        '<button class="btn primary block" type="button" data-start="problems"' + (problems.length ? "" : " disabled") + ">Start coding problems</button>" +
        "</section>"
      );
    }

    container.addEventListener("change", function (e) {
      var t = e.target;
      if (t.name && Object.prototype.hasOwnProperty.call(prefs, t.name)) prefs[t.name] = t.value;
    });

    container.addEventListener("click", function (e) {
      var chip = e.target.closest("[data-domain]");
      if (chip) {
        ctx.navigate(UI.href(["cert", cert.id], { d: chip.getAttribute("data-domain") }), true);
        return;
      }
      var start = e.target.closest("[data-start]");
      if (start) {
        if (start.getAttribute("data-start") === "problems") {
          ctx.navigate(UI.href(["cert", cert.id, "quiz"], { d: domain, src: prefs.problemSource, fmt: "problem", lvl: prefs.problemLevel, n: 0 }));
        } else if (start.getAttribute("data-start") === "cards") {
          ctx.navigate(UI.href(["cert", cert.id, "cards"], { d: domain, mode: prefs.cardMode, n: prefs.cardLimit }));
        } else {
          ctx.navigate(
            UI.href(["cert", cert.id, "quiz"], {
              d: domain,
              src: prefs.quizSource,
              fmt: typedCount ? prefs.quizFormat : "",
              n: prefs.quizCount,
              exam: prefs.quizExam,
            })
          );
        }
        return;
      }
      var deckAct = e.target.closest("[data-action='export-deck'], [data-action='delete-deck']");
      if (deckAct) {
        if (deckAct.getAttribute("data-action") === "export-deck") {
          UI.download(cert.name.replace(/[^\w-]+/g, "-").toLowerCase() + ".deck.json", SH.decks.exportJson(cert.id));
        } else if (root.confirm("Delete the deck \"" + cert.name + "\" and its progress? This can't be undone.")) {
          SH.decks.remove(cert.id);
          UI.toast("Deck deleted.");
          ctx.navigate("#/");
        }
        return;
      }
      var action = e.target.closest("[data-action='reset']");
      if (action && root.confirm("Reset all flashcard and quiz progress for " + cert.name + "? This can't be undone.")) {
        SH.store.resetCert(cert.id);
        UI.toast("Progress reset for " + cert.code + ".");
        SH.app.rerender();
      }
    });
  }

  SH.views = SH.views || {};
  SH.views.cert = { render: render };
})(window);
