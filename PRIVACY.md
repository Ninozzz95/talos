# Privacy

This page covers the three TALOS products: the desktop app for Windows, the command-line app (CLI) and the Android app.
Each section names the version it describes. What it says comes from the source code of that version; the desktop public model
list was also measured on the network, while the update checks are described from the code and not yet measured on the
installed app.

None of the three products has a TALOS account, analytics, crash reporting or a server of its own that receives your data.

In all three products, any request over the internet shows your device's IP address to the service that receives it. That service's
own privacy policy applies. What a model provider or another service does with what it receives, including how long it keeps it
and whether it uses it for training, is governed by that provider's terms; TALOS cannot control it.

## TALOS Desktop 0.2.10

### What changed for privacy in 0.2.10

- **A conversation on your ChatGPT plan keeps your OpenAI API key out.** While it runs on the plan, TALOS does not use the
  key for its agents and does not ask OpenAI for the model list with it, in workflow drafts too. If you choose the key
  yourself, it is used as before.
- **Secrets in tool results are hidden on the computer too.** Tokens, passwords and private keys are covered in the chat, in
  the agent terminal and in the Processes page, as on the phone. Download, export and copying the transcript keep the full text.
- **Doctor no longer keeps credentials from git errors.** A password, a token or a user name that git or gh wrote in an error
  message is left out; the rest of the message stays. A refused push says why without the address or anything that looks
  like a key or a password.
- **Connected devices cannot open access by themselves.** Pairing a device, turning on remote control, and opening or
  unblocking a folder for a device can be allowed only on the computer, at every access level.
- **Built-in browser pages stay while you are away.** Minimizing or covering the window no longer closes the page, so your
  sign-in stays: a page you clicked or typed in is kept for 60 minutes without use, any other for 10. If a separate space for
  the session cannot be created, the page is not opened.
- **A new connection that drops is not sent twice.** When a new connection to a provider drops before any answer, TALOS does
  not send the same request again on its own. It can still try again in other cases, for example when the connection had
  already been used or when the provider does not start answering in time.
- **Remote connectors (new).** You can add a connector by its address. After you trust it, TALOS itself connects to that address
  when you send a message in that project (see "What TALOS sends because you chose it").

### What changed for privacy in 0.2.9

- **Report a problem sends only what you see.** The public issue is built on your PC from your description and a fixed list
  of technical fields, with no chat excerpt, and the preview is exactly what the link carries. Every secret in your keyring is
  checked first; if the keyring cannot be read, a report with chat or logs is refused. With `TALOS_OFFLINE=1` nothing is
  opened: you can copy the report or save it to a file.
- **Offline mode covers the context window too.** With `TALOS_OFFLINE=1` the context-window read from `openrouter.ai` sends
  no request (see the table below).
- **No spell-check dictionaries from the network.** Spell check is off in every TALOS window, so nothing is downloaded from Google.
- **Claude subscription (new, off by default).** TALOS starts your own Claude Code program with its usage data and error
  reports turned off, unless you set those values yourself.
- **Chrome link (new, preview, off by default).** The extension you install in Chrome comes with the next version; until then
  no tab can be shared. Once it is out, a tab you share sends its address and page elements to the model, like any tool result.
- **Faster start of an answer.** When you open a chat with a cloud model whose key you set, TALOS opens the connection to that
  provider at once with an empty `OPTIONS /` request: no key, no chat content. With Anthropic through an API key, a cache
  prewarm may resend what it already sent (described below).
- **Tencent Hy (TokenHub) is a new cloud provider.** It is used only when you add its key; then your chats go to
  `tokenhub.tencentmaas.com`.

### In short

- **No TALOS account, no telemetry.** TALOS has no analytics, no crash reporting and no server of its own that receives your data.
- **Your work stays on your computer:** chats, sessions, projects, notes, settings and downloaded models.
- **TALOS goes online on its own only in the cases in the table below**, with what each one sends and how to turn it off, and to
  open early the connection to the provider of the cloud model you picked (described under the table). The public model list is **off by default**: it starts only after you pick
  an OpenRouter model, add an OpenRouter key or turn it on; only the administrator setting described below keeps it off even then.
- **Everything else goes online because you chose it:** a cloud model, a web search, a model download, voice input, remote control,
  a link you open.

### What TALOS sends on its own

