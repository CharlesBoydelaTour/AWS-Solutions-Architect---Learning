#!/usr/bin/env python3
"""seed_deck.py - dev-time generator that derives deck.js from the Knowledge_Base.

This is an OPTIONAL development-time helper (design Open Question 1). It is NOT
shipped to, and NOT used by, the runtime: the browser game loads a hand-editable
`deck.js` (which assigns `window.FlashcardDeck = [...]`). `deck.js` is the source
of truth. This script is a convenience alternative that parses the workspace
Markdown knowledge base and emits a deck.js-format file you can then hand-edit.

What it parses (workspace root, relative paths):
  * exam-guide/in-scope-services-glossary.md  - service tables
      (Service | What it is | Exam relevance) -> one card per service.
  * exam-guide/domain-{1,2,3,4}-*.md          - each file's H1 names exactly one
      of the four official SAA-C03 domains; "## Task X.Y" headings + the
      "Knowledge of" checklists become cards. These guarantee per-domain
      coverage. Any 2-column "keyword -> answer" cheat-sheet tables in the
      domain files also become cards (domain taken from the file).
  * notes/*.md                                - "Keyword | Answer" /
      "Scenario | Answer" cheat-sheet tables -> one card per row; the domain is
      inferred from the row content with a per-file fallback.

Card shape emitted (matches lib/deck-loader.js canonical form):
  { id, front, back, domain, topic, tags, source, priority }
  - id       : stable kebab-case identifier
  - domain   : one of the four official SAA-C03 domains (see OFFICIAL_DOMAINS)
  - topic    : non-empty subject label
  - source   : workspace-relative path to the originating .md file
  - priority : True when the card matches a documented weak area
               (Domain 4 cost; data security; CIDR math; S3 storage classes;
                EBS volume types; ElastiCache vs MemoryDB; cost tooling).

Completeness & safety checks (Requirements 2.6 / 2.7, Design D5):
  - Four-domain completeness: the script FAILS (non-zero exit) with a clear
    message if it produced zero cards for any of the four official domains.
  - Empty/missing source directories: the script FAILS (non-zero exit) if
    `exam-guide/` or `notes/` is missing or contains no readable Markdown,
    naming the offending directory.

Safe-by-default output:
  To avoid clobbering the hand-authored `flash_cards_app/deck.js` (authored by
  task 11.1), this script writes to `flash_cards_app/deck.generated.js` by
  DEFAULT. It refuses to overwrite ANY existing output file unless you pass
  `--force`. Use `--output PATH` to choose a different destination.

Usage (run from the workspace root):
  python3 flash_cards_app/tools/seed_deck.py                 # -> flash_cards_app/deck.generated.js
  python3 flash_cards_app/tools/seed_deck.py --output /tmp/deck.generated.js
  python3 flash_cards_app/tools/seed_deck.py --output flash_cards_app/deck.js --force
  python3 flash_cards_app/tools/seed_deck.py --help

Standard library only - no third-party dependencies, no network access.
"""

import argparse
import json
import os
import re
import sys

# The four official SAA-C03 domains, EXACTLY as the runtime expects them
# (mirrors flash_cards_app/lib/domains.js -> FC.DOMAINS). Order is canonical.
OFFICIAL_DOMAINS = [
    "Design Secure Architectures",
    "Design Resilient Architectures",
    "Design High-Performing Architectures",
    "Design Cost-Optimized Architectures",
]

# Canonical sorted key order used by lib/deck-loader.js serialize(); emitting
# keys in this order keeps the generated deck.js round-trippable + hand-editable.
CANONICAL_KEYS = ["back", "domain", "front", "id", "priority", "source", "tags", "topic"]

DEFAULT_EXAM_GUIDE_DIR = "exam-guide"
DEFAULT_NOTES_DIR = "notes"
DEFAULT_OUTPUT = os.path.join("flash_cards_app", "deck.generated.js")

