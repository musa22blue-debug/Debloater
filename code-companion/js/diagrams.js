// Concept diagrams shown at the top of each lesson. They are built from
// responsive HTML and CSS (no fixed canvas), so they wrap cleanly on phones,
// follow the paper-and-ink theme and work offline with no downloads.

const esc = (value) => String(value == null ? "" : value)
  .replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

const code = (text) => `<code class="dgm-code">${esc(text)}</code>`;
const card = (inner, cls = "") => `<div class="dgm-card ${cls}">${inner}</div>`;
const arrow = (label = "") => `<div class="dgm-arrow" aria-hidden="true">${label ? `<span>${esc(label)}</span>` : ""}<i></i></div>`;
const down = (label = "") => `<div class="dgm-down" aria-hidden="true">${label ? `<span>${esc(label)}</span>` : ""}<i></i></div>`;
const pill = (text, cls = "") => `<span class="dgm-pill ${cls}">${esc(text)}</span>`;
const note = (text) => `<span class="dgm-note">${esc(text)}</span>`;
const label = (text) => `<span class="dgm-label">${esc(text)}</span>`;
const row = (inner, cls = "") => `<div class="dgm-row ${cls}">${inner}</div>`;
const col = (inner, cls = "") => `<div class="dgm-col ${cls}">${inner}</div>`;
const stack = (inner, cls = "") => `<div class="dgm-stack ${cls}">${inner}</div>`;
const root = (inner, cls = "") => `<div class="dgm ${cls}">${inner}</div>`;

