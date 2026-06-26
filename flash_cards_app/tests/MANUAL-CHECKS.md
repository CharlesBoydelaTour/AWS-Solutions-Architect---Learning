# Manual Verification Checklist — SAA-C03 Flashcard Game

These checks cover behavior that **cannot be asserted from Node** — real browser
rendering, the DOM, offline `file://` launch, keyboard/pointer/touch input,
screen-reader output, visible focus, text selection, and the file download.
The DOM-free logic (`lib/*.js`) is already covered by the automated
`node --test tests/` suite; this checklist is the human-run complement called
out in the design (Testing Strategy → "Manual / browser verification").

## How to use this checklist

- Run it in at least one Chromium-based browser (Chrome/Edge) and, where
  possible, Firefox and Safari, since `file://` and `:focus-visible` behavior
  vary slightly.
- Work top-to-bottom: launch first, then the run-throughs, then persistence,
  export, and resume.
- Tick each `- [ ]` box only when the **Expected result** is observed exactly.
- If a check fails, note the browser, the step, and what actually happened.

### UI reference (as implemented in `index.html` + `lib/view.js`)

- **Screens:** Home, Study, Session summary.
- **Home buttons:** `Start study session`, `Export progress summary`,
  `Reset progress`.
- **Study buttons:** `Reveal answer`, `Incorrect (1)`, `Correct (2)`
  (the two grade buttons stay **disabled** until the back is revealed).
- **Summary button:** `Back to home`.
- **Keyboard map (Study screen only):** `Space` or `Enter` = reveal; once
  revealed, `1` or `J` = Incorrect, `2` or `K` = Correct.
- **Export file:** `flashcard-progress-summary.md`.

> Accessibility note: this checklist verifies keyboard operation, accessible
> names, visible focus, and selectable text per the acceptance criteria. Full
> WCAG conformance would additionally require testing with assistive
> technologies and expert review, which is out of scope for the automated suite.

---

## 1. Offline launch

- [ ] **Launch directly from the file system (no server).** _(Req 1.1)_
  - Steps: In a file manager, double-click `flash_cards_app/index.html` (or
    drag it onto a browser window). Do **not** start any local/remote server.
  - Expected: The Home screen ("AWS SAA-C03 Flashcards" heading, due summary,
    filters, and the three Home buttons) renders fully in **under 3 seconds**.

- [ ] **Renders with the network disabled.** _(Req 1.2)_
  - Steps: Disable the network (turn off Wi‑Fi / pull the cable, or use
    DevTools → Network → "Offline"). Reload the page from `file://`.
  - Expected: The page loads and behaves identically to the online case — Home
    renders, a session can be started, graded, and the summary shown.

- [ ] **No outbound network requests.** _(Req 1.3)_
  - Steps: Open DevTools → Network, clear it, reload, then start and complete a
    short session.
  - Expected: Only local `file://` document/script requests appear. **No**
    requests to any `http(s)://` host, CDN, font, or analytics endpoint.

---

## 2. Keyboard-only run-through

Do this section **without touching the mouse or trackpad** — keyboard only.

- [ ] **Tab reaches every interactive control, in order.** _(Req 12.9)_
  - Steps: From Home, press `Tab` repeatedly through: the filter checkboxes /
    topic select, then `Start study session`, `Export progress summary`,
    `Reset progress`. Start a session and continue tabbing on the Study screen
    through `Reveal answer` and (after revealing) `Incorrect (1)` /
    `Correct (2)`. On the summary, tab to `Back to home`.
  - Expected: Focus moves to each control and `Shift`+`Tab` moves it back out.
    No control swallows focus or blocks `Tab`/`Shift`+`Tab` (no focus trap).

- [ ] **Space or Enter reveals the back.** _(Req 12.1)_
  - Steps: Start a session. With the card showing only its front, press `Space`
    (then on a fresh card, `Enter`).
  - Expected: The back of the card becomes visible; the grade buttons become
    enabled.

- [ ] **`1` or `J` records Incorrect (after reveal).** _(Req 12.3)_
  - Steps: With the back shown, press `1` (and on another card, `J`).
  - Expected: An Incorrect grade is recorded and the session advances to the
    next due card (front shown, back hidden) or ends if none remain.

- [ ] **`2` or `K` records Correct (after reveal).** _(Req 12.2)_
  - Steps: With the back shown, press `2` (and on another card, `K`).
  - Expected: A Correct grade is recorded and the session advances or ends as
    above.

---

## 3. Pointer / touch run-through

Repeat the core flow using mouse/trackpad clicks and, if available, taps on a
touchscreen.

- [ ] **Tap/click the card to reveal.** _(Req 12.4)_
  - Steps: Start a session. Click (or tap) the `Reveal answer` button — then on
    another card, click/tap anywhere on the card region itself.
  - Expected: The back is revealed both ways; grade buttons become enabled.

- [ ] **Tap/click Correct / Incorrect to grade.** _(Req 12.4)_
  - Steps: With the back shown, click/tap `Incorrect (1)` on one card and
    `Correct (2)` on the next.
  - Expected: The grade is recorded and the session advances or ends.

---

## 4. Grade rejected before reveal

The presented card must not be gradable until its back is shown — for **every**
input method.

- [ ] **Keyboard: grade keys do nothing before reveal.** _(Req 5.3, 12.5)_
  - Steps: On a fresh card (front only, back hidden), press `1`, `J`, `2`, `K`.
  - Expected: Nothing is graded; the **same** card stays presented with its
    back still hidden; the session does not advance.

