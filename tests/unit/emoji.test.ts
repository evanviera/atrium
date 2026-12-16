import { describe, expect, it } from "vitest";
import { newSecret, publicKeyOf, signEvent, WORKSPACE_ROOM } from "../../src/lib/events";
import { buildView } from "../../src/lib/state";
import { isReaction, isUnicodeEmoji, matchEmoji } from "../../src/lib/emoji";

const ann = newSecret();
const bo = newSecret();
const ANN = publicKeyOf(ann);
const BO = publicKeyOf(bo);
const PIC = "data:image/webp;base64,UklGRg==";
let t = Date.UTC(2026, 11, 16);
const ev = (secret: string, kind: Parameters<typeof signEvent>[0]["kind"], room: string, content: string, tags: string[][] = []) => signEvent({ kind, room, content, tags, at: (t += 1000) }, secret);

describe("emoji", () => {
  it("knows an emoji from other text", () => {
    for (const e of ["👍", "❤️", "👍🏽", "👩‍💻", "🇯🇵", "1️⃣"]) expect(isUnicodeEmoji(e)).toBe(true);
    for (const e of ["a", "👍 x", "", ":)", "<img>"]) expect(isUnicodeEmoji(e)).toBe(false);
    expect(isReaction(":party_parrot:")).toBe(true);
    expect(isReaction(":Bad Name:")).toBe(false);
  });

  it("finds by word starts", () => {
    const items = [{ e: "🚀", n: "rocket" }, { e: "🎉", n: "party popper" }, { e: ":party:", n: "party" }];
    expect(matchEmoji(items, "pop").map((i) => i.e)).toEqual(["🎉"]);
    expect(matchEmoji(items, "part").map((i) => i.e)).toEqual(["🎉", ":party:"]);
  });

  it("only the owner and admins add team emoji; any emoji reacts", () => {
    const events = [
      ev(ann, "profile", WORKSPACE_ROOM, "Ann"),
      ev(bo, "profile", WORKSPACE_ROOM, "Bo"),
      ev(ann, "channel", WORKSPACE_ROOM, "", [["c", "general"], ["name", "general"]]),
      ev(ann, "emoji", WORKSPACE_ROOM, "", [["name", "ship"], ["pic", PIC]]),
      ev(bo, "emoji", WORKSPACE_ROOM, "", [["name", "sneaky"], ["pic", PIC]]),
      ev(ann, "emoji", WORKSPACE_ROOM, "", [["name", "gone"], ["pic", PIC]]),
      ev(ann, "emoji", WORKSPACE_ROOM, "", [["name", "gone"], ["off", "1"]])
    ];
    const msg = ev(ann, "message", "general", "hi");
    events.push(msg, ev(bo, "react", "general", "🚀", [["e", msg.id]]), ev(bo, "react", "general", ":ship:", [["e", msg.id]]), ev(bo, "react", "general", "not an emoji", [["e", msg.id]]), ev(bo, "react", "general", "👍", [["e", msg.id]]));
    const view = buildView(events, ANN);
    expect([...view.emoji.keys()]).toEqual(["ship"]);
    expect(view.rooms.get("general")![0].reactions.map((r) => r.emoji)).toEqual(["👍", "🚀", ":ship:"]);
  });

  it("a profile picture stays until it's changed or removed", () => {
    const a = ev(ann, "profile", WORKSPACE_ROOM, "Ann", [["pic", PIC]]);
    const rename = ev(ann, "profile", WORKSPACE_ROOM, "Ann Lee");
    expect(buildView([a, rename], ANN).profiles.get(ANN)).toEqual({ pubkey: ANN, name: "Ann Lee", pic: PIC });
    const off = ev(ann, "profile", WORKSPACE_ROOM, "Ann Lee", [["pic", ""]]);
    expect(buildView([a, rename, off], ANN).profiles.get(ANN)?.pic).toBeUndefined();
    const bad = ev(bo, "profile", WORKSPACE_ROOM, "Bo", [["pic", "javascript:alert(1)"]]);
    expect(buildView([bad], ANN).profiles.get(BO)?.pic).toBeUndefined();
  });
});
