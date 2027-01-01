# Changelog

What changed in each release, written for someone using the app rather than
someone reading the commits. Every version here has a matching tag and a
signed APK under [Releases](https://github.com/Ninozzz95/talos/releases).

Numbers in this file are measured on a device unless a version says otherwise.

## mobile-v0.1.56

A calmer phone interface, a Code screen that keeps up with the computer, and stricter rules for actions that a model only
writes as text. Waiting messages can be edited and reordered from the phone, and a permission can be answered late. A reply
survives when Android closes the app, a backup restored with "Replace" really replaces what is on the device, and your
choices hold the same in the app and in the assistant bar. There was no public 0.1.55.

### Before you update

- **An action written as text no longer runs.** This applies to Ollama and to models on the device that have a native tool
  format. If the model writes a call in its text, TALOS asks it once to make a real call. If it does not, the chat says that
  nothing was done. A model that can only write its calls as text can no longer act through Ollama.
- **Models without native tools ask before every action.** Some models on the device can only write an action as text. TALOS
  now shows a permission card for each action, even with "allow" or a saved "always", and each yes counts once. Only tools
  that read or list go ahead without a card. Tools that can send data out, and those that read private data of the device
  such as location, notifications or mail, still ask.

### Added

- **Edit and reorder waiting messages in Code.** A queued message keeps its place while you edit it, and "Move up" and
  "Move down" change the order. If TALOS has already read the message, your text goes to the composer and is not lost.
  An older computer app keeps the previous behavior.
- **Messages while TALOS is working.** The mode sheet lets you choose when Code reads the messages you send during a run.
  A message read in the middle of the work shows the time at which it was read.
- **Late permissions and plans.** A request can stay open while TALOS does other work, and the card says so. Such a late
  request offers only "allow once" and "deny". If files changed in the meantime, TALOS may ask a second time and the new
  card says why.
- **A card for settings changes.** When TALOS asks to change a setting, the card shows its name, the value before and the
  value after. A value that looks like a secret stays masked.
- **"Choose another model" on a refused answer.** The error card of the last refusal opens the model sheet directly.
- **Resume screen.** It lists your recent work, so you can continue from where you left off.
- **Claude and Google Antigravity from the phone.** This needs TALOS 0.2.11 on your computer, the next version of the
  computer app. When Code runs there, you can choose the agents installed on it, with your own plan, and the chat says when
  one starts, how it ended and how many tokens it used.
  They are turned on and off only from the computer. An agent that you cannot choose stays in the list with the reason.
- **Save or share a file of the computer.** A file that you open from a Code conversation on your computer now has "Save" and
  "Share", also when the phone cannot show it, such as a PDF or a spreadsheet. You see the progress and can cancel. Packages
  and programs can only be saved.
- **Unlock with the device when the PIN cannot be read.** If the saved PIN is damaged and "Retry" does not help, the
  unlock of the device opens the app for that time. You can then set a new PIN in Settings. A device without a screen lock
  offers only "Retry". If the chats cannot be opened, their screens say so instead of looking empty.
- **Ask TALOS to use its own buttons.** In the chat you can ask for what you would do by hand, such as changing a setting,
  scheduling a task, managing chats, memory and Forge tools, or checking for updates. The usual permission cards apply. The model
  never gives itself permissions and never reads or writes a key: for those it opens the right place and you decide.
- **Notices of the core in Code.** The chat now says when a write was not checked, when changed computer use settings were put
  back, when a sub-agent left a branch to merge, when a late line is waiting and when a damaged chat was recovered.

### Changed

- **Web search uses the provider of your model.** With OpenAI, a ChatGPT plan, Anthropic or OpenRouter, the provider that
  answers also does the search, and the chat shows the sources. The provider may charge for it, and TALOS says so the first
  time. DuckDuckGo stays for models without a search of their own, or when you choose it in Settings.
- **Code runs on the core of the computer app 0.2.10.** Phone 0.1.54 ran on the core of 0.2.9.
- **Full access asks less in Code.** At this level there is no card before changing git hooks, git configuration or TALOS
  settings. When Code runs on your computer, this is only for a folder you trust. Critical deletions and credentials still
  ask, and the other access levels ask as before.
- **A notice when Full access skips a card.** Code tells you when git settings or computer use settings changed without
  asking. For git, "Undo" puts the previous files back, as long as TALOS still has them and they did not change again. It
  also tells you when extensions of a project need your approval again.
- **Permission cards from the computer say the action and its object.** The card names what TALOS wants to do, and on what,
  instead of a general sentence. This now covers the library, notes, tasks, memory, research, images, workflows, local
  models, undo, paired devices, remote control and files sent to a device.
- **The engine of Code rests when nobody uses it.** After ten idle minutes the engine on the device stops, to save battery,
  and starts again at the next use. It stays on while a chat, a task or a call to it is running.
- **Code, computers, browser and terminal.** Search, tabs and filters sit together, and every row says where the session
  runs. Pairing a computer starts with short instructions. Browser activity is one list, with a gallery and zoom.
- **Chats and sidebar.** Recent chats come before the tools. Search shows the number of results and the matched text.
  Long titles stop at two lines, with the full title in the chat menu.
- **Model selector.** Long model names wrap instead of being cut on the first line, and search stays on top while the
  results scroll. The model and the time stay readable above each reply.
- **Replies.** Code blocks and tables fit the screen better, and the reply actions are easier to touch.
- **Library, media and export.** The Library, the media panel, the viewers and the export sheet have a new layout. One
  confirmation shows the name of the copy to delete and every link the Library has to it.
- **Permission, image, plan and recovery sheets.** They have a new layout and follow the text size. "Always" opens a second
  step that says what it covers, and a sheet says when its preview is cut.
- **Deep research.** New screens for the plan, the report, its claims and its sources. They show which sources disagree and
  whether a source is intact, changed or unreachable.
- **Memory, Notes and Tasks.** New screens, with checklists in notes and tasks. Before you save, a task says if the change
  removes its schedule. Pause keeps the time and the instruction.
- **Models and providers.** The model page shows free memory, free storage and the local engine. Before a deletion it lists
  the files and the space they free. Each provider shows its own errors next to its key and timeout, and removing a key asks
  you to confirm.
- **One list for all 26 providers.** "Providers and access" had the eight providers of Chat and a separate section for the
  others. Now there is one list with the same card for each, and the ones you have set up come first. The number has not
  changed, and Chat still uses the same eight. The others are marked "Used only by Code", except LM Studio, which works only
  on the computer.
- **Settings.** The settings list, appearance, voice, search and AI defaults have a new layout. After "Forget the key" the
  app checks the store again and says if the key is gone, still saved or could not be checked.
- **Tools, device control, Doctor and problem report.** These screens have a new layout. Before you add an imported tool,
  TALOS shows the permissions it uses and the sites it declares. The tool stays off until you turn it on.
- **First start, app lock, backup, privacy, licenses and updates.** They have a new layout and clearer texts. The updates page
  says when the last check ran. The licenses list now names components that were missing, such as Pocket TTS.
- **Temporary chat.** TALOS asks before you leave a temporary chat that has messages, a draft or attachments.
- **Text size and touch.** Step summaries and the classic Code view follow the chosen text size. The appearance and voice
  sliders and the PIN field are 48 px high, and the PIN sheet scrolls on low screens.
- **Notifications of the chat.** The title is the name of the chat and the text is the start of the last reply, without
  formatting marks. A tap opens that chat, also when the app was closed. TALOS also tells you when a reply fails, in plain
  words, and when a permission waits for you while the app is in the background. After "Stop" there is no "reply ready". If
  your device hides private content on the lock screen, the text of the chat is not shown there.
- **Startup.** The logo is there from the first moment, with no empty screen before it, and its new animation starts at once,
  in the colors of your theme. It lasts about two seconds and is shown whole at every opening while the app loads behind it.
  With the app lock on, the PIN and the fingerprint prompt wait for the end of the animation.
- **Code moves like the rest of the app.** Its panels, tabs, file tree and cards open and close with the same transitions.
  With reduced motion they change at once.

### Fixed

- **The stop button goes back to play.** When TALOS read a reply aloud sentence by sentence, the button stayed on Stop after
  the voice had ended. It now goes back to play by itself. A stop is for the whole reply: the sentences still waiting are
  not read, also when the reply is still arriving. In the assistant bar the button shows Stop while TALOS reads by itself.
  Stopping a reply that is still being written also stops the voice.
- **Very long messages can be read aloud.** Android refuses a text over 4,000 characters, so the reading did not start. TALOS
  now reads such a message in pieces.
- **Scheduled tasks really start.** The Schedule button only wrote a row and Android never received it. A task now starts at
  its time and keeps its result, a missed start is marked instead of running late, and a refusal of Android is shown. Tasks
  scheduled with 0.1.54 or earlier must be scheduled again. While the app lock is on, scheduled tasks do not start.
- Back no longer swings between two screens: it walks the way you came and reaches the chat.
- A usage limit or a refusal sent inside a reply now shows its real reason instead of "malformed response", and a reply
  cut by such a refusal is no longer shown as complete.
- Refusals and errors of a reply in Code appear in the language of the app. An error that TALOS does not know keeps its
  original text.
- If Android closes the app while a reply arrives, the text saved so far stays in the chat, marked as interrupted. TALOS saves
  it every few seconds.
- A message written for Code on a computer stays on the device until the computer confirms it. It is never sent again by
  itself.
- Restoring a backup with "Replace" no longer stops at the first item that is already on the device. Messages written after
  the backup are kept, and the plan says what a backup does not bring back.
- A restore that stops halfway names the section where it stopped. A wrong passphrase or a damaged file is explained in the
  language of the app.
- An update of the chat database that is cut halfway no longer puts your chats at risk or keeps the app from opening. If TALOS
  sets an earlier copy aside, Diagnostics shows its date.
- A Library file that was cut short is no longer offered as complete.
- An attachment missing from an old message no longer blocks the next messages of that chat.
- One saved model that cannot be read no longer erases the preferences of all the others.
- A permission answered in the app or in the assistant bar continues the reply only once. If your answer could not be saved,
  the card comes back and says so.
- The attachments menu of the assistant bar scrolls when the screen is too low.
- Stop also holds the queue when a model on the device is answering, and the partial answer is marked as interrupted.
- Tool calls written by local models no longer stay in the finished reply, in copies, in exports or when read aloud.
- "Delete" on selected chats removes only the chats that are visible on the screen.
- A local model that is already open is no longer marked "Does not fit". If memory cannot be measured, the app says so.
- With no key, address or model saved, the composer asks you to set up a profile instead of refreshing the catalog.
- The dictation language is kept on devices that list a language without a region.
- The deep research plan shows a known price with its date, or says that the price is not known.
- Long questions in the deep research plan wrap instead of being cut to their first words.
- The PDF of a research report names the right source for each claim. In 0.1.54 it named the next one in the list.
- A research report exported to PDF or Markdown follows the language of the app. In 0.1.54 its fixed text was only in Italian.
- A note or a task that could not be read can no longer be overwritten by saving the empty form.
- The context panel shows the real working window, also when the phone drives a computer.
- A terminal tab that could not be closed is tried again and no longer comes back in silence.
- Chat and file names with characters such as ">" or "&" are shown and read aloud as they were written.
- A message with an attachment is no longer refused in a temporary chat.
- A photo in your message is no longer lost when you approve an action after TALOS was restarted. If the photo cannot be read
  again, or may not leave the device, the model is told.
- The result of a model probe is kept also for a ChatGPT plan and for models on the device.
- The wait after wrong PINs ends also when the clock of the device was wrong for a while.
- The problem report sheet says when its text contains the path of a folder, which may include your name.

### Security

- A shell command that gives trust, and a command or a file write that names the saved trust of connectors, hooks and
  extensions, now asks a person every time, also in Full access. "Always allow" does not cover it.
- Trust for a hook counts for one project at a time. The hook sheet shows the command, and a hook that changed after it was
  shown is refused.
- A permission card lists every reason for the request, not only the first one, and names the machine that runs the
  command.
- A command known to show a saved credential says so on its permission card.
- More forms of secrets are hidden on cards, in command logs and in problem reports.
- Your choices hold in both the app and the assistant bar: saving in one no longer undoes what you chose in the other. If both
  change the same permission, the more careful choice stays.
- If your saved choices cannot be read, permissions, images and Library start off, and TALOS asks you to choose again. A
  browser mode that cannot be read becomes read only.
- Your choice about sending images now also covers the assistant bar, a message you resend or retry, and the tools of Chat
  that would send an image to a provider. In Chat, a yes for one provider does not count for another.
- That choice also covers the photos already in a Code chat. If TALOS cannot check them, the message does not leave, your text
  stays and the chat says why.
- The app lock is stricter when it cannot read what it saved, and it tells you.
- "No" wins over a "Yes" given on the other screen until the action has started. After a "No", that tool asks again until the
  end of the reply, even with a saved "Always".
- "Revoke saved authorizations" also closes the plans you approved in Chat, in the app and in the assistant bar. The step in
  progress finishes, then TALOS asks again. The approval of a plan covers only the steps you kept.
- The extra care after TALOS reads outside content is the same in the app and in the assistant bar.
- Permission cards show the names of imported and created tools more safely.
- A double tap can no longer give the consent to autonomy by accident.

### Known limits

- **A call written as text can show while the reply arrives.** With some local models you may see JSON scroll on the screen.
  When the reply is finished TALOS removes it. An example inside an explanation stays, and it does not run.
- **Some values stay readable on the secret-file card.** When a value also contains a variable, the card shows it whole, to let you
  see what will run. This is by design.
- **The cover on the results of tools does not know every secret.** An ordinary file can still show, for example, a short
  password, a password made only of letters or the password of a `curl -u` command.
- **A backup does not bring everything back.** Settings, the links between files and messages, and research runs whose steps
  are not in the backup are not restored. If a restore stops halfway, part of the data is already written: you can run it
  again.
- **Artifacts need Android System WebView 152 or later.** On an older version the artifact window stays closed until
  you update it from the Play Store.

## mobile-v0.1.54

Safer artifacts and safer permission cards. The artifact window blocks WebRTC connections with Android System WebView
152 and stays closed on older versions, and a crash of the web engine no longer closes the app. In Code, the card for
writing a secret file shows the text the model proposes, computer use asks before more destructive dialogs, and
Settings → Models has a «Model memory» card.

### Changed

- **Opening a file no longer shows the share sheet.** «Open» on a Library file (in the chat's media panel and in
  Library) and on a file received from the PC handed the file to Android's share sheet, which puts Direct Share contacts
  one tap away from a private document. It now asks Android only for the apps that open that type: the default app
  opens it at once, or Android shows its «Open with» list. Only when no app on the phone opens the file does the error
  message carry a «Share…» button, and the share sheet appears only after that tap. Packages and executables (APK, DEX,
  ELF, scripts) are still never opened, and only a Library copy in the app's own open folder can be opened this way.
- **The card for writing a secret file shows the proposed text.** When Code asks to write or edit a secret file, such as
  `.env`, the card showed only the reason and the path. It now shows the text the model proposes, as the computer app
  does: secrets are masked by their shape, invisible characters are written out, and a text over 13 lines shows its
  first 4 and last 8 lines, with «Show all». Only inert lines can be folded: empty lines, comments and plain
  `NAME=value` lines with nothing after the value and no expansion. Every other line is always shown, since it could
  run code when the file is read by a shell (`eval`, `source`, `curl`, `$(…)`, a shell operator). A double-quoted value
  with `$(`, a backtick or `${` stays readable instead of masked, because the shell runs it; a single-quoted value is
  still masked. A line changed in the middle of a long file is shown with the card closed, and the count of hidden
  characters no longer counts an emoji twice.
- **A «Model memory» card in Settings → Models.** It sets how many tokens each model of Code can hold in one
  conversation: when TALOS cannot read it, it uses a cautious measure, and here you can write the right one. The card is
  closed by default and starts nothing until you open it. Write a whole number between 4,096 and 10,000,000 tokens and
  Save, or remove it to go back to automatic. The card says the memory Code uses now and where it comes from: the
  catalog, a cautious measure, or your value, also when it is larger than the catalog. Local models are not listed.
  Same rules and words as the card of the computer app.
- **Code runs on the core of the computer app 0.2.9.** Phone 0.1.53 ran on the core of 0.2.6. The checks of computer use
  and of the picture tool below are the ones the computer app has carried since 0.2.7.

### Security

- **Artifacts can no longer open WebRTC connections.** Every artifact of the Chat and of Code opens in the artifact
  window, which already blocked network requests but not WebRTC: a page could open a connection to a STUN or TURN
  server of its choice. With Android System WebView 152 or later the window now blocks it, with the same rule as the
  computer app. On an older WebView, or when its version cannot be read, the window does not open the artifact and says
  to update «Android System WebView» from the Play Store.
- **A crash of the web engine no longer closes the app.** Android runs one web engine for the whole app, so an artifact
  that crashed it took the app down. Now the artifact window closes and the app reloads its screen once; if the engine
  stops again before the app is closed, the app shows a plain message that asks you to close and reopen it.
- **A picture for a blocked folder is refused before it is paid for.** The picture tool called the paid generator and
  only then checked whether the creations folder was blocked, so a refusal still cost a generation. The folder is now
  checked first, and nothing is generated when it is blocked or when the list of blocked folders cannot be read. The
  name of the file is checked again after, as before.
- **Computer use asks before more destructive dialogs.** Italian dialogs that say all data will be lost, erased or
  deleted, or that ask for a factory reset, now ask for your permission, as the English «All data will be lost» did. So
  do the bare Uninstall and Overwrite buttons inside a dialog (Italian, English, German, French, Spanish and
  Portuguese), the Android dialog that uninstalls an app, buttons that cancel a subscription and, where computer use
  checks the open dialog, the Replace button of a copy dialog whose destination already has the file or files with the
  same names. Where a dialog says that unsaved changes will be lost, «Non salvare», «Scarta» and «Ignora modifiche» ask,
  as «Don't save» does, while «Salva» and Cancel go through. Phrases that lose nothing do not ask: the past tense, «no
  data will be lost», quality lost in a conversion, replacing the selected text or removing a filter.

- **Keys and passwords in the results of tools are covered on the screen.** When you open the row of a tool in Code, the
  output of a command, the content of a file and the error output no longer show the secrets TALOS recognises, not even
  one cut in half where the text stops. Commands, secret files such as `.env` or `.ssh/`, and tools TALOS does not know
  use the stricter cover; ordinary files use a lighter one, so that code stays readable. The model and the saved session
  still have the real text. A very long result stops at 200 lines or 120,000 characters and says so.

### Fixed

- **The permission button in Code says only what the core really asks.** With Full access it said that TALOS still asks
  for secret files and after suspicious content, and it did not. It now names the three things that always ask: deleting
  a drive, a top folder, your user folder or the project, reading your saved keys, and paid research. At the other
  levels it also names those deletions, and Read only no longer says that files or documents can be written without
  asking. A test compares the words with the permission check of the core at all four levels.
- **Cards and refusals say why.** The card for data that could leave the phone has a clear title and no longer offers
  «For this session», which the core does not accept there. A command on the Computer use settings, a git command that can
  start another program and the retry of a sub-agent have their own sentence. Your «No», a request you already refused, a
  reply the model stopped halfway and a cybersecurity refusal are told in your language, without the instructions meant
  for the model.

### Checked

- **A reply is shown once after several exits during a summary.** A new test leaves the chat three times while it
  summarises after an answer, once through the list of chats back to the same chat, and finds the text only once.
  Nothing to change: the cause was fixed in 0.1.48.

### Known limits

- **A secret mixed with a variable stays readable on the secret-file card.** In a value such as
  `DB_PASSWORD="${USER}:hunter2"`, the double quotes and `${` let the shell expand it, so the card shows the whole
  value to let you see what will run, and its literal part (`hunter2`) is not masked. This is by design.
- **The cover on the results of tools does not know every secret.** An ordinary file can still show a short password, a
  password made only of letters, the password of a `curl -u` command and an `Authorization: Basic` header. The exported
  session file keeps the results as they were.
- **Artifacts need Android System WebView 152 or later.** On an older version the artifact window stays closed until
  you update it from the Play Store.

## mobile-v0.1.53

Code keeps the messages you queue and reopens where you left it, a step summary under each reply, new screens for local
models, more cloud providers for Code, and wake-word models rebuilt from an Apache-2.0 source. Many fixes found on a
tablet: Back, the chat menu, the versions Hugging Face offers, and the dictation files listed among the models. Code
stays on the core of the computer app 0.2.6.

### Changed

- **A step summary under each reply, in the Chat and in Code.** One pill under the reply replaces the rows of the
  tools: the last step in bold, the other kinds of work, the number of steps, and a warning with the count when a step
  failed. Tap it for the summary: filters (all, web, files, commands, failed), the lines added and removed in each file
  with a short preview, the exit status of each command, and a page for each step with what was asked and what came
  back. The output of a command shows its last 40 lines, with «Show all». Secrets are masked as on the computer app.
- **Local models and Hugging Face have new screens.** TALOS picks the quantisation and the other versions sit under
  «Other versions»; models that do not fit the device go to the bottom, greyed, with the reason. On a tablet the list
  stays beside the detail. A model's page has «Model settings» (context length, context cache and the memory the model
  uses, part by part) and «Read the model card», which shows the author's whole page, without pictures. The download
  button in the top bar opens «My models», which keeps the order you chose.
