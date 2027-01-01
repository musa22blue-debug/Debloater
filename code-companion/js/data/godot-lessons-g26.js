// New Godot 4.5 lessons G26-G35: conditions, loops, arrays, dictionaries,
// node lifecycle, vectors, input actions, instancing, random spawning and
// AnimatedSprite2D. Each lesson follows the shared Godot lesson kit schema.
import {
  godotLesson, gd, p, h, ul, ol, steps, table, check, tip, warn, note,
  glossary, doc, exercise,
} from "./godot-lesson-kit.js";

const GD = "https://docs.godotengine.org/en/stable/";

export const GODOT_NEW_LESSONS = [
  /* ------------------------------------------------------------------ G26 */
  godotLesson("G26", {
    title: "Conditions",
    stage: 2,
    topic: "gdscript",
    blurb: "Make your code choose what to do next: if, elif, else, comparisons and boolean logic for real game rules.",
    minutes: 12,
    outcome: "You can write if / elif / else tests in GDScript and make a game react to a score, health value or input.",
    objectives: [
      "Write an if / else test with a comparison operator",
      "Choose between three or more outcomes with elif",
      "Combine tests with and, or and not without breaking indentation",
    ],
    prerequisites: ["G20", "G04"],
    keywords: ["conditions", "if", "elif", "else", "boolean", "comparison", "game status"],
    videoQuery: "Godot 4 GDScript if elif else conditions tutorial",
    revisionObjectives: [
      "Predict which branch runs for a given value",
      "Fix a condition that uses = instead of ==",
      "Write a health or score rule with elif",
    ],
    body: [
      p("A game is full of choices: level complete or keep playing, alive or game over, door open or locked. **Conditions** let a script take a different path depending on a value. In GDScript they use `if`, `elif` and `else`, and the indented lines under them run only when the test is true."),
      h("Step 1 — Make one decision with if and else"),
      p("A comparison produces `true` or `false`. `>=` means \u201cgreater than or equal to\u201d. If the test is true, the lines under `if` run. If it is false, the lines under `else` run instead."),
      gd(`extends Node

func _ready() -> void:
\tvar score: int = 100
\tif score >= 100:
\t\tprint("Level complete!")
\telse:
\t\tprint("Keep playing!")`, { title: "score_check.gd", caption: "Only one branch runs. The tab under if and the tab under else belong to those lines." }),
      p("Run the script with **F6** in the editor. Change `score` to `40`, run it again, and watch the Output panel switch to the other branch."),
      check("The script has `var score: int = 80`. What prints?", ["Level complete!", "Keep playing!", "Both lines print"], 1, "80 is not greater than or equal to 100, so the if test is false and the else branch runs."),
      h("Step 2 — Choose between several outcomes with elif"),
      p("When there are more than two outcomes, add `elif` (\u201celse if\u201d) lines in order. Godot tests them from top to bottom and runs the first true branch only. Order matters: put the narrowest test first."),
      gd(`extends Node

func _ready() -> void:
\tvar health: int = 35
\tif health <= 0:
\t\tprint("Game over")
\telif health < 50:
\t\tprint("Danger: low health")
\telif health < 100:
\t\tprint("Hurt, but still fighting")
\telse:
\t\tprint("Full health")`, { title: "health_status.gd", caption: "Godot stops at the first true test, so health 35 prints Danger and never checks the later branches." }),
      table(["Operator", "Meaning", "Example"], [
        ["`==`", "Equal to", "`lives == 3`"],
        ["`!=`", "Not equal to", "`state != \"menu\"`"],
        ["`<` and `<=`", "Less than / at most", "`health < 50`"],
        ["`>` and `>=`", "Greater than / at least", "`score >= 100`"],
      ]),
      check("Which keyword lets you add a second test after an `if`?", ["`else if`", "`elif`", "`otherwise`"], 1, "GDScript spells it elif. Some other languages use else if, but GDScript uses elif and else without a second word."),
      h("Step 3 — Combine tests and keep the code readable"),
      p("Use `and` when both tests must be true, `or` when one is enough, and `not` to flip a boolean. Put brackets around mixed tests so the reader sees your intent. Indentation is part of the syntax: use tabs, as the Godot editor inserts."),
      gd(`extends Node

func _ready() -> void:
\tvar has_key: bool = true
\tvar door_locked: bool = true
\tif has_key and door_locked:
\t\tprint("The key unlocks the door.")
\telif not has_key and door_locked:
\t\tprint("The door is locked. Find a key.")`, { title: "door_check.gd", caption: "and needs both sides true. not flips a boolean value." }),
      check("`has_key` is `false` and `door_locked` is `true`. What prints?", ["The key unlocks the door.", "The door is locked. Find a key.", "Nothing prints"], 1, "The first test is false because has_key is false. The second branch runs because not has_key is true and door_locked is true."),
      h("Worked example: a shielded player status"),
      gd(`extends Node

func _ready() -> void:
\tvar health: int = 40
\tvar has_shield: bool = true
\tif health <= 0:
\t\tprint("Game over")
\telif has_shield and health < 50:
\t\tprint("Shield is almost gone!")
\telif health < 50:
\t\tprint("Low health!")
\telse:
\t\tprint("Feeling strong")`, { title: "Worked example: shielded player status", caption: "The shield test comes first so the game gives the most specific message." }),
      table(["Line", "What happens"], [
        ["`if health <= 0:`", "Checks the most urgent case first: the player is defeated."],
        ["`elif has_shield and health < 50:`", "Runs only when the first test was false and both shield and low health are true."],
        ["`elif health < 50:`", "Handles low health when the player has no shield."],
        ["`else:`", "Catches every remaining case, such as full health."],
        ["`print(...)`", "Writes the result to the Output panel so you can check your logic."],
      ]),
      warn("A single `=` assigns a value; a condition needs `==` to compare. Also keep your `elif` lined up with its `if`. If an `elif` is indented under the branch above it, Godot reports an indentation error or attaches it to the wrong block."),
      h("What to remember"),
      ul(
        "`if` runs code when a test is true; `else` runs when it is false.",
        "`elif` checks another test, and Godot runs only the first true branch.",
        "Use `==`, `!=`, `<`, `<=`, `>`, `>=` for comparisons and `and`, `or`, `not` for booleans.",
        "Indent with tabs; keep `if`, `elif` and `else` at the same level.",
      ),
    ],
    practice: {
      title: "Build a game status checker",
      fileName: "status.gd",
      brief: "Write a small script that checks a player's health and shield, then prints the right status message for the values. Run it in Godot and test at least three different values.",
      steps: [
        "In Godot, create a new scene with a **Node** root, save it as `status.tscn`, and attach a script called `status.gd`.",
        "Replace the script with the code below. Run the scene with **F6** and check the Output panel prints `Shield is almost gone!`.",
        "Change `health` to `0`, run again, and confirm it prints `Game over`. Then set `health` to `80`, `has_shield` to `false`, and confirm `Feeling strong`.",
        "If Godot shows an indentation error, select the code and press **Tab** until every line under `if` or `elif` is one level in. If nothing prints, check that `_ready()` is spelled exactly and that the script is attached to the node.",
      ],
      code: `extends Node

func _ready() -> void:
\tvar health: int = 40
\tvar has_shield: bool = true
\tif health <= 0:
\t\tprint("Game over")
\telif has_shield and health < 50:
\t\tprint("Shield is almost gone!")
\telif health < 50:
\t\tprint("Low health!")
\telse:
\t\tprint("Feeling strong")`,
      outcome: "The Output panel prints `Shield is almost gone!` for health 40 with a shield, and changes message when you edit the values.",
      checks: [
        "The script runs and prints a status message in the Output panel",
        "Health 0 prints Game over",
        "Health 80 with no shield prints Feeling strong",
        "I can explain why the shield check comes before the low-health check",
      ],
      hints: [
        "Compare with `==`, not `=`. A single `=` tries to assign a value.",
        "Both sides of `and` must be true. If the shield line never prints, check the spelling of `has_shield`.",
      ],
    },
    quiz: [
      {
        q: "What prints when `score` is `99` in `if score >= 100: print(\"Win\") else: print(\"Try again\")`?",
        options: ["Win", "Try again", "Nothing", "An error"],
        answer: 1,
        why: "99 is less than 100, so the if test is false and the else branch prints Try again.",
      },
      {
        q: "Why should the `health <= 0` test come before `health < 50`?",
        options: ["Because Godot only allows one comparison per script", "Because 0 is also less than 50, so the wrong branch could catch it first", "Because `elif` cannot test the number 0", "Because `<=` is slower than `<`"],
        answer: 1,
        why: "Godot runs the first true branch. Zero is below 50, so a low-health test placed first would hide the game-over case.",
      },
    ],
    terms: glossary(
      ["condition", "A test that is either true or false and decides which code runs."],
      ["boolean", "A value that is only true or false."],
      ["branch", "One indented block inside an if, elif or else."],
      ["comparison operator", "A symbol such as ==, !=, < or >= that compares two values."],
    ),
    exercises: [
      exercise("predict", "What does this script print when `lives` is `0`?\n\n```gdscript\nif lives > 0:\n\tprint(\"Playing\")\nelif lives == 0:\n\tprint(\"No lives left\")\nelse:\n\tprint(\"Invalid\")\n```", ["Playing", "No lives left", "Invalid"], 1, "lives > 0 is false, so Godot tests the elif. lives == 0 is true, so it prints No lives left."),
      exercise("debug", "Find the bug:\n\n```gdscript\nif score = 10:\n\tprint(\"Ten points\")\n```", ["`=` should be `==`", "`print` should be `Print`", "The indentation is too deep"], 0, "One `=` assigns a value. A comparison needs `==`. Godot reports an error for the assignment inside if."),
      exercise("complete", "Complete the test so the message prints only when the player has a key AND the door is locked.\n\n`if has_key ___ door_locked:`", ["or", "and", "not"], 1, "Both conditions must be true at the same time, so use and."),
      exercise("modify", "Change the status checker so health 100 prints `Perfect!` and health between 50 and 99 prints `Doing fine`. Write the if / elif / else lines.", "Sample:\nif health >= 100:\n\tprint(\"Perfect!\")\nelif health >= 50:\n\tprint(\"Doing fine\")\nelse:\n\tprint(\"Needs help\")", -1, "Use >= for 100 first, then >= 50. The else branch catches everything under 50. Keep the tests in order from highest to lowest."),
      exercise("explain", "In your own words, why does Godot run only one branch of an if / elif / else chain?", "Sample: Godot checks the tests from top to bottom and runs the first one that is true. After that it skips the rest of the chain, so the branches never all run together.", -1, "The first true test wins and the remaining branches are skipped."),
    ],
    docs: [
      doc("GDScript basics — flow control", `${GD}tutorials/scripting/gdscript/gdscript_basics.html`, "Official reference for if, elif, else and match."),
      doc("GDScript style guide", `${GD}tutorials/scripting/gdscript/gdscript_styleguide.html`, "Indentation, naming and spacing rules used in this track."),
    ],
  }),

  /* ------------------------------------------------------------------ G27 */
  godotLesson("G27", {
    title: "Loops",
    stage: 2,
    topic: "gdscript",
    blurb: "Repeat work safely: count with for and range(), repeat while a condition holds, and avoid infinite loops.",
    minutes: 12,
    outcome: "You can use for and while loops in GDScript to repeat instructions and display a series of values without copying code.",
    objectives: [
      "Repeat code a fixed number of times with for and range()",
      "Use a while loop that changes its condition so it ends",
      "Spot and fix an infinite loop",
    ],
    prerequisites: ["G26"],
    keywords: ["loops", "for", "while", "range", "iteration", "infinite loop", "score counter"],
    videoQuery: "Godot 4 GDScript for while range loops tutorial",
    revisionObjectives: [
      "Predict how many times a loop runs",
      "Fix an infinite while loop",
      "Choose for or while for a game task",
    ],
    body: [
      p("Games repeat actions: spawn five coins, count down the round timer, check every item in a bag. A **loop** runs the same lines again and again. GDScript has two main loops: `for` when you know how many times to repeat, and `while` when you repeat until a condition changes."),
      h("Step 1 — Repeat a fixed number of times with for"),
      p("`for` visits each value in a sequence. `range(5)` produces 0, 1, 2, 3, 4. Notice it starts at 0 and stops before 5. That is five values in total."),
      gd(`extends Node

func _ready() -> void:
\tfor wave in range(5):
\t\tprint("Wave ", wave + 1)`, { title: "waves.gd", caption: "wave takes the values 0 to 4. wave + 1 turns that into Wave 1 to Wave 5." }),
      p("Run with **F6**. The Output panel shows five lines. Change `range(5)` to `range(3)` and predict the output before you run it."),
      check("How many lines does `for i in range(4): print(i)` print?", ["3", "4", "5"], 1, "range(4) gives 0, 1, 2 and 3. It stops before 4, so the loop runs four times."),
      h("Step 2 — Repeat while a condition is true"),
      p("A `while` loop keeps going as long as its test is true. Something inside the loop must change that test, or the loop never ends. Here a timer counts down to zero."),
      gd(`extends Node

func _ready() -> void:
\tvar seconds_left: int = 3
\twhile seconds_left > 0:
\t\tprint("Time left: ", seconds_left)
\t\tseconds_left -= 1
\tprint("Round over!")`, { title: "countdown.gd", caption: "seconds_left -= 1 removes one each pass, so the condition eventually becomes false." }),
      table(["Loop", "Use it when", "Game example"], [
        ["`for x in range(n)`", "You know how many times to repeat", "Spawn 5 coins, deal 3 cards"],
        ["`for item in array`", "You want each item in a collection", "Check every item in the inventory"],
        ["`while condition`", "You repeat until something changes", "Countdown, wait for the player to charge a jump"],
      ]),
      check("What happens if a while loop's condition never becomes false?", ["The loop runs once", "The game freezes in an endless loop", "Godot turns it into a for loop"], 1, "The loop keeps asking the same true question forever, so the game stops responding."),
      h("Step 3 — Control loops with break and continue"),
      p("`break` leaves the loop immediately. `continue` skips the rest of this pass and starts the next one. Use them when a loop finds what it needs or wants to ignore an item."),
      gd(`extends Node

func _ready() -> void:
\tfor slot in range(1, 6):
\t\tif slot == 3:
\t\t\tcontinue
\t\tif slot == 5:
\t\t\tbreak
\t\tprint("Checking slot ", slot)`, { title: "inventory_slots.gd", caption: "Slot 3 is skipped, and the loop stops before printing slot 5." }),
      check("What prints for the loop above?", ["Checking slot 1, 2, 4", "Checking slot 1, 2, 3, 4", "Checking slot 1, 2, 3, 4, 5"], 0, "continue skips slot 3, then break stops the whole loop when slot reaches 5."),
      h("Worked example: a score counter with a bonus every third point"),
      gd(`extends Node

func _ready() -> void:
\tvar total: int = 0
\tfor point in range(1, 7):
\t\ttotal += 1
\t\tif point % 3 == 0:
\t\t\ttotal += 2
\t\t\tprint("Bonus on point ", point)
\tprint("Final score: ", total)`, { title: "Worked example: score counter with bonuses", caption: "% gives the remainder. point % 3 == 0 is true on points 3 and 6." }),
      table(["Line", "What happens"], [
        ["`for point in range(1, 7):`", "Visits 1, 2, 3, 4, 5 and 6."],
        ["`total += 1`", "Adds one point for every pass."],
        ["`if point % 3 == 0:`", "Checks whether the point number divides by 3."],
        ["`total += 2`", "Adds the bonus on points 3 and 6."],
        ["`print(\"Final score: \", total)`", "Runs after the loop ends. total is 6 + 4 = 10."],
      ]),
      warn("If a `while` loop never changes the value in its condition, the game freezes and you must stop it from the editor. Check that the loop body changes that value, and avoid waiting for input inside a tight `while` loop in `_process`."),
      h("What to remember"),
      ul(
        "`for` is for a known number of passes or each item in a collection.",
        "`range(n)` starts at 0 and stops before n; `range(1, 7)` gives 1 to 6.",
        "`while` repeats until its condition becomes false, so change that value inside the loop.",
        "`break` exits the loop; `continue` skips to the next pass.",
      ),
    ],
    practice: {
      title: "Score counter and countdown",
      fileName: "loop_practice.gd",
      brief: "Build a script that adds 3 points for each of the first five pickups, then prints a countdown from 3 to liftoff. Run it and check both loops work.",
      steps: [
        "Create a scene with a **Node** root, save it as `loop_practice.tscn`, and attach `loop_practice.gd`.",
        "Paste the code below and press **F6**. The Output panel should show the total 15 and then a countdown ending in `Liftoff!`.",
        "Change the score loop so you get 5 pickups instead of 3 and predict the final total before running.",
        "If the editor stops responding, you likely have an infinite `while` loop. Stop the running scene, then check that the condition changes inside the loop. If only one line prints, check the indentation of the lines inside each loop.",
      ],
      code: `extends Node

func _ready() -> void:
\tvar score: int = 0
\tfor pickup in range(3):
\t\tscore += 5
\t\tprint("Pickup ", pickup + 1, ": ", score)
\tprint("Final score: ", score)
\tvar count: int = 3
\twhile count > 0:
\t\tprint("Countdown: ", count)
\t\tcount -= 1
\tprint("Liftoff!")`,
      outcome: "The Output panel shows three pickups ending at score 15, then Countdown 3, 2, 1, then Liftoff!",
      checks: [
        "The for loop prints three pickup lines",
        "The while loop counts down 3, 2, 1 and ends with Liftoff!",
        "I changed the pickup count and predicted the new total correctly",
        "I can explain why the while loop stops",
      ],
      hints: [
        "The while loop stops because `count -= 1` makes `count > 0` false after three passes.",
        "`range(3)` gives 0, 1, 2. Use `pickup + 1` if you want to print pickup 1 to 3.",
      ],
    },
    quiz: [
      {
        q: "What does `range(2, 5)` produce?",
        options: ["2, 3, 4, 5", "2, 3, 4", "0, 1, 2, 3, 4", "2, 5"],
        answer: 1,
        why: "range(from, to) starts at 2 and stops before 5, so the values are 2, 3 and 4.",
      },
      {
        q: "Which while loop will end?",
        options: ["`while health > 0:` with nothing changing health", "`while energy > 0:` with `energy -= 1` inside", "`while true:` with only a print inside"],
        answer: 1,
        why: "Subtracting 1 from energy each pass eventually makes energy > 0 false. The other two conditions never change.",
      },
    ],
    terms: glossary(
      ["loop", "Code that repeats a block until a condition or sequence finishes."],
      ["iteration", "One pass through the body of a loop."],
      ["infinite loop", "A loop whose condition never becomes false, which freezes the game."],
      ["range()", "A built-in that produces a list of numbers for a for loop."],
    ),
    exercises: [
      exercise("predict", "How many times does this loop print `Hi`?\n\n```gdscript\nfor i in range(1, 4):\n\tprint(\"Hi\")\n```", ["2", "3", "4"], 1, "range(1, 4) gives 1, 2 and 3. That is three passes."),
      exercise("debug", "Find why the game freezes:\n\n```gdscript\nvar lives: int = 3\nwhile lives > 0:\n\tprint(\"Try again\")\n```", ["The condition never changes to false", "print() cannot be used inside while", "lives must be a String"], 0, "Nothing inside the loop changes lives, so lives > 0 stays true forever. Add lives -= 1 inside the loop."),
      exercise("complete", "Fill the blank so the countdown reaches 0:\n\n```gdscript\nvar timer: int = 3\nwhile timer > 0:\n\tprint(timer)\n\t___(1)\n```", ["timer += 1", "timer -= 1", "timer == 1"], 1, "timer -= 1 subtracts one each pass, so the condition timer > 0 becomes false after three passes."),
      exercise("modify", "Change the wave loop so it prints `Wave 1` to `Wave 8`, one per line. Assume a function body already exists.", "Sample:\nfor wave in range(8):\n\tprint(\"Wave \", wave + 1)", -1, "range(8) gives 0 to 7, and adding 1 prints 1 to 8. The indentation under for must be one tab."),
      exercise("explain", "When would you use a while loop instead of a for loop? Give a game example.", "Sample: I use while when I do not know the exact number of passes in advance and the loop should run until something changes, such as a countdown that ends or waiting for a player to hold a button long enough to charge a jump.", -1, "for is for a known count or list; while is for repeating until a condition changes."),
    ],
    docs: [
      doc("GDScript basics — while and for", `${GD}tutorials/scripting/gdscript/gdscript_basics.html`, "Loop syntax, range() and loop control in the official reference."),
      doc("GDScript style guide", `${GD}tutorials/scripting/gdscript/gdscript_styleguide.html`, "Naming and indentation rules for readable loops."),
    ],
  }),

  /* ------------------------------------------------------------------ G28 */
  godotLesson("G28", {
    title: "Arrays",
    stage: 2,
    topic: "gdscript",
    blurb: "Store an ordered list of values, read them by index, add and remove items, and loop through an inventory.",
    minutes: 12,
    outcome: "You can create an array in GDScript, access and change its items, and loop over them to manage a small game inventory.",
    objectives: [
      "Create an array and read items by their index",
      "Add, remove and check items with append, erase and has",
      "Loop through an array and report its size",
    ],
    prerequisites: ["G27"],
    keywords: ["arrays", "inventory", "index", "append", "erase", "list", "collection"],
    videoQuery: "Godot 4 GDScript arrays tutorial inventory",
    revisionObjectives: [
      "Predict the index or size of an array after changes",
      "Choose append, erase or has for an inventory task",
      "Fix an off-by-one array error",
    ],
    body: [
      p("A variable holds one value. An **array** holds an ordered list of values under one name: every item in an inventory, every coin in a level, every enemy in a wave. Items keep their order, and each one has a numbered position called an **index**."),
      h("Step 1 — Create an array and read its items"),
      p("Square brackets create an array. Indexes start at **0**, so the first item is `[0]`. In Godot 4 you can add a type such as `Array[String]` to keep every item the same kind."),
      gd(`extends Node

func _ready() -> void:
\tvar inventory: Array[String] = ["potion", "key", "apple"]
\tprint(inventory[0])
\tprint(inventory[2])
\tprint("Items: ", inventory.size())`, { title: "inventory_list.gd", caption: "Index 0 is potion, index 1 is key, index 2 is apple. size() returns 3." }),
      p("Run with **F6**. Then try `print(inventory[3])` and read the error in the Output panel. There are only three items, so index 3 does not exist."),
      check("What is `inventory[1]` in the array above?", ["potion", "key", "apple"], 1, "Index 0 is potion, so index 1 is the second item, key."),
      h("Step 2 — Add, remove and check items"),
      p("Arrays have built-in methods. `append(value)` adds to the end, `erase(value)` removes the first matching item, and `has(value)` tells you whether an item is present without changing the array."),
      gd(`extends Node

func _ready() -> void:
\tvar inventory: Array[String] = ["potion", "key"]
\tinventory.append("apple")
\tinventory.erase("potion")
\tif inventory.has("key"):
\t\tprint("You can open the door.")
\tprint(inventory)`, { title: "inventory_edit.gd", caption: "append adds apple to the end; erase removes potion. The array is now [key, apple]." }),
      table(["Method", "What it does", "Example"], [
        ["`append(x)`", "Adds x to the end", "`bag.append(\"sword\")`"],
        ["`erase(x)`", "Removes the first x that matches", "`bag.erase(\"apple\")`"],
        ["`has(x)`", "Returns true if x is in the array", "`if bag.has(\"key\")`"],
        ["`size()`", "Returns the number of items", "`print(bag.size())`"],
        ["`is_empty()`", "Returns true when there are no items", "`if bag.is_empty()`"],
      ]),
      check("What is the array after `var bag = [\"a\", \"b\"]; bag.append(\"c\"); bag.erase(\"a\")`?", ["[a, b, c]", "[b, c]", "[b]"], 1, "append puts c at the end, then erase removes a. The order of the rest stays b, c."),
      h("Step 3 — Loop through every item"),
      p("Use `for item in array` to visit each item in order. This is safer than counting indexes by hand because it works even when the array grows or shrinks."),
      gd(`extends Node

func _ready() -> void:
\tvar scores: Array[int] = [10, 25, 7]
\tvar total: int = 0
\tfor value in scores:
\t\ttotal += value
\tprint("Total score: ", total)`, { title: "sum_scores.gd", caption: "The loop visits 10, 25 and 7, adding each one to total." }),
      check("What does the sum script print?", ["32", "42", "10, 25, 7"], 1, "The loop adds each value: 10 + 25 + 7 = 42. total starts at 0."),
      h("Worked example: a small inventory report"),
      gd(`extends Node

func _ready() -> void:
\tvar bag: Array[String] = ["potion", "coin", "key"]
\tbag.append("apple")
\tif bag.has("key"):
\t\tprint("Locked door: ready to open")
\tfor item in bag:
\t\tprint("- ", item)
\tprint("You carry ", bag.size(), " items.")`, { title: "Worked example: inventory report", caption: "append, has and a for loop combine to create a readable report." }),
      table(["Line", "What happens"], [
        ["`var bag: Array[String] = ...`", "Creates a typed list that only accepts text items."],
        ["`bag.append(\"apple\")`", "Adds apple to the end, making four items."],
        ["`if bag.has(\"key\"):`", "Checks membership without removing anything."],
        ["`for item in bag:`", "Visits potion, coin, key and apple in order."],
        ["`bag.size()`", "Returns 4, the number of items now in the list."],
      ]),
      warn("Trying to read an index that does not exist (such as `bag[4]` when there are four items) gives an \u201cIndex p_out_of_bounds\u201d error. Check `bag.size()` or use a `for` loop. Also remember that a typed `Array[String]` rejects numbers; use `Array[int]` or no type when mixing."),
      h("What to remember"),
      ul(
        "Arrays keep an ordered list of values, and indexes start at 0.",
        "`append` adds, `erase` removes one match, `has` checks membership.",
        "`size()` counts the items; the last valid index is `size() - 1`.",
        "Use `for item in array` to visit every item safely.",
      ),
    ],
    practice: {
      title: "Manage a small game inventory",
      fileName: "inventory.gd",
      brief: "Create an inventory array, add a shield, remove a potion, and print each remaining item with its slot number. Run it in Godot and check the report.",
      steps: [
        "Create a new scene with a **Node** root, save it as `inventory.tscn`, and attach `inventory.gd`.",
        "Paste the code below and press **F6**. The Output panel should list three items and say `Total items: 3`.",
        "Add `\"rope\"` to the array, run again, and check that the loop shows it without any index changes.",
        "If you get an index error, you tried to read a slot that does not exist. Use `for` instead of fixed numbers. If the typed array rejects a value, check that every item is a string in quotes.",
      ],
      code: `extends Node

func _ready() -> void:
\tvar bag: Array[String] = ["potion", "key", "apple"]
\tbag.append("shield")
\tbag.erase("potion")
\tif bag.has("key"):
\t\tprint("The key is in the bag.")
\tfor item in bag:
\t\tprint("- ", item)
\tprint("Total items: ", bag.size())`,
      outcome: "The Output panel says the key is in the bag, lists key, apple and shield, and ends with Total items: 3.",
      checks: [
        "The script runs and prints the bag report",
        "The potion is gone and the shield is in the list",
        "I can explain why the loop still shows every item after adding one",
      ],
      hints: [
        "If the array type rejects a new item, make sure it is in quotes: `bag.append(\"rope\")`.",
        "`erase` removes one matching item. Calling it with a value that is not there does nothing and does not crash.",
      ],
    },
    quiz: [
      {
        q: "What does `var coins = [5, 10, 15]` return for `coins[2]`?",
        options: ["5", "10", "15", "Error"],
        answer: 2,
        why: "Indexes start at 0: [0] is 5, [1] is 10 and [2] is 15.",
      },
      {
        q: "Which call tells you whether an array contains `\"key\"` without removing it?",
        options: ["`bag.erase(\"key\")`", "`bag.has(\"key\")`", "`bag.append(\"key\")`"],
        answer: 1,
        why: "has() returns true or false. erase() removes an item and append() adds one.",
      },
    ],
    terms: glossary(
      ["array", "An ordered list of values stored under one variable name. A Python **list** is the closest idea."],
      ["index", "The numbered position of an item in an array, starting at 0."],
      ["append()", "A method that adds a value to the end of an array."],
      ["out of bounds", "Trying to read or write an index that is outside the array."],
    ),
    exercises: [
      exercise("predict", "What does this print?\n\n```gdscript\nvar items = [\"coin\", \"gem\"]\nitems.append(\"key\")\nprint(items[1])\n```", ["coin", "gem", "key"], 1, "After append the array is [coin, gem, key]. Index 1 is gem."),
      exercise("debug", "Find the bug:\n\n```gdscript\nvar weapons = [\"sword\", \"bow\"]\nprint(weapons[2])\n```", ["Index 2 is out of bounds; use weapons[1] or weapons.size() - 1", "sword must be in single quotes", "var cannot store strings"], 0, "The valid indexes are 0 and 1. Reading index 2 causes an index out-of-bounds error."),
      exercise("complete", "Fill the blank to add `\"torch\"` to the end of `bag`:\n\n`bag.___(\"torch\")`", ["append", "erase", "has"], 0, "append adds a new item to the end of the array."),
      exercise("modify", "Add 5 points to every score in `var scores = [2, 4, 6]` and print the new total. Write the loop.", "Sample:\nvar scores = [2, 4, 6]\nvar total = 0\nfor score in scores:\n\ttotal += score + 5\nprint(total)", -1, "The loop adds score + 5 for each of the three values (7 + 9 + 11 = 27). Range-based loops or index loops also work."),
      exercise("explain", "Why is a for loop usually safer than reading `bag[0]`, `bag[1]`, `bag[2]` by hand?", "Sample: The array can grow or shrink while the game runs. A for loop checks every item that is actually in the array, so it does not crash with an out-of-bounds error when the size changes.", -1, "A for loop follows the current contents; fixed indexes can point past the end after changes."),
    ],
    docs: [
      doc("GDScript basics — arrays", `${GD}tutorials/scripting/gdscript/gdscript_basics.html`, "Array syntax, typed arrays and built-in methods."),
      doc("Array class reference", `${GD}classes/class_array.html`, "Every array method and its behaviour."),
    ],
  }),

  /* ------------------------------------------------------------------ G29 */
  godotLesson("G29", {
    title: "Dictionaries",
    stage: 2,
    topic: "gdscript",
    blurb: "Store labelled game data as key-value pairs: look up stats by name, add new entries and walk through each key.",
    minutes: 12,
    outcome: "You can create a dictionary in GDScript, read and change values by key, and loop through its entries to display game data.",
    objectives: [
      "Create a dictionary and read values by key",
      "Add and update entries safely with get and has",
      "Loop through keys and values to show player statistics",
    ],
    prerequisites: ["G28"],
    keywords: ["dictionaries", "dictionary", "key value", "player stats", "get", "has"],
    videoQuery: "Godot 4 GDScript dictionaries tutorial",
    revisionObjectives: [
      "Choose a dictionary instead of an array for labelled data",
      "Predict a value looked up by key",
      "Fix a missing-key access error",
    ],
    body: [
      p("An array works when you want items in order. A **dictionary** works when each value needs a name. Player stats such as `\"health\"`, `\"speed\"` and `\"level\"` are easier to read as `stats[\"health\"]` than as `stats[2]`. Each entry is a **key-value pair**."),
      h("Step 1 — Create a dictionary and read a value"),
      p("Curly braces create a dictionary. Write `\"key\": value`, with a comma between entries. Keys are usually strings, though they can be other values. Use square brackets with the key to read an entry."),
      gd(`extends Node

func _ready() -> void:
\tvar player: Dictionary = {"name": "Alex", "health": 100, "speed": 250.0}
\tprint(player["name"])
\tprint("Health: ", player["health"])
\tprint("Speed: ", player["speed"])`, { title: "player_stats.gd", caption: "Each value is found by its key, not by a number." }),
      p("Run with **F6**. Change `\"Alex\"` to your own name and run again. Notice that the order you print is the order you wrote the print lines, not the order in the dictionary."),
      check("Which value does `player[\"speed\"]` return?", ["Alex", "100", "250.0"], 2, "The key speed holds 250.0. Keys are case-sensitive, so \"Speed\" would not match."),
      h("Step 2 — Add, change and check entries"),
      p("Assign to a key to add it or change it. Use `has(key)` to check that a key exists before reading it, and `get(key, default)` to read a value with a fallback when the key is missing."),
      gd(`extends Node

func _ready() -> void:
\tvar stats: Dictionary = {"health": 80, "coins": 0}
\tstats["coins"] = 5
\tstats["shield"] = true
\tif stats.has("shield"):
\t\tprint("Shield: ", stats["shield"])
\tprint("Armour: ", stats.get("armour", 0))`, { title: "stats_edit.gd", caption: "stats[\"coins\"] = 5 updates an existing key. stats[\"shield\"] = true adds a new one." }),
      table(["Pattern", "What it does", "When to use it"], [
        ["`stats[key]`", "Reads the value; errors if the key is missing", "You know the key exists"],
        ["`stats[key] = value`", "Adds a new entry or updates an old one", "Saving or changing a stat"],
        ["`stats.has(key)`", "Returns true if the key exists", "Before reading optional data"],
        ["`stats.get(key, fallback)`", "Reads the value or returns the fallback", "Safe lookup with a default"],
        ["`stats.erase(key)`", "Removes an entry", "Removing a status effect"],
      ]),
      check("What prints for `stats.get(\"armour\", 0)` when `armour` is not in the dictionary?", ["0", "armour", "null"], 0, "get returns the default value you pass as the second argument when the key is missing."),
      h("Step 3 — Loop through keys and values"),
      p("A `for` loop over a dictionary visits its keys. Use `stats[key]` or `stats.keys()` to get values. Godot keeps insertion order for dictionaries, but do not rely on that order for game rules."),
      gd(`extends Node

func _ready() -> void:
\tvar stats: Dictionary = {"health": 100, "coins": 12, "level": 3}
\tfor key in stats:
\t\tprint(key, ": ", stats[key])`, { title: "stats_loop.gd", caption: "key takes each key name in turn; stats[key] reads the matching value." }),
      check("In `for key in stats`, what does `key` hold?", ["Each value, such as 100", "Each key name, such as health", "The number of entries"], 1, "Looping over a dictionary visits its keys. Read the value with stats[key]."),
      h("Worked example: player statistics report"),
      gd(`extends Node

func _ready() -> void:
\tvar stats: Dictionary = {
\t\t"name": "Alex",
\t\t"health": 100,
\t\t"coins": 12,
\t}
\tstats["coins"] = stats["coins"] + 3
\tstats["has_key"] = true
\tif stats.get("has_key", false):
\t\tprint(stats["name"], " can open the door.")
\tfor key in stats:
\t\tprint(key, " = ", stats[key])`, { title: "Worked example: player statistics report", caption: "The dictionary grows as the game learns new facts about the player." }),
      table(["Line", "What happens"], [
        ["`var stats: Dictionary = { ... }`", "Creates three entries: name, health and coins."],
        ["`stats[\"coins\"] = stats[\"coins\"] + 3`", "Reads 12, adds 3 and stores 15 back under coins."],
        ["`stats[\"has_key\"] = true`", "Adds a brand new key named has_key."],
        ["`stats.get(\"has_key\", false)`", "Safely reads the key with false as the fallback."],
        ["`for key in stats:`", "Prints every key and its current value."],
      ]),
      warn("Reading a key that is missing, such as `stats[\"armour\"]`, stops the script with an \u201cInvalid access to property or key\u201d error. Use `has()` or `get()` when the key might be absent. Keys are case-sensitive: `\"Health\"` and `\"health\"` are two different entries."),
      h("What to remember"),
      ul(
        "Dictionaries store named values as key-value pairs in `{}`.",
        "Read and write with `stats[key]`; check first with `has()` or safely use `get(key, fallback)`.",
        "Assigning to a new key adds it; assigning to an existing key updates it.",
        "Looping over a dictionary gives you each key so you can read its value.",
      ),
    ],
    practice: {
      title: "Build a player statistics dictionary",
      fileName: "player_stats.gd",
      brief: "Create a dictionary with name, health, coins and level. Update the coins, add a has_key entry, and print a tidy report from a loop.",
      steps: [
        "Create a new scene with a **Node** root, save it as `player_stats.tscn`, and attach `player_stats.gd`.",
        "Paste the code below and press **F6**. The Output panel should show a line for every stat with coins equal to 15.",
        "Add a new key `\"armour\"` with value `5`, run again, and confirm the loop includes it without changing any other code.",
        "If reading a missing key crashes the script, switch to `stats.get(\"key\", default)` or check `has()` first. If a key update creates a separate entry, check your spelling and capital letters.",
      ],
      code: `extends Node

func _ready() -> void:
\tvar stats: Dictionary = {
\t\t"name": "Alex",
\t\t"health": 100,
\t\t"coins": 12,
\t\t"level": 3,
\t}
\tstats["coins"] = stats["coins"] + 3
\tstats["has_key"] = true
\tif stats.get("has_key", false):
\t\tprint(stats["name"], " is ready for the locked door.")
\tfor key in stats:
\t\tprint(key, ": ", stats[key])`,
      outcome: "The Output panel prints the ready message, then one line for each stat with coins: 15, and the total number of entries is 5.",
      checks: [
        "The script runs and prints a line for each dictionary entry",
        "Coins are 15 after the update",
        "I added a new key and the loop printed it automatically",
        "I know how to read a key safely when it might be missing",
      ],
      hints: [
        "Use `stats.get(\"armour\", 0)` when you are not sure the key exists.",
        "Curly braces and commas separate entries. A missing comma between entries causes a parser error.",
      ],
    },
    quiz: [
      {
        q: "Which dictionary is written correctly?",
        options: ["`{\"health\": 100, \"speed\": 250}`", "`[\"health\": 100, \"speed\": 250]`", "`{\"health\" = 100, \"speed\" = 250}`"],
        answer: 0,
        why: "Dictionaries use curly braces, a colon between key and value, and commas between entries.",
      },
      {
        q: "What is the safest way to read `stats[\"armour\"]` when the player may not have armour yet?",
        options: ["`stats[\"armour\"]` directly", "`stats.get(\"armour\", 0)`", "`stats.append(0)`"],
        answer: 1,
        why: "get() returns the fallback 0 when the key is missing. Direct bracket access would stop the script with an error.",
      },
    ],
    terms: glossary(
      ["dictionary", "A collection of key-value pairs where each value is found by its key."],
      ["key", "The label used to look up a value in a dictionary."],
      ["key-value pair", "One entry in a dictionary: a key and the value stored under it."],
      ["get()", "A dictionary method that returns a value or a fallback when the key is missing."],
    ),
    exercises: [
      exercise("predict", "What does this print?\n\n```gdscript\nvar stats = {\"coins\": 4, \"level\": 2}\nstats[\"coins\"] += 3\nprint(stats[\"coins\"])\n```", ["4", "7", "32"], 1, "stats[\"coins\"] starts at 4. += 3 stores 7, so print shows 7."),
      exercise("debug", "Find the bug:\n\n```gdscript\nvar stats = {\"health\": 100}\nprint(stats[\"speed\"])\n```", ["The key speed does not exist; use has() or get() first", "Dictionaries cannot store numbers", "print() needs a second argument"], 0, "Reading a missing key causes an invalid access error. Use stats.get(\"speed\", 0) or add the key first."),
      exercise("complete", "Fill the blank to read `\"mana\"` with a fallback of 0:\n\n`var mana = stats.___(\"mana\", 0)`", ["get", "append", "erase"], 0, "get(key, default) returns the stored value or the fallback when the key is missing."),
      exercise("modify", "Add `\"potion\"` with value `3` to `var bag = {\"key\": 1}` and print how many potions the player has.", "Sample:\nvar bag = {\"key\": 1}\nbag[\"potion\"] = 3\nprint(\"Potions: \", bag[\"potion\"])", -1, "Assigning to a new key adds it. Then read it back by the same key."),
      exercise("explain", "When is a dictionary a better choice than an array?", "Sample: A dictionary is better when each value has a name and I need to look it up directly, like player stats or item properties. An array is better when I only need an ordered list, like an inventory of item names.", -1, "Use a dictionary for labelled lookups by name; use an array for an ordered list."),
    ],
    docs: [
      doc("GDScript basics — dictionaries", `${GD}tutorials/scripting/gdscript/gdscript_basics.html`, "Dictionary syntax, access and methods."),
      doc("Dictionary class reference", `${GD}classes/class_dictionary.html`, "get, has, keys, erase and the full API."),
    ],
  }),

  /* ------------------------------------------------------------------ G30 */
  godotLesson("G30", {
    title: "Node lifecycle",
    stage: 3,
    topic: "gameplay",
    blurb: "Know when your code runs: _ready once, _process every frame, _physics_process at a fixed rate, and why delta matters.",
    minutes: 13,
    outcome: "You can choose between _ready(), _process(delta) and _physics_process(delta), and explain why delta keeps movement smooth on any computer.",
    objectives: [
      "Place setup code in _ready() and frame code in _process(delta)",
      "Explain the difference between _process and _physics_process",
      "Use delta so a timer does not depend on frame rate",
    ],
    prerequisites: ["G03", "G23", "G26"],
    keywords: ["node lifecycle", "_ready", "_process", "_physics_process", "delta", "frame rate"],
    videoQuery: "Godot 4 _ready _process _physics_process delta tutorial",
    revisionObjectives: [
      "Choose the right lifecycle function for a task",
      "Explain what delta represents",
      "Predict how often a function runs",
    ],
    body: [
      p("Every node with a script gets callbacks from Godot at known times. **Lifecycle functions** are special functions with names that start with an underscore. You do not call them yourself; Godot calls them when the right moment arrives. Choosing the correct one is the difference between code that runs once and code that runs 60 times a second."),
      h("Step 1 — Set up once with _ready()"),
      p("`_ready()` runs one time, when the node and all its children have entered the scene tree. Use it to create starting values, connect signals and set up references. It is also a good place to call `print()` when you want to confirm a scene loaded."),
      gd(`extends Node2D

var score: int = 0

func _ready() -> void:
\tscore = 10
\tprint("Ready! Starting score: ", score)`, { title: "setup.gd", caption: "Godot calls _ready() once. The starting score is set here, not on every frame." }),
      p("Run with **F6**. The Output panel shows one line. That happens even if the scene stays open for a long time, because ready runs only once."),
      check("How many times does `_ready()` run when a scene starts?", ["Once for each node with a script", "Every frame", "Only when you press a key"], 0, "_ready() runs once for each node when that node enters the scene tree and is ready."),
      h("Step 2 — Run every frame with _process(delta)"),
      p("`_process(delta)` runs on every rendered frame. `delta` is the time in seconds since the previous frame, such as `0.016` at 60 frames per second. Multiply a speed by `delta` to move at the same speed on a fast or slow computer."),
      gd(`extends Node

var elapsed: float = 0.0

func _process(delta: float) -> void:
\telapsed += delta
\tif elapsed >= 1.0:
\t\telapsed = 0.0
\t\tprint("One second passed")`, { title: "timer_with_delta.gd", caption: "Adding delta each frame builds one real second, no matter how fast the computer draws frames." }),
      table(["Function", "When Godot calls it", "Use it for"], [
        ["`_ready()`", "Once, when the node enters the tree", "Setup, starting values, connecting signals"],
        ["`_process(delta)`", "Every rendered frame", "Visuals, timers, input checks, UI updates"],
        ["`_physics_process(delta)`", "At a fixed rate (60 times a second by default)", "Movement, collisions, forces"],
      ]),
      check("A computer draws 120 frames per second instead of 60. What happens to `elapsed += delta` in one real second?", ["It reaches 1.0 twice as fast", "It still reaches about 1.0", "It never reaches 1.0"], 1, "delta is half as large on each frame, so more frames add up to the same one second."),
      h("Step 3 — Use _physics_process for movement"),
      p("`_physics_process(delta)` runs at a fixed number of physics steps per second, set in **Project Settings > Physics > Common > Physics Ticks Per Second** (60 by default). Physics bodies such as `CharacterBody2D` move here so collision checks stay reliable. For simple testing, `_process` is fine; for real movement, choose `_physics_process`."),
      gd(`extends Node2D

var speed: float = 200.0

func _physics_process(delta: float) -> void:
\tposition.x += speed * delta`, { title: "mover.gd", caption: "Speed is pixels per second. Multiplying by delta converts it to pixels for this step." }),
      check("Which function should move a CharacterBody2D with move_and_slide()?", ["_ready()", "_process(delta)", "_physics_process(delta)"], 2, "Physics bodies move in _physics_process so movement and collision checks run at the fixed physics rate."),
      h("Worked example: a once-per-second pulse counter"),
      gd(`extends Node

var time_passed: float = 0.0
var pulses: int = 0

func _ready() -> void:
\tprint("Pulse node ready")

func _process(delta: float) -> void:
\ttime_passed += delta
\twhile time_passed >= 1.0:
\t\ttime_passed -= 1.0
\t\tpulses += 1
\t\tprint("Pulse ", pulses)`, { title: "Worked example: once-per-second pulse counter", caption: "_ready prints once; _process adds the frame time and prints each time a full second is reached." }),
      table(["Line", "What happens"], [
        ["`func _ready() -> void:`", "Runs once and prints the ready message."],
        ["`time_passed += delta`", "Adds this frame's slice of time to the total."],
        ["`while time_passed >= 1.0:`", "Handles a long frame that crosses a full second; a simple if can also work for most games."],
        ["`time_passed -= 1.0`", "Removes the second just counted and keeps the small remainder."],
        ["`print(\"Pulse \", pulses)`", "Shows the pulse number once per second."],
      ]),
      warn("Do not put one-time setup such as connecting a signal or adding a child inside `_process`. It would repeat every frame and cause errors or duplicate objects. Also remember the empty parentheses and type: `_process(delta: float) -> void`. A misspelled name like `_proces` is never called by Godot."),
      h("What to remember"),
      ul(
        "`_ready()` runs once for setup when the node enters the scene tree.",
        "`_process(delta)` runs every rendered frame for visuals, timers and simple checks.",
        "`_physics_process(delta)` runs at a fixed rate for movement and collisions.",
        "`delta` is the time since the previous call; multiply speeds by it for smooth results.",
      ),
    ],
    practice: {
      title: "Trace the node lifecycle in the Output panel",
      fileName: "lifecycle.gd",
      brief: "Attach a script to a Node2D that prints once in _ready, counts frames in _process, and prints a message once per second using delta. Run it for a few seconds and read the Output panel.",
      steps: [
        "Create a new scene with a **Node2D** root (or open an existing scene), save it, and attach `lifecycle.gd`.",
        "Paste the code below and press **F6**. Let the scene run for about three seconds, then look at the Output panel.",
        "Find the line `Node ready` at the top. Confirm it appears only once, while `Pulse` lines keep appearing once per second.",
        "If no Pulse lines appear, check that the function is named `_process` with the `delta: float` parameter. If Pulse prints far too often, make sure `elapsed -= 1.0` is inside the if block and indented.",
      ],
      code: `extends Node2D

var elapsed: float = 0.0
var pulses: int = 0

func _ready() -> void:
\tprint("Node ready")

func _process(delta: float) -> void:
\telapsed += delta
\tif elapsed >= 1.0:
\t\telapsed -= 1.0
\t\tpulses += 1
\t\tprint("Pulse ", pulses)`,
      outcome: "The Output panel shows `Node ready` once, then `Pulse 1`, `Pulse 2`, `Pulse 3` at about one-second intervals.",
      checks: [
        "Node ready prints only once at the start",
        "Pulse lines appear about once per second",
        "I can explain what delta is and why it is added",
        "I know which function I would use to move a physics body",
      ],
      hints: [
        "`_process` receives `delta` automatically. Do not call `_process(0.1)` yourself.",
        "If the timer runs too fast, check that `elapsed += delta` is not outside `_process` and that you subtract 1.0, not 0.1.",
      ],
    },
    quiz: [
      {
        q: "Where should you connect a button's signal when the scene loads?",
        options: ["_ready()", "_process(delta)", "Inside every frame of _physics_process"],
        answer: 0,
        why: "Connecting once in _ready() avoids duplicate connections. Doing it every frame would connect the same signal many times.",
      },
      {
        q: "What does `delta` tell you inside `_process(delta)`?",
        options: ["The number of nodes in the scene", "Seconds since the previous frame", "The player's score"],
        answer: 1,
        why: "delta is the frame time in seconds. Multiplying movement by delta keeps speed the same across different frame rates.",
      },
    ],
    terms: glossary(
      ["lifecycle function", "A function such as _ready or _process that Godot calls at a set time."],
      ["frame", "One picture drawn by the game. _process runs once per frame."],
      ["delta", "The time in seconds since the previous call, used for frame-rate independent movement."],
      ["physics tick", "A fixed step of the physics simulation, 60 per second by default."],
    ),
    exercises: [
      exercise("predict", "How many times does this print `Tick` in one second if `_process` runs 60 times and each delta is about 0.016?\n\n```gdscript\nfunc _process(delta):\n\tprint(\"Tick\")\n```", ["Once", "About 60 times", "About 1000 times"], 1, "_process runs on every rendered frame, so at 60 frames per second it prints about 60 times."),
      exercise("debug", "Find the bug:\n\n```gdscript\nfunc _proces(delta: float) -> void:\n\tposition.x += 100 * delta\n```", ["The function name is misspelled; Godot never calls _proces", "position.x cannot be changed in GDScript", "delta must be an int"], 0, "Godot calls the exact name _process. With _proces, the script compiles but the function never runs."),
      exercise("complete", "Fill the blank so the node moves 300 pixels per second:\n\n```gdscript\nfunc _physics_process(delta: float) -> void:\n\tposition.x += 300 * ___```", ["delta", "60", "score"], 0, "Multiplying speed by delta converts pixels per second into pixels for this physics step."),
      exercise("modify", "Change the lifecycle practice script so it prints `Pulse` every 0.5 seconds instead of 1 second.", "Sample:\nChange both 1.0 values to 0.5:\nif elapsed >= 0.5:\n\telapsed -= 0.5", -1, "Subtracting the same threshold you compare against keeps the timer accurate. Half a second gives two pulses per second."),
      exercise("explain", "Why does movement code multiply speed by delta?", "Sample: Speed is measured in pixels per second, but _process runs a different number of times per second on different computers. delta is the time since the last frame, so speed * delta is the distance for that frame. Multiplying keeps the total distance per second the same.", -1, "delta turns a per-second speed into the distance for this single frame."),
    ],
    docs: [
      doc("Idle and physics processing", `${GD}tutorials/scripting/idle_and_physics_processing.html`, "Official guide to _process, _physics_process and delta."),
      doc("Node class reference", `${GD}classes/class_node.html`, "Ready, process and physics_process callbacks."),
    ],
  }),

  /* ------------------------------------------------------------------ G31 */
  godotLesson("G31", {
    title: "Vectors",
    stage: 3,
    topic: "physics",
    blurb: "Use Vector2 and Vector3 to describe positions, directions and velocity, then move an object with real vector maths.",
    minutes: 13,
    outcome: "You can create Vector2 values, read their X and Y parts, and use direction and speed to move an object in 2D space.",
    objectives: [
      "Create a Vector2 and read its x and y values",
      "Add, subtract and scale vectors with + and *",
      "Normalise a direction so moving diagonally is not faster",
    ],
    prerequisites: ["G30"],
    keywords: ["vectors", "Vector2", "Vector3", "direction", "velocity", "normalized", "position"],
    videoQuery: "Godot 4 Vector2 vectors explained GDScript movement",
    revisionObjectives: [
      "Read x and y from a Vector2",
      "Explain why normalised directions keep speed constant",
      "Fix diagonal movement that is too fast",
    ],
    body: [
      p("A single number can describe speed or health, but not a place or a direction. A **vector** groups numbers that belong together: `Vector2(x, y)` gives a point or direction on a 2D screen, and `Vector3(x, y, z)` does the same in 3D. Positions, velocities and directions are all vectors."),
      h("Step 1 — Create a Vector2 and read its parts"),
      p("In Godot 2D, X grows to the right and Y grows **down**. `Vector2(100, 50)` means 100 pixels right and 50 pixels down from the origin. You can read the parts with `.x` and `.y` or change them one at a time."),
      gd(`extends Node2D

func _ready() -> void:
\tvar start := Vector2(100, 50)
\tprint("x = ", start.x, ", y = ", start.y)
\tvar end := start + Vector2(40, 20)
\tprint("end = ", end)`, { title: "points.gd", caption: "Adding two vectors adds their parts: (100+40, 50+20) gives (140, 70)." }),
      p("Run with **F6** and read the Output panel. On screen, positive Y points down, so `y = 70` is lower than `y = 50`."),
      check("What is `Vector2(10, 20) + Vector2(5, -5)`?", ["Vector2(15, 15)", "Vector2(15, 25)", "Vector2(50, 100)"], 0, "Add the x parts (10 + 5 = 15) and the y parts (20 + -5 = 15)."),
      h("Step 2 — Use vectors for direction and velocity"),
      p("A **direction** describes which way to go, usually with length 1. A **velocity** combines direction and speed, in pixels per second. `Vector2.RIGHT` is `(1, 0)`, `Vector2.LEFT` is `(-1, 0)`, and `Vector2.UP` is `(0, -1)`."),
      gd(`extends Node2D

var speed: float = 250.0
var direction := Vector2.RIGHT

func _process(delta: float) -> void:
\tposition += direction * speed * delta`, { title: "move_direction.gd", caption: "direction says which way, speed says how fast, delta keeps it smooth." }),
      table(["Expression", "Result", "Meaning"], [
        ["`Vector2(3, 4).length()`", "`5.0`", "Length of the vector"],
        ["`Vector2(3, 4).normalized()`", "`Vector2(0.6, 0.8)`", "Same direction, length 1"],
        ["`Vector2.RIGHT * 200`", "`Vector2(200, 0)`", "Direction scaled to 200 pixels per second"],
        ["`Vector2(5, 5).normalized()`", "`Vector2(0.707, 0.707)`", "Diagonal direction with length 1"],
      ]),
      p("Why normalise? `Vector2(1, 1)` has length about 1.414, so moving diagonally with raw (1, 1) is faster than moving right. Normalising keeps every direction at the same speed."),
      check("Which vector is normalised (length 1)?", ["Vector2(1, 1)", "Vector2(0.6, 0.8)", "Vector2(3, 4)"], 1, "0.6 squared plus 0.8 squared is 0.36 + 0.64 = 1, so its length is 1. The other two have lengths above 1."),
      h("Step 3 — Flip direction and change speed"),
      p("Multiplying a vector by a number scales it. Multiplying by a negative number reverses it. You can subtract positions to find the vector from one object to another, then normalise it to get a direction."),
      gd(`extends Node2D

func _ready() -> void:
\tvar player := Vector2(100, 100)
\tvar coin := Vector2(400, 500)
\tvar to_coin := coin - player
\tprint("Distance: ", to_coin.length())
\tprint("Direction: ", to_coin.normalized())`, { title: "towards_coin.gd", caption: "coin - player points from the player to the coin." }),
      check("What is the direction from `(0, 0)` to `(0, -10)`?", ["Vector2.DOWN", "Vector2.UP", "Vector2.RIGHT"], 1, "A negative Y points up on screen, so the normalised direction is (0, -1), which is Vector2.UP."),
      h("Worked example: smooth diagonal movement with a speed limit"),
      gd(`extends Node2D

var speed: float = 300.0

func _process(delta: float) -> void:
\tvar direction := Vector2.ZERO
\tif Input.is_action_pressed("ui_right"):
\t\tdirection.x += 1
\tif Input.is_action_pressed("ui_down"):
\t\tdirection.y += 1
\tif direction.length() > 0:
\t\tdirection = direction.normalized()
\tposition += direction * speed * delta`, { title: "Worked example: diagonal movement at a steady speed", caption: "Raw input builds (1, 1). normalized() turns it into (0.707, 0.707), so the diagonal speed matches horizontal speed." }),
      table(["Line", "What happens"], [
        ["`var direction := Vector2.ZERO`", "Starts with no movement this frame."],
        ["`direction.x += 1`", "Adds rightward input to the x part."],
        ["`direction.length() > 0`", "Guards the normalise step so a zero vector is not used by accident."],
        ["`direction = direction.normalized()`", "Makes the direction length 1, including diagonals."],
        ["`position += direction * speed * delta`", "Moves at a steady speed in pixels per second."],
      ]),
      warn("Do not add a raw diagonal like `Vector2(1, 1) * speed` unless you want diagonal movement to be faster. Also do not mix `Vector2` and `Vector3` in one calculation: a 2D position plus a Vector3 causes an error. Convert explicitly if you move between 2D and 3D."),
      h("What to remember"),
      ul(
        "`Vector2(x, y)` stores a 2D point or direction; in Godot 2D, Y points down.",
        "Add and subtract vectors part by part; multiply by a number to scale length and flip direction.",
        "`normalized()` keeps the direction but sets length to 1, so diagonals are not faster.",
        "Velocity is direction multiplied by speed, then multiplied by delta in movement code.",
      ),
    ],
    practice: {
      title: "Move a shape in a diagonal direction",
      fileName: "vector_move.gd",
      brief: "Attach a script to a Node2D with a visible Polygon2D or ColorRect child. Make it move diagonally with a normalised direction, then change direction and check the speed stays steady.",
      steps: [
        "Create a new scene with a **Node2D** root. Add a **ColorRect** child in the Inspector, set its size to `(40, 40)` and its colour to something bright. Save the scene and attach `vector_move.gd` to the root.",
        "Paste the code below and press **F6**. The square should move down and right at a steady speed.",
        "Change `direction = Vector2(1, 1).normalized()` to `Vector2(1, 0)` and run again. Compare the speed: it should feel the same, just horizontal.",
        "If the square does not appear, move it away from the top-left corner or add `position = Vector2(100, 100)` in `_ready()`. If it vanishes instantly, lower `speed` or check that delta is multiplied.",
      ],
      code: `extends Node2D

@export var speed: float = 200.0
var direction := Vector2(1, 1).normalized()

func _process(delta: float) -> void:
\tposition += direction * speed * delta`,
      outcome: "A coloured square moves down and right across the window at the same steady speed as your horizontal test.",
      checks: [
        "The square moves smoothly across the window",
        "The diagonal move is not faster than the horizontal move",
        "I can read position.x and position.y and explain what each means",
      ],
      hints: [
        "In Godot 2D, positive Y is down. Vector2(1, 1) points down-right.",
        "If you forget `.normalized()`, the diagonal speed is about 1.4 times faster than horizontal.",
      ],
    },
    quiz: [
      {
        q: "What is `Vector2(6, 8).length()`?",
        options: ["10", "14", "48"],
        answer: 0,
        why: "Length uses the Pythagorean rule: the square root of 6 squared plus 8 squared, which is the square root of 100 = 10.",
      },
      {
        q: "Why do we normalise a movement direction before multiplying by speed?",
        options: ["To make diagonal movement the same speed as straight movement", "To make the sprite bigger", "To turn the vector into a number"],
        answer: 0,
        why: "A raw diagonal vector has a length above 1, which would make diagonal movement faster. Normalising sets its length to 1.",
      },
    ],
    terms: glossary(
      ["vector", "A set of numbers that describes a point, direction or velocity together."],
      ["Vector2", "A 2D vector with x and y parts."],
      ["velocity", "Speed in a given direction, such as a Vector2 in pixels per second."],
      ["normalized()", "Returns a vector with the same direction but a length of 1."],
    ),
    exercises: [
      exercise("predict", "What does this print?\n\n```gdscript\nvar v := Vector2(2, 3) + Vector2(4, 1)\nprint(v.x, \",\", v.y)\n```", ["6,4", "2,3", "8,4"], 0, "Add the x parts (2 + 4 = 6) and the y parts (3 + 1 = 4)."),
      exercise("debug", "Find the bug that makes diagonal movement too fast:\n\n```gdscript\nvar direction := Vector2(1, 1)\nposition += direction * 200 * delta\n```", ["The direction is not normalised", "delta must be added, not multiplied", "Vector2 cannot be multiplied by a number"], 0, "Vector2(1, 1) has length about 1.414. Use Vector2(1, 1).normalized() so diagonal speed matches straight speed."),
      exercise("complete", "Fill the blank to get a direction pointing straight up in 2D:\n\n`var up := Vector2.___`", ["UP", "RIGHT", "DOWN"], 0, "In Godot 2D, UP is (0, -1) because negative Y points up the screen."),
      exercise("modify", "Change `direction` so the node moves up and left instead of down and right, keeping the same speed.", "Sample:\nvar direction := Vector2(-1, -1).normalized()", -1, "Negative x moves left and negative y moves up in Godot 2D. Normalising keeps the diagonal speed correct."),
      exercise("explain", "What is the difference between a position vector and a direction vector?", "Sample: A position vector tells where something is from the origin, such as Vector2(200, 100). A direction vector tells which way to go, such as Vector2.RIGHT. Multiplying a direction by speed and delta tells how far to add to the position each frame.", -1, "Position says where; direction says which way. Adding direction * speed * delta changes position over time."),
    ],
    docs: [
      doc("Vector2 class reference", `${GD}classes/class_vector2.html`, "Vector2 constants, maths and helpers."),
      doc("Vector3 class reference", `${GD}classes/class_vector3.html`, "The 3D vector type and its operations."),
    ],
  }),

  /* ------------------------------------------------------------------ G32 */
  godotLesson("G32", {
    title: "Input actions",
    stage: 3,
    topic: "physics",
    blurb: "Use the Input Map and named actions such as move_right so one script works with a keyboard, a gamepad or remapped keys.",
    minutes: 12,
    outcome: "You can create input actions in the Input Map and detect pressed and just-pressed actions in GDScript.",
    objectives: [
      "Create named actions in Project Settings > Input Map",
      "Check held input with Input.is_action_pressed and first press with is_action_just_pressed",
      "Explain why action names are better than hard-coded key checks",
    ],
    prerequisites: ["G31", "G26"],
    keywords: ["input", "input actions", "Input Map", "is_action_pressed", "is_action_just_pressed", "keyboard"],
    videoQuery: "Godot 4 input map actions is_action_pressed tutorial",
    revisionObjectives: [
      "Create a move_right action in the Input Map",
      "Choose is_action_pressed or is_action_just_pressed for a task",
      "Explain why an action name beats KEY_SPACE in game code",
    ],
    body: [
      p("A game should not care which physical key starts a jump. It should care that the player pressed **jump**. Godot's **Input Map** gives each control a name, called an **input action**. Your script asks about the action, so a player can rebind keys or plug in a gamepad without you editing movement code."),
      h("Step 1 — Create an action in the Input Map"),
      p("Open **Project > Project Settings > Input Map**. Type `move_right` in the box and click **Add**. Find the new action in the list, click the **+** button beside it, press the **D** key (or Right arrow), and click **OK**. Close Project Settings. Godot already includes built-in UI actions such as `ui_left`, `ui_right`, `ui_accept`."),
      gd(`extends Node

func _ready() -> void:
\tprint("Input actions ready")`, { title: "setup_input.gd", caption: "No code is needed to define the action; the Input Map stores it in project.godot." }),
      p("Check that `move_right` appears under Input Map with a key event beside it. Save the project with **Ctrl+S**. The action is now available to every script in this project."),
      check("Where do you create a named action like `move_right`?", ["Project Settings > Input Map", "The Output panel", "The script's _ready function"], 0, "The Input Map tab lists actions and the keys, mouse buttons or gamepad buttons that trigger them."),
      h("Step 2 — Detect held and just-pressed input"),
      p("`Input.is_action_pressed(\"move_right\")` is true on every frame while the action is held. `Input.is_action_just_pressed(\"move_right\")` is true only on the single frame it first goes down. Use the first for walking and the second for actions that should happen once, such as jumping or opening a menu."),
      gd(`extends Node

func _process(_delta: float) -> void:
\tif Input.is_action_pressed("move_right"):
\t\tprint("Holding right")
\tif Input.is_action_just_pressed("move_right"):
\t\tprint("Just started moving right")`, { title: "detect_input.gd", caption: "Holding prints continuously; just pressed prints once at the start of the hold." }),
      table(["Call", "True when", "Typical use"], [
        ["`Input.is_action_pressed(\"jump\")`", "The action is held now", "Walking, aiming, charging"],
        ["`Input.is_action_just_pressed(\"jump\")`", "The action went down this frame", "Jump, shoot, open menu"],
        ["`Input.is_action_just_released(\"jump\")`", "The action was let go this frame", "Release a charged shot"],
        ["`Input.get_vector(\"left\", \"right\", \"up\", \"down\")`", "Returns a direction from four actions", "Clean 2D movement input"],
      ]),
      check("Which call should trigger a jump only once when the player presses Space?", ["Input.is_action_pressed(\"jump\")", "Input.is_action_just_pressed(\"jump\")", "Input.get_vector(\"jump\")"], 1, "just_pressed is true for one frame only, which is what a single jump press needs."),
      h("Step 3 — Use get_axis and get_vector for movement"),
      p("`Input.get_axis(\"move_left\", \"move_right\")` returns -1, 0 or 1. `Input.get_vector` combines four actions into one `Vector2` and keeps the length at or below 1. Both read the Input Map, so they respect remapped keys."),
      gd(`extends Node

func _ready() -> void:
\tprint("Hold D and press Space")

func _process(_delta: float) -> void:
\tvar axis := Input.get_axis("ui_left", "ui_right")
\tif axis != 0.0:
\t\tprint("Horizontal axis: ", axis)
\tif Input.is_action_just_pressed("ui_accept"):
\t\tprint("Jump pressed!")`, { title: "axis_demo.gd", caption: "ui_left and ui_right are built-in actions, so this works without changing Project Settings." }),
      check("What does `Input.get_axis(\"ui_left\", \"ui_right\")` return when only Right is held?", ["-1.0", "0.0", "1.0"], 2, "The first action gives -1 and the second gives +1. Holding right returns 1.0."),
      h("Worked example: detect a custom action with a jump counter"),
      gd(`extends Node

var jumps: int = 0

func _ready() -> void:
\tprint("Press Space to jump")

func _process(_delta: float) -> void:
\tif Input.is_action_just_pressed("ui_accept"):
\t\tjumps += 1
\t\tprint("Jump number ", jumps)
\tif Input.is_action_pressed("ui_left"):
\t\tprint("Moving left")`, { title: "Worked example: jump counter and held input", caption: "just_pressed counts one jump per key press; is_action_pressed reports a held direction each frame." }),
      table(["Line", "What happens"], [
        ["`var jumps: int = 0`", "Stores how many jumps happened this run."],
        ["`Input.is_action_just_pressed(\"ui_accept\")`", "True on the frame Space or Enter goes down."],
        ["`jumps += 1`", "Counts one jump for that press."],
        ["`Input.is_action_pressed(\"ui_left\")`", "True on every frame while Left is held."],
        ["`print(...)`", "Writes the result to the Output panel."],
      ]),
      warn("An action that is not in the Input Map gives an error when you check it. Type the name exactly as you created it (`move_right`, not `move right`). Also do not put `is_action_just_pressed` inside `_physics_process` and expect it to catch every press on a fast machine; check one-shot input in `_process` unless you have a specific reason."),
      h("What to remember"),
      ul(
        "Input actions are named controls stored in Project Settings > Input Map.",
        "`is_action_pressed` is true while held; `is_action_just_pressed` is true for one frame at the start.",
        "`get_axis` and `get_vector` turn actions into movement values.",
        "Action names let players remap keys and use gamepads without code changes.",
      ),
    ],
    practice: {
      title: "Create custom movement actions and detect them",
      fileName: "input_actions.gd",
      brief: "Add your own `move_right` and `jump` actions in the Input Map, then write a script that prints when the player holds right and counts each jump press.",
      steps: [
        "Open **Project > Project Settings > Input Map**. Add `move_right` with the D key and Right arrow. Add `jump` with the Space key.",
        "Create a scene with a **Node** root, save it, and attach `input_actions.gd` with the code below.",
        "Run with **F6**, hold D, and tap Space a few times. The Output panel should show held-right messages and one jump count per tap.",
        "If Godot says the action does not exist, open the Input Map and check the exact spelling. If jump increments many times on one press, you used `is_action_pressed` instead of `is_action_just_pressed`.",
      ],
      code: `extends Node

var jump_count: int = 0

func _ready() -> void:
\tprint("Hold D to move right. Tap Space to jump.")

func _process(_delta: float) -> void:
\tif Input.is_action_pressed("move_right"):
\t\tprint("Holding right")
\tif Input.is_action_just_pressed("jump"):
\t\tjump_count += 1
\t\tprint("Jump ", jump_count)`,
      outcome: "Holding D prints Holding right repeatedly, and each Space tap adds exactly one Jump line.",
      checks: [
        "I created move_right and jump in the Input Map",
        "Holding right prints a message every frame",
        "Each Space press prints exactly one Jump line with an increasing count",
        "I can explain why named actions are better than checking KEY_SPACE directly",
      ],
      hints: [
        "The Input Map is in Project Settings, not the Inspector of the node.",
        "If the action has a warning icon, click the + button beside it and assign a key event.",
      ],
    },
    quiz: [
      {
        q: "Which function returns true only on the frame an action is first pressed?",
        options: ["Input.is_action_pressed", "Input.is_action_just_pressed", "Input.get_axis"],
        answer: 1,
        why: "is_action_just_pressed is true for one frame at the start of the press. is_action_pressed stays true while it is held.",
      },
      {
        q: "Why use an input action instead of `Input.is_key_pressed(KEY_SPACE)`?",
        options: ["Actions run faster than direct key checks", "Actions let keys be remapped and gamepads work without script changes", "Direct key checks only work in Python"],
        answer: 1,
        why: "Your game code asks whether the jump action happened. The Input Map decides which keys or buttons trigger it, so changing controls needs no script edits.",
      },
    ],
    terms: glossary(
      ["input action", "A named control in the Input Map that scripts can check."],
      ["Input Map", "The Project Settings tab where actions and their keys or buttons are stored."],
      ["held input", "An action that stays down over several frames, checked with is_action_pressed."],
      ["just pressed", "The single frame on which an action first goes down, checked with is_action_just_pressed."],
    ),
    exercises: [
      exercise("predict", "How many times does `Jump` print if the player holds Space for half a second at 60 frames per second?\n\n```gdscript\nif Input.is_action_just_pressed(\"jump\"):\n\tprint(\"Jump\")\n```", ["Once", "About 30 times", "Never"], 0, "just_pressed is true for only the first frame of the press, so it prints once."),
      exercise("debug", "Find the bug:\n\n```gdscript\nif Input.is_action_pressed(\"move right\"):\n\tprint(\"Moving\")\n```", ["The action name has a space but was probably added as move_right", "is_action_pressed cannot be used in _process", "print cannot be inside an if"], 0, "Action names must match the Input Map exactly. A space instead of an underscore does not match move_right."),
      exercise("complete", "Fill the blank so the code runs once when the player first presses the jump action:\n\n`if Input.___(\"jump\"):`", ["is_action_just_pressed", "is_action_pressed", "get_vector"], 0, "is_action_just_pressed fires on one frame, which is right for a single jump trigger."),
      exercise("modify", "Change the practice script so holding Left prints `Moving left` instead of `Holding right`. Assume both actions exist.", "Sample:\nif Input.is_action_pressed(\"move_left\"):\n\tprint(\"Moving left\")", -1, "Replace the action name and the message. If move_left does not exist yet, add it in the Input Map first."),
      exercise("explain", "Why does a jump use is_action_just_pressed instead of is_action_pressed?", "Sample: Holding Space keeps is_action_pressed true for many frames, which would trigger a jump every frame. is_action_just_pressed is true only on the first frame, so one press gives one jump.", -1, "Held input repeats each frame; just_pressed fires once per press."),
    ],
    docs: [
      doc("Input examples", `${GD}tutorials/inputs/input_examples.html`, "Official examples for actions, movement and events."),
      doc("Input class reference", `${GD}classes/class_input.html`, "is_action_pressed, get_axis, get_vector and more."),
    ],
  }),

  /* ------------------------------------------------------------------ G33 */
  godotLesson("G33", {
    title: "Instancing reusable scenes",
    stage: 4,
    topic: "nodes",
    blurb: "Save a coin or enemy as its own scene, then create copies in code with PackedScene, instantiate() and add_child().",
    minutes: 13,
    outcome: "You can load a PackedScene, create an independent copy with instantiate(), add it to the tree and remove it safely.",
    objectives: [
      "Explain the difference between a scene file and a live instance",
      "Spawn a scene from code with preload, instantiate and add_child",
      "Free an instance safely with queue_free",
    ],
    prerequisites: ["G02", "G30"],
    keywords: ["instancing", "PackedScene", "instantiate", "add_child", "preload", "reusable scenes", "spawn"],
    videoQuery: "Godot 4 instantiate scene PackedScene add_child tutorial",
    revisionObjectives: [
      "Explain why a PackedScene is not yet a node in the game",
      "Write the three steps to spawn a scene from code",
      "Fix a spawned object that never appears",
    ],
    body: [
      p("You could build every coin by hand, but games create things while they run: coins, bullets, enemies, particles. **Instancing** means making a live copy of a saved scene. The coin is designed once as a scene, and the game creates as many independent copies as it needs."),
      h("Step 1 — Understand the scene file and the instance"),
      p("A saved scene such as `coin.tscn` is a blueprint. When you press **F6** on it, you are running one temporary instance. In code, `preload(\"res://coin.tscn\")` loads the blueprint as a `PackedScene`. Calling `instantiate()` turns that blueprint into a new node that exists in memory but is not yet in the scene tree."),
      gd(`extends Node

const COIN_SCENE := preload("res://coin.tscn")

func _ready() -> void:
\tvar coin: Node = COIN_SCENE.instantiate()
\tprint("Created a coin in memory: ", coin.name)
\tadd_child(coin)
\tprint("Coin is now in the tree and can draw.")`, { title: "spawn_one.gd", caption: "instantiate() makes the node; add_child() puts it into the game world." }),
      p("For this script to run, create a `coin.tscn` first: a root node such as **Area2D** or **Node2D** saved in the project. Without `add_child`, an instantiated node does not draw, run `_ready()` or collide."),
      check("Which line puts an instantiated scene into the running game?", ["`COIN_SCENE.instantiate()`", "`add_child(coin)`", "`preload(\"res://coin.tscn\")`"], 1, "instantiate creates the node and preload loads the blueprint. add_child makes it part of the scene tree."),
      h("Step 2 — Set properties before adding the child"),
      p("A new instance starts with the values saved in its scene. You can change its position, speed or texture before adding it. Each instance is independent: moving one coin does not move the others."),
      gd(`extends Node2D

const COIN_SCENE := preload("res://coin.tscn")

func _ready() -> void:
\tfor i in range(3):
\t\tvar coin := COIN_SCENE.instantiate()
\t\tcoin.position = Vector2(100 + i * 80, 100)
\t\tadd_child(coin)`, { title: "spawn_row.gd", caption: "Three separate instances are created in a loop, each with its own position." }),
      table(["Step", "Code", "Result"], [
        ["Load the blueprint", "`const COIN := preload(\"res://coin.tscn\")`", "A PackedScene resource, not a node"],
        ["Create a copy", "`var coin := COIN.instantiate()`", "A new node in memory, outside the tree"],
        ["Configure it", "`coin.position = Vector2(200, 100)`", "Sets this copy only"],
        ["Add it", "`add_child(coin)`", "The node enters the tree, draws and runs"],
      ]),
      check("What happens if you create a coin with `instantiate()` but never call `add_child()`?", ["It draws at (0, 0)", "It exists in memory but does not appear or run", "Godot creates two copies"], 1, "A node outside the scene tree does not draw, process or run its _ready(). add_child is required."),
      h("Step 3 — Use an exported scene and remove instances safely"),
      p("`@export var coin_scene: PackedScene` lets you drag `coin.tscn` into an Inspector slot, which makes swapping scenes easy. To remove an instance, call `queue_free()`. It deletes the node safely at the end of the frame, so calling it during a collision or signal callback does not break the engine."),
      gd(`extends Node2D

func _ready() -> void:
\tvar coin_scene: PackedScene = preload("res://coin.tscn")
\tvar coin: Node = coin_scene.instantiate()
\tadd_child(coin)

func clear_coin(coin: Node) -> void:
\tcoin.queue_free()`, { title: "scene_to_tree.gd", caption: "preload loads the blueprint, instantiate creates the copy, and add_child puts it in the game." }),
      check("Why is `queue_free()` safer than `free()` inside a signal callback?", ["It waits until the end of the frame to delete the node", "It makes the node invisible only", "It saves the node to disk"], 0, "queue_free schedules deletion safely after the current code finishes, so the engine is not using a deleted node."),
      h("Worked example: spawn three coins from a coin scene"),
      gd(`extends Node2D

const COIN_SCENE := preload("res://coin.tscn")

func _ready() -> void:
\tfor index in range(3):
\t\tvar coin := COIN_SCENE.instantiate()
\t\tcoin.position = Vector2(120 + index * 90, 140)
\t\tadd_child(coin)
\tprint("Spawned 3 coins")`, { title: "Worked example: spawn three coins in a row", caption: "The preloaded scene is reused three times; each instance gets its own position." }),
      table(["Line", "What happens"], [
        ["`const COIN_SCENE := preload(...)`", "Loads coin.tscn once as a PackedScene blueprint."],
        ["`for index in range(3):`", "Repeats the spawn steps three times."],
        ["`COIN_SCENE.instantiate()`", "Creates a fresh coin node for each pass."],
        ["`coin.position = Vector2(...)`", "Gives this copy its own place in the row."],
        ["`add_child(coin)`", "Adds each coin to this Node2D so all three appear."],
      ]),
      warn("A common bug is calling `add_child` only once after the loop or forgetting it completely. Another is using the same variable name for a preloaded scene and an instance, then calling `instantiate()` on the instance. Keep the blueprint name in capitals (`COIN_SCENE`) and the copy name in lowercase (`coin`)."),
      h("What to remember"),
      ul(
        "A `.tscn` file is a blueprint; `instantiate()` creates a live node from it.",
        "Load with `preload()` or an `@export var ...: PackedScene`, then call `instantiate()` and `add_child()`.",
        "Every instance is independent, so set its position or values before adding it.",
        "Remove instances with `queue_free()` rather than `free()`.",
      ),
    ],
    practice: {
      title: "Spawn a row of coins from a reusable scene",
      fileName: "coin_spawner.gd",
      brief: "Make a tiny coin scene, then write a spawner that creates five copies in a row when the scene starts. Open it in Godot and confirm all five independent coins appear.",
      steps: [
        "Create a new scene with a **Node2D** root, add a **Polygon2D** or **ColorRect** child so the coin is visible (a 20x20 yellow square is enough), and save it as `coin.tscn` in the project.",
        "Create a second scene with a **Node2D** root named `Main`, save it as `main.tscn`, and attach `coin_spawner.gd` to the root. Drag `coin.tscn` from the FileSystem into the Coin Scene slot in the Inspector.",
        "Paste the code below and press **F6** on `main.tscn`. Five coins should appear in a row near the top of the window, and the Output panel should say `Spawned 5 coins`.",
        "If nothing appears, check that the Coin Scene slot is filled and that each instance gets `add_child(coin)`. If all coins land on top of each other, check the `index * 60` spacing line.",
      ],
      code: `extends Node2D

@export var coin_scene: PackedScene

func _ready() -> void:
\tif coin_scene == null:
\t\tpush_error("Drag coin.tscn into the Coin Scene slot")
\t\treturn
\tfor index in range(5):
\t\tvar coin := coin_scene.instantiate()
\t\tcoin.position = Vector2(100 + index * 60, 120)
\t\tadd_child(coin)
\tprint("Spawned 5 coins")`,
      outcome: "Five separate visible coins sit in a row. The Output panel says Spawned 5 coins, and moving the row does not require editing coin.tscn.",
      checks: [
        "coin.tscn is saved as its own scene and appears in the FileSystem",
        "Running main.tscn shows five separate coins",
        "The Output panel prints Spawned 5 coins",
        "I can explain why each coin is an independent instance",
      ],
      hints: [
        "The `res://` path starts at the project folder. Keep coin.tscn and main.tscn in the same folder or update the path.",
        "If the Coin Scene slot is empty, Godot shows the push_error message in the Output panel instead of crashing.",
      ],
    },
    quiz: [
      {
        q: "Which three steps spawn a scene from code?",
        options: ["preload, instantiate, add_child", "add_child, free, preload", "instantiate, queue_free, preload"],
        answer: 0,
        why: "preload loads the PackedScene, instantiate creates the node, and add_child puts it into the scene tree.",
      },
      {
        q: "Why does a coin created with `instantiate()` not show up until `add_child()` is called?",
        options: ["Because instantiate() only makes a copy in memory, outside the scene tree", "Because Coin scenes cannot draw", "Because _ready() is missing"],
        answer: 0,
        why: "A node must be in the scene tree to draw, process and receive callbacks. instantiate alone does not add it.",
      },
    ],
    terms: glossary(
      ["instancing", "Creating a live copy of a saved scene while the game runs."],
      ["PackedScene", "A resource that stores a saved scene so code can instantiate it."],
      ["instantiate()", "Creates a new node from a PackedScene; the node is not yet in the tree."],
      ["add_child()", "Adds a node as a child of another node, putting it into the scene tree."],
      ["queue_free()", "Safely deletes a node at the end of the current frame."],
    ),
    exercises: [
      exercise("predict", "How many coins appear?\n\n```gdscript\nfor i in range(3):\n\tvar coin = COIN.instantiate()\n\tadd_child(coin)\n```", ["1", "3", "4"], 1, "The loop runs three times and adds one new instance each pass, so three coins appear."),
      exercise("debug", "Find why no coin appears:\n\n```gdscript\nvar coin = COIN_SCENE.instantiate()\ncoin.position = Vector2(200, 100)\n```", ["add_child(coin) is missing", "position cannot be set before adding", "COIN_SCENE must be a Node"], 0, "instantiate creates a node outside the tree. Without add_child(coin), it never draws or runs in the game."),
      exercise("complete", "Fill the blank to add the spawned coin to the scene:\n\n`var coin = COIN.instantiate()\n___(coin)`", ["add_child", "queue_free", "instantiate"], 0, "add_child(coin) adds the node to the current node, which is already in the scene tree."),
      exercise("modify", "Change the spawn loop so it creates 4 coins and places them at x = 100, 160, 220 and 280 on y = 200.", "Sample:\nfor index in range(4):\n\tvar coin := coin_scene.instantiate()\n\tcoin.position = Vector2(100 + index * 60, 200)\n\tadd_child(coin)", -1, "range(4) gives 0..3. 100 + index * 60 gives 100, 160, 220 and 280."),
      exercise("explain", "What is the difference between a scene file and an instance?", "Sample: A scene file is a saved blueprint on disk. An instance is a live copy created in memory while the game runs. The same scene file can have many instances, and each one can have its own position and state.", -1, "The scene file is the blueprint; an instance is a live node created from it."),
    ],
    docs: [
      doc("PackedScene class reference", `${GD}classes/class_packedscene.html`, "instantiate and the PackedScene API."),
      doc("Instancing with signals", `${GD}tutorials/scripting/instancing_with_signals.html`, "Spawn scenes and connect them cleanly."),
    ],
  }),

  /* ------------------------------------------------------------------ G34 */
  godotLesson("G34", {
    title: "Random numbers and spawning",
    stage: 4,
    topic: "gameplay",
    blurb: "Use randf_range, randi_range and chance checks to spawn pickups in different places, while keeping them inside the play area.",
    minutes: 12,
    outcome: "You can use Godot's random number functions to spawn objects at random positions inside a play area and add a chance-based drop.",
    objectives: [
      "Generate random whole numbers and decimal numbers with randi_range and randf_range",
      "Spawn instances at random positions inside the screen bounds",
      "Use a chance test such as randf() < 0.25 for rare drops",
    ],
    prerequisites: ["G33", "G28"],
    keywords: ["random", "randf_range", "randi_range", "spawn", "chance", "random numbers"],
    videoQuery: "Godot 4 random numbers spawning randf_range randi_range tutorial",
    revisionObjectives: [
      "Choose randi_range or randf_range for a task",
      "Fix a spawn position that appears off screen",
      "Explain how a 25% drop chance is written",
    ],
    body: [
      p("Random spawns make a game feel different every run: coins appear in new places, enemies arrive in a new order, a defeated foe sometimes drops a heart. Godot gives you built-in random functions on the global scope. They are not truly random in a mathematical sense, but they are unpredictable enough for games."),
      h("Step 1 — Pick random numbers"),
      p("`randi_range(from, to)` returns a whole number between two limits, including both ends. `randf_range(from, to)` returns a decimal number between the limits. `randf()` returns a decimal from 0.0 up to but not including 1.0, which is perfect for probability."),
      gd(`extends Node

func _ready() -> void:
\tprint("Whole number 1-6: ", randi_range(1, 6))
\tprint("Position x: ", randf_range(80.0, 1100.0))
\tprint("Lucky roll: ", randf())`, { title: "random_basics.gd", caption: "randi_range is for dice and counts; randf_range is for positions and speeds." }),
      p("Run the script a few times with **F6**. Each run gives new values. Godot 4 seeds its global random generator automatically when the project starts, so you do not need to call `randomize()` for these functions. If you create your own `RandomNumberGenerator` object instead, call its `randomize()` method."),
      check("Which call gives a whole number from 1 to 10, including both 1 and 10?", ["`randf_range(1, 10)`", "`randi_range(1, 10)`", "`randf() * 10`"], 1, "randi_range returns integers and includes both limits. randf_range returns decimals, and randf() * 10 can give 0 and decimals."),
      h("Step 2 — Spawn inside a play area"),
      p("A random position is only useful if it is inside the screen and away from walls. Use `randf_range` with the margins of your window. For a 1280 by 720 window, keeping objects between x = 80 and 1200 and y = 80 and 640 leaves room for their size."),
      gd(`extends Node2D

const COIN_SCENE := preload("res://coin.tscn")

func _ready() -> void:
\tfor i in range(5):
\t\tvar coin := COIN_SCENE.instantiate()
\t\tcoin.position = Vector2(
\t\t\trandf_range(80.0, 1200.0),
\t\t\trandf_range(80.0, 640.0)
\t\t)
\t\tadd_child(coin)`, { title: "random_spawn.gd", caption: "Each of the five coins gets its own random position inside the margins." }),
      table(["Function", "Returns", "Range", "Use for"], [
        ["`randi_range(1, 6)`", "int", "1 to 6, both included", "Dice, damage, counts"],
        ["`randf_range(80.0, 1200.0)`", "float", "Between the two limits", "Positions, speeds, sizes"],
        ["`randf()`", "float", "0.0 up to 1.0", "Chance tests such as 25%"],
        ["`randi() % 3`", "int", "0, 1 or 2", "Choosing an index (avoid for critical balance)"],
      ]),
      check("Why is `randf_range(80.0, 1200.0)` better than `randf_range(0.0, 1280.0)` for a coin's x position?", ["It returns whole numbers only", "It keeps the coin away from the screen edges", "It makes the coin move faster"], 1, "The 80-pixel margins stop the coin from sitting half outside the window or behind edge UI."),
      h("Step 3 — Add a chance-based drop"),
      p("For a rare event, compare `randf()` with a probability. `randf() < 0.25` is true about 25% of the time. Read it as \u201ca random number below 0.25\u201d. To make something rarer, lower the number; to make it common, raise it."),
      gd(`extends Node

func _ready() -> void:
\tfor enemy in range(1, 6):
\t\tif randf() < 0.25:
\t\t\tprint("Enemy ", enemy, " dropped a heart")
\t\telse:
\t\t\tprint("Enemy ", enemy, " dropped nothing")`, { title: "chance_drop.gd", caption: "About one in four enemies drops a heart. Each run may differ, and that is expected." }),
      check("What does `randf() < 0.25` mean?", ["Exactly 25 enemies drop a heart", "About 25% of the time the test is true", "The drop happens when the number is 25"], 1, "randf returns 0.0 up to 1.0, so a value under 0.25 occurs about a quarter of the time."),
      h("Worked example: spawn three coins at random positions with a magic chance"),
      gd(`extends Node2D

const COIN_SCENE := preload("res://coin.tscn")

func _ready() -> void:
\tfor i in range(3):
\t\tvar coin := COIN_SCENE.instantiate()
\t\tcoin.position = Vector2(randf_range(80.0, 1100.0), randf_range(80.0, 600.0))
\t\tif randf() < 0.5:
\t\t\tcoin.modulate = Color.GOLD
\t\t\tprint("Coin ", i + 1, " is golden")
\t\telse:
\t\t\tprint("Coin ", i + 1, " is normal")
\t\tadd_child(coin)`, { title: "Worked example: random coin positions with a golden chance", caption: "Each coin gets a random place, then a 50% test decides its colour before it is added." }),
      table(["Line", "What happens"], [
        ["`const COIN_SCENE := preload(...)`", "Loads the coin scene blueprint once."],
        ["`COIN_SCENE.instantiate()`", "Creates a fresh coin node."],
        ["`Vector2(randf_range(...), randf_range(...))`", "Builds a random point inside the play area."],
        ["`if randf() < 0.5:`", "True about half the time, making a golden coin."],
        ["`add_child(coin)`", "Adds the configured coin to the tree."],
      ]),
      warn("Values from `randf_range` are decimals, while `position` is a `Vector2`. Write `80.0` not `80` when you call `randf_range` with floats, and never pass the limits in reverse order (high, low), because Godot reports an error. Test spawn chances many times before deciding they feel right: a 25% drop can fail five times in a row and still be normal."),
      h("What to remember"),
      ul(
        "`randi_range(a, b)` gives a whole number from a to b, including both ends.",
        "`randf_range(a, b)` gives a decimal between the limits; use it for positions.",
        "`randf() < chance` makes an event happen with that probability (0.25 is 25%).",
        "Keep random spawn positions inside the play area with margins.",
      ),
    ],
    practice: {
      title: "Spawn five coins in random places",
      fileName: "random_spawner.gd",
      brief: "Reuse a coin scene and spawn five coins at random positions inside a safe play area. Run it again to confirm the layout changes each time.",
      steps: [
        "Use your `coin.tscn` from the instancing lesson (a visible 20x20 yellow square or polygon). In a new scene with a **Node2D** root, attach `random_spawner.gd` and assign the coin scene in the Inspector.",
        "Paste the code below and press **F6**. Five coins should appear at different places, none touching the window edges.",
        "Stop and run the scene again two more times. The positions should change each run. Change the chance from `0.3` to `1.0` and confirm every coin becomes golden.",
        "If a coin is half off screen, increase the margins in `randf_range`. If all coins land in one corner, check the argument order and that both x and y call `randf_range`.",
      ],
      code: `extends Node2D

@export var coin_scene: PackedScene

func _ready() -> void:
\tif coin_scene == null:
\t\tpush_error("Assign coin.tscn in the Inspector")
\t\treturn
\tfor i in range(5):
\t\tvar coin := coin_scene.instantiate()
\t\tcoin.position = Vector2(
\t\t\trandf_range(80.0, 1100.0),
\t\t\trandf_range(80.0, 600.0)
\t\t)
\t\tif randf() < 0.3:
\t\t\tcoin.modulate = Color.GOLD
\t\tadd_child(coin)
\tprint("Spawned 5 coins")`,
      outcome: "Five visible coins appear in different positions each run, stay inside the window, and roughly a third of them are golden.",
      checks: [
        "Running the scene several times gives different coin positions",
        "No coin sits half outside the window",
        "Changing the chance changes how many coins turn golden",
        "I can explain why the positions differ on each run",
      ],
      hints: [
        "Godot 4 seeds the global random generator at startup. You do not need randomize() for these built-in functions.",
        "A 30% chance means a run might show one golden coin or four. That is normal randomness, not a bug.",
      ],
    },
    quiz: [
      {
        q: "Which call gives a random decimal position between 100 and 900?",
        options: ["`randi_range(100, 900)`", "`randf_range(100.0, 900.0)`", "`randf() + 900`"],
        answer: 1,
        why: "randf_range returns a float between the two limits, which is what a pixel position needs.",
      },
      {
        q: "In Godot 4, what must you do before using the built-in `randf_range`?",
        options: ["Call randomize() every frame", "Nothing; the global random generator is seeded at project start", "Divide by delta"],
        answer: 1,
        why: "Godot 4 automatically seeds the global random generator when the project starts. Only a custom RandomNumberGenerator object needs its own randomize() call.",
      },
    ],
    terms: glossary(
      ["random seed", "The starting value that decides the sequence of random numbers."],
      ["randf_range()", "Returns a random decimal number between two limits."],
      ["randi_range()", "Returns a random whole number between two limits, including both."],
      ["chance test", "A comparison such as randf() < 0.25 that is true with a chosen probability."],
    ),
    exercises: [
      exercise("predict", "Which expression gives a random whole number from 1 to 5 inclusive?", ["`randf_range(1, 5)`", "`randi_range(1, 5)`", "`randf() * 5`"], 1, "randi_range returns integers and includes both limits 1 and 5."),
      exercise("debug", "Find the bug:\n\n```gdscript\ncoin.position = Vector2(randf_range(1100, 80), 100)\n```", ["The limits are reversed; low must come before high", "Vector2 cannot hold random numbers", "randf_range only works with integers"], 0, "randf_range(from, to) expects the smaller limit first. Reverse them to 80.0, 1100.0."),
      exercise("complete", "Fill the blank so a heart drops 25% of the time:\n\n`if randf() ___ 0.25:`", ["<", ">", "=="], 0, "randf() returns 0.0 up to 1.0, so a value less than 0.25 occurs about a quarter of the time."),
      exercise("modify", "Change the spawner so coins only appear in the right half of the screen (x from 640 to 1100).", "Sample:\ncoin.position = Vector2(\n\trandf_range(640.0, 1100.0),\n\trandf_range(80.0, 600.0)\n)", -1, "Only the x range changes. Keeping y random gives coins across the whole height of the right half."),
      exercise("explain", "Why does a 25% chance test not always give exactly one drop from four defeats?", "Sample: Each defeat runs an independent chance test. The chance is 25% for every test, not a promise about a group of four. Many runs together average about one in four, but a single set of four can give zero, one, two or more drops.", -1, "Each test is independent, so 25% is a long-run average, not an exact count."),
    ],
    docs: [
      doc("RandomNumberGenerator class reference", `${GD}classes/class_randomnumbergenerator.html`, "Randomness, seeds and the global random helpers."),
      doc("PackedScene class reference", `${GD}classes/class_packedscene.html`, "Spawning scenes with instantiate."),
    ],
  }),

  /* ------------------------------------------------------------------ G35 */
  godotLesson("G35", {
    title: "AnimatedSprite2D and animation",
    stage: 4,
    // Kit currently rejects 2-letter topics; see report: map ui2d -> ui or relax check.
    topic: "ui",
    blurb: "Give a character life: build animations in SpriteFrames, play them by name, flip for direction and react when an animation ends.",
    minutes: 13,
    outcome: "You can set up an AnimatedSprite2D with SpriteFrames and switch animations by name from GDScript.",
    objectives: [
      "Create SpriteFrames animations such as idle and run in the Inspector",
      "Play an animation by name and flip the sprite with flip_h",
      "React to animation_finished when a one-shot animation ends",
    ],
    prerequisites: ["G33", "G26"],
    keywords: ["AnimatedSprite2D", "SpriteFrames", "animation", "play", "flip_h", "animation_finished"],
    videoQuery: "Godot 4 AnimatedSprite2D SpriteFrames animation tutorial",
    revisionObjectives: [
      "Explain the difference between AnimatedSprite2D and Sprite2D",
      "Play the right animation from code",
      "Fix an animation that never changes or keeps looping",
    ],
    body: [
      p("A static picture can only do so much. An **AnimatedSprite2D** shows a sequence of images (frames) one after another to create movement: a running character, a spinning coin, an explosion. Each animation has a name, such as `idle` or `run`, and your script decides which one plays."),
      h("Step 1 — Set up SpriteFrames in the Inspector"),
      p("Add an **AnimatedSprite2D** node to your Player scene. In the Inspector, its **Sprite Frames** property is empty. Click it and choose **New SpriteFrames**. Open the SpriteFrames panel at the bottom of the editor. Rename the default `default` animation to `idle`, then click the **Add Animation** button to create `run`. Use the **Add Frame from File** button to load PNG frames into each animation. For a first test, you can reuse one image in each animation; two different colours make the switch obvious."),
      gd(`extends AnimatedSprite2D

func _ready() -> void:
\tplay("idle")`, { title: "animation_start.gd", caption: "play() takes the animation name exactly as it appears in SpriteFrames." }),
      p("Run the scene with **F6**. The `idle` frames play. In the SpriteFrames panel, tick **Loop** for `idle` and `run` so they keep repeating; leave a one-shot animation such as `hurt` without Loop."),
      check("Where do the frame images for an AnimatedSprite2D live?", ["In the SpriteFrames resource on the node", "In a script string", "In the Output panel"], 0, "SpriteFrames holds a list of named animations, each with its own frames and speed."),
      h("Step 2 — Switch animations from code and flip direction"),
      p("Set `sprite.flip_h = true` to mirror the frames horizontally when moving left. To change animation, call `play(\"run\")`. Calling `play` with the animation that is already playing restarts it, so check `animation` or `is_playing()` when that would look wrong."),
      gd(`extends AnimatedSprite2D

func _process(_delta: float) -> void:
\tvar moving := Input.is_action_pressed("ui_right") or Input.is_action_pressed("ui_left")
\tif moving:
\t\tif not is_playing() or animation != "run":
\t\t\tplay("run")
\t\tflip_h = Input.is_action_pressed("ui_left")
\telse:
\t\tif not is_playing() or animation != "idle":
\t\t\tplay("idle")`, { title: "idle_run.gd", caption: "The script chooses run or idle and flips the sprite when moving left." }),
      table(["Property or method", "What it does", "Example"], [
        ["`play(\"run\")`", "Starts the named animation", "`play(\"idle\")`"],
        ["`animation`", "Current animation name", "`if animation != \"run\"`"],
        ["`flip_h`", "Mirrors the sprite left or right", "`flip_h = true`"],
        ["`is_playing()`", "True while frames are advancing", "`if not is_playing()`"],
        ["`stop()`", "Stops on the current frame", "`stop()`"],
      ]),
      check("Which line mirrors the sprite to face left?", ["`play(\"left\")`", "`flip_h = true`", "`stop()`"], 1, "flip_h flips the image horizontally. play(\"left\") would only work if an animation called left existed."),
      h("Step 3 — React when a one-shot animation finishes"),
      p("AnimatedSprite2D sends the `animation_finished` signal when a non-looping animation reaches its last frame. Connect it in `_ready()` to return to idle or remove the node. For example, a hit flash or death animation can play once and then trigger the next game step."),
      gd(`extends AnimatedSprite2D

func _ready() -> void:
\tanimation_finished.connect(_on_animation_finished)
\tplay("idle")

func play_hurt() -> void:
\tplay("hurt")

func _on_animation_finished() -> void:
\tif animation == "hurt":
\t\tplay("idle")`, { title: "one_shot.gd", caption: "hurt must have Loop turned off in SpriteFrames, otherwise animation_finished never fires." }),
      check("Why does `animation_finished` never fire for your `hurt` animation?", ["Loop is still ticked for hurt in SpriteFrames", "The node has no script", "flip_h is false"], 0, "A looping animation never finishes. Turn Loop off for one-shot animations that should signal when they end."),
      h("Worked example: idle and run with a hurt flash"),
      gd(`extends AnimatedSprite2D

func _ready() -> void:
\tanimation_finished.connect(_on_animation_finished)
\tplay("idle")

func _process(_delta: float) -> void:
\tif animation == "hurt":
\t\treturn
\tvar moving := Input.is_action_pressed("ui_right") or Input.is_action_pressed("ui_left")
\tif moving:
\t\tif animation != "run" or not is_playing():
\t\t\tplay("run")
\t\tflip_h = Input.is_action_pressed("ui_left")
\telse:
\t\tif animation != "idle" or not is_playing():
\t\t\tplay("idle")

func play_hurt() -> void:
\tplay("hurt")

func _on_animation_finished() -> void:
\tif animation == "hurt":
\t\tplay("idle")`, { title: "Worked example: idle, run and one-shot hurt animation", caption: "The hurt animation gets priority and returns to idle when it finishes." }),
      table(["Line", "What happens"], [
        ["`animation_finished.connect(...)`", "Listens for the end of a non-looping animation."],
        ["`if animation == \"hurt\": return`", "Stops movement code from overriding the hurt animation early."],
        ["`if moving:`", "Chooses between run and idle."],
        ["`flip_h = Input.is_action_pressed(\"ui_left\")`", "Faces left while the left key is held."],
        ["`play(\"hurt\")`", "Starts the one-shot animation; the signal brings back idle."],
      ]),
      warn("If `play(\"run\")` does nothing, check the animation name in SpriteFrames for capital letters and spelling: `Run` and `run` are different. If the sprite is invisible, the SpriteFrames resource may have no frames or the node may have no texture size. For a simple single-image object, a `Sprite2D` is enough; you do not need frames for everything."),
      h("What to remember"),
      ul(
        "`AnimatedSprite2D` plays named animations stored in its SpriteFrames resource.",
        "Use `play(\"name\")` to switch; check `animation` and `is_playing()` to avoid restarting every frame.",
        "`flip_h = true` mirrors the sprite for left-facing movement.",
        "Turn off Loop for one-shot animations and connect `animation_finished` to react when they end.",
      ),
    ],
    practice: {
      title: "Switch between idle, run and hurt animations",
      fileName: "player_anim.gd",
      brief: "Create an AnimatedSprite2D with idle, run and hurt animations (even one coloured frame each is fine), then write a script that switches on input and returns to idle after hurt.",
      steps: [
        "Create a new scene with an **AnimatedSprite2D** root, save it as `player_anim.tscn`. In the Inspector create a new **Sprite Frames**, open the SpriteFrames panel, rename `default` to `idle`, add animations `run` and `hurt`, and add at least one frame to each. Tick **Loop** for idle and run, and leave hurt unlooped.",
        "Attach `player_anim.gd` to the root and paste the code below. Run with **F6**.",
        "Hold Left or Right: the animation should switch to run and flip direction when moving left. Release: it returns to idle.",
        "If it never leaves idle, check the animation names match exactly. If hurt keeps playing forever, turn Loop off for hurt. If no animation shows, add a frame image to each animation in SpriteFrames.",
      ],
      code: `extends AnimatedSprite2D

func _ready() -> void:
\tanimation_finished.connect(_on_animation_finished)
\tplay("idle")

func _process(_delta: float) -> void:
\tif animation == "hurt":
\t\treturn
\tvar moving := Input.is_action_pressed("ui_right") or Input.is_action_pressed("ui_left")
\tif moving:
\t\tif animation != "run" or not is_playing():
\t\t\tplay("run")
\t\tflip_h = Input.is_action_pressed("ui_left")
\telse:
\t\tif animation != "idle" or not is_playing():
\t\t\tplay("idle")

func play_hurt() -> void:
\tplay("hurt")

func _on_animation_finished() -> void:
\tif animation == "hurt":
\t\tplay("idle")`,
      outcome: "The sprite runs when you hold Left or Right, flips to face left, returns to idle when released, and plays hurt once before returning to idle.",
      checks: [
        "Holding Left or Right plays the run animation",
        "The sprite flips direction when moving left",
        "Releasing the keys returns to idle",
        "The hurt animation plays once and returns to idle",
      ],
      hints: [
        "Calling `play(\"run\")` every frame restarts the animation from frame 0, so check `animation != \"run\"` first.",
        "If animation_finished never fires, open SpriteFrames and turn Loop off for hurt.",
      ],
    },
    quiz: [
      {
        q: "Which node is designed to play frame-by-frame animations from a SpriteFrames resource?",
        options: ["Sprite2D", "AnimatedSprite2D", "Camera2D"],
        answer: 1,
        why: "AnimatedSprite2D owns named animations in SpriteFrames. Sprite2D shows a single texture.",
      },
      {
        q: "What does `animation_finished` signal?",
        options: ["A non-looping animation reached its last frame", "The scene was closed", "The sprite flipped direction"],
        answer: 0,
        why: "It fires once when a one-shot animation ends, so you can return to idle or trigger the next step.",
      },
    ],
    terms: glossary(
      ["AnimatedSprite2D", "A node that plays frame-by-frame animations from a SpriteFrames resource."],
      ["SpriteFrames", "A resource holding named animations, each with frames, speed and a loop setting."],
      ["flip_h", "A property that mirrors the sprite horizontally."],
      ["one-shot animation", "An animation with Loop off that plays once and sends animation_finished."],
    ),
    exercises: [
      exercise("predict", "What happens if `idle` has Loop ticked and the script waits for `animation_finished` to switch to run?", ["It switches after one loop", "It never switches because a looping animation never finishes", "It switches immediately"], 1, "Looping animations repeat forever and do not emit animation_finished, so the signal never triggers the switch."),
      exercise("debug", "Find why the animation stays on idle:\n\n```gdscript\nplay(\"Run\")\n```", ["The animation is named run with a lowercase r", "play() only accepts numbers", "flip_h must be true first"], 0, "Godot animation names are case-sensitive. Use the exact name shown in SpriteFrames, such as \"run\"."),
      exercise("complete", "Fill the blank to mirror the sprite when moving left:\n\n`sprite.___ = Input.is_action_pressed(\"ui_left\")`", ["flip_h", "flip_v", "play"], 0, "flip_h flips the image horizontally, which mirrors a side-view character."),
      exercise("modify", "Change the practice script so the run animation only plays when moving right, and idle plays when moving left (no running left).", "Sample:\nif Input.is_action_pressed(\"ui_right\"):\n\tif animation != \"run\":\n\t\tplay(\"run\")\nelse:\n\tif animation != \"idle\":\n\t\tplay(\"idle\")", -1, "The condition now checks only right. Removing flip_h keeps the sprite facing its default direction."),
      exercise("explain", "When would you use a Sprite2D instead of an AnimatedSprite2D?", "Sample: A Sprite2D is enough when the object shows one still image, such as a coin or a wall tile. An AnimatedSprite2D is better when the object needs two or more frames that change over time, like a walking character or a spinning coin.", -1, "Sprite2D is for a single image; AnimatedSprite2D is for named frame animations."),
    ],
    docs: [
      doc("AnimatedSprite2D class reference", `${GD}classes/class_animatedsprite2d.html`, "play, stop, animation_finished and flip_h."),
      doc("2D sprite animation", `${GD}tutorials/2d/2d_sprite_animation.html`, "Step-by-step setup with SpriteFrames and AnimationPlayer."),
    ],
  }),
];
