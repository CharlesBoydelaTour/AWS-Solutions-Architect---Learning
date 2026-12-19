# Study Hub — Certification Flashcards & Practice Questions

Free, offline study app for cloud, networking, programming and security certifications. Plain HTML/CSS/JavaScript: no build step, no server, no dependencies. Open `flash_cards_app/index.html` in any modern browser; it also works from `file://`.

## Features

- **Certification library:** the landing page lists every course grouped by track (AWS, Networking, Programming & AI, Security), with search and vendor filters. Click a tile to open that course.
- **Flashcards with spaced repetition:** a Leitner schedule (boxes 1–5) brings missed cards back sooner. You can study due cards, weak cards, priority cards or the whole deck, filtered by domain.
- **Practice questions:**
  - Multiple choice, including "choose TWO" questions.
  - Typed questions for CLI and programming courses, where you write the command or code yourself (IOS, NX-OS, FortiOS, AWS CLI, Python, Java, Go, Rust, C++ and more).
  - Typed answers are matched leniently (whitespace, quote style, trailing semicolons), and you can count an answer that was right but worded differently.
  - Command-line PBQs (nmap, tcpdump, tshark, Zeek, Volatility, YARA, dig, Splunk SPL, PowerShell…) can accept flags and arguments in any order, so `nmap -p- -sV host` and `nmap -sV -p- host` are both right.
- **Exam mode:** a timed, exam-length quiz.
- **Grading and study advice:**
  - Each quiz is graded on a four-band scale: Needs work, Borderline, On track, Exam ready.
  - The scale is set by the course's target score.
  - The app recommends what to study next, ranked by domain weight and how far you are below target, with links to the matching flashcards and a retry of the questions you missed.
  - Each course page has a running "Exam readiness" panel.
- **Generate a deck from exam objectives:** upload the official objectives PDF, text or Markdown file for any exam (A+, Security+, a vendor exam guide…), paste the text, or give a link. The app finds the domains (with weights), objectives, listed items and acronym list, then builds:
  - flashcards for each objective, each listed item and each acronym;
  - multiple-choice questions ("Which objective covers…?", "Which of these is listed under…?", "Which domain…?", acronym meanings);
  - typed recall questions.

  Questions are built from the document's outline, so they test where things belong and what each objective lists. Open the deck editor afterwards to add your own explanations. This runs entirely in the browser. Encrypted or scanned PDFs can't be read: copy the text and paste it instead.
- **Custom decks:** create your own decks with sections (optionally weighted), flashcards (including code-formatted backs), multiple-choice questions (choose one or several) and type-the-answer questions. Bulk-add cards from `front | back` lines. Decks are saved in your browser, appear under **My Decks** on the home page, use the same spaced repetition, quizzes and grading as the built-in courses, and can be exported or imported as `.deck.json` files.
- **Progress:** saved in your browser (localStorage). Export and import it as JSON from the home page.
- **Light and dark themes**, keyboard shortcuts, and layouts that work on phones and desktops.

## Courses

| Track | Courses |
|-------|---------|
| AWS | Cloud Practitioner, AI Practitioner, Solutions Architect Associate, Developer, CloudOps Engineer, Data Engineer, ML Engineer, Solutions Architect Professional, DevOps Engineer Pro, Generative AI Developer Pro, Advanced Networking, Security Specialty |
| Networking | Cisco CCNA, CCNP ENCOR, CCNP DCCOR, CCNP Security (SCOR, also listed under Security) · CompTIA Network+ · Fortinet FCA FortiGate Operator, FCP FortiGate Administrator |
| Programming & AI | Python, Java SE 21, Go, Rust, C++20 · Algorithms & Data Structures · Anthropic Academy: Claude API, Model Context Protocol, Claude Code |
| Security | CompTIA Security+, CySA+, PenTest+, SecAI+ · Security Blue Team BTL1 · HTB CDSA · Cisco CCNP Security (SCOR) · *Coming soon:* HTB CPTS, CWEE, CAPE |

"Coming soon" courses are listed with their exam domains but have no built-in cards or questions yet. Their pages link to the deck generator, so you can build a deck from the official objectives document. Developers can also add built-in content (see *Adding content*).

## Project layout

```
flash_cards_app/
  index.html              App shell
  assets/styles.css       Design system (light/dark, vendor accents)
  js/                     util, scheduler, store, library, decks, objectives, pdftext, ui, grading, views/*, app (hash router)
  data/catalog.js         Every course: metadata, exam facts, domains and weights
  data/certs/<id>.js      Cards and questions for one course (lazy-loaded)
  tools/validate_content.py   Content checker
clean_notes/              SAA-C03 study notes by domain
```

## Adding content

1. Add or edit an entry in `data/catalog.js`. Give it `file: "data/certs/<id>.js"`, its `domains` (with optional `weight`), and `exam`. Use `exam.target` to set the readiness target percentage; otherwise it's derived from `passing`.
2. Create `data/certs/<id>.js`:

```js
StudyHub.library.register("<id>", {
  "cards": [
    {"domain": "basics", "topic": "Topic", "front": "Question?", "back": "Answer.", "priority": true, "code": false}
  ],
  "questions": [
    {"domain": "basics", "topic": "Topic", "prompt": "Which…?", "options": ["A", "B", "C", "D"], "answer": 1, "explanation": "Why."},
    {"domain": "basics", "type": "input", "topic": "CLI", "prompt": "Type the command that…", "answer": ["accepted one", "accepted two"], "code": "optional snippet with ____", "multiline": false, "caseSensitive": false, "explanation": "Why."}
  ]
});
```

   - Multiple choice: `answer` is an option index; an array of indices makes it a "choose N" question.
   - Typed: `answer` is a string or a list of accepted strings.
   - Add `"anyOrder": true` to a typed command question to accept its flags and arguments in any order. The first word must be the command, a leading `sudo` is ignored, and a quoted string counts as one word.

3. Run the validator:

```
python3 tools/validate_content.py          # add --strict to fail on warnings
```

## Notes

- Content is for exam preparation and isn't affiliated with or endorsed by any certification vendor. Exam facts change, so check the official exam guides.
- Readiness bands are practice guides, not official scaled scores.

## License

Personal study materials. Use freely for your own exam prep.
