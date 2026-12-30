# Atrium: plan and decisions

Goals and vision: the project's `atrium/goals.md` (Dec 8, 2026). This file records
how they were built and which open questions got a working answer in 0.1.

## Principles

1. A room, not a platform: channels, DMs, threads. Nothing that isn't about talking.
2. Calm by default: no red counts, notifications only for DMs and @mentions, one Catch up view.
3. Your history is yours: it lives in the team's shared folder, not on our server.
4. Instant: a relay forwards messages the moment they're sent.
5. Simple enough to ship and run: same release standard as Limn; the live service is one small Worker.

## Architecture (0.1)

```
device A ──sealed, signed──▶ relay (Cloudflare DO per room) ──▶ device B
   │                          forwards + 3-day buffer
   ├─ own channel events ──▶ shared folder: channels/<id>/<day>.<device>.jsonl
   └─ everything received ─▶ local cache (app data), DMs live only here
```

- **Events** (`src/lib/events.ts`): Nostr-style. `id = sha256([0,pubkey,at,kind,room,tags,content])`, Ed25519 signature of the id. Kinds: message, edit, delete, react, now, channel, profile. Rooms: a channel id, `workspace`, or `dm:<a>:<b>`.
- **View** (`src/lib/state.ts`): a pure fold over all events. Only authors can edit or delete; the latest reaction event per (message, person, emoji) wins; channels past the cap are ignored on every copy alike.
- **Envelopes** (`src/lib/envelope.ts`): XChaCha20-Poly1305. Channel events use the workspace key; DMs use a key from X25519 on the two device keys, and the relay delivers DMs only to those two. The relay room is a hash of the workspace key. Envelopes are signed by the sender's device key; hellos are signed and expire after 5 minutes.
- **Folder** (`src/lib/folder.ts`): each device appends only to its own files, so sync never conflicts. `atrium.json` names the workspace; `AGENTS.md` explains the format.

## Open questions: what 0.1 does

| # | Question | 0.1 answer | Later |
| --- | --- | --- | --- |
| 1 | Relay host | Cloudflare Workers + Durable Objects (SQLite-backed, hibernating WebSockets). Starts on the free Workers plan | Workers Paid ($5/month) if daily free limits are reached |
| 2 | Accounts / sign-in | None yet: device keys plus an invite link that carries the workspace key | Milestone 2: see Sign-in below |
| 3 | Key backup / new device | Each computer has its own key; a one-time link code makes another computer the same person (it claims, a computer of that person confirms) | Sign-in, unlinking, recovery when all computers are lost |
| 4 | Group encryption | One workspace key, shared by invite | 0.2: a new key on every removal, sealed to each remaining computer; MLS-style later |
| 5 | Buffer length | 3 days, 20,000 envelopes per room | |
| 6 | Folder required? | No. Without one, history is the relay buffer plus the device's cache; Settings can add a folder later (your own past messages are written into it) | |
| 7 | Folder format | One file per channel per UTC day per device, JSON Lines | |
| 8 | Who writes history | Every device writes only its own events | |
| 9 | Edits and deletes | New events. The original line stays in the folder; Atrium hides it, and the delete confirmation says so | |
| 10 | Limits | 12 channels; 👍 ❤️ 😂 🎉 👀 ✅ | Revisit with use |
| 11 | Mobile | Desktop first | |
| 12 | Files and images | Images only: full file in the shared folder (or the device cache) as `files/<sha256>.<ext>`; a preview of up to 640px rides inside the signed message, so it shows before the folder syncs and for people without a folder | Snapback-style markup |
| 13 | Who it's for | Studio team first (invite links are fine at that size) | |
| 14 | Pricing | Free | |

## Milestone 2 (0.2): people, pictures and Forme links

Evan asked on Dec 15 to build everything set aside after 0.1: sign-in,
removing members, Snapback markup and Forme link previews. How each works:

### Owner, admins and removing someone

- **Owner.** The person who made the workspace. New invites carry the owner
  (`o`), so every copy agrees. For a 0.1 workspace it's the author of the
  earliest workspace event this computer has, pinned in the device's config
  the first time it's worked out.
- **Admins.** The owner can make anyone an admin (a `member` event with
  `["admin", person, "1"]`). Admins and the owner can remove people; nobody
  can remove the owner.
- **Removing** someone is a signed `member` event (`["remove", person]`),
  followed at once by a **new workspace key**. The admin's computer seals the
  new key separately for every remaining computer (X25519, the same way DMs
  are sealed) and sends it as one `key` event. Since the relay room is a hash
  of the key, everyone moves to a new room; the removed person is left in the
  old one and can't read anything new, channels or DMs. Old invite links stop
  working too, so **Reset invite link** uses the same step without removing
  anyone (for a link that leaked).
