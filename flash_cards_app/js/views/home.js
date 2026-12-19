// home.js — the landing page: every certification, grouped, searchable.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;
  var UI = SH.ui;
  var esc = U.escapeHtml;

  var filterState = { query: "", vendor: "all" };

  function vendors(certs) {
    var list = [];
    certs.forEach(function (c) {
      if (list.indexOf(c.vendor) === -1) list.push(c.vendor);
    });
    return list;
  }

  function matches(cert) {
    if (filterState.vendor !== "all" && cert.vendor !== filterState.vendor) return false;
    var q = filterState.query.trim().toLowerCase();
    if (!q) return true;
    var hay = [cert.name, cert.code, cert.vendor, cert.tier, cert.summary]
      .concat(cert.domains.map(function (d) { return d.name; }))
      .join(" ")
      .toLowerCase();
    return q.split(/\s+/).every(function (w) { return hay.indexOf(w) !== -1; });
  }

  function progressLine(cert) {
    if (SH.library.isPlanned(cert)) {
      return '<div class="tile-foot"><span class="pill soon">Coming soon</span><span class="tile-go" aria-hidden="true">→</span></div>';
    }
    var rec = SH.store.peek(cert.id);
    var s = rec && rec.summary;
    if (!s || !s.cards) {
      return '<div class="tile-foot"><span class="muted">' + UI_domains(cert) + "</span><span class=\"tile-go\" aria-hidden=\"true\">→</span></div>";
    }
    var p = U.pct(s.mastered || 0, s.cards);
    return (
      '<div class="tile-progress">' + UI.meter(p) +
      '<div class="tile-foot"><span>' + p + "% mastered</span>" +
      '<span class="muted">' + esc(U.relativeDay(s.lastVisited)) + "</span></div></div>"
    );
  }

  function UI_domains(cert) {
    return U.plural(cert.domains.length, cert.domainLabel || "domain");
  }

  function tile(cert) {
    return (
      '<a class="tile ' + UI.vendorClass(cert.vendor) + (SH.library.isPlanned(cert) ? " planned" : "") + '" href="' + UI.href(["cert", cert.id]) + '">' +
      '<div class="tile-top"><span class="badge">' + esc(cert.vendor) + "</span>" +
      '<span class="code">' + esc(cert.code) + "</span></div>" +
      (SH.celebrate && SH.celebrate.passed(cert.id) ? '<span class="passed-pill" title="Passed in practice">🎓 Passed</span>' : "") +
      (cert.stackRole ? '<span class="stack-role ' + (cert.stackRole === "core" ? "core" : "focus") + '">' + (cert.stackRole === "core" ? "Core · required" : "Concentration") + "</span>" : "") +
      '<h3 class="tile-name">' + esc(cert.name) + "</h3>" +
      '<p class="tile-sum">' + esc(cert.summary) + "</p>" +
      progressLine(cert) +
      "</a>"
    );
  }

  function recentStrip(certs) {
    var recent = certs
      .map(function (c) { return { cert: c, rec: SH.store.peek(c.id) }; })
      .filter(function (x) { return x.rec && x.rec.summary && x.rec.summary.lastVisited; })
      .sort(function (a, b) { return a.rec.summary.lastVisited < b.rec.summary.lastVisited ? 1 : -1; })
      .slice(0, 3);
    if (!recent.length) return "";
    return (
      '<section class="recent" aria-labelledby="recent-h"><h2 id="recent-h" class="section-label">Continue studying</h2>' +
      '<div class="recent-row">' +
      recent
        .map(function (x) {
          var s = x.rec.summary;
          var p = U.pct(s.mastered || 0, s.cards || 0);
          return (
            '<a class="recent-item ' + UI.vendorClass(x.cert.vendor) + '" href="' + UI.href(["cert", x.cert.id]) + '">' +
            '<span class="dot" aria-hidden="true"></span>' +
            '<span class="recent-text"><strong>' + esc(x.cert.name) + "</strong>" +
            '<span class="muted">' + esc(x.cert.code) + " · " + p + "% mastered</span></span>" +
            '<span class="tile-go" aria-hidden="true">→</span></a>'
          );
        })
        .join("") +
      "</div></section>"
    );
  }

  function groupsHtml(cat) {
    var html = "";
    var shown = 0;
    cat.groups.forEach(function (g) {
      var inGroup = cat.certs.filter(function (c) {
        return (c.group === g.id || (c.alsoIn || []).indexOf(g.id) !== -1) && matches(c);
      });
      if (!inGroup.length) return;
      shown += inGroup.length;
      html += '<section class="group" aria-labelledby="g-' + g.id + '">';
      html += '<header class="group-head"><h2 id="g-' + g.id + '">' + esc(g.title) + "</h2>";
      html += '<p class="muted">' + esc(g.blurb) + "</p></header>";
      (g.tiers || [null]).forEach(function (tier) {
        // Stack groups (g.byStack) file each course under its stack's name, core first.
        var certs = inGroup.filter(function (c) {
          if (!tier) return true;
          if (g.byStack) { var st = SH.library.stackOf(c); return !!st && st.name === tier; }
          return c.tier === tier;
        });
        if (g.byStack) certs.sort(function (a, b) { return (a.stackRole === "core" ? 0 : 1) - (b.stackRole === "core" ? 0 : 1); });
        if (!certs.length) return;
        if (tier) html += '<h3 class="tier">' + esc(tier) + "</h3>";
        var stHead = g.byStack && tier ? SH.library.stacks().filter(function (s) { return s.name === tier; })[0] : null;
        if (stHead && stHead.rule) html += '<p class="muted small stack-rule">' + esc(stHead.rule) + "</p>";
        html += '<div class="grid">' + certs.map(tile).join("") + "</div>";
      });
      html += "</section>";
    });
    if (!shown) {
      html =
        '<div class="state"><p>No certifications match “' + esc(filterState.query) + "”.</p>" +
        '<button class="btn" type="button" data-action="clear">Clear search</button></div>';
    }
    return html;
  }

  function render(container) {
    var cat = SH.library.catalog();
    UI.setTitle("");

    var chips = ["all"].concat(vendors(cat.certs));
    container.innerHTML =
      '<div class="home">' +
      '<section class="hero">' +
      '<h1>What are you studying today?</h1>' +
      '<p class="lede">Pick a certification to open its flashcards and practice questions. ' +
      "Progress is saved in this browser — nothing leaves your machine.</p>" +
      '<div class="toolbar">' +
      '<label class="search"><span class="visually-hidden">Search certifications</span>' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 3a7.5 7.5 0 0 1 5.9 12.1l4.2 4.2-1.4 1.4-4.2-4.2A7.5 7.5 0 1 1 10.5 3Zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11Z"/></svg>' +
      '<input id="cert-search" type="search" placeholder="Search by name, code or topic…" autocomplete="off" value="' + esc(filterState.query) + '"></label>' +
      '<div class="chips" role="group" aria-label="Filter by vendor">' +
      chips
        .map(function (v) {
          return (
            '<button type="button" class="chip" data-vendor="' + esc(v) + '" aria-pressed="' + (filterState.vendor === v) + '">' +
            esc(v === "all" ? "All" : v) + "</button>"
          );
        })
        .join("") +
      "</div></div>" +
      '<p class="hero-meta muted">' + cat.certs.length + " courses · flashcards with spaced repetition · multiple-choice practice</p>" +
      "</section>" +
      recentStrip(cat.certs) +
      '<section class="make-deck" aria-labelledby="md-h"><h2 id="md-h" class="section-label">Build your own</h2>' +
      '<div class="make-row">' +
      '<a class="make-item" href="#/decks/generate"><span class="mi-icon" aria-hidden="true">⇪</span><span><strong>Generate from exam objectives</strong>' +
      '<span class="muted small">Upload or link an objectives PDF (A+, Security+, any exam) and get a deck.</span></span></a>' +
      '<a class="make-item" href="#/decks/new"><span class="mi-icon" aria-hidden="true">＋</span><span><strong>Create a custom deck</strong>' +
      '<span class="muted small">Write your own flashcards, multiple-choice and typed questions.</span></span></a>' +
      '<button class="make-item" type="button" data-action="import-deck"><span class="mi-icon" aria-hidden="true">⤓</span><span><strong>Import a deck</strong>' +
      '<span class="muted small">Open a .deck.json file someone shared with you.</span></span></button>' +
      '<input id="import-deck-file" type="file" accept="application/json,.json" hidden>' +
      "</div></section>" +
      '<div id="groups">' + groupsHtml(cat) + "</div>" +
      '<footer class="page-foot">' +
      '<div class="foot-actions">' +
      '<button class="link" type="button" data-action="export">Export progress</button>' +
      '<button class="link" type="button" data-action="import">Import progress</button>' +
      '<input id="import-file" type="file" accept="application/json,.json" hidden>' +
      "</div>" +
      '<p class="muted small">Exam details reflect the vendors’ published exam guides at the time of writing — always confirm current objectives on the official certification page.</p>' +
      "</footer></div>";

    var groupsEl = container.querySelector("#groups");
    var search = container.querySelector("#cert-search");

    function refresh() {
      groupsEl.innerHTML = groupsHtml(cat);
    }

    search.addEventListener(
      "input",
      U.debounce(function () {
        filterState.query = search.value;
        refresh();
      }, 80)
    );

    container.addEventListener("click", function (e) {
      var chip = e.target.closest("[data-vendor]");
      if (chip) {
        filterState.vendor = chip.getAttribute("data-vendor");
        container.querySelectorAll("[data-vendor]").forEach(function (b) {
          b.setAttribute("aria-pressed", String(b === chip));
        });
        refresh();
        return;
      }
      var action = e.target.closest("[data-action]");
      if (!action) return;
      var a = action.getAttribute("data-action");
      if (a === "clear") {
        filterState.query = "";
        filterState.vendor = "all";
        SH.app.rerender();
      } else if (a === "export") {
        UI.download("cert-study-hub-progress-" + U.dayKey() + ".json", SH.store.exportJson());
      } else if (a === "import") {
        container.querySelector("#import-file").click();
      } else if (a === "import-deck") {
        container.querySelector("#import-deck-file").click();
      }
    });

    container.querySelector("#import-file").addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          SH.store.importJson(String(reader.result));
          UI.toast("Progress imported.");
          SH.app.rerender();
        } catch (err) {
          UI.toast(err.message || "Import failed.");
        }
      };
      reader.readAsText(file);
    });

    container.querySelector("#import-deck-file").addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var deck = SH.decks.importJson(String(reader.result));
          UI.toast("Imported “" + deck.name + "”.");
          SH.app.navigate(UI.href(["cert", deck.id]));
        } catch (err) {
          UI.toast(err.message || "Import failed.");
        }
      };
      reader.readAsText(file);
    });

    // Keyboard: "/" focuses search.
    return UI.onKeys(function (e) {
      if (e.key === "/") {
        e.preventDefault();
        search.focus();
      }
    });
  }

  SH.views = SH.views || {};
  SH.views.home = { render: render };
})(window);
