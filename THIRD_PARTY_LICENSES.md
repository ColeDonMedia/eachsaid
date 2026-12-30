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
| Cormorant Garamond and Crimson Pro fonts (via the @fontsource packages) | SIL Open Font License 1.1 | built into the app's window; full texts in the installed app's `resources/licenses/` folder |
| Electron and Chromium | MIT and many others | `resources/licenses/LICENSES.chromium.html`, and the `LICENSE` in the app folder |
| Speech model sherpa-onnx-streaming-zipformer-en-2023-06-26 | Apache-2.0 (as stated in the model's own README; not independently re-checked) | `resources/zipformer-en/` |
| Parakeet TDT 0.6B v2 by NVIDIA (int8 ONNX export via sherpa-onnx). Optional: the user downloads it; EachSaid does not ship it | CC BY 4.0, per NVIDIA's model card (not independently re-checked) | https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2 |
| Punctuation model (Edge-Punct-Casing, via sherpa-onnx) | Apache-2.0 | https://github.com/frankyoujian/Edge-Punct-Casing |
| llama.cpp b13595 Windows CPU build (summary engine) | MIT, copyright the ggml authors; licence file shipped beside it | `resources/llm-engine/LICENSE-llama.cpp` |
| LLVM OpenMP runtime (`libomp.dll`, shipped with llama.cpp) | Apache-2.0 with LLVM exceptions; licence file shipped beside it | `resources/llm-engine/LICENSE-LLVM-OpenMP` |
| Speaker segmentation model (pyannote segmentation 3.0, ONNX int8 export via sherpa-onnx) | MIT, copyright CNRS 2022 (as stated in the licence file shipped with the model; not independently re-checked) | `resources/diarize-segmentation/` |
| Speaker embedding model 3dspeaker_speech_campplus_sv_en_voxceleb_16k (3D-Speaker, via sherpa-onnx) | Its ModelScope model card and the 3D-Speaker repository both state Apache-2.0 (not independently re-checked). Separately, WeSpeaker's documentation says models trained on VoxCeleb follow the dataset's CC BY 4.0 terms; whether that applies to this model is not settled here. To cover either case, credit is given: trained on VoxCeleb (Nagrani, Chung and Zisserman), CC BY 4.0. | `resources/diarize-embedding/` |
| ONNX Runtime (`onnxruntime.dll`, shipped with sherpa-onnx) | MIT, Microsoft Corporation | `licenses/onnxruntime-MIT.txt`, which links its third-party notices |
| Built into sherpa-onnx: kaldi-native-fbank, OpenFst, simple-sentencepiece and others | Apache-2.0 for these three; see sherpa-onnx's repository for the rest | https://github.com/k2-fsa/sherpa-onnx |
| KISS FFT, built into sherpa-onnx | BSD-3-Clause | `licenses/kissfft-BSD-3-Clause.txt` |
| Squirrel.Windows (installer and updater files) | MIT, GitHub, Inc. | `licenses/squirrel-MIT.txt` |

The installed app carries the licence texts in `resources/licenses/`; `Apache-2.0.txt` there covers every Apache-2.0 item above.
