// Two tracks share one lesson view, one progress store and one search.
import { LESSONS, MODULES } from "./lessons/index.js";
import { GODOT_LESSONS, GODOT_MODULES } from "./godot.js";

export const TRACKS = [
  {
    id: "python",
    name: "Python",
    label: "Python course",
    blurb: "The language, from print() to a tested project.",
    href: "#/course",
    lessons: LESSONS,
    modules: MODULES,
  },
  {
    id: "godot",
    name: "Godot + GDScript",
    label: "Godot track",
    blurb: "Game code you can see: install Godot, build a 2D game, export it.",
    href: "#/godot",
    lessons: GODOT_LESSONS,
    modules: GODOT_MODULES,
  },
];

export const PYTHON_TRACK = TRACKS[0];
export const GODOT_TRACK = TRACKS[1];

export const ALL_LESSONS = [...LESSONS, ...GODOT_LESSONS];
export const ALL_LESSON_BY_ID = new Map(ALL_LESSONS.map((lesson) => [lesson.id, lesson]));
export const ALL_LESSON_IDS = new Set(ALL_LESSONS.map((lesson) => lesson.id));

export function trackOf(lesson) {
  return lesson?.track === "godot" ? GODOT_TRACK : PYTHON_TRACK;
}

export function moduleOf(lesson) {
  return trackOf(lesson).modules.find((module) => module.id === lesson?.m) || null;
}

export function positionInTrack(lesson) {
  return trackOf(lesson).lessons.findIndex((item) => item.id === lesson.id);
}

export function neighboursInTrack(lesson) {
  const list = trackOf(lesson).lessons;
  const index = positionInTrack(lesson);
  return {
    previous: index > 0 ? list[index - 1] : null,
    next: index >= 0 && index < list.length - 1 ? list[index + 1] : null,
  };
}
