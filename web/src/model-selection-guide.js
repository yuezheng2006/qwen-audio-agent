// Curated evidence: official repository READMEs checked 2026-09-07, plus local adapters.
// Scenarios indicate evaluation fit, never installation or latency guarantees.
export const MODEL_SCENARIOS = [
  ['all', '全部场景'], ['realtime', '实时交互'], ['cascade', '级联组合'], ['music', '歌曲创作'],
  ['local', '本地部署'], ['dialect-asr', '方言识别'], ['dialect-tts', '方言合成'],
  ['longform', '长音频 / 多人'], ['book', '整书制作'], ['edge', '轻量端侧'], ['memory', '长期记忆'],
]
const official = '官方 README 已核对 · 2026-09-07；本机未实测'
const code = '已核对当前项目适配器；本机性能未实测'
const suggested = '用户提供的清单；官方模型卡待核验'
const gh = (repo) => `https://github.com/${repo}`
const hf = (id) => `https://huggingface.co/${id}`
const item = (id, name, category, detail, guidance, extra = {}) => ({ id, name, category, detail, integrated: false, local: true, ...guidance, ...extra })
const pending = (id, name, category, detail, source) => item(id, name, category, detail, {
  scenarios: ['cascade'], realtime: '具体型号及流式接口待核验', deployment: '云端服务候选，需用户开通',
  dialect: '具体方言及音色待核验', limitation: '未接入，不能以厂商品牌代替模型能力。', evidence: suggested, source,
}, { local: false })
const audio8 = (id, name, category, sizeB, variants) => item(id, name, category,
  `Audio8 发布清单中的 ${sizeB}B 规模${category === 'asr' ? '识别' : '合成'}候选；部署变体合并展示。`, {
    sizeB, variants, scenarios: ['local', 'cascade', ...(sizeB <= 0.6 ? ['edge'] : [])],
    realtime: '尚未核验流式输入、增量输出与延迟', deployment: '按变体验证运行后端；不代表已适配当前 Mac',
    dialect: '语言、方言覆盖待模型卡核验', limitation: 'INT8 / INT4 是量化精度，ANE / ONNX 是部署路径；分组关系来自用户清单，兼容性未确认。', evidence: suggested,
    source: hf(variants[0][1]),
  })

