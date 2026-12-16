import { describe, expect, it } from "vitest";
import { newSecret, publicKeyOf, signEvent } from "../../src/lib/events";
import { buildView } from "../../src/lib/state";
import { buildPages, pageWriter } from "../../src/lib/pages";

const ann = newSecret();
const bo = newSecret();
const ANN = publicKeyOf(ann);
const BO = publicKeyOf(bo);
const at = new Date(2026, 11, 16, 9, 30).getTime();
const H = 3_600_000;

const events = () => [
  signEvent({ kind: "profile", room: "workspace", content: "Ann", at }, ann),
  signEvent({ kind: "channel", room: "workspace", content: "Everything", tags: [["c", "general"], ["name", "general"]], at: at + 1 }, ann),
  signEvent({ kind: "profile", room: "workspace", content: "Bo", at: at + 2 }, bo),
  signEvent({ kind: "member", room: "workspace", content: "", tags: [["admin", BO, "1"]], at: at + 3 }, ann)
];

describe("readable pages", () => {
  it("the owner's computer writes them, or an active admin's after a quiet day", () => {
    const evs = events();
    const view = buildView(evs);
    expect(pageWriter(view, evs, at + H)).toBe(ANN);
    const later = [...evs, signEvent({ kind: "message", room: "general", content: "hi", at: at + 30 * H }, bo)];
    expect(pageWriter(buildView(later), later, at + 31 * H)).toBe(BO);
  });

  it("puts each day of a channel on its own page, with replies under their message", () => {
    const first = signEvent({ kind: "message", room: "general", content: "Morning <b>all</b>\n# not a heading", at: at + 10 }, ann);
    const evs = [
      ...events(),
      first,
      signEvent({ kind: "message", room: "general", content: "Morning!", tags: [["reply", first.id]], at: at + 20 }, bo),
      signEvent({ kind: "message", room: "general", content: "Next day", at: at + 25 * H }, bo)
    ];
    const pages = buildPages(buildView(evs), "Studio");
    const paths = pages.map((p) => p.path).sort();
    expect(paths).toEqual(["Chat/general/2026/2026-12-16.md", "Chat/general/2026/2026-12-17.md", "README.md"]);
    const day = pages.find((p) => p.path.endsWith("12-16.md"))!.text;
    expect(day).toMatch(/^# #general · /);
    expect(day).toContain("**Ann** · ");
    expect(day).toContain("Morning &lt;b>all&lt;/b>");
    expect(day).toContain("\\# not a heading");
    expect(day).toContain("> **Bo** · ");
    expect(pages.find((p) => p.path === "README.md")!.text).toContain("- #general: Everything");
  });
});
