export type Scope = {
  maxStates: number
  maxDepth: number
  maxActions: number
  waitMs: number
  pathIntervalSeconds: number
  viewport: 'desktop' | 'mobile'
  exploration: 'full' | 'focused' | 'all'
  appPostPaths?: string[]
}

export const defaults: Scope = {
  maxStates: 20, maxDepth: 4, maxActions: 10, waitMs: 220, pathIntervalSeconds: 0, viewport: 'desktop', exploration: 'focused',
}

export const limits = {
  maxStates: [1, 100], maxDepth: [0, 10], maxActions: [1, 40], waitMs: [50, 5000],
  pathIntervalSeconds: [0, 60],
} as const

export const fullDefaults: Scope = { ...defaults, exploration: 'full', maxStates: 200, maxDepth: 10, maxActions: 200 }
export const hostedStates = 500
export const hostedHours = 2
export const fullLimits = { ...limits, maxStates: [1, 300], maxDepth: [0, 20], maxActions: [1, 200] } as const

export function isLoopback(url: URL) {
  return /^(localhost\.?|127\.\d+\.\d+\.\d+|\[::1\])$/.test(url.hostname)
}

export function minimumInterval(url: URL) {
  return isLoopback(url) ? 0 : 3
}

export function suggestedInterval(url: URL, previous?: Snapshot) {
  const minimum = minimumInterval(url)
  if (!previous || new URL(previous.url).origin !== url.origin) return minimum
  const last = Math.max(minimum, previous.scope.pathIntervalSeconds || 0)
  const limited = previous.rateLimit || previous.states.some(state =>
    state.actions.some(a => a.outcome.kind === 'failed' && a.outcome.reason.includes('HTTP 429')))
  return limited ? Math.min(60, Math.max(6, last * 2)) : last
}

export type Control = {
  role: string
  name: string
  href?: string
  context?: string
  flags?: string
  navigation?: boolean
  inMain?: boolean
  interactiveLink?: boolean
  optionGroup?: number
  radioGroup?: number
  formCase?: string
  skip?: string
}

export type Step = { from: string; index: number }
export const maxReplaySteps = 20

export type Outcome =
  | { kind: 'state'; to: string }
  | { kind: 'ambiguous'; control: string; at?: Step; reason: string }
  | { kind: 'grouped'; reason: string; examples?: Step[] }
  | { kind: 'failed' | 'limited'; reason: string; at?: Step }
  | { kind: 'unchanged' | 'skipped'; reason: string }

export type Action = Control & { outcome: Outcome }

export function ambiguousClick(control: string, at?: Step) {
  return { kind: 'ambiguous' as const, control, at,
    reason: 'Faunus couldn’t tell which “' + control + '” to click after the page changed.' }
}

export function outcomeOf(action: Action): Outcome {
  const { outcome } = action
  // Early snapshots saved the label in the error message and omitted the step.
  if (outcome.kind === 'failed') {
    const match = /^Several controls named “(.+)” match on a changed page\. Refresh the map\.$/.exec(outcome.reason)
    if (match) return ambiguousClick(match[1])
  }
  return outcome
}

export type Observation = {
  url: string
  title: string
  heading: string
  focus: string
  kind: 'Page' | 'Dialog' | 'Tab' | 'Panel'
  background?: string
  structureHash: string
  contextHash?: string
  statusHash?: string
  bodyHash: string
  fingerprint: string
  contentHash: string
  textHash?: string
  outputHash?: string
}

export type Screen = Observation & {
  id: string
  label?: string
  variable?: boolean
  scanKey?: string
  layout?: string
  sampleHash?: string
  similarTo?: string
  adjusted?: number
  path: Step[]
  actions: Action[]
  omitted: number
}

export type RateLimit = {
  source: 'Start page' | 'Destination page' | 'App request' | 'Page resource'
  retryAt: number
  serverDirected: boolean
}

