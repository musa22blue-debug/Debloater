# Godot References and Source Verification

**Date checked:** 2027-01-01  
**Target engine:** Godot 4.5 (stable docs). Examples in the track use Godot 4 APIs only.  
**Scope:** Godot learning track (G01–G45), video picks, and official references.

This file records the technical foundation for the Godot Learning track. Each source below was checked on the date above with an HTTP GET request (or the YouTube oEmbed API for videos). Nothing here is copied into the app: the app links to these sources and teaches the ideas in its own words.

## 1. Official documentation and interactive resources

| Ref | Source | URL | Status | How Refine AI 6 uses it |
|---|---|---|---|---|
| A | Godot — Learn to code with GDScript | https://docs.godotengine.org/en/stable/getting_started/introduction/learn_to_code_with_gdscript.html | 200 OK | Starting point for GDScript-first teaching, progressive fundamentals, and the pointer to GDQuest's interactive course. |
| B1 | Learn GDScript From Zero (GDQuest app) | https://gdquest.github.io/learn-gdscript/ | 200 OK | Recommended extra practice for small interactive exercises and immediate feedback. Not copied and not a replacement for the Refine AI 6 path. |
| B2 | Learn GDScript From Zero (source repo) | https://github.com/GDQuest/learn-gdscript | 200 OK | Reference for exercise progression ideas and licence review before reusing anything. |
| C | Godot — Step by step | https://docs.godotengine.org/en/stable/getting_started/step_by_step/ | 200 OK | Sequence check: nodes and scenes, instancing, scripts, player input, signals. Used for Stage 1 and Stage 3 planning and lesson Docs links. |
| D | Godot — Your first 2D game | https://docs.godotengine.org/en/stable/getting_started/first_2d_game/index.html | 200 OK | Capstone reference for project organisation, player, enemies, main scene and HUD. The track teaches GDScript foundations before sending learners here. |
| E | Godot — GDScript reference (4.5) | https://docs.godotengine.org/en/4.5/tutorials/scripting/gdscript/gdscript_basics.html | 200 OK | Syntax and behaviour check for variables, types, functions, operators, conditions, loops, classes, signals and return values. |
| F | Godot — Input examples | https://docs.godotengine.org/en/stable/tutorials/inputs/input_examples.html | 200 OK | Reference for Input Map, input actions, `Input.is_action_pressed()` and `is_action_just_pressed()` in G32 and G05. |
| G | Godot — Signals | https://docs.godotengine.org/en/stable/getting_started/step_by_step/signals.html | 200 OK | Reference for G08, G38, G39 and G40: signal source, connection and receiving function. |
| H | Godot — CharacterBody2D | https://docs.godotengine.org/en/stable/classes/class_characterbody2d.html | 200 OK | API check for G05, G06, G07 and G31: velocity, `move_and_slide()`, motion mode and collision. |
| I | Godot — Official documentation index | https://docs.godotengine.org/en/stable/ | 200 OK | Main reference for engine systems; used to verify lesson Docs links. |
| J | Godot — Official demo projects | https://github.com/godotengine/godot-demo-projects | 200 OK | Structure and behaviour reference for working projects. Licence and attribution must be checked before redistributing any demo code or assets. |
| K | Brackeys — How to program in Godot / GDScript Tutorial | https://www.youtube.com/watch?v=e1zJS31tr88 | 200 OK; oEmbed: “How to program in Godot - GDScript Tutorial”, Brackeys | Used with chapters listed in its description: G20 (Variables 1.0, 8:38), G23 and G24 (Functions, 18:28), G26 (If-statements, 10:31), G27 (Loops, 26:35), G28 (Arrays, 24:33), G29 (Dictionaries, 30:24). |
| L | Zenva — Complete Godot 4 Course for Beginners | https://www.youtube.com/watch?v=1K-s8ZuYJ5c | 200 OK; oEmbed: “Complete Godot 4 Course for Beginners”, Zenva | Research candidate for a longer beginner course. It is not used as a lesson's primary pick because it is a full course. Zenva's shorter Resources lesson is used in G44. |
| M | LuisCanary — GDScript introduction | https://www.youtube.com/watch?v=nS7wfQAUirY | 200 OK; oEmbed title is Spanish: “Como PROGRAMAR en GODOT/ GDSCRIPT/ CAP 1- Hola Mundo-Variables…” | Research candidate only. It is real and accessible, but its metadata title is Spanish, so it is not used as an English primary pick. The video content and version were not reviewed. |

## 2. Official lesson Docs links

All 45 lessons show official documentation links in the lesson Docs panel.

- **G01–G15 (existing catalogue):** 30 unique URLs checked. All returned HTTP 200.
- **G16–G45 (new lessons):** 47 unique URLs checked. 44 returned HTTP 200.
- **Broken links found in new lesson files (reported for fixing):**
  - G17: `https://docs.godotengine.org/en/stable/tutorials/editor/inspector_panel.html` → 404. Use `https://docs.godotengine.org/en/stable/tutorials/editor/index.html` (200 OK) or `https://docs.godotengine.org/en/stable/tutorials/scripting/gdscript/gdscript_exports.html` (200 OK).
  - G18: `https://docs.godotengine.org/en/stable/tutorials/editor/debugger_panel.html` → 404. Use `https://docs.godotengine.org/en/stable/tutorials/scripting/debug/debugger_panel.html` (200 OK).
  - G22: same `debugger_panel.html` 404 as G18; use the `scripting/debug/debugger_panel.html` URL.
