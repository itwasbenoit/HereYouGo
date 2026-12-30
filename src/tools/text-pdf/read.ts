/** Bytes -> text. UTF-8 (with or without a BOM) and UTF-16 with a BOM; anything else is read as Windows-1252, as old text files usually are. */
export function decodeText(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2))
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2))
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(b).replace(/^\ufeff/, '') }
  catch { return new TextDecoder('windows-1252').decode(b) }
}
