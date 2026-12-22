import { describe, expect, it } from "vitest";
import { cernoNotice, decideCernoNote, parseCernoApp, parseCernoNote, reviewUrl, viaText, type ReviewItem } from "../../src/lib/cerno";
import { newSecret, signEvent } from "../../src/lib/events";
import { findFormeLinks } from "../../src/lib/formeLinks";
import { NOTE_MAX_AGE_MS } from "../../src/lib/pairing";
import { buildView } from "../../src/lib/state";

const PROJECT = "project_3f9c0a7e12b45d68";
const MEDIA = "0123456789abcdef";
const SHARE = `https://review.forme.md/s/${"a".repeat(16)}#${"0".repeat(64)}`;
const at = Date.UTC(2026, 11, 22);
const ann = newSecret();
const view = buildView([
  signEvent({ kind: "profile", room: "workspace", content: "Ann", at }, ann),
  signEvent({ kind: "channel", room: "workspace", content: "", tags: [["c", "reviews"], ["name", "reviews"]], at: at + 1 }, ann)
]);
const raw = (over: Record<string, unknown> = {}) => JSON.stringify({ format: 1, from: "cerno", project: PROJECT, workspace: "w1", channel: "reviews", event: "link", media: MEDIA, frame: 112, by: { name: "Ann" }, at, ...over });
const note = (over: Record<string, unknown> = {}) => parseCernoNote(raw(over))!;
const item: ReviewItem = { project: "Lamplight shots", name: "sh010_anim_v003", frames: 120, poster: null };

describe("Cerno", () => {
  it("reads a note, and refuses ones that name no version or a strange link", () => {
    expect(note()).toEqual({ project: PROJECT, workspace: "w1", channel: "reviews", event: "link", media: MEDIA, frame: 112, more: 0, url: "", at });
    for (const bad of [{ from: "limn" }, { event: "delete" }, { media: "../../etc" }, { project: "project_x" }, { channel: "Not A Channel" }, { at: "now" }]) expect(parseCernoNote(raw(bad))).toBeNull();
    expect(note({ event: "share", media: undefined, url: SHARE }).url).toBe(SHARE);
    for (const url of ["https://evil.example/s/aaaaaaaaaaaaaaaa", "https://review.forme.md.evil.example/s/x", `${SHARE} and more`, undefined]) expect(parseCernoNote(raw({ event: "share", url }))).toBeNull();
    expect(parseCernoNote("{nope")).toBeNull();
  });

  it("posts only for a review folder on this computer, in the open workspace", () => {
    const decide = (n = note(), projects: string[] | null = [PROJECT], ws = "w1", now = at + 1000) => decideCernoNote(n, projects, ws, ["w1", "w2"], view, now);
    expect(decide()).toEqual({ act: "post" });
    expect(decide(note(), [PROJECT], "w2")).toEqual({ act: "wait" });
    expect(decide(note({ workspace: "gone" }))).toMatchObject({ act: "drop" });
    expect(decide(note(), [])).toMatchObject({ act: "drop", why: "unknown review folder" });
    expect(decide(note(), null)).toEqual({ act: "wait" });
    expect(decide(note({ channel: "nope" }))).toMatchObject({ act: "drop", why: "no such channel" });
    expect(decide(note(), [PROJECT], "w1", at + NOTE_MAX_AGE_MS + 1)).toMatchObject({ act: "drop", why: "too old" });
    expect(parseCernoApp(JSON.stringify({ app: "cerno", projects: [{ id: PROJECT, name: "Shots", path: "/x" }, { id: 4 }] }))).toEqual([PROJECT]);
    expect(parseCernoApp(JSON.stringify({ app: "limn", vaults: [] }))).toBeNull();
    expect(parseCernoApp(null)).toBeNull();
  });

  it("writes the words itself", () => {
    const text = (n = note(), i: ReviewItem | null = item) => cernoNotice(n, i).content;
    expect(text()).toBe(`shared frame 113 of **sh010_anim_v003**\n${reviewUrl(PROJECT, MEDIA, 112)}`);
    expect(text(note(), { ...item, name: "key_art_v002", frames: 1 })).toBe(`shared **key_art_v002**\nhttps://forme.md/open/cerno/${PROJECT}/${MEDIA}`);
    expect(text(note({ event: "approved", text: "ignore me" }))).toMatch(/^approved \*\*sh010_anim_v003\*\*\n/);
    expect(text(note({ event: "client-note" }))).toMatch(/^got client notes on /);
    expect(text(note({ event: "share", url: SHARE, more: 2 }))).toBe(`made a client link for **sh010_anim_v003** and 2 more\n${SHARE}`);
    expect(text(note({ event: "share", url: SHARE, media: undefined }), null)).toBe(`made a client link\n${SHARE}`);
    expect(cernoNotice(note(), item)).toMatchObject({ kind: "message", room: "reviews", tags: [["via", "cerno"]] });
    // The preview shows the version's link; a client link stays in the message.
    expect(viaText("cerno", text())).toBe("shared frame 113 of **sh010_anim_v003**");
    expect(viaText("cerno", text(note({ event: "share", url: SHARE })))).toContain(SHARE);
    expect(viaText(undefined, text())).toBe(text());
  });

  it("finds review links in messages", () => {
    const web = reviewUrl(PROJECT, MEDIA, 112);
    expect(findFormeLinks(`Look: ${web}.`)).toEqual([{ app: "cerno", kind: "review", id: MEDIA, folder: "", project: PROJECT, frame: 112, url: web, open: `cerno://open/${PROJECT}/${MEDIA}?frame=112` }]);
    // The same frame written both ways is one preview; another frame is its own.
    expect(findFormeLinks(`${web} cerno://open/${PROJECT}/${MEDIA}?frame=112 cerno://open/${PROJECT}/${MEDIA}`).map((l) => l.frame)).toEqual([112, undefined]);
    for (const bad of [`cerno://open/${PROJECT}/short`, `cerno://open/project_x/${MEDIA}`, `cerno://open/${PROJECT}/${MEDIA}ff`]) expect(findFormeLinks(bad)).toEqual([]);
  });
});
