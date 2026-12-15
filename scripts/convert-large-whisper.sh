#!/usr/bin/env bash
# One-time offline conversion script for 16GB+ VRAM deployments wanting
# kasunw/whisper-large-v3-sinhala and santhakumar/whisper-tamil in GGML Q5_1 format.
set -euo pipefail

mkdir -p models/asr tools
if [ ! -d tools/whisper.cpp ]; then
  git clone --depth 1 https://github.com/ggml-org/whisper.cpp tools/whisper.cpp
fi

cmake -S tools/whisper.cpp -B tools/whisper.cpp/build -DGGML_CUDA=1
cmake --build tools/whisper.cpp/build -j --config Release

# Requires one-time Python + transformers/torch in a disposable build venv:
# pip install torch transformers huggingface_hub
python3 -m huggingface_hub.commands.huggingface_cli download kasunw/whisper-large-v3-sinhala --local-dir tools/hf-si
python3 tools/whisper.cpp/models/convert-h5-to-ggml.py tools/hf-si tools/whisper.cpp models/asr/tmp-si
./tools/whisper.cpp/build/bin/quantize models/asr/tmp-si/ggml-model.bin models/asr/ggml-whisper-large-v3-sinhala-kasunw-q5_1.bin q5_1

python3 -m huggingface_hub.commands.huggingface_cli download santhakumar/whisper-tamil --local-dir tools/hf-ta
python3 tools/whisper.cpp/models/convert-h5-to-ggml.py tools/hf-ta tools/whisper.cpp models/asr/tmp-ta
./tools/whisper.cpp/build/bin/quantize models/asr/tmp-ta/ggml-model.bin models/asr/ggml-whisper-tamil-santhakumar-q5_1.bin q5_1
