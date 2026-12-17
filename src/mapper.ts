import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { AmbiguousClick, sampleHash, UnavailableStep } from './observe.ts'
import { formSummary, parseForms } from './forms.ts'
import { AssetCache, BrowserVerification, RateLimitError, readableError, runBrowser, walk, type BrowserOptions, type Visit } from './browser.ts'
import { linkParameterChanges } from './compare.ts'
import { checkStartAddress, SessionError } from './session.ts'
import { fullPlan } from './exploration.ts'
import { actionName, bestRoute, controlLabel, defaults, fullDefaults, fullLimits, hostedHours, hostedStates, limits, matchAddress, minimumInterval, pathLabels, routeCoverage, sameControl, stepsOf, suggestedInterval, titleOf, type Control, type MapInput, type Screen, type Snapshot, type Scope, type Step, type Replay } from './model.ts'

export function parseUrl(raw: string) {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error('Enter a full URL including http:// or https://.')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 4096)
    throw new Error('Use an HTTP or HTTPS URL without embedded credentials.')
  return url
}

export function parseScope(input: Partial<Scope> = {}, hosted = false) {
  const full = input.exploration === 'full'
  const scope = { ...full ? fullDefaults : defaults }
  if (hosted && full) scope.maxStates = hostedStates
  for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
    const [min, upper] = (full ? fullLimits : limits)[key]
    const max = hosted && full && key === 'maxStates' ? hostedStates : upper
    const value = input[key] ?? scope[key]
    if (!Number.isInteger(value) || value < min || value > max)
      throw new Error(key + ' must be a whole number from ' + min + ' to ' + max + '.')
    scope[key] = value
  }
  if (input.viewport && !['desktop', 'mobile'].includes(input.viewport)) throw new Error('Choose desktop or mobile.')
  scope.viewport = input.viewport || defaults.viewport
  if (input.exploration !== undefined && !['full', 'focused', 'all'].includes(input.exploration))
    throw new Error('Choose full, focused or all for exploration.')
  scope.exploration = input.exploration ?? defaults.exploration
  if (input.appPostPaths !== undefined) {
    const paths = input.appPostPaths
    if (!Array.isArray(paths) || paths.length > 20 || paths.some(path => typeof path !== 'string' || path.length > 256 ||
        !/^\/[\w.-]+(?:\/[\w.-]+)*\/?$/.test(path) || path.split('/').some(part => part === '.' || part === '..')))
      throw new Error('Use up to 20 exact POST paths such as /api/search. Omit hosts, wildcards, and query strings.')
    if (paths.length) scope.appPostPaths = [...new Set(paths)]
  }
  return scope
}

export function newMap(input: MapInput, previous?: Snapshot, hosted = false): Snapshot {
  const url = parseUrl(input.url)
  const scope = parseScope({ ...input.scope, pathIntervalSeconds: input.scope?.pathIntervalSeconds ?? suggestedInterval(url, previous) }, hosted)
  scope.pathIntervalSeconds = Math.max(minimumInterval(url), scope.pathIntervalSeconds)
  return {
    version: 1, project: previous?.project ?? randomUUID().slice(0, 12), previous: previous?.id,
    id: randomUUID().slice(0, 12), createdAt: new Date().toISOString(),
    name: input.name?.trim().slice(0, 80) || url.host, url: url.href,
    scope, states: [], durationMs: 0, requestsBlocked: 0,
    ...hosted && scope.exploration === 'full' && { background: true },
    ...previous?.source && { source: { ...previous.source, reused: true } },
  }
}

export type MappingOptions = BrowserOptions & {
  saveImage: (id: string, bytes: Buffer) => Promise<void>
  progress?: (message: string, done: number, total: number) => void
  pause?: () => boolean
  background?: { yieldBrowser: () => boolean; checkSpace: () => Promise<void> }
  checkpoint?: (map: Snapshot) => Promise<void>
  review?: (state: Screen, choices: number[]) => Promise<{ selected: number[]; finish: boolean }>
}

type Candidate = Omit<Visit, 'step'>

