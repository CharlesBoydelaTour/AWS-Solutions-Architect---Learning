// decks.js — your own decks: created by hand or generated from an exam-objectives
// document. Saved in this browser (localStorage) and merged into the catalog so they
// work exactly like the built-in courses (flashcards, quizzes, grading, progress).
//
// Deck shape:
// {
//   id: "my-…", name, code, summary, target (passing %, default 75),
//   domains:   [ { id, name, weight? } ],
//   cards:     [ { id, domain, topic?, front, back, code?, priority? } ],
//   questions: [ { id, domain, topic?, prompt, code?, options, answer, explanation }        // multiple choice
//              | { id, type: "input", domain, prompt, code?, answer: [..], caseSensitive?, multiline?, anyOrder?, explanation } ],
//   source?: { kind: "objectives", title }, created, updated
// }
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;

  var KEY = "studyhub/decks/v1";
  var GROUP = {
    id: "custom",
    title: "My Decks",
    blurb: "Decks you built yourself or generated from an exam-objectives document. Saved in this browser.",
  };
  var VENDOR = "My decks";

  var backend = null;
  try {
    backend = root.localStorage;
  } catch (e) {
    backend = null;
  }
  var memory = { decks: {} };
  var cache = null;

  function readAll() {
    if (cache) return cache;
    cache = { decks: {} };
    try {
      var raw = backend && backend.getItem(KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.decks) cache = parsed;
      } else if (!backend) {
        cache = memory;
      }
    } catch (e) {
      /* unreadable — start empty */
    }
    return cache;
  }

  function writeAll() {
    if (!backend) {
      memory = cache;
      return true;
    }
    try {
      backend.setItem(KEY, JSON.stringify(cache));
      return true;
    } catch (e) {
      SH.ui && SH.ui.toast("Couldn't save — browser storage is full or blocked.");
      return false;
    }
  }

  function newId(prefix) {
    return (prefix || "id") + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function list() {
    var all = readAll().decks;
    return Object.keys(all)
      .map(function (k) { return all[k]; })
      .sort(function (a, b) { return (b.updated || "") < (a.updated || "") ? -1 : 1; });
  }

  function get(id) {
    return readAll().decks[id] || null;
  }

  function blank(name) {
    return {
      id: newId("my"),
      name: name || "Untitled deck",
      code: "",
      summary: "",
      target: 75,
      domains: [{ id: "general", name: "General" }],
      cards: [],
      questions: [],
      created: new Date().toISOString(),
    };
  }

  // Give every item a stable id so editing its text keeps its progress.
  function ensureIds(deck) {
    (deck.cards || []).forEach(function (c) {
      if (!c.id) c.id = newId("c");
    });
    (deck.questions || []).forEach(function (q) {
      if (!q.id) q.id = newId("q");
    });
    (deck.domains || []).forEach(function (d, i) {
      if (!d.id) d.id = "s" + (i + 1);
    });
  }

  function save(deck) {
    if (!deck.domains || !deck.domains.length) deck.domains = [{ id: "general", name: "General" }];
    ensureIds(deck);
    deck.updated = new Date().toISOString();
    readAll().decks[deck.id] = deck;
    var ok = writeAll();
    syncCatalog();
    return ok;
  }

  function remove(id) {
    delete readAll().decks[id];
    writeAll();
    if (SH.store) SH.store.resetCert(id);
    syncCatalog();
  }

  // Catalog entry used by every view (cert page, flashcards, quiz, grading).
  function toCert(deck) {
    return {
      id: deck.id,
      custom: true,
      group: GROUP.id,
      tier: null,
      vendor: VENDOR,
      code: deck.code || "Custom",
      name: deck.name,
      summary:
        deck.summary ||
        U.plural((deck.cards || []).length, "card") + " · " + U.plural((deck.questions || []).length, "question"),
      exam: { target: Number(deck.target) || 75, format: deck.source ? "Generated from " + deck.source.title : "Custom deck" },
      domainLabel: "section",
      domains: deck.domains.map(function (d) {
        var o = { id: d.id, name: d.name };
        if (Number(d.weight) > 0) o.weight = Number(d.weight);
        return o;
      }),
    };
  }

  function syncCatalog() {
    var cat = SH.catalog;
    if (!cat) return;
    cat.certs = cat.certs.filter(function (c) { return !c.custom; });
    cat.groups = cat.groups.filter(function (g) { return g.id !== GROUP.id; });
    var decks = list();
    if (!decks.length) return;
    cat.groups.unshift(GROUP);
    cat.certs = decks.map(toCert).concat(cat.certs);
  }

  // Raw content in the same format as data/certs/*.js, for StudyHub.library.normalize.
  function content(id) {
    var d = get(id);
    return d ? { cards: d.cards || [], questions: d.questions || [] } : { cards: [], questions: [] };
  }

  // ---- Import / export --------------------------------------------------------
  function exportJson(id) {
    var d = get(id);
    return JSON.stringify({ format: "studyhub-deck", version: 1, deck: d }, null, 2);
  }

  // Accepts a deck export, or a bare { name?, domains?, cards, questions } object.
  function importJson(text) {
    var parsed = JSON.parse(text);
    var d = parsed && parsed.format === "studyhub-deck" ? parsed.deck : parsed;
    if (!d || typeof d !== "object" || (!Array.isArray(d.cards) && !Array.isArray(d.questions))) {
      throw new Error("That file doesn't look like a Study Hub deck.");
    }
    var deck = blank(d.name || "Imported deck");
    ["code", "summary", "target", "source"].forEach(function (k) {
      if (d[k] !== undefined) deck[k] = d[k];
    });
    if (Array.isArray(d.domains) && d.domains.length) deck.domains = d.domains;
    deck.cards = Array.isArray(d.cards) ? d.cards : [];
    deck.questions = Array.isArray(d.questions) ? d.questions : [];
    // Domains referenced by items but missing from the list are added.
    var known = {};
    deck.domains.forEach(function (x) { known[x.id] = true; });
    deck.cards.concat(deck.questions).forEach(function (it) {
      if (!it.domain) it.domain = deck.domains[0].id;
      if (!known[it.domain]) {
        known[it.domain] = true;
        deck.domains.push({ id: it.domain, name: it.domain });
      }
    });
    save(deck);
    return deck;
  }

  SH.decks = {
    VENDOR: VENDOR,
    list: list,
    get: get,
    blank: blank,
    save: save,
    remove: remove,
    content: content,
    newId: newId,
    exportJson: exportJson,
    importJson: importJson,
    syncCatalog: syncCatalog,
    all: function () { return readAll(); },
    replaceAll: function (doc) {
      if (!doc || typeof doc.decks !== "object") return;
      cache = { decks: doc.decks };
      writeAll();
      syncCatalog();
    },
  };

  syncCatalog();
})(window);
