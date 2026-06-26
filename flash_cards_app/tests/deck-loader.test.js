// deck-loader.test.js — unit tests for lib/deck-loader.js
//
// Uses Node's built-in test runner (`node:test`) and assertion library
// (`node:assert`) — zero external dependencies. Run from the workspace root:
//   node --test flash_cards_app/tests/deck-loader.test.js
//
// Covers: valid load, each validation rule (missing/whitespace fields,
// invalid domain), dedupe, domain-incomplete detection, and empty/garbage
// input. (Validates: Requirements 2.6, 3.3, 3.4, 3.5, 3.7)

const test = require("node:test");
const assert = require("node:assert");

const DeckLoader = require("../lib/deck-loader.js");
const FC = require("../lib/domains.js");

const DOMAINS = FC.DOMAINS;

// --- helpers ---------------------------------------------------------------

// Build a single valid card; override any field via `overrides`.
function makeCard(overrides) {
  return Object.assign(
    {
      id: "card-id",
      front: "What is the prompt?",
      back: "This is the answer.",
      domain: DOMAINS[0],
      topic: "Some topic",
      source: "notes/example.md",
    },
    overrides || {},
  );
}

// Build a minimal valid deck with exactly one card per official domain, so
// DeckLoader completeness passes (Req 2.6). Used as the "valid load" subject
// and as a base for negative cases.
function makeFourDomainDeck() {
  return DOMAINS.map(function (domain, i) {
    return makeCard({
      id: "card-" + i,
      front: "Front for " + domain,
      back: "Back for " + domain,
      domain: domain,
      topic: "Topic " + i,
      source: "notes/" + i + ".md",
    });
  });
}

// Find the first issue with the given code, or undefined.
function issueWithCode(issues, code) {
  return issues.find(function (it) {
    return it.code === code;
  });
}

// Count issues with the given code.
function countCode(issues, code) {
  return issues.filter(function (it) {
    return it.code === code;
  }).length;
}

// --- valid load ------------------------------------------------------------

test("valid 4-domain deck loads with ok:true and all four domains covered", function () {
  const raw = makeFourDomainDeck();
  const result = DeckLoader.load(raw);

  assert.strictEqual(result.ok, true, "ok should be true for a complete deck");
  assert.strictEqual(result.deck.length, 4, "all four valid cards retained");
  assert.strictEqual(
    result.domainsCovered.length,
    4,
    "domainsCovered should list all four domains",
  );
  assert.deepStrictEqual(
    result.domainsCovered.slice().sort(),
    DOMAINS.slice().sort(),
    "domainsCovered should equal the official domains",
  );
  // No error-level issues for a clean, complete deck.
  const errors = result.issues.filter(function (it) {
    return it.level === "error";
  });
  assert.strictEqual(errors.length, 0, "no error issues for a valid deck");
});

test("valid load normalizes cards to the full Card shape with defaults", function () {
  const raw = makeFourDomainDeck();
  const result = DeckLoader.load(raw);
  const card = result.deck[0];

  // Defaults applied: tags -> [], priority -> false.
  assert.deepStrictEqual(card.tags, [], "tags defaults to empty array");
  assert.strictEqual(card.priority, false, "priority defaults to false");
  // Required fields preserved.
  assert.strictEqual(card.domain, DOMAINS[0]);
  assert.ok(card.front.length > 0 && card.back.length > 0);
  assert.strictEqual(card.source, "notes/0.md");
});

test("valid load trims whitespace around text fields", function () {
  const raw = makeFourDomainDeck();
  raw[0].front = "  padded front  ";
  raw[0].topic = "  padded topic  ";
  const result = DeckLoader.load(raw);
  const card = result.deck[0];

  assert.strictEqual(card.front, "padded front", "front is trimmed");
  assert.strictEqual(card.topic, "padded topic", "topic is trimmed");
});

// --- validation rule: missing / whitespace-only required fields (Req 3.4) --

