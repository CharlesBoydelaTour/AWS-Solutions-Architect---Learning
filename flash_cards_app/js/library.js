// library.js — certification catalog lookup, lazy content loading, validation.
//
// data/catalog.js describes every certification (metadata + domains).
// Each certification's study content lives in its own file under data/certs/
// and is only loaded when that certification is opened. A content file calls:
//
//   StudyHub.library.register("aws-saa-c03", { cards: [...], questions: [...] });
//
// Card:     { id?, domain, topic?, front, back, priority? }
// Card:     add `code: true` to show the back in a monospace code style.
// Cards and questions may carry `diagram` (network/architecture drawing):
//   { nodes: [{ id, kind, label?, x, y }], links?: [{ a, b, label?, style? }], zones?: [...] }
//   — see js/diagram.js for the kinds and styles.
// Question (multiple choice):
//   { id?, domain, topic?, prompt, code?, options: [...], answer: 1 | [0, 2], explanation }
//   - `answer` is a zero-based index (or an array of indices for "choose two").
// Question (typed answer — commands, keywords, code):
//   { type: "input", domain, topic?, prompt, code?, answer: "x" | ["x", "y"],
//     multiline?, caseSensitive?, anyOrder?, placeholder?, explanation }
//   - `answer` lists every accepted answer; matching ignores whitespace and
//     quote-style differences (see StudyHub.util.normalizeAnswer).
//   - `anyOrder: true` (CLI questions) keeps the first word fixed and accepts
//     the remaining flags/arguments in any order; a leading sudo is ignored.
// Question (coding problem — self-graded against a reference solution):
//   { type: "problem", domain, topic?, level: beginner|intermediate|advanced,
//     prompt, starter?, examples?: [..], hint?, solution, checks?: [..], explanation }
//   - `starter` pre-fills the editor; `checks` lists what a correct solution
//     must do and is shown with the reference `solution` for self-grading.
//   - Problems are practiced from the "Coding problems" panel, not quizzes.
//   - `code` is optional context shown above the input, e.g. a snippet with ____.
//   - `domain` is always a domain id from the catalog entry.
//   - `id` is optional; when absent a stable id is derived from the text, so
//     editing a card's text resets its progress.
//
// Everything works from file:// — content is loaded with classic <script> tags.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;

  var LEVELS = ["beginner", "intermediate", "advanced"];
  var registered = {}; // certId -> raw content
  var normalized = {}; // certId -> { cards, questions, issues }
  var pending = {}; // certId -> Promise

  function catalog() {
    return SH.catalog || { groups: [], certs: [] };
  }

  function getCert(certId) {
    var list = catalog().certs;
    for (var i = 0; i < list.length; i++) if (list[i].id === certId) return list[i];
    return null;
  }

  function domainName(cert, domainId) {
    for (var i = 0; i < cert.domains.length; i++) {
      if (cert.domains[i].id === domainId) return cert.domains[i].name;
    }
    return domainId;
  }

  // A catalog entry without a content file yet (status: "planned").
  function isPlanned(cert) {
    if (cert.custom) return false;
    return cert.status === "planned" || !cert.file;
  }

  function register(certId, content) {
    registered[certId] = content || {};
    delete normalized[certId];
  }

  function nonEmpty(s) {
    return typeof s === "string" && s.trim().length > 0;
  }

  // Validate + normalize raw content against the catalog entry.
  function normalize(cert, raw) {
    var issues = [];
    var domainIds = {};
    cert.domains.forEach(function (d) {
      domainIds[d.id] = true;
    });
    var seen = {};

    function uniqueId(prefix, item, text) {
      var id = nonEmpty(item.id) ? item.id : prefix + "-" + item.domain + "-" + U.hash(text);
      if (seen[id]) {
        issues.push("Duplicate id \"" + id + "\" — later copy skipped.");
        return null;
      }
      seen[id] = true;
      return id;
    }

    var cards = [];
    (raw.cards || []).forEach(function (c, i) {
      if (!c || !nonEmpty(c.front) || !nonEmpty(c.back) || !domainIds[c.domain]) {
        issues.push("Card #" + (i + 1) + " is missing front/back or has an unknown domain.");
        return;
      }
      var id = uniqueId("c", c, c.front);
      if (!id) return;
      cards.push({
        id: id,
        domain: c.domain,
        topic: nonEmpty(c.topic) ? c.topic : "",
        front: c.front,
        back: c.back,
        priority: !!c.priority,
        code: !!c.code,
        diagram: diagramOf(c, "Card #" + (i + 1)),
      });
    });

    function diagramOf(x, label) {
      if (!x.diagram) return null;
      var bad = SH.diagram ? SH.diagram.check(x.diagram) : [];
      if (bad.length) { issues.push(label + " has a broken diagram: " + bad[0]); return null; }
      return x.diagram;
    }

    var questions = [];
    (raw.questions || []).forEach(function (q, i) {
      if (!q || !nonEmpty(q.prompt) || !domainIds[q.domain]) {
        issues.push("Question #" + (i + 1) + " is missing a prompt or has an unknown domain.");
        return;
      }
      var base = {
        domain: q.domain,
        topic: nonEmpty(q.topic) ? q.topic : "",
        prompt: q.prompt,
        explanation: nonEmpty(q.explanation) ? q.explanation : "",
        diagram: diagramOf(q, "Question #" + (i + 1)),
      };

      if (q.type === "problem") {
        // Coding problem: written in an editor, compared with a reference
        // solution and self-graded (the browser can't run the language).
        if (!nonEmpty(q.solution)) {
          issues.push("Question #" + (i + 1) + " (problem) has no reference solution.");
          return;
        }
        var pid = uniqueId("q", q, q.prompt + (q.starter || ""));
        if (!pid) return;
        var strings = function (v) { return (Array.isArray(v) ? v : []).filter(nonEmpty); };
        questions.push(
          Object.assign(base, {
            id: pid,
            type: "problem",
            level: LEVELS.indexOf(q.level) !== -1 ? q.level : "beginner",
            starter: nonEmpty(q.starter) ? q.starter : "",
            examples: strings(q.examples),
            hint: nonEmpty(q.hint) ? q.hint : "",
            solution: q.solution,
            checks: strings(q.checks),
          })
        );
        return;
      }

      if (q.type === "input") {
        // Typed answer: a command, keyword or line of code.
        var accepted = (Array.isArray(q.answer) ? q.answer : [q.answer]).filter(nonEmpty);
        if (!accepted.length) {
          issues.push("Question #" + (i + 1) + " (typed) has no accepted answer.");
          return;
        }
        var tid = uniqueId("q", q, q.prompt + (q.code || ""));
        if (!tid) return;
        questions.push(
          Object.assign(base, {
            id: tid,
            type: "input",
            code: nonEmpty(q.code) ? q.code : "",
            accepted: accepted,
            multiline: !!q.multiline,
            caseSensitive: !!q.caseSensitive,
            anyOrder: !!q.anyOrder,
            placeholder: nonEmpty(q.placeholder) ? q.placeholder : "",
          })
        );
        return;
      }

      var answers = Array.isArray(q.answer) ? q.answer.slice() : [q.answer];
      var okOptions = Array.isArray(q.options) && q.options.length >= 2 && q.options.every(nonEmpty);
      var okAnswers =
        okOptions &&
        answers.length >= 1 &&
        answers.every(function (a) {
          return typeof a === "number" && a >= 0 && a < q.options.length && a % 1 === 0;
        });
      if (!okAnswers) {
        issues.push("Question #" + (i + 1) + " has malformed options or answer.");
        return;
      }
      var id = uniqueId("q", q, q.prompt);
      if (!id) return;
      questions.push(
        Object.assign(base, {
          id: id,
          type: "choice",
          code: nonEmpty(q.code) ? q.code : "",
          options: q.options.slice(),
          answer: answers.sort(function (a, b) {
            return a - b;
          }),
          multi: answers.length > 1,
        })
      );
    });

    return { cards: cards, questions: questions, issues: issues };
  }

  function injectScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = function () {
        resolve();
      };
      s.onerror = function () {
        reject(new Error("Could not load " + src));
      };
      document.head.appendChild(s);
    });
  }

  // Resolve to { cert, cards, questions, issues } for a certification.
  function load(certId) {
    var cert = getCert(certId);
    if (!cert) return Promise.reject(new Error("Unknown certification: " + certId));
    if (isPlanned(cert)) {
      return Promise.reject(new Error(cert.name + " doesn't have study content yet."));
    }
    if (cert.custom) {
      // Your own decks are editable, so normalize fresh from storage every time.
      return Promise.resolve(withCert(cert, normalize(cert, SH.decks.content(certId))));
    }
    if (normalized[certId]) return Promise.resolve(withCert(cert, normalized[certId]));

    var ready = registered[certId]
      ? Promise.resolve()
      : pending[certId] || (pending[certId] = injectScript(cert.file));

    return ready.then(function () {
      delete pending[certId];
      if (!registered[certId]) {
        throw new Error(cert.file + " loaded but did not register content for " + certId + ".");
      }
      normalized[certId] = normalize(cert, registered[certId]);
      if (normalized[certId].issues.length && root.console) {
        console.warn("[StudyHub] " + certId + ":", normalized[certId].issues);
      }
      return withCert(cert, normalized[certId]);
    });
  }

  function withCert(cert, content) {
    return { cert: cert, cards: content.cards, questions: content.questions, issues: content.issues };
  }

  // Certification stacks (e.g. CCNP Security = core exam + one concentration).
  function stacks() {
    return (catalog().stacks || []).slice();
  }
  function stackOf(cert) {
    return cert && cert.stack ? stacks().filter(function (s) { return s.id === cert.stack; })[0] || null : null;
  }
  function stackMembers(stackId) {
    return catalog().certs.filter(function (c) { return c.stack === stackId; });
  }

  SH.library = {
    stacks: stacks,
    stackOf: stackOf,
    stackMembers: stackMembers,
    catalog: catalog,
    getCert: getCert,
    domainName: domainName,
    register: register,
    isPlanned: isPlanned,
    normalize: normalize,
    load: load,
    LEVELS: LEVELS,
  };
})(window);
