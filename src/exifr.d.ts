declare module 'exifr/dist/full.esm.mjs' {
  const exifr: { parse(input: Blob | ArrayBuffer | Uint8Array, options?: Record<string, unknown>): Promise<Record<string, unknown> | undefined> }
  export default exifr
}
