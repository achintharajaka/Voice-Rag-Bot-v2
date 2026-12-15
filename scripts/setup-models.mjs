#!/usr/bin/env node
/**
 * Zero-Python Model & Binary Setup Script
 * Downloads open-source weights and runtime binaries into ./models/
 *
 * Flags:
 *   --core   Download Silero VAD ONNX + Sinhala Piper TTS ONNX + Tamil MMS-TTS ONNX (~210 MB)
 *   --asr    Download prebuilt whisper.cpp binary (Win/Linux) + Sinhala & Tamil GGML models (~480 MB)
 *   --hf     Warm @huggingface/transformers cache (Xenova/bge-m3 + Xenova/nllb-200-distilled-600M)
 *   --cuda   Prefer CUDA whisper.cpp binary on Windows (when --asr is passed)
 *   --all    Run --core, --asr, and --hf
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline as streamPipeline } from "node:stream/promises";

const ROOT = path.resolve(import.meta.dirname, "..");
const MODELS_DIR = path.join(ROOT, "models");

const args = new Set(process.argv.slice(2));
const runAll = args.has("--all");
const runCore = runAll || args.has("--core") || args.size === 0;
const runAsr = runAll || args.has("--asr");
const runHf = runAll || args.has("--hf");
const useCuda = args.has("--cuda");

async function downloadFile(url, destPath) {
  await fsp.mkdir(path.dirname(destPath), { recursive: true });
  if (fs.existsSync(destPath) && fs.statSync(destPath).size > 0) {
    console.log(`[skip] ${path.relative(ROOT, destPath)} already exists`);
    return;
  }
  console.log(`[get]  ${url} -> ${path.relative(ROOT, destPath)}`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) {
    throw new Error(`HTTP ${res.status} downloading ${url}`);
  }
  const tmpPath = `${destPath}.part`;
  const fileStream = fs.createWriteStream(tmpPath);
  await streamPipeline(Readable.fromWeb(res.body), fileStream);
  await fsp.rename(tmpPath, destPath);
}

/**
 * Pure-Node protobuf wire encoder/patcher for ONNX ModelProto.metadata_props (field #14).
 * Required so sherpa-onnx OfflineTts recognizes community Piper ONNX exports without Python onnx.
 */
function encodeVarint(value) {
  const bytes = [];
  let v = BigInt(value);
  while (v >= 0x80n) {
    bytes.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  bytes.push(Number(v));
  return Buffer.from(bytes);
}

function readVarint(buf, offset) {
  let result = 0n;
  let shift = 0n;
  let pos = offset;
  while (pos < buf.length) {
    const b = BigInt(buf[pos++]);
    result |= (b & 0x7fn) << shift;
    if ((b & 0x80n) === 0n) {
      return { value: result, next: pos };
    }
    shift += 7n;
  }
  throw new Error("Truncated varint in ONNX protobuf");
}

function encodeStringEntry(key, value) {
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
  // Field 14, wire type 2 (length-delimited): (14 << 3) | 2 = 0x72
  return Buffer.concat([Buffer.from([0x72]), encodeVarint(entry.length), entry]);
}

async function patchOnnxMetadata(onnxPath, metadata) {
  const buf = await fsp.readFile(onnxPath);
  const keptSlices = [];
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

    // Strip any old field #14 (metadata_props) before writing clean metadata
    if (fieldNumber !== 14) {
      keptSlices.push(buf.subarray(start, pos));
    }
  }

  const metaChunks = Object.entries(metadata).map(([k, v]) =>
    encodeStringEntry(k, v)
  );
  const patched = Buffer.concat([...keptSlices, ...metaChunks]);
  await fsp.writeFile(onnxPath, patched);
}

async function generatePiperTokensTxt(jsonPath, tokensPath) {
  const config = JSON.parse(await fsp.readFile(jsonPath, "utf8"));
  const idMap = config.phoneme_id_map ?? {};
  const lines = [];
  for (const [symbol, ids] of Object.entries(idMap)) {
    if (symbol === "\n" || Array.from(symbol).length > 1) continue;
    const id = Array.isArray(ids) ? ids[0] : ids;
    lines.push(`${symbol} ${id}`);
  }
  await fsp.writeFile(tokensPath, `${lines.join("\n")}\n`, "utf8");
  return config;
}