# Map a glossary "## Category" heading to a default domain. Completeness does
# not depend on this being perfect (the domain files anchor coverage); it just
# lands service cards in a sensible domain.
CATEGORY_DOMAIN = {
    "analytics": "Design High-Performing Architectures",
    "application integration": "Design Resilient Architectures",
    "aws cost management": "Design Cost-Optimized Architectures",
    "cost management": "Design Cost-Optimized Architectures",
    "compute": "Design High-Performing Architectures",
    "containers": "Design High-Performing Architectures",
    "database": "Design High-Performing Architectures",
    "developer tools": "Design High-Performing Architectures",
    "front-end web and mobile": "Design High-Performing Architectures",
    "machine learning": "Design High-Performing Architectures",
    "management and governance": "Design Secure Architectures",
    "media services": "Design High-Performing Architectures",
    "migration and transfer": "Design Resilient Architectures",
    "networking and content delivery": "Design High-Performing Architectures",
    "security, identity, and compliance": "Design Secure Architectures",
    "serverless": "Design High-Performing Architectures",
    "storage": "Design High-Performing Architectures",
}

# Keyword groups used to infer a domain from free text when no stronger signal
# exists (notes cheat-sheets). Checked in this order; first hit wins.
DOMAIN_INFERENCE = [
    ("Design Cost-Optimized Architectures", [
        "cost", "cheapest", "lowest cost", "savings plan", "budget", "spot ",
        "reserved instance", "cost-effective", "cost effective", "egress",
    ]),
    ("Design Secure Architectures", [
        "encrypt", "kms", "iam", "security", "waf", "shield", "guardduty",
        "secrets manager", " acm", "macie", "firewall", "ddos", "cloudhsm",
        "compliance", "audit",
    ]),
    ("Design Resilient Architectures", [
        "multi-az", "failover", "backup", "disaster", "read replica", "replica",
        "decouple", "queue", " sqs", " sns", "highly available", "fault",
        "resilien", "snapshot",
    ]),
]

# Documented weak areas (design Open Question 3 + questions-log). A card whose
# domain/topic/tags/text matches any group is flagged priority:true.
PRIORITY_KEYWORD_GROUPS = {
    "domain-4-cost": [
        "cost explorer", "budgets", "cost and usage", "savings plan",
        "cost allocation", "nat gateway", "data transfer cost", "spot ",
        "cost-effective", "cost effective", "cheapest", "lowest cost",
    ],
    "data-security": [
        "kms", " acm ", "secrets manager", "cloudhsm", "macie",
        "data security", "encryption at rest", "encrypt",
    ],
    "cidr-math": ["cidr", "subnet mask", "/24", "/16", "ip range"],
    "s3-storage-classes": [
        "storage class", "glacier", "intelligent-tiering", "standard-ia",
        "one zone-ia", "deep archive",
    ],
    "ebs-types": [
        "gp3", "gp2", "io2", "io1", "st1", "sc1", "ebs volume", "provisioned iops",
    ],
    "elasticache-vs-memorydb": ["elasticache", "memorydb"],
}


# --------------------------------------------------------------------------- #
# Text helpers
# --------------------------------------------------------------------------- #

_LINK_RE = re.compile(r"\[([^\]]+)\]\([^)]*\)")
_CHECKBOX_RE = re.compile(r"\[[ xX]\]")
_NON_ASCII_RE = re.compile(r"[^\x09\x0a\x20-\x7e]")
_WS_RE = re.compile(r"\s+")


def clean_inline(text):
    """Strip Markdown decoration, links, checkboxes, emoji; collapse whitespace."""
    if not text:
        return ""
    text = _LINK_RE.sub(r"\1", text)          # [label](url) -> label
    text = _CHECKBOX_RE.sub("", text)          # drop "[ ]" / "[x]"
    text = text.replace("`", "")
    text = text.replace("**", "").replace("__", "")
    text = text.replace("*", "").replace("_", "")
    text = _NON_ASCII_RE.sub(" ", text)        # drop emoji / arrows / box-drawing
    text = _WS_RE.sub(" ", text)
    return text.strip(" -|")


def slugify(text, maxlen=64):
    """Lower-case kebab-case slug suitable for a stable card id."""
    text = _NON_ASCII_RE.sub("", text or "").lower()
    text = re.sub(r"[^a-z0-9]+", "-", text)
    text = re.sub(r"-{2,}", "-", text).strip("-")
    if len(text) > maxlen:
        text = text[:maxlen].rstrip("-")
    return text or "card"


def is_table_row(line):
    return line.lstrip().startswith("|")


def is_separator_row(line):
    s = line.strip()
    return bool(s) and ("-" in s) and re.match(r"^\|?[\s:|-]+\|?$", s) is not None