- The `key` event goes through the old room and into the shared folder, so a
  computer that was offline picks it up from either. If two admins change the
  key at once, every computer takes the same winner (highest epoch, then
  lowest event id).
- Events a removed person signs after their removal are ignored, and they
  leave the people list. An admin can add them back.
- **The shared folder is plain files.** Removing someone from Atrium can't
  take back a Drive or Dropbox share, so the remove dialog says to unshare the
  folder too.

### Snapback markup on any image

- Hover an image (or open it) > **Mark up**. The editor has Snapback's tools:
  pen, arrow, box, highlight, text and numbered pins, in Snapback's
  annotation colors (user content, marked `brand-ignore`), with undo.
- **Post** sends a reply in the image's thread. The reply carries the same
  image (`img` tag) plus a `markup` tag with the drawing as vector JSON, so
  it's small, crisp at any size, and readable by agents. Pin notes become the
  reply's text ("1. Tighten this gap").
- The image file is never changed; the drawing is drawn over it.

### Forme link previews

- A Limn card link (`limn://card/<id>` from Limn's **Copy card link**, or
  `https://limn.forme.md/open/card/<id>`) shows a small preview under the
  message with **Open in Limn**.
- **Live:** add your Limn workspace folder in Settings (kept on this computer)
  and the preview shows the card's title, list, due date, steps and done
  state, read from `cards/<id>.md` and refreshed as it changes. Without it,
  the preview is just the card link and the Open button.
- Links of any kind now open in the browser (or the app they belong to).
- **Locus** (0.6+): "Copy link" on a folder or the board gives
  `https://forme.md/open/locus/board/<id>?folder=<path>` (or `locus://…`).
  Only the board's id and the folder path travel. If Locus on this computer
  lists that board in its pairing card (and the board's `.locus/id.json`
  agrees), the preview shows the board or folder name, how many images it
  holds and up to four of the small shared previews Locus already keeps in
  `.locus/thumbs/`. Atrium never opens the images themselves, so nothing
  online-only gets downloaded. Code: `src-tauri/src/locus.rs`.
- **Cerno** (0.6): "Post this frame to Atrium" gives
  `https://forme.md/open/cerno/<project>/<version>?frame=<n>` (or
  `cerno://open/…`). If Cerno on this computer lists that review folder in its
  pairing card (and the folder's `cerno-data/project.json` agrees), the
  preview shows the version's name, the frame and Cerno's small poster.
  Atrium reads that version's `meta.json` and `poster.jpg`, never the movie.
  Code: `src-tauri/src/cerno.rs`, `src/lib/cerno.ts`.

### Sign-in (email code, Evan's choice, Dec 15)

- **The account service only vouches for emails.** A second Durable Object
  in the same Worker (`relay/accounts.ts`, free plan) emails a 6-digit code
  (10 minutes, 5 tries, 5 codes an hour) and, once it's typed, signs an
  attestation: "this computer's key belongs to this email". Clients fetch
  the service's public key from `/auth/key` and check every attestation
  with it. It never sees messages or workspace keys.
- **It also keeps each email's workspace list** (id, name, relay, owner):
  the ones they made, joined or were invited to, so a new computer can find
  them. The goals allowed this ("accounts hold membership only").
- **Profiles carry the attestation** (`["acct", ...]`). Two computers with
  the same email are one person, so signing in replaces link codes (which
  still work).
- **Invite by email.** An admin types an email: a signed `member` event
  `["invite", email]`, plus a request that puts the workspace on that
  email's list and emails them. They sign in, pick it and join.
- **Joining.** The new computer asks in the workspace's lobby (a relay room
  named from the workspace id). Any teammate's computer that's online
  checks the request: the attestation is good, and the email was invited or
  belongs to someone here who hasn't been removed. Then it sends the
  workspace key sealed for that computer. If nobody's online, the new
  computer keeps asking, or gets in with an invite link or a recovery code
  (see Joining right away).
- **Lost every computer?** Sign in on a new one: it joins as you once any
  teammate's computer is online. A workspace with only you in it needs your
  recovery code (no one is left to send the key); its history is still in the
  shared folder.
- A forged invite on the server gets nobody in: teammates' computers check
  the signed invite in the history. The lobby is only as private as the
  workspace id, so a stranger who learned the id could answer a joiner with
  a fake key; they'd only reach an empty room. Accepted for now.
- **Invite links still work** for teams that don't want accounts; an admin
  can reset them.
