import json, subprocess, pathlib, xml.etree.ElementTree as ET
ROOT=pathlib.Path(__file__).resolve().parents[3]
OUT=pathlib.Path(__file__).resolve().parent
DOC='NlvfdBa1RofirKxtncic84q0nrV'
def fetch():
    p=subprocess.run(['lark-cli','docs','+fetch','--doc',DOC,'--as','user','--detail','full','--doc-format','xml'],cwd=ROOT,capture_output=True,text=True,check=True)
    x=json.loads(p.stdout)
    assert x['ok'],x
    return x
patches=[
('doxcnAbyd8DgeqvKgKbQL64ot8e','<p>为了让用户一边说话、一边把事情交出去，聆界把实时对话与任务执行分开：语音前台负责短回应和任务交接，后台负责多步推理与执行，本机网关负责二者之间的状态与协议。这里的“确定性”指任务编号、权限、取消、重连与结果回流由代码控制；理解用户意图仍可以使用模型，网关不会为转发任务再增加一轮模型判断。</p>'),
('doxcnhjwPM9TXR7ziInfaIKdHcb','<p>客户端采集麦克风音频，接入网关的话轮控制。唤醒与语义判停依赖客户端和所选引擎的支持情况；不能把某条路径具备的能力视为所有客户端默认具备。使用远程语音服务时，相关音频会发送给该服务。</p>'),
('doxcnDGFemrs4IVzZQHLppYScQd','<p>级联路径将识别文本交给前台推理；是否逐段输出取决于识别适配器。原生实时路径直接处理音频，不要求先经过独立的转写服务。</p>'),
('doxcn0y7m99hKQawaiCDLhx0v0g','<p>当前轮上下文检索补充相关记忆，不重复识别或判停。长期记忆通过统一契约存取：行为偏好、事实与清单分开管理。客户端负责展示，具体检索和持久化由已配置的记忆服务承担。</p>'),
('doxcnc08V28ASYdPC7Nn2EexHeg','<p>实时语音引擎直接处理音频输入与输出，适合连续对话。实际延迟和打断表现需要逐条路径测量，不能仅凭“实时”名称判断。</p>'),
('doxcn9okxaytXwQ71KIWUfLK4rf','<p>本地优先首先落实在宿主、网关、配置与任务控制。推理和语音处理运行在哪里，由所选服务决定；第三方服务由用户配置，界面应清楚呈现运行位置、连接状态与所需权限。</p>'),
('doxcnnbync4dJ8Ygnx8kwxUekAf','<ul><li><b>对话首页 + 声音工作室</b>：首页承接语音对话、本地任务、记忆和资料问答；工作室提供工作台、声音库、声音设计、声音克隆、故事、有声读物、音频转录、视频配音、模型与配置九个入口。页面复用同一套声音资产与能力契约。</li></ul>'),
]
if __name__=='__main__':
    current=fetch()
    (OUT/'before.xml.json').write_text(json.dumps(current,ensure_ascii=False,indent=2))
    for i,(block,content) in enumerate(patches):
        xml=current['data']['document']['content']
        assert f'id="{block}"' in xml,block
        path=OUT/f'patch-{i+1}.xml';path.write_text(content)
        result=subprocess.run(['lark-cli','docs','+update','--doc',DOC,'--as','user','--command','block_replace','--block-id',block,'--revision-id',str(current['data']['document']['revision_id']),'--content','@./'+str(path.relative_to(ROOT))],cwd=ROOT,capture_output=True,text=True,check=True)
        data=json.loads(result.stdout); assert data['ok'],data
        assert data['data']['result']=='success',data
        current=fetch()
        expected=''.join(ET.fromstring('<root>'+content+'</root>').itertext())
        actual=''.join(ET.fromstring('<root>'+current['data']['document']['content']+'</root>').itertext())
        assert expected in actual,(block,expected)
        print('verified',block,flush=True)
    (OUT/'after.xml.json').write_text(json.dumps(current,ensure_ascii=False,indent=2))
