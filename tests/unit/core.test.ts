import { describe, expect, it } from "vitest";
import { dmRoom, newSecret, parseLines, publicKeyOf, signEvent, verifyEvent } from "../../src/lib/events";
import { dmKey, newWorkspaceKey, open, relayRoom, seal, signHello, verifyEnvelope, verifyHello } from "../../src/lib/envelope";
import { buildView, findMentions, MAX_CHANNELS } from "../../src/lib/state";
import { folderPath, isHistoryFile } from "../../src/lib/folder";
import { makeInvite, parseInvite } from "../../src/lib/invite";
import { handleMessage, MemoryStore, type Connection } from "../../relay/core";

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
    expect(msgs[0].reactions).toEqual([{ emoji: "❤️", by: [ANN] }]);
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
    expect(folderPath(e)).toBe(`channels/design/2026-12-11.${ANN.slice(0, 12)}.jsonl`);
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

  it("refuses a hello for another room", async () => {
    const store = new MemoryStore();
    const a = client(ann);
    await handleMessage("room-a", a.conn, JSON.stringify(signHello("room-b", ann, a.pub, 0)), store, () => [a.conn]);
    expect(a.got).toEqual([{ t: "closed" }]);
  });
});