- **Setup (once):** Resend account with forme.md verified (three DNS records
  in Cloudflare), then on the Mac Studio: `wrangler secret put
  RESEND_API_KEY`, `wrangler secret put ACCOUNT_SIGNING_KEY` (64 hex,
  `openssl rand -hex 32`; keep it, changing it signs everyone out), deploy.

## Milestone 3 (0.4): everyday comfort and a readable folder

Evan, Dec 16, picked every item from the "Atrium: what's next" doc and added
profile pictures and fuller emoji.

- **Comfort:** drafts that stay per room, a "new since you left" line and
  jump, ⌘K quick switcher, message links (`https://forme.md/open/atrium/message/<ws>/<id>?room=…`,
  opened through `atrium://`), mute a channel, quiet hours and snooze,
  saved messages (⌘⇧S), any file up to 100 MB (`["file", sha256, ext, size, name]`;
  documents open in their app, anything that could run is only shown in
  Finder or Explorer), search filters (`from:` `in:` `has:image|file|link`
  `after:` `before:` `on:`), `- ` and `1. ` lists, channel descriptions. All
  personal state stays in localStorage.
- **Profile pictures:** `["pic", data URL]` on the profile event (a 96 px
  square, at most 40,000 characters, so it rides in the signed event).
- **Emoji:** any Unicode emoji in reactions and messages (picker with search;
  `:` autocomplete), plus team emoji: kind `emoji`, owner and admins only,
  at most 50, the picture inside the event, used as `:name:`.
- **Readable folder (on by default):** README.md, `Chat/<channel>/<YYYY>/<YYYY-MM-DD>.md`
  day pages, `Images/<YYYY-MM>/` and `Files/<YYYY-MM>/` named
  `<date> <who or file name> <hash12>.<ext>`, and the signed record moved to
  a visible `atrium-data/` (hidden dot-folders sync unreliably on some
  Drive and Dropbox setups). One computer writes the pages: the owner's
  most recently active one, or the most recently active admin's after the
  owner has been away a day (`src/lib/pages.ts`). Each computer moves its
  own old history into `atrium-data/` when it updates; both places are read
  meanwhile. FORMAT_VERSION 4.

## Milestone 4 (0.5): quality of life and UI/UX

Evan, Dec 17, said yes to 27 of 30 items in the wish list doc (not picked:
"My words" keyword alerts, text size, an accessibility pass).

- **Record (FORMAT_VERSION 5):** two new profile tags, both "no tag keeps
  the last one": `["status", text, until ms]` (empty text clears; until 0 =
  no end) and `["tz", IANA zone]`, published automatically when this
  computer's zone differs from the profile's. "Last around" is the newest
  non-DM event from that person; nothing new is sent for it.
- **Everything else is personal and stays on the device** (`src/lib/personal.ts`):
  per-channel levels (Everything / Mentions / Muted; Muted replaces 0.4's
  mute list, which is migrated), thread read marks, scroll place per room,
  sidebar order and stars, reminders, messages waiting to send, the morning
  catch-up day, the welcome.
- **Threads** open in a panel beside the room by default; "Threads under their
  message" in Settings brings back 0.4's inline threads. The Threads page
  lists threads you started, replied to or were mentioned in; one is new when
  someone else replied after you last opened it.
- **Send later and reminders** run on a 20-second timer while Atrium is open;
  anything that came due while it was closed goes out (or rings) at the next
  launch. Files in a scheduled message are saved when you schedule it.
- **Sending status:** a message is "Sending…" until the relay answers `ok` for
  every envelope; while offline it says it goes when you're back and offers
  Retry now (reconnects; the queue resends).
- **Drag out** uses tauri-plugin-drag with the file's real path in the shared
  folder or cache (`file_location`).
- **Follow Focus:** there is no dependable public API to read macOS Focus or
  Windows Do not disturb from an app, and both systems already hold back
  notifications while they're on, so Atrium only says so in Settings.

## Milestone 6 (0.7): notifications you can count on

What notifies you hasn't changed (DMs and @mentions, unless you choose
otherwise; quiet hours, Snooze and Muted hold them back). How it reaches you has:

- **Atrium in front:** a pop-up in the window's corner (`Popups.tsx`), because
  macOS shows no banner for the app you're using. At most three; each leaves
  after 8 seconds, on a click, or when you go to its room.
- **Atrium behind or closed:** the system's notification. It carries the
  message's link, and a click brings Atrium forward on that message through
  the same path as an `atrium://` link (`ipc.ts`).
