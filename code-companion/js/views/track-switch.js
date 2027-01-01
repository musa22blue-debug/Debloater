// The one control that makes the two tracks obvious, on both track pages.
import { TRACKS } from "../data/tracks.js";

export function trackSwitchHtml(active) {
  const [python, godot] = TRACKS;
  const logos = { python: "./assets/images/python-icon.png", godot: "./assets/images/godot-icon.png" };
  const tab = (id, href, title, sub) => `
    <a class="track-tab ${active === id ? "active" : ""}" href="${href}" ${active === id ? 'aria-current="page"' : ""}>
      <span class="tt-ico"><img src="${logos[id]}" alt="" width="26" height="26" /></span>
      <span class="tt-copy"><b>${title}</b><small>${sub}</small></span>

    </a>`;
  return `<nav class="track-switch" aria-label="Choose a track">
    ${tab("python", "#/course", "Python course", `${python.lessons.length} lessons · the language`)}
    ${tab("godot", "#/godot", "Godot track", `${godot.lessons.length} lessons · make a game`)}
  </nav>`;
}
