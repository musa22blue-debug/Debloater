import { GODOT_LESSONS_NEW } from "./godot-lessons-new.js";

// Authored teaching notes for every lesson: why the idea matters and where it
// is used in real work. Kept apart from the lesson objects so the local model
// corpus stays unchanged. Shown in the lesson page and the help assistant.
export const LESSON_GUIDES = {
  L01: {
    why: "Every app, script and game is a list of exact steps. Breaking a goal into ordered steps is the skill behind every other lesson here.",
    realWorld: "A checkout page takes a basket and a card, checks the stock and total, then shows a receipt. That is input, processing and output.",
    remember: "A program is ordered, literal steps: input, processing, output.",
  },
  L02: {
    why: "You need a reliable way to run code before you can test any idea. The playground works now; a local install lets you use files and packages.",
    realWorld: "At work or school, programs are usually run from a terminal or an editor that calls the Python interpreter.",
    remember: "Source code is text; the interpreter runs it top to bottom.",
  },
  L03: {
    why: "Printing is how a program shows its work, and how you inspect values while debugging.",
    realWorld: "Command-line tools print results, logs and status messages, and tests often check printed output.",
    remember: "print() joins arguments with a space and ends with a new line unless sep or end changes it.",
  },
  L04: {
    why: "Python uses indentation as syntax, and errors are how it tells you where instructions broke. Reading both is a daily skill.",
    realWorld: "A traceback points to the exact line that failed, which is the first thing a developer reads when a script breaks.",
    remember: "Comments explain why; indentation defines blocks; tracebacks name a line and an error type.",
  },
  L05: {
    why: "Names let you store a value once and reuse it. Good names make code readable; bad names hide bugs.",
    realWorld: "A game keeps score and lives in variables, and a web form saves a user name before showing a greeting.",
    remember: "A variable is a name pointing to a value; assignment moves the name.",
  },
  L06: {
    why: "Almost every program counts, adds or compares numbers, and Python separates whole numbers from decimals for a reason.",
    realWorld: "A shopping total, a game timer and a page counter all use ints and floats with arithmetic operators.",
    remember: "A single slash returns a float, a double slash floors, and % gives the remainder.",
  },
  L07: {
    why: "Most data a program handles is text: names, messages, file lines and user input.",
    realWorld: "A confirmation email, a chat message and a report header are all strings built with quotes and f-strings.",
    remember: "Quotes make a string; f-strings fill values straight into text.",
  },
  L08: {
    why: "Text methods and slicing let you clean, search and reshape real text instead of retyping it.",
    realWorld: "Cleaning a spreadsheet column, reading a file extension or splitting a full name all use strip, split and slicing.",
    remember: "Index from 0; a slice includes the start and stops before the end.",
  },
  L09: {
    why: "Programs make decisions by comparing values. Comparisons produce True or False, and conditions use those results.",
    realWorld: "A login form checks whether the password matches; a game checks whether health is below zero.",
    remember: "Comparisons return True or False; two equals signs compare values, one equals sign assigns.",
  },
  L10: {
    why: "Python follows maths precedence, and floats cannot store every decimal exactly. Knowing this prevents silent wrong numbers.",
    realWorld: "Prices, measurements and averages are rounded for display, and money is often stored in whole units to avoid float errors.",
    remember: "Use brackets to show intent, and round only when you display or report a value.",
  },
  L11: {
    why: "Interactive programs read values from the user, and input() always hands you text that must be converted before maths.",
    realWorld: "A quiz asks for an answer, a booking form asks for a number of seats, and a password prompt reads a line of text.",
    remember: "input() returns a string; wrap it in int() or float() before maths.",
  },
  L12: {
    why: "Conditions decide which path a program takes. This is how software reacts to different inputs and states.",
    realWorld: "A game checks whether the player has won; a form shows one of several messages depending on the score.",
    remember: "Python checks if, then each elif in order, then else; only the first true branch runs.",
  },
  L13: {
    why: "Real rules have several parts. and, or, not and brackets let you write them correctly.",
    realWorld: "A discount applies only when the basket is over fifty pounds and the user is signed in; a ticket is valid if it is unused and not expired.",
    remember: "and needs both sides true; or needs one; not flips a result; brackets control order.",
  },
  L14: {
    why: "A while loop repeats until a condition changes. It is the right tool when you do not know how many turns you need.",
    realWorld: "A menu keeps showing choices until the user quits; a game loop runs while lives remain.",
    remember: "Make sure something inside the loop can make the condition false.",
  },
  L15: {
    why: "A for loop visits each item in a sequence. It is the safest loop when the number of repeats is known.",
    realWorld: "Printing a timetable, scoring every question in a quiz and drawing five rows of a grid all use for loops.",
    remember: "range(n) counts from 0 up to n-1; for takes one item at a time.",
  },
  L16: {
    why: "Sometimes you need to stop early or skip one item. These statements keep loop intent clear.",
    realWorld: "Searching a list can stop as soon as the item is found, and skipping blank lines in a file uses continue.",
    remember: "break leaves the loop; continue jumps to the next item; else runs only when no break happened.",
  },
  L17: {
    why: "Nested loops handle grids, tables and pairs of things, which appear in games, reports and puzzles.",
    realWorld: "A seating plan has rows and seats, a game board checks every cell, and a report pairs each lesson with its quiz.",
    remember: "The inner loop finishes every turn for each single turn of the outer loop.",
  },
  L18: {
    why: "Most real data comes in groups: scores, names, file lines, items in a game. A list stores an ordered group under one name.",
    realWorld: "A to-do app stores tasks in a list, and a game keeps enemy positions in a list.",
    remember: "Lists keep order, use 0-based indexes, and can be changed in place.",
  },
  L19: {
    why: "Lists are changed with methods, and several names can point at the same list. Understanding that avoids a very common bug.",
    realWorld: "Appending to a shopping cart, removing a finished task and sorting search results all use list methods.",
    remember: "Methods like append and sort change the list itself; sorted returns a new list.",
  },
  L20: {
    why: "Many loops need the position as well as the value, or two lists together. enumerate and zip express that directly.",
    realWorld: "Numbering quiz questions, pairing names with scores and comparing two columns of data use enumerate and zip.",
    remember: "enumerate gives index and value; zip gives pairs until the shorter list ends.",
  },
  L21: {
    why: "A tuple groups a fixed set of values, such as a coordinate or a row from a database, and unpacking reads them clearly.",
    realWorld: "Screen coordinates, a date of year, month and day, and a function that returns two results are tuples.",
    remember: "Tuples cannot be changed; unpacking assigns each part to its own name.",
  },
  L22: {
    why: "Dictionaries store values by key, so lookups by name are fast and readable.",
    realWorld: "A student record maps fields to values, a game inventory maps item names to counts, and JSON data is built from dictionaries.",
    remember: "Keys are unique; use square brackets for a known key and get() when the key may be missing.",
  },
  L23: {
    why: "Sets remove duplicates and answer whether you already have a value, quickly.",
    realWorld: "Counting unique visitors, checking which tags were used and finding shared items between two lists uses sets.",
    remember: "Sets are unordered and hold each value once; they support union, intersection and difference.",
  },
  L24: {
    why: "A comprehension builds a list, set or dict from a loop in one readable line, once you know loops.",
    realWorld: "Filtering a list of tasks to the open ones, doubling every price or building a lookup table uses comprehensions.",
    remember: "Read a list comprehension as: make this expression for each item that passes the test.",
  },
  L25: {
    why: "Functions name a step so you can reuse it, test it, and read the main program as a short list of goals.",
    realWorld: "Calculating a score, formatting a receipt or checking a password is written once as a function and called wherever needed.",
    remember: "Define with def, call with the name and brackets, and let the name describe the action.",
  },
  L26: {
    why: "Parameters make a function flexible. Defaults and keyword arguments keep calls short and clear.",
    realWorld: "A price formatter with a currency default can be called with one value or with a chosen currency by name.",
    remember: "Parameters are the names in the definition; arguments are the values in the call.",
  },
  L27: {
    why: "A function that returns a value can be used inside expressions; a function that only prints cannot. Returning is what makes functions composable.",
    realWorld: "A tax calculator returns a number so another function can add it to a total; validation returns early on bad input.",
    remember: "return sends a value back and stops the function; no return means the result is None.",
  },
  L28: {
    why: "Scope decides where a name can be seen. It stops functions from accidentally changing each other's values.",
    realWorld: "Two functions can each use a local variable called total without clashing, while module constants are shared read-only.",
    remember: "Names created inside a function are local; pass values in and return results out.",
  },
  L29: {
    why: "Some functions need to accept a varying number of arguments. *args and **kwargs collect them cleanly.",
    realWorld: "A wrapper that logs every call, or a configuration function that accepts any options, uses *args and **kwargs.",
    remember: "*args collects extra positional arguments as a tuple; **kwargs collects extra keyword arguments as a dictionary.",
  },
  L30: {
    why: "A short docstring and clear type hints tell the next reader, often future you, what a function expects and returns.",
    realWorld: "Code editors show docstrings and type hints as you type, and teams use them to review each other's code.",
    remember: "One job per function, a one-line docstring that says what it does, and hints on the inputs and the return.",
  },
  L31: {
    why: "Errors are information, not failure. Reading the type, message and line turns a crash into a fix.",
    realWorld: "Every developer meets tracebacks daily; fast debugging comes from reading them in the right order.",
    remember: "Read from the bottom up: error type and message first, then the line in your code.",
  },
  L32: {
    why: "Programs must handle expected failures, such as bad input or a missing file, without crashing.",
    realWorld: "A file loader shows a friendly message when a file is missing; a network tool cleans up a connection at the end.",
    remember: "try holds the risky line, except names the error you expect, else runs when no error happened, finally always runs.",
  },
  L33: {
    why: "Files let data outlive a single run of a program. Reading and writing them is the start of real tools.",
    realWorld: "Saving notes, loading settings and reading a CSV report all open files with a path and a mode.",
    remember: "Use with open(path, mode) as f: writing w replaces the file, a adds to it, r reads.",
  },
  L34: {
    why: "Programs exchange data in standard formats. JSON stores nested settings and API replies; CSV fits tables and spreadsheets.",
    realWorld: "App settings are saved as JSON, and exported reports open in Excel as CSV.",
    remember: "json.dump writes and json.load reads; csv readers turn rows into lists or dictionaries.",
  },
  L35: {
    why: "Python ships with tools for maths, dates, files and random numbers. Importing them saves writing code that already exists.",
    realWorld: "A program that needs a random choice, a date or a web request imports random, datetime or urllib instead of building it from scratch.",
    remember: "import name loads a module; call its tools as name.tool().",
  },
  L36: {
    why: "Classes let you bundle data and behaviour into your own type, which keeps bigger programs organised.",
    realWorld: "A game has a Player class with health and a method to take damage; a shop has a Product class with a price.",
    remember: "A class is the blueprint; an object made from it has its own data and methods.",
  },
  L37: {
    why: "__init__ sets up a new object, and self is how a method reaches that object's own values.",
    realWorld: "Every new Player starts with its own position and health; every new Account starts with its own balance.",
    remember: "self is the object being used; self.name = name stores a value on it.",
  },
  L38: {
    why: "Methods give objects actions, and properties give clean read-only values, so callers use a simple interface.",
    realWorld: "A Circle area property and a Player take_damage method hide the details behind clear names.",
    remember: "Methods are functions on an object; add @property for a value that is calculated when read.",
  },
  L39: {
    why: "Inheritance shares behaviour between related classes; composition puts one object inside another. Knowing both helps you choose the simpler option.",
    realWorld: "An Enemy can inherit from Character, while a Player contains an Inventory object instead of inheriting from it.",
    remember: "Prefer composition when a thing has a part; use inheritance only when it truly is a kind of the parent.",
  },
  L40: {
    why: "Dataclasses generate setup code for data-holding classes, and small modules keep a growing project easy to navigate.",
    realWorld: "A settings or order record is often a dataclass, and real apps split code into files like models, storage and main.",
    remember: "Use dataclass when a class mostly stores fields; give each file one clear job.",
  },
  L41: {
    why: "A virtual environment keeps each project's packages separate, so one project's update cannot break another.",
    realWorld: "Shared Python projects pin their packages in requirements.txt and recreate them inside a .venv folder.",
    remember: "Create .venv, activate it, install packages, and record them with pip freeze.",
  },
  L42: {
    why: "Tests prove a program still works after a change. Writing one small test is faster than checking everything by hand.",
    realWorld: "Every change to an app runs automated tests so a fix in one place does not break another.",
    remember: "Arrange inputs, act by calling the code, assert the expected result.",
  },
  L43: {
    why: "Debugging is finding the cause, not guessing. A repeatable method beats changing lines at random.",
    realWorld: "Developers print values, isolate the smallest failing input, and step through code to find where behaviour first differs.",
    remember: "Reproduce, shrink, inspect, fix, then test again.",
  },
  L44: {
    why: "Combining functions, lists, dictionaries, files and tests in one small program is how separate lessons become real ability.",
    realWorld: "A study tracker is a small but complete tool: add a session, save it, load it, show a summary and handle bad input.",
    remember: "Build the smallest version that works, test it, then add one feature at a time.",
  },
  G01: {
    why: "Before writing game code you need a project that opens and runs. Five minutes here unlocks the whole track.",
    realWorld: "Every Godot project starts as a folder with a project.godot file; opening it imports the game.",
    remember: "Create a project in Compatibility mode, add a node, press F6 to run the scene.",
  },
  G02: {
    why: "Godot games are trees of nodes. Understanding the tree explains where code, sprites and physics live.",
    realWorld: "A player scene has a body node, a sprite and a collision shape, each as a child of the root.",
    remember: "Nodes do one job; scenes group nodes that belong together.",
  },
  G03: {
    why: "A script brings a node to life. _ready() is where you see your first code run in the editor.",
    realWorld: "Attaching a script to the root node and printing in _ready() is how every Godot prototype begins.",
    remember: "Attach the script to the node, match its class with extends, and read the output panel.",
  },
  G04: {
    why: "Exported variables let you tune values in the Inspector without editing code, which is the core of fast game iteration.",
    realWorld: "A designer changes speed or jump force in the Inspector while the script reads it as a typed variable.",
    remember: "An exported variable with a type and a default value appears in the Inspector.",
  },
  G05: {
    why: "Movement is the first place code meets the player. Input actions connect keys to direction.",
    realWorld: "Platformers, shooters and racers all read input actions and turn them into velocity each frame.",
    remember: "Read a direction vector, multiply by speed, then call move_and_slide().",
  },
  G06: {
    why: "Frame-rate independent motion and gravity make movement feel the same on every computer.",
    realWorld: "Gravity and jump tuning are what make a platformer feel good to play.",
    remember: "Use delta for time-based movement and only jump when is_on_floor() is true.",
  },
  G07: {
    why: "Areas detect overlap without blocking movement, which fits pickups, triggers and hit zones.",
    realWorld: "A coin, a checkpoint or a damage zone is an Area2D with a shape; the player moves straight through it.",
    remember: "Area2D detects; a physics body blocks. Both need a CollisionShape2D with a real shape.",
  },
  G08: {
    why: "Signals let nodes report events without tight coupling, and queue_free() removes objects safely at the end of the frame.",
    realWorld: "A coin emits body_entered, tells the game to add score, then frees itself.",
    remember: "Connect a signal, check the body with is_in_group, then queue_free the pickup.",
  },
  G09: {
    why: "Node paths break when scenes change. Unique names and exported node references keep scripts working after edits.",
    realWorld: "A HUD label fetched with %ScoreLabel in an onready variable survives a scene restructure.",
    remember: "Mark nodes as Unique Name and fetch them with a percent sign and the node name.",
  },
  G10: {
    why: "Games need events over time: spawning, countdowns and delays. Timer nodes and scene timers handle them cleanly.",
    realWorld: "A coin spawner runs every second; a round ends when the timer reaches zero.",
    remember: "A Timer node emits timeout; connect it or await it for one-off delays.",
  },
  G11: {
    why: "A game needs feedback and a way to start again. Showing the score and a game-over label makes the loop complete.",
    realWorld: "A CanvasLayer HUD shows score and time; a game-over panel offers Restart, which reloads the scene.",
    remember: "Update HUD labels from code, show the end panel when the round ends, and reload the current scene to restart.",
  },
  G12: {
    why: "An autoload keeps data across scene reloads, which is how a game remembers your best score between runs and, with a file, between sessions.",
    realWorld: "A GameState autoload stores the high score in user storage and shows it on the title screen.",
    remember: "An autoload is one global node; save with ConfigFile or FileAccess under user storage.",
  },
  G13: {
    why: "Small motion, sound and scale changes make hits and pickups feel satisfying without changing the rules.",
    realWorld: "A coin pops and shrinks before it frees itself; a button scales down when pressed.",
    remember: "A tween animates properties over time; keep effects short and stop them before freeing.",
  },
  G14: {
    why: "Sound and a real exported build turn a scene into something you can hand to another person.",
    realWorld: "Export presets produce a Windows application folder you can zip and send; an AudioStreamPlayer plays effects.",
    remember: "Add an AudioStreamPlayer, then install export templates and use the Export menu.",
  },
  G15: {
    why: "The final step combines scenes, input, pickups, timers, HUD and saved scores into one playable loop.",
    realWorld: "A one-screen coin collector is the smallest complete game: title, play, score, timer, game over and restart.",
    remember: "Ship the smallest complete loop first, then improve one thing at a time.",
  },
};

// The new Godot lessons (G16-G45) carry their own teaching notes in the
// lesson data; derive plain-language guide fields from that authored content.
const clean = (text) => String(text || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
const widen = (text, fallback) => {
  const value = clean(text) || clean(fallback);
  return value.length >= 30 ? value : clean(`${value} ${fallback}`).slice(0, 240);
};
for (const lesson of GODOT_LESSONS_NEW) {
  const firstStep = lesson.practice?.steps?.[0] || lesson.practice?.brief || "";
  LESSON_GUIDES[lesson.id] = {
    why: widen(lesson.blurb, "This idea is a core building block you will reuse in later Godot lessons."),
    realWorld: widen(`${lesson.outcome} In a real Godot project: ${lesson.practice?.brief || firstStep}`, "You use this in a real Godot scene, then test it in the editor."),
    remember: widen(lesson.revisionObjectives?.[0] || lesson.objectives?.[0] || lesson.outcome, "Practise it in Godot and explain it in your own words."),
  };
}

export function guideFor(lessonId) {
  return LESSON_GUIDES[lessonId] || null;
}
