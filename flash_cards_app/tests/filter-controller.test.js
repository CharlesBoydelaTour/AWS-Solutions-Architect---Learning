// filter-controller.test.js — unit tests for FC.FilterController (Task 6.2).
//
// Runs under Node's built-in test runner with zero external dependencies:
//   node --test flash_cards_app/tests/filter-controller.test.js
//
// Covers (Requirements 6.1–6.7, 6.9):
//   - single-type filters (domain-only, topic-only)
//   - "no selection means all" for each filter type
//   - priority-only behavior (true vs false)
//   - combined AND across domain + topic + priority
//   - per-domain counts (all four domains, including zeros; respects the
//     active topic/priority filters but NOT the domain filter)
//   - Set and Array inputs behave identically

const test = require("node:test");
const assert = require("node:assert/strict");

const FilterController = require("../lib/filter-controller.js");
const { DOMAINS } = require("../lib/domains.js");

// --- Domain shorthands (canonical order from FC.DOMAINS) --------------------
const [D_SECURE, D_RESILIENT, D_PERF, D_COST] = DOMAINS;

// --- Test deck: spans all four domains, multiple topics, mixed priority -----
// Card shape mirrors the runtime Card model (only the fields FilterController
// inspects matter here: domain, topic, priority).
const DECK = [
  { id: "c1", domain: D_SECURE, topic: "IAM", priority: true },
  { id: "c2", domain: D_SECURE, topic: "Encryption", priority: false },
  { id: "c3", domain: D_RESILIENT, topic: "Multi-AZ", priority: true },
  { id: "c4", domain: D_RESILIENT, topic: "Backups", priority: false },
  { id: "c5", domain: D_PERF, topic: "Caching", priority: false },
  { id: "c6", domain: D_COST, topic: "S3 storage classes", priority: true },
  { id: "c7", domain: D_COST, topic: "S3 storage classes", priority: false },
];

// Helper: collect ids from a list of cards (preserving order).
function ids(cards) {
  return cards.map((c) => c.id);
}

// =============================================================================
// Single-type filters (Req 6.1, 6.3)
// =============================================================================

test("apply: domain-only selection returns only cards in that domain (Req 6.1)", () => {
  const result = FilterController.apply(DECK, { domains: [D_SECURE] });
  assert.deepEqual(ids(result), ["c1", "c2"]);
  for (const card of result) {
    assert.equal(card.domain, D_SECURE);
  }
});

test("apply: domain-only with multiple domains returns the union of those domains (Req 6.1)", () => {
  const result = FilterController.apply(DECK, { domains: [D_SECURE, D_COST] });
  assert.deepEqual(ids(result), ["c1", "c2", "c6", "c7"]);
});

test("apply: topic-only selection returns only cards in that topic (Req 6.3)", () => {
  const result = FilterController.apply(DECK, { topics: ["S3 storage classes"] });
  assert.deepEqual(ids(result), ["c6", "c7"]);
  for (const card of result) {
    assert.equal(card.topic, "S3 storage classes");
  }
});

// =============================================================================
// "No selection means all" (Req 6.2, 6.4)
// =============================================================================

test("apply: empty selection object returns the entire deck (Req 6.2, 6.4)", () => {
  const result = FilterController.apply(DECK, {});
  assert.deepEqual(ids(result), ids(DECK));
});

test("apply: undefined selection returns the entire deck (Req 6.2, 6.4)", () => {
  const result = FilterController.apply(DECK, undefined);
  assert.deepEqual(ids(result), ids(DECK));
});

test("apply: empty/undefined domains imposes no domain constraint (Req 6.2)", () => {
  const emptyArray = FilterController.apply(DECK, { domains: [] });
  const emptySet = FilterController.apply(DECK, { domains: new Set() });
  const undef = FilterController.apply(DECK, { domains: undefined });
  assert.deepEqual(ids(emptyArray), ids(DECK));
  assert.deepEqual(ids(emptySet), ids(DECK));
  assert.deepEqual(ids(undef), ids(DECK));
});

test("apply: empty/undefined topics imposes no topic constraint (Req 6.4)", () => {
  const emptyArray = FilterController.apply(DECK, { topics: [] });
  const emptySet = FilterController.apply(DECK, { topics: new Set() });
  const undef = FilterController.apply(DECK, { topics: undefined });
  assert.deepEqual(ids(emptyArray), ids(DECK));
  assert.deepEqual(ids(emptySet), ids(DECK));
  assert.deepEqual(ids(undef), ids(DECK));
});

// =============================================================================
// Priority-only (Req 6.5, 6.6)
// =============================================================================

test("apply: priorityOnly:true returns only priority cards (Req 6.5)", () => {
  const result = FilterController.apply(DECK, { priorityOnly: true });
  assert.deepEqual(ids(result), ["c1", "c3", "c6"]);
  for (const card of result) {
    assert.equal(card.priority, true);
  }
});

