import json,subprocess,xml.etree.ElementTree as ET
from importlib import import_module
m=import_module('patch-document')
ROOT=m.ROOT;OUT=m.OUT

def update(block,content,command='block_replace'):
    current=m.fetch()
    path=OUT/'current-patch.xml';path.write_text(content)
    r=subprocess.run(['lark-cli','docs','+update','--doc',m.DOC,'--as','user','--command',command,'--block-id',block,'--revision-id',str(current['data']['document']['revision_id']),'--content','@./'+str(path.relative_to(ROOT))],cwd=ROOT,capture_output=True,text=True,check=True)
    d=json.loads(r.stdout);assert d['ok'] and d['data']['result']=='success',d
    assert not d['data'].get('warnings'),d
    after=m.fetch();(OUT/'final.xml.json').write_text(json.dumps(after,ensure_ascii=False,indent=2))
    print('verified-write',block,flush=True)
    return after

figures=[
('doxcnC9gPYvo8V9O2YuWsahPwlh','03-interruption-state.png','打断按顺序清理：停播、清队列、取消旧回复，并拒绝迟到事件。打断播报与取消后台任务分别处理。'),
('doxcnUY0RhP1HSkv4C5QhNAI7Ff','01-three-layers.png','客户端管交互，语音前台与确定性控制平面在本机网关内，后台通过协议接入。图中不绑定具体模型或后台产品。'),
('doxcnoCEUQeITWkg5UsT0Col7Eb','02-parallel-dialogue-tasks.png','先返回受理回执，对话继续；后台进度与权限可追踪，结果经安全窗口回流为语音摘要和界面全文。'),
]
for block,file,caption in figures:
    content=f'<img path="@./docs/assets/lingora-architecture-2026-09/{file}" width="800" height="450" caption="{caption}"/>'
    after=update(block,content)
    assert caption in after['data']['document']['content']

replacements=[
('先建立可追踪的一轮对话。','<ul><li><b>建立话轮：</b>输入关联会话与回复标识，前台取得本轮资料和记忆。</li></ul>'),
('短答直接返回，长任务先受理。','<ul><li><b>先受理：</b>短答直接说；长任务生成自包含指令，登记后立刻返回。</li></ul>'),
('执行与对话并行。','<ul><li><b>并行执行：</b>后台上报进度和任务关联的权限请求，用户继续对话。</li></ul>'),
('回流先校验，再安排播报。','<ul><li><b>校验回流：</b>确认会话、取消与重复状态；全文回到界面，摘要等待安全播报窗口。</li></ul>'),
('断线恢复依靠台账。','<ul><li><b>断线恢复：</b>重连恢复任务状态，避免把同一任务重新执行。</li></ul>'),
('架构已定：Voice Agent + Local AI Agent。下面五章','<p>架构已定：Voice Agent + Local AI Agent。图示说明能力放在哪里、核心流程如何运转，以及技术如何服务具体场景。</p>'),
]
for marker,content in replacements:
    x=m.fetch();tree=ET.fromstring('<root>'+x['data']['document']['content']+'</root>')
    nodes=[n for n in tree.iter() if n.tag in ('li','p') and ''.join(n.itertext()).startswith(marker)]
    assert len(nodes)==1,(marker,len(nodes))
    update(nodes[0].attrib['id'],content)

content=(OUT/'technology-scenes.xml').read_text().replace('核心机制参考：各段通过队列传递，话轮判断与取消共同决定哪些输出仍然有效；实际是否增量输出取决于适配器。','目标机制参考：理解是前台短推理；各段通过队列传递并按轮取消。实际是否增量输出取决于适配器。')
x=m.fetch();assert '技术路线：按场景选' not in x['data']['document']['content']
update('-1',content,'block_insert_after')
final=m.fetch();tree=ET.fromstring('<root>'+final['data']['document']['content']+'</root>')
imgs=list(tree.iter('img'))
assert len(imgs)==9,len(imgs)
assert all(img.get('src') for img in imgs)
text=''.join(tree.itertext())
assert '工作室六页' not in text and '默认 Qwen Audio Realtime' not in text
assert 'Speech-to-Speech' in text and 'MLX Audio' in text
(OUT/'final.xml.json').write_text(json.dumps(final,ensure_ascii=False,indent=2))
print('FINAL',final['data']['document']['revision_id'],'images',len(imgs),flush=True)
