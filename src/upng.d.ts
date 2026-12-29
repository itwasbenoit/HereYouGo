declare module 'upng-js' {
  const UPNG: { encode(frames: ArrayBuffer[], w: number, h: number, colors?: number): ArrayBuffer }
  export default UPNG
}