test("apply: priorityOnly:false includes both priority and non-priority cards (Req 6.6)", () => {
  const result = FilterController.apply(DECK, { priorityOnly: false });
  assert.deepEqual(ids(result), ids(DECK));
  // The result spans both priority states.
  assert.ok(result.some((c) => c.priority === true));
  assert.ok(result.some((c) => c.priority === false));
});

test("apply: omitting priorityOnly is treated the same as false (Req 6.6)", () => {
  const result = FilterController.apply(DECK, {});
  assert.deepEqual(ids(result), ids(DECK));
});

// =============================================================================
// Combined AND across filter types (Req 6.7)
// =============================================================================

test("apply: domain + topic + priority active simultaneously returns only cards matching all (Req 6.7)", () => {
  const result = FilterController.apply(DECK, {
    domains: [D_COST],
    topics: ["S3 storage classes"],
    priorityOnly: true,
  });
  assert.deepEqual(ids(result), ["c6"]);
  const [only] = result;
  assert.equal(only.domain, D_COST);
  assert.equal(only.topic, "S3 storage classes");
  assert.equal(only.priority, true);
});

test("apply: combined filters with no common match return an empty result (Req 6.7)", () => {
  // Secure domain has no "S3 storage classes" topic -> intersection is empty.
  const result = FilterController.apply(DECK, {
    domains: [D_SECURE],
    topics: ["S3 storage classes"],
  });
  assert.deepEqual(result, []);
});

test("apply: domain + priority intersection excludes non-priority cards in the domain (Req 6.7)", () => {
  const result = FilterController.apply(DECK, {
    domains: [D_COST],
    priorityOnly: true,
  });
  // D_COST has c6 (priority) and c7 (non-priority); only c6 survives.
  assert.deepEqual(ids(result), ["c6"]);
});

// =============================================================================
// Domain counts (Req 6.9)
// =============================================================================

test("domainCounts: returns a count for each of the four domains with no active filters (Req 6.9)", () => {
  const counts = FilterController.domainCounts(DECK, {});
  // Every official domain present as a key.
  assert.deepEqual(Object.keys(counts).sort(), [...DOMAINS].sort());
  assert.equal(counts[D_SECURE], 2);
  assert.equal(counts[D_RESILIENT], 2);
  assert.equal(counts[D_PERF], 1);
  assert.equal(counts[D_COST], 2);
});

test("domainCounts: includes domains with a count of zero (Req 6.9)", () => {
  // Topic filter matches only D_COST cards -> the other three domains are zero.
  const counts = FilterController.domainCounts(DECK, {
    topics: ["S3 storage classes"],
  });
  assert.deepEqual(Object.keys(counts).sort(), [...DOMAINS].sort());
  assert.equal(counts[D_SECURE], 0);
  assert.equal(counts[D_RESILIENT], 0);
  assert.equal(counts[D_PERF], 0);
  assert.equal(counts[D_COST], 2);
});

test("domainCounts: respects the active priority filter (Req 6.9)", () => {
  const counts = FilterController.domainCounts(DECK, { priorityOnly: true });
  // Priority cards: c1 (Secure), c3 (Resilient), c6 (Cost).
  assert.equal(counts[D_SECURE], 1);
  assert.equal(counts[D_RESILIENT], 1);
  assert.equal(counts[D_PERF], 0);
  assert.equal(counts[D_COST], 1);
});

test("domainCounts: respects topic AND priority filters together (Req 6.9)", () => {
  const counts = FilterController.domainCounts(DECK, {
    topics: ["S3 storage classes"],
    priorityOnly: true,
  });
  // Only c6 is both "S3 storage classes" and priority.
  assert.equal(counts[D_COST], 1);
  assert.equal(counts[D_SECURE], 0);
  assert.equal(counts[D_RESILIENT], 0);
  assert.equal(counts[D_PERF], 0);
});

test("domainCounts: ignores any domain selection (counts every domain regardless) (Req 6.9)", () => {
  const baseline = FilterController.domainCounts(DECK, {});
  // Passing a domains selection must NOT narrow the per-domain counts.
  const withDomainFilter = FilterController.domainCounts(DECK, {
    domains: [D_SECURE],
  });
  assert.deepEqual(withDomainFilter, baseline);
});

// =============================================================================
// Set vs Array input equivalence (both must behave identically)
// =============================================================================

test("apply: Set and Array domain inputs produce identical results", () => {
  const asArray = FilterController.apply(DECK, { domains: [D_SECURE, D_COST] });
  const asSet = FilterController.apply(DECK, {
    domains: new Set([D_SECURE, D_COST]),
  });
  assert.deepEqual(ids(asSet), ids(asArray));
});

test("apply: Set and Array topic inputs produce identical results", () => {
  const asArray = FilterController.apply(DECK, {
    topics: ["IAM", "S3 storage classes"],
  });
  const asSet = FilterController.apply(DECK, {
    topics: new Set(["IAM", "S3 storage classes"]),
  });
  assert.deepEqual(ids(asSet), ids(asArray));
});

