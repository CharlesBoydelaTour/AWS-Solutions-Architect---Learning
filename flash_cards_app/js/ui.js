// ui.js — small rendering helpers shared by the views.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;
  var esc = U.escapeHtml;

  // Circular progress indicator.
  function ring(percent, label, size) {
    var s = size || 120;
    var r = s / 2 - 8;
    var c = 2 * Math.PI * r;
    var p = Math.max(0, Math.min(100, percent || 0));
    return (
      '<div class="ring" style="width:' + s + "px;height:" + s + 'px">' +
      '<svg viewBox="0 0 ' + s + " " + s + '" aria-hidden="true">' +
      '<circle class="ring-track" cx="' + s / 2 + '" cy="' + s / 2 + '" r="' + r + '"/>' +
      '<circle class="ring-value" cx="' + s / 2 + '" cy="' + s / 2 + '" r="' + r + '" ' +
      'stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + (c * (1 - p / 100)).toFixed(2) + '"/>' +
      "</svg>" +
      '<div class="ring-label"><strong>' + p + "%</strong>" +
      (label ? "<span>" + esc(label) + "</span>" : "") +
      "</div></div>"
    );
  }

  // Stacked horizontal bar. segments: [{ value, cls, label }]
  function stackedBar(segments, total) {
    var t = total || segments.reduce(function (a, s) { return a + s.value; }, 0);
    var title = segments
      .map(function (s) { return s.label + ": " + s.value; })
      .join(", ");
    var inner = segments
      .filter(function (s) { return s.value > 0; })
      .map(function (s) {
        return '<span class="seg ' + s.cls + '" style="width:' + (t ? (s.value / t) * 100 : 0) + '%"></span>';
      })
      .join("");
    return '<div class="stacked" role="img" aria-label="' + esc(title) + '">' + inner + "</div>";
  }

  function meter(percent, cls) {
    var p = Math.max(0, Math.min(100, percent || 0));
    return '<div class="meter ' + (cls || "") + '"><span style="width:' + p + '%"></span></div>';
  }

  var toastTimer;
  function toast(message) {
    var el = document.getElementById("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove("show");
    }, 2600);
  }

  function setTitle(text) {
    document.title = text ? text + " · Cert Study Hub" : "Cert Study Hub";
  }

  // Move focus to the view's main heading so screen readers announce the change.
  function focusHeading(container) {
    var h = container.querySelector("h1, h2");
    if (h) {
      h.setAttribute("tabindex", "-1");
      h.focus({ preventScroll: true });
    }
  }

  function download(filename, text, type) {
    var blob = new Blob([text], { type: type || "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 0);
  }

  // Build a hash route from path parts + query object.
  function href(parts, query) {
    var q = Object.keys(query || {})
      .filter(function (k) { return query[k] !== undefined && query[k] !== null && query[k] !== ""; })
      .map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(query[k]); })
      .join("&");
    return "#/" + parts.map(encodeURIComponent).join("/") + (q ? "?" + q : "");
  }

  function vendorClass(vendor) {
    return "v-" + String(vendor).toLowerCase().replace(/[^a-z0-9]+/g, "-");
  }

  // Inline "loading" and "error" states used while content files load.
  function loading(label) {
    return '<div class="state"><div class="spinner" aria-hidden="true"></div><p>' + esc(label || "Loading…") + "</p></div>";
  }

  function errorState(message, backHref) {
    return (
      '<div class="state error"><h2>Something went wrong</h2><p>' + esc(message) + "</p>" +
      (backHref ? '<a class="btn" href="' + backHref + '">Back</a>' : "") +
      "</div>"
    );
  }

  // Keyboard handler that ignores keys typed into form fields.
  function onKeys(handler) {
    function listener(e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      var t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      handler(e);
    }
    document.addEventListener("keydown", listener);
    return function () {
      document.removeEventListener("keydown", listener);
    };
  }

  SH.ui = {
    ring: ring,
    stackedBar: stackedBar,
    meter: meter,
    toast: toast,
    setTitle: setTitle,
    focusHeading: focusHeading,
    download: download,
    href: href,
    vendorClass: vendorClass,
    loading: loading,
    errorState: errorState,
    onKeys: onKeys,
  };
})(window);
