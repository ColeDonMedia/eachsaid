> DRAFT — written by an AI assistant from how this app actually works. Not legal advice. Have a lawyer review it before relying on it.

# Privacy — EachSaid

Last updated: 29 December 2026. Questions: open an issue at https://github.com/ColeDonMedia/eachsaid/issues. Issues are public, so never paste a transcript, recording or key into one.

EachSaid runs on your PC. It has no server, accounts, analytics or crash reporting, and its publisher receives nothing from you.

## Kept on your PC

- **Calls** (audio, transcript, speaker names): in `EachSaid\Calls` in your user folder, or the folder you choose. A sync service such as OneDrive copies them to its cloud if it covers that folder. They stay until you delete them; you can have calls older than 30 days to a year deleted each time the app starts (off by default).
- **Settings** (including word corrections) and any **API key** (encrypted by Windows): in `%APPDATA%\EachSaid`.
- **Voiceprints**, only if you turn on "Remember voices" and choose "Remember" for a person: encrypted by Windows, until you forget them. A voiceprint is biometric data and some places require written permission first.

Deleting a call removes that call's files, not saved voiceprints. Voiceprints stay, even after you switch the setting off or uninstall, until you press "Forget" or "Forget all voices" or delete `%APPDATA%\EachSaid`. Deleted files are not securely erased. Uninstalling also leaves your calls and settings; delete the two folders above to remove everything.

## What can leave your PC

Nothing, unless you turn on one of these, enter your own key and press its button. The provider then handles the data under your account and its terms. The one exception: while installing, the installer downloads the app's icon from GitHub, which sees your IP address. No call data is involved.

- **Cloud analysis:** the call's written transcript goes to Anthropic. Audio is never sent. Terms: https://www.anthropic.com/legal/commercial-terms
- **Cloud transcription:** the call's audio goes to OpenAI. Terms: https://openai.com/policies

## Other people

A recording holds other people's voices and words. Some places require everyone's agreement. Tell people you are recording and get consent where needed, including before sending their words or voices to a cloud service.
