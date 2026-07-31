// 全角英数記号 <-> 半角ASCII (U+FF01-U+FF5E は U+0021-U+007E に 0xFEE0 シフトで対応)
const FULLWIDTH_ALNUM_OFFSET = 0xfee0;

export function toHalfWidthAlnum(s: string): string {
  return s.replace(/[！-～]/g, (c) =>
    String.fromCharCode(c.charCodeAt(0) - FULLWIDTH_ALNUM_OFFSET)
  );
}

export function toFullWidthAlnum(s: string): string {
  return s.replace(/[!-~]/g, (c) =>
    String.fromCharCode(c.charCodeAt(0) + FULLWIDTH_ALNUM_OFFSET)
  );
}

// 半角カナ(U+FF61-U+FF9F) <-> 全角カナ
// 濁点・半濁点付き文字は「基底文字 + 半角濁点(ﾞ)/半角半濁点(ﾟ)」の2文字を1文字に合成する。
const HALFWIDTH_KANA_BASE: Record<string, string> = {
  "ｦ": "ヲ", "ｧ": "ァ", "ｨ": "ィ", "ｩ": "ゥ", "ｪ": "ェ", "ｫ": "ォ",
  "ｬ": "ャ", "ｭ": "ュ", "ｮ": "ョ", "ｯ": "ッ", "ｰ": "ー",
  "ｱ": "ア", "ｲ": "イ", "ｳ": "ウ", "ｴ": "エ", "ｵ": "オ",
  "ｶ": "カ", "ｷ": "キ", "ｸ": "ク", "ｹ": "ケ", "ｺ": "コ",
  "ｻ": "サ", "ｼ": "シ", "ｽ": "ス", "ｾ": "セ", "ｿ": "ソ",
  "ﾀ": "タ", "ﾁ": "チ", "ﾂ": "ツ", "ﾃ": "テ", "ﾄ": "ト",
  "ﾅ": "ナ", "ﾆ": "ニ", "ﾇ": "ヌ", "ﾈ": "ネ", "ﾉ": "ノ",
  "ﾊ": "ハ", "ﾋ": "ヒ", "ﾌ": "フ", "ﾍ": "ヘ", "ﾎ": "ホ",
  "ﾏ": "マ", "ﾐ": "ミ", "ﾑ": "ム", "ﾒ": "メ", "ﾓ": "モ",
  "ﾔ": "ヤ", "ﾕ": "ユ", "ﾖ": "ヨ",
  "ﾗ": "ラ", "ﾘ": "リ", "ﾙ": "ル", "ﾚ": "レ", "ﾛ": "ロ",
  "ﾜ": "ワ", "ﾝ": "ン",
  "｡": "。", "｢": "「", "｣": "」", "､": "、", "･": "・",
};

// 濁点が付けられる基底カナ -> 濁音
const VOICED_MAP: Record<string, string> = {
  "ｶ": "ガ", "ｷ": "ギ", "ｸ": "グ", "ｹ": "ゲ", "ｺ": "ゴ",
  "ｻ": "ザ", "ｼ": "ジ", "ｽ": "ズ", "ｾ": "ゼ", "ｿ": "ゾ",
  "ﾀ": "ダ", "ﾁ": "ヂ", "ﾂ": "ヅ", "ﾃ": "デ", "ﾄ": "ド",
  "ﾊ": "バ", "ﾋ": "ビ", "ﾌ": "ブ", "ﾍ": "ベ", "ﾎ": "ボ",
  "ｳ": "ヴ",
};

// 半濁点が付けられる基底カナ -> 半濁音
const SEMI_VOICED_MAP: Record<string, string> = {
  "ﾊ": "パ", "ﾋ": "ピ", "ﾌ": "プ", "ﾍ": "ペ", "ﾎ": "ポ",
};

const DAKUTEN = "ﾞ";
const HANDAKUTEN = "ﾟ";

export function toFullWidthKana(s: string): string {
  let result = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string;
    const next = s[i + 1];
    if (next === DAKUTEN && VOICED_MAP[c]) {
      result += VOICED_MAP[c];
      i++;
    } else if (next === HANDAKUTEN && SEMI_VOICED_MAP[c]) {
      result += SEMI_VOICED_MAP[c];
      i++;
    } else {
      result += HALFWIDTH_KANA_BASE[c] ?? c;
    }
  }
  return result;
}

// 全角カナ -> 半角カナ（濁音・半濁音は基底+濁点/半濁点の2文字に分解）
const FULLWIDTH_TO_HALFWIDTH_BASE: Record<string, string> = Object.fromEntries(
  Object.entries(HALFWIDTH_KANA_BASE).map(([half, full]) => [full, half])
);
const FULLWIDTH_VOICED_TO_HALF: Record<string, string> = Object.fromEntries(
  Object.entries(VOICED_MAP).map(([half, full]) => [full, half])
);
const FULLWIDTH_SEMI_VOICED_TO_HALF: Record<string, string> = Object.fromEntries(
  Object.entries(SEMI_VOICED_MAP).map(([half, full]) => [full, half])
);

export function toHalfWidthKana(s: string): string {
  let result = "";
  for (const c of s) {
    if (FULLWIDTH_VOICED_TO_HALF[c]) {
      result += FULLWIDTH_VOICED_TO_HALF[c] + DAKUTEN;
    } else if (FULLWIDTH_SEMI_VOICED_TO_HALF[c]) {
      result += FULLWIDTH_SEMI_VOICED_TO_HALF[c] + HANDAKUTEN;
    } else {
      result += FULLWIDTH_TO_HALFWIDTH_BASE[c] ?? c;
    }
  }
  return result;
}