export class ChangedWhilePaused extends Error {}

function checkSavedView(state: Screen, live: Visit['live']) {
  if (live.key === state.scanKey && live.layout === state.layout) return
  const name = state.path.length ? state.id.toUpperCase() : 'The start page'
  throw new ChangedWhilePaused(name + ' has changed since this scan. Refresh the map to capture a new version.')
}

function navigationKey(control: Control) {
  if (control.navigation && control.href && control.role === 'link')
    return JSON.stringify([matchAddress(control.href), control.name, control.context, control.flags])
}

function postCases(map: Snapshot) {
  return new Set(map.formPlan?.cases.filter(t => t.method === 'POST').map(t => t.name))
}

// Plan in a separate list. A recorded step always indexes the original DOM order.
function plan(map: Snapshot, state: Screen, navigation: Set<string>, usedPosts: Set<string>) {
  const { maxActions, maxDepth, exploration } = map.scope
  const eligible = state.actions.flatMap((action, index) => action.skip ? [] : [{ action, index }])
  const focused = exploration === 'focused'
  const posts = postCases(map)
  const last = state.path.length && stepsOf(map, state).at(-1)?.formCase
  if (last && posts.has(last)) {
    for (const { action } of eligible) action.outcome = { kind: 'skipped', reason: 'End of local POST case' }
    return []
  }
  const groups = new Map<number, number>()
  for (const { action } of eligible) {
    const key = action.optionGroup
    if (key !== undefined) groups.set(key, (groups.get(key) || 0) + 1)
  }
  const sampled = new Set<number>()
  const seenLinks = new Set<string>()
  const prioritize = focused && eligible.length > maxActions
  const routes = prioritize ? routeCoverage(map) : []
  const visited = new Set(map.states.map(s => matchAddress(s.url)))
  const crowded = eligible.length > maxActions || eligible.filter(({ action }) => navigationKey(action)).length >= 4
  const choices = eligible.flatMap(({ action, index }) => {
    if (action.formCase && usedPosts.has(action.formCase)) {
      action.outcome = { kind: 'skipped', reason: 'Local POST case already attempted' }
      return []
    }
    const key = action.optionGroup
    const link = action.href && matchAddress(action.href)
    const shared = navigationKey(action)
    if (focused && key !== undefined && groups.get(key)! >= 6) {
      if (sampled.has(key)) {
        action.outcome = { kind: 'grouped', reason: 'Large option list' }
        return []
      }
      sampled.add(key)
    }
    if (focused && crowded && shared && navigation.has(shared)) {
      action.outcome = { kind: 'grouped', reason: 'Repeated navigation' }
      return []
    }
    let rank = 0
    if (prioritize) {
      const destination = link && new URL(link, state.url)
      const hint = destination && routes.length ? bestRoute(routes, destination.pathname) : undefined
      if (link && seenLinks.has(link)) rank = 3
      else if (destination && visited.has(destination.href)) rank = 2
      else if (hint && !hint.reached) rank = -1
      else if (action.navigation && state.path.length) rank = 1
    }
    if (link) seenLinks.add(link)
    return [{ index, rank: action.formCase ? -2 : rank }]
  })
  const steps: Step[] = []
  for (const { index } of choices.sort((a, b) => a.rank - b.rank)) {
    const reason = state.path.length >= maxDepth ? 'Depth limit' : !map.guided && steps.length >= maxActions ? 'Control limit' : ''
    if (reason) state.actions[index].outcome = { kind: 'limited', reason }
    else {
      const test = state.actions[index].formCase
      if (test && posts.has(test)) usedPosts.add(test)
      steps.push({ from: state.id, index })
    }
  }
  return steps
}

