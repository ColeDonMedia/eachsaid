# Accessibility

EachSaid aims for WCAG 2.2 level AA. This page says what was actually checked and what was not. It is not a legal certificate.

## What is built in
- Everything works from the keyboard. A "Skip to the main content" link is the first stop. Shortcuts: Ctrl+Alt+S shows or hides the subtitle bar, Ctrl+Alt+P pins or unpins a line, Ctrl+Alt+B moves the keyboard into the bar (Windows sometimes refuses), Escape hides the bar.
- Every control has a visible label and a visible focus ring. Controls are at least 44 px tall.
- Live captions are text on screen for people who cannot hear a call. The subtitle bar has three text sizes (normal, large, very large) and three colour schemes (dark on light, light on dark, yellow on black), set in Settings.
- A pinned question is announced politely to screen readers; the fast-moving caption lines are not, so they do not drown the reader.
- With "Correct live captions" switched on (off by default), a caption line's words change about a second after it ends, which may catch a reader mid-line.
- The page reflows to 320 px wide without sideways scrolling, and long folder paths wrap.
- Windows high-contrast mode is supported with system colours and a thick focus ring.
- The speaker-names form (Past calls, an opened call) has a labelled box for each speaker, announces its progress and results politely, never uses a disabled button while working, and keeps keyboard focus on the button you used.
- Nothing flashes; the only motion is a short button colour change, which switches off if Windows is set to reduce motion.
- Nothing is timed out.

## What was checked
- `npm run a11y` runs axe-core (WCAG 2.0, 2.1 and 2.2 A and AA rules plus best practice) on the main page, the consent dialog, an opened call (with the speaker-names form open), the call analysis and the subtitle bar of the packaged app, and checks 320 px reflow. Last result: 0 violations.
- Colour pairs were measured: all text is at least 4.5:1, and input borders are at least 3:1.

## What was not checked
- A real screen reader (NVDA, JAWS or Narrator).
- Windows high-contrast themes on screen.
- Voice control and switch devices.
- Automated tools find only part of the problems. A person using the app with assistive technology is the real test.

## Reporting a problem
Use the contact in the [privacy policy](legal/PRIVACY_POLICY.md).
