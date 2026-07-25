import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as NodeUtil from "node:util";
import * as NodeZlib from "node:zlib";
import { build } from "vite";

const inflate = NodeUtil.promisify(NodeZlib.inflate);
const deflate = NodeUtil.promisify(NodeZlib.deflate);
const directory = NodePath.dirname(NodeURL.fileURLToPath(import.meta.url));
const repositoryRoot = NodePath.resolve(directory, "../..");
const outputDirectory = NodePath.join(directory, "dist");
const sourceDirectory = NodePath.join(directory, "src");

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const typeBuffer = Buffer.from(type, "ascii");
  const result = Buffer.alloc(12 + data.byteLength);
  result.writeUInt32BE(data.byteLength, 0);
  typeBuffer.copy(result, 4);
  Buffer.from(data).copy(result, 8);
  result.writeUInt32BE(crc32(Buffer.concat([typeBuffer, Buffer.from(data)])), 8 + data.byteLength);
  return result;
}

function paeth(left: number, up: number, upperLeft: number): number {
  const prediction = left + up - upperLeft;
  const leftDistance = Math.abs(prediction - left);
  const upDistance = Math.abs(prediction - up);
  const upperLeftDistance = Math.abs(prediction - upperLeft);
  if (leftDistance <= upDistance && leftDistance <= upperLeftDistance) return left;
  return upDistance <= upperLeftDistance ? up : upperLeft;
}

async function resizeRgbaPng(source: Buffer, size: number): Promise<Buffer> {
  const signature = source.subarray(0, 8);
  if (signature.toString("hex") !== "89504e470d0a1a0a") throw new Error("Invalid PNG signature");
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat: Buffer[] = [];
  while (offset < source.length) {
    const length = source.readUInt32BE(offset);
    const type = source.toString("ascii", offset + 4, offset + 8);
    const data = source.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8] ?? 0;
      colorType = data[9] ?? 0;
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += length + 12;
  }
  if (width <= 0 || height <= 0 || colorType !== 6 || (bitDepth !== 8 && bitDepth !== 16)) {
    throw new Error("Expected a non-interlaced 8-bit or 16-bit RGBA PNG");
  }
  const bytesPerPixel = bitDepth === 16 ? 8 : 4;
  const rowBytes = width * bytesPerPixel;
  const compressed = Buffer.concat(idat);
  const filtered = await inflate(compressed);
  const pixels = Buffer.alloc(rowBytes * height);
  let inputOffset = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = filtered[inputOffset] ?? 0;
    inputOffset += 1;
    const rowOffset = y * rowBytes;
    for (let x = 0; x < rowBytes; x += 1) {
      const raw = filtered[inputOffset + x] ?? 0;
      const left = x >= bytesPerPixel ? (pixels[rowOffset + x - bytesPerPixel] ?? 0) : 0;
      const up = y > 0 ? (pixels[rowOffset - rowBytes + x] ?? 0) : 0;
      const upperLeft =
        y > 0 && x >= bytesPerPixel ? (pixels[rowOffset - rowBytes + x - bytesPerPixel] ?? 0) : 0;
      let value: number;
      switch (filter) {
        case 0:
          value = raw;
          break;
        case 1:
          value = raw + left;
          break;
        case 2:
          value = raw + up;
          break;
        case 3:
          value = raw + Math.floor((left + up) / 2);
          break;
        case 4:
          value = raw + paeth(left, up, upperLeft);
          break;
        default:
          throw new Error(`Unsupported PNG filter ${String(filter)}`);
      }
      pixels[rowOffset + x] = value & 0xff;
    }
    inputOffset += rowBytes;
  }

  const targetRowBytes = size * bytesPerPixel;
  const target = Buffer.alloc((targetRowBytes + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const sourceY = Math.min(height - 1, Math.floor((y * height) / size));
    const targetRowOffset = y * (targetRowBytes + 1);
    target[targetRowOffset] = 0;
    for (let x = 0; x < size; x += 1) {
      const sourceX = Math.min(width - 1, Math.floor((x * width) / size));
      const sourcePixel = sourceY * rowBytes + sourceX * bytesPerPixel;
      const targetPixel = targetRowOffset + 1 + x * bytesPerPixel;
      pixels.copy(target, targetPixel, sourcePixel, sourcePixel + bytesPerPixel);
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = bitDepth;
  header[9] = colorType;
  const compressedTarget = await deflate(target, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", header),
    pngChunk("IDAT", compressedTarget),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

async function generateIcons(): Promise<void> {
  const iconSource = await NodeFSP.readFile(
    NodePath.join(repositoryRoot, "apps/marketing/public/icon.png"),
  );
  const iconDirectory = NodePath.join(outputDirectory, "icons");
  await NodeFSP.mkdir(iconDirectory, { recursive: true });
  await Promise.all(
    [16, 32, 48, 128].map(async (size) => {
      const icon = await resizeRgbaPng(iconSource, size);
      await NodeFSP.writeFile(NodePath.join(iconDirectory, `icon-${String(size)}.png`), icon);
    }),
  );
}

async function main(): Promise<void> {
  await build({ configFile: NodePath.join(directory, "vite.config.ts") });
  await build({
    configFile: false,
    build: {
      outDir: outputDirectory,
      emptyOutDir: false,
      sourcemap: false,
      lib: {
        entry: NodePath.join(sourceDirectory, "content-script.ts"),
        formats: ["iife"],
        name: "T3CodexMicroBridge",
        fileName: () => "content-script.js",
      },
    },
  });
  await NodeFSP.copyFile(
    NodePath.join(sourceDirectory, "manifest.json"),
    NodePath.join(outputDirectory, "manifest.json"),
  );
  await generateIcons();

  const manifest = await NodeFSP.readFile(NodePath.join(outputDirectory, "manifest.json"));
  const digest = NodeCrypto.createHash("sha256").update(manifest).digest("hex").slice(0, 12);
  process.stdout.write(`Built Codex Micro Chrome extension (${digest}) at ${outputDirectory}\n`);
}

await main();
