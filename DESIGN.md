# Herdr Deck UX

## Product stance

A live physical index of your Herdr **agents** first, a small set of agent
controls second.

- **The agent grid needs no setup.** Placing the Herdr Agent action on keys is
  the whole configuration: every such key becomes a live agent tile.
- **One tile per agent, not per space.** In the Herdr app a space holds many
  tabs, each usually one agent; a per-space tile would hide exactly the
  information that matters (which agent needs you).
- **Control keys are opt-in** and configured in the property inspector. A
  control key always shows on its face where a press will go.
- **Keys act on key-down**, like Stream Deck's own actions. Only Summary and
  Scope have a second gesture, a hold (0.5 s). A Summary tap opens the Herdr
  Deck profile, so a Summary on any profile is both a status light and the way
  in; its hold jumps to the agent that needs you. Scope's hold opens its picker. Those two act as a tap on a key-up before 0.5 s, and
  the hold fires the moment 0.5 s passes while still held, without waiting
  for release (the release is then ignored). No animation while holding.
- **Legible on a 72-pixel MK.2 key first.** Text is 16 px and up (most 18 px or more) on the
  144-unit canvas (names up to 34 px); anything that does not earn its space
  (branch, summary footer, status on the Open key) is left off.

## Sources of truth

| What | From | How |
|---|---|---|
| Status, turn, title, folder, labels | herdr-core | `terminal.list`, kept fresh by `events.subscribe` |
| Space and tab names, order | the app's layout document | `doc.get { name: "herdr-app" }` |
| What the window shows | the app window | `{ "status": {} }` on `herdr-app.sock`, once a second |
| Showing an agent | the app window | `{ "do": "agent.focus", "args": { "terminal" } }`, CLI fallback |
| Typing into an agent | herdr-core | `terminal.send`, `terminal.keys` |

The deck never parses screen text. A terminal is an **agent** when it is shown
in a pane (`herdr.tab` label) and reports an OSC 7501 status; plain shells get no
tile. Sub-agents (child terminals without a pane) are counted under their
parent.

Events only trigger a refresh (75 ms coalesce, at most one per 300 ms); the
snapshot stays authoritative. `size` events and foreground changes that keep the
same folder are dropped. Without the stream the deck polls once a second and
retries the subscription with backoff (1 s doubling to 15 s); with it, a full
refresh every 5 s reconciles.

## Agent states

Each agent is in exactly one state, first match wins:

| State | Rule | Background | Footer |
|---|---|---|---|
| blocked | status `blocked` | red `#FF0033` | `PERMISSION` / `QUESTION` / `AUTH`, else `BLOCKED` |
| error | status `error` | peach `#FF6A00` | `ERROR` |
| working | status `working` | yellow `#FFD000` | `WORKING` (with `40%` when reported) |
| busy | idle, but a sub-agent still works | blue `#0080FF` | robot pictogram and count |
| unseen | `turn > herdr.seen` | teal `#00E5C8` | `DONE · NEW` |
| idle | anything else | plain `#1E1E2E` | the status word |

The agent the window shows turns light grey `#D4D6DC`, and its state moves to
a full-width bar behind the footer word in the state's colour, so a selected
agent that blocks, errors or works still says so. Idle and seen agents have no
colour of their own, so they get no bar: plain grey selected, plain dark not.
This only applies while Herdr is the app in front (`lsappinfo`, once a second
with the focus check, about 10 ms); in any other app every key shows just its
state. When that cannot be told, Herdr counts as in front.

## Tile anatomy

- **Corner:** the space name, 18 px small caps.
- **Centre:** the tab name (numbered when one tab holds several agents), as
  large as fits: 34 px up to 7 characters, 28 px up to 9, 23 px up to 11;
  longer names wrap at a dash, space or dot onto two 24 px lines
  (`user-` / `management`), and only then are cut.
- **Below:** the agent's window title (its session name, spinner glyphs
  stripped), else the repository, 18 px. No branch.
- **Footer:** the state word in 19 px bold, or `FOCUSING…` / `FAILED` after a press.

## Agent Summary

Counts agents in scope by state: a ring filling the key with the total in its
hole, or a list of the non-zero states (swatch, count, word). No footer; the
colours carry it. Press feedback (`FOCUSING…`, `ALL CLEAR`) and the reason for
missing counts (`CONNECTING`, `OFFLINE`) show in the centre.

