// util.js — small, dependency-free helpers shared by every module.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});

  var ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return ESC[ch];
    });
  }

  // FNV-1a 32-bit hash → short base36 string. Used to derive stable ids for
  // cards/questions that don't declare one.
  function hash(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36);
  }

  // Fisher–Yates on a copy. `rng` is injectable for deterministic tests.
  function shuffle(list, rng) {
    var r = rng || Math.random;
    var out = list.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  // Local calendar day as "YYYY-MM-DD". Spaced repetition works in whole days.
  function dayKey(date) {
    var d = date || new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function parseDay(key) {
    var p = String(key).split("-");
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }

  function addDays(key, n) {
    var d = parseDay(key);
    d.setDate(d.getDate() + n);
    return dayKey(d);
  }

  function pct(part, whole) {
    return whole ? Math.round((part / whole) * 100) : 0;
  }

  function plural(n, one, many) {
    return n + " " + (n === 1 ? one : many || one + "s");
  }

  function relativeDay(key, today) {
    if (!key) return "never";
    var t = today || dayKey();
    var diff = Math.round((parseDay(t) - parseDay(key)) / 86400000);
    if (diff <= 0) return "today";
    if (diff === 1) return "yesterday";
    if (diff < 30) return diff + " days ago";
    return key;
  }

  function debounce(fn, ms) {
    var t;
    return function () {
      var args = arguments;
      clearTimeout(t);
      t = setTimeout(function () {
        fn.apply(null, args);
      }, ms);
    };
  }

  // Normalize a typed answer so formatting differences don't count as mistakes:
  // whitespace runs collapse, spaces next to punctuation are dropped, quote
  // styles are unified, a trailing semicolon is optional, and (unless
  // caseSensitive) letter case is ignored.
  function normalizeAnswer(text, caseSensitive) {
    var s = String(text == null ? "" : text)
      .replace(/\r\n?/g, "\n")
      .replace(/[\u2018\u2019\u201c\u201d"`]/g, "'")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\s*([()\[\]{},;:=+*\/<>!&|%.])\s*/g, "$1")
      .replace(/;+$/, "");
    return caseSensitive ? s : s.toLowerCase();
  }

  // With anyOrder (command-line questions), the first word — the command —
  // stays put and the remaining words (flags, values, targets) may come in any
  // order: "nmap -p- -sV 10.0.0.5" equals "nmap -sV -p- 10.0.0.5". A leading
  // "sudo" is ignored. The text is split into words before normalizing (a
  // quoted string counts as one word), so "/query /v" or "samples/ rules.yar"
  // aren't glued together by the punctuation rule above.
  function orderKey(text, caseSensitive) {
    var s = String(text == null ? "" : text)
      .replace(/[\u2018\u2019\u201c\u201d"`]/g, "'")
      .replace(/\s+/g, " ")
      .trim();
    var words = (s.match(/(?:[^\s']+|'[^']*')+/g) || [])
      .map(function (w) { return normalizeAnswer(w, caseSensitive); })
      .filter(Boolean);
    if (words[0] === "sudo" && words.length > 1) words.shift();
    return words.length ? [words[0]].concat(words.slice(1).sort()).join(" ") : "";
  }

  // True when `given` matches any accepted answer after normalization.
  function matchAnswer(given, accepted, caseSensitive, anyOrder) {
    var key = anyOrder ? orderKey : normalizeAnswer;
    var g = key(given, caseSensitive);
    if (!g) return false;
    return accepted.some(function (a) {
      return key(a, caseSensitive) === g;
    });
  }

  SH.util = {
    normalizeAnswer: normalizeAnswer,
    matchAnswer: matchAnswer,
    escapeHtml: escapeHtml,
    hash: hash,
    shuffle: shuffle,
    dayKey: dayKey,
    parseDay: parseDay,
    addDays: addDays,
    pct: pct,
    plural: plural,
    relativeDay: relativeDay,
    debounce: debounce,
  };
})(window);
