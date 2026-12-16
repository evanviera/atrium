import { describe, expect, it } from "vitest";
import { newSecret, publicKeyOf, signEvent } from "../../src/lib/events";
import { buildView } from "../../src/lib/state";
import { atriumCardText, decideNote, limnNotice, NOTE_MAX_AGE_MS, noticeText, parseLimnApp, parseNote, personFor } from "../../src/lib/pairing";

const ann = newSecret();
const bo = newSecret();
const ANN = publicKeyOf(ann);
const BO = publicKeyOf(bo);
const at = Date.UTC(2026, 11, 16);

const events = [
  signEvent({ kind: "profile", room: "workspace", content: "Ann Lee", at }, ann),
  signEvent({ kind: "channel", room: "workspace", content: "", tags: [["c", "general"], ["name", "general"]], at: at + 1 }, ann),
  signEvent({ kind: "profile", room: "workspace", content: "Bo", at: at + 2 }, bo),
  // Bo's own computer says: in vault v1, I'm Limn member m_bo.
  signEvent({ kind: "profile", room: "workspace", content: "Bo", tags: [["limn", "v1", "m_bo"]], at: at + 3 }, bo)
];
const view = buildView(events);

const LIMN = JSON.stringify({
  app: "limn",
  format: 1,
  vaults: [
    { id: "v1", name: "Studio", path: "/Drive/Studio", me: { id: "m_ann", name: "Ann" }, atrium: { workspace: "w1", channel: "general" } },
    { id: "", name: "Personal", path: "/Users/ann/Personal", me: null, atrium: null }
  ]
});

const note = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ format: 1, from: "limn", vault: "v1", workspace: "w1", channel: "general", event: "assigned", card: "card_1", by: { id: "m_ann", name: "Ann" }, people: [{ id: "m_bo", name: "Robert" }], detail: "", at, ...over });

describe("forme pairing", () => {
  it("reads Limn's card", () => {
    const vaults = parseLimnApp(LIMN)!;
    expect(vaults.map((v) => v.path)).toEqual(["/Drive/Studio", "/Users/ann/Personal"]);
    expect(vaults[0].atrium).toEqual({ workspace: "w1", channel: "general" });
    expect(vaults[1].atrium).toBeNull();
    expect(parseLimnApp("{nope")).toBeNull();
    expect(parseLimnApp(JSON.stringify({ app: "atrium", vaults: [] }))).toBeNull();
  });

  it("keeps channels of workspaces that aren't open", () => {
    const first = atriumCardText(null, [{ id: "w1", name: "Studio" }, { id: "w2", name: "Client" }], { id: "w2", name: "Client", channels: [{ id: "general", name: "general" }] });
    const second = JSON.parse(atriumCardText(first, [{ id: "w1", name: "Studio" }, { id: "w2", name: "Client" }], { id: "w1", name: "Studio", channels: [{ id: "design", name: "design" }] }));
    expect(second.workspaces).toEqual([
      { id: "w1", name: "Studio", channels: [{ id: "design", name: "design" }] },
      { id: "w2", name: "Client", channels: [{ id: "general", name: "general" }] }
    ]);
  });

  it("matches Limn members to people: their own link first, then a single name", () => {
    expect(personFor(view, "v1", { id: "m_bo", name: "Robert" })).toBe(BO);
    expect(personFor(view, "v1", { id: "m_x", name: "ann" })).toBe(ANN);
    expect(personFor(view, "v2", { id: "m_bo", name: "Robert" })).toBeNull();
  });

  it("matches by verified email before anything else", () => {
    // Ann's verified sign-in email; Bo has none. A typed email that matches nobody falls through.
    const signed = { ...view, emails: new Map([[ANN, "ann@studio.co"]]) };
    expect(personFor(signed, "v1", parseNote(note({ people: [{ id: "m_bo", name: "Robert", email: "ANN@studio.co " }] }))!.people[0])).toBe(ANN);
    expect(personFor(signed, "v1", { id: "m_bo", name: "Robert", email: "nobody@studio.co" })).toBe(BO);
    expect(parseNote(note({ people: [{ id: "m_bo", name: "Robert", email: "not an email" }] }))!.people[0].email).toBeUndefined();
  });

  it("shares the verified email per workspace and keeps it for workspaces not open", () => {
    const first = atriumCardText(null, [{ id: "w1", name: "Studio" }, { id: "w2", name: "Client" }], { id: "w1", name: "Studio", channels: [], email: "ann@studio.co" });
    const second = JSON.parse(atriumCardText(first, [{ id: "w1", name: "Studio" }, { id: "w2", name: "Client" }], { id: "w2", name: "Client", channels: [] }));
    expect(second.workspaces[0].email).toBe("ann@studio.co");
    expect(second.workspaces[1].email).toBeUndefined();
  });

  it("writes the message itself, tags the right people and marks it as from Limn", () => {
    const d = limnNotice(parseNote(note())!, "Homepage **hero**", view);
    expect(d.room).toBe("general");
    expect(d.content).toBe("assigned **Homepage hero** to @Bo\nhttps://limn.forme.md/open/card/card_1");
    expect(d.tags).toEqual([["via", "limn"], ["p", BO]]);
    expect(noticeText(d.content)).toBe("assigned **Homepage hero** to @Bo");
    const m = limnNotice(parseNote(note({ event: "mention", detail: "can you   look?", people: [{ id: "m_bo", name: "Bo" }, { id: "m_z", name: "Zed" }] }))!, "Hero", view);
    expect(m.content.split("\n")[0]).toBe("mentioned @Bo and Zed on **Hero**: “can you look?”");
  });

  it("posts only for linked vaults, the open workspace and fresh notes", () => {
    const vaults = parseLimnApp(LIMN);
    const n = (o?: Record<string, unknown>) => parseNote(note(o))!;
    expect(decideNote(n(), vaults, "w1", ["w1"], view, at).act).toBe("post");
    expect(decideNote(n(), vaults, "w1", ["w1"], view, at + NOTE_MAX_AGE_MS + 1).act).toBe("drop");
    expect(decideNote(n({ workspace: "w2" }), vaults, "w1", ["w1", "w2"], view, at).act).toBe("wait");
    expect(decideNote(n({ workspace: "w9" }), vaults, "w1", ["w1"], view, at).act).toBe("drop");
    expect(decideNote(n({ channel: "design" }), vaults, "w1", ["w1"], view, at).act).toBe("drop");
    expect(decideNote(n({ vault: "v9" }), vaults, "w1", ["w1"], view, at).act).toBe("drop");
    expect(decideNote(n(), null, "w1", ["w1"], view, at).act).toBe("wait");
    expect(parseNote(note({ event: "deleted" }))).toBeNull();
    expect(parseNote(note({ card: "../x" }))).toBeNull();
  });
});
