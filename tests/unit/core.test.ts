import { describe, expect, it } from "vitest";
import { dmRoom, newSecret, parseLines, publicKeyOf, signEvent, verifyEvent } from "../../src/lib/events";
import { dmKey, newWorkspaceKey, open, relayRoom, seal, signHello, verifyEnvelope, verifyHello } from "../../src/lib/envelope";
import { buildView, findMentions, MAX_CHANNELS } from "../../src/lib/state";
import { folderPath, isHistoryFile } from "../../src/lib/folder";
import { makeInvite, parseInvite } from "../../src/lib/invite";
import { dropGone, GONE_MS, handleMessage, MemoryStore, PING, sendPresence, type Connection } from "../../relay/core";

const ann = newSecret();
const bo = newSecret();
const cy = newSecret();
const ANN = publicKeyOf(ann);
const BO = publicKeyOf(bo);

describe("events", () => {
  it("signs and verifies, and rejects tampering", () => {
    const e = signEvent({ kind: "message", room: "general", content: "hi" }, ann);
    expect(verifyEvent(e)).toBe(true);
    expect(verifyEvent({ ...e, content: "bye" })).toBe(false);
    expect(verifyEvent({ ...e, pubkey: BO })).toBe(false);
  });

  it("parses JSON lines and skips bad ones", () => {
    const e = signEvent({ kind: "message", room: "general", content: "hi" }, ann);
    const text = `${JSON.stringify(e)}\n{"half":\n${JSON.stringify({ ...e, content: "x" })}\n`;
    expect(parseLines(text).map((x) => x.id)).toEqual([e.id]);
  });
});

describe("view", () => {
  it("builds channels, threads, edits, deletes and reactions", () => {
    const at = 1_765_000_000_000;
    const ch = signEvent({ kind: "channel", room: "workspace", tags: [["c", "general"], ["name", "general"]], content: "", at }, ann);
    const p1 = signEvent({ kind: "profile", room: "workspace", content: "Ann", at }, ann);
    const p2 = signEvent({ kind: "profile", room: "workspace", content: "Bo", at }, bo);
    const m1 = signEvent({ kind: "message", room: "general", content: "hello", at: at + 1 }, ann);
    const r1 = signEvent({ kind: "message", room: "general", content: "hey", tags: [["reply", m1.id]], at: at + 2 }, bo);
    const ed = signEvent({ kind: "edit", room: "general", content: "hello all", tags: [["e", m1.id]], at: at + 3 }, ann);
    const badEdit = signEvent({ kind: "edit", room: "general", content: "hacked", tags: [["e", m1.id]], at: at + 4 }, bo);
    const like = signEvent({ kind: "react", room: "general", content: "👍", tags: [["e", m1.id]], at: at + 5 }, bo);
    const unlike = signEvent({ kind: "react", room: "general", content: "👍", tags: [["e", m1.id], ["off", "1"]], at: at + 6 }, bo);
    const heart = signEvent({ kind: "react", room: "general", content: "❤️", tags: [["e", m1.id]], at: at + 7 }, ann);
    const custom = signEvent({ kind: "react", room: "general", content: "🦄", tags: [["e", m1.id]], at: at + 7 }, ann);
    const m2 = signEvent({ kind: "message", room: "general", content: "oops", at: at + 8 }, bo);
    const del = signEvent({ kind: "delete", room: "general", content: "", tags: [["e", m2.id]], at: at + 9 }, bo);
    const view = buildView([del, m2, custom, heart, unlike, like, badEdit, ed, r1, m1, p2, p1, ch]);
    expect(view.channels.map((c) => c.id)).toEqual(["general"]);
    expect(view.profiles.get(BO)?.name).toBe("Bo");
    const msgs = view.rooms.get("general")!;
    expect(msgs).toHaveLength(1);
    expect(msgs[0].text).toBe("hello all");
    expect(msgs[0].edited).toBe(true);
    expect(msgs[0].replies.map((r) => r.text)).toEqual(["hey"]);
    // Any emoji counts since 0.4 (the quick six come first).
    expect(msgs[0].reactions).toEqual([{ emoji: "❤️", by: [ANN] }, { emoji: "🦄", by: [ANN] }]);
  });

  it("caps the number of channels", () => {
    const evs = Array.from({ length: MAX_CHANNELS + 3 }, (_, i) => signEvent({ kind: "channel", room: "workspace", tags: [["c", `c${i}`]], content: "", at: 1000 + i }, ann));
    expect(buildView(evs).channels).toHaveLength(MAX_CHANNELS);
  });

  it("finds mentions by name", () => {
    const people = [{ pubkey: ANN, name: "Ann" }, { pubkey: BO, name: "Ann Lee" }];
    expect(findMentions("hi @ann lee and @Annabel", people)).toEqual([BO]);
    expect(findMentions("thanks @Ann!", people)).toEqual([ANN]);
  });
});

