// grading.js — per-exam grading scale and "where to study next" suggestions.
//
// Each certification has a target score (catalog exam.target, derived from the
// published passing score, or 75%). The scale has four bands around it:
//   Exam ready  ≥ target + 12 (max 95)
//   On track    ≥ target
//   Borderline  ≥ target − 10
//   Needs work  below that
// Recommendations rank domains by how far they sit below the target, weighted
// by how much of the exam each domain is worth, and name the topics you missed.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});
  var U = SH.util;
  var esc = U.escapeHtml;

  function target(cert) {
    var e = cert.exam || {};
    if (typeof e.target === "number") return e.target;
    var m = /([\d.]+)\s*\/\s*([\d.]+)/.exec(e.passing || "");
    if (m) return Math.round((Number(m[1]) / Number(m[2])) * 100);
    var pctm = /([\d.]+)\s*%/.exec(e.passing || "");
    if (pctm) return Math.round(Number(pctm[1]));
    return 75;
  }

  function bands(cert) {
    var t = target(cert);
    return [
      { id: "ready", label: "Exam ready", min: Math.min(t + 12, 95), advice: "Book the exam. Keep reviewing due flashcards and take exam-style quizzes to stay sharp." },
      { id: "track", label: "On track", min: t, advice: "You're at the passing target. Tighten your weakest areas below until you're consistently above it." },
      { id: "borderline", label: "Borderline", min: Math.max(t - 10, 0), advice: "Close, but not reliable yet. Focus your study time on the areas listed below." },
      { id: "work", label: "Needs work", min: 0, advice: "Build the foundations first: work through the flashcards area by area, then retry quizzes." },
    ];
  }

  function grade(cert, percent) {
    var list = bands(cert);
    for (var i = 0; i < list.length; i++) if (percent >= list[i].min) return list[i];
    return list[list.length - 1];
  }

  // perDomain: { [domainId]: { n, r, topics: { [topic]: missCount } } }
  // cardStats (optional): { [domainId]: { mastered, total } }
  function recommend(cert, perDomain, cardStats) {
    var t = target(cert);
    var weights = cert.domains.map(function (d) { return d.weight || 0; });
    var avgW = weights.reduce(function (a, b) { return a + b; }, 0) / (weights.length || 1) || 1;
    var recs = [];
    cert.domains.forEach(function (d) {
      var x = perDomain[d.id];
      var cs = cardStats && cardStats[d.id];
      var pct = x && x.n ? U.pct(x.r, x.n) : null;
      var mastery = cs && cs.total ? U.pct(cs.mastered, cs.total) : null;
      // Untested areas count as a gap too, but rank below measured weak spots.
      var gap = pct === null ? (mastery !== null && mastery >= t ? 0 : t * 0.35) : t - pct;
      if (gap <= 0) return;
      var topics = Object.keys((x && x.topics) || {})
        .sort(function (a, b) { return x.topics[b] - x.topics[a]; })
        .slice(0, 3);
      recs.push({
        domain: d.id,
        name: d.name,
        weight: d.weight || null,
        pct: pct,
        mastery: mastery,
        n: x ? x.n : 0,
        topics: topics,
        priority: gap * (d.weight || avgW),
        advice: advice(pct, mastery, t, topics),
      });
    });
    return recs.sort(function (a, b) { return b.priority - a.priority; });
  }

  function advice(pct, mastery, t, topics) {
    var focus = topics.length ? " Review: " + topics.join(", ") + "." : "";
    if (pct === null) {
      return "Not tested yet — take a short quiz on this area to see where you stand." + focus;
    }
    if (pct < t - 10) {
      return (mastery !== null && mastery < 50
        ? "Start with the flashcards for this area (All cards), then retake a focused quiz."
        : "Re-read the explanations for missed questions, study Weak spots flashcards, then retry missed questions.") + focus;
    }
    return "Nearly there — retry missed questions and do a focused quiz to push past the target." + focus;
  }

  // Horizontal scale with a marker at `percent` (or no marker when null).
  function scaleHtml(cert, percent) {
    var list = bands(cert).slice().reverse(); // low → high
    var segs = list
      .map(function (b, i) {
        var next = i < list.length - 1 ? list[i + 1].min : 100;
        var width = Math.max(next - b.min, 0);
        return '<span class="scale-seg b-' + b.id + '" style="width:' + width + '%" title="' + esc(b.label) + ": " + b.min + "–" + next + '%"></span>';
      })
      .join("");
    var marker =
      percent === null || percent === undefined
        ? ""
        : '<span class="scale-marker" style="left:' + Math.max(0, Math.min(100, percent)) + '%" aria-hidden="true"><b>' + percent + "%</b></span>";
    var legend = bands(cert)
      .map(function (b) {
        var cur = percent !== null && percent !== undefined && grade(cert, percent).id === b.id;
        return (
          '<li class="' + (cur ? "current" : "") + '"><i class="b-' + b.id + '"></i><strong>' + esc(b.label) + "</strong>" +
          '<span class="muted">' + b.min + "%+" + "</span></li>"
        );
      })
      .join("");
    return (
      '<div class="scale" role="img" aria-label="Grading scale' + (percent != null ? ", your score " + percent + "%" : "") + '">' +
      '<div class="scale-bar">' + segs + marker +
      '<span class="scale-target" style="left:' + target(cert) + '%" title="Passing target"></span></div>' +
      '<ul class="scale-legend">' + legend + "</ul>" +
      '<p class="muted small">Passing target for practice: <strong>' + target(cert) + "%</strong>" +
      ((cert.exam || {}).passing ? " (official passing score " + esc(cert.exam.passing) + ", scaled)" : "") + ".</p></div>"
    );
  }

  function recsHtml(cert, recs, max) {
    var list = recs.slice(0, max || 4);
    if (!list.length) {
      return '<p class="muted">Every area is at or above the passing target. Keep your due flashcards at zero and take exam-style quizzes.</p>';
    }
    return (
      '<ol class="recs">' +
      list
        .map(function (r) {
          return (
            "<li><div class=\"rec-head\"><strong>" + esc(r.name) + "</strong>" +
            '<span class="muted small">' +
            (r.weight ? r.weight + "% of exam · " : "") +
            (r.pct === null ? "not tested" : r.pct + "% correct") +
            (r.mastery !== null ? " · " + r.mastery + "% cards mastered" : "") +
            "</span></div>" +
            "<p>" + esc(r.advice) + "</p>" +
            '<div class="rec-actions">' +
            '<a class="btn small" href="' + SH.ui.href(["cert", cert.id, "cards"], { d: r.domain, mode: r.pct === null || (r.mastery !== null && r.mastery < 50) ? "all" : "weak", n: 20 }) + '">Study flashcards</a>' +
            '<a class="btn small" href="' + SH.ui.href(["cert", cert.id, "quiz"], { d: r.domain, src: r.pct === null ? "all" : "missed", n: 10 }) + '">' +
            (r.pct === null ? "Take a quiz" : "Retry missed") + "</a>" +
            "</div></li>"
          );
        })
        .join("") +
      "</ol>"
    );
  }

  // Lifetime per-domain quiz results from saved progress.
  function lifetime(questions, record) {
    var per = {};
    questions.forEach(function (q) {
      var r = record.questions[q.id];
      if (!r) return;
      var d = (per[q.domain] = per[q.domain] || { n: 0, r: 0, topics: {} });
      d.n += r.seen;
      d.r += r.right;
      if (!r.lastCorrect && q.topic) d.topics[q.topic] = (d.topics[q.topic] || 0) + 1;
    });
    return per;
  }

  // Exam-weighted accuracy across attempted domains (null when nothing attempted).
  function weightedScore(cert, perDomain) {
    var num = 0, den = 0;
    cert.domains.forEach(function (d) {
      var x = perDomain[d.id];
      if (!x || !x.n) return;
      var w = d.weight || 1;
      num += (x.r / x.n) * w;
      den += w;
    });
    return den ? Math.round((num / den) * 100) : null;
  }

  SH.grading = {
    target: target,
    bands: bands,
    grade: grade,
    recommend: recommend,
    scaleHtml: scaleHtml,
    recsHtml: recsHtml,
    lifetime: lifetime,
    weightedScore: weightedScore,
  };
})(window);
