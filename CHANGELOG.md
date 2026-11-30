# Changelog

What changed in each release, for the people using the plugin. Each `## x.y.z`
section is published as that version's release notes on GitHub, and
`npm version x.y.z` refuses to run until the section exists.

Write for users: what they can now do or will notice, in a few lines. Leave
out refactors, tests and tooling; the commit history has those.

## 1.0.0

The first release of Herdr Deck for the Herdr desktop app.

- Every Herdr Agent key shows one of your agents, live and in Herdr's order:
  red when it waits for you, orange on an error, yellow while working, blue
  while its sub-agents work, teal when it finished a turn you have not read.
  Press a key to jump to that agent.
- Agent Summary counts your agents by state; press it to open the Herdr Deck
  profile, hold it to jump to the agent that needs you most.
- Scope narrows the deck to one Herdr space; hold it to pick a space from the
  agent keys, shown in your space colours.
- Slash Command, Send Text, Send Keys, Cycle, New Tab and New Herdr Space keys
  act on the agent you are looking at, or one you pin.
- A ready-made Herdr Deck profile for the 15-key Stream Deck, with a Back key
  to return to wherever you came from.