- **A card says how a local model is opening.** While a model opens, a card above the composer says how much it reads
  from disk, then the real percentage, with Cancel. A failed open shows the free and the needed memory when they are
  measured, with Try again and Smaller version.
- **Opening a local model on the processor maps the file again** instead of copying all of it into memory, which
  could happen on devices whose GPU is reached through OpenCL. With the technical details on, the metrics now start with
  the time from your tap to the first token. Old Q4_0_4_4, Q4_0_4_8 and Q4_0_8_8 files are refused with a reason that
  names the Q4_0 version to pick instead.
- **The notice of a new version shows on every screen**, Code included, as soon as the version is found. It waits while
  a reply runs, a permission card is open, the microphone or reading aloud is on, or a model is downloading. «Tomorrow»
  puts it off for a day, «Skip» skips that version; a release marked as a security release cannot be skipped. Automatic
  updates have three choices: download and tell me, only tell me, off.
- **More cloud providers for Code.** Settings → Models has a «More providers» card with a key row for 17 providers the
  Chat does not list itself (Groq, Mistral, xAI and others), each with a link to get a key. In Code, a provider whose key
  is saved offers its models: Code now knows 26 providers, taken from the same list as the computer app. The Hugging
  Face row is the same token used to download models, and says so.
- **Pinned sessions in Code.** «Pin to top» and «Unpin» in the menu of a session put it under «Pinned», at the top of
  the list, as on the computer app. The pin is kept by the computer or the device that runs the session.
- **Code reopens the last session you opened.** On a tablet it opens at once, in its place; on a phone it opens over the
  list, and Back goes to the list. If that session is gone, the list says so.
- **«Trust this folder» from the phone.** A chat of the computer switched to Full access in a folder it never asked about
  waits for an answer. The phone now shows the same card as the computer, with Yes and No; on a whole disk or on the user
  folder the yes is «Trust for this conversation only».
- **«Compact now» starts on the first tap**, without a window to confirm, from the Chat menu, from the header of Code
  and from the command palette.
- **Typing during a turn in Code queues the message.** While a turn runs and the composer holds text, the button on the
  right is «Queue» and Stop moves to the place of the microphone. Enter never stops a turn, as on the computer app.
- **The permission cards of Code are clearer.** The note under a yes button now sits under the button it explains. A
  tool call the model wrote in its text no longer offers «For this session», which was never kept. When the core cannot
  tell whether or where a command writes a key file, the card no longer offers to allow that path for the session. The
  Italian app calls the composer «casella di scrittura» everywhere.
- **The wake word «Talos» no longer uses noncommercial models.** The two front models of the wake word were files of
  openWakeWord under CC BY-NC-SA 4.0. They are now rebuilt from Google's speech-embedding model, published under
  Apache 2.0, and nothing is downloaded at build time. Measured on a synthetic bench on the computer: the same decisions
  on all 2,196 test clips and on a 30-minute stream, none changed. On a tablet, with a synthetic voice from its
  speaker, the wake word fired 5 times out of 5 and never in 5 tries without it.
- **Removed what did nothing.** The «Soon» buttons to continue with Google or Apple, four settings entries that only
  said «Not available yet» (Integrations, Email, Reminders, System), and the Retry of the browser frame are gone. «Open
  live page» opens the page in your browser.
- **Backups keep your keys safe.** Restoring a backup no longer overwrites a provider key already on the device (unless
  you choose to replace it), and a saved key that cannot be read stops the backup with a plain sentence instead of
  leaving the key out without saying so.
- **Code stays on the core of the computer app 0.2.6.** One file is ahead of it: the list of providers marks the ones
  the phone shows. The computer app and the CLI read that list as before, and the mark reaches them with the computer
  app 0.2.7.

### Fixed

- **Messages you queue in Code are no longer lost.** Two messages sent while a turn ran showed «queued» and then never
  ran. Now they run in order, in the same turn or right after it. A queued message that a turn takes in now shows as
  your own bubble, between what the turn said before and the answer.
- **A session cut by a closed app reads Stopped.** After the app was closed in the middle of a turn, the session read
  Running forever, Stop did nothing and a new message vanished. Now it reads Stopped as soon as you open it again, also
  in the list of sessions and in its steps («Interrupted»), and your next message resumes the session.
- **Code waits for its server when you reopen a session.** After the app was closed, reopening a session showed «No
  history found» for a few seconds. Code now keeps trying for up to 15 seconds and says it is fetching the history.
- **Code speaks English in the English app.** The queue notice, the start banner, the control sheet and the session
  tree of Code were partly in Italian. A stopped session no longer reads «live», and the stop button keeps its name.
- **Compact in Code says the real reason.** It said «Nothing to compact yet» whenever nothing was compacted. Now that
  sentence is only for a conversation with nothing to summarise; otherwise it says that no space was freed, or why the
  conversation was not summarised. A second tap while a compaction runs no longer starts another one.
- **The dictation notice in Code goes away.** «TALOS did not hear any speech» stayed on screen until the next tap on the
  microphone, also over another session. It now goes when you send or queue a message, when you open another session,
  and after 10 seconds.
- **Back stays in the section you are in.** «Back to Settings» in Model Lab led to the chat, and Android Back from a new
  chat reopened a Settings page left minutes before and lost the draft. Back now goes to the page the button names; from
  the chat it asks for a second press before leaving the app.
- **The chat menu closes.** The ⋮ menu of a chat stayed open after a tap outside it, across a page change and under
  other sheets. It now closes on a tap outside, on a page change and with Android Back. In an empty chat it no longer
  offers Rename, Export and Delete.
- **The reply header lines up with the text.** In portrait the «Talos» header of each reply was pushed right by the width
  of the top bar's buttons. It now moves aside only while it sits under the bar, and never in Code.
- **Commands read «&&».** The step summary, the step pill and the classic Code showed `sleep 20 && echo done` as
  `sleep 20 &amp;&amp; echo done`.
- **Hugging Face offers only complete chat models.** A LoRA adapter, a vision projector or an importance matrix is no
  longer offered as «The version for this device», and its size no longer stands for the model's: a model page could
  offer a 102 MB adapter and say «0 billion parameters». A model under one billion parameters now shows two figures
  instead of 0. «Recommended for this device» lists only models that write text, not speech recognition or
  text-to-speech models. Symbols written as HTML entities in a model's summary read as the symbol.
- **A model's page shows the model, not the vision projector next to it.** With a projector in the same folder, the page
  could name the projector, miss «Use in chat», and Delete removed the projector and left the model. It now shows the
  version in use, names the other versions on the device, and deletes the projector only with the last version that
  uses it. The sheet and the notice say the space really freed.
- **My models lists only models.** The files of on-device dictation («tokens.txt» and three .onnx files) were listed and
  counted as models. They stay on the device and are managed in Settings → Voice. The «Local models» tile counts the
  models the page shows, and the Privacy probe measures a model, never a dictation file.
- **On a tablet the sheets of My models open on top.** «Cancel the download?» and the other confirm sheets opened under
  the page, so a paused download could not be cancelled.
- **The download ring in the Code sidebar is whole again** on a tablet, and opens on a tap. When the sidebar is narrow,
  the TALOS name gives way to the buttons.
- **The download button in the top bar says what is happening.** Screen readers heard «Downloading» also while a
  download was paused, failed, queued or being checked; now they hear that state.
- **On-device dictation keeps working after a restart.** The check of the on-device speech files was lost at every
  restart of the device: Settings → Voice read all the files again, and dictation went to the system recognizer
  without a word until you opened Settings → Voice. The check now survives a restart, and a file replaced by another
  still loses it. When the four files are at their exact size but not checked yet, dictation checks them in the
  background. Until that check has finished, each press goes to the system recognizer and says so; once it has
  finished, presses use the on-device model. While Settings → Voice checks them, it says «Checking the files…» instead
  of «Not downloaded».
- **«Recommended for this device» lists only models that fit.** A 27B model, the «Flash Next» ones and, in a search,
  35B models were offered among the ones that fit. A model is now recommended when one of its versions fits, the one its
  page picks, also when that is not a Q4, such as a model published only in Q8_0. When no version of known size fits, it
  goes to the bottom with the reason; when no size is known yet, it sits apart under «Size not known yet». A model on
  the device keeps its «On this device» mark in every group.
- **Back closes the ⋮ menu of a model** in My models and on a model's page, and the page stays. It used to close the
  menu and leave Local models too.
- **No fallback notice when you said nothing.** Pressing the microphone and saying nothing showed that the text came
  from the system recognizer, though there was no text.
- **Smaller fixes.** At start the composer no longer asks you to add a provider key while the saved keys are still
  loading. Listing models no longer fills the device log with refusals for files that are not GGUF, such as the
  dictation files. A message queued in Code when the app was closed comes back with «Paused: the app was closed», not
  «Paused by Stop». A model that has answered in a chat no longer reads «not tried yet». In Privacy and permissions,
  notification access and running commands on the device say whether they are on, with a button to the place that turns
  them on, and network access shows its check. The Italian app names Tool Forge «Officina strumenti» and the Code doctor
  «Diagnostica».

### Checked

- **A reply is shown once** when you leave a chat and come back while it answers or summarises: a new test on the real
  chat counts the frames. Nothing to change: the fix was already in the app.
- **A new Code chat opened from the phone starts clean.** A test drives the computer from a paired phone over the real
  connection and finds that the first request of a new chat carries nothing of the chat before.

### Known limits

- **The new cloud providers are in Code only.** The Chat keeps its own list.
- **Pinned sessions are in Code only.** The list of chats has no pins yet.
- **The wake word can fire on similar words**, such as «Hey Carlos». It comes from the wake-word model itself, and the
  models before did the same.
- The limits of 0.1.52 about the pro mode, the label of a pro chat and the ChatGPT plan still apply.
- **The keyboard over a permission card.** If the keyboard is open when a permission card appears, the card can scroll
  out of view and show only its buttons. Close the keyboard and read the whole card before you choose.

## mobile-v0.1.52

OpenAI models, and Code on the core of the computer app 0.2.6. OpenAI turns off gpt-5, gpt-5-mini, gpt-5-nano,
gpt-5-pro, o3 and o3-pro on 11 December 2026. A chat saved with one of them keeps working: the app sends it to the
official replacement instead of getting an error.

### Changed

- **A saved retired model goes to its official replacement.** gpt-5, gpt-5-pro, o3 and o3-pro go to gpt-6.2-sol,
  gpt-5-mini to gpt-6.1-terra and gpt-5-nano to gpt-6-luna, also for their fine-tunes. The Chat reads the same table as
  the computer app from version 0.2.6, so both send the same model. The model in your settings stays as you chose it.
  A chat saved with gpt-5, gpt-5-mini, gpt-5-nano or o3 is saved on its replacement when you write in it again.
- **o3-pro and gpt-5-pro keep the pro mode.** A chat saved with one of them goes to gpt-6.2-sol with the pro mode on,
  as OpenAI asks. Through OpenRouter there is no pro mode, and the chat goes to gpt-6.2-sol alone.
- **Code runs on the core of the computer app 0.2.6**, the one the computer app and the CLI 0.7.2 use. Among its
  changes, a command that changes the git hooks or the git settings of a project now asks with its own card, also in
  Full access, and only you can allow it, one time. The full list is in the
  [desktop changelog](harness-ui/desktop/CHANGELOG.md) under desktop-v0.2.6.
- Product code of the Chat: 104 lines added and 31 removed in 6 files. The table of replacements is the one of the
  computer app 0.2.6.
- **Third-party notices are complete.** The 0.1.51 app listed the licenses of 75 third-party packages out of 248 it
  ships. This version lists all 248.

### Fixed

- **Code no longer closes the app when a turn ends as soon as it starts** (the 0.1.51 app has the same fault), a turn
  left open by a closed app now reads Stopped instead of Running when you open the session again, and a failed
  command's step no longer shows the internal "[sandbox: …]" tag.

### Known limits

- **The pro mode stays with its chat.** A chat saved with o3-pro or gpt-5-pro keeps the pro mode when you open it
  again. A new chat opened from it starts on gpt-6.2-sol without the pro mode, and so does choosing gpt-6.2-sol by hand.
  A chat that was already saved again on gpt-6.2-sol opens without the pro mode.
