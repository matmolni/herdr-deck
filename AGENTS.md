# Working in this repo

Herdr Deck: Stream Deck keys for the coding agents in the Herdr desktop app,
in TypeScript on the official [Stream Deck SDK](https://docs.elgato.com/streamdeck/sdk).
README.md is for users: what the keys do and how to install. Development notes
belong here; the UX spec (states, colours, sizes, gestures) is DESIGN.md.

## Commands

```sh
npm ci
npm run lint && npm run typecheck && npm test   # after every change
npm run build && npm run e2e                    # before calling a change done
E2E_LIVE=1 npm run e2e                          # read-only render of the Herdr running on this machine
```

- `npm run e2e` runs the built bundle against a fake Stream Deck host
  (`scripts/e2e/`) and a sandboxed herdr-core: its own `HC_SESSION` and state
  folder under `.e2e/`, never the real one. Stand-in agents report OSC 7501
  status, the harness writes the labels and layout document the app would and
  answers the window socket itself, then presses keys the way a person would.
  Look at the boards it writes to `e2e-out/` (PNG via `rsvg-convert`). It
  needs `hc`: `HC_BIN`, else `~/.local/bin/hc`, else `PATH`. CI has no `hc`, so
  it runs only locally.
- Live mode (`E2E_LIVE=1`) places and renders keys against the real core and
  window, never pressing anything. Output goes to `e2e-out-live/`.
- `npm run icons` and `npm run docs:images` after changing how keys look: the
  action list images (`<uuid>.sdPlugin/icons/`) and the README pictures
  (`docs/images/`) are drawn by the real renderer.
- `npm run profile` regenerates the bundled profile (`scripts/make-profile.mjs`).
- `npm run validate` after editing the manifest.
- `npm run link` builds, generates the profile and links the plugin folder
  into Stream Deck as a dev install (restart the Stream Deck app the first
  time). `npm run reload` then builds and restarts the running plugin, checking
  that a new process started (`streamdeck restart` does nothing on Stream
  Deck 8). Do not run `link`, `reload` or `restart` without being asked: they
  change the live deck.

## Releasing

Users install from GitHub releases: `HerdrDeck.streamDeckPlugin`, which they
open to install. The README links
`releases/latest/download/HerdrDeck.streamDeckPlugin`, so keep that name.

- Release notes are hand-written in `CHANGELOG.md`, one `## x.y.z` section per
  version: a short summary for users of what they can now do or will notice.
  Not a list of commits; refactors, tests and tooling are left out. Write the
  section first and have it reviewed before tagging.
- The version lives in `package.json`; the manifest carries it as four numbers
  (`2.2.0` → `2.2.0.0`). Never edit either by hand: `npm version x.y.z -m
  "Release %s"` refuses, before changing anything, without a CHANGELOG section;
  otherwise it bumps both, commits and tags `vx.y.z`.
- `git push --follow-tags` publishes: `.github/workflows/release.yml` runs on
  `v*` tags: the version's CHANGELOG section, lint, typecheck, unit tests,
  `npm run pack`, then `gh release create` with the file and those notes. e2e
  is not run there; run it locally before `npm version`. Ask before pushing a
  tag: it publishes a release.
- `npm run pack` builds `dist/HerdrDeck.streamDeckPlugin` locally. It fails if
  the manifest and package versions differ, or in CI if the tag is not
  `v<version>`. `streamdeck pack` leaves out `logs/` and rewrites the source
  manifest, which the script restores.
- The plugin UUID (`com.matmolni.herdrdeck`) must never change: Stream Deck
  ties installed keys and their settings to it.
- The Elgato Marketplace is separate and manual: upload the same file from the
  GitHub release in the Maker Console (maker.elgato.com) with the CHANGELOG
  section as its notes. Elgato reviews each version; there is no upload API.

## How it talks to Herdr

The Herdr desktop app (`herdr-app`) runs on top of **herdr-core** (`hc`). The
plugin needs herdr-core 0.1.21 or later.

- **Status** comes from herdr-core over its socket
  (`$XDG_STATE_HOME/herdr-core/default/default.sock`, by default under
  `~/.local/state`): every terminal's OSC 7501 status (`working`, `idle`,
  `done`, `blocked`, `error`, with `permission` / `question` / `auth` for
  blocked), its turn counter, and the labels the app puts on terminals it
  shows (`herdr.space`, `herdr.tab`, `where`, and `herdr.seen`, the last turn
  the user looked at). Changes stream in through `events.subscribe`; nothing
  polls the agents.
- **Names and order** come from the app's layout document (`herdr-app` in the
  core's doc store): spaces, tabs and panes in the order Herdr shows them.
- **Focus** comes from the app window's socket
  (`~/.config/herdr-app/herdr-app.sock`, `{ "status": {} }`), asked once a
  second. Pressing a key sends `{ "do": "agent.focus", "args": { "terminal":
  "t7" } }`, falling back to the `herdr-app do` CLI if the socket protocol
  changes, and brings the window forward (opening it if it is closed).
- **Space colours** come from the app's `shared.json` (`space.colors`). It is
  not a documented interface, so anything unreadable just means no colours.
- **Sending** uses `terminal.send` / `terminal.keys` on the core, which waits
  for any draft being typed and refuses a blocked agent.

The deck never parses screen text. Refresh timing, states and the rest of the
behaviour are specified in DESIGN.md.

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
- `src/render.ts`, `src/glyphs.ts`, `src/ram.ts` — SVG key images
- `src/layout.ts`, `src/schedule.ts`, `src/keys.ts` — paging, timing, key names
- `com.matmolni.herdrdeck.sdPlugin/` — the plugin folder: manifest, icons,
  property inspectors (`ui/`); `bin/` and `profiles/` are generated
- `scripts/make-profile.mjs` — generates the bundled profile
- `scripts/make-icons.ts`, `scripts/make-docs-images.ts` — action icons and
  README pictures from the renderer
- `scripts/e2e/` — end-to-end harness
- `scripts/release/` — pack, release notes, version sync
- `scripts/reload.mjs` — restarts the linked plugin after a build

## Rules

- Keys: text 16 units and up on the 144 canvas, a word for every
  colour-coded state, saturated state colours (pastels wash out on the
  Stream Deck LCD). See DESIGN.md.
- Keys act on key-down. Only Summary and Scope have a hold (0.5 s), and it
  fires as soon as it is long enough.
- Tests and e2e never touch the real herdr-core or Herdr window outside
  `E2E_LIVE=1`, which is read-only.
- When behaviour changes, update DESIGN.md, the README (in users' terms) and
  the property inspector text in `ui/` together.