**Press** opens the Herdr Deck profile.
**Hold** shows the agent that needs you most: blocked, then error, then unseen,
each in Herdr's order, skipping the one already shown; `ALL CLEAR` when none.
Ring or list is chosen in the property inspector.

## Scope

One plugin-wide filter, saved in global settings: all agents, or one space's.
Agent tiles and summaries follow it; control key targets do not.

- **Press** Scope: the next space that has agents, then all again.
- **Hold** Scope: the agent keys become the picker, one key per space with
  agents, each filled with the space's colour (black or white text, whichever
  contrasts more; dark with white text for a space without a colour), its agent
  count and how many need you. The scope in force has an inset ring. Pressing a
  space applies it; pressing Scope goes back to all. It closes by itself after
  20 s without a press. Without agent keys, a hold just cycles.
- The Scope key is filled with the chosen space's colour; ALL is dark with white text.

### Space colours

Herdr keeps each space's colour in the app's `shared.json` (`space.colors`:
space id → `ansi1`…`ansi6` or a picked `#rrggbb`), resolved with the same table
its space list uses. It is not a documented interface, so anything unreadable
just means no colours. While every space is shown, each agent key puts a small
dot in its space's colour right after the space label (outlined on coloured
keys); the label itself never moves.

## Profiles and navigation

The plugin bundles a **Herdr Deck** profile, generated by
`scripts/make-profile.mjs`. On the 15-key deck the top row is utilities and the
agents get the two rows below (ten keys, the last two becoming pagers past ten):

| | | | | |
|---|---|---|---|---|
| Back | Summary | Scope | Send Keys `esc` (interrupt the focused agent) | New Tab (focused agent's space and folder) |
| Agent | Agent | Agent | Agent | Agent |
| Agent | Agent | Agent | Agent | Agent |

- **Open Herdr Deck** (the plugin's ram icon, no status) calls
  `switchToProfile(device, "profiles/Herdr Deck")`. Plugins may only switch to
  their own bundled profiles, which is why the deck is one.
- **Back** calls `switchToProfile(device)` with no profile: Stream Deck returns
  to the previously active profile. The deck never needs to know where you came
  from.

## Control keys

| Action | Settings | Press sends |
|---|---|---|
| Slash Command | command | `terminal.send` (paste, then Enter) |
| Send Text | text | `terminal.send` |
| Send Keys | keys, default `esc` | `terminal.keys` |
| Cycle | command, values | `terminal.send` of the command and the next value |
| New Tab | folder | app `tab.new` in the target's space and folder |

**Target:** the focused agent (a focused plain shell gives way to the one agent
in its tab), or a pinned agent. A pin stores the core address and its
`Space / Tab`; addresses are never reused, and once one is gone the pin moves to
the single agent now at the same place, else shows `GONE`.

**Sending:** `terminal.send` waits for a draft you are typing (up to 60 s) and
for ~3 s of quiet, so the key shows `SENDING…` until it lands, then `SENT`.
Nothing is typed into a blocked agent (the core refuses too); Send Keys still
goes through so `esc` can dismiss a prompt. Presses go out one at a time.

Flashes: `SENT`, `OPENED`; `BLOCKED`, `NOT READY`, `BAD KEY`, `NO SUCH DIR`,
`NOT SET`, `GONE`, `HERDR CLOSED`, `FAILED`.

## Paging

Agents fill the Herdr Agent keys row-major in stable slots (survivors keep their
key; changing scope re-lays them in Herdr's order). With more agents than keys,
the last two keys become `←` / `→` with `page/total`; an arrow is white when
there is a page in its direction and grey at the first or last page, and a
focus change reveals the shown agent's page.

## Empty, closed and offline

- **Starting:** the first tile shows `HERDR · CONNECTING`.
- **No agents in scope:** `NO AGENTS · IN <SCOPE>`.
- **Window closed:** tiles stay live; nothing is grey; focused-agent control
  keys show `HERDR CLOSED`. Pressing a tile opens the window, then shows the agent.
- **Core unreachable for three refreshes:** tiles dim, the first shows
  `HERDR OFFLINE`, presses do nothing, the summary shows no stale counts.
  Recovery is automatic.

## Non-goals

- No approve/deny presets for permission prompts.
- No Stream Deck+ dials or touch strip.
- No touching keys the user has not placed an action on.
