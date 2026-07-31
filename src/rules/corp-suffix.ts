import data from "../data/corp-suffixes.json";

interface Entry {
  canonical: string;
  variants: string[];
}

const entries = data as Entry[];

// 長い表記から先にマッチさせる（"株式会社"が"(株)"より先に消費されるのを防ぐ）
const allVariants = entries.flatMap((e) => e.variants).sort((a, b) => b.length - a.length);
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const variantRe = new RegExp(allVariants.map(escapeRe).join("|"), "g");

const canonicalOf = new Map<string, string>();
for (const e of entries) {
  for (const v of e.variants) canonicalOf.set(v, e.canonical);
}

export type CorpSuffixMode = "remove" | "unify";

/**
 * 法人格表記を正規化する。
 * - "remove": 法人格表記を除去する（名寄せ・突合向け。位置に関わらず同一視できる）
 * - "unify": 法人格表記の異表記を正式名称（例: "㈱"→"株式会社"）に統一する（表示向け。
 *   前株/後株の違いは残るため、突合には remove を使うこと）
 */
export function normalizeCorpSuffix(s: string, mode: CorpSuffixMode = "remove"): string {
  if (mode === "unify") {
    return s.replace(variantRe, (m) => canonicalOf.get(m) ?? m);
  }
  return s.replace(variantRe, "").replace(/\s{2,}/g, " ").trim();
}
