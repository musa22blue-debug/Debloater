// One independent "Write the code" exercise for every new Godot lesson G16-G45.
// Each task is a focused variant or extension of the lesson, not a copy of the
// practice brief. Open tasks are self-checked against a sample answer.

export const GODOT_CREATE_EXERCISES = {
  G16: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Create a new Godot 4.5 2D project called `star_collector`. Add a `Node` root with a script that prints the project name, the main scene path and the real project folder using `ProjectSettings`. In a short comment or note, name which files are scenes, scripts and assets.",
    why: "A good answer uses `ProjectSettings.get_setting(\"application/config/name\")` for the project name, `ProjectSettings.get_setting(\"application/run/main_scene\")` for the main scene and `ProjectSettings.globalize_path(\"res://\")` for the folder. The project opens and prints real values, not made-up paths.",
    sample: `extends Node

func _ready() -> void:
\tprint("Project: ", ProjectSettings.get_setting("application/config/name"))
\tprint("Main scene: ", ProjectSettings.get_setting("application/run/main_scene"))
\tprint("Folder: ", ProjectSettings.globalize_path("res://"))

# Scenes are .tscn files, scripts are .gd files and assets are images or sounds in the project folders.`,
  },
  G17: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Build a small `Signpost` scene from scratch with a `Node2D` root and a child named `Board` (`ColorRect` or `Sprite2D`). In the Inspector set the child to Position (120, 80), Rotation 30 degrees and Scale (1.5, 1.5), then write a script on the root that prints the same three values and sets them again in code. Save the scene and reopen it to prove the values persist.",
    why: "The Inspector fields and the script should agree. Position and scale match directly, while rotation is stored in radians in code, so `deg_to_rad(30)` equals the Inspector's 30 degrees. Save the scene after editing in the Inspector so the values are kept.",
    sample: `extends Node2D

func _ready() -> void:
\tvar board = $Board
\tprint("Position: ", board.position)
\tprint("Rotation: ", board.rotation, " rad = ", rad_to_deg(board.rotation), " deg")
\tprint("Scale: ", board.scale)
\tboard.position = Vector2(120, 80)
\tboard.rotation = deg_to_rad(30)
\tboard.scale = Vector2(1.5, 1.5)`,
  },
  G18: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Make an editor-check scene that shows a warning on purpose, then remove it. Create a `Node2D` scene with a script that looks for a child named `Title` with `get_node_or_null`. Run it with F6, read the Output or Debugger panel, add a `Label` named `Title`, and run again so the warning disappears.",
    why: "`get_node_or_null(\"Title\")` returns `null` when the node is missing, so calling `push_warning` lets the output report the problem instead of crashing. After you add the child and rerun, the script takes the other branch and sets the label text with no warning.",
    sample: `extends Node2D

func _ready() -> void:
\tvar label := get_node_or_null("Title") as Label
\tif label == null:
\t\tpush_warning("Add a Label child named Title")
\telse:
\t\tlabel.text = "Editor check passed"`,
  },
  G19: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Create a new scene from empty for a hallway. Use a `Node2D` root named `Hallway`, add a `ColorRect` child named `Floor`, save it as `hallway.tscn`, and set it as the main scene. Attach a script that adds a second child named `Torch` in `_ready()` and prints the child count and each child's name. Run it with F5.",
    why: "The scene has a clear root, one saved visible child and one child created at runtime. `get_child_count()` is 2 after `add_child(torch)`, and the saved `.tscn` is set as the main scene so F5 opens it instead of a blank window.",
    sample: `extends Node2D

func _ready() -> void:
\tvar torch := ColorRect.new()
\ttorch.name = "Torch"
\ttorch.position = Vector2(40, 20)
\ttorch.size = Vector2(16, 16)
\tadd_child(torch)
\tprint("Children: ", get_child_count())
\tfor child in get_children():
\t\tprint("- ", child.name)`,
  },
  G20: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write `player_status.gd` from scratch with typed variables for `player_name` (String), `level` (int), `health` (float) and `coins` (int). Give each a starting value. Then add 15 coins, lose 30.0 health and raise the level by 1. Print each variable before and after the changes with clear labels.",
    why: "Typed declarations match the data: text uses String, whole numbers use int and health uses float with a decimal. Each change uses assignment (`+=`, `-=`) and the script prints the values before and after so you can check the result in the Output panel.",
    sample: `extends Node

var player_name: String = "Nova"
var level: int = 2
var health: float = 100.0
var coins: int = 10

func _ready() -> void:
\tprint(player_name, " Lv ", level, " HP ", health, " coins ", coins)
\tcoins += 15
\thealth -= 30.0
\tlevel += 1
\tprint(player_name, " Lv ", level, " HP ", health, " coins ", coins)`,
  },
  G21: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Create `rules.gd` with constants `MAX_HEALTH = 100`, `START_LIVES = 3` and `GRAVITY = 1400.0`. Add variables `health`, `lives` and `fall_speed` that start from those constants, change the variables during `_ready()`, and print them to show that the constants stay fixed. Do not try to reassign a constant.",
    why: "`const` values are written once in the script and cannot change at runtime. Copying them into `var` values lets the game change health, lives and fall speed while the rules stay fixed. The script must not assign to a constant, or Godot stops with a parser error.",
    sample: `extends Node

const MAX_HEALTH: int = 100
const START_LIVES: int = 3
const GRAVITY: float = 1400.0

var health: int = MAX_HEALTH
var lives: int = START_LIVES
var fall_speed: float = 0.0

func _ready() -> void:
\tfall_speed = GRAVITY
\thealth -= 25
\tlives -= 1
\tprint("Health ", health, " / ", MAX_HEALTH)
\tprint("Lives ", lives, " / ", START_LIVES)
\tprint("Fall speed ", fall_speed, " from gravity ", GRAVITY)`,
  },
  G22: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write a hit-report script with a function `hit_total(base: int, bonus: int) -> int` that returns the sum. Print a three-line trace using format strings: the base, the bonus and the final total. First print the total only after the function returns, and explain why printing before the calculation would show the wrong value.",
    why: "The trace shows the inputs before the call and the return value after it. Format placeholders such as `%d` for whole numbers and `%s` for text keep each line readable. Printing the total after assigning the return value shows the real result.",
    sample: `extends Node

func _ready() -> void:
\tvar base: int = 12
\tvar bonus: int = 8
\tprint("Base: %d | Bonus: %d" % [base, bonus])
\tvar total: int = hit_total(base, bonus)
\tprint("Total: %d" % total)

func hit_total(base: int, bonus: int) -> int:
\treturn base + bonus`,
  },
  G23: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write a round script with three named functions: `start_round()`, `announce_level()` and `finish_round()`. Call `announce_level()` twice from `start_round()`, and call `finish_round()` from `_ready()` after `start_round()`. Each function must do one clear job and print one line.",
    why: "Each `func` groups one small job and is called by name with parentheses. Calling `announce_level()` twice shows reuse: the same code runs again without being copied. The order of the calls controls the output.",
    sample: `extends Node

func _ready() -> void:
\tstart_round()
\tfinish_round()

func start_round() -> void:
\tprint("Round started")
\tannounce_level()
\tannounce_level()

func announce_level() -> void:
\tprint("Level ready")

func finish_round() -> void:
\tprint("Round complete")`,
  },
  G24: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write a function `describe_player(player_name: String, health: int, shield: int = 0) -> void` that prints one line with all three values. Call it three ways: with two arguments, with three arguments, and with a different name. Explain in a comment which values are arguments and which names are parameters.",
    why: "The names inside the function header are parameters and the values passed in each call are arguments. The default value `shield = 0` lets a call leave out the third argument. Each call must print one clean line with the right values.",
    sample: `extends Node

func _ready() -> void:
\tdescribe_player("Nova", 100)
\tdescribe_player("Nova", 70, 1)
\tdescribe_player("Ravi", 45, 2)

# Parameters: player_name, health, shield. Arguments: "Nova", 100, 70, 1, and so on.
func describe_player(player_name: String, health: int, shield: int = 0) -> void:
\tprint("%s | HP %d | Shield %d" % [player_name, health, shield])`,
  },
  G25: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write `coins_to_points(coins: int) -> int` returning `coins * 15`, and `is_bonus_round(points: int) -> bool` returning true when points are at least 150. Call both from `_ready()`, add 5 to the returned points, print the final number, and print whether the round is a bonus round. Do not print inside the functions.",
    why: "A function with `-> int` or `-> bool` must return a value of that type. Because the functions return values, the caller can store them in variables, add 5 and pass the result into another function. Only `_ready()` prints the result.",
    sample: `extends Node

func _ready() -> void:
\tvar points: int = coins_to_points(10)
\tpoints += 5
\tprint("Points: ", points)
\tprint("Bonus round: ", is_bonus_round(points))

func coins_to_points(coins: int) -> int:
\treturn coins * 15

func is_bonus_round(points: int) -> bool:
\treturn points >= 150`,
  },
  G26: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write `rank_for(score: int) -> String` with an if / elif / else chain that returns `Gold` for 100 or more, `Silver` for 60 or more, `Bronze` for 25 or more, and `Try again` for anything lower. Test scores 120, 80, 45 and 0 in `_ready()` and print each result.",
    why: "The tests run from the highest threshold down, and each branch returns its own result. Only one branch runs for each call. All four test scores give the expected rank and the script prints four labelled lines.",
    sample: `extends Node

func _ready() -> void:
\tfor score in [120, 80, 45, 0]:
\t\tprint(score, " -> ", rank_for(score))

func rank_for(score: int) -> String:
\tif score >= 100:
\t\treturn "Gold"
\telif score >= 60:
\t\treturn "Silver"
\telif score >= 25:
\t\treturn "Bronze"
\telse:
\t\treturn "Try again"`,
  },
  G27: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write a script that uses a `for` loop with `range(2, 21, 2)` to add the even numbers from 2 to 20 and print the sum. Then use a `while` loop to print a countdown from 5 to 1, followed by `Liftoff!`. Make sure the while loop changes its counter so it can never run forever.",
    why: "The `for` loop visits 10 even numbers and stops by itself, so the sum is 110. The `while` loop checks `timer > 0` and subtracts 1 inside the body each pass. After 1 is printed the test becomes false, so the loop ends and `Liftoff!` prints once.",
    sample: `extends Node

func _ready() -> void:
\tvar total: int = 0
\tfor number in range(2, 21, 2):
\t\ttotal += number
\tprint("Even sum: ", total)

\tvar timer: int = 5
\twhile timer > 0:
\t\tprint(timer)
\t\ttimer -= 1
\tprint("Liftoff!")`,
  },
  G28: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Create a typed inventory `var backpack: Array[String] = [\"potion\", \"key\"]`. Use `insert(1, \"map\")` to put a map in slot 1, `append(\"rope\")` to add rope, and `erase(\"potion\")` to remove the potion. Print the size, whether `has(\"key\")` is true, and every item with its index using a `for` loop over `size()`.",
    why: "`insert` puts an item at a chosen index and moves the others along, `append` adds to the end and `erase` removes the first matching value. The final array is `[\"map\", \"key\", \"rope\"]` with size 3, `has(\"key\")` is true, and the loop prints each valid index without going out of bounds.",
    sample: `extends Node

func _ready() -> void:
\tvar backpack: Array[String] = ["potion", "key"]
\tbackpack.insert(1, "map")
\tbackpack.append("rope")
\tbackpack.erase("potion")
\tprint("Size: ", backpack.size())
\tprint("Has key: ", backpack.has("key"))
\tfor index in backpack.size():
\t\tprint(index, ": ", backpack[index])`,
  },
  G29: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Create a dictionary `hero = {\"name\": \"Nova\", \"health\": 80, \"coins\": 5}`. Lower health by 20, add a `\"shield\"` key with value 1, and read `\"mana\"` with `get(\"mana\", 0)` so a missing key does not crash. Print a tidy line for every key and value with a loop, then print the mana fallback.",
    why: "A dictionary stores values under named keys. Assigning to a new key adds it, and `get(key, fallback)` returns the fallback when the key is missing. The loop visits every key and reads the value by key, so the report includes name, health, coins and shield.",
    sample: `extends Node

func _ready() -> void:
\tvar hero: Dictionary = {"name": "Nova", "health": 80, "coins": 5}
\thero["health"] -= 20
\thero["shield"] = 1
\tfor key in hero:
\t\tprint("%s: %s" % [key, hero[key]])
\tprint("Mana fallback: ", hero.get("mana", 0))`,
  },
  G30: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Attach a script to a `Node2D` that prints `Ready` once in `_ready()`, moves right 120 pixels per second in `_physics_process(delta)` using `delta`, and prints `Pulse` once every 0.5 seconds in `_process(delta)` using an elapsed-time variable. Run it for about two seconds.",
    why: "`_ready()` runs once when the node enters the tree. Movement multiplies speed by `delta` so the distance per second stays the same on slower or faster computers. The pulse adds `delta` to an accumulator and resets it when it reaches 0.5, so `Pulse` prints about four times in two seconds.",
    sample: `extends Node2D

var elapsed: float = 0.0
const SPEED: float = 120.0

func _ready() -> void:
\tprint("Ready")

func _physics_process(delta: float) -> void:
\tposition.x += SPEED * delta

func _process(delta: float) -> void:
\telapsed += delta
\tif elapsed >= 0.5:
\t\telapsed -= 0.5
\t\tprint("Pulse")`,
  },
  G31: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write a `Node2D` script that sets `var direction := Vector2(1, -1).normalized()` and `var speed: float = 180.0`. In `_ready()` print the direction's x and y parts and its length. In `_process(delta)` move the node by `direction * speed * delta`, then add a second vector `Vector2(40, 40)` to its position when the `ui_accept` action is just pressed.",
    why: "`normalized()` keeps the diagonal direction at length 1, so moving at 180 pixels per second is not faster than moving straight. Reading `.x` and `.y` gives the two parts. The jump adds the same offset in x and y once per press because `is_action_just_pressed` is true only on the first frame.",
    sample: `extends Node2D

var direction := Vector2(1, -1).normalized()
var speed: float = 180.0

func _ready() -> void:
\tprint("Direction: x=", direction.x, " y=", direction.y, " length=", direction.length())

func _process(delta: float) -> void:
\tposition += direction * speed * delta
\tif Input.is_action_just_pressed("ui_accept"):
\t\tposition += Vector2(40, 40)`,
  },
  G32: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Create Input Map actions `move_left`, `move_right` and `dash` in Project Settings. Write a script that reads `Input.get_axis(\"move_left\", \"move_right\")` in `_process`, prints `Moving: <value>` only while the axis is not zero, and counts each `dash` press with `is_action_just_pressed`. Print the dash count after each press.",
    why: "`Input.get_axis` returns -1 when only the left action is held, 1 for right and 0 when neither or both are held. `is_action_just_pressed` fires once on the first frame of a press, so holding the key does not add many dashes. Action names match the Input Map exactly, with no spaces in the names.",
    sample: `extends Node

var dash_count: int = 0

func _process(_delta: float) -> void:
\tvar axis: float = Input.get_axis("move_left", "move_right")
\tif axis != 0.0:
\t\tprint("Moving: ", axis)
\tif Input.is_action_just_pressed("dash"):
\t\tdash_count += 1
\t\tprint("Dashes: ", dash_count)`,
  },
  G33: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write a spawner script with `@export var crate_scene: PackedScene` (the crate scene root is `Node2D`). In `_ready()`, guard against an empty slot, then spawn four independent crates at x positions 64, 160, 256 and 352 on y = 200. Add each with `add_child()`, print the child count, then remove the first crate with `queue_free()`, wait one process frame, and print the remaining count.",
    why: "Each `instantiate()` call makes an independent copy, so moving one crate does not move the others. The empty-scene guard prevents an error before you assign the PackedScene in the Inspector. `queue_free()` removes the node at the end of the frame, so waiting for `process_frame` lets the final count show 3.",
    sample: `extends Node2D

@export var crate_scene: PackedScene

func _ready() -> void:
\tif crate_scene == null:
\t\tpush_warning("Assign a crate scene in the Inspector")
\t\treturn
\tfor i in 4:
\t\tvar crate := crate_scene.instantiate() as Node2D
\t\tcrate.position = Vector2(64 + i * 96, 200)
\t\tadd_child(crate)
\tprint("Crates: ", get_child_count())
\tget_child(0).queue_free()
\tawait get_tree().process_frame
\tprint("Remaining: ", get_child_count())`,
  },
  G34: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write a pickup spawner with `@export var pickup_scene: PackedScene` (the pickup scene root is `Node2D`). Spawn five pickups at random positions inside the rectangle x 80 to 1120 and y 120 to 600 using `randf_range()`. Then test `randf() < 0.2` once to decide if a rare drop appears and print the result. Include a guard for an empty scene slot and print each spawn position.",
    why: "`randf_range(min, max)` returns a random decimal number inside the range, so swapping the limits or using reversed bounds causes errors or a narrow strip. The chance test is true about 20% of the time, but any single run can be true or false. Each pickup is an independent scene instance.",
    sample: `extends Node2D

@export var pickup_scene: PackedScene

func _ready() -> void:
\tif pickup_scene == null:
\t\tpush_warning("Assign a pickup scene in the Inspector")
\t\treturn
\tfor i in 5:
\t\tvar pickup := pickup_scene.instantiate() as Node2D
\t\tpickup.position = Vector2(randf_range(80.0, 1120.0), randf_range(120.0, 600.0))
\t\tadd_child(pickup)
\t\tprint("Spawn ", i, " at ", pickup.position)
\tprint("Rare drop: ", randf() < 0.2)`,
  },
  G35: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Build a character with an `AnimatedSprite2D` using `idle`, `run` and `hurt` animations in SpriteFrames (`hurt` is one-shot). Write a script that plays `run` while `ui_left` or `ui_right` is held, flips with `flip_h` for left, and returns to `idle` otherwise. Add a `take_hit()` function that plays `hurt` and returns to `idle` when `animation_finished` fires.",
    why: "Animation names passed to `play()` must match the SpriteFrames names exactly. `flip_h = true` mirrors the sprite for left movement. The `hurt` animation is marked one-shot and the `animation_finished` handler restores control after it ends, so movement does not interrupt the hit pose early.",
    sample: `extends Node2D

@onready var anim: AnimatedSprite2D = $AnimatedSprite2D
var hurt: bool = false

func _ready() -> void:
\tanim.animation_finished.connect(_on_animation_finished)
\tanim.play("idle")

func _process(_delta: float) -> void:
\tif hurt:
\t\treturn
\tvar left := Input.is_action_pressed("ui_left")
\tvar right := Input.is_action_pressed("ui_right")
\tif left or right:
\t\tanim.flip_h = left
\t\tanim.play("run")
\telse:
\t\tanim.play("idle")

func take_hit() -> void:
\thurt = true
\tanim.play("hurt")

func _on_animation_finished() -> void:
\tif anim.animation == "hurt":
\t\thurt = false
\t\tanim.play("idle")`,
  },
  G36: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Create a `Node2D` scene with two `Sprite2D` children: `Shadow` behind and `Hero` in front. Set `Shadow` to `z_index = -1` and alpha 0.5 in code. Write a script on the root that flips `Hero.flip_h` for left and right and `flip_v` for up and down with the arrow actions, sets `Hero.z_index = 2`, and adds `flash()` using `create_tween()` to fade `modulate` back to white over 0.25 seconds.",
    why: "`flip_h` and `flip_v` mirror the texture without changing the node's position or scale. `z_index` controls drawing order, so 2 draws in front and -1 draws behind. The tween moves the modulate color back to white over time instead of changing it in one frame.",
    sample: `extends Node2D

@onready var shadow: Sprite2D = $Shadow
@onready var hero: Sprite2D = $Hero

func _ready() -> void:
\tshadow.z_index = -1
\tshadow.modulate.a = 0.5
\thero.z_index = 2

func _process(_delta: float) -> void:
\tif Input.is_action_pressed("ui_left"):
\t\thero.flip_h = true
\telif Input.is_action_pressed("ui_right"):
\t\thero.flip_h = false
\tif Input.is_action_pressed("ui_up"):
\t\thero.flip_v = true
\telif Input.is_action_pressed("ui_down"):
\t\thero.flip_v = false

func flash() -> void:
\thero.modulate = Color(2.0, 0.4, 0.4)
\tvar tween := create_tween()
\ttween.tween_property(hero, "modulate", Color.WHITE, 0.25)`,
  },
  G37: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Create a `Camera2D` scene and write its setup in `_ready()`. Enable position smoothing with speed 6.0, set limits to a 1280 by 720 room (left 0, top 0, right 1280, bottom 720), set zoom to (1.5, 1.5), and make it the active camera. Test by moving a parent player near each edge and say what the limits stop.",
    why: "The left and top limits stop the view from showing space outside the room on those sides, and the right and bottom limits do the same at the far edges. Position smoothing makes the camera catch up smoothly instead of snapping every frame. `make_current()` makes this camera the active one.",
    sample: `extends Camera2D

func _ready() -> void:
\tposition_smoothing_enabled = true
\tposition_smoothing_speed = 6.0
\tlimit_left = 0
\tlimit_top = 0
\tlimit_right = 1280
\tlimit_bottom = 720
\tzoom = Vector2(1.5, 1.5)
\tmake_current()

# The limits stop the camera view from moving past the edges of the 1280 x 720 room.`,
  },
  G38: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Build a `CanvasLayer` UI with a `MarginContainer`, a `VBoxContainer`, a `Label` named `%ScoreLabel` and a `Button` named `%BonusButton` (mark both as Unique Names). Write a script that adds 5 points per press, caps the score at 30, updates the label as `Score: n / 30`, and disables the button once the score reaches 30. Connect `pressed` in code.",
    why: "The score is stored in a variable and the label is only a display. `min(score + 5, 30)` keeps the value at or below the cap, and `bonus_button.disabled = score >= 30` stops further presses. Connecting `pressed` in `_ready()` with the exact handler name makes the button work, and containers keep the layout tidy when the window resizes.",
    sample: `extends CanvasLayer

@onready var score_label: Label = %ScoreLabel
@onready var bonus_button: Button = %BonusButton
var score: int = 0

func _ready() -> void:
\tbonus_button.pressed.connect(_on_bonus_pressed)
\t_refresh()

func _on_bonus_pressed() -> void:
\tscore = min(score + 5, 30)
\tbonus_button.disabled = score >= 30
\t_refresh()

func _refresh() -> void:
\tscore_label.text = "Score: %d / 30" % score`,
  },
  G39: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write a `Health` script that extends `Node` with `@export var max_health: int = 3`, signals `health_changed(current: int, maximum: int)` and `died`, and functions `damage(amount: int)` and `heal(amount: int)`. Clamp health between 0 and `max_health`, ignore non-positive amounts, emit `health_changed` after every real change, and emit `died` exactly once when health reaches 0.",
    why: "Health starts at `max_health`, `max(health - amount, 0)` and `min(health + amount, max_health)` keep it inside the valid range, and early returns ignore zero or negative amounts. The `died` guard `health <= 0` stops later damage from emitting it twice. Other nodes listen to the signals, so the Health node does not touch any Label directly.",
    sample: `extends Node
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
\thealth = max(health - amount, 0)
\thealth_changed.emit(health, max_health)
\tif health == 0:
\t\tdied.emit()

func heal(amount: int) -> void:
\tif amount <= 0 or health <= 0:
\t\treturn
\thealth = min(health + amount, max_health)
\thealth_changed.emit(health, max_health)`,
  },
  G40: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write a collectible gem script that extends `Area2D` with `signal collected(points: int)`, `@export var points: int = 5` and a `_ready()` that connects `body_entered`. The handler must ignore bodies that are not in the `player` group, emit `collected(points)` for the player, and then call `queue_free()`. Add the player to the `player` group in your test scene and connect the signal to print the score.",
    why: "Checking `is_in_group(\"player\")` stops walls and other bodies from collecting the gem. Emitting before `queue_free()` lets the level add the points while the gem still exists. `queue_free()` removes the node safely at the end of the frame, so the gem cannot be collected twice.",
    sample: `extends Area2D
signal collected(points: int)

@export var points: int = 5

func _ready() -> void:
\tbody_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
\tif not body.is_in_group("player"):
\t\treturn
\tcollected.emit(points)
\tqueue_free()`,
  },
  G41: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write an enemy script that extends `CharacterBody2D` and patrols around its starting x position between `patrol_distance` pixels each way, then chases a node in the `player` group when it is within `chase_range`. Use `@export` values for `speed`, `patrol_distance` and `chase_range`, move with `velocity` and `move_and_slide()` in `_physics_process`, and flip direction at each patrol limit.",
    why: "The enemy remembers its home position in `_ready()`, flips direction when it goes past the limit on either side, and uses `move_and_slide()` so collisions work. In chase mode, the vector to the player is normalized before multiplying by speed, so the enemy is not faster on diagonals. No player in the group leaves it patrolling safely.",
    sample: `extends CharacterBody2D

@export var speed: float = 80.0
@export var patrol_distance: float = 96.0
@export var chase_range: float = 180.0

var home: Vector2
var direction: int = 1

func _ready() -> void:
\thome = global_position

func _physics_process(_delta: float) -> void:
\tvar player = get_tree().get_first_node_in_group("player")
\tif player and global_position.distance_to(player.global_position) <= chase_range:
\t\tvar to_player: Vector2 = player.global_position - global_position
\t\tvelocity = to_player.normalized() * speed
\telse:
\t\tif global_position.x > home.x + patrol_distance:
\t\t\tdirection = -1
\t\telif global_position.x < home.x - patrol_distance:
\t\t\tdirection = 1
\t\tvelocity = Vector2(direction * speed, 0.0)
\tmove_and_slide()`,
  },
  G42: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write a player script that extends `CharacterBody2D` with `@export var max_health: int = 3`, a `health` variable, a `hurt(amount: int)` function and a `game_over` signal. A hit must do nothing while invulnerable, must stop the player at 0 health and emit `game_over`, and must start a 1-second invulnerability window after a surviving hit using `get_tree().create_timer(1.0)`. Add `restart()` that unpauses the tree and reloads the current scene.",
    why: "The invulnerable flag ignores repeated hits inside the window, and the timer callback clears it after one second. Emitting `game_over` when health reaches 0 lets the UI show the panel and pause the game. `restart()` unpauses first, then calls `reload_current_scene()`, so the new scene runs normally.",
    sample: `extends CharacterBody2D
signal game_over

@export var max_health: int = 3
var health: int = 3
var invulnerable: bool = false

func _ready() -> void:
\thealth = max_health

func hurt(amount: int) -> void:
\tif invulnerable or health <= 0:
\t\treturn
\thealth = max(health - amount, 0)
\tif health == 0:
\t\tgame_over.emit()
\t\treturn
\tinvulnerable = true
\tget_tree().create_timer(1.0).timeout.connect(_end_invulnerability)

func _end_invulnerability() -> void:
\tinvulnerable = false

func restart() -> void:
\tget_tree().paused = false
\tget_tree().reload_current_scene()`,
  },
  G43: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write a menu transition script on a `Control` root with a `ColorRect` named `%Fade` and a `Button` named `%StartButton`. The project must already have an autoload singleton named `GameState` (script `game_state.gd`) with `var selected_level: int = 1`. Start with the fade fully transparent and ignoring the mouse. When Start is pressed, disable the button, tween the fade alpha to 1.0 over 0.4 seconds, wait for the tween to finish with `await`, set `GameState.selected_level = 2`, and change to `res://scenes/game.tscn` using `change_scene_to_file()`.",
    why: "The tween fades the overlay smoothly, and `await tween.finished` waits for it before the scene changes. Without the wait, the scene leaves before the fade is visible. The path must start with `res://` and match the real file name. Add the `GameState` autoload in Project Settings > Globals (Autoload) first; it keeps only small shared data such as the chosen level.",
    sample: `# game_state.gd (registered as the GameState autoload in Project Settings > Autoload):
# extends Node
# var selected_level: int = 1

# menu.gd (on the Control root)
extends Control

@onready var fade: ColorRect = %Fade
@onready var start_button: Button = %StartButton

func _ready() -> void:
\tfade.modulate.a = 0.0
\tfade.mouse_filter = Control.MOUSE_FILTER_IGNORE
\tstart_button.pressed.connect(_on_start_pressed)

func _on_start_pressed() -> void:
\tstart_button.disabled = true
\tvar tween := create_tween()
\ttween.tween_property(fade, "modulate:a", 1.0, 0.4)
\tawait tween.finished
\tGameState.selected_level = 2
\tget_tree().change_scene_to_file("res://scenes/game.tscn")`,
  },
  G44: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Write an `ItemData` custom Resource with `class_name ItemData`, `display_name`, `value` and `tint` export fields, plus a method `duplicate_with_value(new_value: int) -> ItemData` that copies the resource with `duplicate()`, changes the copy's value and returns it. Save two `.tres` files (potion value 2, key value 0), write a pickup script with `@export var data: ItemData` that prints the name and the copied value 99 in `_ready()`, and assign potion.tres in the Inspector.",
    why: "A custom Resource holds shared data that you can edit in the Inspector and reuse in many scenes. `duplicate()` makes a separate copy, so changing `value` on the copy does not change the saved `.tres` file. The pickup script only reads `data`, so the same scene works with potion.tres or key.tres without new code.",
    sample: `# item_data.gd
class_name ItemData
extends Resource
@export var display_name: String = "Item"
@export var value: int = 1
@export var tint: Color = Color.WHITE

func duplicate_with_value(new_value: int) -> ItemData:
\tvar copy := duplicate() as ItemData
\tcopy.value = new_value
\treturn copy

# pickup.gd
extends Area2D
@export var data: ItemData

func _ready() -> void:
\tif data == null:
\t\tpush_warning("Assign a .tres resource in the Inspector")
\t\treturn
\tprint(data.display_name, " normal=", data.value, " copied=", data.duplicate_with_value(99).value)`,
  },
  G45: {
    type: "create",
    options: [],
    answer: -1,
    prompt: "Create `debug_demo.gd` on a `Node` with a `names` array `[\"Ada\", \"Grace\"]`, a `max_health = 3` variable and a search for a `Label` named `ScoreLabel`. First write these two bugs: read `names[2]` and use `get_node(\"Lable\")`. Run the scene, read the Output and Debugger, set a breakpoint, then fix both bugs with an index that exists and `get_node_or_null(\"ScoreLabel\")` plus a null warning. Explain each fix in one line.",
    why: "The array has indexes 0 and 1, so `names[1]` is valid and `names[2]` is out of bounds. `get_node_or_null` returns null instead of crashing when the node name is missing, and a null check with `push_warning` reports the real problem. A breakpoint stops the run so you can inspect values before the next line executes.",
    sample: `extends Node

@export var max_health: int = 3

func _ready() -> void:
\tvar names: Array[String] = ["Ada", "Grace"]
\tprint(names[1])
\tvar label := get_node_or_null("ScoreLabel") as Label
\tif label == null:
\t\tpush_warning("Add a Label child named ScoreLabel")
\telse:
\t\tlabel.text = "Health: %d" % max_health`,
  },
};