| What | Sent to | When | What is sent | How to turn it off |
|---|---|---|---|---|
| Update check | `api.github.com` (the TALOS releases on GitHub) | *From the code, not yet measured on the installed app.* Installed app only: 30 seconds after start, then every 4 hours | A request for the list of TALOS releases, with `User-Agent: TALOS-Desktop` and the headers your system's network engine adds. Nothing about you or your files. | **Settings → Updates → Automatic updates.** When it is off, TALOS does not check, download or install on its own; **Check now** still works when you press it. An administrator can keep it off for the whole computer with the environment variable `TALOS_DESKTOP_AGGIORNAMENTI=off`: the switch then stays off. |
| Update download | `github.com` | *From the code, not yet measured on the installed app.* Only when a newer TALOS release exists and the check above is on | The signed update manifest, read through the app window's browser engine (with its own browser user agent); then the update description and the installer, downloaded by electron-updater with `User-Agent: electron-builder`. Nothing about you or your files. The installer is verified against the signed manifest before it is installed. | Same switch as above. |
| Public model list | `openrouter.ai` | **Off by default.** Once you pick an OpenRouter model, add an OpenRouter key or turn it on (never with the administrator setting in the last column): when the window opens, then at most once every 10 minutes when a screen needs the list; also during a chat, to learn whether the model can read images. If a read fails, TALOS tries once more after 30 seconds, then at most once every 10 minutes. | An anonymous request for OpenRouter's public model catalogue (`GET /api/v1/models`, user agent `node`). No key, no chat content, no identifier. | **Settings → Security and privacy → Public model list**: while it is off, the model picker uses the list built into TALOS and says so. With this switch off, picking an OpenRouter model or adding an OpenRouter key is your choice to use OpenRouter, so TALOS reads the list again: one request when the window opens, then as described in this row. An administrator can keep it off for the whole computer with the environment variable `TALOS_HARNESS_UI_CATALOGO_PUBBLICO=off`: the switch then stays off, and TALOS sends no request for the list at all, even with an OpenRouter key and an OpenRouter model chosen. |
| Cloud agent (a task handed to another model) | The provider of the agent the model picked: `openrouter.ai` for an OpenRouter agent, OpenAI for your ChatGPT plan, or the direct provider whose key you added | *From the code, not yet measured on the installed app.* Only for a provider you switched on yourself, by adding its key or signing in to your ChatGPT plan: switching it on is your consent, also for a chat on a local model. During a chat, the model may then hand a task to one of those agents. With no OpenRouter key, no OpenRouter agent is offered. | The task the model writes for the agent, plus the context the chat passes along with it, sent with your key or your ChatGPT sign-in. The agent's answer comes back into your chat. Each hand-off shows a row in the chat that names the agent and says the task went to the cloud; at the end it adds the tokens and, when the provider reports it, the cost. | **Settings → Model Lab**: **Remove key** for that provider, or **Disconnect ChatGPT**; its agents leave the list. An administrator can turn off every cloud agent for the whole computer with the environment variable `TALOS_HARNESS_UI_CATALOGO_PUBBLICO=off`. |
| Context window of a cloud model | `openrouter.ai` | **On by default**, for a cloud model whose name has the form `author/model` (the way OpenRouter names models); never for a local model. In the background during a chat with that model and when you open the card that shows the model's context window: at most once every 10 minutes per model, or once a minute after a failed read. | An anonymous `GET https://openrouter.ai/api/v1/models/<author>/<model>/endpoints`: the model's name is in the address. No key, no chat content, no identifier. | The public model list switch does not stop it. `TALOS_OFFLINE=1` does: TALOS then sends no request and uses the context window it already knows for the model (what you set, the model list, or a cautious default). It also stops while you use a local model. |

An administrator can turn off every row above with one variable, `TALOS_OFFLINE=1`: it works as both
variables of the last column together, and it also stops the context-window row. In the names of these variables, *aggiornamenti* is Italian for "updates" and *catalogo
pubblico* for "public catalogue".

When you open a chat with a cloud model whose key you set, TALOS opens the connection to that provider before your first message,
with an empty `OPTIONS /` request: no key and no chat content.

The spell checker of the built-in browser engine is off in every TALOS window, so it downloads no spell-check dictionaries from Google.

### What TALOS sends because you chose it

- **Cloud models.** When you use a cloud model, the conversation, the files you attach and the results of the tools the model runs go
  to the provider you chose (for example OpenRouter, OpenAI, Anthropic, Google, DeepSeek, Mistral), with your key or your ChatGPT sign-in.
  Automations you create do the same when they run. A local model sends nothing to a provider, except a task it hands to a cloud
  agent (next item). TALOS also reads the context window of the model from
  `openrouter.ai`, as in the table above.
- **Cloud agents for delegated tasks.** The task (and, if the model asks for it, the conversation so far) goes to the agent's
  provider as described in the table above, even from a conversation on a local model.
