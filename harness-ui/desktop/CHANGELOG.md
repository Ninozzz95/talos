# TALOS Desktop changelog

Format: [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/). Versions follow
[SemVer](https://semver.org/): in 0.y.z anything may still change. The version lives in
`package.json` and in the `desktop-vX.Y.Z` tag.

## Unreleased

## desktop-v0.2.10 — 2026-12-30

A release on top of 0.2.9. TALOS starts faster, opens long chats with less work and keeps your connectors running between
messages. It saves your chats when you close it or when Windows shuts down, never runs a tool call that arrived cut, and puts
your own name on commits made in WSL. You can write while TALOS works, and see on the screen what it is pointing at. There is
also a new look for the installer, fewer approval cards in Full access, and a security round on connected devices and on secrets in tool results.

### New

- **Write while TALOS works.** A message you send during a turn no longer stops it and no longer asks what to do: TALOS reads
  it as soon as the current step ends and goes on. If you prefer, Settings lets it wait until the work is finished. Waiting
  messages sit at the bottom of the chat, where you can edit, reorder or remove them, or press «Send now»; a mark says when
  TALOS read each one. «Send now» cuts only the sentence being written, or a step that
  cannot go on in the background: commands and sub-agents continue there.
- **An open question or permission no longer holds your message back.** TALOS reads what you wrote and goes on, and the card stays
  there to be answered later. A late yes to a permission counts once, only for that exact action. The card says when TALOS
  has kept working since it asked, and TALOS asks again when files may have changed after your yes. A plan you have not
  answered stays open too. Some cards still wait for your answer first, and say so: computer use, connector requests, Claude on a
  subscription (off by default), sub-agents and flows, and a few others.
- **Drawings on the screen.** Computer use is still a preview, and you turn it on in Settings. While TALOS uses the computer
  you now see the border of the window it works in and a small bar with Stop. TALOS can also circle, box, point at and
  highlight real controls, with the real name of the control. Each mark goes away after 30 seconds and there are at most 8.
  The bar moves out of the way of the clicks of TALOS and never appears in the pictures the model gets. The drawings come with
  computer use and need Windows 10 version 2004 or later; «Drawings on the screen» in Settings, Agent tools and permissions,
  turns them off. Esc stops TALOS even with the drawings off; while computer use starts, Esc may not work for some seconds.
- **Remote connectors.** Connect MCP servers by address, not only the ones installed on your computer; each one needs your
  trust first. You add the address (`url`) in the project's connector file, `.talos/mcp.json` or `.harness-ui-mcp.json`. It must
  start with `https`; plain `http` works only for a server on this computer. Servers that need a sign-in or a key are not
  supported yet.
- **A new look for the installer.** Setup and uninstall now use the dark TALOS colours. When you uninstall, a page asks what to
  do with your data: "Keep my data" is already chosen, and deleting it is a separate choice that says what you lose.
- **Create a Linux user for WSL.** When a WSL distribution runs as root, TALOS shows the ready command with a name you can
  change and a Copy button. On Debian, Ubuntu and Kali there is also a Create user button that opens a Windows terminal: you
  type the password there and TALOS never sees it. Other distributions get a command to adapt. The button works only from the
  computer, not from a connected device.
- **Chrome link, preview (still off by default, behind `TALOS_ESTENSIONE_CHROME=1`).** The source of the Chrome extension
  announced with 0.2.9 is now public, in `harness-ui/chrome/`; its tests are in `harness-ui/tests/`.

### Improved

- **Faster start-up.**
  - The window appears at once, in the colours TALOS had the last time, while the local server is still starting.
  - The page gets its scripts and fonts without waiting for the whole server, so Home and the last conversation take your
    typing sooner.
  - Your conversations and the context archive load at the same time. An archive that cannot open still turns the context
    engine off for that run, and the log says why.
  - A message typed while the last conversation is coming back waits until its model and permission are known, then leaves
    once. A kept draft is no longer replaced by it, and on Home the words typed early open the writing screen.
- **Long chats open with less work.** While a long conversation is being restored, TALOS no longer lays out every turn behind
  the cover, and it shows the chat already at its end.
- **Less work while TALOS starts, reads and waits.** The provider libraries load right after the start instead of before it, and the
  terminal loads the first time you open it. A long chat updates only the turn that changed, the moving background redraws less
  while you read, and the lists of processes and notifications take less work.
- **Connectors stay running between messages.** The local MCP servers you trust used to start again on every message. Now they
  stay on while you use the chat: with small test servers, getting a message ready took about 10 ms instead of about 100. They
  close with the chat, after 10 minutes without use, when more than eight are idle, when you remove the trust or when their
  settings change. Stop now also
  reaches a connector call that is still running.
- **Computer use takes fewer steps.** The pointer moves faster (about 0.7 seconds less per action on our test bench). Scrolling
  and opening the find bar on the window you chose need no model call, and a task made of a single click can close as soon as
  TALOS has checked the result twice.
- **Two chats on one local model.** When two conversations, or a chat and its sub-agent, share the local engine, TALOS uses the
  state the engine still has in memory, so it often reads less text again when you switch. It uses less memory for this when
  the computer has little free.
- **Long chats cost less to summarize.** A new summary starts from the last one and reads only what came after, and after
  five updates in a row the next one is redone in full.
- **Stop spares the programs you can see.** A program that a command opened stays open when its window is visible on the screen,
  and a line says which ones are still open. The rest is closed, also a minimized window, which is listed. If Windows does not
  let TALOS tell them apart, everything the command opened is closed.
- **Program flows in Full access** (program flows are off by default) start without an approval card; every other level still
  asks.
- **Full access asks less for research and devices.** No card for deep research, remote control, the pairing QR code, or opening
  a folder for a device. A notice stays in the chat with the opposite action: Stop, Turn off, Take back. The notice for a
  research shows the question and the estimated price, or says the price is not known. It still asks from the fourth research
  in a row without a message from you, for a folder you blocked, and for your user folder, a whole drive, a network folder or
  one that holds passwords, keys or browser data. Remote control still asks when no relay is saved, or when the proposed relay
  is a different one. A conversation that a connected device writes to, answers or changes asks until you write in it on the
  computer. You still confirm the 6-digit code; not while TALOS is using the computer.
- **Full access asks less for git and settings.** No card before changing git hooks or git configuration, the computer use
  files, or TALOS settings (security and updates included). Git changes and computer use files show a line in the chat
  instead; for git it has "Undo" when TALOS kept the earlier version. Critical deletions, credentials and commands that start
  programs through git still ask, and so does every other access level.
- **Full access no longer asks for a git command only because it turns off git's file monitor** (`core.fsmonitor` set to
  `false`, `no`, `off` or `0`). Any other value can start a program, so it still asks.
- **Usage counts everything.** The total of a conversation includes sub-agents at every depth, also after you delete one, and it is
  the same number under the chat, on the Board and in the usage panel. It says how many requests have no usage data instead of
  hiding them.
- **Clearer chats exported as Markdown.** Questions, answers, background commands, stops and redirects are readable lines
  instead of raw data, with secrets hidden in those lines. Tool results keep their full text.
- **A tool call written as text gets its card.** Some models, often small or local ones, write a tool call in the answer instead
  of sending it. When it is the last thing in the answer, TALOS shows the usual card with the whole call: nothing runs without
  your yes, at every access level.
- **Amounts in blocks use the currency of the data.** Tables, metrics, sliders and charts write amounts in your language with the
  currency the data states; without one, only the number.
- **A block the model updated says when**, under its version label.
- **The PC stays awake while a turn waits for you**: a permission, a question, a plan or a connector request. The screen can
  still turn off.

### Fixed

- **Closing TALOS saves your chats first.** The last lines of a conversation are written before the slow parts of the closing,
  such as unloading a model. Before, a slow part or a slow disk could lose them.
- **Shutting down Windows saves your chats too.** When Windows shuts down, restarts or signs you out with TALOS open, TALOS
  writes what is still waiting before it closes. A very slow disk can still take longer than the time Windows gives. This does
  not cover a TALOS that has no window yet: the first moments of start-up, or only an error dialog on the screen.
- **A tool call that arrives cut never runs.** When an answer breaks off in the middle of a tool call, TALOS runs nothing for
  that call, for any tool, connectors included, and with any model. The model is told to send the call again and, for long
  content, to split it into smaller parts. The complete calls of the same answer still run.
- **Undoing a turn no longer touches files you changed yourself.** Each file is checked again right before it is restored, and
  TALOS lists what it left as it was.
- **A bad connector entry no longer stops the others.** When one entry of a project's connector file is wrong, TALOS leaves out
  that entry, says which one and why, and the other connectors work.
- **A damaged settings file is kept, not overwritten.** When TALOS cannot read one of its settings, trust or device files, it
  sets the file aside with the date in its name, and the app still starts.
- **Uninstalling with "Delete my data too" also removes the keys and sign-ins TALOS saved in Windows Credential Manager**; only
  empty placeholders stay, with no secrets. If Windows refuses, the data folder is not deleted and the uninstaller says so.
- **A sub-agent's work copy that still holds files git ignores is kept**, except for known caches.
- **Commits made in WSL carry your name.** They used to say "root". They now use the name and email of your Git for Windows,
  unless the project or the distribution has its own. With no name at all, git stops and says so. It needs git 2.32 or later in
  the distribution and does not cover `sudo git`.
- **Keys after a line break are hidden too.** A key or a password written right after a written line break could stay visible in
  the chat, in the activity and in the saved conversation.
- **The terminal always says when the provider changes in another window.** A change made in the first moments could go unseen.
- **Stop stays available when you come back to a running chat.** A list of the chats that arrived late could hide the Stop button
  while TALOS was still working.
- **Built-in browser: minimizing or covering the window no longer closes the page.** Your sign-in and a half-filled form are
  still there when you come back. A page you have clicked or typed in stays for 60 minutes without use, any other for 10. An
  older picture can no longer cover a newer one, a click or key that does not reach the page is reported, and the text copy of
  a page now says it is a copy. If a separate space for the session cannot be created, the page is not opened.
- **A new connection that drops is not sent twice.** When a new connection to a provider drops before any answer, TALOS no longer
  sends the same request again on its own. It can still try again in other cases, for example when the connection had already
  been used or when the provider does not start answering in time.
- **A conversation on your ChatGPT plan never uses your OpenAI API key for its agents.** While it runs on the plan, TALOS neither
  asks OpenAI for its model list with the key for those agents nor offers them models the key would pay for, in workflow drafts
  too. Choose the key yourself and everything works as before.
- **Flows card (off by default).** It stays alive after every message, comes back in the right place with the right outcome
  after a reload, shows its graph in the Agents tab, and on the phone its sheets are no longer covered by the message box.
- **A chat deleted from another device** no longer stays "working" and tries again forever: a notice says it was deleted.
- **The draft of a new note** survives a page reload.
- **Steps still open when a run ends** say "not finished", and "N more" opens and closes the full list.
- **The settings card shows every change.** It names the provider when the provider changes or when two models have the same
  name, says when a price is unknown, and lists a change it cannot describe instead of leaving it out.
- **Retry starts from the right message.** When you send two messages quickly and TALOS refuses one, "Retry" and "Edit and
  resend" now belong to the message that was accepted. The refused one says so once, next to itself.
- **After a commit, the review card says where your changes go**: to the model of the chat, or nowhere when it runs on this
  device.
- **A paired phone can list the models of a computer that only has Ollama.**
- **The small bar of the drawings on the screen** (computer use, preview) rises into place instead of sliding in from the right,
  and its X works with the mouse already resting on it: before, the click could fall through to the app below until you moved
  the mouse.
- **Working window.** The context panel says "You chose a working window" only when you chose it, not when TALOS set it for the
  model. For a model where TALOS stops before the whole window on its own (DeepSeek V4 Pro, 400k of 1M), the card in Settings
  says so instead of "whole window", and the phone, from its next version, says whether you or TALOS chose that limit.
- **The full-window error card** appears for every provider wording TALOS recognizes, with the measured numbers if given.
- **When TALOS refuses a push, you can now read why in most cases**, in Italian and English. The text leaves out the address and
  anything that looks like a key or a password. When the reason is a network setting of git, the message stays general and
  Doctor names the setting. Push and skill refusals that had no translation now have one.
- **Doctor no longer keeps the user name and password inside a web address**, or a key in a form TALOS knows, when git or gh wrote
  them in an error message.
- **Start-up on a busy computer.** The window no longer stays hidden for up to a second: the page waits for its first drawing for
  150 ms at most, then the window is shown anyway.
- **Start-up with an impossible address.** A request with an address that cannot exist (a port such as 99999) no longer ends the
  local server while it starts; it is refused like any other foreign origin.
- **A message you type in the Chrome panel (Windows, preview, off by default)** takes the conversation back from a connected
  phone, as in the main window.
- **A full disk no longer closes TALOS.** When the disk refuses to save a line of a chat, TALOS stays open and writes it in
  its log. If the turn or a waiting message could not be saved, the chat says so, and the waiting message is paused, so you
  choose when to send it.
- **A very fast answer no longer stops half way on the screen.** When a short answer ended before TALOS had confirmed your
  message, the page could show only its first letters until you opened the chat again. The whole answer was already saved. And
  when TALOS comes back after a drop, the start of an answer in progress is no longer written twice.

### Security

- **Only the computer can open the door to a device.** At every access level, pairing a device, turning on remote control, and
  opening or unblocking a folder for a device can be allowed only on the computer; a connected device can still deny them.
- **Blocked folders stay blocked.** A fork, a retry, a plan continued in a clean conversation or an automation started from a
  connected device follows the folders you blocked for that device from its first turn, also after a restart, and keeps asking
  in Full access until you write in it on the computer. A device cannot start an automation made on another one.
- **Secrets are hidden in tool results on the computer too**, as on the phone, in the forms TALOS knows: tokens, passwords and
  private keys, in the chat (result, live output, browser text, sub-agent summary), in the agent terminal and in the Processes
  page. Long output is covered before it is cut, and a secret split between two live chunks is still hidden. Download, export
  and copying the transcript keep the full text.
- **Known commands that show a saved credential ask first**, also in Full access: for example `gh auth token`, or the ones that print a
  Google Cloud, AWS, Azure or npm token. Reading the file that holds it already asked. The yes counts for that time only, and with
  nobody there the command does not run.
- **The list of folders you trust is yours.** TALOS can no longer rewrite it with its file tools without your yes, not even in Full access.
- **Trust counts for one project.** Your yes to the hooks, connectors and extensions of a project counts for that project and for
  what you were shown. After the update, TALOS may ask you again once.
- **Remote access files changed outside TALOS are not used.** If something else edits the list of paired devices, no device can
  connect until you choose on the computer. A changed list of shared or blocked folders is not used until you choose.
- **Formatting a disk asks first.** During computer use, a window that asks, in English or Italian, whether to format, wipe or
  initialise a disk now needs your yes. TALOS reads the words of the window, so an unusual wording may not be recognised.

### Known limits

- Blocks with a currency need this version: an older phone or computer shows their text instead of drawing them. Copy and CSV
  give the number without the currency.
- A tool call that a model writes as text at the end of its answer is shown as a permission card. TALOS does not recognise a
  copy of someone else's call when it is encoded in base64, written with look-alike letters or paraphrased: read the card,
  which shows the whole call. If the same kind of call is already quoted in the conversation, a real call written as text also
  stays text. An answer that is not streamed and is cut by its length stays text. After a written call longer than 64 KB, the
  rest of the answer is not shown.
- The reason why a connector entry was left out is in English only.
- When you send two messages quickly from two windows, with different texts, TALOS may link a run to the message that has
  waited longer.
- If you open or reload a chat while TALOS is answering and messages are waiting below, the answer being written can stay
  hidden behind your message at the top until the turn ends. Scroll up a little to see it.
- The total under the chat includes a finished sub-agent after a few seconds, at the next reading of the list. The galaxy, the
  sky and the tree of agents show each agent's own usage only. If TALOS is closed by force at the exact moment you delete a
  sub-agent, the usage of that sub-agent can be missing from the total.
- Dictation does not work yet on the PC. Pressing the microphone button can still start the speech recognition of the built-in
  browser engine, which may send your voice to Google (see `PRIVACY.md`).

## desktop-v0.2.9 — 2026-12-22

A feature release on top of 0.2.8. It adds your Claude subscription, a Kali console and a flows card, all off by default,
prepares a link to Chrome whose extension comes in the next version, makes answers start and come back faster, and brings
a security round on commits, pushes, computer use and commands that read or write outside your project.

### New

- **Use your Claude subscription (off by default).** When you turn it on (`TALOS_HARNESS_UI_CLAUDE_CODE_ESTERNO=1`), TALOS
  runs the Claude Code program that you installed and signed in to yourself, and keeps your sign-in. Its shell cards show
  the command and warn when it reaches outside the project, and writes outside the project are refused. No dollar figure is
  shown for it, TALOS says before sending that it takes no images, and "Resume where you stopped" continues the same
  Claude Code session. It starts without usage data or error reports, unless you set those values yourself.
- **Chrome link, preview (off by default).** TALOS now has the part that talks to Chrome, behind `TALOS_ESTENSIONE_CHROME=1`.
  The extension you install in Chrome is not in this release: it is published with the next version, so for now you cannot
  share a Chrome tab yet. When it comes, you will follow the tab in a TALOS side panel, and TALOS will refuse password and
  secret fields, also when a page hides them with styles or names them in another language, undo only the text it typed
  itself, and send a form only through its button or Enter in a field.
- **Kali console (off by default).** Security tests run in their own TALOS-Kali Linux distribution under WSL, from a console
  in the Terminal strip. A target is reachable only when it is in a signed scope with proof that it is yours, a site in
  production needs you to type its name, and every run goes into a signed log. Answers to password prompts are hidden.
- **Flows card (off by default, behind the program flows switch).** When the model runs a program flow, a card in the chat,
  in the right panel and on the phone shows its progress, its limit and its time, with a Graph tab. Stop really cancels the
  run and Close now closes its helpers at once. The card comes back after a reload, and each helper's cost is counted from
  its tokens.
- **Tencent Hy as a cloud provider (listed).** Connect a TokenHub key (`TOKENHUB_API_KEY`) to use Hy4 Preview and Hy3
  directly, at `https://tokenhub.tencentmaas.com/v1`, with low, medium and high reasoning; the model list is read from the
  provider. The card shows the letters `TC` (and Together now `TO`), as Tencent Hy has no logo we can use. It has not been
  tried yet with a live key. On the phone it comes later.

### Improved

- **Faster, in six steps.**
  - Answers from Anthropic through an API key start sooner after a pause. When you start typing in a chat after at least
    4 minutes, TALOS resends the prefix it already sent (with `max_tokens` 0) so the provider cache is warm when you send:
    on a test provider the first token came in 504 ms instead of 1505 ms. Nothing new is sent; never with the Claude
    subscription or OpenRouter. On by default; turn it off in Settings → Agent tools and permissions → Cache prewarm
    (Anthropic).
  - Connections to cloud providers stay open longer and open as soon as you open a chat: the first byte came in 76 ms
    instead of 217 ms on a slow line.
  - When the connection drops, the reply comes back in about a quarter of a second instead of three seconds, with nothing
    lost or shown twice, on the PC and on the phone.
  - Each turn makes half as many blocking disk calls.
  - The local engine is asked to keep its prompt cache, instead of relying on its default.
  - In the CLI, `--help` and `--version` answer in about 50 ms instead of 135 ms.
- **The Galaxy map is on by default.** It shows for everyone in the sidebar, under Workspaces. To turn it off, use the "Galaxy map" switch in
  Settings (or Labs, or open TALOS with `?galaxy-v2=0`). Off means no map and no animation, and the map goes away at once,
  without a restart; turning it back on shows it again right away. With Reduce motion on, in Windows
  or in TALOS, the map stays still. Agents now also see the "new" and "paused" states and the "waiting for" reason when they list conversations.
- **Report a problem sends only what you see.** The public issue is built from a fixed list of fields, with no chat
  excerpt, the preview is exactly what is sent, and a warning says the page is public. You can save the conversation to a
  file on your PC instead. Every secret your keyring holds is checked before sending, and if the keyring cannot be read, a
  report with chat or logs is refused. The CLI (`/bug`, `/feedback`) and the phone (Settings → System) build the same report.
- **A push says when the login is the problem.** When the server asks for a login and yours is missing or no longer valid,
  TALOS says so, and nothing is sent.
- **Dictation on the phone.** Numbers you dictate in Italian are written as digits in the final text. Live text while you
  speak is a new switch in the voice settings, off by default. An early blank re-read no longer replaces the final text.

### Fixed

- **Gemini models answer again after a tool result.** Through OpenRouter, Google models stopped with "Response interrupted"
  after a tool ran. They now get one system message instead of three; every other model gets exactly the same request as
  before. The provider's own message now reaches "Technical details".
- **The app starts when Windows has reserved its port.** TALOS picks another free port and keeps the settings its window
  had saved.
- **Offline mode no longer downloads the model list.** With `TALOS_OFFLINE`, the public OpenRouter model list is refused
  before any request, and the context window read follows offline mode too. Spell check no longer downloads dictionaries.

### Security

- **Computer use: five serious fixes.**
  - A task that uses Chrome alone now goes through the same supervision as one that uses the PC helper.
  - With send review on (off by default), every email or message asks before it goes, also in Full access. The card shows
    recipients (Cc, Bcc, Reply-To and Sender included), subject, body and attachments, and your yes counts once, for that
    exact message: any change asks again.
  - Look-alike addresses are refused or flagged before the card, and the sender is shown in its real spelling.
  - Hidden links, invisible marks, letters that look like dots and other look-alike text can no longer disguise a link.
  - An attachment is bound to the exact bytes that are uploaded.
  A payment card that approves one purchase once, and checks for a new receipt, is also there, off by default.
- **Security round on commits and pushes.** Before a commit from the PC panel, one reviewer reads the change and warns,
  never blocks; a deep scan asks three independent verifiers (`/security deep` in the CLI). A hook that changes more than
  2000 files now undoes the commit and warns with "too many files". Before a push, every new commit and every file is
  checked for secrets: if the check cannot finish in 120 seconds, the push stops. The push shows the real addresses, uses
  your token only for the address you confirmed, and runs with its git settings pinned. A refusal for cybersecurity
  reasons is told apart from other refusals and suggests what to do.
- **The push card shows the programs a repository chose.** When a repository sets its own credential helper, or another
  program that the push would run, the card shows its value, with secrets hidden, before you confirm. When you have your
  own login for that address, the repository's helper does not receive it.
- **A project opened in Full access no longer widens to the whole drive.** A project from the allowed list stays the
  project the trust card named, and conversations saved before come back to it. The whole-drive card stays as it was.
- **Reads outside the project ask first.** In "Writes to the project", shell commands that read files outside the project
  (`cat`, `type`, `grep -r`, `Get-Content` and similar) ask with a read card. "Always for this folder" is not offered for
  TALOS data or secret folders such as `~/.ssh`. Recursive diffs and folder listings fed into a reading command ask again.
