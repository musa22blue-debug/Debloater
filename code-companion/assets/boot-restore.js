// Code Companion — restore the saved appearance before first paint (no theme flash).
// External file: the app's Content Security Policy blocks inline scripts.
  // Restore appearance before first paint so there is no flash.
  (function () {
    try {
      var raw = localStorage.getItem("code-companion.v1");
      var s = raw ? (JSON.parse(raw).settings || {}) : {};
      var root = document.documentElement;
      var theme = s.theme || "light";
      if (theme === "system") theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      root.dataset.theme = theme;
      root.dataset.accent = s.accent || "violet";
      root.dataset.bg = s.background || "aurora";
      var glass = typeof s.glass === "number" ? s.glass : 62;
      var blur = typeof s.glassBlur === "number" ? s.glassBlur : 26;
      root.style.setProperty("--glass-alpha", (glass / 100).toFixed(2));
      root.style.setProperty("--glass-blur", blur + "px");
      var eye = s.eyeSaver ? (typeof s.eyeStrength === "number" ? s.eyeStrength : 30) : 0;
      root.style.setProperty("--eye", (eye / 100).toFixed(2));
      if (s.motion === false) root.dataset.motion = "off";
      var scale = typeof s.fontScale === "number" ? s.fontScale : 100;
      root.style.setProperty("--font-scale", (scale / 100).toFixed(2));
      var codeScale = typeof s.codeScale === "number" ? s.codeScale : 100;
      root.style.setProperty("--code-scale", (codeScale / 100).toFixed(2));
      var corner = typeof s.corner === "number" ? Math.max(8, Math.min(30, s.corner)) : 18;
      root.style.setProperty("--r-xl", (corner + 10) + "px");
      root.style.setProperty("--r-lg", corner + "px");
      root.style.setProperty("--r-md", Math.max(8, corner - 5) + "px");
      root.style.setProperty("--r-sm", Math.max(6, corner - 9) + "px");
      root.dataset.font = ["editorial", "clean", "literary", "technical"].includes(s.fontStyle) ? s.fontStyle : "editorial";
      if (typeof s.accentCustom === "string" && /^#[0-9a-f]{6}$/i.test(s.accentCustom)) {
        var rgb = [1, 3, 5].map(function (i) { return parseInt(s.accentCustom.slice(i, i + 2), 16); });
        root.dataset.accent = "custom";
        root.style.setProperty("--accent", s.accentCustom);
        root.style.setProperty("--accent-2", s.accentCustom);
        root.style.setProperty("--accent-rgb", rgb.join(", "));
        root.style.setProperty("--accent-soft", "rgba(" + rgb.join(", ") + ", 0.12)");
        root.style.setProperty("--accent-softer", "rgba(" + rgb.join(", ") + ", 0.07)");
      }
      // Compact sidebar: remember the choice and mark the shell before the app script runs.
      if (localStorage.getItem("code-companion.sidebarCompact") === "1") {
        root.dataset.sbCompact = "1";
        var markCompact = function () {
          var app = document.getElementById("app");
          if (app) app.classList.add("sb-compact");
        };
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", markCompact);
        else markCompact();
      }
    } catch (e) {}
  })();
