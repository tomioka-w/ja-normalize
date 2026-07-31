import { describe, expect, it } from "vitest";
import { normalize } from "../src/normalize";

describe("normalize (統合パイプライン)", () => {
  it("検索: 半角カナ+長音表記ゆれをフルテキスト検索用に統一する", () => {
    expect(normalize("ｻｰﾊﾞｰ")).toBe("サーバー");
    expect(normalize("ﾃﾞｰﾀﾍﾞｰｽ")).toBe("データベース");
    expect(normalize("ｲﾝﾀｰﾈｯﾄ")).toBe("インターネット");
  });

  it("企業名: 法人格表記を除去して名寄せできる（corpSuffix: remove）", () => {
    const variants = ["㈱日本電産", "(株)日本電産", "株式会社日本電産", "日本電産(株)"];
    for (const v of variants) {
      expect(normalize(v, { corpSuffix: "remove" })).toBe("日本電産");
    }
  });

  it("人名: 異体字・旧字体を正規化する", () => {
    expect(normalize("髙橋")).toBe("高橋");
  });

  it("住所: 全角数字とハイフン類似記号を半角に統一する", () => {
    expect(normalize("東京都港区１丁目２−３")).toBe("東京都港区1丁目2-3");
  });

  it("電話番号: 全角数字とハイフン類似記号を半角に統一する", () => {
    expect(normalize("０３−１２３４−５６７８")).toBe("03-1234-5678");
  });

  it("NFC/NFD: macOS由来のNFD文字列を正規化する", () => {
    const nfd = `${String.fromCodePoint(0x304b, 0x3099)}っこう`; // が+っこう(NFD)
    const nfc = `${String.fromCodePoint(0x304c)}っこう`; // が+っこう(NFC)
    expect(normalize(nfd)).toBe(nfc);
  });

  it("その他: 丸数字・波ダッシュ・全角スペースをまとめて正規化する", () => {
    expect(normalize("①②③　10〜20")).toBe("123 10～20");
  });
});
