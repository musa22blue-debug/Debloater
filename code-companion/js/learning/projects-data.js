// Project-based learning — project briefs, real test cases and pure helpers.
// No DOM access here, so Node can import this file and unit-test every rule.
//
// Python projects run in the bundled local Python engine (js/runner.js) and are
// checked by running the learner's real code with real input and comparing the
// real stdout. Nothing in this file fakes a result.

export function normalizeOutput(text) {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n+$/g, "")
    .trim();
}

export function stdinFor(inputs = []) {
  const list = Array.isArray(inputs) ? inputs : [];
  if (!list.length) return "";
  return `${list.join("\n")}\n`;
}

export function checkOutput(actual, expect) {
  const out = normalizeOutput(actual);
  if (!expect || typeof expect !== "object") return false;
  const mode = expect.mode || "exact";
  if (mode === "exact") return out === normalizeOutput(expect.value);
  if (mode === "contains") {
    return out.toLowerCase().includes(String(expect.value ?? "").toLowerCase());
  }
  if (mode === "regex") {
    try {
      return new RegExp(String(expect.value ?? ""), expect.flags || "i").test(out);
    } catch {
      return false;
    }
  }
  return false;
}

/** Static checks attached to a Godot project (empty for checklist-only projects). */
export function staticChecksFor(project) {
  return Array.isArray(project?.staticChecks) ? project.staticChecks : [];
}

/** True when every static pattern check passed for the current code. */
export function staticChecksPassed(project, record = {}) {
  const checks = staticChecksFor(project);
  if (!checks.length) return true;
  if (!completionIsCurrent(record)) return false;
  if (record && record.lintOk === false) return false;
  const results = record?.tests || {};
  return checks.every((check) => results[check.id] === true);
}

/** All check ids a project stores: real Python tests or Godot static checks. */
export function checkIdsFor(project) {
  if (Array.isArray(project?.tests) && project.tests.length) return project.tests.map((test) => test.id);
  return staticChecksFor(project).map((check) => check.id);
}

/** Tests passed, from a map of test id -> boolean. */
export function testsPassed(project, testResults = {}) {
  const tests = project?.tests || [];
  if (!tests.length) {
    if (project?.runnable !== false) return false;
    const checks = staticChecksFor(project);
    if (!checks.length) return true;
    return checks.every((check) => testResults && testResults[check.id] === true);
  }
  return tests.every((test) => testResults && testResults[test.id] === true);
}

export function milestoneDone(project, milestone, record = {}, testResults = null) {
  const results = testResults || record?.tests || {};
  if (Array.isArray(milestone?.tests) && milestone.tests.length) {
    return milestone.tests.every((id) => results[id] === true);
  }
  return Boolean(record?.milestones && record.milestones[milestone?.id]);
}

export function isProjectComplete(project, record = {}, testResults = null) {
  if (!project) return false;
  const isGodot = project.runnable === false;
  if (project.runnable !== false && !completionIsCurrent(record)) return false;
  const results = testResults || record?.tests || {};
  const milestones = project.milestones || [];
  const allMilestones = milestones.length > 0
    && milestones.every((milestone) => milestoneDone(project, milestone, record, results));
  if (!allMilestones) return false;
  if (isGodot) {
    const checks = staticChecksFor(project);
    if (!checks.length) return true; // checklist-only Godot project (g-player)
    if (!completionIsCurrent(record)) return false;
    if (record && record.lintOk === false) return false;
    if (!hasCheckEvidence({ ...(record || {}), tests: results })) return false;
    return checks.every((check) => results[check.id] === true);
  }
  const tests = project.tests || [];
  if (!tests.length) return false;
  return tests.every((test) => results[test.id] === true);
}

export function projectProgress(project, record = {}, testResults = null) {
  const results = testResults || record?.tests || {};
  const checks = project?.runnable === false ? staticChecksFor(project) : [];
  const tests = project?.runnable === false ? checks : (project?.tests || []);
  const milestones = project?.milestones || [];
  const passed = tests.filter((test) => results[test.id] === true).length;
  const milestonesDone = milestones.filter((m) => milestoneDone(project, m, record, results)).length;
  const totalUnits = tests.length + milestones.length;
  const doneUnits = passed + milestonesDone;
  const completed = isProjectComplete(project, record, results);
  const started = Boolean(record && (
    record.startedAt
    || record.lastEdited
    || record.completed
    || Object.values(record.milestones || {}).some(Boolean)
    || Object.values(results).some(Boolean)
    || Number(record.attempts) > 0
  ));
  return {
    pct: totalUnits ? Math.min(100, Math.round((doneUnits / totalUnits) * 100)) : 0,
    testsPassed: passed,
    testsTotal: tests.length,
    milestonesDone,
    milestonesTotal: milestones.length,
    completed,
    started: started || completed,
  };
}

export function statusLabel(progress) {
  if (progress?.completed) return "Completed";
  if (progress?.started) return "In progress";
  return "Not started";
}

function stage(id, title, kind, summary, steps) {
  return { id, title, kind, summary, steps };
}

/** Build a real project.godot for a Godot 4.5 GL Compatibility project. */
function godotProjectFile(name, mainScene = "res://main.tscn") {
  return `; Engine configuration file.
config_version=5

[application]

config/name="${name}"
run/main_scene="${mainScene}"
config/features=PackedStringArray("4.5", "GL Compatibility")

[display]

window/size/viewport_width=1152
window/size/viewport_height=648
window/stretch/mode="canvas_items"

[rendering]

renderer/rendering_method="gl_compatibility"
renderer/rendering_method.mobile="gl_compatibility"
`;
}

function godotProject(spec) {
  const project = {
    id: spec.id,
    ladder: spec.ladder,
    lessonIds: spec.lessonIds,
    title: spec.title,
    subject: "Godot",
    kind: "godot",
    runnable: false,
    level: spec.level,
    minutes: spec.minutes,
    summary: spec.summary,
    why: spec.why,
    skills: spec.skills,
    prerequisites: spec.prerequisites || ["Godot 4.5 installed on your PC", "Finish the linked Godot lessons first"],
    youWillBuild: spec.youWillBuild,
    howToTest: spec.howToTest,
    success: spec.success,
    hints: spec.hints,
    stages: spec.stages,
    milestones: spec.milestones,
    starterCode: spec.starterCode,
    exampleCode: spec.exampleCode,
    files: spec.files,
    learnerFile: spec.learnerFile,
    tests: [],
  };
  if (Array.isArray(spec.staticChecks) && spec.staticChecks.length) project.staticChecks = spec.staticChecks;
  return project;
}