- **Google Gemini with your key.** Every chat request to the Gemini API carries `store: false`. In Google's words, this field
  "configures the logging behavior for a given request" and "takes precedence over the project-level logging config"; Google stores
  Generate Content requests by default only for paid-tier projects created on or after 26 October 2026, and keeps those logs up to
  55 days. The field covers only that logging: what else Google keeps is set by Google's own terms. Gemini models reached through
  OpenRouter go by OpenRouter's rules, not this field. With Gemini reached at an address of your own (a base URL other than
  generativelanguage.googleapis.com, for example a proxy) TALOS does not add the field. If Google rejects the field, the request
  is sent once more without it, and TALOS writes that in its log.
- **Model lists for direct providers.** After you add the key of a direct provider, the model picker reads the public catalogue at
  `models.dev`. Your key is not sent. The copy is kept for 4 hours.
- **Web search.** When you or the model search the web, the search text goes to the search service set in Settings → Agent tools and permissions: DuckDuckGo
  by default (no key; the request names TALOS in its user agent), or Brave, Tavily, SearXNG or an address you choose. The icons of the
  result sites are fetched by TALOS from each site, once, and kept for 30 days.
- **Web pages** that you or the model open are fetched from those sites.
- **Local models.** Searching and downloading a model in the Model Lab uses Hugging Face.
- **GitHub features** use the `gh` program with your own GitHub account.
- **Remote control** is off by default. When you turn it on, TALOS uses iroh's default number0 setup: if a direct connection is not
  possible, traffic goes through the free relays run by number0 (the makers of iroh), and the PC's public key and current network
  addresses are published to number0's discovery service so the phone can find it. With a relay you run yourself, the PC uses
  iroh's minimal setup with only that relay. The phone does the same only when the relay address carries its access token
  (`?token=`). **Known limit of this version:** with a relay address without a token, the phone uses the number0 setup (number0's
  relays and discovery service) and only tries your relay first, so number0 sees the phone's public key and IP address. The connection
  between phone and PC is QUIC with TLS 1.3, keyed by the two devices' own keys: a relay forwards encrypted packets and sees the IP
  addresses and the public keys of the two devices, and the size and timing of the traffic, not the content. Turn it off in Settings → Connected devices.
- **Phone notifications.** To wake the phone, the PC sends an encrypted Web Push that carries only a random id (no title, no text,
  no conversation name). For the Android app the PC sends it to the push address the phone gave when you paired it: the app uses
  the push distributor built into the UnifiedPush library, which delivers through Firebase Cloud Messaging and Google Play services,
  so the push goes through Google's servers and Google can see that a push arrived, when, and its size; in a phone browser it
  goes through that browser's push service. The PC sends one only when something waits for you (a permission card, a question, a
  long task that ended), at most once every 10 seconds per phone.
- **TALOS Cyber.** When you turn on the cyber features and install the TALOS-Kali environment, TALOS downloads the official Kali Linux
  WSL image and its checksum list from `kali.download`, over HTTPS only, and checks the image against a hash fixed in this version.
- **Voice input.** Dictation does not work yet on the PC. Pressing the microphone button can still start the speech recognition of
  the app's built-in browser engine (the Web Speech API). In Chromium-based engines, like the one inside the app, this recognition
  runs on a Google server, so your voice may be sent to Google under Google's own terms. TALOS shows no question of its own before
  the microphone starts.
- **Claude subscription** (in versions that have it, off by default). When it is turned on, TALOS starts the Claude Code program
  (`claude`) that you installed and signed in to yourself, and your requests go through it. That program talks to Anthropic under
  Anthropic's own terms and privacy policy. TALOS starts it with `DISABLE_TELEMETRY=1` and `DISABLE_ERROR_REPORTING=1`, which
  tell it not to send usage data or error reports. If you set either variable yourself, your value is passed on unchanged: your
  choice always wins. Anything else it sends on its own is covered by Anthropic's terms.