export function retryWindow(header?: string, now = Date.now()) {
  const value = header?.trim() || ''
  const time = /^\d+$/.test(value) ? now + Number(value) * 1000 :
    /^[a-z]{3}/i.test(value) ? Date.parse(value) : NaN
  if (time >= now && Number.isFinite(new Date(time).getTime())) return { retryAt: time, serverDirected: true }
  return { retryAt: now + 60_000, serverDirected: false }
}

export class RateLimitError extends Error {
  limit: RateLimit
  reason: string
  constructor(source: RateLimit['source'], header?: string) {
    const limit = { source, ...retryWindow(header) }
    const reason = 'The ' + source.toLowerCase() + ' returned HTTP 429.'
    super(reason + ' Try again after ' + new Date(limit.retryAt).toLocaleString() + '.')
    this.reason = reason
    this.limit = limit
  }
}

export type RouteHint = { path: string; file: string }
export type SourceIndex = { routes: RouteHint[]; truncated: boolean; reused?: boolean }

function specificity(pattern: string, actual: string[]) {
  const expected = pattern.split('/').filter(Boolean)
  let score = ''
  for (const [i, part] of expected.entries()) {
    if (part === '*' || part === '+') {
      if (i !== expected.length - 1 || part === '+' && !actual[i]) return
      return score + (part === '+' ? '1' : '0')
    }
    if (!actual[i] || (!part.startsWith(':') && part !== actual[i])) return
    score += part.startsWith(':') ? '2' : '3'
  }
  if (expected.length === actual.length) return score + '4'
}

// One visited URL can support at most one route hint. Leave equally specific matches open.
export function bestRoute<T extends RouteHint>(hints: T[], pathname: string) {
  const actual = pathname.split('/').filter(Boolean)
  let best = ''
  let match: T | undefined
  for (const hint of hints) {
    const score = specificity(hint.path, actual)
    if (!score || score < best) continue
    match = score === best ? undefined : hint
    best = score
  }
  return match
}

export function routeCoverage(map: Snapshot) {
  const routes = map.source?.routes || []
  const visited = new Map<RouteHint, Screen>()
  if (routes.length) for (const state of map.states) {
    const hint = bestRoute(routes, new URL(state.url).pathname)
    if (hint && !visited.has(hint)) visited.set(hint, state)
  }
  return routes.map(hint => ({ ...hint, reached: visited.get(hint) }))
}

export type Snapshot = {
  version: 1
  project: string
  previous?: string
  id: string
  name: string
  url: string
  createdAt: string
  durationMs: number
  scope: Scope
  states: Screen[]
  requestsBlocked: number
  traffic?: {
    starts: number; requests: number; reused: number; continued?: number; blockedPosts?: number
    appPosts?: { operation: string; status: number | 'blocked'; count: number }[]
  }
  rateLimit?: RateLimit
  background?: boolean
  stopReason?: string
  resumable?: boolean
  resumedAt?: string
  imported?: boolean
  authenticated?: boolean
  guided?: boolean
  source?: SourceIndex
  formPlan?: { digest: string; cases: { name: string; method: 'GET' | 'POST' }[] }
}

export type Summary = Pick<Snapshot, 'id' | 'project' | 'previous' | 'name' | 'url' | 'createdAt' | 'imported' | 'authenticated' | 'guided' | 'resumable'> & {
  count: number
  viewport: Scope['viewport']
}

export function summaryOf(map: Snapshot): Summary {
  const { project, previous, id, name, url, createdAt, imported, authenticated, guided, resumable } = map
  return { project, previous, id, name, url, createdAt, imported, authenticated, guided, resumable, count: map.states.length, viewport: map.scope.viewport }
}

export type Replay = {
  state: string
  recordedAt: string
  steps: { label: string; url: string; match: boolean; difference?: string; image: string }[]
  error?: string
}

export type Access = 'automatic' | 'guided' | 'signed-in'
export type MapInput = { url: string; name?: string; scope?: Partial<Scope>; forms?: unknown; useSource?: boolean; access?: Access }

export function needsCli(map: Snapshot) {
  return (!!map.authenticated && !map.guided) || !!map.formPlan?.cases.some(t => t.method === 'POST')
}

