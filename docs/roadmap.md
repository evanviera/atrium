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
- [x] forme.md page for message links (forme-website)
- [x] Release 0.4.0 together with Locus 0.6.0

## Milestone 4: reading, writing and people, made easier (0.5)

Evan, Dec 17, said yes to 27 of the 30 items in the "QoL and UI/UX wish list" doc. Design in [plan.md](plan.md#milestone-4-05-quality-of-life-and-uiux).

- [x] Reading: thread panel, Threads page, ⌥↓ next unread, Esc marks read, mark unread, keep my place, jump to a date
- [x] Writing: ⌘B/⌘I/⌘E, send later, drop anywhere in a room, quote a bit, sending status
- [x] People: status note, person card, their local time, People page
- [x] Calm: remind me, per-channel level, morning catch-up, Focus note (macOS and Windows already hold notifications back)
- [x] Pictures and files: media tab, better viewer, drag out, play videos
- [x] Polish: compact density, star and reorder channels, right-click menus, first run
- [ ] Try on a real Mac: drag out, video playback, Focus with notifications
- [x] Release 0.5.0

## Milestone 5: Cerno in Atrium (0.6)

Evan, Dec 22: finish Cerno's roadmap, its Atrium part included.

- [x] Post Cerno's updates as you: a frame, a client link, an approval, client notes (docs/forme-pairing.md)
- [x] Preview Cerno links: the version's name, its poster, the frame, Open in Cerno
- [x] forme.md page for Cerno links (forme-website)
- [x] Release 0.6.0 together with Cerno 0.4.0 and Limn 1.2.0

## Milestone 6: notifications you can count on (0.7)

Evan, Dec 24: pop-up notifications. Design in [plan.md](plan.md#milestone-6-07-notifications-you-can-count-on).

- [x] Pop-ups inside Atrium while you're using it
- [x] Click a notification to open its message
- [x] Keep listening in the background; closing the window on a Mac keeps Atrium running
- [x] Send a test, in Settings
- [ ] Try on a real Mac and on Windows: the pop-up, the click, closing the window, an hour in the background
- [ ] Notify from every workspace on this computer, not only the open one
- [x] The look refresh: icons, one message box, conversation at the bottom, one-line header, livelier messages, online dots, settings in sections, empty pages ([plan.md](plan.md#the-look-refresh-07))
- [x] Pictures no longer grow while you scroll; messages written offline always go out
- [x] Release 0.7.0, with a relay deploy for online dots

## Workspace names

Evan, Dec 24: switch projects from the top left in every app, and rename them without renaming the folder.

- [x] Rename a workspace for everyone (its name at the top left, or Settings › Workspace); the owner and admins. Atrium already switched from there

## Joining right away (0.9)

Evan, Dec 30: nobody should have to wait for a teammate's computer to be online. Design in [plan.md](plan.md#joining-right-away-09).

- [x] An invited person's own link gets them straight in; the relay never sees it
- [x] A recovery code for your own new computer (Settings › You)
- [x] Locked copies follow every key change
- [x] Newcomers see the channels and people at once, without the shared folder
- [x] forme.md page for join links (forme-website)
- [ ] Deploy the relay, then release
- [ ] Try on a real Mac: a join link opening Atrium

## Later

- [x] Locus board previews (needs Locus 0.6 board links)
- [x] Replace Limn's Slack integration with Atrium: Limn card updates post through your own Atrium (Forme pairing, docs/forme-pairing.md); needs the matching Limn release