- **Chrome extension** (off by default; it works only when the environment variable `TALOS_ESTENSIONE_CHROME=1` is set,
  *estensione* being Italian for "extension"; the extension's source is published with this version). When it is on and
  you share a Chrome tab with TALOS, the model receives the tab's address and a list of the page's elements from its
  accessibility tree (their names and roles), like any other tool result: with a cloud model, they go to its provider.
- **Report a problem** and links in the chat open your own browser. TALOS itself sends nothing; you decide whether to submit.
- **Signing in with ChatGPT.** The sign-in sends OpenAI (`auth.openai.com`) a random id made for this installation.
- **MCP servers and connectors you add.** A local server runs as its own program. What the model sends it, and what it does with
  it, goes to the services it talks to, under their own terms. A server started with `npx` may first download its package from the
  npm registry. For a remote connector, one you add by its address, TALOS itself connects to that address, only after you trust
  the connector: it does so when you send a message in that project, even if the model does not use the connector. The service
  at that address sees your IP address and receives what the model sends it, under its own terms.

### What the model provider receives

With a cloud model, each session sends the provider, besides your messages:

- the files you attach, the files the tools read and the results of the tools the model runs;
- the full path of the working folder (on Windows it usually contains your Windows user name) and the platform: Windows or
  Linux (WSL), and where the shell runs, with the Linux path of the same folder when the shell can run in Linux;
- the project instructions in that folder (`AGENTS.md` or `CLAUDE.md`) and a map of the folders of the workspace;
- a work sheet taken at the start of the session: the names of the folder and of the project, the Git branch, the number of
  unsaved files, the last three commits (short id and subject, not the author or the email), the project's manifest files and
  check commands, the permission of the turn and the name of the model;
- your saved memories, at the start of each new session: the most recently updated first, up to about 3,500 characters in all and 2,000 per
  memory, as they were when the session started (a memory you delete is no longer sent; sub-agents get none, and a memory that
  looks like an injected instruction is left out);
- an identifier of the conversation, so the provider can keep its requests together for caching: OpenRouter gets a hash of the
  TALOS session id (`session_id`), which is a random id made for each session, so it changes with every session (without a
  session id it gets a key like the one below); OpenAI, your ChatGPT plan and the other providers that support it get a key
  (`prompt_cache_key`) that is a hash of the model, the instructions, the tools and the messages up to your first one. That key
  stays the same for the requests of that conversation and changes only when the start of the conversation differs: two
  conversations that begin the same way in the same folder get the same key. Your ChatGPT plan also receives that same key in
  the `session-id` and `thread-id` headers. These values are not tied to your device or your account;
- with computer use turned on (it is off by default), the screenshots its tools take: they show whatever is on the screen at that
  moment, including the windows of other apps;
- the date, the time and your time zone only when the model asks for them with its clock tool.
- with Anthropic through an API key, a cache prewarm: when you start typing in a chat after at least 4 minutes since its last
  turn, TALOS may resend the same prompt prefix it already sent for that chat (tools, system instructions and earlier
  conversation up to the cache point) with `max_tokens` 0, to warm the provider cache, at most once every 270 seconds.
  Nothing new is sent. It never runs with your Claude subscription or through OpenRouter, and its usage is counted
  apart as "prewarm". **Settings → Agent tools and permissions → Cache prewarm (Anthropic)** turns it off.
- when you open a chat with a cloud model whose key you set, an empty `OPTIONS /` request to that provider's address, to open
  the connection before your first message: no body, no key, no chat content. It is not sent to a local model or to an
  address you set yourself.

TALOS does not add the name of your computer or of your account by itself; the folder path usually contains the account name.
A local model sends none of this to a provider, except a task it hands to a cloud agent (see above).

### What stays on your computer

- Settings, sessions, chats, notes, memory, remote-control settings and downloaded models: `%APPDATA%\TALOS`.
- Browser data and temporary files of the app window: `%LOCALAPPDATA%\TALOS`.
- Provider keys, sign-in tokens and the remote-control identity: Windows Credential Manager.
- The local service listens on `127.0.0.1` only. Local models run on your PC (llama.cpp included); Ollama and LM Studio are reached on
  `127.0.0.1`. The computer-use helper is a trimmed build of an open-source driver: its update check, telemetry and downloads were
  removed, and its build stops if their HTTP and telemetry libraries come back. It still uses local connections on `127.0.0.1` (its
  control channel and a browser's debugging port). The operating system does not block other connections.
- When you uninstall, you can choose to delete the data and the keys.

## TALOS CLI 0.7.3

### In short

- **No telemetry.** The CLI has no analytics and no crash reporting.
- **Your work stays on your computer:** settings, sessions and caches are in your user folders (below).
- **The CLI goes online on its own only in the cases in the table below**, with how to turn each one off.
- **Everything else goes online because you chose it:** a cloud model, a web search or web page, an update you ask for, remote control.
- **No voice input:** the CLI does not use the microphone.

### What the CLI sends on its own

| What | Sent to | When | What is sent | How to turn it off |
|---|---|---|---|---|
| Model sizes and prices | `models.dev` | **On by default.** In the background when a session needs a model's size or price; the copy is kept for 4 hours. | An anonymous `GET https://models.dev/api.json`. No key, no chat content. | `talos config set catalog.modelsDev false`, or the environment variable `TALOS_MODELS_DEV=off`, or `TALOS_OFFLINE=1`. `talos doctor` says whether it is on and why. |
| Public model list | `openrouter.ai` | **Off by default**, with the same rules as the desktop app: it opens only when you add an OpenRouter key, pick an OpenRouter model or turn it on. | An anonymous request for OpenRouter's public model catalogue. No key, no chat content. | The saved preference, or the environment variable `TALOS_HARNESS_UI_CATALOGO_PUBBLICO=off` (zero requests, even with an OpenRouter key), or `TALOS_OFFLINE=1`. |

### What the CLI sends because you chose it

- **Cloud models.** The conversation, the files you attach and the results of the tools the model runs go to the provider you chose,
  with your key or your ChatGPT sign-in. With a local model (Ollama, LM Studio, llama.cpp) the conversation stays on your
  computer, unless the model hands a task to a cloud agent of a provider you switched on.
- **Web search and web pages.** When you or the model search the web, the search text goes to the search service you set
  (DuckDuckGo by default, no key). A web page the model opens is fetched from its site, after the CLI asks you ("Open this address?")
  unless your permission rules already allow it.
- **Updates.** The CLI never checks for updates by itself. `talos update` asks `api.github.com` for the list of TALOS releases, or
  `registry.npmjs.org` when the CLI was installed with npm.
- **Remote control.** The first time you run `talos remote`, the CLI downloads its network component from `registry.npmjs.org`.
- **Signing in with ChatGPT.** The sign-in sends OpenAI (`auth.openai.com`) a random id made for this installation.
- **MCP servers you add** run as their own programs. What the model sends them, and what they do with it, goes to the services
  they talk to, under their own terms. A server started with `npx` may first download its package from the npm registry.

### What the model provider receives

The CLI starts each session with the same code as the desktop app, so with a cloud model each session sends the
provider, besides your messages:

- the files you attach, the files the tools read and the results of the tools the model runs;
- the full path of the working folder (on Windows it usually contains your Windows user name) and the platform, with where the
  shell runs;
- the project instructions in that folder (`AGENTS.md` or `CLAUDE.md`) and a map of the folders of the workspace;
- a work sheet taken at the start of the session: the names of the folder and of the project, the Git branch, the number of
  unsaved files, the last three commits (short id and subject, not the author or the email), the project's manifest files and
  check commands, the permission of the turn and the name of the model;
- your saved memories, at the start of each new session: the most recently updated first, up to about 3,500 characters in all and 2,000 per
  memory, as they were when the session started (a memory you delete is no longer sent; sub-agents get none, and a memory that
  looks like an injected instruction is left out);
- an identifier of the conversation, so the provider can keep its requests together for caching: OpenRouter gets a hash of the
  TALOS session id (`session_id`), which is a random id made for each session, so it changes with every session (without a
  session id it gets a key like the one below); OpenAI, your ChatGPT plan and the other providers that support it get a key
  (`prompt_cache_key`) that is a hash of the model, the instructions, the tools and the messages up to your first one. That key
  stays the same for the requests of that conversation and changes only when the start of the conversation differs: two
  conversations that begin the same way in the same folder get the same key. Your ChatGPT plan also receives that same key in
  the `session-id` and `thread-id` headers. These values are not tied to your device or your account;
- the date, the time and your time zone only when the model asks for them with its clock tool.

A local model sends none of this to a provider, unless it hands a task to a cloud agent of a provider you switched on.

### What stays on your computer

- Windows: settings in `%APPDATA%\TALOS-CLI`, data and caches in `%LOCALAPPDATA%\TALOS-CLI`. Linux and macOS: `~/.config/talos-cli`,
  `~/.local/state/talos-cli` and `~/.cache/talos-cli` (or the folders set by the `XDG_` variables).
- Provider keys and the ChatGPT sign-in: the system keyring (Windows Credential Manager on Windows, the Keychain on macOS), an
  environment variable you set yourself, or, if you choose it, memory only for that run. Search settings are kept in
  `search-source.json` in the data folder; a search key goes to the keyring.
- To delete your data, delete those folders; to delete a key, remove it from the system keyring.

## TALOS for Android 0.1.54

### What changed for privacy in 0.1.54

- **The Code workspace runs on the core of TALOS Desktop 0.2.9** (0.1.53 ran on the core of 0.2.6). The desktop rows that
  apply to the Code workspace, listed after the table below, are the ones of the TALOS Desktop section above as of 0.2.9
  (what changed in 0.2.10 is not in 0.1.54).
- **Artifacts can no longer open WebRTC connections.** The artifact window already blocked network requests; with Android
  System WebView 152 or later it now also blocks connections to a STUN or TURN server chosen by the page. On an older WebView,
  or when its version cannot be read, the window does not open the artifact.
- **Opening a file no longer shows the share sheet.** «Open» on a Library file or on a file received from your PC asks Android
  only for the apps that open that type, so a private document is no longer one tap away from a Direct Share contact. The share
  sheet appears only if no app opens the file and you tap «Share…».
- **Keys and passwords in the results of tools are covered on the screen** of the Code workspace. The model and the saved session
  still receive and keep the real text, as before.
- **The card for writing a secret file** such as `.env` shows the text the model proposes, with secrets masked by their shape.
  Nothing leaves the phone because of it.

### In short

- **No telemetry.** The app has no analytics, no crash reporting and no push server of its own; notifications from your PC arrive
  through the push distributor built into the app, which uses Google's push service (below).
- **Your work stays on the phone:** chats, settings and models are in the app's own storage, and Android backup is turned off for it.
- **The app goes online on its own in the cases below:** the update check and the price list in the table and, while the Code
  workspace runs, the desktop rows and the early connection described after the table.
- **Everything else goes online because you chose it:** a cloud model, a web search or web page, a model download, voice input, the
  connection to your PC.

### What the app sends on its own

| What | Sent to | When | What is sent | How to turn it off |
|---|---|---|---|---|
| Update check | `api.github.com` (the TALOS releases on GitHub), then `github.com` for the download | **On by default**: once a day; the download waits for Wi-Fi by default | A request for the list of TALOS releases, with `User-Agent: TALOS-mobile/<version>`. Nothing about you or your files. | **Settings, Automatic updates.** |
| Price list | `openrouter.ai` | Only to estimate the cost of an answer from a cloud provider that does not report it; at most once a day, also when it fails | An anonymous `GET https://openrouter.ai/api/v1/models`. No key, no chat content. | Use a local model or OpenRouter, whose answers report their own cost. |

**Code workspace.** When you open it, the phone runs the same engine as TALOS Desktop, and the app does not set `TALOS_OFFLINE` for
it. While it runs, these rows of the desktop table apply to the phone as well: *Context window of a cloud model* (on by default with a
model named `author/model`), *Public model list* (off by default, with the same rules), and the `models.dev` list after you add a
direct provider's key. What you do in the Code workspace (cloud models and agents, web search, web pages) may send what the desktop
section describes for it.

**Early connection to your provider.** When you send the first message of a new Code session with a cloud model whose key you
added, the app opens the connection to that provider before the request is ready, with an empty `OPTIONS /` request. It carries no
key and nothing you wrote, and goes out at most once every 30 seconds to the same provider address.

### What the app sends because you chose it

- **Cloud models.** The conversation, the files you attach and the results of the tools the model runs go to the provider you chose,
  with your key or your ChatGPT sign-in. This includes what a phone tool reads (for example a contact, a calendar event, your location or a notification)
  when the model uses that tool in a chat with a cloud model.
- **Web search and web pages.** When you or the model search the web, the search text goes to the search service you set:
  DuckDuckGo by default (no key; the request names TALOS in its user agent), or Brave, Tavily, SearXNG or an address you choose.
  Web pages that you or the model open are fetched from those sites. After each web search (except with Brave) the app saves up
  to 10 result links in your Library and, in the background, fetches each result page once, with its icon and its preview image
  (which may be on another server), so those sites see your phone's IP address even if nobody opens the page. Opening the
  Library also fetches them for links saved before this existed. There is no separate switch: with no search service set, there
  is no web search and nothing is saved.
- **Local models.** Searching and downloading a local model uses Hugging Face (`huggingface.co` and its download server).
- **Signing in with ChatGPT.** The sign-in sends OpenAI (`auth.openai.com`) a random id made for this installation.
- **HTML previews.** Opening the preview of an HTML file may load images or fonts that its styles take from other sites.
- **Reading aloud** uses the phone's text-to-speech engine; some engines (for example Google's) may use network voices, which
  send the text to their service under their own terms.
- **Images in messages.** When text the app shows (for example a chat answer or a model's description) contains an image from
  Hugging Face's image server, `cdn-uploads.huggingface.co`, the app loads that image from there.
- **Voice input.** By default, voice input uses your phone's own speech recognition service (on most phones, Google's), which may
  send your voice over the internet under its own terms. If you download the on-device speech recognition model (about 670 MB, from
  `huggingface.co`, at a fixed revision checked against fixed hashes), dictation in the chat and in the Code workspace uses it
  instead, and there your voice stays on the phone; if it cannot start, dictation falls back to the phone's service. Elsewhere in the
  app (for example the assistant bar), the phone's service may still be used.
- **Connection to your PC.** When you pair the phone with TALOS Desktop, they talk through number0's relays and discovery service by
  default, or through the PC's own relay when its address carries an access token. **Known limit of this version:** when the PC's
  relay address has no token, the phone also uses number0's relays and discovery service (see the desktop section above). The phone
  keeps the PC's identity and relay for that pairing. The pairing QR code is read by Google Play services' code scanner.
- **Notifications.** When the PC needs you (a permission card, a question, a long task that ended), it wakes the phone with an
  encrypted push that carries only a random id, delivered by the push distributor built into the app, which uses Firebase Cloud
  Messaging through Google Play services; Google can see that a push arrived, when, and its size. The app then connects to the PC and shows the notification itself,
  after you allow notifications.

### What the model provider receives

With a cloud model, each request sends the provider, besides your messages:

- the files you attach and the results of the tools the model runs, including what a phone tool reads (for example a contact,
  a calendar event, your location or a notification);
- the list of the tools the model may use, the name of the model, the tone you chose and the language of the app;
- the memories you select for the chat;
- a caching key (`prompt_cache_key`): to OpenAI, one computed from the instructions and the names of the tools, so it is the
  same for chats with the same settings; to your ChatGPT plan, one computed from the start of the conversation. The key is
  not tied to your device or your account;
- the date, the time and your time zone only when the model asks for them with its clock tool.

The app does not add the name of your phone or of your account by itself. The Code workspace sends what the desktop section says.
In the chat, a local model sends none of this to a provider.

### Permissions the app declares

Android asks you before the app can use the camera, the microphone, your contacts, your
calendar, your location or notifications, and you can withdraw each one in Android settings. Notification access and the
accessibility service work only after you turn them on yourself in Android settings.

- **Camera:** declared for taking a picture to attach; pictures you choose from the gallery go through Android's Photo Picker, and
  the app declares no permission to read your photos.
- **Microphone:** for voice input. By default your phone's speech recognition service (on most phones, Google's) handles your
  voice and may send it over the internet; with the on-device model you downloaded, the chat and the Code workspace keep it on the
  phone (see *Voice input* above).
