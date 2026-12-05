const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildPhysChunk(dpi: number): Buffer {
  const pixelsPerMeter = Math.round(dpi / 0.0254); // 300 DPI -> 11811 px/m
  const chunk = Buffer.alloc(4 + 4 + 9 + 4);
  chunk.writeUInt32BE(9, 0);
  chunk.write('pHYs', 4, 4, 'ascii');
  chunk.writeUInt32BE(pixelsPerMeter, 8);
  chunk.writeUInt32BE(pixelsPerMeter, 12);
  chunk.writeUInt8(1, 16); // unit specifier: 1 = meter
  const crc = crc32(chunk.subarray(4, 17));
  chunk.writeUInt32BE(crc, 17);
  return chunk;
}

/**
 * Inserts or replaces the PNG `pHYs` chunk right after `IHDR` so photo kiosks and
 * print tools read exact physical dimensions (e.g. 1800x1200 px at 300 DPI = 10x15 cm).
 */
export function setPngDpi(pngBuffer: Buffer, dpi = 300): Buffer {
  if (pngBuffer.length < 33 || !pngBuffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Invalid PNG buffer');
  }

  const physChunk = buildPhysChunk(dpi);
  const chunks: Buffer[] = [PNG_SIGNATURE];
  let offset = 8;
  let insertedPhys = false;

  while (offset + 12 <= pngBuffer.length) {
    const length = pngBuffer.readUInt32BE(offset);
    const type = pngBuffer.toString('ascii', offset + 4, offset + 8);
    const totalChunkLen = 4 + 4 + length + 4;

    if (offset + totalChunkLen > pngBuffer.length) {
      throw new Error(`Truncated PNG chunk ${type}`);
    }

    if (type !== 'pHYs') {
      chunks.push(pngBuffer.subarray(offset, offset + totalChunkLen));
      if (type === 'IHDR' && !insertedPhys) {
        chunks.push(physChunk);
        insertedPhys = true;
      }
    }

    offset += totalChunkLen;
    if (type === 'IEND') {
      break;
    }
  }

  if (!insertedPhys) {
    throw new Error('PNG missing IHDR chunk');
  }

  return Buffer.concat(chunks);
}
