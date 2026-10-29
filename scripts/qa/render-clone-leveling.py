"""Render paired raw/final outputs from an actual leveling run, without modifying audio."""
from pathlib import Path
import json, html, sys
p=Path(sys.argv[1] if len(sys.argv)>1 else 'output/qa/2026-10-14/clone-leveling')
r=json.loads((p/'stability.json').read_text());e=html.escape
cards=[];rows=[]
for c in r['cases']:
 n=c['name'];level=c.get('leveling',{}).get('output',{});raw=level.get('inputRmsDb');final=level.get('outputRmsDb'); gain=level.get('gainDb',0)
 values=[f'{v:.1f}' if isinstance(v,(int,float)) else '未处理' for v in [raw,final]]
 rows.append(f'<tr><td><a href="#{n}">{e(c["label"])}</a></td><td>{values[0]}</td><td>{values[1]}</td><td>{gain:+.1f} dB</td></tr>')
 players=''.join(f'<div><h3>{label}</h3><audio controls preload="metadata" src="{n}-{suffix}.wav" aria-label="{e(c["label"])}{label}"></audio></div>' for label,suffix in [('参考录音原件','reference'),('同次生成 · 增益处理前','raw'),('同次生成 · 最终输出','clone')])
 ref=c.get('leveling',{}).get('reference',{})
 refnote=f'参考录音临时副本提升 {ref.get("gainDb",0):.1f} dB，原件未变。' if ref.get('applied') else '参考录音保持原样。'
 note='峰值上限限制了增益，未强行达到目标。' if level.get('peakLimited') else '未触及峰值增益限制。'
 cards.append(f'<section id="{n}"><h2>{e(c["label"])}</h2><p>{e(c["text"])}</p><div class="players">{players}</div><p class="meta">{refnote} 输出 {values[0]} → {values[1]} dBFS RMS；{note}</p><details><summary>查看 ASR 回听</summary><p>{e(c.get("transcription",{}).get("text","未完成"))}</p></details></section>')
page='''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>克隆音量一致性 · 处理前后</title><style>:root{font-family:system-ui,-apple-system,"PingFang SC",sans-serif;color:#25362c;background:#f4f6f0;color-scheme:light}body{max-width:1100px;margin:auto;padding:40px 24px}h1{font-size:clamp(28px,4vw,40px);letter-spacing:-1px}h2{font-size:22px}h3{font-size:14px}p{line-height:1.8;color:#56665c}section{background:white;border:1px solid #dce3d6;padding:24px;border-radius:18px;margin:24px 0;scroll-margin-top:18px}.players{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}.players>div{min-width:0}audio{width:100%}.note{border-left:3px solid #779867;padding:16px;background:#eaf0e3}.meta,footer{font-size:13px}a{color:#2d684b}table{border-collapse:collapse;width:100%;font-size:14px}td,th{border-bottom:1px solid #dce3d6;text-align:left;padding:12px 8px}.table{overflow-x:auto}summary{cursor:pointer}@media(max-width:720px){.players{grid-template-columns:1fr}body{padding:24px 14px}section{padding:18px}td,th{padding:10px 5px;font-size:12px}}</style></head><body><header><p>LINGORA / 2026.10.14 / LEVEL CONSISTENCY</p><h1>音量更一致，原始差异也保留。</h1><p>每组提供原始参考录音、同次生成的原始输出和最终输出。后两者是同一段声音的处理前后，可以直接比较。</p><p class="note">输出只施加整段固定增益，不变速、不变调、不压缩段内动态。目标 −20 dBFS RMS，最多提升 18 dB，采样峰值不超过 −1 dBFS；安全上限优先于目标电平。参考端只提升低于 −30 dBFS 的 PCM16 WAV，低于 −50 dBFS 的极弱信号不放大。这不是 LUFS 响度归一化、去噪或情绪控制。</p></header><div class="table"><table><thead><tr><th>场景</th><th>原始 RMS</th><th>最终 RMS</th><th>增益</th></tr></thead><tbody>'''+''.join(rows)+'''</tbody></table></div>'''+''.join(cards)+'''<footer><p>参考音频原件没有改写。克隆输出是合成测试材料；音量指标不能替代音色相似度与自然度听评。低音量、噪声变体来自同一中文参考，并非新增说话人。</p><a href="README.md">测试说明</a> · <a href="stability.json">完整原始记录</a></footer><script>document.querySelectorAll('audio').forEach(a=>a.addEventListener('play',()=>document.querySelectorAll('audio').forEach(b=>{if(a!==b)b.pause()})));</script></body></html>'''
(p/'index.html').write_text(page)
print(p/'index.html')
