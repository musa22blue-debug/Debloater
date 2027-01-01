import { lesson, p, h, ul, ol, code, tip, warn, note, terms, steps, table, check } from "../schema.js";

export const M1 = [
  lesson("L01", 1, 1, "What programming actually means", {
    blurb: "A program is a recipe. Precise steps in, predictable behaviour out — and you are the chef.",
    minutes: 7,
    outcome: "You can break a task into ordered steps and point out the input, the processing and the output in a short program.",
    objectives: [
      "Describe a program as an ordered list of literal instructions",
      "Point to the input, the processing and the output in a small example",
      "Explain why the order of lines changes what a program does",
    ],
    body: [
      p("Think about getting ready for a class. You do not do it in one magic move. You wake up, brush your teeth, learn something, then sleep. Each part is one small action, and the order matters. A **program** is the same idea: a list of small instructions that run one after another."),
      h("Step 1 — Write steps a machine can follow"),
      p("A computer is powerful but very literal. It does not guess and it does not fill in missing steps. It runs your lines from top to bottom, exactly as written. That strictness is the point: once the steps are right, the machine repeats them without errors or boredom."),
      code(`print("Wake up")
print("Brush teeth")
print("Learn Python")
print("Sleep")`, {
        title: "morning.py",
        output: "Wake up\nBrush teeth\nLearn Python\nSleep",
        caption: "Each `print()` line is one instruction. Python runs them in order, from the top line down.",
      }),
      p("Turn an action into a step by saying **what** to do and **to what**. “Add salt” is vague. “Add 2 grams of salt after the water boils” is a step a program can follow."),
      check("A recipe says only “add salt”. Why is that not yet a program?", [
        "It does not say how much salt or when to add it",
        "Salt cannot be measured by a computer",
        "Recipes are never written as steps",
      ], 0, "A program needs exact details: the amount, the timing and the order. Missing details force the cook to guess, and a computer cannot guess."),
      h("Step 2 — Find the input, the processing and the output"),
      p("Most useful programs have the same three parts. **Input** is the data that comes in: a price, a typed name, a line from a file. **Processing** is the work: adding, comparing, choosing. **Output** is the result: text on screen, a saved file, a number in a report. When a problem feels big, name these three parts first."),
      code(`price = 4
count = 3
total = price * count
print(total)`, {
        title: "checkout.py",
        output: "12",
        caption: "The price and the count are the input. Multiplying them is the processing. Showing 12 is the output.",
      }),
      p("In the example, `price` and `count` are **variables** — names that hold values. The line with `*` does the processing and stores the answer under `total`. The last line shows that answer."),
      check("In the line `total = price * count`, which parts are the input?", [
        "`price` and `count`",
        "The `*` symbol",
        "The equals sign",
      ], 0, "`price` and `count` hold the values that go into the sum. `total` is where the result is stored, and `*` is the processing step."),
      h("Step 3 — Respect the order"),
      p("Lines run from top to bottom. A line can only use names that already exist above it. If you swap two lines, the program either gives a different answer or stops with an error. Test your understanding by reading the next program from the top and saying what appears on each line."),
      code(`print("Start")
total = 2 + 3
print(total)
print("End")`, {
        title: "order.py",
        output: "Start\n5\nEnd",
        caption: "The print of `total` works because `total` is created on the line above. Move it up one line and Python stops.",
      }),
      p("A **bug** is an instruction that makes a program behave in a way you did not intend. Finding bugs is a normal part of programming. You read the error or the output, compare it with what you expected, then change one thing and run again."),
      code(`item = "Notebook"
price = 4
count = 3
total = price * count
print(f"{count} x {item}: £{total}")`, {
        title: "Worked example: a tiny checkout",
        output: "3 x Notebook: £12",
        caption: "Read the five lines in order. Two lines store input, one line calculates, and the last line builds and prints the output.",
      }),
      table(["Line", "What happens"], [
        ["`item = \"Notebook\"`", "Stores the item name as text, called a string."],
        ["`price = 4`", "Stores the price of one item as a whole number."],
        ["`count = 3`", "Stores how many items the customer takes."],
        ["`total = price * count`", "Processing: multiplies 4 by 3 and stores 12 in `total`."],
        ["`print(f\"...\")`", "Output: fills in `count`, `item` and `total`, then prints `3 x Notebook: £12`."],
      ]),
      warn("Check these three habits from day one. Use quotes for text: `print(hello)` looks for a variable called `hello` and stops with `NameError`, while `print(\"hello\")` prints the word. Spelling and case matter: `Print` is not the same as `print`. Calculate before you print: if `print(total)` comes before `total = price * count`, Python stops because `total` does not exist yet."),
      h("What to remember"),
      ul("A program is a list of small steps that run in order, from the top down.",
        "Almost every program takes input, processes it, then produces output.",
        "Computers do exactly what you write, so spelling and order matter.",
        "When a task feels large, write the steps in plain English first, then turn each step into code."),
    ],
    practice: {
      brief: "Print three lines, in this order: `Wake up`, `Learn Python`, `Sleep`. Use three separate print() calls.",
      starter: `print("Wake up")
# add the next two lines`,
      checks: [
        { name: "Prints three lines", test: "lines = [l for l in OUT.strip().splitlines() if l.strip()]\nassert len(lines) == 3, f'expected 3 lines, got {len(lines)}'" },
        { name: "The lines are in the right order", test: "lines = [l.strip() for l in OUT.strip().splitlines() if l.strip()]\nassert lines[:3] == ['Wake up', 'Learn Python', 'Sleep'], lines" },
      ],
      hints: ["Add print(\"Learn Python\") on its own line.", "Case and spacing count here: Python is capital P."],
      solution: `print("Wake up")
print("Learn Python")
print("Sleep")`,
    },
    quiz: [{
      q: "What does a computer do with the instructions you give it?",
      options: ["It follows them literally, in order", "It fixes small mistakes automatically", "It decides the order that seems best", "It only runs instructions that are useful"],
      answer: 0,
      why: "Computers are literal. A typo is not corrected, it is executed — or it stops with an error. That is why precise steps matter.",
    }],
    terms: [["program", "An ordered set of instructions a computer can run."], ["bug", "A flaw in a program that makes it behave differently from what you intended."]],
    video: { query: "what is programming python absolute beginners" },
  }),

  lesson("L02", 1, 2, "Run Python: playground and your own machine", {
    blurb: "Two ways to run code today — the in-app playground, and a real Python install on your computer.",
    minutes: 8,
    outcome: "You can run code in the Playground, run a .py file in a terminal, and explain what the Python interpreter does.",
    objectives: [
      "Run a short program in the Playground and read its output",
      "Save and run a .py file from a terminal on your own computer",
      "Explain the difference between source code and the interpreter",
    ],
    body: [
      p("You can write Python in two places. The **Playground** inside this app is ready now and needs no setup. Your own computer is the second place: it can run files and read folders, so you will want it soon. This lesson shows you both, plus what really happens when Python runs a file."),
      h("Step 1 — Run code in the Playground"),
      p("The Playground runs real Python 3, not a pretend version. It uses a build of Python called Pyodide that runs inside the app, and the Python files are stored with the app. That means the examples work without an internet connection. Press **Run** in any example block, or open the Playground page and type your own code."),
      code(`print("Hello from Python")
print(2 + 2)
print("Ready to learn")`, {
        title: "first_steps.py",
        output: "Hello from Python\n4\nReady to learn",
        caption: "Press Run and read the three output lines in order. This is the same Python engine the practice editor uses.",
      }),
      check("What runs the code when you press Run in the Playground?", [
        "Real Python 3 running inside the app",
        "A website that needs the internet for every run",
        "A spreadsheet engine",
      ], 0, "The Playground runs real Python 3 on your device. The output is the true result of your code, not a stored answer."),
      h("Step 2 — Run a file on your own computer"),
      p("A file you write on your computer ends in `.py`. You edit it in any text editor, save it, then ask Python to run it. Follow these steps once and you have a working setup for the rest of the course."),
      steps("Download Python 3 from python.org and run the installer.",
        "On Windows, tick **Add python.exe to PATH** before you click Install.",
        "Open a terminal and run `python --version`. You should see a 3.x number.",
        "Save `hello.py` in a folder you can find, then run `python hello.py`."),
      code(`print("Hello from a real Python file")`, {
        title: "hello.py",
        output: "Hello from a real Python file",
        caption: "Save this line as hello.py. In the terminal, run `python hello.py` from the folder that holds the file.",
      }),
      tip("On macOS and Linux the command is often `python3` instead of `python`. The version number matters more than the name. Keep your first files in one obvious folder, such as Documents/python."),
      h("Step 3 — See what the interpreter does"),
      p("The text you write is **source code**: human-readable instructions. The **interpreter** is the program that reads that text from the top line to the bottom and performs each instruction. The `.py` file does not run by itself; the interpreter runs it each time."),
      code(`message = "Python runs top to bottom"
print(message)
print("This line runs last")`, {
        title: "order.py",
        output: "Python runs top to bottom\nThis line runs last",
        caption: "The interpreter stores the message on line 1, then prints it on line 2, then prints the last line. Same order every time.",
      }),
      check("You save a change to hello.py and run it again. What reads the file?", [
        "The .py file itself",
        "The Python interpreter",
        "The Playground server",
      ], 1, "The terminal only starts the program. The interpreter reads the source file and carries out each line; the file never runs on its own."),
      code(`apples = 7
bags = 6
total = apples * bags
print(f"{apples} x {bags} = {total}")`, {
        title: "Worked example: bags of apples",
        output: "7 x 6 = 42",
        caption: "This short program stores two numbers, multiplies them, and prints a sentence with the result. You can run it in the Playground or save it as a file.",
      }),
      table(["Line", "What happens"], [
        ["`apples = 7`", "The interpreter creates a name and stores the integer 7."],
        ["`bags = 6`", "A second name stores the integer 6."],
        ["`total = apples * bags`", "Python multiplies 7 by 6 first, then stores 42 in `total`."],
        ["`print(f\"...\")`", "The f-string fills in the three values and the interpreter prints `7 x 6 = 42`."],
      ]),
      warn("If the terminal says `python: command not found`, Python is not installed or not on your PATH. Reinstall and tick the PATH option. If you double-click a `.py` file, the window can close before you read the error; run it from a terminal instead. And remember: Playground code is saved by the app, but changes to a `.py` file need a save before you run it."),
      h("What to remember"),
      ul("The Playground runs real Python 3 inside the app and works offline.",
        "A `.py` file is source code; the interpreter reads it and performs it.",
        "Install Python 3 from python.org, tick PATH on Windows, and check with `python --version`.",
        "Run examples as often as you like. Small, frequent runs make errors easy to find."),
    ],
    practice: {
      brief: "Use the practice editor to calculate `7 * 6` and print the result. The output should contain `42`.",
      starter: `a = 7
b = 6

# TODO: multiply a and b and store the answer in result
result = 0

print(result)`,
      checks: [
        { name: "Prints 42", test: "assert '42' in OUT, 'the number 42 should appear in the output'" },
        { name: "The maths is done in Python", test: "assert 'result' in globals() and result == 42, 'store the calculation in a variable called result'" },
      ],
      hints: ["`*` is multiplication in Python.", "print(result) shows the value without quotes."],
      solution: `a = 7
b = 6

result = a * b

print(result)`,
    },
    quiz: [{
      q: "What is the Python interpreter?",
      options: ["A program that reads your source code and performs it", "A website that stores your files", "A tool that converts Python into English", "The name of the .py file extension"],
      answer: 0,
      why: "The interpreter reads your .py source top to bottom and executes it. That is why the same file can run on Windows, macOS and Linux once Python is installed.",
    }],
    terms: [["interpreter", "The program that reads and executes Python source code."], ["terminal", "A text interface for running commands and programs."], ["install Python", "Download Python 3 from python.org, run the installer, and tick Add python.exe to PATH on Windows."]],
    video: { query: "install python and run first program windows" },
  }),

  lesson("L03", 1, 3, "print() and your first real program", {
    blurb: "The one function you will use a thousand times: how print() joins values, separators and line endings.",
    minutes: 9,
    outcome: "You can print text and values exactly the way you want, using several arguments, sep and end.",
    objectives: [
      "Call print() with one or more arguments and predict the spacing",
      "Control separators with sep and line endings with end",
      "Tell the difference between a string value and a variable name",
    ],
    body: [
      p("Every program you write will talk to a person, and most conversations start with `print()`. It shows a value on screen so you can check what your code is doing. Learn its three controls well and you can shape output exactly how you want it."),
      h("Step 1 — Pass arguments and change the spacing"),
      p("`print()` is a **function**: a named action you ask Python to perform. The values inside the parentheses are **arguments**. By default, print() puts one space between arguments and moves to a new line at the end. Two optional settings change that: `sep` sets the text between arguments, and `end` sets what comes after the last one."),
      code(`print("Code", "Companion")
print("Code", "Companion", sep=" · ")
print("One", end=" ")
print("line")`, {
        title: "spacing.py",
        output: "Code Companion\nCode · Companion\nOne line",
        caption: "The first call uses the default space. `sep` replaces it. `end=\" \"` stops the new line, so the next print continues on the same line.",
      }),
      check("What does `print(\"red\", \"blue\", sep=\"-\")` show?", [
        "red-blue",
        "redblue",
        "red, blue",
      ], 0, "`sep` is placed between each pair of arguments, so the space is replaced by a hyphen. Without `sep`, the default single space is used."),
      h("Step 2 — Know a string from a name"),
      p("A value inside quotes is a **string**: literal text. A bare word is a **name** that Python looks up, such as a variable you created earlier. This small difference causes one of the most common first errors, so say it out loud: quotes mean text, no quotes means “find this value”."),
      code(`message = "Hello, world"
print(message)
print("message")`, {
        title: "name_vs_text.py",
        output: "Hello, world\nmessage",
        caption: "Line 2 prints what the name `message` holds. Line 3 prints the word itself because it is inside quotes.",
      }),
      warn("`print(hello)` looks for a variable called `hello`. If none exists, Python stops with `NameError: name 'hello' is not defined`. If you meant text, write `print(\"hello\")`. Also check the capital letter: `Print` is a different name and will not work as the built-in `print`."),
      h("Step 3 — Print numbers and expressions"),
      p("You can print numbers directly, or write an expression and let Python calculate it first. An **expression** is any piece of code that produces a value, such as `2 + 2` or `7 * 6`. When arguments mix text and numbers, print() shows them side by side with its usual separator."),
      code(`print(2 + 2)
print("2 + 2 =", 2 + 2)
print("Total:", 7 * 6)`, {
        title: "expressions.py",
        output: "4\n2 + 2 = 4\nTotal: 42",
        caption: "Python calculates each expression first, then prints the result. The quoted text in the second line stays exactly as written.",
      }),
      check("What does `print(\"10 + 5 =\", 10 + 5)` show?", [
        "15",
        "10 + 5 = 15",
        "10 + 5 =15",
      ], 1, "The first argument is quoted text, so it prints as written. The second is an expression, so Python calculates 15. The default space separates them."),
      code(`first = "Ada"
role = "Learner"
print("CODE COMPANION")
print(first, role, sep=" · ")
print("2 + 2 =", 2 + 2)`, {
        title: "Worked example: a name badge",
        output: "CODE COMPANION\nAda · Learner\n2 + 2 = 4",
        caption: "This badge mixes a fixed title, two variables joined by a separator, and a printed calculation. Read each print call as one line of the badge.",
      }),
      table(["Line", "What happens"], [
        ["`first = \"Ada\"`", "Stores the text `Ada` in the variable `first`."],
        ["`role = \"Learner\"`", "Stores the text `Learner` in `role`."],
        ["`print(\"CODE COMPANION\")`", "Prints the fixed heading and moves to a new line."],
        ["`print(first, role, sep=\" · \")`", "Prints both variables with ` · ` between them: `Ada · Learner`."],
        ["`print(\"2 + 2 =\", 2 + 2)`", "Prints the text `2 + 2 =`, a default space, then the calculated value `4`."],
      ]),
      warn("Three habits keep print() clean. Do not put quotes around a name you want to show: `print(\"first\")` prints the word `first`, not `Ada`. Do not forget the parentheses: `print` alone shows a function object, not the output. And remember that `end` only changes the end of the line; the next `print` still starts on the same line until a new one begins."),
      tip("Use print() like a torch while learning. Put one print before a tricky line and one after it to see what changed. Professionals still do this to find bugs quickly."),
      h("What to remember"),
      ul("`print()` shows values; arguments inside the parentheses are separated by a space by default.",
        "`sep` changes the text between arguments, and `end` changes what follows the last one.",
        "Quotes create a text string; a bare name looks up a variable.",
        "Expressions are calculated before they are printed."),
    ],
    practice: {
      brief: "Print a two-line name badge. Line one: `CODE COMPANION`. Line two: `Ada · Learner` using a single print() with a separator.",
      starter: `print("CODE COMPANION")

# TODO: print "Ada" and "Learner" on one line, separated by " · "`,
      checks: [
        { name: "First line is CODE COMPANION", test: "lines = OUT.strip().splitlines()\nassert lines and lines[0].strip() == 'CODE COMPANION', lines" },
        { name: "Second line uses the · separator", test: "lines = OUT.strip().splitlines()\nassert len(lines) > 1 and lines[1].strip() == 'Ada · Learner', lines" },
      ],
      hints: ["sep is an argument written as sep=\" · \".", "Keep both print calls; each one starts a new line."],
      solution: `print("CODE COMPANION")
print("Ada", "Learner", sep=" · ")`,
    },
    quiz: [{
      q: "What does `print(\"a\", \"b\", sep=\"-\")` output?",
      options: ["a-b", "a b", "ab", "a, b"],
      answer: 0,
      why: "sep is placed between arguments, so the two values become a-b. Without sep, the default is a single space.",
    }],
    terms: [["function", "A named block of code that performs an action when called."], ["argument", "A value passed into a function inside its parentheses."], ["string", "A sequence of characters written between quotes."]],
    video: { query: "python print function explained beginners" },
  }),

  lesson("L04", 1, 4, "Comments, indentation and reading errors", {
    blurb: "How to leave notes for humans, why indentation is structure, and how to read a traceback without panic.",
    minutes: 9,
    outcome: "You can write useful comments, keep indentation clean, and read a traceback from the bottom up to find the real problem.",
    objectives: [
      "Write comments that explain why a line exists",
      "Use indentation to show which lines belong together",
      "Read the last line of a traceback first, then find the line number",
    ],
    body: [
      p("Code is read by two audiences: the computer and the next human. The computer ignores anything after a `#` symbol, and a good comment gives the next reader a reason. Then there is the traceback: the report Python prints when a line goes wrong. Reading it calmly is a skill, and it starts today."),
      h("Step 1 — Write comments that explain why"),
      p("A **comment** starts with `#` and runs to the end of the line. Python skips it completely. Use comments for the reason behind a choice, not for repeating what the line already says. `total = price * count` already says “multiply price by count”; a useful comment explains that prices are stored in pence to avoid rounding errors."),
      code(`# Price is stored in pence to avoid rounding errors.
price_pence = 1299
quantity = 3
total_pence = price_pence * quantity
print(f"Total: £{total_pence / 100:.2f}")`, {
        title: "receipt.py",
        output: "Total: £38.97",
        caption: "The comment explains the reason for storing pence. Without it, a reader may “fix” the code by switching to pounds and bring back rounding bugs.",
      }),
      check("Which comment is the most useful above a line of code?", [
        "`# Limit retries so a locked account cannot loop forever`",
        "`# count = count + 1`",
        "`# TODO`",
      ], 0, "A good comment explains why the code does something. The second option repeats the code, and `# TODO` gives no reason at all."),
      h("Step 2 — Let indentation show the structure"),
      p("Python uses **indentation** to group lines. Four spaces at the start of a line means “this line belongs to the block above”. You will use this properly with `if` and `for` soon. The rule starts now: add leading spaces only when a block is open, and use four spaces every time."),
      code(`if 3 > 2:
    print("This line is inside the if block")
print("This line is outside")`, {
        title: "blocks.py",
        output: "This line is inside the if block\nThis line is outside",
        caption: "The indented line runs only when the condition is true. The last line has no indent, so it always runs. Python sees the structure through the spaces.",
      }),
      p("A **block** is a group of lines that belong together. The first line of a block ends with a colon, and every line under it is indented by the same amount. Spaces at the start of a line are not decoration; they are grammar."),
      check("What does indentation tell Python?", [
        "How many times a line should run",
        "Which lines belong to the same block",
        "The colour of the line in an editor",
      ], 1, "Indentation defines the block a line belongs to. It does not set importance or repetition; it tells Python which lines are grouped with the line above."),
      warn("Do not mix tabs and spaces. Your editor may show them alike, but Python raises `IndentationError` or `TabError`. Set your editor to insert four spaces for each Tab key press. Also keep a block’s lines aligned: two lines in the same block must start at the same column."),
      h("Step 3 — Read a traceback from the bottom"),
      p("When an error stops a program, Python prints a **traceback**. It looks long, but it is only a report. Read it from the bottom up. The last line names the error type and gives the message. The line above it shows the file name and line number where the problem happened."),
      table(["Part of the traceback", "What it tells you"], [
        ["Last line, for example `NameError: name 'total' is not defined`", "The error type and the message: this is the plainest description of what went wrong."],
        ["The line above, for example `File \"main.py\", line 2, in <module>`", "Where it happened: the file and line number to open first."],
        ["The code line shown under it, for example `print(total)`", "The exact line Python was running when it stopped."],
        ["Lines above that (the call stack)", "How the program reached that line. It matters more when functions call functions."],
      ]),
      p("Python stops at the first error, so lines after it do not run. Look at the line named in the report, compare it with what you expected, and change one thing. Then run again and read the new report."),
      code(`# Show a clearly named result step by step.
start = 10
part = 4
result = start - part
print(f"Result: {result}")`, {
        title: "Worked example: a clean three-line change",
        output: "Result: 6",
        caption: "A useful comment, one clear calculation, and a printed result. If the output were wrong, you could check one line at a time and know where the problem lives.",
      }),
      table(["Line", "What happens"], [
        ["`# Show a clearly named result step by step.`", "Python ignores the comment. It is there for the reader."],
        ["`start = 10`", "Stores 10 in `start`."],
        ["`part = 4`", "Stores 4 in `part`."],
        ["`result = start - part`", "Subtracts 4 from 10 and stores 6 in `result`."],
        ["`print(f\"Result: {result}\")`", "Prints the label and the value: `Result: 6`."],
      ]),
      tip("Errors are signposts, not insults. `SyntaxError` means Python could not parse the line. `NameError` means a name was used before it existed. `IndentationError` means leading spaces did not match a block. Read the message, find the line, make one fix."),
      h("What to remember"),
      ul("Comments start with `#` and should explain why, not repeat what the code does.",
        "Indentation groups lines into blocks; use four spaces and never mix tabs.",
        "Read a traceback from the bottom: error type and message first, then the line number.",
        "Change one thing at a time, then run again."),
    ],
    practice: {
      brief: "Keep a comment in your file and print exactly two lines: `Start` and `Finish`. Use a comment to explain what the program does.",
      starter: `# Keep this comment in the file.
print("Start")

# TODO: print "Finish" as the second and last line.`,
      checks: [
        { name: "The file contains a comment", test: "assert '#' in SOURCE, 'add a # comment somewhere'" },
        { name: "Exactly two lines are printed", test: "lines = [l for l in OUT.strip().splitlines() if l.strip()]\nassert lines == ['Start', 'Finish'], lines" },
      ],
      hints: ["A comment is ignored, so it does not count as output.", "Put # at the start of the line you want to switch off."],
      solution: `# Print a short routine, one step per line.
print("Start")
print("Finish")`,
    },
    quiz: [{
      q: "Where should you look first in a traceback?",
      options: ["The last line — it names the error", "The first line — it shows the file", "The middle — it lists the variables", "The blank line at the end"],
      answer: 0,
      why: "The final line gives the exception type and message, which is usually the plainest description of what went wrong. The lines above show where it happened.",
    }],
    terms: [["comment", "Text after # that Python ignores."], ["traceback", "The report Python prints when an error stops a program."], ["indentation", "Leading spaces that define which block a line belongs to."]],
    video: { query: "python comments indentation errors explained" },
  }),

  lesson("L05", 1, 5, "Variables: naming things well", {
    blurb: "Names are handles on values. Learn assignment, reassignment and the naming habits that keep code readable.",
    minutes: 9,
    outcome: "You can create and reassign variables, follow Python's naming rules, and build readable text with f-strings.",
    objectives: [
      "Assign a value to a name and change it later",
      "Follow snake_case and the rules for legal names",
      "Combine text and variables in an f-string",
    ],
    body: [
      p("Imagine a kitchen where every jar has a blank label. You could write “x” on all of them, but cooking would become a guessing game. Variable names work the same way: the computer only needs a name it can read, yet a good name tells a human what is inside. This lesson gives you the rules and the habits."),
      h("Step 1 — Assignment points a name at a value"),
      p("A **variable** is a name attached to a value. The `=` sign is **assignment**, not a question. It means “store this value under this name”. Once a name points at a value, another line can use the name in place of the value. **Reassignment** calculates a new value first, then moves the name to it."),
      code(`name = "Ada"
age = 36
print(name, "is", age)
age = age + 1
print("Next birthday:", age)`, {
        title: "labels.py",
        output: "Ada is 36\nNext birthday: 37",
        caption: "`age = age + 1` reads the old value 36, adds 1, then stores 37 under the same name. The old value is no longer accessible by that name.",
      }),
      check("What does `score = 10` do?", [
        "Stores the value 10 under the name `score`",
        "Prints the number 10",
        "Creates an error because `score` is new",
      ], 0, "A single `=` stores a value; it does not compare. Comparing comes later with `==`. The name did not need to exist before the line."),
      h("Step 2 — Choose names that read well"),
      p("A name may contain letters, digits and underscores, but it cannot start with a digit. Names are case-sensitive: `Name` and `name` are two different variables. Python’s style is **snake_case**: lowercase words joined by underscores. Names should describe what the value means, not what type it is."),
      code(`user_name = "ada"
is_ready = True
print(user_name, is_ready)`, {
        title: "good_names.py",
        output: "ada True",
        caption: "`user_name` and `is_ready` tell a reader what each value holds. Compare them with `a` and `b`, which would force the reader to look at every use.",
      }),
      ul("Good names: `total_price`, `user_name`, `is_ready`.",
        "Legal but unhelpful: `a`, `x2`, `data1`.",
        "Illegal: `2fast` (starts with a digit), `total-price` (the hyphen reads as subtraction), `class` (a reserved word)."),
      check("Why does `total-price = 5` fail?", [
        "You cannot store a value after a minus sign",
        "Python reads `total-price` as a subtraction, not one name",
        "The number 5 must be in quotes",
      ], 1, "A hyphen is not allowed in a name. Python parses `total-price` as the expression `total - price`, and an expression cannot be the target of an assignment."),
      h("Step 3 — Put values into text with f-strings"),
      p("An **f-string** is a string with an `f` just before the opening quote. Anything inside curly braces is calculated and inserted into the text. It is the clearest way to join labels and values, and it keeps the spacing and punctuation inside one readable line."),
      code(`city = "Paris"
country = "France"
trip = f"{city}, {country}"
print(trip)
print(f"{len(trip)} characters")`, {
        title: "trip.py",
        output: "Paris, France\n13 characters",
        caption: "The braces in the f-string are replaced by the values of `city` and `country`. `len(trip)` counts every character, including the comma and space.",
      }),
      check("Which line prints `Ada scored 97.5` when `name = \"Ada\"` and `score = 97.5`?", [
        "`print(f\"{name} scored {score}\")`",
        "`print(f\"name scored score\")`",
        "`print(name scored score)`",
      ], 0, "Only the f-string with braces evaluates the names and inserts their values. Without the `f`, braces are literal text; without braces, the names print as words or cause an error."),
      code(`first = "Grace"
last = "Hopper"
full_name = f"{first} {last}"
print(full_name)
print(f"{full_name} has {len(full_name)} characters")`, {
        title: "Worked example: a readable full name",
        output: "Grace Hopper\nGrace Hopper has 12 characters",
        caption: "Two names are joined once into `full_name`. Every later line reuses that one clear name, so a change in one place updates both printed lines.",
      }),
      table(["Line", "What happens"], [
        ["`first = \"Grace\"`", "Stores the text `Grace` in `first`."],
        ["`last = \"Hopper\"`", "Stores the text `Hopper` in `last`."],
        ["`full_name = f\"{first} {last}\"`", "Builds one new string with a space between the two values and stores it."],
        ["`print(full_name)`", "Prints `Grace Hopper`."],
        ["`print(f\"{full_name} has {len(full_name)} characters\")`", "Calls `len` on the stored name, gets 12, and prints the full sentence."],
      ]),
      warn("Watch for three naming traps. `2fast = 3` is a `SyntaxError` because a name cannot start with a digit. `total-price` is parsed as subtraction, not a name. And `Name` and `name` are different variables, so a capital letter in the wrong place creates a `NameError` on one of them."),
      tip("Name variables after what they mean, not what they hold. `remaining_minutes` is better than `x`, even when the value is just a number. You will read code far more often than you write it."),
      h("What to remember"),
      ul("`=` stores a value under a name; reassignment calculates first, then stores.",
        "Use snake_case, start with a letter or underscore, and avoid hyphens and spaces.",
        "An f-string puts an `f` before the quote and evaluates anything inside braces.",
        "Good names describe meaning, so the code explains itself."),
    ],
    practice: {
      brief: "Create `city = \"Paris\"` and `country = \"France\"`, then print `Paris, France` using one f-string.",
      starter: `city = "Paris"
country = "France"
print(f"...")`,
      checks: [
        { name: "Both variables exist", test: "assert globals().get('city') == 'Paris' and globals().get('country') == 'France', 'city and country must hold Paris and France'" },
        { name: "Prints Paris, France", test: "assert 'Paris, France' in OUT, 'use an f-string to join city and country with a comma and space'" },
      ],
      hints: ["The template looks like f\"{city}, {country}\".", "Keep the comma and space inside the string."],
      solution: `city = "Paris"
country = "France"
print(f"{city}, {country}")`,
    },
    quiz: [{
      q: "Which name is valid Python?",
      options: ["total_score", "2total", "total-score", "total score"],
      answer: 0,
      why: "Letters, digits and underscores are allowed, but a name cannot begin with a digit and cannot contain a space or a hyphen. total_score follows snake_case too.",
    }],
    terms: [["variable", "A name that refers to a value."], ["assignment", "Storing a value under a name with =."], ["f-string", "A string prefixed with f that inserts expressions inside braces."]],
    video: { query: "python variables and f-strings beginners" },
  }),
];
