# MiniCPM5-2B：本地语言模型候选

记录日期：2026-09-07。来源：用户提供的发布介绍；后续已通过 GitHub 连接读取官方 README。

- 模型卡：https://huggingface.co/openbmb/MiniCPM5-2B
- 官方仓库：https://github.com/OpenBMB/MiniCPM
- 魔搭：https://modelscope.cn/models/OpenBMB/MiniCPM5-2B

用户提供的信息：2B 参数语言模型，面向边缘设备；发布介绍称 Artificial Analysis 智能指数 23、Agentic 指数 20，34 项基准平均 53.9，并开放数据、训练配方与 RL 技术栈。官方 README 确认 2B 发布、GGUF/MLX 等变体与官方平均分 53.9；这是发布方报告，未完成独立复现。Artificial Analysis 的实时排名仍未核验，未作为已验证结果展示在客户端。

客户端定位：模型与配置 → 语言模型 LLM。作为本地文本推理及工具调用候选，不归入 ASR、TTS 或已验证全双工。现有级联 LLM 客户端支持 OpenAI 兼容的流式 chat/completions 与工具调用，但尚未对本模型做协议适配或推理验证。

官方已提供 BF16、GGUF、MLX 等发布变体。接入前仍需核对对应许可、Apple Silicon 内存需求、工具调用格式、首 token 延迟和持续生成速度。当前没有自动下载权重、安装依赖或修改默认引擎。

最初核验受限，后续 GitHub README 读取成功。此前失败记录：网页工具连接失败；Jina 模型卡请求返回 403；GitHub CLI 请求返回 EOF；本机未配置 web-reader 后端。
