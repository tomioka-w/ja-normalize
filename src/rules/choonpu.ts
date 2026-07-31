// ハイフンに見える記号類（U+002D ASCIIハイフンは対象外＝変換先）を統一する。
// 長音符(ー, U+30FC)は仮名の一部として扱うため、ここでは変換しない（width.tsで半角ｰ→ーに正規化済みの前提）。
const DASH_LIKE = /[‐‑‒–—―−]/g;

export function unifyDashes(s: string): string {
  return s.replace(DASH_LIKE, "-");
}

// 「そんなーーー」のような長音符の連続を1つに圧縮する（neologdn互換の挙動）。
export function collapseChoonpu(s: string): string {
  return s.replace(/ー{2,}/g, "ー");
}
