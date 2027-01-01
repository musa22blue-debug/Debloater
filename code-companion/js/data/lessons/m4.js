import { lesson, p, h, ul, code, tip, warn, note, table, check } from "../schema.js";

export const M4 = [
  lesson("L18", 4, 18, "Lists: one name, many values", {
    blurb: "Ordered, changeable collections. Index them, slice them, and loop over them.",
    minutes: 11,
    outcome: "You can create lists, read items by index from either end, take slices, and loop over a list to compute a result.",
    objectives: [
      "Create a list and read its length",
      "Read items by positive and negative index",
      "Slice a sublist and walk the whole list with a for loop",
    ],
    body: [
      p("A shopping list is one piece of paper that holds many items in the order you wrote them. A **list** in Python works the same way: one name, many values, in a fixed order. You can read any item, take a section of items, and visit them all with a loop."),

      h("Step 1 — Create a list and count its items"),
      p("Put the items inside square brackets, separated by commas. Lists can hold text, numbers or a mix, including other lists. `len()` tells you how many items are inside, and `in` checks whether a value is present."),
      code(`colors = ["red", "green", "blue", "amber"]
print(colors)
print(len(colors))
print("green" in colors)`, {
        title: "Your first list",
        caption: "print shows the whole list with its brackets. len counts the items and in answers True or False.",
        output: "['red', 'green', 'blue', 'amber']\n4\nTrue",
      }),
      check("What does `len([\"a\", \"b\", \"c\"])` return?", [
        "2",
        "3",
        "4",
      ], 1, "There are three items, so len returns 3. Counting starts at 1 for length even though indexing starts at 0."),

      h("Step 2 — Index from the start and the end"),
      p("Every item has a position called an **index**. The first item is at index 0, the second at 1, and so on. Negative indexes count backward from the end: -1 is the last item and -2 is the second last. Asking for an index that does not exist raises `IndexError`."),
      code(`colors = ["red", "green", "blue", "amber"]
print(colors[0])
print(colors[2])
print(colors[-1])`, {
        title: "Read by index",
        caption: "Index 0 is the first colour, index 2 is the third, and -1 is the last.",
        output: "red\nblue\namber",
      }),
      check("What is `[\"a\", \"b\", \"c\"][-2]`?", [
        "b",
        "c",
        "a",
      ], 0, "Negative indexes count from the end: -1 is c, so -2 is the item before it, which is b."),

      h("Step 3 — Take a slice and nest lists"),
      p("A **slice** copies a range of items into a new list. Write `start:stop`, where start is included and stop is excluded — the same rule as strings. Leave out start to begin at the first item, or leave out stop to run to the end. A list can also hold other lists; two indexes reach a value inside the inner list."),
      code(`colors = ["red", "green", "blue", "amber"]
print(colors[1:3])
print(colors[:2])
print(colors[-2:])
matrix = [[1, 2], [3, 4]]
print(matrix[1][0])`, {
        title: "Slicing and a small grid",
        caption: "`colors[1:3]` starts at index 1 and stops before index 3. `matrix[1][0]` reads row 1, column 0.",
        output: "['green', 'blue']\n['red', 'green']\n['blue', 'amber']\n3",
      }),
      check("What does `numbers[1:3]` return when `numbers = [10, 20, 30, 40]`?", [
        "[20, 30]",
        "[20, 30, 40]",
        "[10, 20]",
      ], 0, "The slice starts at index 1 (20) and stops before index 3, so 30 is included and 40 is not. The result is a new list [20, 30]."),

      h("Step 4 — Loop over every item"),
      p("The most common list job is visiting every item in order. A `for` loop gives you each value without managing an index. Start an accumulator, update it inside the loop, and report the result once after the loop ends."),
      code(`scores = [97, 88, 91]
total = 0
for score in scores:
    total = total + score
print(total, total / len(scores))`, {
        title: "Average score",
        caption: "The loop adds each score to total. After the loop, total divided by the number of scores gives the average.",
        output: "276 92.0",
      }),

      h("Step 5 — Work through a worked example"),
      code(`queue = ["Ada", "Grace", "Alan", "Edsger"]
print(queue[0], "is first")
print(queue[-1], "is last")
middle = queue[1:3]
print(middle)
for name in middle:
    print("Next:", name)`, {
        title: "Worked example: picking from a queue",
        caption: "Indexing reads single items, slicing makes a smaller list, and a loop visits that smaller list.",
        output: "Ada is first\nEdsger is last\n['Grace', 'Alan']\nNext: Grace\nNext: Alan",
      }),
      table(["Line", "What happens"], [
        ["`queue = [\"Ada\", \"Grace\", \"Alan\", \"Edsger\"]`", "Creates a list of four names in a fixed order."],
        ["`queue[0]`, `queue[-1]`", "Index 0 reads the first name; -1 reads the last. Both are printed."],
        ["`middle = queue[1:3]`", "Takes index 1 up to, but not including, 3. The new list holds Grace and Alan."],
        ["`print(middle)`", "Shows `['Grace', 'Alan']`."],
        ["`for name in middle:`", "Visits the two names in order and prints `Next: Grace` then `Next: Alan`."],
      ]),

      warn("Three common mistakes. Asking for `colors[4]` on a four-item list raises `IndexError` because the last valid index is 3. Forgetting that a slice excludes its stop value gives you one item fewer than you expected. And `matrix[1, 0]` is not how you index a nested list — use two separate brackets, `matrix[1][0]`."),

      h("What to remember"),
      ul(
        "A list is an ordered collection written with square brackets, and `len()` gives the number of items.",
        "Indexing starts at 0 and supports negative positions from the end (-1 is last).",
        "Slices use `start:stop`, include start, exclude stop, and return a new list.",
        "A `for` loop visits each item in order, so accumulate inside the loop and report after it."
      ),
    ],
    practice: {
      brief: "From `colors = [\"red\", \"green\", \"blue\", \"amber\"]`, store the first colour, the last colour, and the middle two in `first`, `last` and `middle`, then print them.",
      starter: `colors = ["red", "green", "blue", "amber"]
first = colors[0]
last = colors[-1]

# TODO: slice the two middle colours into middle
middle = []

print(first, last, middle)`,
      checks: [
        { name: "first and last are correct", test: "assert first == 'red' and last == 'amber', (first, last)" },
        { name: "middle is a two-item list", test: "assert middle == ['green', 'blue'], middle" },
      ],
      hints: ["The last item is index -1.", "A slice 1:3 includes indexes 1 and 2."],
      solution: `colors = ["red", "green", "blue", "amber"]
first = colors[0]
last = colors[-1]
middle = colors[1:3]

print(first, last, middle)`,
    },
    quiz: [{
      q: "What is `[\"a\", \"b\", \"c\"][-1]`?",
      options: ["c", "a", "b", "An IndexError"],
      answer: 0,
      why: "Negative indexes count from the end: -1 is the last item, -2 the second last, and so on.",
    }],
    terms: [["list", "An ordered, mutable collection written with square brackets."], ["element", "One item inside a collection."], ["nested list", "A list that contains other lists."], ["len", "Returns the number of items in a collection."]],
    video: { query: "python lists indexing slicing beginners" },
  }),

  lesson("L19", 4, 19, "List methods and the mutation trap", {
    blurb: "Append, insert, remove, sort — and why two names can point at the same list.",
    minutes: 12,
    outcome: "You can add and remove list items with methods, choose between sort() and sorted(), and copy a list so two names never share one object.",
    objectives: [
      "Add and remove items with append, insert, remove and pop",
      "Sort in place with sort() and make a new sorted list with sorted()",
      "Copy a list so two names do not share one object",
    ],
    body: [
      p("A to-do list on paper is not finished when you write it. You cross things out, add new tasks at the end, and move urgent ones to the top. Python lists are **mutable**, which means you can change them after they are created. The trap is that some changes happen in place while others return a new list — and mixing them up creates bugs."),

      h("Step 1 — Add and remove items in place"),
      p("List methods are actions attached to a list with a dot. `append` adds one item at the end, `insert` puts an item at a chosen index, `remove` deletes the first item with a given value, and `pop` removes and returns the last item. Methods that change the list return `None`, so never write `tasks = tasks.append(\"test\")` — that would set `tasks` to None."),
      code(`tasks = ["read", "code"]
tasks.append("test")
tasks.insert(0, "warm up")
tasks.remove("read")
last = tasks.pop()
print(tasks)
print("removed:", last)`, {
        title: "Edit a task list",
        caption: "append puts test at the end, insert puts warm up at the front, remove deletes read, and pop returns test.",
        output: "['warm up', 'code']\nremoved: test",
      }),
      check("What does `tasks.append(\"test\")` return?", [
        "A new list with test added",
        "None",
        "The number of items now in the list",
      ], 1, "append changes the list in place and returns None. That is why `tasks = tasks.append(...)` is a common bug: it throws the list away and stores None instead."),

      h("Step 2 — Sort in place or make a sorted copy"),
      p("`sort()` rearranges the original list and returns `None`. `sorted()` leaves the original list untouched and returns a new sorted list. Use `sorted()` when you still need the original order, and `sort()` when the new order is all you need. Both accept `reverse=True` for descending order."),
      code(`scores = [88, 97, 91]
ordered = sorted(scores)
print(ordered)
print(scores)
scores.sort()
print(scores)

items = ["milk", "bread", "eggs"]
items.reverse()
print(items)`, {
        title: "Sort and reverse a list",
        caption: "sorted() returns a copy, so scores keeps its original order until sort() changes it in place. items.reverse() flips a list in place.",
        output: "[88, 91, 97]\n[88, 97, 91]\n[88, 91, 97]\n['eggs', 'bread', 'milk']",
      }),
      check("You still need the original order after sorting. Which call should you use?", [
        "`scores.sort()`",
        "`sorted(scores)`",
        "`scores.reverse()`",
      ], 1, "sorted() builds and returns a new sorted list while leaving scores unchanged. sort() and reverse() both modify the original list."),

      h("Step 3 — Avoid the shared-list trap"),
      p("Assignment does not copy a list. `b = a` gives the same list a second name, called **aliasing**. Changing the list through `b` also shows up through `a`, because there is only one list. To get an independent copy, use `a.copy()`, `list(a)` or the slice `a[:]`."),
      code(`a = [1, 2, 3]
b = a
c = a.copy()
b.append(4)
c.append(99)
print(a)
print(c)`, {
        title: "Two names, one list",
        caption: "a and b point at the same list, so the 4 appears in a. c is a separate copy, so 99 stays out of a.",
        output: "[1, 2, 3, 4]\n[1, 2, 3, 99]",
      }),
      check("After `x = [1, 2]; y = x; y.append(3)`, what is `x`?", [
        "[1, 2]",
        "[1, 2, 3]",
        "[3]",
      ], 1, "y = x does not copy the list; both names refer to the same object. Appending through y changes that one list, so x shows [1, 2, 3] too."),

      h("Step 4 — Work through a worked example"),
      code(`items = ["milk", "bread", "milk", "eggs"]
items.remove("milk")
items.insert(1, "tea")
items.sort()
print(items)
print(len(items))`, {
        title: "Worked example: cleaning a shopping list",
        caption: "Note how remove deletes only the first matching value, and sort rearranges the items in place.",
        output: "['bread', 'eggs', 'milk', 'tea']\n4",
      }),
      table(["Line", "What happens"], [
        ["`items = [\"milk\", \"bread\", \"milk\", \"eggs\"]`", "Four items are stored; milk appears twice."],
        ["`items.remove(\"milk\")`", "Deletes only the first milk, leaving `['bread', 'milk', 'eggs']`. The second milk stays."],
        ["`items.insert(1, \"tea\")`", "Puts tea at index 1: `['bread', 'tea', 'milk', 'eggs']`."],
        ["`items.sort()`", "Sorts in place in alphabetical order. The call returns None, so never assign its result."],
        ["`print(items)`", "Shows `['bread', 'eggs', 'milk', 'tea']`."],
        ["`print(len(items))`", "The list still has four items, so this prints 4."],
      ]),

      warn("Four traps to remember. Writing `items = items.append(x)` stores None and loses the list. `remove(x)` raises `ValueError` when x is absent, so check `x in items` first if the value may be missing. `b = a` makes an alias, not a copy. And `sort()` fails with `TypeError` if the list mixes types that cannot be compared, such as numbers and text."),
      note("Other useful methods: `count(x)` tells how many times x appears, `index(x)` finds its first position, `extend(other)` adds every item from another list, `reverse()` flips the order in place, and `clear()` empties the list."),

      h("What to remember"),
      ul(
        "`append`, `insert`, `remove`, `pop`, `sort` and `reverse` change the list in place; most of them return None.",
        "`sorted()` returns a new sorted list and leaves the original alone; `sort()` sorts the original.",
        "`remove(x)` deletes only the first matching value; `pop()` removes and returns an item.",
        "`b = a` shares one list; use `a.copy()`, `list(a)` or `a[:]` for an independent copy."
      ),
    ],
    practice: {
      brief: "Start with `[\"read\", \"code\"]`. Add `\"test\"` at the end, insert `\"warm up\"` at the front, remove `\"read\"`, and print the final list.",
      starter: `queue = ["read", "code"]

# TODO: append "test", insert "warm up" at the front, and remove "read"

print(queue)`,
      checks: [
        { name: "The list is exactly right", test: "assert queue == ['warm up', 'code', 'test'], queue" },
        { name: "It prints the list", test: "assert 'warm up' in OUT and 'test' in OUT, OUT" },
      ],
      hints: ["insert takes an index and a value.", "remove deletes by value, not by position."],
      solution: `queue = ["read", "code"]
queue.append("test")
queue.insert(0, "warm up")
queue.remove("read")

print(queue)`,
    },
    quiz: [{
      q: "What does `sort()` return?",
      options: ["None — it sorts the list in place", "A new sorted list", "The number of items sorted", "True"],
      answer: 0,
      why: "sort() mutates the list and returns None. Use sorted(list) when you want a new list and the original unchanged.",
    }],
    terms: [["append", "Adds one item to the end of a list."], ["extend", "Adds every item from another iterable to the end of a list."], ["sorted", "Returns a new sorted list; the original stays the same."], ["reverse", "Reverses a list in place."], ["mutable", "Can be changed in place after creation."], ["in place", "Modifying the original object rather than returning a new one."], ["aliasing", "Two names referring to the same object."]],
    video: { query: "python list methods sort vs sorted mutation" },
  }),

  lesson("L20", 4, 20, "Enumerate, zip and the loops you actually need", {
    blurb: "Get positions and values together, walk two lists at once, and summarise a collection.",
    minutes: 10,
    outcome: "You can use enumerate() for positions, zip() to pair lists, and built-ins such as sum, min, max and sorted to summarise data.",
    objectives: [
      "Loop with both index and value using enumerate",
      "Pair two lists with zip",
      "Summarise a collection with sum, min, max and sorted",
    ],
    body: [
      p("A class register lists names in one column and scores in another. You often need both at once: the position and the value, or the name and its score. Python has two built-in helpers for exactly this — `enumerate()` and `zip()` — plus a set of built-ins that answer common questions about a collection in one line."),

      h("Step 1 — Get the position and the value together"),
      p("`enumerate()` wraps a sequence and produces a pair on every pass: first the index, then the item. You unpack the pair into two loop variables. By default counting starts at 0, and `start=1` makes the numbering human-friendly."),
      code(`steps = ["mix", "bake", "cool"]
for index, step in enumerate(steps, start=1):
    print(f"{index}. {step}")`, {
        title: "Numbered steps",
        caption: "enumerate() supplies the count. start=1 makes the first item number 1 instead of 0.",
        output: "1. mix\n2. bake\n3. cool",
      }),
      check("What does `list(enumerate([\"a\", \"b\"]))` return?", [
        "[(0, 'a'), (1, 'b')]",
        "[(1, 'a'), (2, 'b')]",
        "['a', 'b']",
      ], 0, "enumerate() yields (index, value) pairs starting from index 0 unless you pass start=. So the result is [(0, 'a'), (1, 'b')]."),

      h("Step 2 — Walk two lists side by side"),
      p("`zip()` pairs up items from two or more sequences by position. On each pass you unpack one item from each list. It stops when the shortest sequence runs out, which is handy when lists match, but can silently hide extra data when they do not."),
      code(`names = ["Ada", "Grace", "Alan"]
scores = [97, 88, 91]
for name, score in zip(names, scores):
    print(f"{name}: {score}")`, {
        title: "Pair names with scores",
        caption: "Each pass unpacks one name and the score at the same position.",
        output: "Ada: 97\nGrace: 88\nAlan: 91",
      }),
      check("What does `list(zip([1, 2, 3], [\"a\", \"b\"]))` produce?", [
        "[(1, 'a'), (2, 'b'), (3, None)]",
        "[(1, 'a'), (2, 'b')]",
        "[(1, 2, 3), ('a', 'b')]",
      ], 1, "zip() stops at the shortest input. The second list has only two items, so the third pair is never made and the extra 3 is dropped."),

      h("Step 3 — Summarise with built-ins"),
      p("Before you write a loop to calculate a total, a count, a smallest value or a largest value, check whether a built-in already does it. `sum`, `len`, `min` and `max` cover most quick questions. `sorted()` returns a new sorted list, and `reverse=True` puts the largest first so a slice gives you the top few."),
      code(`values = [4, 8, 15, 16, 23, 42]
print(sum(values))
print(min(values), max(values))
print(len(values))
print(sorted(values, reverse=True)[:3])`, {
        title: "Quick summary",
        caption: "sum adds, min and max find the extremes, len counts, and sorted with a slice finds the top three.",
        output: "108\n4 42\n6\n[42, 23, 16]",
      }),
      check("Which expression gives the three largest scores in `scores` without writing a loop?", [
        "`sorted(scores)[:3]`",
        "`sorted(scores, reverse=True)[:3]`",
        "`scores[3:]`",
      ], 1, "sorted(scores, reverse=True) puts the largest value first, and [:3] keeps the first three. Without reverse=True you get the three smallest, and scores[3:] skips the first three items."),

      h("Step 4 — Work through a worked example"),
      code(`names = ["Ada", "Grace", "Alan"]
scores = [97, 88, 91]
best = max(zip(scores, names))
print("Best:", best[1], best[0])
for place, (name, score) in enumerate(zip(names, scores), start=1):
    print(f"{place}. {name} ({score})")`, {
        title: "Worked example: top students",
        caption: "zip can feed max and enumerate. Note the two levels of unpacking in the loop header.",
        output: "Best: Ada 97\n1. Ada (97)\n2. Grace (88)\n3. Alan (91)",
      }),
      table(["Line", "What happens"], [
        ["`names`, `scores`", "Two lists of the same length, paired by position."],
        ["`max(zip(scores, names))`", "zip makes (97, 'Ada'), (88, 'Grace'), (91, 'Alan'). max compares the first element of each pair, so (97, 'Ada') wins."],
        ["`print(\"Best:\", best[1], best[0])`", "Reads the name then the score from the winning pair: `Best: Ada 97`."],
        ["`enumerate(zip(names, scores), start=1)`", "Produces (1, ('Ada', 97)), then (2, ('Grace', 88)), and so on."],
        ["`for place, (name, score) in ...`", "Unpacks the count into place and the inner pair into name and score on every pass."],
        ["`print(f\"{place}. {name} ({score})\")`", "Prints three numbered lines in the original list order."],
      ]),

      warn("`zip()` silently stops at the shortest list, so check lengths first if every item must be paired. `enumerate()` starts at 0 unless you pass `start=1`. And `max()` on strings compares alphabetically, not by length — use `max(words, key=len)` for the longest word."),
      tip("`sorted()` accepts a `key=` function. `sorted(words, key=len)` sorts by length instead of alphabetically. You will see key functions again with dictionaries and objects."),

      h("What to remember"),
      ul(
        "`enumerate(sequence, start=1)` gives you the position and the value together.",
        "`zip(list_a, list_b)` walks both lists in parallel and stops at the shortest.",
        "`sum`, `len`, `min`, `max` and `sorted` answer most summary questions without a loop.",
        "`sorted(scores, reverse=True)[:3]` gives the three largest values."
      ),
    ],
    practice: {
      brief: "Pair `names = [\"Ada\", \"Grace\", \"Alan\"]` with `scores = [97, 88, 91]` using zip and print one line per person: `Ada: 97`.",
      starter: `names = ["Ada", "Grace", "Alan"]
scores = [97, 88, 91]

# TODO: use zip() to print one line per pair: name: score`,
      checks: [
        { name: "Three lines are printed", test: "assert len([l for l in OUT.strip().splitlines() if l.strip()]) == 3, OUT" },
        { name: "The first line is Ada: 97", test: "assert OUT.strip().splitlines()[0].strip() == 'Ada: 97', OUT" },
      ],
      hints: ["for name, score in zip(names, scores): unpacks both values.", "The f-string controls the colon and space."],
      solution: `names = ["Ada", "Grace", "Alan"]
scores = [97, 88, 91]

for name, score in zip(names, scores):
    print(f"{name}: {score}")`,
    },
    quiz: [{
      q: "What does `enumerate([\"a\", \"b\"])` give you?",
      options: ["(0, \"a\") then (1, \"b\")", "(\"a\", 0) then (\"b\", 1)", "0, 1, 2", "The length of the list"],
      answer: 0,
      why: "enumerate yields (index, value) pairs, starting at 0 unless you pass start=.",
    }],
    terms: [["enumerate", "A built-in that pairs each item with its index."], ["zip", "A built-in that walks several sequences in parallel."], ["key function", "A function passed to sorted() that decides the sort order."]],
    video: { query: "python enumerate zip sorted key beginners" },
  }),

  lesson("L21", 4, 21, "Tuples and unpacking", {
    blurb: "Small, fixed groups of values — and the elegant assignment trick Python gives you.",
    minutes: 9,
    outcome: "You can create immutable tuples, unpack them into separate names, and swap two values in one line.",
    objectives: [
      "Create tuples with and without parentheses",
      "Unpack a tuple or list into several names",
      "Swap two values with tuple assignment",
    ],
    body: [
      p("A board game square has a row and a column. Those two numbers belong together and never change during a turn. Python has a collection for exactly this: a **tuple**. It groups a small, fixed set of values, keeps them in order, and refuses to let anyone edit them later."),

      h("Step 1 — Group fixed values in a tuple"),
      p("Write a tuple with parentheses and commas. Parentheses are optional — the comma is what makes the tuple, so `size = 1920, 1080` works too. A tuple with one item needs a trailing comma. Like lists, tuples are ordered and support indexing from the start, from the end, and with slices. Because tuples are **immutable**, trying to change an item raises `TypeError`."),
      code(`point = (4, 7)
size = 1920, 1080
single = (42,)
print(point, size, single)
print(point[0], point[-1])
print(type(size).__name__, len(single))`, {
        title: "Tuples in three shapes",
        caption: "Both `(4, 7)` and `1920, 1080` are tuples. `(42,)` is a one-item tuple; `(42)` would just be the number 42.",
        output: "(4, 7) (1920, 1080) (42,)\n4 7\ntuple 1",
      }),
      check("Which of these is a one-item tuple?", [
        "`(42)`",
        "`[42]`",
        "`(42,)`",
      ], 2, "The trailing comma makes the tuple. `(42)` is just the number 42 in parentheses, and `[42]` is a one-item list."),

      h("Step 2 — Unpack a tuple into names"),
      p("**Unpacking** assigns each item of a sequence to its own variable in one step. Put the same number of names on the left as there are items on the right. A star before one name collects all remaining items into a list. If the counts do not match and there is no star, Python raises `ValueError`."),
      code(`point = (4, 7)
x, y = point
print(x, y)
first, *rest = [10, 20, 30, 40]
print(first, rest)`, {
        title: "Unpacking a tuple and a list",
        caption: "`x, y = point` pulls the tuple apart. The starred name collects everything that is left into a list.",
        output: "4 7\n10 [20, 30, 40]",
      }),
      check("What happens with `a, b = (1, 2, 3)`?", [
        "a and b take 1 and 2; 3 is ignored",
        "ValueError because there are too many values",
        "a becomes (1, 2)",
      ], 1, "Without a star, the number of names must match the number of items exactly. Two names and three values raises ValueError: too many values to unpack."),

      h("Step 3 — Swap two values in one line"),
      p("In many languages you need a temporary variable to swap two values. Python reads the entire right-hand side first, building a tuple, and then assigns the names on the left. That makes the swap a single, clear line with no temporary name to invent."),
      code(`left = "tea"
right = "coffee"
left, right = right, left
print(left, right)`, {
        title: "Swap with tuple assignment",
        caption: "The right side is evaluated first as ('coffee', 'tea'), then both names are updated. No temporary variable is needed.",
        output: "coffee tea",
      }),
      check("Why does `a, b = b, a` swap correctly without a temporary variable?", [
        "Python evaluates the right side first, then assigns both names",
        "Python assigns left to right and reuses the old values",
        "It changes only one variable",
      ], 0, "Python builds the tuple (b, a) from the current values before changing anything. Only then are both names given their new values, so neither old value is lost."),

      h("Step 4 — Work through a worked example"),
      code(`stats = (12, 7, 25, 18)
low, high = min(stats), max(stats)
print("range:", low, high)
first, *middle, last = (1, 2, 3, 4, 5)
print(first, middle, last)`, {
        title: "Worked example: min, max and a starred middle",
        caption: "A tuple on the right can be unpacked straight into two names, and a star can sit in the middle.",
        output: "range: 7 25\n1 [2, 3, 4] 5",
      }),
      table(["Line", "What happens"], [
        ["`stats = (12, 7, 25, 18)`", "A tuple of four numbers is created."],
        ["`low, high = min(stats), max(stats)`", "The right side builds the tuple (7, 25), then unpacks it into low and high."],
        ["`print(\"range:\", low, high)`", "Shows `range: 7 25`."],
        ["`first, *middle, last = (1, 2, 3, 4, 5)`", "first takes 1, last takes 5, and the starred middle collects the other three into a list."],
        ["`print(first, middle, last)`", "Shows `1 [2, 3, 4] 5`."],
      ]),

      warn("`(42)` is not a tuple — it is the number 42 in parentheses. Add the comma: `(42,)`. Unpacking into too few or too many names raises `ValueError` unless one name has a star. And a tuple cannot be edited: `point[0] = 9` raises `TypeError`, so use a list if the values must change."),
      tip("Choose a tuple for a fixed record such as coordinates, an RGB colour or a date. Choose a list for a collection that will grow, shrink or be sorted."),

      h("What to remember"),
      ul(
        "A tuple is an ordered, immutable collection; the commas make it, and one item needs a trailing comma.",
        "Unpacking assigns each item to its own name in one step; a star collects the remaining items into a list.",
        "`a, b = b, a` swaps two values because the right side is evaluated first.",
        "Use tuples for fixed records; trying to change one raises TypeError."
      ),
    ],
    practice: {
      brief: "Unpack `point = (4, 7)` into `x` and `y`, swap them, and print `7 4`.",
      starter: `point = (4, 7)
x, y = point

# TODO: swap x and y with tuple unpacking
print(x, y)`,
      checks: [
        { name: "x and y are swapped", test: "assert (x, y) == (7, 4), (x, y)" },
        { name: "Prints 7 4", test: "assert '7 4' in OUT, OUT" },
      ],
      hints: ["Unpack first: x, y = point.", "The swap is a, b = b, a — no temporary variable."],
      solution: `point = (4, 7)
x, y = point
x, y = y, x
print(x, y)`,
    },
    quiz: [{
      q: "Which value is a one-item tuple?",
      options: ["(42,)", "(42)", "[42]", "42"],
      answer: 0,
      why: "The trailing comma is what makes a one-item tuple. (42) is just an int in parentheses, [42] is a list, and 42 is an int.",
    }],
    terms: [["tuple", "An ordered, immutable collection."], ["unpacking", "Assigning the items of a sequence to separate names."], ["immutable", "Cannot be changed after creation."]],
    video: { query: "python tuples unpacking swap explained" },
  }),

  lesson("L22", 4, 22, "Dictionaries: look things up by name", {
    blurb: "Key-value storage. The workhorse for structured data, counts, settings and records.",
    minutes: 12,
    outcome: "You can create dictionaries, read and update values safely with get(), and loop over keys, values and items.",
    objectives: [
      "Create a dictionary and read or add values by key",
      "Use get() to read a key that may be missing without a crash",
      "Loop over a dictionary with keys(), values() and items()",
    ],
    body: [
      p("A phone book does not ask you for “the 37th contact”. You look up a person by name and get their number. A **dictionary** works the same way: every value sits under a meaningful **key**. It is the tool you will reach for whenever data has names or labels instead of positions."),

      h("Step 1 — Look things up by key"),
      p("Write a dictionary with curly brackets, putting `key: value` pairs inside and commas between them. Square brackets read a value by key and also add a new pair or change an existing one. Keys must be unique, and they must be immutable — strings, numbers and tuples are typical. `in` checks whether a key exists, and `len()` counts the pairs."),
      code(`phone = {"Ada": "555-0101", "Grace": "555-0102"}
phone["Alan"] = "555-0103"
print(phone["Ada"])
print(len(phone))
print("Grace" in phone)`, {
        title: "A small phone book",
        caption: "Assignment with a new key adds a pair. Square brackets read the value stored under a key.",
        output: "555-0101\n3\nTrue",
      }),
      check("Which values can be used as dictionary keys?", [
        "Only strings",
        "Any immutable value such as a string, number or tuple",
        "Only numbers and lists",
      ], 1, "Keys must be immutable and unique. Strings, numbers and tuples qualify; lists can change, so they cannot be hashed as keys."),

      h("Step 2 — Read missing keys safely with get()"),
      p("Reading a key that is not in the dictionary with square brackets raises `KeyError`. When a key might be missing, use `get()` instead. With one argument it returns `None` when the key is absent; with two arguments it returns your fallback. No exception, no crash."),
      code(`phone = {"Ada": "555-0101"}
print(phone.get("Sam"))
print(phone.get("Sam", "not found"))
print(phone.get("Ada", "not found"))`, {
        title: "Missing keys without a crash",
        caption: "get returns None when there is no fallback, or the fallback you give. An existing key returns its real value.",
        output: "None\nnot found\n555-0101",
      }),
      check("What does `d.get(\"missing\", 0)` return when `missing` is not a key in `d`?", [
        "KeyError",
        "None",
        "0",
      ], 2, "get returns the fallback you pass as the second argument. Without a fallback it would return None; it never raises KeyError for a missing key."),

      h("Step 3 — Loop over a dictionary"),
      p("Looping over a dictionary directly visits its keys. To work with both keys and values, call `.items()` and unpack each pair. Use `.values()` when you only need the values, for example to add them with `sum()`. Modern Python keeps dictionary entries in the order they were inserted."),
      code(`prices = {"apple": 0.5, "bread": 2.4, "milk": 1.1}
for item, price in prices.items():
    print(f"{item}: £{price:.2f}")
print(f"total £{sum(prices.values()):.2f}")`, {
        title: "Walk a price list",
        caption: "items() gives one key and one value per pass. sum() over values gives the total in one line.",
        output: "apple: £0.50\nbread: £2.40\nmilk: £1.10\ntotal £4.00",
      }),
      check("You want both the key and the value in a loop over `d`. What do you use?", [
        "`d.items()`",
        "`d.keys()`",
        "`d.values()`",
      ], 0, "items() produces a (key, value) pair for every entry, which you can unpack into two loop variables. keys() and values() give only one side of the pair."),

      h("Step 4 — Work through a worked example"),
      code(`votes = ["tea", "coffee", "tea", "water", "tea"]
counts = {}
for vote in votes:
    counts[vote] = counts.get(vote, 0) + 1
print(counts)
for drink, count in counts.items():
    print(drink, count)`, {
        title: "Worked example: counting votes",
        caption: "get makes the first count start at 0, so no key needs to be prepared in advance.",
        output: "{'tea': 3, 'coffee': 1, 'water': 1}\ntea 3\ncoffee 1\nwater 1",
      }),
      table(["Line", "What happens"], [
        ["`votes = [...]`", "Five votes in a list; a drink can appear more than once."],
        ["`counts = {}`", "An empty dictionary will map each drink to its count."],
        ["`for vote in votes:`", "Handles one vote per pass."],
        ["`counts[vote] = counts.get(vote, 0) + 1`", "The first time a drink appears, get returns 0 and the count becomes 1. Later passes read the current count and add one."],
        ["`print(counts)`", "Shows three keys in first-seen order: tea 3, coffee 1, water 1."],
        ["`for drink, count in counts.items():`", "Unpacks each key and value and prints one line per drink."],
      ]),

      warn("Reading a missing key with square brackets raises `KeyError`; use `in` to check first or `get()` to read safely. Lists cannot be keys because they are mutable — use a tuple if you need a compound key. And do not add or remove keys while looping over the dictionary; Python raises `RuntimeError`. Loop over a copy or build a new dictionary instead."),
      note("Other useful operations: `pop(key)` removes a key and returns its value, `del d[key]` removes without returning, `update(other)` merges another dictionary in, and `setdefault(key, default)` adds a key only when it is missing."),
      tip("If you find yourself naming variables item1, item2 and item3, you probably want a dictionary. The key is the name you were trying to invent."),

      h("What to remember"),
      ul(
        "A dictionary maps unique, immutable keys to values; square brackets read, add and update entries.",
        "Use `get(key, default)` when a key may be missing, so the program does not crash with KeyError.",
        "`items()` loops over key-value pairs, `values()` over values, and `keys()` over keys.",
        "`in` checks keys, not values; `len()` counts the pairs."
      ),
    ],
    practice: {
      brief: "Build a phone book with Ada and Grace. Add Alan, then print Grace's number and the number of entries (3).",
      starter: `phone = {"Ada": "555-0101", "Grace": "555-0102"}

# TODO: add Alan with the number "555-0103"
# TODO: print Grace's number, then the number of entries`,
      checks: [
        { name: "The dictionary has three entries", test: "assert len(phone) == 3 and phone.get('Alan') == '555-0103', phone" },
        { name: "Prints Grace's number and the count", test: "assert '555-0102' in OUT and '3' in OUT, OUT" },
      ],
      hints: ["Add a key with phone[\"Alan\"] = \"555-0103\".", "len(phone) counts the keys."],
      solution: `phone = {"Ada": "555-0101", "Grace": "555-0102"}
phone["Alan"] = "555-0103"
print(phone["Grace"])
print(len(phone))`,
    },
    quiz: [{
      q: "What does `d.get(\"missing\", 0)` return when the key is absent?",
      options: ["0", "None", "KeyError", "\"missing\""],
      answer: 0,
      why: "get returns the fallback you pass as the second argument. Without a fallback it returns None.",
    }],
    terms: [["dictionary", "A mutable mapping of unique keys to values."], ["key", "The name used to look up a value in a dictionary."], ["KeyError", "The error raised when reading a missing key with square brackets."]],
    video: { query: "python dictionaries explained beginners" },
  }),

  lesson("L23", 4, 23, "Sets: uniqueness and fast membership", {
    blurb: "When you only care whether something is in the collection — and never about order or duplicates.",
    minutes: 9,
    outcome: "You can create sets, remove duplicates, test membership, and combine sets with union, intersection and difference.",
    objectives: [
      "Create a set and explain why duplicates disappear",
      "Use |, & and - for union, intersection and difference",
      "Choose a set when order and duplicates do not matter",
    ],
    body: [
      p("A teacher collects names for a class trip. Two learners write their names twice, but each person should be on the list only once. A Python **set** is made for this: it keeps unique values, throws away duplicates automatically, and answers “is this person on the list?” very quickly, even when the list is large."),

      h("Step 1 — Keep only unique items"),
      p("Create a set with curly brackets, or convert a list with `set(items)`. Duplicates vanish, and order is not guaranteed — a set is built for membership, not for position. `len()` counts the unique items, and `in` checks membership in a flash."),
      code(`words = ["python", "code", "python", "learn", "code"]
unique = set(words)
print(len(unique))
print("python" in unique)
print(sorted(unique))`, {
        title: "Duplicates vanish",
        caption: "The list has five words but only three unique ones. sorted() gives a predictable order for printing.",
        output: "3\nTrue\n['code', 'learn', 'python']",
      }),
      check("What does `len(set([1, 1, 2, 2, 3]))` return?", [
        "5",
        "3",
        "2",
      ], 1, "A set keeps only unique values: 1, 2 and 3. Duplicates are dropped, so len returns 3."),

      h("Step 2 — Build and change a set"),
      p("An empty set must be written `set()`, because `{}` is an empty dictionary. Use `.add(value)` to put an item in and `.discard(value)` to remove one without an error if it is missing. Adding a value that is already present does nothing — sets never hold duplicates."),
      code(`seen = set()
for name in ["Ada", "Grace", "Ada", "Alan"]:
    seen.add(name)
seen.discard("Grace")
print(len(seen), sorted(seen))`, {
        title: "Build a set step by step",
        caption: "The second Ada is ignored. discard removes Grace, and sorting gives a stable order for display.",
        output: "2 ['Ada', 'Alan']",
      }),
      check("Which line creates an empty set?", [
        "`empty = {}`",
        "`empty = set()`",
        "`empty = []`",
      ], 1, "{} creates an empty dictionary, and [] creates an empty list. set() is the only spelling for an empty set."),

      h("Step 3 — Combine sets with set algebra"),
      p("Sets support the maths you learned for groups. `|` is **union**: everything in either set. `&` is **intersection**: only items in both sets. `-` is **difference**: items in the left set that are not in the right set. Each operator returns a new set, and `sorted()` turns it into a readable list."),
      code(`python = {"ada", "grace", "alan"}
js = {"grace", "alan", "linus"}
print(sorted(python | js))
print(sorted(python & js))
print(sorted(python - js))`, {
        title: "Union, intersection, difference",
        caption: "| keeps everything, & keeps the overlap, and - keeps only what the left set has alone.",
        output: "['ada', 'alan', 'grace', 'linus']\n['alan', 'grace']\n['ada']",
      }),
      check("Which expression gives only the items that appear in both `a` and `b`?", [
        "`a | b`",
        "`a - b`",
        "`a & b`",
      ], 2, "& is intersection: items present in both sets. | is union (everything from both), and - is difference (only what the left side has alone)."),

      h("Step 4 — Work through a worked example"),
      code(`applicant = {"python", "sql", "git", "excel"}
required = {"python", "sql", "git"}
missing = required - applicant
extra = applicant - required
print("missing:", sorted(missing))
print("extra:", sorted(extra))
print("complete:", required <= applicant)`, {
        title: "Worked example: shared skills",
        caption: "Difference works in both directions, and <= asks whether every required skill is present.",
        output: "missing: []\nextra: ['excel']\ncomplete: True",
      }),
      table(["Line", "What happens"], [
        ["`applicant = {...}`", "A set of the skills the applicant has."],
        ["`required = {...}`", "A set of the skills the job needs."],
        ["`missing = required - applicant`", "Difference keeps what required has that applicant does not. Nothing is missing, so the new set is empty."],
        ["`extra = applicant - required`", "Keeps what the applicant has beyond the requirement: excel."],
        ["`required <= applicant`", "The subset test asks whether every item of required is in applicant. It is True."],
        ["Three print lines", "Show `missing: []`, `extra: ['excel']` and `complete: True`."],
      ]),

      warn("`{}` creates an empty dictionary, not a set — write `set()`. Sets are unordered, so `s[0]` raises `TypeError` and print order may not match insertion order; sort first when you need a stable display. Set items must be hashable: numbers, strings and tuples work, but lists and dictionaries cannot go in a set."),
      note("Sets answer “do these two collections share anything?” instantly: `a.isdisjoint(b)` is True when they have no item in common. `b.issubset(a)` and `b <= a` both ask whether every item of b is in a."),
      tip("Need to remove duplicates but keep the first-seen order? Use `list(dict.fromkeys(items))`. A dictionary remembers insertion order and drops repeated keys."),

      h("What to remember"),
      ul(
        "A set holds unique, unordered, hashable values; duplicates are dropped and `in` is very fast.",
        "Write an empty set as `set()`, add with `.add()`, and remove with `.discard()`.",
        "`|` is union, `&` is intersection and `-` is difference; each returns a new set.",
        "Sort a set with `sorted()` when you need a predictable order for printing."
      ),
    ],
    practice: {
      brief: "From `[\"python\", \"code\", \"python\", \"learn\", \"code\"]`, build a set of unique words and print how many there are (3) and the sorted list.",
      starter: `words = ["python", "code", "python", "learn", "code"]

# TODO: build a set of unique words, then print the count and the sorted list
unique = set()
print(len(unique))
print(sorted(unique))`,
      checks: [
        { name: "unique has three items", test: "assert unique == {'python', 'code', 'learn'}, unique" },
        { name: "Prints the count and sorted values", test: "assert '3' in OUT and \"['code', 'learn', 'python']\" in OUT, OUT" },
      ],
      hints: ["set(words) does the de-duplication.", "sorted() turns the set into a predictable list for printing."],
      solution: `words = ["python", "code", "python", "learn", "code"]
unique = set(words)
print(len(unique))
print(sorted(unique))`,
    },
    quiz: [{
      q: "How do you create an empty set?",
      options: ["set()", "{}", "[]", "()"],
      answer: 0,
      why: "{} is an empty dictionary and () is an empty tuple. set() is the only way to spell an empty set.",
    }],
    terms: [["set", "An unordered collection of unique, hashable values."], ["union", "All items from both sets, written with |."], ["intersection", "Only the items present in both sets, written with &."]],
    video: { query: "python sets explained unique intersection" },
  }),

  lesson("L24", 4, 24, "Comprehensions: build a collection in one line", {
    blurb: "The compact Python idiom for transforming and filtering — powerful when it stays readable.",
    minutes: 11,
    outcome: "You can build lists, sets and dictionaries with comprehensions, filter items with an if clause, and decide when a normal loop is clearer.",
    objectives: [
      "Build a list with [expression for item in iterable]",
      "Filter items with an if clause",
      "Create set and dictionary comprehensions, and know when not to",
    ],
    body: [
      p("Suppose you have a list of prices and want only the cheap ones, or a list of words and want their lengths. You could write a loop with an empty list and `append`. Python offers a shorter way that says the same thing in one line: a **comprehension**. It builds a whole collection from an iterable in one expression."),

      h("Step 1 — Transform every item"),
      p("A list comprehension sits inside square brackets and has three parts in a fixed order: the expression you want for each item, then `for`, then the iterable. Read it as “this expression, for each item in that collection”. No `append`, no empty list to prepare."),
      code(`numbers = range(1, 6)
squares = [n * n for n in numbers]
print(squares)`, {
        title: "Squares in one line",
        caption: "For each n in range(1, 6), the comprehension calculates n * n and keeps the results in a new list.",
        output: "[1, 4, 9, 16, 25]",
      }),
      check("What is `[len(w) for w in [\"hi\", \"code\"]]`?", [
        "['hi', 'code']",
        "[2, 4]",
        "[2, 2]",
      ], 1, "The expression `len(w)` is applied to each word: len('hi') is 2 and len('code') is 4, so the new list is [2, 4]."),

      h("Step 2 — Keep only items that pass a test"),
      p("Add an `if` clause at the end to filter. Only the items where the condition is true go into the result. The order never changes: expression first, then `for`, then `if`. If you put the `if` before the `for`, Python raises a `SyntaxError`."),
      code(`numbers = range(1, 11)
evens = [n for n in numbers if n % 2 == 0]
print(evens)
labels = [f"{n} is even" for n in numbers if n % 2 == 0]
print(labels[:2])`, {
        title: "Keep only evens",
        caption: "The filter runs before the expression, so only even numbers are doubled into text labels.",
        output: "[2, 4, 6, 8, 10]\n['2 is even', '4 is even']",
      }),
      check("Which comprehension keeps only words longer than 3 letters?", [
        "`[w for w in words if len(w) > 3]`",
        "`[w if len(w) > 3 for w in words]`",
        "`[for w in words if len(w) > 3]`",
      ], 0, "The expression comes first, then the for, then the if filter. Placing the if before the for is a syntax error, and leaving out the expression gives Python nothing to collect."),

      h("Step 3 — Build sets and dictionaries too"),
      p("Swap the brackets and you get a set comprehension: `{expression for item in iterable}` removes duplicates automatically. Use a colon inside braces for a dictionary comprehension: `{key: value for item in iterable}`. The same expression-first, for-second, if-last order applies."),
      code(`words = ["Python", "code", "LEARN"]
lengths = {w.lower(): len(w) for w in words}
print(lengths)
remainders = {n % 3 for n in range(10)}
print(sorted(remainders))`, {
        title: "Set and dictionary comprehensions",
        caption: "Braces with a colon make a dictionary; braces without one make a set. The lower-cased word is the key and its length is the value.",
        output: "{'python': 6, 'code': 4, 'learn': 5}\n[0, 1, 2]",
      }),
      check("What does `{w: len(w) for w in [\"a\", \"bb\"]}` produce?", [
        "`[('a', 1), ('bb', 2)]`",
        "`{1: 'a', 2: 'bb'}`",
        "`{'a': 1, 'bb': 2}`",
      ], 2, "A dictionary comprehension uses the part before the colon as the key and the part after it as the value. Each word becomes a key and its length becomes the value."),

      h("Step 4 — Work through a worked example"),
      code(`prices = [4.5, 12.0, 7.25, 3.0, 18.5]
cheap = [p for p in prices if p < 10]
with_tax = [round(p * 1.2, 2) for p in cheap]
print(cheap)
print(with_tax)
print(round(sum(with_tax), 2))`, {
        title: "Worked example: clean a price list",
        caption: "Two comprehensions in a row: first filter, then transform. The last line rounds away floating-point noise.",
        output: "[4.5, 7.25, 3.0]\n[5.4, 8.7, 3.6]\n17.7",
      }),
      table(["Line", "What happens"], [
        ["`prices = [...]`", "Five prices in a list."],
        ["`cheap = [p for p in prices if p < 10]`", "Keeps 4.5, 7.25 and 3.0; drops 12.0 and 18.5."],
        ["`with_tax = [round(p * 1.2, 2) for p in cheap]`", "Transforms each cheap price by adding 20% and rounds to two decimals: 5.4, 8.7, 3.6."],
        ["`print(cheap)` and `print(with_tax)`", "Show the filtered list first, then the taxed list."],
        ["`print(round(sum(with_tax), 2))`", "Adds 5.4 + 8.7 + 3.6 and rounds away float noise: 17.7."],
      ]),

      warn("A comprehension is not always the answer. Two nested fors with conditions become hard to read very fast, so write a normal loop instead. Never use a comprehension only for side effects such as printing — collect values with it, then print the collection. And remember the order: expression, for, if."),
      note("A comprehension has its own scope in Python 3, so the loop variable does not leak out and overwrite a variable with the same name in the surrounding code. Parentheses instead of brackets create a generator, which produces values lazily — useful for very large data."),
      tip("Start with a normal loop. When it works, try rewriting it as a comprehension. If the comprehension is genuinely easier to read, keep it; otherwise keep the loop."),

      h("What to remember"),
      ul(
        "A list comprehension has the shape `[expression for item in iterable]`.",
        "Add `if condition` at the end to keep only items that pass the test.",
        "Braces make set comprehensions; braces with `key: value` make dictionary comprehensions.",
        "Keep comprehensions short — if a reader has to stop and decode it, use a normal loop."
      ),
    ],
    practice: {
      brief: "Build a list of the squares of even numbers from 1 to 10 and print it: `[4, 16, 36, 64, 100]`.",
      starter: `numbers = range(1, 11)

# TODO: build a list of n * n for every even n
evens_squared = []

print(evens_squared)`,
      checks: [
        { name: "The list is correct", test: "assert evens_squared == [4, 16, 36, 64, 100], evens_squared" },
        { name: "It prints the list", test: "assert '[4, 16, 36, 64, 100]' in OUT, OUT" },
      ],
      hints: ["Filter first with if n % 2 == 0.", "Square the value with n * n before the for."],
      solution: `numbers = range(1, 11)
evens_squared = [n * n for n in numbers if n % 2 == 0]
print(evens_squared)`,
    },
    quiz: [{
      q: "Which comprehension keeps only positive numbers?",
      options: ["[n for n in nums if n > 0]", "[n if n > 0 for n in nums]", "[for n in nums if n > 0]", "[n > 0 for n in nums]"],
      answer: 0,
      why: "The expression comes first, then the for, then the filter. Order matters in the syntax.",
    }],
    terms: [["comprehension", "A compact expression that builds a collection from an iterable."], ["filter", "An if clause that decides which items are included."], ["iterable", "Anything a for loop can walk, such as a list, string, range or dictionary."]],
    video: { query: "python list comprehensions explained beginners" },
  }),
];