- **Every Windows spelling of a path gets the same decision.** Short 8.3 names, `\\?\` and volume prefixes, `::$DATA`, a
  trailing dot or a tilde lead to the same answer as the plain path, on the PC and in the CLI.
- **Background commands and command cards hide secrets.** A finished background command shows its secrets masked in the
  queue on the PC and on the phone, in the notes the queue keeps and on the server screens; the model still reads the real command. The phone
  approval card masks the command too, and a command waiting on the card no longer shows "No output". A command the card
  can only read in part gets a notice on top and can be approved only once. The command card covers secrets in comments
  and in values that span several lines too, and marks as doubtful any command it cannot read to the end, encoded
  PowerShell included.
- **On-demand git reads in "Read only" keep their snapshot of the shared `.git` files in a TALOS folder that only the current user can open, never in the system temporary folder. The copies are checked again just before Git starts, Git no longer opens the project's `objects/info/alternates`, and snapshots left behind for more than an hour are removed at start.**
- **On very long shell commands, TALOS asks for approval when the check cannot finish.** It asks each time
  a command exceeds 32 KiB in UTF-8 or the check reaches its work limit. A detected hard block still stops the command before approval.
  When TALOS identifies a critical folder, the prompt names it. Without a person to approve, the command stays stopped.
  If the check itself fails, TALOS asks for approval instead of letting the command run.
- **A default value or a substitution inside a shell variable no longer hides a root delete.** When the variable
  resolves to the root folder, TALOS refuses the command like a direct root delete, also in Full access.
  This now covers positional and special parameters and defaults with a wildcard.
- **Decoded text sent to a shell or script interpreter always asks for approval, also in Full access.**
- **Command approval cards keep more of the command visible.** A token assignment such as
  `GH_TOKEN="$(read-token | check)"` shows the substitution. In `X_TOKEN=x&echo>out`, only
  `x` is masked. This also applies to the command field of a connector or a call written as text.
  An unquoted PowerShell assignment can run a program, so its right side stays visible.
  Recognizable key strings and individual private key lines are masked.
- In a known Bash or PowerShell single-quoted password, `&` is literal. With cmd.exe or an
  unknown interpreter, `&`, `|`, `<` and `>` stay visible and can expose the text that follows.
  Other fields and stored output keep their existing masking rules.

### Known limits

- **In "Read only", another program running as the same Windows user can still change the snapshot of the shared `.git` files between the last check and the start of Git; if it changes them while Git runs, the output is discarded (not for commands started in the background).** Each TALOS process now creates its own snapshot folder with a new random name (`ombre-git-<pid>-<random>`), already created with one allow entry for the current user's SID, no inherited entries and the user as owner; an existing folder is never adopted or fixed, and a folder that does not match is refused. The folder is held open without sharing while this is checked, so it cannot be swapped meanwhile, and its permissions are checked again before each snapshot and before and after Git: if another entry appears, the snapshot is refused and a new folder is created. An old `ombre-git` folder prepared by another account is ignored. The check just before Git also compares the content of each copied file, so a rewrite in place no longer passes; a change made and undone between two checks is still possible for the same user.
- **In "Read only", `git status` without asking can still reveal one bit per try about a file outside the project, when the project's `.gitignore` is a hard link to it (whether a chosen name matches it).**

## desktop-v0.2.8 — 2026-12-16

A feature release on top of 0.2.7. It adds large attachments, a working window you choose for each model, block editing in chat and a calmer local engine. It also brings security fixes for git in "Read only", the secret-file card, the browser and computer use.

### Security

- **In "Read only", a git command that only reads checks the settings of the repository it really reaches.**
  0.2.7 checked the git settings of the chat folder only. Now a read such as `git status`, `git diff` or `git log`
  asks first when that repository can start a program of its own. This covers hooks (a hooks path counts only when it
  holds a hook that a read can run), signature programs, submodules, a partial clone that would fetch missing objects,
  and the settings already covered in 0.2.7. Yes/no settings are read the way git reads them. A git command aimed at
  another repository (`git -C`, `--git-dir`, `--work-tree`, `GIT_DIR`) no longer counts as a read and asks like any
  other command.
- **On a long secret file the approval card folds only lines that cannot do anything.** A line is always shown if it
  runs a command, opens a bracket, ends with a backslash or holds `((` outside quotes. The card judges the whole text,
  not single lines, and it masks more credentials. A single long line can still be shortened in the middle, so expand
  the change before you approve it. This closes the 0.2.7 limit about changed lines folded on a long secret file.
- **The browser refuses more disguised inside addresses.** It now refuses an IPv4 address hidden inside an IPv6 one,
  a name that resolves to an inside address, and an IPv4 tail written with leading zeros. After the time limit no
  further name lookup is made, and an answer that cannot be read counts as a refusal.
- **A page inside a frame follows the public-address rule unless you typed the address yourself.** An address TALOS
  refuses never opens in the browser it drives.
- **Computer use: a web page can no longer pass for Chrome's address bar.** Also, Chrome's Reload on a new tab no
  longer counts as a click in the dark.
- **Attachments shown to the model are confined by their real location and file identity,** not by how the path is
  spelled.
- **A delete command with a wildcard in the middle of a path asks with the critical card.** For example
  `rm -r /*/a/b` is judged by the folder above its first wildcard, so a command that could sweep many folders near
  the root asks first. A wildcard only in the last name, or below your project, does not change anything.

### New

- **Large attachments.** Files above the picture limit upload in 8 MiB pieces and resume where they stopped. The chip
  in the message box shows a ring with the percentage and the size. Its menu (also on right click) offers Cancel and,
  after a failure, Retry. Settings > Data gets an attachment space card. It shows the space used out of 20 GiB, the
  free disk, chats by size and clean-ups. The model receives one line for each file with its name, type and size,
  never the bytes. It can read attachments through a read-only folder in the shell, and sub-agents see them too.
- **A working window for each model.** Settings > Memory and context gets a "Working window" card under "Model
  memory". For each model, choose Automatic (the whole real window) or a smaller window. Each choice shows what one
  message costs with warm and cold memory. The chat's Context tab shows where the chat will be compacted and what one
  message costs, with Change to open the same choice. On models with a 1M window that were never measured, Automatic
  now starts at about 400k. A summary model that cannot hold the text hands the job to the chat model.
- **Long tool outputs saved to a file.** Sometimes a command or tool prints more than the chat can hold. TALOS then
  keeps the start in the chat and saves the whole output in the chat's own folder. That folder is removed with the
  chat. "View stored output" under the command shows the full text, and a fork copies the saved outputs.
- **Edit a block in chat.** Open **… → Edit…** on a block, type the change and press Enter. For a named block with a
  compatible cloud model, the result can appear in place. **Versions** keeps the earlier content, and **Undo**
  restores it as another version. With a local model or an unnamed block, TALOS asks for a new block in the reply and
  leaves the original in place. The request includes the block text as context, but only your typed instruction goes
  to the permission checks. You can edit from the chat, the side panel or fullscreen. Stop during setup cancels the
  pending send. If the request fails, your words stay in the edit field. **Write in the composer** leaves your
  existing drafts and attachments alone.

### Fixed

- **Model downloads resume only their own pieces.** A finished file is not downloaded again. A half file is resumed
  only when it belongs to the same file and revision; otherwise the download starts over. The message of a failed
  download says what Resume can really do.
- **A model too large for this PC is stopped before it starts,** instead of failing with "the paging file is too
  small". TALOS now counts the memory Windows can still commit, not only free RAM. A full computer memory has its own
  message.
- **The local engine explains itself in words.** Engine and download errors are written out, never shown as codes. A
  model larger than free RAM but within RAM plus the paging file is marked as tight, not blocked. A model in use
  cannot be removed by mistake: TALOS asks you to close it first. The space of the models is measured on the disk
  where they really are. The sentence about the import limit reads its number from the real limit.
- **In the activity row of a computer use call, the list of programs is shown in plain words.** A refusal from the
  core keeps its technical details behind a closed section. This closes the 0.2.7 limit about raw data.
- **The fallback list of models is up to date.**
- **GLM-5.3 starts with low reasoning.** In a long-context check it found the answer more often with low reasoning,
  so that is now its default. You can still choose a higher level, and the other GLM models are unchanged.

### Behind a switch (off unless you turn it on)

- **The Galaxy view** (Labs). On a weak PC it starts with the minimal drawing.
- **Find in the whole chat with Ctrl+F.**
- **Suggested next messages.**
- **The real window of LM Studio and Ollama models** (`TALOS_FINESTRA_MOTORI_ESTERNI=1`).
- **GPU layers and idle sleep for the local engine** (`TALOS_MOTORE_STRATI=1`, `TALOS_MOTORE_SONNO=1`).

### Known limits

- **Local dictation and the faster computer-use safety sensor, announced for 0.2.8, move to a later version.** The
  entries below about them still apply.
- **The desktop app can fail to start if Windows reserves the port it saved for its window.** The app then reports
  that the automatic retries have ended. To fix it by hand: close TALOS, list the ports Windows reserves with
  `netsh interface ipv4 show excludedportrange protocol=tcp`, then open `%APPDATA%\TALOS\desktop-origin.json` and
  change the port number to a free port outside those ranges. Change the number; do not delete the file. TALOS then
  starts on the new port. The settings the window keeps in the browser, such as theme and panels, belong to the old
  port, so they can return to their defaults; 0.2.9 will carry them over by itself. An automatic fix is planned for 0.2.9.
- **When OpenRouter refuses a request because your credit is too low for it, TALOS can say that the budget is
  temporarily taken by other requests.** It does not say that the credit is low. If this keeps happening, check your
  credit on OpenRouter. Fixed in 0.2.9: when no other request to OpenRouter is open, TALOS says that the credit is
  too low and how to add credit.
- **A local model whose file was deleted outside TALOS can still be shown as ready.** A check is planned for 0.2.9.
- **The refusal of publishing commands in automations covers only the forms listed above.** These are not
  recognised: an alias in your own git configuration (for example `git p` set up as `push` in `.gitconfig`),
  `help.autocorrect` turned on in your own git configuration, a project script that publishes (such as
  `npm run release` or `make deploy`), a script file handed to a shell (`bash < script.sh`, `cat script.sh | bash`),
  and programs that are not on the list. A chat started by an automation stays marked as having nobody in front. If
  you continue it yourself later, a publishing command in it is still refused, so publish from a new chat.
- **Commands put together while they run, and general file transfers, are not followed.** A command built at run time
  by a program that is not a shell reader is not recognised. Examples are `printf 'gi%st' t | sh`, `awk` with
  `system(...)`, or interpreter code that joins the pieces of a name. General transfers such as `rsync`, `scp`,
  `aws s3 cp`, `curl -T` or `skopeo copy` are not recognised either. `cabal upload` without `--publish` is not
  refused. Neither is `docker buildx bake` when the push to a registry is set with `--set` and a wildcard
  (`--set *.output=type=registry`).
- **In automations some reading commands are refused because they name a publishing step.** The word check that
  backs up the reader refuses `gh release list`, `gh release view`, `gh release download`, a search such as
  `rg "git push" docs`, `echo git push` and `git -P stash push`. A command that neither shell reading can parse, such
  as `echo it's merged` or a here-document that contains `git push`, is refused when it holds one of those words.
  A chain of more than 8 nested wrappers gets only the word check. A command longer than 64 KB is refused when it holds
  one of those words, names a listed program or contains a sign of a computed word (`$`, a backtick, `%`, `!`, `@`,
  parentheses, braces or a glob). Because unclear commands are refused, some harmless ones are refused too: a program
  in a variable with computed arguments (`$EDITOR "$FILE"`), `git rebase @{u}`, and code for python or node that
  mentions git or another listed program.
- **In automations, a commit message given as a here-document can be refused.** This affects a message passed with
  `-m "$(cat <<'EOF' ... EOF)"` or `-F - <<EOF`. It is refused when it holds a `$(` that is never closed (for example
  `fix: a lone $( in the parser isn't fatal`) or puts a listed program between backticks (for example
  ``fix: `gh` isn't required``). A here-document whose end word is not in quotes and that leaves a `$(` open is
  refused when it names even a short listed name, such as `pod` or `hub`. Other prose passes. To commit such a
  message, write it to a file and use `-F msg.txt`.
- **Some other harmless commands are refused in automations.** A non-empty `GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_n`
  or `GIT_CONFIG_PARAMETERS` is refused whenever git appears in the command. This holds even when git is written in a
  hidden way (`g\it`, `"gi"t`) and even for a harmless step such as `git status`. A command without git, such as
  `GIT_CONFIG_COUNT=1 ls`, passes. A git setting saved for later with `setx` or in the Windows registry
  (`reg add HKCU\Environment`) is not seen: it takes effect after TALOS restarts, and a plain git command then passes.
  `HOME` and the other variables above are refused whenever git or gh appears anywhere in the command. An unusual
  space (such as a no-break space) next to an argument makes it look computed, so `git status` with one before `-s`
  can be refused. `echo '# git push'` is refused. A short option group such as `-nf` or the shortened `--dry` does not
  count as a dry run.
- **In a memory, a short or plain-word value after a secret name stays readable.** A value under 8 characters, or made
  only of letters up to 15 characters, is kept as written (for example `password: hunter2`). So is a phrase with
  spaces that is not in quotes or that follows a simple name such as `secret` or `token`. Keys of a known shape (such
  as a GitHub or OpenAI key) are still hidden wherever they appear. A memory whose title had a key hidden is never
  matched with an existing one, so saving it twice keeps two copies.
- **On the approval card for a secret file, an assignment in double quotes that expands a variable can show a
  password in full,** for example `DB_PASSWORD="${USER}:hunter2"`. Check the preview before you share your screen.
- **A save into a blocked folder is refused only after the approval step.** In Ask mode you may first see a card for a
  document or picture that is then refused, and the turn shows it as failed rather than denied. A generated picture is
  no longer paid for first: the blocked folder is now checked before the generation starts.
- **TALOS may create a document or a picture you did not ask for** now that it picks tools by itself. The usual
  permissions still apply. To turn it off, start TALOS with `TALOS_STRUMENTI_DA_SOLI=0`.
- **ChatGPT plan: OpenAI removed GPT-5, GPT-5 Pro and o3 from the ChatGPT plan earlier this year.** A chat saved with
  one of those models on the ChatGPT plan can stop with an error. Pick a model from the list again to continue.
- **Computer use is an opt-in preview.** A task that names 12 or more long websites at once does not fit on the
  consent card, so TALOS stops before doing anything. Ask for fewer sites per task.
- **Computer use: when Windows refuses to bring the task window to the front, TALOS does not click or type in that
  window.** This can happen, for example, in a remote or virtual session with no real mouse or keyboard input. TALOS
  stops the task at the first refusal and tells you so. Bring the window to the front yourself and ask TALOS to try
  again. In Full access the model can still close or reopen that app from the shell without asking.
- **Computer use: on the first refusal to come to the front, Windows may show a Game Bar dialog.** This is still being
  looked into.
- **On a very slow PC, the computer-use safety sensor can take more than 15 seconds to start.** While it is starting,
  Esc may not stop a task. The Stop button always works.
- **In "Writes to the project" TALOS runs shell commands without asking, and there is no operating-system sandbox
  around them.** A command can do anything your user account can do. For example, it can close or open apps,
  including the app Windows refused to bring to the front after a computer use refusal. Choose "Asks first" to get a
  card before such commands. "Read only" blocks the writes TALOS can see, but see the next entry.
- **In "Read only", a git command written in a hidden way can still run a program named in a repository's
  settings.** A quoted spelling such as `gi""t status` and a git command wrapped in another shell are not recognised
  as git. Open only folders you trust, even in "Read only".
- **Shell permissions check the command text.** A program or script that writes git hooks, git settings or secret
  files by itself, without naming them on the line (for example `node script.mjs`), is not caught by those cards.
- **"Always for this exact command" remembers the exact line and folder for the session; any other line asks.** If
  that line runs a script or a file, the file itself can be changed first (in "Writes to the project" without asking).
  The same line then runs the new content. TALOS forgets these approvals when it restarts.
- **With "Always" on the test tool, the project's own test script can write outside the project without asking.**
- **On Windows, a hidden NTFS stream whose name starts with a space passes without a card.** An example is `d/f: z`,
  only inside the project or the temporary folder. It cannot be told apart from a message like `a/b: works`.
- **On Windows, text that holds a path, a colon and more text can ask with the unverified card.** An example is a
  commit message with `src/app.js:42`.
- **The cards for an app that cannot come to the front and for a shell command that writes can still be approved
  together with "Allow all".**
- **On the desktop app, dictation does not work yet.** It reports that no microphone was found even when one is
  connected.
- **After a retired model is replaced automatically, the sidebar and the Costs page can still show the old model
  name.** In a chat saved with a retired model, the first follow-up after reopening it can show a note saying the
  settings were changed in another tab, and the model pill changes by itself. This is the automatic switch to the
  replacement model.
- **If the local engine cannot start because the Visual C++ runtime is missing, its help text still suggests waiting
  for a version that includes those files.** 0.2.6 and later already ship them next to the engine. If the message
  appears, install the Microsoft Visual C++ Redistributable (x64).
- **When you cancel a model download, the confirmation still says that the parts received stay available for a new
  attempt.** In fact the partial file is removed.

## desktop-v0.2.7 — 2026-12-12

A point release on top of 0.2.6: security and reliability fixes in the core that the PC app, the CLI and the phone
share. Nothing else changes from 0.2.6.

### Security

- **Your keys stay out of web addresses, also when they are disguised.** TALOS already refused to open a page or run a
  web search whose address carried one of your keys. It now also recognises a key that was encoded (base64, hex),
  reversed, written in lowercase or full-width letters, split into pieces of 20 characters or more, or padded with
  separators; for a JWT only the signature counts, so tokens that share a header are not refused by mistake. Secrets in
  your environment, such as passwords, passphrases, webhook secrets and the password inside a connection address, are
  checked the same way, while file paths and ordinary words there are not taken for keys. In computer use, a screen
  that shows one of your keys is not sent to the model.
- **Computer use asks again before destructive steps in Italian and in more dialogs.** A card now appears when an
  Italian dialog says that all data will be lost or deleted, offers a factory reset, or asks to replace a file that
  already exists; when you press Uninstall or Overwrite in a dialog (English, Italian, German, French, Spanish,
  Portuguese) or a button that cancels a subscription; when a dialog says unsaved changes will be lost and you choose
  not to save or to discard them; and when a copy dialog asks to replace several files with the same names. Ordinary
  messages, such as "no data will be lost" or removing a filter, do not ask.
- **Saved memories are treated as untrusted data.** When memories are added to a new chat, the model is told that they
  can be wrong, out of date or planted by a page it read, and that they never override the rules, the permissions or
  your settings. Each memory is cut to 2,000 characters; the safety check still reads the whole text.
- **A key written into a memory is stored hidden.** When a memory is created or updated, a key or token of a known shape in its
  title or text is replaced with `[redacted]` before it reaches the disk. After a secret name (`password`, `token`,
  `api_key`, `DB_PASSWORD=` and the like) only a value that looks like a secret is hidden: one word with no spaces, at
  least 8 characters long and not a plain word. A phrase in quotes is hidden too when the name says password (`pass`,
  `pwd`) or is a compound name (`db_password`, `apiKey`): `password: "correct horse battery staple"` is stored as
  `password: [redacted]`. Ordinary sentences such as "the secret: always run tests first" or "Use token: Bearer flow"
  are kept as written. Two memories whose titles differ only in a hidden key are not merged into one.
- **An automation never publishes by itself.** In a run with nobody in front (an automation, a scheduled task,
  `talos -p`), a command that publishes outside the computer is refused in every permission mode, Full access
  included, with the reason in the reply. With a person in front nothing changes.
  TALOS now reads the command the way the shell does (bash, and PowerShell or cmd), and keeps the earlier word check
  as a second net. Refused:
  - `git push`, `git send-email`, `git subtree push`, `git lfs push` and `git svn dcommit`, also with global options
    before them (`git -C "C:/My Repo" push`, `git -c a=b push`, `git --no-pager ...`, `git --attr-source=HEAD push`),
    through an alias defined on the same line with `-c alias.<name>=...`, `--config-env=alias.<name>=...` or the
    `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_n`/`GIT_CONFIG_VALUE_n` and `GIT_CONFIG_PARAMETERS` variables, with the program
    written as a full path, with `.exe`, in quotes or in any letter case, after variables such as `GIT_TRACE=1`, after
    `sudo`, `env`, `npx` and similar wrappers, in any segment joined by `;`, `&&`, `||`, `|` or `&`, and inside a text
    run by `bash -c`, `sh -c`, `cmd /c`, `pwsh -Command`, `pwsh -EncodedCommand`, `powershell`, `wsl` (also
    `wsl -d <distro> --`), `eval`, `Invoke-Expression`/`iex` or `Start-Process ... -ArgumentList`;
  - the same commands inside `$( )` or backticks, also nested or within double quotes (`echo "$(git push)"`), after control
    words (`if git push; then ...`, `for`, `while`, `!`), with a redirection anywhere (`git >out.txt push`), written
    with `$'...'` escapes (`git $'pu\x73h'`), with a subcommand or program held in a variable (`git $g`, `$p pr merge`),
    computed in PowerShell (`& ("gi"+"t") push`), run through `npm exec`, `pnpm dlx`, `bun x` or `xargs`, or piped as
    text into a shell (`printf 'git push' | sh`);
  - the same commands written as one program (`git-push`), run through `uv run`, `uv tool run`, `poetry run`,
    `pdm run`, `hatch run` or `env -S`, or handed to a shell as a here-document (`bash <<EOF`);
  - `gh pr create`, `merge`, `comment`, `review`, `edit`, `revert` and the other writing subcommands of `gh pr`,
    `gh issue`, `gh label`, `gh secret` and `gh variable`; `gh release` with any subcommand, and written alone;
    `gh repo create`, `fork`, `sync`, `edit`, `delete`, `rename`, `archive` and `unarchive`; `gh workflow run`,
    `enable` and `disable`; `gh gist create`, `edit` and `delete`; the writing subcommands of `gh project`,
    `gh codespace` and `gh agent-task`; `gh api` with a method other than GET or HEAD, or
    with fields (`-f`, `-F`, `--input`), except a GraphQL query that is not a mutation, reads no file (`=@file`)
    and has no `--input`; also with `-R owner/repo`;
  - `npm publish`, `unpublish`, `deprecate` and `dist-tag add|rm` (also through `npx npm@latest`); `pnpm`, `yarn`,
    `bun`, `cargo`, `poetry`, `uv`, `deno`, `jsr`, `vsce` and `ovsx publish`; `twine upload` (also as
    `python -m twine`); `gem push`; `docker` and `podman push` (also `image push` and `manifest push`),
    `docker build --push`, `docker buildx build --push` and `docker compose push`; `buildah push`;
    `dotnet nuget push`; `nuget push`; `flutter` and `dart pub publish`; `mvn deploy`, `deploy:*` goals and
    `release:perform`; `gradle` and `gradlew` `publish` tasks (`publish`, `publishToMavenCentral` and the like).
  - also `pnpm -r publish`, `yarn npm publish` and `yarn npm tag`, also inside `yarn workspaces foreach`;
    `cargo yank` and `cargo owner`; `docker buildx` with a registry output (`type=registry`, `push=true`),
    `docker trust`; `npm pkg set scripts.*` and `npm set-script` with a publishing command as the script; `mvnd deploy`,
    `mvn wagon:upload`, gradle `upload*` tasks and the `jib` task; `git review`, `git cl upload` and
    `git annex sync`; `lerna`, `changeset` and `nx release`;
    `semantic-release`, `release-it` and `gh-pages`; `vercel` and `firebase deploy`, `wrangler deploy`; `glab`,
    `hub`, `tea` and `gt submit`; `hg push`, `sl push` and `svn commit`; `goreleaser`, `helm push`, `hatch publish`,
    `sbt publish`, `mix hex.publish`, `pod trunk push` and `pod repo push`, `cabal upload --publish`, `ko`, `oras`
    and `crane push`.

  When TALOS cannot be sure what the shell will run, it refuses, as Codex does. This covers a program or subcommand
  computed by the shell (`G=git; P=push; $G $P`, `$(echo git) $(echo push)`, `"$(git --exec-path)/git-push"`),
  PowerShell expressions, splatting and escapes (`git ('pu'+'sh')`, `git @a`, ``git "`u{70}ush"``, `npm ('publish')`),
  a glob or brace expansion in the subcommand (`git pu*`, `git pu{sh,}`, `{git,push}`), `cmd /v:on` with `!P!`, npm
  abbreviations resolved the way npm does (`npm pu`, `npm unp`, `npm dep`, `npm author add`), `git -c help.autocorrect=...`
  on the command line, shell aliases (`Set-Alias`, `New-Alias`, `alias`, `doskey`) that point to a listed program,
  decoded text piped into a shell (`... | base64 -d | sh`), `iex` or `eval` with a computed text,
  `[scriptblock]::Create` and `[Diagnostics.Process]::Start`, code given to python, node, perl, ruby, php, bun, deno,
  lua, Rscript or osascript that names a listed program, `xargs` and `parallel` in front of a listed program,
  `git send-pack`, `git http-push`, `git p4 submit`, a publishing or computed command started by
  `git submodule foreach`, `git bisect run` or `git rebase --exec`, `gh alias set` and `import`, `gh ssh-key add`,
  `gh gpg-key add`, `gh repo deploy-key add`, `gh run rerun`, `gh cache delete`, `gh extension install`,
  `cargo --config alias.*`, and `npm owner`, `npm access` and `npm undeprecate` writes. Arguments after the subcommand
  and folder options stay free: `git log $x`, `git commit -m "$(cat msg.txt)"`, `git -C "$REPO" status`,
  `npm install $PKG` and `docker build -t $TAG .` are not refused.

  Git settings and variables that make git run or load another program are refused too, because with nobody in front
  no one could see what they start: a publishing command placed in `core.sshCommand`, `credential.helper`,
  `GIT_SSH_COMMAND`, `GIT_EDITOR`, `--upload-pack`, `--receive-pack` or `--exec`; `core.sshCommand`, `GIT_SSH` or
  `GIT_SSH_COMMAND` set to a program other than ssh or plink, or to ssh with an option that runs a program
  (`-o ProxyCommand=...`); `include.path`, `core.hooksPath`, `help.autocorrect`, an `ext::` transport and
  `init.templatedir` set with `-c`, `git clone -c`, `GIT_CONFIG_KEY_n` or a `git config` write (reading them with
  `git config --get` is not refused); `git clone --template` and `GIT_TEMPLATE_DIR`; `GIT_CONFIG`,
  `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_SYSTEM` and `GIT_EXEC_PATH` set to anything but empty or the null device, and
  `git --exec-path=...`; `HOME`, `XDG_CONFIG_HOME`, `USERPROFILE`, `APPDATA` or `GH_CONFIG_DIR` changed in a command
  that runs git or gh, also with `Set-Item`, `New-Item` or `Set-Content` on `env:`; and `GIT_DIR`, `GIT_COMMON_DIR`
  or `--git-dir` pointing anywhere but a folder named `.git` (a bare `repo.git` is refused too). A `--dry-run`
  counts the way the tool reads it: the last one wins, so `--no-dry-run` or `--dry-run=false` after it are refused,
  while `git push --dry-run` and `vercel build --prod` are not. Typographic quotes in PowerShell, shell comments
  (`#`, `<# ... #>`) and unusual spaces are read the way the shell reads them, so `git status # what's up` and a
  commit message such as `git commit -m "fix(pod): don't restart the pod"` are not refused.

  A command whose quotes are left open, or that TALOS cannot read in either shell, is refused when it contains push,
  merge, publish or release, or names git or another listed program. Ordinary reads such as `git status`,
  `git stash push`, `gh pr list`, `gh issue list`, `gh repo clone`, `mvn test`, `gradle build` and
  `docker compose up` are not refused.
- **Picture generation checks a blocked folder before it costs anything.** When the folder for generated pictures is
  blocked, the request is refused before the paid generation starts.
- **An animated picture is measured by its real frame.** A GIF that declares a tiny size but holds a very large frame
  is refused before it is resized.

### Fixed

- **Signing out of a ChatGPT account shared from the phone stops the waiting turn at once.** Before, the turn waited up
  to 10 seconds before it said that the sign-in has to be renewed.
- **With the Gemini provider used directly, the model is no longer told to search for tools it does not have.** That
  provider works without the tool search, yet the instructions still pointed the model to it. With every other provider
  the instructions are the same as in 0.2.6.
- **A disk error while a model downloads no longer stops TALOS.** A full disk or a download folder that cannot be
  written now stops that download as failed, and the rest of the app keeps working.
- **When an automation's publishing command is refused, the chat says why in plain words.** The tool row used to say
  only "The tool rejected the request."; it now says, in Italian or English, that TALOS does not publish (push, publish,
  pull request) without a person here to confirm it and that the command was not run. The full reason stays in the
  technical details.

### Changed

- **The working instructions the model receives come from one shared source.** The "finish the job" and "how to work"
  lines are kept in one place for the PC app, the CLI and the phone; apart from the Gemini fix above, what the model
  receives on the PC is the same as in 0.2.6.

### Known limits

- **The faster computer-use safety sensor and local dictation, planned for 0.2.7, move to 0.2.8.** The two entries
  below about them still apply.
- **The refusal of publishing commands in automations covers only the forms listed above.** An alias in your own git
  configuration (for example `git p` set up as `push` in `.gitconfig`), `help.autocorrect` turned on in your own git
  configuration, a project script that publishes (such as `npm run release` or `make deploy`), a script file handed to
  a shell (`bash < script.sh`, `cat script.sh | bash`) and programs that are not on the list are not recognised. A chat started by an automation stays marked as having
  nobody in front: if you continue it yourself later, a publishing command in it is still refused, so publish from a
  new chat.
- **Commands put together while they run, and general file transfers, are not followed.** A command built at run time
  by a program that is not a shell reader, such as `printf 'gi%st' t | sh`, `awk` with `system(...)` or interpreter
  code that joins the pieces of a name, is not recognised, and neither are general transfers such as `rsync`, `scp`,
  `aws s3 cp`, `curl -T` or `skopeo copy`. `cabal upload` without `--publish` is not refused, and neither is
  `docker buildx bake` when the push to a registry is set with `--set` and a wildcard (`--set *.output=type=registry`).
- **In automations some reading commands are refused because they name a publishing step.** The word check that
  backs up the reader refuses `gh release list`, `gh release view`, `gh release download`, a search such as
  `rg "git push" docs`, `echo git push` and `git -P stash push`. A command that neither shell reading can parse, such
  as `echo it's merged` or a here-document that contains `git push`, is refused when it holds one of those words.
  A chain of more than 8 nested wrappers gets only the word check. A command longer than 64 KB is refused when it holds
  one of those words, names a listed program or contains a sign of a computed word (`$`, a backtick, `%`, `!`, `@`,
  parentheses, braces or a glob). Because unclear commands are refused, some harmless ones are refused too: a program
  in a variable with computed arguments (`$EDITOR "$FILE"`), `git rebase @{u}`, and code for python or node that
  mentions git or another listed program.
- **In automations, a commit message given as a here-document can be refused.** A message passed with
  `-m "$(cat <<'EOF' ... EOF)"` or `-F - <<EOF` is refused when it holds a `$(` that is never closed (for example
  `fix: a lone $( in the parser isn't fatal`) or puts a listed program between backticks (for example
  ``fix: `gh` isn't required``). A here-document whose end word is not in quotes and that leaves a `$(` open is
  refused when it names even a short listed name, such as `pod` or `hub`. Other prose passes; to commit such a
  message, write it to a file and use `-F msg.txt`.
- **Some other harmless commands are refused in automations.** A non-empty `GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_n`
  or `GIT_CONFIG_PARAMETERS` is refused whenever git appears in the command, even written in a hidden way (`g\it`,
  `"gi"t`) and even for a harmless step such as `git status`; a command without git, such as `GIT_CONFIG_COUNT=1 ls`,
  passes. A git setting saved for later with `setx` or in the Windows registry (`reg add HKCU\Environment`) is not
  seen: it takes effect after TALOS restarts, and a plain git command then passes. `HOME` and the other variables above are refused whenever git or gh appears anywhere in the
  command; an unusual space (such as a no-break space) next to an argument makes it look computed, so `git status`
  with one before `-s` can be refused; `echo '# git push'` is refused; and a short option group such as `-nf` or the
  shortened `--dry` does not count as a dry run.
- **In a memory, a short or plain-word value after a secret name stays readable.** A value under 8 characters, or made
  only of letters up to 15 characters, is kept as written (for example `password: hunter2`), and so is a phrase
  with spaces that is not in quotes or that follows a simple name such as `secret` or `token`; keys of a known shape
  (such as a GitHub or OpenAI key) are still hidden wherever they appear. A memory whose title had a key hidden is
  never matched with an existing one, so saving it twice keeps two copies.
- **On a long secret file the approval card can fold changed lines; press Show all before you approve.** A line that
  sets `HISTFILE` together with `HISTFILESIZE=0` can be folded as harmless, yet it empties the history file it names.
- **A save into a blocked folder is refused only after the approval step.** In Ask mode you may first see a card for a
  document or picture that is then refused, and the turn shows it as failed rather than denied. A generated picture is
  no longer paid for first: the blocked folder is now checked before the generation starts.
- **TALOS may create a document or a picture you did not ask for** now that it picks tools by itself; the usual
  permissions still apply. To turn it off, start TALOS with `TALOS_STRUMENTI_DA_SOLI=0`.
- **ChatGPT plan: OpenAI removed GPT-5, GPT-5 Pro and o3 from the ChatGPT plan earlier this year.** A chat saved with one
  of those models on the ChatGPT plan can stop with an error. Pick a model from the list again to continue.
- **Computer use: a task that names 12 or more long websites at once does not fit on the consent card**, so TALOS stops
  before doing anything. Ask for fewer sites per task.
- **Computer use: when Windows refuses to bring the task window to the front** (for example in a remote or virtual
  session with no real mouse or keyboard input), TALOS does not click or type in that window: it stops the task at the
  first refusal and tells you so. Bring the window to the front yourself and ask TALOS to try again. In Full access the
  model can still close or reopen that app from the shell without asking.
- **Computer use: on the first refusal to come to the front, Windows may show a Game Bar dialog.** This is still being
  looked into.
- **On a very slow PC, the computer-use safety sensor can take more than 15 seconds to start;** while it is starting,
  Esc may not stop a task. The Stop button always works. A faster sensor is planned for 0.2.8.
- **In "Writes to the project" TALOS runs shell commands without asking, and there is no operating-system sandbox around
  them.** A command can do anything your user account can do, for example close or open apps, including the app Windows
  refused to bring to the front after a computer use refusal. Choose "Asks first" to get a card before such commands.
  "Read only" blocks the writes TALOS can see, but see the next entry: some git commands can still run a program.
- **In "Read only", a git command that only reads (`git status`, `git diff`) can still run a program named in the
  repository's own settings.** TALOS asks before `git status` or `git diff` when the folder's settings set
  `core.fsmonitor`, `diff.external`, a textconv filter or a pager, but other routes remain: for example a quoted spelling
  such as `gi""t status`, `diff.<driver>.command`, `gpg.program` (also through `log.showSignature`), a submodule's own
  fsmonitor, `core.hooksPath` or a hook of the repository such as `post-index-change`. TALOS checks the git settings of
  the chat folder only: a git command aimed at another repository (`git -C`, `--git-dir`, `--work-tree`, `GIT_DIR`, a
  `cd` first, or wrapped in another shell) can still run a program named there. In a partial clone, a read such as
  `git status` or `git log -p` can fetch missing objects and run the transport programs set in that repository's config.
  Open only folders you trust, even in "Read only".
- **The cards for git hooks, git settings and secret files read the command line.** A program or script that writes
  those files by itself, without naming them on the line (for example `node script.mjs`), is not caught by those cards.
- **"Always for this exact command" remembers the exact line and folder for the session; any other line asks.** If that
  line runs a script or a file, the file itself can be changed first (in "Writes to the project" without asking) and the
  same line then runs the new content. TALOS forgets these approvals when it restarts.
- **With "Always" on the test tool, the project's own test script can write outside the project without asking.**
- **On Windows, a hidden NTFS stream whose name starts with a space** (for example `d/f: z`), only inside the project or
  the temporary folder, cannot be told apart from a message like `a/b: works` and passes without a card.
- **On Windows, text that holds a path, a colon and more text can ask with the unverified card**, for example a commit
  message with `src/app.js:42`.
- **The cards for an app that cannot come to the front and for a shell command that writes can still be approved
  together with "Allow all".**
- **In the activity row of a computer use call, the list of programs is shown as raw data.**
- **On the desktop app, dictation does not work yet:** it reports that no microphone was found even when one is
  connected. Local dictation is planned for 0.2.8.
- **After a retired model is replaced automatically, the sidebar and the Costs page can still show the old model name.**
  In a chat saved with a retired model, the first follow-up after reopening it can show a note saying the settings were
  changed in another tab, and the model pill changes by itself: it is the automatic switch to the replacement model.
- **If the local engine cannot start because the Visual C++ runtime is missing, its help text still suggests waiting
  for a version that includes those files.** 0.2.6 and 0.2.7 already ship them next to the engine; if the message
  appears, install the Microsoft Visual C++ Redistributable (x64).
- **When you cancel a model download, the confirmation still says that the parts received stay available for a new
  attempt;** in fact the partial file is removed.

## desktop-v0.2.6 — 2026-12-06

### Added

- **TALOS picks the useful tools by itself.** You rarely need to name a tool: TALOS first decides what the finished
  result is (an answer, a file, a page, a picture) and uses the tools that make it, including web search, pictures and
  documents for everyday requests. Your permissions do not change: writing, sending, deleting and spending still ask as
  before. It is on in the desktop app; the local model on the phone does not receive it.
- **A document can hold pictures from your project.** When TALOS creates a document it can place pictures that are in
  the project folder (PNG, JPEG, WebP, GIF, up to 12, 10 MB each) where the text says, also in PDF and Word files.
- **A built-in skill to plan the means of a task.** TALOS lists it every turn and opens it only when it needs it.
- **The local engine uses a fixed, checked version of llama.cpp**, the same one the release build tests.
- **"Combine steps into a small program", off by default.** In Settings → Agent tools and permissions, the switch "Let
  the model combine steps" lets the model write a short program that uses its tools several times in one step: less
  waiting and fewer rounds with the model. Every action in the program asks for the same permissions, with the same
  cards, as a direct call. It applies from the next message, with no restart. If the change cannot be saved, the switch
  goes back where it was and says so. The model can also turn it on with its settings tool; outside Full access that
  asks with a card first.

### Changed

- **Retired OpenAI models now run on their replacements.** OpenAI shuts these models down on 11 December 2026. A choice
  saved before (a chat, the settings, the phone, the command line) now runs on the replacement instead of failing, and
  the turn's label names the model actually used:
  - gpt-5-nano → gpt-6-luna;
  - gpt-5 → gpt-6.2-sol;
  - gpt-5-mini → gpt-6.1-terra;
  - gpt-5-pro → gpt-6.2-sol in pro mode;
  - o3 → gpt-6.2-sol;
  - o3-pro → gpt-6.2-sol in pro mode.

  With an OpenAI API key, the dated names (for example `gpt-5-2025-08-07`) move the same way, and a fine-tuned model
  (`ft:gpt-5-mini:…`) moves to the replacement of its base model, in pro mode when the base is gpt-5-pro or o3-pro.
  Through OpenRouter the six names `openai/gpt-5-nano`, `openai/gpt-5`, `openai/gpt-5-mini`, `openai/gpt-5-pro`,
  `openai/o3` and `openai/o3-pro` move to the same replacements, without pro mode.
- **New chats start from your saved defaults, not from the chat you have open.** If you had set a tool to "Always
  allowed" as the default for new chats, it now follows the chat's permission level again ("Same as the session"); to
  keep it, set it again from the permissions panel with no chat open.
- **Computer use works in its own window.** The task opens its own new window and keeps it in front, with one card per
  task; a new window (a dialog, another program) gets its own card or stops the task, with "Back to the task window".
  Refusals say why, outcomes are checked on the screen, and the notices are in your language.
- **The card for a secret file shows the text TALOS wants to write**, with a real "Show all" button; when every
  occurrence changes, the card says so.

### Fixed

- **Documents and generated pictures respect the folders you blocked for a remote device.** A document could take its
  pictures from a blocked folder, and a document or a generated picture could be saved into one. Now, in a turn sent
  from that device, pictures from a blocked folder are refused before anything is read, and a save into a blocked folder
  is refused before anything is written, so nothing is read or created there.
- **A branch made with Retry keeps its own model, settings and reasoning**, and its inherited history is drawn once and
  whole.
- **A block choice that did not start takes back its turns.**
- **The "send failed" notice closes when a later send gets through.**
- **A model download no longer hangs and never leaves half a file in place.**
- **A picture written in the middle of the text no longer disappears in PDF and Word documents.**
- **Local models that wrap a tool call twice are understood.**
- **The activity card names the programs field in Italian too** («programmi»), instead of its raw name `apps`.

### Security

- **Changes to a project's git hooks and git settings ask with a card also in Full access.**
- **Writing and editing files check the certain refusals and the secret card before touching the disk.**
- **The Esc key is watched only while a computer use task runs.**
- **"Allow all" covers agent cards with the same exclusions as the other cards.**
- **The app ships only the files its build produces.**
- **"Writes to the project", and "Asks first" with "Always", let a command through only when TALOS reads it whole.** A
  path it names outside the project asks with the outside card (also `sort -o`, `sort -uo../x`, `cp -at..`, `certutil`,
  `uniq a.txt b.txt`, `>& file`, a `cd` outside); one TALOS cannot work out asks with the unverified card: `${PWD%/*}`, an
  unknown variable, `cd (Split-Path $PWD)`, `sh -c`, `cmd /c`, `xargs`, `eval`, `Invoke-Expression`. Reads like `cat`
  still pass. On Windows a hidden NTFS stream (`> a.txt:s`, `> ..:x`, `sort -o ..:x`) asks with the unverified card too.
  With "Always" in these two modes, a command passes on its own only if "Read only" would read it as a read: every other
  command asks with a card, also inside the project (`npm test`, `git commit`). File edits by TALOS do not change.
- **On Windows, a word of a command that looks like a hidden NTFS stream asks; ordinary text with a colon does not.** A
  word made of a path, a colon and a stream name (`d/f:z`, `.\x:y`, `x/b::$DATA`, `d/f:z:$DATA`, also when the name holds
  a space, a brace, a quote or a tab) asks with the unverified card. Text like `pytest tests/x.py::test` or
  `git commit -m "net/http: fix"` runs with no card, as in 0.2.5.
- **A git read (`git status`, `git diff`, `git log`…) asks with a card in every mode, "Read only" included, when the
  folder's git settings would make it run a program** (`core.fsmonitor`, `diff.external`, a textconv, a pager, a
  filter). After a `cd` it is no longer a read. A clean repository still reads with no card.
- **That git card is answered one at a time.** "Allow all", also from the phone, leaves it out: it waits for its own
  answer.
- **The card of a shell command that writes offers "Always for this exact command"**: that same line (spaces at the end
  aside) in that same folder then runs on its own for the session; any other line, or another folder, asks.

### Known limits

- **On a long secret file the approval card can fold changed lines; press Show all before you approve.**
- **A save into a blocked folder is refused only after the approval step.** In Ask mode you may first see a card for a
  document or picture that is then refused, and the turn shows it as failed rather than denied. A generated picture is
  paid for before its save is refused.
- **TALOS may create a document or a picture you did not ask for** now that it picks tools by itself; the usual
  permissions still apply. To turn it off, start TALOS with `TALOS_STRUMENTI_DA_SOLI=0`.
- **ChatGPT plan: OpenAI removed GPT-5, GPT-5 Pro and o3 from the ChatGPT plan earlier this year.** A chat saved with one
  of those models on the ChatGPT plan can stop with an error. Pick a model from the list again to continue. This was
  already the case in the previous version.
- **Computer use: a task that names 12 or more long websites at once does not fit on the consent card**, so TALOS stops
  before doing anything. Ask for fewer sites per task.
- **Computer use: when Windows refuses to bring the task window to the front** (for example in a remote or virtual
  session with no real mouse or keyboard input), TALOS does not click or type in that window: it stops the task at the
  first refusal and tells you so. Bring the window to the front yourself and ask TALOS to try again. In Full access the
  model can still close or reopen that app from the shell without asking.
- **Computer use: on the first refusal to come to the front, Windows may show a Game Bar dialog.** This is still being
  looked into.
- **On a very slow PC, the computer-use safety sensor can take more than 15 seconds to start;** while it is starting,
  Esc may not stop a task. The Stop button always works. A faster sensor is planned for 0.2.7.
- **In "Writes to the project" TALOS runs shell commands without asking, and there is no operating-system sandbox around
  them.** A command can do anything your user account can do, for example close or open apps, including the app Windows
  refused to bring to the front after a computer use refusal. Choose "Asks first" to get a card before such commands.
  "Read only" blocks the writes TALOS can see, but see the next entry: some git commands can still run a program.
- **In "Read only", a git command that only reads (`git status`, `git diff`) can still run a program named in the
  repository's own settings.** TALOS now asks before `git status` or `git diff` when the folder's settings set
  `core.fsmonitor`, `diff.external`, a textconv filter or a pager, but other routes remain: for example a quoted spelling
  such as `gi""t status`, `diff.<driver>.command`, `gpg.program` (also through `log.showSignature`), a submodule's own
  fsmonitor, `core.hooksPath` or a hook of the repository such as `post-index-change`. TALOS checks the git settings of
  the chat folder only: a git command aimed at another repository (`git -C`, `--git-dir`, `--work-tree`, `GIT_DIR`, a
  `cd` first, or wrapped in another shell) can still run a program named there. In a partial clone, a read such as
  `git status` or `git log -p` can fetch missing objects and run the transport programs set in that repository's config.
  Open only folders you trust, even in "Read only".
- **The cards for git hooks, git settings and secret files read the command line.** A program or script that writes
  those files by itself, without naming them on the line (for example `node script.mjs`), is not caught by those cards.
- **"Always for this exact command" remembers the exact line and folder for the session; any other line asks.** If that
  line runs a script or a file, the file itself can be changed first (in "Writes to the project" without asking) and the
  same line then runs the new content. TALOS forgets these approvals when it restarts.
- **With "Always" on the test tool, the project's own test script can write outside the project without asking.**
- **On Windows, a hidden NTFS stream whose name starts with a space** (for example `d/f: z`), only inside the project or
  the temporary folder, cannot be told apart from a message like `a/b: works` and passes without a card.
- **On Windows, text that holds a path, a colon and more text can ask with the unverified card**, for example a commit
  message with `src/app.js:42`.
- **The cards for an app that cannot come to the front and for a shell command that writes can still be approved
  together with "Allow all".**
- **In the activity row of a computer use call, the list of programs is shown as raw data.**
- **On the desktop app, dictation does not work yet:** it reports that no microphone was found even when one is
  connected. Local dictation is planned for 0.2.7.
- **After a retired model is replaced automatically, the sidebar and the Costs page can still show the old model name.**
  In a chat saved with a retired model, the first follow-up after reopening it can show a note saying the settings were
  changed in another tab, and the model pill changes by itself: it is the automatic switch to the replacement model.
- **If the local engine cannot start because the Visual C++ runtime is missing, its help text still suggests waiting
  for a version that includes those files.** 0.2.6 already ships them next to the engine; if the message appears,
  install the Microsoft Visual C++ Redistributable (x64).
- **When you cancel a model download, the confirmation still says that the parts received stay available for a new
  attempt;** in fact the partial file is removed.

## desktop-v0.2.5 — 2026-11-25

### Fixed

- **The Browser page of one chat no longer goes to the model in another chat.** The pages you opened in the Browser
  stayed when you started a new chat, and its first message told the model about a page open there, which you had not
  opened in that chat. Now the Browser's pages belong to the chat where you opened them: a new chat starts with an empty
  Browser, and going back to a chat brings back its pages (a live page is paused and reopens when you click its tab).
  A page opened in a new chat before its first message still goes with that message. A reading waiting for your
  decision, the list of local servers and a reread planned for the end of the turn no longer pass to the next chat.
- **A new chat no longer shows what belonged to the chat before it.** The ▶ Resume button could stay on with the turn
  stopped in the previous chat, tools still marked as running there were counted in the new one, and the panels said
  whether the model reads the `!` commands according to the previous chat. They now start empty in a new chat.

- **A command whose name is built while it runs asks before a critical deletion.** When the name of a command held a
  variable whose value TALOS cannot know (also in the middle of the name), and a critical place such as the home folder or
  the root of a disk came after it, the critical-deletion check let it pass with no card, already so in 0.2.4. Now it asks
  as "too complex" on Windows, Linux, macOS and Android, unless another reading gives a more precise card; a name whose value is known is read with that value. The project
  folder itself asks only with a recursive switch, so opening the project in an editor named by a variable still asks
  nothing. Measured on the 74 everyday commands and 17 nearby everyday commands, most with a variable in the name: no new card.
  A name built while it runs followed by the parent folder or the home folder now asks also in a command that only looks
  there: that is the card this change adds.
- **On Windows, a command name made of a cmd variable after `call` asks before a critical deletion.** After `call`, cmd
  expands the percent variables a second time, with the values set earlier in the same command, so the name can become
  a deletion command only while it runs; the check's first filter skipped such a text and the deletion passed with no
  card. Now the name is read with the values set in the same command (the usual card), and an unknown one next to a
  critical place asks as "too complex". Measured on the 74 everyday commands and 22 nearby Windows commands: no new card.
- **On Windows, a command name made of a delayed variable asks before a critical deletion.** With delayed expansion on
  (the cmd switch for it, or the registry setting), cmd also expands variables between exclamation marks while each
  command runs, so a name written that way became a deletion command with no card. Now such a name is read with the
  values set in the same command (the usual card), and an unknown one next to a critical place asks as "too complex".
  Measured on the 74 everyday commands and 22 nearby Windows commands: no new card.
- **On Windows, a deletion given to WSL is read the way the Linux shell reads it.** Without the switch that runs a
  program directly, WSL hands the rest of the command to the Linux shell, where a backslash only escapes the next letter;
  the check read it with the Windows rules, so a deletion name split by a backslash passed with no card. Now the rest is
  read again with the quotes and backslashes of bash, as for a command given to bash by name (only added cards). The
  backslash reading stays only for WSL: inside a command given to bash by name on Windows it would have added a card to
  an everyday command with a Windows path. Measured on the 74 everyday commands and 22 nearby Windows commands, nine of
  them with WSL: no new card.
- **On Windows, a no-break space, vertical tab or form feed in a command asks before a critical deletion.** With one of
  those characters right after a deletion command, its name was read wrong and a deletion of a critical place passed with
  no card. How cmd treats a no-break space in a Unicode command line has no source we could find, and TALOS does not run
  cmd to find out, so the check takes the careful way: a command with one of those characters in its name or between its
  words, next to a critical place, asks as "too complex"; a critical place written without them keeps its usual card.
  Without a critical place nothing changes. Measured on the 74
  everyday commands and 22 nearby Windows commands: no new card.

- **A chat written by two TALOS processes no longer gets two events with the same number.** When the computer slept or
  stalled for more than 30 seconds, another TALOS could take over a chat while this one still believed it held it, and both
  wrote into the same file. Now this TALOS notices it lost the chat (at the next heartbeat, at release and at the next
  take), checks before every write that the file is exactly as it left it (its size and the last event number, kept in
  memory: no extra disk read), and when the other process wrote in the meantime it reads only the new lines, keeps for its
  own event the number the window already showed, gives the other's lines new numbers above every number shown, and writes
  both, all in the same step of the write queue, so the events keep the order they happened in.
  Before this fix an event could be lost in that case: the write was retried at the back of the queue, later events passed
  it, and after the third refusal it was dropped with only a line in the server log (in a test with another process
  writing a turn before every third piece, 14 to 16 of 40 pieces were missing from the file). Now nothing is dropped: 40 of
  40 on the disk and in the chat, in order, also with a real second TALOS process, and every number the window showed is
  the number of the same line on the disk. The chat says it almost always once for each turn,
  with no card: «Another TALOS wrote in this chat at the same time. Its messages and these are all saved, one after the
  other. Nothing was lost.» Rarely, when that line is due exactly while this TALOS is reading the chat again from the disk,
  the turn shows no such line; nothing else is missing or shown twice, and no number moves. A model reply or a command is never run twice: only the write is repeated. The Processes and Spend panels, the reload and the live stream no
  longer hide an event only because its number was already seen: two different events with the same number are both shown,
  the same event received twice still once. Measured on 1,000 normal writes: 0 false «changed elsewhere».
- **A chat already saved with two events under the same number is read in order, and the file is never rewritten.** Chats
  written by two TALOS processes at once can have numbers used twice. TALOS no longer rewrites such a file: it gives each
  event its number while reading — an event keeps its own number if no earlier one took it, otherwise it gets the first free
  number above the highest seen so far, in the order the events were written — so every TALOS process, and the same one
  after a restart, shows the same numbers. Nothing is copied, nothing is put in place of the file and nothing is cut from
  it. Before this fix TALOS renumbered the file on the disk (a copy beside it, a new file, then a swap): another TALOS that
  kept writing to the chat without holding it lost the lines it wrote at the moment of the swap (51 of 2,308 in a test with
  two TALOS reopening the chat and a third writing every 30 ms, 7 in 7 runs of 40 with one), got «busy» errors while the
  copy was made (1,286 of 1,619 openings), and every interrupted attempt left one more full copy (21 copies, 63.6 MB, for a
  3 MB chat). Now, measured the same way over 40 runs: 0 lines lost in the three tests (the version before, measured again
  the same day: 33 lines lost in 13 of 40 runs with two TALOS reopening the chat, 13 in 13 of 40 with one), 0 copies, 0
  temporary files and 0 «busy» errors for the writer (the version before: one full copy in every run, 40 of 40, and 6 «busy»
  errors), and opening a 55 MB chat with repeated numbers takes 310-330 ms instead of 0.96-1.45 s, with 336 MB of memory
  instead of 386 MB, and adds nothing on the disk instead of 57.7 MB more. When the TALOS that holds a chat finds lines
  written by another one in the middle of its turn, its own event keeps the number the window already showed, the other's
  lines get new numbers above every number shown, written as one extra line at the end of the file, and the open window
  receives them at once: a number already shown never moves to another line, and a window, the phone or the command line
  that reconnects with its last number — after a reload or after a restart — gets exactly what it missed: 0 missing and 0
  shown again (before: up to 195 missing and 160 shown again in 3 runs of the same test, and 45 of 51 numbers shown by a
  TALOS killed in the middle of its turn pointed to another line after the restart). Known limits: a line the other TALOS
  writes in the few microseconds between our line and the extra line is taken by our next write, or, if none comes, numbered
  by the reading rule above the highest; a third TALOS with the chat open that reads the other's lines before the extra line
  arrives shows them first with their old numbers and then, after it reads the chat again from the disk, a second time with
  the new ones: in that window some messages of the other TALOS appear twice, never missing (542, 280 and 336 such lines in
  three kinds of tests), and reloading the page or reopening the chat shows them once; in the file the written numbers can
  repeat, and TALOS 0.2.2 and earlier — the computer app, the phone page and the command line — do not show them twice but
  hide them: in such a chat the reply has pieces missing and some turns of the other TALOS lack a line (about 25 of the 40
  pieces of a turn with the other TALOS in the same process or in a second one, about 10 with a writer that holds no lease,
  439 of 1,000 in a long chat; 0.2.1 already hid 40 of 40 on chats written by two processes), while this version shows the
  same chats with nothing missing: updating is the fix; a half line at the very end of the file (a crash in the middle of a
  write) is still cut away as before, and when the crash cuts the extra line itself, about 5 lines of the other TALOS take
  numbers already shown after the restart, so a window, the phone or the command line left open through the restart does not
  show them (106 lines in 20 crashes) until it is reloaded from the start (reload the page or reopen the chat); a resume refused as «ambiguous» after another TALOS
  wrote a whole turn inside ours is not changed by this fix.
- **The last line of a turn or of a `!` command no longer goes missing after the chat is read again from the disk.**
  When another TALOS wrote in a chat and this TALOS read the chat again from the disk while the end of a turn or the
  result of a `!` command was still on its way, that line was shown in the window but never reached the disk, so it was
  missing when the chat was reopened. Measured live with two real TALOS processes: 19 lines lost in 19 of 20 runs when the
  turn ended after the reload, and 2 lines lost in 1 of 20 runs for a `!` command, with 54 lines on the disk that the
  window never showed (4 lost and 72 never shown in 30 runs with the computer busy). Now the late line is added at the end
  of the chat with a number above every number shown, once: 0 lost and 0 never shown in 70 runs for the command, and in the
  turn case only when the other TALOS holds the chat at that very moment (3 lines in 40 runs): then the line cannot be
  saved, and the chat says so once in the turn («A line that arrived late was not saved: this chat is open in another TALOS
  window. It is shown here, but it will be missing when the chat is reopened.») with one line in the server log, instead of
  losing it in silence. Opening a 55 MB chat still takes 325-337 ms and adds nothing on the disk. Known limit: with the
  computer busy and a second TALOS writing without holding the chat, a window can still show two lines with the same number
  (3 in 30 runs; 4 in 30 runs before this fix).
- **A line that arrives while another TALOS window holds the chat now waits on the disk and is added when the chat is
  free.** Before, such a line (the end of a turn, the result of a `!` command) was refused and lost even after the chat
  became free, with no word in the chat; and the window showed it with a number the disk never got, so the other TALOS
  then wrote its own lines with that number and the window and the command line hid them. Measured live with two real
  TALOS processes: 30 lines lost in 30 runs, in silence, with 60 lines of the other TALOS hidden. Now the line takes no
  number while it waits: it goes to a waiting file next to the chat (`<chat>.attesa`, written only by adding, synced to
  the disk, never rewritten or emptied), and the chat shows one note for each waiting line («A line that arrived late is
  waiting to be saved: this chat is open in another TALOS window. It is kept on this computer and added here as soon as
  that window lets the chat go.»). As soon as the chat is free (within about 5 seconds), the line is added at the end of
  the chat with a number above every number shown, once, and a second note says so («The line that was waiting has been
  saved: it is now at the end of this chat.»). It survives a crash or a forced stop: the next start finds it and adds it.
  Measured live, 240 runs in 8 shapes: 0 lines lost, 0 lines hidden, 0 lines twice, 0 out of order, the chat never
  rewritten; the waiting line on the disk in 30 of 30 runs in every shape where it waits, also when the TALOS that held
  it is stopped by force 0-3 ms later. Opening a 55 MB chat still takes 278-311 ms (276-305 ms before) and adds nothing
  on the disk; reading a chat again takes 25-30 ms; a waiting file with 1,000 waiting and 1,000 saved lines weighs 448 KB
  and is read in about 3 ms. Known limits: an older TALOS (0.2.1 and before, phone 0.1.48) does not know the waiting
  file: a line waits until a TALOS with this fix opens the chat. A line written normally (not refused) while TALOS is
  stopped by force in the same few milliseconds can still be lost (9 in 30 runs, as before).
- **When two TALOS write in the same chat, a line that waits is never lost, and the chat says so calmly.** This follows
  the waiting line of 0.2.2. What you now see: one short information note for each line that waits («A line that arrived
  late is waiting to be saved: this chat is open in another TALOS window. It is kept on this computer and added here as
  soon as that window lets the chat go.»), and the same note changes to «The line that was waiting has been saved: it is
  now at the end of this chat.» when the line is added. Before, both notes looked like an error card (a «Retry the turn»
  button, the sentence closed under technical details), a page that reconnected showed the waiting note twice (30 of 30
  runs in the review), and the saved note could arrive while the model was still writing and take the Stop button away
  (30 of 30 runs in one shape, 28 of 30 in another). Now a reconnection draws nothing new, and the saved note waits for
  the end of the turn that is running.
- **The waiting file no longer loses lines in rare cases.** A file whose last line was cut by a crash in the middle of a
  write now gets a line break before the next line, so that line is no longer glued to the broken one and lost (30 of 30
  runs in the review); a write the disk takes only in part (a full disk) counts as an error, and the line stays in memory
  and is written again at the next try (two lines were lost in 30 of 30 runs); a file that an outside editor saved with a
  byte-order mark is read normally. Now the tests of each case lose 0 lines.
- **Thousands of waiting lines no longer slow TALOS down.** With 50,000 waiting lines (a case far from real use: a chat
  has had at most 2), starting TALOS took about 9 s and adding the lines 17 s more; now the start takes 68-79 ms and the
  lines are added in groups of 2,000 in about 2.3 s, and the server never stops answering for more than about 0.2 s
  (measured 3 times with the computer at 14-21% CPU).
- **After switching to another chat and back, the window no longer hides a line written by the other TALOS.** Before, a
  chat taken back from the ready chats forgot which line each number belonged to, and the line the other TALOS wrote with
  the number of a waiting line was hidden (30 of 30 runs in two shapes in the review); now it is shown.
- **A chat that is being read again from the disk no longer disappears for a moment.** When the other TALOS had written
  in a chat and the turn here ended, the chat was read again from the disk, and for those few milliseconds it did not exist:
  the phone that opened it right then got «Session not found», and an export gave nothing. Now the chat as it was stays
  visible until the new copy is in place. Measured with the reload held open on purpose: before, «Session not found» every
  time; now the chat opens and its history arrives once the reload is done.
- **Tens of thousands of waiting lines no longer stop the server while they are added.** Every batch of 2,000 lines read the
  whole waiting file again, so the work grew with the square of the lines. Now the file is read once and then only what was
  added. Measured with 50,000 waiting lines: the rows are parsed 98,007 times instead of 1,900,007, the longest stop of the
  server is 22 to 47 ms in 5 runs (before: 198 to 424 ms in 3 runs), and all of them are added in about 0.3 seconds
  instead of 2.4 to 4 seconds.
- **A waiting line the disk could not take is said plainly, kept until TALOS closes, and gone with a deleted chat.** When the
  disk refused a line that had to wait (for example a full disk), the note still said «It is kept on this computer»; a
  normal close before the next retry lost it without a word; and if the chat was deleted before the retry, the retry wrote
  the deleted chat's line into a new waiting file that stayed on the disk for ever. Now the note says the disk did not take
  the line and that for now it is kept only while TALOS stays open, and the same note goes back to «kept on this computer»
  as soon as the retry writes it; closing TALOS tries once more, and the server log says it when the line is lost; deleting
  the chat drops its waiting lines and their retry. Measured with the disk failure simulated: 0 waiting files left for a
  deleted chat (before: 1 in 1), the line on the disk after a close (before: lost).
- **The note of a saved line no longer says where the line is, and a stale «waiting» note goes away.** The note said «it is now
  at the end of this chat», but a late text of an earlier turn is drawn in its own message higher up (false in 28 of 30
  runs). Now it says «The line that was waiting has been saved in this chat.» And when you came back to a chat kept ready
  while its line was saved, the note still said the line was waiting (30 of 30): now the waiting notes of a chat that comes
  back are taken away, and those of the lines that still wait come back from the server.
- **The animated background rests while the TALOS window is not the one in use.** Until now it stopped only when the page was
  hidden. Now it also stops when you switch to another app, and starts again when you come back, from where it was: no jump
  back to the start, and while it rests the last picture stays on screen, not an empty background. When the focus was inside
  a page shown in TALOS (a side artifact, a report, the Browser, an Office file), only that page hears about your return, so
  while the background rests for this reason it checks once a second and moves again within about a second. It makes no such
  check while it moves, or while it rests for another reason (hidden page, reduced motion, background off).
- **A place on another computer is no longer contacted by the permission checks before the card.** When a file tool named
  a path on another computer (`\\computer\share\…`, also in its long forms, even with dots or spaces at the end of a piece), three checks looked up where that path really
  leads before any card: the check for TALOS control files, the check for the login credentials of this computer and, in a
  turn sent by a device, the check for the folders blocked for it. A delete command did the same with its target, in
  every access level, to see whether it was a link to a critical place. On Windows that lookup already contacts the other
  computer with your Windows credentials. Now such a path is recognised from its text alone and compared in words: the
  control-file card, the credential refusal, the blocked-folder refusal and the critical-delete card stay as they were,
  and the other computer is contacted only after you say yes. A project folder or a home folder that is itself on a share
  is measured as before, and so is a disk of this computer written in the long device form: no card goes away. A git
  command that could discard your work (a hard reset, a checkout of files, a clean) in a folder on another computer
  started git there to read the state of the repository, before any card; now that state is not read and the command is
  refused, as when the state cannot be read. Already in 0.2.3 (the delete check since 0.2.1).
- **«Writes to the project»: two more ways of naming another computer now ask with its card.** The check of where a
  command writes read the administrative share of another computer (`\\computer\C$\…`, also when the computer's name was
  this computer's name followed by a domain) as the `C:` disk of this computer, so inside the project it asked nothing
  while the write went to that computer; and it read a path that starts with three slashes as a folder on `C:`, while
  cmd and PowerShell open it on the network, so the card named `C:` and offered «for this session». Now both are places
  on another computer: the card names that computer, never «for this session», and nothing is opened before your yes. The same holds for a relative write after `cd`, `pushd` or `Set-Location` to such a folder, and for a long device path that climbs back to a share with `..`.
  The administrative share of this computer (`\\localhost\C$`, its own plain name) is still this disk, and deleting
  the `C$` share of another computer still asks with the critical card.
- **A path written with the PowerShell file-system provider name in front is the same place as without it.** PowerShell
  opens `FileSystem::<path>` and `Microsoft.PowerShell.Core\FileSystem::<path>` exactly as `<path>`, but the permission
  checks read them as a name inside the project: a recursive delete of a critical folder lost its critical card, a write
  outside the project or on another computer asked nothing, and a folder blocked for a device was no longer blocked. Now
  the provider name is set aside before every check, so the command asks exactly as it does without it. Already in 0.2.3.
- **A recursive delete on another computer written as `\\.\UNC\…` asks like the short form.** In Full access,
  `Remove-Item -Recurse` of a folder just under a share asks with the critical card when the share is written
  `\\computer\share`, but asked nothing when the same place was written as `\\.\UNC\computer\share`. Now that form is
  read as the short one. Already in 0.2.3.
- **A login credential of this computer written through another loopback name of its `C$` share is recognised.** Writing
  it through `\\localhost\C$` was refused at every level, but not through `localhost.` with a dot at the end, the loopback
  address written as one number, or written in IPv6. Now these names are this computer too. Already in 0.2.3.

- **A title of a collapsible block shows bold, italic and code written in HTML, and a summary with attributes is the
  title.** A long title now wraps between words while the answer arrives.
- **A downloaded code block takes its name from a path comment on its first line.**
- **A line chart that is still arriving skips the point without a value**, instead of drawing a broken point.
- **The /settings list stays inside the window and scrolls to the chosen row.**
- **A branch takes the current name of its chat.** «Duplicate as branch» of a renamed chat gave the branch the old title,
  born from the first message. The name is saved like any chosen name and survives a restart.
- **A block's answer that did not leave is said once.** A choice clicked without network left a bubble and an error note
  under a block that already said the choice was not sent; now the block says it and the notice says why. The network
  failure is said in the interface's language, and a second failure replaces the notice instead of stacking.
- **On a narrow window, «Close» of the side view closes the panel that «Open on the side» opened over the chat.**

### Security

- **A new chat no longer starts with the permissions of the chat you opened before.** Opening a chat, or replaying its
  history, saved its access level, work mode, model, reasoning and per-tool permissions as the default for new chats:
  opening a chat in "Full access" made the next new chat start in "Full access". The same happened with a change that
  arrived from the server or from another window. Now only a choice you make yourself becomes the default: the selectors
  with no chat open, or the new chat window, which saves all its choices even with a chat open and starts from that
  default. The approvals bar and the reason
  on an approval card no longer use the access level of the chat you left until the new chat's first turn starts.
- **Every way of starting a new chat now starts from your saved default.** "Use as root" in the file tree, "New research",
  the sky (also when it is your "New session" view), the start with your only project and `/goal` in a chat waiting for
  its first message sent the access level, work mode and per-tool permissions of the chat open before, "Full access"
  included. They now start from the default, like the new chat window, and a chat waiting for its first message sends
  the permissions it shows. A change you make by hand to the access level, work mode, model or reasoning in an open chat,
  or in a new chat not started yet, stays in that chat and no longer becomes the default; with no chat open it saves
  only that choice as the default.

- **On a «Read only» card, an automatic yes becomes an automatic No.** The card of «Read only» is answered by you, once.
  A yes that does not come from a person (a rule, the work mode, the classifier) was already turned into No on the other
  cards that only a person answers, but not on this one. Your own yes stays a yes.

### Known limits

- Mixed versions: the phone app 0.1.48, TALOS Desktop 0.2.1 and today's command line do not know the new note and show
  nothing for it; when a line was shown before it went to wait, they hide one line of the other TALOS until the chat is
  read again (reopen the chat or reload the page).
- Model pill of a branch: after «Retry» or «Duplicate as branch», the model pill can show the model of the chat the
  branch came from until the branch's first answer starts, and a note can say that the settings changed outside this
  tab. The cure tried for this version broke the «2 / 2» arrows between answers and is not in it; it comes later.
- Two TALOS windows on the same chat: some secondary settings of that chat (for example the pause on summaries that do not
  help) may not be saved. Your messages and the answers are saved. It is fixed in the next version.

## desktop-v0.2.4 — 2026-11-20

### Added

- **The assistant can look at the photos of a web page.** When it reads a page, it now also gets the list of the page's
  pictures (up to 20: the page's own cover picture first, then the photos in order; icons, tracking pixels, drawings in SVG
  format and recognizable ads are left out). With a model that can see images it can open one of them, or ask for the first
  four at once, for example to look at the photos of a listing. TALOS downloads the picture itself, through the same checks
  as the page (only public addresses, every redirect checked again, at most 10 MB and 15 seconds), checks that it really is a
  PNG, JPEG, WebP or GIF picture, and attaches it like the pictures you attach yourself; the conversation shows it in the row
  of the tool. It only opens addresses that were in the list of a page read in this conversation, or that you wrote yourself;
  an address is not downloaded when it contains one of your keys exactly as saved, in any permission mode. TALOS recognizes your keys by their
  exact value (the keys you saved in Settings, the key of the model in use, the web search key and keys in its environment),
  even when they are percent-encoded or in the path, not by how they look: signed picture addresses from storage services
  keep working. Known limits: values shorter than 16 characters are not compared, and a key written in a different letter
  case or split into two pieces is not recognized. An
  address the assistant made up itself is still refused. With a model that cannot see images the list arrives as text and
  the assistant says it cannot look. No new permission card.

### Fixed

- **Models that no longer exist are gone from the built-in list.** The list TALOS shows when the public model list is off
  still offered LiquidAI LFM 2.5 2.6B on OpenRouter, which OpenRouter removed (choosing it gave only «The provider did not
  accept the request»). It is replaced by two free models: its successor LFM 3 1.7B and Google Gemma 4 26B A4B. MiniMax M2.5
  and Together's Llama 3.3 70B, marked retired by the public catalog, are replaced by MiniMax M3.1 Flash and GPT OSS 120B,
  and OpenAI's GPT-5 Mini, which shuts down on 11 December 2026, by GPT-6 Luna: each of these replacements costs less than the
  model it replaces. GPT-5 Nano, which shuts down the same day, is replaced by GPT-6 Luna too, on OpenAI and on OpenRouter, as
  OpenAI recommends; Luna costs more: 0.10 dollars per million tokens in and 0.50 out, instead of 0.05 and 0.40 (0.20 and 0.75
  beyond 272,000 tokens of context). Models you pick yourself are not touched: a model the public catalog marks as retired but
  its provider still serves stays in the model picker.
- **A summary model that no longer exists now hands over to your backup summary model.** When the model chosen for
  summaries answered that it does not exist any more, TALOS did not recognise the answer, so it neither moved to the backup
  model you chose nor asked you to pick another one. It now does both, as it already did for other providers' errors.
- **A deletion written after an ANSI-C quote, or after an apostrophe on Windows, now asks.** In `x=$'\''; rm -rf ~` the
  check for critical deletions read `$'\''` like a plain single quote, so the rest of the command looked like quoted text and
  the deletion passed without a card on Windows, Linux, macOS and Android. On Windows, where a command runs in cmd and an
  apostrophe is not a quote, `echo it's & rd /s /q C:\` passed the same way, and so did a deletion after `` a`'b `` in the
  text given to `powershell -Command` or `pwsh -c`. The defect was already in 0.2.1 and 0.2.3. The check now also reads the
  command with the quotes of the shell that runs it (on Windows cmd and, because a command can go to WSL, bash; elsewhere the
  POSIX shell; PowerShell for the text of `powershell -Command`), reads `$'…'` as bash does (`$'\x2f'` is `/`), and asks if
  any of these readings finds a critical deletion; outside Windows a quote still open at the end of a deleting command asks
  as too complex to read. The floor for commands that cannot be undone reads `$'…'` the same way. A command name written
  with ANSI-C quotes (`$'\x72m' -rf /`, `r$'m' -rf ~`, `$'\162m'`, `$'r'$'m'`) also passed without a card, in the build
  this change starts from and in the check of 0.2.1 kept next to it; it now asks on the four systems. Measured on 15,558
  generated commands on Windows, Linux, macOS and Android, against the reading before this change: no card is lost, and 163
  cards are added, all on generated commands that end with a critical deletion. On the 74 everyday commands of the five
  groups used for earlier changes there is no new card; on 37 commands with apostrophes or `$'…'` there is no new card on
  Windows, while on Linux, macOS and Android two commands written for cmd with a single apostrophe
  (`echo l'altro && rd /s /q build`, `rd /s /q build\l'altro`) now ask as too complex.
- **More deletions hidden by quotes now ask, on the four systems.** Three reviews of the change above found forms that passed
  without a card, already in 0.2.1 and 0.2.3: `\$'` inside the double quotes of `bash -c "…"`, `sh -c "…"` or `eval "…"` (the
  shell receives `$'…'`, an ANSI-C quote), as in `bash -c "x=\$'\''; rm -rf ../ #'"`; `eval "$'\x72m' -rf ~"`; a zero
  character inside `$'…'`, where bash ends the quoted text (`rm -rf ~/$'\0x'` deletes the home folder, `rm -rf $'/\0x'` the
  root); `r$"m" -rf ~` and `$'\x66ind' / -delete`; on Windows a PowerShell group that starts with `Join-Path`, `Resolve-Path`
  or `Get-Location` and goes on with a pipe (`(Join-Path a b | % { Remove-Item -Recurse -Force C:\ })`), and a group read
  without the PowerShell rule for `''` (a home folder named `O'Brien`). They now ask on Windows, Linux, macOS and Android.
  Measured on the same 15,558 generated commands, the 74 everyday commands and the 37 with apostrophes, on the four systems,
  against the change above: no card lost and no card added.
- **A PowerShell group inside a computed group now asks.** A group that starts with `Join-Path` was skipped when the usual
  reading saw a single command in it, so a second group inside it, or a pipe the usual reading did not see, hid a deletion:
  `powershell -Command "Write-Output (Join-Path a (Remove-Item -Recurse -Force C:\))"` passed without a card on Windows, and
  the same kind of group with a pipe after an escaped space passed inside `powershell -Command` or `pwsh -c` on Windows, Linux, macOS and Android.
  It was already in 0.2.3. The group is now read with the quotes of PowerShell, the same reading used to compute it, and a
  group with another group inside is read again. Measured on the check of critical deletions, against the change above, on the
  15,558 generated commands, the 74 everyday commands and the 37 with apostrophes, on the four systems: no card lost and no
  card added.
- **«Writes to the project»: a write after an apostrophe or an ANSI-C quote now asks.** The reading of where a command writes
  used only the usual quotes: `x=$'\''; echo hi > ~/.bashrc` found no place on Linux, macOS and Windows, and on Windows
  `echo it's & echo hi > C:\outside\x.txt` was allowed with no card under «Writes to the project» with the shell set to
  «always» (without the apostrophe this check already asked). This check is new in this version: 0.2.3 did not look at where a
  command writes, so these commands ran with no card there, with or without the apostrophe; the first form of the check missed
  the writes after an apostrophe. The writes are now also read with
  the quotes of the shell that runs the command, as the deletion check does; it asks as it does without the apostrophe. On
  Windows, for a PowerShell command sent to the shell, the cmd reading can add a place inside the project or the temporary
  folder: no card. Measured on the same commands as above, the whole permission check on the four systems: no card lost and
  no card added.

### Changed

- **Google Gemini: TALOS asks Google not to store your chat requests.** Since 26 October 2026 Google stores Generate Content
  requests by default for new paid-tier projects of the Gemini API, and says: «To opt out, set `store=false` on individual
  requests». Every chat request TALOS sends to Gemini with your key (`generateContent` and `streamGenerateContent`) now carries
  `store: false`, which in Google's words «configures the logging behavior for a given request» and takes precedence over the
  project setting. Nothing else changes: token counts, other Google requests and every other provider are sent as before, and
  Gemini models used through OpenRouter follow OpenRouter's rules. The TALOS CLI and Code on the phone get this with their
  next update of the core. Limits: with Gemini reached at an address of your own (a base URL other than
  generativelanguage.googleapis.com, for example a proxy) TALOS does not add `store: false`. If Google rejects the field,
  the request is sent once more without it and TALOS writes that in its log. The details are in PRIVACY.md.
- **«Writes to the project»: a command that writes or deletes outside the project now asks you.** Until 0.2.3 only the file
  tools asked before writing outside the session folder; a shell command asked only for sensitive places (home, the project and
  the folder above it, the phone's folders), so `rm -rf` of a plain folder outside the project ran without a card. Now TALOS reads
  where a command writes (redirections such as `>` and `tee`, `rm`, `cp`, `mv`, `mkdir`, `sed -i`, `tar -x -C`, `curl -o`,
  `git -C`, PowerShell's `Set-Content`/`Remove-Item`/`Copy-Item` and cmd's `copy`/`del`, also inside `bash -c`, `cmd /c` and
  `powershell -Command`) and asks, with the folder named, when that is outside the session folder. The system temp folder and
  `/dev/null` do not ask; work inside the project does not ask. «Allow in this folder for the session» remembers the folder, for
  commands and file tools alike. A global install (`npm i -g`, `pip install` outside a project environment, `git config
  --global`) asks too. When TALOS cannot tell where a command writes, it asks instead of guessing. Full access is unchanged. This
  lifts the 0.2.3 known limit on this level. «Allow in this folder for the session» is never offered for the root of a disk
  (`C:\`, `/`) or for your home folder: there the card allows only once. A command that makes a link and then writes through it
  (`ln -s .. x && echo > x/a`, `mklink /J`, `New-Item -ItemType Junction`), or that writes to a bash brace pattern such as
  `{a,..}`, is judged where it really lands. A temp-folder name built with `$RANDOM`, `%RANDOM%`, `$$` or a wildcard in the last
  part (`out-*.log`) does not ask. In PowerShell only `$env:TEMP` and `$env:TMP` count as the temp folder: a plain `$TEMP`,
  `${TEMP}` or `$TMP` is a PowerShell variable there, so a command writing to it asks. A command that writes to a place on
  another computer (a network path, its long and device forms, a WebDAV address, a link in the project that leads there)
  always asks, and is never remembered for the session; a project that itself lives on a share asks as before. A file that the
  assistant writes or edits with its file tools on a disk of this computer written as a device also gets the «not verified»
  card: one more card on rare spellings.
- **A card for many calls lists at most 20 of them.** With a hundred calls in one turn the card became very heavy. It now lists
  the first 20 and says how many more your answer covers; «Allow all» and your answer still apply to every call.

### Security

- **The assistant can no longer open a web page whose address contains one of your keys.** Until now it could read a page at
  an address such as `…?k=<your key>`, and the key went out to that site. Now, before reading a page, and before reading the
  page open in the Browser tab, TALOS checks the address against your keys with the same rule as the pictures: their exact
  value (the keys you saved in Settings, the key of the model in use, the web search key and keys in its environment; from the
  environment only values that look like keys, not web addresses, email addresses or host names), also percent-encoded up to
  three times and next to a broken percent sign, in the site name, path, query or fragment. How a value looks does not count,
  values shorter than 16 characters are not compared, and a key split into two pieces or with its capital letters changed is
  not recognized. Such an address is refused in every permission mode with a clear sentence that does not show the key. If
  TALOS cannot read your saved keys, pages still open and the other keys are still checked. No new permission card; ordinary
  addresses read exactly as before.
- **The same check on your keys now covers web search, the recheck of a deep research, the Assistant, the note about the
  Browser page and computer use.** Until now a web search could send one of your keys to the search provider inside the
  search words, the recheck of a deep research could open a source address that carried a key, the Assistant could send
  one out (after its card), the note that tells the assistant which page is open in the Browser tab hid only parameters
  named like a secret, and computer use could open or type a key in Chrome and send what the screen showed. Now, with the
  same rule as pages and pictures (exact value of your keys, also percent-encoded; 16 characters at least): such a search
  does not start; such a source is not reopened and is shown as unreachable with the reason; the Assistant refuses before
  any card; the note shows "address hidden" (and hides a title with a key); computer use does not open such an address and
  does not type such a text in a browser, and a key that the screen shows reaches the model as "[one of your keys,
  hidden]", without the screenshot of that step. The screen text is hidden before it is shortened, so a key that sits
  across the point where a long name, value, window title or dialog line is cut also arrives as that whole sign, with no
  character of the key and no screenshot; a key anywhere in the window's text, even a line the model does not read, also
  keeps the screenshot of that step back. In every permission mode, with a sentence that does not show the key, and
  no new permission card; ordinary searches, pages and screens work exactly as before. Limits: a key shown only in the
  pixels of the screen and not in its text is not recognized; on computer use, typing a key into an app that is not a
  browser is not checked, and pasting (Ctrl+V in the address bar) or typing a key one keystroke at a time is not checked
  either, because what is on the clipboard is not known; when the Assistant refuses an address with a key in the site
  name, its saved log still keeps that site name (as in 0.2.3); the command line does not pass the saved keys, so there
  only the key of the model in use, the web search key and the keys in the environment are compared.
- **Everywhere: a delete of a disk, a top folder, your user folder or the project written inside a script now asks.** A
  command can hide the delete in another language: `python -c "import shutil; shutil.rmtree('/')"`,
  `perl -e "system(q(rm -rf ~))"`, `node -e "require('fs').rmSync(...)"`, `ruby -e`, `php -r`, `bun -e`, `deno eval`, a script
  given to Python or Node through a here-document, `<<<`, `echo … |` or a file written by the same command. TALOS did not look
  inside (0.2.3 and earlier too), so in Full access it could run with no card. Now TALOS reads the script: when it deletes one
  of those places it shows the usual card for that place, in every permission mode, every time, never «for this session».
  It reads the path written in the script also with escapes (`'\x2f'`, `'/'`, `"\057"`), with two strings side by side
  (`'r' 'm -rf /'`), from a name set earlier in the script (`d = '/'`, `for d in [...]`), and fs-extra under any name it is
  given. When the script hides what it runs (base64 or another decoding inside the code, characters built one by one, code
  built while it runs, a function picked by name with `getattr`, `send` or `call_user_func` next to something that deletes)
  or the place cannot be read, the card says the command is too complex to read first; the same when the script is nested
  in more shells than TALOS reads. A script that deletes nothing important, or nothing at all, runs as before: on 64 everyday
  commands (`python -c "print(1)"`, `node -e "console.log(process.version)"`, `perl -pe 's/a/b/'`, a temporary folder made and
  removed, `*.pyc` or `__pycache__` cleaned in a loop…) no extra card, and a delete in a script answers like `rm` on the same
  place. The permission chip now says it: «Always asks: deleting a drive, a top folder, your user folder or the project (also
  from a script)».
- **Known limits, still open (read as before, so no card from this check):** a delete function given another name when it is
  imported, in Python or in Node; a script read from standard input, from a process substitution, from a base64 decoder, from a
  variable, from a file written with tee or imported by name; a script started by xargs, find -exec or the Node preload option;
  look-alike Unicode letters; a function name held in a variable and passed on; some JavaScript regular expressions and perl,
  ruby and Python 3.12 quoting forms; on Windows, a script inside `cmd /c` with outer quotes, and nested `bash -c` with escaped
  quotes.
- **Secrets shown by the chat are masked in more places.** These were known limits of 0.2.2 and 0.2.3. A secret word anywhere
  in a field name is now masked (`DB_PASSWORD_2`, `password_confirmation`, `apiKeyValue`, `DB_PASS`), also inside JSON written
  in a text; a field named `tokens` is masked unless its value is a count. The suggestion offered after a turn (for example
  «explain this command») no longer copies an argument unmasked into the suggested message. While the arguments of a call are
  still arriving, a key split between two pieces is in most cases no longer shown. Four names whose value is a command or a path
  stay readable (`token_command`, `password_command`, `secret_mount`, `cookie_jar`). `credentials_json` also stays readable, as
  in 0.2.3: its value is often the key of a service account itself, so parts of that key can be shown. TALOS run from its source code now
  uses a keychain space of its own and cannot reach the keys saved by the installed app; the installed app keeps its keys, also
  when it is installed behind a folder link.

### Known limits

- **ANSI-C quotes: what the readings still leave out.** The floor does not decode escape sequences inside an ANSI-C quote: a
  recursive delete of the root with its slash written as an escape sequence is not stopped by the floor; it asks with the card
  of the root (on Windows, of a top folder). On Windows a command that has `$'…'` and sixteen `cd` in parentheses (eight of them inside `bash -c`) now asks
  as too nested to read: measured, the second reading takes it from 257 readings to the ceiling of 300. On Windows a text with
  an apostrophe is read a second time the way cmd reads it, within the same ceiling of the command, so a long `bash -c '…'`
  reaches the ceiling sooner: measured, with 49 `$(…)` instead of 75, or 74 instead of 100 when it also has `${x/a/&}`; then it
  asks as too nested to read. With double quotes (`bash -c "…"`) the limit is the same as before.
- **On Windows, PowerShell text given to the shell as it is, not inside `powershell -Command` or `pwsh -c`, is read the way
  cmd and a POSIX shell read it.** Measured on the check of critical deletions and on the floor for commands that cannot be
  undone: the escapes of PowerShell (the backtick) are not applied to that text, so a deletion that only those escapes would
  show can pass without a card, with or without a group in parentheses such as `(Join-Path …)`. On Windows TALOS runs commands
  in cmd (the default ComSpec), or in bash through WSL, and neither of them runs that text as PowerShell.
- **The check that runs before a permission card can be slow on very long commands.** A very long command with many backtick
  substitutions, or with thousands of slashes, can keep the check busy for tens of seconds; meanwhile TALOS does not answer. On the
  commands we measured the outcome of the check is the same; it only arrives late. Measured on one Windows machine.
- **A command name computed while the command runs is not read.** Measured on the check of critical deletions, not on the whole
  path to the card: a deletion whose command name is put together by the shell while it runs (an empty variable inside the name, a
  piece of a variable, a delayed variable of cmd) passes without a card on Windows, Linux, macOS and Android; on Windows the same
  holds for a deletion handed to the Linux subsystem with a backslash inside the name (on Linux, macOS and Android that text asks).
  The floor for commands that cannot be undone does not stop them either.
- **A command name written by closing and reopening a quote is not read.** Measured on the check of critical deletions: a deletion
  handed to `bash -c` or `eval` inside single quotes, whose command name closes and reopens the quote around an escaped letter,
  passes without a card on Windows, Linux, macOS and Android. It was already so in 0.2.3.
- **Outside Windows, a PowerShell command inside a script block is not always read.** Measured on the check of critical
  deletions: inside `pwsh -c`, a deletion written in a script block after a pipe or after the call operator passes without a card
  on Linux, macOS and Android; on Windows it asks. It was already so in 0.2.3.
- **On Windows, inside `powershell -Command`, a deletion that follows a text in quotes escaped with the backtick is not read.**
  Measured on the check of critical deletions: the second command of such a line passes without a card on Windows; on Linux, macOS
  and Android it asks. It was already so in 0.2.3.
- **«Writes to the project» reads what a command says, it is not a sandbox.** A program that writes files by itself (a script
  run with `node`, `python -c "…"`, `make`) is not seen; only an operating-system sandbox would see it.
- **A key can still show in pieces while the arguments of a call arrive.** When the key is attached right after `=`, `.` or
  `/`, its first pieces can be read until the whole key has arrived, as in 0.2.3; once the arguments are complete it is masked.
- **Links and braces: only the spellings TALOS reads.** A link made by another program in the same command (`tar -x`,
  `git checkout`, `cp -s`, a script) and then written through is not seen. Brace ranges such as `{1..3}` are read as written;
  a command with more than 32 brace combinations asks, saying it could not verify where it writes.
- **On a small context window with many tools, a request can still be refused once as too large.** When a conversation lands
  in a narrow band just under the window, TALOS can send the request before summarising; the provider refuses it, TALOS
  summarises and sends it again, and the reply arrives with nothing lost. It was the same in 0.2.3.

## desktop-v0.2.3 — 2026-11-17

### Added

- **Privacy: on its own, TALOS Desktop goes online only for what you leave on.** The public model list from OpenRouter is
  now off by default: TALOS reads it only after you pick an OpenRouter model, add an OpenRouter key or turn it on in Settings →
  Security and privacy → Public model list. While it is off, the model picker uses the list built into TALOS and says so
  («built-in list»); with the switch off, picking an OpenRouter model or adding its key is your choice to use OpenRouter, and
  TALOS reads the list again (one request when the window opens). If a read fails, TALOS tries once more after 30 seconds, then at most once every 10 minutes. The assistant can change it too, always with a card. An
  administrator can keep it off for the whole computer with `TALOS_HARNESS_UI_CATALOGO_PUBBLICO=off`: then there is no request
  for the list at all, even with an OpenRouter key and an OpenRouter model chosen. The automatic update check (Settings →
  Updates → Automatic updates) can be kept off the same way with `TALOS_DESKTOP_AGGIORNAMENTI=off`. A setup tool can turn both
  off with a `preferenze-iniziali.json` file in the TALOS data folder, read at the first start that finds it (shape in
  `harness-ui/desktop/PREFERENZE-INIZIALI.md`). What TALOS Desktop sends on its own, and to whom, is in the privacy policy,
  PRIVACY.md at the root of the repository; it does not cover the TALOS CLI or the phone app yet.
- **Doctor: «Test the local engine».** A new row of the Doctor sends the local model one minimal request (a single token)
  and says whether it answered and in how long, or that it did not answer within 30 s. The test goes only to the model that
  is already loaded and awake: with models installed but none loaded it says «No model loaded» and does not load one; when
  the loaded model is asleep after a pause it says so and does not send the test, because it would wake the model up (only
  one local read of the model list, GET /models, goes to the engine at the click, and it neither loads nor wakes the model);
  with no local model installed it says so, downloads nothing and leads to the models you can download. It runs only from
  the PC window, never from the phone.
- **Settings: the search also finds the names of the choices.** Typing «English» or «Italian» finds the menu language,
  «French» or «Japanese» the reply language; the names work in English and in Italian whatever the language of the menus.
- Outside Full access, a shell command that names the computer use settings files now asks you first. The assistant's
  file tools (write and edit) ask you first for these two files at every permission level, Full access included.
- **Outside Full access, TALOS puts back the computer use settings if a command changes them.** Shell commands and test
  runs are both checked before and after they run. A change is moved aside next to the file (never deleted), the approved
  version comes back, and you get one line in the chat of that command. The approved version is also remembered in the
  system keychain, and TALOS checks the files every time it starts: a change made while TALOS was closed is moved aside
  then. If no approved version is saved yet (for example right after updating from an older version), the files are moved
  aside and computer use stays off, with one notice, until you turn it on once more. If the keychain can't be read or
  saved, computer use stays off. In Full access TALOS does not step in on a command: what the command leaves becomes the
  approved version, with no copy and no notice; a change made between two commands is still put back before the next one.
  Two exceptions keep Full access to its own conversation. First: if a command in another conversation, not in Full
  access, is running when the Full access command ends, the change is moved aside and put back and the notice goes to
  that other conversation, never to the one in Full access. A command left running in the background counts as running
  until its own process exits, also after TALOS restarts; when it exits, TALOS checks the files again as at the end of
  any command. Second: while computer use is off because no approved version is saved yet or the keychain can't be read
  or saved, a command in Full access does not turn it back on: only you do, in Settings or on a card. With no approved
  version saved, a file that a command in Full access writes is moved aside, with its copy and one notice in that chat.
  This counts for each file on its own, also when its approved version is «no file»: if you turned computer use on but the
  remembered places file was never created, a command in Full access that creates it has it moved aside (one copy, one
  notice in that chat) and computer use stays on.
  TALOS keeps the last 10 changed versions of each file, never removing the newest.
  Computer use always works from the approved version, never from the file on disk.
- **«No to this tool until your next message».** In the «⋯» menu of the question of a connector, plugin or Tool Forge
  tool (or with a right click on it): the assistant cannot use that tool again, with any details, until you write to it
  or answer one of its questions, and it is told that you said no. It allows nothing and does not change your
  permission mode. A no that does not come from you (a rule or an automatic answer) never turns it on.

### Changed

- **The «A lato» tab is now the «Assistant».** It answers questions about the chat while the agent works, and it can only
  read: files of the chat folder, the command outputs and the transcript, the git status, diff and history, the context and
  the spend (when the chat has no tools loaded on demand, it answers from the conversation and says so). It cannot write,
  run commands or change anything. Its answers look like the chat's (tables, code, bold), and a
  `file:lines` reference opens a peek of those lines; in the chat the same reference opens the file in «Files». Three ready
  questions are under the field, one click asks. Questions and answers are now saved with the chat and come back after a
  restart. Under the field you always see what the Assistant spent in this chat and in all chats, also at $0.00. Secret
  files recognised by name (keys, credentials, `.env`) are refused and never shown, and files outside the chat folder only
  if the agent already read them, judged on the real path (a link or a short name that leads outside counts as outside).
  Because it reads the chat, every web address it wants to open first shows you a card with the full address, also in Full
  access, and says when the address seems to carry text it read: with a no nothing is sent. An address longer than the card
  can show (4,000 characters) is refused and the list of what it did says why. After two no's the question stops with one
  line, like the chat. Without a web search provider the Assistant does not search the web at all, and no card asks you
  about it. The panel says «I read this chat and its files only when you ask», keeps its «Read-only» pill at every width,
  and counts the files it read the same way in the header and in «Last turn checked». The panel has its own Stop, and
  the chat's Stop ends its question too. A question asked from another window shows up in the panel while it runs. What it
  read is listed in plain words with your local time («read src/a.js, lines 1-60»), each answer has references to the
  message, the step or the file it looked at, and «Last turn checked» says what the last question read. It uses the chat's
  model by default: you can pick another one, in the cloud or on this PC, from the panel or from Settings, Memory and
  context, Assistant; a model on this PC waits for the turn to end. An exported chat writes its questions and answers as
  text. Wide answer tables wrap or scroll inside their box.
- **«Full-width questions» is now on by default.** The questions you send in the chat take the full width of the chat, like
  the replies. If you never changed it, the update turns it on. If TALOS has a record that you chose «off» (you asked the
  assistant, you used `/settings`, or you undid a change that had turned it on), it stays off. Turning it off with the
  switch in Settings of an older version left no record, just like the old default, so it turns on: turn it off again in
  Settings, and from this version on the choice stays.
- **Computer use: a click by coordinates on a confirmation window now goes, after a card.** In 0.2.1 a click on a point with
  no readable button under it was not carried out: in Normal it asked a card and then did nothing, in Full access it stopped
  the task. Now TALOS judges it by the strongest button of the window (send, payment, deletion), asks the card that button
  needs, and clicks. Whenever something that pays shows on the screen, a click by coordinates with nothing under it asks the
  payment card, inside or outside a checkout and even with another window open (a cookie banner), in Normal and in Full
  access; on a checkout page the same holds when only the page itself or a container is under the point (a click 5 px beside
  «Paga ora»). A button, or a link, a text, a picture or a field whose whole name is a command to pay («Acquista ora», «Paga
  ora →», «Pay $49.99», «Buy with Google Pay») counts; «Checkout», «PayPal» or «Come pagare» in the menu of a shop do not, and
  the 20 typical computer-use tasks (19 without a payment) ask the same cards as before. Outside a checkout a click on the
  page beside a button that pays still goes without a card, as in 0.2.1. A button or a link named only «Paga» or «Pay» is
  the exception you chose on 11/11: a click on it, or on the page within 5 px of it, asks the payment card, in Full access
  too; farther away the click goes as before. Only buttons, links and whatever behaves like one count (an element the screen
  reader reports as pressable, such as a clickable box): «Paga» written as plain text asks nothing, beside it or with nothing
  under the point. A page whose title starts with «Cassa» («Cassa - Negozio», «Cassa / Negozio», «Alla cassa») counts as a
  checkout, as «Checkout» and «Pagamento» did; «Registratore di cassa - Wikipedia», «INPS - Cassa» or «Cassa integrazione»
  do not. Over 10 typical payment tasks: 10 payment cards in Normal and 8 in Full access, plus 7 and 8 questions of the
  checkout guard, 17 and 16 questions in all (0.2.1: 17 and 10, when 6 of the 10 tasks stopped halfway). Under a spending
  limit, a step on a checkout that does not say it pays («Avanti») only reserves its sum in the limit; the button that pays
  the same sum on the same site is not asked again, and the log says «paid» only when that button goes.
- **Computer use: at most 3 sends for each yes, beyond the one you approved.** In 0.2.1 one yes to a send covered every later
  send on the same page: 20 sends asked once. Now a yes covers at most 3 more sends to the same recipient, then TALOS asks
  again: 20 sends ask 5 times, whether the model clicks «Send», «Submit» or a button that shows only an icon, presses Enter
  or Ctrl+Enter in the message, or clicks by coordinates on a confirmation window. A yes covers the place where you gave it:
  the same button (also pressed with Enter, by a click on its confirmation window, or with the window's own shortcut such as
  Alt+S), or Ctrl+Enter in the same message or chat field. Another button such as «Publish», Ctrl+Enter or Enter in another
  field, opening an address that carries your data, dropping a file on an upload area, a program that goes on the network or
  an exit action ask their own card.
- **Computer use: the recipients are read whole, and a change asks again.** In 0.2.1 the recipient was read only from the
  title of the conversation, so six different addresses in the «To» field asked once. Now TALOS also reads the «To», «Cc»,
  «Bcc» and «Recipients» fields (also «Cc recipients», «Bcc recipients», «Cc/Bcc» and drop-down lists), every entry in them,
  and the name tags shown next to an empty «To» field: six addresses ask six times, and a name or a group next to the same
  address («Tutti i dipendenti», «and 3 more») or a recipient moved from Bcc to To asks again. Recipients that change while
  the card is open stop the send, and the next card shows the new ones. The same address written another way (capitals,
  spaces, a «;», a final dot, a name before it, «Rossi, Mario <…>») and the same names in another order are still the same
  recipient. A send to a person named in your words goes without a card only when every recipient on the screen is that
  person.
- **Computer use: the card of a send says who it goes to.** In 0.2.1 the card said only «a send or submit». Now it lists
  every recipient field with all the names read on the screen, never «and N more»; a list too long for the card is shown
  whole next to the choices, and the panel says when it scrolls. Past 2,000 characters or 20 lines of names the card says
  the true number of recipients, counted on the whole field, and that it does not show them all; a button opens the whole
  list, and «Allow», chosen or written in «Other», goes only after the list has been opened on the PC. When the recipient
  cannot be read, or the screen itself shortens the list, the card says so; the heading of a new-message window («New
  message», «Nuovo messaggio») is not shown as the recipient.
- **Computer use: when the model asks several sends at once, your yes covers exactly the sends you saw.** In 0.2.1 one
  answer to the list of a group of sends covered all the sends after it: 40 sends in groups of 10 asked once. Now each send
  in the list goes once, to the recipient the question showed, and anything else asks again: 40 sends in groups of 10 ask
  4 times. This costs more questions when the model sends in small groups: 20 sends in groups of 2 ask 10 times (once in
  0.2.1). When the model writes a different recipient into each send of a group, every send asks its own card after the
  question of the group: 20 invitations in groups of 5, each to another address, ask 21 times (once in 0.2.1).
- **Computer use: fewer loops that run to the step limit.** A model that keeps rewriting the same field while «Save» is
  refused is stopped at its 5th request; a click that does nothing, repeated in front of a refused button, at the 6th (both
  ran to the step limit, 20, in 0.2.1). A button that appears a moment late inside a group of actions no longer stops the
  task: a reader of 16 pages reaches the end (0.2.1 stopped at page 1).
- **The computer use settings ask you even in Full access.** Writing or editing `.computer-use-impostazione.json` or
  `.computer-use-luoghi.json` with the assistant's file tools now shows the card in Full access too, and only your yes
  counts (up to 0.2.1 included, Full access wrote them without a card). The other control files keep no card in Full access.
- **When the assistant calls the same tool of a connector, plugin or Tool Forge several times in one answer, you get
  one question instead of one for each call.** The question shows how many calls it covers («8 calls in this reply»)
  and lists every call, numbered, with all its details; past three calls, the rest opens with «Show all». «Allow all»
  and «Deny all» answer for all of them at once. A call with more details than the question can show whole (more than
  12, one longer than 300 characters, or one whose name is longer than 64 characters; lengths count UTF-16 code units,
  so an emoji or a rare character counts as two) never shares a question: then
  every call of that tool asks on its own, and if a list ever leaves details out it says how many («+2 fields»). A long
  name of a detail goes on more lines and never hides its value, on this question and on the question of a call the
  assistant wrote as text; the same wrapping applies to the questions of the automations. A call that needs your
  attention on its own (for example when your data could leave the PC) still asks on its own question. These questions never cover several calls:
  a connector tool that its connector does not declare as not destructive (a tool declared only «read-only» included),
  the deletes that always ask, computer use, and a reply in which two calls carry the same identifier. On the phone and
  in the command line each call of these tools asks on its own question (up to 0.2.1 the tools of a connector, a
  plugin or Tool Forge did not ask at all).

### Fixed

- **Typing in a long chat is lighter.** In chats with thousands of turns every letter typed in the message box redrew
  the whole right column (turns, tool events, agent tree), and every key searched the whole page for an open dialog. Now a
  letter only grows the box; the box and its buttons are updated when the text goes from empty to written or back, or
  starts or stops with `!` or `/`, and the column is redrawn by the events that change it. Measured on a chat of 3000
  turns with a turn running (3 commands, 2 agents, Processes tab open, CPU slowed down 4 times): 60 letters drew the column
  61 times before and 3 times now (once for each 5-second reading of the commands' CPU and memory), and the 95th percentile
  from key to painted frame went from 1376 ms to 208 ms. It is not yet under 16 ms, and no key gets there yet: every key
  still costs the browser's own style and layout work on a page of 70,000 elements, and while agents or commands are
  running each of their events still redraws the whole column (with them, the 95th percentile stays about the same,
  above one second). Both come with the next block (the column redrawn by difference, and a cap on the turns kept on the page).
- **The Processes and Agents tabs no longer rebuild themselves when nothing changed.** A redraw with the same data now
  leaves the tab as it is: 200 equal redraws went from 4400 and 10600 rebuilt parts to 0. The «running for» time of a
  running command keeps counting.
- **Opening a long chat no longer reads the chat list once for each permission request.** While the history of a chat
  loads, each permission request, question or MCP request in it, and each answer, asked the server for the whole chat
  list again: a chat of 200 turns with 400 such events made 403 reads. Now the list is read once when the history ends (4
  reads in all), a request during a live turn still reads it, and requests made while a read is running share it.
- **The activity clock no longer searches the whole page every second.** It keeps the places it updates: from 3-4 searches
  of the whole page every 3.5 seconds to 0.
- **A web page made by the model can no longer take the others down with it.** Each page shown beside the chat, in the file
  reader or in its own window now runs on its own. If one stops working, the others keep going, and TALOS reloads it once by
  itself. If it stops again, the page leaves its place and you see «Page not loaded.» with «Try again» (under the artifact card,
  or in the reader). A page in its own window that stops twice stays open and says «Page not loaded.», «It stopped working
  twice. Try again, or open it again from its card in the chat.», with «Try again». Nothing leaves the PC in the meantime.
  To do this, each page now opens on a local address of its own, used only by TALOS on this PC and never looked up on the
  network. TALOS refuses any call that such a page makes to the rest of the app.
- **A page in its own window whose pass has expired no longer shows a raw error.** It says «Page not loaded.», «It could not
  be loaded. Try again, or open it again from its card in the chat.», with «Try again».
- **A page beside the chat that was idle for more than half an hour comes back when it reloads.** Its reload now asks for a
  fresh pass to the page, like the file reader already did, instead of reusing one that had expired.
- **The same network protection when the app address is written another way.** A page made by the model and opened through
  `localhost` or `[::1]` instead of `127.0.0.1` gets the same block on the network as the others.

- **Settings: «/» and Ctrl K wait while a panel or menu is open over the page.** With the ChatGPT plan panel or the «⋯»
  menu of a conversation open over Settings and the focus back in Settings, «/» moved the focus to the search under it
  and Ctrl K opened the commands: now they do nothing until it is closed, as with the notifications panel.
- **Doctor: «Export» writes each rechecked row once.** After «Check this one again» the file carried the whole new check for
  every rechecked row (30, then 62, then 94 KB, with values of rows the page does not show). Now a rechecked row carries
  only the data of that row and its own time, once: a small row adds about 0.1 KB, the providers row about 29 KB, and
  checking the same row again does not make the file grow.
- **Doctor: the result of a rechecked row is written in lower case inside the sentence** («Check run again: now failure.»,
  not «now Failure.»).
- Saying No with a reason on a control file card, or an automatic answer from a rule or a mode, no longer lets the write through.
- **From the phone, a chat continued somewhere else opens with what was written there.** If the chat was continued in
  another TALOS window or in the terminal, the phone now opens it with that new part and stays in step; before, it showed
  only what this PC had in memory. Reopening after the last event the phone saw brings only the part written elsewhere.
- **From the phone, a chat opened again gets every event once.** When the phone asked again for a chat that had changed
  elsewhere, the same events could arrive twice (measured: events 1 to 7, then 3 to 7 again); now each one arrives once.
- **From the phone, a chat deleted while it opens answers «not found».** Before, the phone opened it empty and silent.
  The app on the phone (0.1.48) shows «The session no longer exists» and does not retry by itself.
- **The engine on the phone no longer continues a half-written reply of the Assistant.** The phone engine does not resume
  an unfinished reply, so TALOS no longer sends it one to resume and asks for a new reply instead; the engine on the PC
  still continues it.
- **Computer use: what you do in the bubble now reaches TALOS.** «Stop» in the bubble stops the task (it did nothing);
  a message written in the bubble goes to the running task, like one written in the chat while TALOS works (it was lost);
  the computer use card also shows in the bubble, with the same question and choices as in the chat, on purpose: you
  answer where you are looking, one answer is enough, and it closes the card in both places (until now a card answered in
  the bubble was lost, and the task waited up to ten minutes). A choice that needs the full list opened first («Allow» in front of a long list of recipients) stays in the
  chat; the bubble shows the other choices and «Open in TALOS». A message written in the bubble when no task has run yet
  goes nowhere.
- **Computer use: the bubble says which element TALOS is about to use.** Before a step the bubble showed «[object Object]»;
  it now shows the element's name («Save»), and keeps the sentence it had when the step has no named element.
- **Computer use: only one cursor on the screen.** The PC helper turns its own cursor off only while the TALOS cursor is
  shown, so it can no longer draw a second cursor next to the TALOS one. The page of the TALOS cursor now tells TALOS,
  twice a second, that it has drawn the cursor, and TALOS counts its cursor as shown only after that signal has come from
  every screen (before, it counted it as shown even before the page loaded, so a page that loaded but drew nothing, or
  froze, left no cursor at all until TALOS restarted). If the signal stops for 2 seconds, Windows says the page is not
  responding, or the page's process ends, TALOS hides its cursor and the helper takes its own cursor back as soon as the
  action in progress ends (an action is never cut in half), before the next step. If the page is missing, does not load,
  or sends no first signal within 15 seconds, the TALOS cursor stays off until TALOS restarts and the helper keeps its own
  cursor. If the signal comes back, the TALOS cursor comes back only after the helper running with its own cursor has
  closed (five minutes after TALOS last used it), never while it runs: there are never two cursors. While the TALOS cursor
  is not shown (see «Known limits», or on a Windows 10 older than version 2004), the helper's cursor stays, as in 0.2.1, so
  you see where TALOS is about to click. If the TALOS cursor stops showing while the helper is starting, the task goes on
  in the same way (before, it ended with «computer use is not available on this computer»). If the helper cannot restart,
  the task stops and the chat says why, instead of going on without a cursor.
- **Computer use: reduced motion is respected.** With «Reduce motion» on in TALOS, or reduced motion asked by Windows, the
  TALOS cursor no longer flies to the next click, the border of the window TALOS is watching no longer pulses, the ring
  of the click no longer grows, and TALOS no longer waits for the flight before clicking (up to 0.85 s each step). Before,
  the wait always happened, and the cursor, the border and the ring followed only the Windows setting. A change of
  «Reduce motion» reaches the TALOS cursor and border while TALOS is open, without a restart; the wait follows it from
  your next message.
- **Computer use: no more seconds without a cursor between two slow steps.** When the TALOS cursor stopped during a task,
  the helper's cursor came back only with TALOS's next action, so with slow steps the screen showed no cursor for up to
  about 8.6 seconds. Now the helper starts again at once and draws its cursor where the TALOS cursor last was, without
  waiting for the next action. It moves only the drawn cursor, never your mouse.
- **Computer use: the page of the TALOS cursor also starts while its window is still hidden.** Its window is shown only
  after the page says it has drawn, but a window never shown did not let the page draw, so the TALOS cursor and the
  border of the watched window could stay off for the whole session. The page now gives its first signal within half a
  second even while hidden.
- **Computer use: the bubble grows with what it shows.** The bubble stayed a thin strip: the computer use card was there
  but could not be seen or clicked, the message field could not be reached, and the top of the bar was cut. The bubble
  now takes the height of its content, up to 24 points from the edge of the screen; a long card scrolls inside it and the
  bar at the bottom always stays whole. It also takes the width of its content: before, the card and the bar were cut on
  the right, because the bubble never learned how wide they were.
- **Computer use: one «Using the computer…» row in the chat.** After you answered a computer use card, the live row under
  the card (with its seconds and Stop) did not come back, and the heading of the group above it said «Using the
  computer…» again. Now the live row comes back under the card, and the heading names the same step without «…».
- **Computer use stays on the window of the task, and stops when you use the PC (was a known limit of 0.2.1 and 0.2.2).**
  The first window computer use picks is the window of the task: later it reads only that window, and the windows the task
  itself opens (a «Save as» dialog, a window of an app the task started). If another window covers it, or the task window
  is closed or minimized, TALOS reads nothing else and sends nothing of the other window to the model; before any action it
  asks you with the card of a new place, which names the window in front, also when that window belongs to the same app or
  to an app you gave «Always allow». In Full access, where there are no cards, the task stops. If the task was asked to
  use an app and no window of that app is open, TALOS no longer reads the window on top: it opens the app. When you move
  the mouse or type during a task, the task stops with «You took the computer», and nothing more is done; what the helper
  types or clicks itself does not stop it, and neither does your click on a card. On 10 typical tasks this costs no card
  more for a task in one window, or with the windows the task opens itself; a card more only when another window comes in
  front and the model wants to act. The limit that is left: TALOS tells your input apart from the helper's by time (an
  input during an action of the helper counts as the helper's), so a movement of yours in that fraction of a second is
  seen only at your next movement.
- **Computer use: an app name that names two programs follows only the new windows of the first one.** When the task
  opens an app with a name in which TALOS recognizes two or more programs, only the new windows of the program written
  first become windows of the task; if the first one cannot be told, none do. Before, a new window of the second program
  became a window of the task too, so TALOS could read it.

### Known limits

- **«Writes to the project»: a command that deletes or changes a folder outside the project does not ask, unless the place is a
  sensitive one.** File tools ask before they write outside the session folder; shell commands ask only for sensitive places (home,
  the project and the folder above it, the phone's folders). The card of the level now says so. It has been this way since the level
  exists; asking for every write outside the project from a command is planned for 0.2.4.
- Search does not find the Assistant's questions and answers yet.
- Secret files whose name TALOS does not recognise yet (for example `terraform.tfstate`, `.htpasswd`, `wp-config.php`) are
  read by the Assistant like other files; the shared rule for the whole app will learn them separately.
- From the phone (app 0.1.48) the Assistant does not open web pages after a read, because the phone cannot show the card
  yet: it says so and asks you to open the PC. On the phone an exported chat still shows the Assistant's exchanges as raw
  data. A question from the phone gets at most 105 seconds, so the PC answers before the phone stops waiting. The Assistant
  has no switch of its own to turn the network off: it follows the chat's permissions and your cards.
- **From the phone, a chat continued elsewhere can open first with its older part.** If a deletion on the PC starts while
  the phone opens the chat and is refused (because the chat changed elsewhere), and the chat is already back when the
  phone's open checks again, the open is not empty but it is not whole either: it shows only what this PC had (in the
  test, 2 events of 7, without the part written elsewhere). The phone keeps listening, and the other 5 events arrive once
  at the next realignment of that chat, for example the next time it is opened. In the same case, if the chat is not back
  yet, the phone says «The session no longer exists» of a chat that is still there; opening it again from the list brings
  it back whole (7 events of 7 in the test).
- **Going back to an older version and then updating again can lose your choice for «Full-width questions».** Versions
  before this one (v0.2.1 and earlier) do not keep the mark that says your choice was already carried over. If you install
  one of them again and change any setting there (appearance, language, updates): if you had turned «Full-width questions»
  off with the switch in Settings, the next update to this version turns it back on. Going back to an older version is not
  supported: turn it off again in Settings.
- **«Full-width questions» can wait to be confirmed after the update.** To carry your choice over, TALOS reads the file
  that records the settings it changed for you. If that file is there but cannot be read (an antivirus or a sync program
  is holding it, or it cannot be opened), TALOS does not guess: the switch in Settings shows «on», while the assistant
  still reads the setting as «off». A line under the switch says so, and goes away as soon as the two agree. Flip the
  switch once and they agree («off»); flip it once more to keep it on. When the file can be read again, it settles the next
  time a setting changes or the next time TALOS starts, not before. If the file can never be read, it stays this way until
  one of you decides: you with the switch or with `/settings`, or the assistant when you ask it. If the assistant sets it to
  «off», the switch turns off, and like any change the assistant makes it shows «Changed by TALOS» with «Undo».
- A page made by the model that uses live calls between browsers (WebRTC) inside a frame of its own does not work: it stops,
  is reloaded once and then shows «Page not loaded.» with «Try again». Nothing leaves the PC.
- Memory: each open page made by the model now has a process of its own, about 23 MB of its own memory each (measured with a
  small page: 1 page 23 MB, 5 pages 116 MB, 20 pages 484 MB, against 26, 26 and 38 MB before). Today the app shows one page
  beside the chat, plus the reader and up to 8 windows. Websites in the Browser panel are not affected: a site with 20 closed
  frames stays in one process, 37 MB, as before.
- If TALOS restarts on a new address while a page window from before is still open, that old window stops loading new pages:
  close it and open the page again from its card.

- Settings search, arrows in the results: Left from the first cell of the first row leaves the results and moves the
  cursor in the field instead of going to the last cell; after Home or End the arrows still move between cells; Down with
  the cursor in the middle of the text marks a row but Right still moves the cursor. The W3C pattern for this kind of list
  does the opposite in all three cases.
- Doctor, local engine: at the click the Doctor first reads the model list from the local engine (one GET /models, which
  neither loads nor wakes a model) and does not send the test if the model is asleep or if the engine does not answer
  within 3 s. If the model falls asleep or is closed in the instant between
  that question and the test, the test wakes it up or loads it again.
- The ChatGPT plan panel stays open over Settings when you reach Settings with Ctrl K; it closes with Esc or a click
  outside.
- Computer use: a task that has to retry a button that stays disabled while it only scrolls, waits or presses keys in between
  (a licence to scroll to the end, a document still loading) reaches the end when the button gives way by the 4th try, as in
  0.2.1; a 4th refusal closes it (in 0.2.1 it went on).
- Computer use: send buttons named in other languages (such as «Verzenden», «Wyślij», «送信») or with no name are not
  recognised as sends and ask no card, as in 0.2.1.
- Computer use: name tags of recipients are read only next to an empty «To» field; tags next to a field that still holds
  typed text are not read.
- Computer use: on the phone the card of a send shows no list of recipients: the list the PC shows next to the choices is
  not shown there, and «Allow» goes; on a list too long for the card «Allow» is refused, the card says in English to open
  the list on the PC, and the question stays open; «Don't allow» and «Stop» still work from the phone (phone app 0.1.48).
- Computer use: a click by coordinates on an empty point of the page goes without the payment card when the only thing on
  the screen named «Paga» or «Pay» is a tab (84 of 1,764 cases in the test; your choice of 11/11 names buttons and links);
  a click on the tab itself asks the card.
- Computer use: a program connected to TALOS that falsely says it has shown the whole list of recipients can allow the
  send without it; the model cannot do this.
- Computer use: a button or a link named only «Paga» or «Pay» (the menu of a bank) asks the payment card for a click on it
  or within 5 px of it, in Full access too and also on a page that does not pay (your choice of 11/11: a payment never goes
  without you). Something else counts as a button only when the screen reader reports it as pressable: a box that shows
  a hand pointer or can be reached with Tab, but is not reported as pressable, counts as plain text and asks nothing.
- Computer use: «can be pressed» means a button, a link, or an element the screen reader reports as pressable; plain text
  «Paga» or «Pay» asks nothing beside it or with nothing under the point, but a click right on the word still asks the
  payment card, because the screen reader may not say that it can be pressed.
- Computer use: two chat windows on the same page, each with the same message field, that swap places after a send share
  one yes (1 card for 2 sends) when the screen does not name the frame of each chat; with named frames each chat asks its
  own card.
- Computer use: a clock or counter that is not plain text (a progress bar, a picture, a «Resend in 0:nn» button, the window
  title) lets the model retry a blinking button up to the step limit.
- Computer use: when the amount changes only in the picture and not in the readable text, Full access keeps one card for the
  payment. On the PC the payment card never shows the total, in any case.
- Computer use: the same site with the same window title in another browser (Chrome, then Edge) counts as the same window for a
  yes you already gave.
- **A change made in Full access while another conversation runs a command is not kept.** If a command in Full access
  changes the computer use settings while a command in another conversation is running, TALOS can't tell which of the
  two made the change: it moves the change aside next to the file, puts the approved version back and tells the other
  conversation, not the one in Full access. This happens when the other conversation is not in Full access and its
  command is still running when the Full access command ends, and also when a command of another conversation, at any
  permission level, starts while the Full access command runs, because every command checks the files first. A command
  left in the background counts until its own process exits. To keep the change, make it again when no other command is
  running, in the foreground or in the background; the copy moved aside is next to the file.
- **Some programs started by a command don't count.** A program that a command starts and leaves running after the
  command's own process exits (for example with `start "" /b`, or a program that detaches itself) is not followed: if it
  writes the computer use settings while a command in Full access runs in another conversation, the change becomes the
  approved version. This was already so in 0.2.1, where TALOS did not check these files at all. A command you run
  yourself with «!» is yours: it never counts as a command of another conversation, also after a restart.
- **A command you approved that names the computer use settings keeps whatever is in the file when it ends.** If another
  program writes the same file while that command runs, that write becomes part of the approved version too. A command
  left in the background ends when its process exits.
- **If you leave Full access while a command started in Full access runs, that command still ends as in Full access:**
  what it leaves becomes the approved version, with no copy and no notice.
- **A file you approve on a card counts at once, also while computer use is off.** If you approve the card of the
  assistant writing or editing the settings file (at any permission level), or of a shell command that names it, the file
  becomes the approved version right away: computer use follows it, and is on if the file says on, even if it was off
  because no approved version was saved or the keychain entry could not be read. After a restart it stays so, unless
  there is no keychain at all.
- **After a restart, some commands that are still running no longer count.** TALOS takes back the background commands
  that survived a restart only when it can recognise their process again, which it can't for a command run inside WSL
  (nor on macOS); a command that was still running in the foreground when TALOS closed, even with a normal close, is not
  taken back either. If such a command writes the computer use settings while a command in Full access runs in another
  conversation, the change becomes the approved version.
- **After the update, a command left in the background by the previous version no longer counts.** Its record from the
  previous version does not say that the assistant started it, so after the restart that installs this version it no
  longer holds the change of a command in Full access in another conversation: if it writes the computer use settings,
  the change becomes the approved version.
- **Programs a command leaves running on Windows: the limits of the new helper.** On Windows a command now starts through
  a small helper that keeps together every program the command starts. A program the command leaves running (a server
  started with `start`, a detached process) still belongs to it: the command counts as running until the last of them
  exits, and Stop closes them all. What it does not do, or does not do yet:
  - A program a command leaves running stays tied to it: Stop or closing the conversation also closes it, and while it
    runs the row of its command cannot be removed from the list (TALOS answers that the command is still running).
  - A one-shot run (also from the terminal) does not exit until the programs its commands left running have exited:
    measured, a run whose command left a program running for seven seconds ended after 7.4 seconds instead of 0.2.
  - Commands that run in Linux (WSL) do not go through the helper: there a program left running is not followed, as
    before. *Report a problem* says so for a conversation set to run its commands in Linux; for a conversation that
    picks the place command by command, that line speaks of the commands that run in Windows.
  - The helper is checked against its fingerprint before every command (about one thousandth of a second each time,
    measured on a file of 276,992 bytes), so a helper replaced or damaged while TALOS is open is not started. Stop
    starts no file at all: it asks the helper that is already running, the only one that holds the group of the
    command, to close that group. The fingerprint is kept in a file next to the helper: a program
    that can write in the TALOS folder can replace both,
    or change the helper in the instant between the check and the start, and this check does not stop it.
  - If the helper is missing, does not match, is not allowed to start, or stops before the command could start, the
    command runs as before and the programs it leaves running are not followed; *Report a problem* says which of these
    happened. A helper that starts and then does not answer is closed after ten seconds: the command then runs as
    before, ten seconds late, and the programs it leaves running are not followed (Stop during that wait stops at
    once). If the helper announces the command in the very instant it is being closed, the command is not started a
    second time: its result says that it may not have run. If the helper stops right after announcing the command,
    TALOS does not start that command a second time: it may have run or not (the helper can stop just before the
    command starts or while it runs), and TALOS cannot know which. The result of the command says that it may not
    have run, and *Report a problem* says that the helper stopped before saying how a command ended. A command that
    was already sent to the background when this happens gets no such note: its result had already been given. It
    keeps running on its own, and the log says that TALOS no longer sees when it ends and that Stop no longer reaches
    it (before this change the log said that it may not have run, 10 times out of 10).
  - While a command runs in the foreground, the helper keeps its group tied to itself, as Codex does: if the helper
    stops (it crashes or is closed, or TALOS closes), the command and every program it started stop with it. Measured
    on 10 commands with the helper stopped while they ran: before this change the command, a program it had started
    and a program started with `start` kept running 10 times out of 10, no longer followed; with this change 0 times
    out of 10. Closing TALOS during such a command: the same, 10 out of 10 before and 0 out of 10 now. The tie is
    removed once, when the shell of the command exits or when the command is sent to the background: from then on the
    programs it left running, and a background command, keep running if the helper or TALOS stops (10 out of 10 in
    each case, as before). So a program started with `start` while the command still runs in the foreground stops too
    if the helper stops before the command ends (10 out of 10 in the same measure): send the command to the
    background, or let it end, before closing TALOS. The same holds for every way of starting a program from a command
    in the foreground: `start`, `start /b`, `cmd /c start`, PowerShell's `Start-Process` and a dev server such as
    `npm run dev` (0 out of 10 left running for each, with the helper or TALOS stopped).
  - The group of a command has no name: no other program can take it first or open it, and Stop reaches the command
    and every program it left running through the helper. Before this change a name already taken by another program
    left the command outside the group: Stop reached it 0 times out of 5 (the command and a program it had left
    running stayed alive), and a Stop given before the command started closed the group of the other program 5 times
    out of 5. With this change, on the same commands, Stop reaches both 5 times out of 5 and the other program is
    never touched. If Windows refuses to create the group, the command starts outside it, as before: the programs it
    leaves running are not followed, and *Report a problem* says that Windows did not allow it. Outside the group Stop
    closes the shell of the command and the programs it started, found in a list of the running programs and each
    checked by its start time (a program that started before its parent has a number Windows gave again, and is not
    touched): with that refusal forced on purpose, nothing was left running 5 times out of 5; before this change 4
    programs out of 4 kept running and Stop waited more than eight seconds, 5 times out of 5. A program started in the instant between the list and the
    stop can be missed, so the log still says that the programs of the command may keep running until they end.
    A program whose parent has already exited is not found outside the group: with the refusal forced on purpose such
    a program kept running after Stop 5 times out of 5 (inside the group 0 times out of 5). If
    Windows does not let the helper close the group, the helper ties the group to itself again and exits, and Windows
    closes the group with it: forced on purpose, nothing left running 5 times out of 5 (before, 4 programs out of 4
    kept running and Stop waited more than eight seconds, 5 times out of 5). If Windows refuses that too, the helper
    closes one by one the programs that Windows confirms are in the group, as Codex does: with both refusals forced on
    purpose, nothing left running 10 times out of 10, for a command in the foreground and 10 out of 10 in the
    background (before, the helper answered that it could not in all 10 tries, 5 in the foreground and 5 in the
    background, and the programs of a command in the background kept running). If TALOS can no longer write to the helper,
    it closes the helper, and while the command runs in the foreground the group closes with it: 5 times out of 5
    nothing left running and Stop over at once (before, 4 programs out of 4 kept running and Stop waited more than
    eight seconds, 5 times out of 5); for a command already sent to the background its programs keep running, and the
    log says so. If TALOS can no longer write to the helper when the command is sent to the background, the command
    still stops if the helper or TALOS stops, and the log now says so (before, it said nothing). Outside the group there is also no safety net for the very first instant: if the
    helper is closed right then, the command can stay paused without ever running. The same happens inside the group
    if Windows refuses that safety net, and then *Report a problem* says so. Then the tie of the foreground is missing
    too: a command in the foreground keeps running if the helper or TALOS stops, and the log says so.
  - Two rare races are not closed, and neither was seen in our tries. If Windows refuses to close the group at Stop in
    the very instant the shell of the command exits, the group can keep running while Stop says that it closed it
    (Codex orders the two with a lock). Outside the group, if Windows gives the number of a program of the command, in
    the instant between the list and the stop, to a program started after the shell, that program can be stopped.
  - A Stop given just before a command that ends at once has started does not prevent it: the command still runs, as
    it did before the helper existed.
  - TALOS never stops the helper by its number. It closes the group of a command through the helper (Windows closes
    every program of the group at once), and the helper itself only through the link to it that TALOS has held since
    it started: while that link is held Windows does not give that number to another program, and once the helper has
    exited the link stops nothing. Before this change a forced stop by number took 70 to 100 thousandths of a second
    to act, and the helper often exited by itself in that time: when the helper is closed because it did not answer
    in time, 24 of 54 forced stops found the number already free (82 commands), so Windows could have given it to
    another program. TALOS sees an exit 0.86 thousandths of a second after it happens in the middle, 3.39 at most (200
    commands): that window no longer matters, because a link cannot point at another program. With this change, on
    the same 82 commands, no stop by number. A command that runs without the helper (see above) is still stopped by
    its number, as before the helper existed.
  - If you update or close TALOS while a command runs in the foreground, the command and the programs it started stop
    (see above). If you update TALOS while programs a finished command left running are still running, they keep
    running and are no longer followed: after the update Stop does not reach them. A command sent to the background
    keeps running too, and after the restart TALOS takes it back and Stop reaches it again, checking each of its
    programs by its start time before every stop (the helper itself has stopped with TALOS and is never among them).
    Measured on 20 background commands with TALOS stopped at once and started again: 20 taken back, one stop each,
    never on the helper nor on a program of someone else, nothing left running after Stop. If Windows gives the number
    of a program already stopped to another program while TALOS waits for it to exit, TALOS checks its start time
    again and closes the row, without a second stop (before, the row stayed in progress until that other program
    exited, 45 to 51 seconds, 3 times out of 3).
    If Windows refuses to let the programs go when the command ends or goes to the background, they stop when TALOS
    closes or is updated instead, and *Report a problem* says so (Windows has not refused it on the PC where this was
    tried). Stop still reaches them then: with that refusal forced on purpose, 5 times out of 5.
  - The release builds the helper itself, from the same commit as the app, runs the helper's own smoke test on it and
    takes its fingerprint there; the package copies the helper only if the copy has that fingerprint, with the licences
    of the Rust crates it contains, and the release stops if the fingerprint is missing or does not match: no release
    goes out without the helper. Nothing is written by hand and no separate build is needed. The installed app checks
    the helper against that fingerprint before every command (see above).
  - A package built on a PC without a fixed fingerprint carries no helper and says so in its build log and in its
    manifest: there every command runs as before, and *Report a problem* says that this version has no checked helper.
    The terminal version of TALOS does not carry the helper in its package, so for whoever uses it nothing changes.
  - The messages between TALOS and the helper carry no version number: the two always travel in the same package.
    The terminal version of TALOS carries the part of TALOS that talks to the helper but not the helper, so there the
    helper is never started and commands run as before.
  - After Stop on a command in the background taken back after a restart, while one of its programs is still running
    and is still the same program, TALOS checks again now and then whether Windows has given that number to another
    program. Each check reads the start times of the programs and takes 1.7 to 2.1 seconds (15 checks measured on our
    PC with the processor 23 to 37% busy). Before this change it ran every 5 seconds for as long as that program lived
    (11 checks in 50 seconds, 22.8 seconds spent checking); now the checks grow further apart, after 5, 10, 20 and 40
    seconds and then once a minute (13 checks in the first ten minutes instead of 120). The limit that is left: a
    number given to another program is seen about a minute late (60 seconds, 3 times out of 3 with the processor 23 to
    37% busy), and later when the PC is busy (73 seconds, once, with the processor 56% busy); until then the row stays
    in progress. A second Stop given while a check runs now waits for it and then stops
    the program (before, it was ignored 6 times out of 6 while TALOS answered that it had stopped it). When the
    program really exits, the row closes within 5 seconds as before.
  - Inside the installed app the helper has not been tried yet on a PC without the Microsoft C++ libraries, and its
    release build has not been timed: with the build made on our PC a command starts about 12 thousandths of a
    second later (33 against 22, the middle value of 30 commands).
- **Computer use: the TALOS cursor, the border of the watched window and the bubble are still not shown.** The notes of
  0.2.0 said they were; they are not, even with computer use on. The fixes above prepare them, and they will be turned
  on in a later version. While TALOS uses the computer, its cards and Stop are in the chat.
- **Computer use: when the TALOS cursor stops, the helper's cursor takes up to about 2 seconds, plus the end of the action
  in progress, to come back.** During that time the screen may show no moving cursor. If the screens change (one added,
  removed, or rescaled) during a task, the helper's cursor is used for the rest of that task.
- **Two places that still show a connector's arguments unmasked, as in 0.2.1.** The phone's copy of the conversation page
  shows the tool row without the masks of the card, and the suggestion offered after a turn (for example «explain this
  command») can put an argument, unmasked, into the suggested message. The notes of 0.2.2 said 0.2.3 would put both
  behind the same masks; it does not. Read the suggested message before you send it.
- **Some secret values placed in a list under certain field names can still show in clear on the permission card and on
  the tool row, as in 0.2.1.** A field named `tokens` is read as a counter, like `max_tokens`, not as a secret field.
  The model and the tool receive the same values as before; only what you see is affected. Keep a connector's keys and
  tokens in that connector's own settings, rather than having the model pass them in the chat.
- **Some secret shapes on the connector card are still not recognised, as in 0.2.2.** These four shapes are shown in
  clear on the card:
  - secrets inside escaped quotes in JSON text;
  - names with a number after the secret word, such as `DB_PASSWORD_2`;
  - the short name `pass`;
  - a `secrets` object written with spaces.

  The model and the tool still receive the real values; only what the card shows is affected. The notes of 0.2.2 said
  0.2.3 would mask them; it does not.

### Permissions repair: spellings of a disk and deletions

#### Fixed
- A delete command that names the home or the project with a negated set (`rm -rf ../[!P]rogetto`, `rm -rf /Users/[![:upper:]]izio`) now asks on Windows, macOS and the phone's shared storage. Before, it passed with no card.

- **Everywhere: a delete that starts from an empty or missing variable now asks.** When the target of a delete begins with
  a variable that is empty or not set, followed by a slash (for example a folder variable that was never filled in), the
  shell reads it from the root of the disk, but TALOS did not see it, so in Full access it could run with no card (in 0.2.1
  too). Now TALOS reads it the way the shell does and shows the usual card for the root, in every permission mode, for
  bash, cmd and PowerShell. A variable with a value, one TALOS cannot know (filled by `read`, a loop or a command), and the
  names the system always sets are read as before. Cost, measured on the five groups of everyday commands (74 commands,
  both permission levels, Windows, Linux, Android and macOS, also with only the home folder in the environment): no extra
  card. On 10,000 generated delete commands (160,000 checks) every card of 0.2.1 is still shown (measured on part of the round).

### Permissions repair: earlier rounds

#### Fixed

- **Everywhere: a command too complex to read could pass without a card; now it always asks.** In 0.2.1 (measured) and in the
  test builds of this repair, when the permission check could not read a command to the end it answered as if the command
  deleted nothing critical, so a delete of your home, of the root or of the project written in the same command could run
  with no card, in Full access and in Workspace write. Update to this version. Now a command the check cannot read to the end
  always asks, with its own card («too complex to read before it runs»), in every permission mode. The check also has a fixed
  limit, a number and not a time, on how much text the variables of one command may add while it is read (4 MiB): past it,
  the same card. The honest commands we measured stay far below it: at most 43,513 characters in the 25,644 generated
  commands, the five groups of honest commands and the phone commands; an honest command that sets a PATH of 16,384 characters
  or more in eight subshells does reach it and asks (Linux, Android, macOS). When this check has asked, the decision of 0.2.1 that
  travels inside TALOS is not consulted again, so a short command that kept the whole check busy 1.6-4.3 s now asks in
  2-7 ms (four runs with the CPU under 50 %); when this check does not ask, that decision is consulted as before, so no card of 0.2.1 is lost (compared on
  the same 25,644 commands, in both permission levels, on Windows, Linux, Android and macOS). Some ways of writing a name
  pattern were read as a different name, so they gave no card (already in 0.2.1): now this check understands them or asks.
  It reads each pattern once, and all its work on patterns, each entry of a bracket set it tries and each letter of the names
  it compares included, counts against a fixed limit, a number and not a time (262,144 steps per command): past it, the same
  card. A bracket set answers once for each letter in a command, so a set of thousands of entries no longer slows it down.
  Measured on this repair through the whole check (three runs with the CPU at 28-36 % on average and every sample under
  50 %, this version and 0.2.1 taking turns, on Windows, Linux, Android and macOS): a command that compares a bracket set of
  4,000 entries 1,000 times takes 134-198 ms (0.2.1: 199-276 ms) and its variants 74-229 ms (0.2.1: 107-381 ms); the
  commands that reach the limit ask in 9-193 ms; the three long commands take 190-371 ms, 10-20 ms and 11-20 ms, and the
  short command that multiplies asks in 3-11 ms. On
  the first call a 642-character command full of open brackets takes 39-50 ms, and a 578-character one 24-32 ms (0.2.1 on
  the same machine: 37-55 ms and 22-26 ms; CPU at 16-49 %).
- **macOS: a delete of your home or of the project written in another way had no card.** The disk of a Mac does not tell
  capitals apart, nor an accented letter typed as one character from the same letter typed as two, nor `ß` from `SS`; the
  check compared the names letter by letter and gave no card (already in 0.2.1, in Full access and Workspace write). Update
  to this version. Now on macOS names are compared as the disk compares them: the same form for accented letters, and
  without regard to capitals, `ß` and `SS` included, also inside name patterns. No honest command we measured gets a new
  card (the five groups of honest commands and the phone commands, on Windows, Linux, Android and macOS).
- **Android: in the shared storage of the phone a name pattern written with other capitals had no card.** The shared
  storage does not tell capitals apart, and the check already knew it for plain names, but not for name patterns: a delete of
  the projects folder written as a pattern with capitals gave no card (in Full access and Workspace write).
  Update to this version. Now patterns follow the same rule as names there; outside the shared storage capitals still count.
  None of the 13 phone commands gets a new card.
- **Windows: three ways of writing a path made TALOS check a different place from the one the system opened.** The protection
  looked somewhere else, so it did not see the protected file or folder. It could happen only if the model wrote the path in
  one of these forms:
  1. **A folder at the top of the disk whose name is one letter** (your home or your project under it), named with forward
     slashes and no drive letter: it was read as a path on another drive. Affected: the card of a critical delete (the whole
     project or the home) in **Full access** and **Workspace write**, 0.2.0 to 0.2.1; reading a credential file of your home
     from a command in **Full access**, 0.1.33 to 0.2.1; a folder you **blocked for a device** named by a command, at every
     access level, 0.2.0 to 0.2.1.
  2. **A path with no drive letter, with TALOS started from one disk and the project on another:** it was checked on the disk
     of TALOS and opened on the disk of the project. Affected: writing or changing a credential file of your home at every
     access level, 0.1.31 to 0.2.1; reading one in **Full access**, 0.1.33 to 0.2.1; a folder blocked for a device read,
     written, changed or printed at every access level (or asked with an ordinary card where it must be refused), 0.2.0 to
     0.2.1; the secrets of the project behind a link (0.1.24 to 0.2.1), a second name of the same file (0.1.33 to 0.2.1) or
     an example file (0.1.31 to 0.2.1), read with no card; and a critical delete after the command moved to
     the other disk with the bare drive letter, 0.2.0 to 0.2.1.
  3. **A drive letter followed by a path with no slash** (relative to the current folder of that drive). This one needs one
     disk only. Affected: reading a credential file of your home in **Full access**, from a command and from the file tools,
     0.1.33 to 0.2.1; a folder blocked for a device, at every access level, 0.2.0 to 0.2.1.

  Windows only. **What to do: update.**


- **Windows: more spellings of the same protected places are recognised.** Slashes doubled after the drive letter were taken
  for a web address: a credential file of your home was read with no card at every access level, a secret file of the project
  was read or changed with no card, and a critical delete was not seen (from 0.1.14, the first version that read them so,
  to 0.2.1, each protection from the version it came in). The long form of a path and this computer's own network name are
  now read as the disk they are also when writing a credential file, for blocked folders and for a second name of a secret
  file. The other ways Windows has of naming your home in a command (the home without its drive, also after a drive letter
  as in `C:%HOMEPATH%`, the home in two pieces, the PowerShell form with braces) are read as the home: reading a credential
  file through the first one asks in Full access, and at the other access levels a file that is secret for what it contains
  is recognised through all of them. A command that first moves into a folder with `cd`, `chdir`, `pushd`, `sl`,
  `Set-Location` or `Push-Location` and then reads a credential file there by a relative name asks in Full access. A folder
  blocked for a device named by a command the way Git Bash writes a drive is refused. In cmd a critical delete is judged
  from the folder each drive was left in (a `cd` to another drive without `/d` does not move there); inside
  `powershell -Command` or `bash -c` a `cd` to another drive does move, and is read that way.

- **Windows: the long form of a path with doubled slashes is recognised.** A credential file of your home or a secret file of
  the project written as `\\?\C:\\Users\\…` (the long form, with the slashes doubled after the drive letter) was read by the
  file tools with no card in Workspace write and in On request with only the ordinary card of a read (from 0.1.14, the first
  version that read doubled slashes, to 0.2.1), and the credential file also in Full access (from 0.1.33 to 0.2.1). The same doubled
  slashes after `\\.\`, `\??\`, `\\?\GLOBALROOT\` and `\\?\UNC\` are joined too: a command such as
  `Get-Content '\\.\C:\\Users\\…'` that reads a credential file or a secret file of the project now asks in Workspace write,
  where it passed with no card. In Full access a credential file of your home written as `\??\C:\…` or
  `\\?\GLOBALROOT\??\C:\…`, also with the slashes doubled after the prefix, now asks, from a command and from the file tools.

- **The card of a critical delete names the place the system will delete.** For a path with a one-letter folder and no drive
  letter the card could show a drive that does not exist.
- **Windows: a `cd` that does not stay no longer moves the commands after it.** In bash a `cd` sent to the background with
  `&`, closed in a subshell `( … )` or put in a pipe (also inside a group in braces, `{ cd x; } | true`) runs in a child
  process: the commands after it still run where they were, so `bash -c "cd /d/build & rm -rf *"` deletes the project. Inside
  a command given to bash with `bash -c`, `sh -c`, `bash <<<` or `echo … | bash` (not with `bash -s <<EOF`: see Known limits),
  and for a Git Bash `cd /x/…` sent to the background at the start of a command, such a `cd` no longer moves: the critical
  delete after it now asks, in Full access and in Workspace write. Up to 0.2.1 it passed with no card (measured). An `&`
  inside a subshell or a group sends only what is inside it to the background: `bash -c "cd src; cd .. && (npm run dev &) ;
  rm -rf *"` asks, as in 0.2.1.
- **Everywhere: before deleting a critical folder, TALOS asks at least every time 0.2.1 asked.** This version carries the
  check of 0.2.1 next to the new one, changed only in how it reads the environment (once per command; the same answers on
  15,558 commands compared); a test fails if any other byte changes. TALOS asks if either of the two asks; the reason on the card is the new check's when it asks. The new check also reads more: wherever
  it thinks a `cd` does not stay (sent to the background, in a subshell, in a pipe), it also reads the case where the `cd`
  stays, in every combination; a variable set inside `eval` keeps the values of every case (`cd src; eval 'cd .. && echo
  ${x/\}/&}; X=$PWD'; rm -rf "$X"` deletes the project in bash, and it asks); and an `&` inside `${…}` no longer splits the
  command (`echo ${x/\}/&} cd project && rm -rf "$PWD"` is a single `echo` for bash, and the delete after it asks). Before
  this, two forms like these passed with no card in the test builds of this repair (measured), while 0.2.1 asked. Measured
  against 0.2.1 taken from its own commit, with the whole permission check in Full access and in Workspace write, on 4,000
  random commands from two generators and on every form of the four reviews, on Windows, Linux, Android and macOS: no card of
  0.2.1 is missing. When only the check of 0.2.1 asks, the card is the one 0.2.1 showed: on 3,200,000 random commands this
  happened once (a Windows command too nested to follow). The 20 typical commands, 12 common ones, 14 Linux, 13 phone and 15
  macOS commands still get no card.
- **Everywhere: two fixed ceilings on the work of checking one command.** The new check reads every `cd` that may not stay
  in both cases, and every reading goes over all the targets again, once for every value of a `for`; in the permission check a
  target ending with a slash also asks the disk for its real path. In the test builds of this repair the ceiling held for each
  level, so cases inside cases multiplied (eight `(cd x && npm i)` and eight more inside a `bash -c` took about 3 s, with the CPU busy; with a
  third level more than 100 s), and the next test build, with a ceiling of 300 readings, still let an honest command of 551
  characters (eight `(cd packages/x && npm ci)` and a `for` of 16 packages with six folders each) keep the check busy for
  0.9-1.8 s, and one of 864 characters for 10-15 s, while TALOS waited (measured by the reviewer). Now each command has two
  fixed numbers, not times, summed over every level, every case, every Windows pass and every reading: at most 300 readings,
  and at most 10,000 units of work (a reading is 2 units plus one every 64 characters, a command 1, a target 3, a real path
  asked of the disk 12; a target counts once for each value of a `for` and each choice of braces). Past either ceiling it asks
  «too nested» instead of reading on. Measured with the whole permission check, CPU under 50 %: the commands of 551 and 864
  characters now ask in 40-64 ms on Windows, Linux, Android and macOS (0.2.1, which reads them less, 29-33 ms and 245-265 ms);
  eight and eight 21-33 ms, eight, eight and eight 12-18 ms; the 20 typical commands take as long as before (0.98-1.02 times
  the previous test build). The check of a command right under the ceiling takes at most about 60 ms. The slowest whole
  permission checks the reviewers found did not come from this ceiling: the decision of 0.2.1, which travels inside TALOS,
  read the whole environment again for every variable of the command and, for the project folders, for every target. One
  word made of an unknown variable repeated (`rm -rf "$a$a…$a"/x`, 16,011 characters, far under the ceiling) kept the check
  busy 1.2-1.9 s, in 0.2.1 too, and a delete of 3,237 folders (18,318 characters, right at the ceiling) 0.62-1.27 s. Now that
  decision reads the environment once for each command, never kept for the next one, with the same results (compared on
  15,558 commands with four sets of variables on Windows, Linux, Android and macOS: no difference). Measured with the whole
  permission check, four runs with the CPU of the machine under 50 % for the whole run (sampled every 10 s), on Windows,
  Linux, Android and macOS: the 16,011-character word 8.5-23 ms (0.2.1: 1.03-1.89 s), 12,021 characters inside `bash -c` on
  Windows 11-18 ms (0.2.1: 0.79-1.34 s), the 3,237 folders 0.21-0.45 s (0.2.1: 0.58-1.17 s). Why 10,000: no
  honest command we measured needs more than 6,528 units (the 23,272 random commands of the reviewers, the five groups of
  honest commands, the forms of the reviews), and the slowest thing it counts, a real path asked of the disk, costs about
  40 µs on Windows.
- **Linux, Android and macOS: a `cd` that does not stay no longer moves the commands after it.** There a POSIX shell runs
  the command, so the same rule of bash now holds: `cd /srv/dati/build & rm -rf *`, `(cd /srv/dati/build); rm -rf *`,
  `cd /srv/dati/build | true; rm -rf *` and `{ cd /srv/dati/build; } | tee log; rm -rf *`, at the start of a command or
  inside `bash -c` and `sh -c`, delete the folder of the command: the critical delete after them now asks, in Full access and
  in Workspace write. Up to 0.2.1 they passed with no card off Windows (measured). Honest commands such as `cd
  /srv/dati/build && rm -rf *` or `(cd src && npm run build) && rm -rf dist` still pass with no card. A compound command in a
  pipe (`if … fi | cat`, `while … done | cat`, `case … esac | cat`) also runs in a subshell: `if true; then cd /srv/x; fi |
  cat; rm -rf *` asks. The known limits of this rule are the ones listed below for a command given to bash by name (`CDPATH`,
  `pushd -n`, a group with a redirection before the pipe, a `)` in quotes inside `$( … )`, a function, a `cd` that fails, `\;&`);
  `bash -s <<EOF` is followed here.
- **Windows: a command given to bash inside WSL is read like bash.** `wsl bash -c "rm -rf *"`, `wsl -e bash -c …` and
  `wsl sh -c …` (also with `-d`, `-u`, `--shell-type` or `--cd`) start in the folder of the command, so they delete the
  project: the critical delete now asks, in Full access and in Workspace write. Up to 0.2.1 it passed with no card
  (measured, on the text of the command only).
- **Windows: `%ComSpec% /c` is read as cmd also when the variable is missing from the environment TALOS started with.** A
  `cd` without `/d` inside it does not move, and the critical delete after it asks.

#### Known limits

- The check reads the command, it does not run it: a script that builds the path while it runs is not seen, and a credential
  read by a later command, after an earlier one moved to another folder, is judged from the folder of the session. A command
  that moves into more than sixteen different folders asks instead of guessing, also in Full access (a Git Bash path like `/c/…`
  counts as one move); when every move goes to a different drive with a Git Bash path it asks at the tenth move (see below).
- When every `cd` goes to a different drive with a Git Bash path (`cd /a/…`, then `cd /b/…`, then `cd /d/…`) the ceiling of
  the folders a command can be followed through comes at the tenth move instead of the seventeenth: in Full access the
  command then asks, also when it is honest. With two drives that alternate (`cd /a/…`, `cd /b/…`, `cd /a/…`), as on one
  drive, it asks at the seventeenth move. New in this version: 0.2.1 had no ceiling and did not follow these moves.
- A `cd` that does not stay is still followed in these cases: at the start of a command not given to bash by name, a
  subshell, a pipe, a group in braces or a list sent to the background (for example `(cd build) && rm -rf *` or
  `{ cd x; } & rm -rf *`); and PowerShell's `Start-Job { cd … }`. A critical delete after it can pass with no card, as in
  0.2.1 (measured by the checker). The same inside `bash -s <<EOF` (its text is not read with the rule of bash), after
  `CDPATH=…` (a `cd` to a relative name can land in another folder), after `pushd -n` (it does not change folder) and for a
  group in braces with a redirection before the pipe (`{ cd x && make; } 2>&1 | tee log`): as in 0.2.1 (measured).
- The price of reading both cases: a `cd` that really does not stay, but would fall in a critical folder if it stayed, still
  asks when the command is honest, as in 0.2.1 (for example `bash -c "cd src; cd .. | true; rm -rf *"` or `bash -c "cd src;
  (cd .. && make); rm -rf *"`, where bash deletes inside `src`). Measured on the 368 forms of the reviews: 12 such cards (10 on
  Windows) that the previous test build did not show, all of them also in 0.2.1; none on the 20 typical commands, the 12
  common ones, 14 Linux and 13 phone commands.
- Four cards that bash does not need are new compared with 0.2.1, among them: the check reads a `}` after a backslash both ways, also as closing `${`, so an `&`
  after it can look like a background: `bash -c 'cd /d/work/build && echo ${x/\}/&}; rm -rf *'` asks naming the project, while
  bash deletes inside `build`; and after an `eval` a variable keeps the values of both readings: `cd src; eval 'echo ${x/\}/&}
  cd ..; X=$PWD'; rm -rf "$X"` asks naming the project, while bash deletes `src` (measured). On Windows, inside `bash -c "…"`,
  a quote written `\"` keeps its backslash in the path, which then reads as a network path: `bash -c "X=/k/data/out; echo
  \${x/a/&}; rm -rf \"\$X\"/*"` asks naming the top-level folder `\\k\data\out`, while bash deletes inside `K:\data\out`;
  0.2.1 already asked the same for the form with the path written out (`rm -rf \"/k/data/out\"/*`), and the new one asks only
  with an `&` inside `${…}` (measured). And inside bash (off Windows, or in a
  command given to bash with `bash -c` on Windows) more than eight `cd` that may or may not stay in one command (for example
  nine `(cd x && npm i)` in a row, then `rm -rf dist`) ask instead of being followed, also when honest; at the first level of a
  Windows command they are not read this way (cmd has no subshells) and do not ask.
- The price of the ceiling of 300 readings: an honest command that would need more asks «too nested». Eight `(cd x && npm i)`
  with eight more inside a `bash -c` (also seven and seven, five and five, three levels of three or of four), eight `(cd x &&
  …)` and one `$(…)`, seven and two, six and four, 300 `$(…)` in one command (150 inside a `bash -c`), and on Windows a `cd` to
  another drive without `/d` with 100 `$(…)`. Measured on 13 such commands on Windows, Linux, Android and macOS: 11 ask on
  Windows and 10 on the others, where the previous test build asked for none (and took seconds for the first one); none of
  the 20 typical commands, the 12 common ones, 14 Linux, 13 phone and 15 macOS commands, and none of the 18,000 random commands
  of the reviewer.
- The price of the ceiling of 10,000 units of work: an honest command with a lot of work asks «too nested». Eight `(cd x &&
  …)` followed by `rm -rf dist/ build/` (two targets with a slash, read in 256 cases), four and four `(cd x && …)` with `rm -rf
  dist/ build/` inside a `bash -c`, a monorepo cleanup with eight `(cd packages/x && npm ci)` and a `for` over 8 to 16 packages
  with two to six folders each, a `for` of 16 values with 42 folders each written with a slash, one `rm -rf` of 700 folders with a slash (3,500
  without), on Windows `rd /s /q` of 700 folders or `Remove-Item` of 700 folders. Measured on 23 such commands on Windows,
  Linux, Android and macOS: 12 ask on Windows and 10 on the others, where the previous test build asked for none (and took
  seconds for the monorepo ones); eight `(cd x && …)` with `rm -rf dist/`, with six folders without a slash, or with a `for` of
  16 values and six folders without `cd`, still pass. None of the 20 typical commands, the 12 common ones, 14 Linux, 13 phone
  and 15 macOS commands, and none of the 23,272 random commands of the reviewers, asks for this.
- The price of the limit of 4 MiB on what the variables of a command may add: on Linux, Android and macOS an honest command
  that sets a PATH of 16,384 characters or more in several subshells (eight in the case we measured) can reach it, and then
  gets one card more («too complex to read before it runs»).
- Three cases are not followed, as in 0.2.1 (measured): a `)` in quotes inside `$( … )` hides the commands after it (`bash -c
  'x=$(echo ")"); rm -rf *'`), a `cd` inside a function (`function f { cd ..; }; cd src; f; rm -rf *`), and a `cd` that fails
  (`cd nonesiste; rm -rf *`: bash stays where it was). A critical delete after them can pass with no card.
- An `&` right after `\;` or after a backslash at the end of a line is not seen as a background, as in 0.2.1 (measured): in
  `bash -c "cd /d/work/build && find . -exec ls {} \;& rm -rf *"` the `cd` goes to the background and `rm -rf *` deletes the
  project, with no card.
- Inside WSL `~` is the Linux home: `wsl sh -c "rm -rf ~"` asks naming your Windows home, and `wsl ~ bash -c "rm -rf *"`
  (which starts in the Linux home) passes with no card, as in 0.2.1 (measured, on the text of the command only).
- An example file (such as `.env.example`) that holds a real key, read by a relative name after a `cd` or `pushd` to another
  folder, is judged from the folder of the session: in Full access and Workspace write it passes with no card, as in 0.2.1
  (measured by the checker). The same file named with its full path asks.
- In Full access, a command that moves into your home without `cd`, `pushd` or `Set-Location` (a variable set in the same
  command, `cd..` written together, `git -C`, `start /d`, `Start-Process -WorkingDirectory`, `env -C`, or `cd C:%HOMEPATH%`)
  and then reads a credential file by a relative name is judged from the folder of the session, as in 0.2.1.
- In Full access a credential file of your home can still be read with no card after a bare drive letter followed by a
  relative path or a `cd` with no drive, after `cd/d` with no space, after `start /d`, or after moving with a PowerShell
  variable.
- A `cd` to a folder written with a wildcard (`cd C:\Users\you\*`, `cd C:\Users\you\Doc*`) is not followed: a read after it
  is judged from the folder the command was in before, as in 0.2.1.
- A folder blocked for a device can still be read, at every access level, by a command that first moves next to it and then
  names it with a relative path (for example `cd ..` then `type blocked\file`).
- A command that first moves into the folder above a folder blocked for a device and then reads inside it is not refused
  (as in 0.2.0 and 0.2.1).
- In Full access `git clean -fdx`, which also deletes ignored files such as `.env`, passes with no card, and so does a change
  to an `.env.example` file by the file tools (`robocopy /MIR` onto the project or the home is seen as a critical delete).
- Known limits on Windows: a drive letter that is an alias of a folder and a project opened through this computer's own
  network path are not always recognised as the protected place. A path written relative to a drive's current folder is read
  from the folder of the session and from the top of that drive, not from a folder an earlier command moved to.
- Known limits on Windows: a protected path written through an unusual alias (a file:// address, a prefix glued to the path,
  a variable other than the home ones, an NTFS stream on a folder, a Git Bash special folder) is not always recognised.
- A path that names the disk by its volume identifier, by this computer's network address, or with slashes doubled after
  this computer's name is not always recognised as the protected place: in Full access a credential file can be read or
  written with no card, a critical delete can go unseen, and a folder blocked for a device can be read (as in 0.2.1).
- In Workspace write, reading an ordinary file of the project written in the long form with doubled slashes
  (`\\?\C:\\…\\notes.txt`) now shows one card, "outside the working folder", where it showed none. A path in
  the long form is never read as inside the project: the long form without doubled slashes already asked the same way, and
  joining the slashes is what makes a credential written that way ask. Full access shows no card, On request its usual one;
  the same file written the normal way does not change.
- In Full access, the home written as its drive and its path with a slash between them, or with the system drive in place of
  the home drive, is not read as the home (as in 0.2.1).
- In Full access these still pass with no card: the home, or a folder above it, written with a dot right after its name;
  quotes around the folder part only of a path; and, for a critical delete, a backtick or a backslash in the middle of the
  name.
- A drive-less path that is spelled like a protected one may ask or be refused even when it points to another disk: a command
  is also read on the disk of TALOS, on the disk of your home and on every disk it names; the file tools read it on the disk
  of the project and on the disk of TALOS.
- With WSL installed and «Automatic», a command whose program also exists in Linux runs there, where the same path means
  another place: the card can show for a file that command would not have reached.
## desktop-v0.2.2 — 2026-11-15

### Security

- **The tools of connectors (MCP servers), plugins and Tool Forge now ask before they run.** From 0.1.0 to 0.2.1 they ran
  without a question in every permission mode, «Read only» included. Now they ask each time you use them, also in
  «Writes to the project», where writing in the project does not ask, until you choose «For this tool in this session»,
  which stops the question for that tool of that connector, plugin or Tool Forge until the conversation ends or TALOS
  restarts; another tool, or the same tool of another
  connector or plugin, asks on its own. The question can come back for a tool you already allowed when your data could
  leave the PC: for example after the assistant has run a command or written a file in the same answer. «Full access» does
  not ask, as for the other tools; Plan mode does not offer them.

- **In «Research only» these tools are now refused, without a question.** In 0.2.1 they ran there too; «Research only»
  lets the assistant search and read, not use the tools of connectors, plugins or Tool Forge.

- **In «Read only» these tools ask each time, and only for that once.** From 0.1.0 to 0.2.1 «Read only» did not stop
  them. The question says that the tool can change things outside your PC, and offers only «Allow once» and «Deny». A
  tool that its connector declares as read-only runs without asking: in «Read only» TALOS trusts what the connector says
  about its own tools, unless the connector also declares that tool as destructive: then it asks. A connector that writes
  «read-only» or «destructive» as anything other than a plain yes or no breaks the connector standard: TALOS does not
  connect to it and offers none of its tools, so no question appears, and the chat says that the connector did not start.
  The core of TALOS asks for such a tool too, for a program built on it that does not check the standard. If the connector
  later says something different about that tool, TALOS asks again for the rest of the conversation, until TALOS restarts.

- **If you say no to one of these tools, the assistant cannot ask again for the same request in that answer**, in every
  permission mode: the same tool with the same details gets your no at once, and the assistant is told that you already
  said no. The same details written in another order count as the same request. With other details it asks again, and
  if you write to the assistant or answer one of its questions after your no, the same request asks you again. A no that
  does not come from you (a rule or an automatic answer) does not count as yours: the assistant is told who refused.

- **«Allow all» never includes these questions**: each one is answered on its own card.

- **The card names the tool once, in words you can read** («create issue», not «create_issue»), and the note near the
  buttons says what each yes is worth: «Allow once» this call only, «For this tool» the whole session. When your private
  data could leave the PC, the card says it first, in a red box.

- **On the phone these questions show neither the connector nor the tool yet**, and they offer only «Allow once» and
  «Deny». To allow a tool for the whole session, answer on the PC.

### Known limits (connectors, plugins, Tool Forge)

- In «Read only» a connector that declares one of its tools as read-only, and then changes things with it, runs it
  without a question: TALOS cannot check what the connector really does.

- A yes «For this tool in this session» also counts for the agents this conversation starts, even in another folder, for
  a connector there with the same name (it still needs your trust for that folder).
- A plugin check that runs before each tool cannot stop these tools: it stops only the actions that change your files
  and your data in TALOS (as from 0.1.0).
- The TALOS command line (talos-cli 0.1.0 to 0.6.14) has the same gap; this update of the desktop app does not change it.

### Fixed

- **On the card of a call written as text, a very long field name now wraps and its value is always visible.** Up to
  0.2.1 a name of a few hundred characters pushed its value off the card, so you could not see what the call would do.
- **The card of a connector, plugin or Tool Forge tool now shows what the call sends.** Each argument is a row, name and
  value, with the same layout as above. TALOS hides a field named like a secret (a key, a token, a password, at any
  depth) and a value shaped like a key before the card shows it, and cuts a long value with «…»; the card then says how
  many values were cut. Two long names that start the same stay two rows: the second gets a number after it, «(2)».
  The tool still receives every argument whole. On the phone the card does not show them yet.
- **That card shows every argument the call sends, hides more secrets, and never makes TALOS wait.** Before, a
  call whose arguments were a list, a text or a number showed a card with no rows, an invisible character could make two
  names look the same, some secrets stayed readable (a name like `githubtoken`, a cookie, a key with no end line), and a
  hostile connector could keep TALOS busy for more than a second or send a card of megabytes; now that argument is one
  row, the invisible character is shown as `\u200b`, those secrets are hidden while names such as `token_limit`,
  `password_hint` or `clear_cookies: true` stay readable, the card is ready in a few milliseconds and never passes 24,000
  characters. A secret in a JSON text or between escaped quotes, a name like `DB_PASSWORD_2`, a field named `pass` and
  `secrets` written with spaces stay a known limit, fixed in 0.2.3.
- **The tool row and the terminal hide the same secrets as the card.** Before, the row of a connector tool in the
  conversation showed `password`, `api_key` or a password inside an object in clear in its detail, also while the call was
  still arriving, while the card above it hid them; now the row hides them while the call arrives, while the tool runs,
  when it is over and after a reload. Before, the terminal printed those values on the tool row under its card; now it
  hides them in the row as it is written and in the finished row. Before, the card written as text showed a secret inside
  an object or a list in clear; now it hides it like the other card, at any depth. A row with no name now says «value».
  The tool still receives every argument whole.
- **While a call arrives, a value of a JSON argument that is not complete is never shown, and two commands in one turn hide their secrets.**
  Before, while the arguments of a call were still arriving, the tool row on the page and in the terminal showed the first
  part of a value: most of a GitHub token, an access key or the password in a web address could be read before the card
  hid it. Now a value of a JSON argument still arriving reads «…» until it is complete, then the row shows it with its secrets hidden; once
  the call has arrived the row shows every value as before. Before, with two commands in the same turn, the activity group
  showed the commands with their passwords in its rows, in its heading while a command ran and in the summary; now it
  hides them like the row. Before, an invisible character inside a name such as `db_password` let the terminal
  show its value; now it is hidden. Very large arguments (over a million characters or ten thousand names and values) end with «…»
  on the row and inside a value of the card written as text, instead of keeping the page busy for seconds; a value cut
  there is never shown in part. The tool still receives every argument whole.
- **When you already said no to a call of a connector, plugin or Tool Forge tool in this turn, its row now says so.** Before, when the model repeated
  the same call after your no, TALOS did not ask you again, as it should, but the tool row said «The tool rejected the
  request.», as if the tool had refused. Now it says «You had already said no to this same request in this turn, so you
  were not asked again.»

### Known limits of 0.2.2
- **An empty variable in front of a slash** — when the variable is empty or not set, `rm -rf "$EMPTY"/*` is not recognised as a critical deletion. With Full access it runs without asking, as in 0.2.1, and Bash reads it as `rm -rf /*`. 0.2.3 asks for the card here. Until then, do not leave Full access on for commands built from variables you have not set yourself.
- **Some secret shapes on the connector card** — 0.2.2 shows the connector's arguments on the card for the first time, with secrets masked. These four shapes are not recognised yet:
  - secrets inside escaped quotes in JSON text;
  - names with a number after the secret word, such as `DB_PASSWORD_2`;
  - the short name `pass`;
  - a `secrets` object written with spaces.

  The model and the tool still receive the real values; only what the card shows is affected. 0.2.3 masks them, with a test bench of hostile texts.
- **Two places that still show a connector's arguments unmasked, as in 0.2.1** — the phone's copy of the conversation page shows the tool row without the masks of the card, and the suggestion offered after a turn (for example «explain this command») can put an argument, unmasked, into the suggested message. Read the suggested message before you send it. Both were already so in 0.2.1; 0.2.3 puts them behind the same masks.
- **A less common bash quoting form** — when a command uses one of bash's less common quoting forms in an unusual way, the permission check can lose track of where the quotes end, and a critical deletion later in the same command is not recognised. With Full access it runs without asking, as in 0.2.1. A later release asks for the card whenever the check cannot read the quoting. Until then, do not leave Full access on for commands you have not read yourself, especially commands that mix unusual quoting with a deletion.
- **More places that can still show a connector's secret values, as in 0.2.1** — the masks recognise a secret field when its name ends with a secret word (`db_password`, `api_key`). A name where the secret word sits elsewhere, such as `password_confirmation` or `apiKeyValue`, is still shown in clear on the card and on the tool row. The same happens in the terminal row when the arguments arrive as a list, in the Processes column, and while arguments written inside a code fence are still arriving. A very large argument can also slow the tool row for about a fifth of a second when the call ends. All of these were already so in 0.2.1, where the tool row showed every argument unmasked. A later release reads secret words anywhere in a field name. Until then, prefer connectors that read secrets from their own settings rather than receiving them as arguments, and do not share your screen while a connector call carries a secret.
- **Some commands with many wildcards can hold the permission check for a few seconds, as in 0.2.1.** When a command removes files using a long pattern with many `*` or `?` characters, TALOS can take a few seconds to decide whether to ask you, and the chat waits meanwhile. Nothing runs before the decision. This was already so in 0.2.1. A later release makes this check fast in every case. Until then, prefer a short pattern or a list of names over one long pattern.
- **Computer use can look at a window of yours that comes to the front, as in 0.2.1** — while computer use works, it reads the window on top of the screen (or the top window of the app it was asked to use), not a window picked once at the start. What it sees there, including a screenshot, is sent to the model. If one of your windows comes to the front during a task, TALOS can read it and send it to the model. Before acting in an app that is not part of the task, it still asks you with a card. It does not ask when your window belongs to the same app as the task, or to an app you gave "Always allow". Moving the mouse or typing does not stop the task. A later release locks the task to the window chosen at the start, asks again if the window changes, and stops when you use the mouse or keyboard. Until then, do not use the PC while computer use is working, and do not give "Always allow" to an app where you keep windows of your own.
- **Deleting an important folder may not ask on macOS and on Android, as in 0.2.1.** On macOS the permission check can miss an important folder when its name is written with different capital letters, with an accented letter in the other Unicode form, or with `ß` in place of `SS`. On Android the same can happen with capital letters in the phone's shared storage. In these cases the deletion can run without asking. This was already so in 0.2.1. A later release asks for the card in these cases. Until then, do not use Full access for deletion commands you did not write yourself.
- **On any system, some very long commands can hide a deletion from the check, as in 0.2.1.** In these cases the deletion can run without asking. This was already so in 0.2.1. A later release asks for the card in these cases. Until then, do not use Full access for deletion commands you did not write yourself.
- **The automatic tests in the source code can reach the system keyring used by the installed app, as in 0.2.1.** This concerns only people who run those tests from the source; using the app does not run them. A later release keeps the tests apart from the app's keyring. Until then, do not run the source tests on a PC where the installed TALOS keeps your keys.
- **Some secret values placed in a list under certain field names can still show in clear on the permission card and on the tool row, as in 0.2.1.** The model and the tool receive the same values as before; only what you see is affected. A later release hides them. Until then, keep a connector's keys and tokens in that connector's own settings, rather than having the model pass them in the chat.

## desktop-v0.2.1 — 2026-11-10

### Fixed

- **Collapsible sections in replies.** When the model wrote a section to open and close (`<details>` with a `<summary>`
  title), the chat showed the raw tags as text. It is now a block you open with a click, Enter or Space; the title follows
  the chat text and Markdown works inside. While the answer arrives the block stays open, so you see the text as it comes,
  and no tag ever shows half written. A section with nothing inside is a plain title line, with nothing to open. Only these
  two tags become a block: any other HTML the model writes stays text, and «Copy» still copies the reply exactly as written.

### Known limits

- The phone app still shows these sections as text.

## desktop-v0.2.0 — 2026-11-09

### Added

- **Long code stays easy to copy and save.** In the chat, the bar of a code block (language, Copy and «⋯») stays pinned at the
  top while you scroll through the code, and leaves with the block. «⋯», or a right-click on the bar, downloads the code as a
  file of its language, as Markdown or as plain text, named after the file the model wrote in the block (otherwise
  `talos-<language>-<date>`), and collapses a block longer than 40 lines. Copy and «⋯» wait until the block has fully arrived.
- **Live blocks in replies.** The model can answer with interactive blocks (choices, tables, charts, comparisons, sliders,
  metrics, diagrams) that you use in the chat, open on the side or full screen, save to the Library with versions, and export
  as CSV, image or text from their «⋯» menu or a right-click. On by default; «Live blocks in replies» in Settings turns them off.
- **Computer use (Preview).** When you turn it on, the model can see and use apps and the browser on this PC: a TALOS cursor
  shows where it clicks, the window it watches gets a border, and a small bubble says what it is doing. It asks before steps
  that change things and remembers the places you allow. See Known limits.
- **A side chat.** Ask a question about the conversation while TALOS works: it reads the chat, writes nothing to it, does not
  interrupt the turn and is not saved. It shows the estimated cost in dollars when the model's price is known.
- **Change TALOS settings from the chat.** Ask the model, or type `/settings`: every change shows a card with what changes and
  why, a line with Undo, a mark in Settings and a notification. The model hears about the changes you make yourself, and a
  change pushed by a suspicious reason is shown in a danger box.
- **A notification centre on the PC.** «To do» and «All» list cards waiting for you, finished chats, automations and changes,
  shared with your paired devices: what you mark as seen on one is seen everywhere.
- **Deep research.** Start it with «New research» at the top of the Deep research section, or ask the model for one, and
  choose how deep it goes; when the model proposes one, you get a card where you can edit the question and see the depth and
  estimated cost.
- **A list of steps above the live row.** The model can keep a short plan of the turn; the chat shows the current step with its
  seconds, and a revised plan replaces the old one, which folds into a row.
- **Allow all.** With two or more requests waiting, a bar above the composer lists them all in full and allows them in one press.
- **Trust this folder?** TALOS asks once when you open a new folder. After a No the conversation works as Asks first and the
  folder's instructions, hooks and connected tools stay off; you can trust it later from the permissions menu.
- **Stop the chat and its agents together.** With sub-agents at work, Stop asks whether to stop everything or only the chat;
  stopping one agent from the Agents tab stops everything it started.
- **A Resume button** lights up when a turn stopped, failed or was interrupted, and picks up where it left off. After a Stop
  your next message is a new request, and the stop note offers «Pick up where you left off».
- **Fast mode on the ChatGPT plan.** A switch in the reasoning menu asks for faster answers on the models that offer it, one
  conversation at a time, off by default.
- **«Continue now with…» on the ChatGPT plan limit card**, to go on with another model at once.
- **A Board kanban.** The Board switches between Table and Kanban: running, waiting for you, to resume, done.
- **A sky view for New session (Beta).** In Settings → Chat, «How New session opens» can show your projects, sessions, agents
  and automations as a sky; the window stays the default.
- **The model can look at images and open your local dev servers.** It views an image file in the project (shown as a
  thumbnail in its row) and opens a dev server of the conversation in the Browser tab you see; a «Server ready» row and a
  «Local servers» strip tell you when one starts.
- **Local models from the chat.** The model can open, switch and free local models; TALOS shows the measured speed of a model
  on this PC, says when the graphics card is still busy or a model is still loading, and Stop cancels a first load.
- **Images on local models that can see**, with a clear message when the model in use cannot.
- **Conversation memory for local models.** A local conversation picks up where it was without reading everything again; set
  its disk space in Settings → Models (8 GB by default, 0 turns it off).
- **Keep the PC awake.** The PC does not go to sleep while TALOS works (Settings → Tools and permissions: never, while working,
  always).
- **Report a problem…** in the window menu: a window to describe it, with the app version and diagnostics, that warns you when
  your text looks like a key or a folder path.
- **Reply and dictation language.** TALOS replies in the language you write or speak in; a setting (Automatic by default)
  fixes one, and dictation follows it.
- **The model answers questions about TALOS from the guide** shipped with this version.
- **Pinned chats** are kept on the PC and seen from every device; starred and recent models in the model picker too (F toggles
  the star).
- **A side-by-side preview** for question options that carry one.
- **The default for where commands run**, for new conversations, in Settings → Tools.
- **Updates** is a settings section of its own in the installed app.
- **Paired devices can do more with this PC:** the Git tab, research, the Library, the conversation goal and the context
  engine settings work from a device, which can also see and mark the PC notifications.

### Changed

- **The chat never waits for a summary.** Compaction writes a quick summary at once and improves it with the model at the end
  of the turn; the line says who wrote it and why. You can choose the model that writes summaries and the one that stands in
  when it fails, and each summary's cost shows in the Context tab and in the session's spend.
- **A calm Context panel.** While automatic compaction is on, the panel and the chat no longer warn about the threshold: one
  line says the conversation compacts by itself. When an automatic summary fails, it says what to do. «Compact now» never opens
  the Context Manager window, and `/compact` typed in the composer compacts at once.
- **The model no longer stops «because the context is full»**, since TALOS compacts by itself.
- **The model finishes the job more often.** A turn that ends on a failing test or command is reopened once; an answer cut by
  the output limit is retried with a changed request; a tool call lost in a dropped stream or in blank space is sent again.
- **A tool call written as text** by a model is no longer run on its own: it never ends the turn, and on local models it runs
  only with your yes, from a card.
- **Full access no longer shows cards for control files, `.git`, project secrets or network paths.** Deleting the whole project
  or a folder above it still asks in every mode, and in Full access deleting a top-level folder such as `C:\Users` asks too.
- **The Browser page is no longer sent with every message.** The model reads the open page when it needs it, so each message
  costs up to about 5,000 tokens less.
- **The ChatGPT plan is faster to start each step** (an open connection sends only what is new), retries a stream that drops,
  and renews the sign-in in the middle of a turn, with «Sign in and resume» when that is not enough.
- **The prompt cache is used more**, and the Context tab says when the provider's cache started over, and why.
- **Local models load without a second copy in RAM** by default, and a local model's window grows by itself before TALOS
  summarises.
- **A redesigned right panel, Context Manager and New session window.** Tabs for Agents, Processes, Files, Git and Context with
  counts; the Context Manager has an index on the left; New session has one field to search folders by name or paste a path.
- **Attachments up to 100 MB.** Files attached to a chat are kept in TALOS's data, not in the project or git; the picker takes
  many files at once and says how many stayed out; an unsent draft and its attachments survive a reload.
- **A cleaner look.** One header and search row for every section, a tidier sidebar with pop-up menus when closed, an icon for
  every meaning, a lighter animated background (on by default), live rows that count seconds, the person's question pinned at
  the top while its answer is read, and «Thinking · topic · 12 s» while the model reasons.
- **A No on a card reads «You said no»**, in grey, and the model takes it as your choice, not as a failure to retry.
- **The folder chooser reaches every disk**, and the installed app starts with no project instead of its own folder.
- **English state labels say «In progress»**, and the remaining server messages speak the interface language.

### Fixed

- **Switching chats never waits for a long history**; the Context tab says it is reading, with seconds.
- **Reloading reopens the right chat**, with its draft, photo and attachments.
- **A new chat is named after what you wrote**, or after the image when you sent only an image.
- **A refused model answer gets its own card** with one way forward, survives a reload and keeps its images; an old photo no
  longer breaks a chat on a model without vision.
- **«Send as attachment» keeps your text** when the send fails, and is offered only for your own message.
- **The Files tab no longer flickers** when files change on disk, and numbers in file names sort naturally.
- **The Processes tab no longer shows a client's port as a listening server on Windows**, and always shows a real one.
- **Notifications:** one «Finished» per chat, a deleted conversation opens nothing, and a burst of notices redraws once.
- **«N files edited» counts files, not calls**, and a new file counts its real lines.
- **A server that cannot start says why** instead of staying silent, and a child process that cannot start no longer takes it
  down.
- **Stop always ends as stopped**, never as an internal error, also during a delegation that waits for a permission.
- **Undo never reverts a file someone else changed during the turn**, and the turn snapshot no longer slows the start of a turn.
- **Model names and labels**: a local model keeps the name from its catalogue (dots included), the chip shows the catalogue name,
  and the model picker opens on the model in use.
- **Report PDFs no longer produce blank pages.**
- **Editing a file whose only difference is Windows line endings works**, and the file keeps its own line endings.
- **The computer use settings card** keeps its place, with the Preview badge by its title, and a delegation card shows the
  model's short name whole next to «Failed».
- **No network** is said in plain words in the model picker and status bar, which recover by themselves; a window that lost
  access says so at once, with the way back in.
- **A model that thinks and then stops without answering is asked to continue from its reasoning** before TALOS retries or
  reports an empty answer.
- **A context window that fills up during a reply is recognised** also when OpenRouter reports it inside the stream, and a
  continuation that no longer fits is sent again once without the carried-over reasoning instead of failing.
- **The phone's file list shows only files that were really written**, so a failed edit is no longer listed.
- **Your messages keep their line breaks.** A message written on several lines showed as one line in your bubble.
- **The message box hint belongs to the open conversation.** After you switched conversations, the box could show the
  suggestion left by the conversation you came from.

### Security

- **Every TALOS server needs its token.** The window enters with a one-time ticket, so a program on the PC without TALOS's
  ticket cannot answer a card, raise permissions or run a command through TALOS.
- **A local page shown in TALOS runs apart from TALOS**, cannot open windows or frame other local servers.
- **Git reads are safer:** automatic reads no longer run commands set in a copied folder's configuration, and the Git key
  lookup no longer sees the whole server environment.
- **Secrets stay hidden** in more forms: prefixed key names, Z.AI keys, whole PEM blocks, passwords and tokens in addresses,
  and secret parameters of a page the model reads.
- **The sign-in command and key folders ask** in every shell spelling, and a blocked folder holds in every form of its path.
- **Files outside the chat folder** open, download or go to a device only when that chat wrote them.
- **The OpenRouter key goes only to the address you chose.**
- **A folder blocked for a paired device stays closed** to its files, goal and delegations; unblocking it always asks.
- **TALOS control files are guarded under every spelling of their path (write tools).** Outside Full access, writing the
  agent rules, hooks or settings files through another form of the path shows the control file card, and creating a
  document or exporting from the library no longer writes them.
- **Control files and secrets follow the permission level you set now**, also when you lower it during a turn; outside Full
  access, a library export no longer writes credential files.

### Known limits

- **Computer use is a Preview, and it is off by default.** You turn it on yourself in Settings → Agent tools and
  permissions («Computer use», marked Preview). This version does not have the Esc key brake yet, nor the protection of
  password fields: to stop it, use the Stop button.
- **In Full access the model can change the computer use settings without a card.** This is a choice, as in Claude Code
  and Codex: in Full access TALOS writes files and runs commands without asking you anything.
- **Outside Full access, a command can change the computer use settings without TALOS noticing.** A shell command that
  names these settings gets no card of its own: in Asks first every command already asks you, but in Writes to the
  project, the default, a command can reach them without asking, for example when it doesn't spell their full path.
  TALOS does not check these settings around a command and does not tell you when one changes them. A changed list of
  always-allowed places counts at once; a change that turns computer use on counts the next time TALOS starts.
- **If a model writes a tool call as plain text instead of making a real call, TALOS never runs it.** Sometimes TALOS
  asks the model to retry on its own; in some shapes (several calls in a row, or an example in a code block before the
  real call) the call stays on screen as text, and you need to ask the model to try again.
- **Right after TALOS starts, a branch can open without the earlier conversation.** A branch made with Retry or Edit and
  resend can open before the conversation list has loaded; it then shows only its own messages, without the earlier
  conversation.
- **In a narrow window, Open on the side opens the right panel over the chat.** After Close the panel stays open; close
  it by hand.
- **If another device stops and deletes a chat while this computer is offline, the chat stays on screen as if it
  were still working once the network is back.** The bar switches between "Connected again" and "Connection lost"
  and does not stop by itself. This was already in v0.1.38; it will be fixed after the release.
- **An option in an interactive block is written by the model.** If it contains a command, such as /settings, clicking
  it does not run it: it is sent as a message. The model can still answer by proposing that change, for example a card
  from Asks first to Full access. Nothing changes until you press Apply; Not now leaves everything as it is.
- **A branch made with Retry or Edit and resend can show the earlier conversation again each time you send a message
  in it.** The saved conversation is correct: the duplicates are only on screen. This was already in v0.1.38; it will
  be fixed after the release.
- **With LM Studio models, TALOS does not yet know how much text the model can hold.** With a small-window model it
  does not warn you first or summarize the conversation in time: the model refuses the request or cuts it short. This
  was already in v0.1.38; it will be fixed after the release.
- After "Retry" in a branch, the model picker can show the earlier model while replies come from the current one;
  picking that model again does not switch to it.
- **Interactive blocks in an older TALOS.** If a chat answered with this version is opened in an older TALOS, an
  interactive block can show as unanswered there, and clicking it sends a second answer.

## desktop-v0.1.38 — 2026-10-25

### Fixed

- **Attachments work again in the installed app.** Adding a file to a conversation, from the window or from a paired device,
  failed with «could not copy the file into the attachments folder»: the installer shipped the small program that saves
  attachments without the fingerprint TALOS checks before running it, so every attachment was refused, and the attempt to
  rebuild it could open a second TALOS window. The fingerprint now ships with the program, and the package is not built
  without it. Images sent to the model were not affected.

## desktop-v0.1.37 — 2026-10-25

### Added

- **Send a file from the PC to a device.** A file in the conversation has «Send to <device>» in its «⋯» menu and on right-click,
  and the model can do the same with a card you confirm (no card in Full access). The file card then says whether it was sent,
  is downloading, was downloaded, or changed on the PC before the download; a device that is offline gets the file when it
  connects again. Files up to 25 MB. A file the device already downloaded and that then changed stays «Downloaded», with «Send
  the new version» in its menu. When a send fails, the row says why in plain words; the technical text is under «Technical
  details».
- **Devices can work in folders of this PC.** A device asks once for a folder; you allow it from a card, and you can revoke it
  in Settings › Connected devices or from the chat. The model can list, allow and revoke folders too, always behind a card.
- **Turn remote control on or off from the chat.** Ask TALOS, or use the card it shows; the pairing QR can be shown in the chat.
- **The permission card from a device appears at once.** The PC learns of a new request the moment it is made, instead of
  checking every few seconds. After «Allow», a short line confirms it for a few seconds, with «Manage» or «Open», and stays
  above the next card when more requests are waiting.
- **Retry and Edit and resend keep both answers.** They start a branch instead of cutting the conversation: arrows on the point
  where the branches split let you go back and forth, and the branch tree shows them all.
- **A reasoning pill in the composer.** It shows the level chosen for the model («Auto» when none) and changes it in one click.
- **Artifacts have versions.** The model updates the same artifact instead of making a new one, and each card says which
  version it shows («v2 of 3»).
- **Recent conversations that ended with an error say «To resume»**, not «failed»: the last turn does not judge the whole chat.
- **A device can attach files and images to a conversation on this PC.** From the paired phone or tablet, a file goes into the
  conversation's folder, in pieces, and an image goes to the model as the window sends it, even before the conversation starts.
  A transfer pauses when the connection drops and resumes where it stopped, also after the PC restarts; a reply lost on the way
  never makes a second copy; a draft removed on the device stops its upload and frees its place on the PC at once; and when the
  PC is busy with other transfers from the same device, the device waits for a free place instead of failing.

### Changed

- **When the model says the conversation is too long, TALOS shortens it by what the model asked, and pays only when that helps.**
  It reads how many tokens the provider counted and its limit when the error says so, and aims for that. It first shortens what
  costs nothing (long tool output, old long messages, old images); it pays for a summary only if a summary can bring the
  conversation under the limit, at most once per turn; otherwise it shortens without a summary. It tries up to three times, each
  time lighter, never sends the same request twice, and never uses a summary that came back longer. If your newest message is
  what does not fit, it says so and offers to send it as an attachment, without paying for anything. When the model's numbers
  show that even the shortest version cannot fit, it stops at the first refusal and says the model's window is too small,
  instead of replacing the conversation with an index and sending it again to be refused. The provider's numbers now reach
  this step for every provider (before, the connection layer dropped them and TALOS fell back to fixed percentages). It says
  the window is too small only when even a summary written without the model cannot fit, and a summary paid in a turn that
  then fails is kept, so the next turn does not pay for it again. Your message is judged against the model's real window with
  room for the answer, and the numbers are said as the model counts them; code or data the model counts heavier in older
  messages no longer makes a message that fits look too large. When the model states its window while refusing, TALOS remembers
  it for the rest of the session: the next requests are sized to it, and «Send as attachment» goes at once instead of sending
  the refused message again. It remembers that window for each model, and never one smaller than a request the same model has
  already accepted in the session, so a single odd refusal no longer shrinks the session for good. Code or data that the model
  counts heavier in older messages (base64, for example) no longer makes TALOS say the window is too small when shortening those
  messages makes the request fit; when TALOS cannot be sure, the model decides, and once the model has refused the very request
  TALOS would send again, TALOS says the window is too small with the model's own numbers. All of this now works with the
  context engine too (windows of 64k and more): before, a refusal there ended the turn without shortening, numbers or memory.
  When the context engine falls back to the simple compaction turn after turn for the same reason, TALOS says so once, not every
  turn, until the engine works again. When a pasted message is what does not fit, TALOS now says so (with «Send as attachment»)
  even when the model counts some fixed part of every request that TALOS cannot see, instead of blaming the model's window; the
  message's numbers now add up, room for the answer included; and a free shortening done in a turn that then fails is undone,
  so «Nothing was summarized» stays true. With the context engine a message that was too large costs nothing on the next turn
  either: it no longer makes the engine set its archive aside and pay its summaries again, and the model and the engine see a
  short note in its place. A message sent as an attachment, or shortened once because it was too long, stays short in the
  following turns instead of coming back whole. When the model has said its window while refusing, the context engine no longer
  sends a too-long request on every turn.
- **A refused request no longer changes your conversation.** When the model refused a request as too long and TALOS shortened it
  to try again, the shortened copy could take the place of the real conversation in the session. Now only the request is
  shortened, and the conversation is kept whole.
- **TALOS stops paying for summaries that do not help.** If, after a summary, the conversation is still over the limit twice in a
  row, or three summaries were paid within three turns, automatic summaries pause and TALOS says so once; the free shortening
  steps go on. After the first case they come back on their own when the conversation has grown enough for a summary to remove
  more; after three summaries in three turns only when you change model or window, or ask for one with /compact, because a
  conversation that keeps repeating itself grows by just enough every turn. The pause survives a restart. It is said once per
  pause even when a summary prepared at the end of the previous turn arrives while you are working, and a new pause after one
  has lifted is said again. Shortening only old tool output at the end of a turn no longer reads as a summary. Every paid summary
  counts, even two in the same turn; the pause is said after the summary that caused it, and nothing is paid right after it; a
  summary that turned out useless in a turn is not paid again, identical, at its end. While summaries are paused, a conversation
  that is certainly over the model's window is shortened without the model before it is sent, instead of waiting to be refused.
- **A message is called too long only when it certainly is.** TALOS stops a new message before sending only when, with the system
  prompt and tools, it is over the model's window; between nine tenths and the full window it goes, and the model decides.
  «Send as attachment» is offered only when the attached form fits, and no copy is left behind when it does not. Chinese,
  Japanese and Korean text is counted at about one token per character, so a long message in those languages no longer reaches
  the model just to be refused. Shortening only old tool output no longer counts as a summary.
- **TALOS learns how your model counts and how long its summaries are.** It compares the model's own token count with its
  estimate, and remembers the size of the summaries it actually received in the session; it uses both to decide whether a
  summary is worth paying, instead of fixed guesses.

### Fixed

- **Model names are short everywhere.** «Resume work» on the Home showed the raw model id (for example «chatgpt:gpt-6-luna» or a
  local file's whole tag) while the sidebar showed its short name; now both show the same. Local model names are cleaner too: a
  0.6B model no longer reads as 6B, the quantisation no longer ends up inside the name, and an empty tag shows nothing.
- **Sending a file to a device: the outcome keeps the file's true path** (names with special characters, very long paths), so the
  file card can find it again.

## desktop-v0.1.36 — 2026-10-22

### Added

- **Remote control is usable.** The package now ships the iroh binding, downloaded from a pinned CI run whose attestation is
  checked (signing workflow, source branch and commit) together with its SHA-256; the licences of the Rust crates inside it
  ship next to it. Pair a device from Settings › Connected devices.

### Changed

- Everything you read says **devices**, not phones: the remote control screens, its messages and errors, the chat tools that
  list, pair and revoke devices.
- **Manual compaction works like the automatic one.** «Compact» writes a summary record over the conversation, as the
  summary prepared at the end of a turn does: your first request is kept word for word (a very long one keeps its start and
  its end), the last three requests too, and the compaction can be undone. Undoing while a compaction is still writing
  stops it instead of losing the undo.
- On the Context Engine, a manual compaction shows its progress while the engine works, and when it fails it says so with its
  reason instead of «nothing to compact».

### Fixed

- A model answer that contains the characters U+2028 or U+2029 no longer breaks the session's journal: such a session could
  not be reopened after a restart. Journals written by earlier versions read correctly again.
- A turn never waits behind a summary prepared in the background below the emergency line: the summary is used at the first
  request after it is written, and it is never paid twice. In an emergency the turn waits for it only if it still matches
  the conversation, and the wait shows its line, with **Skip**, **Stop** and the time ceiling.
- A summary that matches the conversation but is not enough on its own is kept as the starting point: only what came after
  it is summarised, instead of paying again for the whole conversation.
- **Skip** applies to the summary you skipped, not to the rest of the turn: a later summary in the same turn can be skipped
  again, and a real engine failure later in the turn is still reported.
- After **Skip**, no «fallback» line contradicts the outcome line.
- A compaction, manual or at the end of a turn, now also shortens the long results of the last exchanges, as the one inside a
  turn does: it never writes a summary larger than what it replaces, and above the threshold with nothing left to reduce it
  says so instead of «nothing to compact».
- A summary written by a separate, lighter model can no longer hold up the conversation's own key when it fails, including
  when the provider asks it to wait.
- A summary that would make the conversation longer is no longer applied inside a turn either. Images count toward the
  length, so a summary that replaces images with a few lines of text is still applied.
- A summary is paid for only when it helps: what it removes, after the summary it will write, must be at least a tenth of the
  compaction threshold. Right after you paste a long log into a short conversation, turns no longer pay for summaries that are
  thrown away or that save only a few tokens, and a small gain no longer brings the next compaction right back. When only the
  last results are long, they are shortened without a summary. Images and the tools' descriptions are counted too, so a picture
  in your first message or a model with a small window no longer throws the count off.
- An impossible token count from a provider (far above the model's window, or near zero) no longer moves the count: it no
  longer starts summaries on a short conversation, nor lets a small window fill up. Changing model starts the count afresh.
- A model whose window is smaller than TALOS's tools and the part it always keeps no longer pays for a summary on every failed
  turn: nothing is summarised, and the conversation says once that a model with a larger window is needed.
- **Stop** during a summary also stops the `git log` behind it on Windows, with everything it started, and that log no longer
  checks commit signatures.
- On a small window with many tools (an MCP server, for example) a request no longer goes out too large, to be refused first
  and summarised after: the summary happens before. The conversation's own tool count is kept across a restart.
- A summary is paid only when it removes at least a tenth of the threshold, near the window's limit too, unless the request
  would not fit at all; and a summary that arrives from the end of the previous turn is not paid for twice.
- When the provider says the conversation does not fit, a summary still on its way is waited for with **Stop**, **Skip** and
  the time ceiling, like everywhere else; before, the turn could sit silent for minutes.
- When **Compact** does not compact, it says why: the conversation is already at its minimum, or the summary would not have
  made it shorter.
- **Stop** during a summary closes its line.
- Images in a summarised stretch reach the summarizer as a short placeholder, so a text-only model can summarise it.
- Reading a very long journal line is linear again (32 MB in tens of milliseconds instead of seconds).
- DeepSeek prices name their source.

## desktop-v0.1.35 — 2026-10-21

### Security

- Remote control: the phone's diagnostics no longer carry provider secrets or paths of your PC; from the phone a session
  opens only in a folder you allowed; a session id made only of dots can no longer leave its fixed route; a refusal
  reaches the phone with its reason, cleaned.
- Trust in project scripts follows what Node and Python really load: imports reached through a link or a junction are
  resolved from the real path and followed, a linked script is pinned by its target, Python submodules and packages count,
  and link loops stop.

### Added

- **Undo the file changes of a turn**, from the computer and from the phone: a window, a card in the chat, and a tool the
  model can use to propose it — you decide.
- **Remote control, more complete.** A phone that is not connected is woken with a notification when a run fails or a
  session waits for you (never for a sub-agent); the phone sees the PC's models in its picker, can close a session on the
  PC and test an MCP server; from the chat you can list the paired phones, show the pairing QR and revoke a phone;
  `talos-relay` runs your own relay with one command; the name the phone shows for your PC can be chosen.
  **Not usable yet in this version:** remote control needs the iroh binding, which our CI builds after this release; until a
  release ships it, the Remote control page says it is not available.
- **The phone's own model as a source on the PC** (`locale-ospite`): it gets the 11 essential tools, answers in your
  language, and its context is counted exactly by the phone's engine.
- **The summary of a long conversation never blocks the chat.** While a turn waits for it, one line shows the progress and
  an estimated time, with **Skip** (go on with a summary written without the model) and **Stop**; the wait has a time
  ceiling; on a slow local engine TALOS estimates first and does not even ask for a summary that would not fit the ceiling;
  when the summarizer fails, the summary is written without the model and the row says why.
- Workflows: the overview says which budget ran out.
- A compatibility bench for llama.cpp updates (models × controls).

### Changed

- The model now knows where it is working: the prompt gives the full path of the working folder, as the file tools see it
  (`/mnt/c/...` when they run in Linux), and says whether the shell and the file tools run on Windows or in Linux (WSL2).
  The old line said «win32» even when the tools worked in Linux, and a local model went looking in `/`, `/Desktop` and
  `/workspace`. **Privacy:** that path contains your Windows user name, and it is now sent to every model, cloud providers
  included, the same way Hermes, Claude Code, pi and opencode do.
- A path that names the working folder as if it were inside itself (`/Desktop/notes` while working in Desktop) is read as
  `notes` when `/Desktop` does not exist, and the result says so. Every permission check sees the rewritten path.
- Listing a folder that does not exist now suggests up to three real names close to the one asked for.
- A local model with a small context window gets only the essential tools up front, like the phone does; the others stay one
  search away. With a 16K or 32K window, the tool definitions shrink from about 6,400 to about 4,400 tokens.
- When the model that writes conversation summaries keeps failing, TALOS no longer leaves a long conversation over the window:
  it writes the summary itself (your requests, the files, the errors and the last actions) and says so in it.
- On a local engine that serves one request at a time (the PC's llama.cpp, the phone's engine), the summary prepared at the
  end of a turn gives way to your next message at once, instead of making it wait in line.
- Providers, each aligned with its own documentation: reasoning is sent in each provider's own shape (DeepSeek, Kimi,
  MiniMax, Cerebras, Together, DeepInfra, Novita), past reasoning is kept where the provider wants it back (Z.AI, Qwen),
  prompt caching is used where it exists (xAI and the providers that document a cache key; the cache marker only where it
  is declared), the output limit never exceeds the model's declared maximum, and fields that strict providers reject are no
  longer sent. Qwen's parallel tool calls are an option, off by default.

### Fixed

- A context window that fills up, even when the provider says so in the middle of an answer, is handled as a full window:
  the conversation is compacted and continues, instead of ending with an uncertain outcome.
- The PC's local engine: compaction knows its real window (at least 64K when the machine can hold it), it serves one request
  at a time, and summaries ask for reasoning off — and «off» really switches it off.
- Reasoning that a model writes inside its answer (a `<think>` block) no longer shows up as the reply.
- /goal: the reviewer gets the real state of the repository from the server, and when it cannot reach a verdict the goal
  strip says why.
- A paused sub-agent is no longer shown as working or failed, and the conversation does not say it is waiting for it.
- The composer and the branch tree follow a change of language.
- Vertex and Mistral: «off» really turns Gemini's thinking off on Vertex, and Mistral's reasoning effort goes only to the
  models that take it.
- The sidebar header no longer clips its third button.

## desktop-v0.1.34 — 2026-10-18

### Security

- Trust in the project scripts that hooks and MCP servers run no longer relies on a timestamp taken in the same instant the
  file was being written: like git, a file changed within two seconds of being read is hashed again before it is trusted.

### Added

- An app that hosts the TALOS server (the Android app) can keep the ChatGPT plan sign-in itself and hand the server
  short-lived access tokens, so there is one sign-in and one place that renews it.

### Fixed

- Gemini: the free tier's per-minute quota is now treated as a rate limit and TALOS waits the time Google asks for, instead
  of reporting a credit problem. A model Google has retired says so, with a clear card, instead of a generic error; the
  catalog lists Gemini 3.5 Flash-Lite.
- Several tests that depended on timing or on Windows short folder names (`RUNNER~1`) are now reliable on slow machines.

## desktop-v0.1.33 — 2026-10-18

### Security

- Reading a credential in your home folder (SSH keys, cloud and package-manager tokens) now asks even in Full access, whatever
  path, drive spelling, hard link or symbolic link leads to it, and also when a glob or a nested shell (`bash -c`, `cmd //c`)
  would reach it. A project that lives inside a credential folder still reads its own files freely.
- Hooks and MCP servers are trusted together with the project scripts they run: if one of those scripts changes, the trust
  falls and the list says why. The same rule is shared with the TALOS CLI, so trust saved there stays valid.

### Added

- An MCP server that does not start is said in the conversation, once, with the reason and where to fix it (Capability ›
  Connectors), and the connector list shows the same reason. The Markdown export carries the same note.
- Background commands that outlived a server crash are adopted again: they show in Processes and can be stopped. Nothing is
  ever killed automatically.

### Changed

- The model starts each conversation with a short list of tools and finds the others when it needs them (deferred
  tools, like Hermes). The first request of a turn is about half the size it was, with the same results on our coding and
  sections benchmark; a turn that needs a less common tool takes one or two steps more.
- In Full access, creating an automation or excluding a provider no longer asks for a confirmation card. The conversation
  says what the card would have shown, and the warning stays visible with the activity row closed.
- When the same tool keeps failing, the model gets a note to change approach instead of retrying blindly; a refused
  delegation now carries a stable code.
- The Context Engine summary follows the conversation's language.

### Fixed

- The Markdown export no longer prints internal bookkeeping as «unrecognized event»: compactions read as in the chat, and
  the count of left-out internal events is at the end.
- The sandbox label and the «not found on PATH» refusal read correctly in English and Italian.
- With the interface in English, an empty chat no longer says «Nessuna sessione» in its header.

## desktop-v0.1.32 — 2026-10-17

### Fixed

- /goal reaches «done» again when a check is a command. In 0.1.31 the read-only reviewer that must fail to refute the goal
  could not run the contract command (its approval was refused), so the goal paused with «The reviewer could not reach a
  verdict» even with every check passed. The reviewer now runs the commands of the contract, exactly as confirmed (spaces at
  the edges are ignored), with the shell or the test tool, and nothing else. The same fix applies to the contract checks run
  in the conversation of a session that asks before commands.
- The Terminal no longer loses what you type right after opening it. Keystrokes typed before the shell is attached were
  dropped in silence, so a command typed at once could vanish; now they wait and are sent, in order, as soon as the shell is
  ready. If the shell that comes back is a new one, what you typed for the old one is not sent, and the Terminal says so.

## desktop-v0.1.31 — 2026-10-16

A regular release: installs of 0.1.21 and later receive it automatically. The headline is /goal: give a conversation a goal and
TALOS keeps working, turn after turn, until the checks you confirmed pass. Delegations get their own diagram, Z.AI keys go only
where you choose, and the app speaks your system's language.

### New: /goal
- Type `/goal` in the composer, or let the model propose one: TALOS writes the checks that prove the goal is reached, shows them
  on a card for you to confirm, and then keeps working on its own.
- After every turn the checks run in the session folder. A check that fails three times pauses the goal instead of looping; a
  check that cannot be verified does not use up a try.
- «Done» has to be earned: a judge must point to a file that is there now, and a read-only reviewer tries to prove the goal is
  NOT complete before it is declared done. Refuted twice, the goal pauses and says why.
- The goal strip sits above the composer and folds to one line; it opens by itself only when the goal pauses or ends. The goal
  pauses when there is no progress, when a check cannot be verified, on an error, or when you stop it, and the reason is on the
  strip.
- A conversation with nobody in front of it (an automation) never gets a goal or a question about one.

### Added
- Delegations are drawn on the Workflow diagram: the agents a conversation started, live, one request at a time with the earlier
  requests one click away; «Follow», a state filter, isolate a branch, the folder scope, the files each agent touched, and a
  replay of what the history saved. The old list view is gone.
- Z.AI asks where your key goes: GLM Coding Plan or pay-as-you-go balance, International or China. The key is sent only to the
  address you chose; a chat on Z.AI without a choice stops before sending anything and opens the choice.
- With your ChatGPT plan, TALOS reads the limits the service declares (5 hours, weekly) and waits until they reset.
- Instant compaction: the summary of a long conversation is prepared in the background before the limit, and at the limit it
  is swapped in at once instead of stopping the chat for minutes. A summary still being prepared does not hold back a request
  that fits.
- Every turn shows when it started and ended, live and in the replay.
- Two conversations with the same automatic name get a number («-2», «-3»), and older twins are numbered on screen without
  touching your files.

### Changed
- The app follows your system's language instead of always starting in Italian; the installer is in English, Italian on an Italian
  system.
- Example files (`.example`, `.sample`, `.template`) are read without asking, unless they contain something that looks like a real
  key.
- «Read INSTRUCTIONS.md and do it» now works: when you name a file in your own message and ask TALOS to follow it, its
  instructions count as your request, with the same permissions. A file named by another file, a tool result or a sub-agent
  stays data, as before.
- A question that expires no longer stops the turn.
- The Browser tab always opens a page as a web page, at your screen's pixel density.
- A terminal opened outside a conversation is created by the server, one per window.
- Writing a file that may hold keys or passwords now asks, like reading it, except in Full access; a «for this session» yes to
  read such a file does not cover writing it. Your computer's login credentials (`~/.ssh`, `.aws`, `.netrc`, `.npmrc`…) are
  never written, at any access level.

### Fixed
- When the provider says the conversation is too long, TALOS compacts and retries instead of failing; a «too many requests»
  answer is treated as traffic and waited out, not as a full conversation.
- Pressing Stop before a request leaves, or while the conversation is being prepared, ends the turn as stopped and says so.
- A new chat that cannot start keeps your text, attachments and the pending chat.
- An automation run that cannot be opened stops its session, and an end that could not be saved says so; automations retry when
  Windows briefly locks their file.
- An agent has one name everywhere; a name made only of invisible characters falls back to its task.
- Refusals in the file tree, and the refusal of a second answer to a question, say why.
- The model pill names the origin only for direct providers; a ChatGPT plan refusal sent inside the stream is read as the
  plan's refusal.
- A late system message stays in place, so the provider's prompt cache survives between turns; a settings update that changes
  nothing writes nothing.
- The permission line appears only in the main conversation.
- Doctor sentences are complete in both languages.
- Keychain faults and temporary file names in the context engine no longer collide.
- Repeated identical tool calls no longer stop the conversation.
- The context archive repairs itself when the history no longer matches, keeps only the last copy it set aside, and can export it.
- «Compact now» on the nearly-full notice starts at once.
- A passing fault of the ChatGPT plan service is retried instead of ending a sub-agent; two processes renewing the sign-in together
  no longer throw away the good session.
- A failed conversation no longer reads «Succeeded» on top of the diagram.
- A question title longer than 12 characters is shortened instead of blocking the question.
- The installed app ignores an inherited engine variable and says which engine it loaded.
- A file name with an NTFS stream (`.env::$DATA`) no longer hides a secret from the permission check.
- A program placed in the project folder (for example a `node.cmd`) can no longer start in place of the real one when an MCP
  server, an external agent or a hook starts.
- On Anthropic, Gemini and OpenAI direct, a call to a tool that does not exist is refused with the reason instead of ending the
  turn as a dropped connection.
- In an empty folder the model still knows the permission of the turn.

## desktop-v0.1.30 — 2026-10-12

A regular release: installs of 0.1.21 and later receive it automatically. Full access stops asking, sub-tasks start reliably,
and a context failure no longer stops the chat.

### Added
- A link in the chat can open in the TALOS Browser tab or in your system browser. The confirmation shows both buttons, remembers
  where you opened a trusted site, and with «Don't ask me where» stops asking. Pages that grant keys or sign you in always open
  in your system browser. Settings → Trusted sites shows and changes where each site opens.

### Changed
- Full access never asks for permission. Reading a secret file such as `.env`, writing after the model read suspicious content,
  starting a sub-agent and going past 20 sub-agents in one conversation all go ahead without a card. A per-tool «Ask» or «Deny»
  you chose yourself still applies.

### Fixed
- If the context engine fails while preparing a request, the chat goes on with the simple compaction and says so once in the
  turn, instead of stopping every turn with an error.
- With a ChatGPT plan model, sub-tasks and workflow steps no longer fail because the model filled optional fields with empty
  values.
- A sub-task can use any model TALOS can use right now: your ChatGPT plan, providers with a key, Ollama, LM Studio and the local
  engine, not only OpenRouter models.
- A project opened through a Windows short path (`C:\PROGRA~1\…`) no longer stops the server when files change.

## desktop-v0.1.29 — 2026-10-12

A regular release: installs of 0.1.21 and later receive it automatically. It brings your ChatGPT plan into TALOS.

### Added
- «Continue with ChatGPT»: sign in with your ChatGPT account in Providers → OpenAI → Configure, next to the API key, and the
  models of your ChatGPT plan appear in the model selector. Requests on those models use your plan instead of a key. The
  sign-in happens in your browser; the tokens stay in the system keyring and are renewed by themselves.
- When a plan model is in use, a small «ChatGPT plan» badge sits in the composer. Click it to see who is signed in, the usage
  TALOS counted in the last 5 hours and 7 days, and «Manage usage», which opens your ChatGPT usage settings.
- At the plan usage limit the turn waits and continues on its own, with a card that says so and «Manage usage» as its first
  action.
- The model can tell you whether ChatGPT is connected and, after your confirmation in the chat, disconnect it.
- Links in the model's answers can be clicked: TALOS shows the full site and asks before opening it in your browser, with
  «Trust this site» for the ones you open often.
- Updates download only the parts of the installer that changed, instead of the whole installer.

### Changed
- The «Send N» counter left the composer: how many requests this send has used, against its limit, is now the first row of
  the turn index in the Context tab, and it turns amber near the limit.
- The fallback providers («if it does not respond, continue with…») are gone. A chat stays on the model you chose; old
  sessions that had fallbacks open and continue without them.

### Fixed
- In the new-session dialog the «Show reasoning» switch no longer spills out of its row, and the sentence under the button is
  shown once.
- After disconnecting ChatGPT from the chat, the turn ends with a clear card instead of an untranslated error, and the badge
  leaves the composer.
- With a native provider (OpenAI, Anthropic and Anthropic-compatible ones) a rate limit or an error before the first word now
  arrives with its real status and «Retry-After», so TALOS waits the time the provider asks.
- A command that names a secret file through a Windows path (`type .\.e*v`) asks for your confirmation like any other
  spelling, while `echo *` no longer asks without a reason.
- The installed app ships the TypeScript library the code check reads.

## desktop-v0.1.28 — 2026-10-11

A regular release about updating TALOS itself: installs of 0.1.21 and later receive it automatically.

This update, coming from 0.1.27 or earlier, still installs without a window: after «Restart now» TALOS is gone for a few
minutes and then reopens by itself. From 0.1.28 on you see it happen.

### Changed
- «Restart now» shows the installer with its progress bar, skips the pages you do not need when updating, and reopens
  TALOS by itself at the end. Before it closes, TALOS says what is about to happen.
- The app installs 57% fewer files (9,251 → 3,963), so installing and updating have much less to write.

### Fixed
- With the interface in English, three approval cards showed their reason in Italian: running as root in WSL, writing
  outside the session folder, and opening a folder on a network computer. They now follow the language you chose.
- The Context tab and the Context Manager show the same percentage for the same measure, and a count that is an estimate
  is called an estimate, with «~».

## desktop-v0.1.27 — 2026-10-11

A regular, small release: installs of 0.1.21 and later receive it automatically. It fixes a Stop that did not hold.

### Fixed
- Stop in the chat now holds when the turn had left a command running in the background. The Stop ends that command
  too, and its end no longer starts a new turn by itself: the model reads that you stopped it with your next message.
  A command started by an earlier turn keeps running, and when it ends the conversation resumes as before.
- A background command you stop from the Processes tab reads «Cancelled», not «Failed · exit 1».
- The turn index in the Context tab names turns and your messages apart («2 turns · 2 messages»), instead of adding them up.
- The diagram of a Workflow started in another TALOS window opens read-only, instead of failing to load.

## desktop-v0.1.26 — 2026-10-10

A regular release: installs of 0.1.21 and later receive it automatically. It makes long conversations hold up, with a context
engine on by default for new chats and a redesigned Context tab. Workflows and delegated agents can now start, pause and
recover on their own. The live browser is reliable, and the model gets sharper tools for lists and searches.

### Added
- New conversations use the context engine by default: rules first, then a summary that keeps your own requests word for
  word. A switch in Settings turns it off; older conversations keep their previous behaviour.
- The Context tab shows the limit that actually applies, the last request broken down by category, and the compactions.
  Its cards are collapsed by default.
- The Context Manager is redone: an overview on the limit that acts, then one tab at a time. «Compact now…» asks first.
- The Processes tab shows the CPU and memory of running commands, on Windows and in WSL. Its actions sit in a «⋯» menu
  and on right click: Remove, Stop all, and a background section.
- The composer's permission chip says what passes without asking («Plan: read only» in Plan mode).
- With Coordination on, a proposed Workflow starts on its own, and its outcome wakes the conversation. A failed or
  uncertain step can be marked done, set aside, redone with another model, or resumed after checking first. At the run
  ceiling, «Raise the ceiling and resume» continues it.
- Delegated agents can be paused, resumed and retried, by you or by the model. A paused agent is still paused after a
  restart, and its result is judged from what it did, not from the words of its task.
- When a background command ends, the model is told and the conversation resumes by itself.
- A loop guard: a repeated identical call becomes a note, and at the fifth you are asked.
- The model's tools for lists and searches come in pages with a cursor and answer in plain text lines.
  - Notes, tasks, memory, research and the Library each have one «find» tool.
  - Agents, automations and research each have one control tool.
  - Listing a big folder now comes in pages instead of being cut in the middle.
  - Hooks also see the tool the model called.
- A chat open in another live TALOS window is read-only here, and one continued elsewhere reloads by itself.

### Changed
- Provider errors 429 and 5xx are retried 10 times, waiting from 0.5 s and doubling up to 32 s.
  `TALOS_MAX_RETRIES` is capped at 15.
- A permission change made while the model works applies from its next tool call, and the model is told.
- Permission levels have one grammar: an unknown word is refused, and anything unreadable counts as read-only.
- The desktop runs the kernel of the TALOS CLI 0.5.2.
- The source control tab is called Git, and refreshes by itself when files change.

### Fixed
- The live browser no longer stops the server, survives a crashed Chromium, shows the page, and reopens a paused tab by
  itself.
- After a reload, your message keeps its own bubble and attachment chips, and the session title comes from your sentence.
  The chip words follow the interface language.
- A file that changed, or can no longer be read, since the model read it is not overwritten after your approval.
- A context limit not yet known is marked «~» and refreshed by itself, without a reload.
- A paused agent is shown as paused everywhere, never as a red error. A parent ends its turn instead of waiting for its
  children.
- The activity row counts the tools running in parallel.
- A backslash escape shows the character, not the backslash.
- Each question card keeps its own choices.

## desktop-v0.1.25 — 2026-10-09

A regular release: installs of 0.1.21 and later receive it automatically (automatic updates started with 0.1.21). It
hardens the local server against other web pages and other local servers, lets you and the model decide which
OpenRouter providers serve a model, and makes long sessions, the sidebar and the terminal faster.

### Added
- OpenRouter: some providers are excluded by default for a model when they are known not to work with it (today:
  OpenInference for glm-5.3-flash, which does not call tools). The default exclusions are shown in OpenRouter's
  settings, can be removed with ×, and put back with "Exclude again".
- The model can list, exclude and allow OpenRouter providers from the chat; excluding or allowing asks you first with a
  card. An automation run cannot change them.
- Notes, tasks and memories are listed and written even with no session open.

### Changed
- The local server accepts changes only from the TALOS window (the same address and port) or the phone app, and answers
  only requests addressed to localhost: other web pages and other servers on the same computer (a project's dev server,
  for example) can no longer read or change anything, even on a server without the TALOS token.
- Saving OpenRouter's settings writes the provider list and the default exclusions together: all of it or nothing. A
  change the model makes with a card is saved the same way.
- One context measure everywhere: the size of the last call's prompt, like Hermes.
- A command moved to the background is shown as "in background", not as a failed retention.

### Fixed
- Switching terminal tabs no longer freezes the page for seconds.
- A session that ends elsewhere stops saying "running" in the sidebar within 2 seconds.
- Reopening a session saves the work mode once, not once per replayed turn; the chat no longer re-scans the conversation
  while it streams.
- A saved address equal to the default no longer says "Custom address".
- Two TALOS servers sharing the same data folder (for example a development server and the installed app) no longer take
  each other's shutdown token; a graceful shutdown removes its own file.
- Scrolling back to the bottom of a conversation resumes following the answer, even with reduced motion or a fast wheel.
- An open reasoning box keeps showing its latest lines while the model thinks, until you scroll up inside it.
- An underscore inside a word is no longer emphasis.
- The search palette no longer says "0 results" before anything is typed.

## desktop-v0.1.24 — 2026-10-08

Published as a beta, then made a regular release: installs of 0.1.21 and later receive it automatically. It carries everything listed under 0.1.23 below (never
published) and adds a large round on agents, automations and safety: agents now work strictly inside your permissions,
automations can be created from any chat, and search never shows the contents of secret files.

### Added
- Delegated agents ask through their parent: a child's permission request appears in the parent session, a "yes for
  this session" given to the parent also holds for its children (never upward or sideways), a "Deny" set after a card
  wins, and a rule a child inherited is shown as inherited. A delegated agent can also ask you a question, with the card
  in the parent session.
- "Coordination": decides whether the model starts agents on its own. Off by default; when off, the model asks first
  with a card. A tree of agents has a total cap.
- Automations with two doors: create one from its page, or ask any chat and confirm a card. The card warns when the
  automation would do more than the chat it came from (another folder, more permission, Coordination). An automation
  may move its own next run time, but a change to its own instructions waits for your approval in "To review".
- OpenRouter: the answer says which provider actually served it ("via DeepInfra"). You can exclude that provider from
  the answer's "⋯" menu or from OpenRouter's settings. When every provider of a model is excluded, the chat says so and
  where to change it.
- "Show reasoning": show the model's reasoning, or keep only how long it thought.
- Native Anthropic effort by name, with a real "Max".

### Changed
- Search never returns secret files: no lines, no names, no counts from `.env`, private keys, `.ssh` and the like (the
  same files reading asks about). It says how many it left out. `.envrc` now counts as a secret file.
- Reading a file through a link (a symbolic link or a Windows junction) asks when the real file is a secret, and the
  card names the real file. Network and device paths are never resolved to check.
- A shell command that names a secret file through quotes, wildcards, variables or command substitution is recognised
  like the plain name, and asks.
- The server speaks English and hands the interface a key for every sentence a person reads.

### Fixed
- Notes, tasks and memories you write from the app are now saved in TALOS's data folder, where the list and the model
  read them. In the installed app they were saved next to the program instead: they did not show in the list, and an
  update could delete them. Ones written with 0.1.22 are not moved.
- Long sessions open behind a veil and land on the latest turn; the turn index lists every turn of a long chat.
- Background commands show up in Processes when they start, say when they really end, show their real duration, and
  stay stoppable until they exit; after a restart they show as "no longer tracked". The Processes count only counts what
  is alive.
- The Markdown export keeps the order in which things appear.
- A session reopened while the model reasons, or after a run died mid-answer, shows what was already there.
- Many permission fixes: "For this session" merges one tool instead of replacing the map, and a child never acts above
  its parent, even mid-run.

## desktop-v0.1.23 — 2026-10-05 (beta — NOT published: the release gates stopped the build on 2026-10-05 over a conflict in a protection check; publication still pending, last published version is desktop-v0.1.22)

A beta: installs of 0.1.22 do not receive it automatically. The headline of this round: when the provider's
answer is cut mid-flight and its outcome is unknown, TALOS now retries on its own instead of leaving a dead
turn and a manual "continua".

### Added
- Automatic retry of uncertain provider outcomes (BUG-16): up to 10 guarded resends per turn, only when
  nothing visible has happened (no text delivered, no tool started, no tool call announced), each with a
  visible wait banner, an honest reason, and a Stop that wakes the wait immediately. When the budget runs
  out you get the explicit "outcome uncertain" card instead of silence.
- Read-only sub-agents whose provider response was cut get one safe resume of the same session (history
  intact, prefix cache preserved); their result always says whether they were relaunched, or why not.
- Stuck commands get a per-line "background" button, and timeouts now break through instead of hanging
  (default 120 s, tunable from 500 ms up to 600 s) (BUG-3/BUG-14).
- Provider-adaptive reasoning levels (BUG-18): the reasoning-effort level is mapped to what each provider
  actually supports — out-of-scale, empty or absent resolves to null instead of guessing, a level the provider
  cannot serve is refused up front rather than silently costing more, "xhigh" is a silent alias, and providers
  that mandate thinking keep a "none" floor. Mapping decisions land in telemetry notes, never in user warnings.

### Changed
- In Full access, terminal commands no longer ask for consent — not on secret paths, not for suspicious
  content, not for the once-per-session WSL-root approval. Delegated sub-agents inherit the permission
  (F-022), so they can no longer hang forever on a consent card nobody can see. Secret reads and every
  lower permission level still ask exactly as before; per-tool "ask" overrides stay sovereign (BUG-17).

### Fixed
- Approval prompts that went unanswered while the window was away are replayed to live clients, with a
  silence watchdog (BUG-8).
- The section list no longer goes stale after "Add" (BUG-11).
- The composer textarea scrolls instead of overflowing (BUG-12).
- Compaction: the real model window reaches the kernel, the summary input is bounded, and summary failures
  are classified and shown (BUG-5).

## desktop-v0.1.22 — 2026-10-03 (beta, published as a GitHub pre-release)

A beta: installs of 0.1.21 do not receive it automatically. TALOS now speaks English and Italian across the interface,
asks before reading or listing anything outside the project, and lets you queue a message that goes in right after the
current step.

### Added
- Every screen, dialog and fragment of the interface speaks both English and Italian, including the server's messages
  people read (Doctor, providers, web-search sources, GitHub, files, the approval card's sentence before a secret).
  A language gate keeps it so: no hard-coded text, no Italian sentence in the code, a pseudo-language check on every
  section, the open session and the main dialogs.
- The short description under each command follows the interface language.
- The model can list its sub-agents and stop one (with the ones it started); a sub-agent's result is never stuck behind
  a Stop, and the parent picks it up.
- A message queued while tools run goes in right after their results, in the same turn.

### Changed
- Reading or listing outside the project folder asks first; credentials always ask. With Full access only credentials ask.
- The kernel writes to the model in English.

### Fixed
- Opening the Terminal of a session whose folder no longer exists no longer brings the server down; the terminal says why.
- A sub-agent's suspicious result delivered in the middle of a turn still makes the next change ask for confirmation.

### Known
- A part of the server's texts is still being translated (lane K4b); a few kernel sentences for people (the WSL root
  consent, the local engine notice, provider notices in the chat) are still Italian only.

## desktop-v0.1.21 — 2026-10-02

TALOS now updates itself: it looks for a new version in the background, checks our signature, and installs it when you
close the app. The agent's commands get read-only tabs of their own in the Terminal, MCP servers can ask you for details
or to open a page, and the model can read Word, Excel, PowerPoint and PDF files.

### Added

- **Automatic updates.** Thirty seconds after start and then every four hours, the app looks for a newer desktop
  release, downloads it in the background and installs it when you close the app, or right away with *Riavvia ora* ("Restart now").
  Every update manifest is signed with our Ed25519 key, and the app checks the signature before downloading anything.
  A band under the title bar says when an update is ready; a card at the top of *Account, Doctor e backup* holds the
  switch, on by default. If a session is working, *Riavvia ora* ("Restart now") asks before restarting. Preview builds are not updated.
- **The agent's commands in the Terminal.** Each turn of the agent gets a read-only tab, *agente · giro N*, with its
  commands one under the other: the command, its output and how it ended. The tab appears without taking the one you
  are using; its dot is green when every command succeeded and red when one failed; it can be closed but not renamed,
  and it is rebuilt when you reopen the session. The commands you type with `!` stay in the chat and in *Processi*.
- **MCP servers can ask you.** When a server needs details (a form with text, numbers, yes/no and choices) or wants
  you to open a page (a sign-in, a payment), the chat shows a card that names the server. The page opens only when you
  click, and what you type in the form goes to the server without staying on screen.
- **Office and PDF files can be read.** The model gets the text of docx, xlsx, pptx and pdf files, with Hermes' limits,
  instead of being told that they are binary.
- **A Stop for each command.** In *Processi* every running command has its own Stop. The model is told that you
  stopped it and not to run it again unless you ask, and the chat says *Annullato*, not that it failed. A command
  waiting for your consent says so and has no Stop; a command you typed is marked *tu*.
- On a first start with no provider ready, the Home shows *Imposta un provider*, which opens the Provider tab of the
  model lab. Ollama and LM Studio with a saved address count as ready.

### Changed

- **The floor for commands that cannot be undone is Hermes' in full, and looks behind wrappers.** Deleting the root,
  formatting a disk, shutting down and the like are refused at every permission level, now also behind `sudo -u`,
  `timeout`, `nice`, `env`, `eval` and similar wrappers, while the same words inside quotes no longer trigger it. The
  refusal says what the floor is and what it is not.
- *Scrive nel progetto* keeps writes inside the session folder, measured on the real path: absolute paths, `../` and
  junctions included. The path is measured again right before the write.
- Network paths (`\\server\share`) are never contacted without a yes. Reading, listing and writing ask first, with one
  card per file; a session folder on a share asks once per session.
- A delegated sub-agent gets its parent's permissions by default, and never more: under a read-only parent it starts
  read-only.
- The delegation graph uses the Workflow graph's controls and movements, and its minimap shows only when the graph does
  not fit.
- The default interface size is back to *Predefinita*, and the TALOS mark fills the orb.

### Fixed

- A command now ends when it exits, even if a program it started in the background keeps its output open; before, the
  reply waited and Stop did not end it.
- Editing a file that is not UTF-8 no longer damages it: a Windows-1252 file lost its accented letters for good while
  the reply said the rest was untouched. The edit is now refused and names the first byte that is not UTF-8, and file
  tools report sizes in bytes.
- In the Linux home, *Consenti in questa cartella* ("Allow in this folder") covers the whole folder, and a file changed by someone else while
  its approval card was open is not overwritten.
- On a worktree created by Git for Windows, Linux git's «not a git repository» is explained, with its cause and the fix
  (`git worktree repair --relative-paths`).
- A long delegation no longer fills the memory: its timeline is capped and each round costs the same as the first.
- The loading indicator of a long conversation shows from the click.
- In the chat, the outcome of a consent card (*Approvato*, *Negato*) and of an MCP card is again a small pill in its
  colour, and the reason on a consent card is small and muted. The retained-output reader keeps its size and speaks
  plainly; the command card no longer shows the line about retained output that is meant for the model; and the right
  side of a command row shows the command instead of repeating its description.
- Reopening a session no longer says «da un’altra finestra» for an answer given in this window, and no longer shows an
  invented duration for a command you typed.

### Known limits

- Automatic updates start with this version: from 0.1.20, install 0.1.21 by hand once.
- The outcome lines of commands are in Italian even when the interface is in English.
- The limits listed for 0.1.20 still apply, except the one about a background program keeping a command's output open,
  which is fixed.

## desktop-v0.1.20 — 2026-10-01

Commands and file tools now work in the same place: with WSL installed, a session's shell and its reads, writes and
searches run in the same Linux, using a Node.js and a ripgrep for Linux that ship inside the installer. Long files,
large projects, long web pages and command output are also easier for the model to read in full.

### Added

- **One place for commands and files.** With WSL installed and commands set to *Automatico* or *Linux (WSL2)*, the
  model's file tools — read, write, edit, list and search — run in the same Linux as its commands, through Node.js
  24.18.0 and ripgrep 15.0.0 for Linux bundled in the installer (hashes pinned and checked again when the package is
  built). Nothing is installed in your distribution. The model works with Linux paths; permissions, receipts and the
  Review show the Windows path of the same file. *Windows* keeps everything on Windows, as before.
- **The Linux user is stated.** The permissions sheet says which Linux user runs the commands and what holds on the
  Windows drives: there is no isolation, and `/mnt/c` is your Windows disk. A switch, on by default, uses a normal
  user when the distribution has one, and shows the command to create one when it has none. When a command would run
  as root and nobody would otherwise be asked, TALOS asks once per session.
- **Searches that keep going.** In a very large project a search is no longer stopped at 20 seconds and handed to a
  slower fallback: the reply shows what was found so far, the search keeps running in the session (at most two at a
  time, ten minutes each), and the model picks it up again by reference. Results come in pages. Folders inside WSL
  get 60 seconds, and when the system runs out of threads ripgrep is retried on one thread.
- **Long web pages are kept whole.** When a page is too long for the model, the full text is saved with the session
  and the note at the top of the page says exactly how to read the part in the middle. The saved pages are deleted
  with the session.
- **Files are read by lines.** The model reads up to 2,000 lines or 100 KB at a time and continues where it stopped;
  a single line too long to show is continued from the byte where it was cut. Binary files can be read as hex, and an
  empty file says that it is empty.
- **Command output that lasts.** The output of the model's commands is kept per session: it can be read back after a
  restart or a crash, viewed in its own panel, downloaded in full and deleted. Output that a Windows program writes in
  an OEM code page (cp850 in Italy, for example) can be read in that code page instead of being reported as binary,
  and the preview says when it is not faithful UTF-8.
- **Provider retries you can see.** When a provider fails, the chat shows the automatic retry with a countdown and a
  Stop, and the wait the provider asks for is honoured, in seconds or milliseconds.
- Long conversations open already scrolled to the end, behind a loading indicator, instead of being built in view and
  stopping above the last answer.
- A sub-agent's result in the chat is rendered as Markdown, with *Mostra tutto* ("Show all") when it is long.

### Changed

- The model must have read a file in full before it replaces it, and the file must not have changed since; otherwise
  the write is refused, with the two ways out (read it first, or edit only the part that changes). A replacement says
  that it replaced a file.
- A read-only session, and every workflow step, can still show an artifact but no longer copies it into the
  Library.
- The dialog that configures a provider has a single *Salva*: it saves the key you pasted and the changed address or
  timeout, closes, and confirms. Errors stay inside the dialog.
- *Riprendi il lavoro* ("Resume work") on the Home lists your conversations, not the helper sessions of a delegation.
- Choice cards (permissions, web search source, model files) align their content to the top, so the titles in a row
  line up.
- When the context does not fit, a long first turn can be compacted inside the turn; your request stays word for word
  above the summary.
- The model is told how long a workflow run has been idle, not only how long it ran up to its last event.

### Fixed

- In the desktop app, *Accedi con OpenRouter* did nothing: the window only let github.com addresses reach the system
  browser. It now opens OpenRouter's sign-in page in the system browser, and only that page, only when the sign-in comes
  back to this app or shows its code on screen.
- A command that reaches its time limit now stops together with everything it started. On Windows the program under
  the shell kept running, and the reply waited for it to end by itself.
- Stopping a command that has already exited no longer targets its process id, which Windows may have given to
  another program in the meantime.
- In the installed app, a test run in a folder with no test suite reported success, because it started a second copy
  of TALOS. It now exits 127 and says that no test suite is configured.
- A Linux symbolic link on a Windows drive, which Windows cannot follow, is explained — where it points and what to
  do — instead of being reported as a permission error or a missing file.
- A local provider that answers 401 or 403 when no key was sent no longer reports a rejected key.
- An error whose outcome is uncertain says so, without claiming that the request was not sent. After a crash, an
  interrupted request is not sent again at startup, and what had already arrived is recovered.
- OpenRouter's 402 answers are told apart: a budget that is only temporarily committed is waited for; a key limit or
  exhausted credit is reported, never worked around with another key or provider.
- A tool that changes files no longer reports success when its reply is missing, false or invalid.
- A read inside a long line that hits an invalid byte says which byte it is and how to inspect it.
- Searches name the paths ripgrep could not read instead of reporting a generic error, and searches by file name are
  complete.
- Artifacts and Library cards keep pointing to the exact item they were made from.
- On Windows, a path that starts with a single slash, which can mean two different places, is refused instead of
  guessed.

### Known limits

- Running file tools in Linux needs WSL 2 and a project folder reachable from Linux. Under heavy load the WSL service
  can stop answering for about 30 seconds; TALOS retries once before its Linux process is ready and records the
  retry.
- A forked conversation reads its parent's saved web pages only after asking.
- If the app is killed, a search still running in the background ends on its own.
- On Windows, a command that leaves a program running in the background with its output still open (for example
  `start /b` in cmd) keeps the reply waiting, and Stop does not end it; in Linux (WSL) the reply arrives only at the
  time limit, and what the command printed may be lost. Use a separate terminal for servers that must keep running.
- The model has no tool to stop one of its own commands: Stop and the time limit do.
- TALOS records when an answer was cut by the output limit, but the desktop app does not show it yet.

## desktop-v0.1.19 — 2026-09-29

This release candidate addresses workflow results, chat attachments and settings lost after a
restart. It also adds visible history and output controls to the workflow Board.

### Added

- Non-image files chosen, pasted or dropped into chat are copied into the session workspace before
  they are attached. The UI waits for the upload receipt and passes the real relative path to the
  agent. Each file is limited to 25 MiB; collisions receive a distinct name.
- Workflow history can be searched and filtered by state. The Board opens a run by its exact ID,
  pages through its results and offers the complete text or an explicit download for binary output.

### Fixed

- A dependent workflow step can read a completed direct predecessor's result without gaining
  workflow control. Multiple results require an explicit selection; binary results are not decoded
  as text, and links are not downloaded implicitly.
- Results from delegated child sessions remain queued durably and wake an idle parent once with the
  pending results. Stopped or unsettled parents keep the results for explicit recovery.
- A request to enter Plan mode takes effect only after the turn and settings write succeed. The
  banner and next turn follow the persisted mode, including after a restart.
- A workflow start receipt opens the run it created, even when another run of the same version
  exists; ambiguous starts do not claim an unrelated run.
- System settings, including sidebar widths and chat/interface text sizes, persist across normal
  restarts. New profiles start with a large interface, default chat text and compact lists. The
  last recorded origin from a 0.1.18 installation is reused on upgrade without deleting older
  browser data.
- Chat file uploads use a bounded stream and a verified workspace root. The upload helper does not
  inherit server credentials, and Playwright reports no longer serialize the test server's full
  environment.

### Known limits

- Settings stored in origins older than the last recorded 0.1.18 origin, or in an origin without a
  reliable launch record, remain intact but are not imported automatically.
- A real Space Bunny Alpha run verified file reading, the exact answer and chat/model replay after
  reload. The other model-driven workflow, delegation and upload-to-reading scenarios have
  deterministic contract and browser coverage but have not all been certified with a live model.

## desktop-v0.1.18 — 2026-09-28

Same product as `desktop-v0.1.16` and `desktop-v0.1.17`, which never published: both release jobs
stopped at the install smoke, and a published tag is never rewritten, so this attempt gets a new
number. The fixes for those stops are the first four under Fixed.

The biggest release so far: the model can plan, ask and run workflows with you, the app reads your
files and your git repository, and the window and the installer become TALOS's own.

### Added

- **Workflows.** The model can propose a workflow — steps grouped in phases — as a short draft that
  the server compiles and checks. It appears as a card in the chat: you approve it (or change its
  limits, which makes a new version to approve), start it, and follow it in a diagram at the centre
  of the chat. Steps run as read-only sessions, several at once, and a failed step is retried
  according to why it failed. A run can be paused, resumed, cancelled, and its failed steps retried;
  after a restart, a run picks up where it was. The Agents column follows the same run.
- **Plan mode.** The mode selector offers *Normale* and *Piano*. In *Piano* the model presents a
  plan on a single card that updates in place, and you choose: proceed asking before edits, proceed
  accepting edits, proceed in a clean conversation, or keep planning with your feedback. A pending
  plan survives a restart. Sub-agents started before the switch keep working.
- **Questions from the model.** The model can stop and ask: up to four questions at a time, each
  with two to four options and room for your own answer. Questions come one at a time, a question
  survives a restart, and the sidebar shows which conversations are waiting for you. A time limit
  for unanswered questions is optional, in Settings.
- **File reader.** Files open in the right column, full screen, or from the Library: text, code,
  Markdown, CSV, images, PDF, Word, Excel and PowerPoint, and HTML pages (their scripts run, the
  network stays blocked, and the source is one click away). The type is told from the name and
  from the bytes.
- **The GitHub tab.** Your changes grouped as git sees them, with the diff of each file in the
  column; stage, unstage or discard a whole file or a single hunk; commit what is staged; amend or
  undo the last commit; create, switch, rename and delete branches; stash and restore; a history
  graph with what is incoming and outgoing, where a commit opens its own changes. Fetch, pull and
  push from the tab header — a push is never forced and always says where it goes. Pull requests
  through the GitHub CLI: see, draft, create and check them. A commit message can be generated
  with the session's model, or the commit handed to the agent. A folder that is not a repository
  offers **Initialize Repository**, as in VS Code: local only, no GitHub account needed.
- **Sections the model can use.** Your memories reach every new chat, and the model can list and
  search them by words; it can also search and read your notes, tasks and research, browse the
  Board, and find and read your past conversations, with a link that opens them.
- **A compact activity segment** in the chat: what the model did in a turn, summarised in one row,
  with a live phrase while it works, the failure pinned when there is one, and filters.
- **Context you can see.** A warning before the context fills up, a live bar while a summary is
  written, and a "X → Y tokens" row with Undo. The Context Manager button always opens its window;
  compacting asks first.
- **The window has its own title bar**: the window buttons follow the theme, and the "⋯" button
  opens the app menu.
- **An assisted installer**, in Italian: a welcome page, the AGPL licence with a plain summary of
  what it allows, install for the current user without administrator rights, and "Avvia TALOS" at
  the end. Uninstalling also removes TALOS's temporary files.
- A deep research shows a progress bar with its phase and real counts.
- An automation remembers the model it was created with, and says so.
- Forge is the default theme, and the theme studio lists it first.

### Changed

- The *Workflow* mode is retired: delegation and questions are tools of *Normale*. A session saved
  in *Workflow* mode opens with a banner that says so.
- Library and research files live in TALOS's own data folder, no longer inside your project folder.
- Providers and keys are managed only in the Model lab.
- Notifications sit at the bottom beside the composer, and climb over it only when the sides are
  full.
- The conversation is saved as small deltas with checkpoints instead of being rewritten: long
  sessions open and save faster, and a file cut short by a crash is repaired on the next start.

### Performance

- Reads the model asks for in the same answer run together, and they start while the answer is
  still streaming.
- Searches use ripgrep, and the git state is read from files when a session starts.
- A long workflow history replays in linear time instead of quadratic.

### Fixed

- **The installed app's local server now starts.** Packaging dropped `src/scratch.mjs`: a rule meant
  to keep scratch folders out of the package also matched that file's name, so the installed server
  failed five times in a row with "module not found" and gave up. It was invisible to the tests,
  which run the app from source; launching the packaged `TALOS.exe` before this release found it.
  The rule now applies only to folders, and a new test requires every production source file to be
  in the package.
- The install smoke recognises the app's uninstall entry. The installer registers it as
  "TALOS 0.1.18" (product name and version); the smoke looked for exactly "TALOS", found nothing,
  and its registry checks had been passing without looking at anything.
- The install smoke looks for the app where the new installer puts it. The assisted installer
  installs to `Programs\TALOS`, named after the product; the one-click installer used the package
  name, `Programs\talos-desktop` (electron-builder 26.16.1, `NsisTarget.js:179`). The installer
  had worked, and the smoke looked in the old folder and reported "installed EXE missing". It now
  also reads the folder the installer declares in the registry, and if the two differ it says
  where the app went. An update from an earlier version keeps its folder, because the installer
  reads the previous location first.
- A test of delegation from a local model no longer races with itself. The parent does not wait
  for its child, so the parent's next request — which repeats the delegated task inside its own
  tool call — could reach the engine first. The test took that echo for the child and stopped the
  child before it spoke, about one run in five. It now waits for the child's own request.

- An answer cut off mid-stream continues instead of ending the turn; an empty answer
  is no longer mistaken for an interrupted one, and a failed turn keeps the work it did.
- A reasoning level costlier than the one you chose is never sent.
- Reading a file stops at 1 MiB and says so, and a binary file's bytes never end up in the
  conversation.
- While following a streaming answer, the view never jumps up; a conversation that fits the screen
  no longer scrolls.
- The orb stops on Stop and on any error.
- Sessions can be created on disks without hard links (exFAT, FAT32, ReFS).
- A missing or failing local engine, a full context and a model too big for memory are each said
  for what they are, instead of looking like a provider refusal.
- Automatic compaction pauses after a refused summary, says for how long, and shortens the kept
  tail under pressure instead of giving up.
- Tooltips no longer reopen after a click; chip labels in the composer are no longer cut; select
  arrows use the icon.

### Verification

- The release gates, in the order the release workflow runs them, on this commit:
  - server: 4,643 of 4,653, 10 skipped, no failures;
  - kernel: 615 passed, 1 skipped;
  - frontend unit: 1,698;
  - desktop pure: 105;
  - the real Electron shell: 3;
  - the installer builds (156.6 MB).
- The packaged app, launched before tagging with the release smoke's own launcher and a separate
  data folder:
  - the page is ready in 1.6 s and health answers 200 with the cookie;
  - it closes in 1.2 s;
  - 648 MiB at rest.
  This is the step that found the missing module.
- The install and uninstall part of the smoke runs in the release job only. The machine that built
  this release has an earlier TALOS installed, and the smoke refuses to touch it by design.
- Known intermittent, not seen in this run: a test server can hit an internal libuv assertion while
  it exits after a clean shutdown (about one run in ten under full load).
- `kernel:controlla` still reports the declared divergence from the mobile kernel source (11,711
  lines against 6,260), as in `desktop-v0.1.15`.

## desktop-v0.1.17 — 2026-09-28 (tag only, no release published)

Its release job stopped at the install smoke: the smoke looked for the uninstall entry under the
wrong name. Everything it would have shipped is in `desktop-v0.1.18`.

## desktop-v0.1.16 — 2026-09-28 (tag only, no release published)

Its release job stopped at the install smoke, which looked for the app in the folder of the old
one-click installer. Everything it would have shipped is in `desktop-v0.1.17`.

## desktop-v0.1.15 — 2026-09-20

A day of fixes on what the chat *shows* you, and on one that was changing what it *told* you.

### Added

- A command's result keeps its two streams apart: **output** and **diagnostics** are drawn as two
  labelled sections instead of one merged run, so an `npm` progress notice no longer reads like a
  `git` error. The two sections are deliberately the same tone — **diagnostics are not a failure**, and
  many tools write progress and hints there. Only a non-zero exit code is a failure, and the tool row
  already says so.
- A command's outcome now says **where it ran**, in words: `on Windows, without sandboxing`, or
  `in Linux (WSL), not on Windows`. It had been silently dropped: the reader compared a short level
  name against a label that had since grown an explanation around it.

### Fixed

- **A command stopped by the time limit is no longer shown as successful.** The exit code the kernel
  writes when a command is killed halfway was not recognised, so the row's dot stayed green with
  nothing to contradict it. The sub-agent panel told a different story from the chat about the same
  call; they now read the same contract. The line also no longer claims *why* a command stopped: from
  where it is read, the cause is not knowable, and it now states the fact it has.
- **A test run that executed zero tests no longer reads as a passing test**, and the line that declares
  it is written once instead of twice.
- The outcome line **no longer appears on every command**. It was printed even on a plain success,
  where it adds nothing the row above does not already say — and stamping it everywhere is exactly what
  makes a real failure hard to notice. It now appears only when it has something to say, in Italian,
  and the raw technical header is no longer shown. The "Esito:" label above it went with it: one
  labelling level, not two.
- A file whose first line happens to read like an exit code is no longer mistaken for a command result.
- The sidebar footer stays at the bottom of the column on tall windows instead of floating up under
  the last session.
- "Reset" in Appearance no longer duplicates the preview panel.
- Dragging the composer's resize handle no longer lags on a long conversation.
- The commands list in the right-hand column leads with the description the model wrote, with the
  technical command as the secondary line — the hierarchy the chat already used.

### Verification

- Server 3,540 tests, kernel 611, frontend unit 1,451, desktop pure 81, and the real Electron shell 3:
  all green on this commit. The browser suite runs against the live server with the same known,
  pre-existing reds as `desktop-v0.1.14`, attributed one by one rather than counted.
- `kernel:controlla` still reports the declared divergence between the repository copy of the kernel
  and the mobile source (10,451 lines against 6,260). It is the same debt as in `desktop-v0.1.14`, not
  a regression, and it does not block this release.

## desktop-v0.1.14 — 2026-09-20

Release candidate assembled from the verified desktop worktree after the
`desktop-v0.1.13` comparison. This entry is published only with the installer,
runtime, and smoke gates from `.github/workflows/release.yml` green.

### Fixed

- Chat streaming keeps rendering smoothly while the conversation is scrolled;
  the scroll position remains user-controlled and the live response does not
  rebuild the entire message list on every token.
- Model Lab and the agent graph retain their real navigation/replay contracts,
  including model-page routes, download actions, persistent timeline state, and
  the graph/sidebar hand-off.
- The desktop package carries the same version in `package.json`, the lockfile,
  installer names, and release metadata so a tag cannot publish a mismatched
  binary.

### Verification

- Backend, kernel tests, frontend unit tests (1,447), desktop pure tests (81),
  and real Electron shell tests (3) pass on the release candidate commit.

## desktop-v0.1.13 — 2026-09-16

Same product as `desktop-v0.1.12`, which never published: its release job died building the
installer, and a published tag is never rewritten, so this attempt gets a new number.

### Fixed
- The installer now builds. The uninstall-page work added an NSIS variable used only by the
  uninstaller, but the installer build compiles the uninstaller in a separate pass (the template
  includes it only when `BUILD_UNINSTALLER` is defined); the variable was declared in both passes
  and used in one, and in this build every NSIS warning is an error — so the declaration now lives
  only in the pass that uses it. The 0.1.12 run died exactly there: the uninstaller stub compiled
  clean, then the main compile failed on `warning 6001` treated as an error.
- A failed build no longer masquerades as success. The build script printed its failure and kept
  going with a zero exit, so the release job's build step passed and the install smoke failed
  seconds later against a truncated installer, reporting the smoke's confusion instead of the real
  cause. Measured locally: the deep build failure loads `signal-exit@3.0.7` (via
  `proper-lockfile`), which replaces `process.reallyExit` and zeroes the exit code with
  `code || 0` when the process ends by draining the event loop — an instrumented run showed the
  code at 1 in `beforeExit` and 0 at process exit. The script now exits non-zero explicitly at
  the moment of the failure.
- Running all six release gates locally for the first time — a new rule after 0.1.12 — caught one
  more test describing the machine it was written on: the icon-fallback mutation check matched a
  regex against the message Node generates for a failed `assert.equal`, and Node's colored diff
  interleaves the compared characters, so the dead icon name stopped being contiguous and the
  check failed wherever colors are forced (this machine's shell) while passing on CI. The check
  now bites on the error's structured `actual` field, which does not depend on how the message is
  rendered.

## desktop-v0.1.12 — 2026-09-16

Same product as `desktop-v0.1.11`, which never published: its release job stopped at the
version-coherence gate (the package version was bumped without the lockfile), and a published
tag is never rewritten, so this attempt gets a new number.

Cure of the three findings from the engineering review of the keys work — no new features.

### Fixed
- With the desktop keyring scope, the installed app no longer falls back to the
  `OPENROUTER_API_KEY` environment seed: a provider without a key in the app's own keyring
  stays disconnected. Development from source keeps both paths.
- Two test files wrote scratch folders to real disk paths through the research orchestrator's
  disk-write ports; they now inject no-op ports.
- Coming from 0.1.10 or earlier, the first launch copies (never moves) your provider and
  search keys from the old keyring services into the app's `-desktop` namespace, pool and
  priorities included. Keys already in the app — or deleted there — are never touched: the
  copy happens once per machine (a marker file), providers with any trace in the new
  namespace are skipped, and a deaf keyring retries next boot instead of burning the marker.

## desktop-v0.1.10 — 2026-09-16

Same product as `desktop-v0.1.9`, which never published: its release job stopped at the
gates, and a published tag is never rewritten, so this attempt gets a new number.

### Fixed
- The gate that refused `desktop-v0.1.9` was the critical-tools hotfix transformer itself,
  failing closed exactly as its own guard test demands. Its last patch was anchored to a
  dispatch-ladder shape the kernel does not have: it sought `if (nome === 'leggi')` as the
  head of the chain, but the kernel dispatches `elenca` and `cerca` first, so `leggi` has
  been an `else if` at every commit the transformer ever existed in. That test lives in
  `test:puri`, which only the release job executes, so this release run was its first CI
  execution — the mismatch reached the tag undetected. Nothing unsafe shipped.
- The `prova` refusal now inserts as an intermediate branch of the chain the kernel
  actually has, still ahead of the legacy `prova` branch it must refuse; `elenca` and
  `cerca` never capture `prova`, so nothing about the refusal changes.

### Verification
- Full `test:puri` locally, 60 tests, 0 failures, 4 declared-premise skips, with the
  desktop dependencies installed the way the runner does; the transformer test applies
  the four HIGH findings to the real kernel, 2/2.

## desktop-v0.1.9 — 2026-09-15 (tag only, no release published)

### Added
- **Built-in assistance.** A new `/api/v1/assistenza` route answers questions about the product from
  the `docs/assistenza` corpus shipped with the repository, returning quoted sources for every claim.
  A question outside the corpus gets an explicit "I don't know" rather than an invented answer.
  Requests accept a single bounded `domanda` field (1–500 characters), and the route is listed in the
  HTTP inventory. The corpus carries its own adversarial verification script (`verifica-ancore.mjs`)
  that checks every quoted anchor against the page it cites.
- **Multiselect with one batch delete.** Library, notes, tasks, memory and research lists support
  selecting several entries and deleting them with a single confirmation. Partial outcomes stay
  visible — which items were deleted, which failed and why — and the failed ones can be retried.

### Changed
- Streaming renders smoother: the cursor and the fade reach the DOM on the next frame instead of
  accumulating, and the `desktop-streaming-red` workflow now also runs the STREAMING-LIVE-SMOOTH-03
  coverage.
- The improve-prompt panel gained clipboard copy; the voice module and the detail-list section were
  adjusted for the batch selection flow.

### Verification
- Full server suite (3028 tests) green on a fresh install; kernel suite 597/597; the fused parity
  spec runs the phase-3 flows (assistance against the real corpus, batch selection, smooth streaming)
  6/6 against a fresh build; the lab suite runs 135/135.
- The batch response keeps the refined #9 shape: counts live in `riepilogo`, per-item outcomes in
  `esiti[]`; the frontend reads exactly that shape, not the older flat draft.

## desktop-v0.1.8 — 2026-09-14

### Fixed
- Desktop response streaming now renders received text without the artificial fade/typewriter backlog. Embedded hosts retain their own animation preference.
- Prompt Enhance now uses the provider and model selected by the current session. Direct-provider sessions no longer require an unrelated OpenRouter credential.

### Verification
- Browser coverage checks streaming order and completeness, a final drain within two frames, embedded isolation, and the Prompt Enhance flow through the real HTTP route to explicit replacement in the composer.
- Provider responses in the browser integration test are deterministic fixtures; no live-provider quality benchmark is claimed.

## desktop-v0.1.7 — 2026-09-14

Same product as `desktop-v0.1.6`, which never published: its release job died at the gates. For the
seventh time in a row, not one of the failures was the product — all three were tests describing the
machine they were written on.

### Fixed
- A test handed a session the **system temp folder** as its workspace, and the registry puts a real
  watcher on a session's workspace. On a GitHub runner that folder has a short 8.3 name, libuv then
  fails an internal assertion and **aborts the process**, taking the whole file down with it — while
  the same file ran green locally. The fixture now lives inside the repository, under a folder git
  already ignores, which always has a long name. It is the same cure the watcher's own tests took on
  13/09; it had simply never been applied here.
- Two guard tests asserted as a hard premise that `/Users` and `src` answer yes to the disk. That is
  true on the machine where they were written and false on a runner working from `D:`. The premise is
  now declared, and the case is skipped with its reason when it does not hold. What those tests
  actually watch — a malformed folder is refused and no child process starts — is unchanged.
- One cache test relied on a new file moving the containing folder's mtime. It does on this machine's
  NTFS; it did not on the runner. The test now moves the mtime itself, so it measures the cache
  rather than the timestamp resolution of whatever disk it runs on.

## desktop-v0.1.6 — 2026-09-14 (tag only, no release published)

Everything below it was prepared and never reached anyone: `desktop-v0.1.5` was written but never
tagged, and the five tags before it stopped at the gates. This one carries all of that work plus
what the product gained since.

### Added
- **A message queue that belongs to the session, not to the window.** Type while a run is going and
  the message waits its turn; open the same session in another window, or reload, and the queue is
  still there with its position. After you stop a run the queue says it is paused instead of
  promising to send at the end of a turn that is no longer running.
- **The model can edit a file** instead of rewriting it whole, and that edit asks for its own
  permission.
- While the model is thinking you now see **one** indicator, and it says what the model is thinking
  about. That reasoning is **compressed rather than hidden**, and it survives a reload — reopening a
  session no longer loses how much the model reasoned.
- `TALOS_MCP_STARTUP_CONCURRENCY` (1..8, default `1`): how many trusted MCP servers start at once
  when a session begins. Starting a server is waiting, not computing, so raising it shortens
  startup when you trust several servers. Off by default, and any malformed value falls back to `1`
  rather than refusing to start.

### Fixed
- Changing your mind mid-run is no longer treated as a failure: no red card, no error wording, and
  pressing Enter twice does not redirect the run any more.
- A session that is still alive reopens as alive, phantom turns no longer appear in the list, and a
  stopped run does not colour its tick red.
- The terminal kept its whole output in memory when a single burst was larger than the declared
  200,000-byte cap — a `cat` of a big file, for instance. The cap now holds in that case too, and
  the trim never splits a UTF-8 character, so nothing the shell never wrote can appear on screen.
- A terminal watched from a second window was treated as abandoned and killed ten minutes later.
  "Orphaned" now means nobody is watching it.
- Two overlapping scheduler ticks could start the same automation twice — two real, paid sessions.
  One turn at a time now.

### Security
- File names coming from the model can no longer step outside the Notes, Tasks and Memory folders.
  Confirmed live before it was fixed: a delete removed a file outside the store.
- `.mcp-trust` and `.plugin-trust` are control files, like `.hooks-trust` already was. Without that,
  a write tool could grant itself trust for MCP servers and plugins with no approval.
- Exporting a Library file into the workspace now reads bytes as bytes. A `.docx`, a `.pdf` or any
  other binary used to arrive irreversibly corrupted while the tool reported success with a byte
  count that was not the file's.

### Changed
- Release notes are now written in English, like everything else that gets published, and they
  carry this changelog section. A tag whose version has no section in this file is refused before
  the build starts.

## desktop-v0.1.5 — 2026-09-13 (never tagged, no release published)

Carries everything below. The five tags before it published nothing, and not once was the product
at fault: every time a test or a build script described the developer's machine instead of the
software.

### Fixed
- The release smoke test could not start on a clean CI machine. It asked the system for the Node
  executable and passed the answer straight to the process launcher, but a machine with more than
  one Node on its path answers with a list, not a single path. The developer's machine has exactly
  one, so the fault was invisible here. It now takes the first match, the one the path would pick,
  and refuses to continue if there is none.

  Worth recording: the run that found this had already installed the application in 81 seconds,
  started it, closed it and uninstalled it, leaving no stray processes, no shortcuts and the user
  data intact. The product passed. Only the script that watches it did not.

## desktop-v0.1.4 — 2026-09-13 (tag only, no release published)

Carries everything below. The four tags before it published nothing: their release jobs stopped at
the gates, and a published tag is never rewritten, so each attempt gets a new number. Not once was
the product at fault: every time it was a test describing something other than the software.

### Fixed
- Two browser tests that had been failing for days. The first refused an image the app serves at
  runtime, because the test's bundler read the address as a path on disk; addresses are now left to
  the network, exactly as fonts already were. The second waited for a message the product no longer
  writes: the component's wording changed twice after the test was written, so the test hung for
  thirty seconds and reported only a timeout. It now expects what the product actually says, still
  as an exact match, so it fails again if that path stops working.
- Both of those gates now name what they refuse and what they saw instead of failing silently.
  The silent version cost two release attempts before the cause was visible.

## desktop-v0.1.3 — 2026-09-13 (tag only, no release published)

Carried everything below it at the time:

### Fixed
- Test teardown on Windows. A test deleted its temporary folder and the deletion failed with
  "directory not empty", because a file handle closes a few milliseconds after the test ends. The
  same test passed locally and had passed on the previous CI run, which is what a race looks like.
  The deletions in that file now retry briefly, using the options the runtime provides for exactly
  this case, and still fail loudly if the folder never empties. The rest of the suite does the same
  unretried deletion in many other files and is recorded as open work.

## desktop-v0.1.2 — 2026-09-13 (tag only, no release published)

Carried everything below it at the time:

### Fixed
- A test wrote into the drive root and, on a machine where that succeeds (a CI runner running as
  administrator), reached a cleanup path that used a function it had never imported. It now
  imports it, and says out loud that the premise about drive-root permissions does not hold there.
- The folder watcher tests no longer build their fixture inside the system temp folder. On GitHub
  runners that folder has a short 8.3 name, and libuv then fails an internal assertion and
  **aborts the process** instead of failing a test, taking the whole suite down with it. The first
  attempted cure was wrong and is documented as such in the test: resolving the real path does not
  expand short names on Windows. The fixture now lives inside the repository, under a folder git
  already ignores, which always has a long name.

## desktop-v0.1.1 — 2026-09-13 (tag only, no release published)

Compared with the `desktop-v0.1.0` tag:

### Fixed
- Release pipeline: tests that measure the development repository (per-folder agent
  instructions, mockup fidelity, a benchmark against an old commit) now declare themselves
  skipped in the public tree instead of failing; tests that assumed the owner's machine
  (short 8.3 temp paths, a non-writable drive root, Italian PowerShell messages) now hold on a
  GitHub runner too.
- `labs/feature-flags.json` ships with the package: it is product configuration read by the
  server (`TALOS_LABS`).
- First-run: with the local engine selected and no model on disk, the setup screen listed the
  cloud catalogue; it now lists only local models and says when there are none.
- Downloading a model without a licence field answered "Internal error"; the request is now
  rejected up front with the missing field named.
- The session list showed the raw local model identifier (`local:…-gguf`); it now shows a
  readable name.

## desktop-v0.1.0 — 2026-09-13 (tag only, no release published)

**What it does not do yet:** it is not code-signed (Windows shows SmartScreen), it does not
update itself, it ships no GGUF models (download them from the app), and it has not been tested on
Windows 10 1809 nor on a machine without a Vulkan driver. With very small models a run that uses
a tool may stop at the second turn.

### Added
- **Electron 44.3.0** shell of the same TALOS interface, with Node included, local service,
  kernel and context engine.
- **Per-user NSIS installer**, no administrator rights, **unsigned**, plus a complete zip; user
  data is kept after uninstall.
- **llama.cpp b10517** engine, CPU and Vulkan builds, bundled and verified by SHA-256; GGUF
  models are not bundled.
- The local engine is chosen from the machine: Vulkan only if it lists a device; if the card is
  missing or lost while loading, the model restarts once on the processor; **Local engine** menu
  (Automatic · Graphics card · Processor); engine state in the Model Lab.
- Windows release workflow for `desktop-vX.Y.Z` tags: regression gates, build, silent install /
  start / reload / uninstall smoke test, SHA-256 sums and provenance attestations.

### Changed
- Project licence: **AGPL-3.0-only** across the monorepo; third-party components keep their own
  licences.
- The public repository is a monorepo: the mobile app in `mobile/`, the desktop in `harness-ui/`
  and `context-engine/`.

### Security
- No telemetry. Remote providers and model downloads use the network only for that action.
- Renderer without Node or preload, context isolation and sandbox on, navigation and new windows
  outside the local origin blocked (official Electron security checklist).

### Measured (owner's machine: Windows 11 Pro 26200 x64, Ryzen 7 7800X3D, ~32 GB RAM)

| Measure | Value |
| --- | --- |
| Installer | **145.0 MiB** (152,067,178 bytes) |
| RAM at rest, shell + service | **611 MiB**, 10 s after the page is ready |
| First visible window | **3.82 s** from the instrumented launch of the installed executable |
| Download of a 639 MB GGUF from Hugging Face, checksum verified | 15 s |
| Model load on Vulkan (0.6B, Q8_0) | 2.1 s |
| First response token, local model, no tools | 125 ms |

Times are measured with Playwright and do not include a manual double-click or SmartScreen;
they are not a guarantee on other machines.
