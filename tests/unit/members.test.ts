import { describe, expect, it } from "vitest";
import { newSecret, publicKeyOf, signEvent } from "../../src/lib/events";
import { newWorkspaceKey } from "../../src/lib/envelope";
import { buildView } from "../../src/lib/state";
import { keyDraft, latestKeyEvent, openGrant } from "../../src/lib/keys";
import { markupTag, parseMarkupTags, pinNotes } from "../../src/lib/markup";
import { makeInvite, parseInvite } from "../../src/lib/invite";

const ann = newSecret();
const bo = newSecret();
const cy = newSecret();
const ANN = publicKeyOf(ann);
const BO = publicKeyOf(bo);
const CY = publicKeyOf(cy);
const at = 1_765_000_000_000;

const base = () => [
  signEvent({ kind: "profile", room: "workspace", content: "Ann", at }, ann),
  signEvent({ kind: "profile", room: "workspace", content: "Bo", at: at + 1 }, bo),
  signEvent({ kind: "profile", room: "workspace", content: "Cy", at: at + 2 }, cy)
];

describe("members", () => {
  it("guesses the owner from the earliest workspace event, or takes the one it's given", () => {
    expect(buildView(base()).members.owner).toBe(ANN);
    expect(buildView(base(), BO).members.owner).toBe(BO);
  });

  it("lets admins remove people, but not the owner, and ignores later events from the removed", () => {
    const notAdmin = signEvent({ kind: "member", room: "workspace", content: "", tags: [["remove", CY]], at: at + 10 }, bo);
    let view = buildView([...base(), notAdmin]);
    expect(view.members.removed.size).toBe(0);

    const makeAdmin = signEvent({ kind: "member", room: "workspace", content: "", tags: [["admin", BO, "1"]], at: at + 11 }, ann);
    const remove = signEvent({ kind: "member", room: "workspace", content: "", tags: [["remove", CY]], at: at + 12 }, bo);
    const removeOwner = signEvent({ kind: "member", room: "workspace", content: "", tags: [["remove", ANN]], at: at + 13 }, bo);
    const before = signEvent({ kind: "message", room: "general", content: "before", at: at + 5 }, cy);
    const after = signEvent({ kind: "message", room: "general", content: "after", at: at + 20 }, cy);
    const ch = signEvent({ kind: "channel", room: "workspace", tags: [["c", "general"]], content: "", at: at + 3 }, ann);
    view = buildView([...base(), ch, makeAdmin, remove, removeOwner, before, after]);
    expect(view.members.admins.has(BO)).toBe(true);
    expect([...view.members.removed.keys()]).toEqual([CY]);
    expect(view.profiles.has(CY)).toBe(false);
    expect(view.removedProfiles.map((p) => p.name)).toEqual(["Cy"]);
    expect(view.rooms.get("general")!.map((m) => m.text)).toEqual(["before"]);

    const restore = signEvent({ kind: "member", room: "workspace", content: "", tags: [["restore", CY]], at: at + 30 }, ann);
    expect(buildView([...base(), makeAdmin, remove, restore]).members.removed.size).toBe(0);
  });

  it("lets admins rename the workspace for everyone, and nobody else", () => {
    const name = (n: string, when: number, by: string) => signEvent({ kind: "member", room: "workspace", content: "", tags: [["name", n]], at: at + when }, by);
    expect(buildView(base()).members.name).toBeNull();
    const makeAdmin = signEvent({ kind: "member", room: "workspace", content: "", tags: [["admin", BO, "1"]], at: at + 20 }, ann);
    const events = [...base(), name("Two\n Embers ", 10, ann), name("Not yet", 11, bo), name("  ", 12, ann)];
    expect(buildView(events).members.name).toBe("Two  Embers");
    expect(buildView([...events, makeAdmin, name("Lamplight", 21, bo), name("Nope", 22, cy)]).members.name).toBe("Lamplight");
  });

  it("seals a new key for each remaining computer, and only admins' changes count", () => {
    const key = newWorkspaceKey();
    const draft = keyDraft(ann, key, 1, [ANN, BO]);
    const change = signEvent({ ...draft, at: at + 40 }, ann);
    const view = buildView([...base(), change]);
    const won = latestKeyEvent([change], view.members, view.personOf)!;
    expect(openGrant(won, bo, BO)?.key).toBe(key);
    expect(openGrant(won, ann, ANN)?.key).toBe(key);
    expect(openGrant(won, cy, CY)).toBeNull();

    const rogue = signEvent({ ...keyDraft(cy, newWorkspaceKey(), 5, [BO]), at: at + 41 }, cy);
    expect(latestKeyEvent([change, rogue], view.members, view.personOf)?.id).toBe(change.id);
  });

  it("invites carry the owner and key epoch", () => {
    const link = makeInvite({ id: "w1", name: "Studio", key: newWorkspaceKey(), relay: "wss://r", owner: ANN, epoch: 3 });
    const back = parseInvite(link)!;
    expect(back.owner).toBe(ANN);
    expect(back.epoch).toBe(3);
  });
});

describe("markup", () => {
  it("round-trips and drops bad marks", () => {
    const hash = "a".repeat(64);
    const tag = markupTag({ image: hash, marks: [{ t: "pin", c: "#ff785a", s: 4, p: [10, 20], n: 1, text: "Here" }, { t: "pen", c: "#123456", s: 4, p: [0, 0, 1, 1] }] });
    const back = parseMarkupTags([tag]);
    expect(back).toHaveLength(1);
    expect(back[0].marks).toHaveLength(1);
    expect(pinNotes(back[0].marks)).toBe("1. Here");
  });
});
