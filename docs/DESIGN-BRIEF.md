# Design brief — make Nexus feel like one lit room

> **12 December 2026 — direction change.** The owner asked for a total
> interface rework. The **Obsidian** system supersedes the Ember visual spec
> below: one neutral near-black room, one ember signal, flat panels, hairlines,
> one 24-unit icon family and a 10.5px type floor. Canonical values now live in
> `AGENTS.md` and `Assets/Styles/FluentDark.xaml`; the diagnosis and principles
> below still hold, but the palette, gradients and page-identity hues do not.


This is the visual contract for Nexus 1.0 (Ember). It exists because several
polish passes shipped unseen and the owner still reads the result as flat. The
goal is not "more effects". The goal is a desktop app that feels **built**, not
assembled from a dark web dashboard.

Owner's words, kept verbatim because the wording is the spec:

> "IT STILL LOOKS SHIT NOT IMMERSIVE, REALSITIC, SMOOTH CLEAN ETC, IT SO LOOKS SO
> BAD … MAKE THIS SEPERATE, I WILL MAKE A SEPERATE CHAT SO ITS LOCAL."

The direction below is what those words mean in WPF. Do not replace it with a
new theme, a new palette, or a fresh "concept". Ember stays; it gets executed.

---

## 1. What the words mean (translation table)

| Owner says | Concrete meaning | How it is checked |
| --- | --- | --- |
| **Immersive** | The window reads as one lit environment with a foreground, a middle ground and a background — not panels floating on a black rectangle | Squint at the screenshot: is there a room, or a void? |
| **Realistic** | Materials behave like materials: light has one direction, edges catch it, shadows fall consistently, glass sits over a soft backdrop | Do highlights sit on top/left edges and shadows bottom/right on every card? |
| **Smooth** | Motion carries position and weight: things enter from where they came, ease out, stagger slightly, and never snap or overshoot | Screen-record or step through: does the eye follow, or does it just blink? |
| **Clean** | Few hues, few sizes, few radii, strong alignment, generous air, one focal point per screen | Count distinct hues and text sizes in one screenshot. More than 4 hues or 6 sizes = noisy. |

If a change cannot be judged against one of those four rows, it is not part of
this brief.

---

## 2. Why the previous passes missed

These are code facts, not taste:

1. **A dozen decorative layers compete.** `MainWindow.xaml` stacks a 12 %
   pre-blurred photo (plus a second one at 0 % opacity), three large radial
   blooms at 0.22–0.40 opacity, a dot lattice, a bottom-edge glyph, a 0.55
   vignette, a page wash, a transition beam and an `AuroraField` at 0.22. The
   result is coloured fog. Immersion needs **one** readable environment, not a
   dozen translucent ones.
2. **Every surface is the same film.** Cards use one gradient + one 1 px rim at
   the same alpha, so nothing has hierarchy. The hero is the only card with a
   real shadow (`BlurRadius=30, ShadowDepth=10`) while the rest have none — an
   inconsistent elevation system that reads as "one special box", not depth.
3. **The palette fights itself.** Six saturated page hues plus four metric hues
   plus ember plus champagne gold. When everything is coloured, nothing is a
   signal. The accent stops working as heat.
4. **The type is too small at the bottom end.** 9.5 px eyebrows, 10 px labels,
   10.5 px micro text, 11.5 px captions across a 1480 px window. Premium desktop
   UIs win with *fewer, bigger, better-spaced* text styles, not more tiny labels.
5. **Radii and paddings drift.** 9, 10, 12, 16, 18 px corners and 6–24 px
   paddings appear in the same viewport. The eye reads it as unfinished even when
   it cannot name why.
6. **Motion has no continuity.** Page changes fade and rise 6–8 px; hovers swap
   background alpha. Nothing enters *from* the navigation direction, nothing
   staggers, nothing settles. That is why it reads "not smooth" even when the
   frame rate is fine.
7. **No visual QA loop.** Every previous "polish" was written blind. A change
   that is not looked at is a guess, and guesses compound.
8. **Mixed icon languages.** The shell uses 21 bespoke 1.7 px `Ico.*` paths; some
   pages still draw Segoe Fluent glyphs (`&#xE…;`). Two stroke systems in one
   window is an instant "unfinished" tell.

---

## 3. Six laws for this rebuild

1. **One light.** Key light from the top-left, ~12° off vertical. Every highlight
   on a top or left edge; every shadow down and to the right. No exceptions.
