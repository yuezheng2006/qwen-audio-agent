import json,subprocess,xml.etree.ElementTree as ET
from pathlib import Path
DOC='NlvfdBa1RofirKxtncic84q0nrV';OUT=Path('docs/research/architecture-review')
def fetch():
 r=subprocess.run(['lark-cli','docs','+fetch','--doc',DOC,'--as','user','--detail','full','--doc-format','xml'],capture_output=True,text=True,check=True);x=json.loads(r.stdout);assert x['ok'];return x
x=fetch();root=ET.fromstring('<root>'+x['data']['document']['content']+'</root>')
ids=[n.get('id') for n in root.iter('h2') if ''.join(n.itertext()) in ['边界，别承诺过头','验收按能力对应，不按页面数量计算']]
assert len(ids)==2
r=subprocess.run(['lark-cli','docs','+update','--doc',DOC,'--as','user','--command','block_delete','--block-id',','.join(ids),'--revision-id',str(x['data']['document']['revision_id'])],capture_output=True,text=True,check=True);d=json.loads(r.stdout);assert d['ok'] and d['data']['result']=='success'
x=fetch();root=ET.fromstring('<root>'+x['data']['document']['content']+'</root>');n=next(n for n in root.iter('p') if ''.join(n.itertext()).startswith('聆界不是转写工具。'))
content='<p>聆界不是转写工具。它是本地优先、可插拔的语音 Agent 工作台。Voice Agent 负责听与说；Local AI Agent 负责理解、记忆和干活。语音前台住在本机网关里，后台通过协议接入。核心设计目标：前台受理后继续对话，不等待后台长任务完成。</p>'
p=OUT/'gap-intro.xml';p.write_text(content)
r=subprocess.run(['lark-cli','docs','+update','--doc',DOC,'--as','user','--command','block_replace','--block-id',n.get('id'),'--revision-id',str(x['data']['document']['revision_id']),'--content','@./'+str(p)],capture_output=True,text=True,check=True);d=json.loads(r.stdout);assert d['ok'] and d['data']['result']=='success'
x=fetch();root=ET.fromstring('<root>'+x['data']['document']['content']+'</root>');assert len(list(root.iter('img')))==9
text=''.join(root.itertext());assert '211 项测试' in text and '语音被其他入口占用' in text and '首次启动与运行边界' in text and '语音链路永远不等待后台' not in text
(OUT/'gap-final.xml.json').write_text(json.dumps(x,ensure_ascii=False,indent=2))
print('verified revision',x['data']['document']['revision_id'],'images',len(list(root.iter('img'))))
