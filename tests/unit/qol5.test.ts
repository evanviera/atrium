import { describe, expect, it } from "vitest";
import { newSecret, signEvent } from "../../src/lib/events";
import { buildView, liveStatus } from "../../src/lib/state";
import { wrapSelection } from "../../src/lib/textEdit";
import { arrange, laterTimes, moveInOrder } from "../../src/lib/personal";
import { myThreads, nextUnread } from "../../src/lib/threads";
import { differentClock, whenText } from "../../src/lib/time";

describe("formatting keys", () => {
  it("wraps the selection, and unwraps it again", () => {
    const w = wrapSelection("make this bold", 5, 9, "**");
    expect(w).toEqual({ text: "make **this** bold", start: 7, end: 11 });
    expect(wrapSelection(w.text, w.start, w.end, "**")).toEqual({ text: "make this bold", start: 5, end: 9 });
  });
  it("puts marks around the caret when nothing is selected", () => {
    expect(wrapSelection("ab", 1, 1, "`")).toEqual({ text: "a``b", start: 2, end: 2 });
  });
});

describe("sidebar order", () => {
  it("keeps the saved order and puts new channels at the end", () => {
    const list = ["a", "b", "c", "d"].map((id) => ({ id }));
    expect(arrange(list, ["c", "a"]).map((c) => c.id)).toEqual(["c", "a", "b", "d"]);
  });
  it("moves a channel before another, or to the end", () => {
    expect(moveInOrder(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
    expect(moveInOrder(["a", "b", "c"], "a", null)).toEqual(["b", "c", "a"]);
  });
  it("finds the next room with something new, wrapping round", () => {
    const unread = new Set(["a", "d"]);
    expect(nextUnread(["a", "b", "c", "d"], "b", (r) => unread.has(r))).toBe("d");
    expect(nextUnread(["a", "b", "c", "d"], "d", (r) => unread.has(r))).toBe("a");
    expect(nextUnread(["a", "b"], "a", (r) => r === "a")).toBe(null);
  });
});

describe("later", () => {
  it("offers an hour from now, tomorrow morning and Monday morning", () => {
    const now = new Date(2026, 11, 17, 14, 30); // a Thursday
    const [hour, tomorrow, monday] = laterTimes(now);
    expect(hour.at).toBe(now.getTime() + 3_600_000);
    expect(new Date(tomorrow.at)).toEqual(new Date(2026, 11, 18, 9));
    expect(new Date(monday.at)).toEqual(new Date(2026, 11, 21, 9));
  });
  it("says when in words", () => {
    const now = new Date(2026, 11, 17, 14, 30).getTime();
    expect(whenText(now + 3_600_000, now)).toMatch(/^today at /);
    expect(whenText(new Date(2026, 11, 18, 9).getTime(), now)).toMatch(/^tomorrow at /);
  });
});

describe("status notes and time zones", () => {
  const ann = newSecret();
  const at = Date.UTC(2026, 11, 17, 12);
  const profile = (tags: string[][], t: number) => signEvent({ kind: "profile", room: "workspace", content: "Ann", tags, at: t }, ann);

  it("keeps the last status and zone when a profile leaves them out", () => {
    const view = buildView([profile([["status", "Heads down", String(at + 3_600_000)], ["tz", "Europe/Berlin"]], at), profile([], at + 1)]);
    const p = [...view.profiles.values()][0];
    expect(p.tz).toBe("Europe/Berlin");
    expect(liveStatus(p, at + 60_000)).toBe("Heads down");
    expect(liveStatus(p, at + 3_600_001)).toBe(null);
  });
  it("clears a status with empty text and ignores a bad zone", () => {
    const view = buildView([profile([["status", "Out sick", "0"], ["tz", "Europe/Berlin"]], at), profile([["status", "", "0"], ["tz", "../../etc"]], at + 1)]);
    const p = [...view.profiles.values()][0];
    expect(p.status).toBeUndefined();
    expect(p.tz).toBe("Europe/Berlin");
  });
  it("tells different clocks apart", () => {
    expect(differentClock("Europe/Berlin", "America/Los_Angeles", at)).toBe(true);
    expect(differentClock("Europe/Berlin", "Europe/Paris", at)).toBe(false);
  });
});

describe("threads you're in", () => {
  it("lists threads you started or replied to, with new replies marked", () => {
    const ann = newSecret();
    const bo = newSecret();
    const at = Date.UTC(2026, 11, 17, 12);
    const ch = signEvent({ kind: "channel", room: "workspace", tags: [["c", "general"], ["name", "general"]], content: "", at }, ann);
    const m1 = signEvent({ kind: "message", room: "general", content: "mine", at: at + 1 }, ann);
    const r1 = signEvent({ kind: "message", room: "general", content: "reply", tags: [["reply", m1.id]], at: at + 2 }, bo);
    const m2 = signEvent({ kind: "message", room: "general", content: "not mine", at: at + 3 }, bo);
    const r2 = signEvent({ kind: "message", room: "general", content: "also not", tags: [["reply", m2.id]], at: at + 4 }, bo);
    const view = buildView([ch, m1, r1, m2, r2]);
    const annKey = view.rooms.get("general")![0].author;
    const rows = myThreads(view, annKey, {}, at);
    expect(rows.map((r) => r.m.id)).toEqual([m1.id]);
    expect(rows[0].isNew).toBe(true);
    expect(myThreads(view, annKey, { [m1.id]: at + 2 }, at)[0].isNew).toBe(false);
    expect(myThreads(view, annKey, {}, at + 2)[0].isNew).toBe(false);
  });
});
