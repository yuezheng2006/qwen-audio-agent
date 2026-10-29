"""Build an offline listening report from the recorded stability run; no inference."""
import html, json, shutil, sys
from pathlib import Path
root = Path(sys.argv[1] if len(sys.argv) > 1 else 'output/qa/2026-10-14/clone-stability')
r = json.loads((root/'stability.json').read_text())
e = html.escape
leveled=any(c.get('leveling',{}).get('output',{}).get('applied') for c in r['cases'])
cards=[];rows=[]
for c in r['cases']:
 name=c['name']; heard=c.get('transcription',{}).get('text', c.get('transcriptionError','未完成回听'))
 match='回听文字一致' if c.get('contentMatchesInput') else '回听有差异，需核听'
 dur=c.get('duration',0); elapsed=c.get('synthesisMs',0)/1000
 players=f'<div class="pair"><div><h3>A · 本次参考录音</h3><audio controls preload="metadata" src="{name}-reference.wav" aria-label="{e(c["label"])}参考"></audio><p>{e(c["referenceText"])}</p></div>'
 if c.get('status')=='generated':players+=f'<div><h3>B · 克隆输出</h3><audio controls preload="metadata" src="{name}-clone.wav" aria-label="{e(c["label"])}输出"></audio><p>{dur:.2f} 秒音频 · 合成耗时 {elapsed:.2f} 秒</p></div>'
 else:players+=f'<div><h3>生成未完成</h3><p>{e(c.get("detail",""))}</p></div>'
 players+='</div>'
 level=c.get('outputSignal',{}).get('metrics',{}).get('rmsDb','—')
 players+=f'<p>输出平均电平：{level} dBFS（RMS）；不是感知响度或音色评分。</p>'
 cards.append(f'<section id="{name}"><span class="tag">{e(match)}</span><h2>{e(c["label"])}</h2>{players}<details><summary>输入文字与 ASR 回听</summary><h3>输入</h3><p>{e(c["text"])}</p><h3>回听</h3><p>{e(heard)}</p></details></section>')
 rows.append(f'<tr><td><a href="#{name}">{e(c["label"])}</a></td><td>{dur:.2f}s</td><td>{elapsed:.2f}s</td><td>{e(match)}</td></tr>')
previous=root.parent.parent/'2026-10-13/runtime-compatibility/mandarin-clone.wav'
if previous.exists():shutil.copyfile(previous,root/'previous-baseline.wav')
passed=sum(bool(c.get('contentMatchesInput')) for c in r['cases']);generated=sum(c.get('status')=='generated' for c in r['cases'])
page='''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>克隆稳定性 · 长段与连续合成</title><style>
:root{font-family:system-ui,-apple-system,"PingFang SC",sans-serif;color:#23322b;background:#f5f6f1;color-scheme:light}body{max-width:1080px;margin:0 auto;padding:40px 24px}h1{font-size:clamp(28px,4vw,42px);letter-spacing:-1px}h2{font-size:22px;margin-top:8px}h3{font-size:15px}p{line-height:1.8;color:#58675e}.eyebrow,.tag{font-size:12px;color:#32694b}.eyebrow{letter-spacing:2px;font-weight:700}section{background:white;border:1px solid #dce4d9;border-radius:18px;padding:24px;margin:24px 0;scroll-margin-top:16px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:24px}.pair>div{min-width:0}audio{width:100%;margin:8px 0}.note{padding:16px 20px;border-left:3px solid #839975;background:#eef2e9}a{color:#2b6346;text-underline-offset:4px}table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:12px 8px;border-bottom:1px solid #dce4d9;text-align:left}details{border-top:1px solid #dce4d9;padding-top:16px;margin-top:16px}summary{cursor:pointer}.table{overflow-x:auto}footer{font-size:13px}@media(max-width:650px){body{padding:24px 14px}.pair{grid-template-columns:1fr}section{padding:18px}td,th{padding:10px 5px;font-size:12px}}
</style></head><body><header><div class="eyebrow">LINGORA / 2026.10.14 / LOCAL CLONE</div><h1>声音能否一直保持稳定？</h1>'''
page+=f'<p>{generated}/{len(r["cases"])} 例生成音频；{passed}/{len(r["cases"])} 例 ASR 回听文字一致（忽略标点、空白及英文大小写）。这不是音色相似度评分。</p>'
page+='''<p class="note">所有输出来自同一个本地 Qwen3-TTS 0.6B Base。连续三句是同一进程内的连续合成，不是实时通话或声学记忆测试。当前克隆分支不支持显式情绪指令，本轮不宣称情绪控制通过。音频未变速、未变调；增益处理情况见下方说明与完整记录。</p></header>'''
page+=('<p>本次部分输出使用了固定增益；请查看完整记录中的 leveling 参数。</p>' if leveled else '<p>本次输出未经增益处理。</p>')
page+='<div class="table"><table><thead><tr><th>场景 · 点击跳转</th><th>音频时长</th><th>合成耗时</th><th>内容检查</th></tr></thead><tbody>'+''.join(rows)+'</tbody></table></div>'
levels={c['name']:c.get('outputSignal',{}).get('metrics',{}).get('rmsDb','—') for c in r['cases']}
page+=f'<p class="note">本轮电平检查：测试前后同一句约为 {levels.get("zh-baseline-before","—")} / {levels.get("zh-baseline-after","—")} dBFS；低音量参考生成的输出约为 {levels.get("zh-quiet-ref","—")} dBFS。播放器展示本次实际输出。建议留意音量差异对音色判断的影响。</p>'
page+='''<section><div class="eyebrow">SAME TEXT / 固定句回归</div><h2>和上次听过的声音比较</h2><p>以下都是“今天下午三点，我们一起测试本地语音克隆。”。建议轮流播放，比较音色、口音、音高和节奏；音量不同可能影响主观判断。</p><div class="pair"><div><h3>上次基线 · 10 月 13 日</h3><audio controls preload="metadata" src="previous-baseline.wav" aria-label="上次基线"></audio></div><div><h3>本轮开始</h3><audio controls preload="metadata" src="zh-baseline-before-clone.wav" aria-label="本轮开始"></audio></div><div><h3>长段、切换音色与连续三句之后</h3><audio controls preload="metadata" src="zh-baseline-after-clone.wav" aria-label="本轮之后"></audio></div></div></section>'''
page+=''.join(cards)+'''<footer><p>英文参考来自 Whisper 的 JFK 录音，中文参考来自 FunASR 示例；中文未独立确认真人/合成来源。低音量与加噪参考是同一中文录音的受控变体，不代表新增说话人。所有克隆输出均为合成测试材料。</p><p>可听出的问题请按“场景 + 秒数”记录。ASR 回听差异可能来自合成或识别；尚未人工定位原因。没有声纹相似度评分或盲听结论。</p><a href="stability.json">查看逐例完整记录</a></footer><script>document.querySelectorAll('audio').forEach(p=>p.addEventListener('play',()=>document.querySelectorAll('audio').forEach(o=>{if(o!==p)o.pause()})));</script></body></html>'''
(root/'index.html').write_text(page)
print(root/'index.html')
