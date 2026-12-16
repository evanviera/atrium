import { describe, expect, it } from "vitest";
import { findFormeLinks, locusOpen } from "../../src/lib/formeLinks";

describe("Forme links", () => {
  it("finds Limn cards", () => {
    const [l] = findFormeLinks("take https://limn.forme.md/open/card/card_abc please");
    expect(l).toMatchObject({ app: "limn", kind: "card", id: "card_abc", folder: "", open: "limn://card/card_abc" });
  });

  it("finds Locus boards and folders in both link forms", () => {
    const links = findFormeLinks(
      "Board: https://forme.md/open/locus/board/board_0123456789abcdef. Folder: locus://board/board_0123456789abcdef?folder=Mood%20board/Light, ok?"
    );
    expect(links).toEqual([
      { app: "locus", kind: "board", id: "board_0123456789abcdef", folder: "", url: "https://forme.md/open/locus/board/board_0123456789abcdef", open: "locus://board/board_0123456789abcdef" },
      {
        app: "locus",
        kind: "board",
        id: "board_0123456789abcdef",
        folder: "Mood board/Light",
        url: "locus://board/board_0123456789abcdef?folder=Mood%20board/Light",
        open: "locus://board/board_0123456789abcdef?folder=Mood%20board/Light"
      }
    ]);
  });

  it("skips Locus links that leave the board, and repeats", () => {
    const id = "board_0123456789abcdef";
    expect(findFormeLinks(`locus://board/${id}?folder=../x`)).toEqual([]);
    expect(findFormeLinks(`locus://board/${id}?folder=a/.locus`)).toEqual([]);
    expect(findFormeLinks(`locus://board/${id}?folder=a%5Cb`)).toEqual([]);
    expect(findFormeLinks(`locus://board/short`)).toEqual([]);
    expect(findFormeLinks(`locus://board/${id} and https://forme.md/open/locus/board/${id}`)).toHaveLength(1);
  });

  it("builds Locus's own link with each folder part encoded", () => {
    expect(locusOpen("board_0123456789abcdef", "A & B/C")).toBe("locus://board/board_0123456789abcdef?folder=A%20%26%20B/C");
  });
});
