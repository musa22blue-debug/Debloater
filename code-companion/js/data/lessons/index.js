import { M1 } from "./m1.js";
import { M2 } from "./m2.js";
import { M3 } from "./m3.js";
import { M4 } from "./m4.js";
import { M5 } from "./m5.js";
import { M6 } from "./m6.js";
import { M7 } from "./m7.js";
import { M8 } from "./m8.js";
import { MODULES } from "../course.js";

export { MODULES };

export const LESSONS = [...M1, ...M2, ...M3, ...M4, ...M5, ...M6, ...M7, ...M8]
  .sort((a, b) => a.number - b.number);

export const LESSON_BY_ID = new Map(LESSONS.map((lesson) => [lesson.id, lesson]));
export const MODULE_BY_ID = new Map(MODULES.map((module) => [module.id, module]));


export function lessonsFor(moduleId) {
  return LESSONS.filter((lesson) => lesson.m === moduleId);
}

export function positionOf(id) {
  return LESSONS.findIndex((lesson) => lesson.id === id);
}

export function neighbours(id) {
  const index = positionOf(id);
  return {
    previous: index > 0 ? LESSONS[index - 1] : null,
    next: index >= 0 && index < LESSONS.length - 1 ? LESSONS[index + 1] : null,
  };
}

