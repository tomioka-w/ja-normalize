const map: Record<string, string> = {};

// ①-⑳ (U+2460-U+2473)
for (let i = 0; i < 20; i++) {
  map[String.fromCodePoint(0x2460 + i)] = String(i + 1);
}
// ⓪ (U+24EA)
map[String.fromCodePoint(0x24ea)] = "0";
// ㉑-㉟ (U+3251-U+325F, 21-35)
for (let i = 0; i < 15; i++) {
  map[String.fromCodePoint(0x3251 + i)] = String(21 + i);
}
// ㊱-㊿ (U+32b1-U+32bf, 36-50)
for (let i = 0; i < 15; i++) {
  map[String.fromCodePoint(0x32b1 + i)] = String(36 + i);
}

const ROMAN_UPPER = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
for (let i = 0; i < ROMAN_UPPER.length; i++) {
  map[String.fromCodePoint(0x2160 + i)] = ROMAN_UPPER[i] as string;
  map[String.fromCodePoint(0x2170 + i)] = (ROMAN_UPPER[i] as string).toLowerCase();
}

const re = new RegExp(Object.keys(map).join("|"), "g");

export function expandCircledNumber(s: string): string {
  return s.replace(re, (m) => map[m] ?? m);
}
