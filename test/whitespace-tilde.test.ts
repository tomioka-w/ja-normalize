import { describe, expect, it } from "vitest";
import { normalizeWhitespace } from "../src/rules/whitespace";
import { normalizeTilde } from "../src/rules/tilde";

describe("normalizeWhitespace", () => {
  it("全角スペースを半角に変換し、連続空白を圧縮する", () => {
    expect(normalizeWhitespace("東京　都　港区")).toBe("東京 都 港区");
    expect(normalizeWhitespace("a   b")).toBe("a b");
  });
});

describe("normalizeTilde", () => {
  it("波ダッシュと全角チルダを統一する", () => {
    expect(normalizeTilde("10〜20")).toBe("10～20");
    expect(normalizeTilde("10～20")).toBe("10～20");
  });
});
