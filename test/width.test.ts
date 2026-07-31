import { describe, expect, it } from "vitest";
import { toFullWidthKana, toHalfWidthAlnum, toHalfWidthKana } from "../src/rules/width";

describe("toHalfWidthAlnum", () => {
  it("全角英数記号を半角に変換する", () => {
    expect(toHalfWidthAlnum("ＡＢＣ１２３")).toBe("ABC123");
  });

  it("全角ハイフン(−)は範囲外なので変換しない", () => {
    expect(toHalfWidthAlnum("１丁目２−３")).toBe("1丁目2−3");
  });
});

describe("toFullWidthKana", () => {
  it("半角カナを全角カナに変換する（濁点なし）", () => {
    expect(toFullWidthKana("ｲﾝﾀｰﾈｯﾄ")).toBe("インターネット");
  });

  it("半角カナを全角カナに変換する（濁点・半濁点あり）", () => {
    expect(toFullWidthKana("ﾃﾞｰﾀﾍﾞｰｽ")).toBe("データベース");
    expect(toFullWidthKana("ｻｰﾊﾞｰ")).toBe("サーバー");
    expect(toFullWidthKana("ﾊﾟ")).toBe("パ");
  });
});

describe("toHalfWidthKana", () => {
  it("全角カナを半角カナに戻せる（濁音は基底+濁点に分解）", () => {
    expect(toHalfWidthKana("データベース")).toBe("ﾃﾞｰﾀﾍﾞｰｽ");
  });
});