function distinguish(map: Snapshot, group: Screen[], title: string) {
  const labels = new Set<string>()
  // When the last click is the same, label identical views by the earlier decision.
  const fork = group.every(state => state.fingerprint === group[0].fingerprint)
    ? group[0].path.findIndex((step, i) => group.some(state => state.path[i]?.index !== step.index)) : -1
  const selected = group.map(state => state.actions.filter(a => a.flags?.match(/(pressed|checked|selected)=true/) && a.name !== state.focus)
    .map(a => a.name).join(', '))
  const varies = new Set(selected).size > 1
  for (const [i, state] of group.entries()) {
    const parent = state.kind === 'Dialog' && map.states.find(s => s.id === state.path.at(-1)?.from)
    const context = state.background || (varies && selected[i]) || (parent && titleOf(parent))
    const via = stepsOf(map, state).at(fork)
    let label = [title, context].filter(Boolean).join(' · ')
    if (via && via.name !== label && (!context || labels.has(label))) label += ' · ' + actionName(via)
    if (labels.has(label)) label += ' · ' + state.id.toUpperCase()
    state.label = label
    labels.add(label)
  }
}

// Two choices may lead through the same visible steps before their outcomes diverge.
// Keep that history while there is still an action to try. Navigation and toggles
// that remain on screen can converge, as can returns to a state on the current path.
function separateJourney(map: Snapshot, state: Screen, path: Step[]) {
  const fork = state.path.findIndex((step, i) => path[i] && step.index !== path[i].index)
  if (fork < 0 || !state.actions.some(a => !a.skip && !a.navigation)) return false
  const source = map.states.find(s => s.id === state.path[fork].from)!
  const a = source.actions[state.path[fork].index]
  const b = source.actions[path[fork].index]
  if (a.navigation || b.navigation || a.role === 'tab' || b.role === 'tab') return false
  if (a.href && b.href && !a.interactiveLink && !b.interactiveLink) {
    // A direct link and a detour through another article can reach the same page.
    const direct = (href: string) => new URL(matchAddress(href), source.url).href === matchAddress(state.url)
    if (a.href === b.href || direct(a.href) || direct(b.href)) return false
  }
  const retained = (choice: Control) => state.actions.some(c =>
    c.role === choice.role && c.name === choice.name && c.href === choice.href && c.context === choice.context)
  return !(retained(a) && retained(b))
}

