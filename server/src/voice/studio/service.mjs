import { randomUUID } from 'node:crypto'
import { createSampleResolver } from './sample-resolver.mjs'
import { createAsrService } from './asr.mjs'
import { normalizeProviderError } from './providers/contract.mjs'
import {
  normalizeVoiceLocator,
  computeTagCounts,
  filterGalleryProfiles,
} from './profile-store.mjs'
import {
  previewCapable,
  qualityTipsFor,
  sampleHintsToSnake,
} from './quality-tips.mjs'
import { PREVIEW_TEXT } from './preview.mjs'
import { serializeProfile } from './types.mjs'
import {
  DEFAULT_FISH_TTS_MODEL,
  DEFAULT_MING_TTS_MODEL,
} from '../../../../shared/cascade-tts-plugins.mjs'

function failure(errorCode, userMessage, retryable = false) {
  return { status: 'failed', error: true, error_code: errorCode, user_message: userMessage, retryable }
}

function providerFrom(providers, id) {
  return providers instanceof Map ? providers.get(id) : providers?.[id]
}

function hasRemoteId(remoteId) {
  return typeof remoteId === 'string' ? remoteId.trim().length > 0 : Boolean(remoteId)
}

const DEFAULT_CASCADE_MODELS = Object.freeze({
  fish: DEFAULT_FISH_TTS_MODEL,
  ming: DEFAULT_MING_TTS_MODEL,
  minimax: 'speech-02-turbo',
  listenhub: 'flowtts',
  dashscope: 'qwen-audio-3.0-tts-flash',
})

function displayLabel(label, fallback = 'voice') {
  const value = String(label || '').trim()
  return value || fallback
}