- Class and tutorial URLs that passed include `class_animatedsprite2d`, `class_area2d`, `class_array`, `class_button`, `class_camera2d`, `class_characterbody2d`, `class_dictionary`, `class_input`, `class_node`, `class_packedscene`, `class_randomnumbergenerator`, `class_resource`, `class_scenetree`, `class_sprite2d`, `class_tween`, `class_vector2`, `class_vector3`, `nodes_and_scenes`, `signals`, `2d_sprite_animation`, `2d_transforms`, `project_organization`, `editor/index`, `project_settings`, `input_examples`, `physics_introduction`, `using_character_body_2d`, `change_scenes_manually`, `debugger_panel`, `debug/index`, `gdscript_basics` (including `#constants`, `#functions`, `#variables`), `gdscript_styleguide`, `idle_and_physics_processing`, `instancing_with_signals`, `resources`, `singletons_autoload`, `gui_containers` and `ui/index`.

## 3. Video selection rules and verification

- Every lesson has at least one primary video pick. The lesson page shows one primary video and lists any extra picks under it in a "More picks for this lesson" list with links to the original videos.
- **New picks (G16–G45):** 40 picks across 30 lessons (10 lessons have 2 picks, 20 lessons have 1). The track has 71 lesson picks in total: these 40 new picks plus 31 picks for G01–G15 (G04 has 3: one verified replacement primary and two older alternates). Each new pick was checked with YouTube oEmbed (real title and channel) and the public watch page (duration, upload date and description). See `docs/GODOT_VIDEO_AUDIT.md` for the full table.
- **Existing picks (G01–G15):** kept from `js/data/lesson-videos.js`; previously checked with oEmbed, thumbnail and embed URL. They were not re-checked in this pass. Some titles name a Godot 4.x version (for example G03 names Godot 4.5, G05 names 4.0, G06/G07/G08/G12/G14 name 4, and G15 names 4 and 4.7); those title claims were not re-verified in this pass, and the other existing picks do not state a version. For 2.9.0, G04's primary was replaced with the verified Godot 4-era Brackeys Variables 1.0 chapter (`e1zJS31tr88`, starts at 8:38, upload year 2024; chapter timestamp from the description). G04's two earlier picks ("Variable Basics (Updated)", 2021, and "Export Keyword") remain listed as alternates; they were not re-verified in this build and their Godot version is not claimed.
- **Version honesty:** a pick is labelled `Godot 4.x (metadata)` only when the title or description names that version. Otherwise it is labelled as based on upload year (2023 or later) and the exact version is not claimed.
- **Chapters:** a start timestamp is stored only when the video description itself lists that timestamp for the matching topic (`chaptersVerified: true`). 15 new picks (G16–G45) have description-verified start timestamps, and the replacement G04 primary uses the same verified Brackeys chapter timestamp. Chapter contents, end times and captions were not watched or checked (`captionsVerified: false`).
- **Quality filter:** Godot 3-era 2020–2021 videos were rejected for the new basics lessons (G20, G21, G24, G26, G27, G28, G30), and G04's 2021 primary was replaced with the verified Godot 4-era Brackeys variables chapter. A 3D FPS enemy tutorial, a signals video for the editor-tour lesson and a 2-minute breakpoint-error clip were also rejected and replaced.
- **Gaps:** none for lesson coverage. Unverified aspects: captions, exact video playback content, chapter end times, and future link rot.

## 4. Version and accuracy policy

- The track targets Godot 4.5; written examples use stable Godot 4 APIs (`CharacterBody2D`, `move_and_slide()`, `@export`, `@onready`, `%UniqueName`, `Tween`, `Callable`, `Input.get_vector`).
- Godot 3-only APIs (`KinematicBody2D`, `yield`, bare `export`/`onready`) are rejected by the lesson kit and the project static checker.
- Official links use the `/en/stable/` docs path unless a fixed version is needed. The GDScript reference is pinned to `/en/4.5/`.
- Some verified videos demonstrate Godot 4.4, 4.5, 4.6 or 4.7. They are accepted only where the taught concept and API match the lesson; the table records the version each video names.

## 5. Copyright and attribution

- Video links and embeds use the providers' own players (click-to-load, `youtube-nocookie.com`). Videos are not downloaded or re-hosted.
- No third-party lesson text, images or project assets are copied into the Godot track. External courses are recommended as optional practice only.
- Godot Engine docs and demo projects remain under their own published licences. Check the licence and attribution terms on each page or repository before redistributing any code or asset from them.
- GDQuest's Learn GDScript From Zero is linked as supplementary practice. Its content is not copied into Refine AI 6.

## 6. Unverified or unavailable items

- Internet was available for verification on 2027-01-01. All 14 reference URLs returned HTTP 200 and the three YouTube candidates resolved through oEmbed.
- Captions, video transcripts, actual playback inside an offline machine, and region-restricted availability were not checked.
- The LuisCanary video's content and Godot version were not reviewed; only its existence and oEmbed metadata were verified.
- Lesson docs links with fragment anchors (`#variables`, `#functions`, `#constants`) return 200 on the page; anchor scrolling depends on the docs site.
