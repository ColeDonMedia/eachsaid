<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/eachsaid-white.png">
    <img src="assets/eachsaid-black.png" alt="EachSaid logo" width="128" height="128">
  </picture>
</p>

<h1 align="center">EachSaid: Captions for Video Meetings</h1>

<p align="center">
  A free, open-source, accessibility-first captioning app for Windows,<br>
  for people who are Deaf or hard of hearing, or who find fast calls hard to follow or take notes in.<br>
  <strong>No account. No telemetry. MIT licensed.</strong>
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-389AF5"></a>
  <img alt="Platform: Windows 64-bit" src="https://img.shields.io/badge/platform-Windows%2064--bit-0752F1">
  <a href="../../releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/ColeDonMedia/eachsaid?color=4ED2FB&label=release"></a>
</p>

<p align="center">
  <a href="#accessibility">Accessibility</a> ·
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#install">Install</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#build-from-source">Build from source</a>
</p>

![EachSaid's caption bar over a sample background, showing a pinned question above the newest line of an invented call](assets/screenshots/captions.png)

> **Version 1.0.1.** [Download it](../../releases/latest) or build from source.
> The installer is not code-signed yet, so Windows may warn you the first time.

It records a call's audio and writes live captions and a saved transcript while
you talk. It works with Zoom, Google Meet, Microsoft Teams and any other program
that plays the call through your speakers or headphones.

## Accessibility

- **Live captions over your meeting**, on your own PC, without the host having
  to turn anything on.
- **Make them readable:** three text sizes, and light-on-dark, dark-on-light or
  yellow-on-black colours. Move the caption bar where you want it.
- **Questions stay on screen**, so you can answer without losing your place.
- **Read it again later:** searchable transcripts, and playback from any line.
- **Keyboard friendly**, with shortcuts that work from inside your meeting app.

**What to know before relying on it:** captions are automatic and make mistakes,
especially with names, accents, crosstalk or poor sound, and cover English only.
Automated accessibility checks pass, but it has not yet been tested by
screen-reader users or other disabled people, and it is not certified against
the ADA or WCAG. It does not replace a human captioner (CART), an interpreter,
or an accommodation your employer, school or meeting host should provide. If
something is hard to use, please
[open an issue](https://github.com/ColeDonMedia/eachsaid/issues).

## Features

### Live captions

- **Captions over your video.** While you record, captions appear at the bottom
  of your screen, and clicks pass through them to whatever is underneath. Point
  at them to move or hide them (Ctrl+Alt+S also shows or hides). Questions the
  other side asks stay pinned (Ctrl+Alt+P pins or unpins). The captions are
  hidden from screen sharing.
- **Mark a moment.** While recording, a button or Ctrl+Alt+M saves the time, so
  you can jump back to it later. Ctrl+Alt+R starts or stops recording from any
  program.
- **Fix words it gets wrong.** List them in Settings ("jon = John") and they
  show corrected in captions, past calls and saved files.

### Past calls

- **Past calls.** Search every transcript, play a call from any line, save it
  as subtitles (.srt or .vtt), text (.txt) or notes (.md), copy it to the clipboard, delete it (or let old calls delete themselves).
- **Play voices clearer.** Saved calls of up to 1 hour play with quiet and
  loud voices evened out. It is on by default; switch it off under the player.
- **Talk time.** A past call shows roughly how long you and the others spoke.
- **Find tasks, dates and questions.** One button lists action items,
  decisions, deadlines, scope and questions, each as the exact line from the
  call. It matches phrases on your PC, so it can miss things. It never fills in
  an owner or date the words don't say.

### On your PC

- **Audio only, English only.** No video is recorded.
- **Recognised on your PC.** The speech engine runs locally. No account, no
  analytics, no crash reporting. See [the privacy policy](legal/PRIVACY_POLICY.md).
- **Hidden from screen sharing.** EachSaid asks Windows to leave the main window
  out of screen sharing, recordings and screenshots too. You can turn that off
  in Settings.
- **Check where calls are saved.** The default is EachSaid\Calls in your user
  folder, which OneDrive does not normally sync. If you choose a synced folder,
  that service copies your recordings to its cloud.

### Optional extras

- **Summaries by an AI on your PC (optional).** Get a model file yourself
  (tested with [Qwen3-4B-Q4_K_M.gguf](https://huggingface.co/Qwen/Qwen3-4B-GGUF),
  2.5 GB; only download models from a source you trust), choose it in Settings,
  and a saved call gets two buttons: summarise
  the key lines (a few minutes) or the whole call (can take half as long as the
  call). Nothing is sent anywhere. It needs about 5 GB of free memory, it can
  miss things, and each point links to the line it came from.
- **Improve a saved transcript (optional).** Get the Parakeet speech model
  yourself, choose it in Settings, and a saved call gets "Improve this
  transcript": it listens to the recording again on your PC, much more
  accurately than the live captions. Nothing is sent anywhere, and you can
  bring the original back. Download `encoder.int8.onnx`, `decoder.int8.onnx`,
  `joiner.int8.onnx` and `tokens.txt` (about 660 MB) from
  [the model's files](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8/tree/main) into one folder,
  then choose `tokens.txt` in Settings. It needs about 2.5 GB of
  free memory. English only. The model is NVIDIA's Parakeet TDT 0.6B v2, CC BY 4.0.
- **Correct live captions (optional, off by default).** With the same model
  chosen, switch this on in Settings and each caption line is replaced with
  more accurate words about a second after it ends. It uses about 1 GB more
  memory, and a slow or busy computer leaves some lines as first heard.
- **Optional cloud analysis (off by default).** Add your own Anthropic key in
  Settings to also get a summary. Pressing its button sends that call's
  *written* transcript to your account; the audio is never sent.
- **Optional cloud transcription (off by default).** Add your own OpenAI key in
  Settings and, on a saved call, "Re-transcribe with OpenAI" uploads that call's
  **audio** to your OpenAI account and replaces the transcript with its text
  (often better with names and rare words; one line per minute, so timing is
  coarse). The transcript made on this PC is kept as a backup file. This is the
  one feature that sends audio off your PC, and only when you press it and
  agree. Tested only against a fake local server, not with a real key.

## Screenshots

Every name and line in these pictures is invented.

| Record, with live captions | Past calls |
| --- | --- |
| ![Record screen with captions from both sides of an invented call](assets/screenshots/record.png) | ![List of saved calls with a search box](assets/screenshots/past-calls.png) |

| A saved transcript | Tasks and dates |
| --- | --- |
| ![A saved call open on its transcript](assets/screenshots/transcript.png) | ![Action items, decisions and deadlines found in a call](assets/screenshots/tasks.png) |

| Caption settings | Light theme |
| --- | --- |
| ![Settings for caption size and colours](assets/screenshots/settings-captions.png) | ![Record screen in the light theme](assets/screenshots/record-light.png) |

## Install

Get `EachSaid-1.0.1.Setup.exe` from
[Releases](https://github.com/ColeDonMedia/eachsaid/releases) (64-bit Windows,
about 250 MB). EachSaid does not update itself: to upgrade, uninstall the old
version in Windows Settings, then run the new setup file. Your calls and
settings stay. Licences for what it installs are listed in
[THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

## Privacy

EachSaid runs on your PC. It has no server, accounts, analytics or crash reporting. Nothing from a call leaves your PC
unless you turn on a cloud option, enter your own key and press its button. See [the privacy policy](legal/PRIVACY_POLICY.md).

## Before you record anyone: consent

Laws on recording calls differ by country and state, and some require **every
person on the call to agree**. You are responsible for telling people and
getting consent where it is needed. The app asks you to confirm this before
the first recording.

## Tips

- **Use headphones.** With speakers, the other person's voice leaks into your
  microphone and appears twice. The app drops the obvious echoes, but
  headphones are better.
- **Who is speaking.** Open a past call and choose "Label who is speaking" to
  tell the other side's voices apart (Speaker 1, Speaker 2...) and give each a
  name. It is a guess from how voices sound, works on calls up to 1 hour, and
  runs on your PC. Names appear in the call and in saved files.
- **Remembered voices** (off unless you turn it on in Settings). Choose
  "Remember" for one person and later calls suggest their name; you confirm it.
  A voiceprint is biometric data, so ask them first. It stays on your PC,
  encrypted, until you forget it. Tried only with clear test voices.
- Captions are best with clear speech. Punctuation is added automatically and
  can be wrong.

## Known limits

- Some programs mark their audio as protected, and Windows will not let any
  app capture it, so that sound cannot be recorded.
- The installer is **not code-signed yet**, so Windows SmartScreen shows an
  "unknown publisher" warning. Choose *More info* then *Run anyway* if you
  trust where you got it.
- The optional AI summary needs Microsoft's free
  [Visual C++ Redistributable (x64)](https://aka.ms/vs/17/release/vc_redist.x64.exe).
  Most PCs already have it; if a summary fails straight away, install it.
- English only; Windows only; no automatic updates.
- Deleting a call removes its files but does not securely erase them.

## Build from source

```powershell
npm ci
npm test
npm run package   # the app folder in out/
npm run make      # the installer
```

Needs Node.js, and the speech models and summary engine in `models/` (see
`models/README.md`).

## License

[MIT](LICENSE). Speech models and libraries keep their own licences: see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

---

<p align="center"><sub>Built by Cole at <a href="https://coledonmedia.com">Cole Don Media</a> with Claude Code</sub></p>
