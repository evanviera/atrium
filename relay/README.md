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
`/auth/workspaces`, `/auth/remember`, `/auth/forget`, `/auth/invite`.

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