def split_table_row(line):
    s = line.strip()
    if s.startswith("|"):
        s = s[1:]
    if s.endswith("|"):
        s = s[:-1]
    return [clean_inline(cell) for cell in s.split("|")]


def strip_heading_decoration(title):
    """Clean a heading: drop trailing '(mock ...)' notes and emoji markers."""
    title = clean_inline(title)
    title = re.sub(r"\([^)]*mock[^)]*\)", "", title, flags=re.IGNORECASE)
    title = re.sub(r"\s{2,}", " ", title)
    return title.strip(" -:")


def first_sentence_clip(text, limit=320):
    text = text.strip()
    if len(text) <= limit:
        return text
    clipped = text[:limit].rsplit(" ", 1)[0]
    return clipped.rstrip(" ,;") + "..."


# --------------------------------------------------------------------------- #
# Domain / priority inference
# --------------------------------------------------------------------------- #

def infer_domain(text, fallback):
    haystack = (text or "").lower()
    for domain, keywords in DOMAIN_INFERENCE:
        for kw in keywords:
            if kw in haystack:
                return domain
    return fallback


def is_priority(domain, *texts):
    """A card is a priority review item if it touches a documented weak area."""
    if domain == "Design Cost-Optimized Architectures":
        return True
    haystack = " ".join(t for t in texts if t).lower()
    haystack = " " + haystack + " "
    for keywords in PRIORITY_KEYWORD_GROUPS.values():
        for kw in keywords:
            if kw in haystack:
                return True
    return False


# --------------------------------------------------------------------------- #
# Card builder
# --------------------------------------------------------------------------- #

class DeckBuilder:
    """Collects normalized cards and assigns stable, unique kebab-case ids."""

    def __init__(self):
        self.cards = []
        self._used_ids = set()

    def add(self, id_hint, front, back, domain, topic, tags, source):
        front = clean_inline(front) if front else ""
        back = first_sentence_clip(clean_inline(back)) if back else ""
        topic = clean_inline(topic) if topic else ""
        if not front or not back or not topic:
            return  # skip incomplete cards; the runtime loader would reject them
        if domain not in OFFICIAL_DOMAINS:
            return

        card_id = self._unique_id(id_hint or front)
        norm_tags = []
        for tag in tags or []:
            tag = clean_inline(tag)
            if tag and tag not in norm_tags:
                norm_tags.append(tag)

        self.cards.append({
            "id": card_id,
            "front": front,
            "back": back,
            "domain": domain,
            "topic": topic,
            "tags": norm_tags,
            "source": source.replace(os.sep, "/"),
            "priority": bool(is_priority(domain, front, back, topic, " ".join(norm_tags))),
        })

    def _unique_id(self, hint):
        base = slugify(hint)
        candidate = base
        n = 2
        while candidate in self._used_ids:
            candidate = "{}-{}".format(base, n)
            n += 1
        self._used_ids.add(candidate)
        return candidate


# --------------------------------------------------------------------------- #
# Source parsers
# --------------------------------------------------------------------------- #

def parse_glossary(rel_path, text, builder):
    """Service tables: Service | What it is | Exam relevance -> cards."""
    lines = text.split("\n")
    category = None
    i = 0
    n = len(lines)
    while i < n:
        line = lines[i]
        m = re.match(r"^##\s+(.*)$", line)
        if m and not line.startswith("###"):
            category = clean_inline(m.group(1)).lower()
            i += 1
            continue
        if is_table_row(line) and i + 1 < n and is_separator_row(lines[i + 1]):
            header = [h.lower() for h in split_table_row(line)]
            if "service" in header and any("what it is" in h for h in header):
                rel_idx = next((k for k, h in enumerate(header) if "relevance" in h), 2)
                j = i + 2
                while j < n and is_table_row(lines[j]):
                    cells = split_table_row(lines[j])
                    if len(cells) >= 3 and cells[0]:
                        service = cells[0]
                        definition = cells[1]
                        relevance = cells[rel_idx] if rel_idx < len(cells) else cells[2]
                        domain = CATEGORY_DOMAIN.get(
                            category, "Design High-Performing Architectures")
                        # Strong category signals stay; otherwise refine by text.
                        if category not in CATEGORY_DOMAIN:
                            domain = infer_domain(
                                service + " " + definition + " " + relevance, domain)
                        back = definition
                        if relevance:
                            back = "{} Exam relevance: {}".format(
                                definition.rstrip(". "), relevance)
                        builder.add(
                            id_hint="svc-" + service,
                            front="What is {} and when is it the exam answer?".format(service),
                            back=back,
                            domain=domain,
                            topic=service,
                            tags=[clean_inline(category).title(), service],
                            source=rel_path,
                        )
                    j += 1
                i = j
                continue
        i += 1


