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
- **Locus** has no shareable board links yet. When Locus adds them
  (`locus://`), they get the same preview. Tracked in the roadmap.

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
  computer keeps asking.
- **Lost every computer?** Sign in on a new one: it joins as you once any
  teammate's computer is online. A workspace with only you in it can't be
  recovered this way (no one is left to send the key); its history is still
  in the shared folder.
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

## Later: the Limn bot (Evan's choice, Dec 15)

Replaces Limn's Slack integration. Design only; nothing built yet.

- **Why not a webhook.** Slack can take a webhook because its servers read
  everything. Atrium's relay can't read or sign anything, so whatever posts
  has to be a member of the workspace with keys, like a bot on Matrix or
  Signal.
- **One bot per workspace, set up by an admin.** "Limn" is its own member,
  with its own key and a profile marked as a bot. The admin picks the
  channel it posts to and which updates it sends (the same ones Limn sends
  to Slack today: card completed, assigned, moved to a tracked list, step
  done, @mention in a comment). Limn members map to Atrium people so
  mentions ping the right person.
- **It runs in everyone's Atrium, not on a server.** No always-on machine
  or NAS to keep running, for us or for other teams. The bot's key is
  sealed to every computer the same way the workspace key is, and it's
  replaced in the same `key` event whenever someone is removed. If nobody
  is online, nothing posts until someone is.
- **Who posts a change: the computer that made it.** Limn hands the update
  to Atrium on the same computer, and that Atrium posts it as Limn. No
  coordination needed. A change made offline posts when that computer
  reconnects. Changes that arrive from teammates through the synced Limn
  folder are not posted again.
- **Who handles things nobody authored** (a due-date reminder, or later a
  question asked to the bot): the earliest-joined member whose computer is
  online, in join order from the `member` events.
- **Duplicates.** Every bot post carries an id for the change (card, what
  changed, when). Atrium shows only the first post with a given id, so a
  handoff glitch never shows the same update twice.
- **Later: chat with Limn.** People can message the bot to ask about or
  change cards; the join-order rule decides which computer answers.

Open: how Limn hands an update to Atrium on the same computer (a local
outbox file outside the shared folder, or a local call); how a computer
knows who else is online for join order (the relay already sees hellos).

## Not now

No calls or huddles, no bots or app integrations (beyond Forme links and the Limn bot), no workflow builder, no AI summaries, no public or cross-company channels, no custom emoji.
