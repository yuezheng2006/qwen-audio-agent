import { useEffect, useMemo, useRef, useState } from 'react'
import { parseStoryProject, serializeStoryProject, STORY_PROJECT_MAX_BYTES, STORY_MAX_SEGMENTS } from '../story-project.js'
import {
  Button,
  CollapsibleContent,
  CollapsibleRoot,
  CollapsibleTrigger,
  Icon,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
  Select,
  ToggleGroupItem,
  ToggleGroupRoot,
} from '../ui/index.js'
import HistoryRecords from './HistoryRecords.jsx'
import {
  blobFromBase64,
  createHistoryRecord,
  dropHistoryRecord,
  filterHistoryByKind,
  storySegmentsFromHistory,
} from './synthesis-history.js'
import { useSynthesisHistory } from './use-synthesis-history.js'
import VoiceAvatar from '../VoiceAvatar.jsx'
import WaveformPlayer from '../audio-ui/WaveformPlayer.jsx'
import { friendlyVoiceName, isStudioReadyProfile, previewUrlFor, recommendedVoiceProfiles, voiceServiceLabel } from '../voice-gallery.js'
import { apiUrl } from '../app-paths.js'
import {
  PODCAST_MODES,
  canGeneratePodcastBrief,
  canSynthesizePodcastScript,
  hostIdsFromSegments,
  podcastHostCount,
  podcastHostsFromIds,
} from './podcast-brief.js'
import { parseDialogueScript } from './dialogue-script.js'

async function readJson(response) {
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || `请求失败（${response.status}）`)
  return payload
}

function emptyHosts() {
  return ['', '']
}

function hostVoiceLabel(hostIds, profiles, count) {
  const names = hostIds.slice(0, count).map(id => {
    const profile = profiles.find(item => item.id === id)
    return profile ? friendlyVoiceName(profile) : ''
  }).filter(Boolean)
  if (!names.length) return count === 1 ? '选择音色' : '选择 2 位主持'
  return names.join(' & ')
}

function segmentsFromPayload(payload, fallbackHosts) {
  const rows = Array.isArray(payload?.segments) ? payload.segments : []
  if (!rows.length) return fallbackHosts.map((host, index) => ({
    id: `host-${index + 1}`,
    speaker: host.speaker,
    text: '',
    profileId: host.profileId,
  }))
  return rows.map((item, index) => ({
    id: crypto.randomUUID(),
    speaker: String(item.speaker || fallbackHosts[index % Math.max(fallbackHosts.length, 1)]?.speaker || `主持 ${index + 1}`).trim(),
    text: String(item.text || '').trim(),
    profileId: String(item.profile_id || item.profileId || fallbackHosts[index % Math.max(fallbackHosts.length, 1)]?.profileId || '').trim(),
  }))
}