export async function discover(map: Snapshot, options: MappingOptions) {
  const full = map.scope.exploration === 'full'
  const resuming = !!map.states.length
  if (full && options.review) throw new Error('Use quick or all controls for guided exploration.')
  if (full && options.allowLocalPosts) throw new Error('Use quick or all controls for local POST tests.')
  const resumable = full && !options.storageState && !options.signIn && !options.forms && !map.authenticated && !map.guided && !map.formPlan
  if (resuming && (!map.resumable || !resumable)) throw new Error('Only a paused public full scan can be resumed.')
  if (resuming && map.rateLimit && map.rateLimit.retryAt > Date.now())
    throw new Error('HTTP 429 · Wait until ' + new Date(map.rateLimit.retryAt).toLocaleString() + ' to resume.')
  if (options.signIn || options.storageState) checkStartAddress(map.url)
  if (options.signIn) options = { ...options, ...await options.signIn() }
  if (options.review) map.guided = true
  if (options.forms !== undefined) {
    const forms = parseForms(options.forms, map.url, options.allowLocalPosts)
    map.formPlan = formSummary(forms)
    options = { ...options, forms }
  }
  const start = Date.now()
  let reviewTime = 0
  // Legacy hosted maps stored a per-run limit. An explicit resume upgrades it to a map-wide budget.
  if (options.background && !map.background) {
    map.background = true
    map.scope.maxStates = hostedStates
  }
  const maxStates = (map.background ? 0 : map.states.length) + map.scope.maxStates
  const traffic: NonNullable<Snapshot['traffic']> = map.traffic ??= { starts: 0, requests: 0, reused: 0 }
  let nextStart = 0
  const seen = new Map<string, Screen[]>()
  function remember(key: string, state: Screen) {
    const matches = seen.get(key) || []
    matches.push(state)
    seen.set(key, matches)
  }
  function knownView(key: string, path: Step[]) {
    const matches = seen.get(key)
    if (!matches) return
    return matches.find(state => path.some(step => step.from === state.id)) ??
      matches.find(state => !separateJourney(map, state, path))
  }
  const names = new Map<string, Screen[]>()
  function rememberTitle(state: Screen) {
    const title = titleOf(state)
    const group = names.get(title) || []
    group.push(state)
    names.set(title, group)
    if (group.length > 1) distinguish(map, group, title)
  }
  const queue: Step[] = []
  const pending: Screen[] = []
  const navigation = new Set<string>()
  const usedPosts = new Set<string>()
  const unstable = new Set<Screen['actions'][number]>()
  const select = full && fullPlan(map, unstable)
  if (resuming) {
    if (map.rateLimit) map.scope.pathIntervalSeconds = suggestedInterval(new URL(map.url), map)
    delete map.stopReason
    delete map.resumable
    delete map.rateLimit
    map.resumedAt = new Date().toISOString()
    for (const state of map.states) {
      remember(state.scanKey!, state)
      rememberTitle(state)
      for (const action of state.actions) {
        if (action.outcome.kind === 'limited' && !(map.background && action.outcome.at))
          action.outcome = { kind: 'limited', reason: 'Pending exploration' }
      }
    }
  }
  const { pathIntervalSeconds } = map.scope
  // Learn which words vary across fresh visits to the exact same path. Never persist the page text.
  const samples = new Map<Screen, { words: string[]; shape: string; images: string; variable: Set<number> }>()
  const browserOptions: BrowserOptions = {
    ...options, traffic, onBlocked: () => { map.requestsBlocked++ },
    assets: pathIntervalSeconds && !options.storageState ? new AssetCache() : undefined,
    onStart() {
      traffic.starts++
      nextStart = Date.now() + pathIntervalSeconds * 1000
    },
    onRateLimit(limit) {
      if (!map.rateLimit || limit.retryAt > map.rateLimit.retryAt) map.rateLimit = limit
      options.onRateLimit?.(limit)
    },
    onRevisit(source: Screen, live: Visit['live']) {
      const sample = samples.get(source)
      if (resuming && !sample) checkSavedView(source, live)
      if (full) {
        const changed = source.contextHash !== live.observation.contextHash
        const links = new Set(live.actions.map(a => a.href && matchAddress(a.href)))
        for (const action of source.actions) {
          if (action.outcome.kind !== 'limited') continue
          if (changed || action.href && !action.interactiveLink && !links.has(matchAddress(action.href))) unstable.add(action)
          else unstable.delete(action)
        }
      }
      if (!sample || live.shape !== sample.shape || source.contentHash === live.observation.contentHash) return
      source.variable = true
      const words = live.text.split(' ')
      if (words.length === sample.words.length) {
        const counter = /^(visitors?|views?|online|viewers?|watching|visits?):?$/i
        words.forEach((word, i) => {
          if (word !== sample.words[i] && /^\d+$/.test(word) && /^\d+$/.test(sample.words[i]) &&
              (counter.test(words[i - 1]) || counter.test(words[i + 1]))) sample.variable.add(i)
        })
      }
    },
  }
  async function addState({ live, image }: Candidate, path: Step[]) {
    const { observation, actions, omitted } = live
    const known = knownView(live.key, path)
    if (known) return known
    for (const [screen, sample] of samples) {
      if (!sample.variable.size || live.shape !== sample.shape ||
          sample.images !== JSON.stringify(live.images)) continue
      const words = live.text.split(' ')
      if (words.length === sample.words.length && words.every((w, i) => w === sample.words[i] || sample.variable.has(i) && /^\d+$/.test(w)) &&
          !separateJourney(map, screen, path)) {
        remember(live.key, screen)
        return screen
      }
    }
    if (map.states.length >= maxStates || !image) return
    const id = 's' + (map.states.length + 1)
    const from = path.at(-1)?.from
    const parent = from ? map.states.find(s => s.id === from) : undefined
    const state: Screen = {
      ...observation, id, path, omitted,
      ...full && { scanKey: live.key, layout: live.layout, sampleHash: sampleHash(live, parent) },
      actions: actions.map(control => {
        if (control.skip) return { ...control, outcome: { kind: 'skipped', reason: control.skip } }
        return { ...control, outcome: { kind: 'limited', reason: 'Pending exploration' } }
      }),
    }
    await options.saveImage(id, image)
    if (options.storageState) map.authenticated = true
    samples.set(state, { words: live.text.split(' '), shape: live.shape, images: JSON.stringify(live.images), variable: new Set() })
    remember(live.key, state)
    map.states.push(state)
    if (!full) pending.push(state)
    rememberTitle(state)
    return state
  }

  let done = 0
  const attemptLimit = Math.min(500, map.scope.maxStates * 10)
  const sourceOf = (step: Step) => map.states.find(s => s.id === step.from)!
  const pathTo = (step?: Step) => step ? sourceOf(step).path.concat(step) : []
  function stopReason() {
    if (map.stopReason) return map.stopReason
    if (map.rateLimit) return map.rateLimit.source === 'Start page' ? 'Start page rate limit' : 'Site rate limit'
    if (resumable && options.pause?.()) return 'Paused'
    if (map.states.length >= maxStates) return 'State limit'
    if (map.background && map.durationMs + Math.max(nextStart, Date.now()) - start >= hostedHours * 3_600_000) return 'Scan time budget'
    if (done && options.background?.yieldBrowser()) return 'Waiting for browser'
    if (done >= attemptLimit) return 'Exploration limit'
    if (Math.max(nextStart, Date.now()) - start - reviewTime >= (full ? 900_000 : 300_000)) return 'Time limit'
  }

  const capacity = () => Math.min(pathIntervalSeconds || options.storageState || options.review ? 1 : 3,
    attemptLimit - done, maxStates - map.states.length)

  async function schedule() {
    if (select) {
      if (!queue.length) queue.push(...select(Math.max(1, capacity())))
      return queue.length
    }
    // Plan at the front of the queue, once earlier paths have proved which links they reached.
    while (!queue.length && pending.length) {
      const state = pending.shift()!
      const steps = plan(map, state, navigation, usedPosts)
      if (!options.review || !steps.length || stopReason()) {
        queue.push(...steps)
        continue
      }
      const paused = Date.now()
      const { selected, finish } = await options.review(state, steps.map(step => step.index))
      reviewTime += Date.now() - paused
      options.signal?.throwIfAborted()
      const approved = new Set(selected)
      if (approved.size > map.scope.maxActions || selected.some(index => !steps.some(step => step.index === index)))
        throw new Error('Choose only the available controls within the limit for this state.')
      if (finish) {
        map.stopReason = 'Finished during review'
        for (const other of pending.splice(0)) steps.push(...plan(map, other, navigation, usedPosts))
      }
      for (const step of steps) {
        if (!finish && approved.has(step.index)) queue.push(step)
        else sourceOf(step).actions[step.index].outcome = { kind: 'skipped', reason: 'Not selected during review' }
      }
    }
    return queue.length
  }

  async function record(step: Step | undefined, candidate: Candidate) {
    if (step && candidate.sameView) {
      sourceOf(step).actions[step.index].outcome = { kind: 'unchanged', reason: 'No visible state change' }
      done++
      return
    }
    const state = await addState(candidate, pathTo(step))
    if (!step) return state
    const source = sourceOf(step)
    const action = source.actions[step.index]
    if (!state) {
      action.outcome = { kind: 'limited', reason: 'State limit' }
      map.stopReason = 'State limit'
    } else {
      action.outcome = state === source ? { kind: 'unchanged', reason: 'No visible state change' } : { kind: 'state', to: state.id }
      const shared = navigationKey(action)
      if (shared && matchAddress(state.url) === new URL(matchAddress(action.href!), source.url).href) navigation.add(shared)
    }
    done++
    return state
  }

  await runBrowser(browserOptions, async browser => {
    async function visit(step: Step | undefined, serial: boolean) {
      let result: Candidate | undefined
      try {
        await walk(browser, map, pathTo(step), { ...browserOptions, needsImage: key => !knownView(key, pathTo(step)) }, async candidate => {
          if (!serial) {
            result = candidate
            return
          }
          const completed = step
          step = undefined
          const priorCount = map.states.length
          const state = await record(completed, candidate)
          // Continue only from a newly captured view. Siblings get a clean context.
          if (options.review || !state || queue.length || stopReason() || map.states.length === priorCount) return
          if (select) {
            if (!completed || !resumable || !state.actions.some(a => a.outcome.kind === 'limited')) return
          } else if (map.scope.exploration !== 'focused' || pending.length !== 1 || pending[0] !== state) return
          if (await schedule() !== 1 || queue[0].from !== state.id) return
          step = queue.shift()!
          traffic.continued = (traffic.continued || 0) + 1
          options.progress?.('Continuing ' + titleOf(state) + ' → ' + controlLabel(state, state.actions[step.index]), done, done + 1)
          return step
        })
        return result
      } catch (error) {
        options.signal?.throwIfAborted()
        if (!step || error instanceof SessionError || error instanceof ChangedWhilePaused) throw error
        if (error instanceof BrowserVerification) map.stopReason = 'Site verification check'
        const at = error instanceof UnavailableStep ? error.at : error instanceof AmbiguousClick ? error.outcome.at : undefined
        // A moving feed can remove one entry used by hundreds of later steps.
        // Retain its original capture and defer only paths that need that exact click.
        if (full && at && at.from !== step.from) {
          for (const state of map.states) {
            if (!state.path.some(s => s.from === at.from && s.index === at.index)) continue
            for (const action of state.actions) {
              if (action.outcome.kind === 'limited' && action.outcome.reason === 'Pending exploration')
                action.outcome = { kind: 'limited', reason: 'Earlier step unavailable', at }
            }
          }
        }
        sourceOf(step).actions[step.index].outcome = resumable && error instanceof RateLimitError
          ? { kind: 'limited', reason: 'Site rate limit' } : error instanceof AmbiguousClick ? error.outcome :
          { kind: 'failed', reason: error instanceof RateLimitError ? error.reason : readableError(error), at }
        done++
      }
    }

    if (resuming) {
      options.progress?.('Checking the saved start page', 0, 0)
      await walk(browser, map, [], browserOptions, async ({ live }) => checkSavedView(map.states[0], live))
    } else {
      options.progress?.('Opening the start page', 0, 0)
      await visit(undefined, true)
    }
    let checkpoint = -10
    while (await schedule()) {
      options.signal?.throwIfAborted()
      if (resumable && options.checkpoint && done - checkpoint >= 10) {
        await options.checkpoint({ ...map, durationMs: map.durationMs + Date.now() - start, resumable: true, stopReason: 'Interrupted' })
        checkpoint = done
      }
      if (select && nextStart > Date.now() && !stopReason()) {
        options.progress?.('Spacing out visits · ' + pathIntervalSeconds + 's between path starts', done, done + queue.length)
        while (nextStart > Date.now() && !stopReason())
          await delay(Math.min(250, nextStart - Date.now()), undefined, { signal: options.signal })
      }
      const reason = stopReason()
      if (reason) {
        map.stopReason = reason
        if (full) {
          if (resumable && reason !== 'Site verification check' && !(map.background && (reason === 'State limit' || reason === 'Scan time budget')))
            map.resumable = true
          for (const state of map.states) for (const { outcome } of state.actions)
            if (outcome.kind === 'limited' && outcome.reason === 'Pending exploration') outcome.reason = reason
        } else {
          for (const state of pending) queue.push(...plan(map, state, navigation, usedPosts))
          for (const step of queue) sourceOf(step).actions[step.index].outcome = { kind: 'limited', reason }
        }
        break
      }
      const next = queue[0]
      const current = sourceOf(next)
      const wait = nextStart - Date.now()
      if (wait > 0) {
        options.progress?.('Spacing out visits · ' + pathIntervalSeconds + 's between path starts', done, done + queue.length)
        await delay(wait, undefined, { signal: options.signal })
      }
      options.progress?.('Exploring ' + titleOf(current) + ' → ' + controlLabel(current, current.actions[next.index]), done, done + queue.length)
      const batch = queue.splice(0, capacity())
      const results = await Promise.all(batch.map(step => visit(step, batch.length === 1)))
      for (const [i, candidate] of results.entries()) {
        if (candidate) await record(batch[i], candidate)
      }
    }
    options.progress?.('Saving map', done, done)
  })
  map.durationMs += Date.now() - start - reviewTime
  return map
}

