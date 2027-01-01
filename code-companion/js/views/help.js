import { LESSONS } from "../data/lessons/index.js";
import { esc, icon } from "../util.js";

const ERROR_ROWS = [
  ["SyntaxError", "Python could not parse the line", "Look at the line above the caret: a missing colon, bracket, quote or comma."],
  ["NameError", "A name was used before it existed", "Check the spelling and the order. Define the variable or function before using it."],
  ["TypeError", "An operation received the wrong type", "Print type(value). You may be adding text to a number, or calling something that is not a function."],
  ["ValueError", "The type is right, the value is not", "int(\"abc\") and int(\"3.5\") both fail. Validate or convert with float first."],
  ["IndexError", "A list position does not exist", "Check len(items). Remember the last index is len - 1."],
  ["KeyError", "A dictionary key is missing", "Use d.get(key, fallback), or check key in d first."],
  ["ZeroDivisionError", "Division by zero", "Guard the denominator. An average of an empty list is the usual culprit."],
  ["IndentationError", "The leading whitespace is inconsistent", "Use four spaces per level. Never mix tabs and spaces."],
  ["AttributeError", "An object has no such attribute", "Print type(obj) and check the method name. Strings have upper(), a list does not."],
  ["UnboundLocalError", "A local name was read before assignment", "You assigned to a global name inside a function. Pass it in and return a value instead."],
];