2. **One accent.** Ember red is the only "hot" colour. Page hues appear in at
   most three places per screen: the active nav icon/bar, the page-header tick,
   and one data mark. Everything else is neutral.
3. **Two elevations.** E1 resting card and E2 focal card. Nothing else casts.
   Shadows are soft, wide and low-opacity — never a hard drop.
4. **Fewer, bigger.** Body text 12.5–13 px minimum. At most five type sizes per
   screen. Delete a label before adding one.
5. **Motion carries position.** 180–240 ms, ease-out, 8–12 px of travel,
   20–30 ms stagger, transform and opacity only. Reduced motion snaps.
6. **Air is a feature.** 24–32 px between sections, 20–24 px inside cards,
   consistent 8 pt rhythm. Empty space is what makes the lit parts read.

---

## 4. The light and material spec

### Environment (background)

- **One photographic plate**, pre-blurred in the asset itself (not by a WPF
  effect): 24–32 px Gaussian blur baked into `Assets/nexus-atmosphere.jpg`,
  displayed at 18–26 % opacity with a slow 8–12 px parallax. A pre-blurred plate
  is how you get convincing "glass over a room" in WPF, where per-card blur does
  not exist.
- **One bloom**, off-centre top-left, tied to the active page hue at 10–14 %
  opacity. Delete the other two bloom rectangles and the corner glyph.
- **One vignette** at 0.35, not 0.55. The corners should fall away, not crush.
- Keep the dot lattice only if it survives at ≤3 % opacity; otherwise cut it.
- `AuroraField` stays, but at ≤0.12 opacity and only behind the hero region —
  ambience should be a glow you notice second, never a moving wallpaper.

### Surfaces

| Token | Value |
| --- | --- |
| E1 rim | `#14FFFFFF` top edge, `#0AFFFFFF` sides, 1 px |
| E1 shadow | `0 8px 24px rgba(0,0,0,0.32)` |
| E2 rim | `#2EFFFFFF` top edge + page-hue tint at 18 % on the top-left corner |
| E2 shadow | `0 18px 48px rgba(0,0,0,0.48)` |
| Card fill | vertical gradient, **≤6 % luminance shift** across the card |
| Inner sheen | 1 px line at 3–4 % white, inset 12 px from each side, top only |

Rules:

- Max **four** `DropShadowEffect` instances visible at once. Put shadows on the
  hero and on floating overlays; everything else uses the rim + gradient recipe.
  WPF effects are per-element and expensive with live charts.
- No gradient should read as a colour change. It is a *light* change.
- Buttons: one primary (ember gradient), one secondary (glass), one ghost
  (text). No fourth button style.

### Colour budget

- ≥85 % of pixels neutral (carbon, grey, white-alpha).
- Accent ≤5 % of pixels per screen.
- Page hue: desaturate the five non-Home hues by ~20 % (they are currently at
  full saturation, which is why Settings violet and Resources blue shout).
- Metric hues stay (they carry meaning), but only as 12–15 % fills and 1.5 px
  strokes — never as text.

---

## 5. Typography and density

Target scale (replace the current bottom-heavy ladder):

| Role | Size / weight | Notes |
| --- | --- | --- |
| Hero number | 40–44 SemiBold, Display | one per screen |
| Page title `H0` | 28–30 SemiBold, Display | current 30 is fine |
| Section `H2` | 15–16 SemiBold | |
| Card title | 13 SemiBold | |
| Body | 13 Regular | current 11.5–12.5 is too small |
| Secondary | 12 Regular | |
| Caption | 11.5 Regular | minimum for prose |
| Micro / eyebrow | 10.5 SemiBold, uppercase | max 2 per card, never a sentence |

- Kill every 9–9.5 px label except the build clock chip.
- Use weight and colour for hierarchy before size.
- Body copy line height 1.5; numbers tabular where the font supports it.
- One alignment spine per page: the left edge of the header, the hero, and every
  card share it.

---

## 6. Motion spec

| Event | Duration | Easing | Movement |
| --- | --- | --- | --- |
| Hover | 90 ms | ease-out | background/rim only |
| Press | 70 ms | ease-out | 1 px down, no scale |
| Page change | 220 ms | cubic (0.2, 0.8, 0.2, 1) | fade + 10 px rise from the nav direction |
| Card entrance | 240 ms, 24 ms stagger | same | fade + 8 px rise |
| Dialog | 180 ms | same | fade + 6 px rise + 0.98→1.00 scale |
| Toast | 240 ms in, 180 ms out | same | 12 px slide |
| Ring fill | 700 ms once | ease-out | value from 0 |

