# Design

<!-- written by style-library.mjs from style 56 "E-Ink / Paper", palette 4 (E-commerce Luxury), fonts 68 "Academia Mobile (Cormorant + Crimson + Cinzel)". Edit freely; keep the headings. -->

## Feel

E-Ink / Paper: Paper-like, matte, high contrast, texture, reading, calm, slow tech, monochrome.
Best for: Reading apps, digital newspapers, minimal journals, distraction-free writing, slow-living brands. Avoid it for: Gaming, video platforms, high-energy marketing, dark mode dependent apps.

## Colors

background: #FAFAF9
surface: #FFFFFF
text: #0C0A09
muted: #475569
accent: #1C1917
on-accent: #FFFFFF
secondary: #44403C
highlight: #A16207
border: #D6D3D1
input-border: #98908b
focus: #1C1917
error: #DC2626

`border` is for dividers and cards (decorative); fields, checkboxes and other controls use `input-border` (3:1, WCAG 1.4.11).

Every pair above was checked against WCAG 2.2 AA (text 4.5:1, accent and focus ring 3:1).
Palette notes: Premium dark + gold accent [Accent adjusted from #CA8A04]

Dark theme: derived, not inverted (the kit's own rules: a very dark background tinted toward the accent hue, cards lighter than the background, near-white text, low-contrast borders).
- dark background: #141312
- dark surface: #21201f
- dark text: #f0f0ef
- dark muted: #b5b2b0
- dark accent: #a3978f
- dark on-accent: #141312
- dark secondary: #aba6a0
- dark highlight: #f8b554
- dark border: #333231
- dark input-border: #6e6c6a
- dark focus: #afa49d
- dark error: #e87272
- dark accent-hover: #bfb5ae
- dark highlight-soft: #2b2315
- dark warning-text: #fbdca8
Every dark pair passed the same checks as the light theme. The app window follows the system setting; the captions window has its own colour choice.

## Type

Headings: Cormorant Garamond. Body: Crimson Pro.
Load: bundled in the app from the open-licensed (OFL) `@fontsource/cormorant-garamond` (600) and `@fontsource/crimson-pro` (400, 400 italic, 600) packages, imported in `src/renderer.ts`. Never load fonts from the internet: the app makes no network requests.
Other scripts: if the plan has a language these fonts can't write (Arabic, Hebrew, Hindi, Thai, Chinese, Japanese, Korean ...), add its Noto font (Noto Sans Arabic, Noto Sans JP ...) after each font in the stack.
Size scale (1.25 ratio, 16 px base): 12, 14, 16, 20, 25, 31, 39 px. Body text never below 16 px; line height 1.5 for text, 1.2 for headings.
Tokens: --text-xs to --text-3xl, each with a matching --leading-* and --tracking-*; headings tighter tracking, body 0; numbers in tables use tabular figures (`.tabular`).

## Spacing

Scale: 4, 8, 12, 16, 24, 32, 48, 64 px.

## Components

Corners: 8px. Shadows: subtle, one level.
Buttons: one primary (accent with on-accent text) per screen, secondary as outline; at least 44 px tall on touch screens.
Inputs: a visible label above every field, a border that has 3:1 contrast, errors in text under the field (never colour alone).
Radius scale: --radius-sm, --radius-md (the style's radius), --radius-lg, --radius-full. Nested corners: inner radius = outer radius minus the padding between them, never below 0.
Shadows come from the scale (--shadow-sm, --shadow-md, --shadow-lg: a tight contact layer plus a soft ambient one), never a single grey shadow under everything; in the dark theme elevation comes mostly from lighter surfaces.
States: every interactive component specifies rest, hover, pressed, focus-visible, disabled and loading, using --color-accent-hover and --color-accent-active for the accent.
Effects: No motion blur, distinct page turns, grain/noise texture, sharp transitions (no fade).

## Icons

Set: Lucide (ISC (icons from Feather: MIT); packages lucide, lucide-react, lucide-vue-next). Keep its license text in the app's third-party notices. Style: outline, 24 px grid, 2 px stroke.
One set for the whole app; sizes 16, 20 and 24 px with one stroke width; an icon next to a label, or an icon-only button with an aria-label and a tooltip. No emoji standing in for icons.
Motion: CSS or SVG transitions of 150 to 300 ms for icons (animated versions: lucide-animated (MIT, about 469 animated Lucide icons for React with Motion)). Lottie only for a few big moments (welcome, success, an empty state). Under "reduce motion" show a still frame; anything that moves for more than 5 seconds gets a pause button.
Other sets and their licenses: the kit's `icon-check.mjs --list`; `icon-check.mjs --project .` checks package.json against this section.

## Speed feel

A tap shows a result or a pressed state within 100 ms; skeletons or the previous data instead of blank screens; actions save optimistically; images and embeds reserve their space so nothing jumps; one spinner at most per screen.
Motion: durations from the tokens (--duration-fast 120 ms, --duration 180 ms, --duration-slow 260 ms); --ease-out for things that respond to a person; animate only transform and opacity; never `transition: all`.

## Layout

Three screens, one shown at a time: Record, Past calls, Settings. A side menu (a top row below 640 px) marks where you are by fill and weight, not colour alone. Settings is split into General, Captions, Privacy and AI; an opened call into Transcript, Tasks and summary, Speakers, Save and delete. The recording light, timer and a Stop button show on every screen while recording. Each screen has one heading, which takes focus when you move to it.

## Accessibility

Target: WCAG 2.2 AA. Every screen works by keyboard alone with a focus ring that is always visible (2 px or more, in the focus colour) and never hidden behind sticky headers or banners. Tap targets at least 24 by 24 px (44 recommended). Text can grow to 200% and the layout reflows at 320 px wide without sideways scrolling. Motion respects "reduce motion". Colour is never the only signal. Images have text alternatives; forms have labels, clear errors and no re-typing of information already given; sign-in never needs a memory puzzle and allows paste and password managers.

## References

Reference: the Paper transcript direction. What to take from it: a calm white page, serif text that reads like a printed transcript, dark ink for You and an amber accent for the other side and for pinned questions; captions over the screen look like video captions, not paper: white on a mostly opaque black box that hugs the words, with light and yellow-on-black choices (D-028).
Style origin: 2020s Digital Well-being. Accessibility notes for this style: risk:low|requires:contrast-text-4.5,keyboard,visible-focus,reduced-motion.

## Quality bar

One primary action per screen; a clear visual hierarchy; a real empty, loading and error state on every screen; no placeholder text; specific wording ("Save recipe", not "Submit"); motion short and subtle; nothing that looks like an unstyled browser default.
