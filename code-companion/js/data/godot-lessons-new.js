// New Godot 4.5 lessons G16-G45, split across three files for easy editing.
import { GODOT_NEW_LESSONS as A } from "./godot-lessons-g16.js";
import { GODOT_NEW_LESSONS as B } from "./godot-lessons-g26.js";
import { GODOT_NEW_LESSONS as C } from "./godot-lessons-g36.js";
import { GODOT_CREATE_EXERCISES } from "./godot-lessons-create.js";

export const GODOT_LESSONS_NEW = [...A, ...B, ...C].map((lesson) => ({
  ...lesson,
  exercises: [...lesson.exercises, GODOT_CREATE_EXERCISES[lesson.id]],
}));
