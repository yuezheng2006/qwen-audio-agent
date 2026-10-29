# SGLang Omni native ASR attribution

Lingora integrates the unmodified native Qwen3-ASR runtime from SGLang Omni / Voxt,
release voxt-v1.16.0, source commit 5f3a4e25dc1292f2e565ad10b37357416a07813c.
We do not bundle the Voxt application or its Swift UI.
Source: https://github.com/sgl-project/sglang-omni
License: Apache-2.0, see SGLang-Omni-LICENSE.txt.

Bundled runtime dependencies and license texts:
- MLX 0.32.3 (including libjaccl and Metal kernels), Apple Inc.: MLX-LICENSE.txt (MIT).
- nlohmann/json 3.11.3: nlohmann-json-LICENSE.txt (MIT).
- CivetWeb 1.16: CivetWeb-LICENSE.txt (MIT).
- PCRE2 10.44: PCRE2-LICENSE.txt (BSD and Unicode notices).

Model: mlx-community/Qwen3-ASR-0.6B-4bit, derived from Qwen/Qwen3-ASR-0.6B
using mlx-audio 0.3.1; model-card license Apache-2.0 (full text in
SGLang-Omni-LICENSE.txt). Revision 313d850181767edf09f00a9c289becca70e58cd0.
https://huggingface.co/mlx-community/Qwen3-ASR-0.6B-4bit
https://huggingface.co/Qwen/Qwen3-ASR-0.6B

Exact runtime/model hashes and source revision: config/omni-asr-manifest.json.
The integration adapter, lifecycle management, installer and UI are Lingora code;
no claims of endorsement by the upstream authors are made.