- **Contacts (read):** for the phone tools that act on a person by name, for example sending a message to a contact.
- **Calendar (read and write):** for the calendar tools; each write first shows a consent card.
- **Location (precise or approximate, your choice):** for questions that need where you are; there is no background location
  permission.
- **Notifications:** to show notifications. **Notification access** (a listener service) lets the notification tools read your
  notifications; the **accessibility service** lets the agent read what is on the screen.
- **Gmail labels and counts:** a Gmail permission that gives label names and counts, not the text of your emails.

The app also declares permissions that Android grants without asking you. Each is listed with the use the app's manifest gives
for it:

- **Internet and network state:** to reach the services in this page.
- **Installing its own updates** (`REQUEST_INSTALL_PACKAGES`, `UPDATE_PACKAGES_WITHOUT_USER_ACTION`): declared for the automatic
  update, which installs the app's own APK from GitHub. The first time, Android asks you to allow installs from TALOS.
- **Running in the background** (foreground services of type data sync, special use and microphone, `RUN_USER_INITIATED_JOBS`):
  declared to keep a long task, a large model download or a voice capture going when you leave the app, with a notification shown.
- **Battery optimization exemption** (`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`): declared so the app can ask you to exempt it,
  because some phones freeze it in the background.
- **Start after a restart** (`RECEIVE_BOOT_COMPLETED`): declared for Android's job scheduler, so a scheduled task is not lost
  when the phone restarts.
