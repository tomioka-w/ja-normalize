// 波ダッシュ(〜, U+301C)と全角チルダ(～, U+FF5E)は見た目が酷似し、Excel/OS間の変換で混在しやすい。
// より広く使われる全角チルダ(～)に統一する。
export function normalizeTilde(s: string): string {
  return s.replace(/[〜～]/g, "～");
}
