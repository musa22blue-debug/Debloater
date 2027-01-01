// The Godot track: a short, practical path from installing the engine to a
// playable 2D game. Lessons are data, like the Python course, so the same
// lesson view can render both. GDScript cannot run in this browser, so each
// practice sends you to the real Godot editor with copy-ready code.
import { lesson, p, h, ul, code, tip, warn, note, terms, steps, table } from "./schema.js";
import { GODOT_CONTENT } from "./godot-content.js";
import { GODOT_LESSONS_NEW } from "./godot-lessons-new.js";

const GD = { lang: "gdscript" };
const gd = (source, opts = {}) => code(source, { ...GD, ...opts });

// Target engine for the learning track. Every example uses Godot 4 APIs.
export const GODOT_VERSION = "4.5";

export const GODOT_LINKS = {
  download: "https://godotengine.org/download/windows/",
  allPlatforms: "https://godotengine.org/download",
  docs: "https://docs.godotengine.org/en/stable/",
  firstGame: "https://docs.godotengine.org/en/stable/getting_started/first_2d_game/",
  gdscript: "https://docs.godotengine.org/en/stable/tutorials/scripting/gdscript/gdscript_basics.html",
  signals: "https://docs.godotengine.org/en/stable/getting_started/step_by_step/signals.html",
  input: "https://docs.godotengine.org/en/stable/tutorials/inputs/input_examples.html",
  export: "https://docs.godotengine.org/en/stable/tutorials/export/index.html",
};

export const GODOT_DOCS = [
  { title: "Your first 2D game", url: GODOT_LINKS.firstGame, note: "The official step-by-step project. Use it beside this track." },
  { title: "GDScript basics", url: GODOT_LINKS.gdscript, note: "Variables, functions, signals and types in one page." },
  { title: "Signals", url: GODOT_LINKS.signals, note: "How nodes talk without knowing about each other." },
  { title: "Exporting projects", url: GODOT_LINKS.export, note: "Turn the project into an app you can send to a friend." },
];

export const GODOT_VIDEOS = [
  {
    id: "godot-brackeys",
    title: "How to make a Video Game — Godot Beginner Tutorial",
    channel: "Brackeys",
    note: "The best first watch. One hour, one real game, and the same nodes and signals this track uses.",
    meta: "Start here · 1 hour",
    level: "best-first",
    thumb: "https://i.ytimg.com/vi/LOhfqjmasi0/maxresdefault.jpg",
    embed: "https://www.youtube-nocookie.com/embed/LOhfqjmasi0",
    url: "https://www.youtube.com/watch?v=LOhfqjmasi0",
  },
  {
    id: "godot-gdscript",
    title: "How to program in Godot — GDScript Tutorial",
    channel: "Brackeys",
    note: "Use this after lesson 3. It makes variables, functions, loops and signals feel familiar.",
    meta: "Language · 1 hour",
    level: "language",
    thumb: "https://i.ytimg.com/vi/e1zJS31tr88/maxresdefault.jpg",
    embed: "https://www.youtube-nocookie.com/embed/e1zJS31tr88",
    url: "https://www.youtube.com/watch?v=e1zJS31tr88",
  },
  {
    id: "godot-ninja",
    title: "Godot 4 Crash Course #1 — The Basics",
    channel: "Net Ninja",
    note: "A calm tour of the editor, 2D scenes and a player. Good if the first video moves too fast.",
    meta: "Editor · 40 minutes",
    level: "slow-start",
    thumb: "https://i.ytimg.com/vi/q7wlSvt0JIc/maxresdefault.jpg",
    embed: "https://www.youtube-nocookie.com/embed/q7wlSvt0JIc",
    url: "https://www.youtube.com/watch?v=q7wlSvt0JIc",
  },
];

// Six progressive stages for the Godot track. `GODOT_MODULES` keeps its old
// name so existing imports keep working; every lesson points at one stage via m.
export const GODOT_MODULES = [
  {
    id: 1,
    title: "Godot Foundations",
    blurb: "What Godot is, how the editor is laid out, and how a scene, nodes and properties fit together.",
    outcome: "You can create a project, build and save a scene, and explain what each editor panel does.",
    outcomes: ["Explain what a game engine does", "Create and run a scene", "Configure nodes in the Inspector"],
    icon: "bolt",
    tone: "violet",
    lessons: 6,
    build: "A saved 2D scene you can run with F6.",
  },
  {
    id: 2,
    title: "GDScript Foundations",
    blurb: "The language itself: variables, types, constants, output, functions, conditions, loops, arrays and dictionaries.",
    outcome: "You can write, read and fix small GDScript programs without copying them.",
    outcomes: ["Store and change values", "Write functions with parameters and return values", "Use conditions, loops, arrays and dictionaries"],
    icon: "code",
    tone: "blue",
    lessons: 12,
    build: "A player-stats script that prints and calculates real values.",
  },
  {
    id: 3,
    title: "Game Behaviour",
    blurb: "Node lifecycle, vectors, input actions, movement, collision and signals: make objects move and react.",
    outcome: "You can build a controllable character that collides with the world and sends signals.",
    outcomes: ["Use _ready, _process and _physics_process", "Move a CharacterBody2D with input actions", "Connect and emit signals"],
    icon: "target",
    tone: "mint",
    lessons: 7,
    build: "A moving player that lands on a floor and triggers a pickup.",
  },
  {
    id: 4,
    title: "Building Game Systems",
    blurb: "Instancing, timers, spawning, animation, camera, UI, health, enemies, resources, saving and debugging.",
    outcome: "You can combine separate scenes and systems into a complete, debuggable game loop.",
    outcomes: ["Instance and organise scenes", "Build HUD, score, health and enemy systems", "Save data and debug real errors"],
    icon: "grid",
    tone: "peach",
    lessons: 16,
    build: "A complete round with score, enemies, UI and saved data.",
  },
  {
    id: 5,
    title: "Practical Game Development",
    blurb: "Turn a working prototype into a finished game with HUD polish, juice, sound and an exported build.",
    outcome: "You can polish a small game and export a build another person can run.",
    outcomes: ["Add game feel with tweens", "Add sound and feedback", "Export and test a Windows build"],
    icon: "trophy",
    tone: "violet",
    lessons: 3,
    build: "A polished game build you can share.",
  },
  {
    id: 6,
    title: "Independent Game Creation",
    blurb: "Plan, build and test a complete small game with less support, then take on the independent challenge.",
    outcome: "You can design and finish an original small game using the skills you built.",
    outcomes: ["Scope a game you can finish", "Combine scenes, scripts and UI", "Test and export your own game"],
    icon: "gamepad",
    tone: "blue",
    lessons: 1,
    build: "An original playable game in your portfolio.",
  },
];

// Ordered curriculum: interleaves the original lessons (G01-G15) with the new
// lessons (G16-G45) so the path moves from the editor to GDScript, behaviour,
// systems, polish and finally independent creation.
export const GODOT_CURRICULUM = [
  { stage: 1, ids: ["G16", "G01", "G18", "G02", "G17", "G19"] },
  { stage: 2, ids: ["G03", "G20", "G04", "G21", "G22", "G23", "G24", "G25", "G26", "G27", "G28", "G29"] },
  { stage: 3, ids: ["G30", "G31", "G32", "G05", "G06", "G07", "G08"] },
  { stage: 4, ids: ["G09", "G33", "G34", "G10", "G35", "G36", "G37", "G38", "G39", "G40", "G41", "G42", "G43", "G44", "G45", "G12"] },
  { stage: 5, ids: ["G11", "G13", "G14"] },
  { stage: 6, ids: ["G15"] },
];

// Topic navigation: real categories that filter the track. Projects, Revision
// and Arcade are real routes, not decoration.
export const GODOT_TOPICS = [
  { id: "all", label: "Overview", icon: "book", topic: "" },
  { id: "editor", label: "Editor basics", icon: "grid", topic: "editor" },
  { id: "gdscript", label: "GDScript", icon: "code", topic: "gdscript" },
  { id: "nodes", label: "Nodes & scenes", icon: "cube", topic: "nodes" },
  { id: "gameplay", label: "Gameplay", icon: "gamepad", topic: "gameplay" },
  { id: "physics", label: "Physics & input", icon: "target", topic: "physics" },
  { id: "ui", label: "UI & animation", icon: "palette", topic: "ui" },
  { id: "systems", label: "Game systems", icon: "layers", topic: "systems" },
  { id: "projects", label: "Projects", icon: "rocket", href: "#/projects" },
  { id: "revision", label: "Revision", icon: "refresh", href: "#/revision" },
  { id: "arcade", label: "Arcade", icon: "sparkle", href: "#/arcade" },
];

// Milestones name real abilities, not percentages.
export const GODOT_MILESTONES = [
  "Open the editor and run a scene you built.",
  "Write a small GDScript program and fix a bug in it.",
  "Make a character move, collide and react to a signal.",
  "Join scenes into a full game round with UI and saved data.",
  "Polish a game and export a build.",
  "Plan, build and finish an original small game.",
];

// Existing lessons keep their original ids. This map gives them a topic for
// navigation and search; new lessons declare their own topic.
const TOPIC_BY_OLD_ID = {
  G01: "editor", G02: "nodes", G03: "gdscript", G04: "gdscript", G05: "gameplay",
  G06: "physics", G07: "physics", G08: "systems", G09: "nodes", G10: "systems",
  G11: "ui", G12: "systems", G13: "ui", G14: "systems", G15: "gameplay",
};

