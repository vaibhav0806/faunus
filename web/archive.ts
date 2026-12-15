import { followPath, type Snapshot, type Step } from '../src/model.ts'

export type Archive = { map: Snapshot; images: Record<string, string> }
const id = /^[a-f0-9]{8}-[a-f0-9]{3}$/
const kinds = ['state', 'ambiguous', 'grouped', 'unchanged', 'skipped', 'limited', 'failed']
const text = (v: unknown) => typeof v === 'string'
const count = (v: number) => Number.isSafeInteger(v) && v >= 0

// Files are evidence only. Never navigate to a supplied URL or resolve an image outside the file.
export function readArchive(value: unknown): Archive {
  const invalid = new Error('Choose a Faunus map with screenshots. Export it from the local workspace first.')
  try {
    const { map, images } = value as Archive
    if (map.version !== 1 || ![map.id, map.project].every(v => text(v) && id.test(v)) ||
        map.previous !== undefined && (!text(map.previous) || !id.test(map.previous) || map.previous === map.id) ||
        !Array.isArray(map.states) || !map.states.length || !images ||
        ![map.name, map.url, map.createdAt, map.stopReason ?? ''].every(text) || !Number.isFinite(Date.parse(map.createdAt)) ||
        ![map.durationMs, map.requestsBlocked].every(count)) throw invalid
    const { scope, source, traffic, rateLimit, formPlan } = map
    if (!['desktop', 'mobile'].includes(scope.viewport) ||
        ![scope.maxStates, scope.maxActions, scope.maxDepth, scope.waitMs, scope.pathIntervalSeconds ?? 0].every(count)) throw invalid
    if (traffic && ![traffic.starts, traffic.requests, traffic.reused, traffic.blockedPosts ?? 0, traffic.continued ?? 0].every(count)) throw invalid
    if (traffic?.appPosts && !traffic.appPosts.every(row => text(row.operation) && (row.status === 'blocked' || count(row.status)) && count(row.count))) throw invalid
    if (scope.appPostPaths && !scope.appPostPaths.every(text)) throw invalid
    if (rateLimit && (!text(rateLimit.source) || !count(rateLimit.retryAt))) throw invalid
    if (source && !source.routes.every(r => text(r.path) && text(r.file))) throw invalid
    if (formPlan && !formPlan.cases.every(c => text(c.name) && ['GET', 'POST'].includes(c.method))) throw invalid
    const origin = new URL(map.url)
    if (!['http:', 'https:'].includes(origin.protocol)) throw invalid
    const states = new Map(map.states.map(state => [state.id, state]))
    const validStep = (step: Step) => count(step.index) && !!states.get(step.from)?.actions[step.index]
    for (const [i, state] of map.states.entries()) {
      const image = images[state.id]
      if (state.id !== 's' + (i + 1) || !text(state.url) || new URL(state.url).origin !== origin.origin ||
          !Array.isArray(state.actions) || !Array.isArray(state.path) || !count(state.omitted) ||
          !text(image) || !image.startsWith('data:image/jpeg;base64,/9j/') || image.length < 100 ||
          /[^a-zA-Z0-9+/=]/.test(image.slice(23))) throw invalid
      if (![state.title, state.heading, state.focus, state.label ?? '', state.fingerprint].every(text) ||
          !['Page', 'Tab', 'Dialog', 'Panel'].includes(state.kind) || state.similarTo && !states.has(state.similarTo)) throw invalid
      const path = state.path
      const parent = states.get(path.at(-1)?.from || '')
      if (i && (!parent || parent.path.length + 1 !== path.length || map.states.indexOf(parent) >= i)) throw invalid
      if (!i && path.length) throw invalid
      followPath(map, state.id, path)
      for (const action of state.actions) {
        const result = action.outcome
        if (![action.name, action.role, action.flags ?? '', action.skip ?? '', action.context ?? '', action.formCase ?? ''].every(text) ||
            action.href !== undefined && (!text(action.href) || !URL.parse(action.href, state.url)) ||
            !kinds.includes(result.kind) || (result.kind === 'state' ? !states.has(result.to) : !text(result.reason))) throw invalid
        if (result.kind === 'ambiguous' && !text(result.control) || 'at' in result && result.at && !validStep(result.at)) throw invalid
        if (result.kind === 'grouped' && result.examples && !result.examples.every(validStep)) throw invalid
      }
    }
    return { map, images }
  } catch {
    throw invalid
  }
}

export async function imageData(url: string) {
  if (url.startsWith('data:image/jpeg;base64,')) return url
  const response = await fetch(url)
  if (!response.ok) throw new Error('Missing screenshot')
  const blob = await response.blob()
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

export function download(file: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