- **The label keeps the old name.** In a chat saved with o3-pro or gpt-5-pro, the answers keep that name as their label,
  while the app sends gpt-6.2-sol with the pro mode on.
- ChatGPT plan: OpenAI removed GPT-5, GPT-5 Pro and o3 from the ChatGPT plan earlier this year. A chat saved with one of those models on the ChatGPT plan can stop with an error. Pick a model from the list again to continue. This was already the case in the previous version.

## mobile-v0.1.51

A faster start, a model's text that is never run as a command, long chats from the PC that open on their last message,
and secrets hidden in the short tool line of the Chat. Code stays on the core of the computer app 0.2.5.

### Changed

- **The app starts faster.** The styles loaded at start went from 240,138 to 154,177 bytes and the masks for secrets load
  after the first screen. Measured on a tablet from a cold start: 1,517 to 1,598 ms in three starts, and at 2 seconds the
  chat is already drawn, at its bottom.
- **A long chat from the PC opens on its last message.** While the history arrives you see «Loading…» and nothing
  scrolls; then the last messages appear with one jump to the bottom. Before, the history was drawn piece by piece and
  the screen jumped to the bottom at every piece. Going up loads the earlier messages without moving what you are
  reading, and a new message scrolls the chat only when you are already at the bottom.

### Security

- **A model's text is never run as a command.** When a cloud model wrote a tool call as text in its answer instead of
  making a real call, the Chat ran it as if it were real. Now that text is not run and not shown; the app asks the model
  once for a real call, and if the model writes it as text again the turn says that nothing was done.
- **The short tool line of the Chat hides secrets before it shortens the text.** The line under a reply that says what a
  tool did showed the search or the address of a call as it was, a key included, and cut it to 48 characters first, so
  half a key could stay readable. Now the arguments pass through the same masks as the computer app before the line is
  cut; until the masks have loaded the line shows no detail at all.
- **The public release checks the core of Code.** The release of the phone app now checks, on the source it builds,
  that Code runs on the core of the released computer app 0.2.5, and stops if it does not. In 0.1.50 this
  check ran only when the release was prepared, in the private repository.

### Known limits

- **Raw arguments that are not JSON.** While the arguments of a call arrive as plain text, the end of a Z.AI key or of
  `user:password@` in an address can show until it is complete. The same happens on the computer app.
- **The result of a tool is not masked.** A tool result that contains a secret in its text is shown as it is, also on the
  computer app.
- **The keyboard over a permission card.** If the keyboard is open when a permission card appears, the card can scroll
  out of view and show only its buttons. Close the keyboard and read the whole card before you choose.
- The Chat still runs on its own engine and checks; the change above about a model's text is the only one in this
  version.

## mobile-v0.1.50

A new top bar, Code on the same core as the computer app 0.2.5, and secrets hidden in the activity rows of Code.

### Changed

- **The top bar puts its buttons in one capsule.** Bell, update arrow, downloads and options sit together in one capsule
  on the right; a long model name is shortened before the capsule instead of pushing it aside, there is no gap before the
  time after a short model name, and on a tablet the header of a reply keeps clear of the back button.
- **Code on the device runs on the same core as the computer app 0.2.5.** More deletions hidden by quotes (an ANSI-C quote,
  an apostrophe) ask first; with «Writes to the project» a command that writes or deletes outside the project asks; a
  command whose name is formed only while it runs, next to a critical place such as the home folder, asks before it can
  delete; on a «Read only» card an automatic yes becomes an automatic No; the assistant no longer opens a web page whose
  address contains one of your saved keys; a card for many calls lists the first 20 and says how many more your answer
  covers. The field with the pictures of a web page has its label, as on the computer app.

### Security

- **The activity rows in Code hide secrets, like the computer app.** Until 0.1.49 a key or a password in the arguments of
  a call showed in clear in the activity row, while the permission cards already hid it. Now the row hides it in the
  arguments, in their raw text, while they are still arriving (half-written JSON is closed and read by structure, with
  «…» on the value still open), and in a call that was interrupted and saved, also after a reload.

### Known limits

- **Raw arguments that are not JSON.** While the arguments of a call arrive as plain text, the end of a Z.AI key or of
  `user:password@` in an address can show until it is complete. The same happens on the computer app.
- **The result of a tool is not masked.** A tool result that contains a secret in its text is shown as it is, also on the
  computer app.
- **The keyboard over a permission card.** If the keyboard is open when a permission card appears, the card can scroll
  out of view and show only its buttons. Close the keyboard and read the whole card before you choose.
- **Where the core is checked.** The check that Code's core is the released core of the computer app runs when the
  release is prepared, from the private repository; the public build does not repeat it.
- The Chat still runs on its own engine and checks, unchanged in this version.

## mobile-v0.1.49

A security fix for Code on the device: it now runs on the same core as the computer app 0.2.3, so tools of connectors,
plugins and Tool Forge ask before they run, and more deletions and secrets are caught.

### Fixed

- **In Code, a tool of a connector, a plugin or Tool Forge ran without asking you.** Every other tool that changes
  something passes through the permission card; these three went straight to the program behind them. Now they pass
  the same gate: with the default permission the first use brings a card that names the connector (or plugin) and the
  tool and shows what the call sends, with secrets hidden; "Asks first" asks every time, "Read only" asks before each
  call unless the connector declared the tool read-only, "Full access" does not ask, as for the other tools. On the device the card offers "Allow once" and "Deny", not
  "For this tool".
- **With Full access, some deletions of whole folders ran without asking.** A command such as
  `rm -rf "$EMPTY"/`, where an empty or unknown variable comes before `/`, now counts as deleting the root of the disk,
  and a command too complex to read before it runs, that may delete something, asks every time, with any permission,
  Full access included. The card now says what the command deletes; before, it gave a generic reason and offered "For
  this session", which never stopped the question.
- **More secrets are hidden.** Values after names such as `DB_PASSPHRASE=`, `session-cookie:` or `APP_SECRETS=`, and
  fields whose name ends with the name of a secret (`clientsecret`, `dbpassword`), are now hidden where Code hides
  secrets, the new cards included.
- **The description of "Writes to the project" said that every command goes through the gate.** It now says what is
  true: writing a file outside the session folder asks you, and commands ask only for sensitive places (home, the
  project, the phone's folders), not for every folder outside.

### Known limitations

- These fixes are in Code. The Chat of the app still runs on its own engine, with its own checks, which did not change
  in this version.
- The Assistant and folder trust of the computer app are not on the device.
- Known limit: a critical deletion hidden inside another language's one-liner (for example `perl -e` or `python -c`
  calling a delete) is not recognised and runs without the critical-deletion card. This is also true on the PC and in
  the CLI. A later release recognises these commands.
- Known limit: if the keyboard is open when a permission card appears, the card can scroll out of view and show only its buttons. Close the keyboard and read the whole card before you choose.
- Tested on a computer, with the phone's own tests on the core of this version, and on a test tablet with the app built
  from this version: the app starts, Chat and Code work, and a critical deletion is stopped with Full access. The card
  for tools of connectors, plugins and Tool Forge is tested in the code, not yet live on a device.

### Install

- From 0.1.46 TALOS updates itself to this version.

## mobile-v0.1.48

A security fix for Code on the device: two tools could write a file that may hold keys or passwords into your project
without asking you. It also fixes the end of a reply showing twice for a moment, and text typed at that moment
disappearing in a new chat.

### Fixed

- **A file that may hold keys or passwords was written without asking after you lowered the access level.** If a turn
  started in Full access and you lowered the level while it was still running, creating a document could still write or
  append to a file such as `credentials.json` or `.env` in your project, with no permission card. An agent started by the
  chat before you lowered the level did the same. The level that counts is now the one set at the moment of each write.
- **Exporting from the Library copied such a file into your project without asking.** Outside Full access, exporting a
  Library item whose name is one of those files is now refused and nothing is written; the model is told to use the
  ordinary write, which asks you first. In Full access nothing changes.
- **The end of a reply showed twice for a moment.** When a reply finished, the finished message appeared while the text
  being written was still on screen, so the same words were there twice until it went away. The text being written now
  leaves at the very moment the finished message arrives, also on a tablet. This was already in 0.1.47. One case is
  left, during a summary of the conversation: see Known limitations.
- **Text typed as the first reply of a new chat was finishing disappeared from the field.** It was kept under "new
  chat" instead of the chat you were in. The draft now follows the chat as soon as your first message creates it.
- **A long chat with a model on the device failed when it did not fit the model.** On a tablet the reply stopped with
  "This conversation and its tools need about 4107 tokens, and this device can safely give this model 2816": the summary
  always kept the last two exchanges, the last requests, the system text and the tools whole, and that alone did not fit.
  Now, when the chat does not fit, the summary also shortens the part it kept whole: old tool results first, then the
  oldest exchanges, never the message you are sending. The model is asked for a summary that fits the space left, and if
  there is no room even for a short one TALOS says "Nothing to gain" at once, without asking the model. It works both for
  "Compact now" and for the summary made before a reply, the 30% rule stays, and the summary line says what was left out. The saved chat, search, export and Undo still
  have everything. If your message alone does not fit the model, TALOS says so at once, with the numbers. When a reply
  stops because the chat is full, the summary may use all the room the model has, even less than the usual minimum, and
  a summary longer than asked is cut at the end of a sentence or line instead of being thrown away. With room for fewer
  than about 24 words TALOS does not ask the model: it says how many tokens the chat would need and suggests a new chat,
  where your message fits. The limit the device can safely give the model changes within minutes (on a tablet 3,328
  and then 4,096 tokens with 5,120 open): when the device refuses a reply, TALOS takes the limit it gives at that
  moment, summarizes and tries once more. If the chat still does not fit, TALOS says how many tokens it needs and how
  many the model can take there, or, when the device gives no numbers, that the chat is too long for it; the device's
  own message no longer reaches the screen. This retry is tested on a computer and on a tablet, in both orientations,
  with a refusal provoked by pasted text; the two messages for a chat that still does not fit never appeared on the
  tablet and are tested only on a computer.
- **"Compact now" no longer thinks for about two minutes and then says "Nothing to gain".** On a tablet, at about 4,100
  tokens and six exchanges, the model wrote a summary and TALOS then threw it away. Now TALOS counts the summary it
  expects before asking for one, with the same rule as the computer app: at least 400 tokens, or the usual length of the
  summaries already made in that chat. When even that cannot save 30%, it says "Nothing to gain" at once, without asking
  the model. At eight exchanges the summary is still made.

### Known limitations

- The security fix was tested on a computer and on a tablet with the app built from this release: there both cases above are
  refused, and the same steps write the file on 0.1.47. Three rarer cases are tested only on a computer: the access level
  lowered during a Library read, a hard link to a `.env` file exported from the Library, and a file whose name as read
  differs from its name in the Library list.
- The fix for the reply shown twice was also tested on a tablet with the app built from this release, in portrait and in
  landscape: the end of each reply watched showed once, while a build without the fix showed it twice on the same tablet.
  The fix for the text typed in a new chat was tested in a browser on a computer, at normal speed and with the processor
  slowed four times; on the tablet the text stayed in the field even without the fix, so that test does not show it.
- **The reply no longer shows twice when you come back to a chat while it is being summarized.** On a tablet, leaving a
  chat and coming back during the summary that follows a reply showed the text being written below the finished message
  until the summary ended (97.4 seconds measured in landscape and 96.5 in portrait, for summaries of 100.7 and 99.9
  seconds). The chat read again kept the reply already saved while the reply was still being written on screen; now the
  saved reply comes in when the writing ends, as when you do not leave.