describe("folder", () => {
  it("puts channel events in per-device day files and keeps DMs out", () => {
    const e = signEvent({ kind: "message", room: "design", content: "x", at: Date.UTC(2026, 11, 11, 23) }, ann);
    expect(folderPath(e)).toBe(`atrium-data/channels/design/2026-12-11.${ANN.slice(0, 12)}.jsonl`);
    expect(isHistoryFile(folderPath(e)!)).toBe(true);
    expect(folderPath(signEvent({ kind: "message", room: dmRoom(ANN, BO), content: "x" }, ann))).toBeNull();
    expect(isHistoryFile("../etc/passwd")).toBe(false);
  });
});

describe("envelopes", () => {
  const key = newWorkspaceKey();
  const room = relayRoom(key);

  it("seals channel events with the workspace key", () => {
    const e = signEvent({ kind: "message", room: "general", content: "secret plans" }, ann);
    const env = seal(e, key, room, ann);
    expect(verifyEnvelope(env)).toBe(true);
    expect(env.box).not.toContain("secret");
    expect(open(env, key)?.id).toBe(e.id);
    expect(open(env, newWorkspaceKey())).toBeNull();
  });

  it("seals DMs so only the two people can open them", () => {
    const e = signEvent({ kind: "message", room: dmRoom(ANN, BO), content: "psst" }, ann);
    const env = seal(e, dmKey(ann, BO), room, ann, BO);
    expect(dmKey(ann, BO)).toBe(dmKey(bo, ANN));
    expect(open(env, dmKey(bo, ANN))?.content).toBe("psst");
    expect(open(env, dmKey(cy, ANN))).toBeNull();
  });

  it("refuses an envelope whose inner event is by someone else", () => {
    const e = signEvent({ kind: "message", room: "general", content: "x" }, bo);
    expect(open(seal(e, key, room, ann), key)).toBeNull();
  });

  it("checks hellos and refuses old ones", () => {
    const h = signHello(room, ann, ANN, 0);
    expect(verifyHello(h)).toBe(true);
    expect(verifyHello({ ...h, pubkey: BO })).toBe(false);
    expect(verifyHello(h, Date.now() + 10 * 60_000)).toBe(false);
  });
});

describe("invites", () => {
  it("round-trips", () => {
    const i = { id: "w1", name: "Studio", key: newWorkspaceKey(), relay: "wss://relay.example" };
    expect(parseInvite(`Join us: ${makeInvite(i)}`)).toEqual(i);
    expect(parseInvite("atrium:join/nope")).toBeNull();
  });
});

