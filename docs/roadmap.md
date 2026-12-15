# Atrium roadmap

## Milestone 1: a calm room (0.1)

- [x] Signed event format, sealed envelopes, DM keys
- [x] Relay: Cloudflare Worker + Durable Object, 3-day buffer; local dev relay
- [x] Shared-folder history (per-device JSON Lines) and AGENTS.md; works without a folder
- [x] Channels (max 12), DMs, threads that unfold inline, edits, deletes, fixed reactions, @mentions
- [x] "Now" line per channel, Catch up view, unread dots, quiet notifications
- [x] Forme themes and Quiet mode
- [x] Release setup from the app kit
- [x] Images: paste, drop or +; posted large; saved in the shared folder by hash, preview travels with the message
- [x] Link a second computer as the same person (one-time link code)
- [x] Search every channel and your DMs, threads included
- [x] Deploy the relay at atrium-relay.forme.md
- [x] First release (0.1.0) and forme.md download links

## Milestone 2: people and pictures

- [ ] Sign-in (account service holds membership and device keys, never content); remove members and rotate the workspace key
- [x] Snapback-style markup on any image (pen, arrow, box, highlight, numbered pins; posts a marked-up copy, before sending or as a thread reply)
- [ ] Unlink a computer; recover when every computer is lost

## Milestone 3: the suite

- [ ] Live previews for pasted Limn cards and Locus boards that open in those apps
- [ ] Replace Limn's Slack integration with Atrium
- [ ] Turn a message into a Limn card, without retyping it
- [ ] Link an Atrium thread on a Limn card, so the discussion sits next to the task
- [ ] Optional "sign in with Atrium" for Limn: on a computer signed in to Atrium, Limn picks your identity and signs your comments with your key; teams can leave it off and keep Limn's trust-based identity (needs Milestone 2 sign-in)