- [ ] **Pointer: grade buttons are inert before reveal.** _(Req 5.3, 12.5)_
  - Steps: On a fresh card, click `Incorrect (1)` and `Correct (2)`.
  - Expected: The buttons are visibly disabled and clicking them does nothing;
    the same card stays presented.

- [ ] **Touch: grade buttons are inert before reveal.** _(Req 5.3, 12.5)_
  - Steps: On a touchscreen, on a fresh card, tap `Incorrect (1)` and
    `Correct (2)`.
  - Expected: No grade is recorded; the same card stays presented.

---

## 5. Accessibility (screen reader, labels, focus, selectable text)

Use a screen reader (VoiceOver on macOS, NVDA/Narrator on Windows) for the
announcement checks.

- [ ] **Card front/back is announced on reveal and advance.** _(Req 12.6)_
  - Steps: With the screen reader on, start a session, reveal a card, then
    grade it to advance.
  - Expected: The card region (an `aria-live="polite"` area) announces the
    front when a card is presented and the back when revealed; advancing to the
    next card announces the new content.

- [ ] **Every interactive control has a non-empty accessible name.** _(Req 12.6)_
  - Steps: Navigate every control with the screen reader (Home buttons, filter
    controls, Study buttons, summary button).
  - Expected: Each control is announced with a meaningful name — e.g.
    "Start study session, button", "Reveal answer, button",
    "Incorrect (1), button", "Correct (2), button", "Back to home, button".
    No control is announced as just "button" with no name.

- [ ] **Card text is selectable, not an image.** _(Req 12.7)_
  - Steps: On the Study screen, click-drag (or long-press on touch) to select
    the front text, then reveal and select the back text; copy and paste into a
    text editor.
  - Expected: The front and back are real, selectable/copyable text — not an
    image or canvas.

- [ ] **Visible focus ring on the focused control.** _(Req 12.8)_
  - Steps: Tab through the controls and watch the currently focused control.
  - Expected: A clearly visible focus outline (the `:focus-visible` ring)
    appears on the focused control and distinguishes it from all unfocused
    controls.

- [ ] **No focus trap anywhere.** _(Req 12.9)_
  - Steps: From any screen, keep pressing `Tab` past the last control and
    `Shift`+`Tab` past the first.
  - Expected: Focus continues to the browser chrome / address bar and back into
    the page; no control holds focus against the user's input.

---

## 6. Persistence & error paths

These verify the inline messaging (no `alert()` — all messages appear in the
page's message region) and the reset flow.

- [ ] **Deck-load error shows inline when `deck.js` is broken.** _(Req 3.3)_
  - Steps: Make a backup of `deck.js`, then temporarily break it (e.g. set
    `window.FlashcardDeck = "oops";` or introduce a syntax error). Reload.
  - Expected: An inline error message indicates the **deck could not be
    loaded**; no session can be started. Restore `deck.js` afterward.

- [ ] **Incomplete-domain error blocks session start.** _(Req 2.6)_
  - Steps: Backup `deck.js`, then edit it so one of the four official domains
    has **no** valid card. Reload.
  - Expected: An inline error names each Domain lacking content and the app
    refuses to start a study session until all four domains have content.
    Restore `deck.js` afterward.

- [ ] **"Saved progress could not be restored" notification path.** _(Req 9.5)_
  - Steps: Complete a session so progress is saved. In DevTools → Application →
    Local Storage, find the `saa-c03-flashcards/progress/...` key and corrupt
    its value (e.g. replace with `{`). Reload.
  - Expected: An inline notification states **saved progress could not be
    restored**; the app starts from a default state (all cards Box 1, zeroed
    stats) rather than crashing.

- [ ] **"Progress could not be saved" notification path.** _(Req 9.7)_
  - Steps: Simulate unavailable/over-quota storage (e.g. in DevTools, block or
    fill `localStorage`, or run in a mode where storage writes throw), then
    complete a session.
  - Expected: An inline notification states **progress could not be saved**;
    the current session's results remain usable in memory (the app does not
    crash or lose the in-progress data).

- [ ] **Reset progress requires confirmation.** _(Req 9.6)_
  - Steps: With some saved progress present, press `Reset progress` and respond
    to the confirmation. Try it once cancelling and once confirming.
  - Expected: Cancelling leaves progress unchanged. Confirming clears saved
    progress — all cards return to Box 1, review timestamps clear, and all
    statistics return to zero (reflected in the Home due counts).

---

## 7. Export

- [ ] **Export downloads the `.md` with the expected sections.** _(Req 10.6)_
  - Steps: From Home, press `Export progress summary`.
  - Expected: A file named **`flashcard-progress-summary.md`** downloads (no
    network). Open it and confirm it contains these section headings:
    - `## Sessions`
    - `## Per-Domain Accuracy`
    - `## Leitner Box Distribution`
    - `## Recommended Focus Areas`

---

## 8. Resume on launch

- [ ] **Due totals shown on launch.** _(Req 11.1)_
  - Steps: Complete at least one session so some cards have schedule state, then
    reload the page.
  - Expected: The Home screen shows the **total count of cards due** for review.

- [ ] **Per-domain due counts shown on launch.** _(Req 11.2)_
  - Steps: On the same launch, read the "Due by domain" list on Home.
  - Expected: A per-domain breakdown lists each of the four domains with its
    count of due cards.

- [ ] **Most recent session accuracy shown on launch.** _(Req 11.3)_
  - Steps: After completing at least one session, reload and read the Home due
    summary.
  - Expected: The **most recent session accuracy** is displayed (e.g.
    "Last session accuracy: 80.0%"). Before any session has ended, Home instead
    indicates that there are no completed sessions yet.