def _domain_from_heading(h1):
    for domain in OFFICIAL_DOMAINS:
        if domain.lower() in h1.lower():
            return domain
    return None


def parse_domain_file(rel_path, text, builder):
    """Domain files: H1 -> official domain; Task headings + checklists -> cards.

    Also emits cards for any 2-column keyword cheat-sheet tables, using the
    file's domain. These cards anchor four-domain completeness (Design D5).
    """
    lines = text.split("\n")
    h1 = ""
    for line in lines:
        m = re.match(r"^#\s+(.*)$", line)
        if m:
            h1 = m.group(1)
            break
    domain = _domain_from_heading(h1)
    if domain is None:
        return  # not a recognizable domain file; skip

    n = len(lines)
    i = 0
    current_task = None       # (number, title)
    current_subsection = None  # e.g. "knowledge of" / "skills in"
    knowledge = []

    def flush_task():
        if current_task and knowledge:
            num, title = current_task
            areas = "; ".join(knowledge[:8])
            builder.add(
                id_hint="task-{}-knowledge".format(num.replace(".", "-")),
                front="SAA-C03 {} - Task {} ({}): what knowledge areas must you cover?".format(
                    domain, num, title),
                back="Key knowledge areas: {}.".format(areas),
                domain=domain,
                topic=title or ("Task " + num),
                tags=["Task " + num, "Knowledge"],
                source=rel_path,
            )

    while i < n:
        line = lines[i]

        task_m = re.match(r"^##\s+Task\s+([\d.]+)\s*:?\s*(.*)$", line)
        if task_m:
            flush_task()
            current_task = (task_m.group(1), strip_heading_decoration(task_m.group(2)))
            current_subsection = None
            knowledge = []
            i += 1
            continue

        if re.match(r"^##\s+", line):  # left the task section
            flush_task()
            current_task = None
            current_subsection = None
            knowledge = []
            i += 1
            continue

        sub_m = re.match(r"^###\s+(.*)$", line)
        if sub_m:
            current_subsection = clean_inline(sub_m.group(1)).lower()
            i += 1
            continue

        if current_task and current_subsection == "knowledge of":
            item = clean_inline(line)
            if line.lstrip().startswith(("-", "*")) and item:
                knowledge.append(item)

        # Cheat-sheet tables inside domain files (e.g. Domain 4 cost keywords).
        if is_table_row(line) and i + 1 < n and is_separator_row(lines[i + 1]):
            header = split_table_row(line)
            if len(header) == 2 and _looks_like_keyword_table(header):
                topic = current_task[1] if current_task else strip_heading_decoration(h1)
                i = _emit_keyword_table(lines, i + 2, header, rel_path, builder,
                                        topic, fixed_domain=domain)
                continue

        i += 1

    flush_task()


def _looks_like_keyword_table(header):
    left = header[0].lower()
    return ("keyword" in left) or ("scenario" in left) or left == ""


def _emit_keyword_table(lines, start, header, rel_path, builder, topic, fixed_domain=None):
    """Emit one card per row of a 2-column keyword/answer table. Returns next idx."""
    n = len(lines)
    j = start
    answer_label = header[1] if len(header) > 1 and header[1] else "answer"
    while j < n and is_table_row(lines[j]):
        cells = split_table_row(lines[j])
        if len(cells) >= 2 and cells[0] and cells[1]:
            keyword, answer = cells[0], cells[1]
            domain = fixed_domain or infer_domain(
                keyword + " " + answer + " " + topic,
                "Design High-Performing Architectures")
            builder.add(
                id_hint="kw-" + keyword,
                front='Exam scenario: "{}" - which {}?'.format(
                    keyword.rstrip(" .?"), answer_label.lower()),
                back=answer,
                domain=domain,
                topic=topic,
                tags=[topic],
                source=rel_path,
            )
        j += 1
    return j


