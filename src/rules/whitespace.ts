export function normalizeWhitespace(s: string): string {
  return s
    .replace(/　/g, " ") // 全角スペース→半角
    .replace(/[ \t]{2,}/g, " ") // 連続する空白を1つに圧縮
    .trim();
}
