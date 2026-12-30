import { describe, expect, it } from "vitest";
import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { Accounts } from "../../relay/accounts";
import { requestBytes } from "../../src/lib/account";
import { newWorkspaceKey } from "../../src/lib/envelope";
import { newSecret, publicKeyOf, signEvent, type Draft } from "../../src/lib/events";
import { makeInvite, makeJoinLink, parseInvite, parseJoinLink } from "../../src/lib/invite";
import { lockBox, lockPub, lockSecret, newInviteSecret, newRecoveryCode, openBox, parseRecovery, wantedLocks, writeToken } from "../../src/lib/locks";
import { starterEvents } from "../../src/lib/starter";
import { buildView } from "../../src/lib/state";

const at = 1_765_000_000_000;
const DAY = 86400_000;

function service() {
  const kv = new Map<string, unknown>();
  const mail: { to: string; text: string }[] = [];
  const accounts = new Accounts(
    { get: async <T>(k: string) => kv.get(k) as T | undefined, put: async (k, v) => void kv.set(k, structuredClone(v)), delete: async (k) => void kv.delete(k) },
    { send: async (to, _s, text) => void mail.push({ to, text }) },
    bytesToHex(randomBytes(32))
  );
  const computer = (email: string) => {
    const secret = newSecret();
    const att = accounts.attest(email, publicKeyOf(secret), at);
    return async (path: string, fields: Record<string, unknown>, now = at) => {
      const rest = { ...fields, att };
      const sig = bytesToHex(ed25519.sign(sha256(utf8ToBytes(`${new TextDecoder().decode(requestBytes(path, rest))}:${now}`)), hexToBytes(secret)));
      return accounts.handle(path, { ...rest, at: now, sig }, now);
    };
  };
  return { accounts, kv, mail, computer };
}

describe("locked copies of the workspace key", () => {
  it("open only with the secret they were locked for", () => {
    const s = newInviteSecret();
    const key = newWorkspaceKey();
    const box = lockBox(lockPub("invite", "ws1", s), { key, epoch: 3 });
    expect(openBox(box, lockSecret("invite", "ws1", s))).toEqual({ key, epoch: 3 });
    expect(openBox(box, lockSecret("invite", "ws2", s))).toBeNull();
    expect(openBox(box, lockSecret("recovery", "ws1", s))).toBeNull();
    expect(openBox(box, lockSecret("invite", "ws1", newInviteSecret()))).toBeNull();
  });

  it("give an invite to its email, on one computer, for two weeks", async () => {
    const { computer, kv } = service();
    const [ann, bo, boToo, cy] = [computer("ann@x.co"), computer("bo@x.co"), computer("bo@x.co"), computer("cy@x.co")];
    const s = newInviteSecret();
    const key = newWorkspaceKey();
    const pub = lockPub("invite", "ws1", s);
    const box = lockBox(pub, { key, epoch: 0 });
    await ann("/auth/lock", { pub, box, epoch: 0, write: writeToken(key), email: "Bo@x.co" });
    // What the server keeps gives away neither the key nor the token that changes it.
    const stored = JSON.stringify([...kv]);
    for (const hidden of [key, s, writeToken(key)]) expect(stored).not.toContain(hidden);
    expect(await cy("/auth/unlock", { pub })).toEqual({ box: null });
    expect(await bo("/auth/unlock", { pub })).toEqual({ box });
    expect(await bo("/auth/unlock", { pub })).toEqual({ box }); // the same computer may ask again
    expect(await boToo("/auth/unlock", { pub })).toEqual({ box: null });

    const s2 = newInviteSecret();
    const pub2 = lockPub("invite", "ws1", s2);
    await ann("/auth/lock", { pub: pub2, box, epoch: 0, write: writeToken(key), email: "bo@x.co" });
    expect(await bo("/auth/unlock", { pub: pub2 }, at + 15 * DAY)).toEqual({ box: null });
  });

  it("move to a new key only for someone who holds the old one", async () => {
    const { accounts, computer } = service();
    const [ann, mallory] = [computer("ann@x.co"), computer("mallory@x.co")];
    const code = newRecoveryCode();
    const pub = lockPub("recovery", "ws1", code);
    const [k0, k1, bad] = [newWorkspaceKey(), newWorkspaceKey(), newWorkspaceKey()];
    await ann("/auth/lock", { pub, box: lockBox(pub, { key: k0, epoch: 0, made: at }), epoch: 0, write: writeToken(k0) });
    const open = async () => openBox((await ann("/auth/unlock", { pub })).box as string, lockSecret("recovery", "ws1", code));
    const relock = (held: string[], key: string, epoch: number, drop: string[] = []) => accounts.handle("/auth/relock", { writes: held.map(writeToken), write: writeToken(key), epoch, items: [{ pub, box: lockBox(pub, { key, epoch, made: at }) }], drop }, at);

    await relock([bad], bad, 9);
    await relock([bad], bad, 9, [pub]);
    await expect(mallory("/auth/lock", { pub, box: lockBox(pub, { key: bad, epoch: 9 }), epoch: 9, write: writeToken(bad) })).rejects.toThrow("already in use");
    expect(await open()).toEqual({ key: k0, epoch: 0, made: at });

    await relock([k1, k0], k1, 1);
    expect(await open()).toEqual({ key: k1, epoch: 1, made: at });
    // Someone removed at that change still has the first key; it's no use now, and an older key never comes back.
    await relock([k0], bad, 2);
    await relock([k1, k0], k0, 0);
    expect(await open()).toEqual({ key: k1, epoch: 1, made: at });
    await relock([k1], k1, 1, [pub]);
    // Dropped, and not put back by the same request's items.
    expect(await ann("/auth/unlock", { pub })).toEqual({ box: null });
  });

  it("never puts the link in the email the server sends", async () => {
    const { computer, mail } = service();
    const ws = { id: "a".repeat(32), name: "Studio", relay: "wss://r.test" };
    await computer("ann@x.co")("/auth/invite", { email: "bo@x.co", workspace: ws, fromName: "Ann", link: true });
    expect(mail[0].text).toContain("Ann also has an invite link for you");
    expect(mail[0].text).not.toContain("/join#");
  });
});