export function render(root, params = {}) {
  const glossary = new Map();
  LESSONS.forEach((lesson) => {
    lesson.terms.forEach((term) => {
      if (!glossary.has(term.term)) glossary.set(term.term, { ...term, lesson });
    });
  });
  const terms = Array.from(glossary.values()).sort((a, b) => a.term.localeCompare(b.term));
  const initialQuery = params.q || "";
  root.dataset.page = "help";

  root.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Help &amp; glossary</div>
        <h1>How to use this without wasting a week</h1>
        <p class="page-sub">A short operating manual, the keyboard shortcuts, and the reference you will come back to when an error message looks like noise.</p>
      </div>
      <div class="page-actions"><a class="btn primary sm" href="#/course">${icon("book")} Open the course</a></div>
    </div>

    <div class="grid cols-2">
      <section class="card pad">
        <div class="card-title">${icon("bolt")} The loop that works</div>
        <div class="card-sub">For every lesson, in this order. It takes about ten minutes.</div>
        <ol class="prose" style="margin-top:14px;font-size:13px">
          <li>Read the lesson once without touching the keyboard.</li>
          <li>Run every code block. Change one value. Run it again.</li>
          <li>Do the practice. Read the failing check message instead of guessing.</li>
          <li>Answer the check question. If you miss it, reread the explanation.</li>
          <li>Write one sentence in your notes: what changed in your head?</li>
          <li>Mark the lesson complete. Do the matching homework when a module ends.</li>
        </ol>
        <div class="callout tip" style="margin-top:14px"><span class="co-ico">${icon("check")}</span><div><b>Consistency beats intensity</b>Three twenty-minute sessions beat one four-hour session, because your brain consolidates between them. The timetable exists for exactly this.</div></div>
      </section>

      <section class="card pad">
        <div class="card-title">${icon("video")} Watch while you work</div>
        <div class="card-sub">The split pane is deliberately small and sticky.</div>
        <p class="prose" style="margin-top:12px;font-size:13px">Press <strong>Watch &amp; learn</strong> on any lesson. The pane docks to the right with three tabs:</p>
        <ul class="prose" style="margin-top:10px;font-size:13px">
          <li><strong>Walkthrough</strong> — generated from the lesson's own code. It always plays, even offline, and you can scrub it.</li>
          <li><strong>Videos</strong> — six curated full courses from Mosh, freeCodeCamp, Bro Code and CS50. Needs a connection; open on YouTube if an embed is blocked.</li>
          <li><strong>Docs</strong> — the official Python tutorial, built-ins, exceptions, PEP 8 and venv pages. The source of truth when a tutorial disagrees.</li>
        </ul>
        <p class="prose" style="margin-top:10px;font-size:13px">The pane stays put as you scroll and read. On a narrow window it moves above the lesson instead of shrinking the text into a column.</p>
        <div class="callout note" style="margin-top:14px"><span class="co-ico">${icon("info")}</span><div><b>Video is a second explanation, not the main event</b>Watching without typing feels productive and teaches very little. Watch a section, pause, then reproduce it from memory.</div></div>
      </section>
    </div>

    <section class="card pad" style="margin-top:16px">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:14px">
        <div><div class="card-title">${icon("gamepad")} Byte Arcade</div><div class="card-sub">Nine quick games with a topic picker. Every answer explains itself.</div></div>
        <a class="btn secondary sm" href="#/arcade">${icon("play")} Play a round</a>
      </div>
      <div class="outcomes" style="margin-top:14px">
        <div class="outcome"><i>${icon("terminal")}</i><span><strong>Output Hunt.</strong> Read code and predict the exact output.</span></div>
        <div class="outcome"><i>${icon("bug")}</i><span><strong>Bug Hunt.</strong> Choose the smallest fix that works.</span></div>
        <div class="outcome"><i>${icon("bolt")}</i><span><strong>Term Rush.</strong> Match the idea to the Python word.</span></div>
        <div class="outcome"><i>${icon("target")}</i><span><strong>Word Pop.</strong> Pop the right bubble before it floats away. Three lives, 90 seconds.</span></div>
        <div class="outcome"><i>${icon("link")}</i><span><strong>Match Up.</strong> Click a word, then its meaning. A clean board saves points.</span></div>
        <div class="outcome"><i>${icon("key")}</i><span><strong>Code Breaker.</strong> Type the missing word. Case does not matter.</span></div>
        <div class="outcome"><i>${icon("list")}</i><span><strong>Order It.</strong> Tap the lines in the order Python runs them.</span></div>
      </div>
    </section>

    <div class="section-head"><div><h2>Keyboard shortcuts</h2><p>Small things that keep your hands on the keyboard.</p></div></div>
    <div class="card pad">
      <div class="table-wrap"><table class="data">
        <thead><tr><th>Keys</th><th>Where</th><th>What it does</th></tr></thead>
        <tbody>
          <tr><td><kbd>Ctrl</kbd> + <kbd>Enter</kbd></td><td>Any editor</td><td>Run the code</td></tr>
          <tr><td><kbd>Tab</kbd> / <kbd>Shift</kbd> + <kbd>Tab</kbd></td><td>Any editor</td><td>Indent or outdent four spaces</td></tr>
          <tr><td><kbd>Esc</kbd> then <kbd>Tab</kbd></td><td>Any editor</td><td>Leave the editor without using the mouse</td></tr>
          <tr><td><kbd>/</kbd> or <kbd>Ctrl</kbd> + <kbd>K</kbd></td><td>Anywhere</td><td>Open search</td></tr>
          <tr><td><kbd>?</kbd></td><td>Anywhere</td><td>Open this help</td></tr>
          <tr><td><kbd>Esc</kbd></td><td>Overlay or menu</td><td>Close it</td></tr>
          <tr><td><kbd>Space</kbd></td><td>Walkthrough</td><td>Play or pause</td></tr>
          <tr><td><kbd>←</kbd> / <kbd>→</kbd></td><td>Walkthrough</td><td>Previous or next step</td></tr>
          <tr><td><kbd>1</kbd>–<kbd>4</kbd></td><td>Byte Arcade</td><td>Choose an answer in a question game</td></tr>
          <tr><td><kbd>Enter</kbd></td><td>Byte Arcade</td><td>Next question, or check a typed answer</td></tr>
          <tr><td><kbd>Esc</kbd></td><td>Byte Arcade</td><td>Leave the round</td></tr>
          <tr><td><kbd>↑</kbd> <kbd>↓</kbd> <kbd>Enter</kbd></td><td>Search</td><td>Move and open a result</td></tr>
        </tbody>
      </table></div>
    </div>

    <div class="section-head"><div><h2>Error decoder</h2><p>The ten you will actually meet. Read the last line of the traceback first.</p></div></div>
    <div class="card pad">
      <div class="table-wrap"><table class="data">
        <thead><tr><th>Error</th><th>Meaning</th><th>First thing to try</th></tr></thead>
        <tbody>
          ${ERROR_ROWS.map(([name, meaning, fix]) => `<tr><td><code>${esc(name)}</code></td><td>${esc(meaning)}</td><td>${esc(fix)}</td></tr>`).join("")}
        </tbody>
      </table></div>
    </div>

    <div class="section-head"><div><h2>Questions people actually ask</h2><p>Short answers, no marketing.</p></div><div class="faq-tools"><button class="btn ghost sm" type="button" data-faq="open">Expand all</button><button class="btn ghost sm" type="button" data-faq="close">Collapse all</button></div></div>
    <div class="grid cols-2">
      <div class="card pad">
        <div class="hint-list">
          <details class="hint-item" open><summary>${icon("chevron")} Is my progress saved anywhere else?</summary><p>No. It is one JSON document in this browser's local storage. Clearing site data, using private browsing, or switching browsers loses it. Export a backup from Progress if it matters.</p></details>
          <details class="hint-item"><summary>${icon("chevron")} What happens if Python will not load?</summary><p>The playground downloads a Python runtime from a CDN on first use. If that fails, the lessons, notes, timetable and written material still work. Check the connection, then press Run again; the app retries. You can also copy code into a local Python install.</p></details>
          <details class="hint-item"><summary>${icon("chevron")} Why did my loop stop after a few seconds?</summary><p>The runner stops code that runs longer than fifteen seconds, because a page cannot interrupt Python safely. It almost always means a <code>while</code> loop whose condition never changes. Check what the body updates.</p></details>
          <details class="hint-item"><summary>${icon("chevron")} Do I need to install anything?</summary><p>No. Lessons 2, 35, 41 and 44 explain how to install Python and set up a real project, but the course itself runs here. The playground is real Python 3, not a simulation.</p></details>
        </div>
      </div>
      <div class="card pad">
        <div class="hint-list">
          <details class="hint-item"><summary>${icon("chevron")} How do I know I am actually learning?</summary><p>You can explain a concept without looking, reproduce an example from memory, and make a check pass that failed before. The Progress page measures finished work, not time spent staring. Homework is the honest test.</p></details>
          <details class="hint-item"><summary>${icon("chevron")} What should I do after lesson 44?</summary><p>Build the capstone without the hints, then pick a small project you actually want: a file organiser, a quiz game, a Discord bot. The syntax is the easy part; finishing something is the skill.</p></details>
          <details class="hint-item"><summary>${icon("chevron")} What is Daily 3?</summary><p>Three quick questions on Home. If you have finished lessons, it reviews them; if not, it warms up the first five. It pays +2 XP per correct answer, once a day, and keeps the streak alive on a busy day.</p></details>
          <details class="hint-item"><summary>${icon("chevron")} What are stretch tasks?</summary><p>Three optional self-check tasks under every lesson's practice. Tick all three for +3 XP, once per lesson. They are for going one step past the minimum, not for grading.</p></details>
          <details class="hint-item"><summary>${icon("chevron")} Is the app lock encryption?</summary><p>No. It is a privacy screen: a salted PIN hash hides the app from a casual visitor. Your notes and progress stay readable in local storage, and a forgotten PIN can only be recovered by erasing local data.</p></details>
          <details class="hint-item"><summary>${icon("chevron")} Can I change the look?</summary><p>Settings has light/dark/auto, seven accents, four backgrounds, glass presets with opacity and blur, text and code sizing, and an eye-saver with a schedule.</p></details>
          <details class="hint-item"><summary>${icon("chevron")} Is any of this sent to a server?</summary><p>No analytics, no account, no sync. Normal use stays here. Optional requests are the Python download, the Google Fonts stylesheet, YouTube embeds and thumbnails if you open the Videos tab, a connected Refine AI model, and Web look-up. Web look-up sends only the cleaned subject to a public dictionary or Wikipedia when the course has no match; you can turn it off in Refine AI settings.</p></details>
        </div>
      </div>
    </div>

    <div class="section-head"><div><h2>Glossary</h2><p><span id="glossaryCount" aria-live="polite">${terms.length} terms</span> used across the course. Search or scan.</p></div><a href="#/settings">${icon("palette")} Settings</a></div>
    <div class="card pad">
      <div class="glossary-search">
        ${icon("search")}
        <input id="glossarySearch" type="search" placeholder="Filter ${terms.length} terms…" value="${esc(initialQuery)}" aria-label="Filter glossary" />
      </div>
      <dl class="glossary" id="glossaryList" style="margin-top:12px">
        ${terms.map((term) => `<div class="gl-row" data-term="${esc(`${term.term} ${term.def}`.toLowerCase())}">
          <dt>${esc(term.term)}</dt>
          <dd>${esc(term.def)} <a href="#/lesson/${term.lesson.id}" class="tiny" style="color:var(--accent)">Lesson ${term.lesson.number}</a></dd>
        </div>`).join("")}
      </dl>
      <div class="empty" id="glossaryEmpty" hidden style="padding:18px"><h3>No terms match</h3><p>Try a shorter word.</p></div>
    </div>
  `;

  root.querySelectorAll("[data-faq]").forEach((button) => {
    button.addEventListener("click", () => {
      const open = button.dataset.faq === "open";
      root.querySelectorAll("details.hint-item").forEach((item) => { item.open = open; });
    });
  });

  const search = root.querySelector("#glossarySearch");
  const count = root.querySelector("#glossaryCount");
  const rows = Array.from(root.querySelectorAll("[data-term]"));
  const empty = root.querySelector("#glossaryEmpty");
  const filter = () => {
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    rows.forEach((row) => {
      const match = !q || row.dataset.term.includes(q);
      row.hidden = !match;
      if (match) shown += 1;
    });
    if (count) count.textContent = q ? `${shown} of ${terms.length} terms` : `${terms.length} terms`;
    empty.hidden = shown > 0;
  };
  search.addEventListener("input", filter);
  search.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && search.value) {
      search.value = "";
      filter();
    }
  });
  if (initialQuery) filter();

  return () => {
    delete root.dataset.page;
  };
}
