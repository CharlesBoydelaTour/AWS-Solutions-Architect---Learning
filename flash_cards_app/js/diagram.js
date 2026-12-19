// diagram.js — network/architecture diagrams for cards and questions.
//
// A question or card may carry `diagram`:
//   {
//     w?: 640, h?: 280,                     // viewBox size (defaults shown)
//     zones?: [{ label, x, y, w, h, tone?: "inside"|"dmz"|"outside"|"cloud"|"mgmt" }],
//     nodes: [{ id, kind, label?, x, y, note? }],
//     links?: [{ a, b, label?, style?: "wan"|"wireless"|"trunk"|"fiber"|"vpn"|"dashed" }]
//   }
// kind: router, switch, l3switch, firewall, server, pc, laptop, phone, ap, wlc,
//       cloud, internet, lb, ids, db, vpn, storage, camera, unknown ("?" slot).
// SH.diagram.svg(spec) returns an inline <svg> string; colours come from CSS
// (.dg-*) so diagrams follow the light/dark theme.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };

  var KINDS = ["router", "switch", "l3switch", "firewall", "server", "pc", "laptop", "phone", "ap", "wlc", "cloud", "internet", "lb", "ids", "db", "vpn", "storage", "camera", "unknown"];
  var R = 22; // icon radius used to trim links

  // Two arrows pointing in opposite directions along a horizontal line.
  function arrowsH(cx, cy, len) {
    var h = len / 2;
    return '<path class="dg-glyph" d="M' + (cx - h) + " " + (cy - 4) + " h" + (len - 5) + " m-4 -4 l4 4 l-4 4 M" + (cx + h) + " " + (cy + 4) + " h-" + (len - 5) + ' m4 -4 l-4 4 l4 4"/>';
  }
  var ICON = {
    router: function () {
      return '<circle class="dg-body" cx="0" cy="0" r="19"/>' +
        '<path class="dg-glyph" d="M-11 -11 l7 7 M-11 -11 h5 M-11 -11 v5 M11 11 l-7 -7 M11 11 h-5 M11 11 v-5 M11 -11 l-7 7 M11 -11 h-5 M11 -11 v5 M-11 11 l7 -7 M-11 11 h5 M-11 11 v-5"/>';
    },
    switch: function () { return '<rect class="dg-body" x="-23" y="-14" width="46" height="28" rx="4"/>' + arrowsH(0, 0, 30); },
    l3switch: function () { return '<rect class="dg-body" x="-23" y="-14" width="46" height="28" rx="4"/>' + arrowsH(0, 0, 30) + '<circle class="dg-badge" cx="17" cy="-12" r="7"/><text class="dg-badge-t" x="17" y="-9.5">3</text>'; },
    firewall: function () {
      var s = '<rect class="dg-body dg-fw" x="-22" y="-17" width="44" height="34" rx="3"/>';
      for (var r = 0; r < 3; r++) {
        var y = -17 + (r + 1) * 8.5;
        s += '<path class="dg-brick" d="M-22 ' + y + " h44\"/>";
      }
      [[-17, -8.5], [-8.5, 0], [0, 8.5], [8.5, 17]].forEach(function (row, i) {
        var xs = i % 2 ? [-11, 11] : [0];
        xs.forEach(function (x) { s += '<path class="dg-brick" d="M' + x + " " + row[0] + " v8.5\"/>"; });
      });
      return s;
    },
    server: function () {
      return '<rect class="dg-body" x="-13" y="-20" width="26" height="40" rx="3"/>' +
        '<path class="dg-glyph" d="M-8 -11 h16 M-8 -4 h16 M-8 3 h16"/><circle class="dg-dot" cx="6" cy="12" r="2.5"/>';
    },
    pc: function () {
      return '<rect class="dg-body" x="-19" y="-17" width="38" height="25" rx="3"/><rect class="dg-screen" x="-15" y="-13" width="30" height="17" rx="1.5"/>' +
        '<path class="dg-stand" d="M-4 8 v6 M-10 15 h20"/>';
    },
    laptop: function () {
      return '<rect class="dg-body" x="-16" y="-16" width="32" height="21" rx="2.5"/><rect class="dg-screen" x="-12.5" y="-12.5" width="25" height="14" rx="1"/>' +
        '<path class="dg-body" d="M-21 7 h42 l-4 7 h-34 z"/>';
    },
    phone: function () {
      return '<rect class="dg-body" x="-12" y="-19" width="24" height="38" rx="5"/><rect class="dg-screen" x="-8" y="-14" width="16" height="22" rx="1.5"/><circle class="dg-dot" cx="0" cy="13" r="2"/>';
    },
    ap: function () {
      return '<path class="dg-wave" d="M-12 -6 a17 17 0 0 1 24 0 M-7 -1 a10 10 0 0 1 14 0"/>' +
        '<rect class="dg-body" x="-19" y="4" width="38" height="12" rx="6"/><circle class="dg-dot" cx="0" cy="4" r="2.5"/>';
    },
    wlc: function () {
      return '<rect class="dg-body" x="-23" y="-12" width="46" height="26" rx="4"/>' +
        '<path class="dg-wave dg-wave-in" d="M-9 3 a12 12 0 0 1 18 0 M-5 7 a6 6 0 0 1 10 0"/><circle class="dg-dot dg-dot-in" cx="0" cy="9" r="1.8"/>';
    },
    cloud: function () {
      return '<path class="dg-body dg-cloud" d="M-14 12 h28 a10 10 0 0 0 1 -20 a13 13 0 0 0 -24 -4 a9 9 0 0 0 -5 24 z"/>';
    },
    internet: function () {
      return '<path class="dg-body dg-cloud" d="M-14 12 h28 a10 10 0 0 0 1 -20 a13 13 0 0 0 -24 -4 a9 9 0 0 0 -5 24 z"/>' +
        '<circle class="dg-glyph" cx="0" cy="1" r="7"/><path class="dg-glyph" d="M-7 1 h14 M0 -6 a10 10 0 0 1 0 14 a10 10 0 0 1 0 -14"/>';
    },
    lb: function () {
      return '<rect class="dg-body" x="-23" y="-14" width="46" height="28" rx="14"/>' +
        '<path class="dg-glyph" d="M-14 0 h8 M-6 0 l9 -7 h9 M-6 0 l9 7 h9 M-6 0 h18 M9 -10 l3 3 l-3 3 M9 4 l3 3 l-3 3"/>';
    },
    ids: function () {
      return '<rect class="dg-body" x="-22" y="-14" width="44" height="28" rx="4"/>' +
        '<path class="dg-glyph" d="M-13 0 q13 -11 26 0 q-13 11 -26 0 z"/><circle class="dg-dot dg-dot-in" cx="0" cy="0" r="3.5"/>';
    },
    db: function () {
      return '<path class="dg-body" d="M-16 -12 v24 a16 6 0 0 0 32 0 v-24"/><ellipse class="dg-body dg-top" cx="0" cy="-12" rx="16" ry="6"/>' +
        '<path class="dg-glyph" d="M-16 0 a16 6 0 0 0 32 0"/>';
    },
    vpn: function () {
      return '<rect class="dg-body" x="-23" y="-12" width="46" height="26" rx="4"/>' +
        '<rect class="dg-lock" x="-6" y="-1" width="12" height="10" rx="1.5"/><path class="dg-glyph" d="M-3.5 -1 v-3 a3.5 3.5 0 0 1 7 0 v3"/>';
    },
    storage: function () {
      return '<rect class="dg-body" x="-20" y="-16" width="40" height="32" rx="3"/>' +
        '<path class="dg-glyph" d="M-15 -6 h30 M-15 4 h30"/><circle class="dg-dot dg-dot-in" cx="12" cy="-11" r="1.8"/><circle class="dg-dot dg-dot-in" cx="12" cy="-1" r="1.8"/><circle class="dg-dot dg-dot-in" cx="12" cy="9" r="1.8"/>';
    },
    camera: function () {
      return '<rect class="dg-body" x="-19" y="-9" width="30" height="18" rx="4"/><path class="dg-body" d="M11 -4 l9 -5 v18 l-9 -5 z"/><circle class="dg-screen" cx="-4" cy="0" r="5"/>';
    },
    unknown: function () {
      return '<circle class="dg-unknown" cx="0" cy="0" r="20"/><text class="dg-q" x="0" y="8">?</text>';
    },
  };

  function trim(ax, ay, bx, by, ra, rb) {
    var dx = bx - ax, dy = by - ay, d = Math.sqrt(dx * dx + dy * dy) || 1;
    return [ax + dx / d * ra, ay + dy / d * ra, bx - dx / d * rb, by - dy / d * rb];
  }

  function svg(spec, opts) {
    if (!spec || !spec.nodes || !spec.nodes.length) return "";
    var o = opts || {};
    var W = spec.w || 640, Hh = spec.h || 280;
    var byId = {};
    spec.nodes.forEach(function (n) { byId[n.id] = n; });
    var out = [];
    out.push('<svg class="diagram' + (o.small ? " small" : "") + '" viewBox="0 0 ' + W + " " + Hh + '" role="img" aria-label="' + esc(spec.alt || describe(spec)) + '" xmlns="http://www.w3.org/2000/svg">');
    (spec.zones || []).forEach(function (z) {
      out.push('<g class="dg-zone tone-' + esc(z.tone || "inside") + '"><rect x="' + z.x + '" y="' + z.y + '" width="' + z.w + '" height="' + z.h + '" rx="10"/>' +
        (z.label ? '<text x="' + (z.x + 10) + '" y="' + (z.y + 17) + '">' + esc(z.label) + "</text>" : "") + "</g>");
    });
    (spec.links || []).forEach(function (l) {
      var a = byId[l.a], b = byId[l.b];
      if (!a || !b) return;
      var p = trim(a.x, a.y, b.x, b.y, R + 2, R + 2);
      var cls = "dg-link" + (l.style ? " st-" + esc(l.style) : "");
      out.push('<line class="' + cls + '" x1="' + p[0].toFixed(1) + '" y1="' + p[1].toFixed(1) + '" x2="' + p[2].toFixed(1) + '" y2="' + p[3].toFixed(1) + '"/>');
      if (l.label) {
        var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        var tw = String(l.label).length * 6.2 + 10;
        out.push('<g class="dg-llabel"><rect x="' + (mx - tw / 2).toFixed(1) + '" y="' + (my - 9) + '" width="' + tw.toFixed(1) + '" height="17" rx="8.5"/><text x="' + mx + '" y="' + (my + 3.5) + '">' + esc(l.label) + "</text></g>");
      }
    });
    spec.nodes.forEach(function (n) {
      var kind = ICON[n.kind] ? n.kind : "unknown";
      out.push('<g class="dg-node k-' + kind + '" transform="translate(' + n.x + " " + n.y + ')">' + ICON[kind]() +
        (n.label ? '<text class="dg-label" x="0" y="' + (kind === "unknown" ? 36 : 34) + '">' + esc(n.label) + "</text>" : "") +
        (n.note ? '<text class="dg-note" x="0" y="' + (n.label ? 47 : 34) + '">' + esc(n.note) + "</text>" : "") + "</g>");
    });
    out.push("</svg>");
    return out.join("");
  }

  // Screen-reader text: a plain listing of devices and connections.
  function describe(spec) {
    var byId = {};
    spec.nodes.forEach(function (n) { byId[n.id] = n; });
    var name = function (n) { return n.kind === "unknown" ? "unknown device (?)" : (n.label || n.kind) + " (" + n.kind + ")"; };
    var parts = ["Network diagram. Devices: " + spec.nodes.map(name).join(", ") + "."];
    var links = (spec.links || []).filter(function (l) { return byId[l.a] && byId[l.b]; });
    if (links.length) parts.push("Links: " + links.map(function (l) { return name(byId[l.a]) + " to " + name(byId[l.b]) + (l.label ? " via " + l.label : ""); }).join("; ") + ".");
    return parts.join(" ");
  }

  // Returns a list of problems (empty when valid) — used by the library.
  function check(spec) {
    var issues = [];
    if (!spec || typeof spec !== "object" || !Array.isArray(spec.nodes) || !spec.nodes.length) return ["diagram needs a non-empty nodes array"];
    var ids = {};
    spec.nodes.forEach(function (n, i) {
      if (!n || !n.id) issues.push("node " + i + " has no id");
      else if (ids[n.id]) issues.push("duplicate node id " + n.id);
      else ids[n.id] = true;
      if (n && KINDS.indexOf(n.kind) === -1) issues.push("node " + (n.id || i) + " has unknown kind " + n.kind);
      if (n && (typeof n.x !== "number" || typeof n.y !== "number")) issues.push("node " + (n.id || i) + " needs numeric x and y");
    });
    (spec.links || []).forEach(function (l, i) {
      if (!l || !ids[l.a] || !ids[l.b]) issues.push("link " + i + " references a missing node");
    });
    return issues;
  }

  function block(spec, opts) {
    var s = svg(spec, opts);
    return s ? '<figure class="diagram-wrap">' + s + "</figure>" : "";
  }

  SH.diagram = { svg: svg, block: block, check: check, KINDS: KINDS };
})(window);