- Transform and opacity only. No layout animation, no perpetual opacity loops.
- The existing reduced-motion gate must snap all of the above.
- The hero should feel *alive* only through data (ring easing, sparkline), not
  through an ambient loop.

---

## 7. The signature moment

Pick **one** and make it excellent; do not add three:

- **Ember scan** — during a rescan, a 1 px ember line travels the page once,
  leaving a 240 ms trail of elevated rim light on the cards it passes. It marks
  real work, so it cannot become decoration.
- Or **the dial breathes** — the score ring's outer halo opacity follows the
  measured CPU load at 2 Hz, subtly, only while Home is visible.

Everything else stays quiet. A single confident flourish reads as expensive;
five read as a template.

---

## 8. Phase plan (work in this order, one screenshot loop per phase)

### Phase 1 — Environment and elevation (biggest win)

**Status 2026-12-11:** the atmosphere/elevation pass is in the tree on
`ember-1.0`. It has not been seen on Windows yet; no screenshot exists.

Files: `Views/MainWindow.xaml` atmosphere block, `Assets/Styles/FluentDark.xaml`
card styles, `Controls/AuroraField.cs` defaults, backdrop JPEG.

- Collapse the atmosphere stack to: pre-blurred plate, one bloom, one vignette,
  optional lattice at ≤3 %.
- Introduce E1/E2 tokens; apply E2 to the hero only; remove the rest of the
  ad-hoc shadows.
- Bake the blur into the backdrop asset.
- Acceptance: squint test gives exactly one focal card; the background reads as a
  soft room; no coloured fog behind text; 1440×900 and 1080×700 both hold.

### Phase 2 — Type and density

Files: `FluentDark.xaml` type styles, Home header/hero, every page header.

- Raise body sizes, delete sub-10 px labels, cap five sizes per screen.
- Normalise paddings to 20/24 and section gaps to 24/32.
- Acceptance: body text is comfortable at arm's length at 1080×700; no card has
  more than one uppercase micro-label.

### Phase 3 — Colour discipline

Files: `ThemeService.Push()`, page hue tokens, nav template.

- Desaturate non-Home page hues ~20 %.
- Restrict page hue to the three allowed places.
- Remove at least one of the four metric hues from text usage.
- Acceptance: a greyscale screenshot still has a clear hierarchy; a colour
  screenshot has one hot point.

### Phase 4 — Motion

Files: `MainWindow.xaml.cs` transitions, `Controls/HoverMotion.cs`, `Curves.cs`.

- Implement the motion table, including direction-aware page transitions and
  card stagger.
- Keep the reduced-motion path exact.
- Acceptance: stepping frame-by-frame shows travel, not just opacity; nothing
  animates after the eye has landed.

### Phase 5 — Consistency sweep

- Replace remaining Segoe Fluent glyphs with `Ico.*` paths.
- Unify radii to 16 (cards) / 10 (controls) / 8 (chips).
- Check every dialog (`BuildInfoDialog`, `WhatsNewDialog`, `NoticeDialog`,
  `SaveReportDialog`, `FolderBrowserDialog`, `ActivationWindow`, splash).
- Acceptance: the app looks like one product across six pages and six dialogs.

### Phase 6 — Small-window and scaling pass

- 1080×700 at 100 % and 125 %: no clipped title chip, no truncated build clock,
  no horizontal scroll, dialogs scroll instead of overflowing.
- Acceptance: screenshots at both sizes, both scales.

---

## 9. Do not do these again

- Add a gradient, glow or blur to fix "flat". Flatness is a hierarchy problem.
- Introduce a new hue, a new card style, or a new button variant.
- Set text below 10.5 px (except the build clock).
- Use more than two different corner radii in one viewport.
- Put a drop shadow on hover, or on every card.
- Change five files at once and then look. One cause, one screenshot.
- Trust the README's adjectives. They were written unverified.
- Ask the owner to pick a style. The style is Ember; execute it.

---

## 10. Review rubric (use on every screenshot)