export function canPause(map: Snapshot) {
  return map.scope.exploration === 'full' && !map.guided && !map.authenticated && !map.formPlan
}

export type Prompt =
  | { kind: 'sign-in'; origin: string; problem?: string; example: boolean }
  | { kind: 'review'; state: string; choices: number[]; model?: string }

export type Suggestion = { index: number; outcome: string }

export type Job = {
  id: string
  type: 'map' | 'replay'
  status: 'running' | 'complete' | 'failed' | 'canceled'
  message: string
  completed: number
  total: number
  snapshot?: Snapshot
  replay?: Replay
  replayMap?: string
  prompt?: Prompt & { id: string }
  progressId?: string
  pausing?: boolean
  phase?: 'queued' | 'scanning' | 'waiting' | 'stopping'
  retryAt?: number
}

export function titleOf(state: Screen) {
  if (state.label) return state.label
  if (state.kind === 'Tab' && state.heading && state.focus && state.heading !== state.focus)
    return state.heading + ' · ' + state.focus
  return state.focus || state.heading || state.title || new URL(state.url).pathname
}

export function actionName(action: Control) {
  if (action.formCase) return action.formCase + ' · ' + action.name
  return action.context && !action.name.includes(action.context) ? action.context + ' · ' + action.name : action.name
}

// Keep the real address for the browser and evidence. Only the matching key drops attribution.
export function matchAddress(address: string) {
  const start = address.indexOf('?')
  const hash = address.indexOf('#')
  if (start < 0 || (hash >= 0 && hash < start)) return address
  const parts = address.slice(start + 1, hash < 0 ? undefined : hash).split('&')
  const tracked = parts.some(p => p.startsWith('ved='))
  const keep = parts.filter(p => !/^(?:utm_\w+|gclid|fbclid|msclkid|ved)=/i.test(p) && !(tracked && p.startsWith('sig=')))
  return address.slice(0, start) + (keep.length ? '?' + keep.join('&') : '') + (hash < 0 ? '' : address.slice(hash))
}

// This inventory collapses trailing slashes for reporting only. Replay always uses the captured URL.
export function pathInventory(map: Snapshot) {
  const paths = new Map<string, { path: string; reached?: Screen; from: Screen; reason?: string }>()
  function key(url: URL) {
    return matchAddress((url.pathname.replace(/\/$/, '') || '/') + url.search + url.hash)
  }
  const origin = new URL(map.url).origin
  for (const state of map.states) {
    const path = key(new URL(state.url))
    if (!paths.has(path)) paths.set(path, { path, reached: state, from: state })
  }
  const visited = paths.size
  for (const state of map.states) {
    for (const action of state.actions) {
      if (!action.href || action.skip || action.outcome.kind === 'skipped') continue
      const url = URL.parse(action.href, state.url)
      if (url?.origin !== origin) continue
      const path = key(url)
      if (paths.has(path)) continue
      const outcome = outcomeOf(action)
      const reason = outcome.kind === 'state' ? 'Reached a different address' :
        outcome.kind === 'ambiguous' ? 'Ambiguous control' : outcome.reason
      paths.set(path, { path, from: state, reason })
    }
  }
  return { visited, total: paths.size, missing: [...paths.values()].filter(path => !path.reached) }
}

