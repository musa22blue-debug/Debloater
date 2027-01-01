// Official documentation for each lesson. Links are checked against the live docs
// sites; the Docs tab shows these first, then the general references.
const doc = (title, url, note) => ({ title, url, note });

const PY = "https://docs.python.org/3/";
const PEP = "https://peps.python.org/";
import { GODOT_LESSONS_NEW } from "./godot-lessons-new.js";

const GD = "https://docs.godotengine.org/en/stable/";

export const LESSON_DOCS = {
  /* ---------- Python: Module 1 ---------- */
  L01: [
    doc("The Python Tutorial", `${PY}tutorial/index.html`, "The official guided tour, in order."),
    doc("An Informal Introduction to Python", `${PY}tutorial/introduction.html`, "Start here if you want to see code right away."),
  ],
  L02: [
    doc("Using the Python Interpreter", `${PY}tutorial/interpreter.html`, "How Python starts, runs a file and prints output."),
    doc("Using Python on Windows", `${PY}using/windows.html`, "The official setup notes for Windows."),
  ],
  L03: [
    doc("print()", `${PY}builtins/functions.html#print`, "The exact rules for print and its arguments."),
    doc("Input and Output", `${PY}tutorial/inputoutput.html`, "How Python writes text and formats output."),
  ],
  L04: [
    doc("PEP 8 — Indentation", `${PEP}pep-0008/#indentation`, "The four-space rule and why indentation is syntax."),
    doc("Syntax Errors", `${PY}tutorial/errors.html#syntax-errors`, "What the caret and line number in an error mean."),
  ],
  L05: [
    doc("PEP 8 — Naming Conventions", `${PEP}pep-0008/#naming-conventions`, "How to name variables so code reads well."),
    doc("An Informal Introduction to Python", `${PY}tutorial/introduction.html`, "Numbers, text and variables in the official tutorial."),
  ],
  /* ---------- Python: Module 2 ---------- */
  L06: [
    doc("Numeric Types", `${PY}builtins/stdtypes.html#numeric-types-int-float-complex`, "int, float and the operators on them."),
    doc("Binary Arithmetic Operations", `${PY}reference/expressions.html#binary-arithmetic-operations`, "What +, -, *, / and // each return."),
  ],
  L07: [
    doc("Strings", `${PY}tutorial/introduction.html#tut-strings`, "Quotes, escaping and basic string use."),
    doc("Formatted String Literals (f-strings)", `${PY}tutorial/inputoutput.html#formatted-string-literals`, "How f-strings format values inside text."),
  ],
  L08: [
    doc("String Methods", `${PY}builtins/stdtypes.html#string-methods`, "strip, split, join, replace, find and more."),
    doc("Common Sequence Operations", `${PY}builtins/stdtypes.html#common-sequence-operations`, "Indexing, slicing and length on strings and lists."),
  ],
  L09: [
    doc("Truth Value Testing", `${PY}builtins/stdtypes.html#truth-value-testing`, "Which values count as false in Python."),
    doc("Comparisons", `${PY}builtins/stdtypes.html#comparisons`, "==, !=, <, >, in and chained comparisons."),
  ],
  L10: [
    doc("Floating Point Arithmetic", `${PY}tutorial/floatingpoint.html`, "Why 0.1 + 0.2 is not exactly 0.3."),
    doc("Operator Precedence", `${PY}reference/expressions.html#operator-precedence`, "Which operation runs first in an expression."),
    doc("round()", `${PY}builtins/functions.html#round`, "How round handles ties and negative digits."),
  ],
  L11: [
    doc("input()", `${PY}builtins/functions.html#input`, "input reads a line and always returns a string."),
    doc("int()", `${PY}builtins/functions.html#int`, "How to convert text into a whole number safely."),
  ],
  /* ---------- Python: Module 3 ---------- */
  L12: [
    doc("if Statements", `${PY}tutorial/controlflow.html#if-statements`, "The official if / elif / else reference."),
  ],
  L13: [
    doc("Boolean Operations", `${PY}reference/expressions.html#boolean-operations`, "and, or, not and short-circuit evaluation."),
    doc("Comparisons", `${PY}builtins/stdtypes.html#comparisons`, "Chaining comparisons like 0 <= score <= 100."),
  ],
  L14: [
    doc("The while Statement", `${PY}reference/compound_stmts.html#the-while-statement`, "Loop while a condition is true."),
  ],
  L15: [
    doc("for Statements", `${PY}tutorial/controlflow.html#for-statements`, "How for walks over a sequence."),
    doc("range()", `${PY}builtins/stdtypes.html#range`, "Start, stop and step values for range."),
  ],
  L16: [
    doc("break, continue and Loop else", `${PY}tutorial/controlflow.html#break-and-continue-statements-and-else-clauses-on-loops`, "The official explanation of loop control."),
  ],
  L17: [
    doc("The for Statement", `${PY}reference/compound_stmts.html#the-for-statement`, "The formal rules for a for loop."),
    doc("range()", `${PY}builtins/stdtypes.html#range`, "Build the rows and columns a nested loop walks."),
  ],
  /* ---------- Python: Module 4 ---------- */
  L18: [
    doc("Lists", `${PY}tutorial/introduction.html#lists`, "Indexing, slicing, and changing lists."),
    doc("More on Lists", `${PY}tutorial/datastructures.html#more-on-lists`, "The full list methods reference from the tutorial."),
  ],
  L19: [
    doc("More on Lists", `${PY}tutorial/datastructures.html#more-on-lists`, "append, sort, reverse and other methods."),
    doc("Sorting HOW TO", `${PY}howto/sorting.html`, "The difference between sorted() and list.sort()."),
  ],
  L20: [
    doc("enumerate()", `${PY}builtins/functions.html#enumerate`, "Get the index and the value in one loop."),
    doc("zip()", `${PY}builtins/functions.html#zip`, "Walk two or more sequences side by side."),
    doc("Sorting with a key function", `${PY}howto/sorting.html#key-functions`, "Sort with key= instead of writing a loop."),
  ],
  L21: [
    doc("Tuples and Sequences", `${PY}tutorial/datastructures.html#tuples-and-sequences`, "Tuples, packing and unpacking."),
  ],
  L22: [
    doc("Dictionaries", `${PY}tutorial/datastructures.html#dictionaries`, "Look values up by key."),
    doc("Mapping Types — dict", `${PY}builtins/stdtypes.html#dict`, "get, keys, values, items and more."),
  ],
  L23: [
    doc("Sets", `${PY}tutorial/datastructures.html#sets`, "Unique values and set operations."),
    doc("Set Types", `${PY}builtins/stdtypes.html#set-types-set-frozenset`, "The full set and frozenset reference."),
  ],
  L24: [
    doc("List Comprehensions", `${PY}tutorial/datastructures.html#list-comprehensions`, "Build a list in one line, with filters."),
  ],
  /* ---------- Python: Module 5 ---------- */
  L25: [
    doc("Defining Functions", `${PY}tutorial/controlflow.html#defining-functions`, "def, parameters, calls and return values."),
  ],
  L26: [
    doc("More on Defining Functions", `${PY}tutorial/controlflow.html#more-on-defining-functions`, "Default values and keyword arguments."),
    doc("Keyword Arguments", `${PY}tutorial/controlflow.html#keyword-arguments`, "Pass values by name, in any order."),
  ],
  L27: [
    doc("The return Statement", `${PY}reference/simple_stmts.html#the-return-statement`, "What return sends back to the caller."),
    doc("None", `${PY}builtins/constants.html#None`, "Why a function without return gives None."),
  ],
  L28: [
    doc("Binding of Names", `${PY}reference/executionmodel.html#binding-of-names`, "How Python decides where a name lives."),
    doc("The global Statement", `${PY}reference/simple_stmts.html#the-global-statement`, "When global is needed, and its cost."),
  ],
  L29: [
    doc("Arbitrary Argument Lists", `${PY}tutorial/controlflow.html#arbitrary-argument-lists`, "*args and **kwargs in the tutorial."),
    doc("Unpacking Argument Lists", `${PY}tutorial/controlflow.html#unpacking-argument-lists`, "Pass a list or dict as arguments with * and **."),
  ],
  L30: [
    doc("Documentation Strings", `${PY}tutorial/controlflow.html#documentation-strings`, "How docstrings are written and read."),
    doc("typing — Type Hints", `${PY}library/typing.html`, "The official type hint reference."),
  ],
  /* ---------- Python: Module 6 ---------- */
  L31: [
    doc("Errors and Exceptions", `${PY}tutorial/errors.html`, "How Python reports errors and how to handle them."),
    doc("Built-in Exceptions", `${PY}builtins/exceptions.html`, "The full list of exception types."),
  ],
  L32: [
    doc("Handling Exceptions", `${PY}tutorial/errors.html#handling-exceptions`, "try and except, with the official examples."),
    doc("Defining Clean-up Actions", `${PY}tutorial/errors.html#defining-clean-up-actions`, "else and finally, and when each runs."),
  ],
  L33: [
    doc("Reading and Writing Files", `${PY}tutorial/inputoutput.html#reading-and-writing-files`, "open, read, write and the with statement."),
    doc("open()", `${PY}builtins/functions.html#open`, "Encoding, modes and file objects."),
  ],
  L34: [
    doc("json — JSON encoder and decoder", `${PY}library/json.html`, "Save and load JSON data with the standard library."),
    doc("csv — CSV file reading and writing", `${PY}library/csv.html`, "Read and write rows for spreadsheets."),
  ],
  L35: [
    doc("Modules", `${PY}tutorial/modules.html`, "Imports, packages and __main__."),
    doc("The Python Standard Library", `${PY}library/index.html`, "The tools that ship with Python."),
  ],
  /* ---------- Python: Module 7 ---------- */
  L36: [
    doc("Classes", `${PY}tutorial/classes.html`, "The official guide to classes and objects."),
  ],
  L37: [
    doc("A First Look at Classes", `${PY}tutorial/classes.html#a-first-look-at-classes`, "__init__ and instance attributes."),
    doc("Class Objects", `${PY}tutorial/classes.html#class-objects`, "How creating an object calls __init__."),
  ],
  L38: [
    doc("Method Objects", `${PY}tutorial/classes.html#method-objects`, "How self is passed to a method."),
    doc("property()", `${PY}builtins/functions.html#property`, "Computed attributes with @property."),
    doc("object.__str__()", `${PY}reference/datamodel.html#object.__str__`, "Control what print and str() show for an object."),
  ],
  L39: [
    doc("Inheritance", `${PY}tutorial/classes.html#inheritance`, "Base classes, overriding and super()."),
  ],
  L40: [
    doc("dataclasses", `${PY}library/dataclasses.html`, "Less boilerplate for data-holding classes."),
  ],
  /* ---------- Python: Module 8 ---------- */
  L41: [
    doc("Virtual Environments and Packages", `${PY}tutorial/venv.html`, "Create and use a venv, then install packages."),
    doc("venv", `${PY}library/venv.html`, "The full venv module reference."),
  ],
  L42: [
    doc("unittest — Unit Testing", `${PY}library/unittest.html`, "The standard library test framework."),
    doc("The assert Statement", `${PY}reference/simple_stmts.html#the-assert-statement`, "How assert checks a condition."),
  ],
  L43: [
    doc("pdb — The Python Debugger", `${PY}library/pdb.html`, "Set breakpoints and step through code."),
    doc("traceback", `${PY}library/traceback.html`, "Print and read the error trail."),
  ],
  L44: [
    doc("json", `${PY}library/json.html`, "Save your study tracker data as JSON."),
    doc("pathlib", `${PY}library/pathlib.html`, "Work with file paths cleanly."),
  ],
  /* ---------- Godot track ---------- */
  G01: [
    doc("Step by step", `${GD}getting_started/step_by_step/index.html`, "The official beginner path through Godot."),
    doc("Download Godot for Windows", "https://godotengine.org/download/windows/", "Get the standard build (not the .NET one)."),
  ],
  G02: [
    doc("Nodes and Scenes", `${GD}getting_started/step_by_step/nodes_and_scenes.html`, "How scenes, nodes and the tree fit together."),
    doc("The scene tree", `${GD}tutorials/scripting/scene_tree.html`, "How nodes enter, leave and find each other."),
  ],
  G03: [
    doc("Scripting your first script", `${GD}getting_started/step_by_step/scripting_first_script.html`, "Attach a script and run it."),
    doc("GDScript basics", `${GD}tutorials/scripting/gdscript/gdscript_basics.html`, "Syntax, functions and classes in GDScript."),
  ],
  G04: [
    doc("GDScript basics — variables", `${GD}tutorials/scripting/gdscript/gdscript_basics.html#variables`, "Types, inference and constants."),
    doc("GDScript exports", `${GD}tutorials/scripting/gdscript/gdscript_exports.html`, "Show variables in the Inspector with @export."),
  ],
  G05: [
    doc("Input examples", `${GD}tutorials/inputs/input_examples.html`, "Keyboard, mouse and action input in code."),
    doc("CharacterBody2D", `${GD}classes/class_characterbody2d.html`, "The node built for player movement."),
  ],
  G06: [
    doc("Using CharacterBody2D", `${GD}tutorials/physics/using_character_body_2d.html`, "move_and_slide, gravity and floors."),
    doc("Idle and physics processing", `${GD}tutorials/scripting/idle_and_physics_processing.html`, "What delta is and why it matters."),
  ],
  G07: [
    doc("Physics introduction", `${GD}tutorials/physics/physics_introduction.html`, "Collision shapes, layers and masks."),
    doc("Area2D", `${GD}classes/class_area2d.html`, "Detect overlaps without blocking movement."),
  ],
  G08: [
    doc("Using signals", `${GD}getting_started/step_by_step/signals.html`, "Connect and emit signals, in the editor and in code."),
    doc("Groups", `${GD}tutorials/scripting/groups.html`, "Call all coins or enemies at once."),
  ],
  G09: [
    doc("Using SceneUniqueNodes", `${GD}tutorials/scripting/scene_unique_nodes.html`, "The %Name node path that survives edits."),
    doc("NodePath", `${GD}classes/class_nodepath.html`, "How node paths are written and resolved."),
  ],
  G10: [
    doc("Timer", `${GD}classes/class_timer.html`, "One-shot and repeating timers."),
    doc("Instancing with signals", `${GD}tutorials/scripting/instancing_with_signals.html`, "Spawn scenes without tight coupling."),
  ],
  G11: [
    doc("User interface (UI)", `${GD}tutorials/ui/index.html`, "Control nodes, anchors and containers."),
    doc("Change scenes manually", `${GD}tutorials/scripting/change_scenes_manually.html`, "Switch to a Game Over scene and back."),
  ],
  G12: [
    doc("Singletons (Autoload)", `${GD}tutorials/scripting/singletons_autoload.html`, "One global object for score and best score."),
    doc("Saving games", `${GD}tutorials/io/saving_games.html`, "Save data to disk with ConfigFile or JSON."),
  ],
  G13: [
    doc("Tween", `${GD}classes/class_tween.html`, "Animate properties in code."),
    doc("Animation", `${GD}tutorials/animation/index.html`, "Tweens, AnimationPlayer and their uses."),
  ],
  G14: [
    doc("Audio streams", `${GD}tutorials/audio/audio_streams.html`, "Play sound effects with AudioStreamPlayer."),
    doc("Exporting projects", `${GD}tutorials/export/exporting_projects.html`, "Install templates and export a Windows build."),
  ],
  G15: [
    doc("Your first 2D game", `${GD}getting_started/first_2d_game/index.html`, "Build a complete game from start to finish."),
    doc("2D — Canvas and sprites", `${GD}tutorials/2d/index.html`, "The 2D guides behind your game."),
  ],
};

const EXTRA_DOCS = Object.fromEntries(
  GODOT_LESSONS_NEW.filter((lesson) => Array.isArray(lesson.docs) && lesson.docs.length).map((lesson) => [lesson.id, lesson.docs]),
);

export function docsForLesson(lessonId) {
  return LESSON_DOCS[lessonId] || EXTRA_DOCS[lessonId] || [];
}
