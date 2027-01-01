// Rewritten step-by-step teaching content for the Godot track (G01-G15).
// Applied over the lesson definitions in godot.js: outcome, objectives and body
// come from here; practice, quiz, terms and video stay in godot.js.
import { h, p, ul, code, tip, warn, steps, table, check } from "./schema.js";

const gd = (source, opts = {}) => code(source, { lang: "gdscript", ...opts });

export const GODOT_CONTENT = {
  G01: {
    outcome: "You can install Godot 4, create a project, name the four main panels, and run a scene that shows something you made.",
    objectives: [
      "Create a Godot 4 project called first-game",
      "Name the Scene, FileSystem, Viewport and Inspector panels",
      "Run the current scene with F6 and the whole project with F5",
    ],
    body: [
      p("Godot is a free game engine. You build a game from **nodes** (small parts like a sprite, a timer or a label) and write **GDScript**, a language that looks and indents like Python. Press a key and a game window opens. Seeing your code move on screen is what makes game programming stick."),
      h("Step 1 — Install the standard build"),
      p("Go to **godotengine.org/download** and get the standard build for your system. Godot needs no installer: the `.exe` file is the whole editor. Unzip it into a folder you can find again."),
      steps(
        "Open Godot and click **Create** to start a new project.",
        "Name it `first-game` and choose **Compatibility** as the renderer. It runs well on older laptops.",
        "Click **Create & Edit**. The editor opens with an empty 2D scene.",
      ),
      p("Godot keeps every project in one folder. Inside it, `project.godot` stores the settings and `res://` always means the project folder."),
      check("You want to write GDScript. Which download should you pick?", ["The .NET build", "The standard build", "A C# compiler"], 1, "The standard build includes GDScript and the full editor. The .NET build is for C# and adds files you do not need in this track."),
      h("Step 2 — Learn the four panels"),
      p("The editor looks busy at first, but you will spend almost all your time in four panels:"),
      table(["Panel", "What it shows"], [
        ["Scene", "The tree of nodes in the scene you are editing."],
        ["FileSystem", "Every file in the project: scenes, scripts, images and sounds."],
        ["Viewport", "The picture of the scene and the game window when it runs."],
        ["Inspector", "The settings of the selected node, such as size, colour and speed."],
      ]),
      h("Step 3 — Run a scene"),
      p("A **script** is a text file attached to a node. The function `_ready()` runs once, when the node enters the scene tree. `print()` writes a line to the **Output** panel."),
      gd(`extends Node2D

func _ready() -> void:
\tprint("Godot is running")`, { title: "hello.gd", caption: "Every script starts with extends and the node type it belongs to. The tab before print is part of the syntax." }),
      p("Press **F6** to run the current scene. Press **F5** to run the whole project from its main scene. F6 is faster while you build one small piece."),
      gd(`extends Node2D

func _process(delta: float) -> void:
\trotation += delta`, { title: "spin.gd", caption: "Every frame adds a small turn. `_process` runs continuously while the scene is open." }),
      check("You changed a colour and want to see it at once. Which key is fastest?", ["F5, run the whole project", "F6, run the current scene", "F1, open the help"], 1, "F6 runs only the scene you are editing, so it opens faster while you build. Use F5 when you want to test the whole project."),
      h("Worked example: a rectangle made in code"),
      gd(`extends Node2D

func _ready() -> void:
\tvar box := ColorRect.new()
\tbox.size = Vector2(400, 240)
\tbox.color = Color.CRIMSON
\tadd_child(box)`, { title: "Worked example: draw a colour rectangle", caption: "The editor does the same steps for you when you add a ColorRect by hand." }),
      table(["Line", "What happens"], [
        ["`extends Node2D`", "This script belongs to a Node2D, which has a position in 2D space."],
        ["`var box := ColorRect.new()`", "Creates a new, independent ColorRect node in memory."],
        ["`box.size = Vector2(400, 240)`", "Sets its width to 400 pixels and its height to 240."],
        ["`box.color = Color.CRIMSON`", "Chooses a built-in named colour."],
        ["`add_child(box)`", "Puts the node into the scene tree. Before this line it cannot draw."],
      ]),
      warn("If code from a tutorial mentions `KinematicBody2D` or a bare `onready` keyword, it was written for Godot 3 and will not run in Godot 4.\n\nGodot inserts tabs, not four spaces. Never mix tabs and spaces in the same block or the script fails to load."),
      h("What to remember"),
      ul(
        "A project lives in one folder, and `res://` points at it.",
        "Nodes are the building blocks; the Scene panel shows how they connect.",
        "F6 runs the current scene, F5 runs the whole project.",
        "A node outside the scene tree does not draw or run until it is added as a child.",
      ),
    ],
  },

  G02: {
    outcome: "You can build a Player scene with a sprite, explain how parent transforms and node paths work, and instance the scene in another scene.",
    objectives: [
      "Read and change the scene tree",
      "Explain why children move with their parent",
      "Save a scene and place a copy inside another scene",
    ],
    body: [
      p("A player in a 2D game is rarely one object. It is a body for physics, a sprite for the picture and a shape for collisions. Godot keeps these together as a **scene tree**: one root node with children under it. Move the root and the whole player moves as one."),
      h("Step 1 — Read the tree and its transforms"),
      p("A **scene** is a saved tree of nodes stored in a `.tscn` file. The top node is the root. A child's `position` is measured from its parent, so moving the parent carries every child along. In 2D, `+x` goes right and `+y` goes down."),
      gd(`extends Node2D

func _ready() -> void:
\tprint(position)
\tprint($Sprite.position)
\tposition += Vector2(30, 0)`, { title: "player.gd", caption: "The root moves 30 pixels right. The sprite keeps its local offset and travels with it." }),
      check("You move a parent Node2D ten pixels to the right. What happens to its children?", ["They stay where they were", "They move ten pixels right with it", "They reset to zero"], 1, "A child's position is relative to its parent. Moving the parent moves every child by the same amount."),
      h("Step 2 — Pick the right node for the job"),
      p("Each node type has one clear job. You only need a few to build a whole game:"),
      table(["Node", "Job"], [
        ["Node2D", "A position, rotation and scale in 2D space."],
        ["Sprite2D", "Draws a texture."],
        ["CharacterBody2D", "A body you move with code, with collision and floor checks."],
        ["Area2D", "Notices overlaps without blocking anything."],
        ["Label", "Draws text on screen."],
      ]),
      check("A coin should be collected but never block the player. Which node fits?", ["StaticBody2D", "CharacterBody2D", "Area2D"], 2, "Area2D only detects when something overlaps it, so the player passes through. Bodies like StaticBody2D are solid and would act like a wall."),
      h("Step 3 — Build, save and instance"),
      p("The editor performs the same actions as code: `Node.new()` creates a node and `add_child()` puts it in the tree. Name nodes after their job, because the name becomes the path you type in scripts."),
      gd(`extends Node2D

func _ready() -> void:
\tvar label := Label.new()
\tlabel.text = "Made in code"
\tlabel.position = Vector2(40, 40)
\tadd_child(label)`, { title: "build_scene.gd", caption: "A node made with new() stays invisible until add_child() adds it to the tree." }),
      p("A saved scene is reusable. Drag `player.tscn` into another scene and Godot creates an **instance**, a fresh copy. Each instance has its own position and state, so changing one copy never changes the others."),
      h("Worked example: a reusable Player scene"),
      gd(`extends Node2D

func _ready() -> void:
\tprint("Player is ready")
\tscale = Vector2(1.5, 1.5)`, { title: "Worked example: scale the whole player", caption: "Scaling the root scales the body, sprite and hitbox together." }),
      table(["Line", "What happens"], [
        ["`extends Node2D`", "The script is attached to the Player root, not to the sprite."],
        ["`print(\"Player is ready\")`", "Confirms the node entered the tree when the scene runs."],
        ["`scale = Vector2(1.5, 1.5)`", "Makes the root 50 percent larger. Every child grows with it."],
      ]),
      p("In the practice you will rename the root `Player`, add a Sprite2D named `Sprite`, and save the result as `player.tscn`. You will reuse this scene for the rest of the track."),
      warn("`$Sprite` is short for `get_node(\"Sprite\")` and must match the child's name and spelling exactly. A missing child stops the script with a “Node not found” error.\n\nMoving the sprite instead of the root leaves the collision shape behind. Move the root node so the whole player stays together."),
      h("What to remember"),
      ul(
        "A scene is a tree of nodes with one root.",
        "Child positions are relative to the parent, so the parent carries its children.",
        "`$Name` gets a direct child by name.",
        "A scene instanced in another scene creates independent copies.",
      ),
    ],
  },

  G03: {
    outcome: "You can attach a script to a node, print to the Output panel, and explain when `_ready()` and `_process(delta)` run.",
    objectives: [
      "Create a script from the Inspector and attach it to a node",
      "Use `_ready()` for setup and `_process(delta)` for every-frame work",
      "Read script errors in the Output and Debugger panels",
    ],
    body: [
      p("A node can hold a **script**: a text file that tells it what to do. Scripts are where a game stops being a picture and starts reacting. Select a node, click **Attach Script** in the Inspector, and Godot creates a `.gd` file whose first line is `extends`, naming the node type."),
      h("Step 1 — Attach a script and run _ready"),
      p("Godot calls two functions without you asking. `_ready()` runs once, when the node enters the scene tree. Use it for setup: reading children, connecting signals and setting starting values."),
      gd(`extends Node2D

func _ready() -> void:
\tprint("Player ready")`, { title: "player.gd", caption: "Select the Player node, attach this script, and press F6. Read the Output panel at the bottom." }),
      p("`print()` shows text in the **Output** panel. It is the fastest way to check what a script sees. Print a value, run, read it, then remove the line."),
      check("You need to set a label's starting text once. Which function is the right place?", ["`_ready()`", "`_process(delta)`", "`_draw()`"], 0, "`_ready()` runs once when the node enters the tree, which is exactly right for setup. `_process` runs every frame and would repeat the work."),
      h("Step 2 — Run code every frame with _process"),
      p("`_process(delta)` runs once per drawn frame. `delta` is the time in seconds since the previous frame. Multiply a speed by `delta` and the movement is the same on a slow or a fast machine."),
      gd(`extends Node2D

var spin_speed: float = 2.0

func _process(delta: float) -> void:
\trotation += spin_speed * delta`, { title: "spin.gd", caption: "The node turns two radians per second, whatever the frame rate." }),
      p("GDScript uses **tabs** for indentation. The typed function signature `-> void` means the function returns nothing. Function names are case-sensitive: `_process` is not `_Process`."),
      check("What does `delta` hold inside `_process(delta)`?", ["The number of frames so far", "Seconds since the previous frame", "The node's rotation"], 1, "`delta` is the time since the last frame. Multiplying by it keeps speed steady across different computers."),
      h("Step 3 — Count frames without flooding the Output"),
      p("`_ready` runs once and `_process` runs many times, so the same script can show both. Guard the print with a condition so it appears once:"),
      gd(`extends Node2D

var frames: int = 0

func _ready() -> void:
\tprint("Player ready")

func _process(delta: float) -> void:
\tframes += 1
\tif frames == 3:
\t\tprint("Three frames in")`, { title: "Worked example: ready once, process many times", caption: "Move the print out of the if and the panel fills with a line every frame." }),
      table(["Line", "What happens"], [
        ["`extends Node2D`", "Godot knows this script controls a Node2D."],
        ["`var frames: int = 0`", "Creates a typed counter that starts at zero."],
        ["`_ready()`", "Runs once and prints the first message."],
        ["`frames += 1`", "Adds one on every frame."],
        ["`if frames == 3:`", "Lets the second message print on the third frame only."],
      ]),
      h("Worked example check"),
      p("The worked example above is the script you will build in the practice. The Output panel should show `Player ready` and then `Three frames in` exactly once."),
      check("The practice says the message must appear once, not every frame. Why is the `if` line needed?", ["It makes the script run faster", "It limits the print to one chosen frame", "It connects the script to the node"], 1, "Without the `if`, print runs in every `_process` call, which floods the Output panel and hides useful messages."),
      warn("A script that does nothing is usually not attached to the running scene, or its node is not in the tree. Select the node and check that the script icon appears beside it in the Scene panel.\n\nA misspelled function such as `_redy` never runs and causes no error. Godot colours real syntax errors red in the script editor; hover the underline to read the cause."),
      h("What to remember"),
      ul(
        "Attach a script to one node; `extends` names that node's type.",
        "`_ready()` runs once for setup; `_process(delta)` runs every frame.",
        "Multiply per-second values by `delta` to stay frame-rate independent.",
        "`print()` writes to the Output panel; never print every frame without a guard.",
      ),
    ],
  },

  G04: {
    outcome: "You can declare typed variables and constants, explain int and float division, and expose a value to the Inspector with `@export`.",
    objectives: [
      "Use `var`, `const` and typed declarations",
      "Explain why `7 / 2` and `7.0 / 2.0` give different answers",
      "Edit an exported value in the Inspector and see it reach the script",
    ],
    body: [
      p("A game is full of numbers you want to adjust: run speed, jump height, gravity. **Variables** store those numbers while the game runs. When a value can be tuned, Godot can show it in the Inspector so you can change it without touching code."),
      h("Step 1 — Store values with var and const"),
      p("`var` creates a value that can change. `const` creates a value that never changes after it is set. Add a type after a colon to tell Godot what kind of value belongs there; `:=` lets Godot infer the type from the starting value."),
      gd(`extends CharacterBody2D

@export var speed: float = 300.0
@export var jump_force: float = -420.0

var score: int = 0
const MAX_HEALTH: int = 3

func _ready() -> void:
\tprint("Speed is ", speed)`, { title: "player.gd", caption: "@export places Speed and Jump Force in the Inspector. They are still normal variables in code." }),
      check("Which line creates a value that must never change while the game runs?", ["`var score: int = 0`", "`const MAX_HEALTH: int = 3`", "`@export var speed: float = 300.0`"], 1, "`const` marks a fixed value such as a limit or a name. `var` and `@export` values can change at any time."),
      h("Step 2 — Choose the right type"),
      p("Every value has a type, and the type decides what the value can do:"),
      table(["Type", "Example", "Use it for"], [
        ["int", "`3`", "Counts, scores and lives"],
        ["float", "`3.0`", "Speed, time and positions"],
        ["String", "`\"hello\"`", "Text and labels"],
        ["bool", "`true`", "Yes or no flags"],
        ["Vector2", "`Vector2(120, 0)`", "2D positions and directions"],
      ]),
      p("Division is the classic trap. Two ints give an int result, so any fraction is thrown away. Use a float on at least one side when you need the exact answer."),
      gd(`var whole: int = 7 / 2
var precise: float = 7.0 / 2.0
print(whole)
print(precise)`, { title: "division.gd", caption: "`whole` prints 3. `precise` prints 3.5. Timers and averages need floats." }),
      check("What does `7 / 2` print in GDScript?", ["3", "3.5", "4"], 0, "Both numbers are ints, so the result is an int and the half is dropped. Write `7.0 / 2.0` to get 3.5."),
      h("Step 3 — Tune values in the Inspector"),
      p("Put tunable numbers at the top of the script and mark them with `@export`. Select the node, find **Script Variables** in the Inspector, and change the value there. Press F6 and the new value reaches the script."),
      gd(`extends Node2D

@export var speed: float = 300.0
@export var label_text: String = "Ready"

func _ready() -> void:
\tprint(label_text, " at ", speed)`, { title: "tuning.gd", caption: "The Inspector shows Speed and Label Text under Script Variables." }),
      p("An exported value needs a type or a starting value so the Inspector knows which field to draw. `@export var speed` alone is an error; `@export var speed: float = 300.0` works."),
      check("You set Speed to 500 in the Inspector, then read the script and see `= 300.0`. What does the game print?", ["300.0", "500.0", "An error"], 1, "The Inspector value is stored with the scene and overrides the script's default. That is why you can tune each scene without editing code."),
      h("Worked example: an exported speed"),
      gd(`extends Node2D

@export var speed: float = 300.0

func _ready() -> void:
\tprint("Speed is ", speed)`, { title: "Worked example: prove the Inspector value arrives", caption: "This is the script for the practice. Change Speed to 500 in the Inspector and run with F6." }),
      table(["Line", "What happens"], [
        ["`extends Node2D`", "The script is attached to a Node2D. In the practice, replace it with `CharacterBody2D` later."],
        ["`@export var speed: float = 300.0`", "Adds a Speed field to the Inspector and gives it a default."],
        ["`print(\"Speed is \", speed)`", "Print joins both parts with no extra space, so the output reads Speed is 500."],
      ]),
      warn("If the Speed field does not appear, the `@export` line is probably inside a function. It must sit outside every function at the top of the script. Save the script and select the node again.\n\nDo not name a variable with a space or a hyphen. Use `snake_case`: `jump_force`, not `jump-force`."),
      h("What to remember"),
      ul(
        "`var` can change; `const` cannot.",
        "Types catch mistakes early: `int`, `float`, `String`, `bool`, `Vector2`.",
        "Int division drops the fraction; use floats for exact answers.",
        "`@export` puts a variable in the Inspector for fast tuning.",
      ),
    ],
  },

  G05: {
    outcome: "You can move a CharacterBody2D with the arrow keys using `Input.get_vector`, set its velocity, and call `move_and_slide()` in a physics-safe way.",
    objectives: [
      "Read two axes with `Input.get_vector`",
      "Set velocity in pixels per second and call `move_and_slide()`",
      "Pick top-down or platformer motion for the game you build",
    ],
    body: [
      p("A character that responds to the keyboard is the first moment a game feels alive. Godot already knows the arrow keys, so you do not need to set up input actions to begin. You read the keys, set a speed and let the physics engine move the body."),
      h("Step 1 — Read the keys"),
      p("`Input.get_axis(negative, positive)` returns a number from -1 to 1 for one direction. `Input.get_vector` does the same for two axes at once and shortens diagonals, so moving up-right is not faster than moving right."),
      gd(`extends Node2D

func _ready() -> void:
\tvar direction := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
\tprint(direction)`, { title: "read_keys.gd", caption: "Hold the arrow keys while this scene runs. The printed vector stays inside a circle of radius 1." }),
      check("What does `Input.get_vector` return when you hold right and down together?", ["`Vector2(1, 1)`", "A vector shorter than 1 on each axis, about 0.7", "`Vector2(0, 0)`"], 1, "The vector is normalised when its length would pass 1, so diagonals are not faster. Each axis becomes about 0.7."),
      h("Step 2 — Set velocity and move the body"),
      p("A `CharacterBody2D` has a `velocity` property measured in **pixels per second**, and a method `move_and_slide()` that moves the body and slides it along walls. Set `velocity`, then call `move_and_slide()` once per physics frame."),
      gd(`extends CharacterBody2D

@export var speed: float = 300.0

func _physics_process(_delta: float) -> void:
\tvar direction := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
\tvelocity = direction * speed
\tmove_and_slide()`, { title: "player.gd", caption: "Top-down movement in six lines. Without input, direction is zero and the player stops." }),
      p("Put movement in `_physics_process`, not `_process`. Physics runs at a fixed rate (60 times per second by default), which keeps collisions stable on every machine."),
      check("Where does movement that checks collisions belong?", ["`_ready()`", "`_process(delta)`", "`_physics_process(delta)`"], 2, "Physics runs at a fixed rate, so velocity and collisions stay predictable there. `_process` follows the display frame rate and is for visuals."),
      h("Step 3 — Choose top-down or platformer"),
      p("For a platformer, only the x axis comes from the player. Gravity controls the y axis, and the body keeps its **Grounded** motion mode. For a top-down game, set the body's **Motion Mode** to **Floating** in the Inspector."),
      gd(`func _physics_process(delta: float) -> void:
\tvelocity.x = Input.get_axis("ui_left", "ui_right") * speed
\tvelocity.y += gravity * delta
\tmove_and_slide()`, { title: "platformer_move.gd", caption: "The player controls left and right. Gravity owns the vertical speed." }),
      p("A CharacterBody2D also needs a **CollisionShape2D** child. Without a shape, the body still moves but it cannot hit walls or detect a floor. Add the shape early so collisions work when you need them."),
      check("The player moves but passes straight through walls. What is the first thing to check?", ["The Speed value in the Inspector", "Whether the player has a CollisionShape2D and the wall has a shape", "Whether the script uses `_process`"], 1, "Physics only sees collision shapes. No shape means no contact, even when the sprites overlap on screen."),
      h("Worked example: move a player with arrow keys"),
      gd(`extends CharacterBody2D

@export var speed: float = 300.0

func _physics_process(_delta: float) -> void:
\tvar direction := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
\tvelocity = direction * speed
\tmove_and_slide()`, { title: "Worked example: a complete top-down controller", caption: "This is the practice script. Set Motion Mode to Floating and run with F6." }),
      table(["Line", "What happens"], [
        ["`extends CharacterBody2D`", "Gives the script access to `velocity` and `move_and_slide()`."],
        ["`@export var speed`", "Shows Speed in the Inspector; the practice asks you to try 600."],
        ["`Input.get_vector(...)`", "Reads all four arrow keys as one direction vector."],
        ["`velocity = direction * speed`", "Turns the direction into pixels per second."],
        ["`move_and_slide()`", "Moves the body, stops it at solid shapes and slides along walls."],
      ]),
      warn("If nothing moves, check that the script is attached to the CharacterBody2D that is running, not to its Sprite2D child.\n\nIf the player slides on its own, print `velocity` in `_physics_process` and look for a stray value. Releasing every key must make the direction zero."),
      h("What to remember"),
      ul(
        "`Input.get_axis` reads one axis; `Input.get_vector` reads two without faster diagonals.",
        "`velocity` is in pixels per second.",
        "`move_and_slide()` moves the body and handles walls and floors.",
        "Movement code goes in `_physics_process`; a CharacterBody2D needs a CollisionShape2D.",
      ),
    ],
  },

  G06: {
    outcome: "You can add gravity and a jump to a CharacterBody2D, allow a jump only from the floor, and explain why `move_and_slide` already applies delta.",
    objectives: [
      "Explain delta and avoid multiplying velocity by it before `move_and_slide()`",
      "Add gravity to the vertical velocity every physics frame",
      "Use `is_on_floor()` to allow a jump only from the ground",
    ],
    body: [
      p("A jump feels right when it is the same on every computer. A game may run at 30, 60 or 144 frames per second, so code that adds a fixed amount per frame runs at different speeds. **delta** solves that: it is the time since the last frame, in seconds."),
      h("Step 1 — Make change depend on time, not frames"),
      p("When you change a position or an angle yourself, multiply the speed by `delta`. The total change over one second is then the same at any frame rate."),
      gd(`extends Node2D

var elapsed: float = 0.0

func _process(delta: float) -> void:
\telapsed += delta
\trotation += 2.0 * delta`, { title: "rotate.gd", caption: "After one second the node has turned about two radians, even if the frame rate changes." }),
      check("A friend's PC runs the game at twice your frame rate. What does multiplying a speed by `delta` do?", ["It doubles the speed on their PC", "It keeps the speed per second the same on both PCs", "It has no effect"], 1, "`delta` is smaller when frames arrive faster, so the product stays the same over one second."),
      h("Step 2 — Let move_and_slide handle delta"),
      p("`CharacterBody2D` is the friendly exception. `velocity` is already measured per second, and `move_and_slide()` applies the physics delta inside itself. Do not multiply `velocity` by `delta` before calling it, or the player will crawl."),
      check("You write `velocity.y += gravity` and then `move_and_slide()`. What goes wrong?", ["The player jumps too high", "Gravity gets stronger every second", "Gravity is applied per frame instead of per second"], 2, "Without `* delta`, gravity adds the same amount each frame, so the fall speed depends on the frame rate. The jump stays floaty on fast PCs and heavy on slow ones."),
      h("Step 3 — Add gravity and a grounded jump"),
      p("Gravity is a change in vertical speed. Add it while the body is in the air. Negative y is up, so jumping means setting `velocity.y` to a negative number once. `is_on_floor()` becomes true only after `move_and_slide()` finds a floor."),
      gd(`extends CharacterBody2D

@export var speed: float = 300.0
@export var jump_force: float = -520.0
@export var gravity: float = 1400.0

func _physics_process(delta: float) -> void:
\tif not is_on_floor():
\t\tvelocity.y += gravity * delta

\tif Input.is_action_just_pressed("ui_accept") and is_on_floor():
\t\tvelocity.y = jump_force

\tvelocity.x = Input.get_axis("ui_left", "ui_right") * speed
\tmove_and_slide()`, { title: "player_platformer.gd", caption: "A complete platformer controller: gravity while airborne, one jump from the floor." }),
      p("Tuning ranges to start with: speed 250 to 350, gravity 1200 to 1800, jump force -400 to -600. Change one number, run the scene, and feel the difference."),
      check("Why does the player fall through a floor drawn with a ColorRect?", ["The colour is too dark", "A drawing has no collision shape", "Gravity is too high"], 1, "Physics only sees shapes. Add a StaticBody2D with a CollisionShape2D and put the ColorRect under it for the picture."),
      h("Worked example: the platformer controller"),
      gd(`extends CharacterBody2D

@export var speed: float = 300.0
@export var jump_force: float = -520.0
@export var gravity: float = 1400.0

func _physics_process(delta: float) -> void:
\tif not is_on_floor():
\t\tvelocity.y += gravity * delta
\tif Input.is_action_just_pressed("ui_accept") and is_on_floor():
\t\tvelocity.y = jump_force
\tvelocity.x = Input.get_axis("ui_left", "ui_right") * speed
\tmove_and_slide()`, { title: "Worked example: gravity, jump and run", caption: "The jump only starts when the body is on the floor, so holding Space does not double jump." }),
      table(["Line", "What happens"], [
        ["`if not is_on_floor():`", "Checks whether the body is in the air."],
        ["`velocity.y += gravity * delta`", "Adds downward speed for this frame, in per-second units."],
        ["`is_action_just_pressed(\"ui_accept\")`", "True only on the frame Space or Enter goes down."],
        ["`velocity.y = jump_force`", "Replaces the fall speed with one upward impulse."],
        ["`velocity.x = ... * speed`", "Sets left and right; the player stops when no key is held."],
        ["`move_and_slide()`", "Moves the body and updates `is_on_floor()` for the next frame."],
      ]),
      warn("If the player falls through the floor, a collision shape is missing or too thin. Turn on **Debug → Visible Collision Shapes** while the game runs to see what physics sees.\n\nIf double jumps work, `is_on_floor()` never becomes false. Check that the floor has a shape and that the player's shape sits on the body, not the sprite."),
      h("What to remember"),
      ul(
        "`delta` is the seconds since the last frame; use it for gravity and anything you move yourself.",
        "`velocity` is per second, so never multiply it by `delta` before `move_and_slide()`.",
        "Negative y is up; a jump sets a negative `velocity.y`.",
        "`is_on_floor()` allows a jump only from solid ground.",
      ),
    ],
  },

  G07: {
    outcome: "You can choose between a solid body and a trigger area, add a matching CollisionShape2D, and set layers and masks so only the right objects react.",
    objectives: [
      "Choose between a body and an Area2D for a game object",
      "Add and size a CollisionShape2D to match the art",
      "Set a layer and a mask so a coin notices only the player",
    ],
    body: [
      p("There are two kinds of contact in a 2D game. **Solid** contact stops a body: walls, floors and crates. **Trigger** contact only notices an overlap: coins, checkpoints and damage zones. Picking the wrong one turns a coin into a wall."),
      h("Step 1 — Solid or trigger"),
      p("Use StaticBody2D or CharacterBody2D when the player must stop. Use **Area2D** when something only needs to know who touched it. An Area2D never pushes or blocks another body."),
      gd(`extends Area2D

func _ready() -> void:
\tbody_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
\tprint(body.name, " entered")`, { title: "coin.gd", caption: "The area prints the name of any body that enters and lets that body keep moving." }),
      check("A checkpoint should save the game when the player walks through it. Which node should be its root?", ["StaticBody2D", "Area2D", "CharacterBody2D"], 1, "A checkpoint only notices the player, so Area2D is right. A body would block the player like a wall."),
      h("Step 2 — Add a shape physics can see"),
      p("Physics ignores your sprite. It sees a **CollisionShape2D** child. Add one under the Area2D or body, pick a circle or rectangle in the Inspector, and drag the handles until the shape fits the picture. A coin's circle should be slightly smaller than the art so collecting feels fair."),
      table(["Node", "Needs a CollisionShape2D?", "What physics does"], [
        ["CharacterBody2D", "Yes", "Moves with code and stops at solid shapes."],
        ["StaticBody2D", "Yes", "Stays still and blocks moving bodies."],
        ["Area2D", "Yes", "Reports when a body or area overlaps it."],
        ["Sprite2D", "No", "Only draws a picture; physics never sees it."],
      ]),
      h("Step 3 — Layers and masks"),
      p("A **layer** says “what am I?”. A **mask** says “what do I notice?”. Put the player on layer 2. Set the coin's mask to layer 2 only. The coin then notices the player and nothing else, so coins never trigger each other."),
      gd(`extends Area2D

func _ready() -> void:
\tmonitoring = true
\tmonitorable = false`, { title: "coin_settings.gd", caption: "Monitoring lets the area notice bodies. Monitorable lets other areas notice it; a coin does not need that." }),
      p("Turn on **Debug → Visible Collision Shapes** and run the scene. Pink outlines show exactly what the engine sees. Debugging collisions is faster with your eyes than with print statements."),
      check("The coin has layer 3 and mask 0. The player is on layer 2. Does `body_entered` fire?", ["Yes, because both are on layer 2", "No, because the coin does not scan layer 2", "Yes, masks do not matter"], 1, "The coin's mask decides what it notices. With mask 0 it notices nothing, even though the player exists on layer 2."),
      h("Worked example: a coin that notices only the player"),
      gd(`extends Area2D

func _ready() -> void:
\tbody_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
\tif not body.is_in_group("player"):
\t\treturn
\tprint("Collected by ", body.name)`, { title: "Worked example: filter the overlap by group", caption: "The group check adds a second guard on top of layers and masks." }),
      table(["Line", "What happens"], [
        ["`extends Area2D`", "The script belongs to a trigger that never blocks."],
        ["`body_entered.connect(...)`", "Calls the handler once for each body that enters."],
        ["`if not body.is_in_group(\"player\"):`", "Ignores other bodies that happen to overlap."],
        ["`return`", "Stops the handler early for anything that is not the player."],
        ["`print(...)`", "Confirms the right body was noticed."],
      ]),
      warn("`body_entered` fires for physics bodies. `area_entered` fires for other areas. Connecting the wrong signal gives no error and no result.\n\nThe CollisionShape2D must be a child of the Area2D, not of the Sprite2D. A shape under the sprite is not part of the trigger."),
      h("What to remember"),
      ul(
        "Use bodies for solid contact and Area2D for triggers.",
        "Physics sees CollisionShape2D children, not sprites.",
        "A layer says what I am; a mask says what I notice.",
        "Debug → Visible Collision Shapes shows what the engine sees.",
      ),
    ],
  },

  G08: {
    outcome: "You can declare and emit a signal with data, connect it in code, free a collected node safely with `queue_free()`, and find nodes by group.",
    objectives: [
      "Declare a signal and emit it with a value",
      "Connect a signal from code and keep it connected once",
      "Use `queue_free()` and groups for safe cleanup and lookup",
    ],
    body: [
      p("When a coin is collected, the score must go up and a sound should play. The coin should not know what a score label is. A **signal** solves this: the coin announces “I was collected, worth 1 point” and any interested node listens."),
      h("Step 1 — Declare and emit a signal"),
      p("Declare a signal near the top of the script. Add `(points: int)` to pass data with it. `emit()` sends the message to every connected function."),
      gd(`extends Area2D

signal collected(points: int)

@export var points: int = 1

func _ready() -> void:
\tbody_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
\tif not body.is_in_group("player"):
\t\treturn
\tcollected.emit(points)
\tqueue_free()`, { title: "coin.gd", caption: "The coin announces the event and removes itself. It never mentions a score." }),
      check("Why is a signal better than calling a score label directly from the coin?", ["The coin does not need to know which nodes listen", "Signals make the game run faster", "Signals save the score to disk"], 0, "The emitter only describes what happened. The level, a sound or a quest system can listen without the coin changing."),
      h("Step 2 — Remove the node safely"),
      p("`queue_free()` removes the node at the end of the current frame. That is safe inside a signal handler because other code may still be using the node. `free()` removes it at once and can crash in the middle of a signal."),
      check("You replace `queue_free()` with `free()` inside `body_entered`. What can happen?", ["Nothing changes", "The game can crash while the signal is still running", "The coin stays in the scene"], 1, "`free()` deletes the node immediately, even though the physics engine is still reporting the overlap. `queue_free()` waits for a safe point at the end of the frame."),
      h("Step 3 — Connect from the level and use groups"),
      p("A **group** is a tag on a node. Add the player to the group `player` and every coin to `coins`. The level finds all coins with `get_nodes_in_group` and connects each signal once."),
      gd(`extends Node2D

var score: int = 0

func _ready() -> void:
\tfor coin in get_tree().get_nodes_in_group("coins"):
\t\tcoin.collected.connect(_on_coin_collected)

func _on_coin_collected(points: int) -> void:
\tscore += points
\tprint("Score: ", score)`, { title: "level.gd", caption: "One loop connects every coin in the group, including coins added later if you call it again." }),
      p("If the score jumps by two for one coin, the signal was connected twice: once in the editor's Node tab and once in code. Pick one style per signal."),
      check("A coin disappears but the score stays at zero. What is the most likely cause?", ["`queue_free()` ran too early", "Nothing is connected to the coin's `collected` signal", "The coin is not on layer 2"], 1, "The coin emitted its signal, but no function was listening. Check that each coin is in the `coins` group and the Level script connected it."),
      h("Worked example: coin to level to score"),
      gd(`extends Node2D

var score: int = 0

func _ready() -> void:
\tfor coin in get_tree().get_nodes_in_group("coins"):
\t\tcoin.collected.connect(_on_coin_collected)

func _on_coin_collected(points: int) -> void:
\tscore += points
\tprint("Score: ", score)`, { title: "Worked example: the receiving level script", caption: "The coin sends a number; the level decides that a number means score." }),
      table(["Line", "What happens"], [
        ["`for coin in ...`", "Visits every node tagged with the `coins` group."],
        ["`coin.collected.connect(...)`", "Subscribes the level to each coin's signal once."],
        ["`_on_coin_collected(points)`", "Receives the value the coin passed to `emit`."],
        ["`score += points`", "Adds the coin's value to the running total."],
        ["`print(\"Score: \", score)`", "Shows Score: 1, then Score: 2, in the Output panel."],
      ]),
      warn("A node that is not in the `coins` group is never connected. Add every coin instance to the group, or connect it when it is created.\n\nEmit signals for things that happened and call functions for things you command. Keep the coin's job small."),
      h("What to remember"),
      ul(
        "A signal lets one node tell others without knowing them.",
        "Declare a signal with its data, then call `emit(points)`.",
        "Use `queue_free()` to remove a node safely.",
        "Groups tag nodes so code can find and filter them.",
      ),
    ],
  },

  G09: {
    outcome: "You can reach nodes with `$`, unique names (`%Name`) and `@onready` variables, and update a label without breaking when the tree changes.",
    objectives: [
      "Use `$` and unique names to reach nodes safely",
      "Cache references with `@onready` and explain why plain variables run too early",
      "Format text and numbers with `%d` and `%s`",
    ],
    body: [
      p("A score label lives inside a user interface, far from the coin that changes it. Hard paths like `$UI/HUD/ScoreLabel` work until someone moves one node, then break. Godot has two safer ways to find things: unique names and groups."),
      h("Step 1 — Use $ for direct children"),
      p("`$ScoreLabel` is shorthand for `get_node(\"ScoreLabel\")` and finds a direct child. Paths with slashes follow the tree from the current node. They are fine for a child you control, but fragile for nodes that move around."),
      gd(`extends Node2D

func _ready() -> void:
\tprint($Sprite.position)
\t$Sprite.position = Vector2(100, 60)`, { title: "move_child.gd", caption: "The dollar sign reaches the child named Sprite and changes its local position." }),
      check("You rename the child `Sprite` to `BodySprite` in the Scene panel. What happens to `$Sprite` in the script?", ["It still finds the node", "It fails with “Node not found”", "Godot renames the node back"], 1, "`$Sprite` looks up the exact name. Renaming a node means updating every `$Name` reference that uses it."),
      h("Step 2 — Use unique names for UI"),
      p("Right-click a node and choose **Access as Unique Name** (the percent icon in the Scene panel). Then `%ScoreLabel` finds it anywhere in the scene, even if you move it into a different container. That stability is why UI nodes use unique names."),
      gd(`extends Node2D

var score: int = 0

func add_score(points: int) -> void:
\tscore += points
\t%ScoreLabel.text = "Score: %d" % score`, { title: "score_ui.gd", caption: "The percent sign finds the unique label no matter where it sits in the tree." }),
      check("Where can `%ScoreLabel` find its node?", ["Only as a direct child of the script's node", "Anywhere in the same scene, if the node is marked as unique", "Only inside a CanvasLayer"], 1, "A unique name resolves anywhere in the scene. The node must be marked Access as Unique Name first."),
      h("Step 3 — Store references with @onready"),
      p("`@onready var score_label: Label = %ScoreLabel` runs just before `_ready()`, when the children exist. A plain variable at the top of the script runs earlier, when the label is still null."),
      gd(`extends Node2D

@onready var score_label: Label = %ScoreLabel

func _ready() -> void:
\tscore_label.text = "Score: 0"`, { title: "onready.gd", caption: "The typed reference also gives the editor autocomplete for Label properties." }),
      p("Format strings make text from values: `%d` is a whole number, `%s` is text and `%0.1f` is a float with one decimal. For two values, pass an array in square brackets."),
      gd(`var player_name: String = "Ada"
var score: int = 7
print("Score: %d" % score)
print("%s scored %d" % [player_name, score])`, { title: "format.gd", caption: "The values replace the placeholders in order." }),
      check("When does an `@onready` variable receive its value?", ["Immediately at the top of the script", "Just before `_ready()` runs", "Once every frame"], 1, "`@onready` waits until the node and its children are in the tree, so child lookups succeed."),
      h("Worked example: update a score label"),
      gd(`extends Node2D

@onready var score_label: Label = %ScoreLabel

var score: int = 0

func add_score(points: int) -> void:
\tscore += points
\tscore_label.text = "Score: %d" % score`, { title: "Worked example: cache the label once", caption: "Connect each coin's collected signal to add_score. The label updates on every coin." }),
      table(["Line", "What happens"], [
        ["`@onready var score_label`", "Waits for the scene tree, then finds the unique label once."],
        ["`var score: int = 0`", "Starts the running total at zero."],
        ["`func add_score(points: int)`", "The function the coin's signal calls with its value."],
        ["`score += points`", "Adds this coin's points to the total."],
        ["`score_label.text = ...`", "Replaces the label text with the current score."],
      ]),
      warn("If `%ScoreLabel` reports “Node not found”, the node is not marked **Access as Unique Name**. Right-click it in the Scene panel and tick the option.\n\nDo not write `var label = %ScoreLabel` without `@onready`. The lookup runs before the children exist and you get null."),
      h("What to remember"),
      ul(
        "`$Name` gets a direct child; the name must match exactly.",
        "`%Name` finds a node with a unique name anywhere in the scene.",
        "`@onready` fills references at the right time.",
        "Use `%d`, `%s` and `%0.1f` to build text from values.",
      ),
    ],
  },

  G10: {
    outcome: "You can spawn a scene from a Timer, add it to the world at a random point inside the play area, and explain why unlimited spawning leaks memory.",
    objectives: [
      "Connect a Timer's `timeout` signal and start it",
      "Instantiate a PackedScene and add it to the tree",
      "Place a spawn inside the visible play area with `randf_range`",
    ],
    body: [
      p("A collection game needs a steady supply of things to collect. You could place coins by hand, but a **Timer** and a saved scene let the game make new coins while it runs. Each tick creates one more chance to score."),
      h("Step 1 — Use a Timer for a steady rhythm"),
      p("A **Timer** node emits `timeout` after waiting `wait_time` seconds. Tick **Autostart** in the Inspector, or call `start()`. Leave **One Shot** off and the timer repeats."),
      gd(`extends Node2D

@onready var spawn_timer: Timer = $SpawnTimer

func _ready() -> void:
\tspawn_timer.timeout.connect(_on_spawn)
\tspawn_timer.start()

func _on_spawn() -> void:
\tprint("Spawn tick")`, { title: "timer.gd", caption: "The timer repeats until you call stop(). Each tick runs the connected function once." }),
      check("Which signal does a Timer emit when its wait finishes?", ["`pressed`", "`timeout`", "`body_entered`"], 1, "`timeout` fires each time the wait completes. `pressed` belongs to buttons and `body_entered` belongs to areas."),
      h("Step 2 — Copy a scene into the world"),
      p("A **PackedScene** is a saved scene you can copy at runtime. `instantiate()` makes the copy in memory. `add_child()` puts it in the tree, where it can draw and react. Without `add_child`, the copy never appears."),
      gd(`@export var coin_scene: PackedScene

func spawn_at(point: Vector2) -> void:
\tvar coin := coin_scene.instantiate()
\tcoin.position = point
\tadd_child(coin)`, { title: "spawn_one.gd", caption: "Drag coin.tscn into the exported Coin Scene slot in the Inspector." }),
      check("You call `instantiate()` but forget `add_child()`. What do you see?", ["A coin at position (0, 0)", "Nothing, because the copy is not in the scene tree", "An error about a missing scene"], 1, "The node exists only in memory. Nodes outside the tree do not draw, run or receive signals."),
      h("Step 3 — Spawn inside the play area"),
      p("`randf_range(low, high)` returns a random float between two values; `randi_range` returns a whole number. Keep the range inside the part of the screen the player can see, with a margin so coins never touch the edges."),
      gd(`func _on_spawn() -> void:
\tvar coin := coin_scene.instantiate()
\tcoin.position = Vector2(randf_range(80, 1120), randf_range(80, 600))
\tadd_child(coin)`, { title: "spawn_random.gd", caption: "Each tick puts a coin at a random point inside a 1200 by 680 play area." }),
      p("Spawning forever fills memory with nodes. Set a limit, stop the timer when the round ends, or free a coin when it leaves the screen."),
      check("The game runs for five minutes and becomes slower and slower. What is the likely cause?", ["The Timer runs faster over time", "Coins are spawned and never freed or capped", "The random numbers get larger"], 1, "Every spawned coin stays in the scene tree until something removes it. Stop the spawner at the end of a round or free old coins."),
      h("Worked example: spawn a coin every second"),
      gd(`extends Node2D

@export var coin_scene: PackedScene

@onready var spawn_timer: Timer = $SpawnTimer

func _ready() -> void:
\tspawn_timer.timeout.connect(_on_spawn)

func _on_spawn() -> void:
\tvar coin := coin_scene.instantiate()
\tcoin.position = Vector2(randf_range(80, 1120), randf_range(120, 620))
\tadd_child(coin)`, { title: "Worked example: the spawner script", caption: "The practice uses a Timer with Wait Time 1.5 and Autostart on, so _ready only connects the signal." }),
      table(["Line", "What happens"], [
        ["`@export var coin_scene`", "Lets you pick coin.tscn in the Inspector."],
        ["`spawn_timer.timeout.connect(...)`", "Runs `_on_spawn` on every timer tick."],
        ["`coin_scene.instantiate()`", "Creates one fresh copy of the coin scene."],
        ["`coin.position = ...`", "Places the copy at a random point inside the play area."],
        ["`add_child(coin)`", "Adds the coin to the Level so it draws, moves and reacts."],
      ]),
      warn("If no coins appear, the Coin Scene slot in the Inspector is empty or Autostart is off and `start()` is missing.\n\nA spawned coin is a new node. If the level connected only the coins placed by hand, connect the `collected` signal for each spawned coin too, as the final game lesson does."),
      h("What to remember"),
      ul(
        "A Timer emits `timeout`; connect it and start it.",
        "`instantiate()` copies a PackedScene; `add_child()` puts it in the world.",
        "`randf_range` gives floats; `randi_range` gives ints.",
        "Always cap or clean up spawned nodes.",
      ),
    ],
  },

  G11: {
    outcome: "You can build a HUD that stays fixed with a CanvasLayer, anchor labels to corners, pause the game at round end, and restart the scene.",
    objectives: [
      "Keep interface nodes fixed with a CanvasLayer",
      "Anchor labels and panels so they survive a window resize",
      "Pause with `get_tree().paused` and restart with `reload_current_scene()`",
    ],
    body: [
      p("The player needs to see the score and know when time runs out. That information belongs on screen, not in the game world. A **CanvasLayer** draws its children above the world and ignores the camera, so the score stays in place while the action moves."),
      h("Step 1 — Put the HUD in a CanvasLayer"),
      p("Add a CanvasLayer to the game scene. Inside it, add the labels, panels and buttons. Keep the HUD in screen space and leave the world nodes outside the layer."),
      gd(`extends CanvasLayer

@onready var score_label: Label = %ScoreLabel
@onready var game_over: Control = %GameOver

var score: int = 0

func add_score(points: int) -> void:
\tscore += points
\tscore_label.text = "Score: %d" % score

func end_game() -> void:
\tgame_over.show()
\tget_tree().paused = true`, { title: "hud.gd", caption: "The HUD owns the score display. end_game freezes the world and shows the panel." }),
      check("Why does the score label live inside a CanvasLayer?", ["It draws above the world and stays fixed when the camera moves", "It runs faster there", "It can detect collisions there"], 0, "A CanvasLayer draws in screen space and ignores the camera. That keeps scores and menus in place while the world scrolls."),
      h("Step 2 — Anchor the interface"),
      p("Control nodes use **anchors** to stay in place when the window resizes. Select a Label, open **Layout → Anchors Preset**, and pick **Top Left** or **Top Right**. A full-screen panel uses **Full Rect**, so it covers the window at any size."),
      table(["Element", "Anchor preset", "Why"], [
        ["Score label", "Top Left", "Stays in the top-left corner."],
        ["Timer label", "Top Right", "Stays in the top-right corner."],
        ["Game over panel", "Full Rect", "Covers the whole window with its dim background."],
        ["Play again button", "Center", "Stays centered inside the panel."],
      ]),
      h("Step 3 — Pause and restart safely"),
      p("`get_tree().paused = true` stops processing for every node. The restart button must still work while paused, so set its **Process Mode** to **Always** in the Inspector. `reload_current_scene()` throws the scene away and loads a fresh copy, so score variables in the scene reset."),
      gd(`func end_round() -> void:
\tgame_over.show()
\tget_tree().paused = true

func _on_restart_pressed() -> void:
\tget_tree().paused = false
\tget_tree().reload_current_scene()`, { title: "round_end.gd", caption: "Unpause before reloading so the new scene starts running." }),
      check("The Restart button does nothing after the game pauses. What is the fix?", ["Set the button's Process Mode to Always", "Remove the pause and use a timer", "Move the button into the world"], 0, "Paused nodes stop receiving input and stop processing. Always keeps the button alive while everything else is frozen."),
      h("Worked example: the HUD script"),
      gd(`extends CanvasLayer

@onready var score_label: Label = %ScoreLabel
@onready var game_over: Control = %GameOver

var score: int = 0

func add_score(points: int) -> void:
\tscore += points
\tscore_label.text = "Score: %d" % score

func end_game() -> void:
\tgame_over.show()
\tget_tree().paused = true

func _on_restart_pressed() -> void:
\tget_tree().paused = false
\tget_tree().reload_current_scene()`, { title: "Worked example: score, game over and restart", caption: "Mark ScoreLabel and GameOver as unique in the Scene panel before using the percent names." }),
      table(["Line", "What happens"], [
        ["`@onready var score_label`", "Finds the unique score label once the HUD is ready."],
        ["`@onready var game_over`", "Finds the hidden game over panel."],
        ["`add_score`", "Adds points and writes the new total into the label."],
        ["`game_over.show()`", "Makes the panel visible."],
        ["`get_tree().paused = true`", "Freezes the world until the restart button is pressed."],
        ["`reload_current_scene()`", "Loads a fresh copy of the current scene."],
      ]),
      warn("If the game over panel is visible when the round starts, hide it in `_ready()` or click the eye icon in the Scene panel.\n\nIf the restart button is frozen, its Process Mode is not **Always**. It must keep processing while the tree is paused."),
      h("What to remember"),
      ul(
        "A CanvasLayer keeps the HUD fixed above the world.",
        "Anchors keep controls in place when the window changes size.",
        "Pause with `get_tree().paused`; a paused UI button needs Process Mode Always.",
        "`reload_current_scene()` starts a clean round.",
      ),
    ],
  },

  G12: {
    outcome: "You can switch scenes from a menu, share values through an autoload, and save and load a best score with `ConfigFile`.",
    objectives: [
      "Change scenes with `change_scene_to_file`",
      "Add an autoload singleton that survives scene changes",
      "Save and load a best score in `user://` with `ConfigFile`",
    ],
    body: [
      p("A small game has at least two scenes: a menu and the game. The menu needs a Play button, and the game needs to remember the best score after the window closes. Scene changes throw away the current scene, so those values need a home outside it."),
      h("Step 1 — Change scenes from a menu"),
      p("`get_tree().change_scene_to_file(\"res://game.tscn\")` replaces the whole current scene with another. Paths start with `res://`, which is the project folder. A Control root with two buttons is enough for a menu."),
      gd(`extends Control

func _on_play_pressed() -> void:
\tget_tree().change_scene_to_file("res://game.tscn")

func _on_quit_pressed() -> void:
\tget_tree().quit()`, { title: "menu.gd", caption: "Connect each button's pressed signal to these functions in the Node tab." }),
      check("What happens to a variable inside the game scene after `change_scene_to_file(\"res://menu.tscn\")`?", ["It keeps its value", "It is lost with the old scene", "It moves to the menu"], 1, "The whole scene is replaced, so its nodes and variables are freed. Only autoloads live on."),
      h("Step 2 — Keep values in an autoload"),
      p("An **autoload** is a singleton node that lives for the whole app. Add one in **Project Settings → Globals → Autoload**, point it at a script, and give it a name. Every script can then use that name, such as `GameState.best_score`."),
      gd(`extends Node

var coins_this_run: int = 0

func start_run() -> void:
\tcoins_this_run = 0`, { title: "run_data.gd", caption: "Added as the autoload RunData, this value survives every scene change." }),
      check("Which value should live in an autoload?", ["The player's position in the current level", "The best score across all runs", "A coin's tween animation"], 1, "The best score must survive scene changes and app restarts, so an autoload that saves to disk fits. A position belongs to the current scene."),
      h("Step 3 — Save and load with ConfigFile"),
      p("Autoload values are not saved automatically. `ConfigFile` writes a small key and value file to `user://`, a per-user folder that is writable on every platform, including exported games. The script below saves a best score and loads it when the app starts."),
      gd(`# game_state.gd — add as Autoload with the name GameState
extends Node

const PATH := "user://save.cfg"

var best_score: int = 0

func _ready() -> void:
\tload_saved()

func finish_run(score: int) -> void:
\tbest_score = max(best_score, score)
\tsave()

func save() -> void:
\tvar cfg := ConfigFile.new()
\tcfg.set_value("progress", "best_score", best_score)
\tcfg.save(PATH)

func load_saved() -> void:
\tvar cfg := ConfigFile.new()
\tif cfg.load(PATH) == OK:
\t\tbest_score = int(cfg.get_value("progress", "best_score", 0))`, { title: "Worked example: the GameState autoload", caption: "This one script holds the best score, saves it and loads it at start." }),
      table(["Line", "What happens"], [
        ["`const PATH := \"user://save.cfg\"`", "Chooses a writable per-user file for the save."],
        ["`var best_score: int = 0`", "Starts the best score at zero each launch."],
        ["`func _ready()`", "Runs when the app starts and loads the saved value."],
        ["`func finish_run(score)`", "Keeps the larger of the old best and the new score, then saves."],
        ["`func save()`", "Writes best_score into a section named progress."],
        ["`func load_saved()`", "Reads the section and restores best_score, or keeps 0 if no file exists."],
      ]),
      check("Where should a saved high score go?", ["`res://` next to the project files", "`user://` through ConfigFile or JSON", "In the Output panel"], 1, "`user://` is writable after export on every platform. `res://` can be read-only once the game is packaged."),
      p("In the game over code, call `GameState.finish_run(score)` and show `GameState.best_score` on the panel. The value then survives a restart, and the menu can display it too."),
      warn("`user://` is not the project folder. On Windows it lives under AppData. Use it for saves so the exported game can write without administrator rights.\n\nKeep autoloads few and focused. One GameState is normal; five autoloads that all call each other make bugs hard to find."),
      h("What to remember"),
      ul(
        "`change_scene_to_file` replaces the current scene.",
        "An autoload is a named singleton that lives across scenes.",
        "`user://` with ConfigFile is the safe place for saves.",
        "Keep the best-score logic in one small autoload.",
      ),
    ],
  },

  G13: {
    outcome: "You can add a short pop and fade with a Tween, run tween steps in parallel or in sequence, and free the node only after the animation ends.",
    objectives: [
      "Create a tween and animate a property",
      "Use parallel steps, chained steps and a callback",
      "Choose durations that feel snappy and free the node at the end",
    ],
    body: [
      p("Collecting a coin works when the coin disappears. It feels good when the coin pops, fades and leaves a small burst behind. That extra feedback is called **juice**, and a **Tween** makes it easy: it changes a property smoothly over a short time."),
      h("Step 1 — Create a tween and animate a property"),
      p("`create_tween()` makes a tween that belongs to the node. `tween_property` animates one property from its current value to a target over a number of seconds."),
      gd(`extends Node2D

func pop() -> void:
\tvar tween := create_tween()
\ttween.tween_property(self, "scale", Vector2(1.5, 1.5), 0.1)`, { title: "pop.gd", caption: "The node grows by half in one tenth of a second." }),
      check("What does a Tween do?", ["Changes a property smoothly over time", "Saves a scene to disk", "Connects a signal to a button"], 0, "A tween animates values such as scale, position or opacity between a start and an end."),
      h("Step 2 — Run steps together, then chain a callback"),
      p("By default, each tween step waits for the one before it. `set_parallel(true)` makes the next steps share the timeline. `chain()` switches back to waiting, so a final callback runs after the others finish."),
      gd(`func collect_effect() -> void:
\tvar tween := create_tween()
\ttween.set_parallel(true)
\ttween.tween_property(self, "scale", Vector2(1.6, 1.6), 0.08)
\ttween.tween_property(self, "modulate:a", 0.0, 0.18)
\ttween.chain().tween_callback(queue_free)`, { title: "coin_pop.gd", caption: "The coin grows and fades at the same time, then frees itself when both steps finish." }),
      p("`modulate:a` is the alpha channel of the node's colour. Tweening it to 0.0 fades the coin out. `set_deferred(\"monitoring\", false)` turns off the collision check safely before the animation starts."),
      check("You want a coin to grow and fade at the same time. Which call makes that happen?", ["`tween.chain()`", "`tween.set_parallel(true)`", "`tween.set_speed_scale(2)`"], 1, "Parallel steps share the timeline and run together. `chain()` makes the next step wait for the previous ones."),
      h("Step 3 — Pick a snappy duration"),
      p("Short is usually better for gameplay feedback. Around 80 to 150 milliseconds feels like a click; 400 milliseconds already feels slow for a coin. Test the timing by feel, not by theory."),
      ul(
        "80–150 ms: a coin pop or button press.",
        "200–300 ms: a menu slide or panel fade.",
        "400 ms or more: slow, and usually too slow for repeated actions.",
      ),
      check("When is it safe to free a node that is being tweened?", ["Before the tween starts", "During the first frame", "After the tween finishes"], 2, "Freeing the target stops the tween. Put `queue_free` in a callback at the end of the chain so the animation can finish."),
      h("Worked example: a coin that pops, fades and frees itself"),
      gd(`extends Area2D

signal collected(points: int)

@export var points: int = 1

func _ready() -> void:
\tbody_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
\tif not body.is_in_group("player"):
\t\treturn
\tset_deferred("monitoring", false)
\tcollected.emit(points)
\tvar tween := create_tween()
\ttween.set_parallel(true)
\ttween.tween_property(self, "scale", Vector2(1.6, 1.6), 0.08)
\ttween.tween_property(self, "modulate:a", 0.0, 0.18)
\ttween.chain().tween_callback(queue_free)`, { title: "Worked example: the juicy coin", caption: "The coin keeps its signal and player group check, then adds the pop and fade before freeing itself." }),
      table(["Line", "What happens"], [
        ["`set_deferred(\"monitoring\", false)`", "Stops a second overlap from firing while the coin is still fading."],
        ["`collected.emit(points)`", "Tells the level to add the score before the animation starts."],
        ["`create_tween()`", "Makes a tween tied to this coin."],
        ["`set_parallel(true)`", "The grow and the fade run together."],
        ["`tween_property(..., \"scale\", ...)`", "Grows the coin to 1.6 times its size in 0.08 seconds."],
        ["`tween_property(..., \"modulate:a\", 0.0, 0.18)`", "Fades the coin to invisible in 0.18 seconds."],
        ["`chain().tween_callback(queue_free)`", "Waits for both steps, then removes the coin safely."],
      ]),
      warn("Turn monitoring off with `set_deferred`. Changing a physics property directly while the physics engine is reporting a contact can cause errors.\n\nDo not free the coin before its tween. If the target disappears first, the tween stops and the effect never shows."),
      h("What to remember"),
      ul(
        "A tween animates a property over time and is created with `create_tween()`.",
        "`set_parallel(true)` runs steps together; `chain()` waits, then continues.",
        "`tween_callback(queue_free)` cleans up after the animation.",
        "Keep feedback short: around 0.1 to 0.2 seconds for a coin.",
      ),
    ],
  },

  G14: {
    outcome: "You can play a sound effect with an AudioStreamPlayer and export the project to a Windows build that runs outside Godot.",
    objectives: [
      "Play an audio file with AudioStreamPlayer",
      "Manage several sound effects without cutting each other off",
      "Install export templates, export a Windows build and test it",
    ],
    body: [
      p("Sound is half of how a hit or a coin feels. Godot imports `.wav` and `.ogg` files as audio streams. A node called **AudioStreamPlayer** plays one, and you start it with `play()`. The same track that builds the game also ships it to other people."),
      h("Step 1 — Play a sound effect"),
      p("Add an AudioStreamPlayer to the scene, drag an audio file into its **Stream** slot in the Inspector, and call `play()` from code. Giving the player a clear name such as `CoinSound` keeps the path simple."),
      gd(`extends Node2D

@onready var coin_sound: AudioStreamPlayer = $CoinSound

func _on_coin_collected(points: int) -> void:
\tcoin_sound.play()`, { title: "level_sound.gd", caption: "One player is enough for a coin. Calling play() again restarts the sound." }),
      check("Which node plays a sound effect?", ["AudioStreamPlayer", "Area2D", "Timer"], 0, "AudioStreamPlayer holds an audio stream and plays it. Its 2D and 3D variants add positional sound."),
      h("Step 2 — Handle several sounds at once"),
      p("One AudioStreamPlayer can play only one stream at a time, and calling `play()` again cuts the previous sound off. For overlapping pickups, put an AudioStreamPlayer inside the coin scene so every coin has its own, or keep a small pool of players in the level."),
      gd(`extends Node

@onready var pickup: AudioStreamPlayer = $Pickup

func play_pickup(pitch: float = 1.0) -> void:
\tpickup.pitch_scale = pitch
\tpickup.play()`, { title: "sfx.gd", caption: "Changing pitch_scale slightly on each pickup stops repeated sounds from feeling robotic." }),
      check("Two coins are collected in the same instant and only one sound finishes. Why?", ["The audio file is too short", "Both coins share one AudioStreamPlayer, so the second play() cuts the first", "The Timer stops the sound"], 1, "Each player plays a single stream. Give each coin its own player or use a small pool when sounds overlap."),
      h("Step 3 — Export a Windows build"),
      p("Exporting has two parts. First install the **export templates** for your exact Godot version from **Editor → Manage Export Templates → Download and Install**. They are large, so wait for the download to finish. Then open **Project → Export**, add a **Windows Desktop** preset and click **Export Project**."),
      steps(
        "Install the export templates for your exact Godot version.",
        "Open Project → Export → Add and choose Windows Desktop.",
        "Set the app name and icon in the preset.",
        "Choose an empty folder and click Export Project.",
        "Open the folder and run the `.exe` outside Godot before you share it.",
      ),
      p("The exported folder contains the game executable and a `.pck` file with your scenes, scripts and assets. Zip the whole folder, not only the executable."),
      check("What must you install before Godot can export a Windows build?", ["Export templates that match the engine version", "A second copy of the editor", "The .NET SDK"], 0, "Templates hold the prebuilt engine for each platform. They must match the version of the editor you are using."),
      h("Worked example: play a sound on each pickup"),
      gd(`extends Node2D

@onready var coin_sound: AudioStreamPlayer = $CoinSound

func _on_coin_collected(points: int) -> void:
\tcoin_sound.play()`, { title: "Worked example: one shared coin sound", caption: "Fine for spaced-out pickups. Use one player per coin when many pickups overlap." }),
      table(["Line", "What happens"], [
        ["`@onready var coin_sound`", "Finds the CoinSound player when the level is ready."],
        ["`func _on_coin_collected(points)`", "The same handler that adds score also plays the sound."],
        ["`coin_sound.play()`", "Starts the stream from the beginning."],
      ]),
      warn("Always run the exported `.exe` once before sharing. A missing file path or a read-only save folder is invisible in the editor and obvious in the build.\n\nIf the Export button is greyed out, the templates are not installed or the preset was not added."),
      h("What to remember"),
      ul(
        "An AudioStreamPlayer plays one stream; `play()` starts or restarts it.",
        "Use one player per object or a small pool for overlapping sounds.",
        "Install export templates before exporting.",
        "Test the exported build outside the editor.",
      ),
    ],
  },

  G15: {
    outcome: "You can plan and build a small complete collect-a-thon: movement, coins, a timer, a HUD, a saved best score, a restart and an exported build.",
    objectives: [
      "Plan a scope small enough to finish",
      "Join the systems from the track into one working game loop",
      "Export, test and share the finished build",
    ],
    body: [
      p("Your first game should be small enough to finish: **one screen, 30 seconds, collect coins, beat your best score**. That is a complete loop. It uses movement, triggers, signals, timers, a HUD, an autoload and a restart, so it proves more than a large unfinished project."),
      h("Step 1 — Plan the build order"),
      p("Build one working layer at a time and test after each step. If something breaks, the cause is in the layer you just added."),
      steps(
        "Player moves and lands on a floor.",
        "Coins can be collected and the score goes up.",
        "The HUD shows score and time.",
        "The round timer ends the game and shows the panel.",
        "Restart starts a fresh round.",
        "Add the menu, saved best score, sound and coin pop.",
        "Export the build and send it to one person.",
      ),
      gd(`extends Node2D

var score: int = 0

func add_points(points: int) -> void:
\tscore += points
\tprint("Score: ", score)`, { title: "score_core.gd", caption: "Start with the smallest core: collect a coin and see the number change." }),
      check("What is the best scope for a first game?", ["One screen and one complete loop", "A large open world", "A multiplayer role-playing game"], 0, "A finished small game teaches the whole process: build, test, polish and export. A big unfinished one teaches only the beginning."),
      h("Step 2 — Join the systems"),
      p("The game script wires everything together. It spawns coins on a timer, connects each new coin's `collected` signal, updates the HUD, ends the round through the GameState autoload and lets the restart button work while paused."),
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
\tgame_over.hide()
\tspawn_timer.timeout.connect(_spawn_coin)
\tround_timer.timeout.connect(_end_round)
\trestart_button.pressed.connect(_on_restart_pressed)
\tround_timer.wait_time = round_seconds
\tspawn_timer.start()
\tround_timer.start()
\tupdate_score()

func _process(_delta: float) -> void:
\ttime_label.text = "%ds" % int(ceil(round_timer.time_left))

func _spawn_coin() -> void:
\tvar coin := coin_scene.instantiate()
\tcoin.position = Vector2(randf_range(80, 1100), randf_range(80, 600))
\tcoin.collected.connect(_on_coin_collected)
\tadd_child(coin)

func _on_coin_collected(points: int) -> void:
\tscore += points
\tupdate_score()

func update_score() -> void:
\tscore_label.text = "Score: %d" % score

func _end_round() -> void:
\tspawn_timer.stop()
\tGameState.finish_run(score)
\tfinal_label.text = "Score %d  ·  Best %d" % [score, GameState.best_score]
\tgame_over.show()
\tget_tree().paused = true

func _on_restart_pressed() -> void:
\tget_tree().paused = false
\tget_tree().reload_current_scene()`, { title: "Worked example: the complete game script", caption: "It expects a Coin scene with a collected(points) signal, unique HUD nodes, two timers and the GameState autoload." }),
      table(["Line", "What happens"], [
        ["`game_over.hide()`", "Hides the panel at the start of every round."],
        ["`round_timer.wait_time = round_seconds`", "Lets you tune the round length in the Inspector."],
        ["`ceil(round_timer.time_left)`", "Shows 30 down to 1, never 0 while time remains."],
        ["`coin.collected.connect(...)`", "Connects each newly spawned coin to the score handler."],
        ["`GameState.finish_run(score)`", "Updates the saved best score through the autoload."],
        ["`get_tree().paused = true`", "Freezes the world when time runs out."],
        ["`reload_current_scene()`", "Starts a clean round when Play again is pressed."],
      ]),
      check("Why connect `coin.collected` inside `_spawn_coin` instead of only connecting coins placed by hand?", ["Spawned coins are new nodes with their own signals", "Signals only work on spawned nodes", "It makes the coins move faster"], 0, "Every `instantiate()` creates a fresh coin whose signal has no listeners. Connecting it when it is created ensures each score counts."),
      h("Step 3 — Test, polish and export"),
      p("Play ten rounds. Fix the one thing that annoys you most, then stop. Check that restart clears the score, the best score survives a restart of the app, and the game over button works while the tree is paused. Then export a Windows build, run the `.exe` outside Godot and send it to one person."),
      gd(`func _on_restart_pressed() -> void:
\tget_tree().paused = false
\tget_tree().reload_current_scene()`, { title: "restart.gd", caption: "Unpause first, then reload. The Restart button needs Process Mode Always to receive the click while the tree is paused." }),
      check("In what order should you build the game?", ["Core loop first, polish later", "Polish first, gameplay later", "Export before testing"], 0, "Movement, collecting and scoring must work before you add sound, menus and effects. A stable loop makes every later bug easier to find."),
      warn("Do not add enemies, extra levels or a shop before the core loop works. Every new system makes the next bug harder to find. Finish, then add one thing.\n\nIf the game over panel never appears, check that RoundTimer has One Shot on and that its `timeout` signal is connected to `_end_round`."),
      tip("Join a game jam. A short deadline turns small scope into a rule instead of a struggle, and a finished game is the best lesson."),
      h("What to remember"),
      ul(
        "A complete small loop beats a large unfinished idea.",
        "Build in layers: movement, coins, score, timer, restart, polish, export.",
        "Connect signals for spawned nodes when you create them.",
        "Test the exported build before you share it.",
      ),
    ],
  },
};
