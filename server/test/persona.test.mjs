import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  applyPersonaBlock,
  celebDisplayNameFromLabel,
  loadPersonaBody,
  resolvePersonaId,
  personaDisplayName,
} from '../src/conversation/persona.mjs'
import { loadFrontendPrompt, resolveAssistantProfile } from '../src/conversation/frontend-agent-context.mjs'
import { buildFrontendInstructions } from '../src/voice/frontend-tools.mjs'

test('persona selection preserves trusted host overrides and rejects traversal', () => {
  assert.equal(resolveAssistantProfile({ assistantProfile: '主机指定人设', voiceLabel: '马季' }), '主机指定人设')
  assert.throws(() => resolveAssistantProfile({ personaId: '../../PROMPT' }), /invalid persona/)
  assert.ok(resolveAssistantProfile({ voiceLabel: '马季' }).length <= 4000)
})

test('maps gallery voice labels to persona ids', () => {
  assert.equal(celebDisplayNameFromLabel('马季·多层饭店·降噪'), '马季')
  assert.equal(resolvePersonaId({ voiceLabel: '马季·多层饭店·降噪' }), 'maji')
  assert.equal(resolvePersonaId({ voiceLabel: '罗永浩·降噪' }), 'luoyonghao')
  assert.equal(resolvePersonaId({ voiceId: 'fenggetts-abc' }), 'fengge')
  assert.equal(resolvePersonaId({ voiceId: 'cosy-custom-1', voiceLabel: '我的克隆' }), 'generic')
  assert.equal(personaDisplayName('maji'), '马季')
})

test('splices persona block and continuity name into PROMPT', () => {
  const template = [
    '# Role',
    '',
    '<!-- persona:start 默认峰哥 -->',
    '旧人设',
    '<!-- persona:end -->',
    '',
    '始终是同一个{{persona_name}}。',
    '',
    '# Instruction hierarchy',
  ].join('\n')
  const out = applyPersonaBlock(template, '你是马季。', { displayName: '马季' })
  assert.match(out, /<!-- persona:start 马季 -->/)
  assert.match(out, /你是马季。/)
  assert.doesNotMatch(out, /旧人设/)
  assert.match(out, /始终是同一个马季。/)
  assert.doesNotMatch(out, /\{\{persona_name\}\}/)
})

test('assistant profile follows active voice label via Nuwa VOICE slice', () => {
  const maji = resolveAssistantProfile({ voiceLabel: '马季·降噪' })
  assert.match(maji, /马季/)
  assert.match(maji, /垫话|包袱|第一人称「我」/)
  assert.doesNotMatch(loadFrontendPrompt(), /# 马季/)
  assert.doesNotMatch(maji, /辩证反转优先/)

  const fengge = resolveAssistantProfile({ voiceId: 'fenggetts-x', voiceLabel: '峰哥复刻' })
  assert.match(fengge, /峰哥/)
  assert.match(fengge, /辩证反转/)
})

test('support persona loads without celebrity gallery voice', () => {
  const body = loadPersonaBody('support')
  assert.match(body, /客服|knowledge_search|kb_id/)
  assert.doesNotMatch(body, /辩证反转/)
  const prompt = buildFrontendInstructions({
    workspace: 'support',
    personaId: 'support',
    voiceLabel: '客服助手',
    memories: [{ scope: 'memory', content: '峰哥喜欢夜话' }],
  })
  assert.match(prompt, /客服/)
  assert.doesNotMatch(prompt, /峰哥喜欢夜话/)
})

test('buildFrontendInstructions drops 千问Audio for non-fengge personas', () => {
  const maji = buildFrontendInstructions({ voiceLabel: '马季·降噪' })
  assert.match(maji, /马季/)
  assert.match(maji, /禁止自称峰哥或千问Audio/)
  assert.match(maji, /assistant_profile authority="persona_only"/)

  const fengge = buildFrontendInstructions({
    voiceId: 'fenggetts-x',
    voiceLabel: '峰哥',
  })
  assert.match(fengge, /峰哥/)
  assert.doesNotMatch(fengge, /# 马季/)
})

test('celebrity voice answers in first person after search, not as a briefing narrator', () => {
  const prompt = buildFrontendInstructions({ voiceLabel: '雷军·降噪' })
  assert.match(prompt, /<!-- persona:start 雷军 -->/)
  assert.match(prompt, /你就是雷军/)
  assert.match(prompt, /始终是同一个雷军/)
  assert.match(prompt, /第一人称「我」/)
  assert.match(prompt, /谈小米|我们/)
  assert.match(prompt, /助手简报体/)
  assert.doesNotMatch(prompt, /统一助手/)
  assert.doesNotMatch(prompt, /先用一句短话说明正在查最新信息/)
  assert.doesNotMatch(prompt, /我不是雷军本人/)
})

test('Nuwa persona VOICE/SKILL exist for curated gallery names', () => {
  for (const id of [
    'fengge',
    'maji',
    'liuzhenyun',
    'luoyonghao',
    'leijun',
    'mayun',
    'baiyansong',
    'shantianfang',
    'liuqiangdong',
    'mahuateng',
    'zhangyiming',
    'guodegang',
    'zhaobenshan',
    'zhaolirong',
    'support',
  ]) {
    const body = loadPersonaBody(id)
    assert.ok(body.length > 40, id)
  }
  // 周迅 removed — no persona binding
  assert.equal(resolvePersonaId({ voiceLabel: '周迅·访谈·降噪' }), 'generic')
})

test('imported person voice slice is preferred over bundled personas', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qwaudio-person-'))
  try {
    mkdirSync(join(dir, 'custom-host'), { recursive: true })
    writeFileSync(join(dir, 'custom-host', 'VOICE.md'), '# 自定义东道主\n\n用第一人称说话。\n')
    const body = loadPersonaBody('custom-host', { extraDirs: [dir] })
    assert.match(body, /自定义东道主/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
