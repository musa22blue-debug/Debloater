import { lesson, p, h, ul, ol, code, tip, warn, note, terms, steps, table, check } from "../schema.js";

export const M2 = [
  lesson("L06", 2, 6, "Numbers: ints, floats and the operators that combine them", {
    blurb: "Whole numbers, decimals and the five operators you will use every day.",
    minutes: 10,
    outcome: "You can choose between int and float, use + - * / // % ** correctly, and convert between number types.",
    objectives: [
      "Tell ints from floats and predict the type of a result",
      "Use // and % to split a quantity into groups and a remainder",
      "Convert text and decimals with int(), float() and round()",
    ],
    body: [
      p("Sharing 23 sweets between 4 friends sounds simple until you write it down. How many does each friend get? How many are left? Python has one operator for each answer, plus a clear rule for whole numbers and decimals. This lesson gives you both."),
      h("Step 1 — Know your two everyday number types"),
      p("Python has two common number types. An **int** is a whole number such as `7` or `-3`, with no size limit. A **float** is a number with a decimal point such as `3.5` or `7.0`. The type matters: division with `/` always gives a float, even when the answer is whole."),
      code(`print(7 + 2)
print(7 - 2)
print(7 * 2)
print(7 / 2)
print(2 ** 3)`, {
        title: "operators.py",
        output: "9\n5\n14\n3.5\n8",
        caption: "Five operators on small numbers. `+`, `-`, `*` and `**` keep ints when both sides are ints. `/` gives 3.5 as a float.",
      }),
      p("An **operator** is a symbol that combines values. `**` raises a number to a power, so `2 ** 3` is 2 × 2 × 2. The other four are addition, subtraction, multiplication and true division."),
      check("What is the result of `6 / 2`?", [
        "The float 3.0",
        "The text \"3\"",
        "An error",
      ], 0, "True division with `/` always produces a float, even when the numbers divide evenly, so `6 / 2` is `3.0`."),
      h("Step 2 — Split a quantity with // and %"),
      p("**Floor division** `//` asks “how many full groups fit?”. **Modulo** `%` asks “what is left over?”. Together they turn one total into a quotient and a remainder. This is how tills give change, clocks convert minutes to hours, and games split items into stacks."),
      code(`candies = 23
bags = 4
full_bags = candies // bags
left_over = candies % bags
print(full_bags, left_over)`, {
        title: "sweets.py",
        output: "5 3",
        caption: "23 divided by 4 is 5 full bags with 3 left over. `//` gives 5 and `%` gives 3.",
      }),
      check("What are `19 // 4` and `19 % 4`?", [
        "4 and 3",
        "3 and 4",
        "4 and 0",
      ], 0, "4 fits into 19 four whole times (16), leaving 3. Floor division gives 4 and modulo gives 3."),
      h("Step 3 — Convert and round numbers"),
      p("`int()` turns a float or numeric text into a whole number by cutting off the decimal part. `float()` turns text or an int into a decimal number. `round(value, places)` rounds to a chosen number of decimal places. These are different jobs: `int(3.9)` is 3, while `round(3.9)` is 4."),
      code(`print(int("42") + 1)
print(float("3.5") * 2)
print(int(3.9))
print(round(3.14159, 2))`, {
        title: "convert.py",
        output: "43\n7.0\n3\n3.14",
        caption: "`int()` and `float()` read numeric text into numbers. `int()` cuts off the decimal part. `round(value, 2)` keeps two decimal places.",
      }),
      check("What does `int(3.9)` return?", [
        "3.9",
        "3",
        "An error",
      ], 1, "`int()` truncates towards zero, so 3.9 becomes 3. It does not round; use `round()` when you want the nearest whole number."),
      code(`crisps = 50
pack_size = 6
packs = crisps // pack_size
left_over = crisps % pack_size
print(f"{packs} full packs, {left_over} left over")`, {
        title: "Worked example: packing snack packs",
        output: "8 full packs, 2 left over",
        caption: "Read the lines in order: two inputs, two calculations, one printed sentence. The pair `//` and `%` answers both group questions at once.",
      }),
      table(["Line", "What happens"], [
        ["`crisps = 50`", "Stores the total number of crisps as an int."],
        ["`pack_size = 6`", "Stores how many crisps fit in one pack."],
        ["`packs = crisps // pack_size`", "Floor division: 6 fits into 50 eight whole times, so `packs` is 8."],
        ["`left_over = crisps % pack_size`", "Modulo: 8 packs use 48 crisps, leaving 2, so `left_over` is 2."],
        ["`print(f\"...\")`", "The f-string inserts 8 and 2 and prints `8 full packs, 2 left over`."],
      ]),
      warn("Three number traps to avoid. Floor division rounds down towards negative infinity, so `-7 // 2` is `-4`, not `-3`. `int(3.9)` cuts off the decimal part instead of rounding; use `round(3.9)` for 4. And `3 + \"4\"` raises `TypeError` because text is not a number; convert the text with `int()` first."),
      h("What to remember"),
      ul("`int` is for whole numbers; `float` is for decimals, and `/` always returns a float.",
        "`//` gives the number of full groups and `%` gives what is left over.",
        "`int()` cuts off decimals, `float()` makes a decimal number, and `round()` rounds.",
        "Convert text to a number before you do maths with it."),
    ],
    practice: {
      brief: "Convert `total_minutes = 137` into `hours` and `left` using `//` and `%`, then print exactly `2 h 17 m`.",
      starter: `total_minutes = 137

# TODO: use // for whole hours and % for the leftover minutes
hours = 0
left = 0

print(f"{hours} h {left} m")`,
      checks: [
        { name: "hours and left are calculated correctly", test: "assert hours == 2 and left == 17, f'hours={hours}, left={left}'" },
        { name: "Prints 2 h 17 m", test: "assert '2 h 17 m' in OUT, OUT" },
      ],
      hints: ["60 minutes make an hour.", "% gives the minutes left after whole hours are removed."],
      solution: `total_minutes = 137
hours = total_minutes // 60
left = total_minutes % 60
print(f"{hours} h {left} m")`,
    },
    quiz: [{
      q: "What is `17 // 5` and `17 % 5`?",
      options: ["3 and 2", "3.4 and 2", "2 and 3", "3 and 0"],
      answer: 0,
      why: "5 fits into 17 three whole times (15), leaving 2. So floor division gives 3 and modulo gives 2.",
    }],
    terms: [["int", "A whole number with no decimal part."], ["float", "A number with a decimal point, stored approximately."], ["operator", "A symbol such as + or * that combines values."]],
    video: { query: "python numbers int float operators floor division modulo" },
  }),

  lesson("L07", 2, 7, "Strings I: quotes, escapes and f-strings", {
    blurb: "Text is data too. Learn to build, join and format strings cleanly.",
    minutes: 10,
    outcome: "You can write strings with any quote style, include quotes and line breaks inside text, and format values with f-strings.",
    objectives: [
      "Choose single, double or triple quotes for the text you have",
      "Add line breaks and quotes inside a string with escapes or the other quote type",
      "Format values and decimals with f-strings",
    ],
    body: [
      p("A chat message, a password prompt, a receipt line: most of what a program shows is text. In Python, text is a **string**, and strings are values you can store, join and shape. The first skill is writing the exact text you mean without angering the quote marks."),
      h("Step 1 — Quote text with single or double quotes"),
      p("A string is text between quotes. Python treats single quotes and double quotes as exactly the same thing. Pick one style and stay with it; double quotes are the common default. When your text contains one kind of quote, wrap the string in the other kind and nothing needs escaping."),
      code(`print("Python")
print('Python')
print("It's easy to use double quotes")
print('She said "hello"')`, {
        title: "quotes.py",
        output: "Python\nPython\nIt's easy to use double quotes\nShe said \"hello\"",
        caption: "The outer quotes tell Python where the text starts and ends. The inner quote of the other type is just an ordinary character.",
      }),
      check("You want to print `It's ready` with one pair of quotes. Which line works unchanged?", [
        "`print(\"It's ready\")`",
        "`print(It's ready)`",
        "`print({It's ready})`",
      ], 0, "Double quotes wrap the text, so the apostrophe inside is harmless. A single-quoted version closes the string at the apostrophe and leaves Python confused."),
      h("Step 2 — Handle line breaks and escape sequences"),
      p("For text that spans several lines, use **triple quotes**: three quote marks on each side. Everything between them, including the line breaks you typed, becomes one string. For a short special character inside a normal string, use an **escape sequence**: a backslash followed by a letter. `\\n` means a new line and `\\t` means a tab."),
      code(`message = """Dear learner,
Welcome to Python."""
print(message)
print("Line 1\\nLine 2")`, {
        title: "multiline.py",
        output: "Dear learner,\nWelcome to Python.\nLine 1\nLine 2",
        caption: "The triple-quoted string keeps the line break you typed. Inside the last line, `\\n` inserts a new line without breaking the code.",
      }),
      check("What does the escape sequence `\\n` put into a string?", [
        "A new line",
        "A tab character",
        "A pair of quote marks",
      ], 0, "`\\n` is the code for a new line. Without the backslash, two ordinary characters `n` would appear instead."),
      h("Step 3 — Format values with f-strings"),
      p("An **f-string** starts with an `f` just before the opening quote. Anything inside curly braces is calculated and inserted. You can also add a format after a colon: `{price:.2f}` shows exactly two decimal places, and `{2 + 2}` calculates first. The braces vanish, and the reader sees clean text."),
      code(`name = "Ada"
price = 12.5
print(f"{name} owes {price:.2f}")
print(f"2 + 2 = {2 + 2}")`, {
        title: "formatting.py",
        output: "Ada owes 12.50\n2 + 2 = 4",
        caption: "Inside an f-string, each pair of braces is replaced by the result of the expression. The `:.2f` format keeps two digits after the decimal point.",
      }),
      check("What does `f\"{3 * 4}\"` produce?", [
        "3 * 4",
        "12",
        "An error",
      ], 1, "The `f` tells Python to calculate what is inside the braces, so 3 * 4 becomes 12. Without the `f`, the braces would stay as literal text."),
      note("Strings are **immutable**: string methods return a new string instead of changing the old one. That is why you write `name = name.upper()`. Also, `len(text)` counts every character, including spaces and punctuation."),
      code(`first = "Grace"
last = "Hopper"
full = first + " " + last
print(full)
print(f"{full} ({len(full)} characters)")`, {
        title: "Worked example: a labelled full name",
        output: "Grace Hopper\nGrace Hopper (12 characters)",
        caption: "Two strings are joined once into `full`. The f-string then inserts both the name and its character count. Read each line as a small step from raw parts to finished label.",
      }),
      table(["Line", "What happens"], [
        ["`first = \"Grace\"`", "Stores the first name as a string."],
        ["`last = \"Hopper\"`", "Stores the last name as a string."],
        ["`full = first + \" \" + last`", "Joins the two strings with a space in the middle: `Grace Hopper`."],
        ["`print(full)`", "Prints the joined name."],
        ["`print(f\"{full} ({len(full)} characters)\")`", "`len(full)` counts 12 characters, and the f-string inserts the name and the number into one sentence."],
      ]),
      warn("Forgetting the `f` is the most common f-string bug: `print(\"{name}\")` shows the braces and the word, not the value. An unclosed quote gives `SyntaxError`; count your quote marks on the line. And a backslash at the very end of a normal string escapes the closing quote, so move it inside or use a raw string when you work with Windows paths."),
      h("What to remember"),
      ul("Single and double quotes make the same string; use the other type to include a quote.",
        "Triple quotes keep line breaks; `\\n` and `\\t` insert a new line or a tab inside a normal string.",
        "An f-string evaluates braces and inserts the result, with optional formats such as `:.2f`.",
        "`len()` counts characters, and strings never change in place."),
    ],
    practice: {
      brief: "Create `first = \"Ada\"` and `last = \"Lovelace\"`. Print `Ada Lovelace (12 characters)` — compute the character count with len() inside an f-string.",
      starter: `first = "Ada"
last = "Lovelace"

# TODO: build full from first and last, then print
# "Ada Lovelace (12 characters)" using len() in an f-string.
full = ""`,
      checks: [
        { name: "full name is correct", test: "assert globals().get('full') == 'Ada Lovelace', full" },
        { name: "Output includes the computed length", test: "assert 'Ada Lovelace (12 characters)' in OUT, OUT" },
      ],
      hints: ["len(full) counts every character, including the space.", "Put len(full) inside the braces of the f-string."],
      solution: `first = "Ada"
last = "Lovelace"
full = first + " " + last
print(f"{full} ({len(full)} characters)")`,
    },
    quiz: [{
      q: "What does `f\"{2 + 3}\"` produce?",
      options: ["5", "{2 + 3}", "2 + 3", "23"],
      answer: 0,
      why: "The f prefix makes braces evaluate as expressions, so 2 + 3 becomes 5. Without the f, the braces are literal text.",
    }],
    terms: [["string", "Text stored between quotes."], ["immutable", "Cannot be changed in place; operations return a new value."], ["escape sequence", "A backslash code such as \\n that represents a special character."]],
    video: { query: "python strings f-strings formatting beginners" },
  }),

  lesson("L08", 2, 8, "Strings II: methods, indexing and slicing", {
    blurb: "Clean text, search it, split it, and pull out exactly the characters you need.",
    minutes: 12,
    outcome: "You can clean and reshape strings with common methods, index single characters, and slice substrings safely.",
    objectives: [
      "Use upper, lower, strip, replace, split and join on real text",
      "Read characters by index from 0 and from the end with -1",
      "Slice with [start:stop:step] and predict the result",
    ],
    body: [
      p("Text from a form, a file or a copy-paste is rarely tidy. It arrives with extra spaces, surprise capitals and pieces you do not need. This lesson gives you two tools for the job: **indexing and slicing** to pick characters by position, and **methods** to clean and reshape the whole string."),
      h("Step 1 — Pick characters by index and slice"),
      p("A string is a sequence of characters, and every character has a position called an **index**. Counting starts at 0. Negative indexes count from the end, so `-1` is the last character. A **slice** `[start:stop]` takes a range: start is included, stop is excluded. Add a third number to choose a step."),
      code(`word = "python"
print(word[0])
print(word[-1])
print(word[1:4])
print(word[::-1])`, {
        title: "slicing.py",
        output: "p\nn\nyth\nnohtyp",
        caption: "Index 0 is the first character and -1 is the last. `[1:4]` takes indexes 1, 2 and 3, stopping before 4. A step of -1 walks backwards.",
      }),
      check("What is `\"python\"[2:]`?", [
        "thon",
        "tho",
        "ython",
      ], 0, "Index 2 is `t`, and leaving the stop empty means “to the end”. So the slice keeps `t`, `h`, `o`, `n`: `thon`."),
      h("Step 2 — Clean and reshape text with methods"),
      p("A **method** is a function attached to a value, called with a dot. `strip()` removes spaces from both ends, `lower()` and `upper()` change case, `replace()` swaps one piece of text for another, and `split()` breaks text into a list of words. Remember: the original string stays unchanged, so store the result in a name if you want to keep it."),
      code(`raw = "  Code Companion  "
clean = raw.strip()
print(clean.lower())
print(clean.upper())
print(clean.replace("Companion", "Studio"))
print(clean.split())`, {
        title: "cleaning.py",
        output: "code companion\nCODE COMPANION\nCode Studio\n['Code', 'Companion']",
        caption: "`strip()` removes the outer spaces first. Each later method returns a new string or list, while `raw` and `clean` stay as they were.",
      }),
      check("What does `\"a,b,c\".split(\",\")` return?", [
        "A list: `['a', 'b', 'c']`",
        "An error",
        "The text `abc`",
      ], 0, "`split()` breaks the string wherever the separator appears and returns the pieces as a list. Without an argument it splits on whitespace."),
      h("Step 3 — Join and search text"),
      p("Sometimes you have the pieces and need one string again. The `+` operator joins two strings. For a list of strings, use `separator.join(list)`: the separator sits between every item. To search, Python gives you short tools: `in` checks whether a piece appears, `startswith` and `endswith` check the edges, `find` gives a position or -1, and `count` counts occurrences."),
      code(`parts = ["red", "green", "blue"]
print("-".join(parts))
print("Ada" + " " + "Lovelace")
print("python".startswith("py"))
print("banana".count("na"))`, {
        title: "join_search.py",
        output: "red-green-blue\nAda Lovelace\nTrue\n2",
        caption: "`join` puts the separator between items and not at the ends. `startswith` returns a boolean, and `count` counts non-overlapping matches.",
      }),
      ul("`\"py\" in word` checks whether a substring appears.",
        "`word.startswith(\"py\")` and `word.endswith(\"on\")` check the edges.",
        "`word.find(\"th\")` returns the index, or -1 when absent.",
        "`word.count(\"o\")` counts non-overlapping occurrences."),
      check("What does `\", \".join([\"red\", \"green\"])` produce?", [
        "red, green",
        "['red', 'green']",
        "red green",
      ], 0, "`join` places the separator string between each pair of items, giving `red, green`. It does not add brackets or remove the comma and space."),
      code(`raw = "  ada lovelace  "
clean = raw.strip().title()
parts = clean.split()
print(parts[0], parts[1], sep=" | ")
print(f"{len(clean)} characters")`, {
        title: "Worked example: clean a name badge",
        output: "Ada | Lovelace\n12 characters",
        caption: "`strip()` removes the extra spaces and `title()` capitalises each word in one chained line. Then `split()` gives the two parts, and indexing picks each one.",
      }),
      table(["Line", "What happens"], [
        ["`raw = \"  ada lovelace  \"`", "Stores the messy original text with leading and trailing spaces."],
        ["`clean = raw.strip().title()`", "`strip()` removes the outer spaces, then `title()` returns `Ada Lovelace`, stored in `clean`."],
        ["`parts = clean.split()`", "Splits on spaces and stores the list `['Ada', 'Lovelace']`."],
        ["`print(parts[0], parts[1], sep=\" | \")`", "Index 0 is `Ada` and index 1 is `Lovelace`; `sep` puts ` | ` between them."],
        ["`print(f\"{len(clean)} characters\")`", "Counts every character in `Ada Lovelace`, giving 12, and prints it."],
      ]),
      warn("`strip()` cleans only both ends, never spaces in the middle; use `split()` and `join()` or `replace()` for those. Methods do not change the original string: writing `raw.strip()` alone throws the cleaned copy away, so store it with `cleaned = raw.strip()`. A slice never includes its stop index, and reading an index past the end raises `IndexError`."),
      tip("Text from users and files is almost never clean. Strip it, normalise the case, then validate, in that order. It saves hours of strange comparisons later."),
      h("What to remember"),
      ul("Indexes start at 0, `-1` is the last character, and a slice includes the start but not the stop.",
        "`strip`, `lower`, `upper`, `replace` and `split` return new values; store them if you need them.",
        "Use `+` for two strings and `separator.join(list)` for a list.",
        "`in`, `startswith`, `endswith`, `find` and `count` answer search questions."),
    ],
    practice: {
      brief: "Clean `raw = \"  code companion  \"` into `cleaned = \"Code Companion\"` using strip() and title(), then print it.",
      starter: `raw = "  code companion  "

# TODO: strip the spaces, then capitalise each word
cleaned = raw

print(cleaned)`,
      checks: [
        { name: "cleaned is exactly 'Code Companion'", test: "assert globals().get('cleaned') == 'Code Companion', repr(globals().get('cleaned'))" },
        { name: "Prints the cleaned text", test: "assert 'Code Companion' in OUT, OUT" },
      ],
      hints: ["Methods can be chained: raw.strip().title().", "title() capitalises the first letter of each word."],
      solution: `raw = "  code companion  "
cleaned = raw.strip().title()
print(cleaned)`,
    },
    quiz: [{
      q: "What is `\"python\"[1:4]`?",
      options: ["yth", "ytho", "pyt", "tho"],
      answer: 0,
      why: "Index 1 is y, index 2 is t, index 3 is h. The stop value 4 is excluded, so the result is yth.",
    }],
    terms: [["index", "A position in a sequence, starting at 0."], ["slice", "A substring selected with start:stop:step."], ["method", "A function called on a value with a dot, such as text.upper()."], ["join", "Put two strings together with +, or use separator.join(list) for a list."]],
    video: { query: "python string methods slicing explained" },
  }),

  lesson("L09", 2, 9, "Booleans and comparisons", {
    blurb: "True and False are values. Comparisons produce them; logic combines them.",
    minutes: 9,
    outcome: "You can write comparison expressions, combine them with and, or and not, and explain which values count as true.",
    objectives: [
      "Use ==, !=, <, <=, > and >= to build true or false answers",
      "Combine conditions with and, or and not, including chained comparisons",
      "Predict which values are truthy or falsy in a condition",
    ],
    body: [
      p("Every day you ask yes-or-no questions: Is the door locked? Is the score high enough? Is the user old enough to vote? Python answers such questions with a **boolean**: one of two values, `True` or `False`. Learn to build these answers and you are ready to make programs decide things."),
      h("Step 1 — Comparisons answer true or false"),
      p("A comparison checks two values and produces a boolean. `==` asks “are these equal?”, `!=` asks “are these different?”, and `<`, `<=`, `>`, `>=` test order. The result can be printed, stored in a variable, or used later. Note the capital letters in `True` and `False`."),
      p("Keep the two equals signs apart. The single equals sign `=` assigns a value to a name. The double equals sign `==` compares two values and gives `True` or `False`. Mixing them up is the most common first bug in an `if` condition."),
      code(`age = 20
print(age >= 18)
print(age == 20)
print(age != 20)
can_vote = age >= 18
print(can_vote)`, {
        title: "comparisons.py",
        output: "True\nTrue\nFalse\nTrue",
        caption: "Each comparison evaluates to True or False. Storing the result in `can_vote` gives a clear name to a rule you can reuse.",
      }),
      check("What does `10 != 10` produce?", [
        "False",
        "0",
        "An error",
      ], 0, "`!=` asks whether the two sides are different. Since 10 and 10 are equal, the answer is False."),
      h("Step 2 — Combine conditions with and, or and not"),
      p("**Logical operators** join or flip conditions. `and` needs both sides to be true. `or` needs at least one side. `not` flips true to false and false to true. Python also allows a **chained comparison** such as `15 <= temperature <= 25`, which means both comparisons at once and reads like ordinary maths."),
      code(`temperature = 24
print(15 <= temperature <= 25)
print(temperature < 10 or temperature > 30)
print(not (temperature == 24))
print(temperature > 20 and temperature < 30)`, {
        title: "logic.py",
        output: "True\nFalse\nFalse\nTrue",
        caption: "The first line checks a range in one expression. The second is false because neither side holds. `not` flips the equality, and `and` needs both sides true.",
      }),
      check("What does `not (5 > 3)` produce?", [
        "5",
        "False",
        "An error",
      ], 1, "`5 > 3` is True, and `not` flips it to False. The expression is not a number, so it cannot produce 5."),
      h("Step 3 — Learn which values count as true"),
      p("Conditions do not only accept booleans. Every value has a **truthiness**: Python treats it as true or false in a condition. Empty and zero values are falsy: `0`, `0.0`, `\"\"`, `[]`, `{}`, `None` and `False`. Almost everything else is truthy. Watch out: the string `\"False\"` is not empty, so it counts as true."),
      code(`print(bool(0), bool(""), bool([]))
print(bool("False"), bool(-1))`, {
        title: "truthiness.py",
        output: "False False False\nTrue True",
        caption: "Zero, an empty string and an empty list are all falsy. A non-empty string is truthy even when it spells False, and -1 is a non-zero number.",
      }),
      check("Which value is truthy in a condition?", [
        "The text `\"0\"`",
        "The number `0`",
        "An empty string `\"\"`",
      ], 0, "`\"0\"` is a non-empty string, so it is truthy. The empty list, the number zero and the empty string are all falsy."),
      warn("Keep these straight. `=` assigns a value, while `==` compares two values; `if x = 3` is a `SyntaxError` in Python. Boolean values must be capitalised: `true` is an undefined name, not the boolean `True`. A non-empty string such as `\"False\"` is truthy, so convert text to a real boolean before testing it."),
      code(`score = 75
passed = score >= 50
distinction = score >= 70 and passed
can_retake = not passed
print(passed, distinction, can_retake)`, {
        title: "Worked example: one score, three answers",
        output: "True True False",
        caption: "Each line builds one true-or-false rule from the same score. `print` shows all three booleans on one line with spaces between them.",
      }),
      table(["Line", "What happens"], [
        ["`score = 75`", "Stores the number 75 in `score`."],
        ["`passed = score >= 50`", "75 is at least 50, so `passed` becomes True."],
        ["`distinction = score >= 70 and passed`", "Both sides are true, so `distinction` becomes True."],
        ["`can_retake = not passed`", "`passed` is True, so `not` flips it to False."],
        ["`print(passed, distinction, can_retake)`", "Prints the three values separated by spaces: `True True False`."],
      ]),
      tip("Avoid comparing a boolean to True explicitly. Write `if is_ready:` instead of `if is_ready == True:`. It reads better, works with any truthy value, and is harder to get wrong."),
      h("What to remember"),
      ul("Comparisons produce `True` or `False`, which you can print or store.",
        "`and` needs both sides true, `or` needs one side, and `not` flips the value.",
        "Chained comparisons such as `13 <= age <= 19` check a range in one readable line.",
        "Empty and zero values are falsy; non-empty strings such as `\"False\"` are truthy."),
    ],
    practice: {
      brief: "Set `age = 20`, then create `can_vote` (age at least 18) and `is_teen` (13 to 19 inclusive). Print both.",
      starter: `age = 20

# TODO: can_vote is True when age is 18 or more
# TODO: is_teen is True from 13 to 19 inclusive
can_vote = False
is_teen = False

print(can_vote, is_teen)`,
      checks: [
        { name: "can_vote is correct", test: "assert globals().get('can_vote') is True, can_vote" },
        { name: "is_teen is correct", test: "assert globals().get('is_teen') is False, is_teen" },
      ],
      hints: ["Chained comparisons read naturally: 13 <= age <= 19.", "A 20-year-old is not a teenager."],
      solution: `age = 20
can_vote = age >= 18
is_teen = 13 <= age <= 19
print(can_vote, is_teen)`,
    },
    quiz: [{
      q: "Which value is falsy?",
      options: ["\"\" (empty string)", "\"0\" (the text zero)", "-1", "[0]"],
      answer: 0,
      why: "An empty string is falsy. The string \"0\" contains a character, so it is truthy. -1 is non-zero and [0] is a non-empty list.",
    }],
    terms: [["boolean", "A value that is either True or False."], ["truthiness", "How a non-boolean value behaves in a condition; empty and zero values are falsy."], ["chained comparison", "A comparison such as 0 < x < 10 that combines two checks."]],
    video: { query: "python booleans comparison operators truthiness" },
  }),

  lesson("L10", 2, 10, "Precedence, rounding and float surprises", {
    blurb: "Why 0.1 + 0.2 is not 0.3, and how to calculate money without losing pennies.",
    minutes: 10,
    outcome: "You can predict evaluation order, round results for display, and avoid the classic floating-point equality bug.",
    objectives: [
      "Apply the arithmetic precedence rules and use parentheses for clarity",
      "Explain why comparing floats with == is unreliable and how to compare safely",
      "Round for display and keep money exact with whole pence or cents",
    ],
    body: [
      p("A till does not round three times and hope. It works in whole pennies and only formats pounds at the end. Python needs the same care, because decimals such as 0.1 cannot be stored exactly in binary. This lesson shows you how expressions are evaluated, why floats surprise people, and how to handle money cleanly."),
      h("Step 1 — Follow the precedence rules"),
      p("**Precedence** is the order in which operators are evaluated. Python applies `**` first, then unary minus, then `* / // %`, then `+ -`. When two operators have the same precedence, Python works left to right, except `**` which groups from the right. Parentheses override every rule, so use them whenever a reader might pause."),
      code(`print(2 + 3 * 4)
print((2 + 3) * 4)
print(2 ** 3 ** 2)
print(-2 ** 2)`, {
        title: "precedence.py",
        output: "14\n20\n512\n-4",
        caption: "Multiplication runs before addition. `**` groups from the right, so 3 ** 2 runs first. Unary minus comes after `**`, so -2 ** 2 is -(2 ** 2).",
      }),
      check("What does `10 - 2 * 3` evaluate to?", [
        "4",
        "16",
        "8",
      ], 0, "Multiplication runs before subtraction, so 2 * 3 is 6 and 10 - 6 is 4. Use `(10 - 2) * 3` if you want 24."),
      h("Step 2 — Expect tiny float errors"),
      p("**Floating point** stores decimals in binary. Most decimal fractions, including 0.1, 0.2 and 0.3, have no exact binary form, so Python keeps the nearest value it can. The small error is invisible in most measurements, but it breaks an exact `==` check. Compare rounded values, or check that the difference is smaller than a tiny **tolerance**."),
      code(`print(0.1 + 0.2)
print(0.1 + 0.2 == 0.3)
print(round(0.1 + 0.2, 2) == 0.3)
print(abs((0.1 + 0.2) - 0.3) < 1e-9)`, {
        title: "float_error.py",
        output: "0.30000000000000004\nFalse\nTrue\nTrue",
        caption: "The sum is a hair above 0.3, so exact equality fails. Rounding both sides, or testing a tiny tolerance, gives the answer you meant.",
      }),
      check("Why is `0.1 + 0.2 == 0.3` false?", [
        "Floats store decimals approximately",
        "The == operator does not work on numbers",
        "Python rounds every sum to two places",
      ], 0, "Binary floating point cannot store 0.1, 0.2 or 0.3 exactly. Their sum is 0.30000000000000004, so an exact comparison fails."),
      h("Step 3 — Round for display and keep money exact"),
      p("Use `round(value, places)` when you need a rounded number, and f-string formats such as `{value:.2f}` when you only need to show two decimals. For money, store whole pence or cents as an int, calculate with whole numbers, and divide by 100 only at the moment you print. Python uses **banker’s rounding** for exact halves: `round(2.5)` is 2 and `round(3.5)` is 4, because it rounds to the nearest even number."),
      code(`price_pence = 1299
quantity = 3
total_pence = price_pence * quantity
print(f"Total: £{total_pence / 100:.2f}")
print(round(2.5), round(3.5), round(3.14159, 2))`, {
        title: "money.py",
        output: "Total: £38.97\n2 4 3.14",
        caption: "The multiplication is exact because both values are ints. Division by 100 happens only for display. The second line shows banker’s rounding on halves.",
      }),
      check("What does `round(2.5)` return?", [
        "An error",
        "3",
        "2",
      ], 2, "For an exact half, Python rounds to the nearest even number. 2 is even, so `round(2.5)` is 2, while `round(3.5)` is 4."),
      code(`meal_pence = 5000
tip_pence = round(meal_pence * 15 / 100)
total_pence = meal_pence + tip_pence
print(f"Tip: £{tip_pence / 100:.2f}, total: £{total_pence / 100:.2f}")`, {
        title: "Worked example: a meal with a 15% tip",
        output: "Tip: £7.50, total: £57.50",
        caption: "Everything is calculated in whole pence. The tip is rounded once to the nearest penny, and the printing line divides by 100 with two decimal places.",
      }),
      table(["Line", "What happens"], [
        ["`meal_pence = 5000`", "Stores the meal price as 5000 pence, an int."],
        ["`tip_pence = round(meal_pence * 15 / 100)`", "Calculates 15% of 5000, which is 750.0, then rounds it to the int 750."],
        ["`total_pence = meal_pence + tip_pence`", "Adds whole pence: 5000 + 750 gives 5750."],
        ["`print(f\"Tip: £... total: £...\")`", "Divides each amount by 100 only for display and formats two decimals: `Tip: £7.50, total: £57.50`."],
      ]),
      warn("Do not compare two floats with `==`; round them or use a tolerance such as `abs(a - b) < 1e-9`. Remember that `-2 ** 2` is `-4` because `**` runs before unary minus; write `(-2) ** 2` for 4. `int()` cuts off decimals instead of rounding, and `round()` on exact halves goes to the even neighbour, so do not rely on 2.5 becoming 3."),
      h("What to remember"),
      ul("`**` runs first, then unary minus, then `* / // %`, then `+ -`; parentheses make order clear.",
        "Floats store decimals approximately, so compare with rounding or a tolerance, not with `==`.",
        "Round numbers with `round(value, places)` and format output with `:.2f`.",
        "Keep money in whole pence or cents and divide by 100 only when displaying."),
    ],
    practice: {
      brief: "A meal costs `84.50` and the tip is `15%`. Compute `total`, rounded to two decimals, and print `Total: 97.18`.",
      starter: `meal = 84.50

# TODO: work in pence for exact rounding.
# 84.50 is 8450 pence; add 15% and round the tip to the nearest penny.
total = 0

print(f"Total: {total:.2f}")`,
      checks: [
        { name: "total is 97.18", test: "assert round(globals().get('total', 0), 2) == 97.18, total" },
        { name: "Prints the formatted total", test: "assert 'Total: 97.18' in OUT, OUT" },
      ],
      hints: ["Work in pence: 84.50 is 8450. Add 15% of 8450 and round the tip to the nearest penny.", "97.18 is 9718 pence; divide by 100 only when printing."],
      solution: `meal = 84.50
meal_pence = round(meal * 100)
tip_pence = round(meal_pence * 15 / 100)
total_pence = meal_pence + tip_pence
total = total_pence / 100
print(f"Total: {total:.2f}")`,
    },
    quiz: [{
      q: "Why is `0.1 + 0.2 == 0.3` False?",
      options: ["Floats store decimals approximately, leaving a tiny error", "Python adds left to right only", "0.3 is not a valid float", "The == operator does not work on floats"],
      answer: 0,
      why: "Binary floating point cannot represent 0.1, 0.2 or 0.3 exactly. The sum is 0.30000000000000004, so an exact comparison fails.",
    }],
    terms: [["precedence", "The order in which operators are evaluated."], ["floating point", "A binary representation of decimals that can introduce tiny rounding errors."], ["tolerance", "A small allowed difference used when comparing floats."]],
    video: { query: "python float precision rounding money beginners" },
  }),

  lesson("L11", 2, 11, "input() and type conversion", {
    blurb: "Ask the user for a value, then turn that text into the number you actually need.",
    minutes: 10,
    outcome: "You can read a line with input(), convert text with int() or float(), and catch the ValueError that follows bad input.",
    objectives: [
      "Read a line of text from the user with input()",
      "Explain why input() always returns a string and convert it safely",
      "Recognise ValueError and catch it with a simple try and except",
    ],
    body: [
      p("A calculator that only works with numbers is not much use if the person at the keyboard types words. Programs that ask questions must turn typed text into the right type. `input()` is how Python asks, and conversion is how you make the answer useful. One rule sits at the centre: `input()` always gives you a string."),
      h("Step 1 — input() gives you text"),
      p("`input()` shows a prompt, waits for the user to type a line, and returns what they typed as a **string**. Even when the user types digits, the result is text. Text plus text joins end to end, so `\"25\" + \"5\"` is `\"255\"`, not `30`. You must convert the text before arithmetic."),
      code(`typed = "25"
print(type(typed))
print(typed + "5")
print(int(typed) + 5)`, {
        title: "text_not_number.py",
        output: "<class 'str'>\n255\n30",
        caption: "Text that looks like a number is still a string. `+` joins strings, while `int(typed)` turns the text into a real number so addition works.",
      }),
      p("Here is `input()` in action. The program shows the prompt, pauses until the user presses Enter, and stores the typed text in `name`. Comment out the `int()` step for a moment and imagine the user typed 25: `input()` would hand you the text `\"25\"`."),
      code(`name = input("Your name: ")
print(f"Hello, {name}!")`, {
        title: "greet.py",
        run: false,
        caption: "This program needs a live user, so it is read-only here. The prompt is shown, the program waits, and the typed text is stored in `name`.",
      }),
      check("The user types 7 at an `input()` prompt. What does `input()` return?", [
        "The string \"7\"",
        "The float 7.0",
        "None",
      ], 0, "`input()` always returns text, so the value is the string `\"7\"`. Use `int()` if you need the number 7."),
      h("Step 2 — Convert text to numbers"),
      p("`int()` parses whole-number text such as `\"42\"` or `\"-7\"`. `float()` parses decimal text such as `\"3.5\"` or `\"42\"`. Both strip surrounding spaces first, so `int(\" 12 \")` works. Once a value is a number, adding an int and a float gives a float, which is why `42 + 3.5` is `45.5`."),
      code(`age_text = "14"
age = int(age_text)
print(age + 1)
price = float("2.50")
print(price * 3)
print(int("42") + float("3.5"))`, {
        title: "convert_text.py",
        output: "15\n7.5\n45.5",
        caption: "`int()` turns whole-number text into an int, and `float()` turns decimal text into a float. Mixing an int and a float in one sum gives a float.",
      }),
      check("What happens when you run `int(\"12.5\")`?", [
        "It returns 13",
        "It raises ValueError",
        "It returns 12.5",
      ], 1, "`int()` accepts whole-number text only. The decimal point makes `\"12.5\"` unreadable for it, so Python raises `ValueError`; use `float(\"12.5\")` first if you need a decimal."),
      h("Step 3 — Catch bad input with try and except"),
      p("If the text is not a valid number, `int()` raises a **ValueError** and stops the program. A **try/except** block lets you attempt the risky line and handle the failure with a friendly message. You will study exceptions properly in Module 6; for now, learn the shape: put the risky line under `try:`, and put the recovery under `except ValueError:`."),
      code(`raw = "abc"
try:
    count = int(raw)
    print("You chose", count)
except ValueError:
    print("Please enter a whole number.")`, {
        title: "safe_number.py",
        output: "Please enter a whole number.",
        caption: "`int(\"abc\")` fails, so Python jumps to the `except` line and skips the next line. If `raw` were `\"12\"`, only the `try` lines would run and it would print `You chose 12`.",
      }),
      p("The indented lines under `try:` belong to the attempt. The indented lines under `except ValueError:` belong to the recovery. Only one of the two paths runs: success goes through `try`, and a `ValueError` jumps to `except`."),
      check("Which error does `int(\"abc\")` raise?", [
        "NameError",
        "SyntaxError",
        "ValueError",
      ], 2, "The value is a string, which is a valid type for `int()`, but its content cannot be read as a number. Python calls that a `ValueError`."),
      code(`raw_count = "3"
raw_price = "4.50"
count = int(raw_count)
price = float(raw_price)
total = count * price
print(f"{count} items cost £{total:.2f}")`, {
        title: "Worked example: reading two values from text",
        output: "3 items cost £13.50",
        caption: "Both inputs arrive as text. Each is converted to the right number type first, then multiplied, then formatted with two decimals.",
      }),
      table(["Line", "What happens"], [
        ["`raw_count = \"3\"`", "Stores the count as text, just as `input()` would return it."],
        ["`raw_price = \"4.50\"`", "Stores the price with a decimal point as text."],
        ["`count = int(raw_count)`", "Converts the text `3` into the int 3."],
        ["`price = float(raw_price)`", "Converts the text `4.50` into the float 4.5."],
        ["`total = count * price`", "Multiplies 3 by 4.5 and stores 13.5."],
        ["`print(f\"...\")`", "Inserts the count and the total formatted to two decimals: `3 items cost £13.50`."],
      ]),
      warn("Three mistakes to avoid. Remember that `input()` returns text: `\"2\" + \"3\"` gives `\"23\"`, so convert first. `int(\"12.5\")` raises `ValueError`; use `float()` for decimals. And an unguarded `int()` on user text crashes the whole program when someone types a word, so wrap conversions in `try/except ValueError` and print a clear message."),
      tip("Validate as early as possible. Convert text to the right type at the edge of your program, then work with clean numbers everywhere inside. It keeps the rest of the code simple."),
      h("What to remember"),
      ul("`input()` shows a prompt and always returns the typed text as a string.",
        "`int()` parses whole-number text and `float()` parses decimal text.",
        "`int(\"12.5\")` and `int(\"abc\")` raise `ValueError`.",
        "Use `try` and `except ValueError` to turn bad input into a friendly message."),
    ],
    practice: {
      brief: "Two strings, `\"42\"` and `\"3.5\"`, are given. Convert them to numbers, add them, and print `45.5`.",
      starter: `a = "42"
b = "3.5"

# TODO: convert a with int() and b with float(), then add them
total = 0

print(total)`,
      checks: [
        { name: "total is 45.5", test: "assert globals().get('total') == 45.5, total" },
        { name: "Prints 45.5", test: "assert '45.5' in OUT, OUT" },
      ],
      hints: ["int(\"42\") is 42; float(\"3.5\") is 3.5.", "Adding an int and a float gives a float."],
      solution: `a = "42"
b = "3.5"
total = int(a) + float(b)
print(total)`,
    },
    quiz: [{
      q: "What type does `input()` return?",
      options: ["str, always", "int if the user types digits", "The type the user typed", "float if there is a decimal point"],
      answer: 0,
      why: "input() always returns a string. Python has no idea what the text means until you convert it with int(), float() or another parser.",
    }],
    terms: [["input", "A built-in function that reads a line of text from the user."], ["casting", "Converting a value from one type to another."], ["convert", "Turn text or another value into a number with int() or float()."], ["ValueError", "An error raised when a value has the right type but an unusable content, such as int(\"abc\")."]],
    video: { query: "python input function type conversion beginners" },
  }),
];
