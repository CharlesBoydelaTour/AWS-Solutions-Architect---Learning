// quest.js — "Syntax Quest": a top-down adventure RPG driven entirely by code.
//
// Walk the map, open chests, unlock code-locked doors, talk to NPCs and fight
// bugs in turn-based battles: all by typing calls in the course language.
// Spells (and locked doors) ask a course question; only a right answer lands.
// Progress is saved per course in localStorage.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var G = SH.gfx;
  var H = G.hex;
  var esc = SH.util.escapeHtml;

  var MAP = [
    "########################################",
    "#TTTTTTTTTTTTTTTTTT~~#^^^^^^^^^^^^^^^^^#",
    "#T,,,,,,T,,,,,,C,,T~~#^ffffffff^fffff^^#",
    "#T,s,,,,T,,,,,,,,,T~~#^ff^^^ffff^ffBf^^#",
    "#T,,,,,,:,,,,g,,,,====fff^^^^fff^fffff^#",
    "#T,,TT,,:,,,,,,,,,T~~#^ffff^ff^^^^fff^^#",
    "#T,,TT,,:::::::,,,T~~#^^^ffffffffff^^^^#",
    "#T,,,,,,,,,,,,:,,,T~~#^^^^^^^Dfw^^^^^^^#",
    "#TTTTT,,,,,TT,:,TTT~~#WWWWWWWfffWWWWWWW#",
    "#.......,,,TT,:.....~~#Wfffffffff,ffffW#",
    "#..C.....N....:.....~~#Wff,WWWfffWWWffW#",
    "#..........s..:.....~~#WffoW..fff.Wf,W##",
    "#...........::::::::==:::ff:W.,C,..WfW##",
    "#..........:........~~#WffWWWW..WWWWfW##",
    "#...F......:...s....~~#Wfffffff:fffffW##",
    "#..........:........~~#WWWWWWWD:WWWWWW##",
    "#...TT.....:.......,~~,,,,,,,,,:,,,,,,,#",
    "#...TT.....:....C..,~~,,,TT,,,,:,,,g,,,#",
    "#..........:.......,~~,,,TT,,,,:,,,,,,,#",
    "#....S.....:::::::::==:::::::::::,,N,,,#",
    "#..........................~~~~~~,,,,,,#",
    "#....C....................~~~~~~~~,,,C,#",
    "#..........................~~~~~~,,,,,,#",
    "########################################",
  ];
  var MW = MAP[0].length, MH = MAP.length;
  var SOLID = "#T~^W";

  var ENEMIES = {
    s: { name: "Off-by-One Slime", hp: 18, atk: 4, def: 0, xp: 14, gold: 6, color: "#4dff7a", shape: "slime" },
    g: { name: "Syntax Gremlin", hp: 28, atk: 6, def: 1, xp: 22, gold: 10, color: "#ff9a3d", shape: "gremlin" },
    w: { name: "Race-Condition Wraith", hp: 44, atk: 9, def: 2, xp: 40, gold: 18, color: "#b36bff", shape: "wraith" },
    o: { name: "Deadlock Golem", hp: 60, atk: 10, def: 4, xp: 50, gold: 24, color: "#7fa8c9", shape: "golem" },
    B: { name: "The Null Pointer", hp: 130, atk: 13, def: 3, xp: 200, gold: 100, color: "#ff2fd0", shape: "boss", boss: true },
  };
  var SPELLS = {
    fireball: { mp: 4, lv: 1, desc: "heavy fire damage" },
    frost: { mp: 3, lv: 1, desc: "damage + the enemy may freeze for a turn" },
    heal: { mp: 3, lv: 1, desc: "restore half your HP" },
    thunder: { mp: 7, lv: 3, desc: "massive damage (level 3+)" },
  };
  var ITEMS = { potion: "restores 30 HP", ether: "restores 10 MP", elixir: "fully restores HP and MP" };

  var SCHEMA = {
    objects: {
      hero: { type: "Hero", methods: {
        move: { args: ["dir", "int?"], doc: "walk N tiles (default 1)" },
        face: { args: ["dir"], doc: "turn without moving" },
        look: { args: [], doc: "describe what's around you" },
        interact: { args: [], doc: "talk / open / unlock what you're facing" },
        attack: { args: [], doc: "battle: strike the enemy" },
        defend: { args: [], doc: "battle: halve the next hit, recover 2 MP" },
        cast: { args: ["str"], doc: "battle: cast a spell (answer a question!)" },
        answer: { args: ["letter"], doc: "answer the current question" },
        use_item: { args: ["str"], doc: "use a potion, ether or elixir" },
        flee: { args: [], doc: "battle: try to run away" },
        status: { args: [], doc: "show HP, MP, level and items" },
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
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function ri(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
  function hash2(x, y) { var h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }
  function key(x, y) { return x + "," + y; }

  function create(env) {
    var r = env.r, hud = env.hud, con = env.console, sound = env.sound, fmt = con.fmt;
    var settings = env.profile.get().settings;
    sound.enabled = settings.sound !== false;

    // ---------------------------------------------------------- world state
    var grid = MAP.map(function (row) { return row.split(""); });
    var start = null, fountain = null, enemies = [], npcs = [];
    grid.forEach(function (row, y) {
      row.forEach(function (c, x) {
        if (c === "S") { start = { x: x, y: y }; row[x] = "."; }
        if (c === "F") fountain = { x: x, y: y };
        if (ENEMIES[c]) { enemies.push({ id: key(x, y), x: x, y: y, t: c, phase: Math.random() * 6 }); row[x] = baseOf(x, y); }
        if (c === "N") { npcs.push({ x: x, y: y, id: key(x, y) }); }
      });
    });
    function baseOf(x, y) {
      var counts = {};
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        var c = (MAP[y + d[1]] || "")[x + d[0]];
        if (c && ".,:f".indexOf(c) !== -1) counts[c] = (counts[c] || 0) + 1;
      });
      var best = ".", n = 0;
      Object.keys(counts).forEach(function (k) { if (counts[k] > n) { n = counts[k]; best = k; } });
      return best;
    }
    var NPC_INFO = {};
    NPC_INFO[npcs[0] ? npcs[0].id : ""] = { name: "Mentor Ada", robe: "#3d7bff" };
    NPC_INFO[npcs[1] ? npcs[1].id : ""] = { name: "Ranger Linus", robe: "#2fbf71" };

    var save = env.profile.get().rpg;
    var hero, opened, doors, defeated, won, checkpoint, gifts;
    function fresh() {
      hero = { x: start.x, y: start.y, facing: "east", lv: 1, xp: 0, hp: 40, maxHp: 40, mp: 12, maxMp: 12, atk: 6, gold: 0, items: { potion: 2, ether: 1, elixir: 0 } };
      opened = {}; doors = {}; defeated = {}; won = false; checkpoint = { x: start.x, y: start.y }; gifts = {};
    }
    fresh();
    if (save && save.hero) {
      hero = Object.assign(hero, save.hero);
      hero.items = Object.assign({ potion: 0, ether: 0, elixir: 0 }, save.hero.items || {});
      if (save.pos) { hero.x = save.pos.x; hero.y = save.pos.y; }
      (save.opened || []).forEach(function (k) { opened[k] = true; });
      (save.doors || []).forEach(function (k) { doors[k] = true; });
      (save.defeated || []).forEach(function (k) { defeated[k] = true; });
      (save.gifts || []).forEach(function (k) { gifts[k] = true; });
      won = !!save.won;
      checkpoint = save.checkpoint || checkpoint;
    }
    function persist(quiet) {
      env.profile.update(function (p) {
        p.rpg = {
          hero: { lv: hero.lv, xp: hero.xp, hp: hero.hp, maxHp: hero.maxHp, mp: hero.mp, maxMp: hero.maxMp, atk: hero.atk, gold: hero.gold, items: hero.items, facing: hero.facing },
          pos: { x: hero.x, y: hero.y }, opened: Object.keys(opened), doors: Object.keys(doors), defeated: Object.keys(defeated),
          gifts: Object.keys(gifts), won: won, checkpoint: checkpoint,
        };
      });
      if (!quiet) con.print("💾 Progress saved.", "gc-ok");
    }

    var anim = { x: hero.x, y: hero.y };
    var cam = { x: hero.x, y: hero.y };
    var queue = [];
    var busy = 0;
    var mode = "world"; // world | battle | over
    var battle = null;
    var question = null; // { ch, onAnswer }
    var menuView = null;
    var dialog = null; // { name, lines }
    var particles = [];
    var shake = 0, flash = 0;
    var tNow = 0;

    function enemyAt(x, y) {
      for (var i = 0; i < enemies.length; i++) { var e = enemies[i]; if (!defeated[e.id] && e.x === x && e.y === y) return e; }
      return null;
    }
    function npcAt(x, y) { for (var i = 0; i < npcs.length; i++) if (npcs[i].x === x && npcs[i].y === y) return npcs[i]; return null; }
    function cell(x, y) { return (grid[y] || [])[x] || "#"; }
    function walkable(x, y) {
      var c = cell(x, y);
      if (SOLID.indexOf(c) !== -1) return false;
      if (c === "D" && !doors[key(x, y)]) return false;
      if (c === "C" || c === "N" || c === "F") return false;
      return true;
    }
    function describe(x, y) {
      var e = enemyAt(x, y);
      if (e) return ENEMIES[e.t].name + (ENEMIES[e.t].boss ? " (boss)" : "");
      var c = cell(x, y);
      return {
        "#": "a rock wall", T: "a tree", "~": "water", "^": "lava", W: "a ruined wall", ".": "grass", ",": "tall grass", ":": "a path", "=": "a bridge", f: "stone floor",
        C: opened[key(x, y)] ? "an empty chest" : "a treasure chest", N: (NPC_INFO[key(x, y)] || { name: "someone" }).name,
        D: doors[key(x, y)] ? "an open doorway" : "a code-locked door", F: "a healing fountain",
      }[c] || "something";
    }
    function zone(x, y) {
      if (x >= 21 && y <= 7) return "Kernel Keep";
      if (x >= 22 && y >= 8 && y <= 15) return "Ruins of Legacy Code";
      if (x <= 19 && y <= 8) return "Old Forest";
      if (x >= 20 && y >= 16) return "Eastern Fields";
      return "Whispering Meadow";
    }

    // ---------------------------------------------------------- feedback
    function float(text, wx, wy, color) {
      var el = document.createElement("div");
      el.className = "gq-float";
      el.textContent = text;
      el.style.color = color || "#fff";
      el.dataset.wx = wx; el.dataset.wy = wy;
      hud.appendChild(el);
      floats.push({ el: el, wx: wx, wy: wy, t: 0, screen: mode === "battle" });
    }
    var floats = [];
    function burst(wx, wy, color, n, speed) {
      for (var i = 0; i < (n || 14); i++) {
        var a = Math.random() * Math.PI * 2, s = (speed || 2) * (0.4 + Math.random());
        particles.push({ x: wx, y: wy, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1, life: 0.6 + Math.random() * 0.6, max: 1.2, c: color, size: 0.06 + Math.random() * 0.08, battle: mode === "battle" });
      }
    }
    function blocked(msg) { con.print(msg, "gc-warn"); }
    function canAct(kind) {
      if (mode === "over") { blocked("Type " + fmt("game", "new_game", []) + " or keep exploring after the credits."); return false; }
      if (menuView) { blocked("The menu is open. Close it first: " + fmt("menu", "close", [])); return false; }
      if (question && kind !== "answer") { blocked("Answer the question first: " + fmt("hero", "answer", [{ letter: "B" }])); return false; }
      if (kind === "world" && mode === "battle") { blocked("You're in a battle! Try " + fmt("hero", "attack", []) + " or " + fmt("hero", "cast", ["fireball"])); return false; }
      if (kind === "battle" && mode !== "battle") { blocked("There's nothing to fight here. Walk into an enemy to start a battle."); return false; }
      return true;
    }

    // ---------------------------------------------------------- questions
    function ask(title, onAnswer) {
      var ch = env.questions.draw();
      if (!ch) { onAnswer(true, null); return; }
      question = { ch: ch, onAnswer: onAnswer };
      var box = document.createElement("div");
      box.className = "g-panel g-question gq-qbox";
      box.innerHTML = '<div class="gq-title">' + esc(title) + "</div>" + SH.gameKit.questionHtml(ch, function (l) { return fmt("hero", "answer", [{ letter: l }]); });
      hud.appendChild(box);
      con.print(title + ": " + ch.prompt, "gc-q");
      ch.options.forEach(function (o, i) { con.print("  " + ch.letters[i] + ") " + o, "gc-q"); });
      con.print("→ " + fmt("hero", "answer", [{ letter: "B" }]), "gc-dim");
      sound.zap();
    }
    function answer(a) {
      if (!question) { con.print("There's no question to answer right now.", "gc-warn"); return; }
      var q = question;
      var res = q.ch.check(a);
      if (!res.valid) { con.print("Pick one of " + q.ch.letters.split("").join(", ") + " (or 1–" + q.ch.options.length + ").", "gc-err"); return; }
      question = null;
      var box = hud.querySelector(".gq-qbox");
      if (box) box.remove();
      if (res.right) { con.print("✔ Correct!", "gc-ok"); sound.ok(); }
      else {
        con.print("✘ Not quite — the answer was " + q.ch.letters[q.ch.correct] + ") " + q.ch.options[q.ch.correct] + (q.ch.q.explanation ? ". " + q.ch.q.explanation : ""), "gc-err");
        sound.bad();
      }
      q.onAnswer(res.right, q.ch);
    }

    // ---------------------------------------------------------- world actions
    function step(dir) {
      hero.facing = dir;
      var nx = hero.x + DV[dir][0], ny = hero.y + DV[dir][1];
      var e = enemyAt(nx, ny);
      if (e) { queue.length = 0; startBattle(e); return; }
      if (!walkable(nx, ny)) {
        var what = describe(nx, ny);
        con.print("Bonk — " + what + " blocks the way" + (/chest|door|fountain|Ada|Linus/.test(what) ? ". Try " + fmt("hero", "interact", []) : "."), "gc-dim");
        queue.length = 0;
        return;
      }
      hero.x = nx; hero.y = ny;
      busy = 0.14;
      sound.type();
      var z = zone(hero.x, hero.y);
      if (z !== lastZone) { lastZone = z; showBanner(z); }
    }
    var lastZone = zone(hero.x, hero.y);
    var banner = { text: lastZone, t: 2.5 };
    function showBanner(t) { banner = { text: t, t: 2.5 }; con.print("— " + t + " —", "gc-head"); }

    function interact() {
      var tx = hero.x + DV[hero.facing][0], ty = hero.y + DV[hero.facing][1];
      var c = cell(tx, ty), k = key(tx, ty);
      var e = enemyAt(tx, ty);
      if (e) { startBattle(e); return; }
      if (c === "C") {
        if (opened[k]) { con.print("The chest is empty.", "gc-dim"); return; }
        opened[k] = true;
        var roll = hash2(tx, ty);
        var loot = roll < 0.25 ? { item: "elixir" } : roll < 0.6 ? { item: "potion", n: 2 } : roll < 0.8 ? { item: "ether", n: 2 } : { gold: 40 };
        if (loot.item) { hero.items[loot.item] = (hero.items[loot.item] || 0) + (loot.n || 1); con.print("🎁 Found " + (loot.n || 1) + " " + loot.item + (loot.n > 1 ? "s" : "") + "!", "gc-ok"); }
        else { hero.gold += loot.gold; con.print("🎁 Found " + loot.gold + " gold!", "gc-ok"); }
        burst(tx + 0.5, ty + 0.5, H("#ffd36e"), 20, 2.5);
        sound.coin();
        persist(true);
        return;
      }
      if (c === "D") {
        if (doors[k]) { con.print("The doorway is open.", "gc-dim"); return; }
        ask("🔒 Code lock — answer to open the door", function (right) {
          if (right) {
            doors[k] = true; burst(tx + 0.5, ty + 0.5, H("#20f6ff"), 24, 3);
            con.print("The lock clicks open. " + fmt("hero", "move", [{ dir: hero.facing }]) + " to go through.", "gc-ok");
            persist(true);
          } else {
            hero.hp = Math.max(1, hero.hp - 5); flash = 0.3; shake = 0.5;
            con.print("⚡ The lock zaps you (-5 HP). Try again with " + fmt("hero", "interact", []), "gc-err");
          }
        });
        return;
      }
      if (c === "F") {
        hero.hp = hero.maxHp; hero.mp = hero.maxMp;
        checkpoint = { x: hero.x, y: hero.y };
        burst(tx + 0.5, ty + 0.5, H("#5ee7ff"), 26, 2);
        con.print("💧 The fountain restores you completely. Checkpoint set.", "gc-ok");
        sound.ok();
        persist();
        return;
      }
      if (c === "N") { talk(k); return; }
      con.print("You face " + describe(tx, ty) + ". Nothing to interact with.", "gc-dim");
    }

    function talk(k) {
      var info = NPC_INFO[k] || { name: "Stranger" };
      var lines;
      if (info.name === "Mentor Ada") {
        lines = [
          "Welcome, coder! Everything here obeys code. You walk with " + fmt("hero", "move", [{ dir: "north" }, 2]) + ".",
          "Loops save keystrokes: " + SH.lang.loopExample(con.dialect.id, 3, fmt("hero", "move", [{ dir: "east" }])),
          "Bugs roam these lands. Walk into one to fight. Spells like " + fmt("hero", "cast", ["fireball"]) + " hit hard — but only if you answer correctly.",
          "Face a chest or door and use " + fmt("hero", "interact", []) + ". The fountain to the south heals you and saves your progress.",
        ];
      } else {
        lines = [
          "The ruins to the north are sealed with code locks. Answer them to pass.",
          "Beyond the ruins lies Kernel Keep, where The Null Pointer waits. Reach level 3 first — " + fmt("hero", "cast", ["thunder"]) + " will help.",
        ];
        if (!gifts[k]) {
          gifts[k] = true;
          hero.items.potion += 2;
          lines.push("Take these: +2 potions. Use one with " + fmt("hero", "use_item", ["potion"]) + ".");
          persist(true);
        }
      }
      dialog = { name: info.name, lines: lines, t: lines.length * 4.5, total: lines.length * 4.5 };
      lines.forEach(function (l) { con.print(info.name + ": " + l, "gc-q"); });
    }

    function look() {
      var out = [];
      ["north", "south", "east", "west"].forEach(function (d) {
        out.push(d + ": " + describe(hero.x + DV[d][0], hero.y + DV[d][1]));
      });
      con.print("You're in " + zone(hero.x, hero.y) + ", facing " + hero.facing + ". " + out.join(" · "), "gc-dim");
      // nearest point of interest
      var best = null;
      enemies.forEach(function (e) {
        if (defeated[e.id]) return;
        var d = Math.abs(e.x - hero.x) + Math.abs(e.y - hero.y);
        if (!best || d < best.d) best = { d: d, e: e };
      });
      if (best) {
        var dx = best.e.x - hero.x, dy = best.e.y - hero.y;
        con.print("Nearest bug: " + ENEMIES[best.e.t].name + " — " + (dy ? Math.abs(dy) + (dy < 0 ? " north" : " south") : "") + (dx && dy ? ", " : "") + (dx ? Math.abs(dx) + (dx < 0 ? " west" : " east") : ""), "gc-dim");
      }
    }

    function status() {
      con.print("Lv " + hero.lv + " · HP " + hero.hp + "/" + hero.maxHp + " · MP " + hero.mp + "/" + hero.maxMp + " · ATK " + hero.atk + " · XP " + hero.xp + "/" + nextXp() + " · " + hero.gold + " gold", "gc-ok");
      con.print("Items: " + Object.keys(ITEMS).map(function (k) { return k + " ×" + (hero.items[k] || 0); }).join(", ") + " · Spells: " + Object.keys(SPELLS).filter(function (s) { return hero.lv >= SPELLS[s].lv; }).join(", "), "gc-dim");
    }
    function nextXp() { return hero.lv * 45; }

    function useItem(name) {
      var it = String(name).toLowerCase();
      if (!ITEMS[it]) { con.print("Unknown item \"" + name + "\". Items: " + Object.keys(ITEMS).join(", "), "gc-err"); return false; }
      if (!hero.items[it]) { con.print("You don't have any " + it + "s.", "gc-warn"); return false; }
      hero.items[it]--;
      if (it === "potion") { var h = Math.min(30, hero.maxHp - hero.hp); hero.hp += h; heroFloat("+" + h + " HP", "#5dffa8"); }
      if (it === "ether") { var m = Math.min(10, hero.maxMp - hero.mp); hero.mp += m; heroFloat("+" + m + " MP", "#6ec8ff"); }
      if (it === "elixir") { hero.hp = hero.maxHp; hero.mp = hero.maxMp; heroFloat("FULL", "#ffe36e"); }
      con.print("Used " + it + ". HP " + hero.hp + "/" + hero.maxHp + ", MP " + hero.mp + "/" + hero.maxMp + ".", "gc-ok");
      sound.ok();
      return true;
    }
    function heroFloat(text, color) {
      if (mode === "battle") float(text, 0.27, 0.55, color);
      else float(text, hero.x + 0.5, hero.y, color);
    }

    // ---------------------------------------------------------- battle
    function startBattle(e) {
      var def = ENEMIES[e.t];
      mode = "battle";
      dialog = null;
      battle = { e: e, def: def, hp: def.hp, max: def.hp, frozen: false, guard: false, phase: "player", anim: null, intro: 1 };
      flash = 0.4; shake = 0.4;
      sound.hit();
      con.print("⚔ A wild " + def.name + " appears! (HP " + def.hp + ")", "gc-head");
      con.print("Your move: " + fmt("hero", "attack", []) + " · " + fmt("hero", "cast", ["fireball"]) + " · " + fmt("hero", "defend", []) + " · " + fmt("hero", "use_item", ["potion"]) + (def.boss ? "" : " · " + fmt("hero", "flee", [])), "gc-dim");
    }
    function playerAnim(kind) { battle.anim = { who: "hero", kind: kind, t: 0 }; }
    function damageEnemy(n, color, label) {
      battle.hp = Math.max(0, battle.hp - n);
      float((label ? label + " " : "") + "-" + n, 0.72, 0.36, color || "#fff");
      burst(0.72, 0.42, H(color || "#ffffff"), 18, 0.012);
      shake = Math.max(shake, 0.35);
      sound.hit();
    }
    function afterPlayer() {
      if (battle.hp <= 0) { busy = 0.7; queue.unshift({ fn: winBattle }); return; }
      busy = 0.7;
      queue.unshift({ fn: enemyTurn });
    }
    function attack() {
      var crit = Math.random() < 0.12;
      var dmg = Math.max(1, hero.atk + ri(0, 3) - battle.def.def) * (crit ? 2 : 1);
      playerAnim("slash");
      damageEnemy(dmg, crit ? "#ffe36e" : "#ffffff", crit ? "CRIT" : "");
      con.print("You strike for " + dmg + (crit ? " (critical!)" : "") + ". " + battle.def.name + " HP " + battle.hp + "/" + battle.max, "gc-ok");
      afterPlayer();
    }
    function defend() {
      battle.guard = true;
      hero.mp = Math.min(hero.maxMp, hero.mp + 2);
      playerAnim("guard");
      con.print("🛡 You brace yourself (+2 MP).", "gc-ok");
      afterPlayer();
    }
    function cast(name) {
      var sp = String(name).toLowerCase();
      var spec = SPELLS[sp];
      if (!spec) { con.print("Unknown spell \"" + name + "\". Spells: " + Object.keys(SPELLS).join(", "), "gc-err"); return; }
      if (hero.lv < spec.lv) { con.print(sp + " unlocks at level " + spec.lv + ".", "gc-warn"); return; }
      if (hero.mp < spec.mp) { con.print("Not enough MP (" + hero.mp + "/" + spec.mp + "). " + fmt("hero", "defend", []) + " restores 2 MP; ethers restore 10.", "gc-warn"); return; }
      if (sp === "heal" && mode !== "battle") {
        hero.mp -= spec.mp;
        ask("✨ Heal — answer to cast", function (right) {
          if (right) { var h = Math.ceil(hero.maxHp / 2); hero.hp = Math.min(hero.maxHp, hero.hp + h); heroFloat("+" + h, "#5dffa8"); burst(hero.x + 0.5, hero.y + 0.5, H("#5dffa8"), 20, 1.5); }
          else con.print("The spell fizzles.", "gc-err");
        });
        return;
      }
      if (mode !== "battle") { con.print("Save offensive spells for battle.", "gc-warn"); return; }
      hero.mp -= spec.mp;
      ask("✨ " + sp.charAt(0).toUpperCase() + sp.slice(1) + " — answer to cast", function (right) {
        if (!right) {
          playerAnim("fizzle");
          con.print("💨 The spell fizzles!", "gc-err");
          afterPlayer();
          return;
        }
        var dmg;
        if (sp === "fireball") { dmg = Math.round(hero.atk * 2.4) + ri(0, 4); playerAnim("fire"); damageEnemy(dmg, "#ff8a3d", "🔥"); }
        else if (sp === "frost") {
          dmg = Math.round(hero.atk * 1.6) + ri(0, 3); playerAnim("frost"); damageEnemy(dmg, "#7fe9ff", "❄");
          if (Math.random() < 0.6) { battle.frozen = true; con.print(battle.def.name + " is frozen solid!", "gc-ok"); }
        } else if (sp === "thunder") { dmg = Math.round(hero.atk * 3.6) + ri(2, 6); playerAnim("thunder"); damageEnemy(dmg, "#fff36e", "⚡"); flash = 0.5; }
        else { var h = Math.ceil(hero.maxHp / 2); hero.hp = Math.min(hero.maxHp, hero.hp + h); playerAnim("heal"); heroFloat("+" + h, "#5dffa8"); }
        if (dmg) con.print("Your " + sp + " hits for " + dmg + "! " + battle.def.name + " HP " + battle.hp + "/" + battle.max, "gc-ok");
        afterPlayer();
      });
    }
    function flee() {
      if (battle.def.boss) { con.print("You can't run from The Null Pointer!", "gc-warn"); return; }
      if (Math.random() < 0.6) {
        con.print("🏃 You got away.", "gc-ok");
        // step back where we came from
        var back = { north: "south", south: "north", east: "west", west: "east" }[hero.facing];
        var bx = hero.x + DV[back][0], by = hero.y + DV[back][1];
        if (walkable(bx, by)) { hero.x = bx; hero.y = by; }
        endBattle();
      } else {
        con.print("Couldn't escape!", "gc-err");
        afterPlayer();
      }
    }
    function enemyTurn() {
      if (!battle) return;
      if (battle.frozen) { battle.frozen = false; con.print(battle.def.name + " is frozen and can't move.", "gc-dim"); return; }
      var dmg = Math.max(1, battle.def.atk + ri(-1, 2));
      var special = battle.def.boss && Math.random() < 0.3;
      if (special) dmg = Math.round(dmg * 1.6);
      if (battle.guard) { dmg = Math.ceil(dmg / 2); battle.guard = false; }
      hero.hp = Math.max(0, hero.hp - dmg);
      battle.anim = { who: "enemy", kind: special ? "special" : "hit", t: 0 };
      float("-" + dmg, 0.27, 0.55, "#ff7a8a");
      shake = 0.6; flash = special ? 0.4 : 0.15;
      sound.hit();
      con.print(battle.def.name + (special ? " dereferences you for " : " hits you for ") + dmg + ". HP " + hero.hp + "/" + hero.maxHp, "gc-err");
      if (hero.hp <= 0) { busy = 0.8; queue.unshift({ fn: loseBattle }); }
    }
    function winBattle() {
      var def = battle.def;
      defeated[battle.e.id] = true;
      hero.xp += def.xp; hero.gold += def.gold;
      con.print("🏆 " + def.name + " squashed! +" + def.xp + " XP, +" + def.gold + " gold.", "gc-ok");
      var gained = env.profile.addXp(Math.round(def.xp / 2), Math.round(def.gold / 4));
      if (gained.leveled) con.print("⭐ Arcade level up! You're level " + gained.level + ".", "gc-ok");
      sound.fanfare();
      while (hero.xp >= nextXp()) {
        hero.xp -= nextXp();
        hero.lv++; hero.maxHp += 8; hero.maxMp += 3; hero.atk += 2;
        hero.hp = hero.maxHp; hero.mp = hero.maxMp;
        con.print("⬆ LEVEL UP! Hero level " + hero.lv + " — HP " + hero.maxHp + ", MP " + hero.maxMp + ", ATK " + hero.atk + (hero.lv === 3 ? ". New spell: thunder!" : ""), "gc-head");
      }
      if (def.boss) {
        won = true;
        mode = "over";
        battle = null;
        env.profile.addXp(150, 50);
        sound.fanfare();
        con.print("🎉 You defeated The Null Pointer and saved the codebase! +150 arcade XP.", "gc-head");
        con.print("Keep exploring, or start over with " + fmt("game", "new_game", []), "gc-dim");
        persist(true);
        env.onProfile && env.onProfile();
        return;
      }
      endBattle();
      persist(true);
      env.onProfile && env.onProfile();
    }
    function loseBattle() {
      var lost = Math.floor(hero.gold * 0.3);
      hero.gold -= lost;
      con.print("💀 You were defeated… you wake at the last checkpoint" + (lost ? " (lost " + lost + " gold)" : "") + ".", "gc-err");
      hero.hp = hero.maxHp; hero.mp = hero.maxMp;
      hero.x = checkpoint.x; hero.y = checkpoint.y;
      anim.x = hero.x; anim.y = hero.y;
      endBattle();
      persist(true);
    }
    function endBattle() {
      mode = won ? "over" : "world";
      if (mode === "over") mode = "world"; // exploring after the win is allowed
      battle = null;
      var box = hud.querySelector(".gq-qbox");
      if (box) box.remove();
      question = null;
    }

    // ---------------------------------------------------------- menu
    function openMenu(view) {
      menuView = view;
      var m = hud.querySelector(".gq-menu");
      if (!m) { m = document.createElement("div"); m.className = "g-panel gq-menu"; hud.appendChild(m); }
      var back = "<p class=\"g-dim\"><code>" + esc(fmt("menu", "select", ["back"])) + "</code> · <code>" + esc(fmt("menu", "close", [])) + "</code></p>";
      var body;
      if (view === "status") {
        body = "<h3>Status</h3><ul class=\"g-list\"><li>Level " + hero.lv + " (" + hero.xp + "/" + nextXp() + " XP)</li><li>HP " + hero.hp + "/" + hero.maxHp + " · MP " + hero.mp + "/" + hero.maxMp + "</li><li>Attack " + hero.atk + "</li><li>Gold " + hero.gold + "</li><li>Bugs squashed: " + Object.keys(defeated).length + "/" + enemies.length + "</li></ul>" + back;
      } else if (view === "items") {
        body = "<h3>Items</h3><ul class=\"g-list\">" + Object.keys(ITEMS).map(function (k) {
          return "<li>" + k + " ×" + (hero.items[k] || 0) + " — " + ITEMS[k] + "<br><code>" + esc(fmt("hero", "use_item", [k])) + "</code></li>";
        }).join("") + "</ul><p class=\"g-dim\">Close the menu before using items.</p>" + back;
      } else if (view === "spells") {
        body = "<h3>Spells</h3><ul class=\"g-list\">" + Object.keys(SPELLS).map(function (k) {
          var s = SPELLS[k];
          return "<li>" + k + " (" + s.mp + " MP" + (hero.lv < s.lv ? ", level " + s.lv : "") + ") — " + s.desc + "<br><code>" + esc(fmt("hero", "cast", [k])) + "</code></li>";
        }).join("") + "</ul>" + back;
      } else if (view === "quests") {
        body = "<h3>Quests</h3><ul class=\"g-list\"><li>" + (Object.keys(opened).length >= 6 ? "✔" : "◻") + " Open every chest (" + Object.keys(opened).length + "/6)</li><li>" + (Object.keys(doors).length >= 2 ? "✔" : "◻") + " Unlock both code doors (" + Object.keys(doors).length + "/2)</li><li>" + (won ? "✔" : "◻") + " Defeat The Null Pointer in Kernel Keep</li></ul>" + back;
      } else {
        body = "<h3>Menu</h3><ul class=\"g-menu\">" + ["status", "items", "spells", "quests", "save", "quit"].map(function (it) {
          return "<li><code>" + esc(fmt("menu", "select", [it])) + "</code></li>";
        }).join("") + "</ul><p class=\"g-dim\"><code>" + esc(fmt("menu", "close", [])) + "</code></p>";
      }
      m.innerHTML = body;
    }
    function closeMenu() {
      menuView = null;
      var m = hud.querySelector(".gq-menu");
      if (m) m.remove();
    }

    // ---------------------------------------------------------- commands
    var handlers = {
      hero: {
        move: function (dir, n) {
          if (!canAct("world")) return;
          var steps = n === undefined ? 1 : n;
          if (steps < 1 || steps > 20) { con.print("Steps must be between 1 and 20.", "gc-err"); return; }
          for (var i = 0; i < steps; i++) queue.push({ fn: step, args: [dir] });
        },
        face: function (dir) { if (canAct("world")) { hero.facing = dir; con.print("Facing " + dir + ": " + describe(hero.x + DV[dir][0], hero.y + DV[dir][1]) + ".", "gc-dim"); } },
        look: function () { if (canAct("any")) look(); },
        interact: function () { if (canAct("world")) queue.push({ fn: interact }); },
        attack: function () { if (canAct("battle")) queue.push({ fn: attack }); },
        defend: function () { if (canAct("battle")) queue.push({ fn: defend }); },
        cast: function (s) { if (canAct("any")) queue.push({ fn: cast, args: [s] }); },
        answer: function (a) { if (canAct("answer")) answer(a); },
        use_item: function (n) {
          if (!canAct("any")) return;
          queue.push({ fn: function () { if (useItem(n) && mode === "battle") afterPlayer(); } });
        },
        flee: function () { if (canAct("battle")) queue.push({ fn: flee }); },
        status: function () { status(); },
      },
      menu: {
        open: function () { if (question) { blocked("Answer the question first."); return; } openMenu("main"); con.print("Menu open. " + fmt("menu", "select", ["items"]) + " · " + fmt("menu", "close", []), "gc-dim"); },
        close: function () { if (!menuView) { con.print("The menu isn't open.", "gc-dim"); return; } closeMenu(); },
        select: function (it) {
          if (!menuView) { blocked("Open the menu first: " + fmt("menu", "open", [])); return; }
          var v = String(it).toLowerCase();
          if (["status", "items", "spells", "quests"].indexOf(v) !== -1) openMenu(v);
          else if (v === "back" || v === "main") openMenu("main");
          else if (v === "save") { persist(); }
          else if (v === "quit") env.quit();
          else con.print("Menu pages: status, items, spells, quests, save, quit", "gc-err");
        },
      },
      game: {
        help: function () { printHelp(); },
        save: function () { if (mode === "battle") { blocked("You can't save during a battle."); return; } persist(); },
        new_game: function () {
          if (newGameArmed) {
            fresh(); anim.x = hero.x; anim.y = hero.y; mode = "world"; battle = null; question = null; closeMenu();
            persist(true);
            con.print("A new adventure begins.", "gc-ok");
            newGameArmed = false;
          } else {
            newGameArmed = true;
            con.print("This erases your Syntax Quest save. Run " + fmt("game", "new_game", []) + " again to confirm.", "gc-warn");
          }
        },
        sound: function (on) { settings.sound = on; sound.enabled = on; env.profile.update(function (p) { p.settings.sound = on; }); con.print("Sound " + (on ? "on" : "off") + ".", "gc-ok"); },
        fx: function (on) { settings.fx = on; env.profile.update(function (p) { p.settings.fx = on; }); con.print("Effects " + (on ? "on" : "off") + ".", "gc-ok"); },
        quit: function () { if (mode !== "battle") persist(true); env.quit(); },
      },
    };
    var newGameArmed = false;

    function printHelp() {
      con.print("— Syntax Quest commands (" + con.dialect.name + ") —", "gc-head");
      var ex = { move: [{ dir: "north" }, 2], face: [{ dir: "east" }], cast: ["fireball"], answer: [{ letter: "B" }], use_item: ["potion"], select: ["items"], sound: [{ bool: false }], fx: [{ bool: true }] };
      Object.keys(SCHEMA.objects).forEach(function (o) {
        Object.keys(SCHEMA.objects[o].methods).forEach(function (m) {
          con.code(fmt(o, m, ex[m] || []).padEnd(34) + "  # " + SCHEMA.objects[o].methods[m].doc);
        });
      });
      con.print("Loops work too: " + SH.lang.loopExample(con.dialect.id, 3, fmt("hero", "move", [{ dir: "east" }])), "gc-dim");
    }

    // ---------------------------------------------------------- update
    function update(dt) {
      tNow += dt;
      shake = Math.max(0, shake - dt * 2.5);
      flash = Math.max(0, flash - dt * 2.5);
      if (banner.t > 0) banner.t -= dt;
      if (dialog) { dialog.t -= dt; if (dialog.t <= 0) dialog = null; }
      if (busy > 0) busy -= dt;
      if (busy <= 0 && queue.length && !question && !menuView) {
        var a = queue.shift();
        a.fn.apply(null, a.args || []);
      }
      var k = Math.min(1, dt * 14);
      anim.x += (hero.x - anim.x) * k; anim.y += (hero.y - anim.y) * k;
      cam.x += (anim.x - cam.x) * Math.min(1, dt * 6); cam.y += (anim.y - cam.y) * Math.min(1, dt * 6);
      particles = particles.filter(function (p) {
        p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.battle ? 0.02 : 3) * dt;
        return p.life > 0;
      });
      if (battle && battle.anim) { battle.anim.t += dt; if (battle.anim.t > 0.7) battle.anim = null; }
      if (battle && battle.intro > 0) battle.intro = Math.max(0, battle.intro - dt * 2);
    }

    // ---------------------------------------------------------- drawing
    var TC = {
      ".": [0, H("#3c8a39")], ",": [0, H("#4a9a3c")], ":": [2, H("#b08a52")], "=": [2, H("#8a5a32")], "~": [1, H("#1e5fa8")],
      f: [3, H("#6d6f78")], W: [4, H("#5a4a42")], "#": [4, H("#4b4f5c")], "^": [5, H("#a83a12")], T: [0, H("#2f7a32")],
    };
    function drawEnemyShape(shape, cx, cy, s, color, t, alpha) {
      var c = H(color, alpha === undefined ? 1 : alpha);
      var bob = Math.sin(t * 3) * s * 0.04;
      if (shape === "slime") {
        var sq = 1 + Math.sin(t * 5) * 0.06;
        r.circle(cx, cy + s * 0.32, s * 0.36, [0, 0, 0, 0.3], 0.5);
        r.circle(cx, cy + s * 0.08, s * 0.34 * sq, c, 0.15);
        r.circle(cx, cy + s * 0.22, s * 0.38 * sq, c, 0.1);
        r.circle(cx - s * 0.12, cy + s * 0.05, s * 0.08, [1, 1, 1, 1]); r.circle(cx + s * 0.12, cy + s * 0.05, s * 0.08, [1, 1, 1, 1]);
        r.circle(cx - s * 0.1, cy + s * 0.07, s * 0.04, [0, 0, 0, 1]); r.circle(cx + s * 0.14, cy + s * 0.07, s * 0.04, [0, 0, 0, 1]);
        r.circle(cx - s * 0.1, cy - s * 0.05, s * 0.05, [1, 1, 1, 0.5]);
      } else if (shape === "gremlin") {
        cy += bob;
        r.circle(cx, cy + s * 0.36, s * 0.3, [0, 0, 0, 0.3], 0.5);
        r.tri(cx - s * 0.3, cy - s * 0.05, cx - s * 0.12, cy - s * 0.1, cx - s * 0.4, cy - s * 0.4, c);
        r.tri(cx + s * 0.3, cy - s * 0.05, cx + s * 0.12, cy - s * 0.1, cx + s * 0.4, cy - s * 0.4, c);
        r.roundRect(cx - s * 0.2, cy + s * 0.05, s * 0.4, s * 0.3, s * 0.1, G.scale(c, 0.7));
        r.circle(cx, cy, s * 0.24, c);
        r.circle(cx - s * 0.09, cy - s * 0.02, s * 0.06, [1, 0.95, 0.2, 1], 0.4); r.circle(cx + s * 0.09, cy - s * 0.02, s * 0.06, [1, 0.95, 0.2, 1], 0.4);
        r.rect(cx - s * 0.08, cy + s * 0.1, s * 0.16, s * 0.03, [0.1, 0, 0, 1]);
      } else if (shape === "wraith") {
        cy += bob * 2;
        for (var i = 0; i < 3; i++) r.tri(cx - s * 0.25 + i * s * 0.17, cy + s * 0.1, cx - s * 0.08 + i * s * 0.17, cy + s * 0.1, cx - s * 0.2 + i * s * 0.17 + Math.sin(t * 4 + i) * s * 0.05, cy + s * 0.45, G.scale(c, 0.8, 0.55));
        r.circle(cx, cy - s * 0.02, s * 0.3, H(color, 0.6), 0.5);
        r.circle(cx, cy, s * 0.22, H(color, 0.85));
        r.circle(cx - s * 0.08, cy - s * 0.03, s * 0.05, [0.05, 0, 0.1, 1]); r.circle(cx + s * 0.08, cy - s * 0.03, s * 0.05, [0.05, 0, 0.1, 1]);
        r.circle(cx - s * 0.08, cy - s * 0.03, s * 0.025, [1, 0.3, 0.9, 1], 0.5); r.circle(cx + s * 0.08, cy - s * 0.03, s * 0.025, [1, 0.3, 0.9, 1], 0.5);
      } else if (shape === "golem") {
        r.circle(cx, cy + s * 0.38, s * 0.38, [0, 0, 0, 0.3], 0.5);
        r.roundRect(cx - s * 0.32, cy - s * 0.1, s * 0.64, s * 0.48, s * 0.08, G.scale(c, 0.75));
        r.roundRect(cx - s * 0.2, cy - s * 0.38, s * 0.4, s * 0.32, s * 0.06, c);
        r.roundRect(cx - s * 0.45, cy - s * 0.05, s * 0.14, s * 0.36, s * 0.05, G.scale(c, 0.6));
        r.roundRect(cx + s * 0.31, cy - s * 0.05, s * 0.14, s * 0.36, s * 0.05, G.scale(c, 0.6));
        r.rect(cx - s * 0.13, cy - s * 0.26, s * 0.26, s * 0.06, [0.2, 0.9, 1, 1]);
        r.circle(cx, cy + s * 0.1, s * 0.07, [0.2, 0.9, 1, 0.9], 0.6);
      } else {
        // boss: The Null Pointer — a void orb ringed with magenta glitches
        cy += bob;
        r.circle(cx, cy, s * 0.62, H(color, 0.35), 0.7);
        for (var k = 0; k < 6; k++) {
          var a = t * 1.4 + k * 1.047;
          r.circle(cx + Math.cos(a) * s * 0.46, cy + Math.sin(a) * s * 0.18, s * 0.05, H(k % 2 ? "#20f6ff" : color), 0.6);
        }
        r.circle(cx, cy, s * 0.36, [0.03, 0, 0.06, 1]);
        r.circle(cx, cy, s * 0.36, H(color, 0.25), 0.15);
        r.roundRect(cx - s * 0.16, cy - s * 0.05, s * 0.32, s * 0.08, s * 0.04, H("#ff2fd0"));
        r.circle(cx, cy - s * 0.01, s * 0.035, [1, 1, 1, 1], 0.5);
        for (var g = 0; g < 4; g++) {
          if (Math.sin(t * 9 + g * 2) > 0.6) r.rect(cx - s * 0.5 + Math.random() * s * 0.8, cy - s * 0.4 + Math.random() * s * 0.8, s * 0.25, s * 0.02, H(g % 2 ? "#20f6ff" : "#ff2fd0", 0.8));
        }
      }
    }
    function drawHero(cx, cy, s, facing, t, walking) {
      var bob = walking ? Math.abs(Math.sin(t * 16)) * s * 0.05 : Math.sin(t * 2) * s * 0.015;
      cy -= bob;
      r.circle(cx, cy + s * 0.38 + bob, s * 0.28, [0, 0, 0, 0.35], 0.6);
      r.circle(cx, cy + s * 0.38 + bob, s * 0.34, [0.13, 0.95, 1, 0.18], 0.7);
      // cape
      r.roundRect(cx - s * 0.2, cy - s * 0.02, s * 0.4, s * 0.36, s * 0.08, H("#a8173c"));
      // body armor
      r.roundRect(cx - s * 0.17, cy - s * 0.05, s * 0.34, s * 0.32, s * 0.08, H("#3e6fd8"));
      r.rect(cx - s * 0.17, cy + s * 0.1, s * 0.34, s * 0.04, H("#ffd36e"));
      // head + helmet
      r.circle(cx, cy - s * 0.16, s * 0.15, H("#f2c9a0"));
      r.roundRect(cx - s * 0.16, cy - s * 0.32, s * 0.32, s * 0.13, s * 0.06, H("#c9d3e6"));
      var fx = facing === "east" ? 1 : facing === "west" ? -1 : 0;
      if (facing !== "north") {
        r.circle(cx - s * 0.05 + fx * s * 0.05, cy - s * 0.15, s * 0.022, [0.1, 0.1, 0.2, 1]);
        r.circle(cx + s * 0.05 + fx * s * 0.05, cy - s * 0.15, s * 0.022, [0.1, 0.1, 0.2, 1]);
      }
      // sword
      var sx = fx ? cx + fx * s * 0.25 : cx + s * 0.24;
      r.rect(sx - s * 0.02, cy - s * 0.25 + (facing === "north" ? -s * 0.05 : 0), s * 0.04, s * 0.32, H("#e8f4ff"));
      r.circle(sx, cy - s * 0.25, s * 0.03, [0.6, 0.95, 1, 0.9], 0.6);
      r.rect(sx - s * 0.06, cy + s * 0.05, s * 0.12, s * 0.03, H("#ffd36e"));
    }

    function drawWorld(w, h, t) {
      var ts = clamp(Math.round(w / 17), 26, 64);
      var vx = w / ts, vy = h / ts;
      var camX = clamp(cam.x + 0.5, vx / 2, MW - vx / 2), camY = clamp(cam.y + 0.5, vy / 2, MH - vy / 2);
      if (vx >= MW) camX = MW / 2;
      if (vy >= MH) camY = MH / 2;
      var ox = w / 2 - camX * ts, oy = h / 2 - camY * ts;
      var x0 = Math.max(0, Math.floor(-ox / ts)), x1 = Math.min(MW - 1, Math.ceil((w - ox) / ts));
      var y0 = Math.max(0, Math.floor(-oy / ts)), y1 = Math.min(MH - 1, Math.ceil((h - oy) / ts));
      function sx(x) { return ox + x * ts; }
      function sy(y) { return oy + y * ts; }

      for (var y = y0; y <= y1; y++) {
        for (var x = x0; x <= x1; x++) {
          var c = grid[y][x];
          var base = "CNFD".indexOf(c) !== -1 ? baseOf(x, y) : c;
          if (c === "D") base = "f";
          if (c === "F") base = ".";
          var tc = TC[base] || TC["."];
          r.tile(sx(x), sy(y), ts + 0.6, tc[0], tc[1], x, y);
          if (c === ",") {
            if (hash2(x, y) > 0.55) r.circle(sx(x) + ts * (0.2 + hash2(y, x) * 0.6), sy(y) + ts * (0.25 + hash2(x + 3, y) * 0.5), ts * 0.06, H(["#ff7ad9", "#ffe36e", "#9ad1ff"][Math.floor(hash2(x, y + 7) * 3)]), 0.3);
          }
          if (c === "=") for (var pl = 1; pl < 4; pl++) r.rect(sx(x), sy(y) + pl * ts / 4, ts, Math.max(1, ts * 0.03), H("#5a3a1e"));
          if (c === "#") { r.roundRect(sx(x) + ts * 0.06, sy(y) + ts * 0.06, ts * 0.88, ts * 0.8, ts * 0.2, H("#5d6270")); r.roundRect(sx(x) + ts * 0.15, sy(y) + ts * 0.1, ts * 0.5, ts * 0.2, ts * 0.1, H("#7a8090")); }
          if (c === "W") r.rect(sx(x), sy(y) + ts * 0.82, ts, ts * 0.18, [0, 0, 0, 0.35]);
          if (c === "~" && cell(x, y - 1) !== "~" && cell(x, y - 1) !== "=") r.rect(sx(x), sy(y), ts, ts * 0.12, [0.7, 0.9, 1, 0.35]);
          if (c === "^") r.circle(sx(x) + ts * hash2(x, y), sy(y) + ts * ((t * 0.3 + hash2(y, x)) % 1), ts * 0.05, [1, 0.7, 0.2, 0.8], 0.6);
        }
      }
      // objects (row by row for overlap)
      for (y = y0; y <= y1; y++) {
        for (x = x0; x <= x1; x++) {
          var cc = grid[y][x], cx = sx(x) + ts / 2, cy = sy(y) + ts / 2;
          if (cc === "T") {
            var sway = Math.sin(t * 1.5 + x * 0.7 + y) * ts * 0.02;
            r.circle(cx, cy + ts * 0.32, ts * 0.32, [0, 0, 0, 0.3], 0.5);
            r.rect(cx - ts * 0.06, cy + ts * 0.05, ts * 0.12, ts * 0.32, H("#5a3a1e"));
            r.circle(cx + sway, cy - ts * 0.08, ts * 0.36, H("#1f6b2a"));
            r.circle(cx - ts * 0.12 + sway, cy - ts * 0.16, ts * 0.22, H("#2e8a36"));
            r.circle(cx + ts * 0.1 + sway, cy - ts * 0.22, ts * 0.16, H("#3fa645"));
          } else if (cc === "C") {
            var op = opened[key(x, y)];
            r.circle(cx, cy + ts * 0.28, ts * 0.3, [0, 0, 0, 0.3], 0.5);
            r.roundRect(cx - ts * 0.3, cy - ts * 0.08, ts * 0.6, ts * 0.36, ts * 0.06, H(op ? "#5a3a1e" : "#8a5a2a"));
            r.roundRect(cx - ts * 0.3, cy - ts * (op ? 0.34 : 0.22), ts * 0.6, ts * 0.16, ts * 0.06, H(op ? "#4a2e16" : "#a86a32"));
            r.rect(cx - ts * 0.3, cy - ts * 0.02, ts * 0.6, ts * 0.05, H("#ffd36e"));
            if (!op) r.circle(cx, cy + ts * 0.02, ts * 0.05, H("#fff2a8"), 0.5);
            if (!op) r.circle(cx, cy - ts * 0.05, ts * 0.45, [1, 0.85, 0.3, 0.12 + 0.08 * Math.sin(t * 3 + x)], 0.8);
          } else if (cc === "D") {
            if (!doors[key(x, y)]) {
              r.roundRect(sx(x) + ts * 0.05, sy(y), ts * 0.9, ts, ts * 0.1, H("#2a1a3a"));
              r.rect(sx(x) + ts * 0.47, sy(y), ts * 0.06, ts, H("#1a0f26"));
              r.circle(cx, cy, ts * 0.16, [0.13, 0.95, 1, 0.9], 0.5);
              r.circle(cx, cy, ts * 0.45, [0.13, 0.95, 1, 0.1 + 0.08 * Math.sin(t * 4)], 0.8);
            } else {
              r.rect(sx(x), sy(y), ts * 0.08, ts, H("#2a1a3a")); r.rect(sx(x) + ts * 0.92, sy(y), ts * 0.08, ts, H("#2a1a3a"));
            }
          } else if (cc === "F") {
            r.circle(cx, cy + ts * 0.05, ts * 0.42, H("#8c93a6"));
            r.circle(cx, cy + ts * 0.05, ts * 0.33, H("#2b78c9"));
            r.circle(cx, cy + ts * 0.05, ts * 0.33, [0.4, 0.85, 1, 0.25 + 0.15 * Math.sin(t * 3)], 0.4);
            r.circle(cx, cy - ts * 0.12 - Math.abs(Math.sin(t * 4)) * ts * 0.1, ts * 0.06, [0.7, 0.95, 1, 0.9], 0.5);
            if (Math.random() < 0.05) particles.push({ x: x + 0.5 + (Math.random() - 0.5) * 0.4, y: y + 0.4, vx: (Math.random() - 0.5) * 0.4, vy: -1.2, life: 0.8, max: 0.8, c: H("#9fe8ff"), size: 0.05 });
          } else if (cc === "N") {
            var info = NPC_INFO[key(x, y)] || { robe: "#999" };
            var nb = Math.sin(t * 2 + x) * ts * 0.02;
            r.circle(cx, cy + ts * 0.32, ts * 0.26, [0, 0, 0, 0.3], 0.5);
            r.roundRect(cx - ts * 0.2, cy - ts * 0.05 + nb, ts * 0.4, ts * 0.42, ts * 0.12, H(info.robe));
            r.circle(cx, cy - ts * 0.16 + nb, ts * 0.15, H("#f2c9a0"));
            r.roundRect(cx - ts * 0.18, cy - ts * 0.34 + nb, ts * 0.36, ts * 0.12, ts * 0.06, G.scale(H(info.robe), 0.7));
            // "!" marker
            var my = cy - ts * 0.62 + Math.sin(t * 4) * ts * 0.04;
            r.circle(cx, my, ts * 0.16, [1, 0.85, 0.2, 0.25], 0.7);
            r.roundRect(cx - ts * 0.03, my - ts * 0.1, ts * 0.06, ts * 0.13, ts * 0.03, H("#ffe36e"));
            r.circle(cx, my + ts * 0.08, ts * 0.03, H("#ffe36e"));
          }
        }
      }
      // enemies
      enemies.forEach(function (e) {
        if (defeated[e.id] || e.x < x0 - 1 || e.x > x1 + 1 || e.y < y0 - 1 || e.y > y1 + 1) return;
        var d = ENEMIES[e.t];
        drawEnemyShape(d.shape, sx(e.x) + ts / 2, sy(e.y) + ts / 2, ts * (d.boss ? 1.4 : 1), d.color, t + e.phase);
      });
      // hero
      var walking = Math.abs(hero.x - anim.x) + Math.abs(hero.y - anim.y) > 0.02;
      drawHero(sx(anim.x) + ts / 2, sy(anim.y) + ts / 2, ts, hero.facing, t, walking);
      // facing marker
      var fx = hero.x + DV[hero.facing][0], fy = hero.y + DV[hero.facing][1];
      r.circle(sx(fx) + ts / 2, sy(fy) + ts / 2, ts * 0.08, [0.13, 0.95, 1, 0.35 + 0.2 * Math.sin(t * 5)], 0.6);
      // particles
      particles.forEach(function (p) {
        if (p.battle) return;
        r.circle(sx(p.x), sy(p.y), ts * p.size, G.scale(p.c, 1, Math.min(1, p.life / 0.4)), 0.5);
      });
      worldToScreen = function (wx, wy) { return { x: sx(wx), y: sy(wy) }; };
    }
    var worldToScreen = function (wx, wy) { return { x: wx, y: wy }; };

    var BATTLE_BG = {
      "Whispering Meadow": ["#3d7bd8", "#9ad1ff", "#2f7a32", "#1f5a24"], "Old Forest": ["#123a2a", "#2f6b4a", "#1a4a22", "#0f3016"],
      "Eastern Fields": ["#ff9a5a", "#ffd39a", "#4a8a3c", "#2f6a2a"], "Ruins of Legacy Code": ["#1a1030", "#3a2a5a", "#4a4a58", "#2a2a36"],
      "Kernel Keep": ["#2a0508", "#7a1a10", "#3a1a14", "#200a08"],
    };
    function drawBattle(w, h, t) {
      var z = zone(hero.x, hero.y), bg = BATTLE_BG[z] || BATTLE_BG["Whispering Meadow"];
      r.rect(0, 0, w, h * 0.6, H(bg[0]), H(bg[1]));
      // distant hills and drifting clouds
      for (var hl = 0; hl < 5; hl++) {
        r.circle(w * (hl / 4) + Math.sin(hl * 3.1) * w * 0.05, h * 0.64, h * (0.16 + 0.06 * Math.sin(hl * 1.7)), G.mix(H(bg[2]), H(bg[1]), 0.55));
      }
      r.rect(0, h * 0.6, w, h * 0.4, H(bg[2]), H(bg[3]));
      r.rect(0, h * 0.6, w, h * 0.012, G.mix(H(bg[2]), H(bg[1]), 0.35));
      for (var cl = 0; cl < 4; cl++) {
        var cx2 = ((cl * 0.31 + t * 0.012 * (cl + 1)) % 1.3 - 0.15) * w, cy2 = h * (0.1 + cl * 0.08);
        r.circle(cx2, cy2, h * 0.05, [1, 1, 1, 0.22]);
        r.circle(cx2 + h * 0.05, cy2 - h * 0.015, h * 0.06, [1, 1, 1, 0.22]);
        r.circle(cx2 + h * 0.11, cy2, h * 0.045, [1, 1, 1, 0.22]);
      }
      // speed lines for drama during intro
      for (var i = 0; i < 18; i++) {
        var yy = (i / 18) * h * 0.6, a = 0.04 + 0.04 * Math.sin(t * 2 + i);
        r.rect(0, yy, w, 1, [1, 1, 1, a]);
      }
      var ex = w * 0.72, ey = h * 0.42, hx = w * 0.27, hy = h * 0.66;
      r.circle(ex, ey + h * 0.17, h * 0.2, [0, 0, 0, 0.35], 0.6);
      r.circle(hx, hy + h * 0.12, h * 0.15, [0, 0, 0, 0.35], 0.6);
      var an = battle.anim, lunge = 0, recoil = 0;
      if (an && an.who === "hero" && (an.kind === "slash")) lunge = Math.sin(Math.min(1, an.t / 0.35) * Math.PI) * w * 0.12;
      if (an && an.who === "enemy") recoil = Math.sin(Math.min(1, an.t / 0.35) * Math.PI) * -w * 0.08;
      var intro = battle.intro;
      var es = h * (battle.def.boss ? 0.62 : 0.42);
      var hitFlash = an && an.who === "hero" && an.t < 0.3 && an.kind !== "guard" && an.kind !== "heal" && an.kind !== "fizzle";
      drawEnemyShape(battle.def.shape, ex + intro * w * 0.5 + recoil, ey, es, hitFlash ? "#ffffff" : battle.def.color, t);
      drawHero(hx - intro * w * 0.5 + lunge, hy, h * 0.36, "north", t, false);
      if (an && an.who === "hero") {
        var p = Math.min(1, an.t / 0.45);
        if (an.kind === "slash") { for (var s = 0; s < 3; s++) r.quad(ex - es * 0.4 + s * 8, ey - es * 0.4, ex - es * 0.3 + s * 8, ey - es * 0.45, ex + es * 0.35 + s * 8, ey + es * 0.3, ex + es * 0.25 + s * 8, ey + es * 0.35, [1, 1, 1, 0.8 * (1 - p)]); }
        if (an.kind === "fire") { var fxp = hx + (ex - hx) * p, fyp = hy - h * 0.1 + (ey - hy + h * 0.1) * p; r.circle(fxp, fyp, h * 0.07 * (1 + p), [1, 0.5, 0.1, 1], 0.7); r.circle(fxp, fyp, h * 0.03, [1, 0.95, 0.6, 1], 0.4); }
        if (an.kind === "frost") { for (var f = 0; f < 6; f++) { var fa = f * 1.05 + t; r.tri(ex, ey, ex + Math.cos(fa) * es * 0.6 * p, ey + Math.sin(fa) * es * 0.6 * p, ex + Math.cos(fa + 0.2) * es * 0.4 * p, ey + Math.sin(fa + 0.2) * es * 0.4 * p, [0.6, 0.95, 1, 0.85 * (1 - p * 0.5)]); } }
        if (an.kind === "thunder") {
          var lx = ex, ly = 0;
          for (var b = 0; b < 8; b++) { var nx2 = ex + (Math.random() - 0.5) * es * 0.5, ny2 = (b + 1) / 8 * ey; r.quad(lx - 3, ly, lx + 3, ly, nx2 + 3, ny2, nx2 - 3, ny2, [1, 1, 0.7, 1]); lx = nx2; ly = ny2; }
        }
        if (an.kind === "heal") { for (var hh = 0; hh < 10; hh++) r.circle(hx + Math.sin(hh * 2.3) * h * 0.12, hy - p * h * 0.3 - hh * 6, 4, [0.4, 1, 0.6, 1 - p], 0.6); }
        if (an.kind === "guard") r.circle(hx, hy - h * 0.05, h * 0.22, [0.4, 0.8, 1, 0.3 * (1 - p)], 0.4);
      }
      if (an && an.who === "enemy" && an.kind === "special") r.circle(hx, hy, h * 0.3 * Math.min(1, an.t * 3), [1, 0.2, 0.8, 0.4 * (1 - an.t)], 0.6);
      particles.forEach(function (pp) {
        if (!pp.battle) return;
        r.circle(pp.x * w, pp.y * h, h * pp.size * 0.15, G.scale(pp.c, 1, Math.min(1, pp.life / 0.4)), 0.5);
      });
    }

    function render(w, h, t) {
      r.begin(w, h, shake ? (Math.random() - 0.5) * 12 * shake : 0, shake ? (Math.random() - 0.5) * 10 * shake : 0);
      if (mode === "battle" && battle) drawBattle(w, h, t);
      else drawWorld(w, h, t);
      r.end({ flash: flash, fx: settings.fx !== false });
      // floating numbers
      floats = floats.filter(function (f) {
        f.t += 1 / 60;
        var pos = f.screen ? { x: f.wx * w, y: f.wy * h } : worldToScreen(f.wx, f.wy);
        f.el.style.transform = "translate(" + Math.round(pos.x) + "px," + Math.round(pos.y - f.t * 40) + "px) translate(-50%,-50%)";
        f.el.style.opacity = String(Math.max(0, 1 - f.t));
        if (f.t > 1) { f.el.remove(); return false; }
        return true;
      });
    }

    // ---------------------------------------------------------- HUD
    var hudEl = document.createElement("div");
    hudEl.className = "g-hud gq-hud";
    hud.appendChild(hudEl);
    var lastHud = "";
    function bar(v, max, cls) { return '<span class="gq-bar ' + cls + '"><i style="width:' + Math.round((v / max) * 100) + '%"></i></span>'; }
    function renderHud() {
      var html = '<div class="gq-stats"><div class="gq-lv">Lv ' + hero.lv + ' <span class="gq-gold">◎ ' + hero.gold + "</span></div>" +
        '<div class="gq-row"><b>HP</b>' + bar(hero.hp, hero.maxHp, "hp") + "<span>" + hero.hp + "/" + hero.maxHp + "</span></div>" +
        '<div class="gq-row"><b>MP</b>' + bar(hero.mp, hero.maxMp, "mp") + "<span>" + hero.mp + "/" + hero.maxMp + "</span></div></div>";
      if (mode === "battle" && battle) {
        html += '<div class="gq-enemy"><div class="gq-ename">' + esc(battle.def.name) + (battle.frozen ? " ❄" : "") + "</div>" + bar(battle.hp, battle.max, "ehp") + "<span>" + battle.hp + "/" + battle.max + "</span></div>";
        if (!question) {
          html += '<div class="gq-actions">' + [["hero", "attack", []], ["hero", "cast", ["fireball"]], ["hero", "defend", []], ["hero", "use_item", ["potion"]]].concat(battle.def.boss ? [] : [["hero", "flee", []]]).map(function (c) {
            return "<code>" + esc(fmt(c[0], c[1], c[2])) + "</code>";
          }).join("") + "</div>";
        }
      } else {
        html += '<div class="gq-zone">' + esc(zone(hero.x, hero.y)) + "</div>";
        var fx = hero.x + DV[hero.facing][0], fy = hero.y + DV[hero.facing][1];
        var facing = describe(fx, fy);
        var hint = /chest|door|fountain|Ada|Linus/.test(facing) ? " — <code>" + esc(fmt("hero", "interact", [])) + "</code>" : "";
        html += '<div class="gq-facing">Facing ' + esc(hero.facing) + ": " + esc(facing) + hint + "</div>";
        if (banner.t > 0) html += '<div class="g-center gq-banner" style="opacity:' + Math.min(1, banner.t).toFixed(2) + '">' + esc(banner.text) + "</div>";
        if (dialog) {
          var li = Math.min(dialog.lines.length - 1, Math.floor((dialog.total - dialog.t) / 4.5));
          html += '<div class="g-panel gq-dialog"><b>' + esc(dialog.name) + '</b> <span class="g-dim">' + (li + 1) + "/" + dialog.lines.length + "</span><p>" + esc(dialog.lines[li]) + "</p></div>";
        }
        if (won) html += '<div class="gq-won">🏆 Codebase saved</div>';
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

    con.print("🗡  SYNTAX QUEST — every action is code. Type " + fmt("game", "help", []) + " for commands.", "gc-head");
    if (save && save.hero) con.print("Welcome back, level " + hero.lv + " hero. Your progress was loaded.", "gc-ok");
    else con.print("Try " + fmt("hero", "move", [{ dir: "east" }, 3]) + ", then talk to Mentor Ada (north-east) with " + fmt("hero", "interact", []) + ".", "gc-dim");

    return {
      schema: SCHEMA,
      exec: function (cmd) {
        var hnd = handlers[cmd.obj] && handlers[cmd.obj][cmd.method];
        if (hnd) hnd.apply(null, cmd.args);
      },
      destroy: function () {
        alive = false; root.cancelAnimationFrame(raf);
        if (mode !== "battle") persist(true);
      },
      _state: function () { return { mode: mode, x: hero.x, y: hero.y, hp: hero.hp, lv: hero.lv, question: !!question, menu: menuView, queue: queue.length, battle: battle ? { name: battle.def.name, hp: battle.hp } : null }; },
      _teleport: function (x, y, facing) { hero.x = x; hero.y = y; anim.x = x; anim.y = y; cam.x = x; cam.y = y; if (facing) hero.facing = facing; },
    };
  }

  SH.games = SH.games || {};
  SH.games.quest = { create: create, schema: SCHEMA, title: "Syntax Quest", MAP: MAP };
})(window);