test("apply: Set and Array inputs combined with priority produce identical results", () => {
  const asArray = FilterController.apply(DECK, {
    domains: [D_COST],
    topics: ["S3 storage classes"],
    priorityOnly: true,
  });
  const asSet = FilterController.apply(DECK, {
    domains: new Set([D_COST]),
    topics: new Set(["S3 storage classes"]),
    priorityOnly: true,
  });
  assert.deepEqual(ids(asSet), ids(asArray));
});

test("domainCounts: Set and Array topic inputs produce identical counts", () => {
  const asArray = FilterController.domainCounts(DECK, {
    topics: ["S3 storage classes"],
  });
  const asSet = FilterController.domainCounts(DECK, {
    topics: new Set(["S3 storage classes"]),
  });
  assert.deepEqual(asSet, asArray);
});

// =============================================================================
// Property 7: Filter soundness (property-based test, Task 6.3)
//
// **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7**
//
// For random decks and random filter selections, EVERY card returned by
// `apply()` must satisfy all active filters simultaneously (logical AND):
//   (domains empty  OR card.domain in domains)  AND
//   (topics  empty  OR card.topic  in topics)   AND
//   (priorityOnly false OR card.priority === true)
//
// A complementary completeness check strengthens the property: every card that
// is NOT in the result must fail at least one active filter — so the filter
// neither admits a non-matching card (soundness) nor drops a matching one.
//
// Implemented as a randomized loop with a tiny deterministic PRNG (no external
// library). The seed for each iteration is reported in failure messages so any
// counterexample is reproducible.
// =============================================================================

// Deterministic PRNG (mulberry32): seeded so failing iterations are reproducible.
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A possibly-empty random subset of `arr` (each element included with p=0.5),
// preserving the original order. An empty subset exercises the "no constraint"
// path for that filter type (Req 6.2, 6.4, 6.6).
function randomSubset(arr, rand) {
  return arr.filter(() => rand() < 0.5);
}

test("property: every card in apply() satisfies all active filters; excluded cards fail at least one (Property 7)", () => {
  // A pool of topics larger than the deck's domain set so topic selections can
  // be partial, empty, or match nothing.
  const TOPIC_POOL = [
    "IAM",
    "Encryption",
    "Multi-AZ",
    "Backups",
    "Caching",
    "S3 storage classes",
    "VPC design",
    "Lambda",
  ];
  const ITERATIONS = 300;

  for (let iter = 0; iter < ITERATIONS; iter++) {
    // Distinct, stable seed per iteration -> reproducible counterexamples.
    const seed = ((iter + 1) * 2654435761) | 0;
    const rand = mulberry32(seed);
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];

    // --- Generate a random deck (0..14 cards) -------------------------------
    const deckSize = Math.floor(rand() * 15);
    const deck = [];
    for (let i = 0; i < deckSize; i++) {
      deck.push({
        id: "c" + i, // unique within this deck
        domain: pick(DOMAINS),
        topic: pick(TOPIC_POOL),
        priority: rand() < 0.5,
      });
    }

    // --- Generate a random filter selection ---------------------------------
    // Each type may be empty (= no constraint). Randomly use Set or Array form
    // to exercise both accepted input shapes.
    const domainSel = randomSubset(DOMAINS, rand);
    const topicSel = randomSubset(TOPIC_POOL, rand);
    const priorityOnly = rand() < 0.5;

    const selection = {
      domains: rand() < 0.5 ? new Set(domainSel) : domainSel,
      topics: rand() < 0.5 ? new Set(topicSel) : topicSel,
      priorityOnly,
    };

    const result = FilterController.apply(deck, selection);

    const domainActive = domainSel.length > 0;
    const topicActive = topicSel.length > 0;
    const ctx =
      `seed=${seed} deckSize=${deckSize} ` +
      `domains=${JSON.stringify(domainSel)} topics=${JSON.stringify(topicSel)} ` +
      `priorityOnly=${priorityOnly}`;

    // --- Soundness: every returned card matches all active filters at once ---
    for (const card of result) {
      if (domainActive) {
        assert.ok(
          domainSel.includes(card.domain),
          `domain filter violated: ${ctx} card=${JSON.stringify(card)}`
        );
      }
      if (topicActive) {
        assert.ok(
          topicSel.includes(card.topic),
          `topic filter violated: ${ctx} card=${JSON.stringify(card)}`
        );
      }
      if (priorityOnly) {
        assert.equal(
          card.priority,
          true,
          `priority filter violated: ${ctx} card=${JSON.stringify(card)}`
        );
      }
    }

    // --- Completeness: every excluded card fails at least one active filter --
    const resultIds = new Set(result.map((c) => c.id));
    for (const card of deck) {
      if (resultIds.has(card.id)) continue;
      const failsDomain = domainActive && !domainSel.includes(card.domain);
      const failsTopic = topicActive && !topicSel.includes(card.topic);
      const failsPriority = priorityOnly && card.priority !== true;
      assert.ok(
        failsDomain || failsTopic || failsPriority,
        `card was excluded but satisfies all active filters: ${ctx} card=${JSON.stringify(card)}`
      );
    }
  }
});
