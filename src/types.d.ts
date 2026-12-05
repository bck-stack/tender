declare module "qrcode-svg" {
  export default class QRCode {
    constructor(options: {
      content: string;
      padding?: number;
      width?: number;
      height?: number;
      color?: string;
      background?: string;
      ecl?: "L" | "M" | "Q" | "H";
    });
    svg(): string;
  }
}
declare module "*.wasm" {
  const mod: WebAssembly.Module | ArrayBuffer | Uint8Array;
  export default mod;
}

declare module "*.ttf" {
  const buf: ArrayBuffer | Uint8Array;
  export default buf;
}