// Real images from the official Godot press kit and documentation. See the
// credits in Help; the banner and the tutorial screenshot are CC BY 3.0 / 4.0.
export const GODOT_MEDIA = {
  icon: "./assets/images/godot-icon.png",
  hero: {
    src: "./assets/images/godot-hero.webp",
    alt: "The Godot Engine logo over a blurred screenshot of the editor.",
  },
  finished: {
    src: "./assets/images/godot-dodge.webp",
    alt: "The title screen of Dodge the Creeps, the game built in the official Godot 2D tutorial.",
  },
  credit: "Godot banner, logo and tutorial screenshot: official Godot press kit and docs, CC BY 3.0 / 4.0.",
};

const RAW = [
  /* ---------------- Module 1 ---------------- */
  lesson("G01", 1, 1, "Install Godot and open your first scene", {
    blurb: "One download, one project, one coloured shape on screen. This is the fastest way to see code do something.",
    minutes: 10,
    outcome: "You have Godot 4 installed, a project called first-game, and a window that shows something you made.",
    objectives: [
      "Download the standard Godot build and open the editor",
      "Name the four panels you will use every day",
      "Run a scene with F6 and the whole project with F5",
    ],
    body: [
      p("Godot is a free game engine. You build a game from **nodes** — small parts like a sprite, a timer, a label. You write **GDScript**, which looks and indents like Python. Then you press F5 and a game window opens. That loop is why game code is less boring than exercises: you see the result immediately."),
      h("Install it"),
      steps(
        "Go to **godotengine.org/download/windows** and get the standard build. Do not pick the .NET build; it is for C#.",
        "Unzip the download. Godot needs no installer — the `.exe` is the whole editor.",
        "Open Godot, click **Create**, name the project `first-game`, and choose **Compatibility** as the renderer. It runs on older laptops.",
        "Click **Create & Edit**. The editor opens with an empty 2D scene.",
      ),
      p("The editor has four areas you will use constantly: the **Scene** panel (top left, the tree of nodes), the **FileSystem** (bottom left, your files), the **Viewport** (centre, the game), and the **Inspector** (right, the selected node's settings)."),
      tip("Use F6 while building one scene. F5 runs the whole project from the main scene. F6 is faster for testing a small piece."),
      warn("Godot 3 code is not Godot 4 code. Old tutorials use `KinematicBody2D`, `yield` and bare `onready`. If you copy code and it errors, check the Godot version at the top of the page."),
      p("Every script names the node type it attaches to. `_ready()` is a lifecycle function that Godot calls once, when the node enters the scene tree."),
      gd(`extends Node2D
# This script is a component. Godot calls _ready() once.

func _ready() -> void:
	print("Godot is running")`, { title: "hello.gd", caption: "extends names the node type. func starts a function. The tab before print is part of the syntax." }),
      note("Godot inserts tabs when you press Tab, not four spaces. That is normal for GDScript. Do not mix tabs and spaces in one block."),
    ],
    practice: {
      mode: "godot",
      brief: "Make something appear on screen in the next five minutes: a coloured rectangle on a 2D scene.",
      outcome: "A game window opens and shows your rectangle. This is the feeling the rest of the track builds on.",
      steps: [
        "In the Scene panel, click **+** and add a **ColorRect**.",
        "Select it. In the Inspector, set **Size** to 400 × 240 and pick a bright **Color**.",
        "Hover over the Viewport and press **F** to frame the rectangle.",
        "Press **F6** (Run Current Scene). A window opens with your rectangle.",
        "Close the window. Save the scene with Ctrl+S as `main.tscn`.",
      ],
      code: "",
      checks: [
        "A project called first-game exists in the Godot project list",
        "F6 opens a window with my coloured rectangle",
        "The scene is saved as main.tscn",
      ],
      hints: ["The + button is at the top of the Scene panel, not in the Viewport.", "If the window is blank, press F to frame the scene and check that you ran the current scene."],
    },
    quiz: [
      {
        q: "What does F6 do in the Godot editor?",
        options: ["Runs the current scene", "Exports the game", "Deletes the selected node", "Opens the script editor"],
        answer: 0,
        why: "F6 runs the scene you are editing, which is fast for testing one piece. F5 runs the whole project from the main scene.",
      },
      {
        q: "What is a node?",
        options: ["One building block in a scene, with its own job", "A saved game file", "A line of GDScript", "A folder for assets"],
        answer: 0,
        why: "A node is a small object: a sprite, a timer, a label, a collision shape. A scene is a tree of nodes.",
      },
    ],
    terms: [["Godot", "A free, open-source game engine."], ["node", "One part of a scene, such as a sprite or a timer."], ["scene", "A saved tree of nodes, stored in a .tscn file."]],
    video: { query: "godot 4 absolute beginner first project" },
  }),

  lesson("G02", 1, 2, "Scenes, nodes and the tree", {
    blurb: "Why some nodes move together, why names matter, and how a scene becomes a reusable part.",
    minutes: 10,
    outcome: "You can build a Player scene with a sprite and explain how parent transforms and node paths work.",
    objectives: [
      "Read and change the scene tree",
      "Explain why children move with their parent",
      "Save a scene and instance it in another scene",
    ],
    body: [
      p("A **scene** is a tree of nodes saved as a `.tscn` file. The top node is the root. Add a Sprite2D as a child and it draws at the parent's position plus its own offset. Move the parent and the child follows. That is how a player built from a body, a sprite and a hitbox stays together."),
      p("Nodes have jobs. You do not need many types to start:"),
      table(["Node", "Job"], [
        ["Node2D", "A position, rotation and scale in 2D space."],
        ["Sprite2D", "Draws a texture."],
        ["CharacterBody2D", "A body you move with code, with collision and floor detection."],
        ["Area2D", "Notices things overlapping it. Does not block them."],
        ["StaticBody2D", "A wall or floor that does not move."],
        ["Label", "Draws text."],
        ["Timer", "Emits a signal after a wait."],
        ["Camera2D", "Follows a target and scrolls the view."],
      ]),
      p("The **Inspector** shows the selected node's properties. `Position` is in pixels. `+x` is right and `+y` is down, which surprises almost everyone at first."),
      p("You can also build in code. The editor does the same thing when you drag nodes:"),
      gd(`extends Node2D

func _ready() -> void:
	var label := Label.new()
	label.text = "Made in code"
	label.position = Vector2(40, 40)
	add_child(label)
	# A node outside the tree does not draw or run.
`, { title: "build_scene.gd", caption: "new() makes a node. add_child() puts it in the tree. The editor performs these same steps for you." }),
      tip("Name nodes after their job: Player, Sprite2D, Hitbox, ScoreLabel. The name becomes a path you type in code, so a good name is cheaper than a comment."),
      warn("If a node is not in the scene tree, it does not run, draw, or receive input. A node made with `.new()` stays invisible until you call `add_child()`."),
      p("A scene can be **instanced** inside another scene. Build a coin once, then drop copies into every level. Each copy is independent: collect one and the others stay."),
    ],
    practice: {
      mode: "godot",
      brief: "Build a small Player scene and save it. You will reuse it for the rest of the track.",
      outcome: "The Scene panel shows Player with a Sprite2D child, and player.tscn exists in the FileSystem.",
      fileName: "player.gd",
      steps: [
        "New scene with a **Node2D** root. Rename it `Player`.",
        "Add a **Sprite2D** child. Drag `res://icon.svg` from the FileSystem into its **Texture** slot in the Inspector.",
        "Move the Player root to the centre of the viewport. The sprite moves with it.",
        "Rename the Sprite2D to `Sprite`. Save the scene as `player.tscn`.",
        "Bonus: drag `player.tscn` into the FileSystem's `main.tscn` scene to create a second copy.",
      ],
      code: `extends Node2D

func _ready() -> void:
	# $ is shorthand for get_node(). This path matches the tree.
	print($Sprite.position)`,
      checks: [
        "The Scene panel shows Player → Sprite",
        "Moving the Player root moves the sprite",
        "player.tscn is saved and can be dragged into another scene",
      ],
      hints: ["Drag the icon from the FileSystem panel, not from your desktop.", "If the sprite is off-screen, select the root and press F to frame it."],
    },
    quiz: [
      {
        q: "You move a parent Node2D. What happens to its children?",
        options: ["They move with it", "They stay where they were", "They are deleted", "They reset to zero"],
        answer: 0,
        why: "A child's position is relative to its parent. Move the parent and every child moves with it. That is why a player is built as one tree.",
      },
      {
        q: "What does `$Sprite` mean in a script?",
        options: ["Get the child node named Sprite", "Create a new Sprite node", "Delete a node called Sprite", "Load a texture called Sprite"],
        answer: 0,
        why: "`$Name` is shorthand for `get_node(\"Name\")`. The path must match the scene tree exactly.",
      },
    ],
    terms: [["scene tree", "The parent–child structure of nodes in a scene."], ["instance", "One copy of a scene placed inside another scene."], ["Inspector", "The panel for changing the selected node's properties."]],
    video: { query: "godot 4 scenes and nodes explained" },
  }),

  lesson("G03", 1, 3, "Your first script", {
    blurb: "Attach a script, print to the Output panel, and meet the two functions that run your game.",
    minutes: 10,
    outcome: "You can attach a script to a node, print a message on ready, and explain the difference between _ready and _process.",
    objectives: [
      "Create a script from the Inspector",
      "Use _ready and _process at the right time",
      "Read script errors in the Output and Debugger panels",
    ],
    body: [
      p("Select a node, then click the **Script** section in the Inspector and choose **New Script**. Godot creates a `.gd` file and starts it with `extends`, naming the node type you selected."),
      p("Two lifecycle functions do most of the work for a beginner:"),
      ul(
        "`_ready()` runs once, when the node enters the scene tree. Set up here.",
        "`_process(delta)` runs every rendered frame. `delta` is the seconds since the previous frame.",
      ),
      gd(`extends Node2D

func _ready() -> void:
	print("Player ready")

func _process(delta: float) -> void:
	# Printing every frame floods the Output panel. Count to 3 instead.
	rotation += delta
`, { title: "spin.gd", caption: "A rotation of one radian per second. The delta multiplication makes the speed independent of frame rate." }),
      p("`print()` writes to the **Output** panel at the bottom of the editor. This is your fastest debugging tool. Print a value, run, read it, delete the line."),
      warn("A script that does nothing usually has one of three causes: it is not attached to a node in the running scene, the node is not in the tree, or the function name is misspelled. Godot colours real errors red in the script editor."),
      p("GDScript is indented, like Python. Godot uses tabs by default. `var speed: float = 300.0` is a typed variable: the type is checked and the editor can suggest members. `-> void` means the function returns nothing."),
      tip("Hover a red underline in the script editor. The tooltip explains the error in one sentence, and clicking the line in the Output panel jumps to it."),
    ],
    practice: {
      mode: "godot",
      brief: "Attach a script to your Player and prove that _ready runs once and _process runs repeatedly.",
      outcome: "The Output panel shows `Player ready` and then `Three frames in` exactly once.",
      fileName: "player.gd",
      steps: [
        "Open player.tscn, select Player, and create a new script called `player.gd`.",
        "Paste the code below and save.",
        "Press **F6**. Read the **Output** panel at the bottom.",
        "Change `frames == 3` to `frames == 10` and run again. The message appears later.",
      ],
      code: `extends Node2D

var frames: int = 0

func _ready() -> void:
	print("Player ready")

func _process(delta: float) -> void:
	frames += 1
	if frames == 3:
		print("Three frames in")`,
      checks: [
        "The Output panel shows Player ready",
        "Three frames in appears once, not every frame",
        "The script has no red errors in the editor",
      ],
      hints: ["The Output panel may be collapsed. Click Output at the bottom of the editor.", "Do not print inside _process without an if. It floods the panel and hides useful messages."],
    },
    quiz: [
      {
        q: "When does `_ready()` run?",
        options: ["Once, when the node enters the scene tree", "Every frame", "Only when you press a key", "After the game ends"],
        answer: 0,
        why: "_ready runs once when the node is added to the tree. Use it for setup: reading children, connecting signals, starting timers.",
      },
      {
        q: "What is `delta` in `_process(delta)`?",
        options: ["The time in seconds since the previous frame", "The number of frames so far", "The position of the node", "The window width"],
        answer: 0,
        why: "delta changes with frame rate. Multiplying a speed by delta gives the same movement per second at 30 or 144 frames per second.",
      },
    ],
    terms: [["_ready()", "A lifecycle function that runs once when the node enters the tree."], ["_process(delta)", "A function that runs every frame."], ["Output panel", "Where print() messages and errors appear."]],
    video: { query: "godot 4 gdscript first script ready process" },
  }),

  /* ---------------- Module 2 ---------------- */
  lesson("G04", 2, 4, "Variables, types and exports", {
    blurb: "Store values, choose types on purpose, and tune numbers in the Inspector without editing code.",
    minutes: 10,
    outcome: "You can declare typed variables and constants, and expose a number to the Inspector with @export.",
    objectives: [
      "Use var, const and typed declarations",
      "Explain int vs float in a division",
      "Change a value from the Inspector with @export",
    ],
    body: [
      p("`var` creates a value that can change. `const` creates a value that never changes. A type after a colon is checked: `var speed: float = 300.0`. The alternative `var speed := 300.0` infers `float` from the value. Use a type when the value may start empty or when you want the editor to help."),
      gd(`extends CharacterBody2D

@export var speed: float = 300.0
@export var jump_force: float = -420.0

var score: int = 0
const MAX_HEALTH: int = 3

func _ready() -> void:
	print("Speed is ", speed)`, { title: "player.gd", caption: "@export puts Speed and Jump Force in the Inspector. You can tune them without editing the script." }),
      p("The basic types you will use:"),
      table(["Type", "Example", "Use it for"], [
        ["int", "`3`", "Counts, scores, lives"],
        ["float", "`3.0`", "Speed, time, positions"],
        ["String", "`\"hello\"`", "Text and labels"],
        ["bool", "`true`", "Yes/no flags"],
        ["Vector2", "`Vector2(120, 0)`", "2D positions and directions"],
        ["Array", "`[1, 2, 3]`", "An ordered list"],
        ["Dictionary", "`{\"coins\": 3}`", "Named values"],
      ]),
      p("`3 / 2` is `1` because both numbers are ints. `3.0 / 2.0` is `1.5`. This one rule causes many score and timer bugs. Use a float when you divide."),
      warn("@export needs a type or a value Godot can show. `@export var speed` with no value is an error. Write `@export var speed: float = 300.0`."),
      tip("Put tunable numbers at the top of the script as @export values. You can then change the feel of the game while it runs, and the Inspector keeps the value with the scene."),
    ],
    practice: {
      mode: "godot",
      brief: "Add a speed value you can change from the Inspector, then prove the new value reaches the script.",
      outcome: "The Inspector shows a Speed field. Changing it to 500 changes the printed number.",
      fileName: "player.gd",
      steps: [
        "Open `player.gd` and add `@export var speed: float = 300.0` below `extends`.",
        "Add `print(\"Speed is \", speed)` inside `_ready()`.",
        "Select Player and find **Script Variables → Speed** in the Inspector.",
        "Set it to 500, press F6, and read the Output panel.",
      ],
      code: `extends Node2D

@export var speed: float = 300.0

func _ready() -> void:
	print("Speed is ", speed)`,
      checks: [
        "The Inspector shows a Speed field under Script Variables",
        "Changing Speed to 500 prints Speed is 500",
        "No type errors appear in the Output panel",
      ],
      hints: ["The @export line must be outside every function, at the top of the script.", "If the field is missing, save the script and reselect the node."],
    },
    quiz: [
      {
        q: "What does `@export var speed: float = 300.0` add?",
        options: ["A Speed field in the Inspector", "A new scene", "A signal named speed", "A read-only constant"],
        answer: 0,
        why: "@export exposes the value in the Inspector, so you can tune it per scene without editing the script. It is still a normal variable.",
      },
      {
        q: "What is `7 / 2` in GDScript?",
        options: ["3", "3.5", "4", "An error"],
        answer: 0,
        why: "Both numbers are ints, so the result is an int: 3. Write `7.0 / 2.0` when you need 3.5.",
      },
    ],
    terms: [["@export", "Makes a variable editable in the Inspector."], ["int / float", "Whole numbers vs numbers with a decimal part."], ["static typing", "Declaring a value's type so mistakes are caught early."]],
    video: { query: "godot 4 variables types export gdscript" },
  }),

  lesson("G05", 2, 5, "Input and movement", {
    blurb: "Read the arrow keys, set a velocity, and let CharacterBody2D do the sliding.",
    minutes: 12,
    outcome: "You can move a character with the keyboard and explain what velocity and move_and_slide do.",
    objectives: [
      "Read two axes with Input.get_vector",
      "Move a CharacterBody2D at a speed in pixels per second",
      "Choose a motion mode for top-down or platformer movement",
    ],
    body: [
      p("Godot has built-in input actions: `ui_left`, `ui_right`, `ui_up`, `ui_down` and `ui_accept` (Space or Enter). They work without any setup. `Input.get_axis(negative, positive)` returns a number from -1 to 1 for one direction. `Input.get_vector` combines two axes and keeps diagonal speed equal."),
      p("A `CharacterBody2D` has two useful things: a `velocity` property in **pixels per second**, and `move_and_slide()`, which moves the body and slides it along walls. Set velocity, then call move_and_slide once per physics frame."),
      gd(`extends CharacterBody2D

@export var speed: float = 300.0

func _physics_process(_delta: float) -> void:
	var direction := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	velocity = direction * speed
	move_and_slide()`, { title: "player.gd", caption: "Top-down movement in six lines. get_vector prevents faster diagonal movement." }),
      p("`_physics_process` runs at a fixed rate (60 times per second by default). Movement that touches collisions belongs there. `_process` is for visuals that can follow the frame rate."),
      p("For a platformer, only set the horizontal part from input. Gravity takes care of the vertical part:"),
      gd(`func _physics_process(delta: float) -> void:
	velocity.x = Input.get_axis("ui_left", "ui_right") * speed
	velocity.y += gravity * delta
	move_and_slide()`, { caption: "The x axis is player-controlled. The y axis is physics-controlled." }),
      tip("For a top-down game, set the CharacterBody2D's **Motion Mode** to **Floating** in the Inspector. For a platformer, keep **Grounded**. The default assumes a floor."),
      warn("Without a CollisionShape2D child, the body still moves but it cannot collide or detect a floor. Add a shape now, before you wonder why walls do nothing."),
    ],
    practice: {
      mode: "godot",
      brief: "Build the moving player. This is the first point where the game reacts to you.",
      outcome: "Arrow keys move the character, it stops when you release, and diagonals are not faster.",
      fileName: "player.gd",
      steps: [
        "Open `player.tscn`. If the root is Node2D, right-click it and choose **Change Type** → CharacterBody2D.",
        "Add a **CollisionShape2D** child and set its shape to a rectangle or circle.",
        "Attach the code below to Player. Save.",
        "Press F6. Use the arrow keys. Set Motion Mode to **Floating**.",
        "Change Speed in the Inspector to 600 and feel the difference.",
      ],
      code: `extends CharacterBody2D

@export var speed: float = 300.0

func _physics_process(_delta: float) -> void:
	var direction := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	velocity = direction * speed
	move_and_slide()`,
      checks: [
        "Arrow keys move the player in all four directions",
        "The player stops when I release the keys",
        "Diagonal movement is not faster than straight movement",
      ],
      hints: ["If nothing moves, check that the script is attached to the CharacterBody2D that is running, not to its sprite.", "If the player moves on its own, print velocity in _physics_process and check for a stray value."],
    },
    quiz: [
      {
        q: "What range does `Input.get_axis(\"ui_left\", \"ui_right\")` return?",
        options: ["-1 to 1", "0 to 100", "true or false", "A Vector2"],
        answer: 0,
        why: "It returns -1 for the negative action, 1 for the positive action, 0 for neither, and values between for analogue sticks.",
      },
      {
        q: "Where should movement with collisions go?",
        options: ["_physics_process", "_ready", "_draw", "The Inspector"],
        answer: 0,
        why: "Physics runs at a fixed rate, so collisions and velocity stay stable. _process follows the display rate and is for visuals.",
      },
    ],
    terms: [["velocity", "A speed in pixels per second, with a direction."], ["CharacterBody2D", "A body you move with code and move_and_slide()."], ["input action", "A named input such as ui_left, mapped to keys or buttons."]],
    video: { query: "godot 4 characterbody2d movement input get axis" },
  }),

  lesson("G06", 2, 6, "Delta, gravity and jump feel", {
    blurb: "Make movement frame-rate independent, add gravity, and tune a jump that feels right.",
    minutes: 11,
    outcome: "You can add gravity and a jump, and explain why move_and_slide already handles delta for you.",
    objectives: [
      "Explain delta without multiplying it twice",
      "Add gravity to the y velocity",
      "Use is_on_floor to allow a jump only from the ground",
    ],
    body: [
      p("A game can run at 30, 60 or 144 frames per second. If you add 5 to a position every frame, the game moves faster on a faster machine. **delta** is the time since the last frame, so `position += speed * delta` moves the same distance per second everywhere."),
      p("`CharacterBody2D` is the friendly exception. `move_and_slide()` uses the physics delta internally, and velocity is **per second**. Do not multiply velocity by delta before calling it, or your character will crawl."),
      p("Gravity is a change in vertical speed each second. Add it on every physics frame while the body is in the air:"),
      gd(`extends CharacterBody2D

@export var speed: float = 300.0
@export var jump_force: float = -520.0
@export var gravity: float = 1400.0

func _physics_process(delta: float) -> void:
	if not is_on_floor():
		velocity.y += gravity * delta

	if Input.is_action_just_pressed("ui_accept") and is_on_floor():
		velocity.y = jump_force

	velocity.x = Input.get_axis("ui_left", "ui_right") * speed
	move_and_slide()`, { title: "player_platformer.gd", caption: "A complete platformer controller. Negative y is up, so a jump is a negative impulse." }),
      p("`is_on_floor()` becomes true only when `move_and_slide()` detects a floor below. That needs two things: a collision shape on the player, and a solid body under it. A StaticBody2D with a rectangle shape is the simplest floor."),
      ul(
        "Speed 250–350 feels normal for a small character.",
        "Gravity 1200–1800 falls quickly without feeling heavy.",
        "Jump force -400 to -600 gives a jump of roughly one body height.",
      ),
      warn("If the player falls through the floor, the floor has no collision shape, or the player's shape is missing. Turn on **Debug → Visible Collision Shapes** to see what the physics engine sees."),
      tip("Change one number, press F6, and jump. Feel is learned by testing, not by reading. Write the number that felt best in your notes."),
    ],
    practice: {
      mode: "godot",
      brief: "Add a floor and a jump. Then tune the three numbers until it feels good.",
      outcome: "The player falls, lands on the floor, and jumps only when grounded.",
      fileName: "player.gd",
      steps: [
        "Add a **StaticBody2D** to `main.tscn`, plus a CollisionShape2D with a wide rectangle, and a ColorRect child so you can see it.",
        "Drag `player.tscn` into the scene above the floor.",
        "Paste the platformer controller into `player.gd`. Save.",
        "Press F6. If the player falls through, enable Debug → Visible Collision Shapes.",
        "Tune Speed, Gravity and Jump Force. Write your best three numbers in the lesson notes.",
      ],
      code: `extends CharacterBody2D

@export var speed: float = 300.0
@export var jump_force: float = -520.0
@export var gravity: float = 1400.0

func _physics_process(delta: float) -> void:
	if not is_on_floor():
		velocity.y += gravity * delta

	if Input.is_action_just_pressed("ui_accept") and is_on_floor():
		velocity.y = jump_force

	velocity.x = Input.get_axis("ui_left", "ui_right") * speed
	move_and_slide()`,
      checks: [
        "The player falls and lands on the floor",
        "Space jumps only when the player is on the floor",
        "Changing Speed in the Inspector changes movement immediately",
      ],
      hints: ["Negative y is up. A jump needs a negative value.", "If double jumps work, is_on_floor is never becoming false. Check the floor shape and the player shape."],
    },
    quiz: [
      {
        q: "Why should you not multiply velocity by delta before move_and_slide()?",
        options: ["move_and_slide already applies delta", "velocity is not a number", "delta is always 1", "It makes the game run at 30 fps"],
        answer: 0,
        why: "Velocity is in pixels per second and move_and_slide applies the physics delta itself. Multiplying again makes the character far too slow.",
      },
      {
        q: "Why does `is_on_floor()` return false while standing on a drawn rectangle?",
        options: ["A drawing has no collision shape", "The rectangle is too small", "Space is held down", "The camera is off"],
        answer: 0,
        why: "Physics only sees collision shapes. A ColorRect or Sprite2D is a picture. You need a StaticBody2D with a CollisionShape2D.",
      },
    ],
    terms: [["delta", "Seconds since the previous frame."], ["gravity", "A downward change in vertical speed."], ["is_on_floor()", "True when the body is touching a floor after move_and_slide."]],
    video: { query: "godot 4 platformer gravity jump delta" },
  }),

  /* ---------------- Module 3 ---------------- */
  lesson("G07", 3, 7, "Area2D and collision shapes", {
    blurb: "Solid or trigger? Learn the difference before you build a coin that blocks the player.",
    minutes: 11,
    outcome: "You can add a trigger area, shape it, and choose collision layers and masks on purpose.",
    objectives: [
      "Choose between a body and an area",
      "Add and position a CollisionShape2D",
      "Set a layer and a mask",
    ],
    body: [
      p("There are two kinds of contact in a 2D game. **Solid** contact stops a body: walls, floors, crates. Use StaticBody2D or CharacterBody2D. **Trigger** contact only notices an overlap: coins, checkpoints, damage zones. Use Area2D. A trigger does not push or block."),
      p("Physics does not see your sprite. It sees a **CollisionShape2D** child. Drag the shape's handles in the viewport until it matches the picture. A coin's circle should be a little smaller than the art, so collecting feels fair."),
      gd(`extends Area2D

func _ready() -> void:
	body_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
	print(body.name, " entered")`, { title: "coin.gd", caption: "An Area2D can notice a body entering it. The body keeps moving." }),
      p("**Layers and masks** answer two questions. A layer says “what am I?”. A mask says “what do I notice?”. Put the player on layer 2, and set the coin's mask to layer 2. The coin then notices the player and nothing else. This is how you stop a coin from being collected by another coin."),
      p("Debugging collisions is visual. Turn on **Debug → Visible Collision Shapes** and run the game. Pink outlines show what physics actually uses."),
      warn("`body_entered` fires for bodies. `area_entered` fires for other areas. If you connect the wrong one, nothing happens and there is no error."),
      tip("AnimationPlayer and Sprite2D can be children of an Area2D. The area is the logic; the sprite is the look. Keep them separate so you can change art without breaking the hitbox."),
    ],
    practice: {
      mode: "godot",
      brief: "Build a coin trigger and prove it notices the player without stopping it.",
      outcome: "Walking into the coin prints the player's name, and the player passes straight through.",
      fileName: "coin.gd",
      steps: [
        "New scene: **Area2D** root named `Coin`. Add a Sprite2D (icon.svg) and a CollisionShape2D with a circle.",
        "Attach the code below to the Coin root and save as `coin.tscn`.",
        "Drag a Coin into `main.tscn` and place it above the floor, near the player's path.",
        "Press F6 and walk into it. Read the Output panel.",
        "Set the player's Collision → Layer to 2, and the coin's Mask to 2 only. Run again.",
      ],
      code: `extends Area2D

func _ready() -> void:
	body_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
	print(body.name, " entered")`,
      checks: [
        "Walking into the coin prints the player's name",
        "The player passes through the coin without stopping",
        "The coin has a CollisionShape2D sized to its art",
      ],
      hints: ["If the print never appears, check that the player has a CollisionShape2D and that the coin's Monitoring is on.", "The coin's CollisionShape2D must be a child of the Area2D, not of the sprite."],
    },
    quiz: [
      {
        q: "Which node should a coin use?",
        options: ["Area2D", "StaticBody2D", "CharacterBody2D", "Camera2D"],
        answer: 0,
        why: "A coin only needs to notice an overlap. Area2D does that without blocking the player. StaticBody2D would act like a wall.",
      },
      {
        q: "What is the difference between a layer and a mask?",
        options: ["Layer is what I am; mask is what I notice", "Layer is for the player only", "Mask hides the sprite", "They are the same setting"],
        answer: 0,
        why: "Layers describe the object. Masks choose which layers it scans. Both objects must agree before a contact is reported.",
      },
    ],
    terms: [["Area2D", "A node that detects overlap without blocking."], ["CollisionShape2D", "The shape physics actually uses."], ["mask", "The layers an object looks for."]],
    video: { query: "godot 4 area2d collision layers masks" },
  }),

  lesson("G08", 3, 8, "Signals, groups and queue_free", {
    blurb: "Make the coin tell the level it was collected. No coin should know what a score is.",
    minutes: 11,
    outcome: "You can declare a signal, emit it with data, connect it in code, and free the coin safely.",
    objectives: [
      "Declare and emit a signal with a parameter",
      "Connect a signal in code",
      "Remove a node with queue_free and filter with groups",
    ],
    body: [
      p("A **signal** is a message. One node emits it; any node connected to it reacts. This keeps parts independent: the coin says “I was collected, worth 1 point” and does not know whether a score label, a sound, or a quest system is listening."),
      gd(`extends Area2D

signal collected(points: int)

@export var points: int = 1

func _ready() -> void:
	body_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
	if not body.is_in_group("player"):
		return
	collected.emit(points)
	queue_free()`, { title: "coin.gd", caption: "The coin announces the event and removes itself. The level decides what a point means." }),
      p("`queue_free()` removes the node at the end of the frame. That is safe inside a signal. `free()` removes it immediately and can crash if other code is still using it during the same signal."),
      p("A **group** is a tag. Select the player, open the **Node** tab, and add it to the group `player`. Groups are a cheap filter and a way to find things without long node paths."),
      p("Signals can be connected in two places. The **Node → Signals** tab connects with the mouse and writes a function for you. Code connects with `.connect()` and keeps the wiring visible in one file. Pick one style; connecting twice runs the handler twice."),
      warn("If the coin disappears but the score stays at zero, the signal was emitted with nothing connected. Check the Node tab and the level script."),
      tip("Emit signals for things that happen. Call functions for things you command. A coin emits “collected”; the level does not reach into the coin to ask questions."),
    ],
    practice: {
      mode: "godot",
      brief: "Wire the coin to a level script and print a running score.",
      outcome: "The first coin prints Score: 1 and disappears. A second coin prints Score: 2.",
      fileName: "level.gd",
      steps: [
        "Select Player → Node tab → Groups → add `player`.",
        "Replace the print in `coin.gd` with the signal code above: declare `signal collected(points: int)`, check the `player` group, emit, then `queue_free()`.",
        "Select each Coin → Node tab → Groups → add `coins`. The level finds them by this group.",
        "Add a Node2D root called `Level` to `main.tscn` and attach the receiving script below as `level.gd`.",
        "Drop two Coins under Level. A node path of `$Coin` only finds the first one; use the group for the rest.",
        "Press F6, collect both coins, and read the Output panel.",
      ],
      code: `extends Node2D

var score: int = 0

func _ready() -> void:
	for coin in get_tree().get_nodes_in_group("coins"):
		coin.collected.connect(_on_coin_collected)

func _on_coin_collected(points: int) -> void:
	score += points
	print("Score: ", score)`,
      checks: [
        "Collecting the first coin prints Score: 1 and removes the coin",
        "The player is in the player group",
        "Each coin signal is connected exactly once",
      ],
      hints: ["Every coin must be in the group `coins`, or the level never connects to it.", "If the score jumps by 2, the signal is connected in both the editor and the code."],
    },
    quiz: [
      {
        q: "Why use `queue_free()` instead of `free()` on a collected coin?",
        options: ["It waits until the end of the frame, which is safe", "It hides the coin without deleting it", "It restarts the scene", "It frees the whole game"],
        answer: 0,
        why: "The node may still be part of the signal call. queue_free defers removal to a safe point; free() can crash mid-signal.",
      },
      {
        q: "What does a signal do?",
        options: ["Lets one node notify others without knowing them", "Moves a node to a new position", "Loads a scene from disk", "Pauses the game"],
        answer: 0,
        why: "A signal is a message. The emitter knows only the message; listeners decide what to do.",
      },
    ],
    terms: [["signal", "A message a node emits for others to react to."], ["emit", "Send a signal to connected functions."], ["group", "A tag used to find and filter nodes."]],
    video: { query: "godot 4 signals groups queue_free beginner" },
  }),

  lesson("G09", 3, 9, "Node paths that survive edits", {
    blurb: "Stop writing /root/Main/Level/Player. Use unique names and cached references instead.",
    minutes: 9,
    outcome: "You can get a reference to a node with $, %, or a group, and update a label without breaking when the tree moves.",
    objectives: [
      "Use $ and get_node for direct children",
      "Use %UniqueName for a node that moves in the tree",
      "Cache a reference with @onready",
    ],
    body: [
      p("`$ScoreLabel` is short for `get_node(\"ScoreLabel\")` and works for a direct child. A path like `$UI/HUD/ScoreLabel` breaks the moment someone moves a node. Two tools fix that: **unique names** and **groups**."),
      p("Right-click a node and choose **Access as Unique Name**, or click the percent icon in the Scene panel. Then `%ScoreLabel` finds it anywhere in the scene. It is stable across reparenting, which is exactly what a UI element needs."),
      gd(`extends Node2D

@onready var score_label: Label = %ScoreLabel

var score: int = 0

func add_score(points: int) -> void:
	score += points
	score_label.text = "Score: %d" % score`, { title: "level.gd", caption: "@onready fills the reference when the node is ready, after its children exist." }),
      p("`@onready var` runs just before `_ready()`. It is the right place for node references: the children exist, so the lookup succeeds. A plain `var label = %ScoreLabel` at the top of the script runs too early and gets null."),
      p("`\"Score: %d\" % score` is a format string. `%d` is an integer, `%s` is text, `%0.1f` is a float with one decimal. For several values, use an array: `\"%s: %d\" % [name, score]`."),
      warn("A node with a unique name must be marked in the editor. `%ScoreLabel` fails with “Node not found” if you never ticked Access as Unique Name."),
      tip("Cache references once with @onready instead of calling get_node every frame. It is clearer and faster."),
    ],
    practice: {
      mode: "godot",
      brief: "Add a score label that updates when you collect a coin.",
      outcome: "The label starts at Score: 0 and increases with each coin.",
      fileName: "level.gd",
      steps: [
        "In `main.tscn`, add a **CanvasLayer** then a **Label** child named `ScoreLabel` with text `Score: 0`.",
        "Right-click the label → **Access as Unique Name**.",
        "Attach the code below to the Level node and connect each coin's `collected` signal to `add_score`.",
        "Press F6 and collect coins. The label must change.",
        "Move the Label into a MarginContainer. The code still works because the name is unique.",
      ],
      code: `extends Node2D

@onready var score_label: Label = %ScoreLabel

var score: int = 0

func add_score(points: int) -> void:
	score += points
	score_label.text = "Score: %d" % score`,
      checks: [
        "The label shows Score: 0 before collecting",
        "Collecting a coin increases the number",
        "The code uses %ScoreLabel, not an absolute path",
      ],
      hints: ["A Label needs CanvasLayer if it must stay fixed when the camera moves.", "If the label is null, check that Access as Unique Name is ticked."],
    },
    quiz: [
      {
        q: "When does an `@onready` variable get its value?",
        options: ["Just before _ready runs", "At the top of the script, immediately", "Every frame", "Only after an export"],
        answer: 0,
        why: "_ready and @onready run after the node's children exist, so lookups succeed. A normal initialiser runs too early.",
      },
      {
        q: "Why is `%ScoreLabel` safer than `$UI/HUD/ScoreLabel`?",
        options: ["It survives moving the node in the tree", "It is faster than a variable", "It works without a scene", "It creates the label if missing"],
        answer: 0,
        why: "A unique name resolves by name across the scene, so reparenting the label does not break the reference.",
      },
    ],
    terms: [["@onready", "A variable initialised after the node is ready."], ["unique name", "A node name you can reach with % anywhere in the scene."], ["format string", "A string with placeholders such as %d and %s."]],
    video: { query: "godot 4 onready unique name node path" },
  }),

  /* ---------------- Module 4 ---------------- */
  lesson("G10", 4, 10, "Timers and spawning", {
    blurb: "A game needs a clock and new things to collect. Timer plus instantiate gives you both.",
    minutes: 12,
    outcome: "You can spawn a scene on a timer and place it at a random position inside the screen.",
    objectives: [
      "Connect a Timer's timeout signal",
      "Instantiate a PackedScene and add it to the tree",
      "Use randf_range safely inside a screen rectangle",
    ],
    body: [
      p("A **Timer** node emits `timeout` after a wait. Set `wait_time` in the Inspector and tick `autostart`, or call `start()` from code. It can repeat or run once."),
      p("A **PackedScene** is a saved scene you can copy at runtime. `instantiate()` makes the copy; `add_child()` puts it in the world. Without `add_child`, the node exists in memory but never appears."),
      gd(`extends Node2D

@export var coin_scene: PackedScene

@onready var spawn_timer: Timer = $SpawnTimer

func _ready() -> void:
	spawn_timer.timeout.connect(_on_spawn)

func _on_spawn() -> void:
	var coin := coin_scene.instantiate()
	coin.position = Vector2(randf_range(80, 1120), randf_range(80, 600))
	add_child(coin)`, { title: "spawner.gd", caption: "One new coin per timer tick, at a random point inside a 1200 × 680 area." }),
      p("Drag `coin.tscn` from the FileSystem into the exported **Coin Scene** slot in the Inspector. A typed `PackedScene` export only accepts scenes, so the editor prevents the wrong file."),
      p("Random positions can spawn a coin under the player or outside the camera. Constrain the rectangle to the visible play area, and keep a margin from the edges."),
      warn("Spawning forever is a memory leak with nicer graphics. Add a limit, a lifetime, or free coins when they leave the screen. Watch the remote scene tree while the game runs to see the count."),
      tip("`randf_range` returns a float; `randi_range` returns an int. Use the right one to avoid surprise decimals."),
    ],
    practice: {
      mode: "godot",
      brief: "Spawn a coin every 1.5 seconds inside the play area.",
      outcome: "New coins keep appearing in different places while the game runs.",
      fileName: "level.gd",
      steps: [
        "In `main.tscn`, add a **Timer** named `SpawnTimer`. Set Wait Time to 1.5 and turn Autostart on.",
        "Attach the code below to the Level node.",
        "Drag `coin.tscn` into the **Coin Scene** slot in the Inspector.",
        "Save `main.tscn` as `game.tscn` so you keep the simple test scene.",
        "Press F6. Watch coins appear. Collect some.",
      ],
      code: `extends Node2D

@export var coin_scene: PackedScene

@onready var spawn_timer: Timer = $SpawnTimer

func _ready() -> void:
	spawn_timer.timeout.connect(_on_spawn)

func _on_spawn() -> void:
	var coin := coin_scene.instantiate()
	coin.position = Vector2(randf_range(80, 1120), randf_range(80, 600))
	add_child(coin)`,
      checks: [
        "A new coin appears about every 1.5 seconds",
        "Coins appear in different places",
        "The game still runs smoothly after 30 seconds",
      ],
      hints: ["Autostart must be ticked, or call spawn_timer.start() in _ready.", "If no coins appear, the Coin Scene slot is probably empty."],
    },
    quiz: [
      {
        q: "What does `instantiate()` do?",
        options: ["Makes a copy of a scene in memory", "Saves the scene to disk", "Opens the scene in the editor", "Deletes the scene"],
        answer: 0,
        why: "instantiate creates a node tree from a PackedScene. add_child then puts it into the running world.",
      },
      {
        q: "Which signal does a Timer emit?",
        options: ["timeout", "pressed", "body_entered", "finished"],
        answer: 0,
        why: "Timer emits timeout each time its wait completes. Connect that signal to your spawn function.",
      },
    ],
    terms: [["PackedScene", "A saved scene you can instantiate at runtime."], ["instantiate()", "Create a node tree from a PackedScene."], ["Timer", "A node that emits timeout after a wait."]],
    video: { query: "godot 4 timer spawn enemy instantiate packedscene" },
  }),

  lesson("G11", 4, 11, "HUD, game over and restart", {
    blurb: "Put the score on screen, end the round, and let the player try again in one click.",
    minutes: 12,
    outcome: "You can build a HUD that stays in place, show a game over panel, and restart the scene.",
    objectives: [
      "Keep UI fixed with a CanvasLayer",
      "Anchor a label to a screen corner",
      "Pause the game and restart it safely",
    ],
    body: [
      p("UI does not belong in the world. A **CanvasLayer** draws above the game and does not move with the camera. Put Labels, Buttons and panels inside it."),
      p("Control nodes use **anchors** to stay in place when the window resizes. Select a Label, open **Layout → Anchors Preset**, and choose **Top Right**. The label then keeps its distance from the top-right corner at any window size."),
      gd(`extends CanvasLayer

@onready var score_label: Label = %ScoreLabel
@onready var game_over: Control = %GameOver

var score: int = 0

func add_score(points: int) -> void:
	score += points
	score_label.text = "Score: %d" % score

func end_game() -> void:
	game_over.show()
	get_tree().paused = true

func _on_restart_pressed() -> void:
	get_tree().paused = false
	get_tree().reload_current_scene()`, { title: "hud.gd", caption: "The HUD owns the score display. end_game freezes the world and shows the panel." }),
      p("`get_tree().paused = true` stops every node's processing. A restart button must keep working while paused, so set its **Process Mode** to **Always** in the Inspector. Without that, the button is frozen like everything else."),
      p("`reload_current_scene()` throws away the scene and loads it again. Score variables inside the scene reset. Values in an autoload (next lesson) survive."),
      warn("A game over panel that is visible at start means you forgot `game_over.hide()` in `_ready()`. Hide it in the editor by clicking the eye icon, or hide it in code."),
      tip("Put the HUD in its own scene once it grows. A `hud.tscn` can be instanced in the menu and the game, and it keeps the game scene readable."),
    ],
    practice: {
      mode: "godot",
      brief: "Add a visible score, a 15-second round, and a game over panel with a working restart button.",
      outcome: "The round ends by itself, the panel shows the score, and Restart starts a fresh round.",
      fileName: "hud.gd",
      steps: [
        "Add a CanvasLayer to `game.tscn`. Inside it, add a Label `ScoreLabel` (top-left) and a Control `GameOver` (full rect, hidden).",
        "Inside GameOver add a Label and a Button named `Restart` with the text `Play again`.",
        "Set the Restart button's Process Mode to **Always**. Connect its `pressed` signal to `_on_restart_pressed`.",
        "Add a Timer `RoundTimer` with Wait Time 15, One Shot on. Connect its timeout to `end_game` in the code.",
        "Paste the HUD code, wire the coin signal to `add_score`, and press F6.",
      ],
      code: `extends CanvasLayer

@onready var score_label: Label = %ScoreLabel
@onready var game_over: Control = %GameOver

var score: int = 0

func add_score(points: int) -> void:
	score += points
	score_label.text = "Score: %d" % score

func end_game() -> void:
	game_over.show()
	get_tree().paused = true

func _on_restart_pressed() -> void:
	get_tree().paused = false
	get_tree().reload_current_scene()`,
      checks: [
        "The score label stays in its corner when the window is resized",
        "The game over panel is hidden at the start",
        "Restart clears the score and starts the round again",
      ],
      hints: ["Tick Access as Unique Name on ScoreLabel and GameOver so the % references work.", "If Restart does nothing, its Process Mode is probably not Always.", "To test the label now, use a coin placed in the scene and connect its signal to `add_score`. G15 connects every spawned coin for you."],
    },
    quiz: [
      {
        q: "Why does the HUD live in a CanvasLayer?",
        options: ["It stays fixed while the world scrolls", "It runs faster", "It detects collisions", "It saves the game"],
        answer: 0,
        why: "A CanvasLayer draws in screen space and ignores the camera, so score and menus stay put.",
      },
      {
        q: "A restart button does not work while the game is paused. What is the fix?",
        options: ["Set its Process Mode to Always", "Remove the pause", "Use a Label instead", "Set its layer to 2"],
        answer: 0,
        why: "Paused nodes stop processing. Process Mode Always lets the button keep receiving input while the rest of the game is frozen.",
      },
    ],
    terms: [["CanvasLayer", "A layer drawn in screen space, above the world."], ["anchor", "A rule that keeps a UI node in place when the window resizes."], ["pause", "Freezing node processing with get_tree().paused."]],
    video: { query: "godot 4 hud canvaslayer game over restart" },
  }),

  lesson("G12", 4, 12, "Scenes, autoload and a saved best", {
    blurb: "Split the menu from the game, keep the score across scenes, and remember a best score.",
    minutes: 11,
    outcome: "You can change scenes from a menu, share values through an autoload, and save a best score to disk.",
    objectives: [
      "Change scenes with change_scene_to_file",
      "Add an autoload singleton",
      "Save and load a value with ConfigFile",
    ],
    body: [
      p("A small game has at least two scenes: a menu and the game. `get_tree().change_scene_to_file(\"res://game.tscn\")` replaces the whole current scene. Paths start with `res://`, which is the project folder."),
      p("Variables inside a scene die when the scene changes. An **autoload** (a singleton) lives for the whole app. Add one in **Project Settings → Globals → Autoload**, point it at a script, and it is available by name in every script."),
      gd(`# game_state.gd — add as Autoload with the name GameState
extends Node

const PATH := "user://save.cfg"

var best_score: int = 0

func _ready() -> void:
	load_saved()

func finish_run(score: int) -> void:
	best_score = max(best_score, score)
	save()

func save() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value("progress", "best_score", best_score)
	cfg.save(PATH)

func load_saved() -> void:
	var cfg := ConfigFile.new()
	if cfg.load(PATH) == OK:
		best_score = int(cfg.get_value("progress", "best_score", 0))`, { title: "game_state.gd", caption: "The whole autoload: best score, save and load in one file. It calls load_saved() when the app starts." }),
      p("Autoload values are not saved automatically. `ConfigFile` writes a small settings file to `user://`, a per-user folder that works on every platform. The script above is complete: paste it once and the score survives a restart."),
      warn("`user://` is not the project folder. On Windows it lives under AppData. Use it for saves so an exported game can write without admin rights."),
      tip("Keep autoloads few and boring. One GameState is normal. Five autoloads that all know each other is a design smell."),
    ],
    practice: {
      mode: "godot",
      brief: "Add a menu, a best score that survives a restart, and a Play button that loads the game.",
      outcome: "Play loads game.tscn, the best score persists after a restart, and Quit closes the window.",
      fileName: "menu.gd",
      steps: [
        "Create `menu.tscn` with a Control root and two Buttons: Play and Quit.",
        "Add an autoload: Project Settings → Globals → Autoload → choose a new `game_state.gd`, name it `GameState`.",
        "Paste the autoload script above into `game_state.gd`, and the menu script below into `menu.gd`. Connect each button's `pressed` signal.",
        "Show `GameState.best_score`, call `GameState.finish_run(score)` when the round ends, and save the score with `GameState.save()`.",
        "Set the main scene to `menu.tscn`, press F5, and play a full loop.",
      ],
      code: `extends Control

func _on_play_pressed() -> void:
	get_tree().change_scene_to_file("res://game.tscn")

func _on_quit_pressed() -> void:
	get_tree().quit()`,
      checks: [
        "Play loads the game scene",
        "Quit closes the window",
        "The best score is still there after you restart the app",
      ],
      hints: ["The autoload name is case-sensitive: GameState, not Game_state.", "If the menu never appears, set it as the main scene in Project Settings → Application → Run."],
    },
    quiz: [
      {
        q: "What is an autoload for?",
        options: ["Values and helpers that live across scene changes", "Drawing sprites", "Detecting collisions", "Compiling the game"],
        answer: 0,
        why: "An autoload is one node outside the current scene. It survives change_scene and is reachable by name everywhere.",
      },
      {
        q: "Where should a saved high score go?",
        options: ["user:// with ConfigFile or JSON", "res:// next to the exe", "The Output panel", "A Label"],
        answer: 0,
        why: "user:// is writable on every platform, including exported builds. res:// may be read-only after export.",
      },
    ],
    terms: [["autoload", "A singleton node that lives for the whole app."], ["user://", "A writable per-user folder for saves."], ["ConfigFile", "Godot's simple key/value save format."]],
    video: { query: "godot 4 autoload singleton save configfile" },
  }),

  /* ---------------- Module 5 ---------------- */
  lesson("G13", 5, 13, "Juice: tweens and feedback", {
    blurb: "The same game feels twice as good with a pop, a fade and a sound. Start with a tween.",
    minutes: 10,
    outcome: "You can animate a node with a tween and free it safely when the animation ends.",
    objectives: [
      "Create a tween and animate a property",
      "Run tweens in parallel and in sequence",
      "Free a node after its animation",
    ],
    body: [
      p("Good game feel is mostly feedback: the coin moves when you touch it, the number pops, the sound plays. A **Tween** changes a property over time without an AnimationPlayer. It is perfect for tiny reactions."),
      gd(`extends Area2D

signal collected(points: int)

@export var points: int = 1

func _ready() -> void:
	body_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
	if not body.is_in_group("player"):
		return
	set_deferred("monitoring", false)
	collected.emit(points)
	var tween := create_tween()
	tween.set_parallel(true)
	tween.tween_property(self, "scale", Vector2(1.6, 1.6), 0.08)
	tween.tween_property(self, "modulate:a", 0.0, 0.18)
	tween.chain().tween_callback(queue_free)`, { title: "coin.gd", caption: "Grow and fade at the same time, then free the coin. 80–180 ms feels snappy." }),
      p("`set_parallel(true)` runs the next tweens together. `chain()` makes the following step wait for the previous ones. `tween_callback` calls a function when its turn comes."),
      p("`monitoring` is turned off with `set_deferred` because you cannot change a physics property while the physics engine is in the middle of reporting a contact. Deferred means “do it after this step”."),
      ul(
        "80–150 ms: a click or a coin pop.",
        "200–300 ms: a menu slide.",
        "400 ms or more: slow, and usually too slow for gameplay feedback.",
      ),
      warn("A tween stops silently when its target node is freed. Free the node after the tween, not before. The code above does that."),
      tip("Add a tiny random rotation on spawn and coins stop looking like clones. One line, big difference."),
    ],
    practice: {
      mode: "godot",
      brief: "Make the coin pop, fade and disappear, then add a small particle burst.",
      outcome: "Collecting a coin feels like a reward instead of a deletion.",
      fileName: "coin.gd",
      steps: [
        "Replace the whole of `coin.gd` with the tween version below. It keeps the signal, the score export and the player-group check.",
        "Save and press F6. Collect a coin and watch the pop.",
        "Optional: add a GPUParticles2D child, set One Shot, and set `emitting = true` before the tween.",
        "Change the duration to 0.4 and feel how much slower it is. Change it back.",
      ],
      code: `extends Area2D

signal collected(points: int)

@export var points: int = 1

func _ready() -> void:
	body_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
	if not body.is_in_group("player"):
		return
	set_deferred("monitoring", false)
	collected.emit(points)
	var tween := create_tween()
	tween.set_parallel(true)
	tween.tween_property(self, "scale", Vector2(1.6, 1.6), 0.08)
	tween.tween_property(self, "modulate:a", 0.0, 0.18)
	tween.chain().tween_callback(queue_free)`,
      checks: [
        "The coin grows and fades when collected",
        "The coin disappears after the animation, not before",
        "The game stays smooth with many coins",
      ],
      hints: ["If the tween seems to do nothing, check you are tweening `self` and not a freed node.", "Create the tween inside the function, not at the top of the script."],
    },
    quiz: [
      {
        q: "What does `set_parallel(true)` do on a tween?",
        options: ["Runs the next tween steps at the same time", "Repeats the tween forever", "Pauses the game", "Makes the tween faster"],
        answer: 0,
        why: "Parallel steps share the timeline. chain() switches back to sequential steps.",
      },
      {
        q: "When is it safe to free a node that is being tweened?",
        options: ["After the tween finishes", "Before the tween starts", "During the first frame", "Never"],
        answer: 0,
        why: "Freeing the target stops the tween. Use a callback at the end of the tween chain.",
      },
    ],
    terms: [["tween", "An animation of a property over time, made in code."], ["modulate", "The colour and alpha multiplier of a CanvasItem."], ["game feel", "The small feedback that makes actions satisfying."]],
    video: { query: "godot 4 tween juice game feel" },
  }),

  lesson("G14", 5, 14, "Sound and a Windows export", {
    blurb: "Add a coin sound, then turn the project into a build you can send to someone.",
    minutes: 12,
    outcome: "You can play a sound effect and export a Windows build that runs on another PC.",
    objectives: [
      "Play an audio file with AudioStreamPlayer",
      "Install export templates",
      "Export and test a Windows build",
    ],
    body: [
      p("Godot imports `.wav` and `.ogg` files as audio streams. An **AudioStreamPlayer** plays one. Drag the file into its **Stream** slot, then call `play()`."),
      gd(`extends Node

@onready var coin_sound: AudioStreamPlayer = $CoinSound

func play_coin() -> void:
	coin_sound.play()`, { title: "sound.gd", caption: "One player is enough for a coin. Calling play() again restarts the sound." }),
      p("For many overlapping sounds, use a small pool of players or put an AudioStreamPlayer inside the coin scene. Every node that plays its own sound needs its own player."),
      p("**Exporting** has two separate steps. First install the export templates: **Editor → Manage Export Templates → Download and Install**. They are about 1 GB and match the engine version exactly. Then open **Project → Export**, add a **Windows Desktop** preset, and click **Export Project**."),
      steps(
        "Install the export templates for your exact Godot version.",
        "Project → Export → Add… → Windows Desktop.",
        "Set the app name and icon in the preset.",
        "Pick an empty folder, then click Export Project.",
        "Open the folder and run the `.exe` outside Godot. Test it before you share it.",
      ),
      warn("An exported build is not the editor. Always run the exported game once. A missing file path or a read-only save folder is invisible in the editor and obvious in the build."),
      tip("Export a ZIP of the whole folder, not just the .exe. The .pck file holds your game data unless you choose to embed it."),
    ],
    practice: {
      mode: "godot",
      brief: "Add a coin sound and export a Windows build you can open outside Godot.",
      outcome: "Collecting a coin plays a sound, and your exported game folder runs on your machine.",
      fileName: "level.gd",
      steps: [
        "Find a short coin sound (freesound.org or a Kenney pack). Save it in the project folder.",
        "Add an AudioStreamPlayer named `CoinSound` to the Level and drag the file into its Stream.",
        "Call `CoinSound.play()` when a coin is collected.",
        "Editor → Manage Export Templates → Download and Install. Wait for it to finish.",
        "Project → Export → Add Windows Desktop → Export Project. Run the exe from the folder.",
      ],
      code: `extends Node2D

@onready var coin_sound: AudioStreamPlayer = $CoinSound

func _on_coin_collected(points: int) -> void:
	coin_sound.play()`,
      checks: [
        "Collecting a coin plays the sound",
        "Export templates are installed for my Godot version",
        "The exported .exe opens and plays outside the editor",
      ],
      hints: ["If Export is greyed out, the templates are missing.", "Keep sounds short and mono for effects; music can be .ogg."],
    },
    quiz: [
      {
        q: "What must you install before you can export?",
        options: ["Export templates for your engine version", "A second editor", "The .NET SDK", "A Steam account"],
        answer: 0,
        why: "Templates contain the prebuilt engine for each platform. They must match the Godot version you use.",
      },
      {
        q: "Which node plays a sound effect?",
        options: ["AudioStreamPlayer", "Label", "Area2D", "Timer"],
        answer: 0,
        why: "AudioStreamPlayer takes an audio stream and plays it. It has 2D and 3D variants for positional sound.",
      },
    ],
    terms: [["AudioStreamPlayer", "A node that plays an audio file."], ["export template", "The prebuilt engine used to create a platform build."], ["build", "The exported game folder you can share."]],
    video: { query: "godot 4 export windows build templates" },
  }),

  lesson("G15", 5, 15, "Build your first real game", {
    blurb: "One screen, thirty seconds, one score. A small finished game teaches more than a big unfinished one.",
    minutes: 15,
    outcome: "You have a finished, exported collect-a-thon with movement, coins, a timer, a score, a best score and a restart.",
    objectives: [
      "Plan a scope small enough to finish",
      "Join the systems from this track into one game",
      "Export and share the result",
    ],
    body: [
      p("Your first game should be small enough to finish this weekend: **one screen, 30 seconds, collect coins, beat your best score**. That is a complete game loop, and it uses every idea in this track."),
      h("Build order"),
      steps(
        "Player moves and collides with the floor.",
        "Coin scene exists and can be collected.",
        "Score updates on the HUD.",
        "A round timer ends the game.",
        "Game over shows the score; restart resets the scene.",
        "Menu, best score, sound and a coin pop.",
        "Export the build and send it to one person.",
      ),
      p("Here is a complete game script that joins the pieces. It expects a `Coin` scene with a `collected(points)` signal, a HUD with unique names, two timers, and the GameState autoload from lesson 12."),
      gd(`extends Node2D

@export var coin_scene: PackedScene
@export var round_seconds: float = 30.0

@onready var score_label: Label = %ScoreLabel
@onready var time_label: Label = %TimeLabel
@onready var game_over: Control = %GameOver
@onready var final_label: Label = %FinalLabel
@onready var spawn_timer: Timer = $SpawnTimer
@onready var round_timer: Timer = $RoundTimer
@onready var restart_button: Button = %Restart

var score: int = 0

func _ready() -> void:
	game_over.hide()
	spawn_timer.timeout.connect(_spawn_coin)
	round_timer.timeout.connect(_end_round)
	restart_button.pressed.connect(_on_restart_pressed)
	round_timer.wait_time = round_seconds
	spawn_timer.start()
	round_timer.start()
	update_score()

func _process(_delta: float) -> void:
	time_label.text = "%ds" % int(ceil(round_timer.time_left))

func _spawn_coin() -> void:
	var coin := coin_scene.instantiate()
	coin.position = Vector2(randf_range(80, 1100), randf_range(80, 600))
	coin.collected.connect(_on_coin_collected)
	add_child(coin)

func _on_coin_collected(points: int) -> void:
	score += points
	update_score()

func update_score() -> void:
	score_label.text = "Score: %d" % score

func _end_round() -> void:
	spawn_timer.stop()
	GameState.finish_run(score)
	final_label.text = "Score %d  ·  Best %d" % [score, GameState.best_score]
	game_over.show()
	get_tree().paused = true

func _on_restart_pressed() -> void:
	get_tree().paused = false
	get_tree().reload_current_scene()`, { title: "game.gd", caption: "A complete round in about 40 lines. Most of the work is wiring, not code." }),
      p("`ceil(round_timer.time_left)` rounds up, so the timer shows 30 at the start and 1 just before it ends, never 0 while time remains."),
      warn("Do not add enemies, levels and a shop before the core loop works. Each new system makes the next bug harder to find. Finish, then add one thing."),
      p("When it runs, export it and put it on itch.io as a free browser or Windows game. A link that a friend can click changes how you feel about your own work."),
      tip("Join a game jam. A 48-hour deadline makes small scope a rule instead of a struggle. Godot's community runs jams all year."),
    ],
    practice: {
      mode: "godot",
      brief: "Finish the game and export it. This is the lesson where the track pays off.",
      outcome: "A friend can play your game without installing Godot.",
      fileName: "game.gd",
      steps: [
        "Build the scene: Level root, Player, Coin scene, HUD, SpawnTimer, RoundTimer.",
        "Add unique names: ScoreLabel, TimeLabel, GameOver, FinalLabel, Restart.",
        "Add a Restart Button inside GameOver. Set its Process Mode to **Always** so it works while the game is paused.",
        "Add the game script and the GameState autoload. Connect the coin signal.",
        "Play ten rounds. Fix the one thing that annoys you most.",
        "Export a Windows build, test the exe, and send it to one person.",
      ],
      code: `extends Node2D

@export var coin_scene: PackedScene
@export var round_seconds: float = 30.0

@onready var score_label: Label = %ScoreLabel
@onready var time_label: Label = %TimeLabel
@onready var game_over: Control = %GameOver
@onready var final_label: Label = %FinalLabel
@onready var spawn_timer: Timer = $SpawnTimer
@onready var round_timer: Timer = $RoundTimer
@onready var restart_button: Button = %Restart

var score: int = 0

func _ready() -> void:
	game_over.hide()
	spawn_timer.timeout.connect(_spawn_coin)
	round_timer.timeout.connect(_end_round)
	restart_button.pressed.connect(_on_restart_pressed)
	round_timer.wait_time = round_seconds
	spawn_timer.start()
	round_timer.start()
	update_score()

func _process(_delta: float) -> void:
	time_label.text = "%ds" % int(ceil(round_timer.time_left))

func _spawn_coin() -> void:
	var coin := coin_scene.instantiate()
	coin.position = Vector2(randf_range(80, 1100), randf_range(80, 600))
	coin.collected.connect(_on_coin_collected)
	add_child(coin)

func _on_coin_collected(points: int) -> void:
	score += points
	update_score()

func update_score() -> void:
	score_label.text = "Score: %d" % score

func _end_round() -> void:
	spawn_timer.stop()
	GameState.finish_run(score)
	final_label.text = "Score %d  ·  Best %d" % [score, GameState.best_score]
	game_over.show()
	get_tree().paused = true

func _on_restart_pressed() -> void:
	get_tree().paused = false
	get_tree().reload_current_scene()`,
      checks: [
        "The player moves and can collect coins",
        "The timer ends the round and shows the score",
        "Restart starts a fresh round",
        "I exported a build and opened it outside Godot",
      ],
      hints: ["Build in the order above. Test after every step.", "If the game over panel never appears, check that RoundTimer has One Shot on and that its signal is connected."],
    },
    quiz: [
      {
        q: "What is the best scope for a first game?",
        options: ["One screen and one complete loop", "A large open world", "A multiplayer RPG", "A game engine"],
        answer: 0,
        why: "A finished small game teaches the whole process: build, test, polish, export. A big unfinished one teaches only the start.",
      },
      {
        q: "In what order should you build?",
        options: ["Core loop first, polish later", "Polish first, gameplay later", "Menu first, movement last", "Export before testing"],
        answer: 0,
        why: "Get movement, collection and a score working. Then add time, UI, sound and juice on top of a stable loop.",
      },
    ],
    terms: [["game loop", "The repeating cycle of challenge, action and reward."], ["scope", "How much a project contains. Small scope finishes."], ["game jam", "A short event where you make a small game to a theme."]],
    video: { query: "godot 4 complete beginner game tutorial collect coins" },
  }),
];

