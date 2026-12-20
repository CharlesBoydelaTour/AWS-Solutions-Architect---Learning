# Study Hub — Certification Flashcards & Practice Questions

Free, offline study app for cloud, networking, programming and security certifications. Plain HTML/CSS/JavaScript: no build step, no server, no dependencies. Open `flash_cards_app/index.html` in any modern browser; it also works from `file://`.

## Features

- **Certification library:** the landing page lists every course grouped by track (AWS, Google Cloud, Networking, Specialty Stacks, Programming & AI, Security), with search and vendor filters. Click a tile to open that course.
- **Flashcards with spaced repetition:** a Leitner schedule (boxes 1–5) brings missed cards back sooner. You can study due cards, weak cards, priority cards or the whole deck, filtered by domain.
- **Practice questions:**
  - Multiple choice, including "choose TWO" questions.
  - Typed questions for CLI and programming courses, where you write the command or code yourself (IOS, NX-OS, FortiOS, AWS CLI, Bash, PowerShell, SQL, KQL, Python, Java, Go, Rust, C++ and more).
  - Typed answers are matched leniently (whitespace, quote style, trailing semicolons), and you can count an answer that was right but worded differently.
  - Command-line PBQs (nmap, tcpdump, tshark, Zeek, Volatility, YARA, dig, Splunk SPL, PowerShell…) can accept flags and arguments in any order, so `nmap -p- -sV host` and `nmap -sV -p- host` are both right.
- **Coding problems:** beginner-to-advanced problems for every programming course, written in an in-app editor and compared with a reference solution and checklist. Each language also has "Internals & Deep Dives" questions that probe how the runtime really works.
- **Network diagrams:** the network architecture course draws topologies in the question itself — "which device goes at **?**", "which protocol runs on this link", "how must these ports be connected".
- **Certification stacks:** CCNP Enterprise, Data Center and Security, and the OSINT Specialist track, are shown as stacks (a core course plus one specialty). Each course page shows the stack's core and specialties with your progress in each.
- **Code Arcade (programming, scripting and query-language courses):** four original games played only by typing code in the course's language (Python, Java, Go, Rust, C++, Bash, PowerShell, SQL, KQL or YAML) — even menus are opened with code. Each language gets its own syntax and helpful error messages (e.g. `CALL hero.walk(2);` in SQL, `$hero.Walk(2)` in PowerShell, `hero | invoke walk(2)` in KQL, `hero.walk: 2` in YAML). WebGPU rendering with a Canvas2D fallback:
  - **Code Racer** — neon pseudo-3D racing; checkpoint questions charge your nitro.
  - **Syntax Quest** — top-down adventure RPG with turn-based battles where spells land only on correct answers.
  - **Byte Tamers** — catch, train and battle code creatures, challenge trainers and the Champion.
  - **Ashen Wilds** — first-person hack-and-slash in a snowy ruined valley: blocking, power attacks, spells, runestones and a boss.
- **Dungeon Tabletop (every course):** a card-driven dungeon crawl run by a Game Master who narrates every scene and can read it aloud (pick a voice, or turn on fast text). Choose a hero (Warrior, Mage, Rogue or Cleric), name them, and descend ten floors of the sunken Archive, choosing doors to monsters, elite foes, mysteries, rest shrines and a merchant, down to the Hollow Lich.
  - **Skill checks** roll a d20 plus your stat against a difficulty. Before each roll the GM asks a course question: answer it right to roll with advantage.
  - **Battles** are played with a deck of ability cards: 3 energy and 5 cards a turn, attack rolls against the foe's armor class, block, healing, poison and burn. You can see the foe's next move. **LORE** cards only reach full power if you answer the course question.
  - Win gold, potions and new cards, remove cards at shrines or the merchant, and face the Brass Oracle's three questions. Your run is saved between floors and your answers count toward the course's quiz stats. Courses without multiple-choice questions use questions built from their flashcards.
- **Celebrations:** confetti and a banner when you pass a course (score at or above its target), reach "Exam ready" in exam mode, complete a certification stack, master a whole deck, ace a flashcard session or level up in the arcade. Passed courses get a 🎓 badge. Confetti is skipped when your system asks for reduced motion.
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
- Page restyled, 
## Screenshots

| Original Look | First Overhaul (Median) | Current Look |
|:---:|:---:|:---:|
| *Original single-exam AWS SAA-C03 flashcard app by CharlesBoydelaTour.* | *Initial multi-certification Cert Study Hub (37 courses, dark theme, custom decks).* | *Latest release with Google Cloud, OSINT & CCNP stacks, topology diagrams, Code Arcade & celebrations.* |
| ![Original AWS SAA-C03 Flashcards](flash_cards_app/assets/screenshots/OldDesign.png) | ![Median Cert Study Hub Look](flash_cards_app/assets/screenshots/NewDesign.png) | ![Current Study Hub Look](docs/CurrentDesign.png) |
<img width="1344" height="756" alt="image" src="https://github.com/user-attachments/assets/bdd52b9e-bff3-471c-bc19-ef89e927d4d5" />


