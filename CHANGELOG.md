# Changelog

## 1.0.1 (2026-12-31)

- "Play voices clearer": saved calls of up to 1 hour play with quiet and loud voices evened out. On by default; switch it off under the player.
- Recording: Ctrl+R can no longer reload the window mid-call, closing the window during a call asks first, opening a second copy just shows the first, and Stop keeps the last words spoken.
- If captions stop working during a call they restart, or say so. Lines that only sounded alike are no longer hidden as echo.
- Results can no longer land on the wrong call, and switching cloud off or deleting a call stops the upload.
- A damaged settings file is kept as a copy instead of being wiped. A day choice for automatic delete is saved only by its Apply button; "Never" saves at once. Calls over 1 hour are refused before being loaded.
- The app says when another program holds a keyboard shortcut, keeps accented letters in summaries, and keeps your place in the list of lines.
- The close question no longer pauses captions. A saved-voices file that cannot be opened can be forgotten. If the window crashes mid-call, you are told the recording stopped.

## Ready-to-share tidy-up (2026-12-29)

- Choosing a speech model now warns you if its files are not the ones EachSaid was tested with.
- Automatic delete can no longer be turned on while your calls folder is missing.
- Shorter privacy note and terms; licence and footer filled in.

## Safety fixes (2026-12-29)

- Automatic delete only removes folders EachSaid named itself, and switches off when you pick another calls folder.
- Turning cloud analysis on, or changing its key, now asks first.
- Automatic delete does nothing while your chosen calls folder is missing (for example an unplugged drive).
- The message in Settings stays in view, so you see when something was changed for you.
- The app window cannot leave its own page or open another, and spell-check is off so nothing is downloaded.

## Live captions that correct themselves (2026-12-29)

- New switch in Settings > AI, off by default: each caption line is replaced with more accurate words about a second after it ends. It needs the speech model you already use for improved transcripts.

## Improve a saved transcript (2026-12-23)

- A saved call can be transcribed again on your PC with a more accurate speech model you download once. You can stop it, or bring the original back afterwards.

## Dark mode (2026-12-23)

- The app window follows the Windows light or dark setting, with the dark colours from DESIGN.md and the white logo. The captions over the video keep their own colour choice.

## Separate screens (2026-12-23)

- The app is no longer one long page. Record, Past calls and Settings are separate screens; Settings is split into General, Captions, Privacy and AI.
- An opened call shows the transcript first, with Tasks and summary, Speakers, and Save and delete beside it.
- While recording, the red light and a Stop button follow you to every screen.
- After a save, "Open the call just saved" takes you to it.

## Captions over the video (2026-12-22)

- The main window is hidden from screen sharing, so people on your call don't see your captions or past calls. Settings can turn that off.
- Captions now appear at the bottom of the screen while recording, and go when it stops. Clicks pass through them.
- Point at them to move, hide or pin. A pinned question shows only the question, once, and never cut short.
- They stay hidden from screen sharing; turning click-through on had silently removed that in a first build, caught before release.
- Closing the app window now quits even if captions were opened (before, a hidden window kept it running).
- Ctrl+Alt+S now warns if another program owns it.
- Not proven: over a real full-screen video or call, with a real mouse.

## A new call shows up right away (2026-12-22)
- Fixed: after Stop, the call was missing from Past calls until the app was restarted. Found by pressing the real Start button. The list now reloads after Stop, and also when the app stops a call itself (not tried by hand).
- Keyboard focus stays on the same past call when the list reloads.
- The hint now says questions are pinned only while the subtitle bar is open.
- "Saved (0.0 MB)" for a short call now reads in KB.
- Checked in the built app with a computer voice through the speakers: captions, pinned question (with the subtitle bar open), two calls listed, saved lines and tasks. Only the other side was heard; the microphone side is unproven.