["front", "back", "domain", "topic"].forEach(function (field) {
  test(
    "missing " + field + " excludes the card with a MISSING_FIELD issue naming the field (Req 3.4)",
    function () {
      const raw = makeFourDomainDeck();
      // Add a fifth card that is invalid because `field` is absent. Use a domain
      // already covered so the only failure is the missing field itself (unless
      // the missing field IS the domain, handled below).
      const bad = makeCard({ id: "bad-card", domain: DOMAINS[0] });
      delete bad[field];
      raw.push(bad);

      const result = DeckLoader.load(raw);

      // The bad card is excluded; the four valid cards remain.
      assert.strictEqual(result.deck.length, 4, "bad card excluded");
      const missing = issueWithCode(result.issues, "MISSING_FIELD");
      assert.ok(missing, "a MISSING_FIELD issue is reported");
      assert.strictEqual(missing.level, "warning", "MISSING_FIELD is a warning");
      assert.match(
        missing.message,
        new RegExp(field),
        "message names the missing field",
      );
    },
  );

  test(
    "whitespace-only " + field + " excludes the card with a MISSING_FIELD issue (Req 3.4)",
    function () {
      const raw = makeFourDomainDeck();
      const bad = makeCard({ id: "ws-card", domain: DOMAINS[0] });
      bad[field] = "   \t  ";
      raw.push(bad);

      const result = DeckLoader.load(raw);

      assert.strictEqual(result.deck.length, 4, "whitespace-only card excluded");
      const missing = issueWithCode(result.issues, "MISSING_FIELD");
      assert.ok(missing, "a MISSING_FIELD issue is reported");
      assert.match(
        missing.message,
        new RegExp(field),
        "message names the offending field",
      );
    },
  );
});

test("a non-object entry is excluded as a MISSING_FIELD issue", function () {
  const raw = makeFourDomainDeck();
  raw.push("not a card object");
  const result = DeckLoader.load(raw);

  assert.strictEqual(result.deck.length, 4, "non-object entry excluded");
  assert.ok(
    issueWithCode(result.issues, "MISSING_FIELD"),
    "non-object entry reported as MISSING_FIELD",
  );
});

// --- validation rule: invalid domain (Req 3.5) -----------------------------

test("invalid domain excludes the card with an INVALID_DOMAIN issue naming the value (Req 3.5)", function () {
  const raw = makeFourDomainDeck();
  const bad = makeCard({
    id: "wrong-domain",
    domain: "Design Imaginary Architectures",
  });
  raw.push(bad);

  const result = DeckLoader.load(raw);

  assert.strictEqual(result.deck.length, 4, "card with bad domain excluded");
  const invalid = issueWithCode(result.issues, "INVALID_DOMAIN");
  assert.ok(invalid, "an INVALID_DOMAIN issue is reported");
  assert.strictEqual(invalid.level, "warning", "INVALID_DOMAIN is a warning");
  assert.match(
    invalid.message,
    /Design Imaginary Architectures/,
    "message names the invalid domain value",
  );
  // Issue references the offending card.
  assert.ok(invalid.card, "issue carries the offending card reference");
  assert.strictEqual(invalid.card.id, "wrong-domain");
});

// --- dedupe (Req 3.7) ------------------------------------------------------

test("duplicate front+back+domain+topic collapses to the first occurrence with a DUPLICATE_DROPPED issue (Req 3.7)", function () {
  const raw = makeFourDomainDeck();
  // A second card identical in front+back+domain+topic to the first, but with a
  // different id/source — these are NOT part of identity, so it is a duplicate.
  const dup = makeCard({
    id: "different-id",
    front: raw[0].front,
    back: raw[0].back,
    domain: raw[0].domain,
    topic: raw[0].topic,
    source: "notes/somewhere-else.md",
  });
  raw.push(dup);

  const result = DeckLoader.load(raw);

  assert.strictEqual(result.deck.length, 4, "duplicate dropped, four remain");
  // The kept card is the first occurrence (its id preserved).
  const kept = result.deck.find(function (c) {
    return c.front === raw[0].front && c.domain === raw[0].domain;
  });
  assert.strictEqual(kept.id, "card-0", "first occurrence retained");
  const dropped = issueWithCode(result.issues, "DUPLICATE_DROPPED");
  assert.ok(dropped, "a DUPLICATE_DROPPED issue is reported");
  assert.strictEqual(dropped.level, "warning", "DUPLICATE_DROPPED is a warning");
});

test("cards differing only in topic are NOT treated as duplicates", function () {
  const raw = makeFourDomainDeck();
  const notDup = makeCard({
    id: "distinct",
    front: raw[0].front,
    back: raw[0].back,
    domain: raw[0].domain,
    topic: "A genuinely different topic",
  });
  raw.push(notDup);

  const result = DeckLoader.load(raw);

  assert.strictEqual(result.deck.length, 5, "distinct topic keeps both cards");
  assert.strictEqual(
    countCode(result.issues, "DUPLICATE_DROPPED"),
    0,
    "no duplicate issue when topic differs",
  );
});