describe("recovery codes", () => {
  it("are read however they're typed", () => {
    const code = newRecoveryCode();
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){4}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(parseRecovery(` ${code.toLowerCase().replace(/-/g, " ")} `)).toBe(code);
    expect(parseRecovery("O0Il-0000-0000-0000-0000")).toBe("0011-0000-0000-0000-0000");
    expect(parseRecovery("not a code")).toBeNull();
    expect(parseRecovery(`${code}0`)).toBeNull();
  });
});

describe("join links", () => {
  it("carry a secret for one email, and no key", () => {
    const link = { id: "a".repeat(32), name: "Studio ✦", relay: "wss://r.test", owner: "b".repeat(64), email: "bo@x.co", secret: newInviteSecret() };
    const url = makeJoinLink(link);
    expect(parseJoinLink(url)).toEqual(link);
    expect(parseJoinLink(url.replace("https://forme.md/open/atrium/join#", "atrium://join/"))).toEqual(link);
    expect(parseJoinLink(`Hi! ${url}\nthanks`)).toEqual(link);
    expect(parseInvite(url)).toBeNull();
    expect(parseJoinLink(makeInvite({ id: "x", name: "S", key: "c".repeat(64), relay: "wss://r" }))).toBeNull();
    expect(parseJoinLink("https://forme.md/open/atrium/join#aaaaaaaaaaaaaaaaaaaaaaaaaaaa")).toBeNull();
  });
});

