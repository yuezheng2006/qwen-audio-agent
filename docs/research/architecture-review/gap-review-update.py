import json,subprocess,xml.etree.ElementTree as ET
from pathlib import Path
DOC='NlvfdBa1RofirKxtncic84q0nrV'
OUT=Path('docs/research/architecture-review')
def fetch():
 r=subprocess.run(['lark-cli','docs','+fetch','--doc',DOC,'--as','user','--detail','full','--doc-format','xml'],capture_output=True,text=True,check=True)
 x=json.loads(r.stdout);assert x['ok'];return x

def patch(marker,content,insert=False):
 current=fetch();tree=ET.fromstring('<root>'+current['data']['document']['content']+'</root>')
 nodes=[n for n in tree.iter() if n.tag in ['p','li','h1','h2'] and ''.join(n.itertext()).startswith(marker)]
 assert len(nodes)==1,(marker,len(nodes))
 path=OUT/'gap-current.xml';path.write_text(content)
 r=subprocess.run(['lark-cli','docs','+update','--doc',DOC,'--as','user','--command','block_insert_after' if insert else 'block_replace','--block-id',nodes[0].get('id'),'--revision-id',str(current['data']['document']['revision_id']),'--content','@./'+str(path)],capture_output=True,text=True,check=True)
 x=json.loads(r.stdout);assert x['ok'] and x['data']['result']=='success' and not x['data'].get('warnings'),x
 after=fetch();expected=''.join(ET.fromstring('<root>'+content+'</root>').itertext());actual=''.join(ET.fromstring('<root>'+after['data']['document']['content']+'</root>').itertext());assert expected in actual
 (OUT/'gap-final.xml.json').write_text(json.dumps(after,ensure_ascii=False,indent=2))
 print('verified',marker[:20],flush=True)

patch('一句话：把「听见」','<p>一句话：把「听见」和「行动」接成一件事。</p>')
patch('录音、转写、合成、克隆。可以没有 Agent','<p>录音、转写、合成、克隆不依赖后台任务执行，可以独立使用。</p>')
patch('半双工','<p>任务阻塞对话</p>')
patch('客户端：环境本身。','<ul><li><b>客户端：</b>负责窗口、设备权限、输入与展示；可以缓存界面状态，但不是长期记忆的权威存储。唤醒能力按客户端支持情况启用。</li></ul>')
patch('可插拔：STT / TTS','<ul><li><b>可替换能力：</b>识别、合成、后台执行、记忆和工具通过各自接口接入。适配器可以在网关进程内运行，模型推理或工具执行则按具体方案部署。</li></ul>')
patch('不变式：语音链路上的任何环节','<p>设计约束：前台受理任务后不等待后台完成，用户可以继续对话。实际能否边听边说，还取决于音频采集、回声处理与所选引擎；后台并行本身不构成全双工验收。</p>')
patch('语音只有五拍。','<p>用“听、懂、想、说、记”理解职责。记忆并非只在说完后发生：检索可以在回答前进行，保存则以明确的写入结果为准。</p>')
patch('长期记忆存取与资料检索各有契约','<p>记忆保存偏好与事实；资料检索寻找可引用依据；会话历史保存交流过程</p>')
patch('示例按钮只填入草稿，', '<h2>连接状态要分开看</h2><table><thead><tr><th><p>界面状态</p></th><th><p>实际含义与处理</p></th></tr></thead><tbody><tr><td><p>网关已连接</p></td><td><p>本机控制服务可达，不代表语音或后台推理已经可用</p></td></tr><tr><td><p>语音被其他入口占用</p></td><td><p>当前网关只允许一个实时客户端；释放原入口后手动重连，不自动抢占</p></td></tr><tr><td><p>麦克风关闭／正在聆听／正在播放</p></td><td><p>分别反映采集与播放状态；波形来自真实音频采样，空闲时静止</p></td></tr><tr><td><p>执行端已就绪</p></td><td><p>后台通道可用；具体工具权限、云端凭据与任务结果仍需分别确认</p></td></tr></tbody></table>',True)
patch('边界，别承诺过头','<h2>首次启动与运行边界</h2><p>启动桌面宿主 → 检查本机运行环境 → 启动网关 → 检查语音与执行端 → 选择场景。环境检查失败时应展示缺项和恢复入口；不能仅凭安装成功就显示所有能力可用。</p><p>本机基础运行环境与第三方服务分开配置。需要云端服务时由用户提供凭据；需要本地模型时还要完成资源准备和加载。模型库应区分“已收录、已配置、可运行、已实测”，这些是验收层级，不能把尚未实现的下载管理描述为现有功能。</p>',True)
patch('验收按能力对应，不按页面数量计算','<h2>当前完成度与下一步</h2><table><thead><tr><th><p>范围</p></th><th><p>本轮结论</p></th></tr></thead><tbody><tr><td><p>界面与控制链路</p></td><td><p>九个工作室入口、对话示例、波形、重连与占用处理已实现；真实桌面网关连接已确认</p></td></tr><tr><td><p>自动化验收</p></td><td><p>本轮记录：21 项能力对应 211 项测试，其中 168 单元、43 集成，集成内含 14 项浏览器测试；不是全程序无缺陷证明</p></td></tr><tr><td><p>有声读物</p></td><td><p>已支持导入、章节播放、进度与本章音频下载；整书 M4B、封面、完整角色编排与长任务恢复尚未整体验收</p></td></tr><tr><td><p>本机音频扩展</p></td><td><p>MLX Audio 与 Speech-to-Speech 是已研究候选；本次未安装权重或接通服务</p></td></tr><tr><td><p>真实声音效果</p></td><td><p>麦克风到扬声器完整对话、中文方言、回声与全双工、真实云模型效果需按设备和引擎补验</p></td></tr></tbody></table><p><b>下一步顺序：</b>先验证一条中文听说闭环及打断，再验证语音委派本地任务和结果回流，随后扩展离线音频与整书工作流。每条路径记录设备、版本、首音延迟、失败恢复与实际输出。</p>',True)
x=fetch();root=ET.fromstring('<root>'+x['data']['document']['content']+'</root>');assert len(list(root.iter('img')))==9
print('FINAL REVISION',x['data']['document']['revision_id'],flush=True)
