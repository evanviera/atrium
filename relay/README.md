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

Needs a Cloudflare account on the Workers Paid plan (Durable Objects, about $5/month).

```sh
cd relay
npx wrangler login
npx wrangler deploy
```

Then give it a hostname: in `wrangler.toml`, uncomment `routes` with
`atrium-relay.forme.md` (forme.md's DNS is on Cloudflare) and deploy again.
The app's default relay is `wss://atrium-relay.forme.md`
(`src/lib/relayUrl.ts`).

## Protocol

WebSocket at `/room/<32 hex>`. Client to relay:

- `{"t":"hello","room","pubkey","at","after","sig"}`: signed with the device key, at most 5 minutes old. `after` is the last sequence number this device saw.
- `{"t":"pub","env":Envelope}`

Relay to client: `{"t":"env","seq","env"}` (buffered ones first), then
`{"t":"ready","seq"}`; `{"t":"ok","id","seq"}` after a publish;
`{"t":"error","msg"}`.
