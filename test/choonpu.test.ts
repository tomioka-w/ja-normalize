import { describe, expect, it } from "vitest";
import { collapseChoonpu, unifyDashes } from "../src/rules/choonpu";

describe("unifyDashes", () => {
  it("様々なハイフン類似記号をASCIIハイフンに統一する", () => {
    expect(unifyDashes("０３−１２３４‐５６７８")).toBe("０３-１２３４-５６７８");
  });

  it("長音符(ー)は変換しない", () => {
    expect(unifyDashes("サーバー")).toBe("サーバー");
  });
});

describe("collapseChoonpu", () => {
  it("連続する長音符を1つに圧縮する", () => {
    expect(collapseChoonpu("そんなーーー")).toBe("そんなー");
  });
});
