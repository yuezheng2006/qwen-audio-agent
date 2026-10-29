import { localModelState } from './local-model-api.js'

export function groupLocalModels(models, choices = {}) {
  const groups = new Map()
  for (const model of models) {
    const key = `${model.family || ''}:${model.name || model.label || model.id}`
    if (!groups.has(key)) groups.set(key, { key, variants: [] })
    groups.get(key).variants.push(model)
  }
  return [...groups.values()].map(group => ({
    ...group,
    model: group.variants.find(model => model.id === choices[group.key])
      || group.variants.find(model => ['queued', 'downloading', 'installing', 'verifying', 'repairing'].includes(localModelState(model)))
      || group.variants.find(model => ['installed', 'ready', 'running'].includes(localModelState(model)))
      || group.variants[0],
  })).sort((a, b) => {
    const rank = group => group.variants.some(model => ['queued', 'downloading', 'installing', 'verifying', 'repairing'].includes(localModelState(model))) ? 0
      : group.variants.some(model => ['installed', 'ready', 'running'].includes(localModelState(model))) ? 1 : 2
    return rank(a) - rank(b)
  })
}