function sectionOf(url: URL) {
  const hashRoute = /^(#!?)(\/[^?#]*)(.*)$/.exec(url.hash)
  const path = hashRoute ? hashRoute[2] : url.pathname
  const parts = path.split('/').filter(Boolean)
  const prefix = hashRoute ? url.pathname + url.search + hashRoute[1] : ''
  if (parts.length > 1 && /^index\.html?$/i.test(parts.at(-1)!)) parts.pop()
  const key = prefix + (parts.length < 2 ? path : '/' + parts.slice(0, -1).join('/') + '/')
  return { key, item: parts.at(-1), nested: parts.length >= 2, variant: hashRoute ? hashRoute[3] : url.search + url.hash }
}

export function pathSection(address: string) {
  return sectionOf(new URL(address)).key
}

export function recordName(view: Pick<Observation, 'url' | 'heading'>) {
  const name = sectionOf(new URL(view.url)).item?.toLowerCase()
  const heading = view.heading.toLowerCase()
  if (name && (heading === name || heading.endsWith(' ' + name))) return name
}

// Only the current record may vary in a tab link. Preserve the tab and all other parameters.
export function recordTab(state: Pick<Observation, 'url'>, action: Control) {
  if (!action.href || !action.navigation || action.interactiveLink || action.role !== 'link') return
  const pathname = new URL(state.url).pathname.replace(/\/$/, '')
  if (!pathname) return
  const href = matchAddress(action.href)
  if (!href.startsWith(pathname)) return
  const tab = href.slice(pathname.length)
  if (/^(?:\/|\/?\?[\w-]+=)[\w-]+\/?$/.test(tab)) return tab
}

export function menuLabel(name: string) {
  return name.replace(/(?:\s+\(?[\d,.]+[km]?\)?)+$/i, '')
}

// A shared menu is a planning hint, not evidence that the rest of the page matched.
export function navigationPattern(state: Pick<Observation, 'url' | 'kind'> & { actions: Control[] }) {
  const url = new URL(matchAddress(state.url))
  if (url.search || url.hash || state.kind === 'Dialog') return
  const tabs = new Map<string, string>()
  for (const action of state.actions) {
    const tab = recordTab(state, action)
    if (tab) tabs.set(tab, menuLabel(action.name))
  }
  if (tabs.size < 2) return
  return { key: JSON.stringify([url.pathname.split('/').filter(Boolean).length, [...tabs]]), labels: [...tabs.values()] }
}

export function sharedNavigation(map: Snapshot) {
  const groups = new Map<string, { labels: string[]; pages: Screen[] }>()
  const seen = new Set<string>()
  for (const state of map.states) {
    const address = matchAddress(state.url)
    if (seen.has(address)) continue
    seen.add(address)
    const pattern = navigationPattern(state)
    if (!pattern) continue
    const group = groups.get(pattern.key) || { labels: pattern.labels, pages: [] }
    group.pages.push(state)
    groups.set(pattern.key, group)
  }
  return [...groups.values()].filter(group => group.pages.length > 1)
}

export function siblingSection(state: Screen, parent?: Screen) {
  const via = state.path.at(-1)
  const link = via && parent?.actions[via.index]
  if (!link?.href || !parent || state.omitted || state.kind === 'Dialog') return
  const url = new URL(matchAddress(state.url))
  const section = sectionOf(url)
  if (new URL(matchAddress(link.href), parent.url).href !== url.href) return
  if (!section.nested) {
    if (link.navigation || link.interactiveLink || !recordName(state)) return
    return JSON.stringify(['root', parent.id, section.variant])
  }
  return JSON.stringify([section.key, section.variant])
}

export function pageDifferences(map: Snapshot) {
  const results: { state: Screen; reference: Screen; count: number; detail: string }[] = []
  if (!map.states.some(s => s.similarTo)) return results
  const pages = new Map(map.states.map(s => [s.id, s]))
  const sections = new Map<string, Screen[]>()
  const seen = new Set<string>()
  for (const state of map.states) {
    const address = matchAddress(state.url)
    if (seen.has(address)) continue
    seen.add(address)
    const section = siblingSection(state, pages.get(state.path.at(-1)?.from || ''))
    if (!section) continue
    if (!sections.has(section)) sections.set(section, [])
    sections.get(section)!.push(state)
  }
  for (const states of sections.values()) {
    const sizes = new Map<string, number>()
    for (const state of states) {
      const id = state.similarTo || state.id
      sizes.set(id, (sizes.get(id) || 0) + 1)
    }
    const [[id, count], second] = [...sizes].sort((a, b) => b[1] - a[1])
    if (count < 3 || count === second?.[1]) continue
    const reference = pages.get(id)!
    const controls = (state: Screen) => state.actions.filter(a => !a.navigation)
    const same = (a: Action, b: Action) => a.role === b.role && a.name === b.name
    const usual = controls(reference)
    for (const state of states) {
      if ((state.similarTo || state.id) === id) continue
      const actual = controls(state)
      const extra = actual.find(a => !usual.some(b => same(a, b)))
      const missing = usual.find(a => !actual.some(b => same(a, b)))
      const changed = actual.find(a => usual.some(b => same(a, b) &&
        (a.flags !== b.flags || a.skip !== b.skip || matchAddress(a.href || '') !== matchAddress(b.href || ''))))
      const detail = extra ? 'Extra control · ' + extra.name : missing ? 'Control absent · ' + missing.name :
        changed ? 'Different control · ' + changed.name :
        state.statusHash !== reference.statusHash ? 'Different status or alert' :
        state.sampleHash !== reference.sampleHash ? 'Different page content' : ''
      if (detail) results.push({ state, reference, count, detail })
    }
  }
  return results
}

export function sameControl(a: Control, b: Control) {
  return a.role === b.role && a.name === b.name && a.context === b.context && a.flags === b.flags && a.formCase === b.formCase &&
    (a.href === b.href || !!a.href && !!b.href && matchAddress(a.href) === matchAddress(b.href))
}

export function controlLabel(state: Screen, action: Control) {
  const repeated = state.actions.some(c => c.navigation !== action.navigation && sameControl(c, action))
  if (!repeated) return actionName(action)
  return actionName(action) + (action.navigation ? ' · Navigation' : ' · Outside navigation')
}

export function stepsOf(snapshot: Snapshot, state: Screen) {
  return state.path.map(({ from, index }) =>
    snapshot.states.find(s => s.id === from)!.actions[index])
}

export function pathLabels(map: Snapshot, state: Screen) {
  return state.path.map(({ from, index }) => {
    const source = map.states.find(s => s.id === from)!
    return controlLabel(source, source.actions[index])
  })
}

function keywords(text: string) {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []
  return new Set(words.filter(word => !/^(a|an|and|for|find|from|how|i|in|is|me|my|of|on|s|show|the|to|what|where|which)$/i.test(word)))
}

export function journeyMatches(map: Snapshot, goal: string, related: string[] = []) {
  const terms = keywords(goal)
  const extra = keywords(related.join(' '))
  const paths = map.states.filter(state => state.path.length).map(state => {
    const steps = pathLabels(map, state)
    const words = keywords([...steps, titleOf(state)].join(' '))
    const direct = [...terms].filter(term => words.has(term))
    const expanded = [...extra].filter(term => !terms.has(term) && words.has(term))
    return { state, steps, direct, expanded }
  })
  const best = Math.max(0, ...paths.map(item => item.direct.length))
  return paths.filter(item => item.direct.length === best && (best || item.expanded.length))
    .sort((a, b) => b.expanded.length - a.expanded.length || a.steps.length - b.steps.length)
}

export function stoppedAt(map: Snapshot, state: Screen, target: Action) {
  const outcome = outcomeOf(target)
  if ('at' in outcome && outcome.at) {
    const { from, index } = outcome.at
    return map.states.find(s => s.id === from)?.actions[index]
  }
  if (outcome.kind !== 'ambiguous') return
  const matches = [...stepsOf(map, state), target].filter(a => a.name === outcome.control)
  return matches.length === 1 ? matches[0] : undefined
}

export function followPath(map: Snapshot, id: string, path?: Step[]): Screen {
  const target = map.states.find(s => s.id === id)
  if (!target) throw new Error('That state does not exist in this map.')
  if (path === undefined) return target
  if (!Array.isArray(path) || path.length > maxReplaySteps)
    throw new Error('Choose a path of up to ' + maxReplaySteps + ' clicks.')
  let current = map.states[0]
  for (const step of path) {
    const action = step?.from === current.id && Number.isInteger(step.index) ? current.actions[step.index] : undefined
    const outcome = action?.outcome
    if (outcome?.kind !== 'state') throw new Error('This path contains an unrecorded transition.')
    current = map.states.find(s => s.id === outcome.to)!
  }
  if (current !== target) throw new Error('This path ends at a different state.')
  return { ...target, path }
}

export function countMap(snapshot: Snapshot) {
  const counts = { transitions: 0, unchanged: 0, skipped: 0, limited: 0, ambiguous: 0, failed: 0, grouped: 0 }
  for (const state of snapshot.states) {
    counts.limited += state.omitted
    for (const action of state.actions) {
      const outcome = outcomeOf(action)
      if (outcome.kind === 'state') counts.transitions++
      else counts[outcome.kind]++
    }
  }
  return counts
}

// Only count actions with a recorded result. A path can stop before the target control.
export function interactionCoverage(map: Snapshot) {
  const views = new Map<Observation['kind'], number>()
  const actions = new Map<string, number>()
  const examples: { from: Screen; action: Action; to: Screen }[] = []
  const pages = new Map(map.states.map(s => [s.id, s]))
  let depth = 0, links = 0, controls = 0
  for (const from of map.states) {
    depth = Math.max(depth, from.path.length)
    views.set(from.kind, (views.get(from.kind) || 0) + 1)
    for (const action of from.actions) {
      const outcome = action.outcome
      if (outcome.kind !== 'state' && outcome.kind !== 'unchanged') continue
      if (action.role === 'link' && action.href) {
        links++
        continue
      }
      controls++
      actions.set(action.role, (actions.get(action.role) || 0) + 1)
      if (outcome.kind !== 'state') continue
      const to = pages.get(outcome.to)!
      const via = to.path.at(-1)
      if (via?.from === from.id && from.actions[via.index] === action) examples.push({ from, action, to })
    }
  }
  return { links, controls, depth, views, actions, examples }
}

export type ReasonGroup = {
  reason: string
  count: number
  affected: Map<Screen, Action[]>
}

export function describeAmbiguity(map: Snapshot, group: ReasonGroup) {
  const paths = [...group.affected].flatMap(([state, actions]) =>
    actions.map(target => ({ state, target, stop: stoppedAt(map, state, target) })))
  const first = paths[0].stop
  const outcome = outcomeOf(paths[0].target)
  const label = outcome.kind === 'ambiguous' ? outcome.control : group.reason
  const direct = paths.filter(p => p.stop === p.target).length
  const later = paths.filter(p => p.stop && p.stop !== p.target).length
  const navigationPair = paths.every(({ stop }) => {
    if (!stop?.href) return false
    const source = map.states.find(s => s.actions.includes(stop))!
    const copies = source.actions.filter(a => sameControl(a, stop))
    return copies.length === 2 && copies[0].navigation !== copies[1].navigation
  })
  // A matching label alone cannot establish that the same destination was reached.
  const link = first?.href && paths.every(p => p.stop?.href === first.href) ? first.href : undefined
  const reached = !link ? undefined : map.states.find(state => {
    const via = stepsOf(map, state).at(-1)
    const url = new URL(state.url)
    return via?.name === label && via.href === link && url.pathname + url.search + url.hash === link
  })
  return { label, direct, later, paths, reached, navigationPair }
}

export function groupReasons(map: Snapshot, kind: 'failed' | 'ambiguous' | 'limited' | 'skipped' | 'grouped') {
  const groups = new Map<string, ReasonGroup>()
  function add(reason: string, state: Screen, action?: Action) {
    const group = groups.get(reason) ?? { reason, count: 0, affected: new Map<Screen, Action[]>() }
    const actions = group.affected.get(state) ?? []
    if (action) actions.push(action)
    group.count += action ? 1 : state.omitted
    group.affected.set(state, actions)
    groups.set(reason, group)
  }
  for (const state of map.states) {
    for (const action of state.actions) {
      const outcome = outcomeOf(action)
      if (outcome.kind === kind) add(outcome.reason, state, action)
    }
    if (kind === 'limited' && state.omitted) add('Page inspection limit', state)
  }
  return [...groups.values()].sort((a, b) => b.count - a.count)
}
