// New Godot 4.5 lessons G36-G45: sprites, camera, UI, health, collectibles,
// enemies, game over, transitions, resources and debugging.
import {
  godotLesson, gd, p, h, ul, steps, table, check, tip, warn, note,
  glossary, doc, exercise,
} from "./godot-lesson-kit.js";

const GD = "https://docs.godotengine.org/en/stable/";

export const GODOT_NEW_LESSONS = [
  godotLesson("G36", {
    title: "Sprite2D and textures",
    blurb: "Put real pictures on screen and learn what scale, flip, tint, region and z_index change.",
    minutes: 12,
    outcome: "You can add a texture to a Sprite2D and change its size, facing, colour and drawing order with code.",
    objectives: [
      "Add a texture to a Sprite2D and find it in the FileSystem",
      "Change flip_h, modulate and scale from a script",
      "Crop a sprite with region and control draw order with z_index",
    ],
    stage: 4,
    topic: "ui",
    keywords: ["Sprite2D", "texture", "sprite", "flip_h", "modulate", "z_index", "region", "2D art"],
    revisionObjectives: [
      "Explain what a texture is and how a Sprite2D uses it",
      "Flip and tint a sprite from GDScript",
      "Predict which sprite draws on top when z_index changes",
    ],
    body: [
      p("A **Sprite2D** draws a **texture** — an image file such as `.png` — at the node's position. The node handles where and how the picture appears; the texture holds the pixels."),
      h("Step 1 — Add a picture to a Sprite2D"),
      p("Copy a small PNG into your project folder. In Godot, open the FileSystem panel and drag the image onto the 2D viewport. Godot creates a Sprite2D and sets its **Texture** property. You can also add a Sprite2D yourself and drag the image into the Texture slot in the Inspector."),
      steps(
        "Put `player.png` inside a folder called `art` in your project folder.",
        "Drag `art/player.png` from FileSystem into the 2D viewport.",
        "Click the new Sprite2D and look at the Texture slot in the Inspector.",
        "Press F6 to run the scene. The picture appears at the node's position.",
      ),
      gd(`extends Sprite2D

func _ready() -> void:
\tprint("Texture size: ", texture.get_size())
\tprint("Centred: ", centered)`, { title: "sprite_info.gd", caption: "texture is a Texture2D object. get_size() returns its width and height in pixels." }),
      h("Step 2 — Flip and tint from code"),
      p("Three properties cover most sprite feedback. **flip_h** mirrors the picture left to right, **modulate** multiplies its colour, and **scale** changes its size. Changing them in code lets the game react to input or damage."),
      gd(`extends Sprite2D

func _ready() -> void:
\tflip_h = true
\tmodulate = Color(1.0, 0.7, 0.7, 1.0)

func _physics_process(_delta: float) -> void:
\tif Input.is_action_pressed("ui_left"):
\t\tflip_h = true
\telif Input.is_action_pressed("ui_right"):
\t\tflip_h = false`, { title: "Worked example: flip and tint a sprite", caption: "flip_h takes a bool. modulate takes a Color; alpha 1.0 keeps the sprite fully visible." }),
      table(["Property", "Type", "What it changes"], [
        ["`texture`", "Texture2D", "The image the node draws."],
        ["`flip_h` / `flip_v`", "bool", "Mirrors the image horizontally or vertically."],
        ["`modulate`", "Color", "Tints the image and its alpha (transparency)."],
        ["`scale`", "Vector2", "Stretches the drawn image; `Vector2(2, 2)` doubles it."],
        ["`z_index`", "int", "Draw order among siblings. Higher numbers draw on top."],
      ]),
      warn("A Sprite2D does not need a texture to run, so a node with an empty Texture slot shows nothing and gives no error. If your sprite is invisible, check the Texture slot first, then check that modulate alpha is not 0."),
      check("A sprite faces right but the player walks left. Which property fixes the picture without moving the node?", ["position.x", "flip_h", "z_index"], 1, "flip_h mirrors the image around the node's centre. position.x moves the node instead of turning the picture."),
      check("What does `modulate = Color(1, 1, 1, 0.5)` do?", ["Makes the sprite half transparent", "Makes the sprite twice as large", "Draws the sprite behind all nodes"], 0, "The fourth number is alpha. 0.5 means half transparent, while red, green and blue stay at full strength."),
      h("Step 3 — Crop with region and layer with z_index"),
      p("A sprite sheet packs many pictures into one image. Turn on **region_enabled** and set **region_rect** to show only one rectangle from the sheet. Use **z_index** when two sprites overlap and you need to choose which one is in front."),
      gd(`extends Sprite2D

func show_first_frame() -> void:
\tregion_enabled = true
\tregion_rect = Rect2(0, 0, 32, 32)
\tz_index = 2`, { title: "sheet_sprite.gd", caption: "Rect2(x, y, width, height) picks the rectangle inside the texture. z_index 2 draws it above nodes at the default 0." }),
      p("For characters that change frames while walking, use AnimatedSprite2D later in this stage. Sprite2D is best for one static picture or one fixed region."),
      check("Two sprites sit at the same position. Sprite A has z_index 0 and Sprite B has z_index 2. Which is visible on top?", ["Sprite A", "Sprite B", "They blend into one sprite"], 1, "A larger z_index draws above a smaller one, so Sprite B covers Sprite A where they overlap."),
      h("What to remember"),
      ul(
        "A Sprite2D draws a Texture2D. An empty Texture slot shows nothing, with no error.",
        "Use flip_h for facing, modulate for tint and alpha, and scale for size.",
        "region_enabled with region_rect crops a sprite sheet. z_index decides draw order.",
      ),
    ],
    practice: {
      title: "Build a sprite that turns and flashes",
      brief: "Create a Sprite2D with a real texture, make it face the arrow keys, and add a reusable flash function.",
      fileName: "player_sprite.gd",
      code: `extends Sprite2D

var base_color: Color = Color.WHITE

func _ready() -> void:
\tbase_color = modulate

func _physics_process(_delta: float) -> void:
\tif Input.is_action_pressed("ui_left"):
\t\tflip_h = true
\telif Input.is_action_pressed("ui_right"):
\t\tflip_h = false

func flash(color: Color = Color(1.0, 0.4, 0.4)) -> void:
\tmodulate = color
\tvar tween := create_tween()
\ttween.tween_property(self, "modulate", base_color, 0.2)`,
      steps: [
        "Create a new 2D scene. Drag a PNG from the FileSystem into the viewport so Godot makes a Sprite2D.",
        "Attach a new script to the Sprite2D, delete its default text, and paste the code above. Keep the tabs.",
        "Set the scene's main node name to PlayerSprite and save the scene as `player_sprite.tscn`. Press F6.",
        "Hold Left and Right. The picture should mirror. Then add a temporary line `flash()` inside `_ready()` and run again: the sprite should tint red and fade back to its normal colour.",
        "If nothing appears, check the Texture slot and confirm modulate alpha is 1.0. If the colour stays red, check that the tween finishes after 0.2 seconds.",
      ],
      outcome: "The sprite mirrors with the arrow keys and briefly flashes when flash() is called.",
      checks: [
        "The picture is visible and does not give an error.",
        "Holding Left sets flip_h to true and holding Right sets it to false.",
        "Calling flash() tints the sprite and returns it to its base colour.",
      ],
      hints: [
        "If the script will not attach, delete the default `extends` line before pasting, or make sure the node really is a Sprite2D.",
        "Color.WHITE is a built-in constant. Storing it at the start lets flash() restore the original tint.",
      ],
    },
    quiz: [
      {
        q: "Which property mirrors a Sprite2D left to right?",
        options: ["rotation", "flip_h", "scale.x", "modulate.a"],
        answer: 1,
        why: "flip_h mirrors the texture horizontally. Negative scale.x also flips it, but it also mirrors child nodes and collisions.",
      },
      {
        q: "A sprite sheet has 32 by 32 frames. Which pair shows only the first frame?",
        options: ["region_enabled = true and region_rect = Rect2(0, 0, 32, 32)", "scale = Vector2(32, 32)", "flip_h = true and flip_v = true", "z_index = 32"],
        answer: 0,
        why: "Region mode draws only the rectangle in region_rect. The other options resize, mirror or reorder the whole texture.",
      },
    ],
    terms: glossary(
      ["texture", "An image resource, usually imported from a PNG or similar file."],
      ["modulate", "A colour multiplier applied to a CanvasItem; its alpha channel controls transparency."],
      ["z_index", "A draw-order number for 2D nodes. Higher values draw above lower values."],
      ["sprite sheet", "One image file that contains several animation frames or pictures."],
    ),
    exercises: [
      exercise("predict", "What does this script print when the texture is 64 by 32 pixels and centered is true?", ["64, 32", "32, 16", "It prints an error"], 0, "texture.get_size() returns the texture's pixel size, 64 by 32. centred only changes where that texture is drawn around the node's origin."),
      exercise("debug", "A learner sets `modulate = Color(1, 1, 1, 0.0)` and says the sprite vanished. What is the cause?", ["Alpha is 0, so the sprite is fully transparent", "z_index is too low", "The texture is too small"], 0, "The fourth value of Color is alpha. Alpha 0 makes the sprite invisible while the node and its code still run."),
      exercise("complete", "Which line makes a Sprite2D draw in front of another sprite at z_index 0?", ["z_index = 1", "position.x += 1", "flip_h = true"], 0, "A higher z_index draws on top of a lower one. Moving the node does not change draw order when sprites overlap."),
      exercise("modify", "Change the worked example so the sprite flips only when moving up or down instead of left or right. Describe the change and why it works.", "Replace the two arrow checks with ui_up and ui_down, setting flip_v to true and false. flip_v mirrors the image vertically, so up and down are the matching axis for that action.", -1, "flip_v mirrors vertically. Keep one axis per direction pair so left and right do not fight up and down."),
      exercise("explain", "In your own words, explain the difference between changing a Sprite2D's texture and changing its scale.", "The texture is the image data that gets drawn. Scale is a transform applied when drawing that image, so it resizes the picture without changing the texture resource or its pixel size.", -1, "Texture is the picture; scale is how large that picture is drawn."),
    ],
    docs: [
      doc("Sprite2D", `${GD}classes/class_sprite2d.html`, "Every property, including region, flip and offset."),
      doc("2D — Canvas and sprites", `${GD}tutorials/2d/index.html`, "How 2D drawing and sprites fit together."),
    ],
    videoQuery: "Godot 4 Sprite2D texture tutorial",
  }),

  godotLesson("G37", {
    title: "Camera2D",
    blurb: "Move the view with the player and keep it inside the level using zoom, smoothing and limits.",
    minutes: 12,
    outcome: "You can set up a Camera2D that follows a player smoothly and stops at the edges of your level.",
    objectives: [
      "Add an active Camera2D and understand what it controls",
      "Set zoom, position smoothing and camera limits",
      "Make the camera follow a target node with a script",
    ],
    stage: 4,
    topic: "gameplay",
    keywords: ["Camera2D", "camera follow", "zoom", "position smoothing", "limits", "viewport"],
    revisionObjectives: [
      "Explain what Camera2D changes on screen",
      "Configure limits so the view does not show outside the level",
      "Write a camera follow script using global_position",
    ],
    body: [
      p("Without a camera, Godot shows the scene at the top-left of the world and everything else is off screen. A **Camera2D** moves the view. Only one camera is active at a time; the active camera decides which part of the world the window shows."),
      h("Step 1 — Make a camera active"),
      p("Add a Camera2D node to your scene. If it is the only Camera2D, Godot makes it current when the scene starts. Tick **Enabled** in the Inspector if you want to be certain. As a child of the Player, it follows the player automatically."),
      steps(
        "Open your player scene. Add a Camera2D as a child of the Player node.",
        "In the Inspector, check Enabled and set Zoom to (2, 2) to see the effect clearly.",
        "Press F6 and walk toward the edge of your level. The view should move with the player.",
        "Now set Zoom back to (1, 1), create a large ColorRect or floor to give the camera room to move, and run again.",
      ),
      gd(`extends Camera2D

func _ready() -> void:
\tzoom = Vector2(1.5, 1.5)
\tposition_smoothing_enabled = true
\tposition_smoothing_speed = 6.0`, { title: "camera_setup.gd", caption: "zoom above 1 zooms in. Smoothing makes the camera catch up over time instead of snapping." }),
      h("Step 2 — Set limits to the level"),
      p("Camera limits are numbers in world pixels. The camera stops moving once its view reaches a limit. For a level that spans from 0 to 1280 pixels across and 0 to 720 down, set the four limit values to those edges."),
      table(["Inspector property", "Meaning"], [
        ["`zoom`", "Vector2 scale. (2, 2) zooms in; (0.5, 0.5) zooms out."],
        ["`position_smoothing_enabled`", "Turns smooth catch-up on or off."],
        ["`position_smoothing_speed`", "Higher values catch up faster."],
        ["`limit_left` / `limit_top`", "The smallest world X and Y the view may show."],
        ["`limit_right` / `limit_bottom`", "The largest world X and Y the view may show."],
      ]),
      warn("Limits use whole world pixels, not tile numbers. If limit_left is greater than limit_right, the camera behaves oddly. Leave a small margin or include the level border in your numbers so the view never shows empty space outside the level."),
      check("Which camera is used when a scene has two Camera2D nodes and both have Enabled ticked?", ["Both are shown side by side", "The one that is current (last made current) is used", "The one with the larger zoom"], 1, "Godot renders one active camera view. Make the camera you want current with make_current() or just enable one."),
      check("A level runs from x = 0 to x = 1200. Which limit stops the camera showing empty space left of the level?", ["limit_left = 0", "limit_right = 0", "zoom.x = 0"], 0, "limit_left is the left edge of the visible world. Setting it to 0 stops the view at the start of the level."),
      h("Step 3 — Follow a target from a separate camera"),
      p("Sometimes the camera is not a child of the player. It might be a separate node in the level. Then move it toward the target's **global_position** in `_process`, because camera movement is visual and does not need physics timing."),
      gd(`extends Camera2D

@export var target: Node2D
@export var follow_speed: float = 5.0

func _process(delta: float) -> void:
\tif target == null:
\t\treturn
\tglobal_position = global_position.lerp(target.global_position, follow_speed * delta)`, { title: "Worked example: follow a target smoothly", caption: "lerp moves a fraction of the way toward the target each frame. Multiplying by delta keeps the speed steady." }),
      p("Drag the Player node into the Target slot in the Inspector. Because the camera uses global_position, it works even when the target is not a direct parent."),
      check("Why does the follow script use `target.global_position` instead of `target.position`?", ["global_position is the node's position in the whole world", "position is always zero in Godot 4", "global_position ignores the camera"], 0, "position is relative to the parent. global_position gives the world position, so the camera lands in the right place."),
      gd(`func _ready() -> void:
	make_current()
	limit_left = 0
	limit_top = 0
	limit_right = 1280
	limit_bottom = 720`, { title: "camera_bounds.gd", caption: "Setting limits in _ready() keeps the camera inside the room without hand-editing the Inspector." }),
      h("What to remember"),
      ul(
        "Camera2D controls which part of the world the window shows. Only one camera is active.",
        "Zoom scales the view. Smoothing makes a camera catch up over time.",
        "Set all four limits in world pixels, and follow targets with global_position.",
      ),
    ],
    practice: {
      title: "A camera that follows and stays in bounds",
      brief: "Add a Camera2D to your player scene, set bounds for a 1280 by 720 room, and test the edges.",
      fileName: "camera.gd",
      code: `extends Camera2D

func _ready() -> void:
\tposition_smoothing_enabled = true
\tposition_smoothing_speed = 5.0
\tlimit_left = 0
\tlimit_top = 0
\tlimit_right = 1280
\tlimit_bottom = 720`,
      steps: [
        "Create a Player scene with a Sprite2D and a CharacterBody2D script you already made, or open your project from G05.",
        "Add a Camera2D as a child of Player. Attach the script above to the Camera2D.",
        "Add a big ColorRect or a few sprites spread across the room so you can see movement. Enlarge the window if you want.",
        "Press F6 and move the player to each corner. The camera should follow smoothly and stop when the view reaches each limit.",
        "If the view snaps instead of gliding, check position_smoothing_enabled. If it never stops, check that your room is at least 1280 by 720 and that limits match the room.",
      ],
      outcome: "The camera follows the player smoothly and stops at the four edges of the room.",
      checks: [
        "The camera is a child of Player or follows it with a script.",
        "Moving the player moves the view smoothly.",
        "The view stops at x = 0, y = 0, x = 1280 and y = 720.",
      ],
      hints: [
        "Camera2D limits only matter when the camera tries to go past them. Make the room larger than the window so you can see the stop.",
        "A ColorRect at world position (0, 0) with size (1280, 720) is an easy way to see the room edges.",
      ],
    },
    quiz: [
      {
        q: "What does setting a Camera2D's zoom to (2, 2) do?",
        options: ["Makes objects move twice as fast", "Zooms the view in, showing less of the world", "Moves the camera 2 pixels right"], 
        answer: 1,
        why: "Zoom scales what the camera shows. A value above 1 magnifies the scene, so the window shows a smaller area of the world.",
      },
      {
        q: "A camera stops following when the player reaches the right side of the room. Which setting should you check?",
        options: ["limit_right", "position_smoothing_speed", "flip_h"],
        answer: 0,
        why: "limit_right is the right edge the view may reach. Once the camera reaches it, the view stops while the player can keep walking.",
      },
    ],
    terms: glossary(
      ["Camera2D", "A 2D node that sets which part of the world the window shows."],
      ["zoom", "A Vector2 that magnifies or shrinks the camera view."],
      ["position smoothing", "A camera setting that makes the view catch up to its target over time."],
      ["limit", "A world-pixel boundary that stops the camera view from moving further."],
    ),
    exercises: [
      exercise("predict", "A Camera2D has limit_left = 0 and zoom = (2, 2) in a 1280-wide window. What happens when the player walks left past x = 0?", ["The view keeps moving left forever", "The view stops with its left edge at x = 0", "The player is deleted"], 1, "The limit stops the left edge of the view at world x = 0. The player can walk off screen, but the camera does not follow further."),
      exercise("debug", "A learner's camera follows the player but always sits far below them. Their script uses `target.position` while the target is a child of a Level node at (0, 200). What is the likely cause?", ["position is local to the parent, so it misses the parent's offset", "Camera2D cannot follow nodes", "zoom must be 0"], 0, "position is local. Using target.global_position includes the parent offset and puts the camera at the right world spot."),
      exercise("complete", "Which line makes a Camera2D the active camera from a script?", ["make_current()", "queue_free()", "open_camera()"], 0, "make_current() makes that Camera2D the active view. Only the current camera controls what the window shows."),
      exercise("modify", "Change the follow example so the camera catches up twice as quickly. Say what you changed.", "Set follow_speed to 10.0 instead of 5.0, or multiply the lerp weight by 2. A larger weight moves a bigger fraction toward the target each frame.", -1, "follow_speed controls the lerp weight per second. A higher value catches up faster."),
      exercise("explain", "Why is position smoothing useful in a game camera? Explain what the player sees without it.", "Without smoothing the camera is locked to the player and moves instantly with every tiny movement. Smoothing makes the view glide and catch up, which feels calmer and shows motion clearly.", -1, "Smoothing separates the player's instant movement from the camera's slower catch-up."),
    ],
    docs: [
      doc("Camera2D", `${GD}classes/class_camera2d.html`, "Zoom, smoothing, limits and current camera rules."),
      doc("2D — Canvas and sprites", `${GD}tutorials/2d/index.html`, "How the 2D canvas and view work."),
    ],
    videoQuery: "Godot 4 Camera2D follow player limits smoothing tutorial",
  }),

  godotLesson("G38", {
    title: "Buttons, labels and UI",
    blurb: "Build a screen UI with Control nodes, containers, labels and a button that runs code when clicked.",
    minutes: 14,
    outcome: "You can lay out a small UI with containers and connect a Button's pressed signal to update a Label.",
    objectives: [
      "Explain how Control nodes differ from Node2D",
      "Lay out a Label and Button inside containers",
      "Connect a Button's pressed signal to a function and update a Label",
    ],
    stage: 4,
    topic: "ui",
    keywords: ["UI", "Control", "Button", "Label", "VBoxContainer", "anchors", "pressed signal", "HUD"],
    revisionObjectives: [
      "Place UI nodes inside containers instead of setting positions by hand",
      "Connect Button.pressed in code",
      "Update a Label's text from a script",
    ],
    body: [
      p("**Control** nodes draw the user interface: labels, buttons, panels and bars. Unlike Node2D, they use **anchors** and **containers** to decide their size and position. A UI that uses containers still fits when the window changes size."),
      h("Step 1 — Build a layout with containers"),
      p("Click the plus in the Scene panel, search for `Control`, and add a Control node as the UI root. Call it `UI`. Set its anchors preset to **Full Rect** so it fills the window. Add a `VBoxContainer` as a child, then a Label and a Button inside the container. The container stacks them vertically."),
      steps(
        "Add a CanvasLayer node, then add a Control node named UI under it. A CanvasLayer keeps UI separate from the moving world.",
        "Select UI and choose Layout > Anchors Preset > Full Rect in the toolbar or Inspector.",
        "Add a VBoxContainer under UI. Add a Label named ScoreLabel and a Button named ClickButton inside the container.",
        "Change the Label text to `Clicks: 0` and the Button text to `Click me`. Run the scene and press the button: nothing happens yet, because no code is connected.",
      ),
      gd(`extends Control

@onready var score_label: Label = %ScoreLabel
@onready var click_button: Button = %ClickButton

var clicks: int = 0

func _ready() -> void:
\tclick_button.pressed.connect(_on_click_pressed)

func _on_click_pressed() -> void:
\tclicks += 1
\tscore_label.text = "Clicks: %d" % clicks`, { title: "click_counter.gd", caption: "The % name finds a node marked as Unique Name, so changing the tree layout does not break the path." }),
      h("Step 2 — Understand the Control node properties"),
      p("A Control has an anchor (where it attaches inside its parent), offsets (its distance from those anchors) and minimum size. Containers read each child's minimum size and arrange the children for you, so you rarely set position by hand."),
      table(["Node or property", "Job"], [
        ["`CanvasLayer`", "Draws UI on top of the game, unaffected by the camera."],
        ["`VBoxContainer` / `HBoxContainer`", "Stacks children vertically or horizontally."],
        ["`Label`", "Shows read-only text; change `text` from code."],
        ["`Button`", "A clickable Control. Its `pressed` signal fires on click."],
        ["`mouse_filter`", "Controls whether a Control blocks clicks. Use Ignore on decorative panels."],
      ]),
      warn("If a Button does not react to clicks, another Control may be sitting on top of it with its mouse filter set to Stop. Check the drawing order and set decorative panels to Ignore. Also check that the button's Disabled property is off."),
      check("Why should you put a Label and a Button inside a VBoxContainer instead of dragging them to fixed positions?", ["The container keeps them aligned when text or window size changes", "Containers make buttons run faster", "Labels cannot be children of Control nodes"], 0, "Containers read each child's minimum size and place the children again, so layout adapts to different window sizes and text lengths."),
      check("Which signal fires when a player clicks or presses a Button?", ["pressed", "body_entered", "timeout"], 0, "Button emits pressed when it is activated. body_entered belongs to physics areas and timeout belongs to timers."),
      h("Step 3 — Connect from code and update the Label"),
      p("There are two ways to connect a button: the **Node** tab in the editor or `connect()` in code. Connecting in code keeps the connection visible beside the handler. Mark the nodes as **Unique Name** with the `%` button in the Scene panel so `%ScoreLabel` works."),
      gd(`extends Control

@onready var panel: Panel = %Panel
@onready var label: Label = %Message

func _ready() -> void:
\tpanel.modulate.a = 0.0
\tvar button: Button = %ShowButton
\tbutton.pressed.connect(_on_show_pressed)

func _on_show_pressed() -> void:
\tvar tween := create_tween()
\ttween.tween_property(panel, "modulate:a", 1.0, 0.25)
\tlabel.text = "Ready!"`, { title: "Worked example: a button fades a panel in", caption: "tween_property animates modulate:a from 0 to 1, then the label text changes." }),
      p("Run the scene and click the button. The panel fades in and the label changes. The label is the view; the `clicks` number is the data. Keep real values in variables and use labels only to show them."),
      check("What does `score_label.text = \"Clicks: %d\" % clicks` do when clicks is 3?", ["Sets the label text to Clicks: 3", "Creates a new Label node", "Adds 3 to the variable clicks"], 0, "The %d placeholder is replaced by the value of clicks, producing the string Clicks: 3."),
      gd(`func prepare_overlay(panel: Panel) -> void:
	panel.set_anchors_preset(Control.PRESET_FULL_RECT)
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE`, { title: "ui_overlay.gd", caption: "Full Rect makes the panel fill its parent. Ignore lets clicks pass through decoration to the controls below." }),
      h("What to remember"),
      ul(
        "Control nodes make UI. Use containers and anchors so the layout adapts to the window.",
        "A CanvasLayer keeps UI on screen while the game world moves under a camera.",
        "Connect Button.pressed to a function, keep data in variables, and write it to a Label.",
      ),
    ],
    practice: {
      title: "A click counter UI that fits",
      brief: "Build a click counter with a VBoxContainer, a Label and a Button, connect pressed in code, and test a resized window.",
      fileName: "click_counter.gd",
      code: `extends Control

@onready var count_label: Label = %CountLabel
@onready var add_button: Button = %AddButton
@onready var reset_button: Button = %ResetButton

var count: int = 0

func _ready() -> void:
\tadd_button.pressed.connect(_on_add_pressed)
\treset_button.pressed.connect(_on_reset_pressed)
\tupdate_label()

func _on_add_pressed() -> void:
\tcount += 1
\tupdate_label()

func _on_reset_pressed() -> void:
\tcount = 0
\tupdate_label()

func update_label() -> void:
\tcount_label.text = "Count: %d" % count`,
      steps: [
        "Create a new UI scene: CanvasLayer > Control (Full Rect) > VBoxContainer with three children: Label %CountLabel, Button %AddButton and Button %ResetButton.",
        "Set the button texts to `Add one` and `Reset`. Attach the script above to the Control node (the root of the UI).",
        "Mark the three nodes as Unique Name (right-click > Access as Unique Name) so %CountLabel, %AddButton and %ResetButton resolve.",
        "Run with F6, click Add one three times, then Reset. The label should show 0, 1, 2, 3, then 0.",
        "Resize the window or change the Stretch settings in Project Settings > Display > Window. The container should keep the controls usable. If a button does nothing, check its node name and that the button is not covered by another Control.",
      ],
      outcome: "The Label shows the click count, both buttons work, and the layout stays aligned when the window is resized.",
      checks: [
        "The UI is inside a CanvasLayer so it stays on screen.",
        "The Add one button adds 1 and updates the Label.",
        "The Reset button returns the count to 0, and the controls stay inside the window when it is resized.",
      ],
      hints: [
        "A Unique Name appears with a % sign in front of it in the Scene panel. If you see an error about a null node, the name is probably not unique or is spelled differently.",
        "If the buttons sit in the top-left corner and look tiny, add a MarginContainer around the VBoxContainer or set custom minimum size on the buttons.",
      ],
    },
    quiz: [
      {
        q: "Why does a Button inside a VBoxContainer move down when you add another Label above it?",
        options: ["The container lays children out again in order", "Labels push nodes with physics", "The Button has a script that moves it"], 
        answer: 0,
        why: "Containers sort and position their children according to their minimum sizes, so adding a child shifts the others automatically.",
      },
      {
        q: "What is the job of a CanvasLayer for UI?",
        options: ["It keeps UI fixed on screen separate from the moving game world", "It stores the score for the game", "It draws sprites behind the player"], 
        answer: 0,
        why: "A CanvasLayer draws its children in a separate layer that is not moved by Camera2D, so HUD elements stay in the same screen spot.",
      },
    ],
    terms: glossary(
      ["Control node", "The base node for UI items. It uses anchors and containers for layout."],
      ["container", "A Control that sizes and positions its children automatically, such as VBoxContainer."],
      ["Unique Name", "A scene-level name that lets a script find a node with %Name even after the tree changes."],
      ["CanvasLayer", "A layer that draws UI or overlays on screen independently of the 2D camera."],
    ),
    exercises: [
      exercise("predict", "A label starts with text `Count: 0`. The handler runs twice with `count += 1` and updates the label each time. What text shows?", ["Count: 1", "Count: 2", "Count: 0"], 1, "Each click adds 1 to the stored count and writes the new value to the label. After two clicks it reads Count: 2."),
      exercise("debug", "A learner clicks a Button but nothing happens. They connected `pressed` in code, yet the script reports `%AddButton` is null. What should they check first?", ["That AddButton is marked as a Unique Name with that exact spelling", "That the button is red", "That the Label has a font"], 0, "The % lookup only finds nodes marked as Unique Name in the same scene. A spelling mismatch or missing mark gives null."),
      exercise("complete", "Which line connects the button's pressed signal to the handler `_on_start_pressed`?", ["start_button.pressed.connect(_on_start_pressed)", "start_button.press(_on_start_pressed)", "onready start_button = _on_start_pressed"], 0, "Signals are connected with signal_name.connect(callable). pressed is the Button's click signal."),
      exercise("modify", "Change the click counter so each click adds 5 instead of 1. Say what you would change and test.", "Change count += 1 to count += 5. Run the scene and click twice: the label should read Count: 10.", -1, "The label reflects the count variable, so changing the increment changes every future click."),
      exercise("explain", "Why is it better to keep the click count in a variable instead of reading the number back from the Label text?", "The Label is only a display. Keeping the number in a variable lets code add, compare and save it without parsing text. The Label is updated from the variable, not the other way round.", -1, "Variables hold data; labels only show it."),
    ],
    docs: [
      doc("User interface (UI)", `${GD}tutorials/ui/index.html`, "Control nodes, anchors and the UI workflow."),
      doc("GUI containers", `${GD}tutorials/ui/gui_containers.html`, "How VBoxContainer, HBoxContainer and margins lay out children."),
      doc("Button", `${GD}classes/class_button.html`, "Properties and signals such as pressed."),
    ],
    videoQuery: "Godot 4 UI button label container tutorial",
  }),

  godotLesson("G39", {
    title: "Health and score systems",
    blurb: "Keep health and score in one place, protect the values with clear rules, and tell the UI when they change.",
    minutes: 14,
    outcome: "You can write a health and score system that clamps values, emits signals and updates the UI without tight coupling.",
    objectives: [
      "Store health and score in variables with clear rules",
      "Use clamp and guard checks so values stay in range",
      "Emit signals when values change and update the UI from them",
    ],
    stage: 4,
    topic: "systems",
    keywords: ["health", "score", "signal", "clamp", "HUD", "game state", "health_changed"],
    revisionObjectives: [
      "Explain why health is clamped between 0 and max",
      "Write damage and heal functions that emit a signal",
      "Connect a health_changed signal to a Label",
    ],
    body: [
      p("Health and score are game data. If every scene changes a Label directly, the rules spread everywhere and break. A better design keeps the numbers in one script, changes them only through functions, and sends a **signal** so the UI can update itself."),
      h("Step 1 — Keep the data in a script"),
      p("Add a Node named Health to your player scene with a script. It owns `max_health` and `health`. The UI does not change these numbers; it only listens for changes."),
      gd(`extends Node
class_name Health

signal health_changed(current: int, maximum: int)
signal died

@export var max_health: int = 3

var health: int = 0

func _ready() -> void:
\thealth = max_health
\thealth_changed.emit(health, max_health)`, { title: "health.gd", caption: "The signal carries both numbers so any listener can draw a bar or write 2/3 without asking for the max." }),
      h("Step 2 — Change values through guarded functions"),
      p("A caller should not write `health -= 1` from outside. Give the system functions such as `damage()` and `heal()`. Each function checks the current state, clamps the result and emits the signal once."),
      gd(`func damage(amount: int) -> void:
\tif amount <= 0 or health <= 0:
\t\treturn
\thealth = clampi(health - amount, 0, max_health)
\thealth_changed.emit(health, max_health)
\tif health == 0:
\t\tdied.emit()

func heal(amount: int) -> void:
\tif amount <= 0 or health <= 0:
\t\treturn
\thealth = clampi(health + amount, 0, max_health)
\thealth_changed.emit(health, max_health)`, { title: "Worked example: damage and heal", caption: "clampi keeps whole numbers inside the range. Emitting only when a value really changes avoids wasted UI updates." }),
      table(["Rule", "Why it matters"], [
        ["`health` starts equal to `max_health`", "The game starts in a valid state."],
        ["`damage()` ignores values below 1", "A zero or negative hit cannot heal the player by mistake."],
        ["`clampi(..., 0, max_health)`", "Health never goes negative or above the maximum."],
        ["`died` fires once at zero", "Game-over logic runs one time, not on every hit."],
        ["`health_changed` carries both values", "The UI can show current and maximum together."],
      ]),
      warn("If a listener both changes health AND listens to health_changed, a single hit can loop or count twice. Keep the rule simple: only the Health script writes health. Everyone else reads or listens."),
      check("What does clampi(7, 0, 5) return?", ["7", "5", "0"], 1, "clampi keeps the value between the minimum 0 and the maximum 5. Seven is above the range, so the result is 5."),
      check("Why should damage(0) do nothing?", ["So a zero hit cannot emit a change event or trigger death logic", "Because GDScript cannot subtract zero", "So the UI can ignore the player"], 0, "A zero hit is not a hit. Returning early avoids false signals and keeps the rules in one place."),
      h("Step 3 — Update the UI from signals"),
      p("The HUD connects to `health_changed` and changes a Label or TextureProgressBar. The HUD never needs the Health node directly — it only needs the signal. For a score, a small `add_score(points)` function does the same job and emits `score_changed(total)`."),
      gd(`extends Control

@onready var health_label: Label = %HealthLabel
@export var health_node: Health

func _ready() -> void:
\thealth_node.health_changed.connect(_on_health_changed)
\t_on_health_changed(health_node.health, health_node.max_health)

func _on_health_changed(current: int, maximum: int) -> void:
\thealth_label.text = "Health: %d / %d" % [current, maximum]`, { title: "hud.gd", caption: "The HUD reads once at start, then updates only when the signal fires." }),
      p("For score, add `var score: int = 0` and a signal `score_changed(total: int)`. In `add_score(points)` do `score = maxi(score + points, 0)` and emit. This lets a penalty subtract points while never letting the score drop below zero."),
      check("The HUD connects to `health_changed` but never calls `damage()`. Who should call `damage()`?", ["The game code that knows a hit happened, such as the player or an enemy", "The Label", "No one, health changes by itself"], 0, "Health changes when gameplay says so. The HUD only displays the result, which keeps the UI and rules separate."),
      h("What to remember"),
      ul(
        "Keep health and score in one script, changed only through functions.",
        "Guard inputs and clamp values so they never leave the valid range.",
        "Emit signals with the new values. The UI listens; it does not own the data.",
      ),
    ],
    practice: {
      title: "A Health node with damage, heal and a HUD",
      brief: "Build the Health node, add a small test harness that prints every signal, then connect a Label.",
      fileName: "health.gd",
      code: `extends Node
class_name Health

signal health_changed(current: int, maximum: int)
signal died

@export var max_health: int = 3

var health: int = 0

func _ready() -> void:
\thealth = max_health
\thealth_changed.emit(health, max_health)

func damage(amount: int) -> void:
\tif amount <= 0 or health <= 0:
\t\treturn
\thealth = clampi(health - amount, 0, max_health)
\thealth_changed.emit(health, max_health)
\tif health == 0:
\t\tdied.emit()

func heal(amount: int) -> void:
\tif amount <= 0 or health <= 0:
\t\treturn
\thealth = clampi(health + amount, 0, max_health)
\thealth_changed.emit(health, max_health)

func reset() -> void:
\thealth = max_health
\thealth_changed.emit(health, max_health)`,
      steps: [
        "Create a scene with a Node named Health. Attach the script and save it as `health.gd`.",
        "Add a Label named HealthLabel to a CanvasLayer UI. Attach a short HUD script to the Control root that connects to health_node.health_changed and sets the label text.",
        "Drag the Health node into the HUD's exported Health Node slot. Run with F6: the label should start at 3 / 3.",
        "Open the Health node script and press the pause button, or add temporary calls in `_ready()` after the connection: `damage(2)`, `heal(5)`, `damage(1)`, `damage(1)`. The label should show 3/3, then 1/3, then 3/3, then 2/3, then 0/3.",
        "If the label does not change, check that the HUD connected in `_ready()` and that Health is assigned in the Inspector. If health goes above max, check that every change uses clampi.",
      ],
      outcome: "The HUD shows health out of max, damage and heal stay in range, and health stops at 0.",
      checks: [
        "The label starts at the full health value.",
        "damage(2) lowers health and updates the label once.",
        "heal(99) stops at max_health, and health never goes below 0.",
      ],
      hints: [
        "The Health node is not a UI node. Keep it on the player or game root, and export a reference to it in the HUD.",
        "If you connect the signal after calling damage in _ready(), the first change is missed. Connect first, or call the update once by hand as shown.",
      ],
    },
    quiz: [
      {
        q: "Why should the HUD listen to health_changed instead of reading health every frame?",
        options: ["The UI stays in sync without polling and without owning the data", "Reading a variable costs money", "Signals make health go up"], 
        answer: 0,
        why: "A signal runs the update exactly when a value changes. The HUD stays separate, and there is no every-frame work or shared ownership.",
      },
      {
        q: "A player with 2 health takes a hit of 5. What does damage(5) set health to with clampi?",
        options: ["-3", "0", "2"],
        answer: 1,
        why: "clampi(2 - 5, 0, max_health) keeps the result inside the range, so health becomes 0 rather than a negative value.",
      },
    ],
    terms: glossary(
      ["clamp", "Keeping a value inside a minimum and maximum range, using clampi for ints or clampf for floats."],
      ["signal", "A message one object sends so other objects can react without being called directly."],
      ["decoupling", "Keeping parts of a game independent, so the UI does not need to know how health is stored."],
      ["score", "A running number that rewards the player, changed through guarded functions."],
    ),
    exercises: [
      exercise("predict", "With max_health 3 and health 3, what does `damage(2); heal(5); damage(1)` leave as health?", ["2", "3", "1"], 0, "3 - 2 = 1, heal(5) clamps to 3, then 3 - 1 = 2. Clamping keeps every value between 0 and 3."),
      exercise("debug", "After one hit, the HUD label shows 2 / 3 twice and then the player dies. What design bug is most likely?", ["Both the HUD and the Health script apply damage, or damage is connected twice", "clampi adds numbers twice", "Signals always fire twice"], 0, "Only the Health script should change health. Connecting a hit signal twice or letting the UI call damage causes duplicate changes."),
      exercise("complete", "What should damage(amount) check first before subtracting?", ["if amount <= 0 or health <= 0: return", "if amount > 100: score += 1", "health = amount"], 0, "The guard stops zero or negative hits and stops damage after death. Then the function can safely subtract and clamp."),
      exercise("modify", "Add a score system that starts at 0, adds points, and never goes below 0. Write the function and explain your checks.", "Use var score: int = 0, signal score_changed(total: int), and func add_score(points: int): score = maxi(score + points, 0); score_changed.emit(score). maxi keeps the value at 0 or above while still allowing negative penalties.", -1, "maxi(score + points, 0) lets penalties subtract points but stops the score ever dropping below zero."),
      exercise("explain", "Explain why the Health script emits health_changed rather than changing the Label itself.", "A Health script should work for a player, an enemy or a boss without knowing which Label shows it. Emitting a signal lets any UI listen, and lets tests or other systems react without coupling health to one screen.", -1, "One data script, many possible listeners. The UI is just one listener."),
    ],
    docs: [
      doc("Using signals", `${GD}getting_started/step_by_step/signals.html`, "How to connect and emit signals in Godot 4."),
      doc("GDScript basics", `${GD}tutorials/scripting/gdscript/gdscript_basics.html`, "Functions, typed variables and signals in one reference."),
    ],
    videoQuery: "Godot 4 health system signal UI GDScript tutorial",
  }),

  godotLesson("G40", {
    title: "Collectibles",
    blurb: "Make a coin that detects the player, sends a collected signal with points, and removes itself cleanly.",
    minutes: 13,
    outcome: "You can build a collectible Area2D coin that detects the player, emits points and frees itself.",
    objectives: [
      "Build a coin scene with Area2D and a collision shape",
      "Detect the player with body_entered and check its group",
      "Emit a collected signal, add points and call queue_free",
    ],
    stage: 4,
    topic: "gameplay",
    keywords: ["collectible", "coin", "Area2D", "body_entered", "queue_free", "groups", "score", "pickup"],
    revisionObjectives: [
      "Explain why a collectible uses Area2D rather than StaticBody2D",
      "Write a coin script that emits points and frees itself",
      "Describe what collision layers and masks must match for body_entered",
    ],
    body: [
      p("A **collectible** is something the player touches to get a reward: a coin, a heart or a key. It should not block movement like a wall. It only needs to notice when the player enters its space, so the right node is **Area2D**."),
      h("Step 1 — Build a coin scene"),
      p("Create a new scene with an Area2D root named Coin. Add a Sprite2D with a coin image, and a CollisionShape2D with a CircleShape2D. Save it as `coin.tscn`. Then attach a script to the root."),
      steps(
        "Create a new scene: Area2D root named Coin, with Sprite2D and CollisionShape2D children.",
        "In the CollisionShape2D Inspector, create a new CircleShape2D and set its radius to about 12 pixels.",
        "Select Coin, open the Node panel, and add it to a new group called `coins`.",
        "In the script's Inspector, add a signal or define it in the script. Save as `coin.tscn`. The coin is now ready to place in a level.",
      ),
      gd(`extends Area2D

signal collected(points: int)

@export var points: int = 1

func _ready() -> void:
\tbody_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
\tif not body.is_in_group("player"):
\t\treturn
\tcollected.emit(points)
\tqueue_free()`, { title: "coin.gd", caption: "The signal reports points to whoever owns the score. The coin itself does not need to know where the score lives." }),
      h("Step 2 — Understand what triggers body_entered"),
      p("`body_entered` fires when a physics body such as a CharacterBody2D enters the Area2D's shape. Two things must be true: the body needs a CollisionShape2D, and the Area2D's **mask** must include the layer that the body is on. The player must also be in the `player` group."),
      table(["Part", "What it does"], [
        ["`Area2D`", "Detects overlaps. It does not stop bodies from moving."],
        ["`CollisionShape2D`", "Gives the area its shape. Without it, nothing overlaps."],
        ["`monitoring`", "Must be true to detect bodies. It is true by default."],
        ["`collision_mask`", "Which layers this area looks for. The player's layer must be included."],
        ["`groups`", "Labels a node. `is_in_group(\"player\")` tells the coin who entered."],
      ]),
      warn("If the coin never disappears, the usual cause is a missing CollisionShape2D, a collision mask that does not include the player, or a player node that is not in the `player` group. Check all three before changing the code."),
      check("Why should a coin use Area2D instead of StaticBody2D?", ["Area2D detects overlaps without blocking the player", "StaticBody2D cannot use scripts", "Area2D makes the coin move faster"], 0, "StaticBody2D is solid like a wall. Area2D only reports overlaps, so the player walks through while collecting."),
      check("Which line checks that the body that entered is the player?", ["body.is_in_group(\"player\")", "body.queue_free()", "body.position == 0"], 0, "Groups label nodes. The player script adds the player to the player group, and the coin checks that label."),
      h("Step 3 — Connect the coin to a score"),
      p("Place a few coins in the level, then add a small level script that owns the score. When a coin is spawned or ready, connect its `collected` signal to the level's handler. The handler adds the points and updates a Label."),
      gd(`extends Node2D

@onready var score_label: Label = %ScoreLabel

var score: int = 0

func _ready() -> void:
\tfor coin in get_tree().get_nodes_in_group("coins"):
\t\tcoin.collected.connect(_on_coin_collected)

func _on_coin_collected(points: int) -> void:
\tscore += points
\tscore_label.text = "Score: %d" % score`, { title: "Worked example: the level adds up collected coins", caption: "Every coin in the group is connected once. The coin frees itself after emitting the signal." }),
      p("Calling `queue_free()` inside the handler is safe: it removes the node at the end of the current frame, after the signal has finished. Do not call `free()` directly during a signal handler."),
      check("What does `queue_free()` do inside `_on_body_entered`?", ["Deletes the coin safely at the end of the frame", "Hides the coin until the scene restarts", "Resets the player's score"], 0, "queue_free schedules deletion at a safe point. Calling free() directly during a signal can crash or error."),
      gd(`func spawn_coin(coin_scene: PackedScene, at: Vector2) -> void:
	var coin := coin_scene.instantiate()
	coin.position = at
	coin.collected.connect(_on_coin_collected)
	add_child(coin)`, { title: "coin_spawner.gd", caption: "Connect collected before add_child() so a coin spawned on top of the player cannot be missed." }),
      h("What to remember"),
      ul(
        "Collectibles use Area2D with a CollisionShape2D, not a solid body.",
        "Add the player to a `player` group and check it in body_entered.",
        "Emit collected(points), then queue_free(). Let the owner of the score connect and add points.",
      ),
    ],
    practice: {
      title: "Build a working coin pickup",
      brief: "Create a coin scene, add it to a level with a player in the `player` group, and make the score go up.",
      fileName: "coin.gd",
      code: `extends Area2D

signal collected(points: int)

@export var points: int = 1

func _ready() -> void:
\tbody_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
\tif not body.is_in_group("player"):
\t\treturn
\tcollected.emit(points)
\tqueue_free()`,
      steps: [
        "Create `coin.tscn` as Area2D > Sprite2D + CollisionShape2D (CircleShape2D radius 12). Add the Coin to a group called `coins` and paste the script.",
        "In your player scene, add the Player root to a group called `player`. On both Player and Coin, leave collision layer 1 and mask 1, which overlap by default.",
        "Create a level scene with a Player, two or three instances of `coin.tscn`, and a Label %ScoreLabel on a CanvasLayer. Add the level script from the worked example.",
        "Run with F6 and walk into a coin. It should vanish and the score should increase by its points value.",
        "If the coin stays, select it and check the collision shape exists and the player is in the `player` group. If the score stays at 0, confirm the coin is in the `coins` group before the level's _ready() runs.",
      ],
      outcome: "Each coin disappears when the player touches it and adds its points to the score label once.",
      checks: [
        "The coin has an Area2D root with a CollisionShape2D and is in the coins group.",
        "The player is in the player group and touches the coin: the score increases.",
        "The coin is removed and touching it again is impossible.",
      ],
      hints: [
        "To add a node to a group in the editor, select it, open the Node panel (next to Inspector), click Groups, and type the group name.",
        "If a coin added during play should also give points, connect its collected signal right after instantiate() and before add_child().",
      ],
    },
    quiz: [
      {
        q: "Which two things must match for body_entered to fire?",
        options: ["The player has a collision shape and the Area2D's mask includes the player's layer", "The coin has a script and the player has a camera", "Both nodes are in the same group and have the same name"],
        answer: 0,
        why: "Physics needs shapes on both sides and matching layers and masks. Groups are only labels used by your own checks.",
      },
      {
        q: "Why does the coin emit collected(points) instead of adding points to a global score itself?",
        options: ["The coin can be reused in any scene while the level owns the score", "Signals make the compiler ignore errors", "Area2D cannot change numbers"],
        answer: 0,
        why: "Sending the points lets the level, a timer or a portal decide what collecting means. The coin does not depend on one score variable.",
      },
    ],
    terms: glossary(
      ["collectible", "A game object the player touches or overlaps to receive a reward."],
      ["body_entered", "An Area2D signal that fires when a physics body enters its shape."],
      ["queue_free", "Schedules a node for safe deletion at the end of the current frame."],
      ["group", "A name tag on a node used to find or check it, such as player or coins."],
    ),
    exercises: [
      exercise("predict", "A coin has points = 5. The player touches it and the level handler runs. What does the score become if it was 7?", ["12", "5", "7"], 0, "The handler adds the signal's points value to the existing score: 7 + 5 = 12."),
      exercise("debug", "A coin vanishes when the player touches it, but the score never changes. What is the most likely reason?", ["The level never connected the coin's collected signal", "queue_free deletes the score", "Area2D cannot emit signals"], 0, "The coin emits collected, but without a listener the points go nowhere. Connect the signal when the coin is placed or spawned."),
      exercise("complete", "Which line safely removes the coin after it emits collected?", ["queue_free()", "free()", "hide()"], 0, "queue_free waits until the end of the frame. Calling free() inside a signal handler can error, and hide() leaves the coin able to trigger again."),
      exercise("modify", "Make one special coin worth 10 points while normal coins stay worth 1. Explain how the Inspector helps.", "Set the special coin's Points property to 10 in the Inspector. points is exported, so each placed instance can have its own value without a new script.", -1, "@export lets each coin instance set its own points value in the Inspector."),
      exercise("explain", "Explain why the player, not the coin, is added to the `player` group.", "The group marks the node's role. Any coin can then check if the body that entered is the player, and one player node belongs to the group once instead of every coin storing a reference to the player.", -1, "Mark the role once on the player; every coin checks the same label."),
    ],
    docs: [
      doc("Area2D", `${GD}classes/class_area2d.html`, "Area detection, signals and monitoring."),
      doc("Physics introduction", `${GD}tutorials/physics/physics_introduction.html`, "Collision shapes, layers and masks explained."),
    ],
    videoQuery: "Godot 4 collectible coin Area2D body_entered tutorial",
  }),

  godotLesson("G41", {
    title: "Enemies",
    blurb: "Give an enemy simple, readable behaviour: patrol between two points, then chase when the player is close.",
    minutes: 15,
    outcome: "You can write an enemy script that patrols between two points and chases the player within a set range.",
    objectives: [
      "Move an enemy along a patrol path with velocity",
      "Turn the enemy at patrol limits using its start position",
      "Switch from patrol to chase based on distance to the player",
    ],
    stage: 4,
    topic: "gameplay",
    keywords: ["enemy", "AI", "patrol", "chase", "move_toward", "distance_to", "CharacterBody2D", "behaviour"],
    revisionObjectives: [
      "Explain how a patrol limit is checked from a stored start position",
      "Write a chase condition using distance_to",
      "Describe why move_toward gives smoother enemy speed changes than sign()",
    ],
    body: [
      p("An enemy is a small set of rules. For a first enemy, two rules are enough: walk back and forth around a starting point, and chase the player when they come close. Simple behaviour that the player can read is better than random movement."),
      h("Step 1 — Set up the enemy node"),
      p("Create a scene with a CharacterBody2D root named Enemy. Add a Sprite2D and a CollisionShape2D. Give it a floor to stand on, or use a top-down setup. The script will set `velocity` and call `move_and_slide()`."),
      steps(
        "Create a CharacterBody2D named Enemy with Sprite2D and CollisionShape2D children. Save as `enemy.tscn`.",
        "Add a script with exported `speed`, `patrol_distance` and `detection_range` values so you can tune the enemy in the Inspector.",
        "Place the enemy on a floor or in a top-down room and run with F6. It should walk right, turn, and walk back.",
        "Add a Player node in the `player` group, move near the enemy, and check that it starts to chase. Move away and it should return to patrol.",
      ),
      gd(`extends CharacterBody2D

@export var speed: float = 80.0
@export var patrol_distance: float = 96.0

var start_x: float = 0.0
var direction: int = 1

func _ready() -> void:
\tstart_x = global_position.x

func _physics_process(_delta: float) -> void:
\tvelocity.x = direction * speed
\tmove_and_slide()
\tif absf(global_position.x - start_x) >= patrol_distance:
\t\tdirection *= -1`, { title: "enemy_patrol.gd", caption: "velocity is in pixels per second. move_and_slide() uses physics time, so you do not multiply velocity by delta." }),
      h("Step 2 — Turn at the patrol limit"),
      p("The enemy stores `start_x` when the scene starts. Each physics frame it compares the distance it has travelled from that point with `patrol_distance`. If it has gone far enough, it flips direction. Using the stored start point means the enemy always stays near the place you put it in the level."),
      table(["Variable", "Purpose"], [
        ["`speed`", "How fast the enemy moves in pixels per second."],
        ["`patrol_distance`", "How far it walks from its start point before turning."],
        ["`start_x`", "The position stored in `_ready()` so the patrol is centred there."],
        ["`direction`", "1 for right, -1 for left. Multiply by `speed`."],
        ["`velocity.x`", "The horizontal speed handed to `move_and_slide()`."],
      ]),
      warn("If an enemy walks through walls, check that it is a CharacterBody2D with a CollisionShape2D and that the walls are StaticBody2D nodes with shapes. If it drifts away from where you placed it, make sure `start_x` is captured in `_ready()` and not reset every frame."),
      check("Why does the script store `start_x` in `_ready()`?", ["So it always measures the patrol distance from its original place", "So the enemy can jump", "Because global_position cannot be read later"], 0, "start_x is the anchor for the patrol. Comparing against it keeps the enemy near the spot you placed in the level."),
      check("What does `direction *= -1` do?", ["Changes 1 to -1 or -1 to 1, reversing movement", "Doubles the speed", "Deletes the enemy"], 0, "Multiplying by -1 flips the sign, which reverses the horizontal velocity on the next frame."),
      h("Step 3 — Add a chase state"),
      p("A state is simply which rule is active. Store a Player reference in the `player` group. Each physics frame, measure `global_position.distance_to(player.global_position)`. If it is within `detection_range`, move toward the player; otherwise patrol."),
      gd(`extends CharacterBody2D

@export var speed: float = 80.0
@export var patrol_distance: float = 96.0
@export var detection_range: float = 180.0

var start_x: float = 0.0
var direction: int = 1
var player: Node2D = null

func _ready() -> void:
\tstart_x = global_position.x
\tplayer = get_tree().get_first_node_in_group("player")

func _physics_process(delta: float) -> void:
\tvar target_speed: float = direction * speed
\tif player != null and global_position.distance_to(player.global_position) <= detection_range:
\t\tvar to_player: float = signf(player.global_position.x - global_position.x)
\t\tif is_zero_approx(to_player):
\t\t\ttarget_speed = 0.0
\t\telse:
\t\t\ttarget_speed = to_player * speed
\t\t\tdirection = int(to_player)
\telse:
\t\tif absf(global_position.x - start_x) >= patrol_distance:
\t\t\tdirection *= -1
\t\t\ttarget_speed = direction * speed
\tvelocity.x = move_toward(velocity.x, target_speed, 600.0 * delta)
\tmove_and_slide()`, { title: "Worked example: patrol and chase", caption: "move_toward changes velocity smoothly toward the target speed. signf gives -1, 0 or 1 from the direction to the player." }),
      p("Move the player in and out of range and watch the enemy change behaviour. To keep the enemy on the ground in a side-view game, add gravity as in G06. In a top-down game, move on both axes using a direction vector toward the player."),
      check("What does `global_position.distance_to(player.global_position)` return?", ["The straight-line distance between the two positions", "The direction to the player", "The player's health"], 0, "distance_to returns a float length between two points. Compare it with detection_range to decide whether to chase."),
      gd(`func player_is_close() -> bool:
	if player == null:
		return false
	return global_position.distance_to(player.global_position) <= detection_range`, { title: "enemy_range.gd", caption: "A small helper keeps the distance rule in one place and handles a missing player safely." }),
      h("What to remember"),
      ul(
        "Enemy behaviour is a small state machine: patrol, chase, or return to patrol.",
        "Store the start position once. move_and_slide() handles delta for physics bodies.",
        "Use distance_to for ranges and move_toward for smooth speed changes.",
      ),
    ],
    practice: {
      title: "A patrol enemy that chases the player",
      brief: "Build an enemy that patrols around its start point and chases the player inside a detection range.",
      fileName: "enemy.gd",
      code: `extends CharacterBody2D

@export var speed: float = 80.0
@export var patrol_distance: float = 96.0
@export var detection_range: float = 180.0

var start_x: float = 0.0
var direction: int = 1
var player: Node2D = null

func _ready() -> void:
\tstart_x = global_position.x
\tplayer = get_tree().get_first_node_in_group("player")

func _physics_process(delta: float) -> void:
\tvar target_speed: float = direction * speed
\tif player != null and global_position.distance_to(player.global_position) <= detection_range:
\t\tvar to_player: float = signf(player.global_position.x - global_position.x)
\t\ttarget_speed = to_player * speed if not is_zero_approx(to_player) else 0.0
\t\tif not is_zero_approx(to_player):
\t\t\tdirection = int(to_player)
\telse:
\t\tif absf(global_position.x - start_x) >= patrol_distance:
\t\t\tdirection *= -1
\t\t\ttarget_speed = direction * speed
\tvelocity.x = move_toward(velocity.x, target_speed, 600.0 * delta)
\tmove_and_slide()`,
      steps: [
        "Create `enemy.tscn`: CharacterBody2D named Enemy, Sprite2D, CollisionShape2D. Add the script above.",
        "Create a floor made of StaticBody2D with a wide RectangleShape2D collision shape. Add a Player CharacterBody2D in the `player` group and place the Enemy on the floor.",
        "Run with F6. The enemy should walk right and left around its start point. Walk close: it should chase. Walk far away: it should return to patrolling.",
        "Tune Speed, Patrol Distance and Detection Range in the Inspector and run again.",
        "If the enemy falls off the floor, give it gravity in _physics_process or make the floor wider. If it never chases, confirm the Player root is in the player group and the group name matches exactly.",
      ],
      outcome: "The enemy patrols back and forth, chases when the player is within detection range, and resumes patrolling when the player leaves.",
      checks: [
        "The enemy turns around at the patrol distance on both sides of its start point.",
        "The enemy moves toward the player when the player is close.",
        "The enemy falls back to patrol when the player is far away.",
      ],
      hints: [
        "Get the player reference once in _ready() and check for null before using it.",
        "If the enemy jitters at the player's exact position, the is_zero_approx check stops it changing direction every frame.",
      ],
    },
    quiz: [
      {
        q: "Why does the enemy compare its position with start_x instead of turning after a fixed time?",
        options: ["It keeps the patrol centred where the level designer placed it", "Timers cannot be used in enemies", "start_x makes the enemy move faster"],
        answer: 0,
        why: "Comparing positions with the stored start point keeps the patrol tied to the enemy's actual placement, even if speed changes in the Inspector.",
      },
      {
        q: "Which function gives a smooth change from current velocity to a target velocity?",
        options: ["move_toward", "queue_free", "distance_to"],
        answer: 0,
        why: "move_toward moves a value toward a target by at most a step. It makes speed changes gradual instead of snapping instantly.",
      },
    ],
    terms: glossary(
      ["patrol", "Moving back and forth along a short path around a starting point."],
      ["state", "Which behaviour is active right now, such as patrol or chase."],
      ["detection range", "The distance within which an enemy notices the player."],
      ["move_toward", "A function that moves a value toward a target by a limited step."],
    ),
    exercises: [
      exercise("predict", "An enemy is at x = 100 with direction = 1 and speed = 80. After one frame where target_speed stays 80, which way does velocity point?", ["Left, toward smaller x", "Right, toward larger x", "It is zero"], 1, "direction 1 multiplied by speed 80 gives positive velocity, so the enemy moves toward larger x."),
      exercise("debug", "An enemy always chases the player, even from far away, and never patrols. Which part of the code should be checked?", ["The distance check against detection_range, or a detection_range set very high", "The Sprite2D texture", "The starting direction only"], 0, "Chase runs only inside the distance check. A wrong comparison or a huge detection range makes the condition always true."),
      exercise("complete", "Which line flips the patrol direction when the enemy reaches its limit?", ["direction *= -1", "start_x = 0", "velocity.y = 0"], 0, "Multiplying direction by -1 swaps right and left. start_x should stay fixed as the patrol centre."),
      exercise("modify", "Change the enemy so it stops moving while the player is exactly at the same x position. Explain the role of signf and is_zero_approx.", "signf returns 0 when the x difference is zero. Use is_zero_approx to detect that and set target_speed = 0.0 instead of multiplying 0 by speed or flipping direction at random.", -1, "signf gives -1, 0 or 1. is_zero_approx catches the near-zero case before it causes jitter."),
      exercise("explain", "Why is a simple patrol-and-chase enemy a better first enemy than a complex pathfinding enemy?", "It uses ideas you can read in one screen: distance check, direction and velocity. It is easy to test, tune and debug, and it teaches the state pattern before adding more complex pathfinding.", -1, "Simple rules are readable, testable and still create real gameplay."),
    ],
    docs: [
      doc("CharacterBody2D", `${GD}classes/class_characterbody2d.html`, "move_and_slide, velocity and motion mode."),
      doc("Using CharacterBody2D", `${GD}tutorials/physics/using_character_body_2d.html`, "Movement, gravity and floors for physics bodies."),
    ],
    videoQuery: "Godot 4 enemy patrol chase GDScript tutorial",
  }),

  godotLesson("G42", {
    title: "Player damage and game-over states",
    blurb: "Add hurt, invulnerability frames, death and a game-over screen that can restart the round properly.",
    minutes: 15,
    outcome: "You can hurt the player with a short invulnerability window, show a game-over state, and restart cleanly.",
    objectives: [
      "Write a hurt function with an invulnerability timer",
      "Show a game-over panel and pause the game safely",
      "Restart a round by unpausing and reloading the current scene",
    ],
    stage: 4,
    topic: "gameplay",
    keywords: ["damage", "hurt", "invulnerability", "game over", "restart", "pause", "state", "reload_current_scene"],
    revisionObjectives: [
      "Explain how invulnerability prevents several hits from one collision",
      "Write a hurt function that ignores damage while recovering",
      "Restart a paused scene without leaving the tree paused",
    ],
    body: [
      p("A hit should feel fair. The player needs clear feedback, a short moment where they cannot be hurt again, and a clear end state when health reaches zero. A **state** value such as PLAYING or GAME_OVER stops the game rules from contradicting each other."),
      h("Step 1 — Add hurt and invulnerability"),
      p("Use a Timer node named InvulnerabilityTimer with **One Shot** ticked and a wait time of about 1 second. When the player is hurt, the script lowers health, starts the timer and ignores further damage until the timer finishes. During that time, blink the sprite so the player can see they are safe."),
      gd(`extends CharacterBody2D

@onready var sprite: Sprite2D = $Sprite2D
@onready var invulnerability_timer: Timer = $InvulnerabilityTimer

@export var max_health: int = 3
var health: int = 3
var is_invulnerable: bool = false

func _ready() -> void:
\tinvulnerability_timer.timeout.connect(_on_invulnerability_timeout)

func hurt(amount: int) -> void:
\tif is_invulnerable or health <= 0:
\t\treturn
\thealth = clampi(health - amount, 0, max_health)
\tis_invulnerable = true
\tinvulnerability_timer.start()
\tif health == 0:
\t\tdie()`, { title: "player_hurt.gd", caption: "The guard at the top makes hurt() safe to call from any collision signal, even if several enemies overlap." }),
      h("Step 2 — Show feedback and handle death"),
      p("When hurt() runs, blink the sprite with a short tween and show the health in the HUD. When health hits zero, set a state value, stop player input and show a Game Over panel. Keep the panel inside a CanvasLayer so it is always on screen."),
      gd(`enum State { PLAYING, GAME_OVER }

var state: State = State.PLAYING

func _on_invulnerability_timeout() -> void:
\tis_invulnerable = false
\tsprite.modulate.a = 1.0

func blink() -> void:
\tvar tween := create_tween()
\ttween.tween_property(sprite, "modulate:a", 0.3, 0.08)
\ttween.tween_property(sprite, "modulate:a", 1.0, 0.08)
\ttween.set_loops(3)

func die() -> void:
\tstate = State.GAME_OVER
\tvelocity = Vector2.ZERO
\tvar game_over: Control = get_node("../UI/GameOver")
\tgame_over.show()`, { title: "Worked example: state, blink and game over", caption: "The enum gives names to states. While state is GAME_OVER, movement code should stop reading input." }),
      p("Call `blink()` at the end of `hurt()` when a hit lands. Add `if state != State.PLAYING: return` at the start of your movement input so the player cannot walk while the panel is showing."),
      table(["State or part", "Rule"], [
        ["`PLAYING`", "Input and collisions work normally."],
        ["`GAME_OVER`", "Ignore input, show the Game Over panel."],
        ["`is_invulnerable`", "hurt() returns early, so one overlap cannot deal many hits."],
        ["`InvulnerabilityTimer`", "One Shot timer that ends the safe window."],
        ["`queue_free()` vs restart", "Restart reloads the whole scene, which resets every node cleanly."],
      ]),
      warn("If Restart does nothing after pausing the game, the tree is still paused. Set `get_tree().paused = false` before `reload_current_scene()`. If a button on the pause or game-over panel does not respond, set the panel's Process Mode to Always so it still receives clicks while paused."),
      check("Why does hurt() return early when `is_invulnerable` is true?", ["So one collision cannot remove several health points at once", "So the player can never be hurt at all", "Because timers cannot run while code runs"], 0, "The guard creates a short safe window. Without it, an enemy overlapping the player for several frames would deal damage every frame."),
      check("What must happen before `reload_current_scene()` when the game is paused?", ["Set `get_tree().paused = false`", "Delete the player", "Call queue_free on the UI"], 0, "A paused tree does not process the new scene normally. Unpause before reloading so the round starts running."),
      h("Step 3 — Restart the round cleanly"),
      p("Put the Game Over panel on a CanvasLayer with a Restart Button and a Label for the final score. In the level script, pause the tree and show the panel. On button press, unpause and reload the current scene. That creates a fresh scene with full health and score 0."),
      gd(`extends Node2D

@onready var game_over_panel: Control = %GameOver
@onready var restart_button: Button = %RestartButton

func _ready() -> void:
\tgame_over_panel.hide()
\trestart_button.pressed.connect(_on_restart_pressed)

func show_game_over() -> void:
\tgame_over_panel.show()
\tgame_over_panel.process_mode = Node.PROCESS_MODE_ALWAYS
\tget_tree().paused = true

func _on_restart_pressed() -> void:
\tget_tree().paused = false
\tget_tree().reload_current_scene()`, { title: "game_flow.gd", caption: "process_mode on the panel keeps its button alive while the tree is paused. Unpausing first makes the reload safe." }),
      p("If you do not pause the game, that is fine too, as long as enemy and timer scripts stop or ignore input in the GAME_OVER state. Pausing is simpler when many systems must stop at once."),
      check("What does `reload_current_scene()` do?", ["Loads the current scene fresh, resetting its nodes and variables", "Closes the game", "Removes only the player node"], 0, "Reloading discards the current scene and instantiates it again, so health, score and timers return to their starting values."),
      h("What to remember"),
      ul(
        "hurt() guards against repeat damage, clamps health and starts an invulnerability timer.",
        "Use an enum state so PLAYING and GAME_OVER rules cannot mix.",
        "Show a CanvasLayer panel, set Process Mode Always for its buttons, then unpause before reloading the scene.",
      ),
    ],
    practice: {
      title: "Hurt, blink, game over and restart",
      brief: "Add damage with invulnerability to your player, show a Game Over panel at zero health, and restart the round.",
      fileName: "player_damage.gd",
      code: `extends CharacterBody2D

@onready var sprite: Sprite2D = $Sprite2D
@onready var invulnerability_timer: Timer = $InvulnerabilityTimer

@export var max_health: int = 3
@export var speed: float = 220.0
var health: int = 3
var is_invulnerable: bool = false
enum State { PLAYING, GAME_OVER }
var state: State = State.PLAYING

func _ready() -> void:
\thealth = max_health
\tinvulnerability_timer.one_shot = true
\tinvulnerability_timer.timeout.connect(_on_invulnerability_timeout)

func _physics_process(_delta: float) -> void:
\tif state != State.PLAYING:
\t\treturn
\tvar direction := Input.get_axis("ui_left", "ui_right")
\tvelocity.x = direction * speed
\tmove_and_slide()

func hurt(amount: int) -> void:
\tif is_invulnerable or health <= 0:
\t\treturn
\thealth = clampi(health - amount, 0, max_health)
\tprint("Health: ", health)
\tif health == 0:
\t\tstate = State.GAME_OVER
\t\tvelocity = Vector2.ZERO
\t\tif has_node("../UI/GameOver"):
\t\t\tget_node("../UI/GameOver").show()
\t\treturn
\tis_invulnerable = true
\tinvulnerability_timer.start()
\tblink()

func blink() -> void:
\tvar tween := create_tween()
\ttween.tween_property(sprite, "modulate:a", 0.3, 0.08)
\ttween.tween_property(sprite, "modulate:a", 1.0, 0.08)
\ttween.set_loops(3)

func _on_invulnerability_timeout() -> void:
\tis_invulnerable = false
\tsprite.modulate.a = 1.0`,
      steps: [
        "Open your player scene. Add a Timer named InvulnerabilityTimer, set Wait Time to 1.0 and turn One Shot on.",
        "Attach the script above. Add a CanvasLayer > Control named GameOver (hidden at start) with a Restart button, then add a small level script that unpauses and reloads the scene when the button is pressed.",
        "Run with F6 and call `hurt(1)` three times in a row from a temporary test key or from _ready(). The printout should show 2 once, then ignore the next two calls until the timer ends.",
        "After the timer runs out, call hurt(1) again and then hurt(2). Health should reach 0 and the Game Over panel should appear. Click Restart: the scene should reload at 3 health.",
        "If hurt() subtracts 3 health in one frame, check the guard and that InvulnerabilityTimer is assigned. If the Restart button is dead, set the panel Process Mode to Always and unpause before reload.",
      ],
      outcome: "Health drops once per hit, the sprite blinks during invulnerability, Game Over appears at 0, and Restart reloads a fresh round.",
      checks: [
        "Repeated hurt() calls during the timer only remove health once.",
        "The player blinks and cannot be hurt while invulnerable.",
        "Game Over shows at 0 health and Restart reloads the scene with full health.",
      ],
      hints: [
        "If your project has no UI/GameOver node yet, keep the has_node check and test the health printout first.",
        "Attach the invulnerability reset to the Timer's timeout signal in _ready(), not to physics frames.",
      ],
    },
    quiz: [
      {
        q: "An enemy overlaps the player for 20 physics frames. What stops the player losing 20 health?",
        options: ["The invulnerability guard in hurt() and the Timer", "The Sprite2D", "reload_current_scene()"],
        answer: 0,
        why: "The first hit starts the timer and sets is_invulnerable. Later calls return early until the timer's timeout resets the flag.",
      },
      {
        q: "Why set `process_mode = Node.PROCESS_MODE_ALWAYS` on the Game Over panel?",
        options: ["So its Restart button still receives clicks while the tree is paused", "So the panel draws behind the player", "So the label text becomes larger"],
        answer: 0,
        why: "Paused trees stop processing nodes unless their process mode allows it. Always keeps the panel and its button active while the game is paused.",
      },
    ],
    terms: glossary(
      ["invulnerability", "A short window after a hit when the player cannot be hurt again."],
      ["state", "A named condition for the game or player, such as PLAYING or GAME_OVER."],
      ["pause", "Stopping the scene tree's processing with get_tree().paused until it is set back to false."],
      ["reload", "Replacing the current scene with a fresh instance, usually to restart a round."],
    ),
    exercises: [
      exercise("predict", "health starts at 3. hurt(1) runs, then hurt(1) immediately again while invulnerable. What is health?", ["1", "2", "3"], 1, "The first call removes 1 health and sets the invulnerable flag. The second call returns early, so health stays at 2."),
      exercise("debug", "After Game Over, clicking Restart hides the panel but the enemies stay frozen. What is wrong?", ["The tree is still paused; unpause before or after reloading", "health was not clamped", "The sprite alpha is 0"], 0, "A paused tree freezes every processing node. Set get_tree().paused = false before reloading, or the new scene starts paused."),
      exercise("complete", "Which line shows the game over panel and pauses gameplay?", ["get_tree().paused = true", "velocity.x = 0", "queue_free()"], 0, "Pausing the tree stops all normal processing at once. The panel needs Process Mode Always so its button still works."),
      exercise("modify", "Change the invulnerability window to 2 seconds and blink 5 times. State the values you change.", "Set InvulnerabilityTimer Wait Time to 2.0 and pass 5 to tween.set_loops(5) inside blink(). The timer controls how long hurt() ignores damage.", -1, "Timer wait time and tween loop count are separate values that together define the recovery feel."),
      exercise("explain", "Why is reloading the scene a safer restart than manually resetting every variable?", "Reloading rebuilds every node from its saved scene, so health, score, timers and spawned objects all return to their starting state. Manually resetting misses something whenever you add a new variable.", -1, "A fresh scene instance resets everything; manual reset is easy to forget."),
    ],
    docs: [
      doc("Change scenes manually", `${GD}tutorials/scripting/change_scenes_manually.html`, "Reloading and switching scenes, including from a paused game."),
      doc("SceneTree", `${GD}classes/class_scenetree.html`, "paused, reload_current_scene and scene management."),
    ],
    videoQuery: "Godot 4 player health game over restart invulnerability tutorial",
  }),

  godotLesson("G43", {
    title: "Scene transitions",
    blurb: "Change scenes cleanly, fade between them, and pass a little data such as the chosen level.",
    minutes: 13,
    outcome: "You can move from a menu to a game scene with a fade and pass data through an autoload.",
    objectives: [
      "Change scenes with change_scene_to_file and check its result",
      "Fade out and in with a ColorRect and a Tween",
      "Pass small data between scenes through an autoload",
    ],
    stage: 4,
    topic: "systems",
    keywords: ["scene transition", "change_scene_to_file", "fade", "Tween", "autoload", "loading", "menu"],
    revisionObjectives: [
      "Write a safe scene change after a fade",
      "Explain why an autoload survives a scene change",
      "Describe what res:// means in a scene path",
    ],
    body: [
      p("A **scene transition** replaces the current scene with another one: a menu opens the game, or a win screen returns to the menu. Godot can switch instantly with one call. A short fade makes the change feel smooth and hides the loading pause."),
      h("Step 1 — Change scenes with one call"),
      p("`get_tree().change_scene_to_file(path)` replaces the current scene with the scene at `path`. The path starts with `res://`, which means your project folder. The call waits until the end of the frame to swap scenes, so it is safe inside a button handler."),
      steps(
        "Make two scenes: `menu.tscn` with a Start Button, and `game.tscn` with your player. Save both inside the project.",
        "Attach a script to the menu and connect the Start button's pressed signal to a handler.",
        "In the handler, call `change_scene_to_file(\"res://game.tscn\")`. Press F6 on the menu and click Start.",
        "If the scene does not change, check the printed error: usually the path is misspelled or the scene is not saved inside the project.",
      ),
      gd(`extends Control

func _on_start_pressed() -> void:
\tvar error := get_tree().change_scene_to_file("res://game.tscn")
\tif error != OK:
\t\tpush_error("Could not open game scene: %s" % error_string(error))`, { title: "menu.gd", caption: "change_scene_to_file returns OK or an error code. Checking it turns a silent failure into a clear message." }),
      h("Step 2 — Fade with a ColorRect and Tween"),
      p("Add a CanvasLayer at the top of the menu with a black ColorRect covering the whole screen. Set its **mouse_filter** to Stop so clicks cannot get through while it is visible. Keep its alpha at 0 at the start. To leave the menu, fade alpha to 1, await the tween, then change scene."),
      gd(`extends Control

@onready var fade: ColorRect = %Fade

func _ready() -> void:
\tfade.modulate.a = 0.0
\tfade.mouse_filter = Control.MOUSE_FILTER_IGNORE

func transition_to(path: String) -> void:
\tfade.mouse_filter = Control.MOUSE_FILTER_STOP
\tvar tween := create_tween()
\ttween.tween_property(fade, "modulate:a", 1.0, 0.35)
\tawait tween.finished
\tget_tree().change_scene_to_file(path)`, { title: "Worked example: fade out and change scene", caption: "await waits for the tween to finish before the scene changes. Without it, the scene would vanish before the fade ends." }),
      table(["Part", "Purpose"], [
        ["`res://`", "The root of your Godot project folder."],
        ["`change_scene_to_file()`", "Queues a scene swap at the end of the frame."],
        ["`modulate.a`", "The alpha of the fade rectangle, from 0 to 1."],
        ["`await tween.finished`", "Pauses this function until the tween ends."],
        ["Autoload", "A global script or scene that stays alive across scene changes."],
      ]),
      warn("Do not call `change_scene_to_file()` in `_ready()` of the scene you are leaving without awaiting a frame, and never call it from a physics callback that is still using nodes from the old scene. Start the transition from a button press or after an `await`, and check the returned error code."),
      check("What does `res://game.tscn` mean?", ["A file named game.tscn at the root of the project folder", "A file on the player's desktop", "A scene inside the Godot editor only"], 0, "res:// always points at the project's own files. Godot resolves it to the right folder on any computer."),
      check("Why is `await tween.finished` needed before changing the scene?", ["It lets the fade finish before the new scene loads", "It makes the tween loop forever", "It deletes the ColorRect automatically"], 0, "change_scene_to_file would otherwise run on the same frame and replace the menu before the visual fade happens."),
      h("Step 3 — Pass small data with an autoload"),
      p("Sometimes the next scene needs one value: the level number, or the score to show on the win screen. Create a script `game_state.gd` and add it as an **Autoload** in Project Settings. Autoloads stay alive and keep their variables when scenes change."),
      gd(`extends Node

var selected_level: int = 1
var last_score: int = 0

func start_level(number: int) -> void:
\tselected_level = number
\tget_tree().change_scene_to_file("res://game.tscn")`, { title: "game_state.gd (autoload)", caption: "The autoload changes scenes itself, so the chosen level is set before the new scene's _ready() runs." }),
      p("In the game scene, read `GameState.selected_level` in `_ready()`. On the win screen, write `GameState.last_score = score` before changing to the results scene. Keep autoloads small; they are for shared data and routing, not for every gameplay rule."),
      check("Why does `GameState.selected_level` still exist after the menu scene is replaced?", ["Autoloads are not children of the current scene, so they survive scene changes", "Scene changes only hide the old scene", "Variables reset automatically to their saved value"], 0, "Godot keeps autoload nodes under the root, outside the current scene. Replacing the scene does not remove them."),
      h("What to remember"),
      ul(
        "Change scenes with `get_tree().change_scene_to_file(\"res://...\")` and check the result.",
        "Fade a ColorRect with a Tween, await the tween, then change scene. Block clicks during the fade.",
        "Use a small autoload to carry data between scenes. It survives the swap.",
      ),
    ],
    practice: {
      title: "A menu that fades into the game",
      brief: "Create a menu scene with a fade layer and Start button that fades to a game scene and passes a chosen level number.",
      fileName: "menu.gd",
      code: `extends Control

@onready var fade: ColorRect = %Fade
@onready var start_button: Button = %StartButton

func _ready() -> void:
\tfade.modulate.a = 0.0
\tfade.mouse_filter = Control.MOUSE_FILTER_IGNORE
\tstart_button.pressed.connect(_on_start_pressed)

func _on_start_pressed() -> void:
\tGameState.selected_level = 1
\ttransition_to("res://game.tscn")

func transition_to(path: String) -> void:
\tfade.mouse_filter = Control.MOUSE_FILTER_STOP
\tvar tween := create_tween()
\ttween.tween_property(fade, "modulate:a", 1.0, 0.35)
\tawait tween.finished
\tvar error := get_tree().change_scene_to_file(path)
\tif error != OK:
\t\tpush_error("Could not open scene: %s" % error_string(error))`,
      steps: [
        "Create a menu UI (CanvasLayer > Control) with a Start Button marked %StartButton and a ColorRect named %Fade set to black, Full Rect and alpha 0.",
        "Create `game_state.gd` with `extends Node` and `var selected_level: int = 1`. Add it as an autoload named GameState in Project Settings > Globals > Autoload.",
        "Attach the script above to the menu Control. Create a simple `game.tscn` scene that prints `GameState.selected_level` in _ready().",
        "Run the menu and press Start. The screen should cover with black over about 0.35 seconds, then the game scene loads and prints the level.",
        "If the game scene fails to load, copy the exact path printed in the error. If the fade never shows, check that %Fade is the unique name of the ColorRect and that its size covers the viewport.",
      ],
      outcome: "The Start button fades to black, loads the game scene, and the game reads the selected level from GameState.",
      checks: [
        "The fade covers the screen before the scene changes.",
        "The game scene loads without an error about the path.",
        "The game can read GameState.selected_level after the scene change.",
      ],
      hints: [
        "ColorRect alpha is modulate.a. Set it to 0 in _ready() so the menu is visible at first.",
        "If the fade happens but the game never opens, test the path by dragging game.tscn into the FileSystem and copying the res:// path from the tooltip.",
      ],
    },
    quiz: [
      {
        q: "What does `change_scene_to_file()` return so you can check whether the path worked?",
        options: ["An error code such as OK or ERR_FILE_NOT_FOUND", "The new scene's health", "A boolean that is always true"],
        answer: 0,
        why: "Godot returns an Error code. Compare it with OK and print error_string(error) to see what went wrong.",
      },
      {
        q: "Which node type should hold the fade rectangle so it sits above the whole menu?",
        options: ["A CanvasLayer with a ColorRect child", "A second Camera2D", "A Timer"],
        answer: 0,
        why: "A CanvasLayer draws its children on screen above the 2D world and is not affected by the camera, which is what a fade overlay needs.",
      },
    ],
    terms: glossary(
      ["scene transition", "Replacing one scene with another, often with a fade or loading screen."],
      ["autoload", "A global node or script set in Project Settings that stays alive across scene changes."],
      ["fade", "An overlay that changes alpha from transparent to opaque (or back) to hide a transition."],
      ["res://", "The path prefix that points at the root of the current Godot project."],
    ),
    exercises: [
      exercise("predict", "A fade tween runs for 0.35 seconds. What happens if you call change_scene_to_file() immediately without await tween.finished?", ["The menu is replaced at the end of the frame, before the fade is visible", "The tween keeps playing over the new scene", "Godot refuses to change scenes"], 0, "The scene swap is queued for the end of the frame, so the menu disappears almost at once and the fade is wasted."),
      exercise("debug", "A transition always fails with ERR_FILE_NOT_FOUND. The code says `change_scene_to_file(\"game.tscn\")`. What is missing?", ["The res:// prefix or the correct folder path", "An await line", "A ColorRect"], 0, "Paths should start with res:// followed by the scene's location inside the project, such as res://game.tscn or res://scenes/game.tscn."),
      exercise("complete", "Which line waits for the fade tween to finish before continuing?", ["await tween.finished", "tween.play()", "return tween"], 0, "await pauses the async function until the tween emits its finished signal."),
      exercise("modify", "Make the fade take 0.8 seconds and start fully transparent. Explain which values you changed.", "Set the tween duration from 0.35 to 0.8, and keep fade.modulate.a = 0.0 in _ready(). The tween then animates alpha from 0 to 1 over 0.8 seconds.", -1, "Duration is the third argument of tween_property; the starting alpha comes from the ColorRect's modulate."),
      exercise("explain", "Why should the GameState autoload stay small instead of storing every enemy and coin?", "Autoloads survive scene changes, so anything kept there outlives the round and can leak into the next game. Keep only shared data and routing there; gameplay nodes belong to the scene that uses them.", -1, "Shared state belongs in the autoload; per-round objects belong in the scene."),
    ],
    docs: [
      doc("Change scenes manually", `${GD}tutorials/scripting/change_scenes_manually.html`, "change_scene_to_file, reloading and error handling."),
      doc("Singletons (Autoload)", `${GD}tutorials/scripting/singletons_autoload.html`, "How autoloads persist across scenes."),
      doc("Tween", `${GD}classes/class_tween.html`, "tween_property, finished and await."),
    ],
    videoQuery: "Godot 4 scene transition fade change_scene_to_file autoload tutorial",
  }),

  godotLesson("G44", {
    title: "Resources and reusable data",
    blurb: "Store item or enemy data in reusable Resource files instead of copying numbers into every script.",
    minutes: 14,
    outcome: "You can define a custom Resource, save it as a .tres file, and use the same data in several scenes.",
    objectives: [
      "Create a custom Resource class with exported fields",
      "Make .tres resource files in the editor and assign them in the Inspector",
      "Use resource data in code and copy it when it must change at runtime",
    ],
    stage: 4,
    topic: "systems",
    keywords: ["Resource", "custom resource", "tres", "data driven", "class_name", "ResourceLoader", "duplicate"],
    revisionObjectives: [
      "Explain what a Resource is and why it is shared by default",
      "Create a custom Resource with @export fields",
      "Use duplicate(true) before changing shared resource data at runtime",
    ],
    body: [
      p("A **Resource** is a data object saved in a file, such as a texture, a sound or a custom `ItemData`. You can create one custom class for swords, potions and enemies, save several `.tres` files, and assign them in the Inspector. Data lives in files; scripts stay short."),
      h("Step 1 — Define a custom Resource class"),
      p("Create a new script called `item_data.gd` and give it `class_name ItemData`. Extend `Resource` and mark the fields you want to edit with `@export`. Because it has a class name, Godot registers the new type everywhere, including the Inspector."),
      gd(`extends Resource
class_name ItemData

@export var display_name: String = "Item"
@export var value: int = 1
@export var color: Color = Color.WHITE
@export var icon: Texture2D`, { title: "item_data.gd", caption: "Exported fields appear in the Inspector when this resource is created or selected." }),
      h("Step 2 — Create .tres files in the editor"),
      p("In the FileSystem panel, right-click the folder where you keep data, choose **New Resource**, and pick `ItemData`. Name it `coin.tres`. Select it in FileSystem and edit its fields in the Inspector: name it Coin, value 1, and choose a colour. Make a second one called `gem.tres` with value 10."),
      steps(
        "Create `res://data/` in FileSystem. Add the `item_data.gd` script to the project and save it.",
        "Right-click `res://data/` > New Resource. Search for ItemData and choose it. Name the file `coin.tres`.",
        "Select `coin.tres` and fill in Display Name, Value and Color in the Inspector.",
        "Duplicate the file and rename it `gem.tres`, then change its value to 10 and colour to blue.",
      ),
      table(["Part", "Role"], [
        ["`class_name ItemData`", "Makes the resource type available by name in scripts and the Inspector."],
        ["`extends Resource`", "Makes it a Godot resource that can be saved as .tres or .res."],
        ["`@export`", "Shows the field in the Inspector and saves it in the resource file."],
        ["`.tres`", "A text resource file that stores the data values."],
        ["`preload(path)`", "Loads a resource at compile time so you can use it directly in code."],
      ]),
      warn("Resources are shared. If two enemies both use `goblin.tres` and you write `enemy.data.value += 1`, both enemies see the change because they point at the same object. Call `data.duplicate(true)` before changing data at runtime if each instance needs its own copy."),
      check("Why does `@export` matter on a custom Resource?", ["It shows the field in the Inspector and stores its value in the .tres file", "It makes the field run faster at runtime", "It prevents the file from being saved"], 0, "Exported fields are editable in the Inspector and serialised into the resource file. Without them, the value is not saved in the .tres."),
      check("Two enemies share the same `.tres` resource. One enemy changes `resource.value`. What does the other enemy see?", ["The changed value, because both point at the same resource object", "The old value, because resources copy themselves", "A runtime error every time"], 0, "Godot loads a resource once and shares the reference. Changes to that object are visible from every reference until you duplicate it."),
      h("Step 3 — Use resources in scenes and code"),
      p("A pickup scene can export an `ItemData` variable. Drop `coin.tres` into that slot in the Inspector, or drop `gem.tres` on another instance. The script reads the values without knowing whether it is a coin or a gem."),
      gd(`extends Area2D

signal picked_up(item: ItemData)

@export var data: ItemData

func _ready() -> void:
\tbody_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
\tif not body.is_in_group("player") or data == null:
\t\treturn
\tpicked_up.emit(data)
\tqueue_free()`, { title: "Worked example: a pickup that carries any ItemData", caption: "The same scene can now represent different items just by changing one Inspector slot." }),
      p("You can also load directly: `const COIN := preload(\"res://data/coin.tres\")` and then read `COIN.value`. Prefer exported slots when a level designer should choose the data per instance, and preload when one script always uses the same fixed resource."),
      check("How would you make a pickup worth 10 points without writing a new script?", ["Create a gem.tres ItemData with value 10 and assign it in the Inspector", "Change queue_free() to queue_free(10)", "Rename the scene file"], 0, "The pickup reads its values from the assigned resource. Swapping the .tres file swaps the item data without any code change."),
      gd(`func make_owned_item(source: ItemData) -> ItemData:
	var copy: ItemData = source.duplicate(true)
	return copy`, { title: "item_copy.gd", caption: "duplicate(true) makes an independent copy, so changing its fields does not affect the shared .tres file." }),
      h("What to remember"),
      ul(
        "A custom Resource holds reusable data in files. Define it with `class_name` and `@export` fields.",
        "Create .tres files in the editor and assign them to exported slots in the Inspector.",
        "Resources are shared by default. Use `duplicate(true)` before changing data that belongs to one instance.",
      ),
    ],
    practice: {
      title: "ItemData resources for coins and gems",
      brief: "Create an ItemData resource class, two .tres files and one pickup scene that can use either item.",
      fileName: "pickup.gd",
      code: `extends Area2D

signal picked_up(item: ItemData)

@export var data: ItemData

func _ready() -> void:
\tbody_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
\tif not body.is_in_group("player") or data == null:
\t\treturn
\tprint("Picked up %s worth %d" % [data.display_name, data.value])
\tpicked_up.emit(data)
\tqueue_free()`,
      steps: [
        "Save the ItemData class as `item_data.gd` anywhere in the project. Check the FileSystem shows it with a resource icon.",
        "Create `res://data/coin.tres` and `res://data/gem.tres` with New Resource > ItemData. Set Coin value 1 and Gem value 10 with different colours.",
        "Create `pickup.tscn` (Area2D + Sprite2D + CollisionShape2D) with the script above. Place two instances in a test scene and assign coin.tres to one and gem.tres to the other.",
        "Add a Player in the `player` group. Run the scene and touch each pickup. The Output panel should print the matching name and value.",
        "If the exported Data slot is empty, assign the .tres in the Inspector. If the script cannot find ItemData, check the class_name line and save the script before creating the resource.",
      ],
      outcome: "Touching each pickup prints its own resource name and value, and the pickup disappears.",
      checks: [
        "ItemData appears as a type when creating a new resource.",
        "The two pickups print different names and values from their .tres files.",
        "Both pickups use the same script and scene.",
      ],
      hints: [
        "If New Resource does not list ItemData, save item_data.gd and wait a moment for Godot to scan the script.",
        "Keep data resources in a data folder so scripts, scenes and data stay easy to find.",
      ],
    },
    quiz: [
      {
        q: "What is the main benefit of a custom Resource for item data?",
        options: ["One reusable data file per item, editable in the Inspector without changing code", "It makes the game run without scripts", "It replaces the scene tree"],
        answer: 0,
        why: "Each .tres holds values for one item. Scenes read the resource, so adding a new item means adding a data file, not a new script.",
      },
      {
        q: "How do you give a single enemy its own copy of a shared resource so changing it does not affect others?",
        options: ["Call resource.duplicate(true) and store the copy", "Set the resource to null", "Rename the .tres file"],
        answer: 0,
        why: "duplicate(true) makes a new resource with copied values and nested resources. The original file and other enemies are unaffected.",
      },
    ],
    terms: glossary(
      ["Resource", "A Godot data object that can be saved to a file and shared between scenes."],
      ["custom Resource", "A Resource subclass you define, such as ItemData, with exported fields."],
      [".tres", "A text resource file that stores a resource's exported values."],
      ["duplicate", "A Resource method that makes a copy; duplicate(true) also copies nested resources."],
    ),
    exercises: [
      exercise("predict", "gem.tres has value 10. A pickup prints `data.value` when the player touches it. What is printed?", ["10", "1", "Coin"], 0, "The pickup reads value from the resource assigned to its data slot. The gem resource has value 10."),
      exercise("debug", "A learner adds a new `@export var rarity: String` to ItemData, but old .tres files do not show it. Why?", ["Existing resources need to be reopened or re-saved, or the field added before they were created", "Resources can never be edited", "rarity must be a constant"], 0, "The Inspector shows exported fields for the currently selected resource. Existing files keep their saved values and need a save/reload to pick up new fields cleanly."),
      exercise("complete", "Which line loads a .tres file at compile time for fixed use in a script?", ["const COIN := preload(\"res://data/coin.tres\")", "var coin = get_tree()", "queue_free()"], 0, "preload loads a resource at compile time. Use it when a script always refers to the same resource."),
      exercise("modify", "Add a `heal_amount: int` field to ItemData and make a potion.tres with value 2. Describe the steps.", "Add @export var heal_amount: int = 0 to item_data.gd and save. Create a New Resource > ItemData named potion.tres, set its fields including Heal Amount 2, then assign it to a pickup.", -1, "Exported fields become editable in every resource file; data-only changes need no new script."),
      exercise("explain", "Why are resources better than hard-coding item values with lots of if statements in one script?", "Resources separate data from logic. Adding an item is a new data file, not another branch in code. The same pickup scene works for every item, which is easier to read, test and extend.", -1, "Data in files, behaviour in scripts. New items need no new code branches."),
    ],
    docs: [
      doc("Resources", `${GD}tutorials/scripting/resources.html`, "How resources work, how to create custom ones and how sharing works."),
      doc("Resource", `${GD}classes/class_resource.html`, "duplicate, resource_path and other Resource methods."),
    ],
    videoQuery: "Godot 4 custom Resource .tres item data tutorial",
  }),

  godotLesson("G45", {
    title: "Debugging and troubleshooting",
    blurb: "Read errors calmly, use breakpoints and the debugger, and fix common Godot 4 mistakes without guessing.",
    minutes: 15,
    outcome: "You can read a Godot error, find the faulty line with a breakpoint, and fix five common Godot 4 problems.",
    objectives: [
      "Read a GDScript parser or runtime error and locate the line",
      "Set a breakpoint and inspect variables in the Debugger panel",
      "Recognise common Godot 4 errors and test one change at a time",
    ],
    stage: 4,
    topic: "systems",
    keywords: ["debugging", "breakpoint", "Debugger", "error", "troubleshooting", "parser error", "null instance", "node not found"],
    revisionObjectives: [
      "Explain what a breakpoint does and when it stops execution",
      "Match common Godot 4 error messages to their likely cause",
      "Describe a minimal reproduction and why it helps debugging",
    ],
    body: [
      p("Errors are information, not failure. A Godot error tells you what went wrong and where. This lesson teaches a repeatable routine: read the error, find the line, check the value, change one thing, run again."),
      h("Step 1 — Read the error and find the line"),
      p("When a script fails, Godot prints a message in the **Output** panel and lists it in **Debugger > Errors**. A message such as `Invalid access to property or key 'score' on a base object of type 'Nil'` means you used a variable that is null. The message also names the script and line number. Click it to jump to the line."),
      gd(`extends Node

func _ready() -> void:
\tvar player = null
\tprint(player.score)`, { title: "broken.gd", caption: "This example fails with a null error. The line is printed in the Debugger's Errors tab with the script and line." }),
      table(["Error message (part)", "Likely cause"], [
        ["`Invalid access ... on a base object of type 'Nil'`", "A variable is null or a node was not found."],
        ["`Node not found: Player`", "The path or node name is wrong, or the node is not a child of the path."],
        ["`Invalid call. Nonexistent function 'foo'`", "The function name is misspelled or does not exist on that node type."],
        ["`Expected indented block` / `Unexpected indent`", "Tabs and spaces are mixed, or a block has no indented line."],
        ["`Cannot assign a value of type String to variable of type int`", "A value does not match the variable's declared type."],
      ]),
      h("Step 2 — Use a breakpoint instead of print guesses"),
      p("A **breakpoint** pauses the game at one line so you can inspect every value. Click the line number in the script editor's left gutter to add a red dot. Run the scene, play until the line is reached, and the editor switches to the Debugger. The Stack Trace shows where you are; the Members and Locals areas show variable values."),
      steps(
        "Open `broken.gd` and click the gutter beside the `print(player.score)` line to add a breakpoint.",
        "Press F6 to run the scene. The editor stops at the breakpoint and highlights that line.",
        "Look at the Locals area in the Debugger. You should see `player = <null>`.",
        "Press the Continue button (or F12) to step on and see the error appear, or fix the null before continuing. Remove the breakpoint when finished.",
      ),
      gd(`extends Node

func _ready() -> void:
\tvar player := {"name": "Ada", "score": 0}
\tprint(player["score"])
\tvar score: int = 10
\tscore += 5
\tprint("Score: ", score)`, { title: "Worked example: a corrected script that prints safely", caption: "A dictionary avoids null access here, and the typed int shows the expected value when you inspect it at a breakpoint." }),
      warn("Do not fix three things at once. If you change several lines and the error moves, you cannot tell which change helped. Change one line, press F6, read the result. Undo the change if it did not help."),
      check("What does a breakpoint do when Godot reaches that line?", ["Pauses the game so you can inspect values", "Deletes the line", "Skips the function forever"], 0, "A breakpoint stops execution at that line and opens the Debugger, so you can inspect current variable values before stepping on."),
      check("An error says `Node not found: Player`. What should you check first?", ["That a node named Player exists at the exact path in the current scene", "The font size of the UI", "The graphics card driver"], 0, "The error means the path lookup returned nothing. Check spelling, capital letters and whether the node is in the scene at that moment."),
      h("Step 3 — Fix common problems with a routine"),
      p("Use the same routine every time: read the first error, click it to find the line, reproduce it reliably, print or inspect the value, make one change, and run again. If you still cannot see the cause, make a **minimal reproduction**: copy the broken scene or script into a new empty project or scene and remove everything not needed until the problem is small."),
      gd(`extends Node2D

func _ready() -> void:
\tvar health: int = 3
\tvar message: String = "Health: %d" % health
\tprint(message)
\t# Common mistakes to avoid:
\t# 1. Missing node: get_node("Player") when the child is named "player"
\t# 2. Wrong type: writing a String into an int variable
\t# 3. Mixed indentation: use tabs, never spaces and tabs together`, { title: "checklist.gd", caption: "Typed variables turn silent wrong values into clear errors. Read the first error before looking at later ones." }),
      p("For runtime problems, the **Remote** tab in the Scene tree shows your running game's live nodes. Select a node while the game is running and inspect its current position, modulate and script variables. That often reveals a node that never appeared, or a position that never changed, without adding any prints."),
      check("Why read the first error in the Output panel before the others?", ["Later errors are often consequences of the first one", "The first error is always shorter", "Godot hides all other errors"], 0, "One wrong variable or failed node lookup can cause several follow-up errors. Fixing the first often makes the rest disappear."),
      h("What to remember"),
      ul(
        "Read the first error, click it to reach the line, and check the value there.",
        "Use breakpoints and the Debugger to pause and inspect instead of guessing with prints.",
        "Change one thing, run again. Build a minimal reproduction when the problem is hard to see.",
      ),
    ],
    practice: {
      title: "Break it, read it, fix it",
      brief: "Create a script with two deliberate mistakes, use the Output panel and a breakpoint to find them, then fix both.",
      fileName: "debug_practice.gd",
      code: `extends Node2D

func _ready() -> void:
\tvar player := get_node_or_null("Player")
\tif player == null:
\t\tpush_error("Player node is missing. Add a node named Player as a child of this node.")
\t\treturn
\tvar health: int = 3
\thealth -= 1
\tprint("Health is now ", health)
\tvar label := Label.new()
\tlabel.text = "Health: %d" % health
\tadd_child(label)`,
      steps: [
        "Create a new scene with a Node2D root. Attach the script above and run with F6. You should see the helpful Player node error because there is no Player child yet.",
        "Add a Node2D child named Player. Add a breakpoint in the gutter beside `var health: int = 3`. Run again: the Debugger should pause there.",
        "Inspect Locals: player should not be null. Press F12 (or Continue) to step through and watch `health` change from 3 to 2.",
        "Now try a second mistake on purpose: change `get_node_or_null(\"Player\")` to `get_node(\"player\")`. Run and read the Node not found error. Fix the name back.",
        "If the breakpoint never hits, check that the scene really runs and that the red dot is on a line that executes. Remove breakpoints when you finish.",
      ],
      outcome: "You read both error messages, paused at a breakpoint, inspected the value of health, and fixed the node name.",
      checks: [
        "The Output panel shows a clear error when Player is missing.",
        "A breakpoint pauses the game and shows player and health in the Debugger.",
        "The correct node name makes the script finish without errors and print Health is now 2.",
      ],
      hints: [
        "The Debugger stops at a breakpoint only when the line is about to run. Errors before that line may skip it.",
        "Use get_node_or_null when a node might be absent, then check for null and print a useful message.",
      ],
    },
    quiz: [
      {
        q: "What is the first step when a Godot script prints an error?",
        options: ["Read the first error and click it to find the script and line", "Rewrite the whole script", "Delete the scene"], 
        answer: 0,
        why: "The first error points at the real cause and gives the exact line. Later errors are often consequences of it.",
      },
      {
        q: "A script says `Invalid call. Nonexistent function 'jump' in base 'CharacterBody2D'`. What is the likely problem?",
        options: ["The script attached to the node does not define a function named jump", "The player has no texture", "The window is too small"],
        answer: 0,
        why: "Nonexistent function means no function with that name exists on the node's script or class. Check the spelling and that the right script is attached.",
      },
    ],
    terms: glossary(
      ["breakpoint", "A marker on a script line that pauses the game when execution reaches it."],
      ["Debugger panel", "Godot's debugging view with Errors, Stack Trace, Variables and breakpoint controls."],
      ["null", "A value that means 'nothing here'. Reading properties on null causes errors."],
      ["minimal reproduction", "A tiny copy of a broken case with everything unrelated removed, used to isolate a bug."],
    ),
    exercises: [
      exercise("predict", "What happens when Godot runs `var x = null` and then `print(x.position)`?", ["A null instance error, and the line is named in the Output panel", "It prints Vector2(0, 0)", "Godot creates a new node for x"], 0, "x is null, so it has no position property. Godot reports an invalid access on a Nil base and names the line."),
      exercise("debug", "An error says `Expected indented block` after an `if` line. What is the most likely cause?", ["The next line is not indented under the if, or tabs and spaces are mixed", "The script has too many comments", "The window has the wrong resolution"], 0, "GDScript blocks are defined by indentation. After an if, the next line must be indented with tabs consistently."),
      exercise("complete", "Which function returns null instead of crashing when a node might be missing?", ["get_node_or_null(\"Player\")", "get_node(\"Player\")", "queue_free()"], 0, "get_node_or_null returns null if the path is absent, which lets you check and print a helpful message before using it."),
      exercise("modify", "Set a breakpoint at the line that prints health, run the scene, and change health to 5 before continuing. Describe what you changed in the Debugger.", "Pause at the breakpoint, change the health value in the Locals panel from 2 to 5, then continue. The print reads the new value, showing that the debugger lets you test values without editing code.", -1, "Locals values can be edited while paused, so you can test a hypothesis before changing the script."),
      exercise("explain", "Explain why changing one thing at a time makes debugging faster, even though it feels slower.", "Each run then tells you clearly whether that change helped. Changing several things at once makes it impossible to know which change fixed or broke something, so you may add new bugs while chasing the old one.", -1, "One change gives one clear result. Several changes hide the cause."),
    ],
    docs: [
      doc("Debugging", `${GD}tutorials/scripting/debug/index.html`, "The debugger, breakpoints and debugging workflow."),
      doc("Debugger panel", `${GD}tutorials/scripting/debug/debugger_panel.html`, "Errors, Stack Trace, Variables and remote scene inspection."),
      doc("GDScript basics", `${GD}tutorials/scripting/gdscript/gdscript_basics.html`, "Syntax, typing and indentation rules to check against errors."),
    ],
    videoQuery: "Godot 4 debugging breakpoints debugger errors GDScript tutorial",
  }),
];