describe("relay", () => {
  function client(secret: string) {
    const got: { t: string; seq?: number }[] = [];
    const conn: Connection = { pubkey: null, send: (d) => got.push(JSON.parse(d)), close: () => got.push({ t: "closed" }) };
    return { conn, got, pub: publicKeyOf(secret), secret };
  }

  it("forwards, buffers for later, and delivers DMs only to the two people", async () => {
    const key = newWorkspaceKey();
    const room = relayRoom(key);
    const store = new MemoryStore();
    const a = client(ann);
    const b = client(bo);
    const c = client(cy);
    const all = () => [a.conn, b.conn];
    await handleMessage(room, a.conn, JSON.stringify(signHello(room, ann, a.pub, 0)), store, all);
    await handleMessage(room, b.conn, JSON.stringify(signHello(room, bo, b.pub, 0)), store, all);
    const msg = seal(signEvent({ kind: "message", room: "general", content: "hi" }, ann), key, room, ann);
    await handleMessage(room, a.conn, JSON.stringify({ t: "pub", env: msg }), store, all);
    expect(b.got.filter((m) => m.t === "env")).toHaveLength(1);
    expect(a.got.at(-1)).toMatchObject({ t: "ok", seq: 1 });

    const dm = seal(signEvent({ kind: "message", room: dmRoom(ANN, BO), content: "psst" }, ann), dmKey(ann, BO), room, ann, BO);
    await handleMessage(room, a.conn, JSON.stringify({ t: "pub", env: dm }), store, all);
    // Cy joins late: gets the channel message from the buffer, not the DM.
    await handleMessage(room, c.conn, JSON.stringify(signHello(room, cy, c.pub, 0)), store, () => [a.conn, b.conn, c.conn]);
    expect(c.got.filter((m) => m.t === "env").map((m) => m.seq)).toEqual([1]);
    expect(c.got.at(-1)).toMatchObject({ t: "ready", seq: 2 });

    // Someone can't send as another person.
    const forged = seal(signEvent({ kind: "message", room: "general", content: "x" }, bo), key, room, bo);
    await handleMessage(room, a.conn, JSON.stringify({ t: "pub", env: forged }), store, all);
    expect(a.got.at(-1)).toMatchObject({ t: "error" });
  });

  it("says who's here: on joining, on leaving, and when a computer goes quiet", async () => {
    const room = relayRoom(newWorkspaceKey());
    const store = new MemoryStore();
    const a = client(ann);
    const b = client(bo);
    const stranger = client(cy);
    const all = () => [a.conn, b.conn, stranger.conn];
    const here = (c: typeof a) => (c.got.filter((m) => m.t === "here").at(-1) as { who?: string[] } | undefined)?.who;
    const t0 = Date.now();
    await handleMessage(room, a.conn, JSON.stringify(signHello(room, ann, a.pub, 0)), store, all, t0);
    expect(here(a)).toEqual([a.pub]);
    await handleMessage(room, b.conn, JSON.stringify(signHello(room, bo, b.pub, 0)), store, all, t0);
    expect(here(a)).toEqual([a.pub, b.pub].sort());
    // Someone connected who hasn't proved who they are is told nothing.
    expect(stranger.got).toEqual([]);

    await handleMessage(room, a.conn, PING, store, all, t0);
    await handleMessage(room, b.conn, PING, store, all, t0);
    expect(a.got.at(-1)).toEqual({ t: "pong" });
    // Bo's computer sleeps without closing; Ann comes back to the window later.
    const later = t0 + GONE_MS + 1;
    await handleMessage(room, a.conn, PING, store, all, later);
    await handleMessage(room, a.conn, '{"t":"who"}', store, all, later);
    expect(here(a)).toEqual([a.pub]);
    expect(b.got.at(-1)).toEqual({ t: "closed" });

    // An app from before pings is never dropped for being quiet.
    const old = client(bo);
    old.conn.pubkey = old.pub;
    expect(dropGone([old.conn], later)).toBe(false);
    sendPresence([a.conn, old.conn]);
    expect(here(a)).toEqual([a.pub, old.pub].sort());
  });

  it("refuses a hello for another room", async () => {
    const store = new MemoryStore();
    const a = client(ann);
    await handleMessage("room-a", a.conn, JSON.stringify(signHello("room-b", ann, a.pub, 0)), store, () => [a.conn]);
    expect(a.got).toEqual([{ t: "closed" }]);
  });
});

