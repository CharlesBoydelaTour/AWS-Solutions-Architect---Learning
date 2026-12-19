// editor.js — create and edit your own decks: details, sections, cards and questions.
// Every change is saved immediately to this browser.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;
  var UI = SH.ui;
  var esc = U.escapeHtml;

  var PAGE = 50;

  function domainOptions(deck, selected) {
    return deck.domains
      .map(function (d) {
        return '<option value="' + esc(d.id) + '"' + (d.id === selected ? " selected" : "") + ">" + esc(d.name) + "</option>";
      })
      .join("");
  }

  function lines(text) {
    return String(text || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
  }

  function preview(text, n) {
    var t = String(text || "").replace(/\s+/g, " ").trim();
    return t.length > n ? t.slice(0, n - 1) + "…" : t;
  }

  // ---- New deck ----------------------------------------------------------------
  function renderNew(container, ctx) {
    UI.setTitle("New deck");
    container.innerHTML =
      '<div class="editor">' +
      '<nav class="crumbs" aria-label="Breadcrumb"><a href="#/">← All courses</a></nav>' +
      '<header class="page-head"><h1>Create a deck</h1>' +
      '<p class="lede">Name your deck, then add flashcards and practice questions. ' +
      'Have an exam-objectives document? <a href="#/decks/generate">Generate a deck from it</a> instead.</p></header>' +
      '<form class="panel form-grid" id="new-form" novalidate>' +
      '<label class="field-col"><span class="field-label">Deck name</span><input name="name" required maxlength="90" placeholder="e.g. CompTIA A+ Core 1 — my notes"></label>' +
      '<label class="field-col"><span class="field-label">Short code <span class="muted">(optional)</span></span><input name="code" maxlength="20" placeholder="e.g. 220-1201"></label>' +
      '<label class="field-col wide"><span class="field-label">Description <span class="muted">(optional)</span></span><input name="summary" maxlength="200"></label>' +
      '<label class="field-col wide"><span class="field-label">Sections <span class="muted">(one per line — e.g. exam domains; you can change these later)</span></span>' +
      '<textarea name="sections" rows="4" placeholder="Hardware&#10;Networking&#10;Troubleshooting"></textarea></label>' +
      '<div class="wide"><button class="btn primary" type="submit">Create deck</button></div>' +
      "</form></div>";

    container.querySelector("#new-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target;
      var name = f.name.value.trim();
      if (!name) {
        UI.toast("Give the deck a name.");
        f.name.focus();
        return;
      }
      var deck = SH.decks.blank(name);
      deck.code = f.code.value.trim();
      deck.summary = f.summary.value.trim();
      var secs = lines(f.sections.value);
      if (secs.length) {
        deck.domains = secs.map(function (s, i) {
          var m = s.match(/^(.*?)\s*\(?(\d{1,3})\s*%\)?$/);
          var d = { id: "s" + (i + 1), name: m ? m[1] : s };
          if (m) d.weight = +m[2];
          return d;
        });
      }
      SH.decks.save(deck);
      ctx.navigate(UI.href(["decks", deck.id, "edit"]));
    });
  }

  // ---- Edit deck ---------------------------------------------------------------
  function render(container, ctx) {
    var id = ctx.params[0];
    if (id === "new") return renderNew(container, ctx);
    var deck = SH.decks.get(id);
    if (!deck) {
      container.innerHTML = UI.errorState("That deck doesn't exist in this browser.", "#/");
      return;
    }
    UI.setTitle("Edit " + deck.name);

    var state = { card: null, question: null, cardFilter: "", qFilter: "", cardShown: PAGE, qShown: PAGE, qType: "choice" };

    function persist(msg) {
      SH.decks.save(deck);
      if (msg) UI.toast(msg);
    }

    function cardForm() {
      var c = state.card ? deck.cards.filter(function (x) { return x.id === state.card; })[0] : null;
      c = c || { domain: deck.domains[0].id, front: "", back: "", topic: "" };
      return (
        '<form class="item-form" id="card-form" novalidate>' +
        '<div class="form-row"><label class="field-col"><span class="field-label">Section</span><select name="domain">' + domainOptions(deck, c.domain) + "</select></label>" +
        '<label class="field-col"><span class="field-label">Topic <span class="muted">(optional)</span></span><input name="topic" value="' + esc(c.topic || "") + '"></label></div>' +
        '<label class="field-col"><span class="field-label">Front</span><textarea name="front" rows="2" placeholder="Question, term or prompt">' + esc(c.front) + "</textarea></label>" +
        '<label class="field-col"><span class="field-label">Back</span><textarea name="back" rows="3" placeholder="Answer or explanation">' + esc(c.back) + "</textarea></label>" +
        '<div class="form-row checks"><label><input type="checkbox" name="code"' + (c.code ? " checked" : "") + "> Back is code (monospace)</label>" +
        '<label><input type="checkbox" name="priority"' + (c.priority ? " checked" : "") + "> High-yield</label></div>" +
        '<div class="form-actions"><button class="btn primary" type="submit">' + (state.card ? "Save card" : "Add card") + "</button>" +
        (state.card ? '<button class="btn" type="button" data-act="cancel-card">Cancel</button>' : "") + "</div>" +
        "</form>"
      );
    }

    function questionForm() {
      var q = state.question ? deck.questions.filter(function (x) { return x.id === state.question; })[0] : null;
      var type = q ? (q.type === "input" ? "input" : "choice") : state.qType;
      q = q || { domain: deck.domains[0].id, prompt: "", options: [], answer: 0, explanation: "" };
      var correct = Array.isArray(q.answer) ? q.answer : [q.answer];
      var optsText = type === "choice"
        ? (q.options || []).map(function (o, i) { return (correct.indexOf(i) !== -1 ? "* " : "") + o; }).join("\n")
        : "";
      var acceptedText = type === "input" ? (Array.isArray(q.answer) ? q.answer : [q.answer]).filter(Boolean).join("\n") : "";
      return (
        '<form class="item-form" id="q-form" novalidate>' +
        '<div class="segmented" role="radiogroup" aria-label="Question type">' +
        '<input type="radio" id="qt-choice" name="qtype" value="choice"' + (type === "choice" ? " checked" : "") + (state.question ? " disabled" : "") + '><label for="qt-choice">Multiple choice</label>' +
        '<input type="radio" id="qt-input" name="qtype" value="input"' + (type === "input" ? " checked" : "") + (state.question ? " disabled" : "") + '><label for="qt-input">Type the answer</label></div>' +
        '<div class="form-row"><label class="field-col"><span class="field-label">Section</span><select name="domain">' + domainOptions(deck, q.domain) + "</select></label>" +
        '<label class="field-col"><span class="field-label">Topic <span class="muted">(optional)</span></span><input name="topic" value="' + esc(q.topic || "") + '"></label></div>' +
        '<label class="field-col"><span class="field-label">Question</span><textarea name="prompt" rows="2">' + esc(q.prompt) + "</textarea></label>" +
        '<label class="field-col"><span class="field-label">Code or context <span class="muted">(optional — use ____ for a blank)</span></span><textarea name="code" rows="2" class="mono">' + esc(q.code || "") + "</textarea></label>" +
        (type === "choice"
          ? '<label class="field-col"><span class="field-label">Options — one per line; put <code>*</code> before the correct one(s)</span>' +
            '<textarea name="options" rows="5" placeholder="Option A&#10;* Correct option&#10;Option C&#10;Option D">' + esc(optsText) + "</textarea></label>"
          : '<label class="field-col"><span class="field-label">Accepted answers — one per line</span>' +
            '<textarea name="accepted" rows="3" class="mono" placeholder="show ip interface brief&#10;sh ip int br">' + esc(acceptedText) + "</textarea></label>" +
            '<div class="form-row checks"><label><input type="checkbox" name="caseSensitive"' + (q.caseSensitive ? " checked" : "") + "> Case-sensitive</label>" +
            '<label><input type="checkbox" name="multiline"' + (q.multiline ? " checked" : "") + "> Multi-line answer (code)</label>" +
            '<label><input type="checkbox" name="anyOrder"' + (q.anyOrder ? " checked" : "") + "> Command: flags in any order</label></div>") +
        '<label class="field-col"><span class="field-label">Explanation <span class="muted">(shown after answering)</span></span><textarea name="explanation" rows="2">' + esc(q.explanation || "") + "</textarea></label>" +
        '<div class="form-actions"><button class="btn primary" type="submit">' + (state.question ? "Save question" : "Add question") + "</button>" +
        (state.question ? '<button class="btn" type="button" data-act="cancel-q">Cancel</button>' : "") + "</div>" +
        "</form>"
      );
    }

    function filtered(items, f, fields) {
      var q = f.trim().toLowerCase();
      if (!q) return items;
      return items.filter(function (it) {
        return fields.some(function (k) { return String(it[k] || "").toLowerCase().indexOf(q) !== -1; });
      });
    }

    function sectionName(id) {
      return SH.library.domainName({ domains: deck.domains }, id);
    }

    function cardList() {
      var items = filtered(deck.cards, state.cardFilter, ["front", "back", "topic"]);
      if (!deck.cards.length) return '<p class="muted">No cards yet.</p>';
      return (
        '<ul class="item-list">' +
        items.slice(0, state.cardShown).map(function (c) {
          return (
            '<li><div class="il-text"><strong>' + esc(preview(c.front, 110)) + "</strong>" +
            '<span class="muted small">' + esc(preview(c.back, 140)) + "</span></div>" +
            '<span class="tag">' + esc(sectionName(c.domain)) + "</span>" +
            '<div class="il-actions"><button class="link" type="button" data-edit-card="' + esc(c.id) + '">Edit</button>' +
            '<button class="link danger" type="button" data-del-card="' + esc(c.id) + '">Delete</button></div></li>'
          );
        }).join("") +
        "</ul>" +
        (items.length > state.cardShown ? '<button class="btn small" type="button" data-act="more-cards">Show more (' + (items.length - state.cardShown) + ")</button>" : "") +
        (!items.length ? '<p class="muted">No cards match.</p>' : "")
      );
    }

    function questionList() {
      var items = filtered(deck.questions, state.qFilter, ["prompt", "explanation", "topic"]);
      if (!deck.questions.length) return '<p class="muted">No questions yet.</p>';
      return (
        '<ul class="item-list">' +
        items.slice(0, state.qShown).map(function (q) {
          var detail = q.type === "input"
            ? "Typed · " + (Array.isArray(q.answer) ? q.answer : [q.answer]).join(" | ")
            : (q.options || []).map(function (o, i) {
                var ok = (Array.isArray(q.answer) ? q.answer : [q.answer]).indexOf(i) !== -1;
                return (ok ? "✓ " : "") + o;
              }).join(" · ");
          return (
            '<li><div class="il-text"><strong>' + esc(preview(q.prompt, 120)) + "</strong>" +
            '<span class="muted small">' + esc(preview(detail, 160)) + "</span></div>" +
            '<span class="tag' + (q.type === "input" ? " typed" : "") + '">' + esc(sectionName(q.domain)) + "</span>" +
            '<div class="il-actions"><button class="link" type="button" data-edit-q="' + esc(q.id) + '">Edit</button>' +
            '<button class="link danger" type="button" data-del-q="' + esc(q.id) + '">Delete</button></div></li>'
          );
        }).join("") +
        "</ul>" +
        (items.length > state.qShown ? '<button class="btn small" type="button" data-act="more-q">Show more (' + (items.length - state.qShown) + ")</button>" : "") +
        (!items.length ? '<p class="muted">No questions match.</p>' : "")
      );
    }

    function sectionsHtml() {
      return (
        '<form id="sections-form" novalidate><table class="sections"><thead><tr><th>Section</th><th>Weight %</th><th>Items</th><th></th></tr></thead><tbody>' +
        deck.domains.map(function (d, i) {
          var n = deck.cards.concat(deck.questions).filter(function (x) { return x.domain === d.id; }).length;
          return (
            '<tr><td><input name="sname" data-i="' + i + '" value="' + esc(d.name) + '" aria-label="Section name"></td>' +
            '<td><input name="sweight" data-i="' + i + '" type="number" min="0" max="100" value="' + esc(d.weight || "") + '" aria-label="Weight percent" class="num"></td>' +
            "<td>" + n + "</td>" +
            "<td>" + (deck.domains.length > 1 ? '<button class="link danger" type="button" data-del-sec="' + i + '">Remove</button>' : "") + "</td></tr>"
          );
        }).join("") +
        "</tbody></table>" +
        '<div class="form-actions"><button class="btn small" type="button" data-act="add-sec">Add section</button>' +
        '<button class="btn small primary" type="submit">Save sections</button></div>' +
        '<p class="muted small">Weights (optional) tell the grading scale which sections count most.</p></form>'
      );
    }

    function draw() {
      var y = window.scrollY;
      container.innerHTML =
        '<div class="editor v-my-decks">' +
        '<nav class="crumbs" aria-label="Breadcrumb"><a href="#/">← All courses</a> · <a href="' + UI.href(["cert", deck.id]) + '">Open deck</a></nav>' +
        '<header class="page-head"><p class="eyebrow"><span class="badge">My deck</span> Saved automatically</p>' +
        "<h1>" + esc(deck.name) + "</h1>" +
        '<p class="muted">' + U.plural(deck.cards.length, "card") + " · " + U.plural(deck.questions.length, "question") + "</p>" +
        '<div class="deck-actions"><a class="btn primary small" href="' + UI.href(["cert", deck.id]) + '">Study this deck</a>' +
        '<button class="btn small" type="button" data-act="export">Export</button>' +
        '<button class="btn small danger-outline" type="button" data-act="delete">Delete deck</button></div></header>' +

        '<section class="panel flat" aria-labelledby="det-h"><h2 id="det-h">Details</h2>' +
        '<form id="details-form" class="form-grid" novalidate>' +
        '<label class="field-col"><span class="field-label">Name</span><input name="name" value="' + esc(deck.name) + '" maxlength="90"></label>' +
        '<label class="field-col"><span class="field-label">Short code</span><input name="code" value="' + esc(deck.code || "") + '" maxlength="20"></label>' +
        '<label class="field-col wide"><span class="field-label">Description</span><input name="summary" value="' + esc(deck.summary || "") + '" maxlength="200"></label>' +
        '<label class="field-col"><span class="field-label">Passing target %</span><input name="target" type="number" min="40" max="100" value="' + esc(deck.target || 75) + '" class="num"></label>' +
        '<div class="wide"><button class="btn small primary" type="submit">Save details</button></div></form></section>' +

        '<section class="panel flat" aria-labelledby="sec-h"><h2 id="sec-h">Sections</h2>' + sectionsHtml() + "</section>" +

        '<section class="panel flat" aria-labelledby="cards-h"><div class="panel-head"><h2 id="cards-h">Flashcards <span class="count">' + deck.cards.length + "</span></h2></div>" +
        cardForm() +
        '<details class="bulk"><summary>Add many cards at once</summary>' +
        '<p class="muted small">One card per line: <code>front | back</code> (a tab or <code>::</code> also works). Lines without a separator are skipped.</p>' +
        '<div class="form-row"><label class="field-col"><span class="field-label">Section</span><select id="bulk-domain">' + domainOptions(deck, deck.domains[0].id) + "</select></label></div>" +
        '<textarea id="bulk-text" rows="6" placeholder="DNS port | 53 (UDP/TCP)&#10;DHCP ports | UDP 67/68"></textarea>' +
        '<div class="form-actions"><button class="btn small primary" type="button" data-act="bulk">Add cards</button></div></details>' +
        '<label class="search small"><span class="visually-hidden">Filter cards</span><input id="card-filter" type="search" placeholder="Filter cards…" value="' + esc(state.cardFilter) + '"></label>' +
        '<div id="card-list">' + cardList() + "</div></section>" +

        '<section class="panel flat" aria-labelledby="q-h"><div class="panel-head"><h2 id="q-h">Practice questions <span class="count">' + deck.questions.length + "</span></h2></div>" +
        questionForm() +
        '<label class="search small"><span class="visually-hidden">Filter questions</span><input id="q-filter" type="search" placeholder="Filter questions…" value="' + esc(state.qFilter) + '"></label>' +
        '<div id="q-list">' + questionList() + "</div></section>" +
        "</div>";
      window.scrollTo(0, y);
      wireFilters();
    }

    function wireFilters() {
      var cf = container.querySelector("#card-filter");
      cf.addEventListener("input", U.debounce(function () {
        state.cardFilter = cf.value;
        state.cardShown = PAGE;
        container.querySelector("#card-list").innerHTML = cardList();
      }, 120));
      var qf = container.querySelector("#q-filter");
      qf.addEventListener("input", U.debounce(function () {
        state.qFilter = qf.value;
        state.qShown = PAGE;
        container.querySelector("#q-list").innerHTML = questionList();
      }, 120));
    }

    function focusForm(sel) {
      var el = container.querySelector(sel);
      if (el) {
        el.scrollIntoView({ block: "center" });
        var first = el.querySelector("textarea, input:not([type=radio])");
        if (first) first.focus({ preventScroll: true });
      }
    }

    container.addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target;
      if (f.id === "details-form") {
        if (!f.name.value.trim()) return UI.toast("The deck needs a name.");
        deck.name = f.name.value.trim();
        deck.code = f.code.value.trim();
        deck.summary = f.summary.value.trim();
        deck.target = Math.max(40, Math.min(100, Number(f.target.value) || 75));
        persist("Details saved.");
        draw();
      } else if (f.id === "sections-form") {
        var names = f.querySelectorAll("[name=sname]");
        var weights = f.querySelectorAll("[name=sweight]");
        for (var i = 0; i < names.length; i++) {
          var d = deck.domains[+names[i].getAttribute("data-i")];
          d.name = names[i].value.trim() || d.name;
          var w = Number(weights[i].value);
          if (w > 0) d.weight = w;
          else delete d.weight;
        }
        persist("Sections saved.");
        draw();
      } else if (f.id === "card-form") {
        var front = f.front.value.trim(), back = f.back.value.trim();
        if (!front || !back) return UI.toast("A card needs a front and a back.");
        var card = state.card ? deck.cards.filter(function (x) { return x.id === state.card; })[0] : null;
        if (!card) {
          card = { id: SH.decks.newId("c") };
          deck.cards.unshift(card);
        }
        card.domain = f.domain.value;
        card.topic = f.topic.value.trim();
        card.front = front;
        card.back = back;
        card.code = f.code.checked;
        card.priority = f.priority.checked;
        var wasEdit = !!state.card;
        state.card = null;
        persist(wasEdit ? "Card saved." : "Card added.");
        draw();
        if (!wasEdit) focusForm("#card-form");
      } else if (f.id === "q-form") {
        var prompt = f.prompt.value.trim();
        if (!prompt) return UI.toast("Write the question first.");
        var existing = state.question ? deck.questions.filter(function (x) { return x.id === state.question; })[0] : null;
        var type = existing ? (existing.type === "input" ? "input" : "choice") : state.qType;
        var q = { id: existing ? existing.id : SH.decks.newId("q"), domain: f.domain.value, topic: f.topic.value.trim(), prompt: prompt, explanation: f.explanation.value.trim() };
        if (f.code.value.trim()) q.code = f.code.value.replace(/\s+$/, "");
        if (type === "choice") {
          var opts = [], correct = [];
          lines(f.options.value).forEach(function (l) {
            var star = /^\*\s*/.test(l);
            var text = l.replace(/^\*\s*/, "");
            if (!text) return;
            if (star) correct.push(opts.length);
            opts.push(text);
          });
          if (opts.length < 2) return UI.toast("Add at least two options.");
          if (!correct.length) return UI.toast("Mark the correct option with a * at the start of its line.");
          q.options = opts;
          q.answer = correct.length === 1 ? correct[0] : correct;
        } else {
          var acc = lines(f.accepted.value);
          if (!acc.length) return UI.toast("Add at least one accepted answer.");
          q.type = "input";
          q.answer = acc;
          if (f.caseSensitive.checked) q.caseSensitive = true;
          if (f.multiline.checked) q.multiline = true;
          if (f.anyOrder.checked) q.anyOrder = true;
        }
        if (existing) deck.questions[deck.questions.indexOf(existing)] = q;
        else deck.questions.unshift(q);
        var wasEditQ = !!state.question;
        state.question = null;
        persist(wasEditQ ? "Question saved." : "Question added.");
        draw();
        if (!wasEditQ) focusForm("#q-form");
      }
    });

    container.addEventListener("change", function (e) {
      if (e.target.name === "qtype") {
        state.qType = e.target.value;
        var holder = container.querySelector("#q-form");
        holder.outerHTML = questionForm();
      }
    });

    container.addEventListener("click", function (e) {
      var t = e.target;
      var el;
      if ((el = t.closest("[data-edit-card]"))) {
        state.card = el.getAttribute("data-edit-card");
        draw();
        focusForm("#card-form");
      } else if ((el = t.closest("[data-del-card]"))) {
        var cid = el.getAttribute("data-del-card");
        deck.cards = deck.cards.filter(function (x) { return x.id !== cid; });
        if (state.card === cid) state.card = null;
        persist("Card deleted.");
        draw();
      } else if ((el = t.closest("[data-edit-q]"))) {
        state.question = el.getAttribute("data-edit-q");
        draw();
        focusForm("#q-form");
      } else if ((el = t.closest("[data-del-q]"))) {
        var qid = el.getAttribute("data-del-q");
        deck.questions = deck.questions.filter(function (x) { return x.id !== qid; });
        if (state.question === qid) state.question = null;
        persist("Question deleted.");
        draw();
      } else if ((el = t.closest("[data-del-sec]"))) {
        var i = +el.getAttribute("data-del-sec");
        var gone = deck.domains[i];
        var used = deck.cards.concat(deck.questions).filter(function (x) { return x.domain === gone.id; }).length;
        if (used && !root.confirm("Move its " + used + " item(s) to \"" + deck.domains[i === 0 ? 1 : 0].name + "\" and remove \"" + gone.name + "\"?")) return;
        deck.domains.splice(i, 1);
        var to = deck.domains[0].id;
        deck.cards.concat(deck.questions).forEach(function (x) { if (x.domain === gone.id) x.domain = to; });
        persist("Section removed.");
        draw();
      } else if ((el = t.closest("[data-act]"))) {
        var a = el.getAttribute("data-act");
        if (a === "cancel-card") { state.card = null; draw(); }
        else if (a === "cancel-q") { state.question = null; draw(); }
        else if (a === "more-cards") { state.cardShown += PAGE; container.querySelector("#card-list").innerHTML = cardList(); }
        else if (a === "more-q") { state.qShown += PAGE; container.querySelector("#q-list").innerHTML = questionList(); }
        else if (a === "add-sec") {
          var n = deck.domains.length + 1;
          var nid = "s" + n;
          while (deck.domains.some(function (d) { return d.id === nid; })) nid = "s" + ++n;
          deck.domains.push({ id: nid, name: "New section" });
          persist();
          draw();
        } else if (a === "bulk") {
          var dom = container.querySelector("#bulk-domain").value;
          var added = 0;
          lines(container.querySelector("#bulk-text").value).forEach(function (l) {
            var parts = l.split(/\s*\|\s*|\t|\s*::\s*/);
            if (parts.length < 2) return;
            var front = parts.shift().trim(), back = parts.join(" | ").trim();
            if (!front || !back) return;
            deck.cards.unshift({ id: SH.decks.newId("c"), domain: dom, front: front, back: back });
            added++;
          });
          if (!added) return UI.toast("No lines had a separator (|, tab or ::).");
          persist(U.plural(added, "card") + " added.");
          draw();
        } else if (a === "export") {
          UI.download(deck.name.replace(/[^\w-]+/g, "-").toLowerCase() + ".deck.json", SH.decks.exportJson(deck.id));
        } else if (a === "delete") {
          if (root.confirm("Delete \"" + deck.name + "\" and its progress? This can't be undone.")) {
            SH.decks.remove(deck.id);
            UI.toast("Deck deleted.");
            ctx.navigate("#/");
          }
        }
      }
    });

    draw();
  }

  SH.views = SH.views || {};
  SH.views.editor = { render: render };
})(window);
