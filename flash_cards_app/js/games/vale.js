// vale.js — "Ashen Wilds": a first-person hack-and-slash driven entirely by code.
//
// A grid-based first-person crawler through a frozen wilderness: step, turn,
// strafe, swing, block and cast by typing calls in the course language.
// Enemies act in real time and telegraph their strikes (block in time!).
// Power attacks, spells and the three runestones ask a course question;
// light all three runestones to break the seal on the Warden's ruin.
// Walls are raycast; creatures, trees and props are depth-sorted billboards.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var G = SH.gfx;
  var H = G.hex;
  var esc = SH.util.escapeHtml;

  var MAP = [
    "############################",
    "#ttt....t.....#WWWWWWWWWWWW#",
    "#t.S......t...#W....B.....W#",
    "#t....c...t...#W..........W#",
    "#..t.....h....#W...h..x...W#",
    "#....t........#WWWWWGWWWWWW#",
    "#.w.....t..r.....t.........#",
    "#t...PPPPP.........t...h...#",
    "#....P...P...t.........t...#",
    "#..t.P.f.P......w..........#",
    "#....Pk..P..t........c.....#",
    "#....PP.PP.......t.........#",
    "#.t..........h........r....#",
    "#......t.....t....t........#",
    "#..c......#####.......t....#",
    "#.....x...#...#..w.........#",
    "#t........#.r.#.......c.t..#",
    "#...t.....##.##............#",
    "#.......t.........t...h....#",
    "############################",
  ];
  var MW = MAP[0].length, MH = MAP.length;
  var WALLS = "#WPG";
  var BLOCK = "#WPGtcrfk";

  var FOES = {
    h: { name: "Hollow Thrall", hp: 30, dmg: 9, speed: 1.5, windup: 1.4, cool: 2.6, xp: 18, color: "#9fb4c8", eyes: "#4de1ff", height: 0.92 },
    w: { name: "Rimefang", hp: 22, dmg: 7, speed: 0.9, windup: 1.1, cool: 2.2, xp: 14, color: "#dfe9f5", eyes: "#7fd8ff", height: 0.55 },
    x: { name: "Grave Wisp", hp: 18, dmg: 11, speed: 1.8, windup: 1.6, cool: 3.0, xp: 16, color: "#b98cff", eyes: "#ffffff", height: 0.7 },
    B: { name: "The Ashen Warden", hp: 160, dmg: 16, speed: 1.6, windup: 1.6, cool: 2.4, xp: 200, color: "#5a5f6e", eyes: "#ff8a2a", height: 1.45, boss: true },
  };
  var SPELLS = { flame: { mp: 8, desc: "a gout of fire at the foe ahead (up to 4 tiles)" }, frost: { mp: 6, desc: "damage + slows the foe ahead" }, heal: { mp: 6, desc: "restore half your health" } };
  var ITEMS = { potion: "restores 40 health", draught: "restores 20 magicka" };

  var SCHEMA = {
    objects: {
      hero: { type: "Hero", methods: {
        walk: { args: ["int?"], doc: "step forward N tiles (default 1)" },
        back: { args: ["int?"], doc: "step backward N tiles" },
        strafe: { args: ["str", "int?"], doc: "side-step \"left\" or \"right\"" },
        turn: { args: ["str"], doc: "turn \"left\", \"right\" or \"around\"" },
        attack: { args: [], doc: "swing at the foe in front" },
        power_attack: { args: [], doc: "heavy blow (answer a question!)" },
        block: { args: [], doc: "raise your shield for 1.5 s" },
        cast: { args: ["str"], doc: "cast flame, frost or heal (answer!)" },
        answer: { args: ["letter"], doc: "answer the current question" },
        use_item: { args: ["str"], doc: "drink a potion or draught" },
        interact: { args: [], doc: "open / activate what's in front" },
        look: { args: [], doc: "describe what's around you" },
        status: { args: [], doc: "show health, level and items" },
      } },
      menu: { type: "Menu", methods: {
        open: { args: [], doc: "pause and open the menu" },
        close: { args: [], doc: "close the menu" },
        select: { args: ["str"], doc: "choose a menu page" },
      } },
      game: { type: "Game", methods: {
        help: { args: [], doc: "list every command" },
        save: { args: [], doc: "save your progress" },
        new_game: { args: [], doc: "start over (erases this save)" },
        sound: { args: ["bool"], doc: "turn sound on or off" },
        fx: { args: ["bool"], doc: "turn bloom and screen effects on or off" },
        quit: { args: [], doc: "back to the arcade" },
      } },
    },
    globals: { help: ["game", "help"] },
  };

  var DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // E S W N
  var DNAME = ["east", "south", "west", "north"];
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function ri(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
  function hash2(x, y) { var h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }
  function key(x, y) { return x + "," + y; }
  function wrapAngle(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

  function create(env) {
    var r = env.r, hud = env.hud, con = env.console, sound = env.sound, fmt = con.fmt;
    var settings = env.profile.get().settings;
    sound.enabled = settings.sound !== false;

    var grid = MAP.map(function (row) { return row.split(""); });
    var start = null, shrine = null, foes = [], props = [];
    grid.forEach(function (row, y) {
      row.forEach(function (c, x) {
        if (c === "S") { start = { x: x, y: y }; row[x] = "."; }
        if (FOES[c]) { foes.push({ id: key(x, y), t: c, x: x, y: y, fx: x, fy: y, hp: FOES[c].hp, state: "idle", timer: 0, slow: 0, home: { x: x, y: y }, phase: Math.random() * 6 }); row[x] = "."; }
        if ("tcrfk".indexOf(c) !== -1) props.push({ kind: c, x: x, y: y, seed: hash2(x, y) });
        if (c === "f") shrine = { x: x, y: y + 1 };
      });
    });
    var RUNES = props.filter(function (p) { return p.kind === "r"; }).map(function (p) { return key(p.x, p.y); });

    // ---------------------------------------------------------- state
    var hero, opened, runes, slain, won, checkpoint;
    function fresh() {
      hero = { x: start.x, y: start.y, dir: 0, lv: 1, xp: 0, hp: 60, maxHp: 60, mp: 30, maxMp: 30, sp: 50, maxSp: 50, dmg: 9, gold: 0, items: { potion: 2, draught: 1 } };
      opened = {}; runes = {}; slain = {}; won = false; checkpoint = { x: start.x, y: start.y, dir: 0 };
    }
    fresh();
    var save = env.profile.get().vale;
    if (save && save.hero) {
      hero = Object.assign(hero, save.hero);
      hero.items = Object.assign({ potion: 0, draught: 0 }, save.hero.items || {});
      (save.opened || []).forEach(function (k) { opened[k] = true; });
      (save.runes || []).forEach(function (k) { runes[k] = true; });
      (save.slain || []).forEach(function (k) { slain[k] = true; });
      won = !!save.won;
      checkpoint = save.checkpoint || checkpoint;
    }
    function gateOpen() { return RUNES.every(function (k) { return runes[k]; }); }
    function persist(quiet) {
      env.profile.update(function (p) {
        p.vale = {
          hero: { x: hero.x, y: hero.y, dir: hero.dir, lv: hero.lv, xp: hero.xp, hp: hero.hp, maxHp: hero.maxHp, mp: hero.mp, maxMp: hero.maxMp, sp: hero.sp, maxSp: hero.maxSp, dmg: hero.dmg, gold: hero.gold, items: hero.items },
          opened: Object.keys(opened), runes: Object.keys(runes), slain: Object.keys(slain), won: won, checkpoint: checkpoint,
        };
      });
      if (!quiet) con.print("💾 Progress saved.", "gc-ok");
    }

    var cam = { x: hero.x + 0.5, y: hero.y + 0.5, a: hero.dir * Math.PI / 2 };
    var queue = [], busy = 0;
    var question = null, menuView = null;
    var blockT = 0, swing = null, castFx = null, hurt = 0, shake = 0, flash = 0, bobT = 0, moving = 0;
    var msg = { text: "", t: 0 }, titleT = 5;
    var snow = [];
    for (var si = 0; si < 120; si++) snow.push([Math.random(), Math.random(), 0.3 + Math.random() * 0.7, Math.random() * 6]);
    var floats = [];
    var dead = false;

    function cell(x, y) { return (grid[y] || [])[x] || "#"; }
    function isWall(x, y) { var c = cell(x, y); return c === "G" ? !gateOpen() : WALLS.indexOf(c) !== -1; }
    function foeAt(x, y) { for (var i = 0; i < foes.length; i++) { var f = foes[i]; if (!slain[f.id] && f.hp > 0 && f.x === x && f.y === y) return f; } return null; }
    function free(x, y) {
      var c = cell(x, y);
      if (c === "G") return gateOpen() && !foeAt(x, y);
      return BLOCK.indexOf(c) === -1 && !foeAt(x, y);
    }
    function ahead(n) { return { x: hero.x + DIRS[hero.dir][0] * (n || 1), y: hero.y + DIRS[hero.dir][1] * (n || 1) }; }
    function describe(x, y) {
      var f = foeAt(x, y);
      if (f) return FOES[f.t].name;
      var c = cell(x, y), k = key(x, y);
      return { "#": "a wall of frozen rock", W: "ancient ruin stones", P: "a wooden palisade", G: gateOpen() ? "the open gate" : "a sealed iron gate", t: "a snow-laden pine", c: opened[k] ? "an empty chest" : "an old chest", r: runes[k] ? "a glowing runestone" : "a dormant runestone", f: "a healing shrine", k: "a campfire", ".": "snowy ground" }[c] || "snowy ground";
    }
    function area(x, y) {
      if (x >= 15 && y <= 5) return "Warden's Ruin";
      if (x >= 5 && x <= 9 && y >= 7 && y <= 11) return "Hunter's Camp";
      if (x >= 10 && x <= 14 && y >= 14) return "Barrow Mound";
      return x < 14 ? "Frostpine Woods" : "Ashen Fields";
    }
    function say(text, t) { msg = { text: text, t: t || 2.4 }; }
    function blocked(m) { con.print(m, "gc-warn"); }
    function canAct(kind) {
      if (dead) { blocked("You have fallen… rising at the shrine."); return false; }
      if (menuView) { blocked("The menu is open. Close it first: " + fmt("menu", "close", [])); return false; }
      if (question && kind !== "answer") { blocked("Answer the question first: " + fmt("hero", "answer", [{ letter: "B" }])); return false; }
      return true;
    }

    // ---------------------------------------------------------- questions
    function ask(title, onAnswer) {
      var ch = env.questions.draw();
      if (!ch) { onAnswer(true); return; }
      question = { ch: ch, onAnswer: onAnswer };
      var box = document.createElement("div");
      box.className = "g-panel g-question gq-qbox";
      box.innerHTML = '<div class="gq-title">' + esc(title) + " · time is frozen</div>" + SH.gameKit.questionHtml(ch, function (l) { return fmt("hero", "answer", [{ letter: l }]); });
      hud.appendChild(box);
      con.print(title + ": " + ch.prompt, "gc-q");
      ch.options.forEach(function (o, i) { con.print("  " + ch.letters[i] + ") " + o, "gc-q"); });
      con.print("→ " + fmt("hero", "answer", [{ letter: "B" }]), "gc-dim");
      sound.zap();
    }
    function answer(a) {
      if (!question) { con.print("There's no question to answer right now.", "gc-warn"); return; }
      var q = question, res = q.ch.check(a);
      if (!res.valid) { con.print("Pick one of " + q.ch.letters.split("").join(", ") + " (or 1–" + q.ch.options.length + ").", "gc-err"); return; }
      question = null;
      var box = hud.querySelector(".gq-qbox"); if (box) box.remove();
      if (res.right) { con.print("✔ Correct!", "gc-ok"); sound.ok(); }
      else { con.print("✘ Not quite — the answer was " + q.ch.letters[q.ch.correct] + ") " + q.ch.options[q.ch.correct] + (q.ch.q.explanation ? ". " + q.ch.q.explanation : ""), "gc-err"); sound.bad(); }
      q.onAnswer(res.right);
    }

    // ---------------------------------------------------------- actions
    function stepTo(dx, dy) {
      var nx = hero.x + dx, ny = hero.y + dy;
      if (!free(nx, ny)) {
        con.print("Blocked by " + describe(nx, ny) + ".", "gc-dim");
        queue.length = 0;
        bump = 0.25;
        return;
      }
      hero.x = nx; hero.y = ny; busy = 0.26; moving = 0.26;
      sound.type();
      var a = area(hero.x, hero.y);
      if (a !== lastArea) { lastArea = a; say(a, 2.6); con.print("— " + a + " —", "gc-head"); }
    }
    var bump = 0;
    var lastArea = area(hero.x, hero.y);
    function turn(which) {
      var w = String(which).toLowerCase();
      var d = w === "left" ? -1 : w === "right" ? 1 : w === "around" || w === "back" ? 2 : null;
      if (d === null) { con.print("Turn \"left\", \"right\" or \"around\".", "gc-err"); queue.length = 0; return; }
      hero.dir = (hero.dir + d + 4) % 4;
      busy = d === 2 ? 0.34 : 0.22;
    }
    function attack() {
      if (hero.sp < 8) { con.print("Too exhausted to swing — wait for stamina.", "gc-warn"); return; }
      hero.sp -= 8;
      swing = { t: 0, heavy: false };
      busy = 0.42;
      var a = ahead(), f = foeAt(a.x, a.y);
      if (!f) { sound.type(); return; }
      var crit = Math.random() < 0.1;
      hitFoe(f, (hero.dmg + ri(0, 4)) * (crit ? 2 : 1), crit ? "#ffe36e" : "#ffffff", crit ? "CRIT " : "");
    }
    function hitFoe(f, n, color, label) {
      f.hp = Math.max(0, f.hp - n);
      f.hitT = 0.25;
      f.state = f.state === "idle" ? "chase" : f.state;
      float((label || "") + "-" + n, color);
      sound.hit(); shake = Math.max(shake, 0.3);
      if (f.hp <= 0) killFoe(f);
    }
    function killFoe(f) {
      var d = FOES[f.t];
      slain[f.id] = true;
      hero.xp += d.xp; hero.gold += ri(3, 9) * (d.boss ? 10 : 1);
      con.print("☠ " + d.name + " falls. +" + d.xp + " XP", "gc-ok");
      var g = env.profile.addXp(Math.round(d.xp / 2), d.boss ? 40 : 2);
      if (g.leveled) con.print("⭐ Arcade level " + g.level + "!", "gc-ok");
      while (hero.xp >= hero.lv * 40) {
        hero.xp -= hero.lv * 40; hero.lv++;
        hero.maxHp += 12; hero.maxMp += 5; hero.maxSp += 8; hero.dmg += 2;
        hero.hp = hero.maxHp; hero.mp = hero.maxMp; hero.sp = hero.maxSp;
        say("LEVEL " + hero.lv, 2.6);
        con.print("⬆ Level " + hero.lv + "! Health " + hero.maxHp + ", magicka " + hero.maxMp + ", stamina " + hero.maxSp + ", damage +" + 2, "gc-head");
        sound.fanfare();
      }
      if (d.boss) {
        won = true;
        say("THE WARDEN IS SLAIN", 5);
        con.print("🏆 The Ashen Warden crumbles to cinders. The wilds are free. +150 arcade XP", "gc-head");
        env.profile.addXp(150, 50);
        sound.fanfare();
      }
      persist(true);
      env.onProfile && env.onProfile();
    }
    function powerAttack() {
      if (hero.sp < 25) { con.print("A power attack needs 25 stamina (" + Math.floor(hero.sp) + " now).", "gc-warn"); return; }
      hero.sp -= 25;
      ask("⚔ Power attack — answer to land it", function (right) {
        swing = { t: 0, heavy: true };
        busy = 0.6;
        var a = ahead(), f = foeAt(a.x, a.y);
        if (!right) { con.print("You overcommit and stumble!", "gc-err"); return; }
        if (!f) { con.print("A mighty swing… at nothing.", "gc-dim"); return; }
        f.state = "chase"; f.timer = FOES[f.t].cool; // staggered: wind-up cancelled
        hitFoe(f, Math.round((hero.dmg + ri(2, 6)) * 2.8), "#ffb347", "POWER ");
        con.print("A crushing blow staggers " + FOES[f.t].name + "!", "gc-ok");
      });
    }
    function block() {
      if (hero.sp < 5) { con.print("Too exhausted to block.", "gc-warn"); return; }
      hero.sp -= 5; blockT = 1.5;
    }
    function firstFoeInLine(range) {
      for (var i = 1; i <= range; i++) {
        var a = ahead(i);
        if (isWall(a.x, a.y)) return null;
        var f = foeAt(a.x, a.y);
        if (f) return f;
      }
      return null;
    }
    function cast(name) {
      var s = String(name).toLowerCase(), spec = SPELLS[s];
      if (!spec) { con.print("Spells: " + Object.keys(SPELLS).join(", "), "gc-err"); return; }
      if (hero.mp < spec.mp) { con.print("Not enough magicka (" + Math.floor(hero.mp) + "/" + spec.mp + "). A draught restores 20.", "gc-warn"); return; }
      hero.mp -= spec.mp;
      ask("✨ " + s.charAt(0).toUpperCase() + s.slice(1) + " — answer to cast", function (right) {
        if (!right) { castFx = { t: 0, kind: "fizzle" }; con.print("The spell sputters out.", "gc-err"); return; }
        castFx = { t: 0, kind: s };
        if (s === "heal") { var h = Math.ceil(hero.maxHp / 2); hero.hp = Math.min(hero.maxHp, hero.hp + h); float("+" + h, "#5dffa8"); con.print("Warmth floods back (+" + h + ").", "gc-ok"); return; }
        var f = firstFoeInLine(4);
        if (!f) { con.print("Your " + s + " splashes against nothing.", "gc-dim"); return; }
        if (s === "flame") { hitFoe(f, Math.round(hero.dmg * 2.6) + ri(0, 6), "#ff8a3d", "🔥"); flash = 0.2; }
        else { hitFoe(f, Math.round(hero.dmg * 1.6) + ri(0, 4), "#9fe8ff", "❄"); f.slow = 6; if (f.hp > 0) con.print(FOES[f.t].name + " is slowed by frost.", "gc-ok"); }
      });
    }
    function useItem(name) {
      var it = String(name).toLowerCase();
      if (!ITEMS[it]) { con.print("Items: " + Object.keys(ITEMS).join(", "), "gc-err"); return; }
      if (!hero.items[it]) { con.print("You have no " + it + "s left.", "gc-warn"); return; }
      hero.items[it]--;
      if (it === "potion") { var h = Math.min(40, hero.maxHp - hero.hp); hero.hp += h; float("+" + h + " HP", "#5dffa8"); }
      else { var m = Math.min(20, hero.maxMp - hero.mp); hero.mp += m; float("+" + m + " MP", "#6ec8ff"); }
      sound.ok();
      con.print("You drink a " + it + ".", "gc-ok");
    }
    function interact() {
      var a = ahead(), c = cell(a.x, a.y), k = key(a.x, a.y);
      var f = foeAt(a.x, a.y);
      if (f) { attack(); return; }
      if (c === "c") {
        if (opened[k]) { con.print("The chest is empty.", "gc-dim"); return; }
        opened[k] = true;
        var roll = hash2(a.x, a.y);
        if (roll < 0.4) { hero.items.potion += 2; con.print("🎁 Inside: 2 healing potions.", "gc-ok"); }
        else if (roll < 0.7) { hero.items.draught += 2; con.print("🎁 Inside: 2 magicka draughts.", "gc-ok"); }
        else { hero.dmg += 2; con.print("🎁 Inside: a whetstone. Your blade's damage rises by 2.", "gc-ok"); }
        hero.gold += ri(5, 20);
        sound.coin(); persist(true);
        return;
      }
      if (c === "r") {
        if (runes[k]) { con.print("The runestone already hums with light.", "gc-dim"); return; }
        ask("ᚱ Runestone — answer to awaken it", function (right) {
          if (!right) { hero.hp = Math.max(1, hero.hp - 8); hurt = 0.5; con.print("The stone rejects you with a jolt (-8). Try again.", "gc-err"); return; }
          runes[k] = true;
          var lit = RUNES.filter(function (x) { return runes[x]; }).length;
          flash = 0.3; sound.fanfare();
          if (lit === RUNES.length) { say("THE SEAL IS BROKEN", 4); con.print("All three runestones blaze. Far to the north-east, the Warden's gate groans open.", "gc-head"); }
          else { say("RUNESTONE " + lit + " / " + RUNES.length, 2.6); con.print("The runestone awakens (" + lit + "/" + RUNES.length + ").", "gc-ok"); }
          persist(true);
        });
        return;
      }
      if (c === "f") {
        hero.hp = hero.maxHp; hero.mp = hero.maxMp; hero.sp = hero.maxSp;
        checkpoint = { x: hero.x, y: hero.y, dir: hero.dir };
        flash = 0.25; sound.ok();
        con.print("💧 The shrine restores you. You'll return here if you fall.", "gc-ok");
        persist();
        return;
      }
      if (c === "k") { con.print("The campfire crackles. It's warm, but you can't rest while the Warden lives.", "gc-dim"); return; }
      if (c === "G") { con.print(gateOpen() ? "The gate stands open." : "The gate is sealed by old magic. Awaken the three runestones (" + RUNES.filter(function (x) { return runes[x]; }).length + "/3 lit).", "gc-dim"); return; }
      con.print("You see " + describe(a.x, a.y) + ".", "gc-dim");
    }
    function look() {
      var out = [];
      [[0, "ahead"], [1, "right"], [2, "behind"], [3, "left"]].forEach(function (p) {
        var d = DIRS[(hero.dir + p[0]) % 4];
        out.push(p[1] + ": " + describe(hero.x + d[0], hero.y + d[1]));
      });
      con.print("You're in " + area(hero.x, hero.y) + ", facing " + DNAME[hero.dir] + ". " + out.join(" · "), "gc-dim");
      var near = foes.filter(function (f) { return !slain[f.id]; }).map(function (f) { return { f: f, d: Math.abs(f.x - hero.x) + Math.abs(f.y - hero.y) }; }).sort(function (a, b) { return a.d - b.d; })[0];
      if (near) con.print("Nearest threat: " + FOES[near.f.t].name + ", " + near.d + " tiles away.", "gc-dim");
      if (!gateOpen()) con.print("Runestones lit: " + RUNES.filter(function (x) { return runes[x]; }).length + "/3 — the compass marks the dormant ones ◆.", "gc-dim");
    }
    function status() {
      con.print("Lv " + hero.lv + " · HP " + Math.ceil(hero.hp) + "/" + hero.maxHp + " · MP " + Math.floor(hero.mp) + "/" + hero.maxMp + " · SP " + Math.floor(hero.sp) + "/" + hero.maxSp + " · DMG " + hero.dmg + " · XP " + hero.xp + "/" + hero.lv * 40 + " · " + hero.gold + " gold", "gc-ok");
      con.print("Items: potion ×" + hero.items.potion + ", draught ×" + hero.items.draught + " · Runestones " + RUNES.filter(function (x) { return runes[x]; }).length + "/3", "gc-dim");
    }

    function die() {
      dead = true;
      con.print("💀 You fall to the snow…", "gc-err");
      setTimeout(function () {
        var lost = Math.floor(hero.gold * 0.25);
        hero.gold -= lost;
        hero.hp = hero.maxHp; hero.mp = hero.maxMp; hero.sp = hero.maxSp;
        hero.x = checkpoint.x; hero.y = checkpoint.y; hero.dir = checkpoint.dir;
        cam.x = hero.x + 0.5; cam.y = hero.y + 0.5; cam.a = hero.dir * Math.PI / 2;
        foes.forEach(function (f) { if (!slain[f.id]) { f.x = f.home.x; f.y = f.home.y; f.fx = f.x; f.fy = f.y; f.state = "idle"; f.hp = FOES[f.t].hp; } });
        queue.length = 0; dead = false;
        con.print("You wake at the shrine" + (lost ? " (lost " + lost + " gold)" : "") + ".", "gc-warn");
        persist(true);
      }, 1800);
    }

    // ---------------------------------------------------------- menu
    function openMenu(view) {
      menuView = view;
      var m = hud.querySelector(".gq-menu");
      if (!m) { m = document.createElement("div"); m.className = "g-panel gq-menu"; hud.appendChild(m); }
      var back = "<p class=\"g-dim\"><code>" + esc(fmt("menu", "select", ["back"])) + "</code> · <code>" + esc(fmt("menu", "close", [])) + "</code></p>";
      if (view === "character") {
        m.innerHTML = "<h3>Character</h3><ul class=\"g-list\"><li>Level " + hero.lv + " (" + hero.xp + "/" + hero.lv * 40 + " XP)</li><li>Health " + Math.ceil(hero.hp) + "/" + hero.maxHp + " · Magicka " + Math.floor(hero.mp) + "/" + hero.maxMp + " · Stamina " + Math.floor(hero.sp) + "/" + hero.maxSp + "</li><li>Blade damage " + hero.dmg + "</li><li>Gold " + hero.gold + "</li><li>Foes slain " + Object.keys(slain).length + "/" + foes.length + "</li></ul>" + back;
      } else if (view === "inventory") {
        m.innerHTML = "<h3>Inventory</h3><ul class=\"g-list\">" + Object.keys(ITEMS).map(function (k) { return "<li>" + k + " ×" + hero.items[k] + " — " + ITEMS[k] + "<br><code>" + esc(fmt("hero", "use_item", [k])) + "</code></li>"; }).join("") + "</ul>" + back;
      } else if (view === "magic") {
        m.innerHTML = "<h3>Magic</h3><ul class=\"g-list\">" + Object.keys(SPELLS).map(function (k) { return "<li>" + k + " (" + SPELLS[k].mp + " MP) — " + SPELLS[k].desc + "<br><code>" + esc(fmt("hero", "cast", [k])) + "</code></li>"; }).join("") + "</ul>" + back;
      } else if (view === "quests") {
        var lit = RUNES.filter(function (x) { return runes[x]; }).length;
        m.innerHTML = "<h3>Quests</h3><ul class=\"g-list\"><li>" + (lit === 3 ? "✔" : "◻") + " Awaken the three runestones (" + lit + "/3)</li><li>" + (won ? "✔" : "◻") + " Slay the Ashen Warden in the north-east ruin</li><li>" + (Object.keys(opened).length >= 4 ? "✔" : "◻") + " Plunder the old chests (" + Object.keys(opened).length + "/4)</li></ul>" + back;
      } else {
        m.innerHTML = "<h3>Paused</h3><ul class=\"g-menu\">" + ["character", "inventory", "magic", "quests", "save", "quit"].map(function (it) { return "<li><code>" + esc(fmt("menu", "select", [it])) + "</code></li>"; }).join("") + "</ul><p class=\"g-dim\"><code>" + esc(fmt("menu", "close", [])) + "</code></p>";
      }
    }
    function closeMenu() { menuView = null; var m = hud.querySelector(".gq-menu"); if (m) m.remove(); }

    // ---------------------------------------------------------- commands
    function queueSteps(n, dxdy) {
      var steps = n === undefined ? 1 : n;
      if (steps < 1 || steps > 20) { con.print("Steps must be between 1 and 20.", "gc-err"); return; }
      for (var i = 0; i < steps; i++) queue.push({ fn: function () { var v = dxdy(); stepTo(v[0], v[1]); } });
    }
    var handlers = {
      hero: {
        walk: function (n) { if (canAct()) queueSteps(n, function () { return DIRS[hero.dir]; }); },
        back: function (n) { if (canAct()) queueSteps(n, function () { var d = DIRS[(hero.dir + 2) % 4]; return d; }); },
        strafe: function (side, n) {
          if (!canAct()) return;
          var s = String(side).toLowerCase();
          if (s !== "left" && s !== "right") { con.print("Strafe \"left\" or \"right\".", "gc-err"); return; }
          queueSteps(n, function () { return DIRS[(hero.dir + (s === "left" ? 3 : 1)) % 4]; });
        },
        turn: function (w) { if (canAct()) queue.push({ fn: turn, args: [w] }); },
        attack: function () { if (canAct()) queue.push({ fn: attack }); },
        power_attack: function () { if (canAct()) queue.push({ fn: powerAttack }); },
        block: function () { if (canAct()) queue.push({ fn: block }); },
        cast: function (s) { if (canAct()) queue.push({ fn: cast, args: [s] }); },
        answer: function (a) { if (canAct("answer")) answer(a); },
        use_item: function (n) { if (canAct()) queue.push({ fn: useItem, args: [n] }); },
        interact: function () { if (canAct()) queue.push({ fn: interact }); },
        look: function () { look(); },
        status: function () { status(); },
      },
      menu: {
        open: function () { if (question) { blocked("Answer the question first."); return; } openMenu("main"); con.print("Paused. " + fmt("menu", "select", ["quests"]) + " · " + fmt("menu", "close", []), "gc-dim"); },
        close: function () { if (!menuView) { con.print("The menu isn't open.", "gc-dim"); return; } closeMenu(); con.print("Resumed.", "gc-ok"); },
        select: function (it) {
          if (!menuView) { blocked("Open the menu first: " + fmt("menu", "open", [])); return; }
          var v = String(it).toLowerCase();
          if (["character", "inventory", "magic", "quests"].indexOf(v) !== -1) openMenu(v);
          else if (v === "back" || v === "main") openMenu("main");
          else if (v === "save") persist();
          else if (v === "quit") { persist(true); env.quit(); }
          else con.print("Menu pages: character, inventory, magic, quests, save, quit", "gc-err");
        },
      },
      game: {
        help: function () { printHelp(); },
        save: function () { persist(); },
        new_game: function () {
          if (!newArmed) { newArmed = true; con.print("This erases your Ashen Wilds save. Run " + fmt("game", "new_game", []) + " again to confirm.", "gc-warn"); return; }
          newArmed = false; fresh();
          foes.forEach(function (f) { f.x = f.home.x; f.y = f.home.y; f.fx = f.x; f.fy = f.y; f.hp = FOES[f.t].hp; f.state = "idle"; });
          cam.x = hero.x + 0.5; cam.y = hero.y + 0.5; cam.a = 0; closeMenu(); queue.length = 0;
          persist(true); con.print("A new journey begins in the Frostpine Woods.", "gc-ok");
        },
        sound: function (on) { settings.sound = on; sound.enabled = on; env.profile.update(function (p) { p.settings.sound = on; }); con.print("Sound " + (on ? "on" : "off") + ".", "gc-ok"); },
        fx: function (on) { settings.fx = on; env.profile.update(function (p) { p.settings.fx = on; }); con.print("Effects " + (on ? "on" : "off") + ".", "gc-ok"); },
        quit: function () { persist(true); env.quit(); },
      },
    };
    var newArmed = false;
    function printHelp() {
      con.print("— Ashen Wilds commands (" + con.dialect.name + ") —", "gc-head");
      var ex = { walk: [3], back: [1], strafe: ["left", 1], turn: ["right"], cast: ["flame"], answer: [{ letter: "B" }], use_item: ["potion"], select: ["quests"], sound: [{ bool: false }], fx: [{ bool: true }] };
      Object.keys(SCHEMA.objects).forEach(function (o) {
        Object.keys(SCHEMA.objects[o].methods).forEach(function (m) {
          con.code(fmt(o, m, ex[m] || []).padEnd(34) + "  # " + SCHEMA.objects[o].methods[m].doc);
        });
      });
      con.print("Combos with loops: " + SH.lang.loopExample(con.dialect.id, 3, fmt("hero", "attack", [])), "gc-dim");
    }

    // ---------------------------------------------------------- simulation
    function los(ax, ay, bx, by) {
      var steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 3;
      for (var i = 1; i < steps; i++) {
        var t = i / steps, x = Math.floor(ax + 0.5 + (bx - ax) * t), y = Math.floor(ay + 0.5 + (by - ay) * t);
        if (isWall(x, y) || cell(x, y) === "t") return false;
      }
      return true;
    }
    function updateFoes(dt) {
      foes.forEach(function (f) {
        if (slain[f.id]) return;
        var d = FOES[f.t];
        f.fx += (f.x - f.fx) * Math.min(1, dt * 7); f.fy += (f.y - f.fy) * Math.min(1, dt * 7);
        if (f.hitT) f.hitT = Math.max(0, f.hitT - dt);
        var k = f.slow > 0 ? 0.5 : 1;
        if (f.slow > 0) f.slow -= dt;
        var dist = Math.abs(f.x - hero.x) + Math.abs(f.y - hero.y);
        if (f.state === "idle") {
          if (dist <= 6 && los(f.x, f.y, hero.x, hero.y)) { f.state = "chase"; f.timer = 0.6; if (d.boss) say("THE ASHEN WARDEN AWAKENS", 3); }
          return;
        }
        f.timer -= dt * k;
        if (dist > 12) { f.state = "idle"; return; }
        if (dist === 1) {
          if (f.state === "chase" && f.timer <= 0) {
            f.state = "windup"; f.timer = d.windup;
            var rel = relDir(f);
            con.print("⚠ " + d.name + (rel === "ahead" ? "" : " (" + rel + ")") + " winds up a strike — " + fmt("hero", "block", []) + "!", "gc-warn");
          } else if (f.state === "windup" && f.timer <= 0) {
            var dmg = d.dmg + ri(-1, 3);
            if (blockT > 0) { dmg = Math.ceil(dmg * 0.15); con.print("🛡 Blocked! (" + dmg + ")", "gc-ok"); sound.type(); }
            else { con.print(d.name + " hits you for " + dmg + ".", "gc-err"); sound.hit(); }
            hero.hp = Math.max(0, hero.hp - dmg);
            hurt = blockT > 0 ? 0.15 : 0.6; shake = blockT > 0 ? 0.2 : 0.6;
            f.state = "chase"; f.timer = d.cool;
            if (hero.hp <= 0) die();
          }
          return;
        }
        if (f.state === "windup") { f.state = "chase"; f.timer = 0.4; }
        if (f.timer <= 0) {
          // step toward the hero along the longer axis first
          var dx = Math.sign(hero.x - f.x), dy = Math.sign(hero.y - f.y);
          var tries = Math.abs(hero.x - f.x) >= Math.abs(hero.y - f.y) ? [[dx, 0], [0, dy]] : [[0, dy], [dx, 0]];
          for (var i = 0; i < tries.length; i++) {
            var nx = f.x + tries[i][0], ny = f.y + tries[i][1];
            if ((tries[i][0] || tries[i][1]) && free(nx, ny) && !(nx === hero.x && ny === hero.y)) { f.x = nx; f.y = ny; break; }
          }
          f.timer = d.speed;
        }
      });
    }
    function relDir(f) {
      var dx = f.x - hero.x, dy = f.y - hero.y;
      for (var i = 0; i < 4; i++) if (DIRS[i][0] === dx && DIRS[i][1] === dy) return ["ahead", "right", "behind", "left"][(i - hero.dir + 4) % 4];
      return "near";
    }

    function update(dt) {
      if (titleT > 0) titleT -= dt;
      if (msg.t > 0) msg.t -= dt;
      hurt = Math.max(0, hurt - dt * 1.6); shake = Math.max(0, shake - dt * 2.5); flash = Math.max(0, flash - dt * 2.5);
      bump = Math.max(0, bump - dt);
      var paused = !!question || !!menuView || dead;
      // camera eases toward the grid pose
      var tx = hero.x + 0.5, ty = hero.y + 0.5, ta = hero.dir * Math.PI / 2;
      var k = Math.min(1, dt * 11);
      cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
      cam.a += wrapAngle(ta - cam.a) * Math.min(1, dt * 12);
      if (moving > 0) { moving -= dt; bobT += dt * 11; }
      if (swing) { swing.t += dt; if (swing.t > (swing.heavy ? 0.55 : 0.38)) swing = null; }
      if (castFx) { castFx.t += dt; if (castFx.t > 0.7) castFx = null; }
      if (paused) return;
      if (blockT > 0) blockT -= dt;
      hero.sp = Math.min(hero.maxSp, hero.sp + dt * 9);
      hero.mp = Math.min(hero.maxMp, hero.mp + dt * 0.8);
      if (busy > 0) busy -= dt;
      if (busy <= 0 && queue.length) { var a = queue.shift(); a.fn.apply(null, a.args || []); }
      updateFoes(dt);
      snow.forEach(function (s) { s[1] += dt * 0.05 * s[2]; if (s[1] > 1) { s[1] = 0; s[0] = Math.random(); } });
    }

    // ---------------------------------------------------------- rendering
    var FOG = H("#8fa3bd"), SKY0 = H("#0d1530"), SKY1 = H("#41557a"), GROUND0 = H("#c9d6e6"), GROUND1 = H("#7d8ea6");
    var WALLC = { "#": H("#6c7686"), W: H("#8a8476"), P: H("#7a5636"), G: H("#2b2f38") };
    var mtnA = [], mtnB = [];
    for (var mi = 0; mi < 32; mi++) { mtnA.push(0.08 + hash2(mi, 1) * 0.16); mtnB.push(0.04 + hash2(mi, 2) * 0.1); }
    var float = function (text, color) {
      var el = document.createElement("div");
      el.className = "gq-float";
      el.textContent = text; el.style.color = color || "#fff";
      hud.appendChild(el);
      floats.push({ el: el, t: 0, x: 0.5 + (Math.random() - 0.5) * 0.1, y: 0.42 });
    };

    function drawSky(w, hz, t) {
      r.rect(0, 0, w, hz, SKY0, SKY1);
      // aurora
      for (var b = 0; b < 3; b++) {
        var pts = 24, base = hz * (0.18 + b * 0.09);
        for (var i = 0; i < pts; i++) {
          var x0 = i / pts * w, x1 = (i + 1) / pts * w;
          var off = -cam.a * w * 0.35;
          var y0 = base + Math.sin((x0 + off) * 0.006 + t * 0.4 + b) * hz * 0.06;
          var y1 = base + Math.sin((x1 + off) * 0.006 + t * 0.4 + b) * hz * 0.06;
          var hgt = hz * (0.08 + 0.04 * Math.sin(i * 0.7 + t + b));
          var col = b === 1 ? [0.55, 0.4, 1, 0.12] : [0.2, 1, 0.6, 0.14];
          r.quad(x0, y0 - hgt, x1, y1 - hgt, x1, y1, x0, y0, [col[0], col[1], col[2], 0], col);
        }
      }
      for (var s = 0; s < 40; s++) r.circle(((hash2(s, 9) * w * 2 - cam.a * w * 0.3) % w + w) % w, hash2(s, 3) * hz * 0.6, 1, [1, 1, 1, 0.4 + 0.4 * Math.sin(t * 2 + s)]);
      // two parallax mountain ranges
      [[mtnB, H("#3a4a68"), 0.25, 0.55], [mtnA, H("#2a3550"), 0.4, 0.75]].forEach(function (L) {
        var arr = L[0], seg = w / 8, total = seg * arr.length;
        var off = ((-cam.a / (Math.PI * 2)) * total * L[2] * 4 % total + total) % total;
        for (var i = 0; i < arr.length; i++) {
          for (var rep = -1; rep <= 1; rep++) {
            var x = i * seg - off + rep * total;
            if (x > w + seg || x < -seg * 2) continue;
            var pk = arr[i] * hz * 2.2;
            r.tri(x - seg * 0.2, hz, x + seg * 1.2, hz, x + seg / 2, hz - pk, L[1]);
            r.tri(x + seg / 2 - pk * 0.25, hz - pk * 0.72, x + seg / 2 + pk * 0.25, hz - pk * 0.72, x + seg / 2, hz - pk, H("#e8eef8", L[3]));
          }
        }
      });
      r.rect(0, hz - hz * 0.08, w, hz * 0.08 + 1, [FOG[0], FOG[1], FOG[2], 0], FOG);
    }

    function render(w, h, t) {
      var bobY = Math.sin(bobT) * h * 0.008 * (moving > 0 ? 1 : 0.3);
      var bumpX = bump > 0 ? Math.sin(bump * 40) * 6 : 0;
      r.begin(w, h, (shake ? (Math.random() - 0.5) * 14 * shake : 0) + bumpX, shake ? (Math.random() - 0.5) * 10 * shake : 0);
      var hz = h / 2 + bobY;
      drawSky(w, hz, t);
      r.rect(0, hz, w, h - hz, FOG, GROUND0);
      // ground streaks for depth/motion
      for (var g = 1; g < 9; g++) {
        var z = g + ((cam.x + cam.y) % 1);
        var yy = hz + (h / 2) / z;
        r.rect(0, yy, w, 1.2, [0.55, 0.62, 0.75, 0.25 * (1 - g / 9)]);
      }

      var dirX = Math.cos(cam.a), dirY = Math.sin(cam.a), planeX = -dirY * 0.66, planeY = dirX * 0.66;
      var cols = Math.min(360, Math.floor(w / 3)), cw = w / cols;
      var items = [];
      for (var c = 0; c < cols; c++) {
        var camX = 2 * c / cols - 1;
        var rdx = dirX + planeX * camX, rdy = dirY + planeY * camX;
        var mx = Math.floor(cam.x), my = Math.floor(cam.y);
        var ddx = Math.abs(1 / (rdx || 1e-9)), ddy = Math.abs(1 / (rdy || 1e-9));
        var stepX = rdx < 0 ? -1 : 1, stepY = rdy < 0 ? -1 : 1;
        var sdx = rdx < 0 ? (cam.x - mx) * ddx : (mx + 1 - cam.x) * ddx;
        var sdy = rdy < 0 ? (cam.y - my) * ddy : (my + 1 - cam.y) * ddy;
        var side = 0, hit = null, n = 0;
        while (n++ < 64) {
          if (sdx < sdy) { sdx += ddx; mx += stepX; side = 0; } else { sdy += ddy; my += stepY; side = 1; }
          if (mx < 0 || my < 0 || mx >= MW || my >= MH) { hit = "#"; break; }
          if (isWall(mx, my)) { hit = cell(mx, my); break; }
        }
        if (!hit) continue;
        var dist = side === 0 ? (sdx - ddx) : (sdy - ddy);
        if (dist < 0.05) dist = 0.05;
        var wallX = side === 0 ? cam.y + dist * rdy : cam.x + dist * rdx;
        wallX -= Math.floor(wallX);
        items.push({ d: dist, kind: "wall", c: c, hit: hit, side: side, u: wallX, mx: mx, my: my });
      }
      // billboards
      props.forEach(function (p) { items.push(sprite(p.x + 0.5, p.y + 0.5, { prop: p })); });
      foes.forEach(function (f) { if (!slain[f.id]) items.push(sprite(f.fx + 0.5, f.fy + 0.5, { foe: f })); });
      function sprite(sx, sy, o) {
        var rx = sx - cam.x, ry = sy - cam.y;
        var inv = 1 / (planeX * dirY - dirX * planeY);
        var tx = inv * (dirY * rx - dirX * ry), ty = inv * (-planeY * rx + planeX * ry);
        o.kind = "sprite"; o.d = ty; o.tx = tx;
        return o;
      }
      items = items.filter(function (it) { return it.d > 0.15; }).sort(function (a, b) { return b.d - a.d; });
      items.forEach(function (it) {
        var fog = clamp((it.d - 1.5) / 11, 0, 0.9);
        if (it.kind === "wall") drawStrip(it, w, h, hz, cw, fog, t);
        else drawSprite(it, w, h, hz, fog, t);
      });

      drawSnow(w, h, t);
      drawWeapon(w, h, t, bobY);
      if (hurt > 0) r.rect(0, 0, w, h, [0.7, 0, 0, hurt * 0.45]);
      if (dead) r.rect(0, 0, w, h, [0.05, 0, 0, 0.7]);
      r.end({ flash: flash, fx: settings.fx !== false });
      floats = floats.filter(function (f) {
        f.t += 1 / 60;
        f.el.style.transform = "translate(" + Math.round(f.x * w) + "px," + Math.round(f.y * h - f.t * 50) + "px) translate(-50%,-50%)";
        f.el.style.opacity = String(Math.max(0, 1 - f.t));
        if (f.t > 1) { f.el.remove(); return false; }
        return true;
      });
    }

    function drawStrip(it, w, h, hz, cw, fog, t) {
      var lineH = h / it.d, top = hz - lineH / 2, x = it.c * cw;
      var base = WALLC[it.hit] || WALLC["#"];
      var shade = it.side ? 0.78 : 1;
      var col = G.mix(G.scale(base, shade), FOG, fog);
      var u = it.u;
      if (it.hit === "P") {
        var pu = (u * 5) % 1;
        var cap = lineH * 0.16 * (1 - Math.abs(pu - 0.5) * 2);
        r.rect(x, top - cap, cw + 0.6, lineH + cap, col);
        if (pu < 0.1) r.rect(x, top - cap, cw + 0.6, lineH + cap, G.mix(G.scale(base, shade * 0.55), FOG, fog));
        r.rect(x, top + lineH * 0.25, cw + 0.6, Math.max(1, lineH * 0.03), G.mix(H("#4a3220"), FOG, fog));
        r.rect(x, top + lineH * 0.7, cw + 0.6, Math.max(1, lineH * 0.03), G.mix(H("#4a3220"), FOG, fog));
        return;
      }
      if (it.hit === "G") {
        r.rect(x, top, cw + 0.6, lineH, G.mix(H("#10131a"), FOG, fog));
        if ((u * 6) % 1 < 0.22) r.rect(x, top, cw + 0.6, lineH, G.mix(H("#5a6070"), FOG, fog));
        r.rect(x, top + lineH * 0.12, cw + 0.6, lineH * 0.05, G.mix(H("#5a6070"), FOG, fog));
        var glow = 0.5 + 0.5 * Math.sin(t * 3);
        if ((u * 6) % 1 > 0.45 && (u * 6) % 1 < 0.55) r.rect(x, top + lineH * 0.04, cw + 0.6, lineH * 0.05, [0.3, 0.9, 1, (1 - fog) * (0.4 + glow * 0.5)]);
        return;
      }
      r.rect(x, top, cw + 0.6, lineH, col);
      if (it.hit === "W") {
        var mort = G.mix(G.scale(base, shade * 0.6), FOG, fog);
        for (var row = 1; row < 5; row++) r.rect(x, top + lineH * row / 5, cw + 0.6, Math.max(1, lineH * 0.018), mort);
        for (var rw = 0; rw < 5; rw++) {
          var bu = (u * 2 + (rw % 2) * 0.5) % 1;
          if (bu < 0.05) r.rect(x, top + lineH * rw / 5, cw + 0.6, lineH / 5, mort);
          if (hash2(Math.floor(u * 2 + (rw % 2) * 0.5) + it.mx * 7, rw + it.my * 13) > 0.8) r.rect(x, top + lineH * rw / 5 + 1, cw + 0.6, lineH / 5 - 2, G.mix(G.scale(base, shade * 0.88), FOG, fog));
        }
        r.rect(x, top, cw + 0.6, lineH * 0.05, G.mix(H("#e6edf6"), FOG, fog));
      } else {
        var blot = hash2(Math.floor(u * 7) + it.mx * 3, it.my * 5 + Math.floor(u * 3));
        r.rect(x, top + lineH * (0.25 + blot * 0.4), cw + 0.6, lineH * 0.18, G.mix(G.scale(base, shade * (0.8 + blot * 0.3)), FOG, fog));
        var snowCap = lineH * (0.08 + 0.06 * hash2(Math.floor(u * 9), it.mx + it.my));
        r.rect(x, top, cw + 0.6, snowCap, G.mix(H("#eef3fa"), FOG, fog * 0.7));
      }
    }

    function drawSprite(it, w, h, hz, fog, t) {
      var s = h / it.d, sx = (w / 2) * (1 + it.tx / it.d), fy = hz + s / 2;
      if (sx < -s * 2 || sx > w + s * 2) return;
      function fc(c) { return G.mix(c, FOG, fog); }
      r.circle(sx, fy, s * 0.22, [0.2, 0.25, 0.35, 0.25 * (1 - fog)], 0.6);
      if (it.prop) {
        var p = it.prop, k = p.kind;
        if (k === "t") {
          var th = s * (1.5 + p.seed * 0.5);
          r.rect(sx - s * 0.05, fy - s * 0.35, s * 0.1, s * 0.35, fc(H("#4a3222")));
          for (var tier = 0; tier < 4; tier++) {
            var ty0 = fy - s * 0.25 - tier * th * 0.22, tw = s * (0.55 - tier * 0.11);
            r.tri(sx - tw, ty0, sx + tw, ty0, sx, ty0 - th * 0.36, fc(H(tier % 2 ? "#24443a" : "#1d3a32")));
            r.tri(sx - tw * 0.8, ty0 - th * 0.02, sx + tw * 0.3, ty0 - th * 0.02, sx - tw * 0.1, ty0 - th * 0.2, fc(H("#e8eef6", 0.85)));
          }
        } else if (k === "c") {
          var op = opened[key(p.x, p.y)];
          r.roundRect(sx - s * 0.22, fy - s * 0.24, s * 0.44, s * 0.24, s * 0.03, fc(H("#6a4426")));
          r.roundRect(sx - s * 0.23, fy - s * (op ? 0.4 : 0.32), s * 0.46, s * 0.1, s * 0.03, fc(H("#7d5230")));
          r.rect(sx - s * 0.23, fy - s * 0.2, s * 0.46, s * 0.025, fc(H("#c9a14a")));
          if (!op) r.circle(sx, fy - s * 0.2, s * 0.03, fc(H("#ffe08a")), 0.5);
        } else if (k === "r") {
          var lit = runes[key(p.x, p.y)];
          r.quad(sx - s * 0.16, fy, sx + s * 0.16, fy, sx + s * 0.12, fy - s * 0.85, sx - s * 0.1, fy - s * 0.9, fc(H("#5d6474")));
          r.quad(sx - s * 0.1, fy - s * 0.9, sx + s * 0.12, fy - s * 0.85, sx + s * 0.06, fy - s * 0.95, sx - s * 0.04, fy - s * 0.97, fc(H("#e6edf6")));
          var gc = lit ? [0.3, 0.95, 1, 1] : [0.35, 0.4, 0.5, 1];
          for (var rn = 0; rn < 4; rn++) {
            var ry = fy - s * (0.2 + rn * 0.15);
            r.rect(sx - s * 0.02, ry - s * 0.06, s * 0.03, s * 0.12, gc);
            r.quad(sx, ry - s * 0.05, sx + s * 0.06, ry - s * 0.02, sx + s * 0.06, ry, sx, ry - s * 0.03, gc);
          }
          if (lit) r.circle(sx, fy - s * 0.5, s * 0.4, [0.3, 0.9, 1, 0.12 + 0.06 * Math.sin(t * 3)], 0.9);
        } else if (k === "f") {
          r.roundRect(sx - s * 0.22, fy - s * 0.35, s * 0.44, s * 0.35, s * 0.05, fc(H("#7c8494")));
          r.roundRect(sx - s * 0.28, fy - s * 0.42, s * 0.56, s * 0.1, s * 0.05, fc(H("#9aa2b2")));
          var fl = 0.8 + 0.2 * Math.sin(t * 9);
          r.circle(sx, fy - s * 0.52, s * 0.1 * fl, [0.4, 0.85, 1, 0.95], 0.8);
          r.circle(sx, fy - s * 0.58, s * 0.05, [0.9, 1, 1, 1], 0.6);
        } else if (k === "k") {
          for (var lg = 0; lg < 3; lg++) r.quad(sx - s * 0.2, fy - s * 0.02 - lg * s * 0.01, sx + s * 0.2, fy - s * 0.06 + lg * s * 0.02, sx + s * 0.2, fy - s * 0.0 + lg * s * 0.02, sx - s * 0.2, fy + s * 0.03 - lg * s * 0.01, fc(H("#4a3020")));
          for (var fl2 = 0; fl2 < 4; fl2++) {
            var fh = s * (0.25 + 0.1 * Math.sin(t * 10 + fl2 * 2));
            r.tri(sx - s * 0.1 + fl2 * s * 0.06, fy - s * 0.04, sx - s * 0.02 + fl2 * s * 0.06, fy - s * 0.04, sx - s * 0.06 + fl2 * s * 0.06 + Math.sin(t * 7 + fl2) * s * 0.02, fy - s * 0.04 - fh, [1, 0.55 + fl2 * 0.08, 0.15, 0.95]);
          }
          r.circle(sx, fy - s * 0.12, s * 0.35, [1, 0.55, 0.2, 0.15], 0.9);
        }
        return;
      }
      var f = it.foe, d = FOES[f.t];
      var c = f.hitT > 0 ? [1, 1, 1, 1] : fc(H(d.color));
      var eye = H(d.eyes);
      var wind = f.state === "windup" ? 1 - f.timer / d.windup : 0;
      var bob = Math.sin(t * 3 + f.phase) * s * 0.01;
      if (f.t === "h" || f.t === "B") {
        var big = f.t === "B" ? 1.25 : 1;
        var u = s * big;
        var top = fy - u * 0.92 + bob;
        r.rect(sx - u * 0.1, fy - u * 0.35, u * 0.06, u * 0.35, G.scale(c, 0.6)); r.rect(sx + u * 0.04, fy - u * 0.35, u * 0.06, u * 0.35, G.scale(c, 0.6));
        r.quad(sx - u * 0.2, top + u * 0.2, sx + u * 0.2, top + u * 0.2, sx + u * 0.26, fy - u * 0.25, sx - u * 0.26, fy - u * 0.25, fc(H(f.t === "B" ? "#3a3d48" : "#3b3a40")));
        r.roundRect(sx - u * 0.17, top + u * 0.2, u * 0.34, u * 0.3, u * 0.05, G.scale(c, 0.75));
        if (f.t === "B") {
          r.circle(sx, top + u * 0.36, u * 0.07, [1, 0.5, 0.1, 1], 0.8);
          for (var hn = -1; hn <= 1; hn += 2) r.tri(sx + hn * u * 0.06, top + u * 0.04, sx + hn * u * 0.14, top + u * 0.06, sx + hn * u * 0.2, top - u * 0.12, fc(H("#2a2a30")));
        }
        r.circle(sx, top + u * 0.1, u * 0.1, c);
        r.circle(sx - u * 0.035, top + u * 0.1, u * 0.02, eye, 0.9); r.circle(sx + u * 0.035, top + u * 0.1, u * 0.02, eye, 0.9);
        if (wind) r.circle(sx, top + u * 0.1, u * 0.2 * wind, [eye[0], eye[1], eye[2], 0.25 * wind], 0.9);
        // blade: raised during wind-up
        var bx = sx + u * 0.24, by = top + u * 0.45;
        var ang = -0.4 - wind * 1.6;
        var bl = u * (f.t === "B" ? 0.85 : 0.55);
        var ex = bx + Math.sin(ang) * bl * -1, ey = by - Math.cos(ang) * bl;
        r.quad(bx - u * 0.015, by, bx + u * 0.015, by, ex + u * 0.01, ey, ex - u * 0.01, ey, fc(H(f.t === "B" ? "#8a8f9c" : "#7f7a6e")));
        r.rect(bx - u * 0.05, by - u * 0.01, u * 0.1, u * 0.02, fc(H("#3a2a1a")));
      } else if (f.t === "w") {
        var u2 = s, by2 = fy - u2 * 0.3 + bob;
        r.rect(sx - u2 * 0.22, by2, u2 * 0.05, u2 * 0.3, G.scale(c, 0.8)); r.rect(sx + u2 * 0.17, by2, u2 * 0.05, u2 * 0.3, G.scale(c, 0.8));
        r.roundRect(sx - u2 * 0.28, by2 - u2 * 0.14, u2 * 0.56, u2 * 0.2, u2 * 0.1, c);
        r.tri(sx + u2 * 0.26, by2 - u2 * 0.08, sx + u2 * 0.46, by2 - u2 * 0.22, sx + u2 * 0.3, by2, G.scale(c, 0.85));
        var lunge = wind * u2 * 0.05;
        r.circle(sx - u2 * 0.27 - lunge, by2 - u2 * 0.16, u2 * 0.11, c);
        r.tri(sx - u2 * 0.34 - lunge, by2 - u2 * 0.22, sx - u2 * 0.28 - lunge, by2 - u2 * 0.24, sx - u2 * 0.33 - lunge, by2 - u2 * 0.36, c);
        r.tri(sx - u2 * 0.24 - lunge, by2 - u2 * 0.24, sx - u2 * 0.18 - lunge, by2 - u2 * 0.22, sx - u2 * 0.2 - lunge, by2 - u2 * 0.36, c);
        r.roundRect(sx - u2 * 0.46 - lunge, by2 - u2 * 0.17, u2 * 0.14, u2 * 0.07, u2 * 0.03, G.scale(c, 0.9));
        r.circle(sx - u2 * 0.31 - lunge, by2 - u2 * 0.18, u2 * 0.018, eye, 0.9); r.circle(sx - u2 * 0.23 - lunge, by2 - u2 * 0.18, u2 * 0.018, eye, 0.9);
      } else {
        var hy = fy - s * 0.55 + Math.sin(t * 2 + f.phase) * s * 0.06;
        r.circle(sx, hy, s * (0.3 + wind * 0.1), [0.7, 0.5, 1, 0.25], 0.9);
        for (var tl = 0; tl < 4; tl++) r.circle(sx + Math.sin(t * 3 + tl) * s * 0.04, hy + s * 0.08 + tl * s * 0.06, s * (0.08 - tl * 0.015), [0.7, 0.55, 1, 0.5 - tl * 0.1], 0.7);
        r.circle(sx, hy, s * 0.12, f.hitT > 0 ? [1, 1, 1, 1] : [0.85, 0.7, 1, 1], 0.7);
        r.circle(sx - s * 0.04, hy - s * 0.01, s * 0.02, [0.1, 0, 0.2, 1]); r.circle(sx + s * 0.04, hy - s * 0.01, s * 0.02, [0.1, 0, 0.2, 1]);
      }
    }

    function drawSnow(w, h, t) {
      snow.forEach(function (s) {
        var x = ((s[0] * w + Math.sin(t + s[3]) * 20 - cam.a * w * 0.5 * s[2]) % w + w) % w;
        r.circle(x, s[1] * h, 1 + s[2] * 1.5, [1, 1, 1, 0.5 + s[2] * 0.4]);
      });
    }

    function drawWeapon(w, h, t, bobY) {
      var sway = Math.sin(bobT * 0.5) * w * 0.006;
      // shield (left) — raised when blocking
      var up = blockT > 0 ? 1 : 0;
      var shx = w * (0.2 + up * 0.1) + sway, shy = h * (1.02 - up * 0.2) + bobY * 2;
      r.circle(shx, shy, h * 0.2, H("#4a3624"));
      r.circle(shx, shy, h * 0.185, H("#6a4c30"));
      for (var pl = -2; pl <= 2; pl++) r.rect(shx + pl * h * 0.07 - 1, shy - h * 0.18, 2, h * 0.36, H("#4a3624"));
      r.circle(shx, shy, h * 0.05, H("#9aa2b0"));
      r.circle(shx, shy, h * 0.2, [0, 0, 0, 0], 0);
      // spell hand glow
      if (castFx) {
        var cc = castFx.kind === "flame" ? [1, 0.5, 0.15, 1] : castFx.kind === "frost" ? [0.6, 0.9, 1, 1] : castFx.kind === "heal" ? [0.4, 1, 0.6, 1] : [0.6, 0.6, 0.6, 1];
        var p = castFx.t / 0.7;
        r.circle(w * 0.5, h * (0.75 - p * 0.3), h * 0.1 * (1 - p * 0.5), [cc[0], cc[1], cc[2], 1 - p], 0.9);
        if (castFx.kind === "flame" || castFx.kind === "frost") r.circle(w * 0.5, h * 0.5, h * 0.25 * p, [cc[0], cc[1], cc[2], 0.3 * (1 - p)], 0.9);
      }
      // sword (right) — swings from top-right to bottom-left
      var k = 0;
      if (swing) { var dur = swing.heavy ? 0.55 : 0.38; k = Math.sin(Math.min(1, swing.t / dur) * Math.PI); }
      var hx = w * (0.76 - k * 0.22) + sway, hy = h * (0.98 - k * 0.12) + bobY * 2;
      var ang = -0.55 - k * 1.5;
      var len = h * 0.5;
      var tx = hx + Math.cos(ang + Math.PI / 2 + 1.2) * len * 0.2 + Math.sin(-ang) * len * -0.55, ty = hy - Math.cos(ang) * len;
      var px = (ty - hy) / len * h * 0.032, py = -(tx - hx) / len * h * 0.032;
      r.quad(hx - px, hy - py, hx + px, hy + py, tx + px * 0.3, ty + py * 0.3, tx - px * 0.3, ty - py * 0.3, H("#c9d2de"));
      r.quad(hx, hy, hx + px, hy + py, tx + px * 0.3, ty + py * 0.3, tx, ty, H("#eef3fa"));
      r.quad(hx - px * 4, hy - py * 4, hx + px * 4, hy + py * 4, hx + px * 4 + (tx - hx) * 0.03, hy + py * 4 + (ty - hy) * 0.03, hx - px * 4 + (tx - hx) * 0.03, hy - py * 4 + (ty - hy) * 0.03, H("#8a6a3a"));
      if (swing && k > 0.3) r.quad(tx, ty, tx + (hx - tx) * 0.2, ty + (hy - ty) * 0.2, tx + w * 0.12 * k, ty + h * 0.05, tx + w * 0.1 * k, ty - h * 0.02, [1, 1, 1, 0.25 * k]);
    }

    // ---------------------------------------------------------- HUD
    var hudEl = document.createElement("div");
    hudEl.className = "g-hud av-hud";
    hud.appendChild(hudEl);
    var lastHud = "";
    function renderHud() {
      var html = "";
      // compass
      var marks = [];
      ["E", "S", "W", "N"].forEach(function (n, i) { marks.push({ a: i * Math.PI / 2, label: n, cls: "av-cd" }); });
      var targets = [];
      if (!gateOpen()) props.forEach(function (p) { if (p.kind === "r" && !runes[key(p.x, p.y)]) targets.push({ x: p.x, y: p.y, cls: "av-rune", label: "◆" }); });
      else if (!won) foes.forEach(function (f) { if (FOES[f.t].boss && !slain[f.id]) targets.push({ x: f.x, y: f.y, cls: "av-boss", label: "☠" }); });
      targets.forEach(function (tg) { marks.push({ a: Math.atan2(tg.y + 0.5 - cam.y, tg.x + 0.5 - cam.x), label: tg.label, cls: tg.cls }); });
      html += '<div class="av-compass">' + marks.map(function (m) {
        var d = wrapAngle(m.a - cam.a);
        if (Math.abs(d) > 1.3) return "";
        return '<span class="' + m.cls + '" style="left:' + (50 + d / 1.3 * 50).toFixed(1) + '%">' + m.label + "</span>";
      }).join("") + "</div>";
      // foe in front
      var tgt = null;
      for (var i = 1; i <= 3 && !tgt; i++) { var a = ahead(i); if (isWall(a.x, a.y)) break; tgt = foeAt(a.x, a.y); }
      if (tgt) html += '<div class="av-foe"><span>' + esc(FOES[tgt.t].name) + (tgt.slow > 0 ? " ❄" : "") + (tgt.state === "windup" ? ' <b class="av-warn">⚠ striking</b>' : "") + '</span><span class="av-bar foe"><i style="width:' + (tgt.hp / FOES[tgt.t].hp * 100).toFixed(1) + '%"></i></span></div>';
      // threats from other sides
      var side = foes.filter(function (f) { return !slain[f.id] && Math.abs(f.x - hero.x) + Math.abs(f.y - hero.y) === 1 && relDir(f) !== "ahead"; });
      if (side.length) html += '<div class="av-side">' + side.map(function (f) { return "⚠ " + esc(FOES[f.t].name) + " " + relDir(f) + (f.state === "windup" ? " — striking!" : ""); }).join("<br>") + "</div>";
      html += '<div class="av-cross"></div>';
      html += '<div class="av-bars"><span class="av-bar mp"><i style="width:' + (hero.mp / hero.maxMp * 100).toFixed(1) + '%"></i></span>' +
        '<span class="av-bar hp"><i style="width:' + (hero.hp / hero.maxHp * 100).toFixed(1) + '%"></i></span>' +
        '<span class="av-bar sp"><i style="width:' + (hero.sp / hero.maxSp * 100).toFixed(1) + '%"></i></span></div>';
      html += '<div class="av-lv">Lv ' + hero.lv + " · ◈ " + hero.items.potion + " · ◇ " + hero.items.draught + (blockT > 0 ? " · 🛡" : "") + "</div>";
      if (titleT > 0) html += '<div class="av-title" style="opacity:' + Math.min(1, titleT).toFixed(2) + '"><div class="av-logo">ASHEN WILDS</div><div class="g-sub">Awaken the runestones. Slay the Warden. Every action is code.</div><div class="g-dim">' + esc(fmt("hero", "walk", [2])) + " · " + esc(fmt("hero", "turn", ["right"])) + " · " + esc(fmt("game", "help", [])) + "</div></div>";
      else if (msg.t > 0) html += '<div class="g-center av-msg" style="opacity:' + Math.min(1, msg.t).toFixed(2) + '">' + esc(msg.text) + "</div>";
      if (html !== lastHud) { hudEl.innerHTML = html; lastHud = html; }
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
      raf = root.requestAnimationFrame(frame);
    }
    raf = root.requestAnimationFrame(frame);

    con.print("⚔  ASHEN WILDS — every action is code. Type " + fmt("game", "help", []) + " for commands.", "gc-head");
    if (save && save.hero) con.print("Welcome back, level " + hero.lv + " wanderer. Runestones lit: " + RUNES.filter(function (x) { return runes[x]; }).length + "/3.", "gc-ok");
    else con.print("Try " + fmt("hero", "walk", [2]) + ", " + fmt("hero", "turn", ["right"]) + " and " + fmt("hero", "look", []) + ". When a foe winds up, " + fmt("hero", "block", []) + "!", "gc-dim");

    return {
      schema: SCHEMA,
      exec: function (cmd) { var hnd = handlers[cmd.obj] && handlers[cmd.obj][cmd.method]; if (hnd) hnd.apply(null, cmd.args); },
      destroy: function () { alive = false; root.cancelAnimationFrame(raf); persist(true); },
      _state: function () { return { x: hero.x, y: hero.y, dir: hero.dir, hp: hero.hp, lv: hero.lv, xp: hero.xp, queue: queue.length, question: !!question, menu: menuView, runes: Object.keys(runes).length, gate: gateOpen(), slain: Object.keys(slain).length, won: won, dead: dead }; },
      _teleport: function (x, y, dir) { hero.x = x; hero.y = y; if (dir !== undefined) hero.dir = dir; cam.x = x + 0.5; cam.y = y + 0.5; cam.a = hero.dir * Math.PI / 2; },
      _foes: function () { return foes.filter(function (f) { return !slain[f.id]; }).map(function (f) { return { t: f.t, x: f.x, y: f.y, hp: f.hp, state: f.state }; }); },
      _lightAll: function () { RUNES.forEach(function (k) { runes[k] = true; }); },
    };
  }

  SH.games = SH.games || {};
  SH.games.vale = { create: create, schema: SCHEMA, title: "Ashen Wilds", MAP: MAP };
})(window);
