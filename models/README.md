# Speech model

The app needs one model folder here, `zipformer-en/`, holding
`encoder-`, `decoder-` and `joiner-epoch-99-avg-1-chunk-16-left-128.int8.onnx`
and `tokens.txt` (about 68 MB).

Source: sherpa-onnx-streaming-zipformer-en-2023-06-26 from the k2-fsa
sherpa-onnx releases (Apache-2.0, as stated in its README). It is not committed because of its size;
the packaged app carries it as a resource, so users download nothing.
The tests also need the release's `test_wavs/0.wav`, `1.wav` and `trans.txt`
in `models/test-wavs/`, which is never packaged.

# Punctuation model

`punct-en/` holds `model.int8.onnx` and `bpe.vocab` (about 7.6 MB), the English
punctuation and casing model from the k2-fsa sherpa-onnx `punctuation-models`
release (`sherpa-onnx-online-punct-en-2024-08-06`), made by Edge-Punct-Casing
(Apache-2.0). Not committed; shipped as an app resource. Without it, captions
get plain sentence case.

# Speaker models (naming who is speaking)

- `diarize-segmentation/` holds `model.int8.onnx` (about 1.5 MB) and its
  `LICENSE`: pyannote segmentation 3.0 (MIT, CNRS 2022) exported for sherpa-onnx.
- `diarize-embedding/model.onnx` (29,596,979 bytes) is
  `3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx` from the sherpa-onnx
  `speaker-recongition-models` release on GitHub (3D-Speaker; Apache-2.0 per its
  model card; see THIRD_PARTY_LICENSES.md for the open licence question).

Neither is committed; both ship as app resources, so users download nothing.

# Summary engine (summaries on this PC)

`llm-engine/` holds the Windows CPU build of llama.cpp b13595 (MIT), from the
`llama-b13595-bin-win-cpu-x64.zip` GitHub release asset (27,749,718 bytes,
sha256 `0694c67b00dde53f8db856474cae4b45ae7619bb25dbec16a10dabc540c98a7f`).
Only these files are copied out: `llama-completion.exe`,
`llama-completion-impl.dll`, `llama-common.dll`, `llama.dll`, `ggml.dll`,
`ggml-base.dll`, every `ggml-cpu-*.dll`, `libomp.dll` and
`LICENSE-LLVM-OpenMP` (about 36 MB). Add `LICENSE-llama.cpp`, the text of
https://github.com/ggml-org/llama.cpp/blob/b13595/LICENSE (not in the zip). Not committed; shipped as an app resource.
The model itself is never shipped or downloaded by the app: the user picks a
`.gguf` file in Settings.

# Improving a saved transcript (Parakeet)

Never shipped or downloaded by the app. The user downloads four files from
https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8/tree/main into one
folder and picks `tokens.txt` in Settings. Parakeet TDT 0.6B v2 by NVIDIA,
CC BY 4.0. Sizes and sha256 of the files tested:

| File | Bytes | sha256 |
| --- | --- | --- |
| `encoder.int8.onnx` | 652,282,309 | `92a10bd9c23936ea0566c29f963bc57c2a5df4261b6a8921c39abea66557ca8b` |
| `decoder.int8.onnx` | 7,257,753 | `4d097bae3bac5c96018d5293ba39f1b657296102b142affda40378f38b020f41` |
| `joiner.int8.onnx` | 1,739,080 | `77a29f3e5ac7d37074e0af465391b80f314015d5b97f0f90c6c7767f1d56f428` |
| `tokens.txt` | 9,384 | `ec182b70dd42113aff6c5372c75cac58c952443eb22322f57bbd7f53977d497d` |

The download page's own listing gives `encoder.int8.onnx` as sha256
`928beda4b0aeebed5f577a60d7047a798228073fc3d32782ed3e7526f5760353`
(same size, not tested here). The app accepts both.