- **Staying awake:** `backgroundThrottling: "disabled"` stops macOS (14 and
  later) from putting a covered window's web view to sleep. On a Mac, closing
  the window hides it; the Dock icon brings it back and ⌘Q quits. On Windows,
  closing still quits (keeping it running needs a tray icon).

## The look refresh (0.7)

Evan asked for Atrium to feel "nice and modern like a user would expect" and
picked all eight suggestions (Dec 24).

- **Icons:** one set of line icons in `Icon.tsx`, 16px, grey until you hover.
- **Message box:** one box (`Composer.tsx`, `composer.css`) with attach, emoji,
  mention, send later and send inside. Send turns blue when there's something to send.
- **Conversation at the bottom:** a short conversation sits next to the box, and
  text stops at 720px. The top of a room says what it is (`RoomStart.tsx`).
- **Header:** one line. The team's "Now" line shows only when it's set.
- **Messages:** 36px pictures (the avatar token is 32px; Evan picked the
  mockup), faces on thread replies, a faint tint on messages that mention you
  (none in Quiet mode).
- **Online dots:** the relay tells a room which computers are connected; it
  already knew, and stores nothing new. Apps ping every 45 seconds, so a
  computer that went to sleep stops looking online within about 2.5 minutes. On
  a relay without this, there are simply no dots.
- **Settings:** seven sections in a window that keeps its size.
- **Empty pages:** `EmptyState.tsx`: an icon, a title, a line of help, one action.

Fixed on the way:

- Pictures grew on every scroll on a Mac. The box took its size from the image
  and the image from the box in percentages, and WebKit fed one back into the
  other. The box now comes from the size stored with the message (`images.ts`).
- Something written while offline for more than 10 minutes never reached the
  relay, which refuses old envelopes. Unsent events are now sealed again when
  the connection comes back, and a connection that died silently is noticed.
- A submenu unfolded inside its menu and pushed the items below it down, so a
  click meant for Copy link could land on Delete. Submenus now open beside it.
- **Not yet:** only the open workspace is connected, so other workspaces on
  the computer don't notify.

## Joining right away (0.9)

Evan, Dec 30: waiting for a teammate's computer to be online was "an
unexpected tradeoff". It came from the relay not holding the workspace key.
It still doesn't, but now keeps **locked copies** that open with something it
never sees (`src/lib/locks.ts`, `relay/accounts.ts`).

- **Invited people.** Inviting an email also makes a link
  (`https://forme.md/open/atrium/join#…`) for the admin to send. The link has
  no key, only a secret that opens the copy left for that email. It needs both
  the link and a sign-in with that email, works on one computer and lasts 14
  days. The invite email comes from our server, so it leaves the link out:
  putting the secret there would show the server everything it needs.
- **Your own new computer.** A recovery code (Settings > You): 100 random
  bits as 20 letters and digits, made on a computer that's in, kept there and
  wherever you write it down. It covers each workspace once that computer has
  opened it. It also brings back a workspace with only you in it.
- **Both secrets are key pairs.** The public half is in the signed record
  (`["invite", email, key]`, `["rk", key, made]`), so when the workspace key
  changes, every computer that moves to the new one locks it for everyone who
  still needs it. Nobody has to know anyone's secret, and it works if the
  admin goes offline right after.
- **Who can change a copy.** Only someone holding the key that's in it (or
  its owner, for a recovery code). Removing someone drops their copy.
  Unlinking a computer ends that person's code, since that computer knew it.
- **What you see when you arrive.** The relay only buffers three days, in a room
  that changes with the key, so a newcomer without the shared folder used to
  arrive to no channels at all. The account service now also keeps the signed
  events that set the workspace up (channels, people, admins, team emoji; no
  messages), sealed with the workspace key and found only by someone who has
  it (`src/lib/starter.ts`). Older messages still come from the shared folder.
- **Races.** Someone who comes in just as the key changes sees a key change
  that isn't sealed for them, and goes back to asking for the newer key.
- **Asking teammates' computers still works**, at the same time; whichever
  answers first wins. The screen asks for a link or code after four seconds.
- **What the server could still do.** It says who owns an email, and
  teammates' computers let a signed-in, invited email in on its word. So
  "the relay can't read messages" holds for a relay that's honest or whose
  data leaks, not for one rewritten to vouch falsely. That was true before
  this; closing it means people confirming new computers by hand.

## Not now

No calls or huddles, no bots or third-party integrations (Forme apps on your computer may post through your own Atrium, as you; see docs/forme-pairing.md), no workflow builder, no AI summaries, no public or cross-company channels. (Custom emoji were on this list until Dec 16: Evan chose full emoji plus up to 50 team emoji that only the owner and admins add.)