// --- domain-incomplete detection (Req 2.6) ---------------------------------

test("a deck missing one domain yields ok:false with one DOMAIN_INCOMPLETE error for that domain (Req 2.6)", function () {
  const raw = makeFourDomainDeck();
  // Drop the last domain's card, leaving only three domains covered.
  raw.pop();
  const missingDomain = DOMAINS[3];

  const result = DeckLoader.load(raw);

  assert.strictEqual(result.ok, false, "incomplete deck is not ok");
  assert.strictEqual(result.deck.length, 3, "three valid cards remain");
  assert.strictEqual(
    result.domainsCovered.length,
    3,
    "only three domains covered",
  );
  assert.strictEqual(
    countCode(result.issues, "DOMAIN_INCOMPLETE"),
    1,
    "exactly one DOMAIN_INCOMPLETE error for the single missing domain",
  );
  const incomplete = issueWithCode(result.issues, "DOMAIN_INCOMPLETE");
  assert.strictEqual(incomplete.level, "error", "DOMAIN_INCOMPLETE is an error");
  assert.match(
    incomplete.message,
    new RegExp(missingDomain),
    "message names the missing domain",
  );
});

test("a deck missing multiple domains yields one DOMAIN_INCOMPLETE error per missing domain (Req 2.6)", function () {
  // Only the first domain is covered; the other three are missing.
  const raw = [makeCard({ id: "only-one", domain: DOMAINS[0] })];

  const result = DeckLoader.load(raw);

  assert.strictEqual(result.ok, false, "deck missing domains is not ok");
  assert.strictEqual(
    countCode(result.issues, "DOMAIN_INCOMPLETE"),
    3,
    "one DOMAIN_INCOMPLETE error per missing domain",
  );
  // Each missing domain is named by some error message.
  [DOMAINS[1], DOMAINS[2], DOMAINS[3]].forEach(function (domain) {
    const named = result.issues.some(function (it) {
      return it.code === "DOMAIN_INCOMPLETE" && it.message.indexOf(domain) !== -1;
    });
    assert.ok(named, "an error names missing domain: " + domain);
  });
});

// --- empty / garbage input (Req 3.3) ---------------------------------------

[
  ["undefined", undefined],
  ["null", null],
  ["a number", 42],
  ["a string that is not deck text", "totally not a deck"],
  ["a plain object", {}],
].forEach(function (pair) {
  const label = pair[0];
  const value = pair[1];
  test(
    "garbage input (" + label + ") yields ok:false, empty deck, and a DECK_UNREADABLE error (Req 3.3)",
    function () {
      const result = DeckLoader.load(value);

      assert.strictEqual(result.ok, false, "ok is false for garbage input");
      assert.deepStrictEqual(result.deck, [], "deck is empty");
      assert.deepStrictEqual(
        result.domainsCovered,
        [],
        "no domains covered for garbage input",
      );
      const unreadable = issueWithCode(result.issues, "DECK_UNREADABLE");
      assert.ok(unreadable, "a DECK_UNREADABLE issue is reported");
      assert.strictEqual(unreadable.level, "error", "DECK_UNREADABLE is an error");
    },
  );
});

test("an empty array is unreadable-free but reports all four domains missing (Req 2.6 vs 3.3)", function () {
  // An empty array IS a valid array, so it is not DECK_UNREADABLE; instead all
  // four domains are missing, so ok:false with four DOMAIN_INCOMPLETE errors.
  const result = DeckLoader.load([]);

  assert.strictEqual(result.ok, false, "empty deck is not ok");
  assert.deepStrictEqual(result.deck, [], "deck is empty");
  assert.strictEqual(
    countCode(result.issues, "DECK_UNREADABLE"),
    0,
    "empty array is not DECK_UNREADABLE",
  );
  assert.strictEqual(
    countCode(result.issues, "DOMAIN_INCOMPLETE"),
    4,
    "all four domains reported missing",
  );
});

// --- Property 4: Dedupe stability (Req 3.7) --------------------------------
//
// Loading is idempotent on duplicates: a deck containing duplicate cards loads
// to the same Deck as the same deck with the duplicates already removed.
// Implemented as a randomized loop with an inline generator (no external
// library). All helpers are kept local to the test to avoid clashing with
// other module-scope declarations in this file.
//
// **Validates: Requirements 3.7**