def parse_notes(rel_path, text, builder):
    """Notes cheat-sheets: 'Keyword | Answer' / 'Scenario | Answer' tables."""
    file_fallback = _notes_file_domain(rel_path)
    lines = text.split("\n")
    n = len(lines)
    i = 0
    current_topic = None
    while i < n:
        line = lines[i]
        h = re.match(r"^#{2,4}\s+(.*)$", line)
        if h:
            current_topic = strip_heading_decoration(h.group(1))
            i += 1
            continue
        if is_table_row(line) and i + 1 < n and is_separator_row(lines[i + 1]):
            header = split_table_row(line)
            if len(header) == 2 and _looks_like_keyword_table(header) and header[0]:
                topic = current_topic or "AWS exam keywords"
                i = _emit_keyword_table_inferred(
                    lines, i + 2, header, rel_path, builder, topic, file_fallback)
                continue
        i += 1


def _emit_keyword_table_inferred(lines, start, header, rel_path, builder, topic, fallback):
    n = len(lines)
    j = start
    answer_label = header[1] if len(header) > 1 and header[1] else "answer"
    while j < n and is_table_row(lines[j]):
        cells = split_table_row(lines[j])
        if len(cells) >= 2 and cells[0] and cells[1]:
            keyword, answer = cells[0], cells[1]
            domain = infer_domain(keyword + " " + answer + " " + topic, fallback)
            builder.add(
                id_hint="note-" + topic + "-" + keyword,
                front='Exam keyword: "{}" - which {}?'.format(
                    keyword.rstrip(" .?"), answer_label.lower()),
                back=answer,
                domain=domain,
                topic=topic,
                tags=[topic],
                source=rel_path,
            )
        j += 1
    return j


def _notes_file_domain(rel_path):
    name = os.path.basename(rel_path).lower()
    if "security" in name:
        return "Design Secure Architectures"
    if "resilience" in name or "disaster" in name:
        return "Design Resilient Architectures"
    return "Design High-Performing Architectures"


# --------------------------------------------------------------------------- #
# Filesystem
# --------------------------------------------------------------------------- #

def read_markdown_dir(dir_path):
    """Return [(abs_path, text)] for every non-empty .md file, sorted by name."""
    out = []
    if not os.path.isdir(dir_path):
        return out
    for name in sorted(os.listdir(dir_path)):
        if not name.lower().endswith(".md"):
            continue
        full = os.path.join(dir_path, name)
        if not os.path.isfile(full):
            continue
        try:
            with open(full, "r", encoding="utf-8") as fh:
                text = fh.read()
        except (OSError, UnicodeDecodeError):
            continue
        if text.strip():
            out.append((full, text))
    return out


def check_source_dir(dir_path, label):
    """Return an error string if the dir is missing or has no readable Markdown."""
    if not os.path.isdir(dir_path):
        return "source directory not found: {} ({})".format(dir_path, label)
    if not read_markdown_dir(dir_path):
        return "no readable Markdown files in directory: {} ({})".format(dir_path, label)
    return None


# --------------------------------------------------------------------------- #
# Serialization (mirrors lib/deck-loader.js serialize() canonical form)
# --------------------------------------------------------------------------- #