export default function StoryEditor({ open, onOpenGallery }) {
  const [profiles, setProfiles] = useState([])
  const [pendingProject, setPendingProject] = useState(null)
  const [projectNotice, setProjectNotice] = useState('')
  const [topic, setTopic] = useState('')
  const [requirements, setRequirements] = useState('')
  const [dialogueDraft, setDialogueDraft] = useState('')
  const [mode, setMode] = useState('quick')
  const [castMode, setCastMode] = useState('duo')
  const [hostIds, setHostIds] = useState(emptyHosts)
  const [segments, setSegments] = useState([])
  const [scriptOpen, setScriptOpen] = useState(false)
  const [voiceQuery, setVoiceQuery] = useState('')
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [playingId, setPlayingId] = useState('')
  const previewRef = useRef(null)
  const [worksQuery, setWorksQuery] = useState('')
  const [audioUrl, setAudioUrl] = useState('')
  const [report, setReport] = useState(null)
  const [generatedDraft, setGeneratedDraft] = useState('')
  const draftChanged = Boolean(audioUrl && generatedDraft !== JSON.stringify(segments))
  const [busy, setBusy] = useState(false)
  const [busyLabel, setBusyLabel] = useState('生成中…')
  const [error, setError] = useState('')
  const { history, setHistory } = useSynthesisHistory()
  const [historyFilter, setHistoryFilter] = useState('all')
  const hostCount = podcastHostCount(castMode, mode)
  const hosts = podcastHostsFromIds(hostIds, profiles, hostCount)
  const selectedVoiceIds = hostIds.slice(0, hostCount).filter(Boolean)

  useEffect(() => {
    if (!open) {
      setVoiceOpen(false)
      previewRef.current?.pause()
      setPlayingId('')
    }
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    fetch(apiUrl('voice/profiles'), { cache: 'no-store' })
      .then(readJson)
      .then(payload => {
        if (!cancelled) setProfiles(recommendedVoiceProfiles(payload.profiles || []).filter(isStudioReadyProfile))
      })
      .catch(err => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [open])

  useEffect(() => () => {
    if (audioUrl) URL.revokeObjectURL(audioUrl)
    previewRef.current?.pause()
  }, [audioUrl])

  const revealScript = (nextOpen = true) => {
    setScriptOpen(nextOpen)
    if (!nextOpen) return
    setSegments(current => {
      if (current.length) return current
      if (hosts.length) {
        return hosts.map((host, index) => ({
          id: index === 0 ? 'narrator' : 'speaker-a',
          speaker: host.speaker || (index === 0 ? '旁白' : '角色 A'),
          text: '',
          profileId: host.profileId,
        }))
      }
      return [
        { id: 'narrator', speaker: '旁白', text: '', profileId: hostIds[0] || '' },
        { id: 'speaker-a', speaker: '角色 A', text: '', profileId: hostIds[1] || hostIds[0] || '' },
      ]
    })
  }
  const updateSegment = (index, patch) => setSegments(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item))
  const addSegment = () => setSegments(current => {
    const lead = hosts[current.length % Math.max(hosts.length, 1)] || { speaker: `主持 ${current.length + 1}`, profileId: '' }
    return current.length >= STORY_MAX_SEGMENTS ? current : [...current, { id: crypto.randomUUID(), speaker: lead.speaker, text: '', profileId: lead.profileId }]
  })
  const removeSegment = index => setSegments(current => current.length <= 1 ? current : current.filter((_, itemIndex) => itemIndex !== index))

  const moveSegment = (index, offset) => setSegments(current => {
    const target = index + offset
    if (target < 0 || target >= current.length) return current
    const next = [...current]
    ;[next[index], next[target]] = [next[target], next[index]]
    return next
  })

  const applyCastMode = value => {
    if (!value) return
    setCastMode(value)
    if (value === 'solo' && mode === 'debate') setMode('quick')
  }

  const applyMode = value => {
    if (!value) return
    setMode(value)
    if (value === 'debate') setCastMode('duo')
  }

  const setHostId = (index, profileId) => {
    setHostIds(current => {
      const next = [...current]
      next[index] = profileId
      if (index === 0 && next[1] === profileId) next[1] = ''
      if (index === 1 && next[0] === profileId) next[0] = ''
      return next
    })
  }

  const pickVoice = profileId => {
    setHostIds(current => {
      if (hostCount === 1) return [profileId, current[1] || '']
      const selected = current.slice(0, 2)
      if (selected.includes(profileId)) return selected.map(id => id === profileId ? '' : id)
      const empty = selected.findIndex(id => !id)
      if (empty >= 0) {
        const next = [...selected]
        next[empty] = profileId
        return next
      }
      return [selected[0], profileId]
    })
  }

  const togglePreview = (event, profile) => {
    event.preventDefault()
    event.stopPropagation()
    const url = previewUrlFor(profile)
    if (!url) return
    const audio = previewRef.current
    if (!audio) return
    if (playingId === profile.id && !audio.paused) {
      audio.pause()
      setPlayingId('')
      return
    }
    audio.src = url
    audio.play().then(() => setPlayingId(profile.id)).catch(() => setPlayingId(''))
  }

  const exportProject = () => {
    try {
      const draft = segments.length ? segments : hosts.map((host, index) => ({
        speaker: host.speaker,
        text: '',
        profileId: host.profileId,
        id: `host-${index + 1}`,
      }))
      if (!draft.length) throw new Error('请先选择主持，再导出项目。')
      const url = URL.createObjectURL(new Blob([serializeStoryProject(draft)], { type: 'application/json' }))
      const link = document.createElement('a'); link.href = url; link.download = '聆界-故事项目.json'; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setProjectNotice('项目已导出，包含台词和音色关联；音频请单独下载。')
    } catch (reason) { setError(reason.message) }
  }
  const importProject = async file => {
    if (!file || busy) return
    try {
      if (file.size > STORY_PROJECT_MAX_BYTES) throw new Error('故事项目不能超过 4 MB。')
      const parsed = parseStoryProject(await file.text())
      setPendingProject(parsed); setError('')
    } catch (reason) { setError(reason.message) }
  }
  const applyProject = () => {
    setSegments(pendingProject)
    setHostIds([...hostIdsFromSegments(pendingProject, 2), ''].slice(0, 2))
    setCastMode(hostIdsFromSegments(pendingProject, 2).length > 1 ? 'duo' : 'solo')
    setScriptOpen(true)
    setPendingProject(null)
    setError('')
    setProjectNotice('项目已载入。找不到的音色需重新选择，确认后再生成。')
  }
  const missingProfiles = hosts.some(item => item.profileId && !profiles.some(profile => profile.id === item.profileId))
    || segments.some(item => item.profileId && !profiles.some(profile => profile.id === item.profileId))
  const visibleProfiles = useMemo(() => {
    const query = voiceQuery.trim().toLowerCase()
    return profiles.filter(profile => {
      if (!query) return true
      return [friendlyVoiceName(profile), profile.label, profile.provider].join(' ').toLowerCase().includes(query)
    })
  }, [profiles, voiceQuery])
  const worksHistory = useMemo(() => {
    const stories = filterHistoryByKind(history, 'story')
    const query = worksQuery.trim().toLowerCase()
    if (!query) return stories
    return stories.filter(item => [item.voice, item.text].join(' ').toLowerCase().includes(query))
  }, [history, worksQuery])

  const applyStoryRecord = item => {
    const next = storySegmentsFromHistory(item)
    setSegments(next)
    setHostIds([...hostIdsFromSegments(next, 2), ''].slice(0, 2))
    setCastMode(hostIdsFromSegments(next, 2).length > 1 ? 'duo' : 'solo')
    setScriptOpen(true)
    const restoredTopic = String(item?.topic || '').trim()
    if (restoredTopic) setTopic(restoredTopic)
    return next
  }

  const downloadGeneratedAudio = async (url, id) => {
    try {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`下载失败（${response.status}）`)
      const blob = await response.blob()
      const href = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = href
      link.download = `聆界-${id}.wav`
      link.click()
      setTimeout(() => URL.revokeObjectURL(href), 1000)
    } catch (reason) { setError(reason.message || '下载失败，请重试。') }
  }

  const rememberResult = (draft, blob, voice) => {
    if (audioUrl) URL.revokeObjectURL(audioUrl)
    const nextUrl = URL.createObjectURL(blob)
    setAudioUrl(nextUrl)
    setGeneratedDraft(JSON.stringify(draft))
    const record = createHistoryRecord({
      id: `${Date.now()}-${Math.random()}`,
      kind: 'story',
      text: topic.trim() || draft.map(item => `${item.speaker}：${item.text}`).join('\n'),
      voice,
      blob,
      profileId: draft[0]?.profileId || hosts[0]?.profileId || '',
      segments: draft,
    })
    setHistory(current => [record, ...current])
    return nextUrl
  }

  const synthesizeDraft = async (sourceSegments) => {
    const draft = Array.isArray(sourceSegments) ? sourceSegments : segments
    const response = await fetch(apiUrl('voice/story'), {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        segments: draft.map(item => ({ speaker: item.speaker, text: item.text, profile_id: item.profileId })),
      }),
    })
    const payload = await readJson(response)
    const blob = blobFromBase64(payload.audio_base64)
    if (!blob) throw new Error('故事合成失败，未返回可播放的声音。')
    setReport({ ...payload.report, segment_count: draft.length })
    const voice = [...new Set(draft.map(item => {
      const profile = profiles.find(entry => entry.id === item.profileId)
      return profile ? friendlyVoiceName(profile) : item.speaker
    }))].join(' / ')
    rememberResult(draft, blob, voice)
  }

  const generateFromBrief = async () => {
    const response = await fetch(apiUrl('voice/podcast'), {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic: topic.trim(),
        requirements: requirements.trim(),
        mode,
        speakers: hosts.map(item => ({ speaker: item.speaker, profile_id: item.profileId })),
      }),
    })
    const payload = await readJson(response)
    const draft = segmentsFromPayload(payload, hosts)
    setSegments(draft)
    setScriptOpen(true)
    const blob = blobFromBase64(payload.audio_base64)
    if (!blob) throw new Error('播客生成失败，未返回可播放的声音。')
    setReport({ ...payload.report, segment_count: draft.length, title: payload.title })
    rememberResult(draft, blob, hosts.map(item => item.speaker).join(' / '))
  }

  const generate = async (sourceSegments) => {
    if (busy) return
    const fromHistory = Array.isArray(sourceSegments)
    setBusy(true)
    setError('')
    try {
      if (fromHistory || (!topic.trim() && canSynthesizePodcastScript(sourceSegments || segments))) {
        setBusyLabel('合成中…')
        await synthesizeDraft(sourceSegments)
        return
      }
      setBusyLabel('写稿中…')
      await generateFromBrief()
    } catch (err) {
      setError(err.message || '播客生成失败')
    } finally {
      setBusy(false)
    }
  }

  const canGenerate = canGeneratePodcastBrief({
    topic,
    hosts,
    count: hostCount,
    busy,
    profilesReady: Boolean(profiles.length),
  })
  const canRenderScript = !busy && !missingProfiles && canSynthesizePodcastScript(segments)
  const applyDialogue = () => {
    const parsed = parseDialogueScript(dialogueDraft, { maxSegments: STORY_MAX_SEGMENTS })
    if (!parsed.length) {
      setProjectNotice('没有认出「角色：台词」。一行一个角色，例如「安娜：我们出发吧。」')
      return
    }
    setSegments(parsed.map(item => ({
      id: crypto.randomUUID(),
      speaker: item.speaker,
      text: item.text,
      profileId: hosts.find(host => host.speaker === item.speaker)?.profileId || hostIds[0] || '',
    })))
    setScriptOpen(true)
    setProjectNotice(`已拆成 ${parsed.length} 段台词。`)
    setError('')
  }

  const voiceSummary = hostVoiceLabel(hostIds, profiles, hostCount)

  return (
    <div className="podcast-workbench">
      <audio ref={previewRef} hidden onEnded={() => setPlayingId('')} />
      <section className="podcast-composer story-body" aria-label="播客文稿">
        {pendingProject && <div className="story-project-confirm" role="region" aria-label="确认导入故事项目"><p>载入 {pendingProject.length} 段台词将替换当前草稿。需要保留时，请先导出当前项目。</p><button type="button" disabled={busy} onClick={applyProject}>替换当前草稿</button><button type="button" onClick={() => setPendingProject(null)}>取消导入</button></div>}
        {projectNotice && <p role="status">{projectNotice}</p>}
        {missingProfiles && <p role="status">项目中的部分音色在当前声音库不存在，请重新选择。</p>}
        {!profiles.length && <div className="studio-empty-voices">暂无可用于故事合成的通义语音音色，请先到声音库创建或导入。</div>}
        <label className="podcast-brief-field">
          <span>话题</span>
          <textarea
            disabled={busy}
            className="podcast-topic"
            aria-label="话题"
            value={topic}
            onChange={event => setTopic(event.target.value)}
            placeholder="这期想聊什么？"
            rows={2}
          />
        </label>
        <label className="podcast-brief-field">
          <span>要求</span>
          <textarea
            disabled={busy}
            className="podcast-requirements"
            aria-label="要求"
            value={requirements}
            onChange={event => setRequirements(event.target.value)}
            placeholder="时长、风格、听众、必须提到的点（可选）"
            rows={2}
          />
        </label>
        <label className="podcast-brief-field">
          <span>对白稿</span>
          <textarea
            disabled={busy}
            aria-label="对白稿"
            value={dialogueDraft}
            onChange={event => setDialogueDraft(event.target.value)}
            placeholder={'旁白：天色暗下来。\n安娜：我们出发吧。'}
            rows={4}
          />
        </label>
        <button type="button" disabled={busy || !dialogueDraft.trim()} onClick={applyDialogue}>按角色拆开</button>
        <div className="podcast-host-picks" role="group" aria-label="选择主持">
          {Array.from({ length: hostCount }, (_, index) => {
            const profileId = hostIds[index] || ''
            const profile = profiles.find(item => item.id === profileId)
            return (
              <div key={index} className={profile ? 'podcast-host-pick' : 'podcast-host-pick is-empty'}>
                {profile ? <VoiceAvatar name={friendlyVoiceName(profile)} className="voice-avatar" /> : <span className="podcast-host-index">{index + 1}</span>}
                <Select
                  aria-label={`主持 ${index + 1} 音色`}
                  value={profileId}
                  disabled={busy}
                  placeholder="选择音色"
                  onValueChange={value => setHostId(index, value)}
                  options={[
                    ...(profileId && !profiles.some(item => item.id === profileId)
                      ? [{ value: profileId, label: '音色不可用', disabled: true }]
                      : []),
                    ...profiles.map(item => ({ value: item.id, label: friendlyVoiceName(item) })),
                  ]}
                />
              </div>
            )
          })}
        </div>
        <CollapsibleRoot className="podcast-script" open={scriptOpen} onOpenChange={revealScript}>
          <div className="podcast-composer-extra">
            <CollapsibleTrigger className="ui-button ui-button--sm studio-quiet-button" disabled={busy} aria-label="编辑文稿" title="编辑文稿">
              <Icon name="caretDown" size={16} /> 编辑文稿
              {segments.length ? <span className="story-draft-count">{segments.length} / {STORY_MAX_SEGMENTS}{draftChanged ? ' · 需重新生成' : ''}</span> : null}
            </CollapsibleTrigger>
          </div>
          <CollapsibleContent className="podcast-script-body">
            <div className="story-segments">
              {segments.map((segment, index) => {
                const profile = profiles.find(item => item.id === segment.profileId)
                return (
                  <article className="story-segment" key={segment.id}>
                    <div className="story-segment-index">{String(index + 1).padStart(2, '0')}</div>
                    <div className="story-segment-fields">
                      <div className="story-segment-meta">
                        <input disabled={busy} aria-label={`第 ${index + 1} 段角色`} value={segment.speaker} onChange={event => updateSegment(index, { speaker: event.target.value })} placeholder="角色名" />
                        <div className={profile ? 'story-segment-voice' : 'story-segment-voice is-empty'}>
                          {profile ? <VoiceAvatar name={friendlyVoiceName(profile)} className="voice-avatar" /> : null}
                          <Select
                            aria-label={`第 ${index + 1} 段音色`}
                            value={segment.profileId}
                            disabled={busy}
                            placeholder="选择音色"
                            onValueChange={profileId => updateSegment(index, { profileId })}
                            options={[
                              ...(segment.profileId && !profiles.some(item => item.id === segment.profileId)
                                ? [{ value: segment.profileId, label: '音色不可用', disabled: true }]
                                : []),
                              ...profiles.map(item => ({ value: item.id, label: friendlyVoiceName(item) })),
                            ]}
                          />
                        </div>
                        <div className="story-segment-tools">
                          <Button variant="icon" className="studio-icon-button" disabled={busy || index === 0} onClick={() => moveSegment(index, -1)} aria-label={`上移第 ${index + 1} 段`} title={`上移第 ${index + 1} 段`}>
                            <Icon name="caretUp" size={16} />
                          </Button>
                          <Button variant="icon" className="studio-icon-button" disabled={busy || index === segments.length - 1} onClick={() => moveSegment(index, 1)} aria-label={`下移第 ${index + 1} 段`} title={`下移第 ${index + 1} 段`}>
                            <Icon name="caretDown" size={16} />
                          </Button>
                          <Button variant="icon" className="studio-icon-button ui-button--danger" onClick={() => removeSegment(index)} disabled={busy || segments.length <= 1} aria-label={`删除第 ${index + 1} 段`} title={`删除第 ${index + 1} 段`}>
                            <Icon name="close" size={16} />
                          </Button>
                        </div>
                      </div>
                      <textarea disabled={busy} className="story-segment-text" aria-label={`第 ${index + 1} 段文本`} value={segment.text} onChange={event => updateSegment(index, { text: event.target.value })} placeholder="生成后可在这里改稿…" rows={2} />
                    </div>
                  </article>
                )
              })}
            </div>
            <div className="podcast-composer-extra">
              <Button
                variant="quiet"
                className="studio-quiet-button"
                onClick={() => { addSegment(); setScriptOpen(true) }}
                disabled={busy || segments.length >= STORY_MAX_SEGMENTS}
                aria-label="添加段落"
                title="添加段落"
              >
                <Icon name="plus" size={16} /> 添加段落
              </Button>
            </div>
          </CollapsibleContent>
        </CollapsibleRoot>
        {audioUrl && <div className="story-result"><strong>{draftChanged ? '上次生成结果' : '当前文稿的生成结果'}</strong>{draftChanged && <p role="status">下方音频对应上次合成的文稿，不包含刚才的修改。</p>}<WaveformPlayer src={audioUrl} open={open} label="故事结果" /><a href={audioUrl} download="聆界-故事.wav">下载故事音频</a><small>{report?.segment_count || '—'} 段台词 · {report?.speaker_count || '—'} 个角色</small></div>}
        {error ? <p className="settings-error" role="alert">{error}</p> : null}
        <div className="podcast-composer-bar">
          <ToggleGroupRoot
            className="podcast-mode-toggle"
            type="single"
            value={mode}
            onValueChange={applyMode}
            aria-label="生成模式"
          >
            {PODCAST_MODES.map(([value, label]) => (
              <ToggleGroupItem key={value} value={value} disabled={busy}>{label}</ToggleGroupItem>
            ))}
          </ToggleGroupRoot>
          <PopoverRoot open={voiceOpen} onOpenChange={setVoiceOpen}>
            <PopoverTrigger className="podcast-chip ui-structural-button" aria-label="选择播客音色" title={voiceSummary} disabled={busy}>
              <Icon name="speaker" size={16} />
              <span>{voiceSummary}</span>
              <Icon name="caretDown" size={14} />
            </PopoverTrigger>
            <PopoverContent align="start" side="top" className="podcast-voice-popover" onOpenAutoFocus={event => event.preventDefault()}>
              <ToggleGroupRoot
                className="podcast-cast-toggle"
                type="single"
                value={castMode}
                onValueChange={applyCastMode}
                aria-label="主持人数"
              >
                <ToggleGroupItem value="duo"><Icon name="users" size={16} /> 双人</ToggleGroupItem>
                <ToggleGroupItem value="solo"><Icon name="mic" size={16} /> 单人</ToggleGroupItem>
              </ToggleGroupRoot>
              <div className="podcast-voice-toolbar">
                <p>{hostCount === 1 ? '选择 1 种音色' : '选择 2 种音色'}</p>
                <button type="button" className="studio-quiet-button" onClick={() => { setVoiceOpen(false); onOpenGallery?.() }}>
                  <Icon name="plus" size={14} /> 添加自己的音色
                </button>
              </div>
              <div className="podcast-host-row">
                <span>主持 1 · {hosts[0]?.speaker || '未选'}</span>
                {hostCount === 2 ? <span>主持 2 · {hosts[1]?.speaker || '未选'}</span> : null}
              </div>
              <label className="podcast-voice-search">
                <Icon name="search" size={16} />
                <input value={voiceQuery} onChange={event => setVoiceQuery(event.target.value)} placeholder="搜索音色" aria-label="搜索音色" />
              </label>
              <div className="podcast-voice-grid">
                {visibleProfiles.map(profile => {
                  const selected = selectedVoiceIds.includes(profile.id)
                  const name = friendlyVoiceName(profile)
                  return (
                    <div
                      key={profile.id}
                      className={`podcast-voice-chip${selected ? ' is-selected' : ''}`}
                    >
                      <button
                        type="button"
                        className="podcast-voice-play ui-structural-button"
                        aria-label={`试听 ${name}`}
                        onClick={event => togglePreview(event, profile)}
                      >
                        <Icon name={playingId === profile.id ? 'pause' : 'play'} size={14} />
                      </button>
                      <button
                        type="button"
                        className="podcast-voice-pick ui-structural-button"
                        aria-pressed={selected}
                        onClick={() => pickVoice(profile.id)}
                      >
                        <span className="podcast-voice-name">{name}</span>
                        {selected ? <Icon name="check" size={14} /> : null}
                      </button>
                    </div>
                  )
                })}
                {!visibleProfiles.length ? <p className="podcast-voice-empty">{voiceQuery.trim() ? '没有匹配的音色。' : '暂无可用音色。'}</p> : null}
              </div>
            </PopoverContent>
          </PopoverRoot>
          <label className="podcast-chip podcast-attach ui-structural-button" title="导入项目">
            <Icon name="upload" size={16} />
            <span className="ui-sr-only">导入项目</span>
            <input type="file" aria-label="导入故事项目" accept=".json,application/json" disabled={busy} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void importProject(file) }} />
          </label>
          <Button variant="icon" className="studio-icon-button" disabled={busy} onClick={exportProject} aria-label="导出项目" title="导出项目">
            <Icon name="download" size={16} />
          </Button>
          <span className="podcast-bar-spacer" />
          <small className="studio-service-caption">{profiles[0] ? voiceServiceLabel(profiles[0].provider) : '未选择服务'}</small>
          {canRenderScript && topic.trim() ? (
            <Button
              variant="quiet"
              className="studio-quiet-button"
              disabled={!canRenderScript}
              onClick={() => generate(segments)}
            >
              按文稿合成
            </Button>
          ) : null}
          <Button
            variant="primary"
            className="studio-generate-button podcast-submit"
            disabled={topic.trim() ? !canGenerate : !canRenderScript}
            onClick={() => generate(topic.trim() ? undefined : segments)}
          >
            <Icon name="play" size={16} />
            <span>{busy ? busyLabel : '生成节目'}</span>
          </Button>
        </div>
      </section>
      <HistoryRecords
        variant="gallery"
        overlay={false}
        stashWhenClosed={false}
        open
        onOpenChange={() => {}}
        history={worksHistory}
        historyFilter={historyFilter}
        onFilterChange={setHistoryFilter}
        search={worksQuery}
        onSearchChange={setWorksQuery}
        onDownload={downloadGeneratedAudio}
        onToggleSaved={id => setHistory(current => current.map(entry => entry.id === id ? { ...entry, saved: !entry.saved } : entry))}
        onView={item => {
          applyStoryRecord(item)
        }}
        onRetry={item => {
          const next = applyStoryRecord(item)
          void generate(next)
        }}
        onDelete={id => setHistory(current => dropHistoryRecord(current, id))}
        busy={busy}
        studioOpen={open}
      />
    </div>
  )
}
