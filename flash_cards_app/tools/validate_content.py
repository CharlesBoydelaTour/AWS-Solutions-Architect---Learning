#!/usr/bin/env python3
"""validate_content.py — check every certification content file against the catalog.

Usage (from flash_cards_app/):
    python3 tools/validate_content.py            # summary table + problems
    python3 tools/validate_content.py --strict   # also fail on warnings

Checks, per certification in data/catalog.js (entries with status "planned" are skipped):
  * the content file exists and registers the matching id
  * its body parses as JSON
  * cards: non-empty front/back, a known domain id
  * typed questions (type: "input"): a non-empty accepted answer (or list)
  * multiple-choice questions: prompt, >= 2 distinct non-empty options, answer index/indices in range,
    a known domain id, an explanation (warning), "Choose N" wording for multi-answer (warning)
  * ids are unique (explicit ids and the ids the app derives from text)
  * every domain has at least one card and one question (warning)

Exits non-zero when any error is found.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def fnv1a_base36(text):
    """Mirror of StudyHub.util.hash (FNV-1a over UTF-16 code units, base36)."""
    h = 0x811C9DC5
    data = text.encode("utf-16-le")
    for i in range(0, len(data), 2):
        h ^= data[i] | (data[i + 1] << 8)
        h = (h * 0x01000193) & 0xFFFFFFFF
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    out = ""
    while True:
        h, r = divmod(h, 36)
        out = digits[r] + out
        if h == 0:
            return out


def load_catalog():
    src = open(os.path.join(ROOT, "data", "catalog.js"), encoding="utf-8").read()
    start = src.index("SH.catalog = ") + len("SH.catalog = ")
    end = src.rindex("};") + 1
    body = "\n".join(l for l in src[start:end].splitlines() if not l.strip().startswith("//"))
    body = re.sub(r'([{,]\s*)([A-Za-z_]\w*)\s*:', r'\1"\2":', body)
    body = re.sub(r',(\s*[}\]])', r'\1', body)
    return json.loads(body)


def load_content(path, cert_id):
    src = open(path, encoding="utf-8").read()
    m = re.search(r'StudyHub\.library\.register\(\s*"([^"]+)"\s*,', src)
    if not m:
        raise ValueError("no StudyHub.library.register(...) call found")
    if m.group(1) != cert_id:
        raise ValueError('registers "%s" but the catalog expects "%s"' % (m.group(1), cert_id))
    body = src[m.end(): src.rindex(")")]
    return json.loads(body)


def nonempty(v):
    return isinstance(v, str) and v.strip() != ""


def validate(cert):
    errors, warnings = [], []
    if cert.get("status") == "planned" or not cert.get("file"):
        return {"errors": [], "warnings": [], "cards": 0, "questions": 0, "typed": 0, "planned": True}
    path = os.path.join(ROOT, cert["file"])
    if not os.path.exists(path):
        return {"errors": ["missing file " + cert["file"]], "warnings": [], "cards": 0, "questions": 0, "typed": 0}
    try:
        content = load_content(path, cert["id"])
    except Exception as exc:  # noqa: BLE001 — report any parse problem
        return {"errors": ["%s: %s" % (cert["file"], exc)], "warnings": [], "cards": 0, "questions": 0, "typed": 0}

    domains = {d["id"]: {"cards": 0, "questions": 0} for d in cert["domains"]}
    seen = set()

    def check_id(kind, item, text, label):
        ident = item.get("id") if nonempty(item.get("id")) else "%s-%s-%s" % (kind, item.get("domain"), fnv1a_base36(text))
        if ident in seen:
            errors.append("%s duplicate id %s" % (label, ident))
        seen.add(ident)

    for i, c in enumerate(content.get("cards", []), 1):
        label = "card #%d" % i
        if not (nonempty(c.get("front")) and nonempty(c.get("back"))):
            errors.append(label + " missing front/back")
            continue
        if c.get("domain") not in domains:
            errors.append("%s unknown domain %r" % (label, c.get("domain")))
            continue
        domains[c["domain"]]["cards"] += 1
        check_id("c", c, c["front"], label)

    typed = 0
    for i, q in enumerate(content.get("questions", []), 1):
        label = "question #%d" % i
        if not nonempty(q.get("prompt")):
            errors.append(label + " missing prompt")
            continue
        if q.get("domain") not in domains:
            errors.append("%s unknown domain %r" % (label, q.get("domain")))
            continue
        if not nonempty(q.get("explanation")):
            warnings.append(label + " has no explanation")

        if q.get("type") == "input":
            ans = q.get("answer")
            accepted = ans if isinstance(ans, list) else [ans]
            if not accepted or not all(nonempty(a) for a in accepted):
                errors.append(label + " (typed) needs a non-empty answer or list of answers")
                continue
            typed += 1
            domains[q["domain"]]["questions"] += 1
            check_id("q", q, q["prompt"] + (q.get("code") or ""), label)
            continue

        opts = q.get("options")
        if not (isinstance(opts, list) and len(opts) >= 2 and all(nonempty(o) for o in opts)):
            errors.append(label + " needs >= 2 non-empty options")
            continue
        if len(set(o.strip() for o in opts)) != len(opts):  # case matters (identifiers)
            errors.append(label + " has duplicate options")
        ans = q.get("answer")
        answers = ans if isinstance(ans, list) else [ans]
        if not answers or not all(isinstance(a, int) and not isinstance(a, bool) and 0 <= a < len(opts) for a in answers):
            errors.append("%s answer %r out of range" % (label, ans))
            continue
        if len(set(answers)) != len(answers):
            errors.append(label + " repeats an answer index")
        if len(answers) > 1 and "choose" not in q["prompt"].lower():
            warnings.append(label + " has multiple answers but no 'Choose N' wording")
        domains[q["domain"]]["questions"] += 1
        check_id("q", q, q["prompt"], label)

    for d, n in domains.items():
        if not n["cards"]:
            warnings.append("domain %s has no cards" % d)
        if not n["questions"]:
            warnings.append("domain %s has no questions" % d)

    return {
        "errors": errors,
        "warnings": warnings,
        "cards": len(content.get("cards", [])),
        "questions": len(content.get("questions", [])),
        "typed": typed,
    }


def main():
    strict = "--strict" in sys.argv
    catalog = load_catalog()
    ids = [c["id"] for c in catalog["certs"]]
    total_errors = total_warnings = 0
    if len(ids) != len(set(ids)):
        print("ERROR: duplicate certification ids in catalog")
        total_errors += 1

    print("%-24s %6s %10s %6s  %s" % ("certification", "cards", "questions", "typed", "status"))
    print("-" * 68)
    sum_c = sum_q = sum_t = 0
    for cert in catalog["certs"]:
        r = validate(cert)
        sum_c += r["cards"]
        sum_q += r["questions"]
        sum_t += r["typed"]
        status = "coming soon" if r.get("planned") else "ok" if not r["errors"] and not r["warnings"] else "%d error(s), %d warning(s)" % (len(r["errors"]), len(r["warnings"]))
        print("%-24s %6d %10d %6d  %s" % (cert["id"], r["cards"], r["questions"], r["typed"], status))
        for e in r["errors"]:
            print("    ERROR   " + e)
        for w in r["warnings"]:
            print("    warning " + w)
        total_errors += len(r["errors"])
        total_warnings += len(r["warnings"])
    print("-" * 68)
    print("%-24s %6d %10d %6d" % ("total", sum_c, sum_q, sum_t))

    if total_errors or (strict and total_warnings):
        sys.exit(1)


if __name__ == "__main__":
    main()
