# Atrium

Atrium · A calm place for your team to talk.

Channels, threads and direct messages, and nothing else. No apps, huddles, canvases, workflows or AI summaries. Notifications stay quiet unless someone writes to you, unread is a small dot instead of a red count, and one **Catch up** view shows what you missed.

Part of the [Forme](https://forme.md) suite. Branding follows [evanviera/forme-brand](https://github.com/evanviera/forme-brand).

## How it works

- **Your history is yours.** A workspace can be backed by a Google Drive or Dropbox folder your team shares. Every channel is saved there as plain, signed JSON Lines that people and AI agents can read (the folder gets an `AGENTS.md` describing the format). Direct messages stay on the two people's computers.
- **Instant.** Messages go through a small relay the moment they're sent. The relay only forwards, keeps a 3-day buffer for people who are offline, and can't read anything: channel messages are sealed with the workspace key, DMs with a key only the two people share.
- **Signed.** Each computer has its own Ed25519 key and signs everything it writes, so anyone with a copy of the history can check who wrote what.

See [docs/plan.md](docs/plan.md) for the design and [docs/roadmap.md](docs/roadmap.md) for what comes next.

## Using it

| Do | How |
| --- | --- |
| Sign in | First launch > Sign in: your email, then the 6-digit code it gets |
| Start or join a workspace | Start one, or sign in and pick one you were invited to. Invite links (Settings > People > Copy link) still work |
| Invite someone | Settings > People > Invite by email (admins) |
| Remove someone | Settings > People > Remove… (admins). Everyone moves to a new key; also unshare the folder |
| Mark up an image | Open it > Mark up. Posts in the image's thread |
| Limn cards | Paste a card link. Add your Limn folder in Settings to see the card live |
| Send | Enter. Shift+Enter for a new line. `**bold**`, `_italic_`, `` `code` ``, ```` ``` ```` blocks, links |
| Post images | Paste, drop on the message box, or +. They post large; click to see them full size |
| Search | ⌘F. Every channel and your DMs, threads included |
| Use another computer | Sign in with the same email there and pick the workspace. (Or Settings > You > Add another computer for a link code) |
| Mention someone | Type `@` and pick a name. They're notified (by default only DMs and mentions notify). Click the pop-up to open the message |
| Reply in a thread | Hover a message > ↩. Replies unfold in the channel, under the message |
| React | Hover > ☺. Six reactions, no custom emoji |
| Edit your last message | ↑ in an empty composer |
| Set what the team is working on | Click the **Now** line under the channel name |
| Catch up | Catch up in the sidebar (⇧⌘K) |
| New channel / DM | + by Channels (⇧⌘N) / + by Direct messages (⌘N). Up to 12 channels |
| See who's online | A green dot on their picture |
| Settings | ⌘, : You, Appearance, Notifications, People, Team emoji, Limn, Workspace |

## Develop

```sh
npm install
npm run dev:relay            # local relay on ws://127.0.0.1:8787
npm run tauri:dev            # the app
npm run dev:vite             # the UI in a browser (two browser profiles = two people)
```

## Verify after changes

```sh
npm run build:web && npm run test:unit && npm run check:relay
(cd src-tauri && cargo test)
npx playwright test          # in the cloud: PW_CHROMIUM=/opt/pw-browsers/chromium
```

## Relay

`relay/` is a Cloudflare Worker with one Durable Object per workspace. See [relay/README.md](relay/README.md) to deploy it.

## Release

Same as every Forme app (forme-website `docs/release-standard.md`): `npm run release:version -- X.Y.Z`, commit, push to `main`, then Actions > Release > Run workflow with the version.
