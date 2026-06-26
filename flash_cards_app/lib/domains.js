// domains.js — shared constants for the SAA-C03 Flashcard Game.
//
// DOM-free, dual-mode module: attaches constants to the browser `FC` namespace
// (via window/globalThis) and also exposes them through `module.exports` so the
// pure logic modules can be unit-tested under Node's built-in `node:test`.
// No build step, no dependencies, no network. (Design D4; Requirements 2.2, 7.6, 9.1)

(function (root) {
  root.FC = root.FC || {};

  // The four official SAA-C03 exam domains, in canonical order. (Req 2.2)
  root.FC.DOMAINS = [
    "Design Secure Architectures",
    "Design Resilient Architectures",
    "Design High-Performing Architectures",
    "Design Cost-Optimized Architectures",
  ];

  // Leitner review intervals in days, keyed by box number 1..5. (Req 7.6)
  root.FC.BOX_INTERVAL_DAYS = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 16 };

  // localStorage key for persisted Progress_State. (Req 9.1)
  root.FC.STORAGE_KEY = "saa-c03-flashcards/progress/v1";

  // Schema version stamped into persisted Progress_State for forward migration.
  root.FC.PROGRESS_SCHEMA_VERSION = 1;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      DOMAINS: root.FC.DOMAINS,
      BOX_INTERVAL_DAYS: root.FC.BOX_INTERVAL_DAYS,
      STORAGE_KEY: root.FC.STORAGE_KEY,
      PROGRESS_SCHEMA_VERSION: root.FC.PROGRESS_SCHEMA_VERSION,
    };
  }
})(typeof window !== "undefined" ? window : globalThis);
