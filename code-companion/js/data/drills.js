// A small, deterministic review set. The same three questions all day,
// built from lessons the learner has already finished (or a gentle warm-up).
import { LESSONS } from "./lessons/index.js";
import { GODOT_LESSONS } from "./godot.js";
import { dayKey } from "../util.js";

const ALL = [...LESSONS, ...GODOT_LESSONS];

function hash(text) {
  let value = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function shuffled(list, seed) {
  const copy = [...list];
  let state = seed || 1;
  const random = () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

/**
 * Three questions, each from a different lesson. Completed lessons come first;
 * with fewer than three finished lessons the set becomes a low-pressure warm-up
 * from the start of the course.
 */
export function buildDailyDrill(completedIds = [], date = dayKey(), preferredTrack = "python") {
  const completed = new Set(Array.isArray(completedIds) ? completedIds : []);
  const ready = ALL.filter((lesson) => completed.has(lesson.id) && lesson.quiz?.length);
  const warmup = ready.length < 3;
  const preferred = ALL.filter((lesson) => lesson.quiz?.length && (preferredTrack === "godot" ? lesson.track === "godot" : lesson.track !== "godot"));
  // A warm-up must stay near the start of the track, not jump to lesson 38.
  const early = preferred.slice(0, 5);
  const pool = warmup ? [...ready, ...early.filter((lesson) => !completed.has(lesson.id))] : ready;
  const fallback = warmup ? preferred : pool;
  const seed = hash(date);
  const lessons = shuffled(pool.length >= 3 ? pool : fallback, seed).slice(0, 3);
  return lessons.map((lesson, index) => {
    const quizIndex = Math.floor(seed / (index + 1)) % lesson.quiz.length;
    const question = lesson.quiz[quizIndex];
    const order = shuffled(question.options.map((_, optionIndex) => optionIndex), seed + 31 * (index + 1) + quizIndex);
    const track = lesson.track === "godot" ? "godot" : "python";
    return {
      id: `${date}:${lesson.id}:${quizIndex}`,
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      lessonNumber: lesson.number,
      lessonLabel: track === "godot" ? `G${String(lesson.number).padStart(2, "0")}` : String(lesson.number),
      track,
      question: question.q,
      options: order.map((optionIndex) => question.options[optionIndex]),
      answer: order.indexOf(question.answer),
      why: question.why,
      warmup,
    };
  });
}