describe("linked computers", () => {
  const laptop = newSecret();
  const LAPTOP = publicKeyOf(laptop);
  const ws = "workspace";

  it("needs both the claim and a confirmation from that person", () => {
    const at = 2_000_000_000_000;
    const name = signEvent({ kind: "profile", room: ws, content: "Ann", at }, ann);
    const claim = signEvent({ kind: "link", room: ws, content: "", tags: [["as", ANN], ["t", "x"]], at: at + 1 }, laptop);
    const fromLaptop = signEvent({ kind: "message", room: "general", content: "from my laptop", at: at + 3 }, laptop);
    // Without confirmation the laptop is its own (nameless) person.
    expect(buildView([name, claim, fromLaptop]).rooms.get("general")![0].author).toBe(LAPTOP);
    // Bo can't confirm it for Ann.
    const boConfirms = signEvent({ kind: "link", room: ws, content: "", tags: [["add", LAPTOP]], at: at + 2 }, bo);
    expect(buildView([name, claim, boConfirms, fromLaptop]).rooms.get("general")![0].author).toBe(LAPTOP);
    const annConfirms = signEvent({ kind: "link", room: ws, content: "", tags: [["add", LAPTOP]], at: at + 2 }, ann);
    const view = buildView([fromLaptop, annConfirms, claim, name]);
    expect(view.rooms.get("general")![0].author).toBe(ANN);
    expect(view.devices.get(ANN)).toEqual(expect.arrayContaining([ANN, LAPTOP]));
    // The laptop may edit what Ann wrote on her desktop.
    const m = signEvent({ kind: "message", room: "general", content: "typo", at: at + 4 }, ann);
    const fix = signEvent({ kind: "edit", room: "general", content: "fixed", tags: [["e", m.id]], at: at + 5 }, laptop);
    expect(buildView([name, claim, annConfirms, m, fix]).rooms.get("general")!.find((x) => x.id === m.id)!.text).toBe("fixed");
  });

  it("ignores a DM whose author isn't in the room", () => {
    const fake = signEvent({ kind: "message", room: dmRoom(ANN, publicKeyOf(cy)), content: "hi", at: 1 }, bo);
    expect(buildView([fake]).rooms.get(dmRoom(ANN, publicKeyOf(cy)))).toBeUndefined();
  });

  it("link codes round-trip", () => {
    const i = { id: "w1", name: "Studio", key: newWorkspaceKey(), relay: "wss://r", link: { person: ANN, personName: "Ann", token: "abc" } };
    expect(parseInvite(makeInvite(i))).toEqual(i);
  });
});

describe("search", async () => {
  const { search } = await import("../../src/lib/search");
  it("finds every word, in replies and by name, newest first, not others' DMs", () => {
    const at = 1_000;
    const evs = [
      signEvent({ kind: "channel", room: "workspace", tags: [["c", "general"]], content: "", at }, ann),
      signEvent({ kind: "profile", room: "workspace", content: "Bo Berg", at }, bo),
      signEvent({ kind: "message", room: "general", content: "The pitch board is ready", at: at + 1 }, ann)
    ];
    const root = evs[2];
    evs.push(signEvent({ kind: "message", room: "general", content: "board looks great", tags: [["reply", root.id]], at: at + 2 }, bo));
    evs.push(signEvent({ kind: "message", room: dmRoom(BO, publicKeyOf(cy)), content: "secret board", at: at + 3 }, bo));
    const view = buildView(evs);
    expect(search(view, ANN, "BOARD").map((h) => h.message.text)).toEqual(["board looks great", "The pitch board is ready"]);
    expect(search(view, ANN, "berg great")).toHaveLength(1);
    expect(search(view, ANN, "")).toEqual([]);
  });
});
