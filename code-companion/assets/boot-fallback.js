// Code Companion — visible boot fallback so a slow module or a crash never leaves a blank page.
// External file: the app's Content Security Policy blocks inline scripts and inline handlers.
(function () {
  var button = document.getElementById("bootReload");
  if (button) button.addEventListener("click", function () { window.location.reload(); });
    // A visible fallback, so a slow module or a crash never leaves a blank page.
    window.setTimeout(function () {
      var boot = document.getElementById('boot');
      if (!boot || boot.classList.contains('gone')) return;
      var message = document.getElementById('bootMsg');
      if (message) message.textContent = 'Still loading. If this takes more than a few seconds, reload.';
      var button = document.getElementById('bootReload');
      if (button) button.hidden = false;
    }, 9000);
})();
