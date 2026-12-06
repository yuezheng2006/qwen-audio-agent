// Small, repeatable smoke/quality suite based on the evaluation dimensions
// described in Seed Audio 1.5's public release notes: prompt following,
// multilingual generation, and timestamp control.
export const SEED_AUDIO_BENCHMARKS = Object.freeze([
  Object.freeze({
    id: 'zh-layered-ad',
    title: '中文广告：人声、配乐与音效',
    dimension: '提示词遵循 · 混合音频',
    expected: '普通话台词清楚，轻柔音乐贯穿，并在指定位置出现水滴与风铃音效。',
    prompt: '生成一段约 8 秒的中文护肤品广告音频。背景是轻柔、优雅的合成器音乐。年轻女性普通话播音员清晰、温柔地说：“让水润，成为每天的好状态。”在说到“水润”时加入轻微水滴声，结尾用一声空灵风铃收尾。不要添加其他台词。',
    verifiedRun: Object.freeze({ date: '2026-12-04', status: 'passed', elapsedMs: 11444, durationMs: 8888, sampleRate: 44100, channels: 2 }),
  }),
  Object.freeze({
    id: 'en-scene-audio',
    title: '英文场景：对白与环境声',
    dimension: '多语言 · 指令遵循',
    expected: '英语对白自然可辨，雨声和远处交通声作为低音量环境层。',
    prompt: 'Create an 8-second cinematic audio scene in English. Soft rain and distant city traffic sit quietly in the background. A calm adult woman says clearly: “The last train is almost here. Let us go.” Add a subtle station chime after the final sentence. Do not add any other words.',
    verifiedRun: Object.freeze({ date: '2026-12-04', status: 'passed', elapsedMs: 11241, durationMs: 8888, sampleRate: 44100, channels: 2 }),
  }),
  Object.freeze({
    id: 'zh-timestamp-dialogue',
    title: '时间轴：两句对白与转场音效',
    dimension: '时间戳控制',
    expected: '第一句约在 1–3 秒，第二句约在 5–7 秒，中间留出停顿并按提示放置音效。',
    prompt: '生成约 8 秒的中文短场景音频，配乐保持克制。年轻男性平静地说：[1.0s:3.0s]“灯亮了，我们出发。” 在 [3.8s:4.2s] 播放一声轻微的门锁打开声。年轻女性随后坚定地说：[5.0s:7.0s]“我已经准备好了。” 不要增加其他对白。',
    verifiedRun: Object.freeze({ date: '2026-12-04', status: 'passed', elapsedMs: 11505, durationMs: 8888, sampleRate: 44100, channels: 2 }),
  }),
])
