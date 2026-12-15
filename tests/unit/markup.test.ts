import { describe, expect, it } from "vitest";
import { constrain, defaultSize, isMeaningful, markedName, MarkHistory, nextPin, square } from "../../src/lib/markup.js";
import type { Mark } from "../../src/lib/markup";

const mark = (over: Partial<Mark>): Mark => ({ tool: "pen", color: "#ff785a", size: 4, points: [{ x: 0, y: 0 }], ...over });

describe("markup", () => {
  it("undoes and redoes whole steps, and a new step clears redo", () => {
    const h = new MarkHistory();
    const a = mark({});
    const b = mark({ tool: "box" });
    h.commit([a]);
    h.commit([a, b]);
    h.undo();
    expect(h.marks).toEqual([a]);
    expect(h.canRedo).toBe(true);
    h.redo();
    expect(h.marks).toEqual([a, b]);
    h.undo();
    h.commit([a, mark({ tool: "arrow" })]);
    expect(h.canRedo).toBe(false);
    h.undo();
    h.undo();
    expect(h.marks).toEqual([]);
    expect(h.canUndo).toBe(false);
  });

  it("numbers pins after the highest one left", () => {
    expect(nextPin([])).toBe(1);
    expect(nextPin([mark({ tool: "pin", number: 1 }), mark({ tool: "pin", number: 3 }), mark({})])).toBe(4);
  });

  it("snaps arrows to 45° and boxes to squares", () => {
    const p = constrain({ x: 0, y: 0 }, { x: 10, y: 1 });
    expect(p.x).toBeCloseTo(Math.hypot(10, 1));
    expect(p.y).toBeCloseTo(0);
    expect(square({ x: 10, y: 10 }, { x: 4, y: 30 })).toEqual({ x: -10, y: 30 });
  });

  it("drops arrow and box clicks, keeps pen dots and pins", () => {
    expect(isMeaningful(mark({ tool: "box", points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] }))).toBe(false);
    expect(isMeaningful(mark({ tool: "arrow", points: [{ x: 0, y: 0 }, { x: 30, y: 0 }] }))).toBe(true);
    expect(isMeaningful(mark({ tool: "pen" }))).toBe(true);
    expect(isMeaningful(mark({ tool: "pin", number: 1 }))).toBe(true);
  });

  it("scales the default weight with the image and names the copy", () => {
    expect(defaultSize(400, 300)).toBe(3);
    expect(defaultSize(1024, 1024)).toBe(5);
    expect(defaultSize(3840, 2160)).toBe(19);
    expect(markedName("shot_042.jpg")).toBe("shot_042 (marked up).png");
    expect(markedName("shot_042 (marked up).png")).toBe("shot_042 (marked up).png");
    expect(markedName("")).toBe("image (marked up).png");
  });
});
