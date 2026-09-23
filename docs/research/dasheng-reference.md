# Dasheng (ReadAloud)

> Repo: [wquguru/dasheng](https://github.com/wquguru/dasheng)
> Recorded: 2026-09-21

A Next.js reading-aloud scorer: Confucius4-R2T2 streams words every 160ms with a stable prefix; Jev answers only closed questions (yes/no, pick-one, 1–5) on text; local arithmetic does omissions, insertions, and pace. It is a Liulishuo-style drill, not a Voice Agent.

Borrow the append-only STT contract and the split between closed judgments and local math. Do not borrow the language-course shell, do not make R2T2 the default cascade STT, and do not treat text matching as pronunciation scoring. R2T2 is now an optional streaming STT sidecar; it still needs NVIDIA / vLLM and does not run on Mac.

Full analysis: [Chinese notes](./dasheng-reference.zh.md).
