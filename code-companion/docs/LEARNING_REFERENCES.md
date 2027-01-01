# Learning References — Refine AI 6 Learning 2.0

Checked: 2027-01-01. This file records which references were actually opened during this task, what they informed, and which were not verified. No passages were copied.

## 1. Sources opened (verified on 2027-01-01)

| Reference | What I actually saw | How it informed Learning 2.0 |
| --- | --- | --- |
| The Learning Scientists — Retrieval Practice, https://www.learningscientists.org/retrieval-practice | The page returned resource links (posters, slides, bookmark guides, video, blog post links) rather than article body text. | Background idea used: revision items ask learners to recall and explain from memory (revision recall/understanding prompts, "Could you do these without notes?" recap). |
| The Learning Scientists — Spaced Practice, https://www.learningscientists.org/spaced-practice | Resource links (posters, slides, guides, video, blog). | Background for spreading review over days; the concrete interval table in `REVISION_INTERVALS` is our own design, not a number taken from the page. |
| The Learning Scientists — Concrete Examples, https://www.learningscientists.org/concrete-examples | Resource links (posters, slides, guides, video, blog). | Background for worked examples before independent work (project stages 1–2, lesson code examples, mini-projects). |
| W3C — Web Content Accessibility Guidelines (WCAG) 2.2, https://www.w3.org/TR/WCAG22/ | Abstract, status section, conformance levels A/AA/AAA. | Guided accessibility choices: keyboard navigation for search and review dialogs, focus states, aria-live status, reduced-motion support, contrast guard for custom accent. App does not claim WCAG conformance. |
| Python Tutorial (official documentation), https://docs.python.org/3/tutorial/ | Page confirms scope: informal introduction to Python basics and standard features. Current rendered version was Python 3.15.3 docs. | Reference for verifying Python lesson examples/explanations; lesson tests execute examples. |
| Godot Docs (official), https://docs.godotengine.org/ | Home page for Godot 4.8 branch docs with introduction/getting started/tutorials. | Reference for Godot track and guided Godot project; GDScript examples in Godot lessons are not machine-executed by this app. |
| MDN — `position` (CSS), https://developer.mozilla.org/en-US/docs/Web/CSS/position | Sticky positioning explanation: sticks to nearest scrolling ancestor; a sticky element sticks to ancestors with an overflow scroll mechanism. | Diagnosing the sidebar/topbar sticky failure when an overflow change was applied while the Refine panel was open. |
| MDN — `overflow` (CSS), https://developer.mozilla.org/en-US/docs/Web/CSS/overflow | `hidden` creates a scroll container; `clip` does not create a scroll container and clips without scrolling. | Root-cause analysis for sticky/sidebar arrow bug; fixing the open-panel layout without turning the app root into a clipped scroll box. |
| YouTube Data API overview, https://developers.google.com/youtube/v3 | Overview: search, video/channel lookup, credentials (API key or OAuth), quota costs. | Confirms that any live video search needs real credentials and quota; hence no live video API is used. The app keeps hand-checked bundled links (`js/data/lesson-videos.js`) and never fabricates video metadata. |
| Microsoft Learn training, https://learn.microsoft.com/en-us/training/ | Listing of learning paths/modules with durations and levels. | General inspiration for learning paths and module structure (Python modules, skill map, guided→independent project stages). |
| Google for Education, https://edu.google.com/ | **Not opened during this task.** | Not used as a specification; listed here as unverified. |

## 2. Reference not applicable

| Reference | Status |
| --- | --- |
| Microsoft WPF Layout and Panels, https://learn.microsoft.com/en-us/dotnet/desktop/wpf/controls/panels-overview | Not applicable. Refine AI 6 is a Tauri v2 desktop shell using HTML/CSS/vanilla JS, not WPF. Layout work used the web-platform CSS references above (MDN `position`, `overflow`) and the app's own design tokens. |
| Microsoft WPF ScrollViewer, https://learn.microsoft.com/en-us/dotnet/desktop/wpf/controls/scrollviewer | Not applicable for the same reason. Scrolling and clipping were analysed with MDN `overflow`/`position` and checked in headless Edge/WebView2 behaviour. |

## 3. Implementation decisions that came from our own design, not the sources

- Spaced intervals 1 → 3 → 7 → 16 → 35 days, box model, confidence handling and wrong-answer reset are our design choices; the Learning Scientists pages were background only.
- Revision open-answer grading is keyword/rubric coverage, not AI grading; practical revision items are self-checks.
- Section navigator, recap card, project stages and arcade scoring rules are original product design.
- We did not scrape any site, did not reuse course text, and did not add any external runtime request for learning content.

## 4. Unverified items

- The Learning Scientists pages returned only resource links in this fetch; their blog posts and PDFs were not opened.
- Google for Education was not fetched.
- YouTube video picks in `js/data/lesson-videos.js` were verified in earlier release work (see the data file header); they were not re-verified online during this docs pass, and availability can change later. The app's fallback covers removed or blocked videos.
- Live AI model behaviour against the new tutor prompt was not tested.
