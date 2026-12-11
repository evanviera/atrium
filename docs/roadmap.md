# Atrium roadmap

## Milestone 1: a calm room (0.1)

- [x] Signed event format, sealed envelopes, DM keys
- [x] Relay: Cloudflare Worker + Durable Object, 3-day buffer; local dev relay
- [x] Shared-folder history (per-device JSON Lines) and AGENTS.md; works without a folder
- [x] Channels (max 12), DMs, threads that unfold inline, edits, deletes, fixed reactions, @mentions
- [x] "Now" line per channel, Catch up view, unread dots, quiet notifications
- [x] Forme themes and Quiet mode
- [x] Release setup from the app kit
- [ ] Deploy the relay at atrium-relay.forme.md
- [ ] First release (0.1.0) and forme.md download links

## Milestone 2: people and pictures

- [ ] Sign-in (account service holds membership and device keys, never content); remove members and rotate the workspace key
- [ ] More than one device per person
- [ ] Images: saved in the shared folder, posted large; Snapback-style markup on any image
- [ ] Search across the folder history

## Milestone 3: the suite

- [ ] Live previews for pasted Limn cards and Locus boards that open in those apps
- [ ] Replace Limn's Slack integration with Atrium
