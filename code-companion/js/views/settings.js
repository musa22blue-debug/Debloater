import { LESSONS } from "../data/lessons/index.js";
import { HOMEWORK } from "../data/homework.js";
import {
  s, setSetting, saveSettings, resetPreferences, setName,
  exportState, importState, resetProgress, clearAll,
} from "../state.js";
import { setFocusMinutes } from "../focus.js";
import { openRefine } from "../refine.js";
import {
  APP_CODENAME, APP_VERSION, AVATAR_COLORS, VIBE_PRESETS, avatarColorFor, cleanDisplayName, displayNameIssue, initials, presetById, roleLabel,
} from "../cc/gate-core.js";
import { getSession, isOwner, lockApp, openAccountModal, signOut, updateDisplayName } from "../cc/auth.js";
import { checkNow as checkUpdatesForSettings, getUpdateState, onUpdateChange, openUpdateDialog, openWhatsNew } from "../cc/updater.js";
import { isTauri, invoke } from "../cc/bridge.js";
import {
  accentContrast, applyAppearance, confirmDialog, dayKey, download, esc, icon, isEyeActive, readableAccent, toast,
} from "../util.js";
import { tone } from "../sound.js";
import { licenceApiBodyHtml, wireLicenceApi } from "../licence.js";
import { bindSystemCheck, systemCheckHtml } from "./system-check.js";

const VERSION = `${APP_VERSION} \u00B7 ${APP_CODENAME}`;
let eyeWatch = null;
let navSpy = null;
let navJumpPaint = null;
const GLASS_PRESETS = [
  { id: "crystal", label: "Crystal", glass: 42, blur: 34 },
  { id: "frosted", label: "Frosted", glass: 62, blur: 26 },
  { id: "dense", label: "Dense", glass: 78, blur: 18 },
  { id: "solid", label: "Solid", glass: 100, blur: 0 },
];

function activePreset() {
  return GLASS_PRESETS.find((preset) => preset.glass === Number(s.settings.glass) && preset.blur === Number(s.settings.glassBlur))?.id || "";
}

const SHAPE_CORNERS = { sharp: 8, balanced: 18, rounded: 28 };
function shapeNow() {
  const corner = Number(s.settings.corner ?? 18);
  if (SHAPE_CORNERS[s.settings.shape] === corner) return s.settings.shape;
  return corner <= 12 ? "sharp" : corner <= 23 ? "balanced" : "rounded";
}

function eyeDescription(active) {
  return `Adds a warm filter over every page. ${active ? "Currently active." : "Currently off."}`;
}

function accountSectionHtml() {
  const user = getSession()?.user;
  if (!user) return "";
  return `
      <section class="set-group card" id="set-account">
        <h2>${icon("user")} Account</h2>
        <p>You are signed in on this PC. Your account protects the app here; it is not a cloud login and it does not encrypt the disk.</p>
        <div class="acct-strip">
          <span class="cc-avatar" data-avatar="${esc(avatarColorFor(user))}" style="--sz:54px">${esc(initials(user.displayName || user.username))}</span>
          <div class="acct-strip-copy"><b>${esc(user.displayName)}</b><small>@${esc(user.username)} · ${esc(roleLabel(user))} · joined ${esc(new Date(user.createdAt || Date.now()).toLocaleDateString(undefined, { month: "long", year: "numeric" }))}</small></div>
          <span class="pill ${user.role === "owner" ? "accent" : "good"}">${icon(user.role === "owner" ? "crown" : "check")} ${esc(roleLabel(user))}</span>
        </div>
        <div class="set-row">
          <div><div class="set-label">Profile, password &amp; recovery code</div><div class="set-desc">Change your display name or avatar colour, set a new password, or get a fresh recovery code. A new password closes every other session.</div></div>
          <button class="btn secondary sm" id="openAccountBtn" type="button">${icon("user")} Account settings</button>
        </div>
        <div class="set-row">
          <div><div class="set-label">Lock or sign out</div><div class="set-desc">Locking asks for your password again. Signing out ends this session; the app asks who you are on the next launch.</div></div>
          <div class="row" style="gap:6px">
            <button class="btn secondary sm" id="lockNow" type="button">${icon("lock")} Lock now</button>
            <button class="btn quiet sm" id="signOutBtn" type="button">${icon("logout")} Sign out</button>
          </div>
        </div>
        <p class="pref-note">Shortcut: <kbd>Ctrl</kbd>+<kbd>L</kbd> locks the app. Five wrong passwords lock sign-in for a short time. Your recovery code is the only way to reset a forgotten password.</p>
      </section>`;
}