function replayDifference(expected: Screen, live: Visit['live']) {
  const actual = live.observation
  if (actual.url !== expected.url) return 'Page address changed'
  if (actual.statusHash !== expected.statusHash) return 'Status or alert changed'
  if (actual.kind !== expected.kind || actual.focus !== expected.focus || actual.background !== expected.background)
    return 'Active view changed'
  if (actual.heading !== expected.heading) return 'Page heading changed'
  if (live.actions.length !== expected.actions.length) {
    const before = expected.actions.filter(a => !a.skip)
    const after = live.actions.filter(a => !a.skip)
    const same = before.length === after.length && before.every((a, i) =>
      sameControl(a, after[i]) && a.href === after[i].href && a.navigation === after[i].navigation)
    return 'Control count changed from ' + expected.actions.length + ' to ' + live.actions.length +
      (same ? ' · Eligible controls matched' : '')
  }
  const params = linkParameterChanges(expected.actions, live.actions)
  if (params) return 'URL parameters · ' + params
  if (actual.structureHash !== expected.structureHash) return 'Controls or link targets changed'
  if (expected.outputHash && expected.outputHash !== actual.outputHash) return 'Read-only output changed'
  if (actual.contentHash !== expected.contentHash && actual.textHash === expected.textHash)
    return 'Image sources or descriptions changed'
  return 'Visible content changed'
}

