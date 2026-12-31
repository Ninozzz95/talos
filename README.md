<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="mobile/docs/immagini/talos-logo-chiaro.png">
    <img src="mobile/docs/immagini/talos-logo.png" alt="TALOS" width="360">
  </picture>
</p>

<p align="center">
  <strong>An agent for your PC, your terminal and your Android phone. It asks before it acts.</strong>
</p>

<p align="center">
  <a href="https://www.talos-code.com/"><strong>www.talos-code.com</strong></a>
</p>

<p align="center">
  Three apps: on your Windows PC, in your terminal, and on your Android phone.
  Each one asks before it does what you have not allowed, and you decide how much it may do on its own.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-blue.svg" alt="License: AGPL-3.0-only"></a>
</p>

---

## Three apps

| | **TALOS Desktop** (PC) | **TALOS CLI** (terminal) | **TALOS Mobile** (phone) |
|---|---|---|---|
| What it is | A Windows app for coding and everyday work: chat, terminal, review, browser, notes, library | A coding agent in your terminal: it reads, edits and runs code in your project | A personal agent for Android that reasons, remembers, researches and acts on the device; it also has a coding agent, Code |
| Latest release | **0.2.10** (30 December 2026) | **0.7.3** (12 December 2026) | **0.1.54** (23 December 2026) |
| Where to get it | [Release `desktop-v0.2.10`](https://github.com/Ninozzz95/talos/releases/tag/desktop-v0.2.10) | npm package [`talos-code`](https://www.npmjs.com/package/talos-code), command `talos` ([release `talos-cli-v0.7.3`](https://github.com/Ninozzz95/talos/releases/tag/talos-cli-v0.7.3)) | [Release `mobile-v0.1.54`](https://github.com/Ninozzz95/talos/releases/tag/mobile-v0.1.54) |
| Runs on | Windows 11 x64 (Windows 10 1809 or later declared, not yet tested); Node.js is included | Node.js 24 (24.18 or later in the 24 line); tested on Windows 11 x64 only | Android 8.0 or later, `arm64-v8a` |
| Models | The provider you choose, or a local GGUF model | OpenAI, Anthropic, Google Gemini, DeepSeek, OpenRouter and 19 more cloud providers; Ollama, LM Studio and llama.cpp locally, with no key | A GGUF model on the device, or the cloud model you choose |
| What changed | [Desktop changelog](harness-ui/desktop/CHANGELOG.md) | [CLI changelog](cli/CHANGELOG.md) | [Mobile changelog](CHANGELOG.md) |

**Shared core.** The PC app, the CLI and Code on the phone share the code that checks actions and reports results.
They ship different revisions. CLI 0.7.3 uses the core of the PC app 0.2.7. Code on phone 0.1.54 uses the core of the PC app 0.2.9
(0.1.53 used the core of the PC app 0.2.6). Chat on the phone has its own engine and checks.

**What changes.** The screen and the place it lives: a window on the PC, a terminal, a phone. The phone also acts on the
device itself (torch, alarms, settings, other apps); the CLI works on the code of your project.

## Permissions, in plain words

**On the PC** you pick one of four levels for each session:

- **Read only** — TALOS blocks direct edits and commands it identifies as writes.
- **Writes to the project** (recommended) — direct edits inside the session folder can proceed. TALOS asks before
  direct writes outside it and when it detects commands that write or delete outside it, except in the system temp folder.
- **Asks first** — TALOS requests approval for writes, commands and network actions.
- **Full access** — ordinary file and network checks are off. Use this only for work you trust.

These levels rely on command inspection. A program can make changes that its command line does not reveal.

Some things ask whatever the level: for example deleting a whole drive, a top folder, your user folder or the project.
TALOS reads the command, and scripts written inside it, and asks. A web address that contains one of your saved keys,
written as saved, is refused in every level.

When TALOS needs your yes, a card shows what it wants to do (for a command, the exact command). You answer
**Allow once**, **For this session**, or **Deny**. When a command writes outside the project, the card offers only **Allow once** and
**Deny**: a yes for the whole session would cover more than what the card shows.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="harness-ui/docs/immagini/readme-pc-scuro.png">
    <img src="harness-ui/docs/immagini/readme-pc-chiaro.png" alt="TALOS Desktop on “Asks first”: a card shows the exact command, with Allow once, For this session and Deny" width="900">
  </picture>
  <br><em>TALOS Desktop on “Asks first”: the card shows the exact command and waits for your answer.</em>
</p>

If you say no, nothing runs. The chat shows “You said no”, and the model is told that you said no, that it must not ask
again unless you bring it up, and that it should go on without it or tell you in one line what it can do instead. In an
automatic session where nobody can answer, the action is refused.

In Full access, a folder TALOS has not asked about brings the question “Trust this folder?” before the first turn; if you
say No, it works there as in Asks first, and that folder's instructions, hooks and connected tools stay off.

**Computer use** on the PC (TALOS working other apps on your screen) is a Preview and is off by default: it runs only
after you turn it on yourself in Settings.

**In the CLI** every tool asks before it acts unless you have allowed it. Each tool is allowed, asked or denied, per
project, and the modes are `default`, `acceptEdits`, `plan`, `auto`, `dontAsk` and `bypassPermissions`. `/undo` restores
the files a turn changed, from checkpoints kept outside your repository and outside Git.
[CLI guide →](cli/README.md)

<p align="center">
  <img src="harness-ui/docs/immagini/readme-terminale.png" alt="The TALOS CLI waiting for an answer: Allow once, Allow for this session, Always allow, Deny" width="900">
  <br><em>The CLI asks the same way: the command, then your choice.</em>
</p>

**On the phone**, Code has the levels of the PC with the same names, on the core of the PC app 0.2.9: with “Writes to the
project”, writing a file outside the session folder asks you, while a command asks only for sensitive places (home, the
project, the phone's folders), not for every folder outside. For a tool of a connector, a plugin or Tool Forge, the card on
the device offers “Allow once” and “Deny”.
In the rest of the app every tool declares whether it reads, writes or sends something out, with allow, ask or deny for
each, and where the result can be observed, success depends on what actually happened.

## Known limits

Each release lists what it still does not do in its notes. The main ones today:

- **PC 0.2.10.** Windows only. Shell checks cannot predict every change a program makes. Expand long lines on approval
  cards before approving. On the card for a secret file such as `.env`, a password in double quotes next to a variable can be
  visible in full. The unsigned installer may trigger a SmartScreen warning. Computer use is a preview, off by default; you
  can enable it in Settings → Agent tools and permissions. While it starts, Esc may not work for some seconds: TALOS waits for it before it touches
  the screen, and the Stop button works. With two TALOS windows on the same chat, some secondary settings of that chat may not
  be saved (your messages and the answers are saved). TALOS picks tools by itself, so it may create a document or a picture you
  did not ask for (the usual permissions still apply); start TALOS with `TALOS_STRUMENTI_DA_SOLI=0` to turn this off. A
  document or picture that would be saved into a folder blocked for a remote device is refused only after the approval step, so
  in Ask mode you may first see a card for it. Dictation does not work yet on the PC, but pressing the microphone button can
  still start the speech recognition of the built-in browser engine, which may send your voice to Google (see
  [PRIVACY.md](PRIVACY.md)). Secrets in tool results are covered on the screen only, in the common forms, not every one;
  download, export and copying the transcript keep the full text. Commits made in WSL carry your Windows name only with
  git 2.32 or later in the distribution, and not with `sudo git`. When Windows shuts down, a very slow disk can take longer
  than the time Windows gives. Remote connectors that need a sign-in or a key are not supported yet.
  - Blocks with a currency need this version: an older phone or computer shows their text instead of drawing them. Copy and
    CSV give the number without the currency.
  - A tool call that a model writes as text at the end of its answer is shown as a permission card. TALOS does not recognise a
    copy of someone else's call when it is encoded in base64, written with look-alike letters or paraphrased: read the card,
    which shows the whole call. If the same kind of call is already quoted in the conversation, a real call written as text
    also stays text. An answer that is not streamed and is cut by its length stays text. After a written call longer than
    64 KB, the rest of the answer is not shown.
  - When you send two messages quickly from two windows, with different texts, TALOS may link a run to the message that has
    waited longer.
  - The total under the chat includes a finished sub-agent after a few seconds, at the next reading of the list. The galaxy,
    the sky and the tree of agents show each agent's own usage only. If TALOS is closed by force at the exact moment you delete
    a sub-agent, the usage of that sub-agent can be missing from the total.
- **CLI 0.7.3.** Only Windows 11 x64 is tested; macOS and Linux are not tested yet. The permission check reads a command
  as it is written; it is not a sandbox, and `bypassPermissions` should run only inside an isolation boundary you control:
  a program that writes a secret file or git hooks by itself is not seen. Context compaction with a local Ollama model is
  not yet verified end to end. A local provider that answers 401/403 without needing a key can be set aside as if its key
  were wrong.
- **Phone 0.1.54.** The fixes of this version are in Code; the Chat still runs on its own engine, with its own checks and
  its own list of cloud providers: the new ones are in Code only. The Assistant and the folder trust of the PC app are not on
  the device. If the keyboard is open when a permission card appears, the card can scroll out of view and show only its
  buttons: close the keyboard and read the whole card before you choose. The new card for tools of connectors, plugins and
  Tool Forge is tested in the code, not yet live on a device. In Code, keys and passwords in the results of tools are covered
  on the screen only. The cover knows the common forms, not every secret: the result of reading an ordinary file can still
  show a short password, a password made only of letters, the password of a `curl -u` command and an `Authorization: Basic`
  header. The exported session file keeps the results as they were.
- **Privacy policy.** [PRIVACY.md](PRIVACY.md) covers the PC app, the CLI and the Android app.

## Install

**PC** — download `TALOS-Setup-<version>.exe` from the
[latest desktop release](https://github.com/Ninozzz95/talos/releases/tag/desktop-v0.2.10) (all releases: tags `desktop-v*`
on [Releases](https://github.com/Ninozzz95/talos/releases)), or extract the complete `TALOS-<version>-win.zip` and open
`TALOS.exe`. Compare the files with `SHA256SUMS.txt` attached to the release:

```powershell
Get-FileHash -Algorithm SHA256 .\TALOS-Setup-<version>.exe
gh attestation verify .\TALOS-Setup-<version>.exe --repo Ninozzz95/talos
```

The installer is not code-signed: Windows may show “Windows protected your PC”. After checking the hash, choose
**More info → Run anyway**; keep SmartScreen and Defender on. [Desktop guide →](harness-ui/desktop/README.md)

**CLI** — with Node.js 24:

```bash
npm i -g talos-code
talos
```

The first time, a short guided setup asks only what is missing: whether to trust the folder, then a provider, its key and
a model. [CLI guide →](cli/README.md)

**Phone** — download the signed APK from the
[latest mobile release](https://github.com/Ninozzz95/talos/releases/tag/mobile-v0.1.54) (all releases: tags `mobile-v*`),
check it, and confirm the install from an unknown source. An app already on 0.1.46 or later updates itself.

```bash
sha256sum TALOS-<version>.apk
gh attestation verify TALOS-<version>.apk --repo Ninozzz95/talos
```

[Mobile guide →](mobile/README.md)

## Local-first

No telemetry.

On its own, TALOS Desktop goes online only in the cases listed in [PRIVACY.md](PRIVACY.md) under "What TALOS sends on its own": update checks on GitHub, OpenRouter's public model data, a cloud agent the model hands a task to, and the first connection to the provider of the cloud model you picked. Everything else happens because the user chose it.

The public OpenRouter catalogue is off by default. Adding an OpenRouter key or choosing an OpenRouter model also allows the lookup. When you test providers, TALOS uses at most the active key for each provider. Backup keys remain untested. Some providers only return a public list of models, which cannot confirm a key works.

The CLI sends your prompts and the files it reads only to the provider you chose; besides that, it reads the public model
catalogue at models.dev and, once you add an OpenRouter key or pick an OpenRouter model, OpenRouter's public model list
(`TALOS_OFFLINE=1` turns both off), and the npm registry, only when you run `talos update`.

## Code signing policy

- Not signed yet: TALOS Desktop releases are published as unsigned files today. Once code signing is in place, the files that will be signed are the Windows release binaries of TALOS Desktop built by this repository's release workflow (the app executable, the installer and the uninstaller). Third-party binaries shipped unchanged will keep their upstream state.
- Committers and reviewers: [Ninozzz95](https://github.com/Ninozzz95) (single maintainer)
- Approvers: [Ninozzz95](https://github.com/Ninozzz95); every signing request will be approved manually.
- Privacy policy: [PRIVACY.md](PRIVACY.md), for the PC app, the CLI and the Android app.

## Repository map

- [`harness-ui/`](harness-ui/README.md) — TALOS Desktop: the local service, the interface and the Windows app ([`harness-ui/desktop/`](harness-ui/desktop/README.md)).
- [`cli/`](cli/README.md) — TALOS CLI, with its documentation in [`docs/talos-cli/`](docs/talos-cli/install.md).
- [`mobile/`](mobile/README.md) — the Android app.
- [`context-engine/`](context-engine/) — the context component used by the desktop.
- [CHANGELOG.md](CHANGELOG.md) (phone) · [harness-ui/desktop/CHANGELOG.md](harness-ui/desktop/CHANGELOG.md) (PC) · [cli/CHANGELOG.md](cli/CHANGELOG.md) (CLI) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

Report vulnerabilities through this repository's private security reporting ([how](SECURITY.md)).

## License

TALOS is licensed under **AGPL-3.0-only**, across the monorepo. If you modify TALOS and let users interact with that modified version over a network, you must offer those users its corresponding source code, including your changes, free of charge.

See [LICENSE](LICENSE) and [NOTICE](NOTICE). Third-party components retain their own licenses: [monorepo notices](THIRD_PARTY_NOTICES.md), [desktop notices](harness-ui/THIRD_PARTY_NOTICES.md), and [context-engine notices](context-engine/THIRD_PARTY_NOTICES.md).