test("Property 4 (dedupe stability): a deck with duplicates loads to the same Deck as the pre-deduped deck (Req 3.7)", function () {
  const ITERATIONS = 200;

  // Deterministic PRNG (mulberry32) so any failure is reproducible.
  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Deep clone a card so duplicate entries are distinct objects with identical
  // content (a real deck.js could repeat a card with the same identity).
  function cloneCard(card) {
    return {
      id: card.id,
      front: card.front,
      back: card.back,
      domain: card.domain,
      topic: card.topic,
      tags: card.tags.slice(),
      source: card.source,
      priority: card.priority,
    };
  }

  // Project to the identity-and-content fields the property compares on.
  function project(card) {
    return {
      id: card.id,
      front: card.front,
      back: card.back,
      domain: card.domain,
      topic: card.topic,
      tags: card.tags,
      source: card.source,
    };
  }

  function projectDeck(deck) {
    return deck.map(project);
  }

  for (let iter = 0; iter < ITERATIONS; iter++) {
    const rng = makeRng(iter + 1);

    // 1. Base list of UNIQUE valid cards. Cycling the domain guarantees all
    //    four official domains are covered (count >= 4 -> ok:true). The index
    //    in `front` makes every front+back+domain+topic identity unique.
    const count = 4 + Math.floor(rng() * 9); // 4..12 unique cards
    const base = [];
    for (let i = 0; i < count; i++) {
      const tagCount = Math.floor(rng() * 3); // 0..2 tags
      const tags = [];
      for (let t = 0; t < tagCount; t++) tags.push("tag-" + Math.floor(rng() * 5));
      base.push({
        id: "base-" + i,
        front: "Front prompt #" + i,
        back: "Back answer #" + i,
        domain: DOMAINS[i % DOMAINS.length],
        topic: "Topic " + (i % 3) + "-" + i,
        tags: tags,
        source: "notes/" + i + ".md",
        priority: rng() < 0.5,
      });
    }

    // 2. "With duplicates" version. Walk the base list in order; after emitting
    //    each base card, optionally append exact copies of an ALREADY-EMITTED
    //    card. Emitting copies only after their first occurrence keeps the
    //    first-occurrence order identical to the base order, so dedupe yields
    //    the base deck in the base order.
    const withDups = [];
    let inserted = 0;
    for (let i = 0; i < base.length; i++) {
      withDups.push(cloneCard(base[i]));
      const dupCount = Math.floor(rng() * 3); // 0..2 duplicates
      for (let k = 0; k < dupCount; k++) {
        const idx = Math.floor(rng() * (i + 1)); // an already-emitted card
        withDups.push(cloneCard(base[idx]));
        inserted++;
      }
    }
    // Ensure the dedupe path is always exercised for this iteration.
    if (inserted === 0) {
      withDups.push(cloneCard(base[0]));
      inserted++;
    }

    // 3. The pre-deduped deck is the base list (first occurrences only).
    const deduped = base.map(cloneCard);

    // Sanity: the duplicate-bearing deck really is longer.
    assert.ok(
      withDups.length > deduped.length,
      "iter " + iter + ": expected duplicates to make the deck longer",
    );

    const fromDups = DeckLoader.load(withDups);
    const fromClean = DeckLoader.load(deduped);

    // Both decks cover all four domains, so both load cleanly.
    assert.strictEqual(fromDups.ok, true, "iter " + iter + ": withDups ok");
    assert.strictEqual(fromClean.ok, true, "iter " + iter + ": deduped ok");

    // The property: same cards, same order, equal on
    // id/front/back/domain/topic/tags/source.
    assert.deepStrictEqual(
      projectDeck(fromDups.deck),
      projectDeck(fromClean.deck),
      "iter " + iter + ": duplicated deck must load to the same Deck as the pre-deduped deck",
    );
    assert.strictEqual(
      fromDups.deck.length,
      base.length,
      "iter " + iter + ": all duplicates collapsed to the unique base cards",
    );
  }
});

