#!/usr/bin/env node
/**
 * Zero-Python Model & Binary Setup Script
 * Downloads open-source weights and runtime binaries into ./models/
 *
 * Flags:
 *   --core    Download Silero VAD ONNX + Sinhala Female Piper + Tamil MMS-TTS ONNX (~210 MB)
 *   --voices  Download all 6 Male & Female Piper ONNX voices (Sinhala, Tamil, English) (~315 MB)
 *   --asr     Download prebuilt whisper.cpp binary (Win/Linux) + Sinhala & Tamil GGML models (~480 MB)
 *   --hf      Warm @huggingface/transformers cache (Xenova/bge-m3 + Xenova/nllb-200-distilled-600M)
 *   --cuda    Prefer CUDA whisper.cpp binary on Windows (when --asr is passed)
 *   --all     Run --core, --voices, --asr, and --hf
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { Readable } from "node:stream";
import { pipeline as streamPipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..");
const MODELS_DIR = path.join(ROOT, "models");

const args = new Set(process.argv.slice(2));
const runAll = args.has("--all");
const runCore = runAll || args.has("--core") || args.size === 0;
const runVoices = runAll || args.has("--voices");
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

async function setupPiperVoice(spec) {
  const onnxPath = path.join(MODELS_DIR, "tts", spec.relDir, spec.onnxFile);
  const jsonPath = path.join(MODELS_DIR, "tts", spec.relDir, spec.jsonFile);
  const tokensPath = path.join(MODELS_DIR, "tts", spec.relDir, "tokens.txt");

  await downloadFile(spec.onnxUrl, onnxPath);
  await downloadFile(spec.jsonUrl, jsonPath);

  const cfg = await generatePiperTokensTxt(jsonPath, tokensPath);
  await patchOnnxMetadata(onnxPath, {
    model_type: "vits",
    comment: "piper",
    language: spec.languageName,
    voice: cfg.espeak?.voice ?? spec.defaultEspeakVoice,
    version: 1,
    has_espeak: 1,
    has_g2pw: 0,
    n_speakers: cfg.num_speakers ?? 1,
    sample_rate: cfg.audio?.sample_rate ?? 22050,
  });
  console.log(`[ok]   ${spec.label} ready (${cfg.audio?.sample_rate ?? 22050} Hz)`);
}

async function setupCore() {
  console.log("\n=== Setting up Core Models (Silero VAD + Sinhala Female + Tamil MMS) ===");

  await downloadFile(
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx",
    path.join(MODELS_DIR, "vad", "silero_vad.onnx")
  );

  await setupPiperVoice({
    label: "Sinhala Female (chan4lk OpenSLR-30)",
    relDir: "si",
    onnxFile: "si_LK-sinhala-medium.onnx",
    jsonFile: "si_LK-sinhala-medium.onnx.json",
    onnxUrl:
      "https://huggingface.co/chan4lk/piper-tts-sinhala/resolve/main/si_LK-sinhala-medium.onnx",
    jsonUrl:
      "https://huggingface.co/chan4lk/piper-tts-sinhala/resolve/main/si_LK-sinhala-medium.onnx.json",
    languageName: "Sinhala",
    defaultEspeakVoice: "si",
  });

  const taDir = path.join(MODELS_DIR, "tts", "ta");
  await downloadFile(
    "https://huggingface.co/willwade/mms-tts-multilingual-models-onnx/resolve/main/tam/model.onnx",
    path.join(taDir, "model.onnx")
  );
  await downloadFile(
    "https://huggingface.co/willwade/mms-tts-multilingual-models-onnx/resolve/main/tam/tokens.txt",
    path.join(taDir, "tokens.txt")
  );
  console.log("[ok]   Tamil MMS-TTS ONNX fallback ready");
}

async function setupAllMaleFemaleVoices() {
  console.log("\n=== Setting up Male & Female Voices (Sinhala, Tamil, English) ===");

  const voices = [
    {
      label: "Sinhala Female (chan4lk OpenSLR-30)",
      relDir: path.join("si", "female"),
      onnxFile: "si_LK-sinhala-medium.onnx",
      jsonFile: "si_LK-sinhala-medium.onnx.json",
      onnxUrl:
        "https://huggingface.co/chan4lk/piper-tts-sinhala/resolve/main/si_LK-sinhala-medium.onnx",
      jsonUrl:
        "https://huggingface.co/chan4lk/piper-tts-sinhala/resolve/main/si_LK-sinhala-medium.onnx.json",
      languageName: "Sinhala",
      defaultEspeakVoice: "si",
    },
    {
      label: "Sinhala Male (intellisr Mr. Ashoka Weerawardhana)",
      relDir: path.join("si", "male"),
      onnxFile: "model.onnx",
      jsonFile: "model.onnx.json",
      onnxUrl:
        "https://huggingface.co/intellisr/sinhala-tts-piper-v1/resolve/main/model.onnx",
      jsonUrl:
        "https://huggingface.co/intellisr/sinhala-tts-piper-v1/resolve/main/model.onnx.json",
      languageName: "Sinhala",
      defaultEspeakVoice: "si",
    },
    {
      label: "Tamil Female (Jeyaram-K HemaLatha)",
      relDir: path.join("ta", "female"),
      onnxFile: "ta_IN-HemaLatha-medium.onnx",
      jsonFile: "ta_IN-HemaLatha-medium.onnx.json",
      onnxUrl:
        "https://huggingface.co/Jeyaram-K/piper-tamil-voices/resolve/main/ta_IN-HemaLatha-medium/ta_IN-HemaLatha-medium.onnx",
      jsonUrl:
        "https://huggingface.co/Jeyaram-K/piper-tamil-voices/resolve/main/ta_IN-HemaLatha-medium/ta_IN-HemaLatha-medium.onnx.json",
      languageName: "Tamil",
      defaultEspeakVoice: "ta",
    },
    {
      label: "Tamil Male (Jeyaram-K ValluvarNeural)",
      relDir: path.join("ta", "male"),
      onnxFile: "ta_IN-ValluvarNeural-medium.onnx",
      jsonFile: "ta_IN-ValluvarNeural-medium.onnx.json",
      onnxUrl:
        "https://huggingface.co/Jeyaram-K/piper-tamil-voices/resolve/main/ta_IN-ValluvarNeural-medium/ta_IN-ValluvarNeural-medium.onnx",
      jsonUrl:
        "https://huggingface.co/Jeyaram-K/piper-tamil-voices/resolve/main/ta_IN-ValluvarNeural-medium/ta_IN-ValluvarNeural-medium.onnx.json",
      languageName: "Tamil",
      defaultEspeakVoice: "ta",
    },
    {
      label: "English Female (US Amy)",
      relDir: path.join("en", "female"),
      onnxFile: "en_US-amy-medium.onnx",
      jsonFile: "en_US-amy-medium.onnx.json",
      onnxUrl:
        "https://huggingface.co/speaches-ai/piper-en_US-amy-medium/resolve/main/model.onnx",
      jsonUrl:
        "https://huggingface.co/speaches-ai/piper-en_US-amy-medium/resolve/main/config.json",
      languageName: "English",
      defaultEspeakVoice: "en-us",
    },
    {
      label: "English Male (US Ryan)",
      relDir: path.join("en", "male"),
      onnxFile: "en_US-ryan-medium.onnx",
      jsonFile: "en_US-ryan-medium.onnx.json",
      onnxUrl:
        "https://huggingface.co/speaches-ai/piper-en_US-ryan-medium/resolve/main/model.onnx",
      jsonUrl:
        "https://huggingface.co/speaches-ai/piper-en_US-ryan-medium/resolve/main/config.json",
      languageName: "English",
      defaultEspeakVoice: "en-us",
    },
  ];

  for (const voice of voices) {
    // Reuse si/si_LK-sinhala-medium.onnx if already downloaded in --core
    if (voice.relDir === path.join("si", "female")) {
      const legacyOnnx = path.join(MODELS_DIR, "tts", "si", "si_LK-sinhala-medium.onnx");
      const legacyJson = path.join(
        MODELS_DIR,
        "tts",
        "si",
        "si_LK-sinhala-medium.onnx.json"
      );
      const targetDir = path.join(MODELS_DIR, "tts", voice.relDir);
      await fsp.mkdir(targetDir, { recursive: true });
      const targetOnnx = path.join(targetDir, voice.onnxFile);
      const targetJson = path.join(targetDir, voice.jsonFile);
      if (fs.existsSync(legacyOnnx) && !fs.existsSync(targetOnnx)) {
        await fsp.copyFile(legacyOnnx, targetOnnx);
      }
      if (fs.existsSync(legacyJson) && !fs.existsSync(targetJson)) {
        await fsp.copyFile(legacyJson, targetJson);
      }
    }
    await setupPiperVoice(voice);
  }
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
  await downloadFile(
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en-q5_1.bin",
    path.join(asrDir, "ggml-base.en-q5_1.bin")
  );
  console.log("[ok]   Sinhala, Tamil & English Whisper GGML models ready");
}


async function setupHfModel(task, modelId) {
  const req = createRequire(
    path.join(ROOT, "apps", "orchestrator", "package.json")
  );

  const transformersEntry = req.resolve("@huggingface/transformers");

  const { env, pipeline } = await import(
    pathToFileURL(transformersEntry).href
  );

  env.cacheDir = path.join(MODELS_DIR, "hf-cache");
  env.localModelPath = path.join(MODELS_DIR, "hf-cache");
  env.allowRemoteModels = true;

  console.log(`[warm] Loading ${modelId} (q8, low-memory CPU)...`);

  const model = await pipeline(task, modelId, {
    dtype: "q8",
    device: "cpu",
    session_options: {
      executionProviders: ["cpu"],
      graphOptimizationLevel: "disabled",
      enableCpuMemArena: false,
      enableMemPattern: false,
      intraOpNumThreads: 1,
      interOpNumThreads: 1,
      executionMode: "sequential"
    }
  });

  await model.dispose();

  console.log(`[ok] ${modelId} loaded and released`);
}

async function setupHfModels() {
  console.log("\n=== Pre-warming HuggingFace ONNX Models ===");

  const scriptPath = fileURLToPath(import.meta.url);

  for (const workerFlag of [
    "--hf-worker-bge",
    "--hf-worker-nllb"
  ]) {
    execFileSync(process.execPath, [scriptPath, workerFlag], {
      cwd: ROOT,
      stdio: "inherit"
    });
  }

  console.log("[ok] HF ONNX models cached locally (safe for HF_LOCAL_ONLY=true)");
}


async function main() {
  if (args.has("--hf-worker-bge")) {
    await setupHfModel("feature-extraction", "Xenova/bge-m3");
    return;
  }

  if (args.has("--hf-worker-nllb")) {
    await setupHfModel(
      "translation",
      "Xenova/nllb-200-distilled-600M"
    );
    return;
  }

  if (runCore) await setupCore();
  if (runVoices) await setupAllMaleFemaleVoices();
  if (runAsr) await setupAsr();
  if (runHf) await setupHfModels();

  console.log("\nModel setup completed.");
}


main().catch((err) => {
  console.error("[setup-models] Error:", err);
  process.exit(1);
});
