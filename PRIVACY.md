# Privacy

This page describes TALOS Desktop for Windows only. It does not cover the TALOS command-line app (CLI) or the Android phone app yet.
It was checked against the source code of the desktop 0.2.2 candidate on 11 November 2026, and that day the public model list was
also measured on the network; the update check and the update download are described from the code and not yet measured on the
installed app.

## In short

- **No TALOS account, no telemetry.** TALOS has no analytics, no crash reporting and no server of its own that receives your data.
- **Your work stays on your computer:** chats, sessions, projects, notes, settings and downloaded models.
- **TALOS goes online on its own in two cases only:** the update check, and the public model list from OpenRouter. Both are described
  below, with what they send and how to turn them off. The public model list is **off by default**: it starts only after you pick
  an OpenRouter model, add an OpenRouter key or turn it on; only the administrator setting described below keeps it off even then.
- **Everything else goes online because you chose it:** a cloud model, a web search, a model download, remote control, a link you open.

Any request over the internet shows your IP address to the service that receives it. That service's own privacy policy applies.

## What TALOS sends on its own

| What | Sent to | When | What is sent | How to turn it off |
|---|---|---|---|---|
| Update check | `api.github.com` (the TALOS releases on GitHub) | *From the code, not yet measured on the installed app.* Installed app only: 30 seconds after start, then every 4 hours | A request for the list of TALOS releases, with `User-Agent: TALOS-Desktop` and your system language. Nothing about you or your files. | **Settings → Updates → Automatic updates.** When it is off, TALOS does not check, download or install on its own; **Check now** still works when you press it. An administrator can keep it off for the whole computer with the environment variable `TALOS_DESKTOP_AGGIORNAMENTI=off`: the switch then stays off. |
| Update download | `github.com` | *From the code, not yet measured on the installed app.* Only when a newer TALOS release exists and the check above is on | The signed update manifest, read through the app window's browser engine (with its own browser user agent); then the update description and the installer, downloaded by electron-updater with `User-Agent: electron-builder`. Nothing about you or your files. The installer is verified against the signed manifest before it is installed. | Same switch as above. |
| Public model list | `openrouter.ai` | **Off by default.** Once you pick an OpenRouter model, add an OpenRouter key or turn it on (never with the administrator setting in the last column): when the window opens, then at most once every 10 minutes when a screen needs the list; also during a chat, to learn whether the model can read images. If a read fails, TALOS tries once more after 30 seconds, then at most once every 10 minutes. | An anonymous request for OpenRouter's public model catalogue (`GET /api/v1/models`, user agent `node`). No key, no chat content, no identifier. | **Settings → Security and privacy → Public model list**: while it is off, the model picker uses the list built into TALOS and says so. With this switch off, picking an OpenRouter model or adding an OpenRouter key is your choice to use OpenRouter, so TALOS reads the list again: one request when the window opens, then as described in this row. An administrator can keep it off for the whole computer with the environment variable `TALOS_HARNESS_UI_CATALOGO_PUBBLICO=off`: the switch then stays off, and TALOS sends no request for the list at all, even with an OpenRouter key and an OpenRouter model chosen. |
| Cloud agent (a task handed to another model) | The provider of the agent the model picked: `openrouter.ai` for an OpenRouter agent, OpenAI for your ChatGPT plan, or the direct provider whose key you added | *From the code, not yet measured on the installed app.* Only for a provider you switched on yourself, by adding its key or signing in to your ChatGPT plan: switching it on is your consent, also for a chat on a local model. During a chat, the model may then hand a task to one of those agents. With no OpenRouter key, no OpenRouter agent is offered. | The task the model writes for the agent, plus the context the chat passes along with it, sent with your key or your ChatGPT sign-in. The agent's answer comes back into your chat. Each hand-off shows a row in the chat that names the agent and says the task went to the cloud; at the end it adds the tokens and, when the provider reports it, the cost. | **Settings → Model Lab**: **Remove key** for that provider, or **Disconnect ChatGPT**; its agents leave the list. An administrator can turn off every cloud agent for the whole computer with the environment variable `TALOS_HARNESS_UI_CATALOGO_PUBBLICO=off`. |

An administrator can turn off every row above with one variable, `TALOS_OFFLINE=1`: it works as both variables of the last column together.

## What TALOS sends because you chose it

- **Cloud models.** When you use a cloud model, the conversation, the files you attach and the results of the tools the model runs go
  to the provider you chose (for example OpenRouter, OpenAI, Anthropic, Google, DeepSeek, Mistral), with your key or your ChatGPT sign-in.
  Automations you create do the same when they run. Local models send nothing. During a chat with an OpenRouter model, TALOS also
  asks openrouter.ai which providers serve that model and how long a conversation they accept
  (`GET /api/v1/models/<author>/<model>/endpoints`, no key, no chat content), at most once every 10 minutes per model (once a minute while openrouter.ai cannot be
  reached); this goes to the provider you already chose and does not depend on the public model list switch.
- **Cloud agents for delegated tasks.** When the model hands a task to an agent that runs in the cloud, that task (and, if the model asks for it, the conversation so far) goes to that agent's provider even from a conversation on a local model, without a second question: enabling the cloud agent is your consent, and the chat shows a line naming the agent; an administrator turns cloud agents off with `TALOS_HARNESS_UI_CATALOGO_PUBBLICO=off` or `TALOS_OFFLINE=1`.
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
- **Remote control** is off by default. When you turn it on, your phone reaches the PC through a relay: the free relays of number0, the
  makers of iroh (`*.relay.n0.iroh.link`, with address discovery at `dns.iroh.link`), or a relay you run yourself. The PC's public key
  and network addresses are published for discovery; the traffic between phone and PC is end-to-end encrypted. Phone notifications go
  through the push service of the phone's browser. Turn it off in Settings → Connected devices.
- **Report a problem** and links in the chat open your own browser. TALOS itself sends nothing; you decide whether to submit.

## What stays on your computer

- Settings, sessions, chats, notes, memory, remote-control settings and downloaded models: `%APPDATA%\TALOS`.
- Browser data and temporary files of the app window: `%LOCALAPPDATA%\TALOS`.
- Provider keys, sign-in tokens and the remote-control identity: Windows Credential Manager, never in a file.
- The local service listens on `127.0.0.1` only. Local models run on your PC (llama.cpp included); Ollama and LM Studio are reached on
  `127.0.0.1`. The computer-use helper has no network access.
- When you uninstall, you can choose to delete the data and the keys.

## Contact

Questions about privacy: open an issue at <https://github.com/Ninozzz95/talos/issues>. Security problems: use the repository's private
security reporting (Security → Report a vulnerability on GitHub).

