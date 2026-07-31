import { describe, expect, it } from "vitest";
import { normalizeCorpSuffix } from "../src/rules/corp-suffix";

describe("normalizeCorpSuffix", () => {
  it("remove: 法人格表記の異表記を除去して同一の文字列にする", () => {
    const inputs = ["㈱日本電産", "(株)日本電産", "株式会社日本電産", "日本電産(株)", "日本電産株式会社"];
    const normalized = inputs.map((s) => normalizeCorpSuffix(s, "remove"));
    for (const n of normalized) {
      expect(n).toBe("日本電産");
    }
  });

  it("unify: 法人格表記の異表記を正式名称に統一する（位置は変えない）", () => {
    expect(normalizeCorpSuffix("㈱日本電産", "unify")).toBe("株式会社日本電産");
    expect(normalizeCorpSuffix("日本電産(株)", "unify")).toBe("日本電産株式会社");
  });
});
