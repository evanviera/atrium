# Atrium relay

A Cloudflare Worker with one Durable Object per workspace room (`worker.ts`).
It checks that each envelope is signed by the key that connected, forwards it
to the other people in the room, and keeps a buffer for people who are offline
(3 days, at most 20,000 envelopes per room). It can't read anything: channel
envelopes are sealed with the workspace key, DMs with the two people's shared
key, and the room name is a hash of the workspace key.

The protocol and rules are in `core.ts`, shared with the local dev server
(`npm run dev:relay`) and the unit tests.

## Deploy

The free Workers plan is enough to start. Its Durable Objects must use SQLite
storage, which this relay already does (`new_sqlite_classes` in
`wrangler.toml`), and it uses hibernating WebSockets, so an idle room costs
nothing. The free plan has daily limits (requests, Durable Object time,
storage writes) that a small team's chat stays well under. If a day's limit is
ever hit, the relay refuses connections until the next day; the app shows
"Offline", queues messages and still saves channel history to the shared
folder. Move to Workers Paid ($5/month for the whole account) only if that
starts happening; no code change is needed.

```sh
cd relay
npx wrangler login
npx wrangler deploy
```

`wrangler.toml` gives it the custom domain `atrium-relay.forme.md` (forme.md's
DNS is on Cloudflare) and keeps the workers.dev address as a fallback. The
app's default relay is `wss://atrium-relay.forme.md` (`src/lib/relayUrl.ts`).

Live since Dec 14, 2026 on the free Workers plan (Evan's account), deployed
from the Mac Studio.

## Sign-in (account service)

`accounts.ts` runs in a second Durable Object (`AccountService`, one
instance). It emails 6-digit codes through [Resend](https://resend.com)
(free tier: 3,000 emails a month) and signs attestations with its own
Ed25519 key. Until both secrets are set, `/auth/*` answers 503 and the app
says email sign-in isn't set up; invite links keep working.

One-time setup:

1. Resend: add the domain `forme.md`, add the DNS records it lists in
   Cloudflare (DNS only), wait for Verified, make an API key (sending only).
2. On the Mac Studio, in `relay/`:

   ```sh
   npx wrangler secret put RESEND_API_KEY        # paste the Resend key
   openssl rand -hex 32 | npx wrangler secret put ACCOUNT_SIGNING_KEY
   npx wrangler deploy
   ```

   Don't change `ACCOUNT_SIGNING_KEY` later: every sign-in is checked
   against it. Codes come from `MAIL_FROM` in `wrangler.toml`.

HTTP, all JSON: `GET /auth/key`; `POST /auth/start {email}`,
`/auth/verify {email, code, device, at, sig}` (returns the attestation and
the email's workspaces); signed requests (attestation + device signature):
`/auth/workspaces`, `/auth/remember`, `/auth/forget`, `/auth/invite`,
`/auth/lock`, `/auth/unlock`, `/auth/starter`.

### Locked copies of a workspace key

So that someone can join while no teammate is online (`src/lib/locks.ts`), the
account service keeps the workspace key in boxes it can't open. Each is
locked for a public key whose secret half is worked out from an invite link's
secret or a recovery code. Neither ever reaches this server: the invite email
says that a link exists, and the admin sends the link.

- `/auth/lock {pub, box, epoch, write, email?}` (signed): keep a box. With
  `email` it's an invite: 14 days, one computer. Without, it's your own.
- `/auth/unlock {pub}` (signed): the box, only for the email it was left for;
  `{"box": null}` in every other case.
- `/auth/relock {writes, write, epoch, items: [{pub, box}], drop: [pub]}`: the
  workspace key changed. Not signed in: `writes` are tokens made from the keys
  a computer has held, and only someone with the key inside a box can make the
  one that replaces or drops it. The service stores hashes of the tokens.

- `/auth/starter {write, box, old}` (signed) and `/auth/starter/get {write}`:
  what a newcomer needs to see a workspace (channels, people, admins; no
  messages), sealed with the workspace key (`src/lib/starter.ts`).

An app talking to a relay from before these gets 404 and carries on without
them: people wait for a teammate, as before.

## Protocol

WebSocket at `/room/<32 hex>`. Client to relay:

- `{"t":"hello","room","pubkey","at","after","sig"}`: signed with the device key, at most 5 minutes old. `after` is the last sequence number this device saw.
- `{"t":"pub","env":Envelope}`
- `{"t":"ping"}` every 45 seconds, once the relay has sent `here`. Cloudflare
  answers `{"t":"pong"}` without waking the room.
- `{"t":"who"}` when someone comes back to their window: the relay drops
  connections that stopped pinging (2.5 minutes) and sends `here` if any were.

Relay to client: `{"t":"env","seq","env"}` (buffered ones first), then
`{"t":"ready","seq"}`; `{"t":"ok","id","seq"}` after a publish;
`{"t":"error","msg"}`. `{"t":"here","who":[pubkey…]}` when someone connects or
leaves: the keys connected to this room right now, for the online dots. It's
never stored, and it tells the relay nothing it doesn't already know. An app
on an older relay never gets one and shows no dots.
