# Herdr Deck

Your [Herdr](https://herdr.dev) coding agents on Stream Deck keys: see at a
glance which ones are waiting for you, erroring, working, or finished with a
turn you have not read yet, and press a key to jump straight to that agent.

<img src="docs/images/deck.png" width="860" alt="The Herdr Deck profile on a 15-key Stream Deck: a top row of Back, a summary ring, Scope, an esc key and New Tab, then eight agent keys coloured by state">

There is nothing to set up: every key you put a **Herdr Agent** on becomes a
live agent, filled in Herdr's own order. Keys update the moment an agent
changes, whether the Herdr window is open or not.

Not an official Herdr or Elgato product.

## Install

You need macOS, the Herdr desktop app, and Stream Deck 7.1 or later.

1. Download
   [HerdrDeck.streamDeckPlugin](https://github.com/matmolni/herdr-deck/releases/latest/download/HerdrDeck.streamDeckPlugin)
   from the [latest release](https://github.com/matmolni/herdr-deck/releases/latest).
2. Open the downloaded file. Stream Deck asks whether to install Herdr Deck,
   and offers to add the **Herdr Deck** profile.
3. Switch to the Herdr Deck profile, or find **Herdr Deck** in the action list
   and drag its actions onto keys of your own profiles.

To update, download the new release and open it the same way. Your keys keep
their settings.

## Agent keys

<img src="docs/images/agent-states.png" width="1024" alt="Six agent keys: red PERMISSION, orange ERROR, yellow WORKING, blue with a robot and 3, teal DONE · NEW, and a plain IDLE key">

Each **Herdr Agent** key shows one agent: its space in the corner, its tab
name large in the middle, the session title below, and its state in words at
the bottom. The colour tells you what it is doing:

- **Red**: blocked, waiting for you. The footer says whether it is asking for
  *permission*, has a *question*, or needs you to log in.
- **Orange**: it hit an error.
- **Yellow**: working.
- **Blue**: idle itself, but its sub-agents are still working; the footer
  counts them.
- **Teal**: finished a turn you have not looked at yet.
- **Dark**: idle.

**Press** a key to show that agent in Herdr. If the Herdr window is closed, it
opens.

**More agents than keys.** The last two agent keys turn into ← and → arrows
with the page number; an arrow turns grey when there is no page that way. When you switch to an agent in Herdr, the deck turns to
its page. Agents keep their key while they run, so the deck doesn't reshuffle
under your finger.

**The agent on screen.** While Herdr is the app in front, the agent it is
showing turns light grey, with its state on a coloured bar along the bottom.
In any other app, every key just shows its state.

<img src="docs/images/agent-selected.png" width="528" alt="Three light-grey keys for the agent on screen: one with a yellow WORKING bar, one with a red QUESTION bar, one plain IDLE">

**Space colours.** While the deck shows every space, a small dot after the
space name carries the colour you gave that space in Herdr.

## Agent Summary

<img src="docs/images/summary.png" width="362" alt="The Agent Summary as a ring around the total of 8, and as a list: 1 blocked, 1 error, 2 working, 1 busy, 1 new">

Counts your agents by state, as a ring around the total or as a list (choose
in the key's settings).

- **Press** to open the Herdr Deck profile, so a Summary on any of your
  profiles is both a status light and the way in.
- **Hold** (half a second) to jump to the agent that needs you most: blocked
  first, then errors, then finished turns you have not seen. Hold again for
  the next one. *ALL CLEAR* means nothing is waiting.

## Scope

<img src="docs/images/scope-picker.png" width="694" alt="The Scope key filled with the Shop space's teal, and a picker of three spaces: Shop with a ring around it, Blog in orange, and infra in dark">

Narrows the agent keys and summaries to one Herdr space.

- **Press** to step through the spaces that have agents, then back to *ALL*.
- **Hold** to turn the agent keys into a picker: one key per space, in its
  Herdr colour, with how many agents it has and how many need you. Press a
  space to show only its agents, or press Scope to go back to all. The picker
  closes by itself after 20 seconds.

Your choice applies to every key and is kept when Stream Deck restarts.

## Sending to agents

<img src="docs/images/controls.png" width="1024" alt="Control keys: COMMAND /review, TEXT continue, KEYS esc, /MODEL sonnet, NEW TAB and NEW SPACE">

These keys type into an agent without you leaving what you are doing. Each one
shows on its face what it will send, and at the bottom where it will go: `>`
for whichever agent Herdr is showing, `#` for one agent you picked in its
settings.

| Key | What a press does |
|---|---|
| **Slash Command** | Sends a command such as `/review`, then Enter |
| **Send Text** | Sends any text, such as `continue` |
| **Send Keys** | Presses keys: `esc` (the default, to interrupt), `enter`, `ctrl+c`, `shift+tab`… |
| **Cycle** | Sends a command with the next of several values each time: `/model opus`, then `/model sonnet`… |
| **New Tab** | Opens a tab in the agent's space and folder, or a folder you choose |
| **New Herdr Space** | Creates a space and shows it |

Herdr waits for anything you are halfway through typing in that agent before
sending, so the key says *SENDING…* until it goes through, then *SENT*.
Nothing is typed into an agent that is waiting for your permission, but Send
Keys still works, so `esc` can dismiss the prompt.

## The Herdr Deck profile

The plugin comes with a profile for the 15-key Stream Deck: Back, Agent
Summary, Scope, an `esc` key and New Tab across the top, and ten agent keys
below.

- **Open Herdr Deck** (the ram icon) switches to it from any of your own
  profiles; pressing an Agent Summary does the same.
- **Back** returns to whichever profile you came from.

## When Herdr is closed or not running

- **Window closed:** agent keys stay live; pressing one opens Herdr on that
  agent. Keys that send to "the agent Herdr is showing" say *HERDR CLOSED*.
- **Herdr not running:** the keys dim and the first says *HERDR OFFLINE*.
  The deck reconnects by itself.

## Credits

Herdr Deck started as a fork of
[Resilient-Software/herdr-opendeck](https://github.com/Resilient-Software/herdr-opendeck),
which worked with the earlier Herdr terminal app. This version is rebuilt for
the Herdr desktop app.

## License

Apache-2.0. See [LICENSE](LICENSE).
