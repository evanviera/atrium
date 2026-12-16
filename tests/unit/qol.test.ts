import { describe, expect, it } from "vitest";
import { isQuietNow } from "../../src/lib/prefs";
import { parseQuery } from "../../src/lib/search";
import { messageLink, parseMessageLink } from "../../src/lib/messageLinks";
import { cleanName, extFromName, parseFileTags } from "../../src/lib/files";

const at = (h: number, m = 0) => new Date(2026, 11, 16, h, m);

describe("quiet hours and snooze", () => {
  const hours = { on: true, from: "19:00", to: "08:00" };
  it("covers the night across midnight", () => {
    expect(isQuietNow({ quietHours: hours, snoozeUntil: 0 }, at(22))).toBe(true);
    expect(isQuietNow({ quietHours: hours, snoozeUntil: 0 }, at(7, 59))).toBe(true);
    expect(isQuietNow({ quietHours: hours, snoozeUntil: 0 }, at(8))).toBe(false);
    expect(isQuietNow({ quietHours: hours, snoozeUntil: 0 }, at(12))).toBe(false);
  });
  it("works inside one day, and can be off", () => {
    expect(isQuietNow({ quietHours: { on: true, from: "12:00", to: "13:00" }, snoozeUntil: 0 }, at(12, 30))).toBe(true);
    expect(isQuietNow({ quietHours: { ...hours, on: false }, snoozeUntil: 0 }, at(22))).toBe(false);
  });
  it("snooze wins until it ends", () => {
    const now = at(12);
    expect(isQuietNow({ quietHours: { ...hours, on: false }, snoozeUntil: now.getTime() + 1000 }, now)).toBe(true);
    expect(isQuietNow({ quietHours: { ...hours, on: false }, snoozeUntil: now.getTime() - 1 }, now)).toBe(false);
  });
});

describe("search filters", () => {
  it("splits filters from words", () => {
    const q = parseQuery('logo from:ann in:#design has:image before:2026-12-15 from:"Gabe Lee" icon');
    expect(q.words).toEqual(["logo", "icon"]);
    expect(q.from).toEqual(["ann", "gabe lee"]);
    expect(q.in).toEqual(["design"]);
    expect(q.has).toEqual(["image"]);
    expect(q.before).toBe(new Date(2026, 11, 16).getTime() - 1);
  });
  it("on: is one whole day", () => {
    const q = parseQuery("on:2026-12-10");
    expect(q.after).toBe(new Date(2026, 11, 10).getTime());
    expect(q.before).toBe(new Date(2026, 11, 11).getTime() - 1);
    expect(q.words).toEqual([]);
  });
});

describe("message links", () => {
  const id = "a".repeat(64);
  it("round-trips channels and DMs", () => {
    for (const room of ["general", `dm:${"b".repeat(64)}:${"c".repeat(64)}`]) {
      const url = messageLink({ workspace: "0f3a", room, id });
      expect(parseMessageLink(url)).toEqual({ workspace: "0f3a", room, id });
      expect(parseMessageLink(url.replace("https://forme.md/open/atrium/", "atrium://"))).toEqual({ workspace: "0f3a", room, id });
    }
  });
  it("refuses anything else", () => {
    expect(parseMessageLink(`atrium://message/ws/${id}?room=../x`)).toBeNull();
    expect(parseMessageLink(`atrium://message/ws/${id}`)).toBeNull();
    expect(parseMessageLink(`https://evil.example/open/atrium/message/ws/${id}?room=general`)).toBeNull();
  });
});

describe("files", () => {
  it("keeps names and extensions safe", () => {
    expect(extFromName("Brief v2.PDF")).toBe("pdf");
    expect(extFromName("README")).toBe("bin");
    expect(cleanName("../../etc/passwd")).toBe("passwd");
    expect(cleanName("a\u0000b.txt")).toBe("ab.txt");
    const h = "d".repeat(64);
    expect(parseFileTags([["file", h, "pdf", "12", "x.pdf"], ["file", h, "PDF", "1", "y"], ["file", "nope", "pdf", "1", "z"]])).toEqual([{ hash: h, ext: "pdf", size: 12, name: "x.pdf" }]);
  });
});

describe("readable folder", () => {
  it("names posted files by day, who and hash, safely", async () => {
    const { mediaPath, cleanLabel } = await import("../../src/lib/layout");
    const at = new Date(2026, 11, 16, 10, 0).getTime();
    expect(mediaPath("image", at, "Ann Lee", "abcdef0123456789".padEnd(64, "0"), "png")).toBe("Images/2026-12/2026-12-16 Ann Lee abcdef012345.png");
    expect(mediaPath("file", at, "Q4: plan/v2?", "0".repeat(64), "pdf")).toBe("Files/2026-12/2026-12-16 Q4 plan v2 000000000000.pdf");
    expect(cleanLabel("  ..hidden. ", "File")).toBe("hidden");
    expect(cleanLabel("///", "File")).toBe("File");
  });
});
