// generate.js — build a deck from an exam-objectives document (PDF, text, Markdown,
// a link, or pasted text). Works offline: the deck is built from the document's
// outline, and you can refine it afterwards in the deck editor.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;
  var UI = SH.ui;
  var esc = U.escapeHtml;

  var SAMPLE =
    "CompTIA Example+ (EX0-101) Exam Objectives\n\n" +
    "1.0 Networking 40%\n" +
    "1.1 Compare and contrast common ports and protocols\n" +
    "• Ports\n  - 22 SSH\n  - 53 DNS\n  - 443 HTTPS\n" +
    "• Protocols\n  - TCP\n  - UDP\n" +
    "1.2 Given a scenario, configure a SOHO network\n• DHCP\n• DNS\n• NAT\n\n" +
    "2.0 Troubleshooting 60%\n" +
    "2.1 Explain the troubleshooting methodology\n• Identify the problem\n• Establish a theory\n• Test the theory\n\n" +
    "Acronyms\nDHCP Dynamic Host Configuration Protocol\nDNS Domain Name System\nNAT Network Address Translation\n";

  var OPTIONS = [
    ["overview", "Objective overview cards", "One card per objective listing everything it covers."],
    ["terms", "Item cards", "A card for every item listed under an objective."],
    ["acronymCards", "Acronym cards", "If the document has an acronym list."],
    ["qObjective", "“Which objective covers…?”", "Multiple choice: match an item to its objective."],
    ["qListed", "“Which of these is listed under…?”", "Multiple choice: spot the item an objective lists."],
    ["qDomain", "“Which domain…?”", "Multiple choice: match an objective to its domain."],
    ["qTyped", "Type-the-answer recall", "Type an item listed under an objective or group."],
    ["qAcronym", "Acronym questions", "Multiple choice and typed acronym expansions."],
  ];

  function render(container, ctx) {
    UI.setTitle("Generate a deck");
    var st = { source: "file", text: "", sourceTitle: "", parsed: null, opts: Object.assign({}, SH.objectives.DEFAULTS) };

    container.innerHTML =
      '<div class="editor generate v-my-decks">' +
      '<nav class="crumbs" aria-label="Breadcrumb"><a href="#/">← All courses</a></nav>' +
      '<header class="page-head"><h1>Generate a deck from exam objectives</h1>' +
      '<p class="lede">Add the official objectives document for any exam (for example CompTIA A+, Security+, or a vendor exam guide). ' +
      "The app reads its domains, objectives and acronym list and builds flashcards and practice questions from them. " +
      "Everything happens in this browser.</p></header>" +

      '<section class="panel flat" aria-labelledby="src-h"><h2 id="src-h">1. Add the document</h2>' +
      '<div class="segmented" role="radiogroup" aria-label="Source">' +
      '<input type="radio" id="src-file" name="src" value="file" checked><label for="src-file">Upload a file</label>' +
      '<input type="radio" id="src-paste" name="src" value="paste"><label for="src-paste">Paste text</label>' +
      '<input type="radio" id="src-link" name="src" value="link"><label for="src-link">Link</label></div>' +
      '<div class="src-pane" data-pane="file"><label class="drop" id="drop">' +
      '<input type="file" id="obj-file" accept=".pdf,.txt,.md,.markdown,.csv,.json,text/plain,application/pdf">' +
      '<span><strong>Choose a file</strong> or drop it here</span><span class="muted small">PDF, TXT, Markdown — or a .deck.json export to import</span></label></div>' +
      '<div class="src-pane" data-pane="paste" hidden><textarea id="obj-text" rows="10" placeholder="Paste the exam objectives here…"></textarea>' +
      '<div class="form-actions"><button class="btn primary" type="button" data-act="read-paste">Read objectives</button>' +
      '<button class="link" type="button" data-act="sample">Use a sample</button></div></div>' +
      '<div class="src-pane" data-pane="link" hidden><div class="form-row"><input id="obj-url" type="url" placeholder="https://…/exam-objectives.pdf" class="grow">' +
      '<button class="btn primary" type="button" data-act="fetch">Fetch</button></div>' +
      '<p class="muted small">Many sites don’t allow a page opened from your computer to download their files. If the link fails, download the document and upload it instead.</p></div>' +
      '<details class="help"><summary>What layouts work?</summary><ul class="plain-list small">' +
      "<li>Numbered domains and objectives with bullet points: <code>1.0 Networking 20%</code>, <code>1.1 Explain…</code>, <code>• item</code> (official CompTIA, Cisco and similar PDFs).</li>" +
      "<li><code>Domain 1: Name (20%)</code> headings.</li>" +
      "<li>Markdown: <code>#</code> domains, <code>##</code> objectives, <code>-</code> items.</li>" +
      "<li><code>Heading:</code> lines followed by items.</li>" +
      "<li>An <code>Acronyms</code> section with lines like <code>AES Advanced Encryption Standard</code>.</li>" +
      "</ul><p class=\"muted small\">Encrypted or scanned PDFs can't be read. Open them in a PDF viewer, copy all the text and use <em>Paste text</em>.</p></details>" +
      '<p class="status" id="status" role="status" aria-live="polite"></p></section>' +

      '<div id="step2"></div></div>';

    var status = container.querySelector("#status");
    var step2 = container.querySelector("#step2");

    function setStatus(msg, bad) {
      status.textContent = msg || "";
      status.className = "status" + (bad ? " bad" : "");
    }

    function useText(text, title) {
      st.text = text;
      st.sourceTitle = title || "pasted objectives";
      st.parsed = SH.objectives.parse(text);
      setStatus("");
      drawPreview();
    }

    function readFile(file) {
      if (!file) return;
      setStatus("Reading " + file.name + "…");
      var name = file.name.replace(/\.[^.]+$/, "");
      if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
        file.arrayBuffer()
          .then(SH.pdftext.extract)
          .then(function (text) { useText(text, file.name); })
          .catch(function (err) { setStatus(err.message, true); });
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result || "");
        if (/\.json$/i.test(file.name)) {
          try {
            var deck = SH.decks.importJson(text);
            UI.toast("Imported “" + deck.name + "”.");
            ctx.navigate(UI.href(["cert", deck.id]));
          } catch (e) {
            setStatus(e.message, true);
          }
          return;
        }
        useText(text, file.name || name);
      };
      reader.onerror = function () { setStatus("Couldn't read that file.", true); };
      reader.readAsText(file);
    }

    function fetchUrl(url) {
      if (!/^https?:\/\//i.test(url)) return setStatus("Enter a full link starting with https://", true);
      setStatus("Fetching…");
      fetch(url)
        .then(function (res) {
          if (!res.ok) throw new Error("The site answered " + res.status + ".");
          var isPdf = /pdf/i.test(res.headers.get("content-type") || "") || /\.pdf(\?|$)/i.test(url);
          return isPdf ? res.arrayBuffer().then(SH.pdftext.extract) : res.text().then(function (t) {
            // Strip HTML tags if a web page was linked.
            if (/<html|<body|<div/i.test(t)) {
              var doc = new DOMParser().parseFromString(t, "text/html");
              doc.querySelectorAll("li").forEach(function (li) { li.insertAdjacentText("afterbegin", "• "); });
              doc.querySelectorAll("h1,h2,h3,h4,h5,h6").forEach(function (h) { h.insertAdjacentText("afterbegin", "#".repeat(+h.tagName[1]) + " "); });
              doc.querySelectorAll("br,p,li,h1,h2,h3,h4,h5,h6,div,tr").forEach(function (el) { el.insertAdjacentText("afterend", "\n"); });
              return doc.body ? doc.body.textContent : t;
            }
            return t;
          });
        })
        .then(function (text) { useText(text, url.replace(/^https?:\/\//, "").slice(0, 80)); })
        .catch(function (err) {
          setStatus(
            (err && err.message && !/Failed to fetch|NetworkError|Load failed/i.test(err.message) ? err.message + " " : "") +
              "Couldn't download that link from here. Download the file and use “Upload a file”, or copy its text into “Paste text”.",
            true
          );
        });
    }

    function countsHtml() {
      var g = SH.objectives.generate(st.parsed, st.opts);
      var typed = g.questions.filter(function (q) { return q.type === "input"; }).length;
      return (
        '<p class="gen-counts"><strong>' + U.plural(g.cards.length, "flashcard") + "</strong> and <strong>" +
        U.plural(g.questions.length, "practice question") + "</strong>" + (typed ? " (" + typed + " typed)" : "") + " will be created.</p>"
      );
    }

    function drawPreview() {
      var p = st.parsed;
      var s = p.stats;
      var ok = s.objectives || s.acronyms;
      step2.innerHTML =
        '<section class="panel flat" aria-labelledby="pv-h"><h2 id="pv-h">2. Check what was found</h2>' +
        '<ul class="found"><li><strong>' + s.domains + "</strong> domains</li><li><strong>" + s.objectives + "</strong> objectives</li>" +
        "<li><strong>" + s.items + "</strong> listed items</li><li><strong>" + s.acronyms + "</strong> acronyms</li></ul>" +
        p.warnings.map(function (w) { return '<p class="note">' + esc(w) + "</p>"; }).join("") +
        (p.domains.length
          ? '<div class="outline">' +
            p.domains.map(function (d) {
              return (
                "<details><summary><strong>" + esc((d.num != null ? d.num + ".0 " : "") + d.name) + "</strong>" +
                (d.weight ? ' <span class="muted">' + d.weight + "%</span>" : "") +
                ' <span class="muted small">· ' + U.plural(d.objectives.length, "objective") + "</span></summary><ul class=\"plain-list small\">" +
                d.objectives.map(function (o) {
                  return "<li>" + esc((o.num ? o.num + " " : "") + o.title) + ' <span class="muted">(' + o.items.length + ")</span></li>";
                }).join("") +
                "</ul></details>"
              );
            }).join("") +
            "</div>"
          : "") +
        '<details class="help"><summary>Show or fix the extracted text</summary>' +
        '<p class="muted small">If something was misread (for example a heading split across two lines), fix it here and read it again.</p>' +
        '<textarea id="raw-text" rows="12" class="mono">' + esc(st.text) + "</textarea>" +
        '<div class="form-actions"><button class="btn small" type="button" data-act="reparse">Read again</button></div></details>' +
        "</section>" +
        (ok
          ? '<section class="panel flat" aria-labelledby="opt-h"><h2 id="opt-h">3. Create the deck</h2>' +
            '<form id="gen-form" class="form-grid" novalidate>' +
            '<label class="field-col wide"><span class="field-label">Deck name</span><input name="name" maxlength="90" value="' + esc(p.title || "Exam objectives") + '"></label>' +
            '<label class="field-col"><span class="field-label">Exam code</span><input name="code" maxlength="20" value="' + esc(p.code) + '"></label>' +
            '<label class="field-col"><span class="field-label">Passing target %</span><input name="target" type="number" min="40" max="100" value="75" class="num"></label>' +
            '<fieldset class="wide checks-grid"><legend class="field-label">Include</legend>' +
            OPTIONS.map(function (o) {
              return '<label><input type="checkbox" name="' + o[0] + '"' + (st.opts[o[0]] ? " checked" : "") + "> <span><strong>" + esc(o[1]) + '</strong><span class="muted small">' + esc(o[2]) + "</span></span></label>";
            }).join("") +
            "</fieldset>" +
            '<label class="field-col"><span class="field-label">Max questions</span><input name="maxQuestions" type="number" min="10" max="2000" value="' + st.opts.maxQuestions + '" class="num"></label>' +
            '<div class="wide" id="counts">' + countsHtml() + "</div>" +
            '<p class="muted small wide">The cards and questions come from the document’s outline: where each item belongs and what each objective lists. ' +
            "For deeper explanations, open the deck editor after creating it and add your own notes or questions.</p>" +
            '<div class="wide"><button class="btn primary" type="submit">Create deck</button></div>' +
            "</form></section>"
          : "");

      var form = step2.querySelector("#gen-form");
      if (form) {
        form.addEventListener("change", function () {
          OPTIONS.forEach(function (o) { st.opts[o[0]] = form[o[0]].checked; });
          st.opts.maxQuestions = Number(form.maxQuestions.value) || 300;
          step2.querySelector("#counts").innerHTML = countsHtml();
        });
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          var deck = SH.objectives.createDeck(
            st.parsed,
            { name: form.name.value.trim(), code: form.code.value.trim(), target: form.target.value, sourceTitle: st.sourceTitle },
            st.opts
          );
          UI.toast("Created “" + deck.name + "”.");
          ctx.navigate(UI.href(["cert", deck.id]));
        });
      }
      step2.scrollIntoView({ block: "start", behavior: "smooth" });
    }

    container.addEventListener("change", function (e) {
      if (e.target.name === "src") {
        st.source = e.target.value;
        container.querySelectorAll(".src-pane").forEach(function (p) {
          p.hidden = p.getAttribute("data-pane") !== st.source;
        });
      } else if (e.target.id === "obj-file") {
        readFile(e.target.files && e.target.files[0]);
      }
    });

    var drop = container.querySelector("#drop");
    ["dragenter", "dragover"].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("over"); });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("over"); });
    });
    drop.addEventListener("drop", function (e) {
      readFile(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
    });

    container.addEventListener("click", function (e) {
      var a = e.target.closest("[data-act]");
      if (!a) return;
      var act = a.getAttribute("data-act");
      if (act === "read-paste") {
        var t = container.querySelector("#obj-text").value;
        if (!t.trim()) return setStatus("Paste the objectives first.", true);
        useText(t, "pasted objectives");
      } else if (act === "sample") {
        container.querySelector("#obj-text").value = SAMPLE;
      } else if (act === "fetch") {
        fetchUrl(container.querySelector("#obj-url").value.trim());
      } else if (act === "reparse") {
        useText(container.querySelector("#raw-text").value, st.sourceTitle);
      }
    });
  }

  SH.views = SH.views || {};
  SH.views.generate = { render: render };
})(window);
