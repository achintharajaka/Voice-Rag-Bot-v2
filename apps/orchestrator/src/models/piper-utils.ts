import fsp from "node:fs/promises";

function encodeVarint(value: number): Buffer {
  const bytes: number[] = [];
  let v = BigInt(value);
  while (v >= 0x80n) {
    bytes.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  bytes.push(Number(v));
  return Buffer.from(bytes);
}

function readVarint(buf: Buffer, offset: number): { value: bigint; next: number } {
  let result = 0n;
  let shift = 0n;
  let pos = offset;
  while (pos < buf.length) {
    const b = BigInt(buf[pos++]!);
    result |= (b & 0x7fn) << shift;
    if ((b & 0x80n) === 0n) {
      return { value: result, next: pos };
    }
    shift += 7n;
  }
  throw new Error("Truncated varint in ONNX protobuf");
}

function encodeStringEntry(key: string, value: string | number): Buffer {
  const kBuf = Buffer.from(String(key), "utf8");
  const vBuf = Buffer.from(String(value), "utf8");
  const entry = Buffer.concat([
    Buffer.from([0x0a]),
    encodeVarint(kBuf.length),
    kBuf,
    Buffer.from([0x12]),
    encodeVarint(vBuf.length),
    vBuf,
  ]);
  return Buffer.concat([Buffer.from([0x72]), encodeVarint(entry.length), entry]);
}

export async function patchOnnxMetadata(
  onnxPath: string,
  metadata: Record<string, string | number>
): Promise<void> {
  const buf = await fsp.readFile(onnxPath);
  const keptSlices: Buffer[] = [];
  let pos = 0;

  while (pos < buf.length) {
    const start = pos;
    const tag = readVarint(buf, pos);
    pos = tag.next;
    const fieldNumber = Number(tag.value >> 3n);
    const wireType = Number(tag.value & 0x07n);

    if (wireType === 0) {
      pos = readVarint(buf, pos).next;
    } else if (wireType === 1) {
      pos += 8;
    } else if (wireType === 2) {
      const len = readVarint(buf, pos);
      pos = len.next + Number(len.value);
    } else if (wireType === 5) {
      pos += 4;
    } else {
      throw new Error(`Unsupported protobuf wireType ${wireType} at ${start}`);
    }

    if (fieldNumber !== 14) {
      keptSlices.push(buf.subarray(start, pos));
    }
  }

  const metaChunks = Object.entries(metadata).map(([k, v]) => encodeStringEntry(k, v));
  const patched = Buffer.concat([...keptSlices, ...metaChunks]);
  await fsp.writeFile(onnxPath, patched);
}

export async function generatePiperTokensTxt(
  jsonPath: string,
  tokensPath: string
): Promise<{
  espeak?: { voice?: string };
  num_speakers?: number;
  audio?: { sample_rate?: number };
}> {
  const config = JSON.parse(await fsp.readFile(jsonPath, "utf8")) as {
    phoneme_id_map?: Record<string, number[] | number>;
    espeak?: { voice?: string };
    num_speakers?: number;
    audio?: { sample_rate?: number };
  };
  const idMap = config.phoneme_id_map ?? {};
  const lines: string[] = [];
  for (const [symbol, ids] of Object.entries(idMap)) {
    if (symbol === "\n" || Array.from(symbol).length > 1) continue;
    const id = Array.isArray(ids) ? ids[0] : ids;
    lines.push(`${symbol} ${id}`);
  }
  await fsp.writeFile(tokensPath, `${lines.join("\n")}\n`, "utf8");
  return config;
}
