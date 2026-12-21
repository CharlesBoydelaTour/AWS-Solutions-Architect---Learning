// store.js — progress persistence (localStorage, with an in-memory fallback).
//
// Shape (one JSON document under STORAGE_KEY):
// {
//   version: 2,
//   prefs:   { theme: "light" | "dark" | undefined },
//   certs: {
//     [certId]: {
//       cards:     { [cardId]: { box, due, seen, right, wrong, last } },
//       questions: { [questionId]: { seen, right, lastCorrect, last } },
//       sessions:  [ { type: "cards" | "quiz" | "problems", day, total, correct, domain } ],  // newest last
//       summary:   { cards, questions, mastered, lastVisited }  // cached for the home page
//     }
//   }
// }
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;

  var STORAGE_KEY = "studyhub/progress/v2";
  var LEGACY_SAA_KEY = "saa-c03-flashcards/progress/v1";
  var MAX_SESSIONS = 50;

  var backend = null;
  try {
    backend = root.localStorage;
    var probe = STORAGE_KEY + "/probe";
    backend.setItem(probe, "1");
    backend.removeItem(probe);
  } catch (e) {
    backend = null;
  }

  var data = null;
  var lastError = null;

  function empty() {
    return { version: 2, prefs: {}, certs: {} };
  }

  function load() {
    if (data) return data;
    data = empty();
    if (!backend) {
      lastError = "unavailable";
      return data;
    }
    try {
      var raw = backend.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.certs) {
          data = parsed;
          data.prefs = data.prefs || {};
        }
      }
    } catch (e) {
      lastError = "corrupt";
    }
    migrateLegacySaa();
    return data;
  }

  function save() {
    if (!backend) return false;
    try {
      backend.setItem(STORAGE_KEY, JSON.stringify(data));
      lastError = null;
      return true;
    } catch (e) {
      lastError = "save";
      return false;
    }
  }

  // One-time import of progress from the original single-deck SAA-C03 app.
  function migrateLegacySaa() {
    if (!backend || data.certs["aws-saa-c03"]) return;
    try {
      var raw = backend.getItem(LEGACY_SAA_KEY);
      if (!raw) return;
      var old = JSON.parse(raw);
      var cards = {};
      Object.keys((old && old.cards) || {}).forEach(function (id) {
        var e = old.cards[id];
        if (!e || !e.lastReviewed) return;
        var box = Math.max(1, Math.min(5, e.box | 0));
        var last = U.dayKey(new Date(e.lastReviewed));
        cards[id] = {
          box: box,
          due: U.addDays(last, SH.scheduler.INTERVAL_DAYS[box]),
          seen: 1,
          right: 0,
          wrong: 0,
          last: last,
        };
      });
      if (Object.keys(cards).length) {
        cert("aws-saa-c03").cards = cards;
        save();
      }
    } catch (e) {
      /* legacy data unreadable — ignore */
    }
  }

  function cert(certId) {
    load();
    var c = data.certs[certId];
    if (!c) {
      c = data.certs[certId] = { cards: {}, questions: {}, sessions: [], summary: {} };
    }
    c.cards = c.cards || {};
    c.questions = c.questions || {};
    c.sessions = c.sessions || [];
    c.summary = c.summary || {};
    return c;
  }

  function peek(certId) {
    load();
    return data.certs[certId] || null;
  }

  function gradeCard(certId, cardId, correct) {
    var c = cert(certId);
    c.cards[cardId] = SH.scheduler.grade(c.cards[cardId], correct, U.dayKey());
    save();
    return c.cards[cardId];
  }

  function answerQuestion(certId, questionId, correct) {
    var c = cert(certId);
    var prev = c.questions[questionId] || { seen: 0, right: 0 };
    c.questions[questionId] = {
      seen: prev.seen + 1,
      right: prev.right + (correct ? 1 : 0),
      lastCorrect: !!correct,
      last: U.dayKey(),
    };
    save();
  }

  // Self-grading for typed answers: turn the most recent wrong answer into a correct one.
  function amendAnswer(certId, questionId) {
    var c = cert(certId);
    var r = c.questions[questionId];
    if (!r || r.lastCorrect) return;
    r.right += 1;
    r.lastCorrect = true;
    save();
  }

  function addSession(certId, session) {
    var c = cert(certId);
    session.day = session.day || U.dayKey();
    c.sessions.push(session);
    if (c.sessions.length > MAX_SESSIONS) c.sessions.splice(0, c.sessions.length - MAX_SESSIONS);
    save();
  }

  function setSummary(certId, summary) {
    var c = cert(certId);
    c.summary = Object.assign({}, c.summary, summary, { lastVisited: U.dayKey() });
    save();
  }

  function resetCert(certId) {
    load();
    delete data.certs[certId];
    save();
  }

  function exportJson() {
    load();
    var out = { exportedAt: new Date().toISOString(), progress: data };
    if (SH.decks && SH.decks.list().length) out.decks = SH.decks.all();
    return JSON.stringify(out, null, 2);
  }

  function importJson(text) {
    var parsed = JSON.parse(text);
    var incoming = parsed && parsed.progress ? parsed.progress : parsed;
    if (!incoming || typeof incoming !== "object" || !incoming.certs) {
      throw new Error("That file doesn't look like a Study Hub progress export.");
    }
    data = incoming;
    data.prefs = data.prefs || {};
    save();
    if (parsed.decks && SH.decks) SH.decks.replaceAll(parsed.decks);
  }

  function getPref(key) {
    return load().prefs[key];
  }

  function setPref(key, value) {
    load().prefs[key] = value;
    save();
  }

  SH.store = {
    STORAGE_KEY: STORAGE_KEY,
    load: load,
    cert: cert,
    peek: peek,
    gradeCard: gradeCard,
    answerQuestion: answerQuestion,
    amendAnswer: amendAnswer,
    addSession: addSession,
    setSummary: setSummary,
    resetCert: resetCert,
    exportJson: exportJson,
    importJson: importJson,
    getPref: getPref,
    setPref: setPref,
    isPersistent: function () {
      return !!backend;
    },
    lastError: function () {
      return lastError;
    },
    // Test hook: swap the storage backend and drop the cached document.
    _useBackend: function (b) {
      backend = b;
      data = null;
      lastError = null;
    },
  };
})(window);
