// celebrate.js — confetti and a banner for milestones: passing a course,
// completing a certification stack, mastering a deck, levelling up in the arcade.
//
//   SH.celebrate({ title, message, size: "big" | "normal" | "small", icon })
//   SH.celebrate.markPassed(certId, percent, exam) -> { first: bool }   records a pass
//   SH.celebrate.passed(certId) -> { best, at, exam } | null
//   SH.celebrate.once(key) -> true the first time a key is seen (for one-off milestones)
//
// Honours prefers-reduced-motion: the banner still appears, the confetti doesn't.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var KEY = "studyhub/celebrations/v1";
  var COLORS = ["#ff4d6d", "#ffd23f", "#3ec300", "#2ec4b6", "#4f46e5", "#ff9f1c", "#c77dff", "#00b4d8"];

  function read() {
    try { return JSON.parse(root.localStorage.getItem(KEY)) || { passed: {}, seen: {} }; } catch (e) { return { passed: {}, seen: {} }; }
  }
  function write(v) {
    try { root.localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* storage full or blocked: celebrations are optional */ }
  }
  function reducedMotion() {
    return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  var layer = null, ctx = null, parts = [], raf = 0, last = 0;

  function ensureLayer() {
    if (layer && document.body.contains(layer)) return;
    layer = document.createElement("canvas");
    layer.className = "confetti-layer";
    layer.setAttribute("aria-hidden", "true");
    document.body.appendChild(layer);
    ctx = layer.getContext("2d");
  }
  function resize() {
    var dpr = Math.min(root.devicePixelRatio || 1, 2);
    layer.width = Math.round(root.innerWidth * dpr);
    layer.height = Math.round(root.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function burst(count, originX, originY, spread, power) {
    var w = root.innerWidth;
    for (var i = 0; i < count; i++) {
      var ang = -Math.PI / 2 + (Math.random() - 0.5) * spread;
      var v = power * (0.55 + Math.random() * 0.6);
      parts.push({
        x: originX != null ? originX : Math.random() * w,
        y: originY != null ? originY : -10,
        vx: Math.cos(ang) * v + (originX == null ? (Math.random() - 0.5) * 2 : 0),
        vy: Math.sin(ang) * v,
        w: 6 + Math.random() * 6, h: 8 + Math.random() * 8,
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.35,
        tilt: Math.random() * Math.PI * 2,
        color: COLORS[(Math.random() * COLORS.length) | 0],
        shape: Math.random() < 0.25 ? "circle" : "rect",
        life: 0, max: 3.2 + Math.random() * 1.6,
      });
    }
  }

  function tick(t) {
    var dt = Math.min(0.033, (t - last) / 1000 || 0.016);
    last = t;
    var w = root.innerWidth, h = root.innerHeight;
    ctx.clearRect(0, 0, w, h);
    parts = parts.filter(function (p) { return p.life < p.max && p.y < h + 40; });
    parts.forEach(function (p) {
      p.life += dt;
      p.vy += 9.5 * dt * 2.2;            // gravity
      p.vx *= 1 - 0.9 * dt;              // air drag
      p.vy *= 1 - 0.6 * dt;
      p.x += p.vx * dt * 60 * 0.6; p.y += p.vy * dt * 60 * 0.6;
      p.rot += p.vr; p.tilt += dt * 6;
      var fade = p.life > p.max - 0.6 ? Math.max(0, (p.max - p.life) / 0.6) : 1;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === "circle") { ctx.beginPath(); ctx.arc(0, 0, p.w / 2.4, 0, Math.PI * 2); ctx.fill(); }
      else ctx.fillRect(-p.w / 2, -p.h / 2 * Math.abs(Math.cos(p.tilt)), p.w, p.h * Math.abs(Math.cos(p.tilt)) + 1);
      ctx.restore();
    });
    if (parts.length) raf = root.requestAnimationFrame(tick);
    else { raf = 0; ctx.clearRect(0, 0, w, h); }
  }

  function confetti(size) {
    ensureLayer();
    resize();
    var w = root.innerWidth, h = root.innerHeight;
    if (size === "small") burst(70, w / 2, h * 0.55, 1.4, 15);
    else {
      burst(size === "big" ? 160 : 100, w * 0.15, h * 0.85, 0.9, size === "big" ? 24 : 20);
      burst(size === "big" ? 160 : 100, w * 0.85, h * 0.85, 0.9, size === "big" ? 24 : 20);
      if (size === "big") {
        setTimeout(function () { burst(140, null, null, 0.6, 2); if (!raf) { last = performance.now(); raf = root.requestAnimationFrame(tick); } }, 450);
        setTimeout(function () { burst(90, w / 2, h * 0.75, 1.2, 22); if (!raf) { last = performance.now(); raf = root.requestAnimationFrame(tick); } }, 900);
      }
    }
    if (!raf) { last = performance.now(); raf = root.requestAnimationFrame(tick); }
  }

  function banner(opts) {
    var old = document.querySelector(".celebrate-banner");
    if (old) old.remove();
    var el = document.createElement("div");
    el.className = "celebrate-banner size-" + (opts.size || "normal");
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    var esc = SH.util && SH.util.escapeHtml ? SH.util.escapeHtml : function (s) { return String(s); };
    el.innerHTML =
      '<span class="cb-icon" aria-hidden="true">' + esc(opts.icon || "🎉") + "</span>" +
      '<span class="cb-text"><strong>' + esc(opts.title || "Nice work!") + "</strong>" +
      (opts.message ? "<span>" + esc(opts.message) + "</span>" : "") + "</span>" +
      '<button type="button" class="cb-close" aria-label="Dismiss">✕</button>';
    document.body.appendChild(el);
    var gone = false;
    function close() { if (gone) return; gone = true; el.classList.add("out"); setTimeout(function () { el.remove(); }, 400); }
    el.querySelector(".cb-close").addEventListener("click", close);
    setTimeout(close, opts.size === "big" ? 7000 : opts.size === "small" ? 3200 : 5000);
    return el;
  }

  function fanfare(size) {
    var kit = SH.gameKit;
    if (!kit || !kit.sound) return;
    try {
      var settings = kit.sound.enabled !== false;
      if (settings) (size === "small" ? kit.sound.coin : kit.sound.fanfare)();
    } catch (e) { /* audio is optional */ }
  }

  function celebrate(opts) {
    opts = opts || {};
    if (!reducedMotion()) confetti(opts.size || "normal");
    if (opts.sound !== false) fanfare(opts.size);
    return banner(opts);
  }

  celebrate.markPassed = function (certId, percent, exam) {
    var all = read();
    var prev = all.passed[certId];
    all.passed[certId] = {
      best: Math.max(percent, prev ? prev.best : 0),
      at: prev ? prev.at : new Date().toISOString().slice(0, 10),
      exam: !!(exam || (prev && prev.exam)),
    };
    write(all);
    return { first: !prev, examFirst: !!exam && !(prev && prev.exam) };
  };
  celebrate.passed = function (certId) {
    return read().passed[certId] || null;
  };
  celebrate.once = function (key) {
    var all = read();
    if (all.seen[key]) return false;
    all.seen[key] = new Date().toISOString().slice(0, 10);
    write(all);
    return true;
  };
  // After a pass: celebrate a completed stack (core + at least one focus) once.
  celebrate.checkStack = function (cert) {
    if (!cert || !cert.stack || !SH.library.stackOf) return null;
    var st = SH.library.stackOf(cert);
    if (!st) return null;
    var members = SH.library.stackMembers(st.id);
    var coreDone = members.filter(function (c) { return c.stackRole === "core"; }).every(function (c) { return !!celebrate.passed(c.id); });
    var focus = members.filter(function (c) { return c.stackRole !== "core" && celebrate.passed(c.id); });
    var current = focus.filter(function (c) { return c.id === cert.id; })[0] || focus[0];
    if (coreDone && current && celebrate.once("stack:" + st.id)) return { stack: st, focus: current };
    return null;
  };

  SH.celebrate = celebrate;
})(window);