describe("who still needs a copy", () => {
  const { accounts } = service();
  const [annS, macS, boS] = [newSecret(), newSecret(), newSecret()];
  const ann = publicKeyOf(annS);
  let t = at;
  const ev = (secret: string, d: Partial<Draft>) => signEvent({ kind: "member", room: "workspace", content: "", at: (t += 1000), ...d } as Draft, secret);
  const profile = (secret: string, email: string, tags: string[][] = []) => ev(secret, { kind: "profile", content: email, tags: [["acct", JSON.stringify(accounts.attest(email, publicKeyOf(secret), at))], ...tags] });
  const P = (c: string) => c.repeat(64);
  const view = (events: ReturnType<typeof ev>[]) => buildView(events, ann, accounts.publicKey);
  const kept = (events: ReturnType<typeof ev>[]) => [...wantedLocks(view(events)).keep.keys()].sort();

  it("invites until they're used, replaced or cancelled", () => {
    const h = [profile(annS, "ann@x.co"), ev(annS, { tags: [["invite", "bo@x.co", P("1")]] })];
    expect(kept(h)).toEqual([P("1")]);
    h.push(ev(annS, { tags: [["invite", "bo@x.co", P("2")]] }));
    expect(kept(h)).toEqual([P("2")]);
    expect([...wantedLocks(view(h)).drop]).toEqual([P("1")]);
    expect(kept([...h, ev(annS, { tags: [["uninvite", "bo@x.co"]] })])).toEqual([]);
    expect(kept([...h, profile(boS, "bo@x.co")])).toEqual([]);
    // Someone who isn't an admin can't add one.
    expect(kept([...h, profile(boS, "bo@x.co"), ev(boS, { tags: [["invite", "eve@x.co", P("3")]] })])).toEqual([]);
  });

  it("recovery codes until a newer one, a removal, or an unlinked computer", () => {
    const h = [profile(annS, "ann@x.co"), profile(macS, "ann@x.co"), profile(boS, "bo@x.co", [["rk", P("b"), String(t)]])];
    h.push(ev(annS, { kind: "profile", content: "Ann", tags: [["rk", P("a"), String(t)]] }));
    expect(kept(h)).toEqual([P("a"), P("b")]);
    // An older code that turns up later doesn't win.
    expect(kept([...h, ev(macS, { kind: "profile", content: "Ann", tags: [["rk", P("0"), String(at)]] })])).toEqual([P("a"), P("b")]);
    expect(kept([...h, ev(annS, { tags: [["remove", publicKeyOf(boS)]] })])).toEqual([P("a")]);
    // A lost laptop knew the code, whatever date it claimed for it.
    const forged = ev(macS, { kind: "profile", content: "Ann", tags: [["rk", P("c"), String(at + 9e12)]] });
    const unlink = ev(annS, { tags: [["unlink", publicKeyOf(macS)]] });
    expect(kept([...h, forged, unlink])).toEqual([P("b")]);
    expect(kept([...h, forged, unlink, ev(annS, { kind: "profile", content: "Ann", tags: [["rk", P("d"), String(t + 1000)]] })])).toEqual([P("b"), P("d")]);
  });
});

describe("what a newcomer sees first", () => {
  it("gives the same channels, people and admins, within the size limit", () => {
    const [annS, boS] = [newSecret(), newSecret()];
    const [ann, bo] = [annS, boS].map(publicKeyOf);
    let t = at;
    const ev = (secret: string, d: Partial<Draft>) => signEvent({ kind: "profile", room: "workspace", content: "", at: (t += 1000), ...d } as Draft, secret);
    const pic = (c: string, n: number) => `data:image/png;base64,${c.repeat(n)}`;
    const events = [ev(annS, { content: "Ann", tags: [["pic", pic("A", 30_000)]] }), ev(boS, { content: "Bo" }), ev(annS, { kind: "member", tags: [["admin", bo, "1"]] })];
    for (let i = 0; i < 40; i += 1) events.push(ev(annS, { kind: "channel", content: `Purpose ${i}`, tags: [["c", "general"], ["name", `General ${i}`]] }));
    for (let i = 0; i < 40; i += 1) events.push(ev(boS, { content: `Bo ${i}`, tags: [["status", `busy ${i}`, "0"]] }));
    for (let i = 0; i < 10; i += 1) events.push(ev(annS, { kind: "emoji", tags: [["name", `e${i}`], ["pic", pic("B", 30_000)]] }));
    events.push(ev(annS, { kind: "message", room: "general", content: "not this" }));
    const kept = starterEvents(events);
    expect(kept.length).toBeLessThan(15);
    expect(JSON.stringify(kept).length).toBeLessThan(151_000);
    expect(kept.some((e) => e.kind === "message")).toBe(false);
    const [full, small] = [buildView(events, ann), buildView(kept, ann)];
    expect(small.channels).toEqual(full.channels);
    expect(small.profiles).toEqual(full.profiles);
    expect(small.members).toEqual(full.members);
  });

  it("is found only by someone with the workspace key, and the old copy goes", async () => {
    const { accounts, computer } = service();
    const [k0, k1] = [newWorkspaceKey(), newWorkspaceKey()];
    const ann = computer("ann@x.co");
    const get = async (key: string) => (await accounts.handle("/auth/starter/get", { write: writeToken(key) }, at)).box;
    await ann("/auth/starter", { write: writeToken(k0), box: "AAAA", old: [] });
    expect(await get(k0)).toBe("AAAA");
    expect(await get(k1)).toBeNull();
    await ann("/auth/starter", { write: writeToken(k1), box: "BBBB", old: [writeToken(k0)] });
    expect([await get(k0), await get(k1)]).toEqual([null, "BBBB"]);
    await expect(accounts.handle("/auth/starter", { write: writeToken(k1), box: "CCCC", old: [] }, at)).rejects.toThrow("Sign in first");
  });
});
