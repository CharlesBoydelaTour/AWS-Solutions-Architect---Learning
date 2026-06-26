// filter-controller.js — domain / topic / priority filtering for the SAA-C03
// Flashcard Game.
//
// DOM-free, pure, dual-mode module: attaches `FC.FilterController` to the
// browser `FC` namespace (via window/globalThis) and also exposes it through
// `module.exports` so it can be unit- and property-tested under Node's built-in
// `node:test`. No build step, no dependencies, no network. (Design D4)
//
// Filtering combines the three filter types — domain, topic, and priority — as
// an intersection (logical AND). An empty (or undefined) selection for a type
// means "all" for that type, i.e. no constraint. (Requirements 6.1–6.7)
//
// `domainCounts` reports, for every official domain, how many cards fall in that
// domain while respecting the active topic/priority filters but NOT the domain
// filter itself — so the user always sees per-domain totals. (Requirement 6.9)

(function (root) {
  root.FC = root.FC || {};

  // Resolve the four official domains robustly across environments:
  //   - Browser: `lib/domains.js` ran first and populated `FC.DOMAINS`.
  //   - Node:    require the sibling module (which also exports `DOMAINS`).
  // Resolved lazily at call time so load order never matters.
  function officialDomains() {
    if (root.FC && Array.isArray(root.FC.DOMAINS)) {
      return root.FC.DOMAINS;
    }
    if (typeof module !== "undefined" && module.exports) {
      try {
        var mod = require("./domains.js");
        if (mod && Array.isArray(mod.DOMAINS)) return mod.DOMAINS;
      } catch (e) {
        /* fall through to empty list */
      }
    }
    return [];
  }

  // Normalize a selection (undefined | null | Set | Array | iterable) into a
  // Set. Anything that is not a Set or Array becomes an empty Set, which the
  // callers treat as "no constraint for this type".
  function toSet(selection) {
    if (selection instanceof Set) return selection;
    if (Array.isArray(selection)) return new Set(selection);
    return new Set();
  }

  // True when `card` satisfies all active filters simultaneously. A filter type
  // is "active" only when its set is non-empty (domain/topic) or when
  // `priorityOnly` is true. (Requirements 6.1–6.7)
  function cardMatches(card, domainSet, topicSet, priorityOnly) {
    if (!card || typeof card !== "object") return false;
    if (domainSet.size > 0 && !domainSet.has(card.domain)) return false;
    if (topicSet.size > 0 && !topicSet.has(card.topic)) return false;
    if (priorityOnly && card.priority !== true) return false;
    return true;
  }

  var FilterController = {
    // apply(deck, { domains, topics, priorityOnly }) -> Card[]
    // Returns the cards that satisfy ALL active filters at once. `domains` and
    // `topics` may each be a Set or an Array (or be omitted); `priorityOnly` is
    // a boolean. An empty/omitted selection for a type imposes no constraint.
    apply: function (deck, selection) {
      var cards = Array.isArray(deck) ? deck : [];
      var opts = selection || {};
      var domainSet = toSet(opts.domains);
      var topicSet = toSet(opts.topics);
      var priorityOnly = opts.priorityOnly === true;

      return cards.filter(function (card) {
        return cardMatches(card, domainSet, topicSet, priorityOnly);
      });
    },

    // domainCounts(deck, { topics, priorityOnly }) -> { [domain]: count }
    // Per-domain counts that respect the active topic and priority filters but
    // deliberately ignore any domain selection, so the user sees a count for
    // every domain. Every one of the four official domains is present in the
    // result, including those with a count of zero. (Requirement 6.9)
    domainCounts: function (deck, selection) {
      var cards = Array.isArray(deck) ? deck : [];
      var opts = selection || {};
      var topicSet = toSet(opts.topics);
      var priorityOnly = opts.priorityOnly === true;

      var counts = {};
      var domains = officialDomains();
      for (var i = 0; i < domains.length; i++) {
        counts[domains[i]] = 0;
      }

      for (var j = 0; j < cards.length; j++) {
        var card = cards[j];
        if (!card || typeof card !== "object") continue;
        // Respect topic + priority filters, but NOT the domain filter.
        if (topicSet.size > 0 && !topicSet.has(card.topic)) continue;
        if (priorityOnly && card.priority !== true) continue;
        if (Object.prototype.hasOwnProperty.call(counts, card.domain)) {
          counts[card.domain] += 1;
        }
      }

      return counts;
    },
  };

  root.FC.FilterController = FilterController;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = FilterController;
  }
})(typeof window !== "undefined" ? window : globalThis);
