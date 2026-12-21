// tabletop.js — Dungeon Tabletop: a card-driven dungeon crawl run by a Game Master.
//
//   #/cert/:id/tabletop
//
// The Game Master narrates every scene (typed out, and read aloud with the
// browser's speech synthesis when the player turns the voice on). The player
// picks a hero class, chooses doors on a dungeon map, makes d20 skill checks
// and fights turn-based battles with a deck of ability cards.
//
// Course knowledge is the magic: before a skill check the GM asks a "lore
// check" (a course question) — a right answer grants advantage. Cards marked
// LORE only reach full power when the question is answered correctly.
// Works for every course: multiple-choice questions are used first; courses
// without them fall back to questions built from their flashcards.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;
  var UI = SH.ui;
  var esc = U.escapeHtml;
  var KEY = "studyhub/tabletop/v1";

  // ------------------------------------------------------------------ dice
  function d(n) { return 1 + Math.floor(Math.random() * n); }
  // "2d6" -> { n: 2, s: 6 }
  function parseDice(str) { var m = /^(\d+)d(\d+)$/.exec(str); return { n: +m[1], s: +m[2] }; }
  function rollDice(str, crit) {
    var p = parseDice(str), total = 0, n = p.n * (crit ? 2 : 1);
    for (var i = 0; i < n; i++) total += d(p.s);
    return total;
  }
  function maxDice(str) { var p = parseDice(str); return p.n * p.s; }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  function cap(text) { return text.charAt(0).toUpperCase() + text.slice(1); }
  function fill(text, vars) {
    return cap(text.replace(/\{(\w+)\}/g, function (_, k) { return vars[k] !== undefined ? vars[k] : "{" + k + "}"; }));
  }
  function signed(n) { return (n >= 0 ? "+" : "") + n; }
  var STAT_NAME = { str: "Strength", dex: "Dexterity", int: "Intelligence", wis: "Wisdom" };

  // ------------------------------------------------------------------ cards
  // kind: attack (d20 + stat vs AC, then damage), spell (no roll: lore decides),
  //       block, heal, draw. lore: a course question decides full power.
  var CARDS = {
    strike:   { name: "Strike", icon: "⚔", cost: 1, kind: "attack", stat: "str", dmg: "1d8", text: "Attack: 1d8 + STR." },
    guard:    { name: "Guard", icon: "🛡", cost: 1, kind: "block", block: 6, text: "Gain 6 block." },
    cleave:   { name: "Cleave", icon: "🪓", cost: 2, kind: "attack", stat: "str", dmg: "2d8", text: "Attack: 2d8 + STR." },
    warcry:   { name: "Battle Cry", icon: "📯", cost: 1, kind: "buff", lore: true, might: 2, text: "LORE: right → +2 Might (extra damage) for this fight and draw 1. Wrong → +1 Might." },
    bolt:     { name: "Arcane Bolt", icon: "✴", cost: 1, kind: "attack", stat: "int", dmg: "1d10", text: "Spell attack: 1d10 + INT." },
    ward:     { name: "Ward", icon: "🔷", cost: 1, kind: "block", block: 5, draw: 1, text: "Gain 5 block. Draw 1." },
    fireball: { name: "Fireball", icon: "🔥", cost: 2, kind: "spell", lore: true, dmg: "4d6", burn: 3, text: "LORE: right → 4d6 fire and 3 burn. Wrong → half damage." },
    insight:  { name: "Insight", icon: "👁", cost: 0, kind: "draw", draw: 2, text: "Draw 2 cards." },
    stab:     { name: "Stab", icon: "🗡", cost: 1, kind: "attack", stat: "dex", dmg: "1d8", text: "Attack: 1d8 + DEX." },
    dodge:    { name: "Dodge", icon: "💨", cost: 1, kind: "block", block: 4, draw: 1, text: "Gain 4 block. Draw 1." },
    sneak:    { name: "Sneak Attack", icon: "🌘", cost: 1, kind: "spell", lore: true, dmg: "3d6", text: "LORE: right → 3d6, a critical hit (double dice). Wrong → 1d6." },
    flick:    { name: "Quick Knife", icon: "🔪", cost: 0, kind: "attack", stat: "dex", dmg: "1d4", text: "Attack: 1d4 + DEX. Costs nothing." },
    mace:     { name: "Radiant Mace", icon: "🔨", cost: 1, kind: "attack", stat: "wis", dmg: "1d8", text: "Attack: 1d8 + WIS." },
    faith:    { name: "Shield of Faith", icon: "✨", cost: 1, kind: "block", block: 7, text: "Gain 7 block." },
    cure:     { name: "Cure Wounds", icon: "💚", cost: 1, kind: "heal", lore: true, heal: "2d8", text: "LORE: right → heal the maximum (16 + WIS). Wrong → heal 2d8 + WIS." },
    smite:    { name: "Smite", icon: "☀", cost: 2, kind: "spell", lore: true, dmg: "3d8", text: "LORE: right → 3d8 radiant and the foe is Vulnerable for 2 turns. Wrong → half damage." },
    // Rewards anyone can find
    study:    { name: "Study the Foe", icon: "📖", cost: 1, kind: "debuff", lore: true, text: "LORE: right → foe Vulnerable 2 turns (takes 50% more) and Weak 2 turns. Wrong → Vulnerable 1 turn." },
    poison:   { name: "Venom Blade", icon: "🧪", cost: 1, kind: "attack", stat: "dex", dmg: "1d4", poison: 4, text: "Attack: 1d4 + DEX and 4 poison on a hit." },
    thunder:  { name: "Thunderwave", icon: "🌩", cost: 2, kind: "attack", stat: "int", dmg: "3d6", text: "Spell attack: 3d6 + INT." },
    bulwark:  { name: "Bulwark", icon: "🏰", cost: 2, kind: "block", block: 13, text: "Gain 13 block." },
    riposte:  { name: "Riposte", icon: "🤺", cost: 1, kind: "block", block: 5, thorns: 3, text: "Gain 5 block. Deal 3 to the foe whenever it hits you this turn." },
    recall:   { name: "Scroll of Recall", icon: "📜", cost: 1, kind: "draw", lore: true, draw: 3, energy: 1, text: "LORE: right → draw 3 and gain 1 energy. Wrong → draw 1." },
    second:   { name: "Second Wind", icon: "🌬", cost: 1, kind: "heal", heal: "1d8", text: "Heal 1d8 + 2." },
    hammer:   { name: "Giant's Hammer", icon: "🔩", cost: 2, kind: "attack", stat: "str", dmg: "2d10", text: "Attack: 2d10 + STR." },
    mirror:   { name: "Mirror Image", icon: "🪞", cost: 1, kind: "block", block: 9, text: "Gain 9 block." },
    focus:    { name: "Focus", icon: "🧘", cost: 0, kind: "buff", lore: true, energy: 2, text: "LORE: right → gain 2 energy. Wrong → gain 1 energy." },
  };
  var REWARD_POOL = ["study", "poison", "thunder", "bulwark", "riposte", "recall", "second", "hammer", "mirror", "focus", "cleave", "fireball", "sneak", "smite", "cure", "warcry", "insight", "ward", "dodge"];

  var CLASSES = {
    warrior: { name: "Warrior", icon: "🛡", hp: 34, ac: 15, stats: { str: 3, dex: 1, int: -1, wis: 0 },
      deck: ["strike", "strike", "strike", "strike", "guard", "guard", "guard", "cleave", "warcry", "second"],
      blurb: "Tough and steady. Heavy blows, thick armor and a battle cry fuelled by lore." },
    mage: { name: "Mage", icon: "🔮", hp: 24, ac: 12, stats: { str: -1, dex: 1, int: 3, wis: 1 },
      deck: ["bolt", "bolt", "bolt", "bolt", "ward", "ward", "ward", "fireball", "insight", "focus"],
      blurb: "Fragile but devastating. Knowledge turns into fire; a right answer makes Fireball roar." },
    rogue: { name: "Rogue", icon: "🗡", hp: 28, ac: 14, stats: { str: 0, dex: 3, int: 1, wis: 0 },
      deck: ["stab", "stab", "stab", "stab", "dodge", "dodge", "dodge", "sneak", "flick", "poison"],
      blurb: "Quick and clever. Cheap cards, many draws and Sneak Attacks that crit when you know your stuff." },
    cleric: { name: "Cleric", icon: "✨", hp: 30, ac: 14, stats: { str: 1, dex: 0, int: 0, wis: 3 },
      deck: ["mace", "mace", "mace", "mace", "faith", "faith", "faith", "smite", "cure", "study"],
      blurb: "Holy and resilient. Heals between blows; Smite lands hardest for the well studied." },
  };

  // ------------------------------------------------------------------ foes
  // moves: attack { hit (to-hit bonus), dmg dice, hits }, block { block },
  //        weaken (player Weak), drain (attack that heals the foe), enrage (+might)
  var FOES = {
    slime:   { name: "Ink Slime", icon: "🟢", hp: 16, ac: 10, tier: 1, desc: "A quivering mass of spilled ink, bubbling with half-dissolved words.",
      moves: [{ kind: "attack", name: "Splatter", hit: 3, dmg: "1d6" }, { kind: "attack", name: "Engulf", hit: 3, dmg: "2d4" }, { kind: "block", name: "Ooze together", block: 5 }] },
    golem:   { name: "Paper Golem", icon: "📜", hp: 20, ac: 11, tier: 1, desc: "Hundreds of torn pages folded into the shape of a hulking guard.",
      moves: [{ kind: "attack", name: "Papercut flurry", hit: 4, dmg: "1d4", hits: 2 }, { kind: "block", name: "Fold up", block: 6 }, { kind: "attack", name: "Crushing slam", hit: 3, dmg: "1d10" }] },
    worms:   { name: "Bookworm Swarm", icon: "🐛", hp: 14, ac: 12, tier: 1, desc: "A writhing carpet of gnawing bookworms that has eaten through whole shelves.",
      moves: [{ kind: "attack", name: "Gnaw", hit: 4, dmg: "1d4", hits: 3 }, { kind: "attack", name: "Burrow bite", hit: 4, dmg: "1d8" }] },
    wraith:  { name: "Dust Wraith", icon: "👻", hp: 17, ac: 13, tier: 1, desc: "The ghost of a scholar who never finished their thesis. It wails for footnotes.",
      moves: [{ kind: "attack", name: "Chill touch", hit: 4, dmg: "1d8" }, { kind: "weaken", name: "Withering whisper" }, { kind: "drain", name: "Drain memories", hit: 4, dmg: "1d6" }] },
    goblin:  { name: "Goblin Scribe", icon: "👺", hp: 18, ac: 12, tier: 1, desc: "A goblin in ink-stained robes, quill sharpened into a tiny spear.",
      moves: [{ kind: "attack", name: "Quill jab", hit: 4, dmg: "1d6" }, { kind: "attack", name: "Ink bomb", hit: 3, dmg: "2d4" }, { kind: "enrage", name: "Cackle" }] },
    ogre:    { name: "Ogre Archivist", icon: "👹", hp: 36, ac: 12, tier: 2, desc: "An enormous ogre wearing spectacles, carrying a reading lectern as a club.",
      moves: [{ kind: "attack", name: "Lectern smash", hit: 5, dmg: "2d8" }, { kind: "block", name: "Hide behind a tome", block: 8 }, { kind: "enrage", name: "Bellow for silence" }] },
    gargoyle:{ name: "Gargoyle Sentinel", icon: "🗿", hp: 30, ac: 15, tier: 2, desc: "A stone guardian that has watched over the stacks for a thousand years.",
      moves: [{ kind: "attack", name: "Stone talons", hit: 5, dmg: "1d8", hits: 2 }, { kind: "block", name: "Turn to stone", block: 10 }] },
    shade:   { name: "Shadow Librarian", icon: "🕴", hp: 28, ac: 13, tier: 2, desc: "A tall figure of living shadow. It shushes, and the torches gutter.",
      moves: [{ kind: "attack", name: "Shadow lash", hit: 5, dmg: "2d6" }, { kind: "weaken", name: "Deafening hush" }, { kind: "drain", name: "Steal breath", hit: 5, dmg: "1d10" }] },
    spider:  { name: "Rune Spider", icon: "🕷", hp: 26, ac: 13, tier: 2, desc: "A spider the size of a cart, its web strung with glowing runes.",
      moves: [{ kind: "attack", name: "Venomous bite", hit: 5, dmg: "1d10" }, { kind: "attack", name: "Rune web", hit: 5, dmg: "1d6", hits: 2 }, { kind: "block", name: "Spin cocoon", block: 7 }] },
    lich:    { name: "Magister Vellum, the Hollow Lich", short: "the Hollow Lich", icon: "💀", hp: 70, ac: 14, tier: 3, boss: true,
      desc: "A skeletal sorcerer robed in parchment, an iron crown on its skull. Every lost book in the Archive whispers its name.",
      moves: [{ kind: "attack", name: "Necrotic bolt", hit: 6, dmg: "2d8" }, { kind: "attack", name: "Swarm of pages", hit: 6, dmg: "1d6", hits: 3 }, { kind: "drain", name: "Siphon knowledge", hit: 6, dmg: "2d6" }, { kind: "weaken", name: "Word of forgetting" }, { kind: "block", name: "Bone ward", block: 12 }] },
  };

  // ------------------------------------------------------------------ GM lines
  var GM = {
    open: [
      "Gather round, adventurer. Long ago, beneath the city of Quillhaven, the Grand Archive sank into the earth, and every book in it was lost. They say the Hollow Lich now hoards that knowledge in the deepest vault. Tonight, you descend.",
    ],
    combatStart: [
      "Steel yourself. From the gloom ahead, {who} emerges. {desc} Roll for initiative!",
      "The air turns cold. {Who} blocks your path. {desc} Ready your cards!",
      "A shape stirs among the shelves. It is {who}. {desc} Battle is joined!",
    ],
    hit: ["Your blow lands true!", "A solid hit!", "It connects, and {foe} staggers!", "You find a gap in its guard!"],
    miss: ["{foe} twists aside. A miss.", "Your attack glances off harmlessly.", "So close, but it misses."],
    crit: ["A natural twenty! A devastating critical hit!", "Critical! The dice gods smile upon you!"],
    fumble: ["A natural one. You stumble, and the moment passes.", "Oh dear. A one. Your attack goes wildly astray."],
    foeHit: ["{foe} strikes you!", "{foe}'s {move} finds its mark.", "You take the hit from {foe}'s {move}."],
    foeMiss: ["{foe}'s {move} whistles past you.", "Your armor turns aside {foe}'s {move}.", "{foe} misses!"],
    victory: ["{foe} collapses into dust and scattered pages. Victory is yours!", "With a final blow, {foe} falls. The way is clear.", "{foe} is defeated! You catch your breath."],
    loreRight: ["Correct! The lore flows through you.", "Exactly right. Your knowledge sharpens your aim.", "Well answered, scholar!"],
    loreWrong: ["Not quite. The answer was {ans}.", "Alas, no. The answer was {ans}."],
  };

  // ------------------------------------------------------------------ scenes
  // Non-combat scenes. Each choice: a stat check vs DC, or an action.
  var SCENES = {
    corridor: { title: "The Trapped Corridor", icon: "🕳",
      text: "You enter a long corridor tiled in black and white. Halfway down, a tile clicks beneath your foot, and you hear gears grinding in the walls. Darts, or worse, are about to fly. What do you do?",
      choices: [
        { label: "Dive and roll past the trap", stat: "dex", dc: 13, win: "You tumble through a hail of darts and come up untouched. Beyond the trap lies a fallen adventurer's purse.", winFx: { gold: 25 }, lose: "You are a heartbeat too slow. Darts sting your arms and legs.", loseFx: { dmg: "2d4" } },
        { label: "Study the mechanism and jam it", stat: "int", dc: 12, win: "You spot the gear housing and wedge it shut. The trap sputters and dies. Hidden in the mechanism is a scroll.", winFx: { card: true }, lose: "You fiddle with the wrong gear. The trap fires.", loseFx: { dmg: "2d6" } },
        { label: "Brace yourself and charge through", stat: "str", dc: 11, win: "The darts bounce off your braced shoulders. Nothing can stop you.", winFx: { gold: 10 }, lose: "You make it through, though not without a few new holes.", loseFx: { dmg: "1d6" } },
      ] },
    vault: { title: "The Rune-Sealed Vault", icon: "🚪",
      text: "A round iron door blocks a side passage, carved with glowing runes. Behind it, you can hear the faint clink of coins. Three ways to open it come to mind.",
      choices: [
        { label: "Pick the lock", stat: "dex", dc: 14, win: "The tumblers fall into place with a satisfying click. Inside: gold, and a spell card.", winFx: { gold: 40, card: true }, lose: "Your pick snaps, and a rune flares, burning your fingers.", loseFx: { dmg: "1d8" } },
        { label: "Decipher the runes", stat: "int", dc: 13, win: "You read the runes aloud, and the door swings open. A small hoard awaits.", winFx: { gold: 35, potion: 1 }, lose: "You mispronounce a rune. The door stays shut and hums angrily.", loseFx: {} },
        { label: "Force it open", stat: "str", dc: 15, win: "With a mighty heave, the hinges tear free. The vault is yours.", winFx: { gold: 45 }, lose: "You strain until your muscles burn. The door does not budge.", loseFx: { dmg: "1d4" } },
        { label: "Leave it alone", leave: "Some doors are best left closed. You move on." },
      ] },
    stranger: { title: "The Wounded Stranger", icon: "🧝",
      text: "Slumped against a pillar is a wounded elf in a cartographer's coat, clutching a map. 'Please,' she rasps, 'the Lich's minions ambushed me.'",
      choices: [
        { label: "Tend her wounds", stat: "wis", dc: 12, win: "Your careful hands stop the bleeding. Grateful, she blesses you with an old elven charm. Your maximum health rises.", winFx: { maxhp: 6, heal: 6 }, lose: "You do what you can. She thanks you and presses a potion into your hand.", loseFx: { potion: 1 } },
        { label: "Ask what she knows", stat: "int", dc: 12, win: "She marks a secret cache on your map. You find it moments later.", winFx: { gold: 30, card: true }, lose: "Her words are feverish and confused. You learn nothing useful.", loseFx: {} },
        { label: "Keep your distance and move on", leave: "You leave her to her fate. The dungeon is no place for charity." },
      ] },
    bridge: { title: "The Collapsing Bridge", icon: "🌉",
      text: "A narrow stone bridge spans a chasm filled with swirling loose pages. As you step onto it, the stones begin to crack and fall away behind you!",
      choices: [
        { label: "Sprint for the far side", stat: "dex", dc: 12, win: "You leap the last gap as the bridge crumbles. Made it!", winFx: { gold: 15 }, lose: "The stones give way. You catch the ledge, but scrape yourself badly climbing up.", loseFx: { dmg: "2d6" } },
        { label: "Climb along the chains beneath", stat: "str", dc: 13, win: "Hand over hand you cross beneath the bridge, and find a pouch snagged on the chains.", winFx: { gold: 25 }, lose: "A chain snaps. You swing hard into the rock.", loseFx: { dmg: "2d4" } },
      ] },
    potions: { title: "The Alchemist's Table", icon: "⚗",
      text: "An abandoned alchemy bench, still bubbling. Three unlabeled potions sit in a rack: one red, one blue, one an unsettling green.",
      choices: [
        { label: "Analyze the potions first", stat: "int", dc: 12, win: "You identify two healing draughts and pocket them.", winFx: { potion: 2 }, lose: "The fumes make your eyes water. You learn nothing, but take one potion anyway.", loseFx: { potion: 1 } },
        { label: "Drink the green one", gamble: true },
        { label: "Take nothing", leave: "You've read too many cautionary tales. You leave the bench alone." },
      ] },
    sphinx: { title: "The Brass Oracle", icon: "🦉",
      text: "A great brass owl perches on a pedestal. Its eyes click open and glow. 'Answer my three questions, seeker, and be rewarded according to your wisdom.'",
      oracle: true },
    shrine: { title: "Shrine of Quiet Pages", icon: "🕯",
      text: "You find a small shrine where candles burn without melting. It is peaceful here. You may rest, or meditate on your deck.",
      rest: true },
    merchant: { title: "The Wandering Merchant", icon: "🧳",
      text: "A cheerful gnome with an enormous backpack waves you over. 'Customers! Down here! Potions, scrolls, and I'll even take a card off your hands, for a fee.'",
      shop: true },
  };

  // Map: each floor offers a choice of doors.
  var PLAN = [
    ["fight1", "fight1"],
    ["event", "fight1"],
    ["event", "event"],
    ["fight1", "elite"],
    ["camp", "event"],
    ["elite", "fight1"],
    ["event", "camp"],
    ["fight2", "elite"],
    ["camp", "merchant"],
    ["boss"],
  ];
  var DOOR = {
    fight1: { icon: "⚔", label: "Monster" }, fight2: { icon: "⚔", label: "Monster" }, elite: { icon: "☠", label: "Elite foe" },
    event: { icon: "❓", label: "Unknown" }, camp: { icon: "🕯", label: "Rest" }, merchant: { icon: "🧳", label: "Merchant" }, boss: { icon: "💀", label: "The Lich" },
  };

  // ------------------------------------------------------------------ store
  function readStore() { try { return JSON.parse(root.localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
  function writeStore(all) { try { root.localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* storage blocked */ } }
  function record(certId) {
    var all = readStore();
    var r = all[certId] || {};
    r.runs = r.runs || 0; r.wins = r.wins || 0; r.best = r.best || 0; r.right = r.right || 0; r.wrong = r.wrong || 0;
    r.settings = r.settings || { voice: false, voiceName: "", fast: false };
    return r;
  }
  function saveRecord(certId, r) { var all = readStore(); all[certId] = r; writeStore(all); }

  // ------------------------------------------------------------------ lore questions
  function lorePool(content, certId) {
    var real = content.questions.filter(function (q) {
      return q.type !== "input" && q.type !== "problem" && q.options && q.answer && q.answer.length === 1 && q.options.length <= 6;
    }).map(function (q) {
      return { prompt: q.prompt, code: q.code || "", diagram: q.diagram || null, options: q.options, answer: q.answer[0], explanation: q.explanation || "", id: q.id };
    });
    var cards = content.cards.filter(function (c) { return c.front && c.back && !c.code; });
    var fromCards = [];
    if (real.length < 8 && cards.length >= 4) {
      cards.forEach(function (c) {
        var others = U.shuffle(cards.filter(function (o) { return o !== c && o.back !== c.back; })).slice(0, 3);
        if (others.length < 3) return;
        var opts = [c.back].concat(others.map(function (o) { return o.back; })).map(clip);
        fromCards.push({ prompt: c.front, code: "", options: opts, answer: 0, explanation: "", id: null });
      });
    }
    var pool = real.concat(fromCards);
    var order = U.shuffle(pool), idx = 0;
    return {
      size: pool.length,
      draw: function () {
        if (!pool.length) return null;
        if (idx >= order.length) { order = U.shuffle(pool); idx = 0; }
        var q = order[idx++];
        var perm = U.shuffle(q.options.map(function (_, i) { return i; }));
        return { src: q, prompt: q.prompt, code: q.code, diagram: q.diagram, options: perm.map(function (i) { return q.options[i]; }), correct: perm.indexOf(q.answer), explanation: q.explanation };
      },
    };
  }
  function clip(s) { s = String(s); return s.length > 170 ? s.slice(0, 167).replace(/\s+\S*$/, "") + "…" : s; }

  // ================================================================== view
  function render(container, ctx) {
    var certId = ctx.params[0];
    var meta = SH.library.getCert(certId);
    if (!meta) { container.innerHTML = UI.errorState("Course not found.", "#/"); return; }
    UI.setTitle("Dungeon Tabletop · " + meta.code);
    container.innerHTML = UI.loading("Setting up the table…");
    var state = { alive: true, game: null };
    SH.library.load(certId).then(function (content) {
      if (!state.alive) return;
      var pool = lorePool(content, content.cert.id);
      if (!pool.size) {
        container.innerHTML = UI.errorState("This course needs at least a few questions or flashcards before the Game Master can run a session.", UI.href(["cert", certId]));
        return;
      }
      state.game = createGame(container, ctx, content, pool);
    }).catch(function (err) {
      if (state.alive) container.innerHTML = UI.errorState(err.message, "#/");
    });
    return function () {
      state.alive = false;
      if (state.game) state.game.destroy();
    };
  }

  function createGame(container, ctx, content, pool) {
    var cert = content.cert;
    var rec = record(cert.id);
    var alive = true;
    var reduced = !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
    var synth = root.speechSynthesis || null;
    var run = null; // the current adventure (saved between floors)

    container.innerHTML =
      '<div class="tt ' + UI.vendorClass(cert.vendor) + '">' +
      '<div class="tt-bar">' +
      '<a class="tt-back" href="' + UI.href(["cert", cert.id]) + '">← ' + esc(cert.code) + "</a>" +
      "<h1>Dungeon Tabletop</h1>" +
      '<div class="tt-tools">' +
      '<label class="tt-voice"><input type="checkbox" data-set="voice"' + (rec.settings.voice ? " checked" : "") + (synth ? "" : " disabled") + '> 🔊 GM reads aloud</label>' +
      '<select class="tt-voices" aria-label="Game Master voice"' + (synth ? "" : " hidden") + "></select>" +
      '<label class="tt-voice"><input type="checkbox" data-set="fast"' + (rec.settings.fast ? " checked" : "") + "> ⏩ Fast text</label>" +
      "</div></div>" +
      '<div class="tt-hero" aria-live="polite"></div>' +
      '<div class="tt-map" aria-label="Dungeon map"></div>' +
      '<div class="tt-table">' +
      '<section class="tt-gm" aria-label="Game Master">' +
      '<div class="tt-gm-face" aria-hidden="true">🧙</div>' +
      '<div class="tt-gm-body"><div class="tt-gm-name">The Game Master</div>' +
      '<div class="tt-say" aria-live="polite"></div>' +
      '<button class="tt-skip" type="button" hidden>Continue ▸</button></div>' +
      "</section>" +
      '<section class="tt-board" aria-label="Table"></section>' +
      "</div>" +
      '<div class="tt-actions"></div>' +
      '<details class="tt-log"><summary>Adventure log</summary><div class="tt-log-body"></div></details>' +
      '<div class="tt-modal" hidden></div>' +
      "</div>";

    var $ = function (s) { return container.querySelector(s); };
    var heroEl = $(".tt-hero"), mapEl = $(".tt-map"), sayEl = $(".tt-say"), skipBtn = $(".tt-skip");
    var boardEl = $(".tt-board"), actionsEl = $(".tt-actions"), logEl = $(".tt-log-body"), modalEl = $(".tt-modal");
    var voiceSel = $(".tt-voices");

    // ---------------------------------------------------------------- voice
    function loadVoices() {
      if (!synth) return;
      var voices = synth.getVoices().filter(function (v) { return /^en/i.test(v.lang); });
      if (!voices.length) voices = synth.getVoices();
      voiceSel.innerHTML = '<option value="">Default voice</option>' + voices.map(function (v) {
        return '<option value="' + esc(v.name) + '"' + (v.name === rec.settings.voiceName ? " selected" : "") + ">" + esc(v.name) + "</option>";
      }).join("");
    }
    if (synth) { loadVoices(); synth.onvoiceschanged = loadVoices; }
    container.querySelector(".tt-tools").addEventListener("change", function (e) {
      var k = e.target.getAttribute("data-set");
      if (k) rec.settings[k] = e.target.checked;
      if (e.target === voiceSel) rec.settings.voiceName = voiceSel.value;
      if (k === "voice" && !e.target.checked && synth) synth.cancel();
      saveRecord(cert.id, rec);
    });
    function speak(text) {
      return new Promise(function (resolve) {
        if (!synth || !rec.settings.voice) { resolve(); return; }
        var u = new root.SpeechSynthesisUtterance(text.replace(/[^\w\s.,!?;:'"()\-–—]/g, " "));
        var v = synth.getVoices().filter(function (x) { return x.name === rec.settings.voiceName; })[0];
        if (v) u.voice = v;
        u.rate = rec.settings.fast ? 1.15 : 0.98; u.pitch = 0.9;
        var done = false;
        function fin() { if (!done) { done = true; resolve(); } }
        u.onend = fin; u.onerror = fin;
        speakCancel = fin;
        synth.speak(u);
        // Some browsers never fire onend: give up after a generous estimate.
        setTimeout(fin, 2000 + text.length * 90);
      });
    }
    var speakCancel = null;

    // ---------------------------------------------------------------- narration
    // gm(text, { wait }) types the line out (and reads it aloud). With wait the
    // player presses Continue before the story moves on.
    var skipNow = null;
    function log(text, cls) {
      var p = document.createElement("p");
      if (cls) p.className = cls;
      p.textContent = text;
      logEl.appendChild(p);
      while (logEl.childNodes.length > 300) logEl.removeChild(logEl.firstChild);
    }
    function gm(text, opts) {
      opts = opts || {};
      if (!alive) return Promise.resolve();
      log(text, opts.cls);
      if (synth && rec.settings.voice) synth.cancel();
      var line = document.createElement("p");
      if (opts.cls) line.className = opts.cls;
      if (!opts.append) sayEl.innerHTML = "";
      sayEl.appendChild(line);
      while (sayEl.childNodes.length > 4) sayEl.removeChild(sayEl.firstChild);
      var words = text.split(/(\s+)/), i = 0;
      var speech = speak(text);
      var typed = new Promise(function (resolve) {
        if (reduced || rec.settings.fast) { line.textContent = text; resolve(); return; }
        var timer = setInterval(function () {
          if (!alive) { clearInterval(timer); resolve(); return; }
          i += 2;
          line.textContent = words.slice(0, i).join("");
          if (i >= words.length) { clearInterval(timer); resolve(); }
        }, 45);
        skipNow = function () { clearInterval(timer); line.textContent = text; resolve(); };
      });
      var pending = [typed, speech];
      if (opts.wait) {
        pending.push(new Promise(function (resolve) {
          typed.then(function () {
            skipBtn.hidden = false;
            skipBtn.focus({ preventScroll: true });
            skipNow = function () { resolve(); };
          });
        }));
      }
      return Promise.all(pending).then(function () { skipBtn.hidden = true; skipNow = null; });
    }
    function interrupt() {
      if (skipNow) skipNow();
      if (speakCancel) { var f = speakCancel; speakCancel = null; if (synth) synth.cancel(); f(); }
    }
    skipBtn.addEventListener("click", interrupt);
    sayEl.addEventListener("click", interrupt);
    function onKey(e) {
      if (!alive) return;
      var t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) return;
      if (!modalEl.hidden) {
        var n = "1234ABCDabcd".indexOf(e.key);
        if (n !== -1) {
          var btn = modalEl.querySelectorAll("[data-opt]")[n % 4];
          if (btn) { e.preventDefault(); btn.click(); }
        }
        return;
      }
      if ((e.key === " " || e.key === "Enter") && !skipBtn.hidden && document.activeElement === skipBtn) return;
      if (e.key === " " && skipNow && t === document.body) { e.preventDefault(); interrupt(); }
    }
    document.addEventListener("keydown", onKey);

    // ---------------------------------------------------------------- choices
    function choose(options, title) {
      return new Promise(function (resolve) {
        actionsEl.innerHTML = (title ? '<p class="tt-ask">' + esc(title) + "</p>" : "") +
          '<div class="tt-choices">' + options.map(function (o, i) {
            return '<button class="tt-choice" type="button" data-i="' + i + '"' + (o.disabled ? " disabled" : "") + ">" +
              (o.icon ? '<span class="tt-ci" aria-hidden="true">' + o.icon + "</span>" : "") +
              "<span>" + esc(o.label) + (o.hint ? '<small>' + esc(o.hint) + "</small>" : "") + "</span></button>";
          }).join("") + "</div>";
        actionsEl.querySelectorAll("[data-i]").forEach(function (b) {
          b.addEventListener("click", function () {
            var o = options[+b.getAttribute("data-i")];
            actionsEl.innerHTML = "";
            resolve(o);
          });
        });
        var first = actionsEl.querySelector("button:not([disabled])");
        if (first) first.focus({ preventScroll: true });
      });
    }

    // ---------------------------------------------------------------- lore check
    function lore(reason) {
      var q = pool.draw();
      if (!q) return Promise.resolve(false);
      return new Promise(function (resolve) {
        modalEl.hidden = false;
        modalEl.innerHTML =
          '<div class="tt-scroll" role="dialog" aria-modal="true" aria-labelledby="tt-q">' +
          '<p class="tt-scroll-kicker">📖 Lore check' + (reason ? " · " + esc(reason) : "") + "</p>" +
          '<h2 id="tt-q">' + esc(q.prompt) + "</h2>" +
          (q.code ? '<pre class="tt-code">' + esc(q.code) + "</pre>" : "") +
          (q.diagram && SH.diagram ? SH.diagram.block(q.diagram, { small: true }) : "") +
          '<div class="tt-opts">' + q.options.map(function (o, i) {
            return '<button type="button" class="tt-opt" data-opt="' + i + '"><b>' + "ABCDEF"[i] + "</b>" + esc(o) + "</button>";
          }).join("") + "</div>" +
          '<p class="tt-scroll-foot">Press 1–' + q.options.length + " or A–" + "ABCDEF"[q.options.length - 1] + "</p></div>";
        var opts = modalEl.querySelectorAll("[data-opt]");
        opts[0].focus({ preventScroll: true });
        opts.forEach(function (b) {
          b.addEventListener("click", function () {
            var i = +b.getAttribute("data-opt"), right = i === q.correct;
            opts.forEach(function (x) { x.disabled = true; });
            opts[q.correct].classList.add("right");
            if (!right) b.classList.add("wrong");
            if (q.src.id) SH.store.answerQuestion(cert.id, q.src.id, right);
            if (right) rec.right++; else rec.wrong++;
            saveRecord(cert.id, rec);
            var foot = modalEl.querySelector(".tt-scroll-foot");
            foot.innerHTML = (q.explanation ? esc(q.explanation) + " " : "") + '<button type="button" class="btn primary tt-ok">Continue</button>';
            var ok = foot.querySelector(".tt-ok");
            ok.focus({ preventScroll: true });
            ok.addEventListener("click", function () {
              modalEl.hidden = true; modalEl.innerHTML = "";
              gm(right ? pick(GM.loreRight) : fill(pick(GM.loreWrong), { ans: q.options[q.correct] }), { cls: right ? "good" : "bad" }).then(function () { resolve(right); });
            });
          });
        });
      });
    }

    // ---------------------------------------------------------------- dice tray
    // Animates d20 rolls on the board. Returns the kept die.
    function rollD20(label, mod, dc, mode) {
      var a = d(20), b = d(20);
      var kept = mode === "adv" ? Math.max(a, b) : mode === "dis" ? Math.min(a, b) : a;
      var two = mode === "adv" || mode === "dis";
      var tray = document.createElement("div");
      tray.className = "tt-tray";
      tray.innerHTML = '<div class="tt-tray-label">' + esc(label) + (two ? " · " + (mode === "adv" ? "advantage" : "disadvantage") : "") + "</div>" +
        '<div class="tt-dice"><span class="tt-d20">?</span>' + (two ? '<span class="tt-d20">?</span>' : "") + "</div>" +
        '<div class="tt-tray-sum"></div>';
      boardEl.appendChild(tray);
      var faces = tray.querySelectorAll(".tt-d20");
      var steps = reduced || rec.settings.fast ? 1 : 12;
      return new Promise(function (resolve) {
        var k = 0;
        (function spin() {
          if (!alive) return resolve(kept);
          k++;
          faces[0].textContent = k >= steps ? a : d(20);
          if (two) faces[1].textContent = k >= steps ? b : d(20);
          if (k < steps) { setTimeout(spin, 55 + k * 6); return; }
          faces.forEach(function (f, i) {
            var v = i === 0 ? a : b;
            if (two && v !== kept) f.classList.add("dropped");
            if (v === 20) f.classList.add("nat20");
            if (v === 1) f.classList.add("nat1");
          });
          var total = kept + mod;
          tray.querySelector(".tt-tray-sum").innerHTML = kept + " " + (mod < 0 ? "−" : "+") + " " + Math.abs(mod) + " = <b>" + total + "</b>" +
            (dc !== undefined ? " vs " + dc + (total >= dc ? ' <span class="ok">success</span>' : ' <span class="no">fail</span>') : "");
          setTimeout(function () { resolve(kept); }, reduced || rec.settings.fast ? 250 : 650);
        })();
      });
    }
    function clearTrays() { boardEl.querySelectorAll(".tt-tray").forEach(function (t) { t.remove(); }); }

    // ---------------------------------------------------------------- hero HUD
    function drawHero() {
      if (!run) { heroEl.innerHTML = ""; return; }
      var h = run.hero, cls = CLASSES[h.cls];
      var pct = Math.max(0, Math.round((h.hp / h.maxhp) * 100));
      heroEl.innerHTML =
        '<span class="tt-hname">' + cls.icon + " " + esc(h.name) + ' <small>' + cls.name + "</small></span>" +
        '<span class="tt-hp" title="Health"><span class="tt-hpbar"><i style="width:' + pct + '%"></i></span>' + h.hp + "/" + h.maxhp + " HP</span>" +
        '<span title="Armor Class">🛡 AC ' + cls.ac + "</span>" +
        '<span title="Gold">🪙 ' + run.gold + "</span>" +
        '<span title="Healing potions">🧪 ' + run.potions + "</span>" +
        '<span title="Cards in your deck">🂠 ' + run.deck.length + " cards</span>" +
        '<span class="tt-stats">' + Object.keys(STAT_NAME).map(function (s) { return s.toUpperCase() + " " + signed(cls.stats[s]); }).join(" · ") + "</span>";
    }
    function drawMap() {
      if (!run) { mapEl.innerHTML = ""; return; }
      mapEl.innerHTML = PLAN.map(function (row, i) {
        var taken = run.path[i];
        var cls = i < run.floor ? "done" : i === run.floor ? "here" : "";
        var icon = taken ? DOOR[taken].icon : row.length > 1 ? row.map(function (k) { return DOOR[k].icon; }).join("") : DOOR[row[0]].icon;
        return '<span class="tt-node ' + cls + '" title="Floor ' + (i + 1) + '">' + icon + "</span>";
      }).join('<span class="tt-link"></span>');
    }
    function persist() {
      rec.save = run ? JSON.parse(JSON.stringify(run)) : null;
      saveRecord(cert.id, rec);
    }

    // ---------------------------------------------------------------- effects
    function damageHero(n) {
      run.hero.hp = Math.max(0, run.hero.hp - n);
      drawHero();
      flash("hurt");
    }
    function healHero(n) {
      var before = run.hero.hp;
      run.hero.hp = Math.min(run.hero.maxhp, run.hero.hp + n);
      drawHero();
      return run.hero.hp - before;
    }
    function flash(kind) {
      var t = container.querySelector(".tt-table");
      t.classList.remove("fx-hurt", "fx-hit");
      void t.offsetWidth;
      t.classList.add("fx-" + kind);
    }
    async function applyFx(fx) {
      fx = fx || {};
      var notes = [];
      if (fx.gold) { run.gold += fx.gold; notes.push("You gain " + fx.gold + " gold."); }
      if (fx.potion) { run.potions += fx.potion; notes.push("You gain " + fx.potion + " healing potion" + (fx.potion > 1 ? "s" : "") + "."); }
      if (fx.maxhp) { run.hero.maxhp += fx.maxhp; notes.push("Your maximum health rises by " + fx.maxhp + "."); }
      if (fx.heal) { var hh = healHero(fx.heal); if (hh) notes.push("You recover " + hh + " health."); }
      if (fx.dmg) { var dd = rollDice(fx.dmg); damageHero(dd); notes.push("You take " + dd + " damage."); }
      drawHero();
      if (notes.length) await gm(notes.join(" "), { append: true, cls: fx.dmg ? "bad" : "good" });
      if (fx.card) await cardReward("Among the spoils, you find new techniques. Choose one card to add to your deck.");
    }

    async function cardReward(text) {
      var offer = U.shuffle(REWARD_POOL.slice()).slice(0, 3);
      await gm(text);
      var choice = await chooseCard(offer, true);
      if (choice) {
        run.deck.push(choice);
        drawHero();
        await gm("You add " + CARDS[choice].name + " to your deck.", { cls: "good" });
      } else {
        await gm("You leave the cards where they lie.");
      }
    }
    function cardHtml(id, extra) {
      var c = CARDS[id];
      return '<span class="tt-card-cost">' + c.cost + "</span>" +
        '<span class="tt-card-icon" aria-hidden="true">' + c.icon + "</span>" +
        '<span class="tt-card-name">' + esc(c.name) + "</span>" +
        (c.lore ? '<span class="tt-card-lore">LORE</span>' : "") +
        '<span class="tt-card-text">' + esc(c.text) + "</span>" + (extra || "");
    }
    function chooseCard(ids, allowSkip, title) {
      return new Promise(function (resolve) {
        actionsEl.innerHTML = '<p class="tt-ask">' + esc(title || "Choose a card") + "</p>" +
          '<div class="tt-hand pick">' + ids.map(function (id, i) {
            return '<button type="button" class="tt-card" data-i="' + i + '">' + cardHtml(id) + "</button>";
          }).join("") + "</div>" +
          (allowSkip ? '<button type="button" class="btn ghost tt-skipcard">Skip</button>' : "");
        actionsEl.querySelectorAll("[data-i]").forEach(function (b) {
          b.addEventListener("click", function () { actionsEl.innerHTML = ""; resolve(ids[+b.getAttribute("data-i")]); });
        });
        var sk = actionsEl.querySelector(".tt-skipcard");
        if (sk) sk.addEventListener("click", function () { actionsEl.innerHTML = ""; resolve(null); });
        var f = actionsEl.querySelector("button"); if (f) f.focus({ preventScroll: true });
      });
    }

    // ---------------------------------------------------------------- skill check
    async function skillCheck(stat, dc, label) {
      var cls = CLASSES[run.hero.cls], mod = cls.stats[stat];
      await gm("That's a " + STAT_NAME[stat] + " check, difficulty " + dc + ". Answer my lore question first: get it right and you roll with advantage.");
      var right = await lore(label);
      clearTrays();
      var kept = await rollD20(STAT_NAME[stat] + " check", mod, dc, right ? "adv" : "");
      var total = kept + mod;
      var ok = kept === 20 || (kept !== 1 && total >= dc);
      if (kept === 20) await gm("A natural twenty! Spectacular!", { cls: "good" });
      else if (kept === 1) await gm("A natural one. That will not go well...", { cls: "bad" });
      return ok;
    }

    // ================================================================ flow
    async function start() {
      drawHero(); drawMap();
      boardEl.innerHTML = '<div class="tt-scene"><div class="tt-scene-art" aria-hidden="true">🐉</div><h2>Dungeon Tabletop</h2>' +
        '<p>A card-driven dungeon crawl. The Game Master narrates; you choose, roll the d20 and play cards. Your knowledge of <b>' + esc(cert.name) + "</b> is your magic.</p>" +
        '<p class="tt-rec">' + rec.runs + " adventures · " + rec.wins + " victories · deepest floor " + rec.best + "/" + PLAN.length + " · lore " + rec.right + " right, " + rec.wrong + " wrong</p></div>";
      var opts = [];
      if (rec.save && rec.save.hero && rec.save.hero.hp > 0) opts.push({ id: "resume", icon: "📖", label: "Continue your adventure", hint: rec.save.hero.name + " the " + CLASSES[rec.save.hero.cls].name + " · floor " + (rec.save.floor + 1) });
      opts.push({ id: "new", icon: "🎲", label: "Begin a new adventure" });
      opts.push({ id: "rules", icon: "📕", label: "How to play" });
      await gm("Welcome to my table, traveller. Shall we begin?");
      var o = await choose(opts);
      if (o.id === "rules") { await rules(); return start(); }
      if (o.id === "resume") { run = rec.save; drawHero(); drawMap(); await gm("We left off on floor " + (run.floor + 1) + ". " + run.hero.name + " steadies themself and presses on.", { wait: true }); return descend(); }
      await createHero();
    }

    async function rules() {
      boardEl.innerHTML = '<div class="tt-scene tt-rules"><h2>How to play</h2><ul>' +
        "<li><b>The Game Master</b> narrates each scene. Press <b>Continue</b> (or click the text) to move on. Turn on <b>🔊 GM reads aloud</b> to hear the story.</li>" +
        "<li><b>The map</b> has " + PLAN.length + " floors. On most floors you pick one of two doors: monsters, elite foes, mysteries, rests or a merchant. The Hollow Lich waits at the bottom.</li>" +
        "<li><b>Skill checks</b> roll a d20 + your stat against a difficulty. Before each roll you answer a <b>lore check</b>, a question from this course: get it right to roll twice and keep the higher die.</li>" +
        "<li><b>Battles</b> are played with cards. Each turn you get 3 energy and draw 5 cards. Attack cards roll a d20 + your stat against the foe's armor (AC). Block absorbs damage until your next turn.</li>" +
        "<li><b>LORE cards</b> ask a course question: a right answer unleashes their full power.</li>" +
        "<li>The foe's next move is shown above it, so you can plan. Potions heal between and during fights.</li>" +
        "<li>Win battles to collect gold and new cards. Answers count toward your quiz stats for this course.</li>" +
        "</ul></div>";
      await gm("Those are the rules of my table. Questions are your spells, and the dice are fickle friends.", { wait: true });
    }

    async function createHero() {
      boardEl.innerHTML = '<div class="tt-classes">' + Object.keys(CLASSES).map(function (k) {
        var c = CLASSES[k];
        return '<div class="tt-class"><div class="tt-class-icon" aria-hidden="true">' + c.icon + "</div><h3>" + c.name + "</h3>" +
          '<p class="tt-class-st">' + c.hp + " HP · AC " + c.ac + "<br>" + Object.keys(STAT_NAME).map(function (s) { return s.toUpperCase() + " " + signed(c.stats[s]); }).join(" · ") + "</p>" +
          "<p>" + esc(c.blurb) + "</p></div>";
      }).join("") + "</div>";
      await gm(pick(GM.open), { wait: true });
      await gm("But first, who are you? Choose your hero.");
      var o = await choose(Object.keys(CLASSES).map(function (k) { return { id: k, icon: CLASSES[k].icon, label: CLASSES[k].name, hint: CLASSES[k].hp + " HP · AC " + CLASSES[k].ac }; }));
      var name = await askName(o.id);
      var c = CLASSES[o.id];
      run = { hero: { cls: o.id, name: name, hp: c.hp, maxhp: c.hp }, deck: c.deck.slice(), gold: 20, potions: 1, floor: 0, path: [] };
      rec.runs++;
      persist();
      drawHero(); drawMap();
      await gm(name + " the " + c.name + ". A fine name. Your deck holds " + c.deck.length + " cards, you carry 20 gold and one healing potion. The stairs spiral down into darkness...", { wait: true });
      return descend();
    }
    function askName(cls) {
      var defaults = { warrior: ["Brannoc", "Thessaly", "Orrin", "Kaela"], mage: ["Ysolde", "Merrick", "Liora", "Quillan"], rogue: ["Vex", "Sable", "Fennick", "Juno"], cleric: ["Aldric", "Seraphine", "Tobin", "Maelis"] };
      var suggestion = pick(defaults[cls]);
      return new Promise(function (resolve) {
        actionsEl.innerHTML = '<form class="tt-name"><label for="tt-nm">Name your hero</label>' +
          '<input id="tt-nm" maxlength="24" autocomplete="off" value="' + esc(suggestion) + '">' +
          '<button class="btn primary" type="submit">Begin</button></form>';
        var input = actionsEl.querySelector("input");
        input.focus(); input.select();
        actionsEl.querySelector("form").addEventListener("submit", function (e) {
          e.preventDefault();
          var v = input.value.trim().replace(/\s+/g, " ") || suggestion;
          actionsEl.innerHTML = "";
          resolve(v);
        });
      });
    }

    async function descend() {
      while (alive && run && run.floor < PLAN.length) {
        persist(); drawMap(); drawHero(); clearTrays();
        var row = PLAN[run.floor];
        var kind = row[0];
        if (row.length > 1) {
          boardEl.innerHTML = '<div class="tt-scene"><div class="tt-scene-art" aria-hidden="true">🚪🚪</div><h2>Floor ' + (run.floor + 1) + "</h2><p>Two doors stand before you.</p></div>";
          await gm(pick(["Two doors stand before you. Which do you open?", "The passage forks. Choose your way.", "Torchlight reveals two archways. Where to?"]));
          var dchoice = await choose(row.map(function (k, i) { return { id: k, icon: DOOR[k].icon, label: (i ? "Right" : "Left") + " door", hint: DOOR[k].label }; }).concat(run.potions && run.hero.hp < run.hero.maxhp ? [{ id: "potion", icon: "🧪", label: "Drink a potion first" }] : []));
          if (dchoice.id === "potion") { await drinkPotion(); continue; }
          kind = dchoice.id;
        }
        run.path[run.floor] = kind;
        drawMap();
        var alive2 = await playFloor(kind);
        if (!alive2) return defeat();
        run.floor++;
        if (run.floor > rec.best) rec.best = run.floor;
      }
      if (run && run.floor >= PLAN.length) return victory();
    }
    async function drinkPotion() {
      if (!run.potions) return;
      run.potions--;
      var n = healHero(rollDice("2d4") + 4);
      await gm("You uncork a potion and drink. Warmth spreads through you. You recover " + n + " health.", { cls: "good" });
    }

    async function playFloor(kind) {
      if (kind === "fight1" || kind === "fight2" || kind === "elite" || kind === "boss") {
        var tier = kind === "boss" ? 3 : kind === "elite" || kind === "fight2" ? 2 : 1;
        var ids = Object.keys(FOES).filter(function (k) { return FOES[k].tier === tier; });
        var won = await battle(pick(ids), kind === "elite");
        if (!won) return false;
        if (kind !== "boss") {
          var gold = kind === "elite" ? 30 + d(20) : 10 + d(12);
          run.gold += gold; drawHero();
          var potion = kind === "elite" && Math.random() < 0.6;
          if (potion) run.potions++;
          await gm("You search the remains and find " + gold + " gold." + (potion ? " And a healing potion!" : ""), { cls: "good" });
          drawHero();
          await cardReward("Choose a card to add to your deck.");
        }
        return true;
      }
      if (kind === "camp") return scene(SCENES.shrine);
      if (kind === "merchant") return scene(SCENES.merchant);
      var used = run.seen || (run.seen = []);
      var events = ["corridor", "vault", "stranger", "bridge", "potions", "sphinx", "merchant"].filter(function (k) { return used.indexOf(k) === -1; });
      if (!events.length) events = ["corridor", "vault", "bridge", "sphinx"];
      var ev = pick(events);
      used.push(ev);
      return scene(SCENES[ev]);
    }

    // ---------------------------------------------------------------- scenes
    async function scene(s) {
      boardEl.innerHTML = '<div class="tt-scene"><div class="tt-scene-art" aria-hidden="true">' + s.icon + "</div><h2>" + esc(s.title) + "</h2></div>";
      await gm(s.text, { wait: !s.choices });
      if (s.rest) return rest();
      if (s.shop) return shop();
      if (s.oracle) return oracle();
      var opts = s.choices.map(function (c) {
        return { c: c, label: c.label, hint: c.stat ? STAT_NAME[c.stat] + " check · DC " + c.dc + " · you have " + signed(CLASSES[run.hero.cls].stats[c.stat]) : c.gamble ? "Risky" : "" };
      });
      var o = await choose(opts, "What do you do?");
      var c = o.c;
      if (c.leave) { await gm(c.leave, { wait: true }); return true; }
      if (c.gamble) {
        var roll = d(6);
        if (roll >= 4) { await gm("It tastes of mint and lightning. You feel incredible!", { cls: "good" }); await applyFx({ maxhp: 4, heal: 12 }); }
        else if (roll >= 2) { await gm("It tastes awful and burns going down.", { cls: "bad" }); await applyFx({ dmg: "1d8" }); }
        else { await gm("For a moment you can see words floating in the air. Then a new technique blooms in your mind.", { cls: "good" }); await applyFx({ card: true }); }
        await gm("You press onward.", { wait: true });
        return run.hero.hp > 0;
      }
      var ok = await skillCheck(c.stat, c.dc, s.title);
      await gm(ok ? c.win : c.lose, { cls: ok ? "good" : "bad" });
      await applyFx(ok ? c.winFx : c.loseFx);
      if (run.hero.hp <= 0) return false;
      await gm("You gather yourself and press onward.", { wait: true });
      return true;
    }

    async function rest() {
      var heal = Math.round(run.hero.maxhp * 0.35);
      var o = await choose([
        { id: "rest", icon: "😴", label: "Rest by the candles", hint: "Heal " + heal + " HP" },
        { id: "pray", icon: "🙏", label: "Pray at the shrine", hint: "Wisdom check DC 12 · heal fully on success, a little on failure" },
        { id: "trim", icon: "✂", label: "Meditate on your deck", hint: "Remove a card" },
      ], "How do you spend your time?");
      if (o.id === "rest") { var n = healHero(heal); await gm("You sleep soundly among the quiet pages and recover " + n + " health.", { cls: "good" }); }
      if (o.id === "pray") {
        var ok = await skillCheck("wis", 12, "Shrine");
        var m = healHero(ok ? run.hero.maxhp : Math.round(run.hero.maxhp * 0.2));
        await gm(ok ? "Light fills the shrine. You are fully restored, " + m + " health regained." : "The candles flicker but stay silent. You recover " + m + " health.", { cls: ok ? "good" : "" });
      }
      if (o.id === "trim") await removeCard();
      await gm("Rested, you rise and continue.", { wait: true });
      return true;
    }
    async function removeCard() {
      if (run.deck.length <= 5) { await gm("Your deck is already lean. You keep every card."); return; }
      var uniq = run.deck.filter(function (id, i) { return run.deck.indexOf(id) === i; });
      var gone = await chooseCard(uniq, true, "Choose a card to remove from your deck");
      if (gone) { run.deck.splice(run.deck.indexOf(gone), 1); drawHero(); await gm("You let go of " + CARDS[gone].name + ". Your deck feels sharper."); }
    }

    async function shop() {
      var offer = U.shuffle(REWARD_POOL.slice()).slice(0, 3);
      for (;;) {
        var opts = [{ id: "potion", icon: "🧪", label: "Healing potion", hint: "25 gold", disabled: run.gold < 25 }]
          .concat(offer.map(function (id) { return { id: "card", card: id, icon: CARDS[id].icon, label: CARDS[id].name + " card", hint: "40 gold · " + CARDS[id].text, disabled: run.gold < 40 }; }))
          .concat([{ id: "trim", icon: "✂", label: "Remove a card", hint: "30 gold", disabled: run.gold < 30 }, { id: "leave", icon: "👋", label: "Leave the shop" }]);
        var o = await choose(opts, "You have " + run.gold + " gold. What will you buy?");
        if (o.id === "leave") break;
        if (o.id === "potion") { run.gold -= 25; run.potions++; drawHero(); await gm("'A fine choice! Drink it when things look grim.'"); }
        if (o.id === "card") { run.gold -= 40; run.deck.push(o.card); offer.splice(offer.indexOf(o.card), 1); drawHero(); await gm("'Ah, " + CARDS[o.card].name + ". Use it wisely!' You add it to your deck."); }
        if (o.id === "trim") { run.gold -= 30; drawHero(); await removeCard(); }
      }
      await gm("'Come back alive, and come back rich!' the gnome calls as you leave.", { wait: true });
      return true;
    }

    async function oracle() {
      var right = 0;
      for (var i = 0; i < 3; i++) {
        await gm(["'My first question...'", "'My second question...'", "'And my final question...'"][i]);
        if (await lore("The Brass Oracle")) right++;
      }
      if (right === 3) { await gm("'Flawless! Take my greatest gift.' The owl drops a pouch of gold, a potion and a glowing scroll.", { cls: "good" }); await applyFx({ gold: 40, potion: 1, card: true }); }
      else if (right === 2) { await gm("'Well reasoned.' The owl rewards you with gold and a potion.", { cls: "good" }); await applyFx({ gold: 30, potion: 1 }); }
      else if (right === 1) { await gm("'Some wisdom, but not much.' A few coins tumble from its beak.", {}); await applyFx({ gold: 10 }); }
      else { await gm("'Ignorance stings!' A bolt of brass lightning crackles from its eyes.", { cls: "bad" }); await applyFx({ dmg: "1d6" }); }
      await gm("The owl's eyes dim. You move on.", { wait: true });
      return run.hero.hp > 0;
    }

    // ---------------------------------------------------------------- battle
    async function battle(foeId, elite) {
      var base = FOES[foeId];
      var hpBonus = elite ? 8 : 0;
      var foe = { id: foeId, name: base.short || base.name, full: base.name, icon: base.icon, ac: base.ac + (elite ? 1 : 0), hp: base.hp + hpBonus, maxhp: base.hp + hpBonus,
        block: 0, poison: 0, burn: 0, vuln: 0, weak: 0, might: elite ? 1 : 0, intent: null };
      var me = { block: 0, energy: 3, might: 0, weak: 0, thorns: 0 };
      var draw = U.shuffle(run.deck.slice()), hand = [], discard = [];
      var cls = CLASSES[run.hero.cls];
      var turn = 0;
      var who = base.boss ? base.name : elite ? "an elite " + base.name : (/^[AEIOU]/i.test(base.name) ? "an " : "a ") + base.name;

      function nextIntent() {
        var m = pick(base.moves);
        if (foe.intent && m.name === foe.intent.name && base.moves.length > 2) m = pick(base.moves);
        foe.intent = m;
      }
      function intentText(m) {
        if (m.kind === "attack" || m.kind === "drain") return (m.kind === "drain" ? "🩸 " : "⚔ ") + m.name + " · " + m.dmg + (m.hits > 1 ? " ×" + m.hits : "") + (foe.might ? " +" + foe.might : "");
        if (m.kind === "block") return "🛡 " + m.name + " · block " + m.block;
        if (m.kind === "weaken") return "🌀 " + m.name + " · weakens you";
        return "💢 " + m.name + " · grows stronger";
      }
      function drawBoard() {
        var pct = Math.max(0, Math.round((foe.hp / foe.maxhp) * 100));
        var st = [];
        if (foe.block) st.push("🛡 " + foe.block);
        if (foe.poison) st.push("🧪 " + foe.poison);
        if (foe.burn) st.push("🔥 " + foe.burn);
        if (foe.vuln) st.push("💔 Vulnerable " + foe.vuln);
        if (foe.weak) st.push("🌀 Weak " + foe.weak);
        if (foe.might) st.push("💢 Might " + foe.might);
        var ms = [];
        if (me.block) ms.push("🛡 Block " + me.block);
        if (me.might) ms.push("💪 Might " + me.might);
        if (me.weak) ms.push("🌀 Weak " + me.weak);
        if (me.thorns) ms.push("🤺 Riposte " + me.thorns);
        boardEl.innerHTML =
          '<div class="tt-arena">' +
          '<div class="tt-foe' + (base.boss ? " boss" : "") + (elite ? " elite" : "") + '">' +
          '<div class="tt-intent">' + (foe.intent ? esc(intentText(foe.intent)) : "") + "</div>" +
          '<div class="tt-mini" aria-hidden="true">' + foe.icon + "</div>" +
          '<div class="tt-foe-name">' + (elite ? "Elite " : "") + esc(foe.full) + ' <small>AC ' + foe.ac + "</small></div>" +
          '<div class="tt-hpbar foe"><i style="width:' + pct + '%"></i></div><div class="tt-foe-hp">' + foe.hp + "/" + foe.maxhp + "</div>" +
          '<div class="tt-status">' + st.join(" · ") + "</div></div>" +
          '<div class="tt-me"><span class="tt-mini small" aria-hidden="true">' + cls.icon + "</span>" +
          '<span class="tt-status">' + (ms.join(" · ") || "No effects") + "</span></div>" +
          "</div>";
      }
      function drawCards(n) {
        for (var i = 0; i < n; i++) {
          if (!draw.length) { if (!discard.length) return; draw = U.shuffle(discard); discard = []; }
          if (hand.length >= 10) return;
          hand.push(draw.pop());
        }
      }
      function damageFoe(n) {
        if (foe.vuln) n = Math.round(n * 1.5);
        var absorbed = Math.min(foe.block, n);
        foe.block -= absorbed;
        foe.hp = Math.max(0, foe.hp - (n - absorbed));
        flash("hit");
        return { dealt: n - absorbed, absorbed: absorbed };
      }
      function heroDamageBonus() { return me.might; }
      function scaleOut(n) { return me.weak ? Math.floor(n * 0.75) : n; }

      async function resolveCard(id) {
        var c = CARDS[id];
        var right = null;
        if (c.lore) right = await lore(c.name);
        var vars = { foe: foe.name };
        if (c.kind === "attack") {
          var mod = cls.stats[c.stat] + 2; // +2 proficiency on the attack roll
          clearTrays();
          var kept = await rollD20(c.name + " · attack roll", mod, foe.ac);
          var crit = kept === 20;
          if (kept === 1) { await gm(fill(pick(GM.fumble), vars), { cls: "bad" }); return; }
          if (!crit && kept + mod < foe.ac) { await gm(fill(pick(GM.miss), vars), { cls: "bad" }); return; }
          var dmg = scaleOut(rollDice(c.dmg, crit) + Math.max(0, cls.stats[c.stat]) + heroDamageBonus());
          var r = damageFoe(dmg);
          if (c.poison) foe.poison += c.poison;
          await gm((crit ? pick(GM.crit) : fill(pick(GM.hit), vars)) + " " + r.dealt + " damage" + (r.absorbed ? " (" + r.absorbed + " blocked)" : "") + "." + (c.poison ? " The venom takes hold." : ""), { cls: "good" });
          return;
        }
        if (c.kind === "spell") {
          var crit2 = id === "sneak" && right;
          var dice = id === "sneak" && !right ? "1d6" : c.dmg;
          var amount = rollDice(dice, crit2) + heroDamageBonus();
          if (!right && id !== "sneak") amount = Math.floor(amount / 2);
          amount = scaleOut(amount);
          var r2 = damageFoe(amount);
          if (id === "fireball" && right) foe.burn += c.burn;
          if (id === "smite" && right) foe.vuln = Math.max(foe.vuln, 2);
          var flav = { fireball: right ? "A roaring sphere of flame engulfs " + foe.name + "!" : "The fireball sputters, but still scorches.",
            sneak: right ? "You slip into its blind spot and strike a vital point!" : "It spots you at the last moment. A glancing cut.",
            smite: right ? "Holy light crashes down upon " + foe.name + ", searing it open!" : "Your smite lands, dimmer than you hoped." }[id];
          await gm(flav + " " + r2.dealt + " damage" + (r2.absorbed ? " (" + r2.absorbed + " blocked)" : "") + ".", { cls: right ? "good" : "" });
          return;
        }
        if (c.kind === "block") {
          var bl = c.block + (id === "mirror" ? Math.max(0, cls.stats.int) : 0);
          me.block += bl;
          if (c.thorns) me.thorns += c.thorns;
          if (c.draw) drawCards(c.draw);
          await gm("You raise your guard. +" + bl + " block." + (c.draw ? " You draw " + c.draw + "." : ""));
          return;
        }
        if (c.kind === "heal") {
          var base2 = id === "cure" && right ? maxDice(c.heal) : rollDice(c.heal);
          var amt = base2 + (id === "cure" ? Math.max(0, cls.stats.wis) : 2);
          var got = healHero(amt);
          await gm(got ? "Soothing energy washes over you. You heal " + got + "." : "Soothing energy washes over you, but you are already at full health.", { cls: "good" });
          return;
        }
        if (c.kind === "draw") {
          var n = c.lore ? (right ? c.draw : 1) : c.draw;
          drawCards(n);
          if (c.energy && right) me.energy += c.energy;
          await gm("You draw " + n + " card" + (n > 1 ? "s" : "") + "." + (c.energy && right ? " +1 energy." : ""));
          return;
        }
        if (c.kind === "buff") {
          if (c.might) { var gain = right ? c.might : 1; me.might += gain; if (right) drawCards(1); await gm("Your war cry echoes through the halls! +" + gain + " Might." + (right ? " You draw 1." : ""), { cls: "good" }); }
          if (c.energy) { var e = right ? c.energy : 1; me.energy += e; await gm("You center your mind. +" + e + " energy.", { cls: "good" }); }
          return;
        }
        if (c.kind === "debuff") {
          foe.vuln = Math.max(foe.vuln, right ? 2 : 1);
          if (right) foe.weak = Math.max(foe.weak, 2);
          await gm(right ? "You recall exactly how such creatures fight, and spot every weakness." : "You spot one weakness, at least.", { cls: right ? "good" : "" });
        }
      }

      function playerTurn() {
        return new Promise(function (resolve) {
          var busy = false;
          function paint() {
            drawBoard();
            actionsEl.innerHTML =
              '<div class="tt-turnbar"><span class="tt-energy" title="Energy">' + "⚡".repeat(Math.max(0, me.energy)) + '<b>' + me.energy + " energy</b></span>" +
              '<span class="muted small">Draw ' + draw.length + " · Discard " + discard.length + "</span>" +
              (run.potions ? '<button type="button" class="btn tt-pot">🧪 Potion (' + run.potions + ")</button>" : "") +
              '<button type="button" class="btn primary tt-end">End turn ▸</button></div>' +
              '<div class="tt-hand">' + hand.map(function (id, i) {
                var c = CARDS[id];
                return '<button type="button" class="tt-card' + (c.lore ? " lore" : "") + '" data-i="' + i + '"' + (c.cost > me.energy ? " disabled" : "") + ">" + cardHtml(id) + "</button>";
              }).join("") + "</div>";
            actionsEl.querySelectorAll("[data-i]").forEach(function (b) {
              b.addEventListener("click", async function () {
                if (busy) return;
                var i = +b.getAttribute("data-i"), id = hand[i];
                if (CARDS[id].cost > me.energy) return;
                busy = true;
                me.energy -= CARDS[id].cost;
                hand.splice(i, 1);
                discard.push(id);
                actionsEl.querySelectorAll("button").forEach(function (x) { x.disabled = true; });
                await resolveCard(id);
                busy = false;
                if (!alive) return;
                if (foe.hp <= 0 || run.hero.hp <= 0) { resolve(); return; }
                paint();
              });
            });
            var pot = actionsEl.querySelector(".tt-pot");
            if (pot) pot.addEventListener("click", async function () {
              if (busy) return; busy = true;
              await drinkPotion(); busy = false; paint();
            });
            actionsEl.querySelector(".tt-end").addEventListener("click", function () { if (!busy) resolve(); });
            var f = actionsEl.querySelector(".tt-card:not([disabled])") || actionsEl.querySelector(".tt-end");
            if (f) f.focus({ preventScroll: true });
          }
          paint();
        });
      }

      async function foeTurn() {
        // Damage over time first
        if (foe.poison || foe.burn) {
          var dot = foe.poison + foe.burn;
          foe.hp = Math.max(0, foe.hp - dot);
          var bits = [];
          if (foe.poison) { bits.push("poison"); foe.poison--; }
          if (foe.burn) { bits.push("flames"); foe.burn = Math.max(0, foe.burn - 1); }
          drawBoard();
          await gm(cap(foe.name) + " suffers " + dot + " damage from " + bits.join(" and ") + ".");
          if (foe.hp <= 0) return;
        }
        foe.block = 0;
        var m = foe.intent, vars = { foe: foe.name, move: m.name };
        if (m.kind === "attack" || m.kind === "drain") {
          var hits = m.hits || 1;
          for (var h = 0; h < hits && run.hero.hp > 0; h++) {
            clearTrays();
            var kept = await rollD20(foe.name + " · " + m.name, m.hit, cls.ac);
            if (kept !== 20 && (kept === 1 || kept + m.hit < cls.ac)) { await gm(fill(pick(GM.foeMiss), vars)); continue; }
            var dmg = rollDice(m.dmg, kept === 20) + foe.might;
            if (foe.weak) dmg = Math.floor(dmg * 0.75);
            var absorbed = Math.min(me.block, dmg);
            me.block -= absorbed;
            damageHero(dmg - absorbed);
            var extra = "";
            if (m.kind === "drain" && dmg - absorbed > 0) { foe.hp = Math.min(foe.maxhp, foe.hp + (dmg - absorbed)); extra = " It drinks in your strength and heals."; }
            if (me.thorns && foe.hp > 0) { foe.hp = Math.max(0, foe.hp - me.thorns); extra += " Your riposte bites back for " + me.thorns + "."; }
            drawBoard();
            var taken = dmg - absorbed;
            await gm((kept === 20 ? "A critical hit! " : "") + fill(pick(GM.foeHit), vars) + " " + (taken ? taken + " damage" + (absorbed ? " (" + absorbed + " blocked)" : "") + "." : "Your block absorbs all " + absorbed + "!") + extra, { cls: taken ? "bad" : "" });
            if (foe.hp <= 0) return;
          }
        } else if (m.kind === "block") {
          foe.block += m.block;
          await gm(cap(foe.name) + " uses " + m.name + " and gains " + m.block + " block.");
        } else if (m.kind === "weaken") {
          me.weak = 2;
          await gm(cap(foe.name) + " uses " + m.name + ". You feel your strength ebb: your damage is reduced for 2 turns.", { cls: "bad" });
        } else if (foe.might >= (base.boss ? 6 : 4)) {
          foe.block += 6;
          await gm(cap(foe.name) + " uses " + m.name + ", but can grow no fiercer. It hunkers down instead, gaining 6 block.");
        } else {
          foe.might += 2;
          await gm(cap(foe.name) + " uses " + m.name + " and grows more dangerous. +2 damage on its attacks.", { cls: "bad" });
        }
      }

      nextIntent();
      drawBoard();
      await gm(fill(pick(GM.combatStart), { who: who, Who: who.charAt(0).toUpperCase() + who.slice(1), desc: base.desc }), { wait: true });
      if (base.boss) await gm("'So,' the Lich rasps, 'another seeker of lost knowledge. Let us see what you have learned.'", { wait: true });
      for (;;) {
        turn++;
        me.energy = 3; me.block = 0; me.thorns = 0;
        drawCards(5);
        drawBoard();
        await gm("Turn " + turn + ". " + cap(foe.name) + " prepares: " + intentText(foe.intent) + ". What will you play?");
        await playerTurn();
        if (!alive) return false;
        discard = discard.concat(hand); hand = [];
        if (foe.hp <= 0) break;
        if (run.hero.hp <= 0) return false;
        await foeTurn();
        if (foe.hp <= 0) break;
        if (run.hero.hp <= 0) return false;
        if (foe.vuln) foe.vuln--;
        if (foe.weak) foe.weak--;
        if (me.weak) me.weak--;
        nextIntent();
      }
      drawBoard(); clearTrays(); actionsEl.innerHTML = "";
      await gm(fill(pick(GM.victory), { foe: foe.name }), { cls: "good", wait: true });
      return true;
    }

    // ---------------------------------------------------------------- endings
    async function defeat() {
      actionsEl.innerHTML = ""; clearTrays();
      boardEl.innerHTML = '<div class="tt-scene"><div class="tt-scene-art" aria-hidden="true">🪦</div><h2>Fallen on floor ' + (run.floor + 1) + "</h2></div>";
      var name = run.hero.name, floor = run.floor + 1;
      run = null; persist();
      await gm("Darkness closes in. " + name + "'s journey ends here, on floor " + floor + ". But every hero who falls returns wiser. Study well, and return to my table.", { cls: "bad", wait: true });
      drawHero(); drawMap();
      return start();
    }
    async function victory() {
      actionsEl.innerHTML = ""; clearTrays();
      rec.wins++; rec.best = PLAN.length;
      var name = run.hero.name, cls = CLASSES[run.hero.cls].name;
      run = null; persist();
      boardEl.innerHTML = '<div class="tt-scene"><div class="tt-scene-art" aria-hidden="true">🏆</div><h2>The Archive is free!</h2></div>';
      if (SH.celebrate) SH.celebrate({ size: "big", icon: "🐉", title: "Dungeon conquered!", message: name + " the " + cls + " defeated the Hollow Lich." });
      await gm("The Lich's crown clatters to the floor, and across the Archive, a thousand lost books flutter back to their shelves. " + name + " the " + cls + ", you have done it. Quillhaven will tell this tale for generations. Thank you for playing at my table.", { cls: "good", wait: true });
      drawHero(); drawMap();
      return start();
    }

    start().catch(function (err) { if (alive) { console.error(err); boardEl.innerHTML = UI.errorState(err.message); } });

    return {
      destroy: function () {
        alive = false;
        document.removeEventListener("keydown", onKey);
        if (synth) { synth.cancel(); synth.onvoiceschanged = null; }
      },
    };
  }

  SH.views = SH.views || {};
  SH.views.tabletop = { render: render };
})(window);
