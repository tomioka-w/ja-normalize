export function toNFC(s: string): string {
  return s.normalize("NFC");
}

export function toNFD(s: string): string {
  return s.normalize("NFD");
}
