import table from "../data/kanji-variants.json";

const variantMap = table as Record<string, string>;
// 一部の異体字（𠮷など）はサロゲートペアなので文字クラスではなく交互(|)で結合する。
const variantRe = new RegExp(Object.keys(variantMap).join("|"), "g");

export function normalizeKanjiVariants(s: string): string {
  return s.replace(variantRe, (m) => variantMap[m] ?? m);
}
