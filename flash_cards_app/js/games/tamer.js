// tamer.js — "Byte Tamers": a creature-taming RPG driven entirely by code.
//
// Pick a starter beast, walk through tall grass to meet wild ones, battle
// them turn by turn and catch them with capsules. Basic moves always land;
// signature moves and capsule throws ask a course question, so knowing the
// material is how you win. Three types form a cycle:
//   Logic beats Data, Data beats Net, Net beats Logic.
// Progress is saved per course in localStorage.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var G = SH.gfx;
  var H = G.hex;
  var esc = SH.util.escapeHtml;

  var MAP = [
    "################################",
    "#TTTTTTTTTTT~~~~TTTTTTTTTTTTTTT#",
    "#T,,,,,,,,,T~~~~T,,,,,,,,,,C,,T#",
    "#T,,,,,,,,,T~~~~T,,,,,,,,,,,,,T#",
    "#T,,,,:::::::==::::::::::::,,,T#",
    "#T,,,,:,,,,T~~~~T,,,,,,,,,:,,,T#",
    "#TTTT,:,TTTT~~~~TTTTTTT,,,:,TTT#",
    "#.....:.......~~.......,,,:....#",
    "#.BBB.:.......~~..A....,,,:....#",
    "#.BHB.:::::::::==::::::::::....#",
    "#.....:.......~~..........,,,,.#",
    "#..P..:..S....~~.........,,,,,.#",
    "#.....:.......~~..........,,,,.#",
    "#,,,,,:,,,,...~~...TT.....,,,,.#",
    "#,,,,,:,,,,...~~...TT..........#",
    "#,,,,,:,,,,....................#",
    "#TTTTTTTTTTTTTTTTTTTTTTTTTTTTTT#",
    "################################",
  ];
  var MW = MAP[0].length, MH = MAP.length;
  var SOLID = "#T~BHPAC";

  var TYPES = { logic: { name: "Logic", color: "#b36bff", beats: "data" }, data: { name: "Data", color: "#ffb347", beats: "net" }, net: { name: "Net", color: "#3ec8ff", beats: "logic" } };

  // Original creatures. base = [hp, atk, def, spd]
  var SPECIES = {
    bytepup: { name: "Bytepup", type: "data", base: [44, 52, 44, 50], color: "#ffb347", moves: ["Tackle", "Byte Bite"], blurb: "A loyal pup that buries spare bits for later." },
    boolbat: { name: "Boolbat", type: "logic", base: [40, 50, 40, 60], color: "#9d4dff", moves: ["Wing Flick", "True Strike"], blurb: "Only ever sees in two states: awake or asleep." },
    pingeon: { name: "Pingeon", type: "net", base: [42, 48, 42, 58], color: "#3ec8ff", moves: ["Peck", "Echo Request"], blurb: "Flies out, comes back, and reports how long it took." },
    stackrab: { name: "Stackrab", type: "data", base: [46, 48, 58, 34], color: "#ff5d5d", moves: ["Pinch", "Stack Smash"], blurb: "Its shell grows one tier per meal. Last in, first out." },
    lambdug: { name: "Lambdug", type: "logic", base: [40, 56, 40, 52], color: "#6fe86a", moves: ["Nibble", "Lambda Lash"], blurb: "An anonymous little bug. Nobody knows its name." },
    packetoad: { name: "Packetoad", type: "net", base: [52, 46, 50, 36], color: "#2fd6a0", moves: ["Slap", "Packet Burst"], blurb: "Carries messages on its back. Sometimes drops one." },
    glitchling: { name: "Glitchling", type: "logic", base: [48, 62, 46, 62], color: "#ff3df2", moves: ["Flicker", "Segfault"], blurb: "Rare. Appears only when something isn't quite right." },
  };
  var STARTERS = ["bytepup", "boolbat", "pingeon"];

  var ZONES = [
    { name: "Route Zero", test: function (x, y) { return y >= 13 && x <= 10; }, pool: ["stackrab", "packetoad", "lambdug"], lv: [2, 4] },
    { name: "Recursion Woods", test: function (x, y) { return y <= 6 && x <= 11; }, pool: ["boolbat", "lambdug", "pingeon"], lv: [3, 6] },
    { name: "Bandwidth Fields", test: function (x, y) { return x >= 22 && y >= 7; }, pool: ["packetoad", "stackrab", "bytepup"], lv: [4, 7] },
    { name: "Summit Heap", test: function (x, y) { return y <= 6 && x >= 16; }, pool: ["boolbat", "pingeon", "lambdug", "glitchling"], lv: [6, 10] },
  ];
  var TRAINERS = {
    A: { name: "Ace Nadia", team: [["stackrab", 6], ["pingeon", 7]], reward: 3, intro: "A fresh tamer! Let's see if your code compiles.", lose: "Clean win. Go challenge the Champion up on Summit Heap." },
    C: { name: "Champion Rex", team: [["lambdug", 9], ["packetoad", 10], ["glitchling", 12]], reward: 5, intro: "I've been waiting. Show me everything you've learned.", lose: "Incredible… you're the new Champion of the Byte League!", needs: "A" },
  };

  var SCHEMA = {
    objects: {
      tamer: { type: "Tamer", methods: {
        move: { args: ["dir", "int?"], doc: "walk N tiles (default 1)" },
        face: { args: ["dir"], doc: "turn without moving" },
        look: { args: [], doc: "describe what's around you" },
        interact: { args: [], doc: "talk / heal / challenge what you're facing" },
        choose: { args: ["str"], doc: "pick your starter beast" },
        status: { args: [], doc: "show your team and items" },
      } },
      battle: { type: "Battle", methods: {
        attack: { args: ["str"], doc: "use a move by name (or 1 / 2)" },
        capsule: { args: [], doc: "throw a capsule at a wild beast" },
        switch_to: { args: ["int"], doc: "send out team member N" },
        run: { args: [], doc: "escape a wild battle" },
        answer: { args: ["letter"], doc: "answer the current question" },
      } },
      party: { type: "Party", methods: {
        show: { args: [], doc: "list your team" },
        swap: { args: ["int", "int"], doc: "reorder two team members" },
        rename: { args: ["int", "str"], doc: "give a team member a nickname" },
      } },
      menu: { type: "Menu", methods: {
        open: { args: [], doc: "open the menu" },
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

  var DV = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
  function ri(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function hash2(x, y) { var h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }
  function norm(s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ""); }

  // ------------------------------------------------------------ beasts
  function stats(sp, lv) {
    var b = SPECIES[sp].base;
    return {
      maxHp: Math.floor(b[0] * lv / 18) + lv + 12,
      atk: Math.floor(b[1] * lv / 22) + 5,
      def: Math.floor(b[2] * lv / 22) + 5,
      spd: Math.floor(b[3] * lv / 22) + 5,
    };
  }
  function makeBeast(sp, lv) {
    var s = stats(sp, lv);
    return { sp: sp, lv: lv, xp: 0, hp: s.maxHp, nick: "" };
  }
  function full(b) { var s = stats(b.sp, b.lv); return Object.assign({}, b, s); }
  function bname(b) { return b.nick || SPECIES[b.sp].name; }
  function needXp(lv) { return 12 + lv * 9; }
  function mult(moveType, defType) {
    if (TYPES[moveType] && TYPES[moveType].beats === defType) return 2;
    if (TYPES[defType] && TYPES[defType].beats === moveType) return 0.5;
    return 1;
  }

  function create(env) {
    var r = env.r, hud = env.hud, con = env.console, sound = env.sound, fmt = con.fmt;
    var settings = env.profile.get().settings;
    sound.enabled = settings.sound !== false;

    var grid = MAP.map(function (row) { return row.split(""); });
    var start = null, heal = null, npcs = {};
    grid.forEach(function (row, y) {
      row.forEach(function (c, x) {
        if (c === "S") { start = { x: x, y: y }; row[x] = "."; }
        if (c === "H") heal = { x: x, y: y + 1 };
        if (c === "P" || c === "A" || c === "C") npcs[c] = { x: x, y: y };
      });
    });

    // ---------------------------------------------------------- state
    var me, team, capsules, beat, dex, storage;
    function fresh() {
      me = { x: start.x, y: start.y, facing: "west" };
      team = []; capsules = 5; beat = {}; dex = { seen: {}, caught: {} }; storage = [];
    }
    fresh();
    var save = env.profile.get().tamer;
    if (save && save.me) {
      me = Object.assign(me, save.me);
      team = (save.team || []).filter(function (b) { return SPECIES[b.sp]; });
      capsules = save.capsules === undefined ? 5 : save.capsules;
      beat = save.beat || {};
      dex = save.dex || dex;
      storage = save.storage || [];
    }
    function persist(quiet) {
      env.profile.update(function (p) {
        p.tamer = { me: { x: me.x, y: me.y, facing: me.facing }, team: team, capsules: capsules, beat: beat, dex: dex, storage: storage };
      });
      if (!quiet) con.print("💾 Progress saved.", "gc-ok");
    }

    var anim = { x: me.x, y: me.y }, cam = { x: me.x, y: me.y };
    var queue = [], busy = 0;
    var mode = "world"; // world | battle
    var battle = null, question = null, menuView = null, dialog = null;
    var trans = 0, transTo = null;
    var particles = [], floats = [];
    var shake = 0, flash = 0;
    var newGameArmed = false;

    function cell(x, y) { return (grid[y] || [])[x] || "#"; }
    function zoneAt(x, y) { for (var i = 0; i < ZONES.length; i++) if (ZONES[i].test(x, y)) return ZONES[i]; return null; }
    function areaName(x, y) { var z = zoneAt(x, y); return z ? z.name : "Port Kernel"; }
    function describe(x, y) {
      var c = cell(x, y);
      return {
        "#": "a rock wall", T: "a tree", "~": "water", ".": "short grass", ",": "tall grass", ":": "a path", "=": "a bridge",
        B: "a house", H: "the Healing Center", P: "Professor Hex", A: TRAINERS.A.name, C: TRAINERS.C.name,
      }[c] || "something";
    }
    function lead() { for (var i = 0; i < team.length; i++) if (team[i].hp > 0) return i; return -1; }

    // ---------------------------------------------------------- effects
    function float(text, fx, fy, color) {
      var el = document.createElement("div");
      el.className = "gq-float";
      el.textContent = text;
      el.style.color = color || "#fff";
      hud.appendChild(el);
      floats.push({ el: el, x: fx, y: fy, t: 0 });
    }
    function burst(fx, fy, color, n) {
      for (var i = 0; i < (n || 16); i++) {
        var a = Math.random() * Math.PI * 2, s = 0.1 + Math.random() * 0.25;
        particles.push({ x: fx, y: fy, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 0.1, life: 0.5 + Math.random() * 0.6, c: color, size: 0.006 + Math.random() * 0.008 });
      }
    }
    function blocked(msg) { con.print(msg, "gc-warn"); }
    function canAct(kind) {
      if (trans > 0) { blocked("Hold on…"); return false; }
      if (menuView) { blocked("The menu is open. Close it first: " + fmt("menu", "close", [])); return false; }
      if (question && kind !== "answer") { blocked("Answer the question first: " + fmt("battle", "answer", [{ letter: "B" }])); return false; }
      if (kind === "world" && mode === "battle") { blocked("You're in a battle! Try " + fmt("battle", "attack", ["1"])); return false; }
      if (kind === "battle" && mode !== "battle") { blocked("You're not in a battle. Walk through tall grass to find wild beasts."); return false; }
      if (kind === "battle" && battle && battle.busy) { blocked("Wait for the turn to finish…"); return false; }
      return true;
    }

    // ---------------------------------------------------------- questions
    function ask(title, onAnswer) {
      var ch = env.questions.draw();
      if (!ch) { onAnswer(true); return; }
      question = { ch: ch, onAnswer: onAnswer };
      var box = document.createElement("div");
      box.className = "g-panel g-question gq-qbox";
      box.innerHTML = '<div class="gq-title">' + esc(title) + "</div>" + SH.gameKit.questionHtml(ch, function (l) { return fmt("battle", "answer", [{ letter: l }]); });
      hud.appendChild(box);
      con.print(title + ": " + ch.prompt, "gc-q");
      ch.options.forEach(function (o, i) { con.print("  " + ch.letters[i] + ") " + o, "gc-q"); });
      con.print("→ " + fmt("battle", "answer", [{ letter: "B" }]), "gc-dim");
      sound.zap();
    }
    function answer(a) {
      if (!question) { con.print("There's no question to answer right now.", "gc-warn"); return; }
      var q = question, res = q.ch.check(a);
      if (!res.valid) { con.print("Pick one of " + q.ch.letters.split("").join(", ") + " (or 1–" + q.ch.options.length + ").", "gc-err"); return; }
      question = null;
      var box = hud.querySelector(".gq-qbox");
      if (box) box.remove();
      if (res.right) { con.print("✔ Correct!", "gc-ok"); sound.ok(); }
      else { con.print("✘ Not quite — the answer was " + q.ch.letters[q.ch.correct] + ") " + q.ch.options[q.ch.correct] + (q.ch.q.explanation ? ". " + q.ch.q.explanation : ""), "gc-err"); sound.bad(); }
      q.onAnswer(res.right);
    }

    // ---------------------------------------------------------- world
    function step(dir) {
      me.facing = dir;
      var nx = me.x + DV[dir][0], ny = me.y + DV[dir][1], c = cell(nx, ny);
      if (SOLID.indexOf(c) !== -1) {
        var what = describe(nx, ny);
        con.print("Bonk — " + what + " is in the way" + ("HPAC".indexOf(c) !== -1 ? ". Try " + fmt("tamer", "interact", []) : "."), "gc-dim");
        queue.length = 0;
        return;
      }
      if (c === "," && !team.length) {
        con.print("Professor Hex: Wait! Wild beasts live in the tall grass. Come see me first — I'm just west of you.", "gc-q");
        queue.length = 0;
        return;
      }
      me.x = nx; me.y = ny;
      busy = 0.13;
      sound.type();
      var a = areaName(me.x, me.y);
      if (a !== lastArea) { lastArea = a; banner = { text: a, t: 2.2 }; }
      if (c === "," && lead() >= 0 && Math.random() < 0.16) {
        queue.length = 0;
        var z = zoneAt(me.x, me.y) || ZONES[0];
        var sp = z.pool[Math.random() < 0.08 && z.pool.indexOf("glitchling") >= 0 ? z.pool.indexOf("glitchling") : ri(0, Math.min(2, z.pool.length - 1))];
        startBattle({ wild: true, foes: [makeBeast(sp, ri(z.lv[0], z.lv[1]))] });
      }
    }
    var lastArea = areaName(me.x, me.y);
    var banner = { text: lastArea, t: 2.2 };

    function say(name, lines) {
      dialog = { name: name, lines: lines, t: lines.length * 4.5, total: lines.length * 4.5 };
      lines.forEach(function (l) { con.print(name + ": " + l, "gc-q"); });
    }

    function interact() {
      var tx = me.x + DV[me.facing][0], ty = me.y + DV[me.facing][1], c = cell(tx, ty);
      if (c === "H" || (c === "B" && heal && Math.abs(tx - heal.x) <= 1 && ty === heal.y - 1)) {
        if (!team.length) { say("Nurse Ivy", ["Welcome to the Healing Center! Come back once you have a beast."]); return; }
        team.forEach(function (b) { b.hp = full(b).maxHp; });
        var gave = capsules < 5 ? 5 - capsules : 0;
        capsules = Math.max(capsules, 5);
        say("Nurse Ivy", ["Your team is fully healed!" + (gave ? (gave > 1 ? " Here are " + gave + " capsules" : " Here's a capsule") + " too." : "") + " I saved your progress."]);
        burst(0.5, 0.5, H("#ff7ad9"), 24);
        sound.fanfare();
        persist(true);
        return;
      }
      if (c === "P") {
        if (!team.length) {
          say("Professor Hex", [
            "Ah, a new tamer! Every action in this world is code — you already know " + fmt("tamer", "move", [{ dir: "west" }]) + ".",
            "Pick a partner: " + STARTERS.map(function (s) { return fmt("tamer", "choose", [s]); }).join("  ·  "),
            "Bytepup is Data, Boolbat is Logic, Pingeon is Net. Logic beats Data, Data beats Net, Net beats Logic.",
          ]);
          openStarter();
        } else {
          var caught = Object.keys(dex.caught).length, seen = Object.keys(dex.seen).length;
          say("Professor Hex", ["Your Bytedex: " + seen + " seen, " + caught + " caught of " + Object.keys(SPECIES).length + ".",
            "Weaken a wild beast first, then " + fmt("battle", "capsule", []) + ". Answer my question right and it almost always works."]);
        }
        return;
      }
      if (c === "A" || c === "C") {
        var tr = TRAINERS[c];
        if (beat[c]) { say(tr.name, [tr.lose]); return; }
        if (lead() < 0) { say(tr.name, ["Your team is exhausted. Heal up at the Healing Center first."]); return; }
        if (tr.needs && !beat[tr.needs]) { say(tr.name, ["Beat " + TRAINERS[tr.needs].name + " first. She's east of the river."]); return; }
        say(tr.name, [tr.intro]);
        startBattle({ wild: false, trainer: c, foes: tr.team.map(function (t) { return makeBeast(t[0], t[1]); }) });
        return;
      }
      con.print("You face " + describe(tx, ty) + ". Nothing to do here.", "gc-dim");
    }

    function openStarter() {
      var m = ensureMenu();
      menuView = "starter";
      m.innerHTML = "<h3>Choose your partner</h3><div class=\"bt-starters\">" + STARTERS.map(function (s) {
        var d = SPECIES[s];
        return '<div class="bt-card"><b style="color:' + d.color + '">' + d.name + '</b> <span class="bt-type" style="--tc:' + TYPES[d.type].color + '">' + TYPES[d.type].name + "</span><p>" + esc(d.blurb) + "</p><code>" + esc(fmt("tamer", "choose", [s])) + "</code></div>";
      }).join("") + "</div>";
    }

    function choose(name) {
      if (team.length) { con.print("You already have a partner.", "gc-dim"); return; }
      var sp = norm(name);
      if (STARTERS.indexOf(sp) === -1) { con.print("Choose one of: " + STARTERS.join(", "), "gc-err"); return; }
      closeMenu(true);
      var b = makeBeast(sp, 5);
      team.push(b);
      dex.seen[sp] = true; dex.caught[sp] = true;
      say("Professor Hex", [SPECIES[sp].name + " chose you too! Head into the tall grass to find wild beasts. Heal at the house with the pink roof."]);
      sound.fanfare();
      persist(true);
    }

    function look() {
      var out = ["north", "south", "east", "west"].map(function (d) { return d + ": " + describe(me.x + DV[d][0], me.y + DV[d][1]); });
      con.print("You're in " + areaName(me.x, me.y) + ", facing " + me.facing + ". " + out.join(" · "), "gc-dim");
      var z = zoneAt(me.x, me.y);
      if (z) con.print("Wild beasts here are level " + z.lv[0] + "–" + z.lv[1] + ".", "gc-dim");
    }

    function showTeam() {
      if (!team.length) { con.print("You don't have any beasts yet. Talk to Professor Hex.", "gc-warn"); return; }
      team.forEach(function (b, i) {
        var f = full(b);
        con.print((i + 1) + ". " + bname(b) + (b.nick ? " (" + SPECIES[b.sp].name + ")" : "") + " · Lv " + b.lv + " · " + TYPES[SPECIES[b.sp].type].name + " · HP " + b.hp + "/" + f.maxHp + (b.hp <= 0 ? " (fainted)" : ""), b.hp > 0 ? "gc-ok" : "gc-err");
      });
      con.print("Capsules: " + capsules + " · Bytedex " + Object.keys(dex.caught).length + "/" + Object.keys(SPECIES).length + (storage.length ? " · " + storage.length + " in storage" : ""), "gc-dim");
    }

    // ---------------------------------------------------------- battle
    function startBattle(opts) {
      battle = { wild: opts.wild, trainer: opts.trainer, foes: opts.foes, fi: 0, mine: lead(), busy: false, anim: null, joined: {}, needSwitch: false };
      battle.joined[battle.mine] = true;
      opts.foes.forEach(function (f) { dex.seen[f.sp] = true; });
      dialog = null;
      transTo = "battle"; trans = 0.7; flash = 0.3;
      sound.hit();
      var foe = opts.foes[0];
      con.print(opts.wild ? "🌿 A wild " + SPECIES[foe.sp].name + " (Lv " + foe.lv + ") appeared!" : "⚔ " + TRAINERS[opts.trainer].name + " sends out " + SPECIES[foe.sp].name + " (Lv " + foe.lv + ")!", "gc-head");
      con.print("Go, " + bname(team[battle.mine]) + "! " + movesHelp(), "gc-dim");
    }
    function movesHelp() {
      var b = team[battle.mine];
      var mv = SPECIES[b.sp].moves;
      return fmt("battle", "attack", [mv[0]]) + " (always hits) · " + fmt("battle", "attack", [mv[1]]) + " (answer to land)" + (battle.wild ? " · " + fmt("battle", "capsule", []) + " · " + fmt("battle", "run", []) : "");
    }
    function foe() { return battle.foes[battle.fi]; }
    function mine() { return team[battle.mine]; }

    function damage(att, def, power, mtype) {
      var a = full(att), d = full(def);
      var m = mult(mtype, SPECIES[def.sp].type);
      var stab = mtype === SPECIES[att.sp].type ? 1.25 : 1;
      var base = ((2 * att.lv / 5 + 2) * power * a.atk / d.def) / 50 + 2;
      var crit = Math.random() < 0.08 ? 1.5 : 1;
      return { n: Math.max(1, Math.floor(base * m * stab * crit * (0.85 + Math.random() * 0.15))), m: m, crit: crit > 1 };
    }
    function hitFoe(res, label) {
      var f = foe();
      f.hp = Math.max(0, f.hp - res.n);
      float("-" + res.n, 0.72, 0.3, res.m > 1 ? "#ffe36e" : "#fff");
      burst(0.72, 0.36, H(TYPES[SPECIES[mine().sp].type].color), 18);
      battle.anim = { who: "mine", t: 0 };
      shake = 0.35; sound.hit();
      con.print(label + " " + res.n + " damage" + (res.crit ? " — critical hit!" : "") + (res.m > 1 ? " It's super effective!" : res.m < 1 ? " It's not very effective…" : ""), res.m > 1 ? "gc-ok" : "");
    }
    function attack(name) {
      var b = mine(), mv = SPECIES[b.sp].moves, k = norm(name);
      var idx = k === "1" ? 0 : k === "2" ? 1 : mv.map(norm).indexOf(k);
      if (idx < 0) { con.print(bname(b) + " knows: " + mv.join(", ") + ". Try " + fmt("battle", "attack", [mv[0]]), "gc-err"); return; }
      if (idx === 0) {
        hitFoe(damage(b, foe(), 40, "none"), bname(b) + " used " + mv[0] + "!");
        endPlayerTurn();
      } else {
        battle.busy = true;
        ask("⚡ " + mv[1] + " — answer to land it", function (right) {
          if (right) hitFoe(damage(b, foe(), 75, SPECIES[b.sp].type), bname(b) + " used " + mv[1] + "!");
          else { con.print(bname(b) + "'s " + mv[1] + " missed!", "gc-err"); battle.anim = { who: "miss", t: 0 }; }
          endPlayerTurn();
        });
      }
    }
    function endPlayerTurn() {
      battle.busy = true;
      if (foe().hp <= 0) { later(0.8, foeFainted); return; }
      later(0.8, foeTurn);
    }
    function later(sec, fn) { queue.push({ wait: sec }); queue.push({ fn: fn }); }
    function foeTurn() {
      if (!battle) return;
      var f = foe(), b = mine();
      var mv = SPECIES[f.sp].moves;
      var special = Math.random() < 0.35;
      var res = damage(f, b, special ? 70 : 40, special ? SPECIES[f.sp].type : "none");
      b.hp = Math.max(0, b.hp - res.n);
      battle.anim = { who: "foe", t: 0 };
      float("-" + res.n, 0.28, 0.6, "#ff7a8a");
      shake = 0.5; flash = res.m > 1 ? 0.25 : 0.1; sound.hit();
      con.print((battle.wild ? "Wild " : "Foe ") + SPECIES[f.sp].name + " used " + mv[special ? 1 : 0] + "! " + res.n + " damage to " + bname(b) + (res.m > 1 ? " — super effective!" : res.m < 1 ? " — not very effective." : "."), "gc-err");
      if (b.hp <= 0) { later(0.7, mineFainted); return; }
      battle.busy = false;
    }
    function gainXp(amount) {
      Object.keys(battle.joined).forEach(function (k) {
        var b = team[+k];
        if (!b || b.hp <= 0) return;
        var share = +k === battle.mine ? amount : Math.ceil(amount / 2);
        b.xp += share;
        var before = full(b).maxHp;
        while (b.xp >= needXp(b.lv)) {
          b.xp -= needXp(b.lv); b.lv++;
          var after = full(b).maxHp;
          b.hp = Math.min(after, b.hp + (after - before));
          before = after;
          con.print("⬆ " + bname(b) + " grew to level " + b.lv + "!", "gc-head");
          sound.coin();
        }
      });
    }
    function foeFainted() {
      var f = foe();
      con.print((battle.wild ? "Wild " : "Foe ") + SPECIES[f.sp].name + " fainted!", "gc-ok");
      gainXp(f.lv * (battle.wild ? 9 : 13));
      if (!battle.wild && battle.fi < battle.foes.length - 1) {
        battle.fi++;
        var nf = foe();
        con.print(TRAINERS[battle.trainer].name + " sends out " + SPECIES[nf.sp].name + " (Lv " + nf.lv + ")!", "gc-head");
        battle.busy = false;
        return;
      }
      if (!battle.wild) {
        var tr = TRAINERS[battle.trainer];
        beat[battle.trainer] = true;
        capsules += tr.reward;
        var g = env.profile.addXp(battle.trainer === "C" ? 200 : 80, battle.trainer === "C" ? 60 : 25);
        con.print("🏆 You beat " + tr.name + "! +" + tr.reward + " capsules." + (g.leveled ? " Arcade level " + g.level + "!" : ""), "gc-head");
        say(tr.name, [tr.lose]);
        sound.fanfare();
      } else {
        env.profile.addXp(f.lv * 2, 1);
      }
      endBattle();
    }
    function mineFainted() {
      con.print(bname(mine()) + " fainted!", "gc-err");
      if (lead() < 0) {
        con.print("💫 All your beasts fainted… you rush back to the Healing Center.", "gc-err");
        team.forEach(function (b) { b.hp = full(b).maxHp; });
        me.x = heal.x; me.y = heal.y; me.facing = "north";
        anim.x = me.x; anim.y = me.y;
        endBattle();
        return;
      }
      battle.needSwitch = true;
      battle.busy = false;
      con.print("Send out another beast: " + fmt("battle", "switch_to", [lead() + 1]), "gc-warn");
    }
    function switchTo(n) {
      var i = n - 1;
      if (i < 0 || i >= team.length) { con.print("Pick a team slot from 1 to " + team.length + ".", "gc-err"); return; }
      if (team[i].hp <= 0) { con.print(bname(team[i]) + " has fainted and can't battle.", "gc-err"); return; }
      if (i === battle.mine) { con.print(bname(team[i]) + " is already out!", "gc-dim"); return; }
      var forced = battle.needSwitch;
      battle.mine = i; battle.joined[i] = true; battle.needSwitch = false;
      con.print("Go, " + bname(team[i]) + "! " + movesHelp(), "gc-ok");
      if (!forced) endPlayerTurn();
    }
    function throwCapsule() {
      if (!battle.wild) { con.print("You can't catch another tamer's beast!", "gc-warn"); return; }
      if (capsules <= 0) { con.print("You're out of capsules. The Healing Center refills them.", "gc-warn"); return; }
      capsules--;
      battle.busy = true;
      ask("🔮 Capsule — answer to boost the catch rate", function (right) {
        var f = foe(), ratio = f.hp / full(f).maxHp;
        var chance = right ? clamp(0.5 + (1 - ratio) * 0.45, 0, 0.95) : clamp(0.08 + (1 - ratio) * 0.25, 0, 0.4);
        if (f.sp === "glitchling") chance *= 0.7;
        battle.anim = { who: "capsule", t: 0, ok: Math.random() < chance };
        var ok = battle.anim.ok;
        con.print("You threw a capsule… (" + Math.round(chance * 100) + "% chance)", "gc-dim");
        later(1.3, function () {
          if (ok) {
            dex.caught[f.sp] = true;
            var nb = { sp: f.sp, lv: f.lv, xp: 0, hp: Math.max(1, f.hp), nick: "" };
            if (team.length < 6) team.push(nb); else storage.push(nb);
            con.print("🎉 Gotcha! " + SPECIES[f.sp].name + " was caught" + (team.length >= 6 && storage.indexOf(nb) >= 0 ? " and sent to storage." : " and joined your team!"), "gc-head");
            burst(0.72, 0.36, H("#ffe36e"), 30);
            sound.fanfare();
            var g = env.profile.addXp(15 + f.lv * 2, 3);
            if (g.leveled) con.print("⭐ Arcade level " + g.level + "!", "gc-ok");
            endBattle();
          } else {
            con.print("Oh no! " + SPECIES[f.sp].name + " broke free!", "gc-err");
            battle.anim = null;
            foeTurn();
          }
        });
      });
    }
    function run() {
      if (!battle.wild) { con.print("There's no running from a tamer battle!", "gc-warn"); return; }
      if (Math.random() < 0.75) { con.print("🏃 Got away safely.", "gc-ok"); endBattle(); }
      else { con.print("Couldn't get away!", "gc-err"); endPlayerTurn(); }
    }
    function endBattle() {
      battle = null; question = null; queue.length = 0;
      var box = hud.querySelector(".gq-qbox"); if (box) box.remove();
      transTo = "world"; trans = 0.5;
      persist(true);
      env.onProfile && env.onProfile();
    }

    // ---------------------------------------------------------- menu
    function ensureMenu() {
      var m = hud.querySelector(".gq-menu");
      if (!m) { m = document.createElement("div"); m.className = "g-panel gq-menu"; hud.appendChild(m); }
      return m;
    }
    function openMenu(view) {
      menuView = view;
      var m = ensureMenu();
      var back = "<p class=\"g-dim\"><code>" + esc(fmt("menu", "select", ["back"])) + "</code> · <code>" + esc(fmt("menu", "close", [])) + "</code></p>";
      if (view === "team") {
        m.innerHTML = "<h3>Team</h3>" + (team.length ? "<ul class=\"g-list\">" + team.map(function (b, i) {
          var f = full(b);
          return "<li>" + (i + 1) + ". <b style=\"color:" + SPECIES[b.sp].color + "\">" + esc(bname(b)) + "</b> Lv " + b.lv + " <span class=\"bt-type\" style=\"--tc:" + TYPES[SPECIES[b.sp].type].color + "\">" + TYPES[SPECIES[b.sp].type].name + "</span> HP " + b.hp + "/" + f.maxHp + "</li>";
        }).join("") + "</ul><p class=\"g-dim\"><code>" + esc(fmt("party", "swap", [1, 2])) + "</code> · <code>" + esc(fmt("party", "rename", [1, "Sparky"])) + "</code></p>" : "<p>No beasts yet.</p>") + back;
      } else if (view === "bytedex") {
        m.innerHTML = "<h3>Bytedex</h3><ul class=\"g-list\">" + Object.keys(SPECIES).map(function (k) {
          var d = SPECIES[k], seen = dex.seen[k], caught = dex.caught[k];
          return "<li>" + (caught ? "◉" : seen ? "○" : "·") + " " + (seen ? "<b style=\"color:" + d.color + "\">" + d.name + "</b> <span class=\"bt-type\" style=\"--tc:" + TYPES[d.type].color + "\">" + TYPES[d.type].name + "</span>" + (caught ? " — " + esc(d.blurb) : "") : "???") + "</li>";
        }).join("") + "</ul>" + back;
      } else if (view === "types") {
        m.innerHTML = "<h3>Type cycle</h3><p><b style=\"color:#b36bff\">Logic</b> beats <b style=\"color:#ffb347\">Data</b> · <b style=\"color:#ffb347\">Data</b> beats <b style=\"color:#3ec8ff\">Net</b> · <b style=\"color:#3ec8ff\">Net</b> beats <b style=\"color:#b36bff\">Logic</b></p><p>Super-effective moves deal double damage; resisted moves deal half. A beast's signature move matches its type and gets a 25% bonus.</p>" + back;
      } else {
        m.innerHTML = "<h3>Menu</h3><ul class=\"g-menu\">" + ["team", "bytedex", "types", "save", "quit"].map(function (it) {
          return "<li><code>" + esc(fmt("menu", "select", [it])) + "</code></li>";
        }).join("") + "</ul><p class=\"g-dim\">Capsules: " + capsules + "</p><p class=\"g-dim\"><code>" + esc(fmt("menu", "close", [])) + "</code></p>";
      }
    }
    function closeMenu(force) {
      if (menuView === "starter" && !force) { menuView = null; }
      menuView = null;
      var m = hud.querySelector(".gq-menu"); if (m) m.remove();
    }

    // ---------------------------------------------------------- commands
    var handlers = {
      tamer: {
        move: function (dir, n) {
          if (!canAct("world")) return;
          var steps = n === undefined ? 1 : n;
          if (steps < 1 || steps > 20) { con.print("Steps must be between 1 and 20.", "gc-err"); return; }
          for (var i = 0; i < steps; i++) queue.push({ fn: step, args: [dir] });
        },
        face: function (dir) { if (canAct("world")) { me.facing = dir; con.print("Facing " + dir + ": " + describe(me.x + DV[dir][0], me.y + DV[dir][1]) + ".", "gc-dim"); } },
        look: function () { look(); },
        interact: function () { if (canAct("world")) queue.push({ fn: interact }); },
        choose: function (s) {
          if (menuView === "starter") { choose(s); return; }
          if (!canAct("world")) return;
          if (!team.length) { con.print("Talk to Professor Hex first: face her and " + fmt("tamer", "interact", []), "gc-warn"); return; }
          choose(s);
        },
        status: function () { showTeam(); },
      },
      battle: {
        attack: function (m) {
          if (!canAct("battle")) return;
          if (battle.needSwitch) { blocked("Send out another beast first: " + fmt("battle", "switch_to", [lead() + 1])); return; }
          attack(m);
        },
        capsule: function () { if (canAct("battle")) { if (battle.needSwitch) { blocked("Send out another beast first."); return; } throwCapsule(); } },
        switch_to: function (n) { if (canAct("battle")) switchTo(n); },
        run: function () { if (canAct("battle")) run(); },
        answer: function (a) { if (canAct("answer")) answer(a); },
      },
      party: {
        show: function () { showTeam(); },
        swap: function (a, b) {
          if (mode === "battle") { blocked("Use " + fmt("battle", "switch_to", [2]) + " during battles."); return; }
          if (a < 1 || b < 1 || a > team.length || b > team.length) { con.print("Slots go from 1 to " + team.length + ".", "gc-err"); return; }
          var t = team[a - 1]; team[a - 1] = team[b - 1]; team[b - 1] = t;
          con.print("Swapped " + bname(team[b - 1]) + " and " + bname(team[a - 1]) + ". " + bname(team[0]) + " leads.", "gc-ok");
          if (menuView === "team") openMenu("team");
          persist(true);
        },
        rename: function (n, nick) {
          if (n < 1 || n > team.length) { con.print("Slots go from 1 to " + team.length + ".", "gc-err"); return; }
          var clean = String(nick).trim().slice(0, 12);
          if (!clean) { con.print("Nicknames can't be empty.", "gc-err"); return; }
          var old = bname(team[n - 1]);
          team[n - 1].nick = clean;
          con.print(old + " is now called " + clean + ".", "gc-ok");
          if (menuView === "team") openMenu("team");
          persist(true);
        },
      },
      menu: {
        open: function () { if (question) { blocked("Answer the question first."); return; } openMenu("main"); con.print("Menu open. " + fmt("menu", "select", ["team"]) + " · " + fmt("menu", "close", []), "gc-dim"); },
        close: function () { if (!menuView) { con.print("The menu isn't open.", "gc-dim"); return; } closeMenu(); },
        select: function (it) {
          if (!menuView || menuView === "starter") { blocked("Open the menu first: " + fmt("menu", "open", [])); return; }
          var v = norm(it);
          if (["team", "bytedex", "types"].indexOf(v) !== -1) openMenu(v);
          else if (v === "back" || v === "main") openMenu("main");
          else if (v === "save") { if (mode === "battle") blocked("You can't save during a battle."); else persist(); }
          else if (v === "quit") { if (mode !== "battle") persist(true); env.quit(); }
          else con.print("Menu pages: team, bytedex, types, save, quit", "gc-err");
        },
      },
      game: {
        help: function () { printHelp(); },
        save: function () { if (mode === "battle") { blocked("You can't save during a battle."); return; } persist(); },
        new_game: function () {
          if (!newGameArmed) { newGameArmed = true; con.print("This erases your Byte Tamers save. Run " + fmt("game", "new_game", []) + " again to confirm.", "gc-warn"); return; }
          newGameArmed = false;
          fresh(); anim.x = me.x; anim.y = me.y; battle = null; question = null; mode = "world"; closeMenu(true);
          persist(true);
          con.print("A new journey begins. Talk to Professor Hex to the west.", "gc-ok");
        },
        sound: function (on) { settings.sound = on; sound.enabled = on; env.profile.update(function (p) { p.settings.sound = on; }); con.print("Sound " + (on ? "on" : "off") + ".", "gc-ok"); },
        fx: function (on) { settings.fx = on; env.profile.update(function (p) { p.settings.fx = on; }); con.print("Effects " + (on ? "on" : "off") + ".", "gc-ok"); },
        quit: function () { if (mode !== "battle") persist(true); env.quit(); },
      },
    };

    function printHelp() {
      con.print("— Byte Tamers commands (" + con.dialect.name + ") —", "gc-head");
      var ex = { move: [{ dir: "north" }, 2], face: [{ dir: "east" }], choose: ["bytepup"], attack: ["Tackle"], switch_to: [2], answer: [{ letter: "B" }], swap: [1, 2], rename: [1, "Sparky"], select: ["team"], sound: [{ bool: false }], fx: [{ bool: true }] };
      Object.keys(SCHEMA.objects).forEach(function (o) {
        Object.keys(SCHEMA.objects[o].methods).forEach(function (m) {
          con.code(fmt(o, m, ex[m] || []).padEnd(34) + "  # " + SCHEMA.objects[o].methods[m].doc);
        });
      });
      con.print("Loops work too: " + SH.lang.loopExample(con.dialect.id, 3, fmt("tamer", "move", [{ dir: "north" }])), "gc-dim");
    }

    // ---------------------------------------------------------- update
    function update(dt) {
      shake = Math.max(0, shake - dt * 2.5);
      flash = Math.max(0, flash - dt * 2.5);
      if (banner.t > 0) banner.t -= dt;
      if (dialog) { dialog.t -= dt; if (dialog.t <= 0) dialog = null; }
      if (trans > 0) {
        var was = trans;
        trans -= dt;
        var half = transTo === "battle" ? 0.35 : 0.25;
        if (was > half && trans <= half) mode = transTo;
        if (trans < 0) trans = 0;
      }
      if (busy > 0) busy -= dt;
      if (busy <= 0 && queue.length && !question && !menuView && trans <= 0) {
        var a = queue.shift();
        if (a.wait) busy = a.wait;
        else a.fn.apply(null, a.args || []);
      }
      var k = Math.min(1, dt * 14);
      anim.x += (me.x - anim.x) * k; anim.y += (me.y - anim.y) * k;
      cam.x += (anim.x - cam.x) * Math.min(1, dt * 6); cam.y += (anim.y - cam.y) * Math.min(1, dt * 6);
      particles = particles.filter(function (p) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 0.3 * dt; return p.life > 0; });
      if (battle && battle.anim) { battle.anim.t += dt; if (battle.anim.t > 1.4) battle.anim = null; }
    }

    // ---------------------------------------------------------- drawing
    function drawBeast(sp, cx, cy, s, t, back, tint) {
      var d = SPECIES[sp], c = tint || H(d.color), dark = G.scale(c, 0.6), light = G.mix(c, [1, 1, 1, 1], 0.45);
      var bob = Math.sin(t * 3 + s) * s * 0.03;
      cy += bob;
      r.circle(cx, cy + s * 0.42 - bob, s * 0.34, [0, 0, 0, 0.3], 0.5);
      function eyes(ex, ey, sz, gap) {
        if (back) return;
        r.circle(ex - gap, ey, sz, [1, 1, 1, 1]); r.circle(ex + gap, ey, sz, [1, 1, 1, 1]);
        r.circle(ex - gap + sz * 0.25, ey + sz * 0.1, sz * 0.55, [0.05, 0.05, 0.12, 1]); r.circle(ex + gap + sz * 0.25, ey + sz * 0.1, sz * 0.55, [0.05, 0.05, 0.12, 1]);
        r.circle(ex - gap + sz * 0.05, ey - sz * 0.25, sz * 0.22, [1, 1, 1, 1]); r.circle(ex + gap + sz * 0.05, ey - sz * 0.25, sz * 0.22, [1, 1, 1, 1]);
      }
      if (sp === "bytepup") {
        var wag = Math.sin(t * 10) * s * 0.06;
        r.tri(cx + s * 0.25, cy + s * 0.12, cx + s * 0.3, cy + s * 0.2, cx + s * 0.48 + wag, cy - s * 0.05, dark);
        r.circle(cx, cy + s * 0.15, s * 0.3, c);
        r.circle(cx, cy + s * 0.22, s * 0.18, light);
        r.circle(cx, cy - s * 0.15, s * 0.26, c);
        r.tri(cx - s * 0.24, cy - s * 0.24, cx - s * 0.08, cy - s * 0.36, cx - s * 0.3, cy - s * 0.5, dark);
        r.tri(cx + s * 0.24, cy - s * 0.24, cx + s * 0.08, cy - s * 0.36, cx + s * 0.3, cy - s * 0.5, dark);
        if (!back) { r.circle(cx, cy - s * 0.06, s * 0.06, [0.1, 0.06, 0.05, 1]); r.roundRect(cx - s * 0.1, cy - s * 0.0, s * 0.2, s * 0.04, s * 0.02, [0.5, 0.15, 0.15, 1]); }
        eyes(cx, cy - s * 0.18, s * 0.06, s * 0.1);
        r.rect(cx - s * 0.16, cy + s * 0.32, s * 0.08, s * 0.1, dark); r.rect(cx + s * 0.08, cy + s * 0.32, s * 0.08, s * 0.1, dark);
      } else if (sp === "boolbat") {
        var flap = Math.sin(t * 9) * s * 0.12;
        r.tri(cx - s * 0.12, cy - s * 0.05, cx - s * 0.12, cy + s * 0.15, cx - s * 0.58, cy - s * 0.2 + flap, dark);
        r.tri(cx - s * 0.4, cy - s * 0.1 + flap * 0.6, cx - s * 0.58, cy - s * 0.2 + flap, cx - s * 0.48, cy + s * 0.1 + flap * 0.5, dark);
        r.tri(cx + s * 0.12, cy - s * 0.05, cx + s * 0.12, cy + s * 0.15, cx + s * 0.58, cy - s * 0.2 + flap, dark);
        r.tri(cx + s * 0.4, cy - s * 0.1 + flap * 0.6, cx + s * 0.58, cy - s * 0.2 + flap, cx + s * 0.48, cy + s * 0.1 + flap * 0.5, dark);
        r.circle(cx, cy, s * 0.24, c);
        r.tri(cx - s * 0.2, cy - s * 0.12, cx - s * 0.06, cy - s * 0.2, cx - s * 0.16, cy - s * 0.42, c);
        r.tri(cx + s * 0.2, cy - s * 0.12, cx + s * 0.06, cy - s * 0.2, cx + s * 0.16, cy - s * 0.42, c);
        r.circle(cx, cy + s * 0.08, s * 0.12, light);
        eyes(cx, cy - s * 0.04, s * 0.06, s * 0.09);
        if (!back) { r.tri(cx - s * 0.05, cy + s * 0.06, cx - s * 0.02, cy + s * 0.06, cx - s * 0.035, cy + s * 0.12, [1, 1, 1, 1]); r.tri(cx + s * 0.02, cy + s * 0.06, cx + s * 0.05, cy + s * 0.06, cx + s * 0.035, cy + s * 0.12, [1, 1, 1, 1]); }
        r.circle(cx, cy - s * 0.3, s * 0.05, H("#ffe36e"), 0.6); // a lit "true" bit
      } else if (sp === "pingeon") {
        var wing = Math.sin(t * 6) * s * 0.06;
        r.tri(cx + s * 0.2, cy + s * 0.15, cx + s * 0.48, cy + s * 0.05, cx + s * 0.44, cy + s * 0.28, dark);
        r.circle(cx, cy + s * 0.1, s * 0.28, c);
        r.circle(cx - s * 0.04, cy + s * 0.18, s * 0.17, light);
        r.tri(cx + s * 0.05, cy, cx + s * 0.38, cy + s * 0.1 + wing, cx + s * 0.1, cy + s * 0.25, dark);
        r.circle(cx - s * 0.12, cy - s * 0.18, s * 0.18, c);
        r.tri(cx - s * 0.12, cy - s * 0.34, cx - s * 0.04, cy - s * 0.3, cx - s * 0.02, cy - s * 0.48, H("#ffe36e"));
        if (!back) r.tri(cx - s * 0.28, cy - s * 0.18, cx - s * 0.28, cy - s * 0.1, cx - s * 0.44, cy - s * 0.14, H("#ffb347"));
        eyes(cx - s * 0.14, cy - s * 0.2, s * 0.05, s * 0.06);
        for (var ring = 1; ring <= 2; ring++) r.circle(cx - s * 0.5, cy - s * 0.3, s * 0.06 * ring + ((t * 0.3) % 0.1) * s, [0.25, 0.8, 1, 0.25 / ring], 0.6);
      } else if (sp === "stackrab") {
        r.circle(cx - s * 0.36, cy + s * 0.12, s * 0.12, dark); r.circle(cx + s * 0.36, cy + s * 0.12, s * 0.12, dark);
        r.tri(cx - s * 0.42, cy + s * 0.02, cx - s * 0.3, cy + s * 0.02, cx - s * 0.36, cy - s * 0.1, light);
        r.tri(cx + s * 0.42, cy + s * 0.02, cx + s * 0.3, cy + s * 0.02, cx + s * 0.36, cy - s * 0.1, light);
        for (var leg = -1; leg <= 1; leg += 2) for (var l2 = 0; l2 < 3; l2++) r.rect(cx + leg * (s * 0.16 + l2 * s * 0.06), cy + s * 0.28, s * 0.03, s * 0.12, dark);
        r.roundRect(cx - s * 0.28, cy + s * 0.05, s * 0.56, s * 0.26, s * 0.1, c);
        r.roundRect(cx - s * 0.22, cy - s * 0.1, s * 0.44, s * 0.18, s * 0.08, light);
        r.roundRect(cx - s * 0.15, cy - s * 0.24, s * 0.3, s * 0.16, s * 0.07, c);
        r.roundRect(cx - s * 0.08, cy - s * 0.36, s * 0.16, s * 0.13, s * 0.06, light);
        if (!back) { r.rect(cx - s * 0.12, cy + s * 0.0, s * 0.02, s * 0.1, dark); r.rect(cx + s * 0.1, cy + s * 0.0, s * 0.02, s * 0.1, dark); }
        eyes(cx, cy + s * 0.0, s * 0.05, s * 0.11);
      } else if (sp === "lambdug") {
        for (var seg = 3; seg >= 0; seg--) r.circle(cx + s * 0.3 - seg * s * 0.04 - seg * s * 0.12, cy + s * 0.15 + Math.sin(t * 6 + seg) * s * 0.02, s * (0.14 + (3 - seg) * 0.015), seg % 2 ? c : dark);
        r.circle(cx - s * 0.28, cy - s * 0.02, s * 0.2, c);
        r.quad(cx - s * 0.32, cy - s * 0.2, cx - s * 0.3, cy - s * 0.2, cx - s * 0.4, cy - s * 0.42, cx - s * 0.42, cy - s * 0.42, dark);
        r.quad(cx - s * 0.22, cy - s * 0.2, cx - s * 0.2, cy - s * 0.2, cx - s * 0.14, cy - s * 0.42, cx - s * 0.16, cy - s * 0.42, dark);
        r.circle(cx - s * 0.41, cy - s * 0.43, s * 0.035, H("#ffe36e"), 0.6); r.circle(cx - s * 0.15, cy - s * 0.43, s * 0.035, H("#ffe36e"), 0.6);
        // λ on its back
        r.quad(cx + s * 0.02, cy - s * 0.02, cx + s * 0.06, cy - s * 0.02, cx + s * 0.18, cy + s * 0.22, cx + s * 0.14, cy + s * 0.22, light);
        r.quad(cx + s * 0.09, cy + s * 0.08, cx + s * 0.12, cy + s * 0.1, cx + s * 0.04, cy + s * 0.22, cx + s * 0.0, cy + s * 0.22, light);
        eyes(cx - s * 0.3, cy - s * 0.04, s * 0.05, s * 0.07);
      } else if (sp === "packetoad") {
        r.roundRect(cx - s * 0.36, cy - s * 0.04, s * 0.72, s * 0.4, s * 0.18, c);
        r.roundRect(cx - s * 0.26, cy + s * 0.12, s * 0.52, s * 0.22, s * 0.1, light);
        r.circle(cx - s * 0.18, cy - s * 0.08, s * 0.12, c); r.circle(cx + s * 0.18, cy - s * 0.08, s * 0.12, c);
        // envelope on its back
        r.rect(cx - s * 0.1, cy - s * 0.26, s * 0.2, s * 0.13, [0.95, 0.95, 1, 1]);
        r.tri(cx - s * 0.1, cy - s * 0.26, cx + s * 0.1, cy - s * 0.26, cx, cy - s * 0.18, [0.75, 0.8, 0.9, 1]);
        r.circle(cx, cy - s * 0.2, s * 0.025, H("#ff5d5d"));
        if (!back) { r.circle(cx - s * 0.18, cy - s * 0.1, s * 0.08, [1, 1, 1, 1]); r.circle(cx + s * 0.18, cy - s * 0.1, s * 0.08, [1, 1, 1, 1]); r.circle(cx - s * 0.16, cy - s * 0.09, s * 0.045, [0, 0, 0.1, 1]); r.circle(cx + s * 0.2, cy - s * 0.09, s * 0.045, [0, 0, 0.1, 1]); r.roundRect(cx - s * 0.18, cy + s * 0.06, s * 0.36, s * 0.03, s * 0.015, dark); }
        r.roundRect(cx - s * 0.4, cy + s * 0.3, s * 0.18, s * 0.08, s * 0.04, dark); r.roundRect(cx + s * 0.22, cy + s * 0.3, s * 0.18, s * 0.08, s * 0.04, dark);
      } else {
        // glitchling
        var jx = Math.sin(t * 23) > 0.85 ? s * 0.05 : 0;
        r.circle(cx + jx, cy, s * 0.4, H(d.color, 0.25), 0.7);
        r.circle(cx + jx, cy - s * 0.04, s * 0.26, c);
        for (var tl = 0; tl < 3; tl++) r.tri(cx - s * 0.22 + tl * s * 0.15 + jx, cy + s * 0.12, cx - s * 0.08 + tl * s * 0.15 + jx, cy + s * 0.12, cx - s * 0.16 + tl * s * 0.15 + Math.sin(t * 5 + tl) * s * 0.04, cy + s * 0.4, c);
        for (var gb = 0; gb < 3; gb++) if (Math.sin(t * 11 + gb * 2.1) > 0.5) r.rect(cx - s * 0.35 + hash2(gb, Math.floor(t * 8)) * s * 0.5, cy - s * 0.3 + gb * s * 0.2, s * 0.25, s * 0.04, H(gb % 2 ? "#20f6ff" : "#ff3df2", 0.85));
        eyes(cx + jx, cy - s * 0.08, s * 0.06, s * 0.1);
      }
    }

    function drawPerson(cx, cy, s, coat, hat, facing, t, walking) {
      var bob = walking ? Math.abs(Math.sin(t * 16)) * s * 0.05 : 0;
      cy -= bob;
      r.circle(cx, cy + s * 0.38 + bob, s * 0.26, [0, 0, 0, 0.3], 0.5);
      r.roundRect(cx - s * 0.17, cy - s * 0.04, s * 0.34, s * 0.34, s * 0.08, H(coat));
      r.rect(cx - s * 0.13, cy + s * 0.28, s * 0.1, s * 0.1, H("#2a2a44")); r.rect(cx + s * 0.03, cy + s * 0.28, s * 0.1, s * 0.1, H("#2a2a44"));
      r.circle(cx, cy - s * 0.15, s * 0.15, H("#f2c9a0"));
      r.roundRect(cx - s * 0.17, cy - s * 0.32, s * 0.34, s * 0.12, s * 0.06, H(hat));
      var fx = facing === "east" ? 1 : facing === "west" ? -1 : 0;
      if (facing !== "north") {
        r.rect(cx - s * 0.15 + (fx > 0 ? s * 0.1 : fx < 0 ? -s * 0.08 : 0), cy - s * 0.23, s * 0.3, s * 0.04, H(hat));
        r.circle(cx - s * 0.05 + fx * s * 0.05, cy - s * 0.14, s * 0.022, [0.1, 0.1, 0.2, 1]);
        r.circle(cx + s * 0.05 + fx * s * 0.05, cy - s * 0.14, s * 0.022, [0.1, 0.1, 0.2, 1]);
      }
    }

    var TC = { ".": [0, H("#56b04a")], ",": [0, H("#3f9a3a")], ":": [2, H("#d8b06a")], "=": [2, H("#9a6a3a")], "~": [1, H("#2a7ad8")], T: [0, H("#3c9a3a")], "#": [4, H("#6b6f7c")], B: [0, H("#56b04a")], H: [0, H("#56b04a")], P: [0, H("#56b04a")], A: [0, H("#56b04a")], C: [0, H("#3f9a3a")] };
    var worldToScreen = function (x, y) { return { x: x, y: y }; };

    function drawWorld(w, h, t) {
      var ts = clamp(Math.round(w / 15), 28, 72);
      var vx = w / ts, vy = h / ts;
      var camX = clamp(cam.x + 0.5, vx / 2, MW - vx / 2), camY = clamp(cam.y + 0.5, vy / 2, MH - vy / 2);
      if (vx >= MW) camX = MW / 2;
      if (vy >= MH) camY = MH / 2;
      var ox = w / 2 - camX * ts, oy = h / 2 - camY * ts;
      function sx(x) { return ox + x * ts; }
      function sy(y) { return oy + y * ts; }
      var x0 = Math.max(0, Math.floor(-ox / ts)), x1 = Math.min(MW - 1, Math.ceil((w - ox) / ts));
      var y0 = Math.max(0, Math.floor(-oy / ts)), y1 = Math.min(MH - 1, Math.ceil((h - oy) / ts));
      var x, y;
      for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
        var c = grid[y][x], tc = TC[c] || TC["."];
        r.tile(sx(x), sy(y), ts + 0.6, tc[0], tc[1], x, y);
        if (c === "=") for (var pl = 1; pl < 4; pl++) r.rect(sx(x), sy(y) + pl * ts / 4, ts, Math.max(1, ts * 0.03), H("#6a4422"));
        if (c === "~" && cell(x, y - 1) !== "~" && cell(x, y - 1) !== "=") r.rect(sx(x), sy(y), ts, ts * 0.1, [0.8, 0.95, 1, 0.35]);
        if (c === "#") { r.roundRect(sx(x) + ts * 0.05, sy(y) + ts * 0.08, ts * 0.9, ts * 0.82, ts * 0.22, H("#7a7f8e")); r.roundRect(sx(x) + ts * 0.18, sy(y) + ts * 0.14, ts * 0.45, ts * 0.18, ts * 0.09, H("#9aa0b0")); }
        if (c === "." && hash2(x, y) > 0.86) r.circle(sx(x) + ts * (0.3 + hash2(y, x) * 0.4), sy(y) + ts * 0.5, ts * 0.05, H(["#ffffff", "#ffe36e", "#ff9ad9"][Math.floor(hash2(x + 1, y) * 3)]), 0.3);
      }
      // tall grass blades, houses, trees, people (row order for overlap)
      for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
        var cc = grid[y][x], cx = sx(x) + ts / 2, cy = sy(y) + ts / 2;
        if (cc === "," || cc === "C") {
          if (cc === ",") for (var bl = 0; bl < 4; bl++) {
            var bx = sx(x) + ts * (0.12 + bl * 0.24), sway = Math.sin(t * 2 + x + bl) * ts * 0.03;
            var stand = me.x === x && me.y === y ? 0.5 : 1;
            r.tri(bx - ts * 0.08, sy(y) + ts * 0.95, bx + ts * 0.08, sy(y) + ts * 0.95, bx + sway, sy(y) + ts * (0.95 - 0.55 * stand), H(bl % 2 ? "#2f8a2e" : "#257a26"));
            r.tri(bx + ts * 0.02, sy(y) + ts * 0.6, bx + ts * 0.12, sy(y) + ts * 0.6, bx + ts * 0.1 + sway, sy(y) + ts * (0.6 - 0.35 * stand), H("#3aa83a"));
          }
        } else if (cc === "T") {
          var sw = Math.sin(t * 1.3 + x * 0.7 + y) * ts * 0.015;
          r.circle(cx, cy + ts * 0.32, ts * 0.3, [0, 0, 0, 0.25], 0.5);
          r.rect(cx - ts * 0.07, cy + ts * 0.05, ts * 0.14, ts * 0.32, H("#7a4a26"));
          r.circle(cx + sw, cy - ts * 0.1, ts * 0.38, H("#2a8a3a"));
          r.circle(cx - ts * 0.12 + sw, cy - ts * 0.2, ts * 0.22, H("#3aa84a"));
          r.circle(cx + ts * 0.1 + sw, cy - ts * 0.26, ts * 0.14, H("#5ac35a"));
        } else if (cc === "B" || cc === "H") {
          r.rect(sx(x), sy(y) + ts * 0.25, ts + 0.5, ts * 0.75, H("#f2e6d0"));
          r.rect(sx(x), sy(y) + ts * 0.9, ts + 0.5, ts * 0.1, H("#c9b896"));
          var top = cell(x, y - 1) !== "B";
          if (top) { r.quad(sx(x) - ts * 0.08, sy(y) + ts * 0.35, sx(x) + ts * 1.08, sy(y) + ts * 0.35, sx(x) + ts * 0.98, sy(y) - ts * 0.3, sx(x) + ts * 0.02, sy(y) - ts * 0.3, H("#ff6fa8")); r.rect(sx(x) - ts * 0.08, sy(y) + ts * 0.3, ts * 1.16, ts * 0.08, H("#d84a86")); }
          if (cc === "H") {
            r.roundRect(cx - ts * 0.22, cy - ts * 0.05, ts * 0.44, ts * 0.55, ts * 0.08, H("#5a3a2a"));
            r.rect(cx - ts * 0.04, cy - ts * 0.62, ts * 0.08, ts * 0.26, [1, 1, 1, 1]); r.rect(cx - ts * 0.13, cy - ts * 0.53, ts * 0.26, ts * 0.08, [1, 1, 1, 1]);
            r.circle(cx, cy - ts * 0.49, ts * 0.22, [1, 0.4, 0.6, 0.18 + 0.08 * Math.sin(t * 3)], 0.7);
          } else if (!top) {
            r.rect(sx(x) + ts * 0.25, sy(y) + ts * 0.4, ts * 0.5, ts * 0.3, H("#7ac8ff"));
            r.rect(sx(x) + ts * 0.48, sy(y) + ts * 0.4, ts * 0.04, ts * 0.3, H("#f2e6d0"));
          }
        }
      }
      for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
        var ch = grid[y][x];
        if (ch === "P" || ch === "A" || ch === "C") {
          var look = ch === "P" ? ["#f4f4ff", "#8a8a9a"] : ch === "A" ? ["#e8453c", "#2a2a44"] : ["#ffc933", "#7a2ad8"];
          drawPerson(sx(x) + ts / 2, sy(y) + ts / 2, ts, look[0], look[1], "south", t, false);
          var done = (ch === "A" || ch === "C") && beat[ch];
          var showMark = ch === "P" ? !team.length : !done;
          if (showMark) {
            var my = sy(y) - ts * 0.15 + Math.sin(t * 4) * ts * 0.04;
            r.circle(sx(x) + ts / 2, my, ts * 0.15, [1, 0.85, 0.2, 0.25], 0.7);
            r.roundRect(sx(x) + ts / 2 - ts * 0.03, my - ts * 0.1, ts * 0.06, ts * 0.13, ts * 0.03, H(ch === "P" ? "#ffe36e" : "#ff5d5d"));
            r.circle(sx(x) + ts / 2, my + ts * 0.08, ts * 0.03, H(ch === "P" ? "#ffe36e" : "#ff5d5d"));
          }
        }
      }
      var walking = Math.abs(me.x - anim.x) + Math.abs(me.y - anim.y) > 0.02;
      // partner follows a step behind
      var p = lead() >= 0 ? team[lead()] : null;
      if (p) {
        var bx2 = anim.x - DV[me.facing][0] * 0.75, by2 = anim.y - DV[me.facing][1] * 0.75;
        drawBeast(p.sp, sx(bx2) + ts / 2, sy(by2) + ts * 0.55, ts * 0.6, t, false);
      }
      drawPerson(sx(anim.x) + ts / 2, sy(anim.y) + ts / 2, ts, "#3e6fd8", "#e8453c", me.facing, t, walking);
      // grass covers the tamer's feet
      if (cell(me.x, me.y) === "," && !walking) for (var fb = 0; fb < 4; fb++) {
        var gx = sx(me.x) + ts * (0.12 + fb * 0.24);
        r.tri(gx - ts * 0.08, sy(me.y) + ts * 0.98, gx + ts * 0.08, sy(me.y) + ts * 0.98, gx, sy(me.y) + ts * 0.7, H("#2f8a2e"));
      }
      var fx = me.x + DV[me.facing][0], fy = me.y + DV[me.facing][1];
      r.circle(sx(fx) + ts / 2, sy(fy) + ts / 2, ts * 0.07, [1, 1, 1, 0.3 + 0.2 * Math.sin(t * 5)], 0.6);
      worldToScreen = function (wx, wy) { return { x: sx(wx), y: sy(wy) }; };
    }

    function drawBattle(w, h, t) {
      var b = battle;
      var z = zoneAt(me.x, me.y);
      var night = z && z.name === "Summit Heap";
      r.rect(0, 0, w, h * 0.55, H(night ? "#1a1450" : "#7ac8ff"), H(night ? "#5a3a8a" : "#d8f0ff"));
      r.rect(0, h * 0.55, w, h * 0.45, H(night ? "#2a5a3a" : "#8ad86a"), H(night ? "#183a24" : "#5aa84a"));
      for (var st = 0; st < 30 && night; st++) r.circle(hash2(st, 1) * w, hash2(st, 2) * h * 0.45, 1.2, [1, 1, 1, 0.5 + 0.5 * Math.sin(t * 2 + st)]);
      for (var cl = 0; cl < 3 && !night; cl++) {
        var cx2 = ((cl * 0.37 + t * 0.01 * (cl + 1)) % 1.3 - 0.15) * w, cy2 = h * (0.08 + cl * 0.08);
        r.circle(cx2, cy2, h * 0.04, [1, 1, 1, 0.7]); r.circle(cx2 + h * 0.045, cy2 - h * 0.012, h * 0.05, [1, 1, 1, 0.7]); r.circle(cx2 + h * 0.095, cy2, h * 0.035, [1, 1, 1, 0.7]);
      }
      // platforms
      var ex = w * 0.72, ey = h * 0.36, mx = w * 0.27, my = h * 0.72;
      r.roundRect(ex - h * 0.26, ey + h * 0.08, h * 0.52, h * 0.12, h * 0.06, H(night ? "#3a6a4a" : "#a8e08a"));
      r.roundRect(mx - h * 0.32, my + h * 0.1, h * 0.64, h * 0.14, h * 0.07, H(night ? "#3a6a4a" : "#a8e08a"));
      var an = b.anim, f = foe(), m = mine();
      var lunge = an && an.who === "mine" ? Math.sin(Math.min(1, an.t / 0.3) * Math.PI) * w * 0.06 : 0;
      var flinch = an && an.who === "foe" ? Math.sin(Math.min(1, an.t / 0.3) * Math.PI) * -w * 0.05 : 0;
      var foeHit = an && an.who === "mine" && an.t < 0.4 && Math.floor(an.t * 20) % 2 === 0;
      var mineHit = an && an.who === "foe" && an.t < 0.4 && Math.floor(an.t * 20) % 2 === 0;
      var captured = an && an.who === "capsule";
      if (f && f.hp > 0 && !(captured && an.t > 0.5)) {
        if (!foeHit) drawBeast(f.sp, ex + (an && an.who === "foe" ? -flinch * 0.6 : 0), ey, h * 0.36, t, false);
      } else if (f && f.hp <= 0) {
        drawBeast(f.sp, ex, ey + h * 0.05, h * 0.36, t, false, H(SPECIES[f.sp].color, 0.25));
      }
      if (m && m.hp > 0 && !mineHit) drawBeast(m.sp, mx + lunge, my, h * 0.5, t, true);
      if (captured) {
        var pt = Math.min(1, an.t / 0.5);
        var cxp = mx + (ex - mx) * pt, cyp = my - h * 0.2 + (ey - my + h * 0.2) * pt - Math.sin(pt * Math.PI) * h * 0.25;
        if (an.t > 0.5) { cxp = ex; cyp = ey + h * 0.1 + Math.abs(Math.sin(an.t * 8)) * -h * 0.02; }
        var wob = an.t > 0.5 ? Math.sin(an.t * 12) * h * 0.01 : 0;
        r.circle(cxp + wob, cyp, h * 0.045, H("#ff3d6a"));
        r.rect(cxp + wob - h * 0.045, cyp - h * 0.006, h * 0.09, h * 0.012, H("#20202a"));
        r.roundRect(cxp + wob - h * 0.045, cyp, h * 0.09, h * 0.045, h * 0.04, [0.95, 0.95, 1, 1]);
        r.circle(cxp + wob, cyp, h * 0.014, [1, 1, 1, 1], 0.5);
        if (an.t > 1.1 && an.ok) r.circle(ex, ey + h * 0.1, h * 0.12 * (an.t - 1.1) * 5, [1, 0.9, 0.3, 0.6], 0.8);
      }
      particles.forEach(function (p) { r.circle(p.x * w, p.y * h, h * p.size * 3, G.scale(p.c, 1, Math.min(1, p.life / 0.4)), 0.5); });
    }

    function render(w, h, t) {
      r.begin(w, h, shake ? (Math.random() - 0.5) * 12 * shake : 0, shake ? (Math.random() - 0.5) * 10 * shake : 0);
      if (mode === "battle" && battle) drawBattle(w, h, t); else drawWorld(w, h, t);
      if (trans > 0) {
        // horizontal shutter wipe
        var total = transTo === "battle" ? 0.7 : 0.5, p = 1 - Math.abs(trans / total - 0.5) * 2;
        for (var i = 0; i < 8; i++) {
          var bh = h / 8, cover = w * clamp(p * 1.15, 0, 1);
          if (i % 2) r.rect(w - cover, i * bh, cover, bh + 1, H("#10081e"));
          else r.rect(0, i * bh, cover, bh + 1, H("#10081e"));
        }
      }
      r.end({ flash: flash, fx: settings.fx !== false });
      floats = floats.filter(function (fl) {
        fl.t += 1 / 60;
        fl.el.style.transform = "translate(" + Math.round(fl.x * w) + "px," + Math.round(fl.y * h - fl.t * 40) + "px) translate(-50%,-50%)";
        fl.el.style.opacity = String(Math.max(0, 1 - fl.t));
        if (fl.t > 1) { fl.el.remove(); return false; }
        return true;
      });
    }

    // ---------------------------------------------------------- HUD
    var hudEl = document.createElement("div");
    hudEl.className = "g-hud gq-hud bt-hud";
    hud.appendChild(hudEl);
    var lastHud = "";
    function bar(v, max, cls) { return '<span class="gq-bar ' + cls + '"><i style="width:' + Math.round(clamp(v / max, 0, 1) * 100) + '%"></i></span>'; }
    function hpCls(v, max) { var p = v / max; return p > 0.5 ? "hp" : p > 0.2 ? "hp warn" : "hp crit"; }
    function typeChip(sp) { var ty = TYPES[SPECIES[sp].type]; return '<span class="bt-type" style="--tc:' + ty.color + '">' + ty.name + "</span>"; }
    function renderHud() {
      var html = "";
      if (mode === "battle" && battle) {
        var f = foe(), ff = full(f), m = mine(), mf = full(m);
        html += '<div class="bt-box bt-foe"><div class="bt-name">' + esc(SPECIES[f.sp].name) + " " + typeChip(f.sp) + '<span class="bt-lv">Lv ' + f.lv + "</span></div>" + bar(f.hp, ff.maxHp, hpCls(f.hp, ff.maxHp)) +
          (battle.wild ? (dex.caught[f.sp] ? '<div class="bt-sub">◉ caught before</div>' : "") : '<div class="bt-sub">' + esc(TRAINERS[battle.trainer].name) + " · " + battle.foes.map(function (x) { return x.hp > 0 ? "●" : "○"; }).join("") + "</div>") + "</div>";
        html += '<div class="bt-box bt-mine"><div class="bt-name">' + esc(bname(m)) + " " + typeChip(m.sp) + '<span class="bt-lv">Lv ' + m.lv + "</span></div>" + bar(m.hp, mf.maxHp, hpCls(m.hp, mf.maxHp)) +
          '<div class="bt-sub"><span>' + m.hp + "/" + mf.maxHp + " HP</span>" + bar(m.xp, needXp(m.lv), "xp") + "</div></div>";
        if (!question && !battle.busy) {
          var mv = SPECIES[m.sp].moves;
          var cmds = battle.needSwitch ? team.map(function (b, i) { return b.hp > 0 ? fmt("battle", "switch_to", [i + 1]) : null; }).filter(Boolean)
            : [fmt("battle", "attack", [mv[0]]), fmt("battle", "attack", [mv[1]]) + " ⚡"].concat(battle.wild ? [fmt("battle", "capsule", []) + " ×" + capsules, fmt("battle", "run", [])] : []).concat(team.length > 1 ? [fmt("battle", "switch_to", [battle.mine === 0 ? 2 : 1])] : []);
          html += '<div class="gq-actions bt-actions">' + cmds.map(function (c) { return "<code>" + esc(c) + "</code>"; }).join("") + "</div>";
        }
      } else {
        html += '<div class="gq-stats bt-team">' + (team.length ? team.map(function (b) {
          var fb = full(b);
          return '<div class="gq-row"><b style="color:' + SPECIES[b.sp].color + '">' + esc(bname(b).slice(0, 9)) + "</b>" + bar(b.hp, fb.maxHp, hpCls(b.hp, fb.maxHp)) + "<span>Lv " + b.lv + "</span></div>";
        }).join("") + '<div class="bt-sub">◓ ' + capsules + " capsules · dex " + Object.keys(dex.caught).length + "/" + Object.keys(SPECIES).length + "</div>" : '<div class="bt-sub">No beasts yet — visit Professor Hex</div>') + "</div>";
        html += '<div class="gq-zone">' + esc(areaName(me.x, me.y)) + "</div>";
        var fx = me.x + DV[me.facing][0], fy = me.y + DV[me.facing][1], what = describe(fx, fy);
        var hint = "HPAC".indexOf(cell(fx, fy)) !== -1 ? " — <code>" + esc(fmt("tamer", "interact", [])) + "</code>" : "";
        html += '<div class="gq-facing">Facing ' + esc(me.facing) + ": " + esc(what) + hint + "</div>";
        if (banner.t > 0) html += '<div class="g-center gq-banner" style="opacity:' + Math.min(1, banner.t).toFixed(2) + '">' + esc(banner.text) + "</div>";
      }
      if (dialog && (mode === "world" || !battle)) {
        var li = Math.min(dialog.lines.length - 1, Math.floor((dialog.total - dialog.t) / 4.5));
        html += '<div class="g-panel gq-dialog"><b>' + esc(dialog.name) + '</b> <span class="g-dim">' + (li + 1) + "/" + dialog.lines.length + "</span><p>" + esc(dialog.lines[li]) + "</p></div>";
      }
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

    con.print("◓  BYTE TAMERS — every action is code. Type " + fmt("game", "help", []) + " for commands.", "gc-head");
    if (team.length) con.print("Welcome back! " + bname(team[0]) + " (Lv " + team[0].lv + ") leads your team.", "gc-ok");
    else con.print("Professor Hex is waiting just west of you: " + fmt("tamer", "move", [{ dir: "west" }, 5]) + " then " + fmt("tamer", "interact", []), "gc-dim");

    return {
      schema: SCHEMA,
      exec: function (cmd) { var hnd = handlers[cmd.obj] && handlers[cmd.obj][cmd.method]; if (hnd) hnd.apply(null, cmd.args); },
      destroy: function () { alive = false; root.cancelAnimationFrame(raf); if (mode !== "battle") persist(true); },
      _state: function () { return { mode: mode, x: me.x, y: me.y, team: team.map(function (b) { return b.sp + ":" + b.lv + ":" + b.hp; }), capsules: capsules, question: !!question, menu: menuView, queue: queue.length, trans: trans, battle: battle ? { foe: foe().sp, hp: foe().hp, busy: battle.busy, needSwitch: battle.needSwitch } : null, beat: beat, caught: Object.keys(dex.caught) }; },
      _teleport: function (x, y, facing) { me.x = x; me.y = y; anim.x = x; anim.y = y; cam.x = x; cam.y = y; if (facing) me.facing = facing; },
      _encounter: function (sp, lv) { startBattle({ wild: true, foes: [makeBeast(sp, lv)] }); },
      _weaken: function () { if (battle) foe().hp = 1; },
    };
  }

  SH.games = SH.games || {};
  SH.games.tamer = { create: create, schema: SCHEMA, title: "Byte Tamers", SPECIES: SPECIES };
})(window);
