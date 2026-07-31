import { describe, expect, it } from "vitest";
import { normalizeKanjiVariants } from "../src/rules/kanji-variants";

describe("normalizeKanjiVariants", () => {
  it("人名の異体字を標準字体に正規化する", () => {
    expect(normalizeKanjiVariants("髙橋")).toBe("高橋");
    expect(normalizeKanjiVariants("﨑")).toBe("崎");
    expect(normalizeKanjiVariants("邊")).toBe("辺");
    expect(normalizeKanjiVariants("邉")).toBe("辺");
  });

  it("該当しない文字はそのまま返す", () => {
    expect(normalizeKanjiVariants("田中太郎")).toBe("田中太郎");
  });
});