## Faster captions (2026-12-22)
- The speech model loads when the app opens, once for both sides, and stays loaded between calls. First words once captions start: about 5 s before, 0.7 to 1.1 s now (measured with the app already open 12 s, from when captions started, not from the Start click; starting within about 5 s of opening still waits for the load).
- Words still appear about 0.7 s after they are said, and a line is finished about 1.6 s after. That is the speech model and the 0.8 s pause rule.
- Tried and not kept: ending lines after 0.6 s of quiet (0.3 s sooner, but split 16 of 148 sentences with a 0.6 s pause against 1, and broke up 2 pinned questions); smaller audio blocks (0.05 s sooner, less accurate).
- Fixed along the way: a failed speech engine is replaced at the next call; late captions from one call can't reach the next.
- Cost: about 200 MB of memory while the app is open (estimate from one process).
- Measured with computer voices fed straight to the captioner and the built app; no microphone or PC sound captured.

## Testing rounds (2026-12-22)
All on invented calls read by Windows computer voices or typed in; no real people.
- Captions use a larger speech model and join split words ("to morrow", "O K", "week end").
- Task finder: many more phrasings; a denial or what-if only cancels its own half of a line.
- Summaries: a point that strays from its line, turns a question into a fact or swaps the speakers is replaced by the spoken words or left out; repeats listed once; long calls are cut into parts of at most 20 lines.
- On 8 calls whose lines were never read while developing (the task finder's score on them was watched along the way), spoken aloud, before and after: words wrong 12.1% to 8.6%; important lines found 34 to 40 of 59; wrong items listed 6 to 7.
- Summaries of those 8 calls (typed lines): key lines 25 to 27 of 59, whole call 28 to 28 (17 off-list points both times), so short calls did not improve. A 148-line call did: key lines 7 to 21 of 66 (off-list 0 to 1), whole call 11 to 28 (off-list 2 to 11), taking 2.6 and 6.4 minutes. The point checks were tightened after these figures.
- Both sides together: 2 minutes of speech captioned in 13 s; words spoken while the model loads (about 5 s) are kept.
- Still wrong: summaries miss about half of the important lines, a few points say something the lines do not support, and a chat with nothing to do still gets points.
- Not verified: real microphones, a real Zoom or Teams call, real human voices with the new model.

## Summaries on this PC (2026-12-22)
- Choose a model file in Settings, then summarise a saved call's key lines or the whole call, on your computer. Points are listed in call order and link to their lines. The cloud option is unchanged.
- Checked in the packaged app with Qwen3-4B on an invented call: key lines 68 s (6 of 6 planted facts); whole call, 90 lines in two parts, 259 s (6 of 6); a 51-line run found 5 of 6. Cancel, quitting mid-summary and a missing model file behaved; the engine held no network connection; 320 px fits; axe 0 violations.
- Screen review of Settings and the call's summary area: fixed a "Cancel summary" button that could stop another call's summary without saying so. Rechecked on the final build: results come back after leaving a call, points are in call order (6 of 6), the call view fits 320 px, axe 0 violations.
- Not verified: real calls, an hour-long call with the new splitting, a recording starting mid-summary in the packaged app (unit test only), choosing the file through the Windows dialog, a screen reader.
- Installer is now 247 MB (was 233 MB).

## Remembered voices (2026-12-21)
- Off by default. After labelling a call, "Remember" keeps one person's voiceprint on this PC (encrypted), with a popup warning first. Later calls suggest the name; nothing is named without pressing the button.
- Settings lists remembered names with Forget and Forget all.
- Checked in the packaged app with computer voices: popup cancel and accept, the right suggestion for the same voice and none for the other, encrypted file, both forget paths, 320 px, axe 0 violations. Also checked: a call with no audio says why a line or mark cannot play. Accuracy on real calls is not measured.

## Renamed to EachSaid (2026-12-21)
- New name, same quote-mark logo. Settings now save under %APPDATA%\EachSaid.
- Calls now save under EachSaid\Calls in the user folder instead of Documents, which OneDrive often syncs. Nothing is moved over (the app was never released).
- Start/Stop shows its shortcut; a line with no audio says why it cannot play; Save corrections works as soon as the window opens; spacing above "Colours".

## Ideas from other transcription apps (2026-12-21)
- Word corrections in Settings ("heard = written"), applied to captions, past calls and saved files; the saved transcript keeps what was heard.
- Mark this moment (button or Ctrl+Alt+M); marks are listed on the call, jump the audio and appear in .txt and .md files.
- Ctrl+Alt+R starts or stops recording from any program; a warning shows if another program holds the shortcut.
- Approximate talk time on a past call.
- Interface review: the main buttons no longer touch when they wrap; keyboard focus stays on Start recording after a stop.
- Checked in the packaged app (shortcuts pressed, 320 px, axe 0 violations). Not verified: a real screen reader, a real call.

## Renamed to Earshot (2026-12-21)
- The app is now called Earshot, with a quote-mark logo: black on light, white on dark (header in Windows dark high contrast, README in GitHub dark mode), and a new app icon (black mark on a white tile). Files in assets/; rebuild them with `python assets/make-logos.py`.
- Calls now save under Documents\Earshot\Calls and settings under %APPDATA%\Earshot. Nothing is moved over from older test builds (the app was never released).
- Interface review fixes: upload messages now say when they belong to a call other than the one open; a second upload says why it does nothing; both cloud settings no longer claim the app makes no internet connection while they are off; removing the OpenAI key keeps the keyboard focus on the key box.
- A failed save or key removal now says so instead of claiming success.
- Older entries below use the old name, Call Transcriber.

## 2026-12-20 (optional cloud transcription)
- New, off by default: "Cloud transcription" in Settings (own OpenAI key, own tick, key encrypted by Windows) and a per-call button "Re-transcribe with OpenAI (sends this call's audio)". It cuts each side into pieces of about a minute at a quiet moment, uploads them one at a time to OpenAI's speech-to-text API (model gpt-transcribe) and replaces the transcript; the local one is kept as transcript.local.jsonl, voice labels are removed. Network guard: that one address only, only while a piece is sending, separate from the summary's guard.
- Review fixes: the "hide a You line that only echoes the other side" rule no longer applies to lines over 20 s (it hid whole-minute cloud lines); the confirmation is a system popup the page cannot click; mono audio is refused. With the audio rule forced closed the upload failed, so the network guard does cover it.
- Checked in the packaged app against a fake local HTTPS server only (no real key, no real OpenAI call): three uploads with the key in a header, lines saved with backup, a 401 changes nothing, a direct page request to the address stays blocked. Not verified: real OpenAI accuracy, the real bad-key status code, rate limits, calls near the 1-hour cap. Timing is coarse (one line per minute per side) because this model returns no timestamps.
- Measured before building: the live recogniser is as good as it can be with this model; a 310 MB larger model was no better and was not adopted.

## 2026-12-20 (accessibility)
- Accessibility audit: npm run a11y (axe-core, WCAG A/AA, packaged app) passes on all screens; fixed sideways scrolling at 320 px from long folder paths and a missing main landmark and heading on the subtitle bar window. ACCESSIBILITY.md says what was and was not checked.
- Speaker names: an opened call has "Label who is speaking". It separates the other side's voices on this PC (pyannote segmentation 3.0 plus a 3D-Speaker embedding model, both bundled; installer about 31 MB larger), numbers them in order of first speaking, lets you name each one, and shows the names in the call, Copy and every export. Calls over 1 hour are refused; labelling again starts the names over. Two-voice English test through the packaged app: voices separated in about 5 s, working file deleted, axe 0 violations. Copy was checked in the packaged app (clipboard held "Dana:" and "Speaker 2:"); the .srt/.vtt/.txt/.md exports use the same code and unit tests, but the Save dialog was not driven. The one real recording on this PC is silent, so which channel is the microphone is confirmed only on a stereo file I generated. Accuracy on real calls not measured.
- Exports: also .vtt (web subtitles) and .md (notes, pinned questions marked); Copy transcript button.
- Settings: subtitle bar text size (normal, large, very large) and colours (light, dark, yellow on black), applied live to the bar; delete calls automatically after 30 days to a year (off by default, runs at start, never touches a call being recorded, one with unreadable notes, or folders the app did not make).
- Accessibility: skip link, 44 px minimum control height, Windows high-contrast (forced colours) support. Packaged-app check: skip link works, settings save, bar picks up size and colours.

## 2026-12-19
- F-009 (part): an opened call can be saved as subtitles (.srt) or text (.txt), and deleted after a confirm popup that says files are removed, not securely erased; a call being recorded cannot be deleted.
- F-008: a Past calls section lists saved calls (newest first, paged), opens one beside its audio player (click a line to jump), searches all transcripts, and says plainly when audio or notes are missing or damaged.
- F-008 (started): every finished caption is saved to transcript.jsonl in the call's folder as it happens (packaged-app check: a played question was saved with times). Not yet shown anywhere.
- F-011 (partly): the other side's questions are pinned at the top of the subtitle bar until the next question or Unpin; Pin buttons on the bar lines and Ctrl+Alt+P pin or unpin by hand. Saved-transcript marking waits for F-008.
- F-007: floating subtitle bar, always on top, hidden from screen sharing, Ctrl+Alt+S.
- Interface review of the bar and main window: Ctrl+Alt+P unpins whatever is pinned; Pin buttons name their line; the pinned question is announced; the hint no longer promises Ctrl+Alt+B always works.
- F-005: the speech engine transcribes a wav file offline in its own process; model bundled in the app; two sample recordings come out under 10% word error. No-network is shown by one snapshot only, not blocked.
- F-004: failure paths. Disk full or write error stops the call and keeps the audio; a lost device stops and saves with a message; a silent microphone shows a warning after 15 seconds. 26 unit tests; packaged-app check.
- Call analysis (F-012) added to the roadmap, Milestone 2, as a proposal.
- F-002 proof: speech engine runs in the packaged app; loopback capture works with played speech; two recognisers use about 4% of one core. Provisional GO (real call app and real microphone still unproven).
- F-003: Start/Stop recording to one stereo Opus file in 3-second pieces, consent reminder before the first recording, red recording light with timer, crash repair at next start. 17 unit tests; packaged-app checks for consent, recording, stop and hard-kill repair.

## 2026-12-18
- F-001: app set up from the desktop-app recipe (Electron 45, Forge 8, Vite, TypeScript). Typecheck, lint, tests and packaging pass.
- Plan written and approved: roadmap (3 milestones, 10 features), 11 decisions, project records. No code yet.Packaged-app 30-minute runs: memory flat, no network use, no backlog (the lag seen against the PC clock is the audio clock running 0.76% slower; about 0.2% of audio blocks are dropped, AudioWorklet is a later improvement). 

- Settings: pick a microphone and the folder where calls are saved; defaults need no setup. A new folder applies after restarting the app. A saved microphone that is unplugged falls back to the default. Idle CPU measured at 0.13% of one core.

- Call analysis: a button on a saved call lists action items, decisions, deadlines and dates, scope and questions, each as the exact line with its time (click to hear it). Runs on this PC with no network; no summary yet.

- Optional cloud analysis: in Settings, enter your own Anthropic key and tick that you allow sending a call's written transcript; a second button then adds a summary. Off by default. The key is stored encrypted by Windows. The app blocks every other internet request.

- README and privacy statement added; the Windows installer builds (unsigned, not yet install-tested).
- Legal drafts added: privacy policy and terms (in legal/), MIT licence file and third-party licence list. Names and contact address started as placeholders.
- Captions now come out with punctuation and capitals (small offline punctuation model, Apache-2.0, 7.6 MB, shipped inside the app); plain sentence case if the model is missing. Questions now end with "?", which also helps question pinning.
