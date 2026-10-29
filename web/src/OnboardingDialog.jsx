import { useEffect, useId, useState } from 'react'
import * as Tabs from '@radix-ui/react-tabs'
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription } from './ui/dialog.jsx'
import { Button } from './ui/button.jsx'
import { Icon } from './ui/icons.jsx'
import './onboarding.css'

const STEPS = ['device', 'models', 'privacy', 'dictation']
const known = value => value !== null && value !== undefined && value !== ''
const capacity = value => Number.isFinite(value) && value >= 0 ? `${(value / 1024 ** 3).toFixed(value === 0 || value >= 10 * 1024 ** 3 ? 0 : 1)} GB` : null

function CheckRow({ state = 'unknown', title, detail, action }) {
  return <li className="onboarding-check" data-state={state}>
    <span className="onboarding-check-mark" aria-hidden="true">{state === 'ready' ? '✓' : state === 'attention' ? '!' : '—'}</span>
    <div className="onboarding-check-copy"><strong>{title}</strong><p>{detail}</p></div>
    {action}
  </li>
}

/** Read-only setup overview. Navigation callbacks own closing and destination selection. */
export default function OnboardingDialog({ open, onClose, onComplete, onRefresh, environment, loading = false, error = '', onOpenModels, onOpenDictation }) {
  const [step, setStep] = useState('device')
  const prefix = useId()
  useEffect(() => { if (open) setStep('device') }, [open])
  const device = environment?.device || {}
  const mac = ['darwin', 'macos', 'mac'].includes(String(environment?.platform || '').toLowerCase())
  const labels = [mac ? '这台 Mac' : '这台电脑', '模型', '隐私', '听写']
  const index = STEPS.indexOf(step)
  const memory = capacity(device.memoryBytes)
  const disk = capacity(device.availableDiskBytes)
  const status = value => !known(value) ? 'unknown' : value ? 'ready' : 'attention'
  const toolsReady = environment && known(environment.ffmpeg) && known(environment.ffprobe)
    ? Boolean(environment.ffmpeg && environment.ffprobe) : null
  const next = () => index === STEPS.length - 1 ? onComplete?.() : setStep(STEPS[index + 1])

  return <DialogRoot open={open} onOpenChange={value => { if (!value) onClose?.() }}>
    <DialogPortal>
      <DialogOverlay className="onboarding-overlay" />
      <DialogContent className="onboarding-dialog" onPointerDownOutside={event => event.preventDefault()}>
        <Tabs.Root value={step} onValueChange={setStep} className="onboarding-layout">
          <header className="onboarding-header">
            <div className="onboarding-heading-row">
              <div><DialogTitle className="onboarding-title">欢迎使用 Lingora</DialogTitle>
                <DialogDescription className="onboarding-description">从声音到创作，先花一点时间准备好。所有选项之后都可以在设置中调整。</DialogDescription></div>
              <span className="onboarding-step-count">{index + 1} / 4</span>
            </div>
            <Tabs.List className="onboarding-steps" aria-label="开始使用步骤">
              {STEPS.map((value, position) => <Tabs.Trigger key={value} value={value} className="onboarding-step ui-structural-button"><span>{position + 1}</span> · {labels[position]}</Tabs.Trigger>)}
            </Tabs.List>
          </header>
          <div className="onboarding-body">
            <Tabs.Content value="device" className="onboarding-page">
              <div className="onboarding-page-heading"><p>先看看这台设备准备得怎么样。</p><Button size="sm" onClick={onRefresh} disabled={loading || !onRefresh}><Icon name="refresh" size={14} />{loading ? '检查中…' : '重新检查'}</Button></div>
              {error && <p className="onboarding-error" role="alert">{String(error)}</p>}
              <div role="status" className="onboarding-sr-only">{loading ? '正在检查设备环境' : environment ? '设备环境检查已更新' : '尚未获取设备环境'}</div>
              <ul className="onboarding-checks" aria-busy={loading}>
                <CheckRow state={known(device.osVersion) ? 'ready' : 'unknown'} title={known(device.osVersion) ? `${mac ? 'macOS ' : ''}${device.osVersion}` : '操作系统 · 未检测'} detail={known(device.architecture) ? `系统架构：${device.architecture}` : '在桌面客户端中可读取本机信息。'} />
                <CheckRow state={known(device.chip) ? 'ready' : 'unknown'} title={device.chip || '处理器 · 未检测'} detail="本地模型的运行方式取决于设备与模型支持情况。" />
                <CheckRow state={memory ? 'ready' : 'unknown'} title={memory ? `${memory} 内存` : '内存 · 未检测'} detail="选择模型时留意内存需求，也为其他应用留出空间。" />
                <CheckRow state={disk ? (device.availableDiskBytes === 0 ? 'attention' : 'ready') : 'unknown'} title={disk ? `数据目录所在磁盘可用 ${disk}` : '磁盘可用空间 · 未检测'} detail="模型按需下载；下载前可在模型管理中查看大小。" />
                <CheckRow state={status(environment?.runtimeReady)} title={`本机运行环境 · ${!known(environment?.runtimeReady) ? '未检测' : environment.runtimeReady ? '已就绪' : '未就绪'}`} detail="运行环境就绪不代表所有模型已安装。" />
                <CheckRow state={status(toolsReady)} title={`音视频处理 · ${toolsReady === null ? '未检测' : toolsReady ? '已就绪' : '待配置'}`} detail="FFmpeg 与 FFprobe 用于音视频导入、转换和导出。" />
                <CheckRow title="麦克风 · 使用时再授权" detail="此引导不访问麦克风；开始录音时按系统提示授权。" />
              </ul>
            </Tabs.Content>
            <Tabs.Content value="models" className="onboarding-page">
              <h3>先选用途，再准备模型</h3><p className="onboarding-lead">不用一次下载所有模型。到模型管理查看已安装项目、文件大小和运行要求。</p>
              <ul className="onboarding-feature-list">
                <li><Icon name="mic" size={22} /><div><strong>语音识别</strong><p>把录音转成文字，用于听写与转写。</p></div></li>
                <li><Icon name="fingerprint" size={22} /><div><strong>声音克隆与朗读</strong><p>选择支持克隆的模型，再为音色添加参考音频与文字。</p></div></li>
                <li><Icon name="chat" size={22} /><div><strong>实时对话</strong><p>识别、对话与发声分别配置，按场景选择本地或云端服务。</p></div></li>
              </ul>
              <div className="onboarding-note"><strong>已有音色不会在这里被替换</strong><p>模型安装与音色可用性需要分别检查；这个引导不会自动下载或切换模型。</p></div>
              <Button onClick={onOpenModels} disabled={!onOpenModels}>打开模型管理 <Icon name="arrowSquareOut" size={15} /></Button>
            </Tabs.Content>
            <Tabs.Content value="privacy" className="onboarding-page">
              <h3>清楚知道声音在哪里处理</h3><p className="onboarding-lead">数据去向取决于当前任务所选的服务。混合配置中，某一步使用云端，就会把该步骤所需的内容发送给对应服务。</p>
              <div className="onboarding-privacy-grid">
                <section aria-labelledby={`${prefix}-local`}><Icon name="fingerprint" size={25} /><h4 id={`${prefix}-local`}>本地推理</h4><p>选用本地识别、语言和语音模型时，对应推理在本机运行。首次下载模型仍需要网络。</p></section>
                <section aria-labelledby={`${prefix}-cloud`}><Icon name="chat" size={25} /><h4 id={`${prefix}-cloud`}>云端服务</h4><p>使用云端识别或声音克隆时，相关音频会发往服务商；云端对话和朗读会发送相应文本。</p></section>
              </div>
              <div className="onboarding-note"><strong>权限按需申请</strong><p>现在不会开启麦克风，也不会上传参考音频。录音、导入和生成由你在对应页面发起。</p></div>
            </Tabs.Content>
            <Tabs.Content value="dictation" className="onboarding-page">
              <h3>用一句话，开始第一次听写</h3><p className="onboarding-lead">进入听写页面，确认识别服务，录一小段，再对照原始转写检查结果。</p>
              <ol className="onboarding-instructions"><li><strong>选择识别服务</strong><p>需要本地处理时，先确认所需模型已安装且可用。</p></li><li><strong>按下录音，允许麦克风</strong><p>可以说：“今天下午三点，提醒我整理会议笔记。”</p></li><li><strong>核对文字，再使用结果</strong><p>重点检查人名、数字和专业术语，按需添加热词。</p></li></ol>
              <div className="onboarding-note"><strong>也可以稍后再试</strong><p>完成引导后，可随时从转写页面进入听写，或在设置中重新打开此引导。</p></div>
              <Button onClick={onOpenDictation} disabled={!onOpenDictation}><Icon name="mic" size={16} />去试试听写</Button>
            </Tabs.Content>
          </div>
          <footer className="onboarding-footer"><Button onClick={onClose}>稍后设置</Button><div className="onboarding-footer-actions">{index > 0 && <Button onClick={() => setStep(STEPS[index - 1])}>上一步</Button>}<Button variant="primary" onClick={next}>{index === STEPS.length - 1 ? '开始使用' : '继续'}</Button></div></footer>
        </Tabs.Root>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
}