const OLD_LESSONS = RAW.map((item) => {
  const rewrite = GODOT_CONTENT[item.id];
  return { ...item, ...(rewrite || {}), track: "godot", topic: TOPIC_BY_OLD_ID[item.id] || "gdscript" };
});

const BASE_BY_ID = new Map([...OLD_LESSONS, ...GODOT_LESSONS_NEW].map((item) => [item.id, item]));

const STAGE_BY_ID = new Map(GODOT_MODULES.map((stage) => [stage.id, stage]));

// All 45 lessons in learning order. `number` is the position (1-45), `m` is
// the stage id, and `stage` is the stage title for cards and the tutor.
export const GODOT_LESSONS = GODOT_CURRICULUM.flatMap(({ stage, ids }) => ids.map((id) => {
  const base = BASE_BY_ID.get(id);
  if (!base) throw new Error(`Missing Godot lesson ${id} in GODOT_CURRICULUM stage ${stage}`);
  return { ...base, m: stage, stage, stageTitle: STAGE_BY_ID.get(stage)?.title || "" };
})).map((lesson, index) => ({ ...lesson, number: index + 1 }));

export const GODOT_LESSON_BY_ID = new Map(GODOT_LESSONS.map((lesson) => [lesson.id, lesson]));

for (const topic of GODOT_TOPICS) {
  if (topic.topic) topic.lessonIds = GODOT_LESSONS.filter((lesson) => lesson.topic === topic.topic).map((lesson) => lesson.id);
}

export function godotLessonsForTopic(topicId) {
  const topic = GODOT_TOPICS.find((item) => item.id === topicId);
  if (!topic || !topic.topic) return GODOT_LESSONS;
  return GODOT_LESSONS.filter((lesson) => lesson.topic === topic.topic);
}
