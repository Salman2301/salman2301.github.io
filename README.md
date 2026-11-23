# salman2301.github.io

A terminal portfolio that doubles as a tiling workspace. Live at **[salman2301.github.io](https://salman2301.github.io)**.

Type `help` in the terminal to see every command.

![Terminal portfolio](docs/screenshots/terminal.png)

## Screenshots

| Search everything (⌘K) | Tasks and calendar |
| --- | --- |
| ![Search over tasks, notes, commands and widgets](docs/screenshots/search.png) | ![Repeating tasks next to the month calendar](docs/screenshots/tasks-calendar.png) |

| Notes with links and dates | Keyboard shortcuts (Alt+/) |
| --- | --- |
| ![Live-preview note with task and date chips](docs/screenshots/notes-links.png) | ![The shortcut sheet in a light theme](docs/screenshots/keys.png) |

| Morning Brief template | Markdown notes |
| --- | --- |
| ![Hacker News, pomodoro and tasks](docs/screenshots/morning-brief.png) | ![Notes next to the terminal](docs/screenshots/notes.png) |

| Radio and Spotify, one look | Music panel in the status bar |
| --- | --- |
| ![Radio and Spotify panes drawn in the theme, with favourites](docs/screenshots/music.png) | ![The music panel opened from the status bar](docs/screenshots/music-panel.png) |

| 22 clock faces |
| --- |
| ![The clock's gallery of faces: analog dials, flip, segments, binary, words and more](docs/screenshots/clock-faces.png) |

| Snake Arena | Autocomplete |
| --- | --- |
| ![Snake Arena with a bot about to cut you off](docs/screenshots/arena.png) | ![Floating autocomplete menu](docs/screenshots/autocomplete.png) |

| Space Impact | Bounce | Car Racing | Tetris |
| --- | --- | --- | --- |
| ![Space Impact](docs/screenshots/spaceimpact.png) | ![Bounce](docs/screenshots/bounce.png) | ![Car Racing](docs/screenshots/racing.png) | ![Tetris](docs/screenshots/tetris.png) |

## What's inside

- **Tiling panes**: split, resize (drag or keyboard), maximize, drag a pane header onto another pane to swap them, and turn any pane into any widget from its title menu.
- **Templates**: pick a layout with `Alt+T` or `templates`, or save your own (`template save <name>`). More templates appear automatically as more widgets are added.
- **Widgets**: the terminal, pomodoro (`pomodoro`), tasks (`todo`), Hacker News (`news`), markdown notes (`notes`: Obsidian-style live preview where the line you are on shows its markdown and the rest stays rendered, plus source and reading views; select text for a toolbar that makes bullet, numbered or check lists and folds lines into an accordion; import and export .md) and the arcade.
  - **Tasks** (`todo`): tasks in spaces, sub-tasks, notes on spaces, a note for any task (`≡` or `N` makes one in the notes app, in the task's space, titled after the task and linked to it), a number for every task (`#12`, `todo focus 12`). Type `@` in a task or a note to link the other one, written as `[@task: #123]` or `[@note: Title]`; click a link to jump to it. Dates are written `[@date: 2026-11-28]` and `[@time: 2026-11-28 15:20]` (`@date`, `@time`, `@today`, `@tmrw`, `@monday` … `@sunday`, `@nextweek`, or pick one from a calendar). In a task a date sets its due date (`todo add pay rent @friday` works too); in a note it adds a reminder. The notes preview shows these as chips: tasks with a completed / active marker, dates with "in 3 days"; hover or right-click a chip for details and actions. Reminders show in the status-bar calendar, for all spaces or one, and pop a toast when due.
  - **Spaces** (`space work`, `space all`, or the status bar): group tasks and notes into spaces (Inbox is the default). Each tab is pinned to a space from the status bar (other tabs keep their own): it shows only that space's tasks, notes and reminders, in the space's own theme if it has one. Tasks move between spaces from their row (or `todo mv 12 work`). Rename, theme or delete a space from the same menu. Notes can be dragged to reorder.
  - **Screen time** (`screentime`, `open screentime`): how long you use the site, per day (7 or 30 days), and today by widget, space and hour. Counted only while the page is visible and you are active; kept in this browser.
  - **Kanban** (`kanban`): a widget of its own that shows a space's tasks on a board, a column per tag plus one for tasks with no tag. Drag a card to another column (or use its menu) to swap the tag, `+ add` adds a task with that column's tag, and `+ tag column` adds a tag. It works on the same tasks as the Tasks widget.
  - **Archive**: clearing or deleting a task archives its note instead of deleting it. `archive` in a note's bar does the same by hand; `archived` under the note list shows them, and `restore` brings one back. Archived notes leave the calendar.
  - **Tags**: each space has its own tags to group its tasks (`#outreach`, `#content`). Type `#name` in a task to tag it (a new name joins the space's tags; `#12` is still a task number), or use the `#` menu on a task (`T`). The chips above the task input filter the list, and while one is picked new tasks get that tag. `+` adds a tag; pick a tag and press its `x` to remove it from the space.
  - **Repeating tasks**: `@daily`, `@weekdays`, `@weekly`, `@monthly`, `@yearly`, `@every monday`, `@every mon, wed`, `@every 2 weeks`, each with an optional time (`standup @daily 9:00`, `gym @every mon, wed 6pm`), or the repeat menu under a task's due date. Ticking one moves it to its next time (its sub-tasks open again) instead of finishing it, and the calendar shows the times ahead.
  - **Reminders** (`open reminders`): upcoming reminders grouped as overdue, today, tomorrow, this week and later; add one with `call mom @tmrw`.
  - **Calendar** (`calendar`, `cal week`): year, month, week and day views of your reminders. Pinch (touch or trackpad) or ctrl+scroll to zoom between them with an animated zoom into the spot you pinched; swipe or ←/→ for the next page. Click an hour in the day view to add a reminder there.
  - **Clock** (`clock`): calm by default, just the time and date. 22 faces drawn in your theme: analog dials (minimal, numerals, Roman, station, pilot, diver, chrono, Bauhaus, day and night, arcs, orbit, radar) and digital ones (big digits, flip, seven-segment, dot matrix, binary, words, fuzzy, terminal, progress, nerd). Hover for the face gallery, 12 / 24h and "cities" for world clocks (`clock flip`, `clock faces`, `clock add Asia/Tokyo`). Under the time it lists what is due today (in the tab's space): timed ones in order, the next in the accent colour, past ones dimmed; click one to open it. Analog dials also show a dot at each reminder time for the next twelve hours (the day and night face shows the whole day). "today" in the footer cycles: shown, only on hover (the list floats over the face and the dots fade in while the pointer is over the clock or it has focus), hidden.
  - **Timer** (`timer 5m`, `stopwatch`): stopwatch with laps, and a countdown that still rings when its pane is closed.
  - **Music**: **Radio** (`radio`, `radio list`) has 36 free live stations by genre (FIP, Radio Paradise, NTS, WFMU, jazz, classical, lo-fi, news), and **Spotify** (`spotify <link>`, `spotify lofi`) plays playlists, albums and shows. Both are drawn in your theme with the same controls, keep playing when you switch tabs or close the pane, and only one plays at a time. Star stations and playlists to build a favourites list (`radio fav`, `spotify fav`); next and previous step through the list you chose. The status bar has play / pause (`Alt+P`), and its name opens the full controls for both.
  - **Digital Rain** (`open matrix`) and **Embed** (`embed <url>`) for any page that allows it.
- **Arcade**: Snake, Snake Arena, Tetris, Space Impact, Bounce, Car Racing, Brick Breaker, Byte Runner, Typing Defense, Pairs and Sudoku, with saved high scores (`games`, `play sudoku`). WASD or arrows everywhere, Space pauses and resumes, and touch screens get an on-screen pad. A run counts even if you restart, leave or close it before game over, and high scores only ever go up: `reset --all`, backups and sync never lower them.
  - **Snake Arena** (`play arena`): steer with the mouse or A/D, hold click or W to boost (it costs length), eat to grow, and make other snakes run into you. Nine bots look ahead for bodies and walls, keep to open space, run from bigger snakes and hunt smaller ones by running alongside and cutting in front.
  - **Car Racing**: other cars signal before they change lanes and glide across, never crash into each other, and never line up across all three lanes, so there is always a way through.
- **Search** (`⌘K` / `Ctrl+K`, `Alt+K`, or `search`): one box over tasks, notes, commands, widgets, games, themes, radio stations and spaces. `#` narrows to tasks (`#12` jumps to task 12), `/` to notes, `>` to commands; `theme nord` or `>radio fip` runs the line in a terminal.
- **Backup and sync**: `backup` saves everything (tasks, notes, spaces, settings, layout) to a JSON file and `backup import` loads one, in any browser. `sync folder` keeps the same data in one file, `salman2301-workspace.json`, in a folder you pick; put that folder in iCloud Drive, Dropbox, Google Drive, OneDrive or Syncthing and every computer that picks it shares your data. `sync cloud` keeps the same document on the Worker in [`worker/`](worker/README.md) instead, which also works on phones; `sync share` shows a QR code that adds a phone in one scan. Changes save a few seconds after you make them, newer data loads when you open the site, and if both sides changed you choose with `sync pull` or `sync push`. Folder sync needs Chrome, Edge, Brave or Opera on a computer; the server works anywhere; `sync --help` explains both.
- **Help and feedback**: any command explains itself with `--help` (or `help <command>`). `issue` opens a GitHub issue with your browser and screen size filled in.
- **Installable app**: install it from the browser (or run `install`) for its own window and offline use; reminders become system notifications while it runs in the background.
- **Extras**: 26 themes, including popular VS Code ones (One Dark Pro, GitHub, Night Owl, Monokai Pro, Ayu, Palenight, Cobalt2, Shades of Purple), with a system / dark / light switch in the status bar (`theme system`), share links that recreate a layout (`share`), screensavers in your theme that fill the pane (`screensaver matrix|stars|pipes|bounce`, `Alt+S`, or after idle minutes), `hack` (a fake breach in the terminal that ends in digital rain over the pane), a tmux-style status bar, tab completion with inline suggestions, command chaining with `&&`.

Everything is saved in your browser's local storage. Nothing is sent to a server: `sync folder` writes to a folder on your own computer, and `sync cloud` writes only to the Worker you deploy yourself.

## Themes

![The same workspace in six themes](docs/screenshots/themes.png)

26 themes, each built from five colours that every widget, game, screensaver and even the favicon use. Nothing has its own colours, so everything always matches.

| Dark | Light |
| --- | --- |
| `default-dark`, `tokyo-night`, `catppuccin-mocha`, `nord`, `atom-dark`, `dracula-dark`, `gruvbox-dark`, `material-dark`, `monokai-dark`, `solarized-dark`, `matrix`, `synthwave`, `one-dark-pro`, `github-dark`, `night-owl`, `monokai-pro`, `ayu-dark`, `palenight`, `cobalt2`, `shades-of-purple` | `default-light`, `atom-light`, `gruvbox-light`, `solarized-light`, `github-light`, `ayu-light` |

- **Pick one**: the theme menu in the status bar, `theme` (a clickable list with swatches), `theme <name>`, `Alt+Y` for the next one, or `Alt+Shift+Y` for a random one.
- **System, dark or light**: the sun/moon button in the status bar, or `theme system|dark|light`. You keep one favourite dark theme and one light theme, and `system` switches between them with your OS.
- **A theme per space**: in a tab pinned to a space, the theme keys and pickers set that space's own theme (the Work space can be `tokyo-night` while Home stays `gruvbox-light`). Under "all spaces" they change your normal theme.
- **Favicon**: the tab icon is redrawn in the current theme.

## Keyboard shortcuts

`Alt+/` (or `keys`) shows all of these in the app, with a filter. On macOS, `Alt` is `⌥ Option` and `Mod` is `⌘`; elsewhere `Mod` is `Ctrl`.

**Anywhere**

| Keys | Action |
| --- | --- |
| `Mod+K` or `Alt+K` | search tasks, notes, commands, widgets, themes, stations |
| `Alt+/` | the shortcut sheet |
| `Alt+1` … `Alt+9` | focus pane 1 to 9 |
| `Alt+←↑↓→` | focus the pane in that direction |
| `Alt+Enter` or `Alt+\` | split right with a terminal |
| `Alt+-` | split down with a terminal |
| `Alt+W` | close the focused pane (the last pane closes its tab, never the last tab) |
| `Alt+M` or `Alt+F` | maximize or restore the focused pane |
| `Alt+N` | new tab |
| `Alt+[` / `Alt+]` | previous / next tab |
| `Alt+T` | templates |
| `Alt+Y` / `Alt+Shift+Y` | next / random theme (in a space: the space's theme) |
| `Alt+P` | play / pause the music (radio or Spotify, whichever you used last) |
| `Alt+.` / `Alt+,` | next / previous station or playlist |
| `Alt+S` | screensaver (any key returns) |

**Terminal**

| Keys | Action |
| --- | --- |
| `Tab` | complete the command or argument |
| `↑` / `↓` | command history |
| `Ctrl+C` / `Ctrl+L` / `Ctrl+U` | stop the command / clear the screen / clear the line |
| `&&` | chain commands: `theme nord && clear` |
| `<command> --help` | explain any command (`help <command>` too) |

**Tasks** (with a task row focused)

| Keys | Action |
| --- | --- |
| `↑` / `↓` | move between tasks (`↓` from the input too) |
| `Space` | done / not done (a repeating task moves to its next time) |
| `Enter` | rename |
| `Delete` or `Backspace` | delete the task and its sub-tasks |
| `S` / `N` | add a sub-task / open its note in the notes app |
| `F` | focus on it: starts the pomodoro (again to stop) |
| `M` | move it to another space |
| `T` | tag or untag it |

**Links, dates, reminders and repeats** (in task fields and notes)

| Type | Does |
| --- | --- |
| `@` | link a note (from a task) or a task (from a note) |
| `@time` / `@date` | insert the current time or today's date |
| `@today`, `@tmrw`, `@monday` … `@sunday`, `@nextweek` | a reminder date; in a task it sets the due date |
| `@daily`, `@weekdays`, `@weekly`, `@monthly`, `@yearly`, `@every mon, wed`, `@every 2 weeks` (plus a time: `@daily 9:00`) | a repeating task |
| `@pick` | in a note: pick a date (and time) from a calendar |

**Notes** (live preview: the line you are on shows its markdown)

| Keys | Action |
| --- | --- |
| select text | a toolbar: bullet / numbered / check list, accordion |
| `Mod+Shift+8` / `7` / `9` | bullet / numbered / check list (again to undo) |
| `Mod+B` / `Mod+I` | bold / italic |
| `Mod+Z` / `Mod+Shift+Z` | undo / redo |
| `Mod+S` | save now |
| hover or right-click a chip | task or date details and actions (`Shift+F10` from the keyboard) |

**Calendar** (focused): pinch or `Ctrl`+scroll zooms between year, month, week and day; `+` / `-` zoom; `Y` `M` `W` `D` pick a view; `←` / `→` or swipe for the next page; `T` for today.

**Clock** (focused): `F` face gallery, `]` / `[` next / previous face, `H` 12h / 24h. **Games**: WASD or arrows move, `Space` pauses.

**On a phone**: swipe left or right between panes, tap the chips in the bottom bar, and use **+** for everything the `Alt` keys do; see [On a phone](#on-a-phone).

## Advanced setup

### Install it as an app

Run `install`, or use the install icon in the address bar (Chrome, Edge), **File > Add to Dock** (Safari on a Mac), or **Share > Add to Home Screen** (iPhone, iPad). The app gets its own window, opens offline (every file is cached the first time you visit), and reminders show as system notifications while it is open in the background. After an update you get a "new version" note; reload to use it.

### On a phone

Below 720px wide the workspace switches to a phone layout:

- **One pane per screen.** Swipe left or right to move between panes, or tap a pane's chip in the bar at the bottom. Each pane scrolls its own content; the page itself never scrolls.
- **+** opens a sheet with every widget, and the actions that are `Alt` shortcuts on a computer (templates, new terminal, close pane, new tab, themes, music, screensaver, install, backup).
- **Search** is the magnifier next to it.
- **Typing**: the layout shrinks to the part of the screen above the keyboard and the bottom bars step aside, so the prompt or field you are in stays visible. Fields are never focused on their own, so swiping does not pop the keyboard up.
- **Terminal key row**: `tab`, `↑`, `↓`, `→`, `esc`, `^C`, `^L` and `^U` sit under the prompt, since phone keyboards do not have them.
- Games keep their on-screen pad, and the calendar keeps pinch to zoom and its own swipe for the next page (swipe on the pane's title bar or use the chips to change pane there).

### Sync between computers and phones

Everything lives in your browser. To use the same tasks, notes and settings on another device, pick one of two ways:

**The sync server (works on phones too).** The Worker in [`worker/`](worker/README.md) holds one copy for all your devices:

1. Run `sync cloud` on the device whose data you want to keep. The first time, the browser makes its own token, which opens a new workspace on the server that only this token can read.
2. Run `sync share` and scan the QR code with your phone's camera. It opens the site and joins the same workspace: a phone with nothing of its own takes the shared copy straight away, and one with its own tasks asks first. On another computer, open the link (`copy link` under the code) the same way. On iPhone and iPad, an app added to the home screen keeps its own data, apart from Safari, so scanning syncs Safari only: add the site to the home screen, open it, and run `sync join` with the copied link (with no link it reads the clipboard).

`sync cloud <address> <token>` still works for a token you already have, such as the `SYNC_TOKEN` you set on the Worker. The token rides in the link's `#` part, which browsers never send to a server, and the site takes it out of the address bar as soon as it is read. Anyone with the code can read and change your workspace, so show it only to your own devices.

**A folder (computers only).** Run `sync folder` and pick a folder a sync app shares — iCloud Drive, Dropbox, Google Drive, OneDrive or Syncthing. On the other computer, run `sync folder` and pick the same folder.

Either way the data is one document, `salman2301-workspace.json`. Changes are written a few seconds after you make them, and newer data loads when you open the site or come back to it. If both sides changed, nothing is overwritten: run `sync pull` to use the other copy or `sync push` to keep this one. `sync` shows the status (`sync cloud` shows the server revision), `sync auto off` makes it manual, and `sync off` stops. If the browser asks again on a later visit, click **⟳ sync folder** in the status bar. Folder sync needs Chrome, Edge, Brave or Opera on a computer; the server also works in Safari and on phones. `sync --help` explains it all.

### Let an AI agent use it (WebMCP)

The page offers what it holds as [WebMCP](https://webmachinelearning.github.io/webmcp/) tools, so an AI agent built into the browser can read and change it: "what is on today", "turn this plan into tasks", "tick eggs off my groceries note", "start 50 minutes on #12 with some jazz".

| group | tools |
| --- | --- |
| everything | `get_overview` (start here: today, overdue, timer, music, panes), `search`, `get_stats`, `export_backup`, `undo_delete` |
| tasks | `list_tasks`, `get_task`, `add_task`, `add_tasks` (many at once, with sub-tasks), `update_task`, `complete_task`, `focus_task`, `delete_task`, `clear_done_tasks` |
| notes | `list_notes`, `read_note`, `create_note`, `update_note` (replace, append, prepend, move, pin), `edit_note` (find and replace a passage), `delete_note` |
| spaces | `list_spaces`, `add_space`, `rename_space`, `set_space_tags`, `delete_space`, `show_space` |
| calendar | `list_reminders` |
| focus | `control_pomodoro` (status, start, pause, reset, skip, minutes, task) |
| music | `control_music` (status, play, pause, next, previous, station, volume), `list_stations` |
| the page | `get_workspace`, `open_pane`, `close_pane`, `apply_layout`, `open_tab`, `set_theme`, `show`, `run_command` (any terminal command) |

- They act on the open page, so the panes update as the agent works. Nothing is sent to a server.
- Deletes can be undone: `undo_delete` puts back the last task, note, space or cleared tasks, until the page is reloaded.
- `mcp` in the terminal says whether it is on and lists the tools; `mcp log` shows what an agent did.
- It needs a browser with WebMCP (`document.modelContext`). In Chrome it may still need switching on: search for WebMCP in `chrome://flags`. In a browser without it, nothing happens.
- A browser will not start music for an agent until you have clicked the page once.

### Local MCP server (Claude Code and other MCP clients)

The server in `mcp/` lets an MCP client read and change your tasks, notes, spaces and reminders in the same data the site syncs. Either turn on `sync folder` and point it at the folder, or give it the cloud server (replace `<repo>`, `<sync folder>`, `<address>` and `<token>`):

```sh
claude mcp add s2301 -- node <repo>/mcp/server.mjs --file <sync folder>
claude mcp add s2301 -- node <repo>/mcp/server.mjs --cloud <address> --token <token>
```

Or serve it over HTTP on your computer:

```sh
node <repo>/mcp/server.mjs --file <sync folder> --http --port 8787
node <repo>/mcp/server.mjs --cloud <address> --token <token> --http --port 8787
```

Any client that starts a server from a command works the same way. Where it asks for a JSON file with an `mcpServers` entry:

```json
{
  "mcpServers": {
    "s2301": {
      "command": "node",
      "args": ["<repo>/mcp/server.mjs", "--file", "<sync folder>"]
    }
  }
}
```

The address is `http://127.0.0.1:8787/mcp`. `--file` also takes the `salman2301-workspace.json` file itself. `--cloud` reads the token from `--token` or `SYNC_TOKEN`. `--read-only` offers only the tools that read. `node <repo>/mcp/server.mjs --help` lists the options.

| group | tools |
| --- | --- |
| everything | `get_overview` (start here), `search`, `get_stats`, `export_backup`, `undo_delete` |
| tasks | `list_tasks`, `get_task`, `add_task`, `add_tasks`, `update_task`, `complete_task`, `focus_task`, `delete_task`, `clear_done_tasks` |
| notes | `list_notes`, `read_note`, `create_note`, `update_note`, `edit_note`, `delete_note` |
| spaces | `list_spaces`, `add_space`, `rename_space`, `set_space_tags`, `delete_space` |
| calendar | `list_reminders` |

- The server reads the file, makes the change, and writes it back. The site loads the change when you come back to its tab, unless it has unsaved changes of its own; then `sync pull` or `sync push` decides.
- With `--file`, nothing leaves your computer; with `--cloud`, it talks only to the sync server you name. Over HTTP it listens on `127.0.0.1` only and refuses requests from web pages (any non-local `Origin`).
- Undo (`undo_delete`) lasts until the server stops.

### Backups

`backup` saves everything to a JSON file and `backup import` loads one (it asks first). This works in every browser, so it is also how you move data to Safari, Firefox or a phone. High scores are never lowered by a restore.

### Spaces and tabs

Spaces group tasks, notes and reminders (`space new Work`, `space Work`, or the status bar). Each tab is pinned to its own space, so one tab can show Work in `tokyo-night` while another shows everything. Tabs: `Alt+N`, `tab rename <name>`, `tab go 2`.

### Layouts and templates

`Alt+T` or `templates` picks a layout. Arrange panes the way you like (split, resize, drag a pane header onto another to swap them), then `template save <name>`; `template list` and `template delete <name>` manage them. `share` copies a link that rebuilds the current layout anywhere.

### Small settings

| Command | Does |
| --- | --- |
| `screensaver idle 10` / `screensaver idle off` | start a screensaver after 10 idle minutes, or never |
| `screensaver matrix` | show a screensaver now and use it when idle (`stars`, `pipes`, `bounce`, `random`) |
| `sound on` / `sound off` | sound effects and reminder chimes |
| `clock add tokyo` | a world clock (a city or a zone like `Asia/Tokyo`) |
| `clock faces`, `clock diver` | list the clock faces; wear one by name |
| `pomodoro 50/10/20` | focus / short break / long break minutes |
| `radio fip` | tune in to a station; the status-bar player remembers it |
| `radio fav`, `radio favs` | star the current station; list your favourites and step through them |
| `spotify lofi`, `spotify fav` | play a preset or a link; star what is loaded |
| `reset` / `reset --all` | the classic layout / clear everything (high scores stay) |
| `issue` | report a problem on GitHub, with your browser filled in |

## Architecture

Three deployables share one data format: the workspace document (`salman2301-workspace.json`, format `salman2301-workspace` v1), a JSON snapshot of the app's `localStorage` keys.

```mermaid
flowchart LR
  subgraph Browser["Browser / installed PWA"]
    UI["Svelte app<br/>src/"] <--> LS[("localStorage<br/>s2301:*")]
    SW["Service worker<br/>sw/"] -. offline cache .- UI
    UI -- WebMCP tools --> Agent1["In-browser agent"]
  end
  UI <-- "sync folder<br/>(File System Access)" --> File[("salman2301-workspace.json<br/>in a synced folder")]
  UI <-- "sync cloud<br/>GET/PUT /v1/workspace<br/>Bearer token" --> Worker["Cloudflare Worker<br/>worker/"]
  Worker <--> D1[("D1: workspace + revisions<br/>worker/migrations")]
  MCP["MCP server<br/>mcp/server.mjs"] -- "--file" --> File
  MCP -- "--cloud" --> Worker
  Agent2["Claude Code / any MCP client"] -- "stdio or HTTP on 127.0.0.1" --> MCP
```

- **Frontend (`src/`, Svelte 3 + TypeScript, Vite).** A tiling pane tree. Widgets, games, commands and overlays register themselves through `import.meta.glob` in `src/lib/core/registry.ts`, so features never edit a central list. All state lives in `localStorage` under an `s2301:` prefix (`src/lib/core/storage.ts`). The same task and note logic is exposed as WebMCP tools (`src/lib/core/agent-tools.ts`, `webmcp.ts`).
- **Service worker (`sw/service-worker.js`).** Built only by `yarn build`: a Vite plugin in `vite.config.ts` stamps a version and the full list of built files into it and emits `/sw.js`. The page is network-first, hashed assets cache-first, and third-party streams and embeds bypass it.
- **Sync Worker (`worker/`, Cloudflare Workers + D1).** Stores the workspace document as-is and never merges it. Every `PUT` is compare-and-set on `baseRev`: a stale write gets `409` with the winning copy, and the user picks `sync pull` or `sync push`. The last 30 revisions are kept. The schema is in `worker/migrations/` (applied with `wrangler d1 migrations apply`).
- **Auth and phone pairing.** There are two kinds of bearer token. `SYNC_TOKEN` is a Wrangler secret that opens the `default` workspace and is compared in constant time. A browser can also mint its own token (`s2301_` plus 32 random bytes); each one opens its own workspace, keyed by the token's SHA-256, so the token itself is never stored. `MAX_WORKSPACES` caps how many exist. `sync share` shows a QR code of a site link with `#sync=<token>`. The fragment never reaches a server, and the page strips it from the address bar once read. Tokens sit under `sync:` keys, which backups skip.
- **MCP server (`mcp/`, Node; its only dependency is esbuild, which Vite already brings).** On start it bundles the site's own tool code (`src/lib/core/agent-tools.ts`) with esbuild, swapping browser-only modules for Node stand-ins (`mcp/storage.ts`, `mcp/stubs.ts`). Agents therefore run exactly the logic the UI runs. Each tool call loads the document (from the file, or from the Worker at its current revision), applies the change, and writes it back. In cloud mode, a `409` retries the call on the fresh copy, up to three times.

## Development

Needs Node 20+ and Yarn 1 (`npx yarn@1` works if your global yarn is newer).

```sh
yarn install
yarn dev        # dev server on http://localhost:5173
yarn run check  # svelte-check + TypeScript
yarn build      # production build (with the service worker) into dist/
yarn serve      # preview dist/
```

### Tests

```sh
npm --prefix worker install   # once: wrangler for the Worker tests
yarn test                     # everything below
npm --prefix worker run check # Worker types + tsc
npm --prefix worker test      # Worker API tests: wrangler dev on a throwaway local D1
yarn test:mcp                 # MCP server over stdio on a temp file, then --cloud against a local Worker
```

None of these touch the deployed Worker or its database. CI (`.github/workflows/ci.yml`) runs the type check, the build and all of the above on every pull request and every push to `master`.

The `mcp/test/browser-*.mjs` scripts are end-to-end checks that drive headless Chrome over CDP against `yarn serve --port 4317`, with a local Worker on 8899 for the cloud ones. Each file explains how to run it. They are not in CI, because they expect Chrome at its macOS path.

### Run the sync Worker and MCP server locally

```sh
cp worker/.dev.vars.example worker/.dev.vars   # set SYNC_TOKEN to anything
npm --prefix worker run db:local               # apply migrations to the local D1
yarn cloud                                     # wrangler dev on http://127.0.0.1:8787
```

In the site: `sync cloud http://127.0.0.1:8787 <token>`. For an agent, run `node mcp/server.mjs --cloud http://127.0.0.1:8787 --token <token>`, or `--file <folder>` to use a sync folder instead (`--http --port 8788` to serve it over HTTP; the Worker already uses 8787). [`worker/README.md`](worker/README.md) has the full API.

### Deploy

- **Site:** push to `master`. `.github/workflows/deploy.yml` builds and publishes `dist/` to the `gh-pages` branch, which GitHub Pages serves.
- **Worker:** deployed separately and by hand: `npm --prefix worker run db:remote` (migrations), then `yarn cloud:deploy`. `SYNC_TOKEN` is set once with `npx wrangler secret put SYNC_TOKEN` and never lives in the repo. A push to `master` does not deploy the Worker.

### Run your own copy

1. Fork this repository and rename it to `<your-user>.github.io` (the site is built for the root of a domain).
2. In the fork's **Settings > Pages**, serve from the `gh-pages` branch.
3. Push to `master`: the `Deploy to GitHub Pages` workflow builds and publishes it.
4. Make it yours: the about-me text is in `src/lib/terminal/output/Whoami.svelte`, the prompt name in `src/lib/terminal/context.ts`, and themes in `src/lib/core/theme.ts` (five colours each: background, panel, accent, muted text, text).

The service worker is only built for production (`yarn build`); `yarn dev` runs without it.

### Adding things

Features are discovered automatically. You never edit a central list.

| Add a... | Create | Export |
| --- | --- | --- |
| widget | `src/lib/widgets/<id>/index.ts` | `WidgetDef` |
| game | `src/lib/games/<id>/index.ts` | `GameDef` (hosted by `GameShell`) |
| command | `src/lib/commands/<name>.ts` | `CommandDef` or `CommandDef[]` |
| overlay | `src/lib/overlays/<id>/index.ts` | `OverlayDef` |
| template | `src/lib/core/templates.ts` | `TemplateDef` |

The contracts are documented in `src/lib/core/types.ts`.