export const PROJECTS = [
  {
    id: "p-about",
    lessonIds: ["L01", "L03", "L05"],
    title: "First program: About me",
    subject: "Python",
    kind: "python",
    runnable: true,
    level: "Beginner",
    minutes: 15,
    summary: "Write a tiny program that stores your name and age in variables and prints two clear lines.",
    why: "Variables are labelled boxes for values. Once you can store a value and print it, every later project becomes easier.",
    skills: ["print()", "Variables", "Strings", "Numbers", "f-strings"],
    prerequisites: ["No prior code needed"],
    youWillBuild: [
      "A program with a name variable (text) and an age variable (a whole number).",
      "Two printed lines in the form Name: <name> and Age: <age>.",
    ],
    howToTest: "Press Run and check the two lines in the output. Then change the values and run again.",
    success: "The output prints one Name line and one Age line that match the values you chose.",
    hints: [
      "A string goes in quotes: name = \"Sam\". A number has no quotes: age = 14.",
      "An f-string puts a variable inside text: print(f\"Name: {name}\").",
      "Keep the labels exact: Name: and Age: with a capital letter and a colon.",
    ],
    stages: [
      stage("observe", "1. Observe the example", "observe",
        "Read the example and look for the two variables and the two print lines.",
        ["Find the line that stores the name.", "Find the line that stores the age.", "Notice that print(f\"...\") puts a value inside a sentence."]),
      stage("guided", "2. Guided build", "guided",
        "Build the program one line at a time, running after each step.",
        ["Create name and give it your name in quotes.", "Create age and give it a whole number.", "Print Name: with your name using an f-string.", "Print Age: with your age using an f-string.", "Run the code and check both lines."]),
      stage("complete", "3. Complete the code", "complete",
        "The starter has the plan in comments. Fill in the missing lines.",
        ["Replace each TODO with real Python.", "Use exactly two variables: name and age.", "Run the code. Fix any red error message and run again."]),
      stage("independent", "4. Build it on your own", "independent",
        "Start a fresh file and write the program from memory, then run the tests.",
        ["Open a new file or clear the editor.", "Write About me without looking at the example.", "Press Check my work to confirm the program meets the brief."]),
      stage("extension", "5. Make it yours", "extension",
        "Small changes that prove you understand the code.",
        ["Add a third line that prints your favourite subject.", "Store your favourite subject in a variable first.", "Print a sentence using all three variables."]),
    ],
    milestones: [
      { id: "m-name", title: "Prints the Name line", detail: "The output contains a line that starts with Name: and a value.", tests: ["t-name"] },
      { id: "m-age", title: "Prints the Age line", detail: "The output contains a line that starts with Age: and a number.", tests: ["t-age"] },
      { id: "m-explain", title: "I can explain my program", detail: "Self-check: I can point to each variable and say what value it holds." },
    ],
    starterCode: `# Project: About me
# TODO 1: make a variable called name and store your name (in quotes)
# TODO 2: make a variable called age and store your age (a whole number)
# TODO 3: print a line like this: Name: Sam
# TODO 4: print a line like this: Age: 14
# Hint: print(f"Name: {name}") puts a variable inside text.

`,
    exampleCode: `name = "Sam"
age = 14

print(f"Name: {name}")
print(f"Age: {age}")
`,
    tests: [
      { id: "t-name", label: "Prints the Name line", inputs: [], expect: { mode: "regex", value: "^Name: .+$", flags: "im" }, hint: "Print a line that starts with Name: followed by your name." },
      { id: "t-age", label: "Prints the Age line", inputs: [], expect: { mode: "regex", value: "^Age: \\d+$", flags: "im" }, hint: "Print a second line that starts with Age: followed by a whole number." },
      { id: "t-order", label: "Prints both lines in order", inputs: [], expect: { mode: "regex", value: "Name: [\\s\\S]*Age: \\d+" }, hint: "Print Name first and Age second." },
    ],
  },

  {
    id: "p-snack",
    lessonIds: ["L06", "L07", "L11"],
    title: "Snack budget calculator",
    subject: "Python",
    kind: "python",
    runnable: true,
    level: "Beginner",
    minutes: 20,
    summary: "Read two prices, add them, and show the total and the price per item with two decimal places.",
    why: "Real programs take input from a person, do maths with it, and print a clean answer. Money is a good place to start because rounding matters.",
    skills: ["input()", "float()", "Maths", "f-string formatting"],
    prerequisites: ["Variables and print"],
    youWillBuild: [
      "A program that asks for two prices with input().",
      "A Total: line with two decimal places.",
      "An Each: line that splits the total in half.",
    ],
    howToTest: "Run with two prices such as 3 and 2.5. The output should show Total: 5.50 and Each: 2.75.",
    success: "For any two prices the program prints Total and Each correctly, with exactly two decimal places.",
    hints: [
      "input() always gives text. Turn it into a number with float(input(...)).",
      "Add the two numbers to get the total, then divide the total by 2.",
      "Two decimal places in an f-string: f\"Total: {total:.2f}\".",
    ],
    stages: [
      stage("observe", "1. Observe the example", "observe",
        "Notice how each price is converted to a number before any maths happens.",
        ["Find the two input() calls.", "Find float(), which turns text into a decimal number.", "Find :.2f inside the f-strings."]),
      stage("guided", "2. Guided build", "guided",
        "Build the calculator step by step and run after each line.",
        ["Read the first price with float(input(\"First price: \")).", "Read the second price the same way.", "Add them: total = first + second.", "Split it: each = total / 2.", "Print Total: and Each: with :.2f formatting."]),
      stage("complete", "3. Complete the code", "complete",
        "The starter already reads the two prices. Add the maths and the prints.",
        ["Replace the TODO comments with real code.", "Show Total and Each with two decimal places.", "Press Check my work to test four cases, including zero."]),
      stage("independent", "4. Build it on your own", "independent",
        "Clear the editor and write the whole program again without the starter.",
        ["Ask for two prices.", "Print the total, each share, and the difference between the prices.", "Run your own cases and then the tests."]),
      stage("extension", "5. Make it yours", "extension",
        "Push the calculator further.",
        ["Ask how many people are sharing and print the price per person.", "Print the more expensive item.", "Round up to whole pounds or dollars when a total has decimals."]),
    ],
    milestones: [
      { id: "m-total", title: "Prints the correct total", detail: "Adds the two prices and prints Total with two decimals.", tests: ["t-total", "t-zero"] },
      { id: "m-each", title: "Prints the price per item", detail: "Divides the total by two and prints Each with two decimals.", tests: ["t-each"] },
      { id: "m-explain", title: "I can explain float() and :.2f", detail: "Self-check: I can say why float() is needed and what :.2f does." },
    ],
    starterCode: `# Project: Snack budget calculator
first = float(input("First price: "))
second = float(input("Second price: "))

# TODO 1: add the prices together and store the answer in total
# TODO 2: divide the total by 2 and store the answer in each
# TODO 3: print Total: and Each:, each with 2 decimal places
# Hint: f"Total: {total:.2f}"

`,
    exampleCode: `first = float(input("First price: "))
second = float(input("Second price: "))
total = first + second
each = total / 2

print(f"Total: {total:.2f}")
print(f"Each: {each:.2f}")
`,
    tests: [
      { id: "t-total", label: "Adds 3.0 and 2.5", inputs: ["3.0", "2.5"], expect: { mode: "regex", value: "Total:\\s*5\\.50(?!\\d)" }, hint: "Add the two prices and print Total with two decimals." },
      { id: "t-each", label: "Splits 10.00 and 4.00 into two", inputs: ["10", "4"], expect: { mode: "regex", value: "Each:\\s*7\\.00(?!\\d)" }, hint: "Divide the total by 2 and print Each." },
      { id: "t-total2", label: "Handles decimals like 1.25 and 2.10", inputs: ["1.25", "2.1"], expect: { mode: "regex", value: "Total:\\s*3\\.35(?!\\d)" }, hint: "float() handles decimals; check your :.2f formatting." },
      { id: "t-zero", label: "Handles zero prices", inputs: ["0", "0"], expect: { mode: "regex", value: "Total:\\s*0\\.00(?!\\d)[\\s\\S]*Each:\\s*0\\.00(?!\\d)" }, hint: "Zero should still print 0.00 for both lines." },
    ],
  },

  {
    id: "p-guess",
    lessonIds: ["L11", "L12", "L14", "L15"],
    title: "Number guessing game",
    subject: "Python",
    kind: "python",
    runnable: true,
    level: "Beginner",
    minutes: 30,
    summary: "A fixed secret number, a loop that keeps asking, and clear Higher, Lower or Correct replies.",
    why: "This is the classic first game. It combines input, conditions and a loop that stops at the right moment.",
    skills: ["while loops", "if / elif / else", "break", "int()"],
    prerequisites: ["Variables, input and if statements"],
    youWillBuild: [
      "A game with a secret number set to 7.",
      "A loop that asks Guess: until the player is right.",
      "The reply Higher when the guess is too low, Lower when it is too high, and Correct! when it matches.",
    ],
    howToTest: "Run with guesses 5, 9, 7 (one per line in the Input box). You should see Higher, then Lower, then Correct!.",
    success: "The loop keeps asking after a wrong guess and stops as soon as the guess equals the secret.",
    hints: [
      "Keep asking with while True: and stop with break when the guess is right.",
      "If guess < secret, the secret is higher, so print Higher.",
      "An int() call turns the typed text into a whole number so you can compare it with secret.",
    ],
    stages: [
      stage("observe", "1. Observe the example", "observe",
        "Follow one full run of the example in your head.",
        ["The secret is 7.", "A guess of 5 prints Higher.", "A guess of 9 prints Lower.", "A guess of 7 prints Correct! and breaks out of the loop."]),
      stage("guided", "2. Guided build", "guided",
        "Add the loop and the three branches one at a time.",
        ["Set secret = 7.", "Start while True:.", "Read a guess with int(input(\"Guess: \")).", "Add the if / elif / else branches for Higher, Lower and Correct!.", "break after printing Correct!.", "Run with 5, 9, 7 to test the loop."]),
      stage("complete", "3. Complete the code", "complete",
        "The starter reads one guess. Add the loop and the comparisons.",
        ["Wrap the input in while True:.", "Compare guess with secret in the right order.", "Stop the loop only when the guess is correct."]),
      stage("independent", "4. Build it on your own", "independent",
        "Clear the editor and write the game again with secret = 42.",
        ["Keep the same prompts and replies.", "Run with 50, 40, 42 and check the order of the replies.", "Then press Check my work."]),
      stage("extension", "5. Make it yours", "extension",
        "More ideas once the game works.",
        ["Count how many guesses the player used and print it at the end.", "Limit the player to five guesses and print Game over if they run out.", "Use import random and secret = random.randint(1, 20) for a new game each time."]),
    ],
    milestones: [
      { id: "m-branches", title: "Replies Higher, Lower and Correct!", detail: "All three branches print the right text for a guess.", tests: ["t-three", "t-right-first"] },
      { id: "m-stop", title: "Stops when the guess is correct", detail: "No extra replies are printed after the correct guess.", tests: ["t-no-extra"] },
      { id: "m-explain", title: "I can explain why break matters", detail: "Self-check: I can say what would happen without break." },
    ],
    starterCode: `# Project: Number guessing game
secret = 7
guess = int(input("Guess: "))

# TODO 1: wrap the input in a while True: loop so the player can guess again
# TODO 2: if guess < secret print Higher
# TODO 3: elif guess > secret print Lower
# TODO 4: else print Correct! and stop the loop with break

`,
    exampleCode: `secret = 7

while True:
    guess = int(input("Guess: "))
    if guess < secret:
        print("Higher")
    elif guess > secret:
        print("Lower")
    else:
        print("Correct!")
        break
`,
    tests: [
      { id: "t-three", label: "Gives Higher, Lower, then Correct!", inputs: ["5", "9", "7"], expect: { mode: "regex", value: "Higher[\\s\\S]*Lower[\\s\\S]*Correct" }, hint: "Check each branch and make sure the loop keeps asking." },
      { id: "t-right-first", label: "Works when the first guess is right", inputs: ["7"], expect: { mode: "regex", value: "Correct" }, hint: "A guess of 7 should print Correct! straight away." },
      { id: "t-no-extra", label: "Stops after a correct guess", inputs: ["3", "7"], expect: { mode: "regex", value: "^(?![\\s\\S]*Lower)[\\s\\S]*Correct" }, hint: "When the guess is below the secret, only Higher should print, then stop on 7." },
    ],
  },

  {
    id: "p-calc",
    lessonIds: ["L06", "L12", "L25"],
    title: "Calculator with functions",
    subject: "Python",
    kind: "python",
    runnable: true,
    level: "Intermediate",
    minutes: 35,
    summary: "Write one function that handles +, -, * and /, rejects unknown operators and refuses to divide by zero.",
    why: "Functions keep logic in one place you can test. A calculator is a natural place to practise clear conditions and edge cases.",
    skills: ["Functions", "if / elif / else", "Return values", "Edge cases", "String checks"],
    prerequisites: ["Variables, input, conditions"],
    youWillBuild: [
      "A calculate(a, op, b) function that returns the answer.",
      "The text Cannot divide by zero when b is 0 and the operator is /.",
      "The text Unknown operator for anything other than +, -, * or /.",
    ],
    howToTest: "Run with 8, +, 2 to see 10. Try 5, /, 0 and 5, %, 2 to see the error replies.",
    success: "Every operator works, division by zero returns the error text, and unknown operators are rejected without crashing.",
    hints: [
      "Use separate if blocks inside calculate for each operator: if op == \"+\": return a + b.",
      "Check for division by zero inside the / branch before dividing.",
      "Return the error text as a string, then print it when the result is a string.",
    ],
    stages: [
      stage("observe", "1. Observe the example", "observe",
        "See how calculate returns either a number or a message.",
        ["Find the four operator branches.", "Find the early return for division by zero.", "Find the final return that catches unknown operators."]),
      stage("guided", "2. Guided build", "guided",
        "Complete the function one branch at a time.",
        ["Write the + branch and return a + b.", "Add -, * and / branches the same way.", "Inside /, return Cannot divide by zero when b == 0.", "Add the final return Unknown operator.", "Run the finished program with 8, +, 2."]),
      stage("complete", "3. Complete the code", "complete",
        "The starter already calls your function. Replace the placeholder inside calculate.",
        ["Remove the placeholder return 0.", "Add the four operator branches.", "Add the two error cases.", "Press Check my work to run all six tests."]),
      stage("independent", "4. Build it on your own", "independent",
        "Clear the editor and write the calculator again by hand.",
        ["Keep the same function name and signature: calculate(a, op, b).", "Keep the same prompts for the two numbers and the operator.", "Test with your own cases, then run Check my work."]),
      stage("extension", "5. Make it yours", "extension",
        "Make the calculator more useful.",
        ["Add a % operator for remainder, but still reject % with zero.", "Add ** for power.", "Let the user repeat calculations until they type quit."]),
    ],
    milestones: [
      { id: "m-basic", title: "All four operators work", detail: "+, -, * and / return the right answers.", tests: ["t-add", "t-sub", "t-mul", "t-div"] },
      { id: "m-errors", title: "Handles bad input honestly", detail: "Division by zero and unknown operators return clear messages.", tests: ["t-divzero", "t-unknown"] },
      { id: "m-explain", title: "I can explain return vs print", detail: "Self-check: I can say why calculate returns a value instead of printing it." },
    ],
    starterCode: `def calculate(a, op, b):
    # TODO 1: handle +, -, * and /
    # TODO 2: for / with b == 0, return "Cannot divide by zero"
    # TODO 3: for any other operator, return "Unknown operator"
    return 0


first = float(input("First number: "))
op = input("Operator (+ - * /): ").strip()
second = float(input("Second number: "))
result = calculate(first, op, second)
if isinstance(result, str):
    print(result)
else:
    print(f"{result:g}")
`,
    exampleCode: `def calculate(a, op, b):
    if op == "+":
        return a + b
    if op == "-":
        return a - b
    if op == "*":
        return a * b
    if op == "/":
        if b == 0:
            return "Cannot divide by zero"
        return a / b
    return "Unknown operator"


first = float(input("First number: "))
op = input("Operator (+ - * /): ").strip()
second = float(input("Second number: "))
result = calculate(first, op, second)
if isinstance(result, str):
    print(result)
else:
    print(f"{result:g}")
`,
    tests: [
      { id: "t-add", label: "Adds 8 + 2", inputs: ["8", "+", "2"], expect: { mode: "regex", value: "\\b10(?:\\.0)?\\b" }, hint: "The + branch should return a + b." },
      { id: "t-sub", label: "Subtracts 10 - 3", inputs: ["10", "-", "3"], expect: { mode: "regex", value: "\\b7(?:\\.0)?\\b" }, hint: "The - branch should return a - b." },
      { id: "t-mul", label: "Multiplies 7 * 6", inputs: ["7", "*", "6"], expect: { mode: "regex", value: "\\b42(?:\\.0)?\\b" }, hint: "The * branch should return a * b." },
      { id: "t-div", label: "Divides 9 / 2", inputs: ["9", "/", "2"], expect: { mode: "regex", value: "\\b4\\.5\\b" }, hint: "Use / so the answer keeps the decimal part." },
      { id: "t-divzero", label: "Refuses to divide by zero", inputs: ["5", "/", "0"], expect: { mode: "contains", value: "Cannot divide by zero" }, hint: "Return the exact text Cannot divide by zero when b == 0." },
      { id: "t-unknown", label: "Rejects an unknown operator", inputs: ["5", "%", "2"], expect: { mode: "contains", value: "Unknown operator" }, hint: "Return Unknown operator as the final fallback." },
    ],
  },

  {
    id: "p-times",
    lessonIds: ["L14", "L15", "L25"],
    title: "Times-table practice",
    subject: "Python",
    kind: "python",
    runnable: true,
    level: "Beginner",
    minutes: 20,
    summary: "Ask for a number and print its times table from 1 to 5 in a neat format.",
    why: "A loop repeats one line of code with a changing value. Times tables show that pattern clearly.",
    skills: ["for loops", "range()", "f-strings", "int()"],
    prerequisites: ["Variables, input, print"],
    youWillBuild: [
      "A program that asks Table for: and reads a whole number.",
      "Five printed lines like 3 x 1 = 3 up to 3 x 5 = 15.",
    ],
    howToTest: "Run with 3. You should see 3 x 1 = 3 through 3 x 5 = 15 and nothing after that.",
    success: "For any number, the program prints exactly five correct lines from 1 to 5.",
    hints: [
      "for step in range(1, 6): gives 1, 2, 3, 4, 5.",
      "Inside the loop, print(f\"{number} x {step} = {number * step}\").",
      "range(1, 6) stops before 6, so you get five lines, not six.",
    ],
    stages: [
      stage("observe", "1. Observe the example", "observe",
        "See how one print line inside a loop produces five outputs.",
        ["Find range(1, 6).", "Notice the loop variable step changes on every pass.", "Check that the printed answer is number * step."]),
      stage("guided", "2. Guided build", "guided",
        "Build the loop and check the first line.",
        ["Read number with int(input(\"Table for: \")).", "Write for step in range(1, 6):.", "Indent one print line inside the loop.", "Run with 3 and count the lines."]),
      stage("complete", "3. Complete the code", "complete",
        "The starter reads the number. Replace print(\"TODO\") with the loop.",
        ["Add the for loop.", "Use the exact format number x step = answer.", "Run Check my work to test two tables and the line count."]),
      stage("independent", "4. Build it on your own", "independent",
        "Clear the editor and write the program again for tables up to 10.",
        ["Ask for the number.", "Print lines from 1 to 10 instead of 1 to 5.", "Try it with 1, 7 and 12."]),
      stage("extension", "5. Make it yours", "extension",
        "Extra practice with loops.",
        ["Ask how high the table should go and use that number in range().", "Skip the line where step is even.", "Print the table backwards from 5 down to 1."]),
    ],
    milestones: [
      { id: "m-loop", title: "Uses a loop for the five lines", detail: "The table shows 1 through 5 with the right answers.", tests: ["t-three", "t-seven"] },
      { id: "m-stop", title: "Stops at five rows", detail: "The output does not include a sixth row.", tests: ["t-stop"] },
      { id: "m-explain", title: "I can explain range(1, 6)", detail: "Self-check: I can say why 6 is not printed." },
    ],
    starterCode: `# Project: Times-table practice
number = int(input("Table for: "))

# TODO: loop step from 1 to 5 and print lines like: 3 x 1 = 3
# Hint: for step in range(1, 6):
print("TODO")
`,
    exampleCode: `number = int(input("Table for: "))

for step in range(1, 6):
    print(f"{number} x {step} = {number * step}")
`,
    tests: [
      { id: "t-three", label: "Prints the 3 table rows 1 to 5", inputs: ["3"], expect: { mode: "regex", value: "3\\s*x\\s*1\\s*=\\s*3[\\s\\S]*3\\s*x\\s*5\\s*=\\s*15" }, hint: "Print each line as number x step = answer for step 1 to 5." },
      { id: "t-seven", label: "Prints 7 x 4 = 28", inputs: ["7"], expect: { mode: "regex", value: "7\\s*x\\s*4\\s*=\\s*28" }, hint: "Multiply the two values: number * step." },
      { id: "t-stop", label: "Prints exactly five rows", inputs: ["2"], expect: { mode: "regex", value: "^(?![\\s\\S]*2\\s*x\\s*6\\s*=)[\\s\\S]*2\\s*x\\s*5\\s*=\\s*10" }, hint: "range(1, 6) stops at 5, so no sixth row should appear." },
    ],
  },

  {
    id: "p-tasks",
    lessonIds: ["L11", "L14", "L18"],
    title: "Task list",
    subject: "Python",
    kind: "python",
    runnable: true,
    level: "Intermediate",
    minutes: 30,
    summary: "Collect tasks until the user enters an empty line, then print a numbered list or a friendly empty message.",
    why: "Lists hold many values in order. Collecting input into a list and printing it back is the base of every to-do app.",
    skills: ["Lists", "append()", "while loops", "enumerate()", "Empty input"],
    prerequisites: ["Loops, input, conditions"],
    youWillBuild: [
      "A loop that reads tasks until the line is blank.",
      "The message No tasks yet. when nothing was entered.",
      "A numbered list such as 1. Buy milk.",
    ],
    howToTest: "Run with input lines Buy milk, Read chapter, then one empty line. You should see a numbered list with two items.",
    success: "Tasks appear in order with numbers, and an empty session prints No tasks yet.",
    hints: [
      "Read with task = input(\"Task (blank to finish): \").strip().",
      "if not task: break stops the loop on an empty line.",
      "enumerate(tasks, start=1) gives you both the number and the task.",
    ],
    stages: [
      stage("observe", "1. Observe the example", "observe",
        "Follow how the list grows and how the loop ends.",
        ["Find tasks = [].", "Find the blank-line check that breaks the loop.", "Find enumerate(..., start=1) used for numbering."]),
      stage("guided", "2. Guided build", "guided",
        "Collect the tasks first, then print them.",
        ["Create an empty list called tasks.", "Loop with input() and stop on an empty line.", "append() each task to the list.", "After the loop, print No tasks yet. if the list is empty.", "Otherwise print each task with its number."]),
      stage("complete", "3. Complete the code", "complete",
        "The starter prints TODO. Replace it with the real collection loop and output.",
        ["Collect tasks until an empty line.", "Print the empty-list message when needed.", "Print the numbered list.", "Run Check my work to test four cases."]),
      stage("independent", "4. Build it on your own", "independent",
        "Clear the editor and build it again with a small change.",
        ["Keep the same prompts and output format.", "Store tasks in reverse order if you want, but print them in the order entered.", "Test with one task, three tasks and no tasks."]),
      stage("extension", "5. Make it yours", "extension",
        "Turn the list into a small tool.",
        ["Add a command remove 2 that deletes task 2.", "Print the total number of tasks at the bottom.", "Save the tasks to a string with \"; \".join(tasks) and print it."]),
    ],
    milestones: [
      { id: "m-collect", title: "Collects tasks until a blank line", detail: "Each entered task appears in the final numbered list.", tests: ["t-two", "t-one"] },
      { id: "m-empty", title: "Handles an empty list", detail: "Prints No tasks yet. when the first line is blank.", tests: ["t-empty"] },
      { id: "m-number", title: "Numbers tasks in order", detail: "Tasks are numbered 1, 2, 3 in the order entered.", tests: ["t-three"] },
      { id: "m-explain", title: "I can explain append()", detail: "Self-check: I can say what tasks.append(task) does." },
    ],
    starterCode: `tasks = []

# TODO 1: keep asking with input("Task (blank to finish): ") until a blank line
# TODO 2: append each task to tasks
# TODO 3: if tasks is empty, print "No tasks yet."
# TODO 4: otherwise print each task as "1. task"
# Hint: for number, task in enumerate(tasks, start=1):
print("TODO")
`,
    exampleCode: `tasks = []

while True:
    task = input("Task (blank to finish): ").strip()
    if not task:
        break
    tasks.append(task)

if not tasks:
    print("No tasks yet.")
else:
    for number, task in enumerate(tasks, start=1):
        print(f"{number}. {task}")
`,
    tests: [
      { id: "t-two", label: "Lists two tasks", inputs: ["Buy milk", "Read chapter", ""], expect: { mode: "regex", value: "1\\.\\s*Buy milk[\\s\\S]*2\\.\\s*Read chapter" }, hint: "Number each task starting at 1: 1. Buy milk, 2. Read chapter." },
      { id: "t-one", label: "Lists one task", inputs: ["Walk the dog", ""], expect: { mode: "regex", value: "(?:^|[\\s\\S])1\\.\\s*Walk the dog" }, hint: "One task should print as 1. Walk the dog." },
      { id: "t-empty", label: "Shows the empty message", inputs: [""], expect: { mode: "contains", value: "No tasks yet" }, hint: "Print No tasks yet. when the list is empty." },
      { id: "t-three", label: "Keeps the order of three tasks", inputs: ["A", "B", "C", ""], expect: { mode: "regex", value: "1\\.\\s*A[\\s\\S]*2\\.\\s*B[\\s\\S]*3\\.\\s*C" }, hint: "append() keeps the order the tasks were entered." },
    ],
  },

  {
    id: "p-words",
    lessonIds: ["L07", "L08", "L22"],
    title: "Word counter",
    subject: "Python",
    kind: "python",
    runnable: true,
    level: "Intermediate",
    minutes: 30,
    summary: "Read one line of text, count how often each word appears, and print the total and an alphabetical breakdown.",
    why: "Dictionaries map a key to a count. Counting words is a real task used in search, reading levels and text tools.",
    skills: ["Dictionaries", "split()", "lower()", "sorted()", "Loops"],
    prerequisites: ["Lists, loops, strings"],
    youWillBuild: [
      "A program that reads one line of text.",
      "A dictionary that counts each word (ignoring capital letters).",
      "A Total words: line followed by word: count lines in alphabetical order.",
    ],
    howToTest: "Run with the line the cat and the hat the. Expect Total words: 6, then the: 3, and: 1, cat: 1, hat: 1.",
    success: "Counts are right for any sentence, capitals are ignored, and an empty line prints Total words: 0.",
    hints: [
      "words = text.lower().split() gives a list of lowercase words.",
      "counts[word] = counts.get(word, 0) + 1 adds one to the count for a word.",
      "sorted(counts) gives the words in alphabetical order so the output is predictable.",
    ],
    stages: [
      stage("observe", "1. Observe the example", "observe",
        "See how the dictionary is built and printed.",
        ["Find where the text is turned into a list of words.", "Find the counts.get(word, 0) + 1 pattern.", "Find where sorted() is used before printing."]),
      stage("guided", "2. Guided build", "guided",
        "Build the counter one step at a time.",
        ["Read one line with input(\"Text: \").", "Split it into lowercase words.", "Loop over the words and update the dictionary.", "Print Total words: followed by the word count.", "Print each word and count in alphabetical order."]),
      stage("complete", "3. Complete the code", "complete",
        "The starter reads the text. Add the counting and printing.",
        ["Replace print(\"TODO\") with the dictionary loop and prints.", "Use the exact labels Total words:, then word: count.", "Run Check my work to test three sentences."]),
      stage("independent", "4. Build it on your own", "independent",
        "Clear the editor and write it again from memory.",
        ["Keep the same prompt and output format.", "Test with repeated words and capital letters.", "Compare with the example."]),
      stage("extension", "5. Make it yours", "extension",
        "Useful next steps.",
        ["Print the most common word first.", "Ignore punctuation like commas and full stops.", "Count how many different words were used."]),
    ],
    milestones: [
      { id: "m-total", title: "Prints the total word count", detail: "Total words matches the number of words entered.", tests: ["t-total", "t-empty"] },
      { id: "m-counts", title: "Counts repeated words", detail: "Repeated words get the right count, ignoring capital letters.", tests: ["t-repeat", "t-case"] },
      { id: "m-explain", title: "I can explain the dictionary pattern", detail: "Self-check: I can say why we use counts.get(word, 0) + 1." },
    ],
    starterCode: `text = input("Text: ")

# TODO 1: split the text into lowercase words with text.lower().split()
# TODO 2: count each word in a dictionary
# TODO 3: print "Total words: " and the number of words
# TODO 4: print each word and its count in alphabetical order
# Hint: for word in sorted(counts):
print("TODO")
`,
    exampleCode: `text = input("Text: ")
words = text.lower().split()
counts = {}

for word in words:
    counts[word] = counts.get(word, 0) + 1

print(f"Total words: {len(words)}")
for word in sorted(counts):
    print(f"{word}: {counts[word]}")
`,
    tests: [
      { id: "t-total", label: "Counts six words in a sentence", inputs: ["the cat and the hat the"], expect: { mode: "regex", value: "Total words:\\s*6(?!\\d)" }, hint: "Count the words in the list and print Total words: followed by the count." },
      { id: "t-repeat", label: "Counts the repeated word three times", inputs: ["the cat and the hat the"], expect: { mode: "regex", value: "(?:^|[\\s\\S])the:\\s*3(?!\\d)" }, hint: "Add one to the count for every time the word appears." },
      { id: "t-case", label: "Ignores capital letters", inputs: ["One two two three"], expect: { mode: "regex", value: "Total words:\\s*4(?!\\d)[\\s\\S]*one:\\s*1(?!\\d)[\\s\\S]*two:\\s*2(?!\\d)" }, hint: "Use text.lower() before splitting. Print one and two in alphabetical order." },
      { id: "t-empty", label: "Handles an empty line", inputs: [""], expect: { mode: "regex", value: "Total words:\\s*0(?!\\d)" }, hint: "An empty line has zero words. Print Total words: 0." },
    ],
  },

  {
    id: "g-player",
    ladder: 5,
    lessonIds: ["G30", "G31", "G32", "G05", "G06", "G07", "G08", "G09"],
    title: "Player on a platform",
    subject: "Godot",
    kind: "godot",
    runnable: false,
    level: "Beginner",
    minutes: 40,
    summary: "Build a small Godot 4 scene with a CharacterBody2D player that moves left and right on a solid floor.",
    why: "Movement is the first thing every game needs. This guided project turns the Godot track lessons into one small playable scene.",
    skills: ["Godot scenes", "CharacterBody2D", "Collision shapes", "GDScript", "move_and_slide()"],
    prerequisites: ["Godot track lessons 1 to 4", "Godot 4 installed on your PC"],
    youWillBuild: [
      "A new Godot 4 project with one 2D scene.",
      "A Player node (CharacterBody2D) with a Sprite2D, a CollisionShape2D and a script.",
      "A Floor node (StaticBody2D) with a CollisionShape2D.",
      "A scene that runs with F6 where the player moves left and right and stays on the floor.",
    ],
    howToTest: "Godot cannot run inside this workspace. Open your project on your PC, press F6, and hold the left and right arrow keys.",
    success: "The scene runs, the player moves left and right with the arrow keys, and it does not fall through the floor.",
    hints: [
      "CharacterBody2D needs both a CollisionShape2D and a Sprite2D before it can be seen or collide.",
      "For a flat floor, set the floor's CollisionShape2D shape to a RectangleShape2D and make it wide.",
      "Input.get_axis(\"ui_left\", \"ui_right\") returns -1, 0 or 1 using the built-in arrow keys.",
    ],
    stages: [
      stage("observe", "1. Observe the script", "observe",
        "Read the example script and see what each part does.",
        ["extends CharacterBody2D means the script drives a physics body.", "speed is an exported variable you can change in the Inspector.", "Input.get_axis gives a direction of -1, 0 or 1.", "move_and_slide() moves the body and stops it at solid shapes."]),
      stage("guided", "2. Guided build in Godot", "guided",
        "Build the scene on your PC with Godot 4 open.",
        ["Create a new 2D project called player-on-a-platform.", "Add a CharacterBody2D node and rename it Player.", "Add a Sprite2D and a CollisionShape2D as children of Player. Give both a shape or texture so you can see and collide with the player.", "Attach the starter script to Player.", "Add a StaticBody2D named Floor with a wide RectangleShape2D in its CollisionShape2D, placed under the player.", "Press F6 to run the scene."]),
      stage("complete", "3. Complete the script", "complete",
        "The starter script has TODOs. Fill them in inside Godot's script editor.",
        ["Add the @export speed line.", "Read direction with Input.get_axis.", "Set velocity.x to direction * speed.", "Call move_and_slide().", "Run the scene and test the arrow keys."]),
      stage("independent", "4. Build it on your own", "independent",
        "Make a second scene from scratch without looking at the example.",
        ["Create a new scene with a player and a floor.", "Write the script from memory.", "Add a second platform above the floor and check the player lands on it."]),
      stage("extension", "5. Make it yours", "extension",
        "Optional upgrades once movement works.",
        ["Add a jump with Input.is_action_just_pressed(\"ui_accept\").", "Add gravity so the player falls onto the floor.", "Add a Camera2D that follows the player.", "Add a collectible coin that disappears when the player touches it."]),
    ],
    milestones: [
      { id: "gm-scene", title: "Player and Floor nodes exist", detail: "Self-check: the scene has a CharacterBody2D named Player (with Sprite2D and CollisionShape2D) and a StaticBody2D named Floor." },
      { id: "gm-script", title: "Script uses move_and_slide()", detail: "Self-check: the script sets velocity.x from Input.get_axis and calls move_and_slide()." },
      { id: "gm-run", title: "I ran the scene and saw it work", detail: "Self-check: I pressed F6 in Godot on my PC, moved the player left and right with the arrow keys, and it stayed on the floor." },
    ],
    starterCode: `extends CharacterBody2D

# TODO 1: add an exported speed variable (for example 220.0)
# TODO 2: in _physics_process, read the arrow keys with Input.get_axis("ui_left", "ui_right")
# TODO 3: set velocity.x to direction * speed
# TODO 4: call move_and_slide()
`,
    exampleCode: `extends CharacterBody2D

@export var speed: float = 220.0

func _physics_process(_delta: float) -> void:
	var direction := Input.get_axis("ui_left", "ui_right")
	velocity.x = direction * speed
	move_and_slide()
`,
    learnerFile: "player.gd",
    files: [
      { path: "project.godot", content: godotProjectFile("Player on a Platform", "res://player.tscn") },
      { path: "player.gd", content: `extends CharacterBody2D

@export var speed: float = 220.0

func _physics_process(_delta: float) -> void:
	var direction := Input.get_axis("ui_left", "ui_right")
	velocity.x = direction * speed
	move_and_slide()
` },
      { path: "player.tscn", content: `[gd_scene load_steps=4 format=3]

[ext_resource type="Script" path="res://player.gd" id="1_player"]
[sub_resource type="RectangleShape2D" id="RectangleShape2D_player"]
size = Vector2(32, 48)
[sub_resource type="RectangleShape2D" id="RectangleShape2D_floor"]
size = Vector2(1000, 40)

[node name="Main" type="Node2D"]

[node name="Player" type="CharacterBody2D" parent="."]
position = Vector2(200, 420)
script = ExtResource("1_player")

[node name="CollisionShape2D" type="CollisionShape2D" parent="Player"]
shape = SubResource("RectangleShape2D_player")

[node name="Body" type="Polygon2D" parent="Player"]
polygon = PackedVector2Array(-16, -24, 16, -24, 16, 24, -16, 24)
color = Color(0.25, 0.6, 0.95, 1)

[node name="Floor" type="StaticBody2D" parent="."]
position = Vector2(576, 560)

[node name="CollisionShape2D" type="CollisionShape2D" parent="Floor"]
shape = SubResource("RectangleShape2D_floor")

[node name="Body" type="Polygon2D" parent="Floor"]
polygon = PackedVector2Array(-500, -20, 500, -20, 500, 20, -500, 20)
color = Color(0.35, 0.4, 0.42, 1)
` },
    ],
    tests: [],
  },
  godotProject({
    id: "g-first-scene", ladder: 1, lessonIds: ["G16", "G01", "G18", "G19", "G02", "G17"],
    title: "My First Godot Scene", level: "Beginner", minutes: 25,
    summary: "Create a real Godot 4 project with one saved scene, a title label and a script that prints a message when the scene runs.",
    why: "Every game starts as a scene you can open and run. This project makes the editor feel familiar before you write bigger scripts.",
    skills: ["Godot editor", "Scenes and nodes", "Inspector properties", "Saving scenes", "GDScript _ready()"],
    youWillBuild: [
      "A working project folder with project.godot, main.tscn and main.gd.",
      "A Label node whose text is set by your script when the scene starts.",
      "A scene that runs with F6 and prints a line in the Output panel.",
    ],
    howToTest: "Godot cannot run inside this workspace. Download the project pack, unzip it, open project.godot in Godot 4.5, press F6 to run main.tscn and read the Output panel.",
    success: "The scene opens, the label shows your own title, and the Output panel shows your printed line.",
    hints: [
      "In the Scene panel, select Title and look at the Inspector to find its Text property.",
      "A script on the root Node2D reaches its child with $Title.",
      "If the Output panel is hidden, open it from the bottom panel tabs after pressing F6.",
    ],
    stages: [
      stage("observe", "1. Observe the project files", "observe", "Look at the three files in a real Godot project and see what each one does.",
        ["project.godot stores the project name and the main scene.", "main.tscn lists the nodes: Main and its child Title.", "main.gd is attached to Main and runs _ready() when the scene starts."]),
      stage("guided", "2. Open it in Godot", "guided", "Open the downloaded project on your PC and change one property by hand.",
        ["Unzip the project pack and open project.godot in Godot 4.5.", "Select Title in the Scene panel and edit its Text property in the Inspector.", "Press F6, check the label, then stop the scene with F7 or the Stop button."]),
      stage("complete", "3. Complete the script", "complete", "Fill the TODO comments in main.gd inside Godot's script editor.",
        ["Add a _ready() function.", "Set $Title.text to a title you choose.", "Add print(\"Scene ready\") and press F6 to see it in Output."]),
      stage("independent", "4. Make it from memory", "independent", "Create a second new project without the pack and rebuild the same scene.",
        ["Create a new 2D project, add a Node2D root and a Label child.", "Attach a script and set the label from _ready().", "Save the scene and run it with F6."]),
      stage("extension", "5. Make it yours", "extension", "Optional upgrades once the scene runs.",
        ["Add a ColorRect behind the title.", "Change the window size in Project Settings.", "Print two lines: one from _ready() and one from a helper function."]),
    ],
    milestones: [
      { id: "gm-open", title: "Project opens in Godot 4.5", detail: "Self-check: I opened project.godot and saw Main and Title in the Scene panel." },
      { id: "gm-edit", title: "I changed the label and saved", detail: "Self-check: I edited Title in the Inspector and saved the scene." },
      { id: "gm-run", title: "F6 shows my title and prints a line", detail: "Self-check: I pressed F6 in Godot, saw my title text, and read 'Scene ready' in Output." },
    ],
    starterCode: `extends Node2D

# TODO 1: make a _ready() function.
# TODO 2: set $Title.text to your own title.
# TODO 3: print("Scene ready") so a line appears in Output.
`,
    exampleCode: `extends Node2D

func _ready() -> void:
	$Title.text = "Welcome to my first scene"
	print("Scene ready")
`,
    learnerFile: "main.gd",
    staticChecks: [
      { id: "ext", label: "Script extends Node2D", pattern: "extends\\s+Node2D", hint: "The script on Main must start with extends Node2D." },
      { id: "ready", label: "Has a _ready() function", pattern: "func\\s+_ready\\s*\\(", hint: "Add func _ready() -> void: and indent its body with a tab." },
      { id: "label", label: "Sets the Title label text", pattern: "\\$Title\\.text\\s*=", hint: "Use $Title.text = \"My title\" inside _ready()." },
      { id: "print", label: "Prints a message", pattern: "print\\s*\\(", hint: "Add print(\"Scene ready\") so Output shows a line." },
    ],
    files: [
      { path: "project.godot", content: godotProjectFile("My First Scene") },
      { path: "main.gd", content: `extends Node2D

# TODO 1: make a _ready() function.
# TODO 2: set $Title.text to your own title.
# TODO 3: print("Scene ready") so a line appears in Output.
` },
      { path: "main.tscn", content: `[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://main.gd" id="1_main"]

[node name="Main" type="Node2D"]
script = ExtResource("1_main")

[node name="Title" type="Label" parent="."]
unique_name_in_owner = true
offset_left = 40.0
offset_top = 30.0
offset_right = 640.0
offset_bottom = 80.0
text = "Change me in the Inspector"
` },
    ],
  }),

  godotProject({
    id: "g-hello-script", ladder: 2, lessonIds: ["G03", "G22"],
    title: "Hello, GDScript", level: "Beginner", minutes: 20,
    summary: "Attach a script to a node, store player values in variables, print them and call your own function.",
    why: "A first script proves you can attach code to a node, run it and read the output. These are the basics every later lesson uses.",
    skills: ["Attaching scripts", "extends", "print()", "Variables", "Calling functions"],
    youWillBuild: [
      "A script attached to a Node2D that prints a greeting.",
      "Variables for a player name and health.",
      "A helper function that prints health when called.",
    ],
    howToTest: "Godot cannot run inside this workspace. Open the project pack in Godot 4.5, press F6, and read the Output panel. Then change a variable and run again.",
    success: "Output prints the greeting, the player name, and the health value you set.",
    hints: [
      "Strings go in double quotes and whole numbers have no quotes.",
      "print() can take several values separated by commas.",
      "Indent the body of a function with one tab. Do not mix spaces and tabs.",
    ],
    stages: [
      stage("observe", "1. Read the script line by line", "observe", "See how extends, variables and functions fit together.",
        ["extends Node2D tells Godot which node type this script drives.", "var player_name: String = \"Alex\" stores text.", "print() writes values to the Output panel."]),
      stage("guided", "2. Run the starter in Godot", "guided", "Open the project and run it before you change anything.",
        ["Unzip the pack and open project.godot in Godot 4.5.", "Select Main and check that hello.gd is attached in the Inspector.", "Press F6 and look at the Output panel."]),
      stage("complete", "3. Fill the TODOs", "complete", "Complete hello.gd so it prints your own values.",
        ["Add a player_name and a health variable.", "Print both values inside _ready().", "Call print_health(health) and check the extra line."]),
      stage("independent", "4. Write it again", "independent", "Make a new script called first_script.gd attached to a Node.",
        ["Print a greeting from _ready().", "Create two variables for score and lives.", "Print them with one print() call separated by commas."]),
      stage("extension", "5. Extend it", "extension", "Optional additions when the basics feel easy.",
        ["Add a function that prints a welcome message with a parameter.", "Change health and run again to see the new output.", "Use %d or %s to format a message."]),
    ],
    milestones: [
      { id: "gm-script", title: "Script is attached and runs", detail: "Self-check: I pressed F6 and saw output from hello.gd." },
      { id: "gm-vars", title: "Variables hold player values", detail: "Self-check: my script declares a name and a health variable with clear names." },
      { id: "gm-func", title: "My function runs", detail: "Self-check: I called my own function from _ready() and saw its printed line." },
    ],
    starterCode: `extends Node2D

# TODO 1: add a player_name variable and a health variable.
# TODO 2: print both values inside _ready().
# TODO 3: call print_health(health) from _ready().
`,
    exampleCode: `extends Node2D

func _ready() -> void:
	var player_name: String = "Alex"
	var health: int = 100
	print("Hello, ", player_name)
	print("Health: ", health)
	print_health(health)

func print_health(value: int) -> void:
	print("Health is ", value)
`,
    learnerFile: "hello.gd",
    staticChecks: [
      { id: "ext", label: "Script extends Node or Node2D", pattern: "extends\\s+(Node|Node2D)", hint: "Start the script with extends Node2D (or extends Node)." },
      { id: "ready", label: "Has a _ready() function", pattern: "func\\s+_ready\\s*\\(", hint: "Add func _ready() -> void: and indent the body with a tab." },
      { id: "vars", label: "Declares at least two variables", pattern: "var\\s+\\w+[^\\n]*\\n[\\s\\S]*var\\s+\\w+", hint: "Create two variables with var, for example player_name and health." },
      { id: "print", label: "Prints a message", pattern: "print\\s*\\(", hint: "Use print(...) to write to the Output panel." },
      { id: "helper", label: "Defines and calls your own function", pattern: "func\\s+(?!_ready)\\w+\\s*\\([^)]*\\)[\\s\\S]*\\n[\\s\\S]*\\w+\\s*\\(", hint: "Write a helper function such as print_health(value) and call it." },
    ],
    files: [
      { path: "project.godot", content: godotProjectFile("Hello GDScript") },
      { path: "hello.gd", content: `extends Node2D

# TODO 1: add a player_name variable and a health variable.
# TODO 2: print both values inside _ready().
# TODO 3: call print_health(health) from _ready().
` },
      { path: "main.tscn", content: `[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://hello.gd" id="1_hello"]

[node name="Main" type="Node2D"]
script = ExtResource("1_hello")
` },
    ],
  }),

  godotProject({
    id: "g-player-stats", ladder: 3, lessonIds: ["G20", "G04", "G21", "G23", "G24", "G25", "G26", "G27", "G28", "G29"],
    title: "Player Statistics", level: "Beginner", minutes: 35,
    summary: "Write a small GDScript program about a player using constants, typed variables, arrays, a dictionary, functions and loops.",
    why: "Games constantly store player data. This project practises the GDScript basics together in one useful script.",
    skills: ["Variables & types", "Constants", "Functions", "Parameters & returns", "Arrays", "Dictionaries", "Loops"],
    youWillBuild: [
      "A player_stats.gd script with a constant and typed variables.",
      "An inventory array and a stats dictionary.",
      "Functions that check whether the player is alive and add up coin values.",
    ],
    howToTest: "Godot cannot run inside this workspace. Open the project in Godot 4.5, press F6, and read the Output panel. Change health or the inventory and run again.",
    success: "Output lists the player's inventory, level, alive state and the total coin value.",
    hints: [
      "const MAX_HEALTH: int = 100 can never be changed after it is declared.",
      "A dictionary uses keys: stats[\"level\"] and stats[\"coins\"].",
      "A function with -> int must return an int on every path.",
    ],
    stages: [
      stage("observe", "1. Read the working script", "observe", "Follow the data from variables into functions and back out as printed lines.",
        ["MAX_HEALTH is a constant because it never changes during a run.", "inventory is an Array and stats is a Dictionary.", "total_coin_value(values) takes a parameter and returns an int."]),
      stage("guided", "2. Run the project", "guided", "Open the project pack in Godot and inspect the Output panel.",
        ["Unzip the pack and open project.godot in Godot 4.5.", "Select Main and open player_stats.gd in the script editor.", "Press F6 and compare each line with the script."]),
      stage("complete", "3. Complete the TODOs", "complete", "Finish player_stats.gd in Godot.",
        ["Set player_name and health values.", "Fill inventory with at least two items.", "Finish is_alive() so it returns health > 0.", "Add the values in total_coin_value() with a loop and return the total."]),
      stage("independent", "4. Build your own stats", "independent", "Create a new script for a different game character without copying.",
        ["Use one constant, two typed variables and one array.", "Add a function with a parameter and a return value.", "Use a for loop to print every item in the array."]),
      stage("extension", "5. Make it yours", "extension", "Optional upgrades.",
        ["Add a heal(amount) function that caps health at MAX_HEALTH.", "Add a check for whether the player has a key in the dictionary.", "Print a formatted summary line with %."]),
    ],
    milestones: [
      { id: "gm-run", title: "The stats script runs", detail: "Self-check: I pressed F6 and saw the printed player summary in Output." },
      { id: "gm-data", title: "Constants, array and dictionary work", detail: "Self-check: my script uses a constant, an array and a dictionary with real game values." },
      { id: "gm-func", title: "Functions return real values", detail: "Self-check: is_alive() returns a bool and total_coin_value() returns a number I printed." },
    ],
    starterCode: `extends Node

# TODO 1: set player_name and health values.
# TODO 2: fill inventory with at least two items.
# TODO 3: finish is_alive() and total_coin_value().

const MAX_HEALTH: int = 100
var player_name: String = ""
var health: int = 0
var inventory: Array[String] = []
var stats: Dictionary = {"level": 1, "coins": 0}

func _ready() -> void:
	describe_player()
	print("Alive: ", is_alive())

func describe_player() -> void:
	print(player_name, " level ", stats["level"])

func is_alive() -> bool:
	return false

func total_coin_value(values: Array) -> int:
	return 0
`,
    exampleCode: `extends Node

const MAX_HEALTH: int = 100
var player_name: String = "Alex"
var health: int = 80
var inventory: Array[String] = ["sword", "potion"]
var stats: Dictionary = {"level": 3, "coins": 25}

func _ready() -> void:
	describe_player()
	print("Alive: ", is_alive())
	print("Coin total: ", total_coin_value([5, 10, 25]))

func describe_player() -> void:
	for item in inventory:
		print(player_name, " has ", item)
	print("Level: ", stats["level"])

func is_alive() -> bool:
	return health > 0

func total_coin_value(values: Array) -> int:
	var total: int = 0
	for value in values:
		total += value
	return total
`,
    learnerFile: "player_stats.gd",
    staticChecks: [
      { id: "const", label: "Uses a constant for a fixed value", pattern: "const\\s+\\w+", hint: "Declare a constant with const, for example const MAX_HEALTH: int = 100." },
      { id: "funcs", label: "Defines at least two functions", pattern: "func\\s+\\w+[\\s\\S]*\\n[\\s\\S]*func\\s+\\w+", hint: "Keep _ready() and add at least one helper function." },
      { id: "return", label: "Returns a calculated value", pattern: "return\\s+", hint: "Use return inside is_alive() and total_coin_value()." },
      { id: "loop", label: "Uses a for loop", pattern: "for\\s+\\w+\\s+in\\s+", hint: "Loop over the inventory or the coin values with for item in ...:" },
      { id: "data", label: "Uses an Array and a Dictionary", pattern: "var\\s+\\w+\\s*:\\s*Array[^\\n]*\\n[\\s\\S]*var\\s+\\w+\\s*:\\s*Dictionary", hint: "Declare an Array variable for inventory and a Dictionary variable for stats." },
    ],
    files: [
      { path: "project.godot", content: godotProjectFile("Player Statistics") },
      { path: "player_stats.gd", content: `extends Node

# TODO 1: set player_name and health values.
# TODO 2: fill inventory with at least two items.
# TODO 3: finish is_alive() and total_coin_value().

const MAX_HEALTH: int = 100
var player_name: String = ""
var health: int = 0
var inventory: Array[String] = []
var stats: Dictionary = {"level": 1, "coins": 0}

func _ready() -> void:
	describe_player()
	print("Alive: ", is_alive())

func describe_player() -> void:
	print(player_name, " level ", stats["level"])

func is_alive() -> bool:
	return false

func total_coin_value(values: Array) -> int:
	return 0
` },
      { path: "main.tscn", content: `[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://player_stats.gd" id="1_stats"]

[node name="Main" type="Node"]
script = ExtResource("1_stats")
` },
    ],
  }),

  godotProject({
    id: "g-click-counter", ladder: 4, lessonIds: ["G32", "G38", "G39"],
    title: "Interactive Click Counter", level: "Beginner", minutes: 25,
    summary: "Build a small UI scene with a button and a label. Every click adds one point and the label updates.",
    why: "Buttons, labels and signals are how a player talks to your game. A click counter is the smallest complete UI loop.",
    skills: ["Control nodes", "Label", "Button", "pressed signal", "Unique node names", "Updating UI state"],
    youWillBuild: [
      "A Control scene with ScoreLabel and AddButton nodes.",
      "A script that connects the button's pressed signal in code.",
      "A click counter that updates the label with %d formatting.",
    ],
    howToTest: "Godot cannot run inside this workspace. Open the project pack in Godot 4.5, press F6, and click the Add point button. The label must change each time.",
    success: "Each click increases the score by one and the label shows the new score.",
    hints: [
      "Connect signals in _ready() with %AddButton.pressed.connect(_on_add_pressed).",
      "A unique name starts with % only after you tick Unique Name in the Scene panel.",
      "\"Score: %d\" % score replaces %d with the number.",
    ],
    stages: [
      stage("observe", "1. Observe the UI scene", "observe", "See how the scene tree and script connect.",
        ["Main is a Control because it holds interface elements.", "%ScoreLabel and %AddButton are found by unique name.", "pressed.connect links the button to a function."]),
      stage("guided", "2. Try the scene", "guided", "Open the project in Godot and click the button once the script works.",
        ["Unzip the pack and open project.godot in Godot 4.5.", "Press F6 to run main.tscn.", "Watch the Label change when you click Add point."]),
      stage("complete", "3. Complete the script", "complete", "Finish main.gd.",
        ["Connect %AddButton.pressed to _on_add_pressed in _ready().", "Increase score by 1 inside _on_add_pressed().", "Call update_label() so the text changes."]),
      stage("independent", "4. Build another control", "independent", "Create a scene with a button that subtracts one point instead.",
        ["Add a Label and a Button to a new Control scene.", "Set unique names on both nodes.", "Connect the signal in code and update the text."]),
      stage("extension", "5. Extend it", "extension", "Optional upgrades.",
        ["Add a Reset button that sets score back to 0.", "Disable the button after 10 clicks.", "Change the label colour when score reaches 5."]),
    ],
    milestones: [
      { id: "gm-scene", title: "UI scene has label and button", detail: "Self-check: Main has ScoreLabel and AddButton with unique names." },
      { id: "gm-signal", title: "Button signal is connected in code", detail: "Self-check: _ready() connects %AddButton.pressed to a function." },
      { id: "gm-run", title: "Score changes on click", detail: "Self-check: I pressed F6, clicked the button three times and saw Score: 3." },
    ],
    starterCode: `extends Control

var score: int = 0

@onready var score_label: Label = %ScoreLabel

func _ready() -> void:
	# TODO 1: connect %AddButton.pressed to _on_add_pressed.
	update_label()

func _on_add_pressed() -> void:
	# TODO 2: add 1 to score and call update_label().
	pass

func update_label() -> void:
	# TODO 3: set score_label.text to show the current score.
	pass
`,
    exampleCode: `extends Control

var score: int = 0

@onready var score_label: Label = %ScoreLabel

func _ready() -> void:
	%AddButton.pressed.connect(_on_add_pressed)
	update_label()

func _on_add_pressed() -> void:
	score += 1
	update_label()

func update_label() -> void:
	score_label.text = "Score: %d" % score
`,
    learnerFile: "main.gd",
    staticChecks: [
      { id: "ext", label: "Script extends Control", pattern: "extends\\s+Control", hint: "The root is a Control node, so start with extends Control." },
      { id: "signal", label: "Connects the button pressed signal", pattern: "pressed\\.connect\\s*\\(", hint: "Use %AddButton.pressed.connect(_on_add_pressed) in _ready()." },
      { id: "inc", label: "Adds one point per click", pattern: "score\\s*\\+=\\s*1|score\\s*=\\s*score\\s*\\+\\s*1", hint: "Use score += 1 inside the button handler." },
      { id: "label", label: "Updates the score label text", pattern: "score_label\\.text\\s*=", hint: "Set score_label.text to a string such as \"Score: %d\" % score." },
    ],
    files: [
      { path: "project.godot", content: godotProjectFile("Click Counter") },
      { path: "main.gd", content: `extends Control

var score: int = 0

@onready var score_label: Label = %ScoreLabel

func _ready() -> void:
	# TODO 1: connect %AddButton.pressed to _on_add_pressed.
	update_label()

func _on_add_pressed() -> void:
	# TODO 2: add 1 to score and call update_label().
	pass

func update_label() -> void:
	# TODO 3: set score_label.text to show the current score.
	pass
` },
      { path: "main.tscn", content: `[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://main.gd" id="1_main"]

[node name="Main" type="Control"]
layout_mode = 3
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
grow_horizontal = 2
grow_vertical = 2
script = ExtResource("1_main")

[node name="ScoreLabel" type="Label" parent="."]
unique_name_in_owner = true
layout_mode = 0
offset_left = 40.0
offset_top = 40.0
offset_right = 340.0
offset_bottom = 80.0
text = "Score: 0"

[node name="AddButton" type="Button" parent="."]
unique_name_in_owner = true
layout_mode = 0
offset_left = 40.0
offset_top = 100.0
offset_right = 200.0
offset_bottom = 140.0
text = "Add point"
` },
    ],
  }),

  godotProject({
    id: "g-coins", ladder: 6, lessonIds: ["G33", "G34", "G10", "G40", "G39"],
    title: "Collect the Coins", level: "Intermediate", minutes: 40,
    summary: "Spawn coin scenes at random positions on a timer. When the player touches a coin it emits a signal, adds a point and disappears.",
    why: "This is the core loop of many games: spawn, detect, reward, remove. Each part uses a different Godot system you already met.",
    skills: ["Instancing scenes", "Timers", "Random numbers", "Area2D signals", "queue_free()", "Score state"],
    youWillBuild: [
      "A game scene with a Player CharacterBody2D and a CoinTimer.",
      "A reusable coin.tscn that emits collected(points).",
      "A game script that spawns coins and keeps score.",
    ],
    howToTest: "Godot cannot run inside this workspace. Open the project pack in Godot 4.5, press F6, move the player into coins and watch the Output panel report the score.",
    success: "Coins appear in random places, disappear on contact with the player, and the printed score goes up by one for each coin.",
    hints: [
      "Load the coin scene with preload(\"res://coin.tscn\") and call instantiate() on it.",
      "A spawned node does not exist in the scene until you call add_child(coin).",
      "Connect coin.collected to your score function before or right after add_child().",
    ],
    stages: [
      stage("observe", "1. See how the two scenes connect", "observe", "Read coin.gd and game.gd together.",
        ["coin.tscn is a reusable scene. The game creates copies of it.", "Area2D.body_entered fires when the player's physics body overlaps the coin.", "collected.emit(1) sends a value to whoever is listening."]),
      stage("guided", "2. Run the starter scene", "guided", "Open the project pack and look at the scene tree before completing the script.",
        ["Unzip the pack and open project.godot in Godot 4.5.", "Find Player, CoinTimer and coin.tscn in the FileSystem panel.", "Press F6 to see the player and the static starter script."]),
      stage("complete", "3. Complete game.gd", "complete", "Fill the TODO comments so coins spawn and score.",
        ["In _spawn_coin(), instantiate the coin scene.", "Set a random position with randf_range() inside the play area.", "Connect collected to _on_coin_collected, then call add_child(coin).", "Increase score in _on_coin_collected(points) and print it."]),
      stage("independent", "4. Build your own spawner", "independent", "Create a new scene that spawns a different scene (for example a star) every second.",
        ["Make a small star.tscn with an Area2D and a signal.", "Add a Timer to a new main scene.", "Spawn the star at random positions and free it on pickup."]),
      stage("extension", "5. Extend it", "extension", "Optional upgrades.",
        ["Make different coins worth different points.", "Remove coins that fall outside the screen.", "Add a HUD label that shows the score."]),
    ],
    milestones: [
      { id: "gm-open", title: "Project opens with both scenes", detail: "Self-check: I opened the project and saw main.tscn and coin.tscn in Godot 4.5." },
      { id: "gm-spawn", title: "Coins spawn at random positions", detail: "Self-check: when I pressed F6, new coins appeared at different spots." },
      { id: "gm-score", title: "Touching a coin adds score", detail: "Self-check: I moved the player into a coin, it vanished, and the score printed in Output." },
    ],
    starterCode: `extends Node2D

@export var coin_scene: PackedScene = preload("res://coin.tscn")
var score: int = 0

@onready var timer: Timer = $CoinTimer

func _ready() -> void:
	# TODO 1: connect timer.timeout to _spawn_coin.
	pass

func _spawn_coin() -> void:
	# TODO 2: instantiate a coin, place it with randf_range().
	# TODO 3: connect coin.collected to _on_coin_collected.
	# TODO 4: add_child(coin) so it appears in the game.
	pass

func _on_coin_collected(points: int) -> void:
	# TODO 5: add points to score and print the score.
	pass
`,
    exampleCode: `extends Node2D

@export var coin_scene: PackedScene = preload("res://coin.tscn")
var score: int = 0

@onready var timer: Timer = $CoinTimer

func _ready() -> void:
	timer.timeout.connect(_spawn_coin)

func _spawn_coin() -> void:
	var coin := coin_scene.instantiate()
	coin.position = Vector2(randf_range(80, 1070), randf_range(80, 560))
	coin.collected.connect(_on_coin_collected)
	add_child(coin)

func _on_coin_collected(points: int) -> void:
	score += points
	print("Score: ", score)
`,
    learnerFile: "game.gd",
    staticChecks: [
      { id: "timer", label: "Connects the timer timeout signal", pattern: "timeout\\.connect\\s*\\(", hint: "In _ready(), connect timer.timeout to your spawn function." },
      { id: "instance", label: "Instantiates the coin scene", pattern: "\\.instantiate\\s*\\(", hint: "Call coin_scene.instantiate() to create a new coin." },
      { id: "random", label: "Uses a random position", pattern: "randf_range\\s*\\(", hint: "Use randf_range(min, max) inside Vector2(...) for the coin position." },
      { id: "signal", label: "Connects the coin collected signal", pattern: "collected\\.connect\\s*\\(", hint: "Connect coin.collected to _on_coin_collected before adding the coin." },
      { id: "add", label: "Adds the coin to the scene tree", pattern: "add_child\\s*\\(", hint: "Call add_child(coin); a node outside the tree cannot be seen or touched." },
    ],
    files: [
      { path: "project.godot", content: godotProjectFile("Collect the Coins") },
      { path: "game.gd", content: `extends Node2D

@export var coin_scene: PackedScene = preload("res://coin.tscn")
var score: int = 0

@onready var timer: Timer = $CoinTimer

func _ready() -> void:
	# TODO 1: connect timer.timeout to _spawn_coin.
	pass

func _spawn_coin() -> void:
	# TODO 2: instantiate a coin, place it with randf_range().
	# TODO 3: connect coin.collected to _on_coin_collected.
	# TODO 4: add_child(coin) so it appears in the game.
	pass

func _on_coin_collected(points: int) -> void:
	# TODO 5: add points to score and print the score.
	pass
` },
      { path: "coin.gd", content: `extends Area2D

signal collected(points: int)

func _ready() -> void:
	body_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
	if body.name == "Player":
		collected.emit(1)
		queue_free()
` },
      { path: "coin.tscn", content: `[gd_scene load_steps=3 format=3]

[ext_resource type="Script" path="res://coin.gd" id="1_coin"]
[sub_resource type="CircleShape2D" id="CircleShape2D_coin"]
radius = 12.0

[node name="Coin" type="Area2D" groups=["coins"]]
script = ExtResource("1_coin")

[node name="CollisionShape2D" type="CollisionShape2D" parent="."]
shape = SubResource("CircleShape2D_coin")

[node name="Body" type="Polygon2D" parent="."]
polygon = PackedVector2Array(0, -12, 12, 0, 0, 12, -12, 0)
color = Color(1, 0.82, 0.2, 1)
` },
      { path: "main.tscn", content: `[gd_scene load_steps=4 format=3]

[ext_resource type="Script" path="res://game.gd" id="1_game"]
[sub_resource type="RectangleShape2D" id="RectangleShape2D_player"]
size = Vector2(30, 44)

[node name="Main" type="Node2D"]
script = ExtResource("1_game")

[node name="Player" type="CharacterBody2D" parent="."]
position = Vector2(576, 330)

[node name="CollisionShape2D" type="CollisionShape2D" parent="Player"]
shape = SubResource("RectangleShape2D_player")

[node name="Body" type="Polygon2D" parent="Player"]
polygon = PackedVector2Array(-15, -22, 15, -22, 15, 22, -15, 22)
color = Color(0.2, 0.75, 0.45, 1)

[node name="CoinTimer" type="Timer" parent="."]
wait_time = 1.2
autostart = true
` },
    ],
  }),

  godotProject({
    id: "g-enemy", ladder: 7, lessonIds: ["G41", "G42", "G31"],
    title: "Basic Enemy Behaviour", level: "Intermediate", minutes: 35,
    summary: "Build an enemy CharacterBody2D that patrols left and right, turns around at the edges and uses velocity with move_and_slide().",
    why: "Enemies turn conditions and physics into behaviour. A simple patrol is the base for guards, hazards and bosses.",
    skills: ["CharacterBody2D", "Velocity", "move_and_slide()", "move_toward()", "Conditions", "Patrol AI"],
    youWillBuild: [
      "A main.tscn with an Enemy CharacterBody2D and a visible shape.",
      "An enemy.gd script that moves at a speed you can change in the Inspector.",
      "A patrol that reverses at the left and right limits.",
    ],
    howToTest: "Godot cannot run inside this workspace. Open the project pack in Godot 4.5, press F6, and watch the enemy walk back and forth. Change the exported speed in the Inspector and run again.",
    success: "The enemy moves on its own, turns around at both limits, and never leaves the play area.",
    hints: [
      "@export var speed puts the value in the Inspector so you can tune it without editing code.",
      "direction = -direction or direction = -1 flips movement when a limit is crossed.",
      "move_and_slide() uses velocity; set velocity before calling it.",
    ],
    stages: [
      stage("observe", "1. Read the patrol logic", "observe", "See how position, direction and velocity work together.",
        ["direction is 1 for right and -1 for left.", "velocity.x = direction * speed sets the motion for this physics frame.", "The two if checks keep the enemy between x = 250 and x = 900."]),
      stage("guided", "2. Try it in Godot", "guided", "Open the project and watch the enemy move.",
        ["Unzip the pack and open project.godot in Godot 4.5.", "Select Enemy and find Speed in the Inspector.", "Press F6 and watch the enemy turn around at each end."]),
      stage("complete", "3. Complete enemy.gd", "complete", "Fill the TODOs so the enemy patrols.",
        ["Add @export var speed: float = 90.0.", "Set velocity.x = direction * speed and call move_and_slide().", "Flip direction when position.x passes each limit."]),
      stage("independent", "4. Write a vertical guard", "independent", "Make a second enemy that patrols up and down instead.",
        ["Use position.y and velocity.y.", "Turn around at two y limits.", "Test it in a new scene with F6."]),
      stage("extension", "5. Extend it", "extension", "Optional upgrades.",
        ["Add a chase mode when the player is close.", "Pause briefly at each end of the patrol.", "Add a health variable and a take_damage(amount) function."]),
    ],
    milestones: [
      { id: "gm-scene", title: "Enemy scene opens with a shape", detail: "Self-check: Enemy has a CollisionShape2D and a visible child in Godot 4.5." },
      { id: "gm-move", title: "Enemy moves on its own", detail: "Self-check: pressing F6 makes the enemy move without any input." },
      { id: "gm-turn", title: "Enemy turns at both limits", detail: "Self-check: the enemy reverses near x = 250 and x = 900 instead of leaving the screen." },
    ],
    starterCode: `extends CharacterBody2D

# TODO 1: add @export var speed: float = 90.0
var direction: int = 1

func _physics_process(_delta: float) -> void:
	# TODO 2: set velocity.x from direction and speed.
	# TODO 3: call move_and_slide().
	# TODO 4: turn around when position.x is above 900 or below 250.
	pass
`,
    exampleCode: `extends CharacterBody2D

@export var speed: float = 90.0
var direction: int = 1

func _physics_process(_delta: float) -> void:
	velocity.x = direction * speed
	velocity.y = move_toward(velocity.y, 0.0, speed)
	move_and_slide()
	if position.x > 900.0:
		direction = -1
	elif position.x < 250.0:
		direction = 1
`,
    learnerFile: "enemy.gd",
    staticChecks: [
      { id: "ext", label: "Script extends CharacterBody2D", pattern: "extends\\s+CharacterBody2D", hint: "The enemy is a physics body: start with extends CharacterBody2D." },
      { id: "speed", label: "Exports a speed value", pattern: "@export\\s+var\\s+speed", hint: "Add @export var speed: float = 90.0 so it appears in the Inspector." },
      { id: "move", label: "Moves with move_and_slide()", pattern: "move_and_slide\\s*\\(", hint: "Set velocity.x first, then call move_and_slide()." },
      { id: "turn", label: "Turns around with a condition", pattern: "position\\.x\\s*[<>][\\s\\S]*direction\\s*=\\s*-", hint: "Use if position.x > 900.0: direction = -1 (and a second check for the left limit)." },
    ],
    files: [
      { path: "project.godot", content: godotProjectFile("Enemy Patrol") },
      { path: "enemy.gd", content: `extends CharacterBody2D

# TODO 1: add @export var speed: float = 90.0
var direction: int = 1

func _physics_process(_delta: float) -> void:
	# TODO 2: set velocity.x from direction and speed.
	# TODO 3: call move_and_slide().
	# TODO 4: turn around when position.x is above 900 or below 250.
	pass
` },
      { path: "main.tscn", content: `[gd_scene load_steps=4 format=3]

[ext_resource type="Script" path="res://enemy.gd" id="1_enemy"]
[sub_resource type="RectangleShape2D" id="RectangleShape2D_enemy"]
size = Vector2(34, 34)

[node name="Enemy" type="CharacterBody2D"]
position = Vector2(400, 300)
script = ExtResource("1_enemy")

[node name="CollisionShape2D" type="CollisionShape2D" parent="."]
shape = SubResource("RectangleShape2D_enemy")

[node name="Body" type="Polygon2D" parent="."]
polygon = PackedVector2Array(-17, -17, 17, -17, 17, 17, -17, 17)
color = Color(0.9, 0.3, 0.35, 1)
` },
    ],
  }),

  godotProject({
    id: "g-mini-arcade", ladder: 8, lessonIds: ["G34", "G10", "G11", "G35", "G38", "G43"],
    title: "Mini Arcade Game", level: "Intermediate", minutes: 50,
    summary: "Build a complete 30-second coin round: spawn coins on a timer, count the score, end the round, show a result panel and restart with a button.",
    why: "A small finished loop teaches the whole game-building process: start, play, end, restart. That loop is the heart of every project.",
    skills: ["Timers", "Scene instancing", "UI labels", "Buttons", "Game states", "Restart"],
    youWillBuild: [
      "A main scene with SpawnTimer, RoundTimer, HUD labels and a GameOver panel.",
      "A script that starts a 30-second round automatically.",
      "A restart button that reloads a fresh round.",
    ],
    howToTest: "Godot cannot run inside this workspace. Open the project pack in Godot 4.5, press F6, collect coins for 30 seconds, then click Play again on the result panel.",
    success: "The round starts on its own, coins appear and add score, the timer ends the round, and restart begins a fresh round.",
    hints: [
      "A one-shot Timer with wait_time = 30 ends the round exactly once.",
      "get_tree().paused = true freezes gameplay; set it back to false before reloading.",
      "Pause the GameOver panel's Process Mode to Always so the button still clicks while paused.",
    ],
    stages: [
      stage("observe", "1. Follow the game loop", "observe", "Read how the timers, coin scene and HUD connect.",
        ["SpawnTimer repeats and calls _spawn_coin().", "RoundTimer fires once after 30 seconds and calls _end_round().", "Restart sets paused to false and reloads the current scene."]),
      stage("guided", "2. Run the starter scene", "guided", "Open the pack and check the scene nodes before finishing the script.",
        ["Unzip the pack and open project.godot in Godot 4.5.", "Inspect SpawnTimer, RoundTimer, ScoreLabel, TimeLabel and GameOver.", "Press F6 and confirm the starter scene opens."]),
      stage("complete", "3. Complete arcade.gd", "complete", "Finish the TODOs in the script.",
        ["Connect both timer timeouts and the restart button in _ready().", "Spawn coins at random positions and connect collected.", "Add points to score, then show the final score and pause the tree when time is up."]),
      stage("independent", "4. Change the rules", "independent", "Make a new version with different rules.",
        ["Change the round to 20 seconds and coins to 2 points each.", "Add a lives system or a target score.", "Add a title label that says how to play."]),
      stage("extension", "5. Make it yours", "extension", "Optional upgrades.",
        ["Save the best score with an autoload singleton.", "Add sound effects for coin pickup and game over.", "Animate the score label with a Tween."]),
    ],
    milestones: [
      { id: "gm-start", title: "Round starts and coins spawn", detail: "Self-check: pressing F6 started timers and coins appeared in random places." },
      { id: "gm-score", title: "Collecting coins updates the HUD", detail: "Self-check: touching coins changed the Score label." },
      { id: "gm-end", title: "Round ends and restart works", detail: "Self-check: after 30 seconds the result panel appeared, and Play again started a fresh round." },
    ],
    starterCode: `extends Node2D

@export var coin_scene: PackedScene = preload("res://coin.tscn")
@export var round_seconds: float = 30.0

@onready var score_label: Label = %ScoreLabel
@onready var time_label: Label = %TimeLabel
@onready var game_over: Panel = %GameOver
@onready var final_label: Label = %FinalLabel
@onready var spawn_timer: Timer = $SpawnTimer
@onready var round_timer: Timer = $RoundTimer
@onready var restart_button: Button = %Restart

var score: int = 0

func _ready() -> void:
	game_over.hide()
	# TODO 1: connect spawn_timer, round_timer and restart_button signals.
	round_timer.wait_time = round_seconds
	spawn_timer.start()
	round_timer.start()
	update_score()

func _spawn_coin() -> void:
	# TODO 2: instantiate a coin, set a random position and connect collected.
	pass

func _on_coin_collected(points: int) -> void:
	score += points
	update_score()

func update_score() -> void:
	score_label.text = "Score: %d" % score

func _end_round() -> void:
	# TODO 3: stop spawning, show the final score, show GameOver and pause.
	pass

func _on_restart_pressed() -> void:
	# TODO 4: unpause and reload the current scene.
	pass
`,
    exampleCode: `extends Node2D

@export var coin_scene: PackedScene = preload("res://coin.tscn")
@export var round_seconds: float = 30.0

@onready var score_label: Label = %ScoreLabel
@onready var time_label: Label = %TimeLabel
@onready var game_over: Panel = %GameOver
@onready var final_label: Label = %FinalLabel
@onready var spawn_timer: Timer = $SpawnTimer
@onready var round_timer: Timer = $RoundTimer
@onready var restart_button: Button = %Restart

var score: int = 0

func _ready() -> void:
	game_over.hide()
	spawn_timer.timeout.connect(_spawn_coin)
	round_timer.timeout.connect(_end_round)
	restart_button.pressed.connect(_on_restart_pressed)
	round_timer.wait_time = round_seconds
	spawn_timer.start()
	round_timer.start()
	update_score()

func _process(_delta: float) -> void:
	time_label.text = "%ds" % int(ceil(round_timer.time_left))

func _spawn_coin() -> void:
	var coin := coin_scene.instantiate()
	coin.position = Vector2(randf_range(80, 1070), randf_range(80, 560))
	coin.collected.connect(_on_coin_collected)
	add_child(coin)

func _on_coin_collected(points: int) -> void:
	score += points
	update_score()

func update_score() -> void:
	score_label.text = "Score: %d" % score

func _end_round() -> void:
	spawn_timer.stop()
	final_label.text = "Score %d" % score
	game_over.show()
	get_tree().paused = true

func _on_restart_pressed() -> void:
	get_tree().paused = false
	get_tree().reload_current_scene()
`,
    learnerFile: "arcade.gd",
    staticChecks: [
      { id: "timers", label: "Connects timer timeout signals", pattern: "timeout\\.connect\\s*\\(", hint: "Connect spawn_timer.timeout and round_timer.timeout in _ready()." },
      { id: "spawn", label: "Spawns coins by instancing", pattern: "instantiate\\s*\\(", hint: "Call coin_scene.instantiate() inside _spawn_coin()." },
      { id: "pause", label: "Pauses the tree at game over", pattern: "get_tree\\(\\)\\.paused\\s*=\\s*true", hint: "In _end_round(), set get_tree().paused = true after showing the panel." },
      { id: "restart", label: "Restarts the current scene", pattern: "reload_current_scene\\s*\\(", hint: "Use get_tree().reload_current_scene() after unpausing." },
      { id: "button", label: "Connects the restart button", pattern: "restart_button\\.pressed\\.connect\\s*\\(", hint: "Connect restart_button.pressed to _on_restart_pressed in _ready()." },
    ],
    files: [
      { path: "project.godot", content: godotProjectFile("Mini Arcade") },
      { path: "arcade.gd", content: `extends Node2D

@export var coin_scene: PackedScene = preload("res://coin.tscn")
@export var round_seconds: float = 30.0

@onready var score_label: Label = %ScoreLabel
@onready var time_label: Label = %TimeLabel
@onready var game_over: Panel = %GameOver
@onready var final_label: Label = %FinalLabel
@onready var spawn_timer: Timer = $SpawnTimer
@onready var round_timer: Timer = $RoundTimer
@onready var restart_button: Button = %Restart

var score: int = 0

func _ready() -> void:
	game_over.hide()
	# TODO 1: connect spawn_timer, round_timer and restart_button signals.
	round_timer.wait_time = round_seconds
	spawn_timer.start()
	round_timer.start()
	update_score()

func _spawn_coin() -> void:
	# TODO 2: instantiate a coin, set a random position and connect collected.
	pass

func _on_coin_collected(points: int) -> void:
	score += points
	update_score()

func update_score() -> void:
	score_label.text = "Score: %d" % score

func _end_round() -> void:
	# TODO 3: stop spawning, show the final score, show GameOver and pause.
	pass

func _on_restart_pressed() -> void:
	# TODO 4: unpause and reload the current scene.
	pass
` },
      { path: "coin.gd", content: `extends Area2D

signal collected(points: int)

func _ready() -> void:
	body_entered.connect(_on_body_entered)

func _on_body_entered(body: Node2D) -> void:
	if body.name == "Player":
		collected.emit(1)
		queue_free()
` },
      { path: "coin.tscn", content: `[gd_scene load_steps=3 format=3]

[ext_resource type="Script" path="res://coin.gd" id="1_coin"]
[sub_resource type="CircleShape2D" id="CircleShape2D_coin"]
radius = 12.0

[node name="Coin" type="Area2D" groups=["coins"]]
script = ExtResource("1_coin")

[node name="CollisionShape2D" type="CollisionShape2D" parent="."]
shape = SubResource("CircleShape2D_coin")

[node name="Body" type="Polygon2D" parent="."]
polygon = PackedVector2Array(0, -12, 12, 0, 0, 12, -12, 0)
color = Color(1, 0.82, 0.2, 1)
` },
      { path: "main.tscn", content: `[gd_scene load_steps=5 format=3]

[ext_resource type="Script" path="res://arcade.gd" id="1_arcade"]
[sub_resource type="RectangleShape2D" id="RectangleShape2D_player"]
size = Vector2(30, 44)

[node name="Main" type="Node2D"]
script = ExtResource("1_arcade")

[node name="Player" type="CharacterBody2D" parent="."]
position = Vector2(576, 330)

[node name="CollisionShape2D" type="CollisionShape2D" parent="Player"]
shape = SubResource("RectangleShape2D_player")

[node name="Body" type="Polygon2D" parent="Player"]
polygon = PackedVector2Array(-15, -22, 15, -22, 15, 22, -15, 22)
color = Color(0.2, 0.75, 0.45, 1)

[node name="SpawnTimer" type="Timer" parent="."]
wait_time = 0.9

[node name="RoundTimer" type="Timer" parent="."]
wait_time = 30.0
one_shot = true

[node name="ScoreLabel" type="Label" parent="."]
unique_name_in_owner = true
offset_left = 24.0
offset_top = 20.0
offset_right = 260.0
offset_bottom = 56.0
text = "Score: 0"

[node name="TimeLabel" type="Label" parent="."]
unique_name_in_owner = true
offset_left = 24.0
offset_top = 60.0
offset_right = 200.0
offset_bottom = 96.0
text = "30s"

[node name="GameOver" type="Panel" parent="."]
process_mode = 3
unique_name_in_owner = true
visible = false
offset_left = 360.0
offset_top = 200.0
offset_right = 760.0
offset_bottom = 440.0

[node name="FinalLabel" type="Label" parent="GameOver"]
unique_name_in_owner = true
offset_left = 30.0
offset_top = 40.0
offset_right = 370.0
offset_bottom = 100.0
text = "Score"

[node name="Restart" type="Button" parent="GameOver"]
unique_name_in_owner = true
offset_left = 30.0
offset_top = 130.0
offset_right = 200.0
offset_bottom = 170.0
text = "Play again"
` },
    ],
  }),

  godotProject({
    id: "g-complete-game", ladder: 9, lessonIds: ["G36", "G37", "G42", "G43", "G44", "G45", "G12", "G13", "G14"],
    title: "Build a Complete 2D Game", level: "Advanced", minutes: 90,
    summary: "Grow the mini arcade into a complete small game with a menu, player health, reusable item data, game feel, sound, saved best score and an exported build.",
    why: "This is the bridge from exercises to real games. You plan features, connect systems and finish with a build someone else can play.",
    skills: ["Game architecture", "Signals", "Custom Resources", "Health & damage", "Tweens", "Scene changes", "Saving", "Export"],
    youWillBuild: [
      "A complete game loop with a title screen, gameplay, game over and restart.",
      "An ItemData resource that stores item values outside the code.",
      "A health system with damage, invulnerability and a game over state.",
      "A Windows export tested outside Godot.",
    ],
    howToTest: "Godot cannot run inside this workspace. Open the project pack in Godot 4.5, run main.tscn with F6, then follow the milestones in the brief. Export a Windows build with Project > Export and run the .exe outside Godot.",
    success: "A player can start from a menu, collect items, take damage, lose or win, restart, hear sound, and play an exported build.",
    hints: [
      "Keep one responsibility per script: player movement, game rules, UI and data each belong in their own place.",
      "A custom Resource (item_data.gd) can be saved as .tres and shared by many nodes.",
      "Signals keep UI separate: gameplay emits, HUD listens.",
      "Test after every single feature. Do not add polish to a broken loop.",
    ],
    stages: [
      stage("observe", "1. See how systems connect", "observe", "Read game.gd and item_data.gd to see how state, signals and data work together.",
        ["score_changed emits a value; the HUD listens and updates the label.", "ItemData is a Resource: the Inspector can edit it and .tres files store it.", "take_damage() clamps health with max() and triggers game over at zero."]),
      stage("guided", "2. Set up the project", "guided", "Open the project pack and make it yours before adding features.",
        ["Unzip the pack and open project.godot in Godot 4.5.", "Run main.tscn with F6 to inspect the panel and label.", "Rename the project and choose your own art or shapes."]),
      stage("complete", "3. Wire the core loop", "complete", "Complete game.gd and connect your player and items.",
        ["Connect the restart button and score signal in _ready().", "Emit score_changed in add_score().", "Finish take_damage() and show GameOver at zero health.", "Add a Tween effect in pop() and test each change in Godot."]),
      stage("independent", "4. Build the full game", "independent", "Design and finish your own version with a menu, player, obstacles and sound.",
        ["Create a title scene with a Play button that changes to the game scene.", "Add a Player CharacterBody2D with movement and damage handling.", "Add at least one enemy or hazard and a win or lose condition.", "Add sound effects and a saved best score.", "Export a Windows build and test it outside Godot."]),
      stage("extension", "5. Polish and ship", "extension", "Optional upgrades for a finished build.",
        ["Add a Camera2D that follows the player with limits.", "Animate sprites for idle, run and hurt states.", "Ask a friend to play without explaining the controls, then fix what confused them."]),
    ],
    milestones: [
      { id: "gm-loop", title: "Core loop works in Godot", detail: "Self-check: score changes, damage shows game over, and restart starts a fresh run in Godot 4.5." },
      { id: "gm-feel", title: "Game feel and sound are added", detail: "Self-check: at least one Tween effect and one sound effect play during the game." },
      { id: "gm-save", title: "Best score survives a restart", detail: "Self-check: closing and reopening the game still shows the saved best score." },
      { id: "gm-export", title: "Exported build runs outside Godot", detail: "Self-check: I exported a Windows build and played it from the .exe." },
    ],
    starterCode: `extends Node2D

signal score_changed(value: int)
signal player_died

@export var item_data: ItemData
@export var player_scene: PackedScene

var score: int = 0
var health: int = 3

# TODO 1: connect RestartButton and score_changed in _ready().
# TODO 2: finish add_score() so it emits score_changed.
# TODO 3: finish take_damage() with max(0, health - amount) and a game over state.
# TODO 4: add a create_tween() effect in pop().
# TODO 5: make _restart() unpause and change_scene_to_file("res://main.tscn").

func _ready() -> void:
	pass

func add_score(points: int) -> void:
	score += points

func take_damage(amount: int) -> void:
	health -= amount

func pop(_node: Node2D) -> void:
	pass

func _restart() -> void:
	pass
`,
    exampleCode: `extends Node2D

signal score_changed(value: int)
signal player_died

@export var item_data: ItemData
@export var player_scene: PackedScene

var score: int = 0
var health: int = 3

func _ready() -> void:
	%RestartButton.pressed.connect(_restart)
	score_changed.connect(_on_score_changed)
	_on_score_changed(score)

func add_score(points: int) -> void:
	score += points
	score_changed.emit(score)

func _on_score_changed(value: int) -> void:
	%ScoreLabel.text = "Score: %d" % value

func take_damage(amount: int) -> void:
	health = max(0, health - amount)
	if health == 0:
		player_died.emit()
		%GameOver.show()
		get_tree().paused = true

func pop(node: Node2D) -> void:
	var tween := create_tween()
	tween.tween_property(node, "scale", Vector2(1.2, 1.2), 0.1)
	tween.tween_property(node, "scale", Vector2.ONE, 0.1)

func _restart() -> void:
	get_tree().paused = false
	get_tree().change_scene_to_file("res://main.tscn")
`,
    learnerFile: "game.gd",
    staticChecks: [
      { id: "signals", label: "Declares and emits a signal", pattern: "signal\\s+\\w+[\\s\\S]*\\.emit\\s*\\(", hint: "Declare a signal such as score_changed and send it with score_changed.emit(score)." },
      { id: "damage", label: "Clamps health with max()", pattern: "max\\s*\\(\\s*0\\s*,", hint: "In take_damage(), use health = max(0, health - amount) so health never goes negative." },
      { id: "tween", label: "Adds a Tween effect", pattern: "create_tween\\s*\\(", hint: "Create a Tween with var tween := create_tween() and animate a property." },
      { id: "scene", label: "Changes or reloads a scene", pattern: "change_scene_to_file\\s*\\(|reload_current_scene\\s*\\(", hint: "Restart with get_tree().change_scene_to_file(\"res://main.tscn\") after unpausing." },
      { id: "unique", label: "Updates a HUD node by unique name", pattern: "%\\w+", hint: "Use %ScoreLabel.text or %GameOver.show() to update nodes with unique names." },
    ],
    files: [
      { path: "project.godot", content: godotProjectFile("Complete 2D Game") },
      { path: "game.gd", content: `extends Node2D

signal score_changed(value: int)
signal player_died

@export var item_data: ItemData
@export var player_scene: PackedScene

var score: int = 0
var health: int = 3

# TODO 1: connect RestartButton and score_changed in _ready().
# TODO 2: finish add_score() so it emits score_changed.
# TODO 3: finish take_damage() with max(0, health - amount) and a game over state.
# TODO 4: add a create_tween() effect in pop().
# TODO 5: make _restart() unpause and change_scene_to_file("res://main.tscn").

func _ready() -> void:
	pass

func add_score(points: int) -> void:
	score += points

func take_damage(amount: int) -> void:
	health -= amount

func pop(_node: Node2D) -> void:
	pass

func _restart() -> void:
	pass
` },
      { path: "item_data.gd", content: `extends Resource
class_name ItemData

@export var display_name: String = "Coin"
@export var points: int = 10
@export var color: Color = Color(1, 0.85, 0.2, 1)
` },
      { path: "items/coin.tres", content: `[gd_resource type="Resource" script_class="ItemData" load_steps=2 format=3]

[ext_resource type="Script" path="res://item_data.gd" id="1_item"]

[resource]
script = ExtResource("1_item")
display_name = "Coin"
points = 10
` },
      { path: "main.tscn", content: `[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://game.gd" id="1_game"]

[node name="Game" type="Node2D"]
script = ExtResource("1_game")

[node name="ScoreLabel" type="Label" parent="."]
unique_name_in_owner = true
offset_left = 24.0
offset_top = 20.0
offset_right = 260.0
offset_bottom = 56.0
text = "Score: 0"

[node name="GameOver" type="Panel" parent="."]
process_mode = 3
unique_name_in_owner = true
visible = false
offset_left = 360.0
offset_top = 200.0
offset_right = 760.0
offset_bottom = 420.0

[node name="GameOverLabel" type="Label" parent="GameOver"]
offset_left = 30.0
offset_top = 30.0
offset_right = 370.0
offset_bottom = 70.0
text = "Game over"

[node name="RestartButton" type="Button" parent="GameOver"]
unique_name_in_owner = true
offset_left = 30.0
offset_top = 100.0
offset_right = 220.0
offset_bottom = 140.0
text = "Try again"
` },
    ],
  }),

  godotProject({
    id: "g-independent", ladder: 10, lessonIds: ["G15"],
    title: "Independent Game Challenge", level: "Advanced", minutes: 120,
    summary: "Design and build a small original game from a short brief. You choose the idea, plan milestones, write the code and test the result yourself.",
    why: "Finishing your own game proves you can use everything you learned without a step-by-step recipe. Keep the scope small enough to finish.",
    skills: ["Scoping", "Planning", "Independent coding", "Testing", "Exporting"],
    youWillBuild: [
      "A one-page game plan with a core loop, controls and a win or lose condition.",
      "A playable Godot 4 project with at least one scene, one script and one UI element.",
      "An exported build you tested on your own PC.",
    ],
    howToTest: "Godot cannot run inside this workspace. Use the starter project pack as a template, build your game in Godot 4.5, press F6 to test each scene and export a build to test the .exe outside Godot.",
    success: "Someone else can open your exported game, understand what to do, play a full round and restart without help.",
    hints: [
      "Pick one core action and one goal. Cut any feature that does not serve that loop.",
      "Write your plan before writing code: player action, challenge, reward, end state.",
      "Build the smallest playable version first. Add polish only after it is fun to test.",
      "When an error appears, read the first line, find the line number, and test one fix at a time.",
    ],
    stages: [
      stage("observe", "1. Read the brief and the starter", "observe", "Look at the tiny starter scene and the reference snippet. There is no finished game here on purpose.",
        ["The starter has a Node2D, a title label and a minimal script.", "The reference snippet shows a setup function, an input check and a helper that returns a value.", "It is not a solution: your game design comes from you."]),
      stage("guided", "2. Write your game plan", "guided", "Decide what you will build before you code.",
        ["Choose a core loop: dodge, collect, shoot, match or race.", "Write the player controls, the goal and the lose condition.", "List at most three scenes you need.", "Decide how you will know the game works."]),
      stage("complete", "3. Build the first playable version", "complete", "Use the starter pack as your project template.",
        ["Unzip the pack and open project.godot in Godot 4.5.", "Implement the core loop first: input, movement and one goal.", "Add a score or timer label and a restart path.", "Test with F6 after each small step."]),
      stage("independent", "4. Finish and test it", "independent", "Complete your game without a walkthrough.",
        ["Add one challenge such as an enemy, hazard or time limit.", "Check that losing and restarting both work.", "Ask someone to play and note where they get confused.", "Fix the biggest confusion, then export a build."]),
      stage("extension", "5. Share your work", "extension", "Optional finishing touches.",
        ["Add sound effects and a simple Tween animation.", "Save a best score with an autoload singleton.", "Write three sentences explaining what you built and what you would add next."]),
    ],
    milestones: [
      { id: "gm-plan", title: "I wrote a small game plan", detail: "Self-check: I wrote the core loop, controls, goal and lose condition before coding." },
      { id: "gm-playable", title: "Core loop is playable in Godot", detail: "Self-check: I pressed F6, played a full round, and restart works." },
      { id: "gm-tested", title: "Someone else played it", detail: "Self-check: another person played without my help and I fixed the main confusion." },
      { id: "gm-export", title: "I exported and tested a build", detail: "Self-check: I exported a Windows build and ran the .exe outside Godot." },
    ],
    starterCode: `extends Node2D

# TODO: plan your game in the brief, then build it here.
# Keep this project small enough to finish and test.
`,
    exampleCode: `extends Node2D

# Reference only: a setup function, an input check and a helper that returns a value.
# This is not a finished game. Use it as a guide for your own design.
func _ready() -> void:
	print("Game ready")

func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel"):
		print("Back or pause")

func points_for(seconds_left: float) -> int:
	return int(seconds_left) * 2
`,
    learnerFile: "main.gd",
    staticChecks: [
      { id: "ready", label: "Sets up the game in _ready()", pattern: "func\\s+_ready\\s*\\(", hint: "Add a _ready() function to set up labels, signals and starting values." },
      { id: "input", label: "Handles player input", pattern: "func\\s+_input\\s*\\(|func\\s+_unhandled_input\\s*\\(|Input\\.is_action", hint: "Use _input(event), _unhandled_input(event) or Input.is_action_pressed() to read player input." },
      { id: "helper", label: "Has a helper function that returns a value", pattern: "func\\s+\\w+\\s*\\([^)]*\\)\\s*->\\s*\\w+", hint: "Write at least one helper such as func points_for(seconds: float) -> int: with a return value." },
    ],
    files: [
      { path: "project.godot", content: godotProjectFile("My Original Game") },
      { path: "main.gd", content: `extends Node2D

# TODO: plan your game in the brief, then build it here.
# Keep this project small enough to finish and test.
` },
      { path: "main.tscn", content: `[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://main.gd" id="1_main"]

[node name="Main" type="Node2D"]
script = ExtResource("1_main")

[node name="Title" type="Label" parent="."]
offset_left = 40.0
offset_top = 30.0
offset_right = 640.0
offset_bottom = 80.0
text = "My Original Game"
` },
      { path: "README.md", content: `# Independent Game Challenge

This is a starter template, not a finished game.

1. Write your game plan: core loop, controls, goal, lose condition.
2. Build the smallest playable version in Godot 4.5.
3. Test every scene with F6.
4. Ask someone else to play it, fix the main confusion, then export a build.

Keep the scope small enough to finish.
` },
    ],
  }),

];

export const PROJECT_BY_ID = Object.fromEntries(PROJECTS.map((project) => [project.id, project]));

export function projectById(id) {
  return PROJECT_BY_ID[id] || null;
}

/** Projects that genuinely practise a lesson (from each project's lessonIds). */
export function projectsForLesson(lessonId) {
  return PROJECTS.filter((project) => Array.isArray(project.lessonIds) && project.lessonIds.includes(lessonId));
}

/** True when a record holds any stored check result or completion badge. */
export function hasCheckEvidence(record = {}) {
  if (!record) return false;
  if (record.completed) return true;
  if (Number(record.attempts) > 0) return true;
  return Object.values(record.tests || {}).some((value) => value === true);
}

/** Clear stored checks and completion after the code changes. Milestones stay. */
export function invalidateChecks(record = {}) {
  return { ...record, tests: {}, completed: false, completedAt: null, testedCode: "", lintOk: false };
}

/** Stored test results only count while the saved code still matches the tested code. */
export function completionIsCurrent(record = {}) {
  const tested = record && typeof record.testedCode === "string" ? record.testedCode : "";
  const code = record && typeof record.code === "string" ? record.code : "";
  return !tested || !code || tested === code;
}
