export { normalize } from "./normalize";
export type { NormalizeOptions } from "./normalize";

export { toNFC, toNFD } from "./rules/unicode-form";
export {
  toFullWidthAlnum,
  toFullWidthKana,
  toHalfWidthAlnum,
  toHalfWidthKana,
} from "./rules/width";
export { collapseChoonpu, unifyDashes } from "./rules/choonpu";
export { normalizeKanjiVariants } from "./rules/kanji-variants";
export { normalizeCorpSuffix } from "./rules/corp-suffix";
export type { CorpSuffixMode } from "./rules/corp-suffix";
export { expandCircledNumber } from "./rules/circled-number";
export { normalizeWhitespace } from "./rules/whitespace";
export { normalizeTilde } from "./rules/tilde";