const DIAGRAMS = {
  program: {
    title: "How Python runs a program",
    caption: "Python reads the file from top to bottom. Each statement runs in order and can change what the next line sees.",
    html: root(`
      ${card(`${label("Your file")}${code('print("Hello")')}${code('name = "Mia"')}${code("print(name)")}${note("top to bottom")}`, "soft")}
      ${arrow("runs")}
      ${card(`${label("Python")}${note("reads one line")}${note("runs it")}${note("moves on")}`, "box")}
      ${arrow("prints")}
      ${card(`${label("Output")}${code("Hello")}${code("Mia")}`, "good")}
    `, "dgm-flow"),
  },
  error: {
    title: "How to read an error",
    caption: "Read the last line first: the error type and message. Then find the line number above it. The fix is usually on that line.",
    html: root(`
      ${card(`${label("Traceback")}${code('File "main.py", line 3')}${code("print(total / count)")}${code("ZeroDivisionError:")}${code("division by zero")}`, "soft dgm-trace")}
      ${col(`
        ${card(`${pill("1", "accent")} ${label("Line number")}${note("where it broke")}`, "box")}
        ${card(`${pill("2", "accent")} ${label("Error type")}${note("what kind of problem")}`, "box")}
        ${card(`${pill("3", "warm")} ${label("Message")}${note("the exact reason")}`, "warm")}
      `, "dgm-steps")}
    `, "dgm-split"),
  },
  memory: {
    title: "Variables are labels on values",
    caption: "A variable is a name that points to a value. Reassigning it moves the label to the new value; the old value is gone unless another name still points to it.",
    html: root(`
      ${col(`
        ${row(`${card(code("age"), "box")}${arrow()}${card(code("15"), "soft")}`, "dgm-pair")}
        ${row(`${card(code("name"), "box")}${arrow()}${card(code('"Mia"'), "soft")}`, "dgm-pair")}
      `, "dgm-grow")}
      ${card(`${label("Reassignment")}${code("age = 14")}${down("moves the label")}${code("age = 15")}${note("The name now points at 15.")}`, "accent")}
    `, "dgm-split"),
  },
  types: {
    title: "Four basic types",
    caption: "Every value has a type. The type decides what you can do with it and how print shows it.",
    html: root(`
      ${card(`${label("int")}${code("12")}${note("whole number")}`, "soft")}
      ${card(`${label("float")}${code("3.5")}${note("decimal")}`, "box")}
      ${card(`${label("str")}${code('"hi"')}${note("text")}`, "soft")}
      ${card(`${label("bool")}${code("True")}${note("true or false")}`, "warm")}
    `, "dgm-grid four"),
  },
  text: {
    title: "Strings are indexed",
    caption: "Indexing gets one character; slicing gets a new string. The start index is included and the stop index is not.",
    html: root(`
      ${card(`${label('word = "PYTHON"')}
        <div class="dgm-chars">
          ${["P", "Y", "T", "H", "O", "N"].map((ch, i) => `<div class="dgm-char ${i < 3 ? "on" : ""}"><span class="dgm-idx">${i}</span><b>${ch}</b><span class="dgm-idx neg">${i - 6}</span></div>`).join("")}
        </div>`, "soft")}
      ${row(`${card(`${label("Slice")}${code("word[0:3]")}`, "box")}${arrow()}${card(`${code('"PYT"')}${note("start at 0, stop before 3")}`, "good")}`, "dgm-pair")}
    `, "dgm-stack"),
  },
  input: {
    title: "input() gives text — convert it",
    caption: "input() always returns a string. Convert it with int() or float() before doing maths, or Python joins text instead of adding numbers.",
    html: root(`
      ${card(`${label("User types")}${code("25")}`, "soft")}
      ${arrow("input()")}
      ${card(`${label("String")}${code('"25"')}${note("text, not a number")}`, "warm")}
      ${arrow("int()")}
      ${card(`${label("Number")}${code("25")}${note("ready for maths")}`, "good")}
    `, "dgm-flow"),
  },
  branch: {
    title: "A branch picks one path",
    caption: "Python checks the condition once. Only the matching branch runs; the other path is skipped.",
    html: root(`
      ${card(`${label("Condition")}${code("if score >= 50:")}`, "box")}
      ${down()}
      ${row(`
        ${card(`${label("True")}${code('print("Pass")')}${note("this path runs")}`, "good")}
        ${card(`${label("False")}${code('print("Try again")')}${note("else path runs")}`, "warm")}
      `, "dgm-two")}
    `, "dgm-stack center"),
  },
  loop: {
    title: "A loop repeats the body",
    caption: "A for loop takes each item in turn, runs the body, then moves to the next item. When the items run out, the loop ends.",
    html: root(`
      ${card(`${label("Items")}${row(`${pill("1")}${pill("2")}${pill("3")}`, "dgm-pills")}`, "soft")}
      ${arrow("next item")}
      ${card(`${label("Loop body")}${code("print(n * n)")}${note("runs once per item")}`, "box")}
      ${arrow("repeat")}
      ${card(`${label("Done")}${code("1 4 9")}${note("after the last item")}`, "good")}
    `, "dgm-flow"),
  },
  list: {
    title: "A list keeps order",
    caption: "A list stores items in a row. Each item has an index starting at 0, and you can add, remove or replace items.",
    html: root(`
      ${card(`${label("scores = [90, 75, 88]")}
        <div class="dgm-chars">
          ${[["0", "90"], ["1", "75"], ["2", "88"]].map(([i, value]) => `<div class="dgm-char"><span class="dgm-idx">${i}</span><b>${value}</b></div>`).join("")}
        </div>`, "soft")}
      ${row(`${card(`${label("Index")}${code("scores[0]")}${arrow()}${code("90")}`, "box")}${card(`${label("Add")}${code("scores.append(100)")}${note("goes at the end")}`, "good")}`, "dgm-two")}
    `, "dgm-stack"),
  },
  map: {
    title: "A dictionary maps keys to values",
    caption: "A dictionary looks up a value by its key. The key must be unique; the value can be anything.",
    html: root(`
      ${col(`
        ${row(`${card(code('"Mia"'), "box")}${arrow()}${card(code("14"), "soft")}`, "dgm-pair")}
        ${row(`${card(code('"Leo"'), "box")}${arrow()}${card(code("12"), "soft")}`, "dgm-pair")}
        ${row(`${card(code('"Ava"'), "box")}${arrow()}${card(code("15"), "soft")}`, "dgm-pair")}
      `, "dgm-grow")}
      ${card(`${label("Lookup")}${code('ages["Mia"]')}${arrow()}${code("14")}${note("one key gives one value")}`, "accent")}
    `, "dgm-split"),
  },
  set: {
    title: "A set keeps unique items",
    caption: "A set removes duplicates automatically and answers membership questions quickly. It has no order and no indexes.",
    html: root(`
      ${card(`${label("List with repeats")}${row(`${pill("a")}${pill("b")}${pill("a")}${pill("c")}${pill("b")}`, "dgm-pills")}`, "warm")}
      ${arrow("set()")}
      ${card(`${label("Set")}${row(`${pill("a", "good")}${pill("b", "good")}${pill("c", "good")}`, "dgm-pills")}${note("each item appears once")}`, "good")}
      ${card(`${label("Check")}${code('"a" in seen')}${arrow()}${code("True")}`, "box")}
    `, "dgm-flow"),
  },
  pipeline: {
    title: "A pipeline transforms data step by step",
    caption: "Each step takes the output of the previous step. Small, single-purpose steps are easier to read and test than one huge expression.",
    html: root(`
      ${card(`${label("Start")}${code('"  Hello World  "')}`, "soft")}
      ${arrow("strip()")}
      ${card(`${label("Clean")}${code('"Hello World"')}`, "box")}
      ${arrow("lower()")}
      ${card(`${label("Normalise")}${code('"hello world"')}`, "box")}
      ${arrow("split()")}
      ${card(`${label("Result")}${code('["hello", "world"]')}`, "good")}
    `, "dgm-flow"),
  },
  function: {
    title: "A function takes input and returns a result",
    caption: "Define the function once, then call it whenever you need it. Arguments go in; the return value comes out.",
    html: root(`
      ${card(`${label("Call")}${code("area(3, 4)")}`, "soft")}
      ${arrow("arguments")}
      ${card(`${label("Function")}${code("def area(w, h):")}${code("    return w * h")}${note("w = 3, h = 4")}`, "box")}
      ${arrow("return")}
      ${card(`${label("Result")}${code("12")}`, "good")}
    `, "dgm-flow"),
  },
  scope: {
    title: "Scope decides where a name can be seen",
    caption: "Names made inside a function are local: they exist only while the function runs. Names outside are global and visible everywhere.",
    html: root(`
      ${card(`${label("Global scope")}${code("total = 0")}${note("visible inside and outside")}`, "soft")}
      ${down("function call")}
      ${card(`${label("Local scope")}${code("def add(n):")}${code("    temp = n + 1")}${code("    return temp")}${note("temp exists only here")}`, "box")}
      ${card(`${label("Outside again")}${code("print(temp)")}${note("NameError: temp is not defined")}`, "warm")}
    `, "dgm-stack center"),
  },
  file: {
    title: "Files: open, use, close",
    caption: "A with block opens the file and closes it for you, even if something goes wrong. Read or write inside the block.",
    html: root(`
      ${card(`${label("Open")}${code('with open("notes.txt", "r") as f:')}`, "box")}
      ${down()}
      ${card(`${label("Use")}${code("    text = f.read()")}${note("inside the block")}`, "soft")}
      ${down()}
      ${card(`${label("Close")}${code("print(text)")}${note("the file closes automatically")}`, "good")}
    `, "dgm-stack center"),
  },
  modules: {
    title: "Modules are files you import",
    caption: "A module is a Python file. import brings its names into your program so you do not have to rewrite them.",
    html: root(`
      ${card(`${label("Your file")}${code("import math")}${code("print(math.sqrt(16))")}`, "soft")}
      ${arrow("import")}
      ${card(`${label("math module")}${code("sqrt()")}${code("pi")}${note("ready-made tools")}`, "box")}
      ${arrow("returns")}
      ${card(`${label("Output")}${code("4.0")}`, "good")}
    `, "dgm-flow"),
  },
  class: {
    title: "A class is a blueprint for objects",
    caption: "The class describes the data and actions. Each object made from it has its own values but shares the same methods.",
    html: root(`
      ${card(`${label("Class (blueprint)")}${code("class Dog:")}${code("    def __init__(self, name):")}${code("        self.name = name")}${code("    def bark(self):")}${code('        return self.name + " says woof"')}`, "box")}
      ${down("make objects")}
      ${row(`
        ${card(`${label("Object 1")}${code('Dog("Mia")')}${note("name = Mia")}`, "soft")}
        ${card(`${label("Object 2")}${code('Dog("Leo")')}${note("name = Leo")}`, "soft")}
      `, "dgm-two")}
    `, "dgm-stack center"),
  },
  test: {
    title: "A test checks one expected result",
    caption: "Give a known input, call the function, and compare the result with what you expect. A failed test points to one small problem.",
    html: root(`
      ${card(`${label("Input")}${code("add(2, 3)")}`, "soft")}
      ${arrow("call")}
      ${card(`${label("Actual")}${code("5")}`, "box")}
      ${arrow("compare")}
      ${card(`${label("Expected")}${code("5")}${note("match = pass")}`, "good")}
    `, "dgm-flow"),
  },
  "godot-editor": {
    title: "The Godot editor has four main areas",
    caption: "The Scene tree lists nodes, the FileSystem lists project files, the viewport shows the game, and the Inspector edits the selected node.",
    html: root(`
      ${card(`${label("Scene tree")}${note("nodes in this scene")}${code("Main")}${code("  Player")}${code("  Coin")}`, "soft")}
      ${card(`${label("Viewport")}${note("see and run the game")}${pill("2D")} ${pill("Play")}`, "box")}
      ${card(`${label("FileSystem")}${note("project files")}${code("res://player.gd")}`, "soft")}
      ${card(`${label("Inspector")}${note("properties of the selected node")}${code("speed = 220")}`, "warm")}
    `, "dgm-grid four"),
  },
  "godot-tree": {
    title: "A scene is a tree of nodes",
    caption: "The root node holds its children. A node can use the nodes below it, and removing a parent removes its whole branch.",
    html: root(`
      ${card(`${label("Root")}${code("Main (Node2D)")}`, "box")}
      ${down()}
      ${row(`
        ${card(`${label("Child")}${code("Player")}${note("CharacterBody2D")}`, "soft")}
        ${card(`${label("Child")}${code("Coin")}${note("Area2D")}`, "soft")}
        ${card(`${label("Child")}${code("HUD")}${note("CanvasLayer")}`, "soft")}
      `, "dgm-three")}
      ${note("Children move, draw and free with their parent.")}
    `, "dgm-stack center"),
  },
  "game-loop": {
    title: "The game loop runs every frame",
    caption: "Godot calls _process(delta) many times a second. Move by speed times delta so the game feels the same on fast and slow computers.",
    html: root(`
      ${card(`${label("Every frame")}${code("_process(delta)")}`, "box")}
      ${arrow("read input")}
      ${card(`${label("Update")}${code("position += velocity * delta")}`, "soft")}
      ${arrow("draw")}
      ${card(`${label("Screen")}${note("new picture")}${note("about 60 times a second")}`, "good")}
    `, "dgm-flow"),
  },
  area: {
    title: "Area2D detects a touch, then a signal reacts",
    caption: "Areas detect overlap without blocking movement. The signal connects the overlap to the function that handles it.",
    html: root(`
      ${card(`${label("Player enters")}${code("Area2D")}`, "soft")}
      ${arrow("body_entered")}
      ${card(`${label("Signal")}${code("_on_area_body_entered(body)")}`, "box")}
      ${arrow("runs")}
      ${card(`${label("Reaction")}${code("coin.queue_free()")}${code("score += 1")}`, "good")}
    `, "dgm-flow"),
  },
  states: {
    title: "A state machine picks one behaviour at a time",
    caption: "The current state decides what the character does. A change of state switches to a different set of rules.",
    html: root(`
      ${row(`
        ${card(`${label("IDLE")}${note("stand still")}`, "soft")}
        ${arrow("move")}
        ${card(`${label("RUN")}${note("move + animate")}`, "box")}
        ${arrow("jump")}
        ${card(`${label("JUMP")}${note("rise, then fall")}`, "warm")}
      `, "dgm-three")}
      ${note("One state is active at a time. Transitions are explicit.")}
    `, "dgm-stack center"),
  },
  ship: {
    title: "From idea to a finished build",
    caption: "A finished project has a small scope, working features, a test run and a build you can share with someone.",
    html: root(`
      ${card(`${label("1 · Plan")}${note("one clear goal")}`, "soft")}
      ${arrow()}
      ${card(`${label("2 · Build")}${note("small steps")}`, "box")}
      ${arrow()}
      ${card(`${label("3 · Test")}${note("try to break it")}`, "box")}
      ${arrow()}
      ${card(`${label("4 · Ship")}${note("export and share")}`, "good")}
    `, "dgm-flow"),
  },
  "gd-project": {
    title: "A Godot project is more than one file",
    caption: "project.godot stores the project settings and main scene. Scenes, scripts and assets sit in folders beside it, and res:// points at the project folder.",
    html: root(`
      ${card(`${label("project.godot")}${note("settings + main scene")}`, "warm")}
      ${arrow("res://")}
      ${card(`${label("Scenes")}${code("main.tscn")}${note("node trees")}`, "box")}
      ${card(`${label("Scripts")}${code("player.gd")}${note("behaviour")}`, "soft")}
      ${card(`${label("Assets")}${note("sprites and sounds")}`, "soft")}
    `, "dgm-flow"),
  },
  "gd-script": {
    title: "A script gives a node new behaviour",
    caption: "A GDScript file starts with extends to name the node type it drives. Godot creates the node, calls _ready() once, then the script can change its properties and print output.",
    html: root(`
      ${card(`${label("Node")}${code("Node2D")}${note("in the scene tree")}`, "soft")}
      ${arrow("attach")}
      ${card(`${label("Script")}${code("extends Node2D")}${code("func _ready():")}${code('    print("Hello")')}`, "box")}
      ${arrow("runs")}
      ${card(`${label("Output")}${code("Hello")}${note("shown once at start")}`, "good")}
    `, "dgm-flow"),
  },
  "gd-output": {
    title: "print() writes a line to the Output panel",
    caption: "Each print() call adds one line at the bottom of the Output panel. Read the lines in order and compare them with what you expected to find where a value changes.",
    html: root(`
      ${card(`${label("Script")}${code("var health = 100")}${code('print("Health: ", health)')}`, "soft")}
      ${down("run the scene")}
      ${card(`${label("Output panel")}${code("Health: 100")}${note("new line for each print")}`, "box")}
      ${down("compare")}
      ${card(`${label("Expected")}${note("same line and value?")}${note("if not, check the line before")}`, "good")}
    `, "dgm-stack center"),
  },
  "gd-vectors": {
    title: "Vector2 stores x and y together",
    caption: "A Vector2 holds two numbers: x across and y down. Direction tells you where to go; velocity is that direction multiplied by speed.",
    html: root(`
      ${row(`
        ${card(`${label("Vector2")}${code("Vector2(1, 0)")}${note("x = 1, y = 0")}`, "soft")}
        ${arrow("direction")}
        ${card(`${label("Speed")}${code("speed = 200")}${note("units per second")}`, "box")}
      `, "dgm-two")}
      ${down("multiply")}
      ${card(`${label("Velocity")}${code("velocity = direction * speed")}${note("moves right at 200 units a second")}`, "good")}
    `, "dgm-stack center"),
  },
  "gd-input": {
    title: "Input actions turn keys into named moves",
    caption: "The Input Map connects keys and buttons to an action name. The script asks about the action, not the key, so players can remap controls later.",
    html: root(`
      ${card(`${label("Input Map")}${code("move_right")}${note("D and Right arrow")}`, "soft")}
      ${arrow("checks")}
      ${card(`${label("Script")}${code('Input.is_action_pressed("move_right")')}${note("true while held")}`, "box")}
      ${arrow("then")}
      ${card(`${label("Move")}${code("velocity.x = speed")}`, "good")}
    `, "dgm-flow"),
  },
  "gd-instancing": {
    title: "A scene can be copied many times",
    caption: "A PackedScene is saved scene data. instantiate() makes a fresh copy, and add_child() puts that copy into the running scene tree.",
    html: root(`
      ${card(`${label("Saved scene")}${code("coin.tscn")}${note("PackedScene")}`, "soft")}
      ${arrow("instantiate()")}
      ${card(`${label("Fresh copy")}${code("var coin = scene.instantiate()")}${note("not in the tree yet")}`, "box")}
      ${arrow("add_child()")}
      ${card(`${label("In the game")}${code("add_child(coin)")}${note("now visible and active")}`, "good")}
    `, "dgm-flow"),
  },
  "gd-random": {
    title: "Random numbers make spawning feel alive",
    caption: "randi_range() or randf_range() gives a new value inside the range you choose. Use that value for a spawn position, then instantiate a new scene.",
    html: root(`
      ${card(`${label("Choose a range")}${code("randf_range(40, 600)")}${note("min and max")}`, "soft")}
      ${arrow("gives")}
      ${card(`${label("Random value")}${code("x = 312.4")}`, "box")}
      ${arrow("use as position")}
      ${card(`${label("Spawn")}${code("enemy.position.x = x")}${note("each run differs")}`, "good")}
    `, "dgm-flow"),
  },
  "gd-timer": {
    title: "A Timer waits, then emits timeout",
    caption: "Set wait_time and start() the Timer. When the time runs out, Godot emits the timeout signal and the connected function runs once.",
    html: root(`
      ${card(`${label("Timer node")}${code("wait_time = 2.0")}${code("start()")}`, "soft")}
      ${arrow("waits 2 seconds")}
      ${card(`${label("Signal")}${code("timeout")}`, "box")}
      ${arrow("runs")}
      ${card(`${label("Action")}${code("spawn_next()")}${note("one delayed step")}`, "good")}
    `, "dgm-flow"),
  },
  "gd-animation": {
    title: "AnimatedSprite2D flips through frames",
    caption: "SpriteFrames lists the pictures in an animation such as run or jump. play() shows them in order, and looping repeats the cycle until you stop or change it.",
    html: root(`
      ${card(`${label("SpriteFrames")}${code("idle: 4 frames")}${code("run: 6 frames")}${code("jump: 3 frames")}`, "soft")}
      ${arrow("play()")}
      ${card(`${label("AnimatedSprite2D")}${code('sprite.play("run")')}${note("loops while moving")}`, "box")}
      ${arrow("draws")}
      ${card(`${label("On screen")}${note("fast flicker looks like motion")}`, "good")}
    `, "dgm-flow"),
  },
  "gd-sprite": {
    title: "Sprite2D draws one texture in the scene",
    caption: "Assign a texture image to Sprite2D.texture and Godot draws it at the node position. Move, rotate or scale the node to change how the picture appears.",
    html: root(`
      ${card(`${label("Texture file")}${code("res://player.png")}${note("imported image")}`, "soft")}
      ${arrow("assign to")}
      ${card(`${label("Sprite2D")}${code("texture = player.png")}${note("position, rotation, scale")}`, "box")}
      ${arrow("draws")}
      ${card(`${label("Viewport")}${note("image appears at the node position")}`, "good")}
    `, "dgm-flow"),
  },
  "gd-camera": {
    title: "Camera2D decides what part of the world you see",
    caption: "The active Camera2D centres the view on its position. Make it follow the player or move it directly; limits stop the view leaving the level.",
    html: root(`
      ${card(`${label("World")}${note("the whole level is bigger than the window")}`, "soft")}
      ${arrow("through")}
      ${card(`${label("Camera2D")}${code("position = player.position")}${note("zoom and limits")}`, "box")}
      ${arrow("shows")}
      ${card(`${label("Viewport")}${note("the part the player sees")}`, "good")}
    `, "dgm-flow"),
  },
  "gd-ui": {
    title: "UI nodes build a screen that stays on top",
    caption: "A CanvasLayer keeps controls above the game. Controls such as Button and Label sit inside containers, and a Button signal updates the Label.",
    html: root(`
      ${card(`${label("CanvasLayer")}${note("screen space above the game")}`, "soft")}
      ${arrow("holds")}
      ${card(`${label("Control + VBoxContainer")}${code("Button %AddButton")}${code("Label %CountLabel")}`, "box")}
      ${arrow("pressed signal")}
      ${card(`${label("Label updates")}${code("count_label.text = str(count)")}`, "good")}
    `, "dgm-flow"),
  },
  "gd-signal": {
    title: "A signal lets one node notify another",
    caption: "The source node emits a named signal with data. A connection points that signal to a receiver function, which updates the state or HUD without the nodes needing direct references.",
    html: root(`
      ${card(`${label("Source node")}${code("signal health_changed(current)")}${code("health_changed.emit(health)")}`, "soft")}
      ${arrow("connection")}
      ${card(`${label("Receiver function")}${code("func _on_health_changed(current):")}${code("    hud.update(current)")}`, "box")}
      ${arrow("updates")}
      ${card(`${label("HUD")}${code("Health: 2")}`, "good")}
    `, "dgm-flow"),
  },
  "gd-save": {
    title: "Saving writes game state to a file",
    caption: "Collect the values to keep in a dictionary, open a file under user:// with FileAccess or ConfigFile, write the data, then read it back next time the game starts.",
    html: root(`
      ${card(`${label("Game state")}${code("best_score = 120")}${code("unlocked_level = 3")}`, "soft")}
      ${arrow("save")}
      ${card(`${label("File")}${code("user://save.cfg")}${note("stays on this computer")}`, "box")}
      ${arrow("load next run")}
      ${card(`${label("Restored")}${note("best score and progress return")}`, "good")}
    `, "dgm-flow"),
  },
  "gd-feedback": {
    title: "Feedback makes an action feel strong",
    caption: "A short tween, sound or particle burst turns a plain change into something the player notices. Keep it short and tie it to the event that caused it.",
    html: root(`
      ${card(`${label("Event")}${code("coin collected")}`, "soft")}
      ${arrow("triggers")}
      ${card(`${label("Quick feedback")}${code("tween: scale 1.0 to 1.3")}${code("play pick-up sound")}`, "box")}
      ${arrow("player feels")}
      ${card(`${label("Clear result")}${note("the action feels strong and readable")}`, "good")}
    `, "dgm-flow"),
  },
  "gd-transition": {
    title: "A scene transition swaps one scene for another",
    caption: "Fade a ColorRect, then free the old scene and add a new scene instance. The new scene runs its own _ready() and becomes the current screen.",
    html: root(`
      ${card(`${label("Fade")}${code("ColorRect alpha 0 to 1")}${note("cover the old scene")}`, "soft")}
      ${arrow("change_scene_to_file()")}
      ${card(`${label("New scene")}${code("level_2.tscn")}${note("old scene is freed")}`, "box")}
      ${arrow("runs")}
      ${card(`${label("New _ready()")}${note("fade out and start play")}`, "good")}
    `, "dgm-flow"),
  },
  "gd-resource": {
    title: "A Resource is reusable data you can save",
    caption: "A custom Resource holds shared data such as item stats in a .tres file. Several scenes can point to the same resource, so changing one value updates them all.",
    html: root(`
      ${card(`${label(".tres file")}${code("class_name ItemData")}${code("coin.tres: points = 5")}`, "soft")}
      ${arrow("shared by")}
      ${row(`
        ${card(`${label("Coin scene")}${code("data.points")}`, "box")}
        ${card(`${label("Shop screen")}${code("data.points")}`, "box")}
      `, "dgm-two")}
      ${note("Edit coin.tres once; every scene reads the new value.")}
    `, "dgm-stack center"),
  },
  "gd-debug": {
    title: "Debugging finds the line that causes the problem",
    caption: "Reproduce the bug with the smallest input, pause with a breakpoint or add print(), read the values, then make one small fix and run again.",
    html: root(`
      ${card(`${label("1 · Reproduce")}${note("same steps, same bug")}`, "soft")}
      ${arrow()}
      ${card(`${label("2 · Pause or print")}${code("breakpoint / print(health)")}`, "box")}
      ${arrow()}
      ${card(`${label("3 · Read values")}${note("find the first wrong one")}`, "warm")}
      ${arrow()}
      ${card(`${label("4 · Fix + rerun")}${note("one small change")}`, "good")}
    `, "dgm-flow"),
  },
};

