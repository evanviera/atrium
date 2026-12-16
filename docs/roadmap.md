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

## Milestone 2: people, pictures and Forme links (0.2)

Evan, Dec 15: build everything set aside after 0.1. Design in [plan.md](plan.md#milestone-2-02-people-pictures-and-forme-links).

- [x] Owner and admins; remove someone (and add them back); unlink one of your computers
- [x] New workspace key on removal, sealed to every remaining computer; Reset invite link
- [x] Snapback-style markup on any image, posted as a reply in its thread
- [x] Limn card previews (live with your Limn folder), Open in Limn; links open in the browser
- [x] Sign-in with an email code, invite by email, join and recover computers by signing in
- [x] Resend set up for forme.md and the relay's two secrets set (relay deployed Dec 15, version aeeedc21)
- [x] Release 0.2.0 (relay already deployed)

## Milestone 3: everyday comfort and a readable folder (0.4)

Evan, Dec 16. Design in [plan.md](plan.md#milestone-3-04-everyday-comfort-and-a-readable-folder).

- [x] Drafts, new-since line, ⌘K, message links, mute, quiet hours and snooze, saved, any file, search filters, lists, channel descriptions
- [x] Profile pictures
- [x] Any emoji in reactions and messages; team emoji (admins add, cap 50)
- [x] Readable shared folder: Chat day pages, Images/ and Files/ by month, README, record in atrium-data/
- [ ] forme.md page for message links (forme-website)
- [ ] Release 0.4.0 together with Locus 0.6.0

## Later

- [x] Locus board previews (needs Locus 0.6 board links)
- [x] Replace Limn's Slack integration with Atrium: Limn card updates post through your own Atrium (Forme pairing, docs/forme-pairing.md); needs the matching Limn release
