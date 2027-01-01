// One small challenge per day, cycled deterministically so everyone sees the same task today.
import { dayKey, parseDate } from "../util.js";

export const CHALLENGES = [
  {
    id: "C1",
    title: "Swap without a spare",
    brief: "Two variables: `a = \"left\"` and `b = \"right\"`. Swap their values in one line, without a temporary variable, then print both.",
    starter: `a = "left"\nb = "right"\n\n# swap in one line\n\nprint(a, b)  # right left`,
    hint: "Python evaluates the right-hand side before assigning: a, b = b, a.",
  },
  {
    id: "C2",
    title: "Count the vowels",
    brief: "Given `text = \"Code Companion\"`, count how many vowels it contains (a, e, i, o, u, case-insensitive) and print the count.",
    starter: `text = "Code Companion"\n\ncount = 0\n# loop and count\n\nprint(count)`,
    hint: "Lowercase the text, then check `if ch in \"aeiou\"`.",
  },
  {
    id: "C3",
    title: "Second largest",
    brief: "Find the second largest distinct number in `[12, 4, 19, 19, 7, 21]` without sorting the whole list twice. Print the result.",
    starter: `numbers = [12, 4, 19, 19, 7, 21]\n\n# find the second largest distinct value\n\nprint(result)`,
    hint: "Use a set to remove duplicates, then sorted(..., reverse=True)[1].",
  },
  {
    id: "C4",
    title: "Reverse the words",
    brief: "Take `sentence = \"Python makes thinking visible\"` and print the words in reverse order: `visible thinking makes Python`.",
    starter: `sentence = "Python makes thinking visible"\n\n# split, reverse the list, join with spaces\n\nprint(result)`,
    hint: "`sentence.split()` gives a list; `[::-1]` reverses it; `\" \".join(...)` puts it back together.",
  },
  {
    id: "C5",
    title: "Build a dictionary",
    brief: "Combine `names = [\"Ada\", \"Grace\", \"Alan\"]` and `scores = [97, 88, 91]` into a dictionary, then print it.",
    starter: `names = ["Ada", "Grace", "Alan"]\nscores = [97, 88, 91]\n\n# build a name -> score dictionary\n\nprint(result)`,
    hint: "`dict(zip(names, scores))` is the shortest path. A comprehension works too.",
  },
  {
    id: "C6",
    title: "Flatten the grid",
    brief: "Turn `[[1, 2], [3, 4], [5, 6]]` into `[1, 2, 3, 4, 5, 6]` with a single comprehension.",
    starter: `grid = [[1, 2], [3, 4], [5, 6]]\n\nflat = []\nprint(flat)`,
    hint: "Two fors in one comprehension: `[n for row in grid for n in row]`.",
  },
  {
    id: "C7",
    title: "Palindrome check",
    brief: "Write code that prints `True` when `phrase = \"Never odd or even\"` is a palindrome, ignoring spaces and case.",
    starter: `phrase = "Never odd or even"\n\n# clean it, reverse it, compare\n\nprint(result)`,
    hint: "Remove spaces with replace(\" \", \"\"), lowercase it, then compare to its reverse.",
  },
  {
    id: "C8",
    title: "FizzBuzz, mini",
    brief: "Print the numbers 1 to 15, replacing multiples of 3 with Fizz and multiples of 5 with Buzz. Multiples of both are FizzBuzz.",
    starter: `for n in range(1, 16):\n    # your branches here\n    print(n)`,
    hint: "Check n % 15 first, then n % 3, then n % 5.",
  },
];

export function challengeForToday() {
  const today = parseDate(dayKey());
  const start = new Date(today.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((today - start) / 86400000);
  return CHALLENGES[dayOfYear % CHALLENGES.length];
}