export const CURATED_MODELS = [
  item('llm:qwen-flash', 'Qwen Flash（项目级联默认）', 'llm', '现有级联链路的默认文本推理模型，负责生成回复和工具调用。', {
    scenarios: ['cascade', 'realtime'], realtime: '项目已接入流式文本与工具调用；实际延迟需测量',
    deployment: '默认使用云端兼容接口，可通过配置更换模型与端点', dialect: '处理识别后的文本，不直接承担方言识别或合成',
    limitation: '同一链路可以更换推理模型；不要把它与 Qwen 原生语音端到端模型混为一谈。', evidence: code,
    usage: '实时对话 · 级联文本推理',
  }, { integrated: true, local: false, model: 'qwen-flash', serviceKey: 'DASHSCOPE_API_KEY' }),
  item('tts:qwen3-local', 'Qwen3-TTS', 'tts', '开源音色克隆、音色设计与预设音色家族；不同子型号不能互换能力。', {
    scenarios: ['local', 'cascade', 'realtime', 'dialect-tts'],
    realtime: '模型支持流式；本客户端尚未接入，所读 vLLM-Omni 指南仍注明离线推理',
    deployment: '需模型、Tokenizer 与推理服务；不能直接套用云端 Qwen TTS 配置',
    dialect: 'CustomVoice 中 Dylan 为北京话音色、Eric 为四川话音色；不表示任意方言都支持',
    limitation: 'Base 用于克隆、VoiceDesign 用于设计；须选择正确子型号并验证流式后端。', evidence: official, source: gh('QwenLM/Qwen3-TTS'),
    variants: [['CustomVoice 1.7B', 'Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice'], ['CustomVoice 0.6B', 'Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice'], ['Base 1.7B', 'Qwen/Qwen3-TTS-12Hz-1.7B-Base'], ['VoiceDesign 1.7B', 'Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign']],
  }),
  item('tts:omnivoice', 'OmniVoice', 'tts', 'K2-FSA 的多语种零样本 TTS：声音克隆、声音设计、自动音色和细粒度发音控制。', {
    scenarios: ['local', 'cascade', 'realtime', 'longform', 'dialect-tts'],
    sizeB: 2,
    realtime: '官方报告 RTF 最低约 0.025，属于生成吞吐指标；本客户端尚未接入流式输出，不能直接当作实时全双工保证',
    deployment: 'Python 3.10+、PyTorch 2.4+；支持 CUDA、Apple Silicon MPS 与 Intel XPU，需通过独立 Worker / sidecar 部署',
    dialect: '官方支持 600+ 语言；声音设计明确支持中文方言属性（如四川话、陕西话），实际音质需按样本验证',
    limitation: '当前仅登记为本地候选，未接入聆界 TTS 适配器；建议先做 24kHz 输出、3–10 秒参考音频、中文同语种克隆和取消能力烟测。',
    evidence: '官方 README 与 voice-design 文档已核对 · 2026-09-12；本机未实测',
    source: 'https://github.com/k2-fsa/OmniVoice',
    variants: [['Hugging Face 权重', 'k2-fsa/OmniVoice'], ['本地 Gradio', 'omnivoice-demo'], ['单条 CLI', 'omnivoice-infer'], ['批量 CLI', 'omnivoice-infer-batch']],
    usage: '本地 TTS · 声音克隆 · 声音设计 · 多语种 / 方言对照 · 长文本分段合成',
    license: '代码与模型仓库 Apache-2.0；自托管时仍需遵守其禁止未经授权克隆、冒用和欺诈的使用要求。',
  }, { integrated: false, local: true, deploymentLabel: '本地候选 · 待接入' }),
  item('tts:chatterbox-v3', 'Chatterbox Multilingual V3', 'tts', 'Resemble AI 的 0.5B 多语种 TTS，支持零样本声音克隆；V3 侧重跨语言音色一致性、降低重复和跑题。', {
    scenarios: ['local', 'cascade', 'longform', 'dialect-tts'],
    realtime: '不是原生实时协议；可作为本地级联 TTS Worker，需按分句输出和首包延迟实测',
    deployment: 'Python 3.11、PyTorch；支持 CUDA / MPS / CPU，建议先用独立 Worker 隔离模型依赖',
    dialect: '通用多语种包含中文；官方另提供中文单语言包，方言与口音仍需用样本核验',
    limitation: '当前未接入聆界；参考音频语言应与目标语言匹配，否则可能迁移口音。不能把模型支持语言列表当作方言质量保证。',
    evidence: '官方 README 已核对 · 2026-09-13；本机未实测',
    source: gh('resemble-ai/chatterbox'),
    variants: [['Multilingual V3 0.5B', 'ResembleAI/chatterbox'], ['中文单语言包', 'ResembleAI/Chatterbox-Multilingual-zh-cmn']],
    usage: '本地 TTS · 跨语言克隆 · 中文音色对照',
    license: '代码仓库 MIT；模型与单语言权重的具体使用条款以模型卡为准。',
  }),
  item('tts:chatterbox-turbo', 'Chatterbox-Turbo', 'tts', '350M 英语 TTS，单步解码并原生支持 [laugh]、[chuckle]、[cough] 等拟声标签。', {
    scenarios: ['local', 'cascade', 'realtime'],
    realtime: '面向低延迟 Agent，但当前项目没有 Chatterbox 流式适配；先测分句级级联和打断',
    deployment: 'CUDA / 本地 Worker；需要约定参考音频、模型缓存和音频输出格式',
    dialect: '英语优先，不作为中文或中文方言默认模型',
    limitation: '拟声标签是模型输入能力，不等同于自动识别笑声；需要在 UI 中提供可提示的标签示例。',
    evidence: '官方 README 已核对 · 2026-09-13；本机未实测', source: gh('resemble-ai/chatterbox'),
    usage: '英语实时 Agent · 情绪化旁白 · 拟声演示',
  }),
  item('tts:chatterbox-nano', 'Chatterbox-Nano', 'tts', '110M 英语轻量 TTS，目标是 CPU 和端侧部署，官方宣称 8 核 CPU 可达 3 倍实时。', {
    scenarios: ['local', 'edge', 'cascade'],
    realtime: '适合作为端侧低资源烟测；3 倍实时是官方环境数据，需在用户设备重新测量',
    deployment: 'CPU 优先，模型体积和依赖更适合随客户端提供可选 Worker',
    dialect: '英语优先；不用于中文主链路',
    limitation: '暂不安装、不作为默认依赖；先验证 macOS CPU、打断和音频质量，再决定是否打包。',
    evidence: '官方 README 已核对 · 2026-09-13；本机未实测', source: gh('resemble-ai/chatterbox'),
    usage: '端侧英语 Agent · 离线演示 · 低内存设备',
  }),
  item('audio:mimo', '小米 MiMo-Audio-7B-Instruct', 'realtime', '音频理解、口语对话和指令式 TTS 候选；Base 版另侧重少样本音频任务。', {
    scenarios: ['local'], realtime: '能做语音对话；尚无本客户端流式及全双工验证',
    deployment: '官方示例：Linux、Python 3.12、CUDA ≥ 12，另需 1.2B 音频 Tokenizer',
    dialect: '本次资料未确立具体方言清单', limitation: '7B 模型与音频 Tokenizer 要分别计入资源；不是 Mac 开箱即用方案。', evidence: official, source: gh('XiaomiMiMo/MiMo-Audio'),
  }),
  item('audio:auk', 'AuK 1.5B / AuK-Flash', 'audio', '腾讯开源的统一音频编辑候选：用自然语言完成 TTS、零样本克隆、语音编辑、情绪与音色控制、去噪、分离和歌词改写。', {
    scenarios: ['local', 'cascade', 'music', 'longform'],
    realtime: '面向整段生成与编辑；不作为实时全双工对话引擎，AuK-Flash 适合先做本地低延迟烟测',
    deployment: 'Python 3.10 + PyTorch；需要 AuK/AuK-Flash 权重、Qwen2.5-Omni-3B 编码器与 VAE，官方路径偏 CUDA/Linux',
    dialect: '可通过自然语言指令控制口音与风格；具体中文方言覆盖需用本机样本逐项验证',
    limitation: '当前未接入聆界 Worker，也未确认 Apple Silicon/MPS 兼容性；模型体积与显存不能按 1.5B 单独估算',
    evidence: '官方 GitHub、项目页与模型卡已核对 · 2026-09-10',
    source: 'https://github.com/Tencent-Hunyuan/AuK',
    license: 'MIT（模型及代码许可仍需按发布仓库与权重说明分别核对）',
    usage: '本地测试 · 语音编辑 · 增强与分离 · 歌曲人声处理',
  }, { integrated: false, local: true, sizeB: 1.5, deploymentLabel: '本地候选 · 待安装' }),
  item('llm:minimax-m25', 'MiniMax-M2.5', 'llm', '编码、搜索和工具调用导向的语言模型，用于复杂代理任务选型。', {
    scenarios: ['cascade'], realtime: '复杂任务能力不等于低首字延迟；对话需控制推理预算',
    deployment: '官方提供 API 与权重渠道；自托管资源需单独评估', dialect: '语言模型，不负责识别或合成方言',
    limitation: '优先作为复杂任务后台模型评估；不要作为轻量端侧模型默认安装。', evidence: official, source: gh('MiniMax-AI/MiniMax-M2.5'),
  }, { local: false, deploymentLabel: '云端 / 自托管候选' }),
  item('llm:seed-oss', '字节 Seed-OSS-36B-Instruct', 'llm', '开放权重的长上下文、推理和代理模型；与豆包云端语音服务分开评估。', {
    sizeB: 36, scenarios: ['cascade', 'local'], realtime: '支持思考预算控制；本机首字延迟未测',
    deployment: '36B 参数，自托管需评估内存与推理服务', dialect: '语言模型，不替代 ASR / TTS',
    limitation: '官方主要优化国际化场景，不能凭品牌推断中文语音效果。', evidence: official, source: gh('ByteDance-Seed/seed-oss'),
  }),
  item('music:minimax', 'MiniMax Music', 'music', '在线歌曲生成服务，适合从歌词和风格描述快速生成完整歌曲。', {
    scenarios: ['music'], realtime: '提交后异步生成，不是实时对话通道',
    deployment: '云端服务，需要 MiniMax 音乐 API 密钥与对应账户权限',
    dialect: '歌曲人声的语言与风格由提示词及服务模型决定，未按方言逐一验证',
    limitation: '按服务规则计费；密钥已配置不等于账户权限、额度或生成质量已验证。', evidence: suggested, source: 'https://minimax.io/audio',
    usage: '歌曲创作 · 在线生成',
  }, { local: false, integrated: true, serviceKey: 'MINIMAX_API_KEY', deploymentLabel: '在线服务' }),
  item('music:mureka', 'Mureka', 'music', '在线歌曲生成与多首结果输出服务，适合比较不同编曲候选。', {
    scenarios: ['music'], realtime: '提交后异步生成，不是实时对话通道',
    deployment: '云端服务，需要 Mureka API 密钥、区域和账户额度',
    dialect: '歌曲人声的语言与风格由提示词及服务模型决定，未按方言逐一验证',
    limitation: '可一次返回多首并按首计费；客户端会保留每个结果的独立下载地址。', evidence: suggested, source: 'https://mureka.ai/',
    usage: '歌曲创作 · 在线生成',
  }, { local: false, integrated: true, serviceKey: 'MUREKA_API_KEY', deploymentLabel: '在线服务' }),
  item('music:yue2-3b', 'YuE2-3B', 'music', '可编辑乐谱驱动的歌曲生成模型：将歌词、旋律与和弦组织成完整歌曲，也支持零样本翻唱和歌词、风格编辑。', {
    scenarios: ['music', 'local', 'longform'],
    realtime: '离线歌曲生成与编辑路线，不用于实时对话；完整歌曲需按段落与显存规划生成',
    deployment: '本地 CUDA 推理候选；官方发布信息要求约 24GB GPU，可生成 48kHz 立体声，无需量化',
    dialect: '歌词语言和演唱风格由模型与提示控制；中文方言覆盖需要用样本逐项验证',
    limitation: '当前未接入聆界歌曲 Worker，模型库中作为本地候选展示；权重 CC BY-NC 4.0，仅研究与非商业用途。',
    evidence: '用户提供的 YuE2-3B 发布信息；模型卡与论文链接已登记，客户端未实测',
    source: 'https://modelscope.ai/models/m-a-p/YuE2-3B',
    paper: 'https://modelscope.ai/papers/2503.08638',
    license: '代码 Apache-2.0；权重 CC BY-NC 4.0（仅研究与非商业）',
    usage: '歌曲创作 · 乐谱编辑 · 零样本翻唱 · 歌词与风格编辑',
  }, { local: true, integrated: false, sizeB: 3, deploymentLabel: '本地候选 · 约 24GB GPU' }),
  pending('asr:doubao', '豆包语音识别（待选具体型号）', 'asr', '纳入中文、方言及流式识别对照评测；当前不宣称已验证支持。', 'https://www.volcengine.com/'),
  pending('tts:doubao', '豆包语音合成（待选具体型号）', 'tts', '纳入中文配音、声音克隆与实时合成选型；音色、接口版本需要逐项核验。', 'https://www.volcengine.com/'),
  { ...pending('realtime:doubao', '豆包实时语音（待选具体型号）', 'realtime', '端到端语音对话的待评估服务，不能用豆包 ASR 或 TTS 的能力代替。', 'https://www.volcengine.com/'), scenarios: ['realtime'] },
  ...[
    ['flash', 'Eleven Flash v2.5', '偏低延迟对话合成', ['cascade', 'realtime']],
    ['multilingual', 'Eleven Multilingual v2', '偏稳定旁白与长文本制作', ['cascade', 'longform']],
    ['v3', 'Eleven v3', '偏情绪表现与可控表达', ['cascade', 'longform']],
  ].map(([key, name, detail, scenarios]) => item(`tts:eleven-${key}`, name, 'tts', detail, {
    scenarios, realtime: key === 'flash' ? '官方定位低延迟；标称约 75ms 不包含本客户端网络与播放链路' : '具体模型流式接口与延迟需进一步验证',
    deployment: '云端服务，客户端未接入', dialect: '官方描述多语言；具体中文方言需逐音色验证',
    limitation: '自然度、情绪和一致性需要同文稿盲听；不能跨模型套用延迟或音色能力。',
    evidence: '官方首页已核对 · 2026-09-07；本机未实测', source: 'https://elevenlabs.io/',
  }, { local: false })),
  item('workflow:audiobook', 'Qwen Audiobook Converter', 'workflow', '把文档分块送入本地 Qwen3-TTS，再组装为有声书；是制作工具，不是新模型。', {
    scenarios: ['local', 'longform', 'book'], realtime: '离线批量制作，不用于实时对话',
    deployment: 'Python、FFmpeg 与运行中的 Qwen3-TTS Gradio 服务；当前客户端未整合',
    dialect: '沿用底层 TTS；上游代码默认 English / Ryan，不能直接用于中文整书',
    limitation: '已有分块缓存、重试和 MP3 拼接；章节识别、持久化续跑、M4B 仍在路线图。缓存键缺少语言、模型版本和参考音频内容指纹。',
    evidence: '上游 README 与转换器代码已核对 · 2026-09-07', source: gh('WhiskeyCoder/Qwen3-Audiobook-Converter'),
    usage: '整书场景参考 · 复用现有工作室与声音库，不另建重复配音页',
  }),
  item('tts:fish-local', 'Fish Speech / S2 Pro', 'tts', '参考音频克隆、情绪标签及多人生成；与已接入的 Fish 云端 S2.1 分开。', {
    scenarios: ['local', 'cascade', 'realtime', 'longform'], realtime: '官方提供 SGLang 流式路径；本地适配尚未接入',
    deployment: '需自托管推理服务；官方延迟示例使用 H200，不是本机 Mac 数据',
    dialect: '多语言支持不等于已验证特定中文方言', limitation: '当前仓库与权重采用 FISH AUDIO RESEARCH LICENSE；使用条件需单独核对。', evidence: official, source: gh('fishaudio/fish-speech'),
  }),
  item('tts:vibe-long', 'VibeVoice-TTS-1.5B', 'tts', '长音频、多说话人研究路线；官方描述最长 90 分钟、最多 4 位说话人。', {
    sizeB: 1.5, scenarios: ['longform'], realtime: '长文本生产路线，不等于实时对话或全双工',
    deployment: '原 TTS 代码已从官方仓库移除；下载权重不代表有完整可用部署链',
    dialect: '官方列中文等语言，具体方言未核验', limitation: '仅作为研究参考，不能呈现为可一键安装的本地方案。', evidence: official, source: gh('microsoft/VibeVoice'),
  }),
  item('tts:vibe-realtime', 'VibeVoice-Realtime-0.5B', 'tts', '支持流式文本输入的轻量 TTS，与 90 分钟多人版本是不同模型。', {
    sizeB: 0.5, scenarios: ['local', 'cascade', 'realtime', 'edge'], realtime: '官方提供流式文本合成路径；本客户端未接入',
    deployment: '需单独准备 0.5B 模型与推理环境', dialect: '中文与方言音色需要单独验证，不能继承长音频版本的语言结论',
    limitation: '官方约 300ms 的演示值不是本机实测；也不表示可同时听说。', evidence: official, source: gh('microsoft/VibeVoice'),
  }),
  item('asr:vibe', 'VibeVoice-ASR-7B', 'asr', '长录音结构化转写：谁、何时、说了什么；支持热词。', {
    sizeB: 7, scenarios: ['local', 'longform'], realtime: '长录音单次处理路线；实时转写应选独立 Streaming 版本',
    deployment: '需要 7B ASR 模型与推理环境', dialect: '多语言能力已描述，中文具体方言需验证',
    limitation: '更适合会议转写评估，不能把最长 60 分钟输入当作低延迟指标。', evidence: official, source: gh('microsoft/VibeVoice'),
  }),
  item('asr:vibe-stream', 'VibeVoice-ASR-Streaming-7B', 'asr', '官方 2026-09-03 发布的流式识别版本，持续输出说话人及文本。', {
    sizeB: 7, scenarios: ['local', 'cascade', 'realtime', 'longform'], realtime: '按音频块输出文本；客户端尚未接入',
    deployment: '需独立 Streaming 模型和推理服务', dialect: '官方描述 10 种语言，具体方言待核验',
    limitation: '与非流式 ASR、BitNet CPU 版本分开验证，不能套用其内存和速度数据。', evidence: official, source: gh('microsoft/VibeVoice'),
  }),
  item('asr:vibe-bitnet', 'VibeVoice-ASR-BitNet', 'asr', 'CPU 量化推理路线，可作为不依赖 GPU 的识别候选。', {
    scenarios: ['local', 'cascade', 'edge'], realtime: '官方报告 RTF < 1；这不等同于流式增量输出',
    deployment: '官方提供 VibeASR.cpp；目标 Mac 性能仍需测量', dialect: '具体中文方言能力待核验',
    limitation: '模型体积不等于运行内存；CPU 线程数、音频长度与精度须同时记录。', evidence: official, source: gh('microsoft/VibeVoice'),
  }),
  item('memory:voicemem', 'VoiceMem', 'memory', '语音智能体的事实、情绪与关系记忆系统；已有本项目的当前轮次检索桥。', {
    scenarios: ['cascade', 'memory', 'local'], realtime: '可利用 ASR 中间结果提前检索；句末 ASR 无法提供同样的提前量',
    deployment: '本地 Python 桥与 E5；抽取或回复模型是否云端由配置决定',
    dialect: '依赖上游 ASR，不是新的方言识别模型', limitation: '现有桥只检索，不调用 ingest；持久化仍由本项目记忆层负责，避免重复写入。', evidence: `${official}；项目桥接代码已核对`, source: gh('xzf-thu/Voicemem'),
    usage: '对话记忆增强 · 不新增重复的录音、识别或配音工作区',
  }, { integrated: true, deploymentLabel: '本地检索 / 可混合部署' }),
  audio8('asr:audio8-01', 'Audio8-ASR-0.1B', 'asr', 0.1, [['原版', 'Audio8/Audio8-ASR-0.1B'], ['iOS ANE', 'Audio8/Audio8-ASR-0.1B-iOS-ANE'], ['ONNX Runtime', 'Audio8/Audio8-ASR-0.1B-onnx-runtime']]),
  audio8('asr:ark-06', 'ARK-ASR-0.6B', 'asr', 0.6, [['原版', 'Audio8/ARK-ASR-0.6B'], ['INT8 ONNX', 'Audio8/ark-asr-0.6b-int8-onnx']]),
  audio8('asr:ark-3', 'ARK-ASR-3B', 'asr', 3, [['原版', 'Audio8/ARK-ASR-3B']]),
  audio8('tts:audio8-01', 'Audio8-TTS-0.1B', 'tts', 0.1, [['Preview', 'Audio8/Audio8-TTS-Preview-0.1b'], ['ONNX INT8', 'Audio8/audio8-TTS-0.1B-ONNX-INT8']]),
  audio8('tts:gpa', 'Audio8 GPA', 'tts', 0.3, [['GPA', 'Audio8/GPA']]),
  audio8('tts:audio8-06', 'Audio8-TTS-Preview-0.6B', 'tts', 0.6, [['Preview', 'Audio8/Audio8-TTS-Preview-0.6b'], ['ONNX INT4', 'Audio8/Audio8-TTS-Preview-0.6B-ONNX-INT4']]),
  audio8('tts:gpa15', 'Audio8 GPA-v1.5', 'tts', 1, [['GPA-v1.5', 'Audio8/GPA-v1.5']]),
]

