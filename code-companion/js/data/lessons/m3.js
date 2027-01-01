import { lesson, p, h, ul, code, tip, warn, note, table, check } from "../schema.js";

export const M3 = [
  lesson("L12", 3, 12, "if, elif, else: teaching Python to decide", {
    blurb: "One condition, one branch. Build decision trees that are easy to read and easy to change.",
    minutes: 11,
    outcome: "You can write if/elif/else chains that pick exactly one branch, order conditions so no branch is hidden, and keep every block correctly indented.",
    objectives: [
      "Write an if line with a condition, a colon and an indented block",
      "Chain alternatives with elif and add a fallback with else",
      "Order conditions from most specific to least specific",
    ],
    body: [
      p("A traffic light shows exactly one colour at a time: red, amber or green. Decision code works the same way. You write several possible paths, and Python follows exactly one of them. This lesson shows you how to build those paths so the right one always wins."),

      h("Step 1 — Ask one yes/no question"),
      p("An `if` statement tests a **condition**. If the condition is true, the indented block under it runs. If it is false, Python skips the whole block. The colon `:` opens the block, and four spaces of indentation show which lines belong to it. Lines without indentation always run."),
      code(`temperature = 31
if temperature > 30:
    print("Open a window")
print("Done")`, {
        title: "One decision",
        caption: "The indented print belongs to the if. The last print has no indent, so Python runs it either way.",
        output: "Open a window\nDone",
      }),
      check("When does the indented block under `if temperature > 30:` run?", [
        "Only when temperature is greater than 30",
        "Every time, before the condition is checked",
        "Only when temperature is 30 or less",
      ], 0, "Python tests the condition first. The block runs when the test gives True and is skipped when it gives False. Nothing runs before the condition."),

      h("Step 2 — Offer alternatives in order"),
      p("Real decisions usually have more than two outcomes. `elif` is short for “else if”. Python checks an if/elif/else chain from top to bottom and stops at the first true condition. That means **at most one branch** runs. The `else` branch is the fallback: it runs only when every earlier test was false."),
      code(`age = 15
if age < 5:
    price = 0
elif age < 18:
    price = 6
else:
    price = 12
print(price)`, {
        title: "Ticket price by age",
        caption: "15 fails the first test, passes the second, and the chain stops. The else branch never gets a turn.",
        output: "6",
      }),
      check("What is `price` when `age = 18` in the code above?", [
        "6",
        "0",
        "12",
      ], 2, "18 is not less than 5, and it is not less than 18 either. Both early tests fail, so the else branch runs and price becomes 12."),

      h("Step 3 — Put the strictest test first"),
      p("Order changes the result. If a broad test comes first, it can swallow values that later branches were meant to catch. Always write the narrowest or highest threshold first, then relax it step by step."),
      code(`score = 95
if score >= 70:
    band = "C"
elif score >= 90:
    band = "A"
print(band)`, {
        title: "Order changes the answer",
        caption: "95 passes the first, broad test, so the chain stops at C. The A branch can never run. Swap the two conditions to fix it.",
        output: "C",
      }),
      p("A condition does not need to compare with `True`. Any value can be tested for truthiness: `if is_ready:` runs when `is_ready` is true, and `if not is_ready:` runs when it is false. Several lines can live in one branch as long as they share the same indentation."),
      code(`is_ready = True
if is_ready:
    print("Starting")
if not is_ready:
    print("Waiting")`, {
        title: "Truthy checks",
        caption: "The second condition is the opposite of the first, so only one of the two lines can run.",
        output: "Starting",
      }),

      h("Step 4 — Work through a worked example"),
      p("Read the code below from top to bottom. At each branch, ask one question: is this test true? The first true test is the only branch that runs."),
      code(`weight = 3
express = False

if weight <= 1:
    cost = 4
elif weight <= 5 and express:
    cost = 9
elif weight <= 5:
    cost = 6
else:
    cost = 10

print(cost)`, {
        title: "Worked example: shipping cost",
        caption: "Three conditions and a fallback. Only the first true condition runs.",
        output: "6",
      }),
      table(["Line", "What happens"], [
        ["`weight = 3`, `express = False`", "Two names are created before any decision is made."],
        ["`if weight <= 1:`", "`3 <= 1` is False, so the first block is skipped."],
        ["`elif weight <= 5 and express:`", "`3 <= 5` is True, but `express` is False, so the whole `and` is False."],
        ["`elif weight <= 5:`", "True. `cost` becomes 6 and the rest of the chain is skipped."],
        ["`else:`", "Never reached, because an earlier branch already ran."],
        ["`print(cost)`", "Shows `6`, the standard price for a parcel up to 5 kg."],
      ]),

      warn("Three mistakes to avoid. A missing colon after the condition is a `SyntaxError`. A body line with wrong or mixed indentation is an `IndentationError` or `TabError`. And a single `=` inside a condition is assignment, not comparison: use `==` for equality, or you will get a `SyntaxError`."),
      note("Every `if` chain has exactly one outcome, even when there is no `else`. If no test matches and there is no fallback, Python simply moves on and the variable you meant to set may stay undefined."),

      h("What to remember"),
      ul(
        "`if` runs a block only when its condition is true; the colon and indentation define the block.",
        "`elif` adds another test and `else` is the fallback; Python stops at the first true test, so only one branch runs.",
        "Put the strictest or most specific condition first so later branches are not unreachable.",
        "Use `==` for comparison and `:` after every condition."
      ),
    ],
    practice: {
      brief: "Turn `score = 87` into a grade: 90+ is A, 80+ is B, 70+ is C, anything else is F. Print the grade.",
      starter: `score = 87

if score >= 90:
    grade = "A"
# continue the chain`,
      checks: [
        { name: "grade is B for 87", test: "assert globals().get('grade') == 'B', grade" },
        { name: "Prints the grade", test: "assert 'B' in OUT.strip().splitlines()[-1], OUT" },
      ],
      hints: ["Add elif score >= 80: grade = \"B\".", "Finish with else: grade = \"F\" so every score is covered."],
      solution: `score = 87

if score >= 90:
    grade = "A"
elif score >= 80:
    grade = "B"
elif score >= 70:
    grade = "C"
else:
    grade = "F"

print(grade)`,
    },
    quiz: [{
      q: "How many branches of an if/elif/else chain can run?",
      options: ["Exactly one", "All that are true", "At least two", "None, unless there is an else"],
      answer: 0,
      why: "Python stops at the first true condition, so exactly one branch runs — or the else branch when none match.",
    }],
    terms: [["condition", "An expression whose truthiness decides whether a block runs."], ["branch", "One block inside an if/elif/else statement."], ["elif", "The Python keyword for an additional alternative condition."]],
    video: { query: "python if elif else explained beginners" },
  }),

  lesson("L13", 3, 13, "Combining conditions without a headache", {
    blurb: "and, or, not, membership tests and the guard-clause habit that keeps decision code flat.",
    minutes: 10,
    outcome: "You can combine tests with and, or and not, use membership checks and `is None`, and flatten nested decisions into guard clauses.",
    objectives: [
      "Combine conditions with and, or and not, and predict the result",
      "Use in, not in and is None correctly",
      "Flatten nested decisions with guard clauses that rule out bad cases first",
    ],
    body: [
      p("A good bouncer checks several rules at the door: are you old enough, do you have a ticket, are you on the guest list? Each rule is a small condition, and the final answer depends on how those conditions combine. Python gives you three joining words — `and`, `or`, `not` — plus membership tests that read almost like English."),

      h("Step 1 — Join tests with and, or and not"),
      p("`and` is true only when both sides are true. `or` is true when at least one side is true. `not` flips a true value to false and a false value to true. The order of priority is `not`, then `and`, then `or`. When a reader would have to think about that order, add parentheses so the grouping is obvious."),
      code(`age = 24
has_ticket = True
print(age >= 18 and has_ticket)
print(age < 18 or has_ticket)
print(not has_ticket)`, {
        title: "Three ways to combine tests",
        caption: "and needs both sides; or needs one side; not flips one value.",
        output: "True\nTrue\nFalse",
      }),
      check("What does `not (x > 0 and y > 0)` mean?", [
        "x is not positive, or y is not positive (or both)",
        "x is not positive, and y is not positive",
        "Both x and y are positive",
      ], 0, "The `not` applies to the whole bracketed test. Flipping “both are positive” gives “at least one is not positive”, which is an or statement. Option B would be written `not x > 0 and not y > 0`."),

      h("Step 2 — Trust short-circuit evaluation"),
      p("Python is lazy in a helpful way. With `and`, if the left side is false, the whole answer must be false, so Python never evaluates the right side. With `or`, a true left side is enough. This is called **short-circuit** evaluation. You can use it to protect a risky check: put a cheap safety test on the left and the risky expression on the right."),
      code(`for name in ["", "Ada"]:
    starts_upper = len(name) > 0 and name[0].isupper()
    print(repr(name), starts_upper)`, {
        title: "Safe check with short-circuit",
        caption: "For the empty name, the left test is False, so name[0] is never read and no IndexError happens.",
        output: "'' False\n'Ada' True",
      }),
      check("Why does `len(name) > 0 and name[0].isupper()` not crash when `name` is an empty string?", [
        "Python catches the IndexError and returns False",
        "The left side is False, so Python skips the right side",
        "`name[0]` returns an empty string for empty names",
      ], 1, "`and` checks the left side first. When it is False, the result is already known, so the right side is never evaluated. Reverse the two sides and the empty string raises IndexError."),

      h("Step 3 — Use membership tests and is None"),
      p("Membership tests read like English: `value in collection` and `value not in collection`. On a string, `in` checks for a substring. On a set, list or dictionary, it checks whether the value is an item or a key. For a missing value, Python uses the special object `None`. Test it with `is None`, not `== None`: `is` asks whether two names point at the exact same object, which is the right question for `None`."),
      code(`role = "editor"
print(role in {"admin", "editor"})
print("admin" in role)
print(role not in {"guest"})
value = None
print(value is None)`, {
        title: "Membership and None",
        caption: "`in` checks a set or a substring; `is None` checks for a missing value.",
        output: "True\nFalse\nTrue\nTrue",
      }),
      check("A user's middle name may be missing and is stored as `None`. Which test is the clearest way to check that it is missing?", [
        "`middle is None`",
        "`middle == None`",
        "`middle is \"None\"`",
      ], 0, "`is None` asks the exact identity question that None is designed for. `== None` often works but is not the recommended style, and `\"None\"` is a piece of text, not a missing value."),

      h("Step 4 — Flatten decisions with guard clauses"),
      p("When lots of rules must pass, new programmers nest `if` inside `if`, and the code drifts off the right side of the screen. A **guard clause** checks one failure reason at a time and marks the input as invalid right away. Each guard stays flat, and the final branch only has to describe the success case."),
      code(`username = "ada lovelace"
valid = True

if not username:
    valid = False
elif " " in username:
    valid = False
elif len(username) < 3:
    valid = False

if valid:
    print("valid")
else:
    print("invalid")`, {
        title: "Three guards, one decision",
        caption: "Each guard rules out one bad case. The final message only describes the happy path.",
        output: "invalid",
      }),

      h("Step 5 — Work through a worked example"),
      code(`basket = 42
member = True

free = (basket >= 40 and member) or basket >= 60
if not free:
    print("Delivery costs 4")
else:
    print("Free delivery")`, {
        title: "Worked example: free delivery",
        caption: "Two routes to free delivery, joined with or and grouped with brackets.",
        output: "Free delivery",
      }),
      table(["Line", "What happens"], [
        ["`basket = 42`, `member = True`", "Two names hold the inputs."],
        ["`basket >= 40 and member`", "42 is at least 40 (True) and the customer is a member (True), so this part is True."],
        ["`or basket >= 60`", "The left side of `or` is already True, so Python short-circuits and never evaluates the right side."],
        ["`free = ...`", "The result True is stored in `free`."],
        ["`if not free:`", "`not True` is False, so the paid-delivery line is skipped."],
        ["`else: print(...)`", "Shows `Free delivery`."],
      ]),

      warn("Watch these traps. Without brackets, `a or b and c` means `a or (b and c)` because `and` binds tighter — add brackets when you mean something else. Remember that `in` on a string looks for substrings: `\"cat\" in \"catch\"` is True. And test missing values with `is None`, not with `== None`."),

      h("What to remember"),
      ul(
        "`and` needs both sides true, `or` needs one, and `not` flips a value; priority is `not`, `and`, `or`, so use brackets freely.",
        "`and` and `or` short-circuit: a false left side of `and` skips the right side, which protects risky expressions.",
        "Use `in` and `not in` for membership tests, and `is None` for missing values.",
        "Rule out bad cases first with flat guard clauses instead of deeply nested ifs."
      ),
    ],
    practice: {
      brief: "A username is valid when it is not empty, has no spaces, and is at least 3 characters. Test `\"ada lovelace\"` and print `valid` or `invalid`.",
      starter: `username = "ada lovelace"
valid = True

if not username:
    valid = False
# TODO: also fail when username contains a space or is shorter than 3 characters

if valid:
    print("valid")
else:
    print("invalid")`,
      checks: [
        { name: "valid is False", test: "assert globals().get('valid') is False, valid" },
        { name: "Prints invalid", test: "assert 'invalid' in OUT.lower(), OUT" },
      ],
      hints: ["A space makes it invalid even though it is long enough.", "Use elif \" \" in username: valid = False."],
      solution: `username = "ada lovelace"
valid = True

if not username:
    valid = False
elif " " in username:
    valid = False
elif len(username) < 3:
    valid = False

if valid:
    print("valid")
else:
    print("invalid")`,
    },
    quiz: [{
      q: "What does short-circuit evaluation mean for `a and b`?",
      options: ["If a is false, b is not evaluated", "Both sides are always evaluated", "b is evaluated first", "The result is always a boolean"],
      answer: 0,
      why: "For and, a false left side makes the whole expression false, so Python skips the right side. This is why a guard on the left can protect a risky expression on the right.",
    }],
    terms: [["short-circuit", "Stopping evaluation as soon as the result is known."], ["membership test", "Using in or not in to check whether a value is inside a collection."], ["guard clause", "An early check that rules out a bad case and keeps the main path flat."]],
    video: { query: "python logical operators and or not guard clauses" },
  }),

  lesson("L14", 3, 14, "while loops: repeat until something changes", {
    blurb: "The loop that keeps going while a condition holds — and how to make sure it stops.",
    minutes: 11,
    outcome: "You can write a while loop whose condition becomes false, update the loop state inside the body, and fix loops that never stop.",
    objectives: [
      "Write a while loop with a stopping condition that ends on its own",
      "Change the loop state inside the body so the condition moves toward false",
      "Trace a loop's values and recognise an infinite loop",
    ],
    body: [
      p("Think about stirring a sauce: “keep stirring while the sauce is lumpy”. You do not know in advance how many stirs it takes. You check the condition before every stir, and you stop when the sauce is smooth. A `while` loop lets a program work the same way."),

      h("Step 1 — Repeat while a condition is true"),
      p("Python checks the condition before every pass through the body. If the test is true, the body runs and Python checks again. The moment the test is false, the loop ends and the program continues on the next line below the loop."),
      code(`count = 3
while count > 0:
    print(count)
    count = count - 1
print("Liftoff!")`, {
        title: "Countdown",
        caption: "count is checked first, printed, then reduced by one. When it reaches 0 the loop ends.",
        output: "3\n2\n1\nLiftoff!",
      }),
      check("How many times does the body run when `count = 3` in the countdown loop?", [
        "2",
        "3",
        "4",
      ], 1, "The body runs for count = 3, then 2, then 1. After the third pass count is 0, the test `0 > 0` is false, and the loop ends."),

      h("Step 2 — Move the condition toward false"),
      p("For the loop to stop, something inside the body must change the value used in the condition. If nothing changes, the condition stays true forever. That is an **infinite loop**. The value does not have to land exactly on the boundary — it only has to cross it."),
      code(`fuel = 10
burn = 0
while fuel > 0:
    fuel = fuel - 3
    burn = burn + 1
print(burn, fuel)`, {
        title: "A loop that crosses its limit",
        caption: "fuel skips past 0 and lands on -2. The test checks `fuel > 0`, so the loop still stops after four passes.",
        output: "4 -2",
      }),
      check("Which change would turn `n = 1; while n < 10: n = n + 2` into an infinite loop?", [
        "Remove the line `n = n + 2` from the body",
        "Start with `n = 0` instead of `n = 1`",
        "Change `<` to `<=`",
      ], 0, "Without the update, n stays at its starting value. The test `n < 10` is true every time, so the loop never ends. Changing the start or the comparison only changes how many passes happen."),

      h("Step 3 — Use while when you do not know the count"),
      p("A `while` loop shines when the number of repetitions is unknown in advance: halving a number until it is small, doubling until you pass a limit, or waiting until a balance is paid off. You describe when to stop, and the loop discovers how many passes it needs."),
      code(`n = 1
doublings = 0
while n <= 100:
    n = n * 2
    doublings = doublings + 1
print(doublings, n)`, {
        title: "Doubling until past 100",
        caption: "The loop counts its own passes. After seven doublings n is 128, which is greater than 100.",
        output: "7 128",
      }),

      h("Step 4 — Work through a worked example"),
      p("Trace the loop pass by pass. Write down the values after every iteration if it helps; professionals do this on paper."),
      code(`savings = 20
weeks = 0
goal = 100
while savings < goal:
    savings = savings + 15
    weeks = weeks + 1
print(weeks, savings)`, {
        title: "Worked example: saving up",
        caption: "Each pass adds 15 to the savings and one to the week count.",
        output: "6 110",
      }),
      table(["Line", "What happens"], [
        ["`savings = 20`, `weeks = 0`, `goal = 100`", "Starting values: 20 saved, no weeks counted yet."],
        ["`while savings < goal:`", "`20 < 100` is True, so the body runs."],
        ["`savings = savings + 15`", "Savings grows: 35, then 50, 65, 80, 95."],
        ["`weeks = weeks + 1`", "Weeks grows by one on every pass."],
        ["Next check after five passes", "`95 < 100` is still True, so a sixth pass runs: savings 110, weeks 6."],
        ["`print(weeks, savings)`", "`110 < 100` is False and the loop ends. Output: `6 110`."],
      ]),

      warn("The classic mistake is a loop with no update to the value in the condition — for example, printing `count` without writing `count = count - 1`. The program hangs. In this app the Python engine times out after a few seconds; in a terminal press Ctrl+C. Also check the direction: if the condition is `n > 0`, subtracting moves toward the end, but adding never will."),
      note("A condition can be any expression that gives True or False, including `while True:` with a `break` inside. If you use that pattern, make sure every path through the body eventually breaks. You will meet break in two lessons."),
      tip("Before you type the loop, finish this sentence: “The loop stops when ___.” If you cannot fill the blank, you are not ready to write the loop yet."),

      h("What to remember"),
      ul(
        "A `while` loop checks its condition before every pass and stops when the condition is false.",
        "Something inside the body must update the value in the condition; otherwise the loop is infinite.",
        "Values may cross the limit rather than land on it, so `while fuel > 0` still stops when fuel becomes negative.",
        "Use `while` when you do not know the number of repetitions in advance."
      ),
    ],
    practice: {
      brief: "Start at `n = 1` and double it until it is greater than 100. Count the doublings and print both values: `7 128`.",
      starter: `n = 1
steps = 0

# TODO: write a while loop that doubles n until it is greater than 100.
# Count each doubling in steps.

print(steps, n)`,
      checks: [
        { name: "steps is 7", test: "assert globals().get('steps') == 7, steps" },
        { name: "n ends at 128", test: "assert globals().get('n') == 128, n" },
        { name: "Prints both values", test: "assert '7 128' in OUT, OUT" },
      ],
      hints: ["1, 2, 4, 8, 16, 32, 64, 128 — count the multiplications.", "The loop stops when n is no longer <= 100."],
      solution: `n = 1
steps = 0

while n <= 100:
    n = n * 2
    steps = steps + 1

print(steps, n)`,
    },
    quiz: [{
      q: "What must a while loop contain to avoid running forever?",
      options: ["Something that eventually makes the condition false", "A print statement", "At least two variables", "A break statement on the first line"],
      answer: 0,
      why: "The condition is re-checked each pass. If nothing in the body moves it towards false, the loop never ends.",
    }],
    terms: [["while loop", "A loop that repeats while its condition remains true."], ["infinite loop", "A loop whose condition never becomes false."], ["iteration", "One pass through a loop body."]],
    video: { query: "python while loops explained beginner" },
  }),

  lesson("L15", 3, 15, "for loops and range(): repeat with a plan", {
    blurb: "When you know what to walk through, a for loop says it in one line.",
    minutes: 11,
    outcome: "You can walk strings and lists with a for loop, choose the right range() arguments, and build totals with an accumulator.",
    objectives: [
      "Loop over every item in a string or a list",
      "Use range(stop), range(start, stop) and range(start, stop, step) correctly",
      "Accumulate a total inside a loop and report it afterwards",
    ],
    body: [
      p("Some jobs repeat once for every item: check every email in an inbox, hand out a card to each guest, stamp every page of a form. You do not need to know the count when you can describe the items. A `for` loop visits each one in turn and stops by itself at the end."),

      h("Step 1 — Visit each item once"),
      p("A `for` loop names one item, then names the collection to walk through. On every pass the loop variable takes the next value. Use a singular name for the loop variable and a plural name for the collection, so the body reads like a sentence: `for name in names:`."),
      code(`for letter in "abc":
    print(letter)
for name in ["Ada", "Grace", "Alan"]:
    print(f"Hello, {name}")`, {
        title: "Walking a string and a list",
        caption: "The first loop visits three characters; the second visits three names. No counter is needed.",
        output: "a\nb\nc\nHello, Ada\nHello, Grace\nHello, Alan",
      }),
      check("What does `for ch in \"hi\": print(ch)` print?", [
        "h then i, each on its own line",
        "hi on one line",
        "h i on one line with a space",
      ], 0, "A string is a sequence of characters, so the loop visits 'h' then 'i'. Each print starts a new line."),

      h("Step 2 — Use range() for numbers"),
      p("`range()` produces a sequence of whole numbers without building a full list in memory. With one argument it starts at 0 and stops before that number. With two arguments it starts at the first and stops before the second. A third argument is the step, which can be negative to count down."),
      code(`print(list(range(5)))
print(list(range(2, 6)))
print(list(range(0, 11, 2)))
print(list(range(5, 0, -1)))`, {
        title: "Four kinds of range",
        caption: "The stop value is never included. The step decides how much each value jumps.",
        output: "[0, 1, 2, 3, 4]\n[2, 3, 4, 5]\n[0, 2, 4, 6, 8, 10]\n[5, 4, 3, 2, 1]",
      }),
      check("How many numbers does `range(2, 10, 2)` produce?", [
        "5",
        "4",
        "3",
      ], 1, "The values are 2, 4, 6 and 8. The stop value 10 is excluded, so there are four numbers."),

      h("Step 3 — Accumulate a result"),
      p("Many loops build up an answer. Start an **accumulator** with a neutral value — 0 for a sum, an empty string for text, an empty list for items. Update it inside the loop, then use it after the loop ends. Never print the accumulator inside the loop unless you want every intermediate value."),
      code(`total = 0
count = 0
for n in range(1, 6):
    total = total + n
    count = count + 1
print(total, count, total / count)`, {
        title: "Sum and count",
        caption: "total and count both start at 0 and grow on every pass. The average is calculated once, after the loop.",
        output: "15 5 3.0",
      }),
      check("Which built-in gives the largest number in `values` without writing a loop?", [
        "`len(values)`",
        "`max(values)`",
        "`sum(values)`",
      ], 1, "`max` returns the largest item. `len` gives the number of items and `sum` adds them all. `min`, `sum` and `len` are other useful built-ins."),

      h("Step 4 — Work through a worked example"),
      code(`words = ["loop", "range", "plan"]
letters = 0
for word in words:
    letters = letters + len(word)
print(letters)`, {
        title: "Worked example: count the letters",
        caption: "The accumulator starts at 0 and gains the length of each word in turn.",
        output: "13",
      }),
      table(["Line", "What happens"], [
        ["`words = [\"loop\", \"range\", \"plan\"]`", "A list of three words is created."],
        ["`letters = 0`", "The accumulator starts at the neutral value for a sum."],
        ["`for word in words:`", "First pass: `word` is `\"loop\"`."],
        ["`letters = letters + len(word)`", "`0 + 4 = 4`, then `4 + 5 = 9`, then `9 + 4 = 13`."],
        ["Loop ends", "After the last word there are no items left, so Python leaves the loop."],
        ["`print(letters)`", "Shows `13`, the total number of letters in all three words."],
      ]),

      warn("`range(1, 5)` gives 1, 2, 3, 4 — never 5. The stop value is always excluded, so to include 20 you write `range(2, 21, 2)`. Another common slip is creating the accumulator inside the loop, which resets it on every pass. And do not print the total inside the loop if you only want the final answer."),
      note("If you only need a total, a count, a largest value or a smallest value, try the built-ins `sum()`, `len()`, `max()` and `min()` first. They are faster to read and less likely to hide a bug."),
      tip("Ask two questions before choosing your loop: do I know where it ends (use range or a list), and do I need to build an answer (use an accumulator)?"),

      h("What to remember"),
      ul(
        "A `for` loop visits each item of a string, list or range once and stops automatically at the end.",
        "`range(start, stop, step)` stops before `stop`; the step can be negative to count down.",
        "Start an accumulator at a neutral value, update it inside the loop, and use it after the loop.",
        "Use `sum`, `len`, `max` and `min` when they express the job directly."
      ),
    ],
    practice: {
      brief: "Sum the even numbers from 2 to 20 inclusive and count them. Print `110 10`.",
      starter: `total = 0
count = 0

# TODO: loop over range(2, 21, 2), add each number to total, and count it

print(total, count)`,
      checks: [
        { name: "total is 110", test: "assert globals().get('total') == 110, total" },
        { name: "count is 10", test: "assert globals().get('count') == 10, count" },
      ],
      hints: ["The evens are 2, 4, 6 … 20.", "range(2, 21, 2) includes 20 because the stop is 21."],
      solution: `total = 0
count = 0

for n in range(2, 21, 2):
    total = total + n
    count = count + 1

print(total, count)`,
    },
    quiz: [{
      q: "Which numbers does `range(3)` produce?",
      options: ["0, 1, 2", "1, 2, 3", "0, 1, 2, 3", "3"],
      answer: 0,
      why: "One argument is the stop value, and the start defaults to 0. The stop is exclusive, so you get 0, 1, 2.",
    }],
    terms: [["for loop", "A loop that visits each item of a sequence."], ["range", "A built-in that produces a sequence of numbers."], ["accumulator", "A variable that collects a result across iterations."]],
    video: { query: "python for loops range explained beginners" },
  }),

  lesson("L16", 3, 16, "break, continue and the loop else", {
    blurb: "Exit early, skip an item, and use Python's unusual loop-else to detect “nothing found”.",
    minutes: 9,
    outcome: "You can stop a loop early with break, skip an item with continue, and use the loop else block to handle the not-found case.",
    objectives: [
      "Stop a loop immediately with break",
      "Skip the rest of one iteration with continue",
      "Use the loop else block to detect that nothing matched",
    ],
    body: [
      p("Imagine searching a shelf of books for a specific title. You do not keep checking every book after you find it — you stop. And if you reach the end without finding it, you want to say so. Python gives loops three tools for exactly these moments: `break`, `continue` and the loop `else`."),

      h("Step 1 — Stop as soon as you find it"),
      p("`break` leaves the loop immediately. No remaining items are visited, and execution continues on the first line below the loop. Use it when you are searching: once the answer is found, extra passes only waste time."),
      code(`for n in range(50, 100):
    if n % 7 == 0:
        print("First match:", n)
        break
print("Search finished")`, {
        title: "First multiple of 7",
        caption: "The loop stops at 56. The line after the loop still runs, so the program prints two lines.",
        output: "First match: 56\nSearch finished",
      }),
      check("In the code above, which values does the loop actually test before it stops?", [
        "50 through 56",
        "Every number from 50 to 99",
        "Only 56",
      ], 0, "The loop tests 50, 51, 52, 53, 54, 55 and 56. At 56 the condition is true, the print and break run, and the loop ends immediately."),

      h("Step 2 — Skip one item and keep going"),
      p("`continue` does not leave the loop. It skips the rest of the current pass and jumps straight to the next item. This is useful for filtering out items you do not care about, so the important work stays unindented below the filter."),
      code(`for word in ["python", "", "code", "  "]:
    if not word.strip():
        continue
    print(word)`, {
        title: "Skip blank lines",
        caption: "The empty string and the spaces-only string are skipped. The print line handles only real words.",
        output: "python\ncode",
      }),
      check("What is the difference between `break` and `continue`?", [
        "`break` skips one item; `continue` leaves the loop",
        "`break` leaves the loop; `continue` skips to the next item",
        "They do the same thing",
      ], 1, "`break` ends the loop completely. `continue` only ends the current pass, then the loop moves on to the next item."),

      h("Step 3 — Say so when nothing was found"),
      p("A loop can carry an `else` block. It looks like the else of an if, but it belongs to the loop. It runs only when the loop finishes all its passes without hitting a `break`. If a break happens, the else block is skipped. That makes it a neat “search failed” branch."),
      code(`numbers = [4, 8, 15, 16]
target = 23
for n in numbers:
    if n == target:
        print("Found", n)
        break
else:
    print(target, "not found")`, {
        title: "Search with loop else",
        caption: "No number equals 23, so no break happens. The loop runs out of items and the else block reports the miss.",
        output: "23 not found",
      }),
      check("When does the `else` block of a `for` loop run?", [
        "Only when the loop body never runs",
        "When the loop finishes without hitting `break`",
        "Always, right after the loop ends",
      ], 1, "The loop else is tied to the absence of a break. A loop that finishes normally — even after zero passes — runs the else. A loop cut short by break skips it."),

      h("Step 4 — Work through a worked example"),
      code(`scores = [55, 84, 91, 88]
first = None
for score in scores:
    if score <= 80:
        continue
    first = score
    break
print(first)`, {
        title: "Worked example: first score above 80",
        caption: "continue rejects low scores; break stops at the first score that qualifies.",
        output: "84",
      }),
      table(["Line", "What happens"], [
        ["`scores = [55, 84, 91, 88]`", "Four scores in the order they were recorded."],
        ["`first = None`", "A placeholder that means “nothing chosen yet”."],
        ["Pass 1, `score = 55`", "`55 <= 80` is True, so `continue` jumps straight to the next score."],
        ["Pass 2, `score = 84`", "`84 <= 80` is False, so `first = 84` runs."],
        ["`break`", "Leaves the loop before 91 and 88 are examined."],
        ["`print(first)`", "Shows `84`, the first score above 80."],
      ]),

      warn("`continue` inside a `while` loop can cause an infinite loop if it skips the line that updates the condition. Put the update before any `continue`, or use a `for` loop. Remember too that `break` leaves only the innermost loop, and that the `else` must line up with the `for` or `while`, not with an `if` inside the loop."),
      tip("Do not use `break` and `continue` as decoration. If a loop needs three breaks and two continues, a helper function with early returns is usually clearer."),

      h("What to remember"),
      ul(
        "`break` exits the nearest loop immediately and execution continues after the loop.",
        "`continue` skips the rest of this pass and moves to the next item.",
        "A loop's `else` runs only when the loop finishes without a `break`; use it for the not-found case.",
        "In a `while` loop, never let `continue` jump over the update that moves the condition."
      ),
    ],
    practice: {
      brief: "Find the first number above 50 that is divisible by 7. Store it in `found` and print it. The answer is 56.",
      starter: `found = None

# TODO: scan from 51 upwards and stop at the first number divisible by 7.
for n in range(51, 100):
    ...

print(found)`,
      checks: [
        { name: "found is 56", test: "assert globals().get('found') == 56, found" },
        { name: "Prints 56", test: "assert '56' in OUT, OUT" },
      ],
      hints: ["Start the range at 51 so 49 is excluded.", "Break as soon as you find the first match."],
      solution: `found = None

for n in range(51, 100):
    if n % 7 == 0:
        found = n
        break

print(found)`,
    },
    quiz: [{
      q: "When does a loop's else block run?",
      options: ["When the loop finishes without a break", "Always, after the loop", "Only if the loop body never ran", "When the loop hits a break"],
      answer: 0,
      why: "The else is tied to the absence of a break. If the loop is cut short by break, else is skipped.",
    }],
    terms: [["break", "Immediately exit the nearest loop."], ["continue", "Skip the rest of this iteration and go to the next."], ["loop else", "A block that runs only when the loop completes without break."]],
    video: { query: "python break continue loop else explained" },
  }),

  lesson("L17", 3, 17, "Nested loops and the patterns they draw", {
    blurb: "A loop inside a loop: rows and columns, tables, triangles, and how to keep it readable.",
    minutes: 11,
    outcome: "You can nest one loop inside another, predict the number of inner passes, and print tables and simple patterns row by row.",
    objectives: [
      "Write a loop inside another loop",
      "Predict how many times the inner body runs by multiplying",
      "Print rows with string repetition and control line endings",
    ],
    body: [
      p("Look at a wall calendar: a grid of weeks and days. To visit every square you work through the weeks one at a time, and for each week you walk across its seven days. That is a loop inside a loop — a **nested loop** — and it is how programs handle tables, grids and patterns."),

      h("Step 1 — Put one loop inside another"),
      p("The outer loop controls rows. The inner loop controls what happens in each row. For every single pass of the outer loop, the inner loop runs from its first item to its last item. When the inner loop finishes, the outer loop advances to its next value and the inner loop starts again from the beginning."),
      code(`for row in range(1, 4):
    for col in range(1, 4):
        print(f"({row},{col})", end=" ")
    print()`, {
        title: "Grid of pairs",
        caption: "Inner values 1 to 3 print on one line, then a bare print() starts a new row. The outer loop repeats this three times.",
        output: "(1,1) (1,2) (1,3) \n(2,1) (2,2) (2,3) \n(3,1) (3,2) (3,3) ",
      }),
      check("How many times does the inner body run in `for i in range(2): for j in range(4): ...`?", [
        "8",
        "6",
        "4",
      ], 0, "The inner loop runs 4 times for each of the 2 outer passes: 2 × 4 = 8. The counts multiply."),

      h("Step 2 — Count passes by multiplying"),
      p("The total number of inner passes is the outer count times the inner count. If the grid has 4 rows and 6 columns, the inner body runs 24 times. Keep that multiplication in mind as data grows: 1,000 rows by 1,000 columns is one million passes, which can make a slow program feel frozen."),
      code(`pairs = 0
for row in range(3):
    for col in range(5):
        pairs = pairs + 1
print(pairs)`, {
        title: "Counting the cells",
        caption: "Three rows, five columns: the counter adds one for every cell and finishes at 15.",
        output: "15",
      }),
      check("A grid has 4 rows and 6 columns. How many cells does the inner loop visit in total?", [
        "10",
        "24",
        "6",
      ], 1, "Each of the 4 rows runs the inner loop 6 times: 4 × 6 = 24 cells. Adding the two numbers (10) would be wrong."),

      h("Step 3 — Repeat a string instead of writing an inner loop"),
      p("Not every row pattern needs two loops. When a row is just the same character repeated, string repetition does the job: `\"*\" * 3` gives `***`. Use the outer loop for the rows and let Python repeat the text for each row."),
      code(`for row in range(1, 6):
    print("*" * row)`, {
        title: "Triangle with string repetition",
        caption: "row takes the values 1 to 5, so each line has one more star than the line above.",
        output: "*\n**\n***\n****\n*****",
      }),

      h("Step 4 — Work through a worked example"),
      p("This example prints a small times table. Read it slowly: one outer pass builds and prints one complete row."),
      code(`for a in range(1, 4):
    line = ""
    for b in range(1, 4):
        line = line + f"{a * b} "
    print(line.strip())`, {
        title: "Worked example: times table",
        caption: "The inner loop builds a row as text; the outer loop prints one row per value of a.",
        output: "1 2 3\n2 4 6\n3 6 9",
      }),
      table(["Line", "What happens"], [
        ["`for a in range(1, 4):`", "The outer loop starts with `a = 1`."],
        ["`line = \"\"`", "Each outer pass starts a fresh, empty row."],
        ["`for b in range(1, 4):`", "The inner loop runs with `b = 1`, then 2, then 3."],
        ["`line = line + f\"{a * b} \"`", "With `a = 1` the row becomes `\"1 2 3 \"`. With `a = 2` it becomes `\"2 4 6 \"`."],
        ["`print(line.strip())`", "Prints the finished row without a trailing space."],
        ["After three outer passes", "The table has three rows and nine products in total."],
      ]),

      warn("Forgetting `end=\" \"` prints every value on its own line instead of across a row. Forgetting the bare `print()` after the inner loop leaves every row on one long line. Mixing up the row and column variables gives a table that looks right but is sideways. And remember that nested loops multiply: check the sizes before you nest."),
      tip("If a nested loop gets confusing, print the loop variables at the top of the inner body. Watching row and column change makes the pattern obvious within seconds."),

      h("What to remember"),
      ul(
        "The outer loop controls rows; the inner loop runs completely for every outer pass.",
        "The number of inner passes is outer count × inner count.",
        "Use `end=\" \"` to keep values on one row and a bare `print()` to end the row.",
        "String repetition such as `\"*\" * row` builds regular rows without an inner loop."
      ),
    ],
    practice: {
      brief: "Print a left-aligned triangle of stars: five rows, with 1 star on the first row and 5 on the last.",
      starter: `rows = 5

for row in range(1, rows + 1):
    # TODO: print row stars
    print()`,
      checks: [
        { name: "Five rows are printed", test: "lines = [l for l in OUT.splitlines() if l.strip()]\nassert len(lines) == 5, lines" },
        { name: "The rows grow by one star", test: "lines = [l.strip() for l in OUT.splitlines() if l.strip()]\nassert [len(l) for l in lines] == [1, 2, 3, 4, 5], [len(l) for l in lines]" },
      ],
      hints: ["row takes the values 1 to 5.", "\"*\" * row repeats the star row times."],
      solution: `rows = 5

for row in range(1, rows + 1):
    print("*" * row)`,
    },
    quiz: [{
      q: "How many times does the inner body run in `for i in range(4): for j in range(3): ...`?",
      options: ["12", "7", "4", "3"],
      answer: 0,
      why: "The inner loop runs 3 times for each of the 4 outer iterations: 4 × 3 = 12.",
    }],
    terms: [["nested loop", "A loop placed inside another loop."], ["row / column", "The outer and inner dimensions of a grid walked by nested loops."], ["string repetition", "Using * to repeat a string, as in \"*\" * 3."]],
    video: { query: "python nested loops patterns explained" },
  }),
];