// Each lesson points at the visual model that fits its main idea.
const LESSON_DIAGRAMS = {
  L01: "program", L02: "program", L03: "program", L04: "error", L05: "memory",
  L06: "types", L07: "text", L08: "text", L09: "types", L10: "types",
  L11: "input", L12: "branch", L13: "branch", L14: "loop", L15: "loop",
  L16: "loop", L17: "loop", L18: "list", L19: "list", L20: "list",
  L21: "list", L22: "map", L23: "set", L24: "pipeline", L25: "function",
  L26: "function", L27: "function", L28: "scope", L29: "function", L30: "function",
  L31: "error", L32: "error", L33: "file", L34: "file", L35: "modules",
  L36: "class", L37: "class", L38: "class", L39: "class", L40: "modules",
  L41: "modules", L42: "test", L43: "error", L44: "ship",
  G01: "godot-editor", G02: "godot-tree", G03: "gd-script", G04: "memory",
  G05: "game-loop", G06: "game-loop", G07: "area", G08: "gd-signal", G09: "godot-tree",
  G10: "gd-timer", G11: "states", G12: "gd-save", G13: "gd-feedback", G14: "ship", G15: "ship",
  G16: "gd-project", G17: "godot-editor", G18: "godot-editor", G19: "godot-tree",
  G20: "memory", G21: "memory", G22: "gd-output", G23: "function", G24: "function", G25: "function",
  G26: "branch", G27: "loop", G28: "list", G29: "map", G30: "game-loop", G31: "gd-vectors",
  G32: "gd-input", G33: "gd-instancing", G34: "gd-random", G35: "gd-animation", G36: "gd-sprite",
  G37: "gd-camera", G38: "gd-ui", G39: "gd-signal", G40: "area", G41: "states", G42: "states",
  G43: "gd-transition", G44: "gd-resource", G45: "gd-debug",
};

export { DIAGRAMS, LESSON_DIAGRAMS };

export function diagramFor(id) {
  const key = DIAGRAMS[id] ? id : LESSON_DIAGRAMS[id];
  const item = key ? DIAGRAMS[key] : null;
  if (!item) return null;
  return { id: key, title: item.title, caption: item.caption, html: item.html };
}