async function setupCore() {
  console.log("\n=== Setting up Core Models (Silero VAD + Sinhala & Tamil TTS) ===");

  // 1. Silero VAD ONNX
  await downloadFile(
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx",
    path.join(MODELS_DIR, "vad", "silero_vad.onnx")
  );

  // 2. Sinhala Piper TTS ONNX (MIT - OpenSLR 30)
  const siDir = path.join(MODELS_DIR, "tts", "si");
  const siOnnx = path.join(siDir, "si_LK-sinhala-medium.onnx");
  const siJson = path.join(siDir, "si_LK-sinhala-medium.onnx.json");
  const siTokens = path.join(siDir, "tokens.txt");

  await downloadFile(
    "https://huggingface.co/chan4lk/piper-tts-sinhala/resolve/main/si_LK-sinhala-medium.onnx",
    siOnnx
  );
  await downloadFile(
    "https://huggingface.co/chan4lk/piper-tts-sinhala/resolve/main/si_LK-sinhala-medium.onnx.json",
    siJson
  );

  const siConfig = await generatePiperTokensTxt(siJson, siTokens);
  await patchOnnxMetadata(siOnnx, {
    model_type: "vits",
    comment: "piper",
    language: "Sinhala",
    voice: siConfig.espeak?.voice ?? "si",
    version: 1,
    has_espeak: 1,
    has_g2pw: 0,
    n_speakers: siConfig.num_speakers ?? 1,
    sample_rate: siConfig.audio?.sample_rate ?? 22050,
  });
  console.log("[ok]   Patched Sinhala Piper ONNX metadata & tokens.txt");

  // 3. Tamil MMS-TTS ONNX (Pre-exported facebook/mms-tts-tam for sherpa-onnx)
  const taDir = path.join(MODELS_DIR, "tts", "ta");
  await downloadFile(
    "https://huggingface.co/willwade/mms-tts-multilingual-models-onnx/resolve/main/tam/model.onnx",
    path.join(taDir, "model.onnx")
  );
  await downloadFile(
    "https://huggingface.co/willwade/mms-tts-multilingual-models-onnx/resolve/main/tam/tokens.txt",
    path.join(taDir, "tokens.txt")
  );
  console.log("[ok]   Tamil MMS-TTS ONNX ready");
}

async function setupAsr() {
  console.log("\n=== Setting up whisper.cpp Binaries & Sinhala/Tamil GGML Models ===");

  const binDir = path.join(MODELS_DIR, "bin");
  await fsp.mkdir(binDir, { recursive: true });

  if (process.platform === "win32") {
    const serverExe = path.join(binDir, "whisper-server.exe");
    if (!fs.existsSync(serverExe)) {
      const asset = useCuda
        ? "whisper-bin-win-cuda-12.4.0-x64.zip"
        : "whisper-bin-x64.zip";
      const zipPath = path.join(binDir, asset);
      await downloadFile(
        `https://github.com/ggml-org/whisper.cpp/releases/download/b5907/${asset}`,
        zipPath
      );
      console.log(`[unzip] Extracting ${asset} -> models/bin`);
      execFileSync(
        "powershell",
        [
          "-NoProfile",
          "-Command",
          `Expand-Archive -Path '${zipPath}' -DestinationPath '${binDir}' -Force`,
        ],
        { stdio: "inherit" }
      );
      // Flatten Release/ subfolder if archive extracts nested directory
      const nestedRelease = path.join(binDir, "Release");
      if (fs.existsSync(nestedRelease)) {
        for (const f of await fsp.readdir(nestedRelease)) {
          await fsp.rename(path.join(nestedRelease, f), path.join(binDir, f));
        }
      }
    } else {
      console.log("[skip] models/bin/whisper-server.exe already exists");
    }
  } else {
    console.log(
      "[info] On Linux/macOS, build whisper.cpp or use docker-compose.yml (ghcr.io/ggml-org/whisper.cpp)."
    );
  }

  const asrDir = path.join(MODELS_DIR, "asr");
  await downloadFile(
    "https://huggingface.co/ceylonailabs/whisper-small-sinhala-ggml/resolve/main/ggml-small-sinhala-q8_0.bin",
    path.join(asrDir, "ggml-small-sinhala-q8_0.bin")
  );
  await downloadFile(
    "https://huggingface.co/Pomni/whisper-tamil-small-ggml-allquants/resolve/main/ggml-tamil-small-q5_1.bin",
    path.join(asrDir, "ggml-tamil-small-q5_1.bin")
  );
  console.log("[ok]   Sinhala & Tamil Whisper GGML models ready");
}

async function setupHfModels() {
  console.log("\n=== Pre-warming HuggingFace ONNX Models (BGE-M3 + NLLB-200) ===");
  const { env, pipeline } = await import("@huggingface/transformers");
  env.cacheDir = path.join(MODELS_DIR, "hf-cache");
  env.localModelPath = path.join(MODELS_DIR, "hf-cache");
  env.allowRemoteModels = true;

  console.log("[warm] Downloading Xenova/bge-m3 (q8)...");
  await pipeline("feature-extraction", "Xenova/bge-m3", { dtype: "q8" });
  console.log("[warm] Downloading Xenova/nllb-200-distilled-600M (q8)...");
  await pipeline("translation", "Xenova/nllb-200-distilled-600M", { dtype: "q8" });
  console.log("[ok]   HF ONNX models cached locally (safe for HF_LOCAL_ONLY=true)");
}

async function main() {
  if (runCore) await setupCore();
  if (runAsr) await setupAsr();
  if (runHf) await setupHfModels();
  console.log("\nModel setup completed.");
}

main().catch((err) => {
  console.error("[setup-models] Error:", err);
  process.exit(1);
});
