import { describe, expect, it } from "vitest";
import { toNFC } from "../src/rules/unicode-form";

describe("toNFC", () => {
  it("NFD分解された「が」をNFCの1文字に合成する（macOSファイル名問題）", () => {
    // か(U+304B) + 濁点結合文字(U+3099) : macOSのファイル名で使われる分解形(NFD)
    const nfd = String.fromCodePoint(0x304b, 0x3099);
    // が(U+304C) : Windows/Linuxで使われる合成済み1文字(NFC)
    const nfc = String.fromCodePoint(0x304c);
    expect(nfd).not.toBe(nfc);
    expect(nfd.length).toBe(2);
    expect(toNFC(nfd)).toBe(nfc);
  });
});