export async function replay(map: Snapshot, state: Screen, options: BrowserOptions & {
  progress?: (label: string, step: number) => void
} = {}) {
  if (!map.authenticated && map.scope.appPostPaths?.length && (options.storageState || options.signIn))
    throw new Error('Refresh with a test session to approve POST paths for a signed-in replay.')
  if (options.signIn || options.storageState) checkStartAddress(map.url)
  if (options.signIn) options = { ...options, ...await options.signIn() }
  if (map.authenticated && !options.storageState) throw new Error('Replay this map in the CLI with --storage-state.')
  if (map.formPlan || options.forms) {
    const forms = options.forms && parseForms(options.forms, map.url, options.allowLocalPosts)
    if (!forms || formSummary(forms).digest !== map.formPlan?.digest)
      throw new Error('Replay needs the same --forms file used to create this map.')
    const posts = postCases(map)
    if (stepsOf(map, state).slice(0, -1).some(a => a.formCase && posts.has(a.formCase)))
      throw new Error('A local POST case must be the last step in a replay.')
    options = { ...options, forms }
  }
  const labels = ['Open start page', ...pathLabels(map, state)]
  const trace: Replay = { state: state.id, recordedAt: new Date().toISOString(), steps: [] }
  await runBrowser(options, async browser => {
    try {
      await walk(browser, map, state.path, options, async ({ image, live, step }) => {
        const expected = step === state.path.length ? state : map.states.find(s => s.id === state.path[step].from)!
        const actual = live.observation
        // Older captures can only be checked against the original page fingerprint.
        const match = expected.fingerprint === (expected.outputHash ? actual.fingerprint : live.pageFingerprint)
        const difference = match ? undefined : replayDifference(expected, live)
        trace.steps.push({
          label: labels[step], url: actual.url, match, difference,
          image: image!.toString('base64'),
        })
        options.progress?.(labels[step], step + 1)
      }, true)
    } catch (error) {
      options.signal?.throwIfAborted()
      if (error instanceof SessionError) throw error
      trace.error = readableError(error)
    }
  })
  return trace
}
