// Ten graded assignments. Every check runs in the same Python namespace as the student's code.
export const HOMEWORK = [
  {
    id: "H1",
    m: 1,
    number: 1,
    title: "Your first program: a name badge",
    brief: "Write a program that prints a three-line name badge. This proves you can run code, use print(), and control line output.",
    minutes: 15,
    difficulty: "Starter",
    requirements: [
      "Print exactly three lines",
      "Line 1 is your display name (for example, Ada Lovelace)",
      "Line 2 is Code Companion",
      "Line 3 is Level 1",
    ],
    starter: `# Name badge
print("...")`,
    checks: [
      { name: "Three lines are printed", test: "lines = [l for l in OUT.strip().splitlines() if l.strip()]\nassert len(lines) == 3, f'expected 3 lines, got {len(lines)}'" },
      { name: "The middle line says Code Companion", test: "lines = [l.strip() for l in OUT.strip().splitlines() if l.strip()]\nassert lines[1] == 'Code Companion', lines" },
      { name: "The last line says Level 1", test: "lines = [l.strip() for l in OUT.strip().splitlines() if l.strip()]\nassert lines[2] == 'Level 1', lines" },
      { name: "The first line is your name", test: "lines = [l.strip() for l in OUT.strip().splitlines() if l.strip()]; assert lines and lines[0] and lines[0] != '...', lines" },
    ],
    hints: ["Each print() starts a new line.", "Put your own name on line 1 — it only has to be non-empty."],
    rubric: [
      { criterion: "Three separate print calls", points: 4 },
      { criterion: "Exact text, correct case", points: 4 },
      { criterion: "No extra blank or debug output", points: 2 },
    ],
    solution: `print("Ada Lovelace")
print("Code Companion")
print("Level 1")`,
  },
  {
    id: "H2",
    m: 2,
    number: 2,
    title: "Split the bill",
    brief: "A group of friends shares a meal. Calculate each person's share, including a tip, rounded to two decimals. Store the result in `share` and print it.",
    minutes: 20,
    difficulty: "Starter",
    requirements: [
      "total = 84.50, people = 3, tip = 15%",
      "Add the tip to the total, then divide by the number of people",
      "round() the answer to two decimals",
      "Store it in a variable named share and print it",
    ],
    starter: `total = 84.50
people = 3
tip_rate = 0.15

# calculate the share
share = 0
print(f"Each pays £{share:.2f}")`,
    checks: [
      { name: "share is 32.39", test: "assert round(share, 2) == 32.39, share" },
      { name: "The amount is formatted to two decimals", test: "assert '32.39' in OUT, OUT" },
      { name: "The calculation divides by people", test: "assert 'people' in SOURCE and ('/ people' in SOURCE or '/people' in SOURCE), 'divide by people after adding the tip'" },
    ],
    hints: ["total * (1 + tip_rate) adds the tip in one step.", "Divide by people only after adding the tip."],
    rubric: [
      { criterion: "Correct arithmetic", points: 5 },
      { criterion: "Rounded to two decimals", points: 3 },
      { criterion: "Uses variables rather than magic numbers", points: 2 },
    ],
    solution: `total = 84.50
people = 3
tip_rate = 0.15

share = round(total * (1 + tip_rate) / people, 2)
print(f"Each pays £{share:.2f}")`,
  },
  {
    id: "H3",
    m: 3,
    number: 3,
    title: "FizzBuzz, the classic",
    brief: "Print the numbers 1 to 30. For multiples of 3 print Fizz, for multiples of 5 print Buzz, and for multiples of both print FizzBuzz.",
    minutes: 25,
    difficulty: "Core",
    requirements: [
      "Loop from 1 to 30 inclusive",
      "Multiples of 3 print Fizz",
      "Multiples of 5 print Buzz",
      "Multiples of 15 print FizzBuzz (check this before the other two)",
      "Everything else prints the number",
    ],
    starter: `for n in range(1, 31):
    if n % 15 == 0:
        print("FizzBuzz")
    # add the other branches`,
    checks: [
      { name: "Thirty lines are printed", test: "lines = OUT.strip().splitlines()\nassert len(lines) == 30, len(lines)" },
      { name: "3 is Fizz and 5 is Buzz", test: "lines = OUT.strip().splitlines()\nassert lines[2].strip() == 'Fizz' and lines[4].strip() == 'Buzz', (lines[2], lines[4])" },
      { name: "15 is FizzBuzz, not just Fizz", test: "lines = OUT.strip().splitlines()\nassert lines[14].strip() == 'FizzBuzz', lines[14]" },
      { name: "Ordinary numbers still appear", test: "lines = OUT.strip().splitlines()\nassert lines[0].strip() == '1' and lines[6].strip() == '7', (lines[0], lines[6])" },
    ],
    hints: ["Check % 15 first, then % 3, then % 5.", "Use elif so only one branch runs per number."],
    rubric: [
      { criterion: "Correct FizzBuzz order", points: 5 },
      { criterion: "All 30 numbers covered", points: 3 },
      { criterion: "Readable loop", points: 2 },
    ],
    solution: `for n in range(1, 31):
    if n % 15 == 0:
        print("FizzBuzz")
    elif n % 3 == 0:
        print("Fizz")
    elif n % 5 == 0:
        print("Buzz")
    else:
        print(n)`,
  },
  {
    id: "H4",
    m: 4,
    number: 4,
    title: "Word statistics",
    brief: "Write `word_stats(text)` that returns a dictionary with the total word count, the number of unique words (case-insensitive), and the longest word.",
    minutes: 30,
    difficulty: "Core",
    requirements: [
      "Split the text into words",
      "Return keys: total, unique, longest",
      "Compare unique words case-insensitively",
      "Return the first longest word when there is a tie",
    ],
    starter: `def word_stats(text):
    words = text.split()
    return {
        "total": 0,
        "unique": 0,
        "longest": "",
    }`,
    checks: [
      { name: "Counts every word", test: "assert word_stats('the quick brown fox')['total'] == 4, word_stats('the quick brown fox')" },
      { name: "Counts unique words case-insensitively", test: "assert word_stats('The the THE fox')['unique'] == 2, word_stats('The the THE fox')" },
      { name: "Finds the first longest word", test: "assert word_stats('the quick brown fox jumps')['longest'] == 'quick', word_stats('the quick brown fox jumps')" },
      { name: "Handles an empty string", test: "r = word_stats('')\nassert r['total'] == 0 and r['unique'] == 0 and r['longest'] == '', r" },
    ],
    hints: ["words = text.lower().split() makes uniqueness easy.", "max(words, key=len) returns the first longest word."],
    rubric: [
      { criterion: "All three statistics correct", points: 5 },
      { criterion: "Case-insensitive uniqueness", points: 3 },
      { criterion: "Empty input handled", points: 2 },
    ],
    solution: `def word_stats(text):
    words = text.lower().split()
    if not words:
        return {"total": 0, "unique": 0, "longest": ""}
    return {
        "total": len(words),
        "unique": len(set(words)),
        "longest": max(words, key=len),
    }`,
  },
  {
    id: "H5",
    m: 4,
    number: 5,
    title: "Shopping list, cleaned up",
    brief: "You have a messy shopping list with duplicates. Build a sorted list of unique items and a total price using the price dictionary.",
    minutes: 25,
    difficulty: "Core",
    requirements: [
      "Uniques: bread, eggs, milk — sorted alphabetically in `items`",
      "Total price of one of each in `total`",
      "Print the list and the total formatted to two decimals",
    ],
    starter: `messy = ["milk", "bread", "milk", "eggs", "bread"]
prices = {"bread": 2.40, "eggs": 3.20, "milk": 1.10}

items = []
total = 0.0
print(items)
print(f"£{total:.2f}")`,
    checks: [
      { name: "Items are unique and sorted", test: "assert items == ['bread', 'eggs', 'milk'], items" },
      { name: "Total is 6.70", test: "assert round(total, 2) == 6.70, total" },
      { name: "The total is printed with two decimals", test: "assert '6.70' in OUT, OUT" },
    ],
    hints: ["sorted(set(messy)) removes duplicates and sorts.", "Sum prices[item] for each unique item."],
    rubric: [
      { criterion: "De-duplicates and sorts", points: 4 },
      { criterion: "Correct total", points: 4 },
      { criterion: "Clean output", points: 2 },
    ],
    solution: `messy = ["milk", "bread", "milk", "eggs", "bread"]
prices = {"bread": 2.40, "eggs": 3.20, "milk": 1.10}

items = sorted(set(messy))
total = sum(prices[item] for item in items)
print(items)
print(f"£{total:.2f}")`,
  },
  {
    id: "H6",
    m: 5,
    number: 6,
    title: "Grade book with functions",
    brief: "Build three small functions: average of a list, a letter grade, and a class summary. Each function should do one job.",
    minutes: 35,
    difficulty: "Core",
    requirements: [
      "average(scores) returns a float, and 0 for an empty list",
      "grade_for(score) returns A for 90+, B for 80+, C for 70+, otherwise F",
      "class_summary(students) returns a dict with class_average and top (the name with the highest average)",
      "Use your own functions inside class_summary",
    ],
    starter: `def average(scores):
    return 0.0

def grade_for(score):
    return "F"

def class_summary(students):
    return {"class_average": 0.0, "top": ""}`,
    checks: [
      { name: "average works", test: "assert average([90, 100]) == 95.0 and average([]) == 0, (average([90, 100]), average([]))" },
      { name: "grade_for uses the boundaries", test: "assert grade_for(90) == 'A' and grade_for(89) == 'B' and grade_for(70) == 'C' and grade_for(69) == 'F', [grade_for(n) for n in (90, 89, 70, 69)]" },
      { name: "class_summary reports the class average", test: "students = [{'name': 'Ada', 'scores': [90, 100]}, {'name': 'Grace', 'scores': [80, 80]}]\nassert class_summary(students)['class_average'] == 87.5, class_summary(students)" },
      { name: "class_summary finds the top student", test: "students = [{'name': 'Ada', 'scores': [90, 100]}, {'name': 'Grace', 'scores': [80, 80]}]\nassert class_summary(students)['top'] == 'Ada', class_summary(students)" },
    ],
    hints: ["Use sum(scores) / len(scores) after guarding the empty case.", "For the top student, max(students, key=lambda s: average(s['scores']))."],
    rubric: [
      { criterion: "Three focused functions", points: 4 },
      { criterion: "Boundary grades correct", points: 3 },
      { criterion: "Summary reuses the helpers", points: 3 },
    ],
    solution: `def average(scores):
    if not scores:
        return 0.0
    return sum(scores) / len(scores)

def grade_for(score):
    if score >= 90:
        return "A"
    if score >= 80:
        return "B"
    if score >= 70:
        return "C"
    return "F"

def class_summary(students):
    if not students:
        return {"class_average": 0.0, "top": ""}
    averages = [average(s["scores"]) for s in students]
    top = max(students, key=lambda s: average(s["scores"]))
    return {"class_average": round(sum(averages) / len(averages), 2), "top": top["name"]}`,
  },
  {
    id: "H7",
    m: 6,
    number: 7,
    title: "Contact book that survives a restart",
    brief: "Store contacts in a dictionary, convert them to JSON text, and parse them back. This is the smallest useful persistence layer.",
    minutes: 30,
    difficulty: "Core",
    requirements: [
      "contacts maps names to phone numbers",
      "to_json(contacts) returns a JSON string",
      "from_json(text) returns the dictionary again",
      "Print the JSON and the recovered phone number",
    ],
    starter: `import json

contacts = {"Ada": "555-0101", "Grace": "555-0102"}

def to_json(data):
    return ""

def from_json(text):
    return {}

print(to_json(contacts))
print(from_json(to_json(contacts)).get("Ada"))`,
    checks: [
      { name: "to_json produces valid JSON", test: "import json as _j\ntext = to_json(contacts)\nassert _j.loads(text) == contacts, text" },
      { name: "from_json restores the dictionary", test: "assert from_json('{\"Ada\": \"555-0101\"}') == {'Ada': '555-0101'}, 'parse the string with json.loads'" },
      { name: "The recovered number is printed", test: "assert '555-0101' in OUT, OUT" },
    ],
    hints: ["json.dumps turns a dict into text.", "json.loads turns text back into a dict."],
    rubric: [
      { criterion: "Correct serialisation", points: 5 },
      { criterion: "Correct parsing", points: 3 },
      { criterion: "Round-trip demonstrated", points: 2 },
    ],
    solution: `import json

contacts = {"Ada": "555-0101", "Grace": "555-0102"}

def to_json(data):
    return json.dumps(data, indent=2)

def from_json(text):
    return json.loads(text)

print(to_json(contacts))
print(from_json(to_json(contacts)).get("Ada"))`,
  },
  {
    id: "H8",
    m: 7,
    number: 8,
    title: "Expense tracker with a dataclass",
    brief: "Model an expense with a dataclass, then total expenses by category. This is the shape of most real reporting code.",
    minutes: 35,
    difficulty: "Stretch",
    requirements: [
      "Expense has amount and category, with a sensible repr",
      "total_by_category(expenses) returns a dict of category → total",
      "Rounding to two decimals is welcome but optional",
    ],
    starter: `from dataclasses import dataclass

@dataclass
class Expense:
    amount: float
    category: str

def total_by_category(expenses):
    return {}`,
    checks: [
      { name: "The dataclass stores fields", test: "e = Expense(12.5, 'food')\nassert e.amount == 12.5 and e.category == 'food', e" },
      { name: "Totals are grouped correctly", test: "items = [Expense(10, 'food'), Expense(5, 'travel'), Expense(2.5, 'food')]\nassert total_by_category(items) == {'food': 12.5, 'travel': 5}, total_by_category(items)" },
      { name: "An empty list gives an empty dict", test: "assert total_by_category([]) == {}, total_by_category([])" },
    ],
    hints: ["Start with totals = {}.", "Use totals[category] = totals.get(category, 0) + amount."],
    rubric: [
      { criterion: "Dataclass used correctly", points: 4 },
      { criterion: "Grouping is correct", points: 4 },
      { criterion: "Empty input handled", points: 2 },
    ],
    solution: `from dataclasses import dataclass

@dataclass
class Expense:
    amount: float
    category: str

def total_by_category(expenses):
    totals = {}
    for expense in expenses:
        totals[expense.category] = totals.get(expense.category, 0) + expense.amount
    return totals`,
  },
  {
    id: "H9",
    m: 6,
    number: 9,
    title: "Clean up a CSV report",
    brief: "Parse a small CSV string into rows, skip bad amounts, and total the spending per category. Real data is never clean.",
    minutes: 35,
    difficulty: "Stretch",
    requirements: [
      "Parse with csv.DictReader",
      "Convert the amount column to float",
      "Skip rows whose amount is not a number",
      "Return a dict of category → total",
    ],
    starter: `import csv, io

raw = """category,amount
food,12.50
travel,40
food,7.50
broken,abc
"""

def totals(csv_text):
    return {}`,
    checks: [
      { name: "Totals are grouped by category", test: "r = totals(raw)\nassert r.get('food') == 20.0 and r.get('travel') == 40.0, r" },
      { name: "The broken row is skipped", test: "r = totals(raw)\nassert 'broken' not in r, r" },
      { name: "An empty CSV returns an empty dict", test: "assert totals('category,amount\\n') == {}, totals('category,amount\\n')" },
    ],
    hints: ["Wrap the float conversion in try/except ValueError and continue.", "DictReader gives each row as a dictionary keyed by the header."],
    rubric: [
      { criterion: "CSV parsed correctly", points: 4 },
      { criterion: "Bad row skipped gracefully", points: 4 },
      { criterion: "Totals accurate", points: 2 },
    ],
    solution: `import csv, io

raw = """category,amount
food,12.50
travel,40
food,7.50
broken,abc
"""

def totals(csv_text):
    result = {}
    for row in csv.DictReader(io.StringIO(csv_text)):
        try:
            amount = float(row["amount"])
        except (TypeError, ValueError):
            continue
        category = row["category"]
        result[category] = result.get(category, 0) + amount
    return result`,
  },
  {
    id: "H10",
    m: 8,
    number: 10,
    title: "Capstone: the study tracker core",
    brief: "Build the calculation layer of a real CLI study tracker. This is the same code you would ship, minus the menu.",
    minutes: 50,
    difficulty: "Stretch",
    requirements: [
      "total_minutes(sessions) sums the minutes",
      "average_minutes(sessions) returns 0 for no sessions",
      "best_day(sessions) returns the date with the most minutes, or an empty string",
      "Sessions are dictionaries with date and minutes",
    ],
    starter: `def total_minutes(sessions):
    return 0

def average_minutes(sessions):
    return 0.0

def best_day(sessions):
    return ""`,
    checks: [
      { name: "Total is correct", test: "s = [{'date': '2026-12-01', 'minutes': 25}, {'date': '2026-12-02', 'minutes': 40}]\nassert total_minutes(s) == 65, total_minutes(s)" },
      { name: "Average is correct and safe", test: "s = [{'date': '2026-12-01', 'minutes': 20}, {'date': '2026-12-02', 'minutes': 40}]\nassert average_minutes(s) == 30.0 and average_minutes([]) == 0.0, (average_minutes(s), average_minutes([]))" },
      { name: "Best day is found", test: "s = [{'date': '2026-12-01', 'minutes': 25}, {'date': '2026-12-02', 'minutes': 40}]\nassert best_day(s) == '2026-12-02', best_day(s)" },
      { name: "No sessions means no best day", test: "assert best_day([]) == '', best_day([])" },
    ],
    hints: ["sum(s['minutes'] for s in sessions) does the total.", "max(sessions, key=lambda s: s['minutes']) finds the best.", "Guard the empty list before dividing or taking a max."],
    rubric: [
      { criterion: "All four functions correct", points: 5 },
      { criterion: "Empty inputs handled", points: 3 },
      { criterion: "Readable helpers", points: 2 },
    ],
    solution: `def total_minutes(sessions):
    return sum(s["minutes"] for s in sessions)

def average_minutes(sessions):
    if not sessions:
        return 0.0
    return total_minutes(sessions) / len(sessions)

def best_day(sessions):
    if not sessions:
        return ""
    return max(sessions, key=lambda s: s["minutes"])["date"]`,
  },
];

export const HOMEWORK_BY_ID = new Map(HOMEWORK.map((item) => [item.id, item]));