- When the computer refuses "Allow" on a question because this device cannot show the whole list it is about, the
  question opens again on the device, but the reason it shows is a generic one ("This question can be answered only
  from the session that asked or from one that started it") instead of "Open the whole list on the PC". Refusing or
  stopping works from the device; to allow, answer from the computer.
- On a tablet "Compact now" can take about 10 seconds (9.9 to 11.0 measured, six exchanges) before saying "Nothing to
  gain". The model is not called; the device counts the conversation three times to decide.
- On a tablet, when a message does not fit and the conversation is summarized first, about 10 seconds pass between
  sending and "Summarizing the conversation…" (9.7 and 10.0 measured; 22.3 when the model still has to load), and the
  summary itself is slow: 189.8 and 521.1 seconds in the two runs measured on the final build, about 100 in the earlier
  runs. The reply comes after the summary and one retry (520 seconds from the tap in the slowest run measured).
- Two things were not tried on a tablet with the final build: coming back to a chat during a summary in landscape (tried
  in portrait; landscape was tried on the build before it, and the code that draws the chat did not change since), and
  "Resume" in portrait (no error offering "Resume" appeared).
- The TypeScript check announced in 0.1.47 for "the next version" is not in this one.

### Install

- From 0.1.46 TALOS updates itself to this version.

## mobile-v0.1.47

Code on your computer feels like the desktop: tool rows say what happened, sessions you start there show up at once, and a
single Stop can end the chat and every agent it started. The composer is redesigned around one compact row, every list
looks like Chats, and nothing that is loading looks stuck.

### Added

- **Stop everything.** When sub-agents are still working, Stop asks whether to stop them too or only the chat, and can
  remember the answer (also in Settings). The chat then says how many agents were stopped. Stop stays available while
  the chat is idle and agents are working.
  Their results wait in the queue and go with your next message, and the queue now says so.
- **Stop one agent.** In a session's Agents tab, the ⋯ menu of a working agent stops it and everything it started.
- **Blocked folders.** If a computer removes this device from a folder it can still reach through another allowed folder, the
  folder stays blocked. The new-session list shows it as "Blocked on the computer"; it is unblocked only from the PC.
- **"Removed on the computer".** When a computer has removed this device, its card says so at the next connection and offers to
  forget it.
- **Open a sent file from its chip** in Chat, in local Code and in computer sessions.
- **Session settings while connected.** Model, reasoning and permission of a computer session change from the device,
  and buttons that used to say "Only from the computer" now reach it.
- **"Connecting to <computer>".** Opening a computer session shows a live connecting screen with Retry; a line that drops
  mid-turn says how many times it retried and for how long.

### Changed

- **The composer.** One shape for Chat and Code, compact at rest, opening and closing smoothly; dictation sits inside the
  field; the model chip shows the provider's logo, the model's name and how much reasoning is on. Model and reasoning are
  chosen in one sheet with providers as tabs, opened on the model in use.
- **ChatGPT plan in the model picker on smaller screens.** The plan status moved from the composer to the first row of the
  ChatGPT group in the model picker. A small dot on the model chip shows the plan is in use; at the usage limit it becomes a ring.
- **Tool rows like the desktop.** A finished row says how it went and opens in place to show what it did; long arguments open
  on request; argument names use the desktop's words.
- **Lists like Chats.** Code, Library and Computer have the same header, counts and filters as Chats. On the tablet the
  Code list is no longer shown twice while a session opens.
- **Nothing looks stuck.** A screen that loads for more than two seconds shows the same waiting card as Chat, with the seconds;
  the first word of a reply says what it is waiting for; spinners keep moving gently with reduced motion turned on.
- **Replies in your language.** TALOS answers in the language you write or speak.
- **The computer's messages in your language.** Kernel and server messages use the desktop's own wording in English and
  Italian.
- **Folder permission.** "Not now" on the computer is no longer shown as a refusal: you can ask again.
- **Expired QR code.** The error offers to scan a new QR code instead of retrying the old one.
- **Calm background.** It breathes visibly with a passing light, and keeps moving while messages are on screen.
- **Device control.** Settings tools use real units (percent, seconds) and report the value they read back.
- **The on-device Code engine** is the desktop's current one: writes are checked faster, a stopped sub-agent no longer hands
  its parent a false "history differs" error, and images go to the OpenRouter address you chose.

### Fixed

- A turn the computer never ended no longer stays "working" forever; it is kept and marked interrupted.
- A tool result that arrives after an approval card updates its row.
- A finished reply no longer fades in a second time.
- The ADB bridge accepts only its own device's announcements; a successful pairing no longer blames the code when only the
  connection failed; when the device does not announce its port, TALOS says how to fix it.
- TALOS says when the local network permission blocks the ADB bridge or Ollama on the home network.
- Report PDFs no longer contain blank pages.
- Language names the WebView cannot spell are shown correctly.
- Interactive visuals open full screen with a header and a close button.
- Pairing no longer reports a fresh QR code as expired when the computer's clock is a little behind.
- The Computer section no longer goes blank after pairing a computer that has no relay of its own.
- A new session started on a computer appears in Code straight away.
- A computer that is online is never offered for removal as an old entry of the same name.
- A computer's times are shown on the device clock when the computer's clock is off.
- System bar icons stay readable on light themes after rotating or resizing the window.
- Error text is red and readable in dark themes.
- The update screen says plainly when a file is for a different app or is not a newer version.
- Code says plainly when the on-device engine did not answer, or when another TALOS app holds Code.
- The session header shows the new name after a rename made on the computer.

### Known limitations

- Code on the device does not yet check TypeScript types when it writes a file (the desktop refuses a write that
  introduces an unknown name). The check comes in the next version.

### Install

- From 0.1.46 TALOS updates itself to this version. Mobile releases are now tagged `mobile-v…`.

## v0.1.46

A fix release: Code with an on-device model keeps working, and updates download again.

### Fixed

- **Code with an on-device model stopped answering after a few minutes.** Every turn ended with "No local model is open in
  the app" although the model was open, until the app was restarted. The release build lost the link between Code and the
  app's own engine; it now stays alive, and if it ever drops, the app rebuilds it on the next message. TALOS 0.1.44 and
  0.1.45 had this; if you cannot update yet, closing and reopening the app brings the local model back for a while.
- **Updates did not download.** The automatic update found the new version but never fetched it, because GitHub hands the
  file over through a redirect. The app now follows it, shows how far the download has got, and says when an update cannot
  be fetched instead of retrying in silence. Model downloads follow the same rule.

### Install

- If you have 0.1.44 or 0.1.45, install this version by hand once from the APK below; from here on TALOS updates itself.

## v0.1.45

Remote control of a PC is ready to use, and the device can send files and images to a PC session.

### Added

- **Remote control of a PC.** Pair a TALOS desktop with a code shown on both screens, then open its sessions in Code:
  they appear in the session list with a "Where" filter, next to the device's own. Each paired computer has a card with
  its sessions, its status and the last time it was seen; two computers with the same name are told apart by a short code.
  Sessions on the PC can be renamed and deleted like local ones. A new session on the PC starts in a folder the PC allows;
  the first time, the PC asks its owner, and the device waits and says so.
- **Attach files and images to a PC session.** In Code on a PC session, "+" attaches files (up to 25 MB) and images. Files
  go into the session's attachments folder on the PC; images go only to the model. Large files travel in pieces, show how
  far they are, pause when the connection drops and resume on their own; a removed draft stops its upload. A file needs a
  started conversation, as on the desktop; a folder the PC has not allowed yet raises "Ask the PC".
- **Code blocks with a sticky header.** Code in chat streams in place like on the desktop, keeps its header in view, and has
  a menu to copy, share or export the block as a file.
- **Full licence texts.** Settings shows the complete licence of every native component, Rust crate and Android library,
  with readable names in both languages.

### Changed

- One reasoning pill for Chat and Code; "Show reasoning" only changes the view.
- On-device models: a tool call cut by the output limit is never run, tool arguments stay readable across turns, the engine
  keeps its cache when the start of the conversation has not changed (much faster replies on long chats), and a local model
  can hand back an HTML page from a fenced block.
- The update check also reads releases tagged `mobile-v…`.
- Code runs on the same engine as TALOS desktop 0.1.37.

### Fixed

- Pairing a PC no longer closes the app on release builds (TALOS 0.1.44 crashed here).
- The first connection to a PC no longer stalls for about 30 seconds.
- The chat list never colours a row; the strip above a stuck code-block header is covered.

### Known limitations

- **Receiving files from the PC on the device** (files the PC offers, download, open and share) comes in a later version.
- Sending files needs TALOS desktop 0.1.38 or later. With 0.1.37, images reach the model but other files fail on the PC;
  an older desktop turns "+" off and says why.

## v0.1.44

TALOS now updates itself, and the on-device engine moves to llama.cpp 0.7.0.

### Added

- **Automatic updates.** Once a day TALOS checks for a new version, downloads it on Wi-Fi and, at a calm moment, shows an
  "Update ready" drawer with what's new, "Restart now" and "On next launch". "On next launch" installs it when you leave
  TALOS and nothing is working. Android asks once to let TALOS install apps; after that, updates install without further
  prompts. Before installing, TALOS checks the Ed25519 signature of the release manifest, that the version is newer, the
  package name, the signing certificate and the SHA-512 of the file; a file that does not match is deleted and never
  installed. Settings > Updates shows the version, "Check now" and one switch; Wi-Fi only and notifications are under
  "Advanced". Tested on a device: silent install with TALOS reopening, install on exit, and a tampered file discarded.
- **Code on the device's own model.** Code can run on the model the chat has open on this device, with no network: it uses
  the app's engine instead of loading a second copy, keeps the connection alive during long answers and counts the context
  exactly with the engine's tokenizer.
- **Code shows the conversation summary.** While a long conversation is summarized, a line above the composer shows the
  progress, with Skip; a summary that falls back says why when you tap it.
- **Notifications in both languages.** Channel names, download bars and messages follow the app language; a plan that
  needs your approval notifies you before waiting.

### Changed

- The on-device engine is llama.cpp 0.7.0, on CPU, GPU and the Qualcomm NPU.
- Tool steps and thinking fold into one group in chat and Code; a finished turn says how long TALOS worked. Tool rows stay
  honest: a tool shows as running only while it really runs, and its row appears as soon as the model starts writing it.
- The model picker groups models by provider and says when a model is opening or switching.
- Every screen says "device" instead of "phone": TALOS runs on phones and tablets alike.
- Code runs on the same engine as TALOS desktop 0.1.35.

### Fixed

- Only GGUF files are offered as chat models: the dictation model no longer appears in the model picker.
- Destructive buttons are readable in every theme.
- The English model lab no longer shows the Italian word "Automatico".
- "hey TALOS" comes back on its own after the system restarts the assistant.

### Known limitations

- **Remote control of a PC is not usable yet.** The code is in this version, but it needs the desktop side, which no
  desktop release ships yet (TALOS desktop 0.1.35 says "not available"). It will work once a desktop release includes it.

## v0.1.43

Code can use your ChatGPT plan, with the same sign-in as the chat.

### Added

- In Code, the model picker now lists the models of your ChatGPT plan, the same ones as in the chat, picked the same
  way. There is still one sign-in, the one in the chat: the app keeps the plan's access and renews it, and Code
  receives it when you pick the model and before every turn. Code never signs in on its own. Tested on the Pad with
  GPT-6.1-Sol at medium reasoning: Code wrote a small CSV address-book module with 16 passing tests, then extended it
  to 21 passing tests.
- If the plan's access has to be renewed in the middle of a Code turn, the app renews it and the turn picks up again
  by itself, once, without sending your message twice.
- The "ChatGPT plan" badge is in the Code composer too, and Code turns are counted in its usage panel together with
  the chat.
- When the plan cannot be used in Code (not signed in, plan not enabled, sign-in expired), Code says so and tells you
  where to sign in: Models, under OpenAI. Signing out in the chat also stops Code from using the plan.

### Fixed

- Starting a new browser sign-in while the previous one was still waiting, or closing the app during a sign-in, now
  closes the old sign-in right away instead of leaving it open for a moment.

### Changed

- Code runs on the same engine as TALOS desktop 0.1.34.

## v0.1.42

Code has its session list again, and dictation shows what you said while you say it.

### Fixed

- In v0.1.41, Code opened straight into a session and there was no session list. On a phone, Back, the back gesture
  and the arrow at the top left led to the classic Code page, which opened Code again, so there was no way out.
  Now "Code" opens the list of your Code sessions, like the classic Code did: grouped by date, with each session's
  state (running, waiting for you, interrupted, error), "New", rename and delete. Tap a session to open it; Back,
  the gesture and the arrow go back to the list, and Back from the list leaves Code. On tablets the list is in the
  sidebar again, Code opens your most recent session, and Back leaves Code. If Code cannot start on the device, the
  classic Code opens instead, as before.
- Code sessions stopped halfway by a restart are now shown as interrupted, not as running.
- Code runs on the same engine as TALOS desktop 0.1.33. A command that Code left running in the background when the app
  was closed abruptly is picked up again at the next start and can be stopped from Code, instead of staying out of
  reach. Deferred tools, which desktop 0.1.33 turns on, stay off on the phone until they are measured with the
  providers Code uses here.
- In the Code session list, a session that is working updates by itself, and when renaming or deleting is refused
  (for example a session still running) the reason is shown in your language. On tablets, renaming or deleting the
  open session from the sidebar updates it in the centre too.
- With on-device dictation, the words on screen could stop halfway while you were still talking, and the full text
  appeared only when you confirmed. Now, at every pause, Parakeet rewrites what you said so far, with punctuation, and
  the words keep coming in between. Measured on the Pad with a 12-second sentence that has a pause in the middle: the
  exact text is on screen 0.35 seconds after the last word.
- The words you are dictating now sit just above the composer, on one line, like in the assistant bar, instead of
  inside the recording bar. This works the same in the chat and in Code.
- On phones the ChatGPT plan badge in the composer is smaller and says "Plan", so the composer controls stay on one
  line. From tablets up it is unchanged.

## v0.1.41

Code now runs the desktop's own server and agent inside the phone, chats can use a ChatGPT plan, and dictation can
run on the device.

### Code

- The Code station is now r4: the same server and agent as TALOS desktop 0.1.31, running inside the app, with no PC
  and no USB debugging. If it cannot start on a device, the app says so and opens the classic Code instead. Sessions
  from the classic Code are not moved: they stay reachable from that fallback.
- The conversation works like the chat: follow-ups queue while a turn runs, Stop says it was requested, and run errors
  are explained in words. Approval and question cards appear in the conversation, including those raised by
  sub-sessions. There is a plan card with a Normal/Plan switch, cards for automations and provider approvals, and a
  Coordination switch.
- A Terminal view with a real terminal next to the Chat view, and a Review view of the files the session changed.
- A session panel with Context, Files (browse, search by name, preview, file actions), Processes and Agents. Also a
  Doctor, a command palette, the session tree, export and share, images and phone files as attachments, and the model
  chosen from the chat's own profiles.
- On tablets the left column shows your chats, like every other station, and "Code" is highlighted in the sidebar.
- Measured on a OnePlus Pad 3: the agent's own test suite runs on the device, 805 files and 8,483 tests. The 246 that
  fail all fail for known reasons of the phone environment (no git, npm or ripgrep; tests written for Windows), and none
  of them is new. In a three-turn coding session the agent built a small Node service: a CSV parser that follows
  RFC 4180, monthly budgets, an HTTP API with atomic saves and a clean shutdown. It ended with 72 passing tests, and we
  ran them again by hand on the device.
- Known limit: searching inside files returns file names only, because ripgrep is not on the phone yet.

### ChatGPT plan

- "Continue with ChatGPT" in the OpenAI provider panel: sign in with your ChatGPT plan in the browser, and the app
  comes back by itself when you are done. The sign-in tokens are kept with a key sealed by the Android Keystore,
  never in plain text. The plan has its own pill in the composer, with the usage measured on the phone.
- Replies stream as they are written. Measured on the Pad, the first word arrives 3.1 to 4.0 seconds after Send; before
  this, the whole reply appeared at once after 3.4 to 5.0 seconds.
- When the plan reaches its usage limit, the turn waits and tries again: after the time OpenAI states, or every 30
  minutes, up to nine times. It never switches to another provider. A card says when it will continue, with "Stop
  waiting".

### Voice

- Dictation can run on the device with Parakeet: download the speech model from the voice settings, and the final text
  is written by the phone, with no network. Live words still appear while you speak. It works in the chat, in Code and
  in the assistant bar.
- In the assistant bar the turn closes on silence. Measured with four spoken sentences, the request leaves about one
  second after the last word. The first one after installing takes 2.7 seconds, while the model loads.

### Fixed

- In a reply, reasoning, tool rows and text now appear in the order they happened.
- The Code composer sits at the bottom like the chat one.
- Model variants that share a quantisation label are told apart, and a variant already on the device says so.
- A new reply is a dot in the sidebar, so titles stay readable.
- The local speed row survives a chat reload.
- On tablets, New chat opens the chat only once it exists.
- The notice for an empty answer counts tool calls, not tool names.
- Settings, the model pages, Diagnostics, Phone control and Tool Forge have the station header. The "new" pages have
  titles and one form, and their forms reset when you move to another page.
- The chat underneath an open station can no longer receive input.

## v0.1.40

Signing in to OpenRouter no longer fights itself.

### Providers

- "Sign in with OpenRouter" now spends the authorization code exactly once. Coming back from the browser, the app
  could exchange the same code a second time, which OpenRouter refuses ("Invalid code or code_verifier"): the sign-in
  showed an error even when it had worked, or failed when the second exchange won the race. Measured on the OnePlus Pad 3
  with a made-up code: two exchanges before, one after. A finished, failed or abandoned sign-in now leaves nothing behind
  to be exchanged again, and the diagnostics report says whether a failed exchange came from the live sign-in or from
  resuming one after the app was recreated.
- If OpenRouter rejects the saved key ("User not found."), the error card is unchanged: it tells you to renew the key in
  Settings. Signing in again, or pasting a new key, replaces it.

## v0.1.39

Long conversations keep going on the phone's own model, the Qualcomm NPU ships, and chats can be
selected, archived and restored in bulk.

### On-device models

- The Qualcomm NPU ships in the app, built with Qualcomm's official SDK. It turns on only after you accept
  Qualcomm's software terms in the app, once, when you pick a local model; they stay available in Models. On
  the OnePlus Pad 3 the first word arrives in about 1.0 s on the NPU instead of about 9.5 s on the GPU.
- llama.cpp b11312, with Q4_K_M models running on the NPU.
- GPU programs are prepared for each installed model before you first use it, instead of compiling
  for about 80 seconds on the first message after every update.
- A model is fingerprinted once when it arrives, instead of being re-read on every open (24–29 s
  each time before).
- On-device models find the tools they need by search instead of reading a 65-line index.
- The context the phone can give a model is now measured correctly while the model is open: the
  memory already holding the open conversation is counted back, so long chats are no longer refused
  as they grow (before: "needs 6312 tokens, the device can give 3584"). The model's head size is read
  from the file as declared (256 for Spark-X2.5-4B instead of 160), measured on the device at about
  147,000 bytes of cache per token.

### Chats

- Conversations are summarized automatically when they fill the context, right after a reply; a
  message you send meanwhile waits. A line in the chat says "Conversation summarized · X → Y tokens"
  with Undo, and "Compact now" in the chat menu asks first. The numbers are real tokens: the phone's
  model counts them itself, and hosted models use the provider's count. A summary is kept only if the
  next request gets at least 30% lighter. Measured on the Pad with Spark-X2.5-4B on a coding task:
  8,427 → 4,264 tokens after seven turns, and the conversation went on.
- Chats can be selected from a button next to the count, then archived, restored or deleted together.
  The selection bar stays at the top while you scroll, and Undo brings archived chats back.
- The TALOS logo fills three quarters of the assistant's circle.
- When a reply says an action is done ("Saved the note ✅") but no tool ran, TALOS asks the model once to
  really do it, and if it still does nothing it says so under the reply: "No tool ran: nothing was done."
  Seen with Spark-X2.5-4B saving a note.

### Codice

- The Codice summarizes long sessions the same way, keeps the full history, and can undo.
- The Codice stays inside its folder: it can no longer write into TALOS's own files or outside the
  session folder without asking.
- Every failure is explained in words with one next action; interactive visuals are back.
- The session list no longer shows raw keys such as HARNESS.GROUPS.LAST7 as group titles; a finished run says
  "Finished" instead of "Stopped"; the approval card says "approved" or "denied" instead of staying "waiting";
  the strip counts "tokens" instead of calling the sum of every step "context".

### Permissions and safety

- Tool permissions are answered at once, and the Stop button is never covered.
- The non-commercial "hey jarvis" wake-word model is no longer shipped.

## v0.1.38

The chat list works like the other stations, replies keep their reasoning and their line breaks, and
the Codice's automations run real requests on the phone's own day.

### Chats

- The chat list follows Notes, Memory and Tasks: search, Options and New chat on one row; tabs for
  All, In progress, Queued, Paused and Finished, with counts; filters for model, period and content
  (attachments, generated documents); sorting by activity, creation or title. Archived chats stay at
  the bottom. The floating New chat button is gone, so there is only one.
- Each row shows the status and the time together, the model of the last reply as its provider's
  logo and a short name, icons for attachments and generated documents, and "new reply" until you
  open the chat. The sidebar shows the status and new replies too.
- A chat whose queue is paused says "Paused" in the list and the sidebar, as it already did inside
  the chat. The turn queue fits one row on tablets and two rows on phones, with the app's buttons.
- Replies keep the model's single line breaks: lists, addresses and verse no longer run together.
- A reply that stops at the length limit says so and offers Continue, with OpenRouter, OpenAI,
  DeepSeek, Anthropic, Gemini and Ollama.
- Models that always reason (111 of 458 on OpenRouter, counted on 24 September, GLM 5.3 Flash among
  them) always get a reasoning request, so their reasoning no longer spills into the reply.
- File names such as Peloro.md or setup.sh in a reply are no longer links to websites (.md is
  Moldova's domain). Web addresses, bare domains and emails still are.

### Permissions

- The permission sheet names the common fields in words (Title, Text, Format, Path, Address…), says
  which chat is asking in one short line, and closes the keyboard when it appears.
- After you decide, the reply opens with "Permission granted: <tool>" or "Permission denied: <tool>"
  on one line, instead of a separate "handled" bubble. The reasoning the model wrote before asking
  moves into that reply.

### Codice

- Automations run a written request as a real Codice session, with the folder, model and reasoning
  level you chose. Each one remembers its last session and pauses itself, with the reason, when a
  start fails. The daily limit resets at midnight on the phone, not at 00:00 UTC.
- The model picker lists the whole OpenRouter catalog, grouped by provider and searchable (460 models
  on 25 September). On touch screens it no longer opens the keyboard by itself.
- The reasoning bar has seven levels, up to Maximum, and models that require reasoning get their
  required level on every call, automations and compaction included.
- The Codice is in Italian throughout when the app is: side panel, command palette, sheets, session
  tree, about fifty notices and twenty accessibility labels. Demo data is no longer shown as real.
- Updating the app no longer leaves the previous Codice server running in the background.

### Everywhere

- Android's own checkboxes are replaced by the app's, in its palette, in seven screens: chat
  deletion, backup, voice, personal voice, task schedules and model options.

## v0.1.37

- Scrolling on station pages keeps Android's native momentum again: the collapsing header added in
  v0.1.34 no longer takes over flings. Published for device testing of the scrolling regression
  reported on v0.1.36.

## v0.1.36

- The Library loads more files as you scroll, with search and filters covering the whole collection.
  Item menus stay within the screen; phone headers and bottom spacing are corrected.
- Download Center controls remain usable when opened from the navigation drawer.
- Startup validation works with the existing strict Content Security Policy, without blocked
  dynamic code compilation.
- Restored browser regression coverage for attachments, message actions, saved reasoning,
  chat persistence, appearance settings, and phone/tablet layouts.

## v0.1.35

- The Library loads more items as you scroll, starting with 24. Search, filters and the total count
  still cover the whole collection; thumbnails and saved-link icons follow the displayed pages.
- Item menus keep their full width inside the screen and open above their button when the actual
  menu height does not fit below it. Long menus can scroll.
- Phone station headers put the title and add button on one row, with the subtitle underneath.
  The Library uses the same background as its enclosing sheet.
- The last item in a station stays clear of the bottom edge. Model Lab categories and navigation
  labels follow the selected language.

## v0.1.34

Every station now has one toolbar, one options sheet and a menu on each item; each chat keeps its own
draft; and "Run details" shows what a reply cost and how long it took.

### Messages

- Long-press a message, or tap its ⋯, for one "Message actions" sheet. A reply offers Share, Run
  details and Delete; your own message offers sending it again, Reuse prompt and Delete. Delete takes
  the question and its answer together, with Undo for five seconds, and files the reply created stay
  in the Library.
- "Run details" lists the tools a reply used, what each one looked for and how it ended, the input and
  output tokens, the time to the first word and in total, and the cost: the figure OpenRouter reports,
  a marked estimate from its public price list when a provider reports none, and "Free, on this phone"
  for a model running on the device.

### Drafts

- Every chat keeps its own draft, attachments included. A new chat no longer inherits the text of the
  previous one, and a chat you started typing in stays in the history marked "Draft".
- The composer keeps its space in an empty chat too, so the last line no longer slides under it.

### Stations

- Library, Memory, Notes, Research and Tasks lose the fixed bar at the top. The large title starts the
  page and, as you scroll, folds into a slim bar that follows your finger; on a phone only the round menu
  button stays.
- One toolbar row everywhere: search, list or grid, options, and the main action ("Add file", "New
  note", "New memory", "New task"), an icon only on a phone.
- Sorting moved into an options sheet drawn by the app, instead of Android's own picker. In the Library
  it also holds "Group by chat", and "Name (A–Z)" now sorts the files themselves, not only the groups.
- Library: tabs All · Files · Images · Links. A card says the extension, or the site, and the chat only
  when grouping is on — no dates, no group headings, and "Excluded from context" only on a file that is.
  Every card has a ⋯ menu, links included: Open in browser, Attach, Save to phone, Delete. Long-press or
  right-click a file to start selecting. A Markdown file opens formatted, with Text one tap away. Preview
  titles stop at 35 characters and are cut at a word, so no line shows half its letters.
- Research: four tabs — All, Running, Finished and To resume, which gathers the paused, the
  interrupted, the ones blocked by a permission and the ones that never concluded. No readable report,
  Cancelled and Failed are picked from the options sheet and show up as a fifth tab while chosen. Dates
  read "12 Sep".
- Tasks: a card's ⋯ sits bottom right, as in the other stations.

### The "+" sheet

- Every entry has a bare amber icon on the same vertical line as the four categories above it: 28–29 px
  and 58 px from the sheet edge on tablet, phone and landscape. The entries used to sit 10 px and 23 px
  further in, inside a tinted tile.

### Fixed

- A page that stopped scrolling — the Library after starting a selection — kept the folded bar on and
  the large title hidden at the top.
- "1 selected" in the Library read as a plural.

## v0.1.33

The composer no longer keeps an empty line under what you type.

### The composer

- With the field focused and empty, the box is one line tall instead of two.
  The placeholder used to sit half a line above the "+" and the send button;
  now it sits on the same line as they do.
- Behind that was an arithmetic fault worth naming: the browser reports the
  field's content height as a whole number, so a single 25.6 px line was
  reported as 26 — and rounding that up produced two lines. A line now has to
  be exceeded by more than a twentieth before the box grows, which is enough to
  absorb the rounding and never enough to hide text.
- The box stops shrinking at about 128 px: two rows of 48 px — the controls and
  the tools beneath them — plus its padding. The field is no longer what
  decides the height.

## v0.1.32

The composer lines up with what you type, and the sheet behind "+" follows your
finger instead of jumping.

### The composer

- The "+" and the button on the right sit on the middle line of the message
  field, whether the field holds one line or eight. They used to hang from the
  first line: 16.8 px above centre with the field empty, 39.7 px above it once
  a few lines were written, and at rest they overhung the top edge by 4 px.
- The field is always a whole number of lines. It used to stop at 192 px with
  lines of 25.6 px — seven and a half — so the last line you could see was cut
  in half. It now holds seven whole lines and scrolls past them.
- With the field empty the box is one line tall instead of three and a half.
  The taller floor is there to keep the box steady while it grows, and nothing
  grows when there is nothing in it.
- The microphone and Send share a filled accent container again, with the same
  corner radius as the composer around them.

### The "+" sheet

- Dragging right to left across the list of actions moves between Attach,
  Create, Tools and Agent, and the actions underneath change with it.
- The panel follows your finger as you drag, moving a little under half as far
  as your thumb and fading slightly on the way. Let go past the threshold and
  the new tab settles in over 230 ms; let go short of it and the panel springs
  back over 250 ms. At the first and last tab it gives only a little, and stays.
- A drag up or down still scrolls the sheet and changes nothing, and a drag too
  short to be meant as one changes nothing either.

## v0.1.31

The composer has one button again, and it changes with what you are doing. The
waiting mark is a single quiet orb.

### The composer

- The button beside the message field is the microphone while the field is
  empty, and becomes Send the moment you type. While TALOS is answering, or
  while you are dictating, it is Stop.
- That button now sits next to the field itself, not in the row of tools
  underneath it.
- The Library-context pill is a single icon, next to the model pill. Its mode
  and the number of sources it will use are still read out by screen readers,
  and tapping it still opens the sheet where you choose them.
- Where dictation is unavailable the microphone stays where it is, switched
  off, with the line underneath that says why. A control that disappears
  explains nothing.
- One thing is gone on purpose: the second microphone that appended dictation
  to text you had already written. With text in the field the button is Send.
  Dictation started on an empty field still appends to itself as before.

### While TALOS is thinking

- The three animated dots are gone. The wait shows only the TALOS orb with its
  turning ring, and it disappears at the first letter of the answer.

## v0.1.30

(Tagged as v0.1.30. A v0.1.29 tag exists on the repository but never
produced a build: its CI run failed on a timing-dependent unit test, fixed
here. There is no v0.1.29 release.)

The chat is now on the same calm design as the rest of the app, Settings
keep the sidebar beside them on a tablet, and one search box reaches
everything you have in TALOS. Your own recorded voice reads replies again.

### The chat, redesigned

- An empty chat opens on "What shall we do today?", three prompt chips
  (presentation, analyse a file, run a research) and the two most recent
  conversations to pick up from, with the composer always docked at the
  bottom.
- The composer is one shape: a round "+", the model, a "Think" chip that
  switches reasoning on and off, the microphone and a round send button
  that becomes a stop button while a reply streams.
- The "+" opens "What do you want to do?": a search box and four
  categories (Attach, Create, Tools, Agent). Every entry does something
  real: attach a file, pick an image, take a photo, use the Library,
  improve the message, prefill a presentation, document or analysis, a
  new note or memory, phone control, Tool Forge, Models, the switch for
  the model's tools, a task, a research, and Code where the phone bridge
  exists. The sheet springs up, the highlighted category slides, and the
  entries glide in, with the mockup's timings.
- Every reply carries a header with the TALOS orb (spinning while it
  works) and the model and time on the right. Your question is an accent
  bubble; the reply runs full width, or sits in a bubble if Appearance is
  set to bubbles. Actions live under each message: copy, edit, more on
  yours; copy, listen, regenerate, save to Library, more on the reply.
- Edit a message: reopens your text in the composer and removes the turns
  after it, after a confirmation.
- Stopping a reply keeps the text and marks it "Interrupted. The text is
  kept." Reasoning expands in place.
- Web browsing left the chat: no link pill, no "Browse mode" banner, no
  "/browse" command. The local browser stays available to the model's
  tools. "Run a research" on the home opens Research, not a web search.

### One search for everything

"Search Talos" in the sidebar opens a dialog that searches chats (titles
and the text of messages), notes, tasks, memories, Library files and
Settings categories, sixteen results at most, ranked. Arrow keys, Enter
and Escape work; on a phone it is a sheet. The chats list now finds a
conversation by a word that appears only in its messages, and shows the
excerpt.

### Sidebar and chats list

- Tool Forge is back in the sidebar (it had dropped out of the redesign).
- Press and hold, or right-click, a recent chat in the sidebar or a row
  in the chats list to get its menu: Open, Rename, Archive, Delete (and
  Select in the list). The Account button opens the Account page.
- Recent chats and "Pick up where you left off" no longer list archived
  chats or Code sessions.
- On a tablet the sidebar can be resized by dragging its edge, and a
  conversation shows a back arrow to the chat list.

### Settings on the calm design

- On a tablet the sidebar stays beside Settings; categories sit in a
  column with the detail next to them. "All settings" lists every
  category with a subtitle.
- New controls, each tied to something real: "Approval duration" and
  "Revoke saved authorizations" under Agent Tools; a grid of the fourteen
  themes; frame-rate and pixel-ratio caps under Motion; three consents
  (Library access, memory writing, image attachments) under Privacy;
  Reminders links to Tasks and System to Doctor. Reading controls come
  before your personal voices. Two controls that no longer changed
  anything (composer shape and "+" surface, link suggestions) were
  removed. "Web search" is now called "Search engine".

### Small things that now move, and a few that now work

- Ticking a checklist item on a note, from the card or the note itself,
  changes the note.
- Research keeps its own list-or-cards choice; it no longer follows the
  Library's.
- Archiving a chat shows "Chat archived" with an Undo for eight seconds.
- Confirmation dialogs grow out of the button that opened them (280 ms)
  and shrink back (210 ms); persisted messages slide in (220 ms); the
  groups under Agent Tools open and close by height (260 ms); the touch
  ripple follows the "Transition duration" slider. All of it respects
  "reduce motion".

### Your recorded voice reads replies again

Recording a voice worked, but playback in a chat was silent. Four causes
in a row were fixed: the language was not passed, the real error was
discarded, the start of speech was locked behind a check that never
passed, and the audio buffer filled up and stopped. The recorded voice
now follows the same speed slider as the synthetic voices, the first word
arrives in about 2 seconds, and the long pause after a comma is gone.

### Fixed

- A model the app had fallen back to could be written into a chat as if
  you had chosen it; reopening that chat then showed the wrong model.
- The draft of a brand-new chat was lost if you left before sending.
- A tool call that GLM wrote inside its text showed up as raw tags; it is
  now executed like any other tool call.
- The "Improve the message" entry no longer speaks of "prompt".

## v0.1.28

The interface has been rebuilt on one calm, consistent design across the
whole app — the sidebar, every station (Notes, Tasks, Memory, Library,
Research) and the motion that ties them together — and each station now
lets you create, open, edit and delete its things from the app itself.

### One sidebar, everywhere

The sidebar is the same on every screen: search, the eight sections,
recent chats, then Diagnostics and Settings. On a tablet it stays open
beside the content instead of sliding in; on a phone it slides in with a
spring that settles in about half a second and follows the "Transition
duration" slider in Settings (measured on a tablet: 525 ms at the default
setting, 961 ms at double). Models moved from Settings into the sidebar.
Each station opens with its own icon and title in the header, and a back
arrow only once you are inside it.

### Notes, Tasks, Memory: complete, not read-only

- Notes can be pinned, edited, exported as text and deleted. Markdown
  renders as text, not as symbols.
- Tasks have the states To do, In progress, Scheduled and Done, a
  checkbox that completes in one tap, a checklist you can tick inside the
  task, an edit screen, export, and a real pause for scheduled tasks: a
  paused task does not run until you resume it.
- Memory filters by type (Preference, Project fact, Procedure, Policy
  note) plus a "To review" shelf for what the model proposed and you have
  not confirmed. Each memory can be edited, paused, exported and deleted,
  and shows where it came from.
- Writing a note, a task or a memory yourself no longer rings the
  notification bell. Only things the model did do.

### Library: real previews, and adding a file no longer sends it anywhere

Files in the Library show what they are: images as thumbnails, PDFs
rendered from their first page on the device, text files as a typographic
preview. Adding an image to the Library used to quietly queue it for your
next chat message and ask the "this image leaves your phone" question at
the wrong moment; adding is now just adding. The question is asked when
you actually send an image to a remote model — including images that were
already in your Library — and "No" keeps the message on the phone.

### Research: a report is only "done" when it holds up

A research now ends in one of four honest states: concluded with a
readable report; blocked by a permission; stopped before the report was
written; or finished with a report that cannot be read back. A run that
stopped because a step failed says so, with the step's own error, instead
of guessing. Cards use singular labels, say whether sources were already
gathered, and update the moment a run finishes — no reopen needed. A quick
research measured on a tablet with GLM 5.3 Flash writing and a local
Qwen3-4B checking citations: 3 min 21 s, 8 sources, 26 claims verified.

### Codice tells you when the phone bridge is off

Entering Codice with the phone bridge switched off now shows one message
saying what does not work (the terminal and session commands), the two
steps to switch it back on, and a button that opens Settings → Phone
control. It appears once per visit and closes by itself when the bridge
comes back.

### Errors in plain words

Every error the chat can show now leads with a sentence about what
happened and what to do; the technical code stays small, underneath, for
diagnostics. Local models no longer show "unknown" in the model picker.

### Plain words in the model picker and error cards

Local models in the picker say "On this device" instead of showing the file
path, a status nobody translated is omitted rather than printed raw, and an
error card for a local model names the model, not its path, and suggests
what to do with a local model rather than "check the provider".

### Fixed

- Row menus inside a station could open invisibly behind the sheet.
- Tapping the dimmed area beside the sidebar did not close it.
- A stopped research showed a running timer next to "Stopped".
- The sessions list in Codice showed a raw label instead of "Last 30
  days".
- The "listen" action under a message had no accessible name.
- Research plan chips read "5p" and "10 / 3m"; they now say "5 pages" and "10 pages · 3 min".
- Codice's empty session and status strip spoke English inside an Italian app.
- On a phone, the Codice bridge warning was drawn underneath the station.

## v0.1.27

The "+" menu is less cluttered: it no longer shows a second copy of the
reasoning/effort control, and it no longer offers a web-browsing toggle
that, on the default composer, had nowhere reliable left to live.

### One fewer place to set reasoning effort

The "+" menu's organized drawer showed its own reasoning/effort picker —
the exact same control already reachable by tapping the model name, with
no indication the two were connected. It's gone from the "+" menu now;
the model name stays the one place to set it.

### The "+" menu no longer offers web browsing

Both the "+" menu's organized drawer and its dropdown listed a "Browse
the web" toggle. Removed from both. On the classic composer it still has
its own icon button in the toolbar, unchanged. On the default composer
(the newer, Claude-style one) there is currently no way to turn browsing
on or off from the "+" menu — a deliberate simplification, not an
oversight, and not yet replaced with another way to reach it from that
composer.

## v0.1.26

Codice's Terminal tab can now run a command itself, not just show one, its
interface follows the app's language, and web search works without a key.

### Codice's Terminal tab can run a command, not just show one

The Terminal tab showed a live log of commands the agent ran, but had no
way for a person to type one in themselves — that ability existed only
one screen over, reachable by typing `!command` into the chat. The
Terminal tab now has its own composer that runs a command directly on
the device, with an honest note when a session is still busy instead of
a field that quietly does nothing.

### Codice follows the app's language

Codice's interface — its tabs, its Running/Stopped state, the Terminal's
own messages — stayed in English regardless of what language the rest of
the app was set to. It now follows the app's language, falling back to
English only where nothing has been translated yet. The Terminal's new
composer (above) was also restyled to match the pill-shaped, glass
composer used everywhere else in the app, instead of standing out with
a look of its own.

### DuckDuckGo: a fifth web search option that needs no key

Every web search option until now — Tavily, Brave, SearXNG, a custom
endpoint — needed a key or an address before the model could search the
web at all. DuckDuckGo needs neither: it reads DuckDuckGo's own public
results page. It isn't an official API, and under heavy use it can
answer with a block instead of results — when that happens TALOS says so
plainly, rather than reporting an empty web.

### Fixed

- The Terminal's composer could end up sitting partly behind the bottom
  navigation bar on narrower screens, its send button cut in half.

## v0.1.25

The previous release corrected one bug by introducing its opposite:
Codice stopped showing on a signed build entirely, instead of showing
correctly. This release makes Codice real in the signed APK — visible,
and able to run a command on the device it's installed on.

### Codice ships in the signed build

The native bridge behind Codice — the piece that lets a session run a
sandboxed terminal, not just chat — lived in a part of the project
that Android only compiles into development builds, since the day it
shipped. Announcing Codice as a phone-hosted coding agent while that
piece never reached the APK anyone could actually download was the
root of both this release and the previous one. It now compiles into
every build, signed release included, and was verified on one:
opening Codice, starting a session, and running a real command all
work on a production-shaped APK, not just a development one.

### Fixed

- A session hosted entirely on the phone — no computer involved —
  couldn't run a single shell command: the run always failed as if no
  device were reachable, even though the device running it was the
  one right there. It now runs the command directly, the way it
  always should have on a session that was never talking to a second
  device in the first place.

## v0.1.24

The previous release could show "Codice" as available on a signed
build — a debug-only feature with nothing behind it once you tapped
in. This release makes sure that never happens again, and fixes the
run-strip numbers, a composer draft that didn't survive leaving the
screen, and a few smaller Codice surfaces found while verifying it.

### Codice never shows on a build that can't run it

Codice needs a native bridge that only compiles into development
builds — that has been true since it shipped, but nothing enforced it
everywhere. The tablet layout decided whether to show Codice's chrome
by looking only at the current route's name, and Vue Router restores
whatever route was open last — so a phone that had ever run a debug
build could boot straight into a Codice screen on a signed one, with
the native side simply absent. A single guard, checked before every
way of reaching the screen — a direct link, a route restored at boot,
or in-app navigation — now redirects to chat instead whenever the
build can't run it. **Codice is not, and has never been, in the
signed release APK** — v0.1.23's notes described it without saying
that; consider this the correction.

### Fixed

- When the on-device bridge a session depends on isn't connected, the
  app now says so in plain language instead of leaving the run stuck
  or failing with a technical error.
- The run strip's step count, context size, and error count always
  showed a placeholder dash, even while a session was actively running
  with real numbers behind them.
- A failed tool call didn't say why in the run's summary; it now shows
  the failure reason, and the warning icon on the affected step is
  read by a screen reader instead of hidden from one.
- A prompt typed into the composer and left unsent used to disappear
  if you left the screen; it's restored when you come back.
- The button that opens Codice from the tablet sidebar was below the
  minimum touch-target size.
- The executor-model list inside effort settings showed the same
  "Models" label as the primary model picker, with nothing to tell
  them apart.
- A few remaining Italian strings in Codice's menus and toasts are now
  in English, and the Hugging Face access status labels are sentence
  case like the rest of the app.

## v0.1.23

The coding agent moved onto the phone. Until this release "Codice" was a
screen that showed what a session would look like; it now opens real
sessions, runs real commands in a sandboxed terminal on the device itself,
and talks to five model providers instead of one. The personal voice engine
was rebuilt on Pocket, and the Model Lab stopped guessing at what a model
costs.

### Codice: a real coding agent, on the phone

- Sessions are real and they persist. They survive closing the app and
  restarting it, and the list shows what each one is doing right now —
  running, waiting for an approval, finished, or finished with an error —
  instead of a static row.
- A sandboxed terminal runs on the phone. No PC, no tunnel, no server on
  the other side of the room: commands execute on the device, through the
  ADB bridge, and their output comes back into the session.
- Any model from OpenRouter can be picked live. OpenAI, DeepSeek and Ollama
  are wired to real sessions now, not just stored; Anthropic and Gemini are
  recognized and refused with an honest reason — their request shape isn't
  translated yet — instead of either working silently or being hidden.
- Tool calls collapse into groups with a per-file diff, so a long run reads
  as a list of changes instead of a wall of output.
- The permissions pill and the model pill act on a live session instead of
  only looking like they do.
- Long conversations are compacted, and now you can see it happen instead of
  wondering why the run paused.
- The composer got the rest of its work: a Planner picker, a real "improve
  this prompt" that either rewrites it or says why it cannot, and an export
  that produces the actual session report.
- Automations, Doctor, hooks, sub-agent delegation, the review centre and
  workspace files (drag and drop, copy, create file and folder) all came
  across from the desktop build rather than being written twice.
- Deep research, Activities, Memory and the Library are connected to the
  kernel — read-only for research, on purpose.

### Personal voice

- The engine now runs on Pocket end to end: enrolment creates v2 profiles,
  older profiles are migrated instead of being abandoned, and installation
  is observable rather than silent when it fails.
- A model is loaded on demand, when an intent needs it, instead of being
  held resident.
- The Doctor screen reports performance signals from the engine, so a slow
  or stuttering read can be diagnosed from the report instead of guessed at.

### Model Lab

- The KV cache type (F16 or Q8_0) is a setting rather than whatever the
  file's header happened to use, with the resolved type always shown.
- A context-length slider with real reference points, and a provenance
  ledger that says where each number in a memory estimate comes from.
- Every quantization is checked against your device as soon as the page
  opens, instead of waiting for a tap on each one.

### Known, and not hidden

- Local models cannot yet be used for a Codice session. The on-device
  engine is reachable only from the app's web view, while the agent kernel
  runs in a separate process, and the bridge between the two does not exist
  yet. Choosing one is refused with that reason instead of failing halfway
  through an answer.
- Anthropic and Gemini models are recognized in the picker but refused for
  Codice sessions: translating tool calls into their own request format
  isn't done yet. Only OpenAI, DeepSeek, Ollama and OpenRouter route to a
  real call today.
- The "Agents" tab in the context rail is still a mock-up. Delegation
  itself is real — the session tree reads actual child sessions — but that
  one panel is static markup that no code fills in yet, so the names in it
  are examples, not your sub-agents.

## v0.1.22

Browsing models on Hugging Face got a rebuild, and the Doctor screen can
now see the personal voice engine instead of staying silent about it.

### Browsing models on Hugging Face

The model detail page is now three tabs instead of one long scroll:
quantizations, the full model card, and the raw file list. Every
quantization is checked against your device automatically as soon as the
page opens, instead of waiting for a tap on each one.

- A resource ledger shows exactly where the memory estimate for a model
  comes from — weights and file size are exact, the KV cache size is
  exact once the header is read, compute and runtime overhead are the
  app's own safety policy — instead of a single unexplained number.
- The KV cache type (F16 or Q8_0) can be forced globally instead of only
  reading whatever the file's header happened to use, and the resolved
  type is always shown next to the control, even on Automatic.
- A direct link to the model's Hugging Face page, and a button to copy it.
- The context-length slider shows its 2K/32K/64K/128K reference points
  instead of a bare track.
- A rounding bug that showed predicted speed as a fifteen-decimal number
  is fixed.

### Fixed

- The Doctor screen had no way to see the personal voice engine at all —
  only speech recognition was checked, never speech synthesis. It now
  shows whether the engine is installed, whether a usable voice profile
  exists, and a short log of the last few read requests, so a silent
  playback failure can be diagnosed from the report instead of guessed at.

## v0.1.19

The personal voice no longer stutters, and the local model runs faster.
Everything below was measured on the owner's OnePlus Pad 3 and OnePlus 13,
none of it is estimated.

### The voice engine was rebuilt on Pocket TTS

The previous engine produced stutter and hardware underruns during real
playback, and sentences that followed one another too closely would overlap
or get their start clipped. The voice engine is now built on
[Kyutai's Pocket TTS](https://github.com/kyutai-labs/pocket-tts) (MIT), run
fully on-device through ONNX Runtime — no change to what stays local: your
recordings never leave the phone.

- Stutter and the measured hardware underruns are gone. Overlaps and
  clipped sentence starts between concatenated replies are fixed.
- Sentence starts are stabilized without making the technical lead-in
  audible.
- Measured on production streaming: **-23.2 LUFS**, true peak **-0.8 dBFS**,
  Pocket gain **+12 dB** with a limiter at **-1 dBFS**.
- Time to first audio, warm: **449–537 ms**; the engine now enforces a
  **600 ms** honest cutoff rather than reporting a number it cannot back.
- Italian speech recognition against 6 reference sentences: **6/6 exact,
  zero word error rate**, no dropped first or last word.
- The AudioTrack buffer grew to **1.205 s** to absorb the timing variance
  that caused the underruns, without delaying playback start — the initial
  threshold that controls when audio starts did not change.
- Existing voice profiles migrate to the new engine automatically; nothing
  needs to be re-recorded.

### The local model runs faster

Continuing work on the on-device engine (llama.cpp):

- A persistent OpenCL kernel cache removes a multi-second first-generation
  recompile that ran every time the app started.
- The microbatch size for prompt processing moved from 192 to 512 tokens,
  measured to shorten prompt processing without changing output quality.
- The static parts of the system prompt are now pre-computed once (AOT)
  instead of on every message, including a fix for models that need more
  than a system turn alone to accept it correctly.
- A native thread pool replaces manual thread lifecycle management. CPU
  core affinity was measured explicitly (paired A/B campaign) and found to
  make no measurable difference on this hardware (≤1%, inside the ~2.4%
  run-to-run noise) — the mechanism ships as tested infrastructure, but
  default behavior is unchanged rather than switched on speculation.

### Fixed

- The instruction telling a local model which language to answer in was
  being skipped in one case, so a tool result in another language could
  pull the reply into that language even when everything else was in
  Italian. The instruction now always names the exception, in both the
  short local-model prompt and the full one, and stays within the prompt's
  measured size budget.
- The background scene now follows the selected motion complexity on its
  own, instead of being tied to the color theme.

## v0.1.18

The app can speak in your own voice. You record a set of phrases once, the
device learns from them, and from then on a message can be read back in that
voice instead of the stock one. Everything below was measured on the owner's
OnePlus Pad 3, on a real tablet layout, and none of it is estimated.

### Teaching it your voice

The wizard walks you through twelve phrases in three styles, shows a real
waveform that moves with your voice while you speak, and checks the recording
quality before accepting it. The quiet-room screen before the wizard now shows
a live microphone level too, so you can tell whether the room is actually quiet
before you start. The level meter is on only on that screen and switches off
the moment you leave it.

Your recordings never leave the device. They are encrypted with a key held in
the phone's hardware keystore, and once the voice profile is built the raw
audio is destroyed.

### It no longer dies while learning

The first real run with twelve phrases killed the app. Not "ran slowly" —
Android's low-memory killer terminated it, and said "process memory is
leaking": about 5.8 GB resident and 5.3 GB of swap.

The first attempt at a fix — turning off ONNX's memory arena, which is the
official recommendation for small models — brought it down to 3.5 GB and still
died. That was reported as insufficient rather than shipped as a fix.

The real cause is that the encoder's attention costs memory in proportion to
the *square* of how much audio you hand it, which matches the memory climbing
steadily throughout the encode rather than spiking at load. Twelve phrases
concatenated is twenty to forty seconds of audio, and that is past what the
model is built for: its own documentation puts the sweet spot at three to ten
seconds and warns that clips beyond about fifteen "may introduce noise
artifacts or degrade quality".

So the reference is now built from the four normal-voice phrases rather than
all twelve, with a hard twelve-second ceiling behind it that holds no matter
what reaches it. A shorter reference is not a compromise for the sake of
memory — it is the better recording. Measured after the change: the encode
finishes in 5.4 seconds and the app survives.

The quality gate still runs on all twelve phrases. Only the audio that reaches
the encoder changed.

### If it crashes, you do not start over

Each accepted phrase is written to disk encrypted as you go. If the app is
killed halfway through — or crashes — reopening the wizard picks up at the next
missing phrase instead of asking for all twelve again, and it does not make you
redo the consent screen or the microphone check. Verified twice: once with a
forced stop, and once with a genuine crash that happened while chasing the bug
above.

### A personal voice can now actually be chosen — and it works

Recording a voice, and reading with it, used to be two separate stories. The
voice showed up in "Voice personale" with rename and delete, and that was the
end of it: nothing let you pick it as the voice that reads replies, and there
was no way to hear it again once the wizard closed.

Both are fixed. A recorded voice now appears at the top of the same picker
that lists the device's own voices — pick it and it becomes the one that
reads, exactly like picking any other voice. Every profile also gets its own
"Listen" button, independent of which voice is currently active, and the one
actually in use is marked so on its card. Verified on the owner's Pad with a
real recorded voice, not a mock: selecting it writes to the real settings
store, and pressing "Listen" or the speaker icon on a real chat reply both
measurably load and run the neural engine (a resident-memory jump from about
560 MB to about 1.9 GB, the same jump either way). That memory jump alone
turned out to prove only that synthesis had started, not that it finished —
two of the fixes below were found this same way, by listening to what the
device actually said rather than trusting the jump as success. With those
closed, the chain now runs end to end for real.

A voice you record is now also tagged with the phone's actual system
language rather than whatever language the app's interface happened to be
set to at the time — those can differ, and only the system one is what
should be on the label.

### Fixes

**Talking to it used the stock voice even with a personal voice chosen.**
When a reply is read aloud automatically because you spoke to it — the
"you talk, it answers back in voice" path — the app always used the stock
system voice, even with a personal voice selected. Deliberate at the time:
that path speaks sentence by sentence as the reply streams in, queuing each
one behind the last, and the personal engine had no real queue to speak
into — a second sentence sent there would have cut the first one off
instead of following it. It now waits for the reply to finish streaming
and reads the whole thing in one call to the personal engine, the same way
pressing the speaker icon on a finished message already did. You lose the
word-by-word start; you gain that the voice you actually chose is the one
you hear, which matters more.

**A file name or code term with an underscore was read as
"underscore".** `documento_complesso` came out as "documento underscore
complesso" — a known symptom of handing a TTS engine raw text straight from
a markdown-formatted reply. Underscores, `**bold**`, `*italics*`, and
`` `inline code` `` markers are stripped before anything reaches either
voice engine now; the words themselves are never touched.

**A voice that had been renamed since you picked it read nothing.** If
the personal voice your settings pointed at no longer matched a saved
profile — renamed, or replaced by a new recording — pressing the
speaker icon produced only a generic error instead of reading the
reply. It now falls back to the stock voice silently, the same way it
already did when no personal voice had ever been chosen.

**The device voice you actually heard could be a different one than the
one you chose.** Applying a chosen voice to the system engine can be
refused — most often a network voice when the network is not reachable
at that instant — and that refusal was never checked: reading went
ahead anyway, on whichever voice the engine happened to have already. A
refusal now retries once against a voice that does not depend on the
network. Separately, the very first reading of a fresh app launch could
run before the device's own voice list had finished loading, silently
skipping the choice altogether — reading always landed correctly from
the second attempt in the same session, never the first. Both were
real, found by listening to the device rather than trusting a memory
measurement that had only confirmed the engine started, not that it
finished successfully.

**The voice engine's files were showing up as chat models.** After
installing the voice engine, its two files sat forever in the same on-device
folder the chat's own model downloader uses, so both the settings' "Local
models" list and the model picker in the chat composer offered them
alongside real language models — selecting one there could not have worked.
They are cleaned up now, immediately, including on a phone that installed
the voice engine before this fix (~800 MB reclaimed on the owner's Pad,
automatically, at the next launch, no reinstall needed).

**The voice wizard filled only half a tablet screen.** On a real tablet the
setup dialog stayed trapped inside the settings panel, with the category list
still showing beside it and an empty strip below the footer. It looked correct
on a phone, and on a tablet shrunk to phone size, which is why it survived this
long.

**The voice picker showed "Select an option" while a voice was selected.**
When network voices were available they crowded the list, and the local voice
the app had actually chosen was not in it. The setting was right; the label was
wrong.

**Markdown documents are readable again.** Files shared into a chat now render
formatted instead of as raw text, and their card opens the document.

**The voice you hear when you press play is the voice in your settings.** The
two could disagree; now they cannot.

**The selection icon in the chat sidebar is gone.** Press and hold already did
the same thing.

### What this release does not do yet

Read-aloud does not yet stream ahead of the text it is reading with a personal
voice — it waits for the whole reply, where the stock voice can start mid-
stream. The stock system voice remains the fallback and is unchanged: if you
never set up a personal voice, nothing about the app sounds different.

On a long reply the personal voice can still stutter — measured, not a
guess: on the owner's Pad, a roughly two-hundred-word reply produced
audible glitches once every one to two seconds for its whole length, on a
device that was not thermally throttled at the time. Isolated to the
generation step itself running behind real time, not to the playback
buffer, batch size, or CPU thread count — all three were measured and
ruled out one at a time. A short reply is unaffected. Fixing the
generation step itself is bigger work than this release; it is not
started yet.

## v0.1.17

The local engine can use the GPU. Everything here was measured on the owner's
OnePlus Pad 3 — an Adreno 830 on Android 16 — and none of it is estimated.

### Stop now stops

Pressing stop during a long prompt used to wait out the whole prefill. It was
not slow; it did not work at all. The engine kept going and quit when it would
have quit anyway: press at 1,500 ms and stop "took" 155; press at 200 ms and it
took 1,458. The sum was 1,655 against 1,658 — three milliseconds apart across
two opposite experiments, which is the signature of a stop that never happened.

The cause was a callback llama.cpp's own header describes as CPU-only. Metal
implements it, the OpenCL backend did not, and the generic per-backend lookup
was quietly finding nothing.

**1,425–1,440 ms → 32 ms**, with a p95 of 36 and a worst case of 36 across nine
runs. That p95 matches the CPU floor's own 36 ms exactly: on this axis the GPU
is no longer distinguishable from the processor. Stopping mid-answer costs
**42 ms at the median, 50 at p95**.

Generation pays nothing for it: 16.43 tokens per second before, 16.43 after.
Prompt processing pays 6–7%.

### The first message stops costing five seconds

Flash Attention was on because nothing had ever chosen it — the setting defaulted
to automatic and nobody had measured what it did on this chip. Compiling its
kernels cost **4.7 to 6.6 seconds on the first message of every session**, and
that cost was invisible because it was being discarded as a warm-up.

With it off on OpenCL targets the first message lands in 1.7 seconds instead of
6.2, and generation after a long prompt runs roughly **twice as fast**. The same
sign held on three different model families. Nothing the model says changes: the
semantic suite reads identically, 7 of 7.

### The GPU is asked to prove itself, once

The engine ships an OpenCL backend now, with Adreno kernels compiled from
source. But shipping it is not the same as using it, and a GPU is not
automatically faster than the processor on a phone.

So the app runs one short qualification the first time you pick a local model —
and it **asks first**, with a plain yes or no and an option never to ask again.
Saying no is remembered and is not the end of it: there is a command in settings
to run it later, or to change your mind. Saying no leaves the app exactly as it
was.

The result is evidence, not an opinion. A backend is chosen only if it beats the
processor's time-to-first-token by a factor of two — a margin taken from the
worst case actually measured, 43.2 seconds against 11.0. Without evidence, or
when the device is running hot, the processor wins by default.

### Under the hood

Every native library in the release build is aligned to 16 KB pages — 75 of 75,
checked with `llvm-readobj` rather than trusted. The abort fix is carried as a
patch file rather than a commit in the vendored engine, so a fresh clone still
builds.

### What this does not do yet

The qualification runs once and records what it saw. It does not re-run when the
phone gets hotter or colder, and it does not yet compare a third backend.

## v0.1.16

The Deep Research rework, drawn from the approved mockup and measured on the
owner’s OnePlus Pad.

### The disagreement, in the open

When sources contradict each other, the passage for and the passage against
now sit side by side **on the report itself** — no tap, no hunting. Nobody
reading a report at 86% has a reason to open that one row out of twelve, and
that row is the one that matters.

It could not happen before. The rule that marks a claim contested had tests
and no caller: a run could never produce one, so neither the card nor the
standing bar could ever show it. The GGUF report said in its own prose "the
sources do not formally name a single maintainer" while the bar above it read
7 of 7 supported, 0 contested — the disagreement lived in the summary and
never in the data.

Now the judge gets a second question: does this passage, from a **different**
source, contradict the claim? One candidate per claim, chosen by word overlap
and never by a model — a model picking what to judge is a second judgement
paid for to move the first.

Three things are refused before the judge is paid, each found on the device:

- **An echo is not a disagreement.** Two sites carrying one sentence had the
  judge saying "yes, it contradicts" about a sentence it had just approved.
- **A frame is not a difference.** The next one had "says no" *containing*
  "says yes" plus a paragraph of context. The comparison runs in the shorter
  direction now.
- **A table is not a passage.** An infobox scraped without spaces between
  cells — "0x46Developed byGeorgi Gerganov and communityInitial releaseAugust
  22, 2023" — was called a contradiction while the text actually *confirmed*
  the date.

### How a report holds over time

Every re-check has been writing its document to the Library for weeks, in
prose: readable and impossible to compare. It now carries a block that reads
back exactly, and the report lines the checks up with the drop between them.

Counted on the **quoted passages**, not on the pages. Reference decay has two
halves — the address dies, or the page answers and no longer says what was
cited — and among links that still resolve, published studies find only about
30% still contain the cited material. A page that changed elsewhere took
nothing away from this report. We can ask that question because we kept the
text; everyone else kept a URL.

### Fixed

- **Reports were graded on verdicts the judge never gave.** Asked to answer
  "SI | PARZIALE | NO — reason", the on-device judge copied the menu instead
  of choosing from it, and the first word was taken as the verdict. Those
  100% reports were inflated. The menu is gone from the question — three
  words, one per line, with an example — and coverage on the next run went
  from 25% to 100%, honestly this time.
- **Six pages counted as ten.** Two branches of a plan can land on the same
  page; the report listed it twice. The model saw it as [1] and [6], so two
  claims "from different sources" could come from one; and "6 of 10
  independent" had an inflated numerator *and* denominator. Same question on
  the Pad, before and after: 10 sources / 6 of 10 → **7 sources / 7 of 7**.
- **Two sources, one name.** Both rows read "GGUF", both "same site as another
  source". The domain is on the row now, where the mockup had it.
- **The raw protocol reached the screen**: "| PARZIALE |" printed as the
  reason, under a verdict that said "contested".
- **Two bells with the same badge** on tablet, and the badge was clipped in
  landscape. The panel owns the hamburger, the bell and the downloads — not
  the chat options, which is why they had gone missing from the tablet pane in
  the first place.
- **"1 contese".** Italian agrees its adjectives and that line carries five in
  a row, so any value of 1 broke one. The counts are labelled now.
- **The list card left the contested count out**, so a four-claim report read
  "75% · 3 supported · 0 in part · 0 contradicted" — the missing one was the
  one explaining the 75%.
- **"Deep Research V3"** put an internal version number on screen.
- **A failure that named nothing.** Asking for a search, granting the consent,
  and then reading "Did not work: reading a web page" — with no reason, right
  after a search that had in fact succeeded. The consent is not the cause: it
  is the gate, and the tool can only run, and fail, once it opens. Underneath
  was a page redirecting https → http, refused by the native client. TALOS did
  the right thing and said nothing about it. Failures now carry a stable code
  alongside the sentence, and the notice reads the code: **"That page
  redirected to an unprotected connection, so TALOS did not follow it. The
  other sources it found still stand."** Eleven refusals have a sentence now.
- **A link in your own message was invisible.** Measured on the device: link
  colour rgb(192, 139, 60), bubble background rgb(192, 139, 60) — identical,
  contrast 1:1. The address was there, underlined, and unreadable. Every
  address you type or paste.
- **"2 richiesta di autorizzazione"** — Italian agreement, in the third place
  it turned up today.

### Added

- **Sources export as BibTeX and RIS**, for Zotero, Mendeley, EndNote or a
  LaTeX bibliography. Nothing about the research leaves in them — not the
  question, not the judge, not the identifiers: a bibliography file ends up in
  a shared folder, which is the least controlled place a personal detail can
  land.
- **The header line carries sources and tokens**, and tokens only when an
  engine actually reported some.

### Also, from before the tag

- **The report says what its own percentage is worth.** The four benchmark
  measures now sit under the standing figure, each with the plain line that
  says what it means, and the score carries its date because cited pages die.
- **Contested claims reach the surface**: listed in the standing line, counted
  as zero toward solidity like a contradiction, and a single one marks a run as
  worth a second look.
- **The accessibility-service description is readable in any language.** It
  existed only in Italian, in the fallback file, so a phone set to German or
  Spanish showed an Italian sentence on the one screen that grants reading the
  whole display. English is the fallback now, Italian sits in its own file, and
  the Android lint gate — red since 19 August, including on the v0.1.14 push —
  is green again.

## v0.1.15

The honesty release: three things TALOS used to say with confidence that were
not true, plus the groundwork for the deep-research rework. Every number below
was measured on the owner's OnePlus Pad running Android 16.

### Fixed

- **Location is precise, and when it cannot be, TALOS says so.** TALOS reported
  Rome to an owner sitting in Catania, 500 km away. The phone knew better — its
  own providers had the right position to 43 m — but TALOS held only approximate
  location permission and settled for it silently, producing output identical to
  a GPS fix. It now asks for precise location, and when that stays denied it
  still reads the approximate one but declares it and names the switch to turn
  on. Measured: ~2 km with the warning, 16 m without.
- **Local models call their tools instead of inventing the answer.** Asked for
  the phone's coordinates, Gemma 3 4B produced Milan, then "I am in a chat with
  a user", then narrated "I am reading the phone's location" without reading
  anything — three phrasings, no tool call. Four causes, each measured: the
  tool-lookup result looked like an answer, a correct direct call was discarded
  for skipping the lookup step, the protocol sat too far from where the model
  reads last, and an emptied code fence stayed in the reply. Gemma now calls on
  all three phrasings and returns the true coordinates on two; Qwen3-1.7B calls
  and answers correctly.
- **The answer comes back in the language of the interface.** A local model
  handed an English tool result answered in English to an Italian question. The
  reminder now also follows the tool data, where the model reads last, instead
  of living only at the top of the prompt.
- **PDFs attach again.** Attaching one failed every time with "TALOS could not
  examine this file". pdf.js needs its worker and ours was never configured; in
  Node it silently fell back, so the tests said nothing about the phone.
- **A PDF opens inside TALOS instead of Android's share sheet.** "Open" in the
  Library handed the file to the system share dialog — with the owner's own
  contacts in the first row, one tap from sending it. It now opens in the
  built-in viewer, and the whole page fits in either orientation instead of
  running off the bottom.
- **The pending-authorization notice is said once.** It appeared up to three
  times in one reply and outlived the request it described, because it was
  written into the message text as well as shown on its own card. Only the card
  carries it now, and it moves from pending to settled on its own.

### Added

- **Independent sources are counted, not URLs.** Three sites carrying the same
  press release are one piece of evidence, not three. Computed from the
  registrable domain and the origins a source itself cites, with no extra
  network request — and a source that cites several origins stays independent,
  because penalising that would punish the best sources.
- **Fidelity measures are computed, each with its date** — coverage, citation
  faithfulness, claim groundedness and distinct proofs. A run nobody judged
  returns "unverified" rather than a percentage, because a percentage reads as
  a measurement and would be a measurement of nothing. They reach the report
  screen in the next version.
- **Citations export as BibTeX and RIS**, for Zotero, Mendeley and EndNote. A
  citation describes a page, so the query, the judging model and the run id
  never leave with it.
- **A contested claim is now its own outcome**, separate from partial. One
  source saying yes and another saying no is not "nearly supported": it is the
  world disagreeing, and both passages are kept so they can be shown side by
  side.

## v0.1.14

The local-model parity and tool-boundary release, verified on the owner's
OnePlus Pad running Android 16.

### Fixed

- **Qwen3-1.7B and Gemma 3 local chats now keep the same direct-turn contract
  as API providers.** Exact replies, explicit no-tool requests and contextual
  last-word follow-ups no longer trigger a spurious tool call, leak an internal
  tool envelope or add a model-generated lead-in.
- **Local tool transport is selected from the GGUF template capabilities.**
  Native templates with tool-call support use the embedded contract; templates
  without it use the AVM-owned prompt JSON protocol, including system-role
  compatibility and untrusted tool-result boundaries.
- **OpenRouter image generation remains fully executable.** The progressive
  catalog gate is restricted to local models, so API providers still run
  `generate_image`, persist the generated binary and report storage failures
  correctly.

### Changed

- **Doctor and parity diagnostics now expose the measured local template
  capabilities and selected tool transport**, making GGUF compatibility
  inspectable instead of inferred from a model name.
- **Local parity probes cover native and prompt-JSON paths**, with persistent
  fingerprints, failure stages and regression fixtures for reloads, tool
  results and system-role handling.
- **The mobile harness keeps the initial JavaScript chunk within its budget** by
  loading non-bootstrap tool-result sanitization and direct-turn policy only
  when a chat send is already in progress.

### Verification

- Full Vitest suite: `5643 passed`, `10 skipped`.
- Typecheck, web build, initial-chunk and parity gates: passed.
- Android debug/native instrumentation on the owner's device: `OK (9 tests)`
  with only fixture-dependent assumptions skipped.
- Real Gemma and Qwen prompts, reload persistence, portrait layout and final
  logcat were exercised on the reference tablet.

## v0.1.13

The voice and local-model usability release, verified on the owner's OnePlus
Pad running Android 16.

### Fixed

- **Waking TALOS from a locked device no longer puts the assistant above the
  lock screen.** Android keeps its normal authentication surface in front;
  TALOS stays silent and hidden until the keyguard has really disappeared.
  Immediately after unlock, the assistant is handed the microphone and enters
  listening mode. The cold and warm paths were exercised on the real Pad,
  including the short visual transition after authentication.
- **Barge-in now stops TALOS while it is speaking and starts listening again**
  through the wake-word path, without opening a second recognition session.
- **Voice permission and accessibility state are represented by their real
  Android state.** Non-actionable permissions are not presented as toggles in
  onboarding, while actionable settings remain available in Settings.
- **Local-model and permission flows no longer leak internal tool labels or
  crash while reading native permission metadata.** The affected native and
  web paths have focused regression coverage and were rebuilt into the final
  APK.

## v0.1.12

A permission-fix release, verified on the owner's OnePlus Pad.

### Fixed

- **Granting a runtime permission no longer crashes the release build.** R8 was
  removing the Capacitor permission metadata that TALOS reads when it asks for
  microphone, notifications, contacts, location, camera, calendar or mail
  access. The release now retains that contract, and the real Android artifact
  gate checks the aliases and platform permission strings before publication.
  The grant, denial, permanent-denial and system-settings paths were exercised
  on a OnePlus Pad running Android 16 without an application FATAL.

## v0.1.11

<!-- v0.1.9 and v0.1.10 were tagged but never produced a signed APK: their builds
     failed (packaging, then a stale test delimiter). This is the release that
     ships the work, under a clean version. -->

<!-- v0.1.9 was tagged but never produced a signed APK: its first build failed in
     packaging. This is the release that ships that work, under a clean version. -->

Another crash-fix release, found on the owner's own device.

### Fixed

- **Opening Diagnostics crashed the app.** Every time. The diagnostics screen
  checks whether dictation has microphone access, and that check read a
  permission whose state the phone answered with "nothing" — the same class of
  bug as the OnePlus 13 startup crash in the last release, but this time inside
  the third-party dictation component, on a thread no JavaScript safety net can
  reach.
  - Fixed at the native layer: TALOS now wraps that component with a safe version
    that reports **unknown** instead of falling over. Verified on a real device —
    Diagnostics opens, shows its report, and stays up.

### Changed

- **The local model is no longer thrown away the moment you switch apps.**
  Before, leaving TALOS for a second discarded the model even with memory to
  spare, and coming back paid the full cold-open cost — measured at four seconds
  warm, nearly nine cold, all of it in the loading. TALOS now keeps the model for
  a short grace period and only releases it under real memory pressure, so a
  quick glance at another app doesn't cost you the wait when you return.

- **Long replies from the local model stream more smoothly.** Watching a reply
  arrive used to recopy the whole answer from scratch on every refresh, so the
  longer the reply, the more work each update cost — growing with the square of
  the length. TALOS now passes only the newly written text, keeping long answers
  as light as short ones.

## v0.1.8

A crash-fix release. The headline is a startup crash on the OnePlus 13, found on
the owner's own phone and fixed against it.

### Fixed

- **TALOS crashed on launch on the OnePlus 13.** The app died before it could
  draw anything, every time. The cause was a permission-state read that Android
  is allowed to answer with "nothing" — and on this device it does. TALOS read
  that "nothing" as a value and fell over.
  - It no longer does. A permission whose state cannot be read is now reported as
    **unknown** rather than crashing — because guessing "denied" would be
    inventing a fact, showing an "Allow" button for something perhaps already
    granted, or hiding a feature that is actually there.
  - Verified on the OnePlus 13 itself: zero crashes, launch in 1.3 seconds, the
    screen drawn. Not deduced from an exit code — looked at.

- **The local model wasted its own warm-up.** TALOS remembers the best
  thread setup for each phone and model, so it doesn't re-measure every time. But
  it wasn't noticing when the engine underneath changed — this release ships a
  new build of the local engine, and a setup measured with the old one would have
  been reused with the new. The memory now knows which engine it was measured
  with.

### Changed

- **"Always allow" is back on web search.** It had quietly disappeared: after a
  search, the safety chain would rise to its highest level and drop the "always"
  option — on the one action people use ten times a day. Searching the web is now
  an explicit exception, so the choice you make can hold for next time. The
  question still appears the first time, and still says why.

- **The local engine runs on the right cores.** On Android, the code that pins
  work to specific CPU cores was being compiled out entirely — every thread ran
  everywhere. This release picks up the upstream fix. On the owner's tablet, the
  engine now measurably prefers **six threads over eight**, where eight was not
  only slower but wildly inconsistent — one run in three collapsing to a third of
  its speed.

### Internal

- Android, the native C++ engine and the browser tests now run on every proposed
  change. A whole class of defect — including a native crash and this release's
  OnePlus 13 crash — lived in the layer the old checks never touched.

## v0.1.7

An external engineering review went through the whole codebase and found
twenty-two issues. This release closes thirteen of them, plus one the review had
missed. Every fix below was reproduced with a failing test before it was written,
and the build was installed and used on a real tablet before this went out.

### Fixed

- **A local model could have sent your conversation to a stranger.** TALOS lets
  you point it at a model running on your own machine, over plain HTTP. It
  checked that address carefully — it even refuses host *names*, because a name
  is resolved later and by someone else. But it only checked the **first hop**.
  A server answering `302 Location: https://somewhere-else` would have carried
  your prompt, and the authorization header with it, straight out of the network
  you had allowed.
  - Redirects are now refused outright, on both the streaming path and the native
    bridge, and the boundary cannot be switched off by the code that calls it.
  - The test for this stands up **two real servers** and checks whether the body
    reaches the second one. Before the fix, it did.

- **"I could not check" was being reported as "done".** When an action succeeded
  but the check that would confirm it failed, TALOS kept the success and dropped
  the doubt. For anything that changes the world — sending a message, writing a
  file — that is the wrong half to keep.
  - There are now four outcomes instead of two, and the new one refuses to become
    either neighbour. Calling it a failure is worse than calling it a success: a
    failure is an instruction to try again, and trying again is how the same
    message gets sent twice.

- **The database migration wrote a full copy of your data in the clear.** When an
  older installation moves onto a managed key, TALOS exports everything, writes
  it to disk, destroys the original and imports it back. That intermediate file
  was readable — for a few seconds, data that spends the rest of its life behind
  a PIN was plain text on the filesystem.
  - It is now encrypted, and it is written to a temporary name, read back and
    compared, and only then renamed. The old file is destroyed after that, never
    before.
  - **Journals written by an older version are still readable.** If your app was
    killed mid-migration and you update before reopening it, the new code finds
    the old file and resumes from it. Without that, an update meant to protect
    your data would have destroyed it.

- **Your PIN now protects the key with Argon2id.** The previous protection was
  PBKDF2 at 210,000 iterations, which is no longer what current guidance
  recommends. Existing PINs keep working and are upgraded silently the next time
  you unlock — and if that upgrade fails for any reason, you still get in.
  - The record now states which protection it uses, and that statement is
    authenticated: a record altered to claim weaker protection simply will not
    open.

- **A malformed backup file could freeze the app.** Backup files declare the cost
  of the protection they were written with, and TALOS obeyed that declaration
  without limits. A file claiming four gigabytes of memory would have asked a
  phone for four gigabytes. The test that found this ran for **five minutes**
  before being killed; it now finishes in milliseconds.
  - A file says what it was written with. It does not decide how much work your
    device is willing to do.

- **Any app on your phone could start TALOS's internal profiler.** A diagnostic
  tool, meant for hunting a startup problem, could be triggered from outside with
  a single command. It is now absent from release builds entirely — not disabled,
  absent, verified by reading the compiled bytecode.

- **A crash in the local engine, under the right timing.** Preparing a prompt and
  generating a reply could touch the same piece of memory from two different
  threads, one freeing it while the other read it. Everything that touches the
  engine now runs in a single ordered sequence, and anything that breaks that
  order fails immediately with a message naming both threads instead of crashing
  silently.
  - Calling the engine after closing it now reports a clear error too. Before, it
    handed the closed engine's address back to the native layer.

### New

- **A security policy for the app's own web layer.** TALOS's interface runs in a
  web view that can reach the phone's native features, so an injected script
  there would not steal a session — it would use the device. The app now declares
  what it is allowed to load and execute, and an injected script does not run.
  - The policy is checked by loading the real app in a real browser and asking it
    whether it had to block anything. That test caught a first version of the
    policy that would have prevented **everyone from unlocking their database**.

### Changed

- **The app is 6.4 MB smaller** — 42.6 MB down to 36.2 MB, measured on the same
  build twice. Unused code and resources are now removed at build time.

### Internal

- Android, the C++ engine and the browser tests now run on every proposed change.
  They did not before, and that is how the engine crash reached this codebase.
  - The browser suite turned out to be **completely broken** — all fifty-two
    tests — because a language screen loads late and covers the button the tests
    press. Nobody knew, because nothing ran them.
- Build actions are pinned to exact commits rather than moving tags, the build
  toolchain verifies its own download against a published checksum, and automatic
  updates keep those pins current.

## v0.1.6

### Fixed

- **"Hey TALOS" not answering on a tablet.** Ten attempts in a real room, at
  normal speaking volume, produced **zero** activations — the highest score was
  0.383 against a 0.50 threshold. The wake word now answers **10 out of 10** on
  the same device, in the same room, with the same voice.
  - The cause was not the model, the microphone, the room noise or the volume.
    Each of those was ruled out by measurement: attenuating the audio by 18 dB
    still scored 0.951, and at the room's real 16 dB signal-to-noise ratio the
    model still hit 0.967. It was the build that was installed.
  - The threshold stays at **0.50**, and that is a decision made from data
    rather than instinct. The ten real detections land between **0.544 and
    0.949**; the loudest thing in the room that is not the wake word reaches
    **0.319**. Raising the threshold to 0.60 would lose two detections in ten
    and prevent nothing, because there is nothing to prevent.

### New

- **TALOS no longer asks you to approve something that cannot work.** Before a
  permission card appears, TALOS now checks whether what the action assumes
  actually exists — a contact, a file, an app. If it does not, nothing is asked
  and nothing runs, and TALOS tells you what is missing instead.
  - It answers in **three** states, not two, and the third is the one that
    matters: "I could not tell". A denied contacts permission means TALOS does
    not know whether your contact exists — so it proceeds rather than claiming
    the contact is not there. Treating "I don't know" as "no" is the same
    mistake seen from the other side.

### Internal

- Two diagnostic switches for the wake word, **off by default** and turned on by
  creating a file: one writes the raw audio the model receives, the other swaps
  the microphone source. From now on "it doesn't work on my phone" is settled by
  pulling the bytes and replaying them, rather than by guessing.

## v0.1.5

### New

- **PDFs open inside TALOS.** A document TALOS generates now shows its pages in
  the app — swipe through them, close, and the conversation is still where you
  left it. Until now the card showed the name and the size and tapping it did
  nothing.
  - It renders through Android's own PDF engine, so it adds **no library to the
    app**: 31 bytes to the startup path, against the ~16 MB of native code a
    PDF library would have brought.

### Fixed

- **"Done." said out loud to a task TALOS had just given up on.** When TALOS
  drives the screen for you it ends the run by saying what happened — and it
  said "Done" whether it had finished or abandoned, because those were the same
  outcome internally. They are now two, and there is a third: if TALOS does not
  say which, you are told that too, rather than being told it worked.
- **A pending permission request swallowed the answer.** When TALOS needed your
  approval mid-task, the notice was glued onto the reply and the whole thing was
  drawn inside the notice's box — so the answer lost its formatting and the box
  filled the screen. The answer is now an answer, and the notice is a small chip
  under it.
- **"I have no web search" — said while the capability existed.** With no search
  provider key set, the two web tools are not built at all, so the model could
  not see them and concluded it had none. TALOS now says the search key is
  missing and where to add it, instead of leaving you to conclude it cannot
  search.

### Known limits

- Unchanged from v0.1.4: verified on one device, a OnePlus Pad 3 running Android
  16 with ColorOS.

## v0.1.4

Everything below is one story: TALOS presses "send" for you, and this release is
about it never lying to you about whether it did.

### Fixed

- **TALOS said "the message was sent ✓" and, in the next line, "it was not
  sent".** Both in the same answer, about a message still sitting in the WhatsApp
  input box. Four written rules told it not to, and none of them worked — because
  the sentence was not written after the send. It was written *before* the call,
  as a preamble, and the app glued the preamble and the conclusion together.
  A false opening now disappears when the tool reports it changed nothing. A true
  one stays: if the message really went, the line you already read stays where it
  was.
- **"The accessibility settings are already open" — while WhatsApp was on
  screen.** Measured from the phone's own activity log: TALOS opened them 37
  milliseconds after opening WhatsApp, and WhatsApp went on launching four more
  windows over the next 850 milliseconds and buried them. The sentence was true
  for 37 thousandths of a second. TALOS no longer races: the card carries a
  button, and the screen changes when you tap it.
- **That button used to land on a page where TALOS was not listed.** On
  OPPO/OnePlus phones the downloaded services live one level down, under
  "Downloaded apps", so "find TALOS in the list" pointed at a list without TALOS.
  It now opens the page TALOS is actually on, and falls back to the general list
  everywhere else.
- **Sending a file had the same holes, and one more.** It said "sent" on a single
  check where messages had required three since v0.1.1; it drew no card at all;
  and it told the model to open a settings page, which twice opened
  *notification access* instead — a permission that reads every notification from
  every app, offered for sending one message.
- **"That file is not in your Library" — about a file that was there, twice
  over.** When TALOS could not read the Library it reported an empty one. Not
  being able to look and there being nothing to find are two different answers,
  and only one of them was ever true.
- **Two files with the same name were a dead end.** TALOS correctly asked which
  one you meant, and then could not accept any answer you gave: it matched files
  by name, and two identical names stay identical. Answering "the first one" led
  back to the same question.
- **"Send file X to Y" often never called the send tool at all.** TALOS searched
  your Library, described what was in the files, and stopped — and once claimed,
  with no basis, that it could only send files stored on the phone. Measured
  against the real set of tools: the send tool was chosen 8 times out of 12, and
  for "write to X on WhatsApp attaching Y" it was chosen 0 times out of 3. It is
  now 12 out of 12.

### Changed, for new installs only

These are the values a phone gets when it installs TALOS for the first time.
Nothing moves on a phone that already has the app: a default is what you get
before you choose, and changing it is not permission to change your mind for
you.

- Interface text now starts at **Default** instead of Large. Every larger step
  is still one tap away in Settings, and the phone's own text-size setting keeps
  applying underneath.
- The composer starts as the **compact** bar.
- The app icon **follows the theme** you have on, without being asked.
- Choosing **"Always"** in the one-tap autonomy screen now also turns on "Let
  chats use the Library". Saying yes to everything in one gesture and then
  finding your own Library disconnected reads as a fault, not a choice.

### New

- **A card under the answer says whether it left.** "WhatsApp — NOT sent · screen
  reading is off", in words and not only in colour, with the reason when we know
  it. It is drawn by the app from what the phone reported, so it stands even when
  the sentence next to it says something else.
- **When two files share a name, you pick one with your finger.** The list comes
  from your Library to the screen and each row is a button — no id to retype, no
  number to guess.

### Known limits

- Verified on one device: a OnePlus Pad 3 running Android 16, ColorOS. The
  settings page that contains TALOS is found by asking the phone, with a fallback
  everywhere else — but nobody has seen that fallback on a non-OPPO phone yet.
- Unchanged from v0.1.1: opening an app that is already running resumes it where
  you left it, so a screen task can land inside the wrong screen. TALOS says it
  could not get there rather than claiming it did.

## v0.1.2

### New

- **You can make TALOS your assistant without plugging anything in.** Until now,
  if Android did not show the "become the assistant" dialog, the only way left
  was the ADB bridge — a cable or wireless debugging. And Android never shows
  that dialog: the assistant role is declared non-requestable in AOSP itself, so
  the request opens and closes in 53 milliseconds with nothing on screen.
  Measured on device. TALOS now takes you straight to the system page where you
  pick your assistant, with TALOS in the list. The bridge is still there, but
  last.
- The button that used to promise "one tap and Android asks you" now says what
  actually happens. A prompt nobody will ever see is worse than no promise.

### Fixed

- **Two of the ten permission rows never said whether they were granted.** "Where
  you are" and "Files you choose" showed a dashed circle and no words, while the
  other eight said "Allowed" — so the absence of a word was doing the work of a
  word, on a page whose only job is answering "do you have it or not?". Anyone
  using a screen reader had no way to tell at all.
  - Location is a real permission and the app simply never asked the system
    about it. It does now — and it checks approximate location only, because
    Android 12 lets you grant approximate without precise, and checking both
    would have reported "not granted" to someone who had just granted it.
  - Files has no permission behind it — you grant access by picking the file —
    so the row now says so instead of looking like something you forgot.

### Known limits

- Unchanged from v0.1.1: opening an app that is already running resumes it where
  you left it, so a screen task can land inside the wrong screen. TALOS says it
  could not get there rather than claiming it did.

## v0.1.1

### New

- **The screen is read in the order you see it.** Numbering used to follow the
  accessibility tree, which is the order Android *built* the screen in, not the
  order it is drawn. On three real screens, only 0 of 19, 1 of 18 and 2 of 32
  indices matched what was actually on the glass. "Tap the first item" now
  means the first item from the top.
- **Controls with no text of their own get a name.** An icon-only button used
  to be anonymous, so there was no way to refer to it. It now borrows the first
  text found inside it, with a bounded search. The sticker button in a keyboard
  is addressable; before, it was a blank.
- **Three more ways to act:** long press, set a slider to a value, and open the
  recents screen — six actions in total, up from three.
- **Sliders are recognised by the range they expose,** not by their class name.
  This is why the previous build could describe a volume slider and not move
  it: the control reports itself as neither clickable nor scrollable, so every
  name-based check missed it.
- **Setting a value is checked by reading it back.** If the value did not move,
  TALOS says so — and distinguishes a control that refused, one that moved
  somewhere else, and one that moved partway.
- **First run says more and reads shorter.** The opening story covers eight
  things instead of five, including the three that were true in the README but
  missing from the first screen anyone sees: that TALOS acts inside other apps,
  that "done" is a verified state, and that it hears you with the screen off.
  Each is a line you open if you want it, so the page fits one screen instead
  of being a wall to scroll.

### Fixed

- **"Wi-Fi" and "wifi" did not match.** The hyphen became a space, so the most
  common word on an Android settings screen could not be found by the way
  people actually type it. Same class of miss for "E-mail", "Play Store" and
  "Non disturbare".
- **Automatic saving of generated documents was off, and nothing could turn it
  on.** A migration from a security review switched it off on every install —
  new ones included — while the default next to it still said on. A document
  the model made and you did not save scrolled away with the chat. It is on
  again, and turning it off on purpose now sticks.

### Known limits

- Opening an app that is already running resumes it where you left it, exactly
  as tapping its icon does. So "open Settings and tap the first item" can land
  inside whichever Settings screen was open last. TALOS notices and says it
  could not get there, rather than claiming it did — but it does not yet find
  its own way back to an app's starting screen. Forcing the app to restart
  would fix the navigation and throw away your half-written message with it, so
  it doesn't.

## v0.1.0

First public build. Signed APK, arm64-v8a, Android 8.0 or later, with build
provenance you can verify from the release page.