export function createVoiceStudioService({
  store,
  catalog,
  providers,
  presetsDir,
  getActiveCascade = () => ({}),
  isCascadeMode = true,
  persistCascadeTts = async () => {},
  restartGateway = () => {},
  defaultProvider,
  sampleAssetStore = null,
  sampleResolver = createSampleResolver({ catalog, presetsDir, sampleAssetStore }),
  asr = createAsrService(),
} = {}) {
  const designCandidates = new Map()
  if (!store) throw new Error('voice profile store is required')
  if (!catalog) throw new Error('preset catalog is required')

  function activeCascade() {
    try {
      return getActiveCascade() || {}
    } catch {
      return {}
    }
  }

  function selectProvider(requested) {
    const explicit = String(requested || '').trim()
    if (explicit) return { id: explicit, explicit: true }
    const active = String(activeCascade().provider || defaultProvider || '').trim()
    if (active === 'listenhub') return { error: failure('provider_required', '当前音色供应商不支持克隆，请显式选择支持 enroll 的 provider。') }
    return { id: active, explicit: false }
  }

  function providerFailure(error, provider) {
    const normalized = provider?.normalizeError
      ? provider.normalizeError(error)
      : normalizeProviderError(error)
    return failure(
      normalized.error_code,
      normalized.user_message,
      normalized.retryable,
    )
  }

  async function clone(ownerId, input = {}) {
    const selected = selectProvider(input.provider)
    if (selected.error) return selected.error
    const provider = providerFrom(providers, selected.id)
    if (!provider) return failure('provider_required', `未找到 provider：${selected.id || '未指定'}。`)
    const capabilities = provider.capabilities?.() || {}
    if (!capabilities.canEnroll) {
      return failure(
        'enroll_unsupported',
        `${selected.id} 不支持音色克隆，请使用 voice_import 导入已有音色 ID。`,
      )
    }

    let sample
    try {
      sample = sampleResolver.resolve(input, capabilities)
    } catch (error) {
      const normalized = error.normalized || normalizeProviderError(error)
      return failure(normalized.error_code, normalized.user_message, normalized.retryable)
    }

    let consent = null
    if (capabilities.needsConsent) {
      try {
        consent = sampleResolver.resolve({ sample_path: input.consent_path, sample_data_url: input.consent_data_url }, { needsPublicUrl: false })
      } catch (error) {
        const normalized = error.normalized || normalizeProviderError(error)
        return failure(normalized.error_code === 'sample_missing' ? 'consent_required' : normalized.error_code, normalized.error_code === 'sample_missing' ? '当前 provider 需要同一说话人的 consent 音频。' : normalized.user_message, normalized.retryable)
      }
    }

    let profile = store.upsert(ownerId, {
      label: displayLabel(input.label, input.preset_id || 'voice'),
      source: input.preset_id ? 'preset' : (input.sample_url ? 'url' : 'upload'),
      presetId: input.preset_id ?? null,
      personaId: input.persona_id ?? null,
      styleTags: input.style_tags ?? [],
      memoryScopes: input.memory_scopes ?? [],
      sampleRef: sample.sourcePath
        ? { kind: 'file', path: sample.sourcePath }
        : sample.kind === 'url'
        ? { kind: 'url', url: sample.url }
        : { kind: 'file', path: sample.path },
      provider: selected.id,
      targetModel: input.target_model ?? null,
      status: 'draft',
    })
    profile = store.updateStatus(ownerId, profile.id, { status: 'cloning' })
    try {
      const result = await provider.enroll({
        label: profile.label,
        sample,
        consent,
        ...(input.target_model ? { targetModel: input.target_model } : {}),
      })
      if (!hasRemoteId(result?.remoteId)) {
        const normalized = {
          error_code: 'missing_remote_id',
          user_message: 'provider 未返回有效的 remote voice ID。',
          retryable: false,
        }
        store.updateStatus(ownerId, profile.id, { status: 'failed', error: normalized })
        return failure(normalized.error_code, normalized.user_message, normalized.retryable)
      }
      profile = store.updateStatus(ownerId, profile.id, {
        status: 'ready',
        remoteId: result.remoteId,
        targetModel: result.targetModel ?? profile.targetModel,
        providerPayload: result.providerPayload ?? null,
        error: null,
      })
      return { status: 'ok', profile: serializeProfile(profile) }
    } catch (error) {
      const normalized = provider?.normalizeError
        ? provider.normalizeError(error)
        : normalizeProviderError(error)
      profile = store.updateStatus(ownerId, profile.id, {
        status: 'failed',
        error: normalized,
      })
      return failure(normalized.error_code, normalized.user_message, normalized.retryable)
    }
  }

  async function importVoice(ownerId, input = {}) {
    const id = String(input.provider || '').trim()
    if (!id) return failure('provider_required', '导入音色必须指定 provider。')
    const provider = providerFrom(providers, id)
    if (!provider) return failure('provider_required', `未找到 provider：${id}。`)
    if (!provider.capabilities?.().canImportId) {
      return failure('import_unsupported', `${id} 不支持导入已有音色 ID。`)
    }
    let profile = store.upsert(ownerId, {
      label: displayLabel(input.label, input.remote_voice_id || 'voice'),
      source: 'import_id',
      provider: id,
      personaId: input.persona_id ?? null,
      styleTags: input.style_tags ?? [],
      memoryScopes: input.memory_scopes ?? [],
      targetModel: input.target_model ?? null,
      status: 'draft',
    })
    try {
      const result = await provider.importId({
        label: profile.label,
        remoteId: input.remote_voice_id,
        ...(input.target_model ? { targetModel: input.target_model } : {}),
      })
      if (!hasRemoteId(result?.remoteId)) {
        const normalized = {
          error_code: 'missing_remote_id',
          user_message: 'provider 未返回有效的 remote voice ID。',
          retryable: false,
        }
        store.updateStatus(ownerId, profile.id, { status: 'failed', error: normalized })
        return failure(normalized.error_code, normalized.user_message, normalized.retryable)
      }
      profile = store.updateStatus(ownerId, profile.id, {
        status: 'ready',
        remoteId: result.remoteId,
        targetModel: result.targetModel ?? profile.targetModel,
        providerPayload: result.providerPayload ?? null,
        error: null,
      })
      return { status: 'ok', profile: serializeProfile(profile) }
    } catch (error) {
      const normalized = provider?.normalizeError
        ? provider.normalizeError(error)
        : normalizeProviderError(error, { errorCode: 'import_failed', userMessage: '导入音色失败。' })
      store.updateStatus(ownerId, profile.id, { status: 'failed', error: normalized })
      return failure(normalized.error_code, normalized.user_message, normalized.retryable)
    }
  }

  return {
    listPresets({ query } = {}) {
      return { status: 'ok', presets: catalog.list({ query }) }
    },

    clone,
    importVoice,

    registerLocal(ownerId, input = {}) {
      const modelId = String(input.model_id || input.target_model || '').trim()
      const locator = input.voice_locator
      if (!modelId || !locator?.type) {
        return failure('local_voice_invalid', '本地音色需要 model_id 和 voice_locator。')
      }
      try {
        const normalizedLocator = normalizeVoiceLocator({ voiceLocator: locator })
        const requiredField = {
          'reference-sample': 'sampleRef',
          'preset-speaker': 'speaker',
          'designed-voice': 'description',
        }[normalizedLocator.type]
        if (!requiredField || !normalizedLocator[requiredField]) {
          return failure('local_voice_invalid', '本地音色需要有效的参考音频、内置音色或声音描述。')
        }
        // Registration is synchronous; retries reuse the same owner-scoped asset.
        const identity = JSON.stringify(normalizedLocator)
        const existing = store.list(ownerId).find(profile => (
          profile.provider === 'local-audiocpp'
          && profile.targetModel === modelId
          && ['ready', 'confirmed'].includes(profile.status)
          && JSON.stringify(normalizeVoiceLocator(profile)) === identity
        ))
        if (existing) return { status: 'ok', profile: serializeProfile(existing), reused: true }
        const profile = store.upsert(ownerId, {
          label: displayLabel(input.label, modelId),
          source: 'local-model',
          provider: 'local-audiocpp',
          runtime: 'local',
          targetModel: modelId,
          voiceLocator: normalizedLocator,
          status: 'ready',
          tags: input.tags || ['本地模型'],
        })
        return { status: 'ok', profile: serializeProfile(profile) }
      } catch (error) {
        return failure(error.code || 'local_voice_invalid', error.message)
      }
    },

    async design(ownerId, input = {}) {
      const provider = providerFrom(providers, input.provider || 'dashscope')
      if (!provider?.capabilities?.().canDesign || typeof provider.design !== 'function') return failure('design_unsupported', '当前供应商尚未接入声音设计。')
      const label = String(input.label || '').trim()
      const description = String(input.description || '').trim()
      const previewText = String(input.preview_text || '').trim()
      if (!label || label.length > 80 || !description || description.length > 500 || previewText.length < 15 || previewText.length > 200) return failure('design_invalid', '请填写名称（1–80字）、声音描述（1–500字）和试听文稿（15–200字）。')
      try {
        const result = await provider.design({ label, description, previewText, targetModel: input.target_model || undefined })
        if (Array.isArray(result?.candidates)) {
          for (const [id, item] of designCandidates) if (item.expires < Date.now()) designCandidates.delete(id)
          while (designCandidates.size > 30) designCandidates.delete(designCandidates.keys().next().value)
          const candidates = result.candidates.map(candidate => {
            const id = randomUUID()
            designCandidates.set(id, { ownerId, provider: input.provider, candidate, label, description, previewText, expires: Date.now() + 30 * 60 * 1000 })
            return { id, preview_audio: { response_format: 'wav', data: candidate.audio_base64 }, duration_ms: candidate.duration_ms }
          })
          return { status: 'ok', candidates }
        }
        if (!hasRemoteId(result?.remoteId)) return failure('missing_remote_id', '供应商没有返回有效音色。')
        let profile
        try {
          profile = store.upsert(ownerId, { label, source: 'design', provider: input.provider || 'dashscope', remoteId: result.remoteId, targetModel: result.targetModel, providerPayload: result.providerPayload, status: result.ready ? 'ready' : 'draft', tags: ['声音设计'] })
        } catch {
          return { ...failure('local_persist_failed', '远端音色已创建，但本机保存失败。请保留音色 ID，在恢复磁盘权限后导入，勿重复创建。'), remote_voice_id: result.remoteId, target_model: result.targetModel }
        }
        // Persist before checking review status: a transient query failure must
        // never lose a successfully created (potentially billed) remote voice.
        return { status: 'ok', profile: serializeProfile(profile), preview_audio: result.previewAudio || null }
      } catch (error) {
        const issue = normalizeProviderError(error, { errorCode: 'design_failed', userMessage: '声音设计请求失败，请检查服务后重试。', retryable: true })
        return failure(issue.error_code, issue.user_message, issue.retryable)
      }
    },

    async saveDesignCandidate(ownerId, candidateId) {
      const item = designCandidates.get(candidateId)
      if (!item || item.ownerId !== ownerId || item.expires < Date.now()) return failure('candidate_expired', '候选音色已过期，请重新设计。')
      if (item.profile) return { status: 'ok', profile: serializeProfile(item.profile) }
      if (item.saving) return failure('candidate_busy', '此音色正在保存，请稍候。')
      item.saving = true
      try {
        const provider = providerFrom(providers, item.provider)
        item.remote ||= await provider.saveDesign(item)
        const result = item.remote
        item.profile = store.upsert(ownerId, { label: item.label, source: 'design', provider: item.provider, remoteId: result.remoteId, targetModel: result.targetModel, providerPayload: result.providerPayload, status: 'draft', tags: ['声音设计'] })
        return { status: 'ok', profile: serializeProfile(item.profile) }
      } catch (error) {
        const issue = normalizeProviderError(error, { errorCode: 'design_save_failed', userMessage: '保存失败，候选仍保留，可重试保存。', retryable: true })
        return { ...failure(issue.error_code, issue.user_message, issue.retryable), ...(item.remote ? { remote_voice_id: item.remote.remoteId, target_model: item.remote.targetModel } : {}) }
      } finally { item.saving = false }
    },

    async refreshDesign(ownerId, profileId) {
      const profile = store.list(ownerId).find(item => item.id === profileId)
      if (!profile || profile.source !== 'design') return failure('profile_not_found', '未找到设计音色。')
      const provider = providerFrom(providers, profile.provider)
      if (!provider?.designStatus) return failure('design_unsupported', '当前供应商不支持状态检查。')
      try {
        const state = await provider.designStatus(profile.remoteId)
        const current = store.get(ownerId, profile.id)
        if (!current) return failure('profile_not_found', '该音色已被删除。')
        const next = store.updateStatus(ownerId, profile.id, { status: state === 'OK' ? (current.status === 'confirmed' ? 'confirmed' : 'ready') : state === 'UNDEPLOYED' ? 'failed' : 'draft', error: state === 'UNDEPLOYED' ? { user_message: '音色审核未通过。' } : null })
        return { status: 'ok', profile: serializeProfile(next) }
      } catch (error) {
        const issue = normalizeProviderError(error, { errorCode: 'design_status_failed', userMessage: '音色状态检查失败，已保存的音色仍会保留。', retryable: true })
        return failure(issue.error_code, issue.user_message, issue.retryable)
      }
    },

    async transcribe(ownerId, input = {}) {
      return asr.transcribe({
        ownerId,
        source: input.source,
        language: input.language,
        provider: input.provider || 'auto',
      })
    },

    async confirm(ownerId, input = {}) {
      if (!isCascadeMode) {
        return failure('mode_conflict', '仅 cascade 模式可确认音色生效。')
      }
      let profile = input.profile_id ? store.get(ownerId, input.profile_id) : null
      if (input.profile_id && !profile) {
        return failure('profile_not_found', '未找到要确认的音色 profile。')
      }
      if (!profile) {
        const provider = String(input.provider || '').trim()
        const remoteId = String(input.remote_voice_id || '').trim()
        if (!provider || !remoteId) {
          return failure('profile_not_found', '未找到匹配 provider 和 remote_voice_id 的音色 profile。')
        }
        profile = store.list(ownerId).find(item => (
          ['ready', 'confirmed'].includes(item.status)
          && item.provider === provider
          && item.remoteId === remoteId
        )) || null
      }
      if (!profile) return failure('profile_not_found', '未找到匹配的音色 profile。')
      if (!['ready', 'confirmed'].includes(profile.status)) {
        return failure('profile_not_ready', '音色尚未准备完成，不能确认生效。')
      }
      const provider = profile.provider
      const remoteId = profile.remoteId
      if (!hasRemoteId(remoteId)) return failure('remote_voice_required', '确认音色需要 remote_voice_id。')
      try {
        const currentTts = activeCascade() || {}
        const currentProvider = String(currentTts.provider || '').trim()
        const model = profile.targetModel || (
          currentProvider && currentProvider !== provider
            ? DEFAULT_CASCADE_MODELS[provider]
            : undefined
        )
        const applied = await persistCascadeTts({
          provider,
          ...(model ? { model } : {}),
          voice: remoteId,
          // Switching voice also switches speaking persona (Role block).
          voiceLabel: displayLabel(profile.label, remoteId),
        })
        // Prefer live apply (persistCascadeTts may hot-patch config). Full
        // process restart is opt-in — desktop embedded Gateway ignores
        // scripts/start-gateway.mjs and would otherwise keep the old voice.
        const shouldRestart = input.restart === true
        if (shouldRestart) restartGateway()
        const updated = profile
          ? store.updateStatus(ownerId, profile.id, {
            status: 'confirmed',
            confirmedAt: Date.now(),
            remoteId,
          })
          : null
        return {
          status: 'ok',
          switching: shouldRestart,
          applied_to: 'new_sessions',
          reconnect_required: true,
          realtime_provider: 'cascade',
          voice_selection: {
            provider,
            model: model || currentTts.model,
            voice: remoteId,
          },
          ...(applied?.applied_to ? applied : {}),
          profile: serializeProfile(updated),
          provider,
          remote_voice_id: remoteId,
        }
      } catch (error) {
        return providerFailure(error)
      }
    },

    list(ownerId, { status, favorite, tag, q } = {}) {
      const statusFilter = String(status || '').trim()
      const base = store.list(ownerId, statusFilter ? { status: statusFilter } : {})
      const tag_counts = computeTagCounts(base)
      const profiles = filterGalleryProfiles(base, { favorite, tag, q }).map(serializeProfile)
      return { status: 'ok', profiles, tag_counts }
    },

    resolveVoiceProfile(ownerId, voiceId) {
      const needle = String(voiceId || '').trim()
      if (!needle) return null
      const profile = store.list(ownerId).find(item => {
        const locator = item.voiceLocator || {}
        return item.id === needle
          || item.remoteId === needle
          || locator.id === needle
          || locator.speaker === needle
      })
      return serializeProfile(profile)
    },

    patch(ownerId, id, patch = {}) {
      const profileId = String(id || '').trim()
      if (!profileId) return failure('profile_not_found', '未找到音色 profile。')
      const hasFavorite = Object.prototype.hasOwnProperty.call(patch, 'favorite')
      const hasTags = Object.prototype.hasOwnProperty.call(patch, 'tags')
      const hasLabel = Object.prototype.hasOwnProperty.call(patch, 'label')
      const hasPersona = Object.prototype.hasOwnProperty.call(patch, 'personaId')
        || Object.prototype.hasOwnProperty.call(patch, 'persona_id')
      const hasStyleTags = Object.prototype.hasOwnProperty.call(patch, 'styleTags')
        || Object.prototype.hasOwnProperty.call(patch, 'style_tags')
      const hasMemoryScopes = Object.prototype.hasOwnProperty.call(patch, 'memoryScopes')
        || Object.prototype.hasOwnProperty.call(patch, 'memory_scopes')
      if (!hasFavorite && !hasTags && !hasLabel && !hasPersona && !hasStyleTags && !hasMemoryScopes) {
        return failure('invalid_patch', '至少提供 favorite、tags、label 或人设训练字段。')
      }
      try {
        const row = store.patch(ownerId, profileId, {
          ...(hasFavorite ? { favorite: patch.favorite } : {}),
          ...(hasTags ? { tags: patch.tags } : {}),
          ...(hasLabel ? { label: patch.label } : {}),
          ...(hasPersona ? { personaId: patch.personaId ?? patch.persona_id } : {}),
          ...(hasStyleTags ? { styleTags: patch.styleTags ?? patch.style_tags } : {}),
          ...(hasMemoryScopes ? { memoryScopes: patch.memoryScopes ?? patch.memory_scopes } : {}),
        })
        if (!row) return failure('profile_not_found', '未找到音色 profile。')
        return { status: 'ok', profile: serializeProfile(row) }
      } catch (error) {
        if (error?.code === 'invalid_tags') {
          return failure('invalid_tags', error.message || '标签不合法。')
        }
        throw error
      }
    },

    remove(ownerId, id) {
      const profileId = String(id || '').trim()
      if (!profileId) return failure('profile_not_found', '未找到音色 profile。')
      const row = store.remove(ownerId, profileId)
      if (!row) return failure('profile_not_found', '未找到音色 profile。')
      return { status: 'ok', profile: serializeProfile(row) }
    },

    capabilities() {
      const entries = providers instanceof Map
        ? [...providers.entries()]
        : Object.entries(providers || {})
      const list = entries.map(([id, provider]) => {
        const caps = provider?.capabilities?.() || {}
        const canPreview = previewCapable(id)
        return {
          id: String(id),
          can_enroll: Boolean(caps.canEnroll),
          can_design: Boolean(caps.canDesign),
          design_configured: Boolean(caps.designConfigured),
          design_model: caps.designModel || null,
          design_models: caps.designModels || (caps.designModel ? [caps.designModel] : []),
          can_import_id: Boolean(caps.canImportId),
          can_preview: canPreview,
          needs_public_url: Boolean(caps.needsPublicUrl),
          data_boundary: caps.dataBoundary || (caps.needsPublicUrl ? 'remote-explicit' : 'local'),
          leaves_device: (caps.dataBoundary || (caps.needsPublicUrl ? 'remote-explicit' : 'local')) !== 'local',
          runtime: caps.runtime || 'remote',
          sample_hints: sampleHintsToSnake(caps.sampleHints || {}),
          quality_tips: qualityTipsFor(id),
          sample_transport: caps.needsPublicUrl
            ? (sampleAssetStore?.enabled ? 'gateway_public_url' : 'public_url_required')
            : 'gateway_local',
          ...(canPreview ? {} : { preview_reason: 'preview_unsupported' }),
        }
      })
      return {
        status: 'ok',
        providers: list,
        preview_text: PREVIEW_TEXT,
      }
    },

    status(ownerId) {
      const profiles = store.list(ownerId)
      const confirmed = profiles
        .filter(item => item.status === 'confirmed')
        .sort((a, b) => Number(b.confirmedAt || 0) - Number(a.confirmedAt || 0))[0] || null
      const active = activeCascade()
      return {
        status: 'ok',
        active: {
          provider: active.provider ?? null,
          voice: active.voice ?? null,
          model: active.model ?? null,
        },
        confirmed: confirmed ? serializeProfile(confirmed) : null,
      }
    },
  }
}
