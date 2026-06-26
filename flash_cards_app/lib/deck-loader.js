// deck-loader.js — parse, validate, dedupe, and serialize the Deck.
//
// DOM-free, dual-mode module: attaches `FC.DeckLoader` to the browser namespace
// and also exposes the same object through `module.exports` so it can be
// unit-tested under Node's built-in `node:test`. No build step, no
// dependencies, no network. (Design D4; Requirements 2.6, 3.2, 3.3, 3.4, 3.5, 3.7)
//
// Public API:
//   FC.DeckLoader.load(rawDeck)   -> { deck, issues, domainsCovered, ok }
//     `rawDeck` may be the array assigned to `window.FlashcardDeck`, OR the
//     canonical deck.js text produced by `serialize` (so the round-trip
//     property `load(serialize(d)).deck === d` holds — Req 3.6 / Property 1).
//   FC.DeckLoader.serialize(deck) -> string   canonical (sorted-key) deck.js text
//   FC.DeckLoader.deserialize(text) -> Array   recover the array from deck.js text
//
// Issue = { level: "error"|"warning", code, message, card? }
//   code ∈ MISSING_FIELD | INVALID_DOMAIN | DECK_UNREADABLE
//          | DOMAIN_INCOMPLETE | DUPLICATE_DROPPED
//   card? = { id, front }

