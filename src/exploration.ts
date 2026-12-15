import { createHash } from 'node:crypto'
import { bestRoute, matchAddress, pathSection, siblingSection, type Action, type Screen, type Snapshot, type Step } from './model.ts'

type Work = {
  source: Screen
  step: Step
  action: Action
  target?: string
  section?: string
  link?: string
  sample?: string
  choice?: string
  advance?: boolean
  local: string
  hint?: string
}

function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24)
}

// Content and screenshots are always kept for each page. This describes where a
// second click may repeat work, independently of the fingerprint used by replay.
function structure(state: Screen, question?: number) {
  return digest([state.layout, state.kind, state.focus, state.background, state.statusHash, state.omitted,
    state.actions.map(a => [a.role, a.name, a.context, a.navigation, a.href && matchAddress(a.href),
      question !== undefined && a.radioGroup === question ? a.flags?.replace(/checked=(true|false)/, '') : a.flags,
      a.radioGroup, a.skip, a.formCase])])
}

export function fullPlan(map: Snapshot) {
  const pages = new Map<string, Screen>()
  const shapes = new Map<string, string>()
  const choices = new Map<string, Map<number, string>>()
  const representatives = new Map<string, Screen>()
  const addresses = new Set<string>()
  const sections = new Set<string>()
  const knownRoutes = new Set<string>()
  const work: Work[] = []
  const routes = map.source?.routes || []

  function register(source: Screen) {
    pages.set(source.id, source)
    const url = new URL(source.url)
    const address = matchAddress(url.href)
    sections.add(pathSection(address))
    const route = bestRoute(routes, url.pathname)
    if (route) knownRoutes.add(route.path)
    const shape = structure(source)
    shapes.set(source.id, shape)
    const via = source.path.at(-1)
    const parent = via && pages.get(via.from)
    const section = siblingSection(source, parent)
    let template: string | undefined
    if (section && !addresses.has(address)) {
      template = section + shape
      const representative = representatives.get(template)
      if (representative) source.similarTo = representative.id
      else representatives.set(template, source)
    }
    addresses.add(address)
    const questions = new Map<number, string>()
    const firstChoices = new Set<string>()
    choices.set(source.id, questions)

    source.actions.forEach((action, index) => {
      if (action.skip || action.outcome.kind === 'skipped') return
      const href = action.href && new URL(matchAddress(action.href), source.url)
      const target = href && href.href !== address ? href.href : undefined
      const hint = href && bestRoute(routes, href.pathname)?.path
      const local = JSON.stringify([action.role, action.name, action.context, action.flags, action.formCase])
      const item: Work = { source, action, step: { from: source.id, index }, local,
        target, section: target && pathSection(target), hint }
      // A stepper can keep the same Next button while changing the question.
      if (via && parent && source.heading !== parent.heading && action.role === 'button' &&
          action.name === parent.actions[via.index].name) item.advance = true
      if (action.role === 'radio' || action.role === 'option') {
        const group = action.role + ':' + (action.radioGroup ?? action.optionGroup ?? '')
        if (!firstChoices.has(group)) item.advance = true
        firstChoices.add(group)
      }
      if (target && action.role === 'link' && !action.interactiveLink)
        item.link = JSON.stringify([target, local, action.navigation])
      if (!action.href && !action.formCase && template && ['button', 'tab', 'disclosure', 'menuitem'].includes(action.role))
        item.sample = template + ':' + index
      if (action.radioGroup !== undefined && !action.formCase && !source.omitted) {
        // A later question can unlock a different branch depending on the earlier answers.
        const group = action.radioGroup
        if (!questions.has(group)) questions.set(group, digest([address, source.heading, structure(source, group)]))
        item.choice = questions.get(group) + ':' + index
      }
      work.push(item)
    })
  }

  function next(capacity: number) {
    for (const source of map.states.slice(pages.size)) register(source)
    const reached = new Map<string, Step>()
    const samples = new Map<string, { result: string; steps: Step[] }>()
    const attempted = new Map<Screen, number>()
    const tried = new Set<string>()
    const triedTargets = new Set<string>()
    for (const item of work) {
      const { source, step, action, sample, link, choice } = item
      const outcome = action.outcome
      if (outcome.kind === 'limited' || outcome.kind === 'grouped') continue
      attempted.set(source, (attempted.get(source) || 0) + 1)
      tried.add(item.local)
      if (item.target) triedTargets.add(item.target)
      const to = outcome.kind === 'state' ? pages.get(outcome.to) : undefined
      if (to && link && matchAddress(to.url) === item.target) reached.set(link, step)
      if (to && choice && choices.get(to.id)?.get(action.radioGroup!) === choices.get(source.id)?.get(action.radioGroup!) &&
          to.actions[step.index]?.flags?.includes('checked=true')) reached.set(choice, step)
      if (!sample) continue
      const result = to && !to.omitted
        ? JSON.stringify([to.url === source.url ? 'here' : to.url, shapes.get(to.id), to.contentHash])
        : outcome.kind === 'unchanged' ? 'unchanged' : ''
      const proof = samples.get(sample) || { result, steps: [] }
      if (result !== proof.result) proof.result = ''
      proof.steps.push(step)
      samples.set(sample, proof)
    }

    const candidates: { item: Work; rank: number }[] = []
    for (const item of work) {
      const { action, source, target, link, sample, choice } = item
      if (action.outcome.kind !== 'limited') continue
      const proof = sample && samples.get(sample)
      const previous = link ? reached.get(link) : choice ? reached.get(choice) : undefined
      if (previous) {
        action.outcome = { kind: 'grouped', reason: link ? 'Repeated link' : 'Repeated choice', examples: [previous] }
        continue
      }
      if (proof && proof.result && proof.steps.length >= 2) {
        action.outcome = { kind: 'grouped', reason: 'Similar pages', examples: proof.steps.slice(0, 2) }
        continue
      }
      const reason = source.path.length >= map.scope.maxDepth ? 'Depth limit' :
        (attempted.get(source) || 0) >= map.scope.maxActions ? 'Control limit' : ''
      if (reason) {
        action.outcome = { kind: 'limited', reason }
        continue
      }
      // First sample each section, then favor newly exposed controls over a
      // long run of siblings or permutations of an already explored choice.
      let rank = 0
      if (target && (addresses.has(target) || triedTargets.has(target))) rank = 5
      else if (action.formCase || item.hint && !knownRoutes.has(item.hint)) rank = -1
      else if (target) rank = sections.has(item.section!) ? 2 : 0
      else if (sample && !proof && !action.navigation) rank = 1
      else if (item.advance && (action.role === 'button' || !tried.has(item.local))) rank = 1
      else if (tried.has(item.local)) rank = proof ? 2 : 4
      else if (action.role === 'radio' || action.role === 'option') rank = 3
      else rank = action.navigation ? 2 : 1
      candidates.push({ item, rank })
    }
    const batch: Step[] = []
    const reserved = new Set<string>()
    for (const { item, rank } of candidates.sort((a, b) => a.rank - b.rank)) {
      const count = attempted.get(item.source) || 0
      if (count >= map.scope.maxActions) continue
      const key = item.target ? 'path:' + (rank <= 0 ? item.section : item.target) : item.sample || item.choice
      if (key && reserved.has(key)) continue
      if (key) reserved.add(key)
      attempted.set(item.source, count + 1)
      batch.push(item.step)
      if (batch.length === capacity) break
    }
    return batch
  }

  return next
}
