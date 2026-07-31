import { toNFC, toNFD } from "./rules/unicode-form";
import { toFullWidthAlnum, toFullWidthKana, toHalfWidthAlnum, toHalfWidthKana } from "./rules/width";
import { collapseChoonpu, unifyDashes } from "./rules/choonpu";
import { normalizeKanjiVariants } from "./rules/kanji-variants";
import { normalizeCorpSuffix, type CorpSuffixMode } from "./rules/corp-suffix";
import { expandCircledNumber } from "./rules/circled-number";
import { normalizeWhitespace } from "./rules/whitespace";
import { normalizeTilde } from "./rules/tilde";

export interface NormalizeOptions {
  /** Unicode正規化形式。macOS(NFD)とWindows/Linux(NFC)の差異を吸収する。 default: "NFC" */
  unicodeForm?: "NFC" | "NFD" | "none";
  /** 英数記号の幅。 default: "half"（半角に統一） */
  alnumWidth?: "half" | "full" | "none";
  /** カタカナの幅。 default: "full"（全角に統一） */
  kanaWidth?: "half" | "full" | "none";
  /** ハイフン類(‐‑‒–—―−)の統一と長音符連続の圧縮。 default: true */
  choonpu?: boolean;
  /** 人名・地名に多い異体字・旧字体の正規化。 default: true */
  kanjiVariants?: boolean;
  /** 法人格表記(㈱/(株)/株式会社)の正規化。"none"だと何もしない。 default: "none"（破壊的なため明示指定） */
  corpSuffix?: CorpSuffixMode | "none";
  /** 丸数字(①)・ローマ数字(Ⅲ)をASCIIに展開。 default: true */
  circledNumber?: boolean;
  /** 全角スペース・連続空白の統一。 default: true */
  whitespace?: boolean;
  /** 波ダッシュ〜と全角チルダ～の統一。 default: true */
  tilde?: boolean;
}

const DEFAULTS: Required<NormalizeOptions> = {
  unicodeForm: "NFC",
  alnumWidth: "half",
  kanaWidth: "full",
  choonpu: true,
  kanjiVariants: true,
  corpSuffix: "none",
  circledNumber: true,
  whitespace: true,
  tilde: true,
};

export function normalize(input: string, options: NormalizeOptions = {}): string {
  const opts = { ...DEFAULTS, ...options };
  let s = input;

  if (opts.unicodeForm === "NFC") s = toNFC(s);
  else if (opts.unicodeForm === "NFD") s = toNFD(s);

  // 幅の変換は先に行う（半角ｰ→ーなどをchoonpu処理より前に確定させる）
  if (opts.kanaWidth === "full") s = toFullWidthKana(s);
  else if (opts.kanaWidth === "half") s = toHalfWidthKana(s);

  if (opts.alnumWidth === "half") s = toHalfWidthAlnum(s);
  else if (opts.alnumWidth === "full") s = toFullWidthAlnum(s);

  if (opts.tilde) s = normalizeTilde(s);

  if (opts.choonpu) {
    s = unifyDashes(s);
    s = collapseChoonpu(s);
  }

  if (opts.circledNumber) s = expandCircledNumber(s);

  if (opts.kanjiVariants) s = normalizeKanjiVariants(s);

  if (opts.corpSuffix !== "none") s = normalizeCorpSuffix(s, opts.corpSuffix);

  if (opts.whitespace) s = normalizeWhitespace(s);

  return s;
}
