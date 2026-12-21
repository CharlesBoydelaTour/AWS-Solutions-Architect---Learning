// objectives.js — turn an exam-objectives document into a study deck.
//
// parse(text) understands the common layouts:
//   • Vendor style (CompTIA, Cisco…):  "1.0 Mobile Devices 13%"  /  "1.1 Given a scenario, …"  /  bullets
//   • "Domain 1: Networking (20%)" style headings
//   • Markdown: # / ## / ### headings with - bullets
//   • Plain lists: "Heading:" lines followed by items
// plus an acronym list ("AES Advanced Encryption Standard") when the document has one.
//
// generate(parsed, options) builds a deck from the outline. It works entirely offline,
// so it can only use what the document says: cards drill the objectives, the items
// listed under them and acronyms; questions test where items belong, what each
// objective lists, and acronym meanings. Add your own explanations in the deck editor.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;

  var BULLET = /^(\s*)([•●▪■◦○◆◇►▸‣⁃∙·\u2013\u2014*+\-]|o(?=\s)|\uf0b7|\uf0a7|\uf0d8)\s+(.*)$/;
  var NOISE = /(copyright|all rights reserved|trademark|^page\s+\d+|^\d+\s*(of\s+\d+)?$|exam objectives version|\bversion\s+\d+(\.\d+)*\s*$|^comptia\.org|www\.|^\s*(?:domain\s+)?percentage of exam(ination)?\s*$|^total\s+100\s*%)/i;
  var CODE = /\b(\d{3}-\d{3,4}|[A-Z]{1,4}\d{1,2}-\d{3,4}|[A-Z]{2,4}-[A-Z]?\d{2,4})\b/;

  function clean(line) {
    return line.replace(/\u00a0|\t/g, " ").replace(/\s+$/g, "").replace(/[ ]{2,}/g, " ");
  }

  function splitWeight(name) {
    var m = name.match(/^(.*?)(?:\s*[-–—(:]\s*|\s+)(\d{1,3}(?:\.\d+)?)\s*%\)?\s*$/);
    if (m && m[1].trim()) return { name: m[1].trim(), weight: Math.round(parseFloat(m[2])) };
    return { name: name.trim().replace(/[:\s]+$/, ""), weight: null };
  }

  function looksLikeTitle(s) {
    // Objective titles are phrases, not values like "GHz" or "5".
    return s.length >= 6 && /[A-Za-z]{3}/.test(s) && /^[A-Z“"'(]/.test(s);
  }

  function parse(text) {
    var lines = String(text || "").split(/\r?\n/).map(clean);
    var out = { title: "", code: "", domains: [], acronyms: [], warnings: [] };

    // Title & exam code from the top of the document.
    for (var t = 0; t < Math.min(lines.length, 40); t++) {
      var L = lines[t].replace(/^#+\s*/, "").trim();
      if (!L) continue;
      if (!out.code) {
        var cm = L.match(CODE);
        if (cm) out.code = cm[1];
      }
      if (!out.title && L.length > 3 && !/^\d/.test(L) && !NOISE.test(L)) out.title = L.slice(0, 90);
    }

    var numbered = lines.some(function (l) {
      return /^(?:#{1,6}\s*)?\d{1,2}\.0\s+\S/.test(l) || /^(?:#{1,6}\s*)?(?:domain|section|part|module|unit)\s+\d{1,2}\b/i.test(l);
    });
    var headingLevels = [];
    lines.forEach(function (l) {
      var m = l.match(/^(#{1,6})\s+\S/);
      if (m && headingLevels.indexOf(m[1].length) === -1) headingLevels.push(m[1].length);
    });
    headingLevels.sort();

    var domainsByNum = {};
    var dom = null, obj = null, lastItem = null, level0 = null, inAcronyms = false;

    function addDomain(num, rawName) {
      var sw = splitWeight(rawName);
      var key = num != null ? String(num) : "n" + out.domains.length;
      var d = domainsByNum[key];
      if (d) {
        if (sw.weight != null) d.weight = sw.weight;
        if (sw.name && (!d.name || d.name.indexOf("Domain ") === 0)) d.name = sw.name;
      } else {
        d = { num: num, name: sw.name || "Domain " + num, weight: sw.weight, objectives: [] };
        domainsByNum[key] = d;
        out.domains.push(d);
      }
      dom = d;
      obj = null;
      lastItem = null;
      return d;
    }

    function addObjective(num, title) {
      if (!dom) addDomain(null, out.title || "Objectives");
      obj = { num: num || "", title: title.trim().replace(/[:\s]+$/, ""), items: [] };
      dom.objectives.push(obj);
      lastItem = null;
      level0 = null;
      return obj;
    }

    function addItem(textValue, child) {
      var v = textValue.trim().replace(/[;,]$/, "");
      if (!v) return;
      if (!obj) addObjective("", dom ? dom.name : "General");
      if (child && lastItem) {
        lastItem.children.push(v);
      } else {
        lastItem = { text: v, children: [] };
        obj.items.push(lastItem);
      }
    }

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      var line = raw.trim();
      if (!line || NOISE.test(line)) continue;

      // ---- Acronym list -------------------------------------------------------
      if (/^(?:#+\s*)?(?:list of\s+)?acronyms?(?:\s+list)?\s*:?$/i.test(line) || /^acronym\s+(spelled out|definition|meaning)/i.test(line)) {
        inAcronyms = true;
        continue;
      }
      if (inAcronyms) {
        if (/hardware and software|equipment list|^#+\s/i.test(line)) {
          inAcronyms = false;
        } else {
          var am = line.match(/^([A-Za-z0-9][A-Za-z0-9\/&.+\-]{0,11})\s*(?:[:=\u2013\u2014-]\s+|\s+)(\S.{2,})$/);
          if (am && /[A-Z].*[A-Z0-9]/.test(am[1]) && /[A-Za-z]{3}/.test(am[2])) {
            out.acronyms.push({ abbr: am[1], full: am[2].trim() });
          }
          continue;
        }
      }

      // ---- Numbered layouts ---------------------------------------------------
      if (numbered) {
        var md = line.match(/^(?:#{1,6}\s*)?(\d{1,2})\.0\s+(.+)$/) ||
          line.match(/^(?:#{1,6}\s*)?(?:domain|section|part|module|unit)\s+(\d{1,2})(?:\.0)?\s*[:.\-–—)]?\s*(.+)$/i);
        if (md) {
          addDomain(parseInt(md[1], 10), md[2]);
          continue;
        }
        var mo = line.match(/^(?:#{1,6}\s*)?(\d{1,2})\.(\d{1,2})\s+(.+)$/);
        if (mo && mo[2] !== "0" && looksLikeTitle(mo[3])) {
          var dn = parseInt(mo[1], 10);
          if (!dom || dom.num !== dn) {
            if (domainsByNum[String(dn)]) {
              dom = domainsByNum[String(dn)];
            } else {
              addDomain(dn, "Domain " + dn);
            }
          }
          addObjective(mo[1] + "." + mo[2], mo[3]);
          continue;
        }
      } else if (headingLevels.length) {
        var mh = line.match(/^(#{1,6})\s+(.+)$/);
        if (mh) {
          var lvl = headingLevels.indexOf(mh[1].length);
          var depth = headingLevels.length >= 3 ? lvl - 1 : lvl; // 3+ levels: top level is the title
          if (depth < 0) {
            out.title = mh[2].trim();
          } else if (depth === 0) {
            addDomain(null, mh[2]);
          } else {
            addObjective("", mh[2]);
          }
          continue;
        }
      }

      // ---- Items --------------------------------------------------------------
      if (!dom && numbered) continue; // intro text before the first domain
      var mb = raw.match(BULLET);
      if (mb) {
        var indent = mb[1].length;
        var ch = mb[2];
        if (!level0 || !lastItem) level0 = { ch: ch, indent: indent };
        var isChild = !!lastItem && (ch !== level0.ch || indent > level0.indent + 1);
        addItem(mb[3], isChild);
        continue;
      }
      if (!numbered && !headingLevels.length && /:$/.test(line) && line.length < 120) {
        addObjective("", line);
        continue;
      }
      // Wrapped continuation of the previous line (PDF copy/paste).
      if (/^[a-z(]/.test(line)) {
        if (lastItem) {
          if (lastItem.children.length) lastItem.children[lastItem.children.length - 1] += " " + line;
          else lastItem.text += " " + line;
          continue;
        }
        if (obj && !obj.items.length) {
          obj.title += " " + line;
          continue;
        }
      }
      // Objective title that wraps onto the next line ("…, and" / "…,").
      if (obj && !obj.items.length && /(,|\band|\bor|\bthe|\bof)$/.test(obj.title)) {
        obj.title += " " + line;
        continue;
      }
      // A plain line inside an objective: an item whose bullet was lost in copy/paste.
      if (dom || !numbered) addItem(line, false);
    }

    // Drop empty shells and number the sections.
    out.domains = out.domains.filter(function (d) {
      d.objectives = d.objectives.filter(function (o) { return o.title; });
      return d.objectives.length;
    });
    out.domains.forEach(function (d, idx) {
      d.id = "d" + (d.num != null ? d.num : idx + 1);
    });
    var ids = {};
    out.domains.forEach(function (d, idx) {
      if (ids[d.id]) d.id = "d" + (idx + 1) + "x";
      ids[d.id] = true;
    });

    var nObj = 0, nItems = 0;
    out.domains.forEach(function (d) {
      nObj += d.objectives.length;
      d.objectives.forEach(function (o) { nItems += o.items.length; });
    });
    out.stats = { domains: out.domains.length, objectives: nObj, items: nItems, acronyms: out.acronyms.length };
    if (!nObj && !out.acronyms.length) {
      out.warnings.push("No objectives were recognized. Use numbered lines (\"1.0 Domain\", \"1.1 Objective\"), Markdown headings, or \"Heading:\" lines followed by bullet points.");
    } else if (!nItems) {
      out.warnings.push("Objectives were found but no bullet points under them, so only a few questions can be generated.");
    }
    return out;
  }

  // ---- Generation -------------------------------------------------------------
  function rng(seedText) {
    var a = parseInt(U.hash(seedText), 36) || 1;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function bare(o) {
    return o.title.replace(/\.\s*$/, "");
  }

  function objLabel(o) {
    return (o.num ? o.num + " " : "") + o.title.replace(/\.\s*$/, "");
  }

  function itemLine(it) {
    return it.children.length ? it.text + " (" + it.children.join(", ") + ")" : it.text;
  }

  var DEFAULTS = {
    overview: true, terms: true, acronymCards: true,
    qObjective: true, qDomain: true, qListed: true, qTyped: true, qAcronym: true,
    maxQuestions: 300,
  };

  function generate(parsed, options) {
    var o = Object.assign({}, DEFAULTS, options || {});
    var r = rng(JSON.stringify(parsed.stats) + parsed.title);
    var seen = {};
    var cards = [], questions = [];

    function uid(prefix, text) {
      var id = prefix + "-" + U.hash(text);
      if (seen[id]) return null;
      seen[id] = true;
      return id;
    }

    // Choose up to n distractors from pool (unique, not equal to correct).
    function pick(pool, correct, n) {
      var lc = String(correct).toLowerCase();
      var uniq = [];
      U.shuffle(pool, r).forEach(function (p) {
        var k = String(p).toLowerCase();
        if (k !== lc && uniq.every(function (u) { return u.toLowerCase() !== k; })) uniq.push(p);
      });
      return uniq.slice(0, n);
    }

    function choice(domain, topic, prompt, correct, distractors, explanation, idText) {
      if (distractors.length < 1) return;
      var opts = distractors.slice(0, 3);
      var at = Math.floor(r() * (opts.length + 1));
      opts.splice(at, 0, correct);
      var id = uid("gq", idText || prompt + correct);
      if (!id) return;
      questions.push({ id: id, domain: domain, topic: topic, prompt: prompt, options: opts, answer: at, explanation: explanation });
    }

    var domains = parsed.domains.map(function (d) {
      var x = { id: d.id, name: (d.num != null ? d.num + ".0 " : "") + d.name };
      if (d.weight) x.weight = d.weight;
      return x;
    });

    var allObjectives = [];
    parsed.domains.forEach(function (d) {
      d.objectives.forEach(function (ob) {
        allObjectives.push({ d: d, o: ob });
      });
    });

    parsed.domains.forEach(function (d) {
      var heavy = d.weight && parsed.domains.length > 1 &&
        d.weight >= 100 / parsed.domains.length;
      d.objectives.forEach(function (ob) {
        var topic = ob.num ? "Objective " + ob.num : ob.title.slice(0, 40);
        var items = ob.items;

        // Cards ----------------------------------------------------------------
        if (o.overview && items.length) {
          var id = uid("gc", "ov" + d.id + ob.num + ob.title);
          if (id) {
            cards.push({
              id: id, domain: d.id, topic: topic, priority: !!heavy,
              front: "What does objective " + (ob.num || "“" + bare(ob) + "”") + " cover?" + (ob.num ? "\n\n" + ob.title : ""),
              back: items.slice(0, 40).map(function (it) { return "• " + itemLine(it); }).join("\n"),
            });
          }
        }
        if (o.terms) {
          items.forEach(function (it) {
            var cid = uid("gc", "t" + d.id + ob.num + it.text);
            if (!cid) return;
            var siblings = items.filter(function (s) { return s !== it; }).slice(0, 6).map(function (s) { return s.text; });
            cards.push(
              it.children.length
                ? {
                    id: cid, domain: d.id, topic: topic,
                    front: it.text + "\n\nWhat does the objective list under this?",
                    back: it.children.map(function (c) { return "• " + c; }).join("\n") + "\n\n(" + objLabel(ob) + ")",
                  }
                : {
                    id: cid, domain: d.id, topic: topic,
                    front: it.text + "\n\nExplain this and how it relates to the objective.",
                    back: "Listed under " + objLabel(ob) + "." +
                      (siblings.length ? "\n\nRelated items: " + siblings.join(", ") + "." : "") +
                      "\n\nTip: add your own explanation in the deck editor.",
                  }
            );
          });
        }

        // Questions ------------------------------------------------------------
        if (o.qObjective && allObjectives.length >= 2) {
          var others = allObjectives.filter(function (x) { return x.o !== ob; });
          var same = others.filter(function (x) { return x.d === d; }).map(function (x) { return objLabel(x.o); });
          var diff = others.filter(function (x) { return x.d !== d; }).map(function (x) { return objLabel(x.o); });
          items.forEach(function (it) {
            var ds = pick(same, objLabel(ob), 1).concat(pick(diff, objLabel(ob), 3));
            ds = pick(ds.length >= 3 ? ds : ds.concat(pick(same, objLabel(ob), 3)), objLabel(ob), 3);
            choice(d.id, topic, "Which exam objective covers “" + it.text + "”?", objLabel(ob), ds,
              "“" + it.text + "” is listed under " + objLabel(ob) + " (" + d.name + ").", "obj" + ob.num + it.text);
          });
        }

        if (o.qDomain && parsed.domains.length >= 2) {
          choice(d.id, topic, "“" + bare(ob) + "” belongs to which exam domain?",
            domains.filter(function (x) { return x.id === d.id; })[0].name,
            pick(domains.filter(function (x) { return x.id !== d.id; }).map(function (x) { return x.name; }), "", 3),
            "Objective " + (ob.num || "") + " is part of " + d.name + ".", "dom" + ob.num + ob.title);
        }

        if (o.qListed && items.length) {
          var foreign = [];
          allObjectives.forEach(function (x) {
            if (x.o === ob) return;
            x.o.items.forEach(function (it2) { foreign.push(it2.text); });
          });
          var mine = items.map(function (it) { return it.text.toLowerCase(); });
          foreign = foreign.filter(function (f) { return mine.indexOf(f.toLowerCase()) === -1; });
          U.shuffle(items, r).slice(0, Math.min(3, items.length)).forEach(function (it) {
            choice(d.id, topic, "Which of these is listed under objective " + (ob.num ? ob.num + " " : "") + "“" + bare(ob) + "”?",
              it.text, pick(foreign, it.text, 3),
              "“" + it.text + "” appears in " + objLabel(ob) + ".", "lst" + ob.num + it.text);
          });
          // Children of a bulleted group.
          items.forEach(function (it) {
            if (!it.children.length) return;
            var pool = [];
            allObjectives.forEach(function (x) {
              x.o.items.forEach(function (it2) {
                if (it2 !== it) pool = pool.concat(it2.children);
              });
            });
            var kids = it.children.map(function (c) { return c.toLowerCase(); });
            pool = pool.filter(function (p) { return kids.indexOf(p.toLowerCase()) === -1; });
            if (pool.length < 2) return;
            var right = it.children[Math.floor(r() * it.children.length)];
            choice(d.id, topic, "In objective " + (ob.num || "“" + bare(ob) + "”") + ", which of these is listed under “" + it.text + "”?",
              right, pick(pool, right, 3), "Listed under “" + it.text + "”: " + it.children.join(", ") + ".", "kid" + ob.num + it.text);
          });
        }

        if (o.qTyped) {
          items.forEach(function (it) {
            if (it.children.length < 2) return;
            var id = uid("gq", "typ" + ob.num + it.text);
            if (!id) return;
            questions.push({
              id: id, type: "input", domain: d.id, topic: topic,
              prompt: "Objective " + (ob.num || "“" + bare(ob) + "”") + " lists " + it.children.length +
                " items under “" + it.text + "”. Type one of them.",
              answer: it.children.slice(),
              explanation: "Any of: " + it.children.join(", ") + ".",
            });
          });
          if (items.length >= 3) {
            var tid = uid("gq", "typo" + ob.num + ob.title);
            if (tid) {
              questions.push({
                id: tid, type: "input", domain: d.id, topic: topic,
                prompt: "Name one item listed under objective " + (ob.num ? ob.num + " " : "") + "“" + bare(ob) + "”.",
                answer: items.map(function (it) { return it.text; }),
                explanation: "Listed: " + items.map(function (it) { return it.text; }).join(", ") + ".",
              });
            }
          }
        }
      });
    });

    // Acronyms -------------------------------------------------------------------
    var acr = parsed.acronyms || [];
    if (acr.length && (o.acronymCards || o.qAcronym)) {
      domains.push({ id: "acronyms", name: "Acronyms" });
      var fulls = acr.map(function (a) { return a.full; });
      acr.forEach(function (a) {
        if (o.acronymCards) {
          var cid = uid("ga", a.abbr + a.full);
          if (cid) cards.push({ id: cid, domain: "acronyms", topic: "Acronyms", front: a.abbr, back: a.full });
        }
        if (o.qAcronym) {
          choice("acronyms", "Acronyms", "What does " + a.abbr + " stand for?", a.full, pick(fulls, a.full, 3),
            a.abbr + " = " + a.full + ".", "acr" + a.abbr + a.full);
        }
      });
      if (o.qAcronym) {
        U.shuffle(acr, r).slice(0, Math.min(60, acr.length)).forEach(function (a) {
          var id = uid("gq", "acrt" + a.abbr + a.full);
          if (!id) return;
          questions.push({
            id: id, type: "input", domain: "acronyms", topic: "Acronyms",
            prompt: "Spell out the acronym " + a.abbr + ".",
            answer: [a.full], explanation: a.abbr + " = " + a.full + ".",
          });
        });
      }
    }

    // Keep the question count manageable while preserving variety.
    var max = Math.max(10, Number(o.maxQuestions) || DEFAULTS.maxQuestions);
    if (questions.length > max) questions = U.shuffle(questions, r).slice(0, max);

    return { domains: domains, cards: cards, questions: questions };
  }

  // Build and save a deck from parsed objectives. Returns the saved deck.
  function createDeck(parsed, meta, options) {
    var g = generate(parsed, options);
    var deck = SH.decks.blank(meta.name || parsed.title || "Exam objectives");
    deck.code = meta.code || parsed.code || "";
    deck.target = Number(meta.target) || 75;
    deck.summary = meta.summary || "Generated from " + (meta.sourceTitle || "an exam-objectives document") + ".";
    deck.source = { kind: "objectives", title: meta.sourceTitle || "exam objectives" };
    deck.domains = g.domains.length ? g.domains : [{ id: "general", name: "General" }];
    deck.cards = g.cards;
    deck.questions = g.questions;
    SH.decks.save(deck);
    return deck;
  }

  SH.objectives = { parse: parse, generate: generate, createDeck: createDeck, DEFAULTS: DEFAULTS };
})(window);
