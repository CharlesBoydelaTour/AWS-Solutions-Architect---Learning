// kit.js — shared pieces for the code-driven games:
//   SH.gameKit.console(el, opts)   a REPL-style code console (the only game controller)
//   SH.gameKit.profile(certId)     XP, level, coins and per-game saves (localStorage)
//   SH.gameKit.questions(content)  multiple-choice course questions as game challenges
//   SH.gameKit.sound               tiny WebAudio synth (no audio files)
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;
  var esc = U.escapeHtml;

  // ---------------------------------------------------------------- console
  // opts: { dialect, onRun(source) -> void, placeholder }
  function createConsole(el, opts) {
    var d = SH.lang.dialect(opts.dialect);
    el.classList.add("gc");
    el.innerHTML =
      '<div class="gc-log" role="log" aria-live="polite" aria-label="Console output"></div>' +
      '<div class="gc-row"><span class="gc-prompt" aria-hidden="true"></span>' +
      '<textarea class="gc-input" rows="1" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Type code to play"></textarea>' +
      '<button class="gc-run" type="button" aria-label="Run code">Run ⏎</button></div>';
    var log = el.querySelector(".gc-log");
    var input = el.querySelector(".gc-input");
    var promptEl = el.querySelector(".gc-prompt");
    var history = [], hpos = 0, draft = "";
    promptEl.textContent = d.prompt;
    input.placeholder = opts.placeholder || "";

    function grow() {
      input.rows = Math.min(8, Math.max(1, input.value.split("\n").length));
    }
    function print(text, cls) {
      var line = document.createElement("div");
      line.className = "gc-line" + (cls ? " " + cls : "");
      line.textContent = text;
      log.appendChild(line);
      while (log.childNodes.length > 200) log.removeChild(log.firstChild);
      log.scrollTop = log.scrollHeight;
      return line;
    }
    function printHtml(html, cls) {
      var line = document.createElement("div");
      line.className = "gc-line" + (cls ? " " + cls : "");
      line.innerHTML = html;
      log.appendChild(line);
      log.scrollTop = log.scrollHeight;
      return line;
    }
    // Does the code still need more lines? (open block / unbalanced brackets)
    function incomplete(src) {
      var depth = 0, inStr = null;
      for (var i = 0; i < src.length; i++) {
        var c = src[i];
        if (inStr) { if (c === "\\") i++; else if (c === inStr) inStr = null; continue; }
        if (c === '"' || c === "'") inStr = c;
        else if (c === "(" || c === "{" || c === "[") depth++;
        else if (c === ")" || c === "}" || c === "]") depth--;
      }
      if (depth > 0) return true;
      if (d.id === "bash") {
        // a for-loop isn't finished until every `do` has its `done`
        var bare = src.replace(/"[^"]*"|'[^']*'|#.*$/gm, "");
        var opens = (bare.match(/\bdo\b/g) || []).length, closes = (bare.match(/\bdone\b/g) || []).length;
        if (opens > closes) return true;
      }
      if (d.id === "sql") {
        // like psql: keep reading until the statement ends with ;
        var sq = src.replace(/'(?:[^']|'')*'|--.*$/gm, "").trim();
        if (sq && !/;$/.test(sq) && !/^(help|\\\?)$/i.test(sq)) return true;
      }
      if (d.id === "kql" && /\|\s*$/.test(src)) return true;
      if (d.id === "yaml") {
        var yl = src.split("\n"), ylast = yl[yl.length - 1];
        if (/:\s*$/.test(ylast) && !/^\s*#/.test(ylast)) return true;
        if (yl.length > 1 && /^\s+\S|^-\s/.test(ylast)) return true; // still inside a block: a blank line ends it
      }
      if (d.id === "python") {
        var lines = src.split("\n");
        var last = lines[lines.length - 1];
        if (/:\s*$/.test(last)) return true; // just opened a block
        if (lines.length > 1 && /^\s+\S/.test(last)) return true; // still inside an indented block: blank line ends it
      }
      return false;
    }
    function submit() {
      var src = input.value.replace(/\s+$/, "");
      if (!src.trim()) return;
      src.split("\n").forEach(function (ln, i) { print((i ? d.cont : d.prompt) + " " + ln, "gc-echo"); });
      history.push(src);
      if (history.length > 50) history.shift();
      hpos = history.length;
      input.value = "";
      grow();
      opts.onRun(src);
    }
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) {
        var v = input.value;
        var atEnd = input.selectionStart === v.length;
        if (atEnd && incomplete(v) && !(e.ctrlKey || e.metaKey)) {
          // Continue the block on a new line, keeping (or adding) indentation.
          e.preventDefault();
          var lastLine = v.slice(v.lastIndexOf("\n") + 1);
          var indent = (lastLine.match(/^\s*/) || [""])[0];
          if (/[:{(]\s*$/.test(lastLine)) indent += "    ";
          input.setRangeText("\n" + indent, input.selectionStart, input.selectionEnd, "end");
          grow();
          return;
        }
        e.preventDefault();
        submit();
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        input.setRangeText("    ", input.selectionStart, input.selectionEnd, "end");
        return;
      }
      if (e.key === "ArrowUp" && input.value.lastIndexOf("\n", input.selectionStart - 1) === -1) {
        if (!history.length) return;
        e.preventDefault();
        if (hpos === history.length) draft = input.value;
        hpos = Math.max(0, hpos - 1);
        input.value = history[hpos];
        grow();
        return;
      }
      if (e.key === "ArrowDown" && input.value.indexOf("\n", input.selectionStart) === -1) {
        if (hpos >= history.length) return;
        e.preventDefault();
        hpos++;
        input.value = hpos === history.length ? draft : history[hpos];
        grow();
      }
    });
    input.addEventListener("input", grow);
    el.querySelector(".gc-run").addEventListener("click", function () { submit(); input.focus(); });

    return {
      print: print,
      printHtml: printHtml,
      code: function (text, cls) { return print(text, "gc-code" + (cls ? " " + cls : "")); },
      focus: function () { input.focus({ preventScroll: true }); },
      insert: function (text) { input.value = text; grow(); input.focus(); input.setSelectionRange(text.length, text.length); },
      clear: function () { log.innerHTML = ""; },
      dialect: d,
      fmt: function (obj, method, args) { return SH.lang.format(d.id, obj, method, args); },
    };
  }

  // ---------------------------------------------------------------- profile
  var KEY = "studyhub/games/v1";
  function readAll() {
    try { return JSON.parse(root.localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; }
  }
  function writeAll(all) {
    try { root.localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* storage blocked */ }
  }
  function levelFor(xp) { return Math.floor(Math.sqrt(xp / 60)) + 1; }
  function xpForLevel(lv) { return (lv - 1) * (lv - 1) * 60; }

  function profile(certId) {
    function get() {
      var all = readAll();
      var p = all[certId] || {};
      p.xp = p.xp || 0; p.coins = p.coins || 0;
      p.race = p.race || {}; p.rpg = p.rpg || null; p.settings = p.settings || { sound: true, fx: true };
      return p;
    }
    function save(p) { var all = readAll(); all[certId] = p; writeAll(all); }
    return {
      get: get,
      save: save,
      addXp: function (n, coins) {
        var p = get();
        var before = levelFor(p.xp);
        p.xp += n; p.coins += coins || 0;
        save(p);
        var up = levelFor(p.xp) > before;
        if (up && SH.celebrate) SH.celebrate({ size: "small", icon: "⭐", title: "Arcade level " + levelFor(p.xp) + "!", message: "Keep coding to unlock more.", sound: false });
        return { leveled: up, level: levelFor(p.xp), xp: p.xp };
      },
      update: function (fn) { var p = get(); fn(p); save(p); return p; },
    };
  }
  function levelInfo(xp) {
    var lv = levelFor(xp), lo = xpForLevel(lv), hi = xpForLevel(lv + 1);
    return { level: lv, into: xp - lo, need: hi - lo, pct: Math.round(((xp - lo) / (hi - lo)) * 100) };
  }

  // ---------------------------------------------------------------- questions
  // Single-answer multiple-choice questions, shuffled; each draw shuffles options.
  function questions(content, certId) {
    var pool = content.questions.filter(function (q) {
      return q.type !== "input" && q.type !== "problem" && q.answer && q.answer.length === 1 && q.options.length <= 6;
    });
    var order = U.shuffle(pool.slice());
    var idx = 0;
    var LET = "ABCDEF";
    return {
      size: pool.length,
      draw: function () {
        if (!pool.length) return null;
        if (idx >= order.length) { order = U.shuffle(pool.slice()); idx = 0; }
        var q = order[idx++];
        var perm = U.shuffle(q.options.map(function (_, i) { return i; }));
        return {
          q: q,
          prompt: q.prompt,
          code: q.code || "",
          options: perm.map(function (i) { return q.options[i]; }),
          correct: perm.indexOf(q.answer[0]),
          letters: LET.slice(0, perm.length),
          // answer: "B" or 2 (1-based) -> { valid, right }
          check: function (a) {
            var pos = typeof a === "number" ? a - 1 : LET.indexOf(String(a).trim().toUpperCase().charAt(0));
            if (!(pos >= 0 && pos < perm.length) || (typeof a !== "number" && String(a).trim().length !== 1)) return { valid: false };
            var right = pos === perm.indexOf(q.answer[0]);
            if (certId) SH.store.answerQuestion(certId, q.id, right);
            return { valid: true, right: right };
          },
        };
      },
    };
  }
  function questionHtml(ch, fmtAnswer) {
    return (
      '<div class="gq-prompt">' + esc(ch.prompt) + "</div>" +
      (ch.code ? '<pre class="gq-code">' + esc(ch.code) + "</pre>" : "") +
      '<ol class="gq-opts">' + ch.options.map(function (o, i) {
        return '<li><span class="gq-key">' + ch.letters[i] + "</span>" + esc(o) + "</li>";
      }).join("") + "</ol>" +
      '<div class="gq-how">Answer with <code>' + esc(fmtAnswer("B")) + "</code></div>"
    );
  }

  // ---------------------------------------------------------------- sound
  var sound = (function () {
    var ac = null, enabled = true, master = null;
    function ctx() {
      if (!enabled) return null;
      if (!ac) {
        var AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return null;
        try { ac = new AC(); master = ac.createGain(); master.gain.value = 0.18; master.connect(ac.destination); } catch (e) { return null; }
      }
      if (ac.state === "suspended") ac.resume();
      return ac;
    }
    function tone(freq, dur, type, vol, slideTo) {
      var a = ctx(); if (!a) return;
      var o = a.createOscillator(), g = a.createGain();
      o.type = type || "square";
      o.frequency.setValueAtTime(freq, a.currentTime);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, a.currentTime + dur);
      g.gain.setValueAtTime(vol || 0.5, a.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
      o.connect(g); g.connect(master);
      o.start(); o.stop(a.currentTime + dur + 0.02);
    }
    function noise(dur, vol) {
      var a = ctx(); if (!a) return;
      var n = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, n, a.sampleRate), data = buf.getChannelData(0);
      for (var i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
      var src = a.createBufferSource(), g = a.createGain();
      src.buffer = buf; g.gain.value = vol || 0.4;
      src.connect(g); g.connect(master); src.start();
    }
    var engine = null;
    return {
      set enabled(v) { enabled = !!v; if (!enabled && engine) { try { engine.o.stop(); } catch (e) {} engine = null; } },
      get enabled() { return enabled; },
      ok: function () { tone(660, 0.08, "square", 0.4); setTimeout(function () { tone(990, 0.12, "square", 0.4); }, 70); },
      bad: function () { tone(180, 0.25, "sawtooth", 0.4, 90); },
      type: function () { tone(1200, 0.02, "square", 0.08); },
      hit: function () { noise(0.15, 0.5); tone(140, 0.15, "square", 0.3, 60); },
      zap: function () { tone(880, 0.3, "sawtooth", 0.35, 110); },
      coin: function () { tone(988, 0.07, "square", 0.35); setTimeout(function () { tone(1319, 0.18, "square", 0.35); }, 60); },
      boost: function () { tone(220, 0.6, "sawtooth", 0.35, 880); noise(0.4, 0.2); },
      fanfare: function () { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { tone(f, 0.18, "square", 0.35); }, i * 120); }); },
      // Racing engine hum: call every frame with 0..1 speed; stop with engine(-1).
      engine: function (level) {
        var a = ctx();
        if (!a || level < 0) { if (engine) { try { engine.o.stop(); } catch (e) {} engine = null; } return; }
        if (!engine) {
          var o = a.createOscillator(), g = a.createGain(), f = a.createBiquadFilter();
          o.type = "sawtooth"; f.type = "lowpass"; f.frequency.value = 900; g.gain.value = 0.06;
          o.connect(f); f.connect(g); g.connect(master); o.start();
          engine = { o: o, g: g };
        }
        engine.o.frequency.setTargetAtTime(55 + level * 140, a.currentTime, 0.05);
      },
    };
  })();

  SH.gameKit = {
    console: createConsole,
    profile: profile,
    levelInfo: levelInfo,
    questions: questions,
    questionHtml: questionHtml,
    sound: sound,
  };
})(window);
