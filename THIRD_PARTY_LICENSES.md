# Third-party licenses

This project uses the following open-source libraries.

| Library | Version | License |
|---|---|---|
| debug | 4.4.3 | MIT |
| electron-squirrel-startup | 1.0.1 | Apache-2.0 |
| ms | 2.1.3 | MIT |
| sherpa-onnx-node | 2.0.4 | Apache-2.0 |
| sherpa-onnx-win-x64 | 2.0.4 | Apache-2.0 |

Not found by the scanner, listed by hand:

| Item | License | Where |
|---|---|---|
| Cormorant Garamond and Crimson Pro fonts (via the @fontsource packages) | SIL Open Font License 1.1 | built into the app's window; full texts in `node_modules/@fontsource/*/LICENSE` |
| Electron and Chromium | MIT and many others | the packaged app's `LICENSE` and `LICENSES.chromium.html` |
| Speech model sherpa-onnx-streaming-zipformer-en-2023-06-26 | Apache-2.0 (as stated in the model's own README; not independently re-checked) | `models/zipformer-en/` |

| Parakeet TDT 0.6B v2 by NVIDIA (int8 ONNX export via sherpa-onnx). Optional: the user downloads it; EachSaid does not ship it | CC BY 4.0, per NVIDIA's model card (not independently re-checked) | https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2 |
| Punctuation model (Edge-Punct-Casing, via sherpa-onnx) | Apache-2.0 | https://github.com/frankyoujian/Edge-Punct-Casing |
| llama.cpp b13595 Windows CPU build (summary engine) | MIT, copyright the ggml authors; licence file shipped beside it | `models/llm-engine/LICENSE-llama.cpp` |
| LLVM OpenMP runtime (`libomp.dll`, shipped with llama.cpp) | Apache-2.0 with LLVM exceptions; licence file shipped beside it | `models/llm-engine/LICENSE-LLVM-OpenMP` |
| Speaker segmentation model (pyannote segmentation 3.0, ONNX int8 export via sherpa-onnx) | MIT, copyright CNRS 2022 (as stated in the licence file shipped with the model; not independently re-checked) | `models/diarize-segmentation/` |
| Speaker embedding model 3dspeaker_speech_campplus_sv_en_voxceleb_16k (3D-Speaker, via sherpa-onnx) | Its ModelScope model card and the 3D-Speaker repository both state Apache-2.0 (not independently re-checked). Separately, WeSpeaker's documentation says models trained on VoxCeleb follow the dataset's CC BY 4.0 terms; whether that applies to this model is not settled here. To cover either case, credit is given: trained on VoxCeleb (Nagrani, Chung and Zisserman), CC BY 4.0. | `models/diarize-embedding/` |