## Courses

| Track | Courses |
|-------|---------|
| AWS | Cloud Practitioner, AI Practitioner, Solutions Architect Associate, Developer, CloudOps Engineer, Data Engineer, ML Engineer, Solutions Architect Professional, DevOps Engineer Pro, Generative AI Developer Pro, Advanced Networking, Security Specialty |
| Google Cloud | Cloud Digital Leader (basics) · Associate Cloud Engineer · Professional Cloud Network Engineer · Professional Cloud Security Engineer |
| Networking | Network Engineering & Architecture (vendor-neutral, with diagrams) · Cisco CCNA, CCNP ENCOR, CCNP DCCOR, CCNP Security (SCOR, also listed under Security) · CompTIA Network+ · Fortinet FCA FortiGate Operator, FCP FortiGate Administrator |
| Specialty Stacks | **OSINT Specialist:** OSINT Investigations core + Threat Intelligence & Infrastructure, Geolocation & Verification, Corporate & Due Diligence, Attack Surface & Exposure · **CCNP Enterprise:** ENCOR core + ENARSI, ENSDWI, ENSLD, ENWLSD, ENWLSI, ENAUTO · **CCNP Data Center:** DCCOR core + DCID, DCIT, DCACI, DCSAN, DCNAUTO · **CCNP Security:** SCOR core + SNCF, SISE, SESA, SWSA, SVPN, SAUTO |
| Programming & AI | Python, Java SE 21, Go, Rust, C++20 (with coding problems, deep dives and the Code Arcade) · Algorithms & Data Structures · Scripting: Bash, PowerShell (with the Code Arcade) · Query & data languages (with the Code Arcade): SQL, KQL (also under Security), YAML · Git & Version Control · Anthropic Academy: Claude API, Model Context Protocol, Claude Code · Anthropic Security & Safety |
| Security | CompTIA Security+, CySA+, PenTest+, SecAI+ · Security Blue Team BTL1 · OSINT Investigations and the four OSINT specialties · Anthropic Security & Safety · KQL · HTB CDSA · Cisco CCNP Security (SCOR) · *Coming soon:* HTB CPTS, CWEE, CAPE |

"Coming soon" courses are listed with their exam domains but have no built-in cards or questions yet. Their pages link to the deck generator, so you can build a deck from the official objectives document. Developers can also add built-in content (see *Adding content*).

## Project layout

```
flash_cards_app/
  index.html              App shell
  assets/styles.css       Design system (light/dark, vendor accents)
  js/                     util, scheduler, store, library, decks, objectives, pdftext, ui, grading, diagram, views/* (incl. tabletop: Dungeon Tabletop), app (hash router)
  js/games/               Code Arcade: gfx (WebGPU + Canvas2D), lang (mini interpreter), kit, race, quest, tamer, vale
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

## Credits

- **Original author and idea:** [CharlesBoydelaTour](https://github.com/CharlesBoydelaTour) — created the original SAA-C03 study kit: the offline spaced-repetition flashcard app and the study notes in `clean_notes/`.
- **Contributor:** [LuiyTheNinja](https://github.com/LuiyTheNinja) (James Cooper) — major changes:
  - Restructured the single-exam app into a multi-certification Study Hub with a course catalog and lazy-loaded content.
  - New UI: light/dark mode toggle, search, vendor filters and navigation by certifying body.
  - Multiple certification tracks: AWS, networking, programming & AI, and security.
  - Grading variants (four readiness bands per exam target) and "what to study next" suggestions based on results.
  - Custom decks (create, edit, import/export) and deck generation from official exam-objective documents.
  - Typed command PBQs with order-insensitive CLI grading for CLI- and tool-focused courses.
  - Coding problems (beginner to advanced) and language architecture and deep-dive questions for the programming courses.
  - The Code Arcade: Code Racer, Syntax Quest, Byte Tamers and Ashen Wilds, all controlled by code.
  - Dungeon Tabletop: a Game Master-narrated card dungeon crawl with d20 skill checks, playable in every course.
  - The Git course, the Network Engineering & Architecture course with topology diagrams, and the CCNP specialty stacks with every concentration.
  - The Google Cloud library (Cloud Digital Leader, Associate Cloud Engineer, Professional Cloud Network Engineer, Professional Cloud Security Engineer), Anthropic Security & Safety, and the SQL, KQL and YAML courses.
  - The Bash and PowerShell scripting courses, and Code Arcade support for Bash, PowerShell, SQL, KQL and YAML.
  - The OSINT Specialist stack: OSINT Investigations core plus threat intelligence, geolocation & verification, corporate due diligence and attack surface specialties.
  - Confetti and celebrations for passed courses, completed stacks and mastered decks.

## Notes

- Content is for exam preparation and isn't affiliated with or endorsed by any certification vendor. Exam facts change, so check the official exam guides.
- Readiness bands are practice guides, not official scaled scores.

## License

Personal study materials. Use freely for your own exam prep.