- **Wallpaper** (`SET_WALLPAPER`): to set a picture as the wallpaper. **Alarms** (`SET_ALARM`): to ask the clock app to create an
  alarm; the clock app creates it.
- **Vibration and audio settings** (`VIBRATE`, `MODIFY_AUDIO_SETTINGS`).
- **Bring a TALOS screen to the front** (`REORDER_TASKS`): declared to show a TALOS task you opened; it gives no access to the
  tasks of other apps.
- **A OnePlus and OPPO settings permission** (`oplus.permission.settings.LAUNCH_FOR_EXPORT`): declared to open the exact settings
  screen on those phones.

Libraries the app uses (for example Google's push service) may add permissions of their own.

What a tool reads stays on the phone with a local model; with a cloud model it goes to that provider, as described above.

### What stays on the phone

- Chats, settings and downloaded models: in the app's own storage. Android backup is off for the app (`allowBackup="false"`), and its
  database, preferences and key vault are also excluded from cloud backup and device-to-device transfer.
- Provider keys: encrypted with AES-GCM under a key held in the Android Keystore; only the encrypted value is kept, in the app's
  private preferences. The ChatGPT sign-in is kept in the same secure storage, based on the Android Keystore.
- Your Library (saved files and the pages of saved search results) and the pairing with your PC (its id and name) are kept in the
  app's own storage too.
- To delete everything, uninstall the app or clear its storage in Android settings.

## TALOS for Android 0.1.56

There was no public 0.1.55. The 0.1.54 section above also describes 0.1.56, except for what is listed here:

- **The Code workspace runs on the core of TALOS Desktop 0.2.10.** The desktop rows that apply to the Code workspace are the ones
  of the TALOS Desktop 0.2.10 section above.
- **More forms of secrets are covered** on cards, in command logs, in problem reports and in the results of tools on the screen,
  for example an `Authorization: Basic` header. The cover does not know every secret, and the model and the saved session still
  receive and keep the real text of the results, as before.
- **The card for a settings change** masks a value that looks like a secret.
- **Your choice about photos counts everywhere.** With «never», a photo does not go to an outside model from the chat, the
  assistant bar, a resend, a retry or a tool; with «ask», the app asks first and names who receives the photo. If the saved choices
  cannot be read, they start again closed and the app says so.
- **App lock.** If the saved PIN cannot be read, the app can be opened with the screen lock of the device. Android does that check;
  the app only learns whether it succeeded.
- **Web search.** When the model you use has a web search of its provider (OpenAI, a ChatGPT plan, Anthropic, and OpenRouter for
  models whose provider offers one), the search text goes to that provider, in a separate request that does not carry the chat. The
  app says who receives it the first time. DuckDuckGo receives the search text only for models without such a search, or when you
  choose it in Settings; a search service of your own still gets it when you set one.
- **External agents of your computer.** This needs TALOS 0.2.11 on your computer, the next version of the computer app: the phone
  can then start a chat with Claude or Google Antigravity there. Your request goes from the phone to your computer, and from there
  to Anthropic or Google under your own plan. The phone never signs in to them and cannot turn them on or off: only the computer
  can.
- **Problem reports** say when their text still holds the path of a folder, before you send them.
- **No new Android permission** is declared by the app, and it contacts no new service on its own.

## TALOS for Android 0.1.53

The 0.1.54 section above also describes 0.1.53, except for what is listed under «What changed for privacy in 0.1.54»: in
0.1.53 the Code workspace ran on the core of TALOS Desktop 0.2.6, artifacts could open WebRTC connections, «Open» on a file
handed it to Android's share sheet, and the results of tools were shown without covering keys and passwords.

## How long data is kept

None of the three products deletes your work on a timer: what is listed here stays on the device until you delete it.

- **Desktop.** Sessions, chats, notes, tasks and memory stay in `%APPDATA%\TALOS` until you delete them. A whole session can be
  deleted from its menu (**Delete**: the transcript is removed from disk); notes, tasks, memory items and single messages can be
  deleted one by one. The app's log, `registro.log` (*registro* is Italian for "log") in the same folder, holds the technical messages
  and errors of the local service, which can include file paths, with known secret values removed; when it grows past about 2 MB it is renamed to `registro.log.precedente` (the previous log), replacing the older one. Web-site icons are kept for
  30 days, model lists for 4 hours. To delete everything, uninstall and choose to delete the data and the keys.
- **CLI.** Sessions stay in the data folder until you run `talos session delete <id>`; the saved output of long commands is deleted
  with its session. Model sizes and prices are kept for 4 hours. In the data folder the CLI also keeps:
  - `logs/console.log`, the console log of the interactive screen (technical messages and errors, which can include file paths), with
    secrets from the environment removed; past about 1 MB it
    is moved to `logs/console.1.log`, replacing the older one;
  - `history/<project>.jsonl`, your last 1,000 prompts per project (older ones are pruned), with secrets masked;
  - `usage/<project>.jsonl`, the tokens and cost of each turn per project; past about 1 MB only the last 60 days are kept.
  A development log is off by default; it is written only when you set `TALOS_CLI_DEV_LOG_DIR` to a folder. To delete any of these,
  delete the file; to delete everything, delete the folders listed above.
- **Android.** Chats stay in the app until you delete them (chat menu, **Delete chat**). The Code workspace writes the output of
  its engine to `harness-ui.log` in the app's private storage (folder `codice-r4`, or `codice` for the fallback engine): the file is
  overwritten each time the engine starts, and the app sets no size limit on it while the engine runs. To delete everything,
  including that log, uninstall the app or clear its storage in Android settings. The app also writes technical traces to
  Android's system log (logcat), which developer tools on a connected computer can read; some of them may include text,
  for example the first words of a sentence being read aloud, a search the model ran among its tools, or the full sentences the
  assistant says while it works on the screen.

## Changes to this page

This page is the file `PRIVACY.md` in the public TALOS repository on GitHub: its history there shows every change and its date.
Each section names the product version it describes. The text for an earlier version stays in that version's release: for
TALOS Desktop 0.2.8, see <https://github.com/Ninozzz95/talos/blob/desktop-v0.2.8/PRIVACY.md>.

## Contact

Questions about privacy: open an issue at <https://github.com/Ninozzz95/talos/issues>. Security problems: use the repository's private
security reporting (Security → Report a vulnerability on GitHub).

