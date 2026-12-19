// pdftext.js — best-effort, dependency-free text extraction from PDF files, so an
// exam-objectives PDF can be dropped straight into the deck generator.
//
// Handles the common cases: Flate-compressed streams, object streams, page order,
// ToUnicode CMaps (1- and 2-byte codes), and line breaks from text positioning.
// Encrypted or image-only (scanned) PDFs can't be read — copy the text and paste it.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});

  function bytesToLatin1(bytes) {
    var out = "";
    for (var i = 0; i < bytes.length; i += 0x8000) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return out;
  }

  function latin1ToBytes(str) {
    var b = new Uint8Array(str.length);
    for (var i = 0; i < str.length; i++) b[i] = str.charCodeAt(i) & 0xff;
    return b;
  }

  function inflate(bytes) {
    if (typeof DecompressionStream === "undefined") {
      return Promise.reject(new Error("This browser can't decompress PDF data."));
    }
    var ds = new DecompressionStream("deflate");
    var stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(function (buf) {
      return new Uint8Array(buf);
    });
  }

  // Inflate tolerantly: retry without trailing bytes if the decoder rejects junk.
  function inflateLoose(bytes) {
    return inflate(bytes).catch(function () {
      return inflate(bytes.subarray(0, Math.max(0, bytes.length - 1))).catch(function () {
        return new Uint8Array(0);
      });
    });
  }

  // ---- Object table -------------------------------------------------------------
  function readObjects(src) {
    var objs = {};
    var re = /(\d+)\s+(\d+)\s+obj\b/g;
    var m;
    var starts = [];
    while ((m = re.exec(src))) starts.push({ num: +m[1], at: m.index, body: re.lastIndex });
    starts.forEach(function (s, idx) {
      var end = idx + 1 < starts.length ? starts[idx + 1].at : src.length;
      var chunk = src.slice(s.body, end);
      var e = chunk.indexOf("endobj");
      if (e !== -1) chunk = chunk.slice(0, e);
      var si = chunk.search(/stream\r?\n/);
      var o = { dict: si === -1 ? chunk : chunk.slice(0, si), raw: null };
      if (si !== -1) {
        var dataStart = s.body + si + chunk.slice(si).match(/stream\r?\n/)[0].length;
        var len = o.dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
        var dataEnd;
        if (len) dataEnd = dataStart + +len[1];
        else {
          dataEnd = src.indexOf("endstream", dataStart);
          if (dataEnd === -1) dataEnd = end;
          while (dataEnd > dataStart && /[\r\n]/.test(src[dataEnd - 1])) dataEnd--;
        }
        o.raw = src.slice(dataStart, dataEnd);
      }
      objs[s.num] = o;
    });
    return objs;
  }

  function decodeStream(o) {
    if (o.data) return Promise.resolve(o.data);
    if (o.raw == null) return Promise.resolve("");
    var bytes = latin1ToBytes(o.raw);
    var p = /\/FlateDecode/.test(o.dict) ? inflateLoose(bytes) : Promise.resolve(bytes);
    return p.then(function (b) {
      o.data = bytesToLatin1(b);
      return o.data;
    });
  }

  // Objects packed inside /Type /ObjStm streams.
  function expandObjectStreams(objs) {
    var jobs = Object.keys(objs)
      .filter(function (k) { return /\/Type\s*\/ObjStm/.test(objs[k].dict); })
      .map(function (k) {
        var o = objs[k];
        return decodeStream(o).then(function (data) {
          var n = +(o.dict.match(/\/N\s+(\d+)/) || [0, 0])[1];
          var first = +(o.dict.match(/\/First\s+(\d+)/) || [0, 0])[1];
          var head = data.slice(0, first).trim().split(/\s+/).map(Number);
          for (var i = 0; i < n; i++) {
            var num = head[i * 2], off = head[i * 2 + 1];
            var next = i + 1 < n ? head[i * 2 + 3] : data.length - first;
            if (!objs[num]) objs[num] = { dict: data.slice(first + off, first + next), raw: null };
          }
        });
      });
    return Promise.all(jobs);
  }

  function ref(str, key) {
    var m = str.match(new RegExp("/" + key + "\\s+(\\d+)\\s+\\d+\\s+R"));
    return m ? +m[1] : null;
  }

  function refs(str) {
    var out = [], re = /(\d+)\s+\d+\s+R/g, m;
    while ((m = re.exec(str))) out.push(+m[1]);
    return out;
  }

  // Extract a balanced << … >> dictionary that follows /Key.
  function subDict(str, key) {
    var i = str.indexOf("/" + key);
    if (i === -1) return null;
    var j = str.indexOf("<<", i);
    var between = str.slice(i + key.length + 1, j);
    if (j === -1 || /\S/.test(between.replace(/\s/g, ""))) return null;
    var depth = 0;
    for (var k = j; k < str.length - 1; k++) {
      if (str[k] === "<" && str[k + 1] === "<") { depth++; k++; }
      else if (str[k] === ">" && str[k + 1] === ">") { depth--; k++; if (!depth) return str.slice(j, k + 1); }
    }
    return null;
  }

  // ---- Fonts & CMaps -------------------------------------------------------------
  function hexToStr(h) {
    var s = "";
    for (var i = 0; i + 3 < h.length + 0; i += 4) s += String.fromCharCode(parseInt(h.substr(i, 4), 16));
    if (h.length === 2) s = String.fromCharCode(parseInt(h, 16));
    return s;
  }

  function parseCMap(text) {
    var map = {}, two = false;
    var cs = text.match(/begincodespacerange\s*<([0-9A-Fa-f]+)>/);
    if (cs && cs[1].length >= 4) two = true;
    var blocks = text.split("beginbfchar").slice(1);
    blocks.forEach(function (b) {
      b = b.split("endbfchar")[0];
      var re = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>/g, m;
      while ((m = re.exec(b))) {
        map[parseInt(m[1], 16)] = hexToStr(m[2]);
        if (m[1].length >= 4) two = true;
      }
    });
    text.split("beginbfrange").slice(1).forEach(function (b) {
      b = b.split("endbfrange")[0];
      var re = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(<([0-9A-Fa-f]+)>|\[([^\]]*)\])/g, m;
      while ((m = re.exec(b))) {
        var lo = parseInt(m[1], 16), hi = parseInt(m[2], 16);
        if (m[1].length >= 4) two = true;
        if (m[4] !== undefined) {
          var base = parseInt(m[4], 16);
          for (var c = lo; c <= hi && c - lo < 65536; c++) map[c] = String.fromCharCode(base + (c - lo));
        } else {
          var arr = (m[5].match(/<([0-9A-Fa-f]+)>/g) || []);
          arr.forEach(function (h, k) { map[lo + k] = hexToStr(h.slice(1, -1)); });
        }
      }
    });
    return { map: map, two: two };
  }

  // Glyph widths (1/1000 em) so gaps between positioned glyphs can be read as spaces.
  function arrayAfter(objs, dict, key) {
    var m = dict.match(new RegExp("/" + key + "\\s*(\\[[\\s\\S]*?\\](?:\\s*\\])?)"));
    if (m) return m[1];
    var r = ref(dict, key);
    return r && objs[r] ? objs[r].dict : null;
  }

  function readWidths(objs, dict, font) {
    var fc = dict.match(/\/FirstChar\s+(\d+)/);
    var w = arrayAfter(objs, dict, "Widths");
    if (fc && w) {
      var first = +fc[1];
      (w.match(/-?\d*\.?\d+/g) || []).forEach(function (n, i) { font.widths[first + i] = +n; });
      return;
    }
    var desc = dict.match(/\/DescendantFonts\s*\[\s*(\d+)\s+\d+\s+R/);
    var dd = desc && objs[+desc[1]] ? objs[+desc[1]].dict : null;
    if (!dd) return;
    var dw = dd.match(/\/DW\s+(\d+)/);
    font.dw = dw ? +dw[1] : 1000;
    var wi = dd.indexOf("/W");
    while (wi !== -1 && /[A-Za-z]/.test(dd[wi + 2])) wi = dd.indexOf("/W", wi + 2);
    var body = null;
    if (wi !== -1) {
      var rest = dd.slice(wi + 2).trim();
      if (rest[0] === "[") {
        var depth = 0;
        for (var k = 0; k < rest.length; k++) {
          if (rest[k] === "[") depth++;
          else if (rest[k] === "]" && !--depth) { body = rest.slice(1, k); break; }
        }
      } else {
        var rm = rest.match(/^(\d+)\s+\d+\s+R/);
        if (rm && objs[+rm[1]]) body = objs[+rm[1]].dict.replace(/^\s*\[|\]\s*$/g, "");
      }
    }
    if (!body) return;
    var toks = body.match(/\[|\]|-?\d*\.?\d+/g) || [];
    for (var i = 0; i < toks.length; ) {
      var c = +toks[i];
      if (toks[i + 1] === "[") {
        var j = i + 2, n = 0;
        while (j < toks.length && toks[j] !== "]") font.widths[c + n++] = +toks[j++];
        i = j + 1;
      } else {
        var c2 = +toks[i + 1], wv = +toks[i + 2];
        for (var x = c; x <= c2 && x - c < 65536; x++) font.widths[x] = wv;
        i += 3;
      }
    }
  }

  function loadFonts(objs, resourcesStr) {
    var fonts = {};
    var fontDict = subDict(resourcesStr, "Font");
    if (!fontDict) {
      var fr = ref(resourcesStr, "Font");
      if (fr && objs[fr]) fontDict = objs[fr].dict;
    }
    if (!fontDict) return Promise.resolve(fonts);
    var re = /\/([^\s/<>\[\]()]+)\s+(\d+)\s+\d+\s+R/g, m, jobs = [];
    while ((m = re.exec(fontDict))) {
      (function (name, num) {
        var f = objs[num];
        if (!f) return;
        var font = { cmap: null, two: /\/Type0/.test(f.dict), widths: {}, dw: 500 };
        fonts[name] = font;
        readWidths(objs, f.dict, font);
        var tu = ref(f.dict, "ToUnicode");
        if (tu && objs[tu]) {
          jobs.push(decodeStream(objs[tu]).then(function (t) {
            var cm = parseCMap(t);
            font.cmap = cm.map;
            font.two = font.two || cm.two;
          }));
        }
      })(m[1], +m[2]);
    }
    return Promise.all(jobs).then(function () { return fonts; });
  }

  // ---- Content streams -----------------------------------------------------------
  function unescapeLiteral(s) {
    return s.replace(/\\(\d{1,3}|.)/g, function (_, e) {
      if (/^\d/.test(e)) return String.fromCharCode(parseInt(e, 8) & 0xff);
      return { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" }[e] || e;
    });
  }

  // Returns { text, width } where width is in 1/1000 em.
  function decodeBytes(bytes, font) {
    var out = "", width = 0;
    var step = font && font.two ? 2 : 1;
    for (var i = 0; i + step - 1 < bytes.length; i += step) {
      var code = step === 2 ? (bytes.charCodeAt(i) << 8) | bytes.charCodeAt(i + 1) : bytes.charCodeAt(i);
      if (font) width += font.widths[code] !== undefined ? font.widths[code] : font.dw;
      else width += 500;
      if (font && font.cmap) {
        var u = font.cmap[code];
        out += u !== undefined ? u : step === 1 ? bytes[i] : "";
      } else {
        out += bytes[i].replace(/[\x00-\x08\x0b-\x1f]/g, "");
      }
    }
    return { text: out, width: width };
  }

  function textFromContent(data, fonts) {
    var out = "", font = null, fs = 10;
    var lineX = 0, lineY = null, adv = 0; // adv: horizontal advance since the line origin
    var tokens = data.match(/\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]*>|\[|\]|\/[^\s/<>\[\]()]+|-?\d*\.?\d+|[A-Za-z'"*]+/g) || [];
    var stack = [];
    function newline() {
      if (out && !/\n$/.test(out)) out += "\n";
    }
    function moveTo(x, y) {
      if (lineY !== null && Math.abs(y - lineY) > fs * 0.4) {
        newline();
      } else if (lineY !== null) {
        var gap = x - (lineX + adv);
        if (gap > fs * 0.18 && out && !/\s$/.test(out)) out += " ";
      }
      lineX = x;
      lineY = y;
      adv = 0;
    }
    function emit(d) {
      if (!d.text) return;
      out += d.text;
      adv += (d.width / 1000) * fs;
    }
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      var c = t[0];
      if (c === "(") { stack.push({ s: unescapeLiteral(t.slice(1, -1)) }); continue; }
      if (c === "<") {
        var hex = t.slice(1, -1).replace(/\s/g, "");
        if (hex.length % 2) hex += "0";
        var bs = "";
        for (var h = 0; h < hex.length; h += 2) bs += String.fromCharCode(parseInt(hex.substr(h, 2), 16));
        stack.push({ s: bs });
        continue;
      }
      if (c === "[") { stack.push("["); continue; }
      if (c === "]") {
        var arr = [];
        while (stack.length && stack[stack.length - 1] !== "[") arr.unshift(stack.pop());
        stack.pop();
        stack.push({ arr: arr });
        continue;
      }
      if (c === "/" || /^-?\d*\.?\d+$/.test(t)) { stack.push(t); continue; }
      var n1 = parseFloat(stack[stack.length - 1]), n2 = parseFloat(stack[stack.length - 2]);
      switch (t) {
        case "Tf":
          font = fonts[String(stack[stack.length - 2] || "").slice(1)] || null;
          fs = Math.abs(n1) || fs;
          break;
        case "Td": case "TD": moveTo(lineX + n2, (lineY || 0) + n1); break;
        case "Tm": moveTo(n2, n1); break;
        case "T*": newline(); adv = 0; break;
        case "Tj": case "'": case '"': {
          if (t !== "Tj") { newline(); adv = 0; }
          var top = stack[stack.length - 1];
          if (top && top.s !== undefined) emit(decodeBytes(top.s, font));
          break;
        }
        case "TJ": {
          var a = stack[stack.length - 1];
          if (a && a.arr) {
            a.arr.forEach(function (el) {
              if (el && el.s !== undefined) emit(decodeBytes(el.s, font));
              else if (typeof el === "string") {
                var k = parseFloat(el);
                if (k < -250 && out && !/\s$/.test(out)) out += " ";
                adv -= (k / 1000) * fs;
              }
            });
          }
          break;
        }
      }
      stack = [];
    }
    return out.replace(/ {2,}/g, " ");
  }

  function pageList(objs) {
    var catalog = Object.keys(objs).filter(function (k) { return /\/Type\s*\/Catalog/.test(objs[k].dict); })[0];
    var pages = [];
    function walk(num, inherited, depth) {
      var o = objs[num];
      if (!o || depth > 50) return;
      var res = subDict(o.dict, "Resources");
      var resRef = ref(o.dict, "Resources");
      var resources = res || (resRef && objs[resRef] ? objs[resRef].dict : inherited);
      if (/\/Type\s*\/Pages/.test(o.dict)) {
        var kids = o.dict.match(/\/Kids\s*\[([^\]]*)\]/);
        if (kids) refs(kids[1]).forEach(function (k) { walk(k, resources, depth + 1); });
      } else if (/\/Type\s*\/Page\b/.test(o.dict)) {
        pages.push({ obj: o, resources: resources || "" });
      }
    }
    if (catalog) walk(ref(objs[catalog].dict, "Pages"), "", 0);
    if (!pages.length) {
      Object.keys(objs).forEach(function (k) {
        if (/\/Type\s*\/Page\b/.test(objs[k].dict)) pages.push({ obj: objs[k], resources: subDict(objs[k].dict, "Resources") || "" });
      });
    }
    return pages;
  }

  function extract(arrayBuffer) {
    var src = bytesToLatin1(new Uint8Array(arrayBuffer));
    if (src.slice(0, 5) !== "%PDF-") return Promise.reject(new Error("That file isn't a PDF."));
    if (/\/Encrypt\s/.test(src)) {
      return Promise.reject(new Error("This PDF is encrypted, so its text can't be read here. Open it, copy all the text, and paste it instead."));
    }
    var objs = readObjects(src);
    return expandObjectStreams(objs).then(function () {
      var pages = pageList(objs);
      var chain = Promise.resolve([]);
      pages.forEach(function (pg) {
        chain = chain.then(function (acc) {
          return loadFonts(objs, pg.resources).then(function (fonts) {
            var c = pg.obj.dict.match(/\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/);
            var nums = c ? refs(c[1]) : [];
            return Promise.all(nums.map(function (n) { return objs[n] ? decodeStream(objs[n]) : ""; })).then(function (parts) {
              acc.push(textFromContent(parts.join("\n"), fonts));
              return acc;
            });
          });
        });
      });
      return chain.then(function (texts) {
        var text = texts.join("\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
        if (!text.replace(/\s/g, "").length) {
          throw new Error("No text found in this PDF (it may be scanned images). Copy the text from a viewer and paste it instead.");
        }
        return text;
      });
    });
  }

  SH.pdftext = { extract: extract };
})(window);
