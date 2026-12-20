// app.js — hash router + theme toggle. The composition root.
//
// Routes:
//   #/                          home: all certifications
//   #/cert/:id?d=domain         certification overview
//   #/cert/:id/cards?d&mode&n   flashcard session
//   #/cert/:id/quiz?d&src&n&exam practice quiz (fmt=problem&lvl= for coding problems)
//   #/cert/:id/game[/race|/quest] arcade for language courses
//   #/cert/:id/tabletop         Dungeon Tabletop (every course)
//   #/decks/new                 create a custom deck
//   #/decks/:id/edit            edit a custom deck
//   #/decks/generate            generate a deck from an exam-objectives document
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var UI = SH.ui;

  var outlet;
  var teardown = null;

  function parse(hash) {
    var h = (hash || "").replace(/^#\/?/, "");
    var qi = h.indexOf("?");
    var path = qi === -1 ? h : h.slice(0, qi);
    var query = {};
    if (qi !== -1) {
      h.slice(qi + 1)
        .split("&")
        .forEach(function (pair) {
          if (!pair) return;
          var kv = pair.split("=");
          query[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || "");
        });
    }
    var parts = path.split("/").filter(Boolean).map(decodeURIComponent);
    return { parts: parts, query: query };
  }

  function resolve(route) {
    var p = route.parts;
    if (p[0] === "decks") {
      if (p[1] === "generate") return { view: SH.views.generate, params: [] };
      if (p[1] === "new") return { view: SH.views.editor, params: ["new"] };
      if (p[1] && p[2] === "edit") return { view: SH.views.editor, params: [p[1]] };
    }
    if (p[0] === "cert" && p[1]) {
      if (p[2] === "cards") return { view: SH.views.flashcards, params: [p[1]] };
      if (p[2] === "quiz") return { view: SH.views.quiz, params: [p[1]] };
      if (p[2] === "game") return { view: SH.views.game, params: [p[1], p[3] || ""] };
      if (p[2] === "tabletop") return { view: SH.views.tabletop, params: [p[1]] };
      return { view: SH.views.cert, params: [p[1]] };
    }
    return { view: SH.views.home, params: [] };
  }

  function navigate(hash, replace) {
    if (replace) {
      history.replaceState(null, "", hash);
      render({ keepScroll: true });
    } else if (location.hash === hash) {
      render();
    } else {
      location.hash = hash;
    }
  }

  function render(opts) {
    var o = opts || {};
    if (teardown) {
      try {
        teardown();
      } catch (e) {
        /* ignore */
      }
      teardown = null;
    }
    var route = parse(location.hash);
    var target = resolve(route);
    var scrollY = window.scrollY;

    // A fresh element per render: listeners attached by the previous view die with it.
    var view = document.createElement("div");
    view.className = "view";
    outlet.replaceChildren(view);

    teardown =
      target.view.render(view, {
        params: target.params,
        query: route.query,
        navigate: navigate,
      }) || null;

    if (o.keepScroll) {
      window.scrollTo(0, scrollY);
    } else {
      window.scrollTo(0, 0);
      UI.focusHeading(view);
    }
  }

  // ---- Theme ---------------------------------------------------------------
  function currentTheme() {
    return document.documentElement.getAttribute("data-theme") || "light";
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    var btn = document.getElementById("theme-toggle");
    if (btn) {
      btn.setAttribute("aria-label", theme === "dark" ? "Switch to light theme" : "Switch to dark theme");
      btn.setAttribute("aria-pressed", String(theme === "dark"));
    }
  }

  function initTheme() {
    var saved = SH.store.getPref("theme");
    var prefersDark = root.matchMedia && root.matchMedia("(prefers-color-scheme: dark)").matches;
    applyTheme(saved || (prefersDark ? "dark" : "light"));
    document.getElementById("theme-toggle").addEventListener("click", function () {
      var next = currentTheme() === "dark" ? "light" : "dark";
      applyTheme(next);
      SH.store.setPref("theme", next);
    });
  }

  function init() {
    outlet = document.getElementById("app");
    if (!outlet) return; // e.g. loaded by tests/test.html
    SH.store.load();
    initTheme();
    if (!SH.store.isPersistent()) {
      var banner = document.getElementById("storage-banner");
      if (banner) banner.hidden = false;
    }
    window.addEventListener("hashchange", function () {
      render();
    });
    render();
  }

  SH.app = {
    init: init,
    navigate: navigate,
    rerender: function () {
      render({ keepScroll: false });
    },
    _parse: parse,
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(window);
