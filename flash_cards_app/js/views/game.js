// game.js — the arcade for language courses.
//
//   #/cert/:id/game          the arcade hub (pick a game — with code)
//   #/cert/:id/game/race     Code Racer
//   #/cert/:id/game/quest    Syntax Quest
//   #/cert/:id/game/tamer    Byte Tamers
//   #/cert/:id/game/vale     Ashen Wilds
//
// Every game is controlled only through the code console, in the course's
// language (catalog entry `game: "python" | "java" | "go" | "rust" | "cpp"`).
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;
  var UI = SH.ui;
  var esc = U.escapeHtml;

  var GAMES = {
    race: { id: "race", title: "Code Racer", blurb: "Neon pseudo-3D racing. Change lanes, fire nitro and dodge traffic with code. Checkpoint gates ask course questions in slow motion: answer right to charge nitro.", icon: "🏎" },
    tamer: { id: "tamer", title: "Byte Tamers", blurb: "Catch and train original code creatures. Explore tall grass, battle wild beasts and rival tamers. Signature moves and capsule throws need a right answer.", icon: "◓" },
    vale: { id: "vale", title: "Ashen Wilds", blurb: "A first-person hack-and-slash through a frozen wilderness. Step, swing, block and cast with code. Power attacks, spells and runestones need right answers.", icon: "⚔" },
    quest: { id: "quest", title: "Syntax Quest", blurb: "A top-down adventure. Walk the map, open chests, talk to NPCs and fight bugs in turn-based battles. Spells only land if you answer the course question.", icon: "🗡" },
  };

  var HUB_SCHEMA = {
    objects: {
      arcade: { type: "Arcade", methods: {
        play: { args: ["str"], doc: "start a game: \"race\", \"quest\", \"tamer\" or \"vale\"" },
        back: { args: [], doc: "return to the course page" },
        stats: { args: [], doc: "show your level, XP and records" },
      } },
      game: { type: "Game", methods: {
        help: { args: [], doc: "list every command" },
        sound: { args: ["bool"], doc: "turn sound on or off" },
        fx: { args: ["bool"], doc: "turn bloom and screen effects on or off" },
        quit: { args: [], doc: "return to the course page" },
      } },
    },
    globals: { help: ["game", "help"] },
  };

  function render(container, ctx) {
    var certId = ctx.params[0];
    var which = ctx.params[1] || "";
    var meta = SH.library.getCert(certId);
    if (!meta || !meta.game) {
      container.innerHTML = UI.errorState("This course doesn't have a game mode.", "#/");
      return;
    }
    UI.setTitle((GAMES[which] ? GAMES[which].title : "Arcade") + " · " + meta.code);
    container.innerHTML = UI.loading("Loading the arcade…");
    var state = { alive: true, game: null, r: null };
    SH.library.load(certId).then(function (content) {
      if (state.alive) mount(container, ctx, content, which, state);
    }).catch(function (err) {
      if (state.alive) container.innerHTML = UI.errorState(err.message, "#/");
    });
    return function () {
      state.alive = false;
      if (state.game) state.game.destroy();
      if (state.r) state.r.destroy();
      document.body.classList.remove("in-game");
    };
  }

  function mount(container, ctx, content, which, state) {
    var cert = content.cert;
    var dialect = cert.game;
    var prof = SH.gameKit.profile(cert.id);
    var backHref = UI.href(["cert", cert.id]);
    var hubHref = UI.href(["cert", cert.id, "game"]);
    var game = GAMES[which];
    document.body.classList.add("in-game");

    container.innerHTML =
      '<div class="arcade ' + UI.vendorClass(cert.vendor) + '">' +
      '<div class="arcade-bar">' +
      '<a class="arcade-back" href="' + (game ? hubHref : backHref) + '">← ' + (game ? "Arcade" : esc(cert.code)) + "</a>" +
      "<h1>" + (game ? esc(game.title) : "Arcade") + ' <span class="arcade-lang">' + esc(SH.lang.dialect(dialect).name) + "</span></h1>" +
      '<div class="arcade-level" aria-live="polite"></div></div>' +
      '<div class="game-stage"><canvas class="game-canvas" aria-label="' + (game ? esc(game.title) : "Arcade") + ' game screen"></canvas><div class="game-hud"></div></div>' +
      '<div class="game-console"></div>' +
      '<p class="game-foot muted small"><span class="game-renderer"></span> · Everything is played by typing code. Shift+Enter adds a line; ↑/↓ recall history.</p>' +
      "</div>";

    var stage = container.querySelector(".game-stage");
    var hud = container.querySelector(".game-hud");
    var levelEl = container.querySelector(".arcade-level");
    var con = SH.gameKit.console(container.querySelector(".game-console"), {
      dialect: dialect,
      placeholder: game ? SH.lang.format(dialect, "game", "help", []) : SH.lang.format(dialect, "arcade", "play", ["race"]),
      onRun: function (src) { run(src); },
    });
    stage.addEventListener("click", function () { con.focus(); });

    function showLevel() {
      var p = prof.get();
      var li = SH.gameKit.levelInfo(p.xp);
      levelEl.innerHTML = '<span class="lv">Lv ' + li.level + '</span><span class="xpbar" title="' + li.into + " / " + li.need + ' XP"><i style="width:' + li.pct + '%"></i></span><span class="coins">◎ ' + p.coins + "</span>";
    }
    showLevel();

    var questions = SH.gameKit.questions(content, cert.id);
    var settings = prof.get().settings;
    SH.gameKit.sound.enabled = settings.sound !== false;

    function quit() { ctx.navigate(game ? hubHref : backHref); }

    SH.gfx.create(container.querySelector(".game-canvas"), {}).then(function (r) {
      if (!state.alive) { r.destroy(); return; }
      state.r = r;
      var label = container.querySelector(".game-renderer");
      label.textContent = r.backend === "webgpu" ? "Rendering with WebGPU" : "WebGPU isn't available here — using Canvas 2D";
      r.onswitch = function () { label.textContent = "The GPU device was lost — switched to Canvas 2D"; };
      var env = {
        r: r, stage: stage, hud: hud, console: con, dialect: dialect, questions: questions,
        profile: prof, sound: SH.gameKit.sound, cert: cert, certId: cert.id, quit: quit,
        onProfile: showLevel,
      };
      if (game) {
        var mod = SH.games && SH.games[game.id];
        if (!mod) { con.print("This game failed to load.", "gc-err"); return; }
        state.game = mod.create(env);
      } else {
        state.game = createHub(env);
      }
      SH.views.game._current = { r: r, game: state.game, console: con };
      con.focus();
    });

    function run(src) {
      if (!state.game) return;
      var res = SH.lang.run(dialect, src, state.game.schema);
      if (!res.ok) {
        res.error.split("\n").forEach(function (ln) { con.print(ln, "gc-err"); });
        SH.gameKit.sound.bad();
        return;
      }
      res.commands.forEach(function (c) { state.game.exec(c); });
      showLevel();
    }

    // ---------------------------------------------------------- hub
    function createHub(env) {
      var r = env.r, fmt = con.fmt, t0 = performance.now(), alive = true, raf = 0;
      var H = SH.gfx.hex;
      var p = prof.get();
      hud.innerHTML =
        '<div class="hub">' +
        '<div class="g-logo small">CODE<span>ARCADE</span></div>' +
        '<div class="hub-cards">' +
        Object.keys(GAMES).map(function (k) {
          var g = GAMES[k];
          var rec = k === "race" ? (p.race.best ? "Best 3-lap race: " + fmtTime(p.race.best) : "No races yet")
            : k === "vale" ? (p.vale && p.vale.hero ? "Level " + p.vale.hero.lv + " · runestones " + (p.vale.runes || []).length + "/3" + (p.vale.won ? " · Warden slain" : "") : "No journey yet")
            : k === "tamer" ? (p.tamer && p.tamer.team && p.tamer.team.length ? p.tamer.team.length + " beasts · dex " + Object.keys((p.tamer.dex || {}).caught || {}).length + "/7" : "No journey yet")
            : p.rpg ? "Level " + (p.rpg.hero ? p.rpg.hero.lv : 1) + " hero · " + (p.rpg.defeated ? p.rpg.defeated.length : 0) + " bugs squashed" : "No adventure yet";
          return '<div class="hub-card" data-game="' + k + '" tabindex="0" role="button" aria-label="Insert the code to play ' + esc(g.title) + '">' +
            '<div class="hub-icon" aria-hidden="true">' + g.icon + "</div><h2>" + esc(g.title) + "</h2><p>" + esc(g.blurb) + "</p>" +
            '<p class="hub-rec">' + esc(rec) + "</p>" +
            "<code>" + esc(fmt("arcade", "play", [k])) + "</code></div>";
        }).join("") +
        "</div>" +
        '<div class="hub-tip">Type the code to start a game. Clicking a card only fills in the code for you.</div></div>';
      hud.addEventListener("click", function (e) {
        var card = e.target.closest("[data-game]");
        if (card) con.insert(fmt("arcade", "play", [card.getAttribute("data-game")]));
      });
      hud.addEventListener("keydown", function (e) {
        var card = e.target.closest("[data-game]");
        if (card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); con.insert(fmt("arcade", "play", [card.getAttribute("data-game")])); }
      });

      var pts = [];
      for (var i = 0; i < 140; i++) pts.push([Math.random(), Math.random(), Math.random() * 1.6 + 0.4, Math.random()]);
      function frame(now) {
        if (!alive) return;
        var rect = stage.getBoundingClientRect();
        var w = Math.max(320, rect.width), h = Math.max(180, rect.height), t = (now - t0) / 1000;
        r.begin(w, h);
        r.rect(0, 0, w, h, H("#090218"), H("#2a0745"));
        // perspective grid floor
        var hz = h * 0.62;
        r.rect(0, hz, w, h - hz, H("#14032a"), H("#2b0650"));
        for (var g = 0; g < 14; g++) {
          var z = (g + (t * 0.8) % 1) / 14, y = hz + (h - hz) * z * z;
          r.rect(0, y, w, 1 + z * 2, [1, 0.24, 0.85, 0.25 + z * 0.5]);
        }
        for (var v = -12; v <= 12; v++) {
          var x0 = w / 2 + v * w * 0.02, x1 = w / 2 + v * w * 0.16;
          r.quad(x0 - 0.5, hz, x0 + 0.5, hz, x1 + 1.5, h, x1 - 1.5, h, [0.13, 0.95, 1, 0.35]);
        }
        r.sun(w / 2, hz - h * 0.04, h * 0.2, H("#ffe36e"), H("#ff2d75"), t * 0.3);
        pts.forEach(function (pt) {
          var tw = 0.5 + 0.5 * Math.sin(t * 2 + pt[3] * 6);
          r.circle(pt[0] * w, pt[1] * hz * 0.9, pt[2], [0.9, 0.8, 1, tw], 0.5);
        });
        r.end({ fx: prof.get().settings.fx !== false });
        raf = root.requestAnimationFrame(frame);
      }
      raf = root.requestAnimationFrame(frame);

      con.print("👾 CODE ARCADE — " + cert.name + ". Everything here is controlled with " + con.dialect.name + ".", "gc-head");
      con.print("Pick a game: " + fmt("arcade", "play", ["race"]) + "  ·  " + fmt("arcade", "play", ["quest"]) + "  ·  " + fmt("arcade", "play", ["tamer"]) + "  ·  " + fmt("arcade", "play", ["vale"]), "gc-dim");
      con.print("More: " + fmt("game", "help", []), "gc-dim");

      var handlers = {
        arcade: {
          play: function (name) {
            var key = String(name).toLowerCase();
            if (key === "rpg" || key === "adventure") key = "quest";
            if (key === "racing" || key === "racer") key = "race";
            if (key === "tamers" || key === "monsters" || key === "creatures") key = "tamer";
            if (key === "wilds" || key === "ashen" || key === "hackandslash" || key === "fps") key = "vale";
            if (!GAMES[key]) { con.print("No game called \"" + name + "\". Try \"race\", \"quest\", \"tamer\" or \"vale\".", "gc-err"); return; }
            ctx.navigate(UI.href(["cert", cert.id, "game", key]));
          },
          back: quit,
          stats: function () {
            var pp = prof.get(), li = SH.gameKit.levelInfo(pp.xp);
            con.print("Level " + li.level + " · " + pp.xp + " XP (" + li.into + "/" + li.need + " to next) · " + pp.coins + " coins", "gc-ok");
            con.print("Code Racer: " + (pp.race.races || 0) + " races, " + (pp.race.wins || 0) + " wins" + (pp.race.best ? ", best " + fmtTime(pp.race.best) : ""), "gc-dim");
            con.print("Syntax Quest: " + (pp.rpg ? "hero level " + pp.rpg.hero.lv + ", " + (pp.rpg.defeated || []).length + " bugs squashed" + (pp.rpg.won ? ", boss defeated!" : "") : "not started"), "gc-dim");
          },
        },
        game: {
          help: function () {
            con.print("— Arcade commands (" + con.dialect.name + ") —", "gc-head");
            var ex = { play: ["race"], sound: [{ bool: false }], fx: [{ bool: true }] };
            Object.keys(HUB_SCHEMA.objects).forEach(function (o) {
              Object.keys(HUB_SCHEMA.objects[o].methods).forEach(function (m) {
                con.code(fmt(o, m, ex[m] || []).padEnd(30) + "  # " + HUB_SCHEMA.objects[o].methods[m].doc);
              });
            });
          },
          sound: function (on) { SH.gameKit.sound.enabled = on; prof.update(function (pp) { pp.settings.sound = on; }); con.print("Sound " + (on ? "on" : "off") + ".", "gc-ok"); },
          fx: function (on) { prof.update(function (pp) { pp.settings.fx = on; }); con.print("Effects " + (on ? "on" : "off") + ".", "gc-ok"); },
          quit: quit,
        },
      };
      return {
        schema: HUB_SCHEMA,
        exec: function (c) { var h = handlers[c.obj] && handlers[c.obj][c.method]; if (h) h.apply(null, c.args); },
        destroy: function () { alive = false; root.cancelAnimationFrame(raf); },
      };
    }
  }

  function fmtTime(ms) {
    var s = ms / 1000, m = Math.floor(s / 60);
    return m + ":" + (s - m * 60).toFixed(2).padStart(5, "0");
  }

  SH.views = SH.views || {};
  SH.views.game = { render: render, GAMES: GAMES };
})(window);
