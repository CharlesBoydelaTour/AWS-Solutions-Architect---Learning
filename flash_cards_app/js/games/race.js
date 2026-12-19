// race.js — "Code Racer": a pseudo-3D neon racing game driven entirely by code.
//
// The road is a classic segment projection (curves and hills) drawn with the
// WebGPU batch renderer; cars, gates and scenery are shapes, with bloom from
// the post pass. You steer, boost and open menus by typing code in the course
// language. Checkpoint gates ask a course question in slow motion: a right
// answer charges nitro.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var G = SH.gfx;
  var esc = SH.util.escapeHtml;
  var H = G.hex;

  var SEG = 200, ROAD_W = 1400, CAM_H = 1100, PLAYER_Z = 1280, CAR_W = 0.32, DEPTH = 1 / Math.tan((100 / 2) * Math.PI / 180);
  var DRAW = 150, RUMBLE = 3, LANES = [-0.66, 0, 0.66];
  var MAX_SPEED = SEG * 60, ACCEL = MAX_SPEED / 5, BOOST_MUL = 1.55;
  var GATES_PER_LAP = 4;

  var PAINT = {
    red: "#ff2e4d", blue: "#2e7bff", green: "#22ff88", pink: "#ff3df2", gold: "#ffc933", cyan: "#20f6ff", white: "#f2f2ff", orange: "#ff8a1f", purple: "#9d4dff",
  };
  var RIVALS = [
    { name: "NullPtr", color: "#20f6ff" }, { name: "Segfault", color: "#ffc933" }, { name: "OffByOne", color: "#22ff88" },
    { name: "Deadlock", color: "#9d4dff" }, { name: "RaceCond", color: "#ff8a1f" },
  ];

  var SCHEMA = {
    objects: {
      car: { type: "Car", methods: {
        left: { args: [], doc: "move one lane left" },
        right: { args: [], doc: "move one lane right" },
        lane: { args: ["int"], doc: "jump to lane 1, 2 or 3" },
        boost: { args: [], doc: "burn one nitro charge" },
        brake: { args: [], doc: "slow down for a moment" },
        answer: { args: ["letter"], doc: "answer the checkpoint question" },
      } },
      race: { type: "Race", methods: {
        start: { args: [], doc: "start the race" },
        restart: { args: [], doc: "restart from the grid" },
        laps: { args: ["int"], doc: "set the number of laps (1–5) before starting" },
      } },
      menu: { type: "Menu", methods: {
        open: { args: [], doc: "pause and open the menu" },
        close: { args: [], doc: "close the menu and resume" },
        select: { args: ["str"], doc: "choose a menu item" },
      } },
      garage: { type: "Garage", methods: {
        paint: { args: ["str"], doc: "repaint your car" },
      } },
      game: { type: "Game", methods: {
        help: { args: [], doc: "list every command" },
        sound: { args: ["bool"], doc: "turn sound on or off" },
        fx: { args: ["bool"], doc: "turn bloom and screen effects on or off" },
        quit: { args: [], doc: "back to the arcade" },
      } },
    },
    globals: { help: ["game", "help"] },
  };

  function easeIn(a, b, p) { return a + (b - a) * Math.pow(p, 2); }
  function easeInOut(a, b, p) { return a + (b - a) * (-Math.cos(p * Math.PI) / 2 + 0.5); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function fmtTime(ms) {
    var s = ms / 1000, m = Math.floor(s / 60);
    return m + ":" + (s - m * 60).toFixed(2).padStart(5, "0");
  }

  function buildTrack() {
    var segs = [];
    function lastY() { return segs.length ? segs[segs.length - 1].p2.y : 0; }
    function add(enter, hold, leave, curve, hill) {
      var startY = lastY(), endY = startY + hill * SEG, total = enter + hold + leave;
      for (var n = 0; n < total; n++) {
        var c = n < enter ? easeIn(0, curve, n / enter) : n < enter + hold ? curve : easeInOut(curve, 0, (n - enter - hold) / leave);
        var i = segs.length;
        segs.push({
          i: i, curve: c, sprites: [], cars: [],
          p1: { y: i ? segs[i - 1].p2.y : 0, z: i * SEG },
          p2: { y: easeInOut(startY, endY, (n + 1) / total), z: (i + 1) * SEG },
        });
      }
    }
    add(30, 60, 30, 0, 0);
    add(40, 60, 40, 3, 20);
    add(30, 40, 30, 0, -20);
    add(50, 80, 50, -4, 0);
    add(40, 40, 40, 0, 40);
    add(40, 70, 40, 5, -30);
    add(30, 30, 30, -2, -10);
    add(60, 60, 60, -5, 30);
    add(40, 60, 40, 2, -30);
    add(30, 80, 30, 0, 0);
    add(40, 40, 40, 4, 0);
    // close the loop smoothly back to height 0
    var y = lastY();
    add(40, 40, 40, 0, -y / SEG);
    add(30, 40, 30, 0, 0);
    return segs;
  }

  function create(env) {
    var r = env.r, hud = env.hud, con = env.console, sound = env.sound;
    var fmt = con.fmt;
    var prof = env.profile.get();
    var settings = prof.settings;
    sound.enabled = settings.sound !== false;

    var segs = buildTrack();
    var trackLen = segs.length * SEG;

    // Scenery and obstacles
    function placeScenery() {
      segs.forEach(function (s) { s.sprites = []; });
      for (var i = 10; i < segs.length; i += 6) {
        var side = (i / 6) % 2 ? -1 : 1;
        segs[i].sprites.push({ kind: i % 24 === 4 ? "sign" : "palm", x: side * rand(1.35, 1.9), hue: ["#ff3df2", "#20f6ff", "#ffc933", "#22ff88"][(i / 6) % 4 | 0] });
        if (i % 12 === 0) segs[i].sprites.push({ kind: "pylon", x: -side * 1.15 });
      }
      for (var k = 120; k < segs.length - 40; k += Math.round(rand(55, 95))) {
        segs[k].sprites.push({ kind: Math.random() < 0.5 ? "cone" : "barrier", x: LANES[(Math.random() * 3) | 0], obstacle: true });
      }
      gates = [];
      for (var g = 1; g <= GATES_PER_LAP; g++) {
        var gi = Math.floor((segs.length / (GATES_PER_LAP + 0.5)) * g);
        // keep gates off obstacles
        segs[gi].sprites = segs[gi].sprites.filter(function (sp) { return !sp.obstacle; });
        var gate = { kind: "gate", x: 0, seg: gi, state: "idle" };
        segs[gi].sprites.push(gate);
        gates.push(gate);
      }
    }

    var gates = [];
    var state = "title"; // title | countdown | racing | paused | finished
    var paused = false;
    var laps = 3;
    var player, rivals, time, lapStart, lapTimes, countdown, msg, msgT, flash, shake, nitro, boostT, brakeT, challenge, slowmo, correct, wrong, finishInfo, menuView, attractZ;
    var color = H(PAINT[prof.race.paint] ? PAINT[prof.race.paint] : PAINT.pink);

    function reset() {
      placeScenery();
      player = { z: 0, x: 0, lane: 1, speed: 0, lap: 1, dist: 0 };
      rivals = RIVALS.map(function (rv, i) {
        return { name: rv.name, color: H(rv.color), z: SEG * (4 + (i + 1) * 5), x: LANES[i % 3], lane: i % 3, speed: 0, top: MAX_SPEED * rand(0.8, 0.93), dist: SEG * (4 + (i + 1) * 5), laneT: 0 };
      });
      time = 0; lapStart = 0; lapTimes = []; countdown = 0; msg = ""; msgT = 0; flash = 0; shake = 0;
      nitro = 1; boostT = 0; brakeT = 0; challenge = null; slowmo = 1; correct = 0; wrong = 0; finishInfo = null;
      gates.forEach(function (g) { g.state = "idle"; });
    }
    reset();
    attractZ = 0;

    function say(text, secs) { msg = text; msgT = secs || 1.6; }

    // ---------------------------------------------------------- commands
    function needRacing(what) {
      if (state === "title") { con.print("The race hasn't started. Type " + fmt("race", "start", []), "gc-warn"); return false; }
      if (paused) { con.print("The game is paused. Close the menu first: " + fmt("menu", "close", []), "gc-warn"); return false; }
      if (state === "finished") { con.print("The race is over. " + fmt("race", "restart", []) + " to go again.", "gc-warn"); return false; }
      if (state === "countdown" && what !== "lane") { con.print("Wait for the green light…", "gc-warn"); return false; }
      return true;
    }
    function setLane(l) {
      var nl = clamp(l, 0, 2);
      if (nl === player.lane) { con.print(nl === 0 ? "Already in the leftmost lane." : nl === 2 ? "Already in the rightmost lane." : "Already in lane 2.", "gc-dim"); return; }
      player.lane = nl;
      sound.type();
    }

    var handlers = {
      car: {
        left: function () { if (needRacing("lane")) setLane(player.lane - 1); },
        right: function () { if (needRacing("lane")) setLane(player.lane + 1); },
        lane: function (n) {
          if (!needRacing("lane")) return;
          if (n < 1 || n > 3) { con.print("There are 3 lanes: use 1, 2 or 3.", "gc-err"); return; }
          setLane(n - 1);
        },
        boost: function () {
          if (!needRacing()) return;
          if (nitro <= 0) { con.print("No nitro left — answer checkpoint questions to earn more.", "gc-warn"); sound.bad(); return; }
          nitro--; boostT = 2.6; flash = 0.25; sound.boost(); say("NITRO!", 1.2);
        },
        brake: function () { if (needRacing()) { brakeT = 0.8; con.print("Braking…", "gc-dim"); } },
        answer: function (a) {
          if (!challenge) { con.print("There's no checkpoint question right now.", "gc-warn"); return; }
          if (paused) { con.print("Close the menu first: " + fmt("menu", "close", []), "gc-warn"); return; }
          var res = challenge.ch.check(a);
          if (!res.valid) { con.print("Pick one of " + challenge.ch.letters.split("").join(", ") + " (or 1–" + challenge.ch.options.length + ").", "gc-err"); return; }
          resolveChallenge(res.right);
        },
      },
      race: {
        start: function () {
          if (state === "racing" || state === "countdown") { con.print("You're already racing!", "gc-dim"); return; }
          if (state === "finished") reset();
          paused = false; closeMenu();
          state = "countdown"; countdown = 3.99;
          con.print("Lights out in 3… steer with " + fmt("car", "left", []) + " / " + fmt("car", "right", []) + ", " + fmt("car", "boost", []) + " for nitro.", "gc-ok");
        },
        restart: function () {
          reset(); paused = false; closeMenu();
          state = "countdown"; countdown = 3.99;
          con.print("Back on the grid.", "gc-ok");
        },
        laps: function (n) {
          if (state === "racing" || state === "countdown") { con.print("Change laps before the race starts.", "gc-warn"); return; }
          if (n < 1 || n > 5) { con.print("Laps must be between 1 and 5.", "gc-err"); return; }
          laps = n; con.print("Race length set to " + n + " lap" + (n > 1 ? "s" : "") + ".", "gc-ok");
        },
      },
      menu: {
        open: function () { openMenu("main"); },
        close: function () {
          if (!paused) { con.print("The menu isn't open.", "gc-dim"); return; }
          closeMenu(); con.print("Resumed.", "gc-ok");
        },
        select: function (item) {
          if (!paused) { con.print("Open the menu first: " + fmt("menu", "open", []), "gc-warn"); return; }
          var it = String(item).toLowerCase();
          if (it === "resume") { closeMenu(); con.print("Resumed.", "gc-ok"); }
          else if (it === "restart") handlers.race.restart();
          else if (it === "garage") openMenu("garage");
          else if (it === "controls" || it === "help") openMenu("controls");
          else if (it === "records") openMenu("records");
          else if (it === "back" || it === "main") openMenu("main");
          else if (it === "quit") env.quit();
          else con.print("Unknown menu item \"" + item + "\". Options: " + menuItems().join(", "), "gc-err");
        },
      },
      garage: {
        paint: function (name) {
          var key = String(name).toLowerCase();
          if (!PAINT[key]) { con.print("Paint colours: " + Object.keys(PAINT).join(", "), "gc-err"); return; }
          color = H(PAINT[key]);
          env.profile.update(function (p) { p.race.paint = key; });
          con.print("Your car is now " + key + ".", "gc-ok");
          sound.coin();
        },
      },
      game: {
        help: function () { printHelp(); },
        sound: function (on) {
          settings.sound = on; sound.enabled = on;
          env.profile.update(function (p) { p.settings.sound = on; });
          con.print("Sound " + (on ? "on" : "off") + ".", "gc-ok");
        },
        fx: function (on) {
          settings.fx = on;
          env.profile.update(function (p) { p.settings.fx = on; });
          con.print("Effects " + (on ? "on" : "off") + ".", "gc-ok");
        },
        quit: function () { env.quit(); },
      },
    };

    function printHelp() {
      con.print("— Code Racer commands (" + con.dialect.name + ") —", "gc-head");
      var ex = { lane: [2], answer: [{ letter: "B" }], laps: [3], select: ["garage"], paint: ["gold"], sound: [{ bool: false }], fx: [{ bool: true }] };
      Object.keys(SCHEMA.objects).forEach(function (o) {
        Object.keys(SCHEMA.objects[o].methods).forEach(function (m) {
          con.code(fmt(o, m, ex[m] || []).padEnd(34) + "  # " + SCHEMA.objects[o].methods[m].doc);
        });
      });
      con.print("Loops work too: " + SH.lang.loopExample(con.dialect.id, 2, fmt("car", "left", [])), "gc-dim");
    }

    function menuItems() {
      return menuView === "garage" ? Object.keys(PAINT).map(function (k) { return k; }) : ["resume", "restart", "garage", "controls", "records", "quit"];
    }
    function openMenu(view) {
      if (state === "racing" || state === "countdown") paused = true;
      else paused = true;
      menuView = view;
      renderMenu();
      if (view === "main") con.print("Paused. " + fmt("menu", "select", ["garage"]) + " · " + fmt("menu", "close", []), "gc-dim");
    }
    function closeMenu() {
      paused = false; menuView = null;
      var m = hud.querySelector(".rc-menu");
      if (m) m.remove();
    }
    function renderMenu() {
      var m = hud.querySelector(".rc-menu");
      if (!m) { m = document.createElement("div"); m.className = "g-panel rc-menu"; hud.appendChild(m); }
      var body;
      if (menuView === "garage") {
        body = "<h3>Garage</h3><p>Repaint your car:</p><div class=\"rc-swatches\">" +
          Object.keys(PAINT).map(function (k) { return '<span style="--sw:' + PAINT[k] + '"><i></i>' + k + "</span>"; }).join("") +
          "</div><p><code>" + esc(fmt("garage", "paint", ["gold"])) + "</code></p><p class=\"g-dim\"><code>" + esc(fmt("menu", "select", ["back"])) + "</code></p>";
      } else if (menuView === "controls") {
        body = "<h3>Controls</h3><ul class=\"g-list\">" +
          [["car", "left"], ["car", "right"], ["car", "lane", [3]], ["car", "boost"], ["car", "brake"], ["car", "answer", [{ letter: "B" }]]].map(function (c) {
            return "<li><code>" + esc(fmt(c[0], c[1], c[2] || [])) + "</code> — " + esc(SCHEMA.objects[c[0]].methods[c[1]].doc) + "</li>";
          }).join("") + "</ul><p class=\"g-dim\"><code>" + esc(fmt("menu", "select", ["back"])) + "</code></p>";
      } else if (menuView === "records") {
        var rec = env.profile.get().race;
        body = "<h3>Records</h3><ul class=\"g-list\"><li>Best race: " + (rec.best ? fmtTime(rec.best) + " (" + (rec.bestLaps || 3) + " laps)" : "—") + "</li><li>Best lap: " + (rec.bestLap ? fmtTime(rec.bestLap) : "—") +
          "</li><li>Wins: " + (rec.wins || 0) + "</li><li>Races: " + (rec.races || 0) + "</li></ul><p class=\"g-dim\"><code>" + esc(fmt("menu", "select", ["back"])) + "</code></p>";
      } else {
        body = "<h3>Paused</h3><ul class=\"g-menu\">" + ["resume", "restart", "garage", "controls", "records", "quit"].map(function (it) {
          return "<li><code>" + esc(fmt("menu", "select", [it])) + "</code></li>";
        }).join("") + "</ul>";
      }
      m.innerHTML = body;
    }

    // ---------------------------------------------------------- challenges
    function startChallenge(gate) {
      var ch = env.questions.draw();
      if (!ch) { gate.state = "done"; return; }
      challenge = { gate: gate, ch: ch };
      gate.state = "active";
      var box = document.createElement("div");
      box.className = "g-panel g-question rc-question";
      box.innerHTML = '<div class="gq-title">⚡ Checkpoint — answer to charge nitro</div>' + SH.gameKit.questionHtml(ch, function (l) { return fmt("car", "answer", [{ letter: l }]); });
      hud.appendChild(box);
      con.print("Checkpoint! " + ch.prompt, "gc-q");
      ch.options.forEach(function (o, i) { con.print("  " + ch.letters[i] + ") " + o, "gc-q"); });
      con.print("→ " + fmt("car", "answer", [{ letter: "B" }]), "gc-dim");
      sound.zap();
    }
    function resolveChallenge(right) {
      var c = challenge;
      if (!c) return;
      challenge = null;
      var box = hud.querySelector(".rc-question");
      if (box) box.remove();
      if (right === true) {
        correct++;
        c.gate.state = "good";
        nitro = Math.min(3, nitro + 1);
        boostT = Math.max(boostT, 1.0);
        say("CORRECT · +1 NITRO", 1.6);
        con.print("✔ Correct! Nitro charged (" + nitro + "/3). " + fmt("car", "boost", []) + " to use it.", "gc-ok");
        sound.ok();
      } else {
        wrong++;
        c.gate.state = "bad";
        var expl = c.ch.q.explanation ? " " + c.ch.q.explanation : "";
        say(right === false ? "WRONG" : "MISSED", 1.4);
        con.print((right === false ? "✘ Not quite. " : "⌛ Gate passed without an answer. ") + "Answer: " + c.ch.letters[c.ch.correct] + ") " + c.ch.options[c.ch.correct] + "." + expl, "gc-err");
        if (right === false) { player.speed *= 0.8; sound.bad(); }
      }
    }

    // ---------------------------------------------------------- update
    function segAt(z) { return segs[Math.floor(z / SEG) % segs.length]; }
    function wrap(z) { return ((z % trackLen) + trackLen) % trackLen; }

    function update(dt) {
      if (msgT > 0) msgT -= dt;
      flash = Math.max(0, flash - dt * 2.5);
      shake = Math.max(0, shake - dt * 3);
      if (state === "title") {
        attractZ = wrap(attractZ + MAX_SPEED * 0.45 * dt);
        return;
      }
      if (paused) return;
      if (state === "countdown") {
        var before = Math.ceil(countdown);
        countdown -= dt;
        if (Math.ceil(countdown) !== before && countdown > 0) sound.type();
        if (countdown <= 0) { state = "racing"; say("GO!", 1); sound.fanfare(); time = 0; lapStart = 0; }
        return;
      }
      if (state === "finished") {
        player.speed = Math.max(0, player.speed - ACCEL * dt);
        player.z = wrap(player.z + player.speed * dt);
        return;
      }
      var sdt = dt * slowmo;
      time += sdt * 1000;

      // gates: activate a question when one is close ahead
      if (!challenge) {
        var pseg = Math.floor(player.z / SEG);
        gates.forEach(function (g) {
          var ahead = (g.seg - pseg + segs.length) % segs.length;
          if (g.state === "idle" && ahead > 0 && ahead < 70) startChallenge(g);
        });
      } else {
        var aheadNow = (challenge.gate.seg - Math.floor(player.z / SEG) + segs.length) % segs.length;
        if (aheadNow === 0 || aheadNow > segs.length - 5) resolveChallenge(null);
      }
      slowmo = challenge ? Math.max(0.3, slowmo - dt * 2) : Math.min(1, slowmo + dt * 2);

      // speed
      var top = MAX_SPEED * (boostT > 0 ? BOOST_MUL : 1);
      if (brakeT > 0) { brakeT -= sdt; player.speed = Math.max(MAX_SPEED * 0.3, player.speed - ACCEL * 2.5 * sdt); }
      else if (player.speed < top) player.speed = Math.min(top, player.speed + ACCEL * (boostT > 0 ? 2.2 : 1) * sdt);
      else player.speed = Math.max(top, player.speed - ACCEL * 0.8 * sdt);
      if (boostT > 0) boostT -= sdt;
      player.x += (LANES[player.lane] - player.x) * Math.min(1, sdt * 9);

      var oldZ = player.z;
      player.z = wrap(player.z + player.speed * sdt);
      player.dist += player.speed * sdt;
      if (player.z < oldZ) {
        // crossed the line
        var lapMs = time - lapStart;
        lapTimes.push(lapMs); lapStart = time;
        gates.forEach(function (g) { g.state = "idle"; });
        if (player.lap >= laps) return finish();
        player.lap++;
        say("LAP " + player.lap + " / " + laps, 1.6);
        sound.coin();
      }

      // collisions with obstacles near the car
      var ps = Math.floor(player.z / SEG);
      for (var k = 0; k < 2; k++) {
        var s = segs[(ps + k) % segs.length];
        s.sprites.forEach(function (sp) {
          if (sp.obstacle && !sp.hit && Math.abs(sp.x - player.x) < 0.33) {
            sp.hit = true;
            player.speed *= 0.4; shake = 1; flash = 0.35;
            say("CRASH!", 1); sound.hit();
            con.print("💥 Hit a " + sp.kind + "! Change lanes earlier: " + fmt("car", "lane", [1]), "gc-err");
            setTimeout(function () { sp.hit = false; }, 4000);
          }
        });
      }

      // rivals
      rivals.forEach(function (rv) {
        rv.speed = Math.min(rv.top * (state === "racing" ? 1 : 0), rv.speed + ACCEL * 0.9 * sdt);
        var rs = Math.floor(rv.z / SEG);
        // dodge obstacles a little ahead
        for (var a = 3; a < 14; a++) {
          var sa = segs[(rs + a) % segs.length];
          var blocked = sa.sprites.some(function (sp) { return sp.obstacle && Math.abs(sp.x - LANES[rv.lane]) < 0.3; });
          if (blocked) { rv.lane = rv.lane === 1 ? (Math.random() < 0.5 ? 0 : 2) : 1; break; }
        }
        rv.x += (LANES[rv.lane] - rv.x) * Math.min(1, sdt * 4);
        rv.z = wrap(rv.z + rv.speed * sdt);
        rv.dist += rv.speed * sdt;
        // bump into player
        var dz = rv.dist - player.dist;
        if (Math.abs(dz) < SEG * 0.8 && Math.abs(rv.x - player.x) < 0.3) {
          if (dz > 0 && player.speed > rv.speed) { player.speed = rv.speed * 0.85; shake = 0.6; sound.hit(); say("BUMP", 0.8); }
        }
      });
    }

    function position() {
      var ahead = rivals.filter(function (rv) { return rv.dist > player.dist; }).length;
      return ahead + 1;
    }

    function finish() {
      state = "finished";
      var pos = position();
      var total = time;
      var best = Math.min.apply(null, lapTimes);
      var xp = Math.max(10, (7 - pos) * 15) + correct * 12;
      var coins = Math.max(2, (7 - pos) * 5) + correct * 3;
      var res = env.profile.addXp(xp, coins);
      var rec = env.profile.update(function (p) {
        p.race.races = (p.race.races || 0) + 1;
        if (pos === 1) p.race.wins = (p.race.wins || 0) + 1;
        if (laps === 3 && (!p.race.best || total < p.race.best)) { p.race.best = total; p.race.bestLaps = 3; }
        if (!p.race.bestLap || best < p.race.bestLap) p.race.bestLap = best;
      }).race;
      finishInfo = { pos: pos, total: total, best: best, xp: xp, coins: coins, leveled: res.leveled, level: res.level, record: rec.best === total };
      sound.fanfare();
      var ord = ["1st", "2nd", "3rd", "4th", "5th", "6th"][pos - 1];
      con.print("🏁 Finished " + ord + " in " + fmtTime(total) + " · best lap " + fmtTime(best) + " · " + correct + " correct / " + wrong + " missed", "gc-ok");
      con.print("+" + xp + " XP, +" + coins + " coins" + (res.leveled ? " — LEVEL UP! You're level " + res.level : ""), "gc-ok");
      con.print(fmt("race", "restart", []) + " to race again, or " + fmt("game", "quit", []) + ".", "gc-dim");
      env.onProfile && env.onProfile();
    }

    // ---------------------------------------------------------- render
    var stars = [];
    for (var si = 0; si < 90; si++) stars.push([Math.random(), Math.random() * 0.55, Math.random() * 1.4 + 0.4, Math.random() * 6]);
    var mountainsA = [], mountainsB = [];
    for (var mi = 0; mi <= 24; mi++) { mountainsA.push(rand(0.05, 0.2)); mountainsB.push(rand(0.03, 0.12)); }
    var skyline = [];
    for (var bi = 0; bi < 40; bi++) skyline.push({ w: rand(0.015, 0.04), h: rand(0.04, 0.16), lit: Math.random() });

    var C = {
      sky0: H("#0b0220"), sky1: H("#3a0a52"), sky2: H("#ff2d75"),
      ground0: H("#12022a"), ground1: H("#1a0538"),
      grid: H("#ff3df2", 0.55), road0: H("#1c0b33"), road1: H("#220f3d"),
      rumble0: H("#20f6ff"), rumble1: H("#ff3df2"), lane: H("#e9e4ff", 0.85),
      mtA: H("#2b0a49"), mtB: H("#1a0633"), edgeA: H("#ff3df2", 0.6),
    };

    function project(p, camX, camY, camZ, w, h) {
      var cx = (p.wx || 0) - camX, cy = p.y - camY, cz = p.wz - camZ;
      if (cz <= DEPTH) return { x: 0, y: h * 2, w: 0, s: 0, cz: cz };
      var sc = DEPTH / cz;
      return { x: Math.round(w / 2 + sc * cx * w / 2), y: Math.round(h / 2 - sc * cy * h / 2), w: Math.round(sc * ROAD_W * w / 2), s: sc, cz: cz };
    }

    function drawBackground(w, h, t, skyShift) {
      var hz = h * 0.5;
      r.rect(0, 0, w, hz * 0.55, C.sky0, C.sky1);
      r.rect(0, hz * 0.55 - 1, w, hz * 0.45 + 2, C.sky1, C.sky2);
      r.rect(0, hz, w, h - hz, C.ground1, C.ground0);
      stars.forEach(function (st) {
        var tw = 0.55 + 0.45 * Math.sin(t * 2 + st[3]);
        r.circle(((st[0] * w - skyShift * 0.2) % w + w) % w, st[1] * h, st[2], [1, 0.9, 1, 0.8 * tw], 0.5);
      });
      var sunX = w / 2 - skyShift * 0.35;
      r.circle(sunX, hz * 0.78, h * 0.3, [1, 0.3, 0.6, 0.25], 0.85);
      r.sun(sunX, hz * 0.78, h * 0.2, H("#ffe36e"), H("#ff2d75"), t * 0.35);
      // mountains (two parallax layers)
      [[mountainsB, C.mtB, 0.5, 0.95], [mountainsA, C.mtA, 0.8, 1]].forEach(function (layer) {
        var pts = layer[0], col = layer[1], par = layer[2], seg = w / 12;
        var off = ((skyShift * par) % (seg * pts.length) + seg * pts.length) % (seg * pts.length);
        for (var i = -1; i < pts.length; i++) {
          var x0 = i * seg - off, peak = pts[(i + pts.length) % pts.length] * h;
          for (var rep = 0; rep < 2; rep++) {
            var xx = x0 + rep * seg * pts.length;
            if (xx > w + seg || xx < -seg * 2) continue;
            r.tri(xx, hz, xx + seg, hz, xx + seg / 2, hz - peak, col);
            r.tri(xx + seg / 2 - 1, hz - peak, xx + seg / 2 + 1, hz - peak, xx + seg / 2, hz - peak + 2, layer[3] === 1 ? C.edgeA : col);
          }
        }
      });
      // skyline
      var x = -((skyShift * 0.6) % (w * 1.2) + w * 1.2) % (w * 1.2);
      for (var rep2 = 0; rep2 < 2; rep2++) {
        skyline.forEach(function (b) {
          var bw = b.w * w * 1.2, bh = b.h * h;
          if (x < w && x + bw > 0) {
            r.rect(x, hz - bh, bw - 2, bh, H("#160430"));
            if (b.lit > 0.4) for (var wy = hz - bh + 4; wy < hz - 4; wy += 7) r.rect(x + 3, wy, bw - 8, 2, [1, 0.4, 0.9, 0.35 * b.lit]);
          }
          x += bw;
        });
      }
    }

    function drawCar(x, y, roadHalf, col, isPlayer, boosting, t) {
      var cw = CAR_W * roadHalf, ch = cw * 0.42;
      if (cw < 2) return;
      var bounce = isPlayer ? Math.sin(t * 30) * cw * 0.004 * (player.speed / MAX_SPEED) : 0;
      y += bounce;
      r.circle(x, y + ch * 0.05, cw * 0.6, [0, 0, 0, 0.45], 0.6);
      r.roundRect(x - cw / 2, y - ch, cw, ch * 0.75, ch * 0.18, G.scale(col, 0.55));
      r.roundRect(x - cw * 0.48, y - ch * 1.02, cw * 0.96, ch * 0.5, ch * 0.2, col);
      r.roundRect(x - cw * 0.32, y - ch * 1.42, cw * 0.64, ch * 0.48, ch * 0.18, G.scale(col, 0.4));
      r.roundRect(x - cw * 0.27, y - ch * 1.36, cw * 0.54, ch * 0.32, ch * 0.12, [0.45, 0.85, 1, 0.55]);
      // tail lights
      r.circle(x - cw * 0.36, y - ch * 0.62, ch * 0.32, [1, 0.12, 0.25, 1], 0.6);
      r.circle(x + cw * 0.36, y - ch * 0.62, ch * 0.32, [1, 0.12, 0.25, 1], 0.6);
      r.rect(x - cw * 0.3, y - ch * 0.66, cw * 0.6, ch * 0.07, [1, 0.2, 0.4, 0.9]);
      // wheels
      r.roundRect(x - cw * 0.5, y - ch * 0.32, cw * 0.18, ch * 0.34, ch * 0.08, H("#07020f"));
      r.roundRect(x + cw * 0.32, y - ch * 0.32, cw * 0.18, ch * 0.34, ch * 0.08, H("#07020f"));
      if (boosting) {
        for (var f = 0; f < 3; f++) {
          var fl = ch * (0.35 + Math.random() * 0.35);
          r.circle(x - cw * 0.16, y - ch * 0.15 + fl * 0.5, fl * 0.5, [1, 0.55 + f * 0.1, 0.15, 0.9], 0.7);
          r.circle(x + cw * 0.16, y - ch * 0.15 + fl * 0.5, fl * 0.5, [1, 0.55 + f * 0.1, 0.15, 0.9], 0.7);
        }
      }
    }

    function drawSprite(sp, x, y, sc, t, clipY) {
      var u = sc * ROAD_W * 0.5; // pixels per road-half-width
      if (u < 0.5) return;
      if (sp.kind === "palm") {
        var hgt = u * 1.4;
        if (y - hgt > clipY) return;
        r.quad(x - u * 0.03, y - hgt, x + u * 0.03, y - hgt, x + u * 0.05, y, x - u * 0.05, y, H("#2a0d3f"));
        for (var l = 0; l < 6; l++) {
          var a = (l / 6) * Math.PI * 2 + 0.3;
          r.tri(x, y - hgt, x + Math.cos(a) * u * 0.42, y - hgt + Math.sin(a) * u * 0.16 + u * 0.1, x + Math.cos(a + 0.35) * u * 0.3, y - hgt + Math.sin(a + 0.35) * u * 0.12, H("#14031f"));
        }
        r.circle(x, y - hgt, u * 0.07, G.hex(sp.hue, 0.9), 0.6);
      } else if (sp.kind === "sign") {
        var sh = u * 0.9;
        r.rect(x - u * 0.02, y - sh, u * 0.04, sh, H("#22113a"));
        r.roundRect(x - u * 0.35, y - sh - u * 0.28, u * 0.7, u * 0.3, u * 0.05, G.hex(sp.hue, 0.95));
        r.roundRect(x - u * 0.31, y - sh - u * 0.24, u * 0.62, u * 0.22, u * 0.04, H("#12022a"));
        r.rect(x - u * 0.22, y - sh - u * 0.15, u * 0.44, u * 0.04, G.hex(sp.hue, 0.9));
      } else if (sp.kind === "pylon") {
        r.rect(x - u * 0.015, y - u * 0.5, u * 0.03, u * 0.5, H("#3a1a5a"));
        r.circle(x, y - u * 0.5, u * 0.06, H("#20f6ff"), 0.7);
      } else if (sp.kind === "cone") {
        var cs = u * 0.16;
        r.tri(x, y - cs * 1.6, x + cs * 0.6, y, x - cs * 0.6, y, sp.hit ? H("#552233") : H("#ff8a1f"));
        r.rect(x - cs * 0.35, y - cs * 0.8, cs * 0.7, cs * 0.18, H("#fff4e0"));
        r.circle(x, y - cs * 1.6, cs * 0.25, H("#ff8a1f", 0.8), 0.7);
      } else if (sp.kind === "barrier") {
        var bw = u * 0.55, bh = u * 0.16;
        r.roundRect(x - bw / 2, y - bh * 1.6, bw, bh, bh * 0.2, sp.hit ? H("#3a1a2a") : H("#ffe14d"));
        for (var s2 = 0; s2 < 4; s2++) r.quad(x - bw / 2 + s2 * bw / 4 + bw * 0.04, y - bh * 1.6, x - bw / 2 + s2 * bw / 4 + bw * 0.12, y - bh * 1.6, x - bw / 2 + s2 * bw / 4 + bw * 0.06, y - bh * 0.6, x - bw / 2 + s2 * bw / 4 - bw * 0.02, y - bh * 0.6, H("#1a0526"));
        r.rect(x - bw * 0.4, y - bh * 0.6, bw * 0.06, bh * 0.6, H("#444"));
        r.rect(x + bw * 0.34, y - bh * 0.6, bw * 0.06, bh * 0.6, H("#444"));
        r.circle(x - bw * 0.45, y - bh * 1.75, bh * 0.25, [1, 0.3, 0.2, 0.5 + 0.5 * Math.sin(t * 8)], 0.7);
      } else if (sp.kind === "gate") {
        var gw = u * 2.3, gh = u * 1.1;
        var gc = sp.state === "good" ? H("#22ff88") : sp.state === "bad" ? H("#ff2e4d") : sp.state === "active" ? H("#ffe14d") : H("#20f6ff");
        var pulse = 0.75 + 0.25 * Math.sin(t * 6);
        r.rect(x - gw / 2, y - gh, u * 0.06, gh, G.scale(gc, pulse));
        r.rect(x + gw / 2 - u * 0.06, y - gh, u * 0.06, gh, G.scale(gc, pulse));
        r.roundRect(x - gw / 2, y - gh - u * 0.16, gw, u * 0.2, u * 0.05, G.scale(gc, pulse));
        r.roundRect(x - gw / 2 + u * 0.03, y - gh - u * 0.13, gw - u * 0.06, u * 0.14, u * 0.04, H("#0d0220"));
        for (var d = 0; d < 9; d++) r.circle(x - gw * 0.42 + d * gw * 0.105, y - gh - u * 0.06, u * 0.025, gc, 0.6);
      }
    }

    function render(w, h, t) {
      var focusZ = state === "title" ? attractZ : player.z;
      var camZ = wrap(focusZ - PLAYER_Z);
      var camXoff = state === "title" ? Math.sin(t * 0.4) * 0.3 : player.x;
      var base = segAt(camZ);
      var basePct = (camZ % SEG) / SEG;
      var dx = -(base.curve * basePct), xAcc = 0;
      var fseg = segAt(focusZ), fpct = (focusZ % SEG) / SEG;
      var playerY = fseg.p1.y + (fseg.p2.y - fseg.p1.y) * fpct;
      var camY = playerY + CAM_H;
      skyOffset += base.curve * (state === "title" ? 0.45 : player.speed / MAX_SPEED) * 0.6;

      r.begin(w, h, shake ? (Math.random() - 0.5) * 10 * shake : 0, shake ? (Math.random() - 0.5) * 8 * shake : 0);
      drawBackground(w, h, t, skyOffset * 18);

      var maxY = h, drawn = [];
      for (var n = 0; n < DRAW; n++) {
        var s = segs[(base.i + n) % segs.length];
        var looped = s.i < base.i;
        var zOff = looped ? trackLen : 0;
        var p1 = project({ wx: xAcc, y: s.p1.y, wz: s.p1.z + zOff }, camXoff * ROAD_W, camY, camZ, w, h);
        var p2 = project({ wx: xAcc + dx, y: s.p2.y, wz: s.p2.z + zOff }, camXoff * ROAD_W, camY, camZ, w, h);
        xAcc += dx; dx += s.curve;
        drawn.push({ s: s, p1: p1, clip: maxY });
        if (p1.cz <= DEPTH || p2.cz <= DEPTH || p2.y >= maxY || p1.y <= p2.y) continue;
        var alt = Math.floor(s.i / RUMBLE) % 2;
        var fog = Math.min(1, n / DRAW);
        var gcol = G.mix(alt ? C.ground0 : C.ground1, C.sky1, fog * 0.6);
        r.rect(0, p2.y, w, p1.y - p2.y + 1, gcol);
        if (s.i % 4 === 0) r.rect(0, p2.y, w, Math.max(1, (p1.y - p2.y) * 0.25), G.mix(C.grid, C.sky1, fog));
        var rw1 = p1.w * 1.12, rw2 = p2.w * 1.12;
        r.quad(p2.x - rw2, p2.y, p2.x + rw2, p2.y, p1.x + rw1, p1.y, p1.x - rw1, p1.y, G.mix(alt ? C.rumble0 : C.rumble1, C.sky1, fog * 0.7));
        r.quad(p2.x - p2.w, p2.y, p2.x + p2.w, p2.y, p1.x + p1.w, p1.y, p1.x - p1.w, p1.y, G.mix(alt ? C.road0 : C.road1, C.sky1, fog * 0.5));
        if (alt) {
          [-1 / 3, 1 / 3].forEach(function (lx) {
            var lw1 = p1.w * 0.02, lw2 = p2.w * 0.02;
            r.quad(p2.x + p2.w * lx - lw2, p2.y, p2.x + p2.w * lx + lw2, p2.y, p1.x + p1.w * lx + lw1, p1.y, p1.x + p1.w * lx - lw1, p1.y, G.mix(C.lane, C.sky1, fog * 0.7));
          });
        }
        if (s.i === 0 || s.i === 1) {
          // start/finish checkers
          for (var cq = 0; cq < 8; cq++) {
            var f0 = -1 + cq / 4, f1 = f0 + 0.25;
            r.quad(p2.x + p2.w * f0, p2.y, p2.x + p2.w * f1, p2.y, p1.x + p1.w * f1, p1.y, p1.x + p1.w * f0, p1.y, (cq + s.i) % 2 ? H("#f2f2ff") : H("#100322"));
          }
        }
        maxY = p2.y;
      }

      // sprites and rivals, far to near
      for (var k = drawn.length - 1; k > 0; k--) {
        var e = drawn[k];
        if (e.p1.cz <= DEPTH) continue;
        e.s.sprites.forEach(function (sp) {
          var sx = e.p1.x + sp.x * e.p1.w;
          drawSprite(sp, sx, e.p1.y, e.p1.s * w / 2, t, e.clip);
        });
        rivals.forEach(function (rv) {
          if (Math.floor(rv.z / SEG) === e.s.i) {
            drawCar(e.p1.x + rv.x * e.p1.w, e.p1.y, e.p1.w, rv.color, false, false, t);
          }
        });
      }
      // player
      if (state !== "title") {
        var ps = DEPTH / PLAYER_Z;
        var py = h / 2 + ps * CAM_H * h / 2;
        drawCar(w / 2, py, ps * ROAD_W * w / 2, color, true, boostT > 0, t);
        if (boostT > 0) {
          for (var sl = 0; sl < 14; sl++) {
            var lx = Math.random() * w, ly = Math.random() * h * 0.5 + h * 0.5;
            r.rect(lx, ly, 2, 30 + Math.random() * 40, [0.7, 0.9, 1, 0.25]);
          }
        }
      }
      r.end({ flash: flash, fx: settings.fx !== false });
    }
    var skyOffset = 0;

    // ---------------------------------------------------------- HUD
    var hudTop = document.createElement("div");
    hudTop.className = "g-hud rc-hud";
    hud.appendChild(hudTop);
    var lastHud = "";
    function renderHud() {
      var html;
      if (state === "title") {
        html = '<div class="g-title"><div class="g-logo">CODE<span>RACER</span></div>' +
          '<div class="g-sub">Steer with code. Answer checkpoints for nitro.</div>' +
          '<div class="g-cta">Type <code>' + esc(fmt("race", "start", [])) + "</code> to race</div>" +
          '<div class="g-dim">' + esc(fmt("game", "help", [])) + " · " + esc(fmt("race", "laps", [3])) + " · " + esc(fmt("menu", "open", [])) + "</div></div>";
      } else {
        var spd = Math.round(player.speed / MAX_SPEED * 240);
        var pos = position();
        var lt = state === "finished" ? lapTimes[lapTimes.length - 1] || 0 : time - lapStart;
        html = '<div class="rc-left"><div class="rc-stat"><b>LAP</b> ' + Math.min(player.lap, laps) + "/" + laps + '</div><div class="rc-stat"><b>POS</b> ' + pos + "/6</div>" +
          '<div class="rc-stat"><b>TIME</b> ' + fmtTime(state === "finished" ? finishInfo.total : time) + '</div><div class="rc-stat small"><b>LAP</b> ' + fmtTime(lt) + "</div></div>" +
          '<div class="rc-right"><div class="rc-speed">' + spd + "<small>km/h</small></div>" +
          '<div class="rc-nitro">' + [0, 1, 2].map(function (i) { return '<i class="' + (i < nitro ? "on" : "") + '"></i>'; }).join("") + "<span>NITRO</span></div></div>";
        if (state === "countdown") html += '<div class="g-center g-count">' + Math.ceil(countdown) + "</div>";
        else if (msgT > 0) html += '<div class="g-center g-msg">' + esc(msg) + "</div>";
        if (state === "finished" && finishInfo) {
          html += '<div class="g-panel g-results"><h3>' + ["🏆 1st place!", "2nd place", "3rd place", "4th place", "5th place", "6th place"][finishInfo.pos - 1] + "</h3>" +
            "<p>Time <b>" + fmtTime(finishInfo.total) + "</b> · best lap <b>" + fmtTime(finishInfo.best) + "</b>" + (finishInfo.record ? " · <b>new record!</b>" : "") + "</p>" +
            "<p>Checkpoints: " + correct + " correct, " + wrong + " missed</p>" +
            "<p class=\"g-reward\">+" + finishInfo.xp + " XP · +" + finishInfo.coins + " coins" + (finishInfo.leveled ? " · LEVEL " + finishInfo.level + "!" : "") + "</p>" +
            "<p><code>" + esc(fmt("race", "restart", [])) + "</code> · <code>" + esc(fmt("game", "quit", [])) + "</code></p></div>";
        }
      }
      if (html !== lastHud) { hudTop.innerHTML = html; lastHud = html; }
    }

    // ---------------------------------------------------------- loop
    var raf = 0, last = performance.now(), alive = true;
    function frame(now) {
      if (!alive) return;
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      update(dt);
      var rect = env.stage.getBoundingClientRect();
      render(Math.max(320, rect.width), Math.max(180, rect.height), now / 1000);
      renderHud();
      if (state === "racing" && !paused) sound.engine(player.speed / (MAX_SPEED * BOOST_MUL));
      else sound.engine(-1);
      raf = root.requestAnimationFrame(frame);
    }
    raf = root.requestAnimationFrame(frame);

    con.print("🏎  CODE RACER — every action is code. Type " + fmt("game", "help", []) + " for commands.", "gc-head");
    con.print("Start with " + fmt("race", "start", []), "gc-dim");

    return {
      schema: SCHEMA,
      exec: function (cmd) {
        var h = handlers[cmd.obj] && handlers[cmd.obj][cmd.method];
        if (h) h.apply(null, cmd.args);
      },
      destroy: function () { alive = false; root.cancelAnimationFrame(raf); sound.engine(-1); },
      // test hooks
      _state: function () { return { state: state, paused: paused, lane: player.lane, nitro: nitro, lap: player.lap, speed: player.speed, challenge: !!challenge, z: player.z }; },
      _jump: function (z) { player.z = z; player.dist = z; },
    };
  }

  SH.games = SH.games || {};
  SH.games.race = { create: create, schema: SCHEMA, title: "Code Racer" };
})(window);