1. Where does my eye land first? Is that the intended focal point?
2. Squint: do I see one lit composition or scattered rectangles?
3. Is there a consistent light direction on every card?
4. Can I read the smallest prose without leaning in?
5. How many hues? How many type sizes? More than 4 / 6 is a fail.
6. Do the left edges line up down the page?
7. Does anything glow that is not the accent or a metric?
8. At 1080×700, what clips or crowds?
9. Does the motion table hold for the transitions I touched?
10. Would this screenshot survive being shown next to Linear, Raycast or
    Windows 11 Settings without looking homemade?

---

## 11. Reference direction (principles, not copies)

- **Linear** — restraint: one accent, crisp rims, strong type hierarchy,
  information density without noise.
- **Raycast** — focus: one thing at a time, a commanding palette, quiet chrome.
- **Windows 11 Settings** — material and spacing rhythm: soft depth, 8 pt grid,
  generous padding.
- **macOS dark mode** — elevation through shadow softness, not borders alone.
- **Arc** — confidence with a single hue; colour used as identity, not decoration.

Borrow the discipline. Do not import another product's layout or brand.

---

## 12. Reference teardown: Paragon Tweaks (PTU) and EXM Tweaks

The owner named both products on 2026-12-11. Seen at the time of writing: the
PTU desktop dashboard (paragontweaks.net/utilities) and EXM's in-app carousel
screens (exmtweaks.com). These notes are about layout and craft, not assets.

What PTU does that Nexus should copy:

- **The room is charcoal, not black.** One soft red bloom sits behind the
  content; the cards are 6–8 % lighter than the page. Nexus had three blooms at
  0.22–0.40 plus a 0.72 page wash. That is the coloured fog the owner keeps
  naming.
- **One status strip, then data.** PTU's hero is a wide, low banner: score,
  last cleanup, driver status, review button, one progress bar. The three live
  cards below lead with a big measured number, a small ring and a chart. The eye
  reads value → unit → trend without hunting.
- **Red is signal, gold is status, everything else is neutral.** Page identity
  never becomes surface paint. This matches Ember's one-accent rule.
- **Cards have a lit top edge and a quiet interior.** No gradient noise inside;
  the colour is around the data (ring, chart, number), not behind the text.
- **The sidebar is dense but calm.** Group labels, 16 px icons, one active bar,
  a user card at the bottom. No decorative texture behind the labels.

What EXM does:

- **Near-black page, one card film, one accent (pink).** Toggles, dots and small
  icons carry the colour; the card surface stays flat and calm.
- **Huge, confident type** (30–40 px card titles) and 20–24 px padding. It reads
  as premium because it is not afraid of empty space.
- **Dot grid at very low contrast**, not a visible pattern. Nexus already has
  this; keep it at 2–3 %.

What not to copy:

- PTU's full information density. It fits a 1480 px window; at 1080×700 it would
  crowd. Nexus keeps fewer rows and one chart.
- EXM's mobile-scale titles in the desktop shell. A 40 px card title steals the
  focus from the measured number.
- Marketing renders, game logos, glass reflections and multicolour pills. They
  belong to the sales page, not the utility.

Changes made from this teardown (2026-12-11, unverified on Windows):

- Atmosphere collapsed from three blooms to one 0.14 coral bloom; the page wash
  dropped from 0.72 to 0.38 with lower alphas; vignette 0.55 → 0.35; lattice
  0.045 → 0.022; corner glyph removed; ambient field 0.22 → 0.10. Home now gets
  a near-neutral 0.12 wash; the five other pages keep 0.34.
- The active nav row is a quiet dark fill with a 3 px page bar, not a red block;
  every nav icon sits on a faint tile. Home's hero gained an animated score bar
  under the stat pills, so the wide middle column is no longer empty.
- Metric sparklines are 34 px instead of 26 px, so the trend is readable rather
  than a line at the card edge.
- Card rim lowered to the E1 spec (10 % top, 4–5 % sides), so cards separate by
  fill and rim instead of glow.
- Hero radius 18 → 16 to join the card system; its shadow set to E2
  (48/18/0.48).
- Metric cards gained 2 px more padding and a shared `MetricTitle` style (12 px);
  values 34 → 36, score 38 → 44, captions/micro labels +0.5–1 px. This is an
  early slice of Phase 2, listed here so it is not mistaken for drift.
- The Home entrance stagger tightened from 55 ms to 36 ms.

The remaining PTU gap is not another effect. It is **card hierarchy at a
glance**: one number per card, one unit, one trend, and air around them. Judge
the next screenshot against that, not against the number of glows.