export function render(root) {
  if (eyeWatch) {
    window.clearInterval(eyeWatch);
    eyeWatch = null;
  }
  if (navSpy) {
    navSpy();
    navSpy = null;
  }
  const eyeActive = isEyeActive(s.settings);
  root.dataset.page = "settings";
  root.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Settings</div>
        <h1>Make it yours, then forget about it</h1>
        <p class="page-sub">Appearance, personal touches, reading comfort, your account and updates. Everything is stored on this PC and applies instantly — no save button to forget.</p>
      </div>
      <div class="page-actions">
        <button class="btn secondary sm" id="resetPrefs" type="button">${icon("refresh")} Reset appearance</button>
      </div>
    </div>

    <nav class="settings-nav" aria-label="Settings sections">
      <button type="button" data-jump="set-appearance">Appearance</button>
      <button type="button" data-jump="set-feel">Feel</button>
      <button type="button" data-jump="set-eye">Eye comfort</button>
      <button type="button" data-jump="set-learning">Learning</button>
      <button type="button" data-jump="set-api">API</button>
      <button type="button" data-jump="set-study">Study rhythm</button>
      <button type="button" data-jump="set-account">Account</button>
      <button type="button" data-jump="set-updates">Updates</button>
      <button type="button" data-jump="set-check">System check</button>
      <button type="button" data-jump="set-data">Data</button>
    </nav>

    <div class="settings-grid">
      <section class="set-group card" id="set-appearance">
        <h2>${icon("palette")} Appearance</h2>
        <p>Theme, type, corners and the liquid-glass surface. Every change is live.</p>
        <div class="appearance-preview" aria-label="Live appearance preview">
          <div class="ap-top">
            <img class="ap-mark brand-logo" src="./assets/brand/icon.svg" alt="" width="34" height="34" />
            <span class="ap-brand"><b>Code Companion</b><small>Your preview</small></span>
            <span class="pill good">${icon("check")} Live</span>
          </div>
          <div class="ap-body">
            <div class="ap-copy"><span class="eyebrow">Lesson 12 · Building blocks</span><b>Make it clear, then make it work.</b><p>Type, colour and corners update as you choose.</p></div>
            <div class="ap-actions"><span class="btn primary sm">${icon("play")} Run code</span><span class="btn secondary sm">${icon("book")} Read</span></div>
          </div>
          <div class="ap-icons" aria-hidden="true">${["home", "book", "terminal", "sparkle", "target", "chart"].map((name) => `<span>${icon(name)}</span>`).join("")}</div>
        </div>
        <div class="set-row align-start vibe-row">
          <div><div class="set-label">Vibe</div><div class="set-desc">One click sets theme, accent, typeface and background together.</div></div>
          <div class="vibe-grid" role="group" aria-label="Vibe presets">
            ${VIBE_PRESETS.map((preset) => `<button type="button" class="vibe-tile ${s.settings.theme === preset.theme && s.settings.accent === preset.accent && s.settings.background === preset.background && s.settings.fontStyle === preset.fontStyle ? "active" : ""}" data-vibe="${preset.id}" aria-pressed="${s.settings.theme === preset.theme && s.settings.accent === preset.accent && s.settings.background === preset.background && s.settings.fontStyle === preset.fontStyle}"><span class="vibe-swatch" aria-hidden="true">${preset.swatches.map((color) => `<i style="background:${color}"></i>`).join("")}</span><span><b>${esc(preset.name)}</b><small>${esc(preset.blurb)}</small></span></button>`).join("")}
          </div>
        </div>
        <div class="set-row">
          <div><div class="set-label">Theme</div><div class="set-desc">Follow the system or pin one.</div></div>
          <div class="seg" role="group" aria-label="Theme">
            ${[["light", "Light"], ["dark", "Dark"], ["system", "Auto"]].map(([value, label]) => `<button type="button" data-theme-value="${value}" class="${s.settings.theme === value ? "active" : ""}" aria-pressed="${s.settings.theme === value}">${label}</button>`).join("")}
          </div>
        </div>
        <div class="set-row align-start">
          <div><div class="set-label">Accent</div><div class="set-desc">Used for links, focus and progress. Pick a palette or your own colour.</div></div>
          <div class="accent-side">
          <div class="accent-picker">
            <div class="swatches">
              ${["violet", "blue", "mint", "peach", "rose", "amber", "cyan"].map((tone) => `<button class="swatch ${tone} ${!s.settings.accentCustom && s.settings.accent === tone ? "active" : ""}" type="button" data-accent="${tone}" aria-label="${tone} accent" aria-pressed="${!s.settings.accentCustom && s.settings.accent === tone}"></button>`).join("")}
            </div>
            <label class="custom-color" title="Choose a custom accent colour">
              <input type="color" data-color="accentCustom" value="${s.settings.accentCustom || "#6c5cf6"}" aria-label="Custom accent colour" />
              <span>Custom</span>
            </label>
          </div>
          <p class="accent-contrast" data-accent-contrast aria-live="polite"></p>
          </div>
        </div>
        <div class="set-row align-start">
          <div><div class="set-label">Typeface</div><div class="set-desc">A mood for the whole app, including headings and code labels.</div></div>
          <div class="font-grid" role="group" aria-label="Typeface">
            ${[["editorial", "Editorial", "Aa", "Instrument Serif"], ["clean", "Clean", "Aa", "Inter"], ["literary", "Literary", "Aa", "Georgia"], ["technical", "Technical", "Aa", "JetBrains"]].map(([value, label, sample, family]) => `<button type="button" class="font-tile ${s.settings.fontStyle === value ? "active" : ""}" data-font-style="${value}" aria-pressed="${s.settings.fontStyle === value}"><b style="font-family:${family === "Inter" ? "var(--font)" : family === "Georgia" ? "Georgia, serif" : family === "Instrument Serif" ? "var(--font-display)" : "var(--mono)"}">${sample}</b><span>${label}</span></button>`).join("")}
          </div>
        </div>
        <div class="set-row">
          <div><div class="set-label">Corner roundness</div><div class="set-desc">Soft corners for cards, panels and buttons.</div></div>
          <div class="set-control">
            <input class="range" type="range" min="8" max="30" step="1" value="${s.settings.corner}" data-range="corner" aria-label="Corner roundness" />
            <span class="range-val" data-val="corner">${s.settings.corner}px</span>
          </div>
        </div>
        <div class="set-row align-start">
          <div><div class="set-label">Shape</div><div class="set-desc">How round cards, buttons and panels feel. Sharp is crisp; Rounded is soft.</div></div>
          <div class="seg shape-seg" role="group" aria-label="Shape">
            ${[["sharp", "Sharp"], ["balanced", "Balanced"], ["rounded", "Rounded"]].map(([value, label]) => `<button type="button" data-shape="${value}" class="${shapeNow() === value ? "active" : ""}" aria-pressed="${shapeNow() === value}"><span class="shape-sw ${value}" aria-hidden="true"></span>${label}</button>`).join("")}
          </div>
        </div>
        <div class="set-row">
          <div><div class="set-label">Background</div><div class="set-desc">The colour field behind the glass.</div></div>
          <div class="bg-tiles">
                          ${[["aurora", "Aurora"], ["dune", "Dune"], ["mint", "Mint"], ["dusk", "Dusk"], ["ember", "Ember"], ["tide", "Tide"], ["bloom", "Bloom"], ["slate", "Slate"]].map(([value, label]) => `<button class="bg-tile ${value} ${s.settings.background === value ? "active" : ""}" type="button" data-background="${value}" aria-label="${label} background" aria-pressed="${s.settings.background === value}"><span>${label}</span></button>`).join("")}
          </div>
        </div>
        <div class="set-row">
          <div><div class="set-label">Glass preset</div><div class="set-desc">How much the surfaces frost what is behind them.</div></div>
          <div class="eyebrow-select">
            ${GLASS_PRESETS.map((preset) => `<button class="chip ${activePreset() === preset.id ? "active" : ""}" type="button" data-glass-preset="${preset.id}" aria-pressed="${activePreset() === preset.id}">${preset.label}</button>`).join("")}
          </div>
        </div>
        <div class="set-row">
          <div><div class="set-label">Glass opacity</div><div class="set-desc">Higher is more solid, lower is more see-through.</div></div>
          <div class="set-control">
            <input class="range" type="range" min="25" max="100" step="1" value="${s.settings.glass}" data-range="glass" aria-label="Glass opacity" />
            <span class="range-val" data-val="glass">${s.settings.glass}%</span>
          </div>
        </div>
        <div class="set-row">
          <div><div class="set-label">Background blur</div><div class="set-desc">The softness behind each panel.</div></div>
          <div class="set-control">
            <input class="range" type="range" min="0" max="40" step="1" value="${s.settings.glassBlur}" data-range="glassBlur" aria-label="Background blur" />
            <span class="range-val" data-val="glassBlur">${s.settings.glassBlur}px</span>
          </div>
        </div>
        <div class="set-row">
          <div><div class="set-label">Animations</div><div class="set-desc">Gentle entrances and transitions. Turning this off keeps everything instant.</div></div>
          <button class="switch" type="button" role="switch" aria-checked="${s.settings.motion !== false}" data-switch="motion" aria-label="Animations"></button>
        </div>
        <p class="pref-note">Liquid glass works best with the blur above 18 and opacity under 80. The app respects your system's reduced-motion setting too.</p>
      </section>

      <section class="set-group card" id="set-feel">
        <h2>${icon("sliders")} Feel</h2>
        <p>Small touches that make the app feel like yours: spacing, sound and how much the app cheers for you.</p>
        <div class="set-row">
          <div><div class="set-label">Layout density</div><div class="set-desc">Cozy has more air. Compact fits more on screen for long study sessions.</div></div>
          <div class="seg" role="group" aria-label="Layout density">
            ${[["cozy", "Cozy"], ["compact", "Compact"]].map(([value, label]) => `<button type="button" data-density="${value}" class="${(s.settings.density || "cozy") === value ? "active" : ""}" aria-pressed="${(s.settings.density || "cozy") === value}">${label}</button>`).join("")}
          </div>
        </div>
        <div class="set-row">
          <div><div class="set-label">App sounds</div><div class="set-desc">Soft ticks, toggles and chimes for clicks, saves and warnings. Made on this PC, with no sound files.</div></div>
          <button class="switch" type="button" role="switch" aria-checked="${s.settings.uiSounds !== false}" data-switch="uiSounds" aria-label="App sounds"></button>
        </div>
        <div class="set-row">
          <div><div class="set-label">Sound volume</div><div class="set-desc">Scales every sound to one comfortable level. Drag it while sounds are on to hear a tick.</div></div>
          <div class="set-control">
            <input class="range" type="range" min="0" max="100" step="5" value="${Number(s.settings.soundVolume ?? 60)}" data-range="soundVolume" aria-label="Sound volume" />
            <span class="range-val" data-val="soundVolume">${Number(s.settings.soundVolume ?? 60)}%</span>
          </div>
        </div>
        <div class="set-row">
          <div><div class="set-label">Celebrations</div><div class="set-desc">Confetti when you finish a lesson or hit a goal.</div></div>
          <div class="seg" role="group" aria-label="Celebrations">
            ${[["full", "Full"], ["subtle", "Subtle"], ["off", "Off"]].map(([value, label]) => `<button type="button" data-celebrate="${value}" class="${(s.settings.celebrate || "full") === value ? "active" : ""}" aria-pressed="${(s.settings.celebrate || "full") === value}">${label}</button>`).join("")}
          </div>
        </div>
        <p class="pref-note">Saved per account. Confetti stays off when animations are off; sounds follow their own switch and volume.</p>
      </section>

      <section class="set-group card" id="set-eye">
        <h2>${icon("eye")} Eye comfort</h2>
        <p>Warm the screen for long evening sessions. This is a colour overlay, not a monitor setting.</p>
        <div class="set-row">
          <div><div class="set-label">Eye saver</div><div class="set-desc" data-eye-desc>${eyeDescription(eyeActive)}</div></div>
          <button class="switch" type="button" role="switch" aria-checked="${eyeActive}" data-switch="eyeSaver" aria-label="Eye saver"></button>
        </div>
        <div class="set-row">
          <div><div class="set-label">Warmth</div><div class="set-desc">Subtle at 20, noticeable at 45, very warm at 70.</div></div>
          <div class="set-control">
            <input class="range" type="range" min="10" max="80" step="5" value="${s.settings.eyeStrength}" data-range="eyeStrength" aria-label="Eye saver strength" />
            <span class="range-val" data-val="eyeStrength">${s.settings.eyeStrength}%</span>
          </div>
        </div>
        <div class="set-row">
          <div><div class="set-label">Schedule</div><div class="set-desc">Turn on automatically between these times.</div></div>
          <button class="switch" type="button" role="switch" aria-checked="${Boolean(s.settings.eyeSchedule?.enabled)}" data-switch="eyeSchedule" aria-label="Eye saver schedule"></button>
        </div>
        <div class="set-row" style="flex-wrap:wrap">
          <div><div class="set-label">Active hours</div><div class="set-desc">Local time. Overnight ranges work.</div></div>
          <div class="set-control">
            <input class="input" type="time" value="${s.settings.eyeSchedule?.on || "20:00"}" data-time="eyeOn" aria-label="Eye saver starts" />
            <span class="tiny">to</span>
            <input class="input" type="time" value="${s.settings.eyeSchedule?.off || "07:00"}" data-time="eyeOff" aria-label="Eye saver ends" />
          </div>
        </div>
        <div class="hr"></div>
        <h2 style="font-size:13px">${icon("sun")} Reading</h2>
        <p style="margin-bottom:10px">Sizes affect lesson text and code separately.</p>
        <div class="set-row">
          <div><div class="set-label">Lesson text</div><div class="set-desc">Comfortable reading size.</div></div>
          <div class="set-control">
            <input class="range" type="range" min="85" max="130" step="5" value="${s.settings.fontScale}" data-range="fontScale" aria-label="Lesson text size" />
            <span class="range-val" data-val="fontScale">${s.settings.fontScale}%</span>
          </div>
        </div>
        <div class="set-row">
          <div><div class="set-label">Code size</div><div class="set-desc">Editor and code blocks.</div></div>
          <div class="set-control">
            <input class="range" type="range" min="85" max="140" step="5" value="${s.settings.codeScale}" data-range="codeScale" aria-label="Code size" />
            <span class="range-val" data-val="codeScale">${s.settings.codeScale}%</span>
          </div>
        </div>
      </section>

      <section class="set-group card" id="set-learning">
        <h2>${icon("graduation")} Learning</h2>
        <p>How much the app nudges you, and how strict it is.</p>
        <div class="set-row">
          <div><div class="set-label">Daily XP goal</div><div class="set-desc">A small target on Home. Lessons, practice, reviews, Daily 3 and homework all count.</div></div>
          <select class="select" data-select="dailyGoal" aria-label="Daily XP goal">
            ${[10, 20, 30, 50, 75].map((value) => `<option value="${value}" ${Number(s.settings.dailyGoal) === value ? "selected" : ""}>${value} XP</option>`).join("")}
          </select>
        </div>
        <div class="set-row">
          <div><div class="set-label">Strict mode</div><div class="set-desc">Require the check question before a lesson can be marked complete.</div></div>
          <button class="switch" type="button" role="switch" aria-checked="${s.settings.strictMode === true}" data-switch="strictMode" aria-label="Strict mode"></button>
        </div>
        <div class="set-row">
          <div><div class="set-label">Focus home</div><div class="set-desc">Hide the outcomes, course map and arcade teaser on Home. Keep the next step and Daily 3.</div></div>
          <button class="switch" type="button" role="switch" aria-checked="${s.settings.focusHome === true}" data-switch="focusHome" aria-label="Focus home"></button>
        </div>
        <div class="set-row">
          <div><div class="set-label">Daily challenge</div><div class="set-desc">Show the small extra task on Home. Turn it off if it distracts you.</div></div>
          <button class="switch" type="button" role="switch" aria-checked="${s.settings.showChallenge !== false}" data-switch="showChallenge" aria-label="Daily challenge"></button>
        </div>
        <p class="pref-note">Strict mode is off by default. It is a commitment device, not a punishment: you can answer the check at any time and then complete the lesson.</p>
      </section>

      <section class="set-group card" id="set-study">
        <h2>${icon("timer")} Study rhythm</h2>
        <p>Defaults for the timetable and the focus timer.</p>
        <div class="set-row">
          <div><div class="set-label">Session length</div><div class="set-desc">How long a study block lasts by default.</div></div>
          <select class="select" data-select="studyTimer" aria-label="Default session length">
            ${[15, 25, 35, 50].map((value) => `<option value="${value}" ${Number(s.settings.studyTimer) === value ? "selected" : ""}>${value} min</option>`).join("")}
          </select>
        </div>
        <div class="set-row">
          <div><div class="set-label">Reminder time</div><div class="set-desc">Shown at the top of your timetable.</div></div>
          <input class="input" type="time" value="${s.timetable.reminderTime || "18:30"}" data-time="reminder" aria-label="Study reminder time" />
        </div>
        <div class="set-row">
          <div><div class="set-label">Default watch tab</div><div class="set-desc">Videos opens selected videos for each lesson (plus full courses), Walkthrough steps through the lesson's code offline, and Docs opens official references for the lesson.</div></div>
          <div class="seg" role="group" aria-label="Default watch tab">
            <button type="button" data-video-tab="walkthrough" class="${!["video", "docs"].includes(s.settings.videoTab) ? "active" : ""}" aria-pressed="${!["video", "docs"].includes(s.settings.videoTab)}">Walkthrough</button>
            <button type="button" data-video-tab="video" class="${s.settings.videoTab === "video" ? "active" : ""}" aria-pressed="${s.settings.videoTab === "video"}">Videos</button>
            <button type="button" data-video-tab="docs" class="${s.settings.videoTab === "docs" ? "active" : ""}" aria-pressed="${s.settings.videoTab === "docs"}">Docs</button>
          </div>
        </div>
        <div class="set-row">
          <div><div class="set-label">Your name</div><div class="set-desc">Your account name, used in the greeting and sidebar. Nothing is sent anywhere.</div></div>
          <input class="input" id="displayName" value="${esc(s.profile.name || "Guest")}" maxlength="40" aria-label="Your display name" />
        </div>
      </section>

      ${accountSectionHtml()}

      <section class="set-group card" id="set-api">
        <h2>${icon("key")} API</h2>
        <p>Refine AI 6 needs a licence key for this account. Your key is shown here. Enter it when you open Refine AI to unlock it on this PC.</p>
        <div class="set-row">
          <div><div class="set-label">Refine AI 6</div><div class="set-desc">A local-first study copilot with separate Python and Godot chats and a full studio. The studio runs a real local language model through Refine AI 6's built-in llama.cpp engine (download a model in Models), with optional external providers (llama.cpp server, LM Studio, OpenAI-compatible), a local knowledge base with citations, web research, checked tools, memory controls, LoRA fine-tuning helpers and a real benchmark suite.</div></div>
          <button class="btn secondary sm refine-ask" id="openRefineSettings" type="button">${icon("sparkle")} Open</button>
        </div>
        <div data-licence-api>${licenceApiBodyHtml()}</div>
      </section>

      <section class="set-group card" id="set-updates">
        <h2>${icon("update")} Updates</h2>
        <p>Code Companion checks its update feed on every launch. A newer version shows a Software Update window with what is new.</p>
        <div class="update-card" id="settingsUpdateCard">
          <div class="update-card-main">
            <img src="./assets/brand/icon.svg" alt="" width="46" height="46" />
            <div><b>Code Companion ${esc(APP_VERSION)}</b><small>“${esc(APP_CODENAME)}” · channel <span data-upd-channel>stable</span> · <span data-upd-status>checking…</span></small></div>
          </div>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button class="btn primary sm" id="settingsCheckUpdates" type="button">${icon("refresh")} Check for updates</button>
            <button class="btn secondary sm" id="settingsWhatsNew" type="button">${icon("sparkle")} What's new</button>
            ${isOwner() ? `<a class="btn ghost sm" href="#/admin/updates">${icon("shield")} Update settings</a>` : ""}
          </div>
        </div>
        <p class="pref-note" data-upd-note>Updates use HTTPS only and every download must match its SHA-256 checksum. Only the owner account can install updates.</p>
      </section>

      <section class="set-group card" id="set-check">
        <h2>${icon("shield")} System check</h2>
        <p>Runs on every launch while the loading screen shows. It checks the app files against the build manifest, the desktop shell, the licence data, the local vault and this PC. It uses only local data and makes no network calls. If the app files or the shell do not match this build, Refine AI stays locked until you reinstall Code Companion from the official release.</p>
        ${systemCheckHtml()}
      </section>

      <section class="set-group card" id="set-data">
        <h2>${icon("file")} Data &amp; privacy</h2>
        <p>Your account's progress is one local JSON document on this PC, plus an optional Refine AI connection. No analytics. Network calls: the optional Python download, video embeds and thumbnails, update checks, and — only if you connect a model — your chosen Refine AI endpoint. That key stays on this PC and is not included in an export.</p>
        <div class="set-row">
          <div><div class="set-label">Export everything</div><div class="set-desc">Progress, notes, snippets, homework and settings.</div></div>
          <button class="btn secondary sm" id="exportAll" type="button">${icon("download")} Export</button>
        </div>
        <div class="set-row">
          <div><div class="set-label">Import a backup</div><div class="set-desc">Replaces the current state after a confirmation.</div></div>
          <button class="btn secondary sm" id="importAll" type="button">${icon("upload")} Import</button>
          <input type="file" id="importFile" accept="application/json,.json" hidden />
        </div>
        <div class="set-row">
          <div><div class="set-label">Reset progress</div><div class="set-desc">Keeps appearance and timetable preferences.</div></div>
          <button class="btn danger sm" id="resetLearning" type="button">Reset learning</button>
        </div>
        <div class="set-row">
          <div><div class="set-label">Erase all data</div><div class="set-desc">Removes everything and reloads a fresh app.</div></div>
          <button class="btn quiet sm" id="eraseAll" type="button">Erase all</button>
        </div>
        <div class="hr"></div>
        <h2 style="font-size:13px">${icon("info")} About</h2>
        <div class="row" style="margin-top:8px;gap:8px">
          <span class="pill">Version ${VERSION}</span>
          <span class="pill">${LESSONS.length} lessons</span>
          <span class="pill">${HOMEWORK.length} assignments</span>
          <span class="pill">Rust + Tauri shell</span>
        </div>
        <div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap">
          ${isOwner() ? `<button class="btn secondary sm" id="settingsOpenData" type="button">${icon("folder")} Open data folder</button>` : ""}
          <button class="btn ghost sm" id="settingsOpenAdmin" type="button" ${isOwner() ? "" : "hidden"}>${icon("shield")} Open admin</button>
        </div>
        <p class="pref-note">Code Companion ${esc(APP_VERSION)} runs in a Rust desktop shell with its own bundled fonts. Python runs in a Web Worker so a runaway loop cannot freeze the app. If the Python download fails, the lessons, notes and timetable still work; code can be copied into a local install.</p>
      </section>
    </div>
  `;

  const setActiveInGroup = (selector, attr, value) => {
    root.querySelectorAll(selector).forEach((button) => {
      const active = button.getAttribute(attr) === String(value);
      button.classList.toggle("active", active);
      if (button.getAttribute("role") === "tab") button.setAttribute("aria-selected", String(active));
      else button.setAttribute("aria-pressed", String(active));
    });
  };

  const paintShape = () => {
    setActiveInGroup("[data-shape]", "data-shape", shapeNow());
  };
  const paintContrast = () => {
    const note = root.querySelector("[data-accent-contrast]");
    if (!note) return;
    if (!s.settings.accentCustom) {
      note.dataset.state = "preset";
      note.textContent = "Using a preset accent. Pick Custom to check a colour's contrast.";
      return;
    }
    const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    const usable = readableAccent(s.settings.accentCustom, theme);
    const info = accentContrast(usable?.effective || s.settings.accentCustom);
    if (!info || !usable) {
      note.dataset.state = "bad";
      note.textContent = "Enter a 6-digit hex colour like #6c5cf6.";
      return;
    }
    note.dataset.state = info.warn ? "warn" : usable.adjusted ? "fair" : info.ok ? "good" : "fair";
    const surface = theme === "dark" ? "dark background" : "light background";
    const inkLine = `Using ${info.inkName} text on accent buttons (${info.inkRatio.toFixed(1)}:1).`;
    if (info.warn) {
      note.textContent = `Low contrast: ${info.onWhite.toFixed(1)}:1 against white, ${info.onDark.toFixed(1)}:1 against dark ink. Buttons and labels may be hard to read. Pick a darker or lighter colour.`;
    } else if (usable.adjusted) {
      note.textContent = `Adjusted to ${usable.effective} so links and controls stay readable on the ${surface} (${usable.ratio.toFixed(1)}:1). ${inkLine}`;
    } else {
      note.textContent = `Contrast check: ${usable.ratio.toFixed(1)}:1 on the ${surface}, ${info.onWhite.toFixed(1)}:1 against white, ${info.onDark.toFixed(1)}:1 against dark ink. ${inkLine}`;
    }
  };

  /* Settings section jumps with a scroll-spy highlight on the pill bar. */
  const jumpButtons = Array.from(root.querySelectorAll(".settings-nav [data-jump]"));
  navJumpPaint = (id) => {
    jumpButtons.forEach((button) => {
      const active = button.dataset.jump === id;
      button.classList.toggle("active", active);
      if (active) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    });
  };
  jumpButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.jump;
      const target = root.querySelector(`#${id}`);
      navJumpPaint?.(id);
      if (!target) return;
      // Measure where the bar sticks (computed top + height), not where it sits in flow.
      const bar = root.querySelector(".settings-nav");
      const barStyle = bar ? getComputedStyle(bar) : null;
      const stuckTop = barStyle && barStyle.position === "sticky" ? (parseFloat(barStyle.top) || 0) : 0;
      const edge = bar ? stuckTop + bar.getBoundingClientRect().height : 130;
      const top = Math.max(0, window.scrollY + target.getBoundingClientRect().top - Math.round(edge + 16));
      window.scrollTo({ top, behavior: document.documentElement.dataset.motion === "off" ? "auto" : "smooth" });
    });
  });
  if (jumpButtons.length) {
    const sections = Array.from(root.querySelectorAll(".set-group[id]"));
    let tick = 0;
    const paintSpy = () => {
      if (!root.isConnected || !sections.length) return;
      let current = sections[0].id;
      const bar = root.querySelector(".settings-nav");
      const barStyle = bar ? getComputedStyle(bar) : null;
      const barHeight = bar ? bar.getBoundingClientRect().height : 0;
      const stuckTop = barStyle && barStyle.position === "sticky" ? (parseFloat(barStyle.top) || 0) : 0;
      const edge = barHeight > 0 ? stuckTop + barHeight + 26 : 154;
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= edge) current = section.id;
      }
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 8;
      if (atBottom) current = sections[sections.length - 1].id;
      navJumpPaint?.(current);
    };
    const onScroll = () => {
      if (tick) return;
      tick = window.requestAnimationFrame(() => { tick = 0; paintSpy(); });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    paintSpy();
    navSpy = () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (tick) window.cancelAnimationFrame(tick);
    };
  }

  root.querySelectorAll("[data-theme-value]").forEach((button) => {
    button.addEventListener("click", () => {
      setSetting("theme", button.dataset.themeValue);
      setActiveInGroup("[data-theme-value]", "data-theme-value", button.dataset.themeValue);
      paintContrast();
    });
  });
  root.querySelectorAll("[data-accent]").forEach((button) => {
    button.addEventListener("click", () => {
      s.settings.accent = button.dataset.accent;
      s.settings.accentCustom = "";
      saveSettings();
      setActiveInGroup("[data-accent]", "data-accent", button.dataset.accent);
      paintContrast();
      toast(`${button.dataset.accent[0].toUpperCase()}${button.dataset.accent.slice(1)} accent applied`, { kind: "good" });
    });
  });
  root.querySelectorAll("[data-font-style]").forEach((button) => {
    button.addEventListener("click", () => {
      setSetting("fontStyle", button.dataset.fontStyle);
      setActiveInGroup("[data-font-style]", "data-font-style", button.dataset.fontStyle);
      toast(`${button.textContent.trim().replace(/Aa/, "")} type applied`, { kind: "good" });
    });
  });
  root.querySelector("[data-color='accentCustom']")?.addEventListener("input", (event) => {
    s.settings.accentCustom = event.target.value;
    s.settings.accent = "custom";
    saveSettings();
    root.querySelectorAll("[data-accent]").forEach((button) => { button.classList.remove("active"); button.setAttribute("aria-pressed", "false"); });
    paintContrast();
  });

  // Shape preference: Sharp / Balanced / Rounded set the existing corner value,
  // so every radius token and the corner slider stay in sync.
  const applyShape = (shape) => {
    const corner = SHAPE_CORNERS[shape];
    if (!corner) return;
    s.settings.shape = shape;
    setSetting("corner", corner);
    const range = root.querySelector('[data-range="corner"]');
    const label = root.querySelector('[data-val="corner"]');
    if (range) range.value = corner;
    if (label) label.textContent = `${corner}px`;
    paintShape();
    toast(`Shape: ${shape[0].toUpperCase()}${shape.slice(1)}`, { kind: "good" });
  };
  root.querySelectorAll("[data-shape]").forEach((button) => {
    button.addEventListener("click", () => applyShape(button.dataset.shape));
  });
  root.querySelectorAll("[data-background]").forEach((button) => {
    button.addEventListener("click", () => {
      setSetting("background", button.dataset.background);
      setActiveInGroup("[data-background]", "data-background", button.dataset.background);
    });
  });
  root.querySelectorAll("[data-glass-preset]").forEach((button) => {
    button.addEventListener("click", () => {
      const preset = GLASS_PRESETS.find((item) => item.id === button.dataset.glassPreset);
      if (!preset) return;
      s.settings.glass = preset.glass;
      s.settings.glassBlur = preset.blur;
      saveSettings();
      setActiveInGroup("[data-glass-preset]", "data-glass-preset", preset.id);
      const opacity = root.querySelector('[data-range="glass"]');
      const blur = root.querySelector('[data-range="glassBlur"]');
      if (opacity) { opacity.value = preset.glass; root.querySelector('[data-val="glass"]').textContent = `${preset.glass}%`; }
      if (blur) { blur.value = preset.blur; root.querySelector('[data-val="glassBlur"]').textContent = `${preset.blur}px`; }
      toast(`${preset.label} glass applied`, { kind: "good" });
    });
  });

  root.querySelectorAll("[data-range]").forEach((input) => {
    input.addEventListener("input", () => {
      const key = input.dataset.range;
      const value = Number(input.value);
      const label = root.querySelector(`[data-val="${key}"]`);
      if (label) label.textContent = key === "glassBlur" || key === "corner" ? `${value}px` : `${value}%`;
      if (key === "corner") s.settings.shape = "";
      setSetting(key, value);
      if (key === "corner") paintShape();
      if (key === "soundVolume") tone("tap");
      if (key === "glass" || key === "glassBlur") setActiveInGroup("[data-glass-preset]", "data-glass-preset", activePreset());
    });
  });

  root.querySelector("#openRefineSettings")?.addEventListener("click", () => openRefine());
  wireLicenceApi(root);
  bindSystemCheck(root);

  root.querySelectorAll("[data-switch]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.switch;
      if (key === "eyeSchedule") {
        s.settings.eyeSchedule = { ...(s.settings.eyeSchedule || {}), enabled: !s.settings.eyeSchedule?.enabled };
        saveSettings();
        button.setAttribute("aria-checked", String(s.settings.eyeSchedule.enabled));
        root.querySelector("[data-switch='eyeSaver']")?.setAttribute("aria-checked", String(isEyeActive(s.settings)));
        const desc = root.querySelector("[data-eye-desc]");
        if (desc) desc.textContent = eyeDescription(isEyeActive(s.settings));
        toast(s.settings.eyeSchedule.enabled ? "Eye saver schedule on" : "Eye saver schedule off", { kind: "good" });
      } else if (key === "eyeSaver") {
        const next = !isEyeActive(s.settings);
        const hadSchedule = Boolean(s.settings.eyeSchedule?.enabled);
        s.settings.eyeSaver = next;
        if (!next && hadSchedule) {
          s.settings.eyeSchedule = { ...s.settings.eyeSchedule, enabled: false };
          root.querySelector("[data-switch='eyeSchedule']")?.setAttribute("aria-checked", "false");
        }
        saveSettings();
        button.setAttribute("aria-checked", String(next));
        const desc = root.querySelector("[data-eye-desc]");
        if (desc) desc.textContent = eyeDescription(next);
        toast(next ? "Eye saver on" : hadSchedule ? "Eye saver off — schedule paused" : "Eye saver off", { kind: "good" });
      } else {
        const next = !(s.settings[key] !== false);
        const label = { motion: "Animations", strictMode: "Strict mode", focusHome: "Focus home", showChallenge: "Daily challenge", uiSounds: "App sounds" }[key] || key;
        setSetting(key, next);
        button.setAttribute("aria-checked", String(next));
        if (key === "uiSounds" && next) tone("toggle-on");
        toast(`${label} ${next ? "on" : "off"}`, { kind: "good" });
      }
    });
  });

  root.querySelectorAll("[data-time]").forEach((input) => {
    input.addEventListener("change", () => {
      const key = input.dataset.time;
      if (key === "reminder") {
        s.timetable.reminderTime = input.value;
        saveSettings();
      } else {
        s.settings.eyeSchedule = { ...(s.settings.eyeSchedule || {}), [key === "eyeOn" ? "on" : "off"]: input.value };
        saveSettings();
      }
      toast("Time saved", { kind: "good" });
    });
  });

  root.querySelector("[data-select='studyTimer']").addEventListener("change", (event) => {
    setFocusMinutes(Number(event.target.value));
    toast("Focus session length updated", { kind: "good" });
  });

  root.querySelector("[data-select='dailyGoal']")?.addEventListener("change", (event) => {
    setSetting("dailyGoal", Number(event.target.value));
    toast("Daily goal updated", { kind: "good" });
  });

  root.querySelectorAll("[data-video-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      setSetting("videoTab", button.dataset.videoTab);
      setActiveInGroup("[data-video-tab]", "data-video-tab", button.dataset.videoTab);
    });
  });

  const nameInput = root.querySelector("#displayName");
  nameInput.addEventListener("change", async () => {
    const clean = cleanDisplayName(nameInput.value);
    const problem = displayNameIssue(clean);
    if (problem) { nameInput.value = s.profile.name || ""; toast(problem, { kind: "warn" }); return; }
    if (clean === (s.profile.name || "")) return;
    nameInput.value = clean;
    try {
      // The account display name is the one name the app uses, so save it there too.
      if (getSession()) await updateDisplayName(clean);
      setName(clean);
      toast("Name updated", { kind: "good" });
    } catch (error) {
      nameInput.value = s.profile.name || "";
      toast(error?.message || "Could not update your name.", { kind: "warn" });
    }
  });
  nameInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") { event.preventDefault(); nameInput.blur(); }
  });

  root.querySelector("#openAccountBtn")?.addEventListener("click", () => openAccountModal());
  root.querySelector("#lockNow")?.addEventListener("click", () => lockApp("locked"));
  root.querySelector("#signOutBtn")?.addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "Sign out?", body: "Your progress is saved on this PC. The app will show the sign-in screen.", confirm: "Sign out" });
    if (ok) signOut();
  });

  /* ---- vibes, density, celebrations ---- */
  const paintVibes = () => {
    root.querySelectorAll("[data-vibe]").forEach((button) => {
      const preset = presetById(button.dataset.vibe);
      const on = s.settings.theme === preset.theme && s.settings.accent === preset.accent && s.settings.background === preset.background && s.settings.fontStyle === preset.fontStyle;
      button.classList.toggle("active", on);
      button.setAttribute("aria-pressed", String(on));
    });
  };
  root.querySelectorAll("[data-vibe]").forEach((button) => button.addEventListener("click", () => {
    const preset = presetById(button.dataset.vibe);
    s.settings.theme = preset.theme;
    s.settings.accent = preset.accent;
    s.settings.accentCustom = "";
    s.settings.background = preset.background;
    s.settings.fontStyle = preset.fontStyle;
    s.settings.vibe = preset.id;
    saveSettings();
    toast(`${preset.name} vibe applied`, { kind: "good" });
    render(root);
  }));
  root.querySelectorAll("[data-density]").forEach((button) => button.addEventListener("click", () => {
    setSetting("density", button.dataset.density);
    setActiveInGroup("[data-density]", "data-density", button.dataset.density);
    toast(button.dataset.density === "compact" ? "Compact layout on" : "Cozy layout on", { kind: "good" });
  }));
  root.querySelectorAll("[data-celebrate]").forEach((button) => button.addEventListener("click", () => {
    setSetting("celebrate", button.dataset.celebrate);
    setActiveInGroup("[data-celebrate]", "data-celebrate", button.dataset.celebrate);
    toast(button.dataset.celebrate === "off" ? "Celebrations off" : `Celebrations: ${button.dataset.celebrate}`, { kind: "good" });
  }));
  root.querySelectorAll("[data-accent]").forEach((button) => button.addEventListener("click", () => { paintVibes(); }));

  /* ---- updates card ---- */
  const updateStatus = root.querySelector("[data-upd-status]");
  const updateChannel = root.querySelector("[data-upd-channel]");
  const setUpdateLine = (text) => { if (updateStatus) updateStatus.textContent = text; };
  const paintUpdateState = (state) => {
    if (!state || !updateStatus?.isConnected) return;
    if (updateChannel) updateChannel.textContent = state.channel || "stable";
    const last = state.lastCheck;
    if (!last) setUpdateLine("not checked yet");
    else if (last.status === "available") setUpdateLine(`version ${last.latest?.version || "?"} is available`);
    else if (last.status === "error") setUpdateLine("last check could not reach the server");
    else setUpdateLine(`up to date · checked ${new Date(last.checkedAt).toLocaleDateString()}`);
  };
  const offUpdates = onUpdateChange((state) => {
    if (!updateStatus?.isConnected) { offUpdates(); return; }
    paintUpdateState(state);
  });
  paintUpdateState(getUpdateState());
  window.setTimeout(() => paintUpdateState(getUpdateState()), 900);
  root.querySelector("#settingsCheckUpdates")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    setUpdateLine("checking…");
    try {
      const check = await checkUpdatesForSettings({ force: true });
      if (check.status === "available") setUpdateLine(`version ${check.latest?.version} is available`);
      else if (check.status === "error") setUpdateLine("could not reach the update server");
      else setUpdateLine(check.skipped ? "this version is skipped" : "up to date");
      openUpdateDialog({ check });
    } catch (error) {
      setUpdateLine("could not check right now");
      toast(error?.message || "Could not check for updates.", { kind: "warn" });
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  });
  root.querySelector("#settingsWhatsNew")?.addEventListener("click", () => openWhatsNew());
  root.querySelector("#settingsOpenData")?.addEventListener("click", async () => {
    try { await invoke("open_data_dir", { token: getSession()?.token || "" }); }
    catch (error) { toast(error?.message || "Could not open the data folder.", { kind: "warn" }); }
  });
  root.querySelector("#settingsOpenAdmin")?.addEventListener("click", () => { window.location.hash = "#/admin"; });

  root.querySelector("#resetPrefs").addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "Reset appearance?", body: "Theme, accent, glass, sizing and eye comfort return to their defaults. Your progress is untouched.", confirm: "Reset appearance" });
    if (!ok) return;
    resetPreferences();
    if ("shape" in s.settings) {
      delete s.settings.shape;
      saveSettings();
    }
    toast("Appearance reset", { kind: "warn" });
    render(root);
  });

  root.querySelector("#exportAll").addEventListener("click", () => {
    const name = `code-companion-backup-${dayKey()}.json`;
    if (download(name, exportState())) toast(`${name} saved to your Downloads folder`, { kind: "good" });
    else toast("The backup file could not be saved. Try again.", { kind: "bad" });
  });

  const fileInput = root.querySelector("#importFile");
  root.querySelector("#importAll").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const text = await file.text();
    const ok = await confirmDialog({ title: "Import this backup?", body: "It will replace your current progress and preferences. This cannot be undone.", confirm: "Import backup", danger: true });
    if (!ok) { fileInput.value = ""; return; }
    if (importState(text)) {
      toast("Backup imported. Reloading…", { kind: "good" });
      window.setTimeout(() => window.location.reload(), 700);
    } else {
      toast("That file is not a Code Companion backup", { kind: "bad" });
      fileInput.value = "";
    }
  });

  root.querySelector("#resetLearning").addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "Reset learning progress?", body: "Lessons, XP, streak, homework attempts and notes will be cleared. Appearance and timetable preferences stay.", confirm: "Reset learning", danger: true });
    if (!ok) return;
    resetProgress(true);
    toast("Learning progress reset", { kind: "warn" });
    render(root);
  });

  root.querySelector("#eraseAll").addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "Erase all data?", body: "Every lesson, note, snippet, preference and Refine AI chat, memory and key for this account will be deleted from this PC. Your sign-in and other accounts stay.", confirm: "Erase everything", danger: true });
    if (!ok) return;
    clearAll();
    window.location.reload();
  });

  // Keep the switch honest if a schedule boundary passes while this page is open.
  const eyeSwitch = root.querySelector("[data-switch='eyeSaver']");
  const eyeDesc = root.querySelector("[data-eye-desc]");
  eyeWatch = window.setInterval(() => {
    if (!eyeSwitch || !root.contains(eyeSwitch)) {
      window.clearInterval(eyeWatch);
      eyeWatch = null;
      return;
    }
    const active = isEyeActive(s.settings);
    eyeSwitch.setAttribute("aria-checked", String(active));
    if (eyeDesc) eyeDesc.textContent = eyeDescription(active);
  }, 30000);

  applyAppearance(s.settings);
  paintShape();
  paintContrast();

  return () => {
    if (eyeWatch) {
      window.clearInterval(eyeWatch);
      eyeWatch = null;
    }
    if (navSpy) {
      navSpy();
      navSpy = null;
    }
    try { offUpdates(); } catch { /* listener already gone */ }
    delete root.dataset.page;
  };
}
