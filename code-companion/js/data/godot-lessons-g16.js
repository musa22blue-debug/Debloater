// New Godot 4.5 lessons G16-G25: editor foundations and GDScript basics.
import {
  godotLesson, gd, p, h, ul, steps, table, check, tip, warn, note, glossary, doc, exercise,
} from "./godot-lesson-kit.js";

export const GODOT_NEW_LESSONS = [
  /* ------------------------------------------------------------------ G16 */
  godotLesson("G16", {
    title: "What Is Godot?",
    blurb: "Understand what a game engine does, what Godot can make, and how your code, scenes and assets fit in one project.",
    minutes: 10,
    stage: 1,
    topic: "editor",
    prerequisites: [],
    outcome: "You can explain what Godot is, choose between 2D and 3D projects, and name the parts of a Godot project.",
    objectives: [
      "Explain what a game engine does for you",
      "Choose a 2D or 3D project for a game idea",
      "Name the parts of a Godot project folder and what each one is for",
    ],
    keywords: ["game engine", "what is godot", "2d vs 3d", "gdscript", "project structure", "project.godot"],
    body: [
      p("**Godot** is a free game engine: a program that turns your code, pictures and sounds into a game that runs on a computer. Without an engine, a game developer would have to draw every pixel, play every sound and simulate every bounce. Godot gives you those tools and lets you focus on the game itself."),
      h("Step 1 — Know what an engine does"),
      p("Every game needs the same core jobs done. A game engine handles them once, so your code can describe only what is special about your game:"),
      table(["Job", "What the engine does", "What you write"], [
        ["Drawing", "Shows sprites and text in a window 60 times a second.", "Which sprite to show and where."],
        ["Physics", "Detects collisions and moves bodies safely.", "How fast the player moves and jumps."],
        ["Input", "Tells you which key or button is pressed.", "What each action does."],
        ["Sound", "Plays music and effects.", "When a sound should play."],
      ]),
      check("Which of these is a job of the game engine rather than your game script?", ["Deciding how many points a coin is worth", "Drawing sprites and detecting collisions", "Writing the story of the game"], 1, "Drawing, collision detection and input are engine systems. The rules that make your game yours are the scripts you write."),
      h("Step 2 — Pick 2D or 3D"),
      p("Godot can build both 2D and 3D games. A **2D** game uses flat pictures on an x and y axis; a **3D** game adds depth with an x, y and z axis. Both use the same editor and the same language, but the nodes and maths differ."),
      ul(
        "Choose **2D** for platformers, top-down adventures, puzzle games and first projects. It is easier to see results fast.",
        "Choose **3D** when the camera must move through a world and depth matters: first-person games, racing games and 3D models.",
        "When you create a project, pick a renderer such as **Compatibility** or **Forward+**. You can still add 2D scenes to a 3D project later.",
      ),
      gd(`# A 2D node uses Vector2: x runs right, y runs down.
var player_position: Vector2 = Vector2(120, 80)

# 3D nodes use Vector3 and add depth on z.
var camera_position: Vector3 = Vector3(0, 2, 8)`, { title: "2d_vs_3d.gd", caption: "Both types store positions the same way, but 2D has two axes and 3D has three." }),
      check("You want to build a side-view platformer. Which project type should you start?", ["A 3D project with a fixed camera", "A 2D project", "A project with no renderer"], 1, "A side-view platformer is flat: x goes sideways and y goes up and down. Start in 2D so the nodes and physics fit the game."),
      h("Step 3 — Look inside a Godot project"),
      p("A Godot project is just a folder on your computer. Godot reads that folder and shows your files in the **FileSystem** panel. The path `res://` always means the top of the project folder, so paths work on any computer."),
      gd(`project.godot        # project settings: name, main scene, input actions
player.tscn          # a saved scene (a tree of nodes)
player.gd            # a script attached to a node
assets/player.png    # an image used by a sprite`, { title: "a typical project folder", caption: "The four kinds of file you meet first. Every scene and script is plain text, so it works with version control." }),
      check("What does the path `res://player.tscn` point to?", ["A folder inside the Godot editor", "The file player.tscn at the top of your project folder", "A file on the Godot website"], 1, "`res://` is the project root. Everything in your project can be reached from there without naming a drive letter."),
      h("Worked example: read a project like a developer"),
      gd(`extends Node2D

func _ready() -> void:
\tprint("Project folder: ", ProjectSettings.globalize_path("res://"))
\tprint("Main scene: ", ProjectSettings.get_setting("application/run/main_scene"))`, { title: "Worked example: ask Godot about the project", caption: "This script prints the real folder and the main scene when the node becomes ready." }),
      table(["Line", "What it does"], [
        ["`extends Node2D`", "The script belongs to a Node2D, a basic 2D node with a position."],
        ["`func _ready() -> void:`", "Runs once when the node enters the running scene."],
        ["`ProjectSettings.globalize_path(\"res://\")`", "Turns the project path into a real folder path on your computer."],
        ["`ProjectSettings.get_setting(...)`", "Reads the main scene setting stored in project.godot."],
        ["`print(...)`", "Shows the result in the Output panel at the bottom of the editor."],
      ]),
      warn("A Godot project is not the Godot editor itself. Keep each game in its own folder so its project.godot, scenes and scripts never mix with another game. Copy the whole folder to back up a project."),
      h("What to remember"),
      ul(
        "A game engine handles drawing, input, physics and sound; your code adds the game rules.",
        "2D uses Vector2 and suits flat games; 3D uses Vector3 and adds depth.",
        "A Godot project is one folder, and `res://` always points at its top.",
        "Scenes are `.tscn` files, scripts are `.gd` files, and project.godot stores project settings.",
      ),
    ],
    practice: {
      title: "Inspect your first Godot project folder",
      brief: "Look at a real Godot project's parts and explain what each one is for. You need Godot 4 installed for the last two steps.",
      steps: [
        "Open Godot and create a new 2D project called `project-tour` with the Compatibility renderer. Where it asks for a folder, note where it will be saved.",
        "In the FileSystem panel at the bottom left, find `project.godot`. That one file is what makes the folder a Godot project.",
        "In the Scene panel, add a Node2D as the root and one Sprite2D child. Save the scene as `tour.tscn` with Ctrl+S.",
        "Attach a script to the root, paste the code below, and press F6. Read the two lines in the Output panel: the folder path and the main scene name.",
        "If the Output panel is hidden, click **Output** at the bottom of the editor. If F6 asks which scene to run, pick `tour.tscn`.",
      ],
      fileName: "tour.gd",
      code: `extends Node2D

func _ready() -> void:
\tprint("Project folder: ", ProjectSettings.globalize_path("res://"))
\tprint("Main scene: ", ProjectSettings.get_setting("application/run/main_scene"))`,
      outcome: "The Output panel shows the real path of your project folder and the main scene value. Before you set a main scene it prints `<null>` or an empty value, which is correct.",
      checks: [
        "I created a 2D project and found `project.godot` in the FileSystem panel.",
        "I saved a scene with a Node2D root and a Sprite2D child.",
        "The script ran with F6 and printed the project folder path.",
        "I can say what a scene, a script and project.godot each do.",
      ],
      hints: [
        "If the script will not attach, select the root Node2D first, then click Attach Script in the Inspector.",
        "Does the printed main scene look empty? That is normal until you set one under Project → Project Settings → Application → Run → Main Scene.",
      ],
    },
    quiz: [
      { q: "Which list contains only Godot project files?", options: ["player.tscn, player.gd, project.godot", "player.exe, notes.docx, photo.jpg", "index.html, style.css, app.js"], answer: 0, why: "Godot scenes end in .tscn, scripts in .gd and the project settings live in project.godot. Folders can hold other files too, but these three are Godot's own." },
      { q: "What does the engine do when your script sets a CharacterBody2D's velocity?", options: ["It draws the velocity value as text", "It moves the body and resolves collisions", "It saves the velocity to disk"], answer: 1, why: "Physics and collision resolution are engine jobs. Your script chooses the velocity; the engine applies it and stops the body at solid shapes." },
    ],
    terms: glossary(
      ["game engine", "Software that provides drawing, input, physics, sound and a scene system for building games."],
      ["scene", "A saved tree of nodes stored in a .tscn file. A scene can be run on its own or instanced inside another scene."],
      ["GDScript", "Godot's built-in scripting language. It looks similar to Python and is designed to work closely with nodes."],
      ["res://", "The path prefix that means the top folder of the current Godot project."],
    ),
    revisionObjectives: [
      "Explain what a game engine handles and what your scripts handle.",
      "Name the four parts of a Godot project and what each part stores.",
    ],
    docs: [
      doc("Introduction to Godot", "https://docs.godotengine.org/en/stable/getting_started/introduction/index.html", "What Godot is and what it can make."),
      doc("Godot projects", "https://docs.godotengine.org/en/stable/tutorials/best_practices/project_organization.html", "How to organise a project folder."),
    ],
    exercises: [
      exercise("predict", "A player object in a top-down 2D game stores its position in a Vector2. How many numbers does that variable hold?", ["One", "Two", "Three"], 1, "Vector2 holds x and y. Vector3 adds z for 3D."),
      exercise("identify", "Which file stores the project's name, main scene and input actions?", ["project.godot", "player.gd", "player.tscn"], 0, "project.godot is the project settings file. The .tscn file is a scene and the .gd file is a script."),
      exercise("complete", "Finish the line that prints the real folder of the project: `print(ProjectSettings.______(\"res://\"))`", ["globalize_path", "get_node", "load_scene"], 0, "ProjectSettings.globalize_path turns a res:// path into a folder path on your computer."),
      exercise("debug", "A learner says Godot cannot open their project, but they opened the editor first. What is the most likely problem?", ["The editor should be opened by selecting project.godot or importing the project folder", "Their computer has no sound card", "They chose a 2D project"], 0, "A project is a folder with project.godot. Open that file from the Project Manager or import the folder."),
      exercise("modify", "Explain in two sentences how you would turn a 2D project into a 3D one: what must change in the scene and in the positions?", "Keep the project, but create a new 3D root scene with Node3D and Node3D-based children. Replace Vector2 positions with Vector3 so depth (z) is stored too, and use Camera3D instead of Camera2D.", 0, "3D needs Node3D nodes, Vector3 positions and a 3D camera. The project settings can keep the same folder."),
      exercise("explain", "Why does Godot use `res://` instead of a path like `C:/Users/me/game`?", "res:// points at the project folder itself, so paths keep working when the project moves to another folder or computer.", 0, "Relative project paths make a project portable and safe to share."),
    ],
  }),

  /* ------------------------------------------------------------------ G17 */
  godotLesson("G17", {
    title: "The Inspector and properties",
    blurb: "Change position, scale, rotation and node settings in the Inspector, and understand what each change does in the scene.",
    minutes: 10,
    stage: 1,
    topic: "editor",
    prerequisites: ["G01"],
    outcome: "You can select a node, explain where its property values live, change transform values in the Inspector, and save the scene so changes persist.",
    objectives: [
      "Read and change Position, Rotation and Scale in the Inspector",
      "Explain why child properties are shown relative to the parent",
      "Save a scene so node property changes are kept",
    ],
    keywords: ["inspector", "properties", "position", "scale", "rotation", "transform", "godot editor"],
    body: [
      p("A node on its own is an empty thing. Its **properties** are the settings that make it useful: where it sits, how big it is, what colour it uses, how fast it moves. The **Inspector** panel on the right shows the properties of whichever node is selected."),
      h("Step 1 — Select a node and read the Inspector"),
      p("Click a node in the Scene panel, such as `Sprite2D`, and look at the right-hand panel. The Inspector is grouped by section. Under **Transform** you find Position, Rotation and Scale. If you see an empty Inspector, no node is selected."),
      ul(
        "**Position** is measured in pixels from the parent's origin. In 2D, x runs right and y runs down.",
        "**Rotation** is measured in degrees in the Inspector. Positive rotation turns clockwise on screen.",
        "**Scale** is a multiplier. A scale of 2 doubles the size; 0.5 halves it.",
      ),
      gd(`extends Node2D

func _ready() -> void:
\tprint("Position: ", position)
\tprint("Rotation in radians: ", rotation)
\tprint("Scale: ", scale)`, { title: "read_inspector.gd", caption: "The Inspector shows rotation in degrees, but scripts store rotation in radians." }),
      check("You set a node's Position X to 200 in the Inspector. What does `position.x` return in a script?", ["200.0", "200 degrees", "0.0"], 0, "Position is stored in pixels, so the script sees 200. Only rotation converts between degrees in the Inspector and radians in code."),
      h("Step 2 — Change values and predict the result"),
      p("Property changes apply immediately in the 2D viewport. Select a Sprite2D, drag it on screen and watch Position update. Change Scale X to 2 and the picture stretches wider. Rotation turns the node around its origin, which is the top-left corner of the node unless you move it."),
      table(["Inspector change", "What you see", "Script equivalent"], [
        ["Position = (120, 60)", "Node moves right and down.", "`position = Vector2(120, 60)`"],
        ["Rotation = 45", "Node turns clockwise 45 degrees.", "`rotation = deg_to_rad(45)`"],
        ["Scale = (2, 2)", "Node draws twice as wide and tall.", "`scale = Vector2(2, 2)`"],
      ]),
      gd(`extends Node2D

func _ready() -> void:
\trotation = deg_to_rad(45)
\tposition = Vector2(120, 60)`, { title: "match_inspector.gd", caption: "These two lines produce the same values as Rotation 45 and Position (120, 60) in the Inspector." }),
      check("A picture looks twice as wide in the game window. Which property explains it?", ["Rotation", "Scale X = 2", "Z Index"], 1, "Scale multiplies the node's visual size. Scale X stretches the width; Scale Y stretches the height."),
      h("Step 3 — Child values are relative to the parent"),
      p("Every child's Position is measured from its parent's origin, not from the top-left of the screen. Move the parent and the child moves with it, even though the child's Position number did not change. This is how you keep a sprite, a hitbox and a shadow together as one game object."),
      gd(`extends Node2D

func _ready() -> void:
\tprint("Player at ", position)
\tprint("Sprite local offset ", $Sprite.position)
\tposition += Vector2(50, 0)`, { title: "relative_position.gd", caption: "The sprite's own offset stays the same while the parent moves." }),
      check("You move a parent Node2D right by 50 pixels. What happens to the child Sprite2D's Position value in the Inspector?", ["It increases by 50", "It stays the same", "It becomes zero"], 1, "The child stores a local offset from its parent. The parent's movement carries it along without changing that stored offset."),
      h("Worked example: arrange a sprite in the Inspector"),
      gd(`extends Node2D

func _ready() -> void:
\t$Sprite.position = Vector2(0, 0)
\t$Sprite.rotation = deg_to_rad(15)
\t$Sprite.scale = Vector2(1.5, 1.5)`, { title: "Worked example: set three transform properties in code", caption: "Change the same values in the Inspector first, then run this script to see they match." }),
      table(["Line", "What happens"], [
        ["`$Sprite.position = Vector2(0, 0)`", "Moves the child to its parent's origin."],
        ["`$Sprite.rotation = deg_to_rad(15)`", "Tilts the sprite 15 degrees clockwise."],
        ["`$Sprite.scale = Vector2(1.5, 1.5)`", "Draws the sprite at 150 percent of its size."],
      ]),
      warn("If scale is made with a negative number on one axis, the sprite flips. That is useful for facing left, but it is easy to do by accident. Check Scale before you look for a bug elsewhere.\n\nAlways press Ctrl+S after changing properties. An asterisk or dot next to the scene tab means the scene has unsaved changes."),
      h("What to remember"),
      ul(
        "The Inspector edits the selected node's properties and updates the scene straight away.",
        "Position and scale are in pixels and multipliers; rotation is shown in degrees but stored in radians.",
        "A child's Position is relative to its parent.",
        "Save the scene so Inspector changes are kept on disk.",
      ),
    ],
    practice: {
      title: "Arrange a picture with the Inspector",
      brief: "Create a small visual scene and change Position, Rotation and Scale in the Inspector. Then set the same values in code to prove they match.",
      steps: [
        "Create a new 2D scene with a Node2D root named `Stage` and add a Sprite2D child named `Badge`. In the Inspector, click Texture → Load and pick any small image from the project (or drag an image into the project folder first).",
        "With Badge selected, set Transform → Position to (200, 150), Rotation to 15 and Scale to (1.5, 1.5). Watch the viewport move, tilt and grow.",
        "Attach the script below to the Stage root. Press F6. To see the script values against the Inspector, save the scene first so the script and Inspector values match.",
        "If the sprite is invisible, its image may be tiny or the position off screen. Press F to frame the scene in the 2D viewport.",
      ],
      fileName: "stage.gd",
      code: `extends Node2D

func _ready() -> void:
\tprint("Badge position: ", $Badge.position)
\tprint("Badge rotation in radians: ", $Badge.rotation)
\tprint("Badge scale: ", $Badge.scale)`,
      outcome: "The Output panel prints the same Position and Scale you set in the Inspector, and rotation as a number near 0.26 radians (15 degrees).",
      checks: [
        "I can find Position, Rotation and Scale in the Inspector under Transform.",
        "I changed all three values on the Badge node and saw the change on screen.",
        "The Output printed the same position and scale that the Inspector showed.",
        "I saved the scene and the values were still there after reopening.",
      ],
      hints: [
        "Property values live on the selected node, not in the script. Select Badge in the Scene panel first.",
        "Scripts print rotation in radians. 15 degrees × π ÷ 180 is about 0.26, so the printout will not say 15.",
      ],
    },
    quiz: [
      { q: "Which Inspector section holds Position, Rotation and Scale?", options: ["Transform", "Visibility", "Text"], answer: 0, why: "Transform holds the placement properties: position, rotation and scale. Visibility controls whether a node is drawn, and Text belongs to text nodes." },
      { q: "In 2D, which direction does positive Y point on screen?", options: ["Up", "Down", "Right"], answer: 1, why: "Godot 2D follows screen coordinates: +x goes right and +y goes down. Negative y moves a node up." },
    ],
    terms: glossary(
      ["property", "A named setting on a node, such as position, scale, colour or speed, shown in the Inspector."],
      ["transform", "The placement of a node: its position, rotation and scale."],
      ["local position", "A child's position measured from its parent's origin rather than the screen."],
      ["Inspector", "The editor panel on the right that shows and edits the selected node's properties."],
    ),
    revisionObjectives: [
      "Set and explain position, rotation and scale on a node.",
      "Convert an Inspector rotation in degrees to the radians a script uses.",
    ],
    docs: [
      doc("Inspector", "https://docs.godotengine.org/en/stable/tutorials/editor/index.html", "How the Inspector shows and edits node properties."),
      doc("Using transforms", "https://docs.godotengine.org/en/stable/tutorials/2d/2d_transforms.html", "Position, rotation, scale and parent-child transforms in 2D."),
    ],
    exercises: [
      exercise("predict", "A node has Position (0, 0) and its parent moves to Position (100, 50). Where does the child appear?", ["At (0, 0) on screen", "At (100, 50) on screen", "At (50, 100) on screen"], 1, "The child's local offset of (0, 0) is added to the parent's position, so it appears at the parent's origin."),
      exercise("identify", "Which property would you change to make a sprite twice as large without changing its rotation?", ["Scale", "Position", "Modulate"], 0, "Scale multiplies size. Change both x and y to 2 for double size."),
      exercise("complete", "Set rotation to 90 degrees in code: `rotation = deg_to_rad(____)`", ["90", "3.14", "100"], 0, "deg_to_rad converts degrees to radians. 90 degrees becomes about 1.57 radians."),
      exercise("debug", "A learner drags the sprite on screen, closes the editor and reopens the scene. The sprite is back in its old place. What did they forget?", ["To save the scene", "To attach a script", "To change the renderer"], 0, "Edits are kept only after saving the scene (Ctrl+S). Closing without saving discards them."),
      exercise("modify", "How would you make a sprite face left using only the Inspector?", "Set Scale X to -1 on the Sprite2D node. It flips the picture horizontally while keeping its height and position.", 0, "A negative x scale mirrors the sprite around its origin."),
      exercise("explain", "Why does the Inspector show rotation in degrees while a script stores radians?", "Degrees are easier for people to read in the editor. Maths functions in code such as sin and cos use radians, so Godot converts for display and stores the value in radians.", 0, "The editor is designed for people; scripts and maths functions use radians."),
    ],
  }),

  /* ------------------------------------------------------------------ G18 */
  godotLesson("G18", {
    title: "Inside the Godot editor",
    blurb: "Find your way around the Scene, FileSystem, Viewport, Script editor, Output, Debugger and run controls, and learn what each one is for.",
    minutes: 11,
    stage: 1,
    topic: "editor",
    prerequisites: ["G01"],
    outcome: "You can point to each main editor panel, explain what it is used for, and use the run controls and Debugger to check a scene.",
    objectives: [
      "Name the main editor panels and what each one shows",
      "Switch between the 2D viewport, Script editor and Output panel",
      "Run a scene and find errors in the Debugger",
    ],
    keywords: ["godot editor", "scene panel", "filesystem", "viewport", "script editor", "output panel", "debugger", "shortcuts"],
    body: [
      p("The Godot editor has many buttons, but it is built from a few panels that each do one job. Once you know where a panel lives and what it shows, you can ignore the rest until you need it."),
      h("Step 1 — The working panels"),
      p("Godot places your scene in the middle and surrounds it with panels. If a panel is ever closed, bring it back from the **Editor → Editor Layout** menu or the **Editor** menu."),
      table(["Panel", "Where it is", "What it does"], [
        ["Scene", "Top left", "Shows the tree of nodes in the open scene."],
        ["FileSystem", "Bottom left", "Lists every file in your project, like a file browser."],
        ["Viewport", "Centre", "Shows the 2D or 3D scene and the running game window."],
        ["Inspector", "Right", "Edits the properties of the selected node."],
        ["Script editor", "Centre, as a tab", "Writes code. Opens when you attach or open a script."],
        ["Output", "Bottom", "Shows print messages and engine notes."],
      ]),
      check("You want to select a node and change its starting speed. Which two panels do you use?", ["Scene and Inspector", "Output and Debugger", "FileSystem and Viewport"], 0, "Pick the node in the Scene tree, then edit its properties in the Inspector. The Viewport shows the result."),
      h("Step 2 — Move between writing and testing"),
      p("When a script is open, the centre splits into tabs such as **2D**, **Script** and **AssetLib**. Click the **2D** tab to see the scene again. Press Ctrl+S to save. Attaching a script opens the Script editor automatically."),
      steps(
        "Click any node in the Scene panel; its name is also the path you use in code.",
        "Double-click a script in the FileSystem panel or click the script icon on a node to open the Script editor.",
        "Click the **2D** tab above the viewport to go back to the scene view.",
      ),
      gd(`extends Node2D

func _ready() -> void:
\tprint("Output panel: hello")
\tpush_warning("Debugger may show this note")`, { title: "panel_demo.gd", caption: "`print` writes to the Output panel. `push_warning` also appears in the Debugger when the game runs from the editor." }),
      check("Where does `print(\"hello\")` appear when you run the scene with F6?", ["In the Scene panel", "In the Output panel at the bottom", "In the FileSystem panel"], 1, "`print` sends text to the Output panel. Keep it open while testing; that is where your debug messages land."),
      h("Step 3 — Run controls and the Debugger"),
      p("At the top right of the editor there is a play button (F5, run the project from the main scene), a play-scene button (F6, run the open scene) and a pause button. While the game runs, a **Debugger** panel appears at the bottom with sections such as Stack Trace, Errors and Remote."),
      ul(
        "**F6 / Play Scene** opens the scene you are editing in its own window. It is the fastest test loop.",
        "**F5 / Play Project** runs the whole game from its main scene. It asks you to pick a main scene the first time.",
        "**Debugger → Errors** lists red errors and yellow warnings. Click an error to jump to the line in the script.",
        "**Debugger → Remote** shows the live scene tree of the running game, so you can inspect nodes that are created at runtime.",
      ),
      gd(`extends Node2D

func _ready() -> void:
\tvar missing = get_node_or_null("NoSuchChild")
\tif missing == null:
\t\tpush_error("NoSuchChild is missing from this scene")`, { title: "debug_demo.gd", caption: "Calling push_error makes a problem visible in the Debugger instead of failing silently." }),
      check("You want to test only the scene in front of you, not the whole game. Which control do you press?", ["F5", "F6", "F1"], 1, "F6 runs the current scene. F5 runs the whole project from the main scene. F1 opens the online help search."),
      h("Worked example: find a node and report if it is missing"),
      gd(`extends Node2D

func _ready() -> void:
\tvar label = get_node_or_null("Title")
\tif label == null:
\t\tpush_warning("Add a Label child named Title")
\telse:
\t\tlabel.text = "Editor tour complete"`, { title: "Worked example: check before you use a node", caption: "Run this script in a scene with and without a Label child named Title. The Output and Debugger show what happened." }),
      table(["Line", "What happens"], [
        ["`get_node_or_null(\"Title\")`", "Looks for the child Title and returns null instead of crashing if it is missing."],
        ["`if label == null:`", "Tests whether the lookup failed."],
        ["`push_warning(...)`", "Writes a yellow warning to the Debugger."],
        ["`else:`", "Runs only when the label exists."],
        ["`label.text = ...`", "Changes the text the player sees."],
      ]),
      warn("Running a different scene from the one on screen is a common reason a fix seems to do nothing. Check the window title and the open scene tab. Press F6 to test the current scene.\n\nA red error in the Debugger does not stop the game by itself. Read the first line, click it, and fix the line it points to."),
      h("What to remember"),
      ul(
        "Scene holds nodes, FileSystem holds files, Viewport shows the scene, Inspector edits properties.",
        "Output shows print messages; the Debugger shows errors, warnings and the live scene tree.",
        "F6 runs the current scene; F5 runs the whole project.",
        "Click an error in the Debugger to jump to the problem line.",
      ),
    ],
    practice: {
      title: "Take a tour of the editor and find a warning",
      brief: "Find each main editor panel on your screen, run a script that reports a missing node, then fix the scene so the warning disappears.",
      steps: [
        "Open any 2D scene (or create one with a Node2D root) and set the editor layout to the default if panels are missing: Editor → Editor Layout → Default.",
        "Attach the script below to the root and press F6. The Output panel should show the message and the Debugger should show a yellow warning about a missing Label named Title.",
        "Stop the game (F7 or the stop button). Add a Label child to the root and rename it exactly `Title`. Press F6 again: the warning is gone and the label text changes.",
        "If the warning still appears, check the label's spelling and that it is a direct child of the root. Click the warning in the Debugger to see which line produced it.",
      ],
      fileName: "editor_tour.gd",
      code: `extends Node2D

func _ready() -> void:
\tvar label = get_node_or_null("Title")
\tif label == null:
\t\tpush_warning("Add a Label child named Title")
\telse:
\t\tlabel.text = "Editor tour complete"`,
      outcome: "First run: a yellow warning appears in the Debugger. After adding the Label child named Title: no warning, and the game window shows the text “Editor tour complete”.",
      checks: [
        "I can point to the Scene, FileSystem, Viewport, Inspector and Output panels.",
        "I ran the scene with F6 and read the message in the Output panel.",
        "I added the Title label and the warning in the Debugger disappeared.",
        "I know how to open the Script editor and return to the 2D view.",
      ],
      hints: [
        "The Debugger appears in the same bottom area as Output while the game runs. Click Debugger to see warnings.",
        "The child must be a Label, because the script sets `.text` on it. A Sprite2D named Title would cause an error.",
      ],
    },
    quiz: [
      { q: "Which key runs the current scene?", options: ["F5", "F6", "F7"], answer: 1, why: "F6 runs the scene you are editing. F5 runs the project from its main scene, and F7 stops a running game." },
      { q: "Where do you look when a script shows a red parser error?", options: ["The Debugger or the script editor's error list", "The FileSystem panel", "The Project Manager"], answer: 0, why: "Parser errors appear in the script editor and, when you run, in the Debugger. The line number points to the code to fix." },
    ],
    terms: glossary(
      ["viewport", "The central area that shows your 2D or 3D scene and the running game window."],
      ["script editor", "The code editor inside Godot. It opens as a centre tab when you edit a .gd file."],
      ["debugger", "A panel that reports errors, warnings, stack traces and the running scene tree."],
      ["Output panel", "The bottom panel that shows text from print() and messages from the engine."],
      ["main scene", "The scene Godot loads first when the whole project runs with F5."],
    ),
    revisionObjectives: [
      "Name the main editor panels and the job of each one.",
      "Run the current scene and find an error or warning in the Debugger.",
    ],
    docs: [
      doc("Editor introduction", "https://docs.godotengine.org/en/stable/tutorials/editor/index.html", "A tour of the Godot editor and its panels."),
      doc("Debugger panel", "https://docs.godotengine.org/en/stable/tutorials/scripting/debug/debugger_panel.html", "Errors, warnings and debugging in the editor."),
    ],
    exercises: [
      exercise("identify", "Which panel lists every scene, script and image in your project?", ["FileSystem", "Inspector", "Debugger"], 0, "The FileSystem panel works like a file browser for res://."),
      exercise("predict", "A script calls `push_warning(\"Watch out\")` and the scene runs in the editor. What happens?", ["The game closes", "A yellow warning appears in the Debugger", "The warning is saved to project.godot"], 1, "push_warning reports a note to the Debugger. The game keeps running."),
      exercise("complete", "To test just the open scene, press F___.", ["6", "5", "7"], 0, "F6 runs the current scene. F5 runs the whole project and F7 stops it."),
      exercise("debug", "A learner clicks Run with F5 and sees an empty grey window even though their scene works with F6. What should they check?", ["The project's main scene setting", "The Output font size", "The colour of the viewport"], 0, "F5 runs the main scene. If it is not set or points at an old scene, set it in Project Settings → Application → Run → Main Scene."),
      exercise("modify", "A close button on a panel is missing. Where in the editor do you turn the panel back on?", "Open Editor → Editor Layout and choose Default to restore the standard panel arrangement, or enable the panel from the Editor menu.", 0, "Editor Layout resets or restores dock panels."),
      exercise("explain", "What is the difference between the Output panel and the Debugger's Errors section?", "Output shows messages your script prints on purpose. Errors shows problems Godot detected, such as parser errors and runtime failures, with clickable lines.", 0, "Print messages are on purpose; errors are failures reported by the engine."),
    ],
  }),

  /* ------------------------------------------------------------------ G19 */
  godotLesson("G19", {
    title: "Your first scene, from empty to saved",
    blurb: "Create a scene from scratch, choose the right root node, save it as a .tscn file and run it as a scene and as a project.",
    minutes: 10,
    stage: 1,
    topic: "nodes",
    prerequisites: ["G01", "G02"],
    outcome: "You can create a new scene, pick a suitable root node, add one visible child, save the scene, and run it with F6.",
    objectives: [
      "Create a new scene and pick the root node that fits the game object",
      "Save a scene as a .tscn file in the project",
      "Run a scene on its own and set a main scene for F5",
    ],
    keywords: ["first scene", "root node", "save scene", "tscn", "run scene", "main scene"],
    body: [
      p("A **scene** is the basic building block of a Godot game. A menu is a scene, a player is a scene, a coin is a scene and the level that holds them is a scene. Making one from scratch teaches you what the editor's buttons actually do."),
      h("Step 1 — Start a new scene and choose the root"),
      p("Open **Scene → New Scene** (or Ctrl+N). Godot offers a list of root node types. The root is the top of the tree; every other node goes inside it. Pick the smallest node type that can do the job."),
      table(["You are making", "Good root node", "Why"], [
        ["A level or menu screen", "Node2D or Control", "Node2D has a position in 2D; Control is for UI layout."],
        ["The player", "CharacterBody2D", "It moves with code and collides with the world."],
        ["A coin or trigger", "Area2D", "It detects overlaps without blocking movement."],
        ["A solid wall", "StaticBody2D", "It stays still and blocks bodies."],
      ]),
      check("You want the root of a new level scene that only holds other 2D objects and has no physics of its own. Which root is the simplest choice?", ["CharacterBody2D", "Node2D", "Area2D"], 1, "A plain Node2D gives the scene a position in 2D without extra physics behaviour. Add bodies only for things that need them."),
      h("Step 2 — Add a visible child and save"),
      p("With the root selected, press Ctrl+A or click the **+** button above the Scene panel to add a child. Choose `ColorRect` so you have something visible straight away. Then press Ctrl+S and save the scene as `first_scene.tscn` inside your project folder."),
      steps(
        "Select the root node in the Scene panel so new nodes become its children.",
        "Click the + button, search for ColorRect and click Create. A white rectangle appears in the 2D viewport.",
        "With ColorRect selected, open the Inspector and drag its Size handles or set Size to (320, 180) and Color to a colour you like.",
        "Press Ctrl+S, type `first_scene.tscn` and click Save.",
      ),
      gd(`extends Node2D

func _ready() -> void:
\tprint("Scene ready: ", name)
\tprint("Children: ", get_child_count())`, { title: "first_scene.gd", caption: "Attach this script to the root and run the scene. The Output confirms the tree is loaded." }),
      check("What file extension does a saved Godot scene use?", ["`.gd`", "`.tscn`", "`.godot`"], 1, "Scenes are saved as `.tscn` (text scene) files. `.gd` is a script and `.godot` is the project folder's cache."),
      h("Step 3 — Run the scene, then run the project"),
      p("Press **F6** to run the scene you are editing. A game window opens with the rectangle you made. F5 runs the whole project from its **main scene**. The first time you press F5, Godot asks you to select one; pick `first_scene.tscn`."),
      gd(`extends Node2D

func _ready() -> void:
\tprint("Scene: ", get_tree().current_scene.name)
\tprint("Viewport size: ", get_viewport_rect().size)`, { title: "run_info.gd", caption: "Run with F6 and with F5. Both print the current scene name; the viewport print shows the window size." }),
      p("A scene can run alone and also be placed inside another scene. When you instance a scene, Godot runs its `_ready()` for every copy. That is how one coin scene becomes twenty coins in a level."),
      check("Which key runs your scene on its own while you are still building it?", ["F5", "F6", "F8"], 1, "F6 runs the current scene. F5 runs the whole project from the main scene, which you may not have set yet."),
      h("Worked example: build the first scene and report it"),
      gd(`extends Node2D

func _ready() -> void:
\tprint("Scene ready: ", name)
\tfor child in get_children():
\t\tprint(" - ", child.name, " (", child.get_class(), ")")`, { title: "Worked example: list the scene tree", caption: "Run with F6 after adding ColorRect. The Output proves the child is really inside the scene." }),
      table(["Line", "What happens"], [
        ["`extends Node2D`", "The script controls the root Node2D of the scene."],
        ["`func _ready() -> void:`", "Runs once after the whole scene has entered the tree."],
        ["`print(\"Scene ready: \", name)`", "Prints the root node's name, which is also the scene's name."],
        ["`for child in get_children():`", "Visits each direct child of the root."],
        ["`child.get_class()`", "Returns the node type as text, such as ColorRect."],
      ]),
      warn("If F6 asks you to pick a scene, the editor has no scene open. Open your `.tscn` file from the FileSystem panel first.\n\nSaving a scene inside the Godot cache folder (`.godot`) hides it from your project files. Always save scenes at the top of the project or in a folder you created, such as `scenes/`."),
      h("What to remember"),
      ul(
        "A scene is a tree of nodes with one root, saved as a `.tscn` file.",
        "Choose the smallest root node that fits the job: Node2D, Control, CharacterBody2D, Area2D and so on.",
        "Ctrl+S saves the scene; F6 runs the open scene.",
        "F5 runs the project from the main scene.",
      ),
    ],
    practice: {
      title: "Build and save your first scene",
      brief: "Create a new scene from empty, add a visible rectangle, save it and print the scene tree. Then run it with F6 and set it as the main scene.",
      steps: [
        "Choose Scene → New Scene, pick Node2D as the root and click Create. Rename the root to `Stage` by pressing F2 or double-clicking it.",
        "With Stage selected, click the + button, choose ColorRect and click Create. Rename it `Backdrop`. In the Inspector set its Size to (640, 360) and pick a colour.",
        "Attach the script below to Stage. Press F6. If Godot asks which scene to run, select the scene you just made and save it first with Ctrl+S as `first_scene.tscn`.",
        "Read the Output: it lists the root name and one child named Backdrop of class ColorRect. Press F5 and choose `first_scene.tscn` as the main scene when asked.",
        "If the rectangle is off screen, press F in the 2D viewport to frame everything, and check Position is (0, 0).",
      ],
      fileName: "first_scene.gd",
      code: `extends Node2D

func _ready() -> void:
\tprint("Scene ready: ", name)
\tfor child in get_children():
\t\tprint(" - ", child.name, " (", child.get_class(), ")")`,
      outcome: "The Output panel shows “Scene ready: Stage” and one child line with Backdrop (ColorRect). The game window shows your coloured rectangle.",
      checks: [
        "I created a new scene with Node2D as its root and renamed it Stage.",
        "I added a ColorRect child, renamed it Backdrop and changed its size and colour.",
        "I saved the scene as first_scene.tscn and ran it with F6.",
        "I set first_scene.tscn as the main scene and ran the project with F5.",
      ],
      hints: [
        "If the new node appears beside the root instead of inside it, the root was not selected. Undo with Ctrl+Z and add the child again with the root selected.",
        "The script must be attached to the root Node2D, not to the ColorRect, or `get_children()` will list none.",
      ],
    },
    quiz: [
      { q: "What is the root of a scene?", options: ["The first node at the top of the scene tree", "The background colour", "The first script in the project"], answer: 0, why: "Every scene has one top node called the root. All other nodes are its children or grandchildren." },
      { q: "Which node type gives a plain 2D scene a position without physics?", options: ["Area2D", "Node2D", "StaticBody2D"], answer: 1, why: "Node2D has a 2D transform but no collision or body behaviour. Bodies and areas add physics on top." },
    ],
    terms: glossary(
      ["root node", "The top node of a scene. It owns every other node in that scene."],
      ["scene file", "A .tscn file that stores a scene's nodes, properties and script links."],
      ["main scene", "The scene the project runs first when you press F5."],
      ["instance", "A copy of a saved scene placed inside another scene or created at runtime."],
    ),
    revisionObjectives: [
      "Create and save a scene, choose a root node and run it with F6.",
      "Explain the difference between running a scene and running the project.",
    ],
    docs: [
      doc("Nodes and scenes", "https://docs.godotengine.org/en/stable/getting_started/step_by_step/nodes_and_scenes.html", "How scenes and nodes work together."),
      doc("Project settings — main scene", "https://docs.godotengine.org/en/stable/tutorials/editor/project_settings.html", "Where to set the main scene for F5."),
    ],
    exercises: [
      exercise("predict", "A scene's root is Node2D and it has one ColorRect child. What does `get_child_count()` return in `_ready()`?", ["0", "1", "2"], 1, "Only direct children are counted. There is one child, the ColorRect."),
      exercise("identify", "Which node is the best root for a solid wall the player cannot pass?", ["StaticBody2D", "Node2D", "Label"], 0, "StaticBody2D stays still and blocks CharacterBody2D movement."),
      exercise("complete", "Save the open scene with Ctrl+___, and run the open scene with F___.", ["S and 6", "D and 5", "S and 5"], 0, "Ctrl+S saves, F6 runs the current scene and F5 runs the project."),
      exercise("debug", "F5 opens a blank window even though F6 shows your rectangle. What is wrong?", ["The main scene is not set to your scene, or points to an old one", "The ColorRect is too small", "The script has a missing node"], 0, "F5 runs the main scene. Set Project Settings → Application → Run → Main Scene to first_scene.tscn."),
      exercise("modify", "Add a second child called Hint using code in `_ready()`, without using the editor.", "Create a Label with `var hint := Label.new()`, set `hint.name = \"Hint\"` and `hint.text = \"Move with the arrows\"`, then call `add_child(hint)`.", 0, "Nodes made with new() must be given a name and added with add_child() to enter the tree."),
      exercise("explain", "Why can one saved scene be used many times in a game?", "The .tscn file is a reusable template. Each time it is instanced Godot creates an independent copy with its own position and state, and its script runs for each copy.", 0, "Scenes are reusable templates; instances are independent copies."),
    ],
  }),

  /* ------------------------------------------------------------------ G20 */
  godotLesson("G20", {
    title: "Understanding variables",
    blurb: "Learn what a variable is, why games depend on them, how to name them clearly and how reading and changing a value works in GDScript.",
    minutes: 11,
    stage: 2,
    topic: "gdscript",
    prerequisites: ["G03"],
    outcome: "You can create variables for a player, change their values, read them in code and explain why a variable's value changes when the game runs.",
    objectives: [
      "Create variables with `var` and choose clear snake_case names",
      "Read and change a variable's value in a script",
      "Explain why a game uses variables instead of fixed numbers",
    ],
    keywords: ["variables", "var", "gdscript variables", "snake_case", "player health", "assign value"],
    body: [
      p("A game changes all the time. Health goes down, score goes up, speed changes when a power-up starts. **Variables** are named boxes in memory that hold these values while the game runs. You give a box a name and put a value inside; later you read the value or put a different one in."),
      h("Step 1 — Create a variable"),
      p("Use `var` to create a variable, then a name, then `=` and a starting value. The name is how you refer to the box later. In GDScript, names use lowercase letters with underscores between words (snake_case)."),
      gd(`extends Node

var player_name: String = "Alex"
var player_health: int = 100
var speed: float = 250.0

func _ready() -> void:
\tprint(player_name)
\tprint(player_health)`, { title: "player_data.gd", caption: "Three variables with types and starting values. Each name tells you what the box holds." }),
      check("Which variable name follows GDScript conventions and is easiest to read?", ["playerHealth", "player_health", "Player Health"], 1, "GDScript style uses snake_case: lowercase words joined by underscores. Spaces are not allowed in names."),
      p("A variable's **type** says what kind of value it holds. `String` holds text, `int` holds whole numbers, `float` holds numbers with decimals, `bool` holds true or false. Adding the type after a colon is optional in GDScript, but it catches mistakes early."),
      gd(`var score: int = 0
var speed: float = 250.0
var is_alive: bool = true
var title: String = "Level 1"`, { title: "types.gd", caption: "Each of these values lives in a variable with a type that matches it." }),
      check("What type should hold whether the player's shield is switched on?", ["int", "bool", "String"], 1, "A shield is either on or off. The bool type holds exactly two values: true and false."),
      h("Step 2 — Read and change values"),
      p("To read a variable, write its name. To change it, write its name, `=` and the new value. The equals sign here means “put this value into the variable”; it does not mean “is equal to”."),
      gd(`var score: int = 0

func _ready() -> void:
\tprint("Start: ", score)
\tscore = 10
\tprint("After coin: ", score)
\tscore = score + 5
\tprint("After bonus: ", score)`, { title: "change_values.gd", caption: "The same variable holds three different values in order: 0, 10, 15." }),
      check("What does the last print show after `score = 10` then `score = score + 5`?", ["10", "15", "5"], 1, "`score + 5` is evaluated first: 10 + 5 = 15. Then 15 is put back into score. The old value is replaced."),
      p("You can also use short forms. `score += 5` means `score = score + 5`, and `score -= 1` means `score = score - 1`. Health often goes down by damage with `-=` and up with `+=`."),
      gd(`var health: int = 100

func take_damage(amount: int) -> void:
\thealth -= amount
\tprint("Health: ", health)`, { title: "damage.gd", caption: "Calling take_damage(25) twice leaves health at 50. The function changes the same variable each time." }),
      check("A player has 80 health and takes 30 damage. What does `health -= 30` make it?", ["110", "50", "30"], 1, "`-=` subtracts the right side from the left side. 80 minus 30 leaves 50."),
      h("Step 3 — Why variables matter in a game"),
      p("Without variables you would have to write a new line for every possible score and copy the same number into every place that needs it. With a variable, the score lives in one place, and the label, the save file and the win check all read that same box."),
      gd(`extends Node

var player_health: int = 100
var player_name: String = "Alex"

func _ready() -> void:
\tprint(player_name, " starts with ", player_health, " health")
\tplayer_health = 75
\tprint(player_name, " now has ", player_health, " health")`, { title: "Worked example: a player's variables change", caption: "One variable, read twice, changed once. The label can always print the current value." }),
      table(["Line", "What happens"], [
        ["`var player_name: String = \"Alex\"`", "Creates a text box named player_name holding Alex."],
        ["`var player_health: int = 100`", "Creates a whole-number box holding 100."],
        ["`print(player_name, \" starts with \", player_health, ...)`", "Reads both variables and prints them in order with no extra spaces between the parts."],
        ["`player_health = 75`", "Replaces 100 with 75. The name still points to the same variable."],
        ["`print(player_name, \" now has \", player_health, ...)`", "Reads the new value, so the message says 75."],
      ]),
      warn("Do not use a variable before it has a value. A variable declared without a starting value waits for assignment, and reading it early causes an error. Give every variable a sensible starting value.\n\nNames are case-sensitive: `Score` and `score` are two different variables. Pick one spelling and keep it."),
      h("What to remember"),
      ul(
        "A variable is a named box that holds a value while the game runs.",
        "Create it with `var name: Type = value`, and use snake_case names.",
        "Read a variable by writing its name; change it with `=` or `+=` / `-=`.",
        "One variable in one place keeps score, health and speed consistent everywhere.",
      ),
    ],
    practice: {
      title: "Create a player's variables",
      brief: "Write a script that stores a player's name, health and score, prints them, changes them and prints the new values.",
      steps: [
        "Create a new script in Godot (Attach Script to any Node) and save it as `player_variables.gd`.",
        "Paste the code below. Run the scene with F6 and read the four lines in the Output panel.",
        "Change the starting health to 60, the name to your own name and the damage to 20. Predict the last line before you run.",
        "If a line is red in the script editor, check spelling and that the variables are declared outside `_ready`, before the function starts.",
      ],
      fileName: "player_variables.gd",
      code: `extends Node

var player_name: String = "Alex"
var player_health: int = 100
var score: int = 0

func _ready() -> void:
\tprint(player_name, " starts with ", player_health, " health")
\tplayer_health -= 25
\tscore += 10
\tprint(player_name, " has ", player_health, " health and ", score, " points")
\tplayer_health = 100
\tprint("Full heal: ", player_health)`,
      outcome: "The Output panel shows Alex starting at 100 health, then 75 health and 10 points, then 100 after the heal.",
      checks: [
        "I created variables for a name, health and score.",
        "I changed a value with `-=` and `+=` and printed the new value.",
        "I predicted the output before running and it matched.",
        "I can explain what `score += 10` does.",
      ],
      hints: [
        "All three variables belong at the top of the script, outside `_ready`. A variable declared inside a function can only be used inside that function.",
        "print() adds no automatic space after a comma, so include spaces inside your text strings like `\" has \"`.",
      ],
    },
    quiz: [
      { q: "Which line creates a variable that starts at 50?", options: ["`var score = 50`", "`score 50`", "`var 50 = score`"], answer: 0, why: "The pattern is var, name, equals sign, value. The other lines are not valid GDScript." },
      { q: "What is a variable's value after these lines: `var n = 3`, `n = n * 2`, `n += 1`?", options: ["6", "7", "9"], answer: 1, why: "First n becomes 6 (3 × 2). Then += 1 makes it 7." },
    ],
    terms: glossary(
      ["variable", "A named place in memory that stores a value which can change while the program runs."],
      ["snake_case", "The GDScript naming style for variables and functions: lowercase words separated by underscores."],
      ["assignment", "Putting a value into a variable with `=`. The old value is replaced."],
      ["type", "The kind of value a variable holds, such as int, float, String or bool."],
    ),
    revisionObjectives: [
      "Create variables with sensible names and starting values.",
      "Trace how a variable's value changes through a short script.",
    ],
    docs: [
      doc("GDScript basics — variables", "https://docs.godotengine.org/en/stable/tutorials/scripting/gdscript/gdscript_basics.html#variables", "Variables, types and assignment in GDScript."),
      doc("GDScript style guide", "https://docs.godotengine.org/en/stable/tutorials/scripting/gdscript/gdscript_styleguide.html", "Naming conventions including snake_case."),
    ],
    exercises: [
      exercise("predict", "What does this print?\n`var lives: int = 3`\n`lives -= 1`\n`lives += 2`\n`print(lives)`", ["3", "4", "2"], 1, "3 − 1 = 2, then 2 + 2 = 4."),
      exercise("identify", "Which variable type is best for a player's name?", ["int", "String", "bool"], 1, "A name is text, and String holds text."),
      exercise("complete", "Fill the blank so health drops by 10: `health ____ 10`", ["-= ", "=+", "+"], 0, "`-=` subtracts from the current value and stores the result back in health."),
      exercise("debug", "A learner writes `var speed: float = 250` and later `spead = 300`. What error will they get?", ["They assigned to the wrong name: spead is a new name and speed did not change", "No error, the dot changes it", "The game will not open"], 0, "Spelling matters. Assigning to spead either errors for a missing variable or makes a separate variable; speed stays 250."),
      exercise("modify", "Start `var player_health: int = 100`, let a trap remove 30, then a potion add 15. Write the two assignment lines in order.", "`player_health -= 30` then `player_health += 15`. The final value is 85.", 0, "Subtract 30 to get 70, then add 15 to get 85."),
      exercise("explain", "Why is it better to store a score in a variable instead of typing 42 into the score label and the win check?", "The score changes during play. One variable means the label and the win check always read the current value, and changing how points work only needs one edit.", 0, "One source of truth avoids stale or inconsistent numbers."),
    ],
  }),

  /* ------------------------------------------------------------------ G21 */
  godotLesson("G21", {
    title: "Constants",
    blurb: "Use const for values that must never change, tell them apart from variables, and design a clear game configuration.",
    minutes: 9,
    stage: 2,
    topic: "gdscript",
    prerequisites: ["G20"],
    outcome: "You can declare constants, explain how `const` differs from `var`, and choose which game values should be constant.",
    objectives: [
      "Declare a constant with `const` and use it in calculations",
      "Explain why changing a constant causes an error",
      "Choose sensible constants for names, limits and rules",
    ],
    keywords: ["constants", "const", "gdscript constants", "game configuration", "read-only", "max health"],
    body: [
      p("Some values in a game are decided once and should never change while it runs: the game's title, the maximum number of lives, the size of the grid. If another part of the code changed one of these by accident, the game could break in strange ways. **Constants** protect those values."),
      h("Step 1 — Declare a constant"),
      p("Write `const`, then a name in capitals with underscores, then `=` and the value. By convention constants use ALL_CAPS so readers know at a glance that the value is fixed."),
      gd(`extends Node

const GAME_TITLE: String = "Star Collector"
const MAX_HEALTH: int = 3
const GRAVITY: float = 1400.0

func _ready() -> void:
\tprint(GAME_TITLE)
\tprint("Lives: ", MAX_HEALTH)`, { title: "constants.gd", caption: "Three constants defined once. Every script line can read them, and none can change them." }),
      check("Which line declares a constant?", ["`var max_lives = 3`", "`const MAX_LIVES: int = 3`", "`MAX_LIVES int = 3`"], 1, "`const` declares a constant. `var` declares a variable that can change."),
      h("Step 2 — const versus var"),
      p("A **variable** is expected to change: score, health, position. A **constant** is set once when the script loads and stays the same for the whole run. Godot can also use constants when checking your code, so mistakes are found earlier."),
      table(["", "`var`", "`const`"], [
        ["Value can change?", "Yes", "No"],
        ["Where it lives", "In each object created from the script", "Shared by the whole script"],
        ["Naming style", "snake_case", "ALL_CAPS"],
        ["Good for", "score, health, velocity", "limits, fixed rules, names, keys"],
      ]),
      gd(`const MAX_HEALTH: int = 100
var health: int = MAX_HEALTH

func heal(amount: int) -> void:
\thealth = min(health + amount, MAX_HEALTH)`, { title: "heal_cap.gd", caption: "health changes; MAX_HEALTH stays fixed. The min() call stops healing above the maximum." }),
      check("Why can a healing function use `MAX_HEALTH` as a limit but not change it?", ["Constants can be read anywhere and assigned only where they are declared", "Constants are only for text", "Godot turns constants into variables at runtime"], 1, "Reading a constant is allowed everywhere. Assigning to it is an error, which is exactly the protection you want for a rule like the health cap."),
      h("Step 3 — Decide what should be constant"),
      p("A value should be a constant when changing it during play would be a bug. Use `var` when it belongs to the object's live state. Use `@export` (you met it in the data-types lesson) when you want to tune a value per scene in the Inspector."),
      ul(
        "Constant: `MAX_LEVELS`, `SAVE_PATH`, `GAME_TITLE`, input action names such as `MOVE_LEFT`.",
        "Variable: `score`, `health`, `velocity`, `is_alive`, `current_level`.",
        "Exported variable: `speed`, `jump_force`, `spawn_delay` — values you want to tune per scene without editing code.",
      ),
      gd(`extends Node

const MOVE_LEFT: String = "ui_left"
const MOVE_RIGHT: String = "ui_right"

var speed: float = 300.0

func _physics_process(_delta: float) -> void:
\tvar direction: float = Input.get_axis(MOVE_LEFT, MOVE_RIGHT)
\tprint(direction * speed)`, { title: "config.gd", caption: "Action names are fixed rules, so they are constants. Speed stays a variable because it can be tuned." }),
      check("Which value is the best candidate for `const`?", ["The player's current score", "The width of the game window used by all levels", "The player's position"], 1, "A shared window width is a fixed rule. Score and position are live state that changes constantly."),
      h("Worked example: a small game configuration"),
      gd(`extends Node

const GAME_TITLE: String = "Coin Rush"
const ROUND_SECONDS: float = 30.0
const MAX_HEALTH: int = 3

var health: int = MAX_HEALTH
var time_left: float = ROUND_SECONDS

func _ready() -> void:
\tprint(GAME_TITLE, " — ", MAX_HEALTH, " lives, ", ROUND_SECONDS, " seconds")
\thealth -= 1
\ttime_left -= 5.0
\tprint("Health ", health, " / ", MAX_HEALTH, ", time ", time_left)`, { title: "Worked example: constants define the rules", caption: "The script reads the constants but changes only the variables. This is the practice script." }),
      table(["Line", "What happens"], [
        ["`const GAME_TITLE: String = ...`", "Fixes the game name for the whole script."],
        ["`const ROUND_SECONDS: float = 30.0`", "Fixes the round length as a rule."],
        ["`var health: int = MAX_HEALTH`", "Copies the constant's value into a variable that can change."],
        ["`health -= 1`", "Changes the variable; the constant stays at 3."],
        ["`print(... MAX_HEALTH ...)`", "Reads the constant again to show the limit in the message."],
      ]),
      warn("Trying `MAX_HEALTH = 5` later in the script stops the script with a parser error because constants cannot be assigned after they are declared. If a value needs to change, make it a `var` from the start.\n\nConstants can hold numbers, text, booleans and some fixed values, but not a value that only exists when a specific node is running."),
      h("What to remember"),
      ul(
        "`const` creates a value that never changes after it is declared.",
        "Use ALL_CAPS names for constants and snake_case for variables.",
        "Constants are for fixed rules, limits and names; variables are for live state.",
        "Godot stops you from assigning to a constant, which prevents accidental changes.",
      ),
    ],
    practice: {
      title: "Write a game configuration with constants",
      brief: "Create constants for a game's rules and copy them into variables where the values need to change during play.",
      steps: [
        "Create a script attached to a Node and save it as `game_config.gd`.",
        "Paste the code below and run with F6. Compare the printed health and time with the constants at the top.",
        "Try adding a line `MAX_HEALTH = 10` at the end of `_ready`. Read the red parser error, then delete the line.",
        "Change `ROUND_SECONDS` to 60.0 and run again to confirm the printed time starts at 60.",
      ],
      fileName: "game_config.gd",
      code: `extends Node

const GAME_TITLE: String = "Coin Rush"
const ROUND_SECONDS: float = 30.0
const MAX_HEALTH: int = 3

var health: int = MAX_HEALTH
var time_left: float = ROUND_SECONDS

func _ready() -> void:
\tprint(GAME_TITLE, " — ", MAX_HEALTH, " lives, ", ROUND_SECONDS, " seconds")
\thealth -= 1
\ttime_left -= 5.0
\tprint("Health ", health, " / ", MAX_HEALTH, ", time ", time_left)`,
      outcome: "The Output shows “Coin Rush — 3 lives, 30 seconds” then “Health 2 / 3, time 25”. Adding an assignment to MAX_HEALTH shows a parser error.",
      checks: [
        "I declared at least three constants with clear names.",
        "I copied constant values into variables and changed only the variables.",
        "I saw that assigning to a constant fails with an error.",
        "I can explain one value in my game that should be a constant and one that should be a variable.",
      ],
      hints: [
        "Constants go at the top of the script, outside functions. Variables that use them can also be declared at the top.",
        "The error for assigning to a constant usually says “Cannot assign a new value to a constant”. That is Godot protecting the rule.",
      ],
    },
    quiz: [
      { q: "What happens if a script assigns a new value to a `const` after declaring it?", options: ["The constant changes quietly", "Godot reports a parser error", "The value becomes null"], answer: 1, why: "Constants cannot be reassigned. Godot stops the script with an error so the rule cannot be broken by accident." },
      { q: "Which value should be a variable rather than a constant?", options: ["The maximum number of lives in the rules", "The player's current health", "The name of the save folder"], answer: 1, why: "Current health changes during play, so it is live state. Limits and names are fixed rules." },
    ],
    terms: glossary(
      ["constant", "A value declared with const that cannot change after it is set."],
      ["configuration", "Fixed settings that describe how a game or scene behaves, such as round length or limits."],
      ["state", "The values that change while a game runs, such as health, score and position."],
    ),
    revisionObjectives: [
      "Declare and read a constant, and explain why assignment fails.",
      "Choose between const and var for a given game value.",
    ],
    docs: [
      doc("GDScript basics — constants", "https://docs.godotengine.org/en/stable/tutorials/scripting/gdscript/gdscript_basics.html#constants", "How const works and what values it can hold."),
      doc("GDScript style guide", "https://docs.godotengine.org/en/stable/tutorials/scripting/gdscript/gdscript_styleguide.html#constants", "Naming conventions for constants."),
    ],
    exercises: [
      exercise("predict", "What does `const LIMIT: int = 5` followed by `print(LIMIT * 2)` show?", ["10", "5", "An error"], 0, "A constant can be read and used in calculations. 5 × 2 is 10."),
      exercise("identify", "Which one is a constant by convention?", ["MAX_SPEED", "current_score", "player_position"], 0, "ALL_CAPS names signal constants. snake_case names signal variables."),
      exercise("complete", "Declare a constant for 60 frames per second: `_____ FPS: int = 60`", ["const", "var", "let"], 0, "`const` is the keyword for a constant in GDScript."),
      exercise("debug", "A learner gets “Cannot assign a new value to a constant” on `MAX_AMMO = 99`. What are the two possible fixes?", "Either remove the assignment because the limit must stay fixed, or change the declaration from const to var if the value really needs to change during play.", 0, "Decide whether the value is a fixed rule or live state, then use const or var to match."),
      exercise("modify", "Change a script so `GRAVITY` is fixed at 1400.0 but `fall_speed` starts from it and can increase.", "Keep `const GRAVITY: float = 1400.0` and add `var fall_speed: float = GRAVITY`. Change fall_speed later, never GRAVITY.", 0, "A constant can provide the starting value for a variable."),
      exercise("explain", "Why is `MAX_HEALTH` safer as a constant than a variable?", "Other code can read it as a limit but cannot accidentally write a new value to it, so the rule stays consistent for every player and every function.", 0, "Constants protect shared rules from accidental changes."),
    ],
  }),

  /* ------------------------------------------------------------------ G22 */
  godotLesson("G22", {
    title: "Printing and debug output",
    blurb: "Use print(), multiple arguments and % formatting to see what your game is doing, and track down an intentional mistake with the Output panel.",
    minutes: 10,
    stage: 2,
    topic: "gdscript",
    prerequisites: ["G20"],
    outcome: "You can print several values in one readable line, format numbers and text, and use output messages to find and fix a logic mistake.",
    objectives: [
      "Print values with `print()` and join several arguments",
      "Format messages with `%d`, `%s` and `%0.2f`",
      "Use printed values to locate an intentional mistake",
    ],
    keywords: ["print", "debug output", "format string", "string formatting", "output panel", "push_error", "debugging"],
    body: [
      p("When a game misbehaves, you cannot see most of what the computer knows. `print()` makes hidden values visible. Printing a score, a position or a condition tells you what the script really sees, so you stop guessing and start fixing."),
      h("Step 1 — Print values and labels"),
      p("`print()` accepts one or more values separated by commas. It converts each value to text and places them on one line in the Output panel. Put a short label next to each value so you know what you are reading."),
      gd(`extends Node

func _ready() -> void:
\tvar score: int = 10
\tvar player_name: String = "Ada"
\tprint("Score: ", score)
\tprint(player_name, " scored ", score, " points")`, { title: "first_print.gd", caption: "The Output panel shows two lines, each with a label before its value." }),
      check("What does `print(\"Health: \", 75)` show?", ["Health:75", "Health: 75", "Health: , 75"], 1, "The first argument already contains a space after the colon, and print joins arguments with no extra characters."),
      h("Step 2 — Format a message with %"),
      p("A **format string** has placeholders where values will go. `%` feeds the values in order: `%d` for a whole number, `%s` for text and `%0.2f` for a float with two decimal places. It is often cleaner than many commas."),
      gd(`var score: int = 42
var name: String = "Alex"
var time: float = 12.345

print("Score: %d" % score)
print("%s scored %d in %.1f seconds" % [name, score, time])`, { title: "format_print.gd", caption: "Two values use an array in square brackets. `%.1f` rounds the time to one decimal place." }),
      p("`str()` turns any value into text when you need to join it deliberately. Typed values printed with their type, such as `int` or `String`, also show up when you include `typeof()` in a debug line."),
      gd(`var lives: int = 3
var message: String = "Lives left: " + str(lives)
print(message)
print("Type check: ", typeof(lives) == TYPE_INT)`, { title: "str_print.gd", caption: "str() is handy when a value needs to become text before joining. typeof() helps confirm a value has the type you expect." }),
      check("Which placeholder shows a float with two decimal places?", ["`%d`", "`%s`", "`%.2f`"], 2, "`%d` is a whole number, `%s` is text, and `%.2f` formats a float to two decimal places."),
      h("Step 3 — Find an intentional mistake with output"),
      p("Suppose a shop should add 10 coins twice: a player with 5 coins buys a bonus and should end with 15. The code prints 20. The print lines below show the value after each step, so you can see exactly where the number went wrong."),
      gd(`var coins: int = 5
coins += 10
print("After bonus: ", coins)
coins += 10
print("After second bonus: ", coins)`, { title: "trace_bug.gd", caption: "The trace shows the bonus ran twice. The second += line is the bug." }),
      p("For problems the player should not ignore, `push_warning()` and `push_error()` send messages to the Debugger. `push_warning` warns; `push_error` reports a real failure. Both are better than a silent mistake."),
      gd(`push_warning("Coins went below zero")
push_error("Missing player node in the level")`, { title: "reports.gd", caption: "Warnings are yellow notes. Errors are red failures. Both show in the Debugger while the game runs from the editor." }),
      check("What is the difference between `print()` and `push_error()`?", ["print shows debug info; push_error reports a failure in the Debugger", "They are the same thing", "push_error writes to the Output panel only"], 0, "print is for your own messages. push_error marks a failure that appears in the Debugger's Errors list."),
      h("Worked example: trace a score calculation"),
      gd(`extends Node

func _ready() -> void:
\tvar score: int = 0
\tvar points: int = 10
\tprint("Start score: %d" % score)
\tscore += points
\tprint("After one pickup: %d" % score)
\tscore += points
\tprint("After two pickups: %d" % score)
\tprint("%s finished with %d points" % ["Alex", score])`, { title: "Worked example: readable debug trace", caption: "Each print names the step and shows the value. This is the practice script." }),
      table(["Line", "What happens"], [
        ["`print(\"Start score: %d\" % score)`", "Replaces %d with 0 and prints Start score: 0."],
        ["`score += points`", "Adds 10 to score, making it 10."],
        ["`print(\"After one pickup: %d\" % score)`", "Shows 10 so you can confirm the first pickup worked."],
        ["`score += points`", "Runs again. If this line should not be here, the next print reveals 20."],
        ["`print(\"... %s ... %d\" % [\"Alex\", score])`", "Uses an array because there are two placeholders."],
      ]),
      warn("A print inside `_process` runs every frame and can flood the Output panel with hundreds of lines. Add a condition so it prints once, or put it in `_ready` while testing.\n\nRemove debug prints before you share a game. They slow the game down and fill the player's log with messages."),
      h("What to remember"),
      ul(
        "`print()` joins comma-separated values and shows them in the Output panel.",
        "Format strings with `%`: `%d` whole numbers, `%s` text, `%.2f` floats.",
        "Print labelled values before and after a step to trace a bug.",
        "Use `push_warning()` and `push_error()` for notes and failures in the Debugger.",
      ),
    ],
    practice: {
      title: "Trace a score with print and fix the mistake",
      brief: "Run a script that should add 10 points twice, read the printed trace, find the duplicated line and make the final score 20 instead of 30.",
      steps: [
        "Create a script on a Node, save it as `debug_trace.gd` and paste the code below.",
        "Run with F6 and read the Output. The last line shows 30 points, but two pickups of 10 should give 20.",
        "Find the extra `score += points` line, delete one of the two pickup lines and run again. The final line should show 20 points.",
        "Try changing the format line to `%.1f` for a float score and see how the output changes. Then put the integer version back.",
      ],
      fileName: "debug_trace.gd",
      code: `extends Node

func _ready() -> void:
\tvar score: int = 0
\tvar points: int = 10
\tprint("Start score: %d" % score)
\tscore += points
\tprint("After first pickup: %d" % score)
\tscore += points
\tscore += points
\tprint("After extra line: %d" % score)
\tprint("%s finished with %d points" % ["Alex", score])`,
      outcome: "Before the fix the last line shows 30 points. After deleting the duplicate pickup line it shows 20 points, and the trace has one line per pickup.",
      checks: [
        "I printed a labelled value with print() and read it in the Output panel.",
        "I formatted a message with %d and %s.",
        "I found the duplicated score line from the trace and fixed it.",
        "I can explain why a print inside _process must be guarded.",
      ],
      hints: [
        "Look at the labels around the numbers: each print names the step. The jump from 10 to 30 with no step in between shows the extra line.",
        "The fix is to delete one `score += points` line, not to change the final number by hand.",
      ],
    },
    quiz: [
      { q: "Which print joins a label and a number cleanly?", options: ["`print(\"Score: \" + 10)`", "`print(\"Score: \", 10)`", "`print(\"Score: \" % 10)`"], answer: 1, why: "Commas let print convert each value to text. Adding a number to a string with + fails, and % needs a placeholder like %d." },
      { q: "A message needs two values: a name and a score. How do you pass them to a format string?", options: ["`\"%s: %d\" % [name, score]`", "`\"%s: %d\" % name, score`", "`\"%s: %d\" % {name, score}`"], answer: 0, why: "Put the values in square brackets in placeholder order. The array is one value holding both items." },
    ],
    terms: glossary(
      ["print()", "A GDScript function that writes values to the Output panel."],
      ["format string", "Text containing placeholders such as %d and %s that are replaced by values."],
      ["trace", "A set of printed steps that show how a value changes while code runs."],
      ["push_error()", "A function that reports a failure to the Debugger's Errors list."],
    ),
    revisionObjectives: [
      "Print and format values clearly for debugging.",
      "Use printed values to locate the line that causes a wrong result.",
    ],
    docs: [
      doc("GDScript basics — output", "https://docs.godotengine.org/en/stable/tutorials/scripting/gdscript/gdscript_basics.html", "print(), string formatting and GDScript syntax."),
      doc("Debugger panel", "https://docs.godotengine.org/en/stable/tutorials/scripting/debug/debugger_panel.html", "Where print output, warnings and errors appear."),
    ],
    exercises: [
      exercise("predict", "What does `print(\"Lives: %d\" % 3)` show?", ["Lives: %d", "Lives: 3", "Lives: 3 % d"], 1, "The % operator replaces %d with the whole number 3."),
      exercise("identify", "Which format placeholder would you use for the text “Alex”?", ["%d", "%s", "%.2f"], 1, "%s inserts a string. %d is for whole numbers and %.2f for floats."),
      exercise("complete", "Print the time to two decimal places: `print(\"Time: %.2f\" % ____)`", ["time", "\"time\"", "float"], 0, "Pass the variable holding the float. Formatting turns it into text for display."),
      exercise("debug", "A trace prints “Start: 0”, “After pickup: 0”, “After pickup: 0”. The pickup line `score += points` exists, but points is 0. What should the learner print next?", "Print `points` before adding it to score. If points is 0, check where it is assigned or why the value passed in is zero.", 0, "When the total does not change, inspect the value being added."),
      exercise("modify", "Change `print(\"Score: \", score)` to use a typed format with the name too.", "`print(\"%s score: %d\" % [player_name, score])` using the player_name variable.", 0, "Use %s for the name and %d for the score with an array of both values."),
      exercise("explain", "Why should debug prints be removed before sharing a finished game?", "Every print writes to the log, can slow the game down when called often, and fills the player's log with messages they do not need.", 0, "Debug output is for development, not for players."),
    ],
  }),

  /* ------------------------------------------------------------------ G23 */
  godotLesson("G23", {
    title: "Functions",
    blurb: "Group steps into named functions, call them when needed and explain why `_ready()` is just a function Godot calls for you.",
    minutes: 11,
    stage: 2,
    topic: "gdscript",
    prerequisites: ["G20", "G22"],
    outcome: "You can write a function with `func`, call it from `_ready()` or another function, and explain why functions make code easier to reuse and fix.",
    objectives: [
      "Declare a function with `func` and run its body by calling it",
      "Use functions to avoid repeating the same lines",
      "Explain what `-> void` means and how Godot calls `_ready()` itself",
    ],
    keywords: ["functions", "func", "calling functions", "code reuse", "void", "gdscript functions", "methods"],
    body: [
      p("A game performs the same actions many times: show a message, update a score label, reset a round. A **function** is a named group of lines that does one job. You write the steps once, give them a name, and call that name whenever you need the job done."),
      h("Step 1 — Declare and call a function"),
      p("A function starts with `func`, then a name, then parentheses `()`. The lines inside are indented with a tab. Writing the function does not run it; **calling** it by name runs its body. `_ready()` is a normal function that Godot calls once for you."),
      gd(`extends Node

func _ready() -> void:
\tsay_hello()

func say_hello() -> void:
\tprint("Welcome to the game!")`, { title: "hello_function.gd", caption: "Godot calls _ready, and _ready calls say_hello. The output is one welcome line." }),
      check("Which line actually runs the code inside `say_hello()`?", ["The line that starts with `func`", "The call `say_hello()` inside `_ready()`", "Both lines run it automatically"], 1, "Declaring a function only defines it. Its body runs when a call reaches its name."),
      p("The `-> void` after the parentheses means the function finishes without sending a value back. It does its job and stops. Function names are case-sensitive and use snake_case, just like variables."),
      gd(`extends Node

func _ready() -> void:
\tprint_message()
\tprint_message()

func print_message() -> void:
\tprint("Coin collected!")`, { title: "call_twice.gd", caption: "One function, two calls, two printed lines. The message text exists in one place only." }),
      check("You call `print_message()` two times from `_ready()`. How many times does its body run?", ["Once, because it is declared once", "Twice, once for each call", "Never, unless it is named _ready"], 1, "Each call runs the body from top to bottom. The declaration is the recipe; each call cooks it once."),
      h("Step 2 — Reuse code to make changes easier"),
      p("Copying lines is easy at first and painful later. If the message changes, you must find every copy. A function keeps the steps in one place, and a meaningful name explains what the steps do without reading them."),
      gd(`func show_score(score: int) -> void:
\tprint("Score: ", score)

func _ready() -> void:
\tshow_score(0)
\tshow_score(10)
\tshow_score(25)`, { title: "show_score.gd", caption: "show_score receives a value each time it is called. You will learn parameters in the next lesson; here it keeps one message in one place." }),
      p("Functions also help you test. You can call `show_score(10)` on its own, confirm the output is right, then call it from the rest of the game. Small functions with one job are easier to check than one long block."),
      steps(
        "Write the function with `func` at the top level of the script, not inside `_ready`.",
        "Call it by writing its name and parentheses inside `_ready` or another function.",
        "Watch the Output panel: every call runs the body once and returns to the line after the call.",
      ),
      check("Where must a function declaration be placed?", ["Inside `_ready()`", "Outside other functions, at the top level of the script", "Inside a variable"], 1, "Functions live at the top level of the script alongside _ready(). A func inside a func is not valid GDScript."),
      h("Step 3 — Built-in functions and Godot's own calls"),
      p("GDScript comes with many functions you call the same way: `print()`, `str()`, `min()`, `max()` and `randf_range()`. You do not declare them; they are ready to use. Godot also calls certain functions in your script at set moments, such as `_ready()` when a node enters the tree."),
      gd(`func double_it(value: int) -> int:
\treturn value * 2

func _ready() -> void:
\tprint(max(3, 8))
\tprint(double_it(5))`, { title: "builtin_and_custom.gd", caption: "Built-in max returns the bigger number. double_it is your own function; the next lessons cover its parameter and return value." }),
      h("Worked example: a set of functions for a game character"),
      gd(`extends Node

func _ready() -> void:
\tsay_hello()
\tshow_status()
\nfunc say_hello() -> void:
\tprint("Welcome, hero!")

func show_status() -> void:
\tprint("Health: ready")`, { title: "Worked example: two small functions", caption: "This is the practice script. Each function has one clear job, and _ready calls both in order." }),
      table(["Line", "What happens"], [
        ["`func _ready() -> void:`", "Godot calls this once when the node enters the tree."],
        ["`say_hello()`", "Jumps to say_hello and runs its print line."],
        ["`show_status()`", "Runs after say_hello finishes."],
        ["`func say_hello() -> void:`", "Declares the first function. It only runs when called."],
        ["`func show_status() -> void:`", "Declares the second function. The arrow means it returns nothing."],
      ]),
      warn("Do not indent a function inside another function. A `func` line must sit at the same indentation as `_ready`. If a function never seems to run, check that its name is called somewhere and that the spelling matches exactly.\n\nName functions after the action: `reset_round`, `show_score`, `spawn_coin`. A name like `do_stuff` tells the next reader nothing."),
      h("What to remember"),
      ul(
        "A function groups lines that do one job; `func` declares it and a call runs it.",
        "Declarations sit at the top level of a script, not inside another function.",
        "`-> void` means the function returns no value.",
        "Godot calls `_ready()` for you; built-in functions such as `max()` and `print()` are ready to call.",
      ),
    ],
    practice: {
      title: "Build a character with three functions",
      brief: "Write separate functions for a greeting, a status message and a reset, then call each one from `_ready()` in the right order.",
      steps: [
        "Create a script on a Node, save it as `character_functions.gd` and paste the code below.",
        "Run with F6 and check that the Output shows the greeting, the status line and the reset line in that order.",
        "Add a second call to `show_status()` after the reset line. Run again and confirm it prints a second status line.",
        "If Godot shows “Function not found”, check the spelling of the call and the declaration. They must match exactly.",
      ],
      fileName: "character_functions.gd",
      code: `extends Node

func _ready() -> void:
\tsay_hello()
\tshow_status()
\treset_character()

func say_hello() -> void:
\tprint("Welcome, hero!")

func show_status() -> void:
\tprint("Health: ready")

func reset_character() -> void:
\tprint("Character reset to the start")`,
      outcome: "The Output shows three lines in order: Welcome, hero! / Health: ready / Character reset to the start.",
      checks: [
        "I declared three functions with `func` and `-> void`.",
        "I called each function from `_ready()`.",
        "The Output showed the messages in the order of the calls.",
        "I can explain why the function bodies do not run until called.",
      ],
      hints: [
        "Keep every `func` line at column 0 (no spaces or tabs before it). Only lines inside a function are indented with one tab.",
        "If you call a function before its declaration in the file, that is fine in GDScript. Order in the file does not matter; the names must match.",
      ],
    },
    quiz: [
      { q: "What does `-> void` mean on a function?", options: ["The function returns no value", "The function runs every frame", "The function cannot be called"], answer: 0, why: "void means nothing is returned. A function that needs to hand back a value will name a type and use return." },
      { q: "Why write a `show_score()` function instead of copying the print line three times?", options: ["Functions run faster than prints", "One function keeps the logic in one place and can be reused", "Godot requires every print to be in a separate function"], answer: 1, why: "Reuse and one place to edit are the main reasons to use functions. Copying lines creates more places to forget." },
    ],
    terms: glossary(
      ["function", "A named block of code that performs one job and runs when called."],
      ["call", "Writing a function's name with parentheses to run its body."],
      ["void", "The return type meaning the function gives no value back."],
      ["built-in function", "A function that GDScript or Godot provides, such as print() or max()."],
    ),
    revisionObjectives: [
      "Write and call a simple function, and explain when its body runs.",
      "Use one function for repeated steps instead of copied lines.",
    ],
    docs: [
      doc("GDScript basics — functions", "https://docs.godotengine.org/en/stable/tutorials/scripting/gdscript/gdscript_basics.html#functions", "Declaring and calling functions."),
      doc("GDScript coding conventions", "https://docs.godotengine.org/en/stable/tutorials/scripting/gdscript/gdscript_styleguide.html#functions", "Naming and formatting functions."),
    ],
    exercises: [
      exercise("predict", "How many lines does this print?\n`func _ready():`\n`    greet()`\n`    greet()`\n`func greet():`\n`    print(\"Hi\")`", ["0", "1", "2"], 2, "Each call to greet() runs the print once, so two calls give two lines."),
      exercise("identify", "Which part of `func reset_round() -> void:` is the function's name?", ["func", "reset_round", "void"], 1, "reset_round is the name used to call the function."),
      exercise("complete", "Declare a function named `jump` that returns nothing: `_____ jump() -> void:`", ["func", "def", "function"], 0, "GDScript uses func. def is Python, and function is not a GDScript keyword."),
      exercise("debug", "A learner calls `sayhello()` but declared `func say_hello()`. What happens?", ["Godot says the function is not found because names must match exactly", "It runs the function anyway", "It skips the function and prints nothing"], 0, "Function names are case- and spelling-sensitive. Align the call and the declaration."),
      exercise("modify", "Add a `countdown()` function that prints “3”, “2”, “1” with three print lines, and call it from `_ready()`.", "Declare `func countdown() -> void:` with three print lines at one tab each, then put `countdown()` inside `_ready()` before or after the other calls.", 0, "Each print line inside the function needs one tab of indentation."),
      exercise("explain", "Why is a function name like `show_status` better than `do_stuff`?", "A clear name says what the function does, so calling code reads like a list of actions and a reader knows what to expect inside without opening it.", 0, "Good names make code self-explanatory and easier to maintain."),
    ],
  }),

  /* ------------------------------------------------------------------ G24 */
  godotLesson("G24", {
    title: "Parameters and arguments",
    blurb: "Learn the difference between a parameter and an argument, pass values into functions and call the same function with different data.",
    minutes: 11,
    stage: 2,
    topic: "gdscript",
    prerequisites: ["G23"],
    outcome: "You can declare a function with parameters, pass arguments when calling it, and explain that a parameter is the name inside the function while an argument is the value you supply.",
    objectives: [
      "Declare parameters in a function and use them inside its body",
      "Pass arguments when calling a function and explain the difference from parameters",
      "Call the same function several times with different values",
    ],
    keywords: ["parameters", "arguments", "passing values", "function arguments", "gdscript parameters", "show_player_health"],
    body: [
      p("A function that always prints the same message is useful, but a game needs functions that work with different values: damage of 10 or 25, a score of 5 or 500. **Parameters** let a function receive information each time it is called, so one function can handle many cases."),
      h("Step 1 — Declare a parameter"),
      p("A **parameter** is a variable declared in the function's parentheses. It exists only inside that function and holds whatever value the call supplied. Give it a type and a clear name so the function reads like a sentence."),
      gd(`extends Node

func _ready() -> void:
\tshow_player_health(100)

func show_player_health(health: int) -> void:
\tprint("Health: ", health)`, { title: "health_parameter.gd", caption: "`health` is the parameter. It receives 100 from the call and prints it." }),
      check("In `func show_player_health(health: int)`, what is `health` called?", ["An argument", "A parameter", "A return value"], 1, "Inside the function declaration it is a parameter: a named input that waits for a value. The value supplied at the call site is the argument."),
      h("Step 2 — Pass an argument when you call"),
      p("An **argument** is the actual value you put between the parentheses when you call the function. The call `show_player_health(100)` passes the argument 100. GDScript copies that value into the parameter `health`, runs the body, then forgets the parameter."),
      gd(`func _ready() -> void:
\tshow_player_health(100)
\tshow_player_health(50)
\tshow_player_health(10)

func show_player_health(health: int) -> void:
\tprint("Health: ", health)`, { title: "three_calls.gd", caption: "One function, three calls, three different arguments. The Output shows 100, 50 and 10." }),
      table(["Term", "Where it lives", "Example"], [
        ["Parameter", "In the function declaration", "`health` in `func show_player_health(health: int)`"],
        ["Argument", "In the function call", "`100` in `show_player_health(100)`"],
        ["Value inside the function", "The parameter variable during that call", "`health` holds 100 for the first call"],
      ]),
      check("Look at `damage_player(25)` and `func damage_player(amount: int)`. Which is the argument?", ["`amount`", "`25`", "`damage_player`"], 1, "25 is the value supplied by the call, so it is the argument. amount is the parameter that receives it."),
      h("Step 3 — Use several parameters"),
      p("Separate parameters with commas. Each call must supply arguments in the same order. A function can mix types, such as a String name and an int health, as long as the declaration says what it expects."),
      gd(`func show_stats(player_name: String, health: int, score: int) -> void:
\tprint("%s — health %d, score %d" % [player_name, health, score])

func _ready() -> void:
\tshow_stats("Alex", 100, 0)
\tshow_stats("Sam", 60, 250)`, { title: "multi_parameters.gd", caption: "Two calls with three arguments each. Order matters: name, then health, then score." }),
      p("A parameter can have a starting value: `func heal(amount: int = 10)`. Calling `heal()` then uses 10, while `heal(25)` uses 25. Default values make optional arguments convenient, but keep them at the end of the parameter list."),
      gd(`func heal(amount: int = 10) -> void:
\tprint("Healing by ", amount)

func _ready() -> void:
\theal()
\theal(25)`, { title: "default_parameter.gd", caption: "The first call uses the default 10. The second call overrides it with 25." }),
      check("You call `show_stats(100, \"Alex\", 0)` when the declaration is `(player_name: String, health: int, score: int)`. What happens?", ["It works because values are sorted by type", "Godot reports a type error because the order is wrong", "It silently swaps the values"], 1, "Arguments are matched by position. Putting the int 100 where a String is expected is a type error."),
      h("Worked example: one function, four players"),
      gd(`extends Node

func _ready() -> void:
\tshow_player_health(100)
\tshow_player_health(75)
\tshow_player_health(30)

func show_player_health(health: int) -> void:
\tprint("Health: ", health)`, { title: "Worked example: pass a health value into a function", caption: "The parameter `health` holds each argument in turn. This is the practice script." }),
      table(["Line", "What happens"], [
        ["`show_player_health(100)`", "Passes 100 as the argument for this call."],
        ["`show_player_health(75)`", "Runs the same body again with health equal to 75."],
        ["`func show_player_health(health: int)`", "Declares one int parameter named health."],
        ["`print(\"Health: \", health)`", "Reads the parameter, so each call prints its own value."],
      ]),
      warn("A parameter only exists inside its function. Writing `print(health)` in `_ready()` after defining the function causes an error because `_ready` has no variable called health. Pass the value in as an argument instead.\n\nArguments are matched by position, not by name. If two parameters have the same type, swapping them gives no error and quietly wrong output."),
      h("What to remember"),
      ul(
        "A parameter is a named input in the function declaration.",
        "An argument is the actual value passed when the function is called.",
        "One function can be called many times with different arguments.",
        "Arguments match parameters by position and type; default values cover optional inputs.",
      ),
    ],
    practice: {
      title: "Show health for several players",
      brief: "Write one function with a health parameter and call it three times with different argument values.",
      steps: [
        "Create a script on a Node, save it as `player_health.gd` and paste the code below.",
        "Run with F6. The Output should show Health: 100, Health: 75 and Health: 30.",
        "Add a fourth call with the argument 1. Run again and check the new line.",
        "Then declare a second parameter `player_name: String` before health and update all calls to pass a name plus a health value.",
      ],
      fileName: "player_health.gd",
      code: `extends Node

func _ready() -> void:
\tshow_player_health(100)
\tshow_player_health(75)
\tshow_player_health(30)

func show_player_health(health: int) -> void:
\tprint("Health: ", health)`,
      outcome: "The Output shows three health lines: 100, 75 and 30, one for each argument supplied.",
      checks: [
        "I declared a function with a typed parameter.",
        "I called the function with three different arguments.",
        "I can point to the parameter in the declaration and the argument in a call.",
        "I added a second parameter and kept the arguments in the right order.",
      ],
      hints: [
        "If Godot says “Too few arguments”, a call is missing a value between the parentheses.",
        "With two parameters, every call needs both values in the declared order: `show_player_health(\"Alex\", 100)`.",
      ],
    },
    quiz: [
      { q: "In `func show_player_health(health: int)` and the call `show_player_health(100)`, which is the argument?", options: ["`health`", "`100`", "`int`"], answer: 1, why: "100 is the actual value passed at the call site. health is the parameter that receives it." },
      { q: "Why can you not read a parameter in `_ready()`?", options: ["Parameters only exist inside the function that declares them", "Parameters are always private to Godot", "You can, as long as the name is short"], answer: 0, why: "A parameter is a local variable for that function call. Other functions cannot see it unless a value is passed to them." },
    ],
    terms: glossary(
      ["parameter", "A named input declared in a function's parentheses, usable inside that function."],
      ["argument", "The actual value supplied between parentheses when a function is called."],
      ["default parameter value", "A starting value for a parameter, used when the call leaves that argument out."],
      ["positional matching", "Pairing arguments with parameters in the order they are written."],
    ),
    revisionObjectives: [
      "Tell the difference between a parameter and an argument.",
      "Write and call a function with one or more parameters correctly.",
    ],
    docs: [
      doc("GDScript basics — functions", "https://docs.godotengine.org/en/stable/tutorials/scripting/gdscript/gdscript_basics.html#functions", "Parameters, arguments and default values."),
    ],
    exercises: [
      exercise("predict", "What does this print?\n`func show(n: int): print(n * 2)`\n`show(4)`\n`show(7)`", ["8 then 14", "4 then 7", "8 only"], 0, "Each argument is doubled inside the function and printed: 4 → 8, 7 → 14."),
      exercise("identify", "In `func set_score(points: int)` called as `set_score(20)`, which is the parameter?", ["points", "20", "set_score"], 0, "The parameter is the name in the declaration: points."),
      exercise("complete", "Declare a function that takes a name and prints it: `func greet(_____: String) -> void:`", ["player_name", "String", "greet"], 0, "Any clear parameter name works; player_name matches the String type."),
      exercise("debug", "A learner declares `func hurt(damage: int)` and calls `hurt()` with empty parentheses. What error appears and how do they fix it?", "Godot reports too few arguments because the parameter has no default. Call `hurt(10)` with a value, or give the parameter a default like `damage: int = 10`.", 0, "A call must supply every required parameter."),
      exercise("modify", "Add a default value of 25 to `func heal(amount: int)` and show two calls: one with no argument and one with 50.", "Write `func heal(amount: int = 25) -> void:`, then call `heal()` and `heal(50)` from `_ready()`.", 0, "A default value is written after the parameter type with = and a value."),
      exercise("explain", "Explain the difference between a parameter and an argument in your own words.", "A parameter is the placeholder name declared inside the function to receive data. An argument is the real value passed in the call, such as 100 in show_health(100).", 0, "Declaration names the slot; the call supplies the value."),
    ],
  }),

  /* ------------------------------------------------------------------ G25 */
  godotLesson("G25", {
    title: "Return values",
    blurb: "Use return to send a result back from a function, store that result in a variable, and tell returning apart from printing.",
    minutes: 11,
    stage: 2,
    topic: "gdscript",
    prerequisites: ["G24"],
    outcome: "You can write a function that calculates and returns a value, use the returned value in another expression, and explain how `return` differs from `print()`.",
    objectives: [
      "Use `return` to send a value back from a function",
      "Declare the return type after `->` and store the result in a variable",
      "Explain the difference between showing a result and returning a result",
    ],
    keywords: ["return values", "return", "functions returning values", "calculate score", "typed return", "gdscript return"],
    body: [
      p("Some functions do an action, such as playing a sound. Other functions answer a question or calculate something: how much damage was dealt, where the player should move, is the game over? A **return value** is the answer a function sends back to the code that called it."),
      h("Step 1 — Send a value back with return"),
      p("Inside a function, the keyword `return` stops the function and hands the value after it back to the caller. The declaration shows the type being sent back: `-> int` means this function returns a whole number. Replace `void` with the type you return."),
      gd(`func double_score(points: int) -> int:
\treturn points * 2

func _ready() -> void:
\tvar doubled: int = double_score(10)
\tprint("Doubled: ", doubled)`, { title: "return_double.gd", caption: "double_score returns 20. The caller stores that 20 in the variable doubled." }),
      check("What does `return points * 2` do when points is 10?", ["Prints 20 and keeps going", "Sends 20 back to the caller and stops the function", "Changes points to 20"], 1, "return calculates the value, sends it to the call site and leaves the function immediately. Nothing after return runs."),
      p("Without `return`, a function declared `-> void` sends nothing back. If you declare `-> int` and forget the return, Godot reports an error: the function promised a value and did not produce one on every path."),
      gd(`func can_jump(is_on_floor: bool) -> bool:
\tif is_on_floor:
\t\treturn true
\treturn false`, { title: "can_jump.gd", caption: "Every path reaches a return. The boolean answer goes back to the caller." }),
      check("What return type belongs on a function that answers “is the player alive?”", ["void", "bool", "String"], 1, "The answer is yes or no, which is a bool. A String would only describe it as text."),
      h("Step 2 — Use the returned value in an expression"),
      p("A call to a value-returning function can be used anywhere a value of that type can go: in a variable, in a calculation, in a condition or as an argument to another function. The call is replaced by its returned value when the function finishes."),
      gd(`func calculate_score(coins: int) -> int:
\treturn coins * 10

func _ready() -> void:
\tvar total: int = calculate_score(3) + calculate_score(2)
\tprint("Total score: ", total)
\tif calculate_score(1) > 5:
\t\tprint("One coin is worth more than 5")`, { title: "use_return.gd", caption: "calculate_score(3) is replaced by 30 and calculate_score(2) by 20, so total is 50." }),
      p("A function can return a value early for a special case. In `clamp_health`, a negative value returns 0 straight away; the rest of the function is skipped."),
      gd(`func clamp_health(health: int) -> int:
\tif health < 0:
\t\treturn 0
\tif health > 100:
\t\treturn 100
\treturn health

func _ready() -> void:
\tprint(clamp_health(-10))
\tprint(clamp_health(150))
\tprint(clamp_health(60))`, { title: "clamp_health.gd", caption: "The early returns stop impossible values. The last return handles the normal case." }),
      check("What does `clamp_health(-10)` return?", ["-10", "0", "100"], 1, "The first if sees health below 0 and returns 0 immediately."),
      h("Step 3 — Printing versus returning"),
      p("Printing shows a value to the person watching the Output panel. Returning gives the value to the program so it can use it. A function that only prints cannot be used in a calculation, because it hands back nothing."),
      gd(`func print_double(n: int) -> void:
\tprint(n * 2)

func return_double(n: int) -> int:
\treturn n * 2

func _ready() -> void:
\tprint_double(5)
\tvar result: int = return_double(5)
\tprint("Stored: ", result)`, { title: "print_vs_return.gd", caption: "The printed 10 appears during print_double. The returned 10 is stored in result before it is printed." }),
      h("Worked example: calculate a game score"),
      gd(`extends Node

func calculate_score(coins: int, bonus: int = 0) -> int:
\treturn coins * 10 + bonus

func _ready() -> void:
\tvar score: int = calculate_score(4)
\tprint("Score: ", score)
\tprint("With bonus: ", calculate_score(4, 25))`, { title: "Worked example: return a score from coins", caption: "calculate_score returns an int. This is the practice script." }),
      table(["Line", "What happens"], [
        ["`func calculate_score(coins: int, bonus: int = 0) -> int:`", "Declares two parameters and promises to return an int."],
        ["`return coins * 10 + bonus`", "Calculates the score and sends it back to the call."],
        ["`var score: int = calculate_score(4)`", "Stores the returned 40 in score."],
        ["`print(\"Score: \", score)`", "Shows the stored result."],
        ["`calculate_score(4, 25)`", "Passes an explicit bonus argument, so the default 0 is replaced by 25 and 65 is returned."],
      ]),
      warn("Code after `return` inside the same branch never runs, and the script editor may mark it as unreachable. If a function should return a value on every path, end with a final `return` after any `if` blocks.\n\nDo not print inside a function and also expect its return value to contain that print. Printing and returning are separate actions."),
      h("What to remember"),
      ul(
        "`return value` sends a result back to the caller and ends the function.",
        "The arrow return type must match what the function returns; use `void` when nothing comes back.",
        "A returned value can be stored in a variable, used in maths or tested in a condition.",
        "Printing shows a value; returning hands it to the program.",
      ),
    ],
    practice: {
      title: "Calculate and return a score",
      brief: "Write a function that calculates a score from a number of coins, return the result, store it in a variable and print it.",
      steps: [
        "Create a script on a Node, save it as `score_return.gd` and paste the code below.",
        "Run with F6. The Output shows Score: 40 and With bonus: 65.",
        "Change the first call to `calculate_score(6)` and predict both output lines before running.",
        "Try deleting the `return` line. Read the parser error, then put the return back.",
      ],
      fileName: "score_return.gd",
      code: `extends Node

func calculate_score(coins: int, bonus: int = 0) -> int:
\treturn coins * 10 + bonus

func _ready() -> void:
\tvar score: int = calculate_score(4)
\tprint("Score: ", score)
\tprint("With bonus: ", calculate_score(4, 25))`,
      outcome: "The Output shows “Score: 40” and “With bonus: 65”. Removing the return produces an error because the function promises an int.",
      checks: [
        "I wrote a function with `-> int` and a `return` line.",
        "I stored the returned value in a variable and printed it.",
        "I used a returned value directly as an argument to print().",
        "I can explain the difference between printing a result and returning it.",
      ],
      hints: [
        "The `-> int` part is the promise about the return type. The `return` line must produce an int.",
        "If you see “Not all code paths return a value”, add a final return after any if blocks so every path gives an answer.",
      ],
    },
    quiz: [
      { q: "Which keyword sends a result back from a function?", options: ["`send`", "`return`", "`print`"], answer: 1, why: "return ends the function and hands the value to the call site. print only writes text to the Output panel." },
      { q: "What does `var total: int = double_score(7)` hold if `double_score` returns its argument multiplied by 2?", options: ["7", "14", "It holds nothing because the function returns void"], answer: 1, why: "The function returns 14, and the caller stores that returned value in total." },
    ],
    terms: glossary(
      ["return value", "The value a function sends back to the code that called it."],
      ["return type", "The type written after `->` that says what kind of value a function returns."],
      ["void", "The return type for a function that sends no value back."],
      ["early return", "A return statement that leaves a function before its last line, often for a special case."],
    ),
    revisionObjectives: [
      "Write a function that returns a value of the declared type and use it in a calculation.",
      "Explain the difference between printing and returning a value.",
    ],
    docs: [
      doc("GDScript basics — functions", "https://docs.godotengine.org/en/stable/tutorials/scripting/gdscript/gdscript_basics.html#functions", "Return types and return statements."),
    ],
    exercises: [
      exercise("predict", "What does `print(add(3, 4))` show if `func add(a: int, b: int) -> int: return a + b`?", ["34", "7", "Nothing"], 1, "add returns 7, and print shows the returned value."),
      exercise("identify", "What does `-> bool` say about a function?", ["It returns true or false", "It runs only once", "It prints a boolean"], 0, "The return type bool means the function sends back a true or false value."),
      exercise("complete", "Return the score from the function: `func score(coins: int) -> int:`\n`____ coins * 10`", ["return", "print", "give"], 0, "return sends the calculated value back to the caller."),
      exercise("debug", "A learner writes `func half(n: int) -> int:` with only `print(n / 2)` and gets a parser error. What is the fix?", "Add a return statement such as `return n / 2`. Printing shows the value but does not send an int back, so the promised return type is missing.", 0, "The function declared -> int must return an int on every path."),
      exercise("modify", "Write a function `is_game_over(health: int) -> bool` that returns true when health is 0 or less and false otherwise.", "`func is_game_over(health: int) -> bool:` with `return health <= 0`. The comparison itself produces a bool.", 0, "A comparison such as health <= 0 is already a boolean value."),
      exercise("explain", "Why can you write `var x = double_score(5) + 1` but not use a function that only prints in the same way?", "A function that returns a value is replaced by that value in the expression. A function that only prints returns nothing, so there is no value to add 1 to.", 0, "Returning produces a usable value; printing only displays text."),
    ],
  }),
];
