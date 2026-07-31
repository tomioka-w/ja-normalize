import { describe, expect, it } from "vitest";
import { expandCircledNumber } from "../src/rules/circled-number";

describe("expandCircledNumber", () => {
  it("丸数字をASCII数字に展開する", () => {
    expect(expandCircledNumber("①②③")).toBe("123");
  });

  it("ローマ数字をASCII文字列に展開する", () => {
    expect(expandCircledNumber("Ⅲ")).toBe("III");
  });
});
