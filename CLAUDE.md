# Atrium — notes for AI agents

Calm team chat: channels, threads, DMs, nothing else. Tauri 2 (Rust) + React/TypeScript, part of the Forme suite. Design and decisions: `docs/plan.md`. What to build next, in order: `docs/roadmap.md` (tick its checklist as items land).

## Where code lives

- `src/lib/` — `events.ts` (signed event format), `envelope.ts` (sealing for the relay, DM keys, hellos), `state.ts` (events → channels, messages, threads, reactions; pure), `folder.ts` (the signed record's paths, AGENTS.md text), `layout.ts` + `pages.ts` + `pagesSync.ts` (readable folder: Images/, Files/, Chat day pages, README), `emoji.ts`, `files.ts`, `messageLinks.ts`, `search.ts`, `session.ts` (one open workspace: relay connection, folder, cache), `invite.ts` (invite links: the workspace's, and one person's, which carries a secret and no key), `lobby.ts` (a teammate's computer lets a new one in), `locks.ts` (getting in when nobody is online: locked copies of the key, opened by an invite link or a recovery code), `starter.ts` (the channels and people a newcomer sees first), `backfill.ts`, `prefs.ts` (personal settings, read marks), `personal.ts` (more device-only state: channel levels, thread marks, scroll places, sidebar order and stars, reminders, send later), `threads.ts` (threads you're in, next unread), `textEdit.ts` (formatting keys), `pairing.ts` (Forme pairing: Limn on this computer posts card updates as you; docs/forme-pairing.md), `cerno.ts` (the same for Cerno's review updates), `richText.tsx`, `mockBackend.ts` (browser build).
- `src/components/` — React, prop-driven. `useWorkspace.ts` wraps a Session for React; `useShell.ts` (sidebar order, ⌥↓, morning catch-up, time zone), `useLater.ts` (reminders, send later), `useLobby.ts` and `useLocks.ts` (letting people in; keeping the locked copies current), `JoinWaiting.tsx` + `RecoveryCode.tsx`, `useRoomScroll.ts` (keep my place). `RoomView.tsx` + `ThreadPanel.tsx`, `Lightbox.tsx`, `ContextMenu.tsx` + `messageMenu.ts`, `PersonCard.tsx`, `Popups.tsx` (notifications inside the window), `Icon.tsx` (every icon; never a text character), `EmptyState.tsx`, `RoomStart.tsx`, `SettingsDialog.tsx` (the sections; each is its own `Settings*.tsx`), `RenameWorkspace.tsx` (a `["name", …]` tag on a member event, admins only), `Avatar.tsx` (`AvatarOnline`: the green dot, from the relay's `here`).
- `src/styles.css` — `@import` barrel; real CSS in `src/styles/*.css`.
- `src-tauri/src/` — `lib.rs` (commands), `store.rs` (key, config, cache, folder files), `layout.rs` (readable names, finding files by hash, moving old history into atrium-data/), `watch.rs`, `pairing.rs` (the shared `Forme/` folder), `locus.rs` (Locus board link previews), `cerno.rs` (Cerno review link previews), `menu.rs`, `tests.rs`.
- `relay/` — `core.ts` (protocol, shared), `accounts.ts` (email sign-in, invites, locked boxes), `worker.ts` (Cloudflare), `dev-server.ts` (local).

## Rules

- The relay must never see message text or which workspace a room is. Keep sealing in `envelope.ts`; the relay only gets `verifyEnvelope`/`verifyHello`.
- An invite link's secret and a recovery code never go to the relay, not even in the email it sends. Only their public halves do.
- Every event is signed. Never trust an event whose signature fails; never let anyone but the author edit or delete a message (`state.ts`).
- Each device writes only its own record files in the shared folder (`atrium-data/.../<device>.jsonl`), appends only, and DMs never go there. Rust enforces this in `store::append_lines`. Only the page writer (`pages.ts`) writes README.md and Chat/ pages.
- When the event format changes, update `AGENTS_MD` in `src/lib/folder.ts` and bump `FORMAT_VERSION`.
- Calm by design: no red badges or counts, notifications off except DMs and @mentions, a quick set of reactions (`REACTIONS`) plus any emoji, team emoji added only by admins, at most `MAX_CHANNELS` channels. Don't add features that aren't about talking (see docs/plan.md "Not now").
- Other Forme apps never get Atrium's keys. They leave notes in the pairing folder; Atrium checks each against the other app's card and the card file, writes the text itself and posts it as the person on this computer.
- Pictures: give the box its size from the message (`pictureSize`), never percentages of the loaded image: WebKit makes those grow on every relayout, Chromium doesn't.
- Personal state (theme, Quiet mode, read marks, notification level) stays on the device.
- Keep files under ~600 lines. Relative value imports use a `.js` extension; type-only imports omit it.

## Branding

Follow **[evanviera/forme-brand](https://github.com/evanviera/forme-brand)**. `src/styles/tokens.css` is a copy of its `tokens/ui.css`; change forme-brand first. Blue only for the next action, selection, focus and unread dots. Never name the studio behind the apps. Before finishing visual work: `node scripts/check.mjs ../atrium` from a forme-brand checkout.

## Verify after changes

```sh
npm run build:web && npm run test:unit && npm run check:relay
(cd src-tauri && cargo test)
npx playwright test     # in the cloud: PW_CHROMIUM=/opt/pw-browsers/chromium
```