(function (root) {
  root.FC = root.FC || {};

  // The four string fields every Card must carry, validated in this order.
  // (Req 3.4) — `id` and `source` are normalized but not required by this rule.
  const REQUIRED_TEXT_FIELDS = ["front", "back", "domain", "topic"];

  // Canonical key order for serialization (sorted alphabetically). Emitting
  // keys in a deterministic order makes the deck.js text stable so the
  // round-trip and dedupe-stability properties hold. (Design Properties 1, 4)
  const CANONICAL_KEYS = [
    "back",
    "domain",
    "front",
    "id",
    "priority",
    "source",
    "tags",
    "topic",
  ];

  // Resolve FC.DOMAINS dual-mode: prefer the browser/global namespace (loaded
  // by lib/domains.js before this file), and fall back to `require` under Node
  // so deck-loader.js can be required standalone. Resolved lazily on each call
  // so script load order in the browser never matters. (Design D4)
  function resolveDomains() {
    if (root.FC && Array.isArray(root.FC.DOMAINS) && root.FC.DOMAINS.length) {
      return root.FC.DOMAINS;
    }
    if (typeof require !== "undefined") {
      try {
        const mod = require("./domains.js");
        if (mod && Array.isArray(mod.DOMAINS)) return mod.DOMAINS;
      } catch (e) {
        /* not running under Node, or domains.js not resolvable */
      }
    }
    return [];
  }

  function issue(level, code, message, card) {
    const out = { level: level, code: code, message: message };
    if (card) out.card = { id: card.id, front: card.front };
    return out;
  }

  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  // Coerce a value to a trimmed string, or return "" when it is not a string.
  function trimmedString(value) {
    return typeof value === "string" ? value.trim() : "";
  }

  // A short, human-readable label for a card used in validation messages.
  function cardLabel(rawCard) {
    if (isPlainObject(rawCard)) {
      const id = trimmedString(rawCard.id);
      if (id) return 'card "' + id + '"';
      const front = trimmedString(rawCard.front);
      if (front) {
        const short = front.length > 40 ? front.slice(0, 40) + "…" : front;
        return 'card with front "' + short + '"';
      }
    }
    return "an unnamed card";
  }

  // Normalize a validated card to the full Card shape with defaults applied:
  // trimmed text fields, `tags` defaults to [], `priority` defaults to false.
  // (Design Data Models — Card; Req 3.4 field rules)
  function normalizeCard(rawCard) {
    return {
      id: typeof rawCard.id === "string" ? rawCard.id.trim() : "",
      front: trimmedString(rawCard.front),
      back: trimmedString(rawCard.back),
      domain: trimmedString(rawCard.domain),
      topic: trimmedString(rawCard.topic),
      tags: Array.isArray(rawCard.tags) ? rawCard.tags.slice() : [],
      source: typeof rawCard.source === "string" ? rawCard.source.trim() : "",
      priority: rawCard.priority === true,
    };
  }

  // Identity key for dedupe: identical front+back+domain+topic collapse to the
  // first occurrence. (Req 3.7) Uses a separator unlikely to appear in content.
  function dedupeKey(card) {
    return [card.front, card.back, card.domain, card.topic].join("\u0000");
  }

  // Recover the deck array from canonical deck.js text. Returns the parsed
  // array, or throws if the text cannot be parsed.
  function deserialize(text) {
    const start = text.indexOf("[");
    const end = text.lastIndexOf("]");
    if (start === -1 || end === -1 || end < start) {
      throw new SyntaxError("deck.js text contains no array literal");
    }
    return JSON.parse(text.slice(start, end + 1));
  }

  // load(rawDeck) -> { deck, issues, domainsCovered, ok }
  function load(rawDeck) {
    const issues = [];

    // Accept the canonical deck.js text as well as the raw array, so that
    // load(serialize(d)).deck === d (Req 3.6 / Property 1).
    let entries = rawDeck;
    if (typeof entries === "string") {
      try {
        entries = deserialize(entries);
      } catch (e) {
        entries = undefined;
      }
    }

    // Unreadable deck: not an array. Empty deck + a single error. (Req 3.3)
    if (!Array.isArray(entries)) {
      issues.push(
        issue(
          "error",
          "DECK_UNREADABLE",
          "The deck could not be loaded: deck.js did not define an array of cards.",
        ),
      );
      return { deck: [], issues: issues, domainsCovered: [], ok: false };
    }

    const domains = resolveDomains();
    const deck = [];
    const seen = Object.create(null);

    for (let i = 0; i < entries.length; i++) {
      const rawCard = entries[i];

      // Reject entries that are not objects — treat as a missing-field card.
      if (!isPlainObject(rawCard)) {
        issues.push(
          issue(
            "warning",
            "MISSING_FIELD",
            "Excluded " + cardLabel(rawCard) + ": entry is not a card object.",
          ),
        );
        continue;
      }

      // Validate the four required text fields (front, back, domain, topic).
      // (Req 3.4) Report the first missing/whitespace-only field by name.
      let missingField = null;
      for (let f = 0; f < REQUIRED_TEXT_FIELDS.length; f++) {
        const field = REQUIRED_TEXT_FIELDS[f];
        if (trimmedString(rawCard[field]) === "") {
          missingField = field;
          break;
        }
      }
      if (missingField) {
        issues.push(
          issue(
            "warning",
            "MISSING_FIELD",
            "Excluded " +
              cardLabel(rawCard) +
              ': missing or empty "' +
              missingField +
              '".',
            rawCard,
          ),
        );
        continue;
      }

      // Validate the domain value against the four official domains. (Req 3.5)
      const domainValue = trimmedString(rawCard.domain);
      if (domains.indexOf(domainValue) === -1) {
        issues.push(
          issue(
            "warning",
            "INVALID_DOMAIN",
            "Excluded " +
              cardLabel(rawCard) +
              ': invalid domain "' +
              domainValue +
              '".',
            rawCard,
          ),
        );
        continue;
      }

      const card = normalizeCard(rawCard);

      // Dedupe identical front+back+domain+topic, keeping the first. (Req 3.7)
      const key = dedupeKey(card);
      if (seen[key]) {
        issues.push(
          issue(
            "warning",
            "DUPLICATE_DROPPED",
            "Excluded duplicate " +
              cardLabel(rawCard) +
              ": same front, back, domain, and topic as an earlier card.",
            rawCard,
          ),
        );
        continue;
      }
      seen[key] = true;
      deck.push(card);
    }

    // Compute domainsCovered in canonical domain order. (Req 2.6 support)
    const covered = {};
    for (let d = 0; d < deck.length; d++) covered[deck[d].domain] = true;
    const domainsCovered = domains.filter(function (name) {
      return covered[name] === true;
    });

    // Completeness: every official domain must have at least one valid card.
    // Report an error per missing domain and block session start. (Req 2.6)
    let ok = true;
    for (let m = 0; m < domains.length; m++) {
      if (!covered[domains[m]]) {
        ok = false;
        issues.push(
          issue(
            "error",
            "DOMAIN_INCOMPLETE",
            'The deck has no valid cards for the domain "' +
              domains[m] +
              '". Add at least one card before starting a session.',
          ),
        );
      }
    }

    return {
      deck: deck,
      issues: issues,
      domainsCovered: domainsCovered,
      ok: ok,
    };
  }

  // Emit a single card as canonical sorted-key JSON.
  function serializeCard(rawCard) {
    const card = normalizeCard(rawCard);
    const ordered = {};
    for (let k = 0; k < CANONICAL_KEYS.length; k++) {
      ordered[CANONICAL_KEYS[k]] = card[CANONICAL_KEYS[k]];
    }
    return JSON.stringify(ordered);
  }

  // serialize(deck) -> canonical deck.js text. Object keys and card fields are
  // emitted in sorted order so the output is stable and round-trips through
  // `load`. (Req 3.6 / Property 1; Design Correctness Properties)
  function serialize(deck) {
    const cards = Array.isArray(deck) ? deck : [];
    let body = "";
    if (cards.length) {
      const lines = [];
      for (let i = 0; i < cards.length; i++) {
        lines.push("  " + serializeCard(cards[i]));
      }
      body = "\n" + lines.join(",\n") + "\n";
    }
    return "window.FlashcardDeck = [" + body + "];\n";
  }

  const DeckLoader = {
    load: load,
    serialize: serialize,
    deserialize: deserialize,
  };

  root.FC.DeckLoader = DeckLoader;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = DeckLoader;
  }
})(typeof window !== "undefined" ? window : globalThis);
