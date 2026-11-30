# Herdr Deck

Your [Herdr](https://herdr.dev) coding agents on Stream Deck keys: which ones
are blocked, erroring, working, busy with sub-agents, or done with a turn you
have not looked at yet. Press a key to jump to that agent.

TypeScript on the official [Stream Deck SDK](https://docs.elgato.com/streamdeck/sdk).
Apache-2.0. Not an official Herdr or Elgato product.

This is a fork of [Resilient-Software/herdr-opendeck](https://github.com/Resilient-Software/herdr-opendeck),
rebuilt for the current Herdr architecture: the **Herdr desktop app** (`herdr-app`)
on top of **herdr-core** (`hc`). The upstream plugin talks to the legacy
`herdr` TUI server and does not see agents in the new app.

## How it works

- **Status** comes from herdr-core over its socket
  (`~/.local/state/herdr-core/default/default.sock`): every terminal's OSC 7501
  status (`working`, `idle`, `done`, `blocked`, `error`, with `permission` /
  `question` / `auth` for blocked), its turn counter, and the labels the app
  puts on terminals it shows (`herdr.space`, `herdr.tab`, `where`, and
  `herdr.seen`, the last turn you looked at). Changes stream in through
  `events.subscribe`; nothing polls the agents.
- **Names and order** come from the app's layout document (`herdr-app` in the
  core's doc store): spaces, tabs and panes in the order Herdr shows them.
- **Focus** comes from the app window's socket
  (`~/.config/herdr-app/herdr-app.sock`, `{ "status": {} }`), asked once a second.
  Pressing a key sends `{ "do": "agent.focus", "args": { "terminal": "t7" } }`,
  falling back to the `herdr-app do` CLI if the socket protocol changes, and
  brings the window forward (opening it if it is closed).
- **Sending** uses `terminal.send` / `terminal.keys` on the core, which waits
  for any draft you are typing and refuses a blocked agent.

Tiles stay live while the window is closed; only focus is unknown then.

## Actions

| Action | What it does |
|---|---|
| Herdr Agent | One live agent per key, in Herdr's order; press to show it. Extra agents page with ← / → |
| Agent Summary | Counts agents by state as a ring (or a list); press opens the Herdr Deck profile; **hold** jumps to the most urgent agent (blocked, error, unseen) |
| Scope | Press: next space. **Hold**: the agent keys become a picker of spaces in their Herdr colours; press one to filter, press Scope for all (kept across restarts) |
| Open Herdr Deck | Switches to the bundled Herdr Deck profile (the ram icon) |
| Back | Returns to whichever profile you opened the deck from |
| New Herdr Space | Creates a space and shows it |
| Slash Command, Send Text, Send Keys, Cycle | Send to the focused agent or a pinned one |
| New Tab | Opens a tab in the target agent's space and folder (or one you choose) |

Colours: red blocked, peach error, yellow working, blue idle but sub-agents
still working, teal finished and not yet seen, plain idle. The footer always
names the state in words. The agent Herdr shows turns light grey with its
state colour as a bar behind that word, but only while Herdr is the app in front.

## The bundled profile and the Back key

The plugin ships a **Herdr Deck** profile for the 15-key Stream Deck
(a utility row of Back · Summary · Scope · Interrupt (`esc`) · New Tab, then the
agents on the two rows below). Stream Deck offers to install
it with the plugin.

A plugin can switch to its own bundled profiles, and calling
`switchToProfile(device)` with no profile returns to *the previously active
one*. That is what Back does, so you can enter the deck from any
other profile and Back returns there. To enter it, put **Open Herdr Deck** on any
of your own profiles, or press an **Agent Summary**.

## Install

Download **[HerdrDeck.streamDeckPlugin](https://github.com/matmolni/herdr-deck/releases/latest/download/HerdrDeck.streamDeckPlugin)**
from the latest release and open it; Stream Deck installs the plugin and offers
the bundled profile. Opening a newer file updates it in place, keeping your keys.

## Requirements

- Herdr desktop app with herdr-core 0.1.21+ (`hc`); macOS
- Elgato Stream Deck 7.1+
- To build from source: Node.js 24+ and npm

## Development

```sh
npm ci
npm run lint && npm run typecheck && npm test
npm run build && npm run e2e          # sandbox core + fake window, presses keys
E2E_LIVE=1 npm run e2e                # read-only render of the Herdr running on this machine
npm run icons                         # redraw the default key images from the renderer
```

To run your build on a real Stream Deck:

```sh
npm run link      # once: build, generate the profile, link the plugin folder; then restart Stream Deck
npm run reload    # after a change: build, then restart the running plugin
```

The sandbox e2e starts its own herdr-core (separate `HC_SESSION` and state
folder under `.e2e/`, never your real one), runs stand-in agents that report
OSC 7501 status, writes the labels and layout document the app would, and
answers the window socket itself. Boards (PNG via `rsvg-convert`) land in
`e2e-out/`. It needs `hc` (`HC_BIN`, else `~/.local/bin/hc`, else `PATH`),
so CI skips it: run it before releasing.

| Command | What it does |
|---|---|
| `npm run validate` | `streamdeck validate` the plugin folder |
| `npm run pack` | Build, generate the profile, validate and pack `dist/HerdrDeck.streamDeckPlugin` |
| `npm version x.y.z -m "Release %s"` | Release: needs a `CHANGELOG.md` section, sets the version in package.json and the manifest, commits and tags; `git push --follow-tags` publishes |

## Releasing

People install from a GitHub release, so the plugin UUID
(`com.matmolni.herdrdeck`) never changes: keys keep their settings across
updates only while it stays the same.

- **One version.** `package.json` holds it; the manifest carries it as four
  numbers (`2.2.0` → `2.2.0.0`). Never edit either by hand.
- **Notes first.** Each release has a hand-written `## x.y.z` section in
  `CHANGELOG.md`: what users can now do or will notice, not a list of
  commits. It becomes the release notes.
- **`npm version x.y.z -m "Release %s"`** refuses, before changing anything,
  when that section is missing; otherwise it bumps `package.json`, copies the
  version into the manifest, commits and tags `vx.y.z`.
- **`git push --follow-tags`** publishes. `.github/workflows/release.yml` runs
  on `v*` tags: lint, typecheck and unit tests, then `npm run pack`, then a
  GitHub release with the file and the notes. The file is always built by CI
  from the tagged commit.
- **`npm run pack`** makes the same file locally to try before tagging. It
  fails when the manifest and package versions differ, or in CI when the tag
  is not `v<version>`.

`streamdeck pack` rewrites the source manifest; `npm run pack` puts the
original back. It leaves out `logs/`, so a linked dev folder packs as is.

**Elgato Marketplace** is separate and manual: upload the same
`.streamDeckPlugin` from the GitHub release in the Maker Console
(maker.elgato.com) with the CHANGELOG section as its notes. Elgato reviews each
version; there is no upload API.

## Layout

- `src/plugin.ts` — entry point; registers actions, restores the scope
- `src/controller.ts` — refresh loop and key coordination: slots, paging,
  scope, summary, navigation, control key presses, repaints
- `src/bridge.ts` — everything asked of Herdr; git repository/branch lookup
- `src/hc.ts` — herdr-core JSON-RPC client and event stream
- `src/app.ts` — Herdr window socket client with CLI fallback
- `src/model.ts` — joins terminals, layout document and focus into a snapshot
- `src/state.ts` — agent states, counts, attention order, scope, targets
- `src/controls.ts` — control key faces and presses
- `src/render.ts`, `src/glyphs.ts` — SVG key images
- `src/layout.ts`, `src/schedule.ts`, `src/keys.ts` — paging, timing, key names
- `scripts/make-profile.mjs` — generates the bundled profile
- `scripts/make-icons.ts` — renders the default key images in `com.matmolni.herdrdeck.sdPlugin/icons/`
- `scripts/release/` — pack, release notes, version sync (see Releasing)
- `scripts/reload.mjs` — restarts the linked plugin after a build
- `scripts/e2e/` — end-to-end harness

## License

Apache-2.0. See [LICENSE](LICENSE).