// ===========================================================================
// Property test — Property 1: Deck round-trip
//
// FOR ALL valid decks `d`, `DeckLoader.load(DeckLoader.serialize(d)).deck`
// equals `d`: the same cards in the same order, where card equality compares
// `id`, `front`, `back`, `domain`, `topic`, `tags`, and `source`.
// (Design Correctness Property 1)
//
// Validates: Requirements 3.6
//
// Implemented as a randomized loop with a small INLINE deck generator (no
// external property-testing library). A seeded PRNG (mulberry32) makes any
// failing case reproducible: the failing seed is printed in the assertion
// message so it can be replayed deterministically.
// ===========================================================================

// Deterministic PRNG so a failing iteration can be reproduced from its seed.
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick(rng, arr) {
  return arr[randInt(rng, 0, arr.length - 1)];
}

// A pool of already-trimmed "words" with no leading/trailing whitespace.
// Includes characters that exercise JSON escaping (quotes, backslash, colon,
// braces, unicode/emoji) so serialization round-trips faithfully. Deliberately
// excludes "[" and "]" so the array-literal slicing in deserialize is robust.
const WORDS = [
  "alpha",
  "bravo",
  "charlie",
  "S3",
  "EC2",
  "VPC",
  "encryption",
  "at-rest",
  "route-table",
  "multi-AZ",
  "RTO",
  "CIDR",
  "cache",
  "colon:value",
  "brace{}",
  'say"hi',
  "back\\slash",
  "unicode-é",
  "emoji-🚀",
];

// A non-empty phrase (1-3 words joined by single spaces). Because the words
// carry no edge whitespace and are space-joined, the phrase is already trimmed,
// so DeckLoader's trim() is a no-op and equality is preserved.
function phrase(rng) {
  const n = randInt(rng, 1, 3);
  const parts = [];
  for (let k = 0; k < n; k++) parts.push(pick(rng, WORDS));
  return parts.join(" ");
}

// Optional tags array (always an array, possibly empty) so the generated card
// already matches the normalized shape (load defaults missing tags to []).
function genTags(rng) {
  const n = randInt(rng, 0, 3);
  const tags = [];
  for (let k = 0; k < n; k++) tags.push(pick(rng, WORDS));
  return tags;
}

// Generate one already-normalized, valid card. The `front` is prefixed with the
// card's deck index so every card's front is unique within the deck — this
// keeps the dedupe identity (front+back+domain+topic) unique so load() drops
// nothing (Req 3.7), isolating this test to the round-trip property (Req 3.6).
function genCard(rng, index) {
  const card = {
    id: "id-" + index + "-" + pick(rng, WORDS),
    front: "f" + index + " " + phrase(rng),
    back: phrase(rng),
    domain: pick(rng, DOMAINS),
    topic: phrase(rng),
    tags: genTags(rng),
    source: "notes/" + pick(rng, WORDS) + ".md",
  };
  // priority is not part of card equality, but include it sometimes to exercise
  // serialization of the full card shape.
  if (rng() < 0.5) card.priority = rng() < 0.5;
  return card;
}

// Generate a deck of 0..8 already-normalized, valid, dedupe-free cards.
function genDeck(rng) {
  const n = randInt(rng, 0, 8);
  const deck = [];
  for (let i = 0; i < n; i++) deck.push(genCard(rng, i));
  return deck;
}

// Project a card down to the seven fields card equality compares.
function project(card) {
  return {
    id: card.id,
    front: card.front,
    back: card.back,
    domain: card.domain,
    topic: card.topic,
    tags: card.tags,
    source: card.source,
  };
}

test("Property 1: deck round-trip — load(serialize(d)).deck equals d (Validates: Requirements 3.6)", function () {
  const ITERATIONS = 300;
  // Fresh random base seed each run for broad coverage; the per-iteration seed
  // is printed on failure so the exact deck can be reproduced.
  const baseSeed = (Math.random() * 0xffffffff) >>> 0;

  for (let iter = 0; iter < ITERATIONS; iter++) {
    const seed = (baseSeed + iter) >>> 0;
    const rng = makeRng(seed);
    const deck = genDeck(rng);

    // load accepts the canonical deck.js text produced by serialize.
    const result = DeckLoader.load(DeckLoader.serialize(deck));

    // Every generated card is valid and unique, so none are dropped.
    assert.strictEqual(
      result.deck.length,
      deck.length,
      "seed " + seed + ": expected no cards to be dropped",
    );

    // Same cards, same order, equal on the seven compared fields.
    assert.deepStrictEqual(
      result.deck.map(project),
      deck.map(project),
      "seed " + seed + ": round-trip mismatch (load(serialize(d)).deck !== d)",
    );
  }
});
