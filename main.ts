// news-image-20261206 — "Sunday 6 December 2026" front page.
// Copies the bundled poster to the output directory as entry.png.
import { chmodSync, copyFileSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MAX_BYTES = 1024 * 1024;
const MAX_DIM = 1024;

const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table.push(c >>> 0);
  }
  return table;
})();

function crc32(buf: Buffer, start: number, end: number): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function readPngSize(buf: Buffer): { width: number; height: number } {
  if (buf.length < 33) throw new Error("entry.png too short to be a PNG");
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (buf[i] !== PNG_SIGNATURE[i]) throw new Error("entry.png lacks the PNG signature");
  }
  const ihdrLen = buf.readUInt32BE(8);
  const ihdrType = buf.toString("ascii", 12, 16);
  if (ihdrType !== "IHDR" || ihdrLen !== 13) throw new Error("first chunk is not a 13-byte IHDR");
  // A corrupt header should fail here, not silently at grading time.
  if (crc32(buf, 12, 29) !== buf.readUInt32BE(29)) throw new Error("IHDR CRC-32 mismatch");
  const bitDepth = buf[24];
  const colorType = buf[25];
  if (![1, 2, 4, 8, 16].includes(bitDepth) || ![0, 2, 3, 4, 6].includes(colorType)) {
    throw new Error(`implausible IHDR bit depth ${bitDepth} / color type ${colorType}`);
  }
  // The file must end with the IEND chunk: a truncated asset is caught now.
  if (buf.toString("ascii", buf.length - 8, buf.length - 4) !== "IEND") {
    throw new Error("entry.png does not end with an IEND chunk");
  }
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function main(): void {
  const src = join(import.meta.dirname, "entry.png");
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  const buf = readFileSync(src);
  const { width, height } = readPngSize(buf);
  if (width > MAX_DIM || height > MAX_DIM) {
    throw new Error(`entry.png is ${width}x${height}, over the 1024x1024 cap`);
  }
  const bytes = statSync(src).size;
  if (bytes > MAX_BYTES) throw new Error(`entry.png is ${bytes} bytes, over the 1 MiB cap`);
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, "entry.png");
  copyFileSync(src, outPath);
  // The bundled asset may arrive read-only (mode 0444); the grader reads
  // /output as another user, so leave the copy world-readable.
  chmodSync(outPath, 0o644);
}

main();