const localAsr = { scenarios: ['local', 'cascade'], realtime: '当前适配：缓存音频，句末发送 WAV，一次返回文本', deployment: '已接入本地 HTTP 接口；模型服务未检测', dialect: '需按具体语言与口音验证', limitation: '回调名 onPartial 不代表真正增量识别；不宜直接承诺低延迟。', evidence: code }
const bufferedTts = { scenarios: ['local', 'cascade'], realtime: '当前适配：收齐文本并获取完整音频后播放', deployment: '本地模型服务需独立准备', dialect: '具体方言音色待核验', limitation: '可串联，但不是当前已实现的流式 TTS。', evidence: code }
export const MODEL_GUIDANCE = {
  'asr:audio8-01': {
    sizeLabel: '0.104B 解码器 / 0.324B 总计', parameterNotes: '官方列解码器 103,502,336 参数，端到端 323,990,528 参数。',
    scenarios: ['local', 'cascade', 'edge', 'dialect-asr'],
    realtime: 'iOS 示例为录音后单次转写；尚未确立真正增量 ASR',
    deployment: 'iOS：音频编码器走 Core ML / ANE，INT4 解码器走 CPU ONNX；普通 ONNX 是另一部署路径',
    dialect: '模型卡列中文、英语、粤语等语言',
    limitation: '约 200MB 是官方 iPhone 示例口径；ONNX 峰值约 1.1GB，不能互换，也不代表 Mac 实测。',
    license: '基础模型、iOS ANE、ONNX 卡片均标注 CC-BY-NC-4.0。',
    evidence: '官方 Hugging Face 三张模型卡已核对 · 2026-09-08；本机未实测',
  },
  'asr:ark-06': {
    sizeLabel: '0.6B 解码器 + 独立编码器', parameterNotes: '0.6B 指解码器；还包括独立约 0.6B 音频编码器和适配层。',
    dialect: '官方列中文、英语等 19 种语言；未确立具体中文方言',
    license: '原版与 INT8 ONNX 卡片标注 Apache-2.0。',
    evidence: '官方原版及 INT8 模型卡已核对 · 2026-09-08；本机未实测',
  },
  'asr:ark-3': {
    sizeLabel: '3B 解码器 + 独立编码器', parameterNotes: '官方描述 3B 级解码器，另有 Whisper 风格音频编码器和适配层。',
    dialect: '官方列中文、英语等 19 种语言；具体中文方言未确立',
    license: '当前模型卡标注 Apache-2.0。', evidence: '官方模型卡已核对 · 2026-09-08；本机未实测',
  },
  'tts:audio8-01': {
    sizeLabel: '0.1B 档 · 检查点口径不同', scenarios: ['local', 'cascade', 'edge', 'realtime', 'dialect-tts'],
    parameterNotes: 'Preview 主模型约 170M、Codec 解码器另约 120M；ONNX INT8 卡片称主模型约 100M，不宜当成同一检查点。',
    realtime: '官方提供流式 PCM 服务路径；客户端未接入',
    dialect: 'ONNX INT8 卡片列粤语等 11 种语言；Preview 的语言清单不同，不能继承变体能力',
    deployment: 'Preview 原生推理与 ONNX INT8 运行时需分别准备；Codec 和音色注册还占资源',
    limitation: '此卡按发布规模合并展示，两个检查点的参数、语言与许可不相同。',
    license: 'Preview：Audio8 Community License v1.0；ONNX INT8：模型卡标注 Apache-2.0，需按下载版本核对。',
    evidence: '官方 Preview 与 ONNX INT8 模型卡已核对 · 2026-09-08；本机未实测',
  },
  'tts:audio8-06': {
    scenarios: ['local', 'cascade', 'edge', 'realtime', 'dialect-tts'],
    parameterNotes: 'ONNX INT4 卡片列主模型 601,159,424 参数，不含 Codec。',
    realtime: '官方提供流式 PCM 与兼容 API 服务路径；客户端未接入',
    deployment: 'ONNX INT4 官方 Apple M2 示例加载约 1GiB、完整流程峰值约 1.55GiB，非本机实测',
    dialect: 'INT4 卡片列中文、粤语等 11 种语言；其他变体需分别验证',
    license: '本次核验的 Preview 0.6B 与 ONNX INT4 卡片均标注 Apache-2.0。',
    evidence: '官方 Preview 与 ONNX INT4 模型卡已核对 · 2026-09-08；本机未实测',
  },
  'tts:gpa': {
    category: 'audio', categories: ['asr', 'tts'], name: 'GPA · 统一音频模型',
    detail: 'General Purpose Audio：统一 ASR、TTS 与声音转换，不仅是 TTS。',
    scenarios: ['local', 'cascade', 'edge', 'realtime'],
    realtime: '官方提供 ASR / TTS 流式及并发评测；客户端尚未接入',
    deployment: '需模型与对应服务；独立 GPA-TTS 蒸馏运行时另行选择',
    dialect: '模型卡列中文、英语；具体方言待测',
    limitation: '官方表中 RTF 文字定义与数值口径需进一步核对，暂不作跨模型速度排名。',
    license: '模型卡标注 Apache-2.0。', evidence: '官方模型卡已核对 · 2026-09-08；本机未实测',
  },
  'tts:gpa15': {
    category: 'audio', categories: ['asr', 'tts'], name: 'GPA-v1.5 · 统一音频模型',
    sizeLabel: '参数口径待确认', parameterNotes: '用户清单称 1B；当前模型卡评测表列 0.6B，不能据此认定端到端总参数。',
    detail: '原生 v1.5 路径已列 ASR 与带参考声音的 TTS；声音转换仍在该路径路线图中。',
    scenarios: ['local', 'cascade'], realtime: '官方提供 ONNX CLI / FastAPI 路径；具体增量协议待验证',
    deployment: '原生 HF 权重与 ONNX 资产分仓；需配套音频 Tokenizer',
    dialect: '模型卡列中文、英语，具体方言待测',
    limitation: '不能仅根据标题认定原生声音转换已完成；也不能继承 GPA 0.3B 的全部部署结论。',
    license: '当前模型卡标注 Apache-2.0。', evidence: '官方模型卡已核对 · 2026-09-08；本机未实测',
  },
  'asr:whisper': { ...localAsr, source: gh('SYSTRAN/faster-whisper') },
  'asr:firered': { ...localAsr, scenarios: ['local', 'cascade', 'dialect-asr'], dialect: '官方 ASR2 支持 20+ 中文方言 / 口音，包括粤语、四川话等', limitation: '当前选 AED；官方说明单段最多 60 秒，长录音须切分；流式 VAD 不等于流式 ASR。', source: gh('FireRedTeam/FireRedASR2S'), evidence: official },
  'asr:hojo': { ...localAsr, scenarios: ['local', 'cascade', 'dialect-asr'], dialect: '官方 V1 文档列普通话、英语、粤语、四川话；Multi-V1 具体差异仍待核验', limitation: '适合噪声、口语修正、中英混说的对照评估；不能套用离线 WER 推断实时延迟。', source: gh('HojoAI/Hojo-ASR'), evidence: official },
  'asr:qwen3': { scenarios: ['local', 'cascade', 'realtime', 'dialect-asr'], realtime: '官方支持流式 / 离线；所读指南的流式路径依赖 vLLM，客户端未接入', deployment: '0.6B / 1.7B 模型；需准备推理环境', dialect: '官方列 30 种语言、22 种中文方言 / 口音，包括粤语、四川话、吴语和闽南语', limitation: '流式路径不支持批推理与时间戳；Apple Silicon 的实际后端需单独验证。', variants: [['0.6B', 'Qwen/Qwen3-ASR-0.6B'], ['1.7B', 'Qwen/Qwen3-ASR-1.7B']], evidence: official, source: gh('QwenLM/Qwen3-ASR') },
  'asr:dashscope': { scenarios: ['realtime', 'cascade'], realtime: '项目已接入 WebSocket 流式识别及中间文本', deployment: '云端服务，需百炼配置', dialect: '具体模型支持的方言清单待核验', limitation: '网络、端点检测与噪声都会影响对话延迟。', evidence: code },
  'asr:r2t2': {
    scenarios: ['local', 'cascade', 'realtime'],
    realtime: '项目已接入 WebSocket 真流式识别：160ms 出字，onPartial 只推已提交前缀，不把可变后缀交给 Agent',
    deployment: '本机 NVIDIA / vLLM sidecar，或国内可部署的有道服务；权重走 ModelScope / Hugging Face。Mac 不能跑该模型，Gateway 只连 WebSocket',
    dialect: '官方优化中英，并保留法德意日韩葡俄西阿等跨语种流式能力；不是方言专用模型',
    limitation: '不替换默认 DashScope STT。自部署绑 CUDA + vLLM；语言不要默认 zhen，否则可能整句才出字。代码 Apache-2.0，权重走网易模型许可，商用须单独看。热词 / 上下文 prompt 给 Agent 路由有用，跟读校对路径不要塞原文。',
    license: '代码 Apache-2.0；权重 NetEase Model Use License。',
    evidence: '官方 GitHub / Hugging Face / ModelScope 已核对 · 2026-09-21；本机未实测识别质量',
    source: gh('netease-youdao/Confucius4-R2T2'),
    usage: '级联听写 · Agent 输入 · 直播字幕 / 同传前级',
  },
  'tts:firered': { ...bufferedTts, scenarios: ['local', 'cascade', 'realtime', 'longform'], dialect: '具体方言支持待核验', limitation: '官方支持流式多人生成；本项目仍为 stream:false，尚未利用该能力。', source: gh('FireRedTeam/FireRedTTS2'), evidence: official },
  'tts:breeze': { ...bufferedTts,
    scenarios: ['local', 'cascade', 'realtime'],
    deployment: '官方：普通推理约 7.7GiB，建议 12GB GPU；快路径约 14.4GiB，建议 24GB GPU',
    dialect: '官方描述中文、英文克隆 / 设计 / 指导；具体方言仍需验证',
    limitation: '官方 H100 预热快路径 TTFA <40ms、RTF 0.32；本适配仍 stream:false。代码 Apache 2.0；权重、衍生物、自托管输出限研究及非商业。',
    evidence: '官方 ModelScope 模型卡与项目适配器已核对 · 2026-09-07；本机未实测',
    source: 'https://modelscope.ai/models/BreezeBlue/Breeze-TTS-2',
  },
  'tts:voicebox': { ...bufferedTts, limitation: 'Voicebox 是服务层，需确认它实际加载的模型；不是固定一款系统音色。' },
  'tts:macos-say': { ...bufferedTts, deploymentLabel: '本机系统音色', scenarios: ['local', 'cascade', 'edge'], deployment: '使用本机已安装的 macOS 中文音色，无额外权重与密钥', dialect: '取决于系统安装音色，不承诺任意方言', limitation: '适合基础朗读与链路验证，不具备声音克隆能力。' },
  'tts:dashscope': { scenarios: ['realtime', 'cascade'], realtime: '项目级联适配使用 WebSocket 接收音频块', deployment: '云端 Qwen Audio TTS；与开源 Qwen3-TTS 是不同接入路线', dialect: '要按具体模型与 voice ID 验证', limitation: '工作室一次生成与级联流式播放是不同使用入口。', evidence: code },
  'tts:fish': { scenarios: ['realtime', 'cascade'], realtime: '项目已读取 HTTP PCM 流；按句提交合成', deployment: '当前接入为云端 S2.1，需密钥与参考音色 ID', dialect: '具体方言与音色待核验', limitation: '不能用云端可用状态代表本地 Fish Speech 已安装。', evidence: code },
  'tts:minimax': { scenarios: ['realtime', 'cascade', 'longform'], realtime: '项目已接入 SSE 音频块；当前默认 speech-02-turbo', deployment: '云端 API，需密钥及 voice ID', dialect: '当前 language_boost 为 Chinese；不代表已验证所有方言', limitation: '声音质量、长文稳定性与新版本效果需要按型号试听对比。', evidence: code, source: 'https://minimax.io/audio' },
  'tts:listenhub': { scenarios: ['cascade', 'longform'], realtime: '级联先下载完整 MP3 再转 PCM；播客走异步节目接口，不是生成过程中的流式输出', deployment: '云端 ListenHub OpenAPI，工作室可导入说话人 ID 并生成播客', dialect: '中文说话人较多；具体方言音色待核验', limitation: '分块播放完整文件不等于流式合成；播客生成按积分计费。', evidence: code, source: 'https://listenhub.ai/docs/zh/openapi' },
  'llm:minicpm5-2b': { scenarios: ['local', 'cascade', 'edge'], sizeB: 2, realtime: '本机首字延迟、持续生成速度与工具调用仍待测', deployment: '官方已提供 BF16 / GGUF / MLX 等发布变体', dialect: '文本语言模型，不直接识别或合成语音', limitation: '可评估为端侧推理脑；2B 参数不等于运行内存只有 2GB。', evidence: official, source: gh('OpenBMB/MiniCPM'), variants: [['GGUF', 'openbmb/MiniCPM5-2B-GGUF'], ['MLX', 'openbmb/MiniCPM5-2B-MLX']] },
  'realtime:minicpm-o': { scenarios: ['realtime', 'local'], realtime: '走本机或兼容云端的 OpenAI Realtime 风格 WebSocket；全双工体验取决于用户部署的服务', deployment: '需先启动 MiniCPM-o Realtime，再在账号与密钥填写 ws 地址', dialect: '取决于所选本机模型，不承诺任意方言', limitation: '填写地址不等于服务已就绪；唇形、摄像头和延迟需单独验证。', evidence: code, source: gh('OpenBMB/MiniCPM-o-demo') },
  'realtime:speech-to-speech': { scenarios: ['realtime', 'local'], realtime: '本机 VAD、识别、语言模型和合成组成的 OpenAI Realtime 兼容服务', deployment: '需用户自行启动 speech-to-speech，再填写 ws 地址', dialect: '取决于该服务配置的识别与合成模型', limitation: 'Gateway 不内置该服务的模型权重；未启动时对话页不能把它当作已验证全双工。', evidence: code, source: gh('huggingface/speech-to-speech') },
}

export function withModelGuidance(model) {
  const realtime = model.id.startsWith('realtime:qwen') ? {
    scenarios: ['realtime'], realtime: '项目已有原生实时音频对话通道；全双工尚未实测',
    deployment: '云端百炼实时服务', dialect: '方言覆盖需按具体型号验证',
    limitation: '音频进出与工具调用已登记；不应当作可独立替换的 ASR 或 TTS 部件。', evidence: code,
  } : {}
  return { ...model, ...realtime, ...MODEL_GUIDANCE[model.id] }
}

export function selectModels(models, { category = 'all', scenario = 'all', query = '' } = {}) {
  const needle = query.trim().toLocaleLowerCase()
  return models.filter(model => (category === 'all' || model.category === category || model.categories?.includes(category))
    && (scenario === 'all' || model.scenarios?.includes(scenario))
    && (!needle || [model.name, model.model, model.detail, model.dialect, model.deployment, ...(model.variants || []).flat()].filter(Boolean).join(' ').toLocaleLowerCase().includes(needle)))
}
