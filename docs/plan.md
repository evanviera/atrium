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
| 2 | Accounts / sign-in | None yet: device keys plus an invite link that carries the workspace key | Milestone 2: sign-in (Supabase or similar) that maps people to device keys |
| 3 | Key backup / new device | Each computer has its own key; a one-time link code makes another computer the same person (it claims, a computer of that person confirms) | Sign-in, unlinking, recovery when all computers are lost |
| 4 | Group encryption | One workspace key, shared by invite | Rotate on member removal; MLS-style later |
| 5 | Buffer length | 3 days, 20,000 envelopes per room | |
| 6 | Folder required? | No. Without one, history is the relay buffer plus the device's cache; Settings can add a folder later (your own past messages are written into it) | |
| 7 | Folder format | One file per channel per UTC day per device, JSON Lines | |
| 8 | Who writes history | Every device writes only its own events | |
| 9 | Edits and deletes | New events. The original line stays in the folder; Atrium hides it, and the delete confirmation says so | |
| 10 | Limits | 12 channels; 👍 ❤️ 😂 🎉 👀 ✅ | Revisit with use |
| 11 | Mobile | Desktop first | |
| 12 | Files and images | Images only: full file in the shared folder (or the device cache) as `files/<sha256>.<ext>`; a preview of up to 640px rides inside the signed message, so it shows before the folder syncs and for people without a folder | Markup landed in Milestone 2: a flattened PNG copy posts like any image; the original is never changed |
| 13 | Who it's for | Studio team first (invite links are fine at that size) | |
| 14 | Pricing | Free | |

## Not now

No calls or huddles, no bots or app integrations (beyond Forme links), no workflow builder, no AI summaries, no public or cross-company channels, no custom emoji.
