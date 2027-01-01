import { lesson, p, h, ul, code, warn, terms, table, check } from "../schema.js";

export const M8 = [
  lesson("L41", 8, 41, "Virtual environments and a project that lasts", {
    blurb: "Isolate dependencies, pin versions, and give a project a shape you can come back to.",
    minutes: 10,
    outcome: "You can create and activate a virtual environment, record exact dependencies, and lay out a project another person can install and run.",
    objectives: [
      "Create and activate a venv on Windows, macOS or Linux",
      "Record dependencies in requirements.txt",
      "Use a README and .gitignore to make a project shareable",
    ],
    body: [
      p("Two projects on one computer often need different versions of the same library. If both install into one global Python, upgrading a package for project A can break project B. A **virtual environment** gives each project its own private folder of packages."),
      h("Step 1 — Create and activate the environment"),
      p("Inside the project folder, one command creates a folder called `.venv` that holds a private copy of Python and pip. **Activating** the environment tells the current terminal to use that private copy. The prompt usually shows `(.venv)` while it is active. Activation lasts only for that terminal session, so a new terminal needs it again."),
      code(`import sys

command = "python -m venv .venv"
print("Python", sys.version_info.major)
print("Create:", command)`, { title: "Check Python, then create the environment", caption: "Every current Python reports major version 3. The command creates a private .venv folder inside the project." , output: "Python 3\nCreate: python -m venv .venv" }),
      p("Activation commands differ by operating system. Run the matching line in a terminal inside the project folder. When the environment is active, `pip install` writes packages into `.venv`, not into your global Python."),
      code(`# Create the environment once, inside the project folder
python -m venv .venv

# Activate it (Windows PowerShell)
.venv\\Scripts\\Activate.ps1

# Activate it (macOS or Linux)
source .venv/bin/activate

# Install a package, then record exact versions
pip install requests
pip freeze > requirements.txt`, { title: "Terminal: create, activate, install, record", caption: "Run these commands in a terminal, not in Python. Activate first, then install. The .venv prefix in your prompt confirms it worked.", run: false }),
      check("Which file should you commit to version control?", ["The whole .venv folder", "Nothing; Python projects are not tracked", "requirements.txt, not .venv"], 2, "requirements.txt records what to install, so the environment can be rebuilt anywhere. The .venv folder is large and machine-specific, so git should ignore it."),
      h("Step 2 — Record dependencies so installs repeat"),
      p("`requirements.txt` lists the third-party packages your project needs, with exact versions. `pip freeze > requirements.txt` writes the current list. Another person recreates the environment with `pip install -r requirements.txt`. If a project stops working months later, rebuild the environment from this file before debugging the code."),
      code(`requirements = ["requests==2.32.3", "rich==13.9.4"]

def install_command(packages):
    return "pip install " + " ".join(packages)

print(len(requirements), "pinned packages")
print(install_command(requirements))`, { title: "Read a pinned list and build the install command", caption: "Each entry pins a package to an exact version. Joining the list with spaces gives the command another person runs to install the same set." , output: "2 pinned packages\npip install requests==2.32.3 rich==13.9.4" }),
      check("Your project fails after six months away. What is the best first move?", ["Install the newest version of every package", "Recreate the environment from the pinned requirements.txt", "Delete the .venv folder and rewrite the project"], 1, "Pinned versions restore the exact packages the project was written against. Installing newest versions may introduce different breakage before you have even looked at your own code."),
      h("Step 3 — Give the project a clear shape"),
      p("A dependable layout keeps the entry point obvious and separates responsibilities. Put the runnable entry point in `main.py`, reusable code in a package folder, and tests in `tests/`. Add a README that says what the project does, how to install it and how to run it — in that order, in a few lines. Add a `.gitignore` with `.venv/`, `__pycache__/`, `*.pyc` and local data files."),
      code(`study-tracker/
  .venv/            # ignored by git
  .gitignore
  README.md
  requirements.txt
  main.py           # entry point
  tracker/
    __init__.py
    tasks.py
    storage.py
  tests/
    test_tasks.py`, { title: "A small project layout", caption: "A folder tree, not Python source. One entry point, one package, one place for tests: anyone can open this and know where to start.", run: false }),
      check("What is the job of a README?", ["To list every variable in the code", "To explain what the project does and how to install and run it", "To store the project's secret keys"], 1, "A README is the front door. A reader should learn what the project is, how to install its dependencies and how to start it without reading the source. Secrets never belong in it."),
      h("Step 4 — Worked example: a fresh clone checklist"),
      code(`import sys

steps = [
    "python -m venv .venv",
    "activate the environment",
    "pip install -r requirements.txt",
]
for number, step in enumerate(steps, 1):
    print(f"{number}. {step}")
print("Python major:", sys.version_info.major)`, { title: "Worked example: fresh clone checklist", caption: "The loop prints the three setup steps in order, then confirms the Python major version before anything is installed.", output: "1. python -m venv .venv\n2. activate the environment\n3. pip install -r requirements.txt\nPython major: 3" }),
      table(["Line", "What happens"], [
        ["`import sys`", "Loads the module that reports which Python is running."],
        ["`steps = [...]`", "Stores the three setup commands in order in a list."],
        ["`enumerate(steps, 1)`", "Yields each step together with a counter that starts at 1."],
        ["`print(f\"{number}. {step}\")`", "Prints a numbered checklist line such as '1. python -m venv .venv'."],
        ["`print(\"Python major:\", sys.version_info.major)`", "Confirms Python 3 before the learner creates the environment."],
      ]),
      warn("Installing before activating sends packages to your global Python, where another project can clash with them. Never commit the `.venv` folder. Remember that a new terminal starts inactive, so run the activate command again before installing. And do not leave dependencies unpinned, or the next install may pull different versions."),
      h("What to remember"),
      ul("Create `.venv` once per project with `python -m venv .venv`, then activate it in each terminal.", "Install only after activating so packages stay inside the project.", "Record exact versions in requirements.txt; commit that file and ignore `.venv`.", "Add a README and a .gitignore so another person can install and run the project."),
    ],
    practice: {
      brief: "Print the running Python's major version, then the command that creates a virtual environment named `.venv`.",
      starter: `import sys

command = "python -m venv .venv"

# TODO: print the major Python version using sys.version_info
# TODO: print command`,
      solution: `import sys

command = "python -m venv .venv"

print(sys.version_info.major)
print(command)`,
      checks: [
        { name: "Prints the major version", test: "assert 'sys.version_info' in SOURCE and str(sys.version_info.major) in OUT, OUT" },
        { name: "Prints the venv command", test: "assert 'python -m venv .venv' in OUT, OUT" },
      ],
      hints: ["`sys.version_info.major` is an int, so print it directly.", "`command` already holds the venv command; print it on its own line."],
    },
    quiz: [{
      q: "What belongs in version control?",
      options: ["requirements.txt, not .venv", "The whole .venv folder", "Only main.py", "Nothing — Python projects are not tracked"],
      answer: 0,
      why: "requirements.txt records what to install. The environment can be recreated anywhere; the folder itself is machine-specific and should be ignored.",
    }],
    terms: [["virtual environment", "An isolated folder of packages for one project."], ["requirements.txt", "A list of packages and versions needed by a project."], ["entry point", "The file that starts the program."]],
    video: { query: "python virtual environment venv requirements beginners" },
  }),

  lesson("L42", 8, 42, "Testing: prove your code works", {
    blurb: "A test is a tiny program that checks another program. Start with assert and grow into pytest.",
    minutes: 11,
    outcome: "You can write assert-based tests for normal cases, boundaries and invalid input, and explain how pytest finds and runs test functions.",
    objectives: [
      "Write assertions that state expected behaviour",
      "Test normal cases, boundaries and invalid input",
      "Recognise the arrange-act-assert pattern",
    ],
    body: [
      p("A bridge opens to traffic only after engineers load it and measure the result. In software, a **test** is a tiny program that checks another program: it calls your code with known input and states the result it expects. You write the claim once, and the machine checks it again every time you run the tests."),
      h("Step 1 — Make a claim with assert"),
      p("An `assert` statement checks a condition. If the condition is true, nothing visible happens and the program continues. If it is false, Python raises `AssertionError` and stops at that line. A test function bundles calls and assertions; if nothing raises, the test passed."),
      code(`def add(a, b):
    return a + b

assert add(2, 3) == 5
assert add(-1, 1) == 0
assert add(0, 0) == 0
print("all checks passed")`, { title: "Three expectations for one function", caption: "Each assert states one expected result. When all three are true the message prints; the first false one would stop the program and show its line." , output: "all checks passed" }),
      check("An assert condition is false. What happens?", ["It prints a warning and continues", "It raises AssertionError and stops the test", "It returns False to the caller without stopping"], 1, "assert raises AssertionError immediately. A test runner records that as a failure and shows the values that differed."),
      h("Step 2 — Test the edges, not only the happy path"),
      p("Good tests do more than one easy example. Test the **boundaries** — just below a limit, exactly on it, and just above it — and test empty or invalid input. Bugs cluster at edges, because that is where assumptions quietly fail. For each rule, ask: what happens at the edge?"),
      code(`def clamp(n, low, high):
    return max(low, min(n, high))

print(clamp(5, 0, 10), clamp(-3, 0, 10), clamp(99, 0, 10), clamp(0, 0, 10))`, { title: "Clamp at four different inputs", caption: "5 stays in the middle, -3 rises to the floor 0, 99 drops to the ceiling 10, and the exact boundary 0 is allowed." , output: "5 0 10 0" }),
      check("Which set of inputs is the strongest test for `def is_adult(age): return age >= 18`?", ["Only 30", "Only 18", "17, 18 and 19"], 2, "17 tests just below the limit, 18 tests the boundary itself, and 19 tests just above it. One ordinary input or one boundary alone can miss an off-by-one error."),
      h("Step 3 — Let pytest find your tests"),
      p("**pytest** is the most common Python test runner. Put tests in files named `test_*.py` and name each function `test_*`. Run `pytest` in the terminal; it finds the files, calls every test function and reports any failure with the values that differed. Follow the arrange–act–assert pattern: set up inputs, call the code, check the result. Keep one behaviour per test so a failure is easy to diagnose."),
      code(`def average(numbers):
    if not numbers:
        return None
    return sum(numbers) / len(numbers)

def test_average_of_two():
    assert average([2, 4]) == 3

def test_average_of_empty_is_none():
    assert average([]) is None

test_average_of_two()
test_average_of_empty_is_none()
print("2 tests passed")`, { title: "Two test functions", caption: "pytest would discover both test_ functions by name and call them for you. Here we call them at the end so the example also runs anywhere." , output: "2 tests passed" }),
      check("How does pytest recognise `test_average_of_two` as a test?", ["It starts with test_ and lives in a test_*.py file", "It contains the word assert somewhere", "It is decorated with @pytest.test"], 0, "pytest discovers tests by naming convention: test_*.py files and test_* functions. No decorator is needed, and a function merely containing assert is not collected."),
      h("Step 4 — Worked example: tests for clamp"),
      code(`def clamp(n, low, high):
    return max(low, min(n, high))

assert clamp(5, 0, 10) == 5
assert clamp(-3, 0, 10) == 0
assert clamp(99, 0, 10) == 10
assert clamp(0, 0, 10) == 0
assert clamp(10, 0, 10) == 10
print("all clamp tests passed")`, { title: "Worked example: clamp passes five checks", caption: "One middle value, two values outside the range, and both exact boundaries. If clamp changed even one edge, an assert would stop the program.", output: "all clamp tests passed" }),
      table(["Line", "What happens"], [
        ["`assert clamp(5, 0, 10) == 5`", "Checks an ordinary value in the middle of the range."],
        ["`assert clamp(-3, 0, 10) == 0`", "Checks the lower edge: a value below low is raised to low."],
        ["`assert clamp(99, 0, 10) == 10`", "Checks the upper edge: a value above high is lowered to high."],
        ["`assert clamp(0, 0, 10) == 0`", "Checks that the exact lower boundary is accepted unchanged."],
        ["`assert clamp(10, 0, 10) == 10`", "Checks the exact upper boundary too."],
        ["`print(\"all clamp tests passed\")`", "Runs only if every assert above was true."],
      ]),
      warn("A test that has never failed proves nothing. After writing a test, break the code on purpose and confirm the test catches it. Do not test only the happy path — edges and empty inputs are where bugs hide. And avoid several unrelated assertions in one test; when it fails you will not know which behaviour broke."),
      h("What to remember"),
      ul("`assert condition` raises AssertionError when the condition is false; a test that does not raise passed.", "Test ordinary cases, both boundaries and invalid or empty input.", "Name files `test_*.py` and functions `test_*` so pytest can find them.", "Arrange, act, assert: one behaviour per test."),
    ],
    practice: {
      brief: "Implement `clamp(n, low, high)` so it never returns below `low` or above `high`. The checks cover the middle, both edges and the boundaries.",
      starter: `def clamp(n, low, high):
    # TODO: keep n inside the low..high range
    return n

print(clamp(5, 0, 10))`,
      solution: `def clamp(n, low, high):
    return max(low, min(n, high))

print(clamp(5, 0, 10))`,
      checks: [
        { name: "Keeps a value inside the range", test: "assert clamp(5, 0, 10) == 5, clamp(5, 0, 10)" },
        { name: "Clamps below the minimum", test: "assert clamp(-3, 0, 10) == 0, clamp(-3, 0, 10)" },
        { name: "Clamps above the maximum", test: "assert clamp(99, 0, 10) == 10, clamp(99, 0, 10)" },
        { name: "Accepts the exact boundaries", test: "assert clamp(0, 0, 10) == 0 and clamp(10, 0, 10) == 10, 'boundaries must be allowed'" },
      ],
      hints: ["min(n, high) caps the top.", "max(low, ...) raises anything below the floor."],
    },
    quiz: [{
      q: "What happens when an assert condition is false?",
      options: ["It raises AssertionError and stops the test", "It prints a warning and continues", "It returns False", "It deletes the failing line"],
      answer: 0,
      why: "assert raises AssertionError immediately when the condition is false. A test runner records that as a failure.",
    }],
    terms: [["assert", "A statement that raises AssertionError when its condition is false."], ["edge case", "An input at or beyond the boundary of normal behaviour."], ["pytest", "The most common third-party Python test runner."]],
    video: { query: "python testing assert pytest beginners" },
  }),

  lesson("L43", 8, 43, "Debugging: find the cause, not just the symptom", {
    blurb: "A repeatable method for when the code does something you did not expect.",
    minutes: 11,
    outcome: "You can reproduce a bug with a small input, inspect values and types at the failure point, and fix the cause instead of the symptom.",
    objectives: [
      "Reproduce a bug with the smallest possible input",
      "Inspect values and types at the point of failure",
      "Use breakpoint() and explain the rubber-duck technique",
    ],
    body: [
      p("When a lamp flickers, replacing the bulb might hide the problem for a day, but an electrician looks for the loose wire. Debugging works the same way. It is a repeatable loop — reproduce, observe, hypothesise, test, fix — and its goal is the cause, not the first thing that makes the symptom disappear."),
      h("Step 1 — Reproduce before you change code"),
      p("A bug you cannot reproduce is a rumour. Find the smallest input that fails reliably and keep it; that input will become your test case. Then read the **traceback** from the bottom: the last line names the error type and message, and the line above points at the file and line number. Check the types at that line, because the value is often not the kind you assumed."),
      code(`def average(numbers):
    return sum(numbers) / len(numbers)

print(average([2, 4, 6]))`, { title: "A small reproduction", caption: "This version works on [2, 4, 6] and returns 4.0. Next, call average([]) to reproduce the ZeroDivisionError on an empty list." , output: "4.0" }),
      check("Where do you look first in a traceback?", ["The last line, which names the error type and message", "The first line, which shows the date", "Any line that contains a filename"], 0, "The final line tells you what kind of problem occurred and in plain words. The line number just above it tells you where to look in your code."),
      h("Step 2 — Observe values with prints and type checks"),
      p("When the traceback points at a line but the reason is not obvious, print the values just before it — and print `type(value)` too. A `TypeError` usually means one operand is text where a number was expected, or the other way round. Add temporary `print` statements, read what the function really received, then remove them once you understand."),
      code(`def total_price(prices, quantity):
    print("DEBUG prices:", prices, type(prices))
    print("DEBUG quantity:", quantity, type(quantity))
    return sum(prices) * quantity

print(total_price([2.5, 1.5], 3))`, { title: "Print the value and its type", caption: "The debug lines show that prices is a list of two floats and quantity is an int. The calculation then prints 12.0." , output: "DEBUG prices: [2.5, 1.5] <class 'list'>\nDEBUG quantity: 3 <class 'int'>\n12.0" }),
      check("A TypeError says `can only concatenate str (not \"int\") to str`. What should you inspect first?", ["The file size", "Nothing; rewrite the whole function", "The type and value of both operands"], 2, "The message names the exact type mismatch: one side is text and the other is an int. Printing each operand and its type shows which value needs converting."),
      h("Step 3 — Pause precisely with breakpoint()"),
      p("Scattering prints through a large program gets messy. Calling `breakpoint()` pauses execution and opens **pdb**, Python's debugger, in a terminal or editor debugger. You can inspect any variable, step one line at a time and continue when ready. Your editor's debugger is the same idea with buttons. Remove the breakpoint when you are done."),
      code(`def average(numbers):
    breakpoint()
    total = sum(numbers)
    return total / len(numbers)

print(average([2, 4, 6]))`, { title: "A deliberate pause with breakpoint()", caption: "pdb stops at the breakpoint line. Type n to run the next line, p numbers to print a value, and c to continue. Read-only in the lesson: run it in your own terminal or editor.", run: false }),
      check("What is the rubber-duck technique?", ["Explaining the code aloud, line by line, to expose wrong assumptions", "Running the program on a faster computer", "Replacing the buggy function with random code"], 0, "Explaining forces precision. When you say what each line does and what each value should be, the wrong assumption usually becomes obvious."),
      h("Step 4 — Worked example: fix the average"),
      code(`def average(numbers):
    if not numbers:
        return None
    total = sum(numbers)
    return total / len(numbers)

print(average([2, 4]))
print(average([]))`, { title: "Worked example: guard the empty list", caption: "A guard clause handles the empty list before the division. Two numbers average to 3.0, and an empty list returns None instead of crashing.", output: "3.0\nNone" }),
      p("Change one thing at a time. If you change three lines and the error moves, you learned less than if you changed one and watched exactly what happened. The guard clause here is a single cause-level fix: the function divided by zero because nothing checked the empty list."),
      table(["Line", "What happens"], [
        ["`def average(numbers):`", "The function accepts any list of numbers, including an empty list."],
        ["`if not numbers: return None`", "The guard runs first. An empty list is falsy, so the function returns None before any division."],
        ["`total = sum(numbers)`", "For non-empty input, adds every number into total."],
        ["`return total / len(numbers)`", "Divides by the real count, not a guessed number."],
        ["`print(average([2, 4]))`", "Prints 3.0 for the normal case."],
        ["`print(average([]))`", "Prints None; no ZeroDivisionError."],
      ]),
      warn("Do not fix the symptom by changing the output until it looks right; ask why the value was wrong. Do not change several things at once. Remove temporary debug prints after the fix, and add an assert for the exact input that broke, so the bug cannot return silently."),
      h("What to remember"),
      ul("Reproduce the bug with the smallest input before changing code.", "Read the traceback from the last line, then inspect values and types where it fails.", "Use `print` for a quick look, `breakpoint()` to pause precisely, and the rubber duck when you feel stuck.", "Fix the cause, change one thing at a time, and add a test for the input that broke."),
    ],
    practice: {
      brief: "`average` divides by 2 instead of the number of items, and crashes on an empty list. Fix it so `[2, 4]` gives `3.0` and `[]` gives `None`.",
      starter: `def average(numbers):
    # BUG: divides by 2 and crashes on an empty list
    total = 0
    for n in numbers:
        total += n
    return total / 2

print(average([2, 4]))`,
      solution: `def average(numbers):
    if not numbers:
        return None
    total = 0
    for n in numbers:
        total += n
    return total / len(numbers)

print(average([2, 4]))`,
      checks: [
        { name: "Averages two numbers", test: "assert average([2, 4]) == 3.0, average([2, 4])" },
        { name: "Averages three numbers", test: "assert average([2, 4, 6]) == 4.0, average([2, 4, 6])" },
        { name: "Empty input returns None", test: "assert average([]) is None, average([])" },
      ],
      hints: ["Divide by len(numbers), not a fixed 2.", "Guard the empty list before dividing."],
    },
    quiz: [{
      q: "What is the first step when a program misbehaves?",
      options: ["Reproduce it with the smallest reliable input", "Rewrite the function from scratch", "Add try/except around everything", "Restart the computer"],
      answer: 0,
      why: "A reliable reproduction turns a vague symptom into a testable case. Everything after that is faster and more certain.",
    }],
    terms: [["reproduce", "Make a bug happen reliably with a known input."], ["breakpoint", "A deliberate pause where you can inspect the running program."], ["rubber duck", "Explaining code aloud to expose wrong assumptions."]],
    video: { query: "python debugging techniques traceback breakpoint" },
  }),

  lesson("L44", 8, 44, "Capstone: build a study tracker", {
    blurb: "Everything you have learned, assembled into one small program that saves real data.",
    minutes: 20,
    outcome: "You can plan and build a small multi-function program that records study sessions, saves them as JSON, handles a missing or corrupt save file, and reports totals and averages.",
    objectives: [
      "Break a project into functions with clear jobs",
      "Persist data with JSON and recover cleanly from a missing or corrupt save file",
      "Report totals and averages from stored records",
    ],
    body: [
      p("You have covered variables, decisions, loops, collections, functions, files, errors and classes. The capstone puts them together in a program you could actually use: a study tracker that records sessions, saves them between runs and reports your progress."),
      h("Step 1 — Choose the data shape first"),
      p("Before writing functions, decide what one record looks like. A **session** is a dictionary with a date and a number of minutes. A tracker is a list of those dictionaries plus a JSON file on disk. When every function agrees on these keys, each function becomes short and easy to test."),
      code(`sessions = [
    {"date": "2026-12-01", "minutes": 25},
    {"date": "2026-12-02", "minutes": 40},
]

def total_minutes(items):
    return sum(item["minutes"] for item in items)

print(total_minutes(sessions))
print(len(sessions))`, { title: "One list of session dictionaries", caption: "Each dictionary has the same two keys. The total is a single generator expression inside sum()." , output: "65\n2" }),
      check("Why decide the session data shape before writing functions?", ["So every function reads and writes the same keys", "Because JSON cannot store lists", "Because Python requires dictionaries to be declared first"], 0, "Agreeing on keys such as 'date' and 'minutes' once means every function can rely on them. Changing the shape later would force changes in every function that touches a session."),
      h("Step 2 — Build one vertical slice that works"),
      p("A **vertical slice** is the smallest feature that works end to end. First add a session in memory and print the total. Run it. Then save to JSON. Run it. Then load on startup. Then add a menu. Each slice runs before you start the next, so any new bug is almost certainly in the code you just wrote."),
      code(`sessions = []
sessions.append({"date": "2026-12-05", "minutes": 30})
sessions.append({"date": "2026-12-06", "minutes": 45})
minutes = [session["minutes"] for session in sessions]
print(len(sessions), "sessions")
print("total", sum(minutes), "average", sum(minutes) / len(minutes))`, { title: "The first working slice", caption: "Two sessions are added and the totals are printed. No menu or file yet: this slice proves the calculation works." , output: "2 sessions\ntotal 75 average 37.5" }),
      check("What is a vertical slice?", ["A drawing of the planned database", "A small feature that works end to end before you add the next", "A function with more than twenty lines"], 1, "Vertical means end to end: data, logic and output for one feature. A working small slice gives you feedback early and keeps bugs close to the code that caused them."),
      h("Step 3 — Save and load with JSON, and fail softly"),
      p("Use the `json` module to store the list of dictionaries in a readable file. A `with open(...)` block closes the file automatically. Two failures are normal, not exceptional: the file does not exist on the first run, and the file may be corrupt. Catch `FileNotFoundError` and return an empty list, and catch `json.JSONDecodeError` to report the problem and start fresh."),
      code(`import json

path = "sessions.json"

def save(items):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(items, f, indent=2)

def load():
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return []

save([{"date": "2026-12-01", "minutes": 25}])
data = load()
print(len(data), "session loaded")`, { title: "Save and load with a safe first run", caption: "save writes readable JSON. load returns an empty list when the file is missing, so the first run works without any setup. This example writes sessions.json in the working folder." , output: "1 session loaded" }),
      check("The save file is missing on the very first run. What should `load()` return?", ["An empty list, so the program starts cleanly", "An error that stops the program", "A string with the file name"], 0, "A missing file on the first run is expected. Returning [] gives the caller a usable starting state; the add command will create the file later."),
      h("Step 4 — Worked example: report totals and averages"),
      code(`sessions = [
    {"date": "2026-12-01", "minutes": 20},
    {"date": "2026-12-02", "minutes": 40},
    {"date": "2026-12-03", "minutes": 30},
]

def report(items):
    minutes = [item["minutes"] for item in items]
    total = sum(minutes)
    average = total / len(minutes) if minutes else 0
    return f"{len(items)} sessions, {total} minutes, average {average:.1f}"

print(report(sessions))`, { title: "Worked example: reporting from sessions", caption: "A comprehension pulls out the minutes, sum adds them, and a guard avoids dividing by zero on an empty list. The f-string formats the average to one decimal place.", output: "3 sessions, 90 minutes, average 30.0" }),
      p("With these slices working, finish the app: a menu loop inside `main()`, one function per command (add, stats, recent, quit), `save()` after every change, and `if __name__ == \"__main__\":` around the start. Then add three asserts for `total_minutes`."),
      table(["Line", "What happens"], [
        ["`sessions = [...]`", "Three session dictionaries, each with a date and minutes."],
        ["`minutes = [item[\"minutes\"] for item in items]`", "A list comprehension extracts the numbers: [20, 40, 30]."],
        ["`total = sum(minutes)`", "Adds the list to get 90."],
        ["`average = total / len(minutes) if minutes else 0`", "Divides by the count; an empty list falls back to 0 instead of crashing."],
        ["`return f\"...{average:.1f}\"`", "Builds the summary text with the average rounded to one decimal place."],
        ["`print(report(sessions))`", "Prints '3 sessions, 90 minutes, average 30.0'."],
      ]),
      warn("Do not build the whole menu first; buttons that call functions which do not exist yet are just commented-out ideas. Avoid a bare `except:` around file loading — catch the specific errors you expect, FileNotFoundError and json.JSONDecodeError, so real bugs are not hidden. Keep calculations separate from input and printing so they can be tested."),
      h("What to remember"),
      ul("Choose the data shape first, then build one working vertical slice at a time.", "Save with `json.dump` inside a `with open(...)` block and load with a safe fallback for a missing file.", "Guard calculations against empty input and catch only the errors you expect.", "Finish with a small menu, a guarded entry point and a few asserts for the calculation."),
    ],
    practice: {
      brief: "Given a list of session dictionaries, return the total minutes. `total_minutes([{'minutes': 25}, {'minutes': 40}])` should be 65.",
      starter: `def total_minutes(sessions):
    # TODO: add up session["minutes"] with sum() and a comprehension
    return 0`,
      solution: `def total_minutes(sessions):
    return sum(session["minutes"] for session in sessions)`,
      checks: [
        { name: "Adds two sessions", test: "assert total_minutes([{'minutes': 25}, {'minutes': 40}]) == 65, total_minutes([{'minutes': 25}, {'minutes': 40}])" },
        { name: "An empty list totals zero", test: "assert total_minutes([]) == 0, total_minutes([])" },
        { name: "Handles a single session", test: "assert total_minutes([{'minutes': 30}]) == 30, total_minutes([{'minutes': 30}])" },
      ],
      hints: ["A list comprehension inside sum() is enough: sum([s['minutes'] for s in sessions]).", "Access the value with session[\"minutes\"]."],
    },
    quiz: [{
      q: "Why does load() return an empty list when the file is missing?",
      options: ["So the first run works without a pre-existing file", "Because JSON cannot store lists", "To hide permission errors", "Because open() always fails once"],
      answer: 0,
      why: "A missing file on the first run is normal, not exceptional. Returning [] gives the caller a usable starting state and keeps the failure surface small.",
    }],
    terms: [["capstone", "A project that combines the skills from the whole course."], ["persistence", "Keeping data after the program exits."], ["vertical slice", "A small end-to-end feature that works before you add the next one."]],
    video: { query: "python beginner project json study tracker" },
  }),
];