def serialize_card(card):
    ordered = {key: card[key] for key in CANONICAL_KEYS}
    return json.dumps(ordered, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def serialize_deck(cards):
    header = (
        "// deck.generated.js - GENERATED by tools/seed_deck.py from the\n"
        "// Knowledge_Base Markdown. Safe to hand-edit; this assignment is the\n"
        "// runtime source of truth once copied to deck.js.\n"
    )
    if not cards:
        return header + "window.FlashcardDeck = " + "[];\n"
    body = ",\n".join("  " + serialize_card(card) for card in cards)
    return header + "window.FlashcardDeck = " + "[\n" + body + "\n];\n"


# --------------------------------------------------------------------------- #
# Main
# --------------------------------------------------------------------------- #

def build_parser():
    parser = argparse.ArgumentParser(
        prog="seed_deck.py",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        description=(
            "Dev-time generator: parse exam-guide/ and notes/ Markdown into a\n"
            "deck.js-format file (window.FlashcardDeck = [...]).\n\n"
            "OPTIONAL helper - the runtime uses a hand-editable deck.js as the\n"
            "source of truth. To avoid clobbering it, output defaults to\n"
            "flash_cards_app/deck.generated.js and existing files are never\n"
            "overwritten without --force."
        ),
    )
    parser.add_argument("--root", default=".",
                        help="Workspace root containing exam-guide/ and notes/ (default: .)")
    parser.add_argument("--exam-guide", default=None,
                        help="Exam-guide dir, relative to --root (default: exam-guide)")
    parser.add_argument("--notes", default=None,
                        help="Notes dir, relative to --root (default: notes)")
    parser.add_argument("--output", default=None,
                        help="Output path, relative to --root unless absolute "
                             "(default: flash_cards_app/deck.generated.js)")
    parser.add_argument("--force", action="store_true",
                        help="Overwrite the output file if it already exists")
    return parser


def main(argv=None):
    args = build_parser().parse_args(argv)

    root = os.path.abspath(args.root)
    exam_guide_dir = os.path.join(root, args.exam_guide or DEFAULT_EXAM_GUIDE_DIR)
    notes_dir = os.path.join(root, args.notes or DEFAULT_NOTES_DIR)

    out_arg = args.output or DEFAULT_OUTPUT
    output_path = out_arg if os.path.isabs(out_arg) else os.path.join(root, out_arg)

    # --- Req 2.7: empty / missing source directories ---------------------- #
    errors = []
    for dir_path, label in ((exam_guide_dir, "exam-guide"), (notes_dir, "notes")):
        err = check_source_dir(dir_path, label)
        if err:
            errors.append(err)
    if errors:
        sys.stderr.write("ERROR: cannot build deck from the Knowledge_Base:\n")
        for err in errors:
            sys.stderr.write("  - {}\n".format(err))
        return 2

    builder = DeckBuilder()

    # Parse exam-guide files: glossary tables + the four domain files.
    for full, text in read_markdown_dir(exam_guide_dir):
        rel = os.path.relpath(full, root)
        name = os.path.basename(full).lower()
        if "glossary" in name:
            parse_glossary(rel, text, builder)
        elif name.startswith("domain-"):
            parse_domain_file(rel, text, builder)
        else:
            # README and any other exam-guide files: harvest keyword tables only.
            parse_notes(rel, text, builder)

    # Parse notes cheat-sheet tables.
    for full, text in read_markdown_dir(notes_dir):
        rel = os.path.relpath(full, root)
        parse_notes(rel, text, builder)

    cards = builder.cards

    # --- Req 2.6 / Design D5: four-domain completeness (Markdown level) ---- #
    counts = {domain: 0 for domain in OFFICIAL_DOMAINS}
    for card in cards:
        counts[card["domain"]] += 1
    missing = [domain for domain in OFFICIAL_DOMAINS if counts[domain] == 0]
    if missing:
        sys.stderr.write(
            "ERROR: four-domain completeness check failed - the Knowledge_Base "
            "produced no cards for:\n")
        for domain in missing:
            sys.stderr.write('  - "{}"\n'.format(domain))
        sys.stderr.write(
            "No deck was written. Add content for the missing domain(s) and retry.\n")
        return 2

    # --- Safe write (never clobber without --force) ----------------------- #
    if os.path.exists(output_path) and not args.force:
        sys.stderr.write(
            "ERROR: refusing to overwrite existing file: {}\n".format(output_path))
        sys.stderr.write("Pass --force to overwrite, or choose another --output path.\n")
        return 3

    out_dir = os.path.dirname(output_path)
    if out_dir and not os.path.isdir(out_dir):
        os.makedirs(out_dir, exist_ok=True)

    with open(output_path, "w", encoding="utf-8") as fh:
        fh.write(serialize_deck(cards))

    # --- Summary ---------------------------------------------------------- #
    priority_count = sum(1 for c in cards if c["priority"])
    sys.stdout.write("Wrote {} cards to {}\n".format(len(cards), output_path))
    sys.stdout.write("Cards per domain:\n")
    for domain in OFFICIAL_DOMAINS:
        sys.stdout.write("  {:>4}  {}\n".format(counts[domain], domain))
    sys.stdout.write("Priority (weak-area) cards: {}\n".format(priority_count))
    return 0


if __name__ == "__main__":
    sys.exit(main())
