import { createHash } from 'node:crypto'
import { bestRoute, matchAddress, menuLabel, navigationPattern, pathSection, recordTab, siblingSection, type Action, type Screen, type Snapshot, type Step } from './model.ts'
import { sensitiveAddress } from './session.ts'

type Work = {
  source: Screen
  step: Step
  action: Action
  target?: string
  section?: string
  link?: string
  backgroundLink?: string
  sample?: string
  filters?: boolean
  tab?: string
  choice?: string
  advance?: boolean
  interaction?: string
  family?: string
  revealed?: boolean
  local: string
  hint?: string
}

function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24)
}

// Keep the original URL for navigation, replay and reporting. Compare only
// permutations of distinct named parameters reached from the same screen.
function filterSet(state: Screen, parent: Screen | undefined, url: URL) {
  const via = state.path.at(-1)
  const link = via && parent?.actions[via.index]
  if (!parent || !link?.href || link.interactiveLink || state.kind !== 'Page' || state.omitted ||
      url.searchParams.size < 2 || url.hash || sensitiveAddress(url) || new URL(link.href, parent.url).href !== url.href) return
  const names = [...url.searchParams.keys()]
  if (names.some(name => !name) || names.length !== new Set(names).size) return
  return JSON.stringify([parent.id, url.pathname, url.search.slice(1).split('&').sort(), state.contentHash])
}

// Content and screenshots are always kept for each page. This describes where a
// second click may repeat work, independently of the fingerprint used by replay.
function structure(state: Screen, question?: number) {
  function destination(action: Action) {
    if (!action.href) return
    const tab = recordTab(state, action)
    return tab ? ['record', tab] : matchAddress(action.href)
  }
  return digest([state.layout, state.kind, state.focus, state.background, state.statusHash, state.outputHash, state.omitted,
    state.actions.map(a => [a.role, a.name, a.context, a.navigation, a.interactiveLink, destination(a),
      question !== undefined && a.radioGroup === question ? a.flags?.replace(/checked=(true|false)/, '') : a.flags,
      a.radioGroup, a.skip, a.formCase])])
}

export function fullPlan(map: Snapshot, unstable = new Set<Action>()) {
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
    const menu = navigationPattern(source)
    const prefix = url.pathname.replace(/\/$/, '') + '/'
    const opened = parent && via && !parent.actions[via.index].href ? parent : undefined
    const toggle = parent && via && parent.actions[via.index]
    const overlay = opened && toggle?.navigation && !toggle.inMain && toggle.flags?.includes('expanded=false') &&
      source.kind === 'Panel' && source.focus === toggle.name && source.url === opened.url &&
      source.heading === opened.heading && source.statusHash === opened.statusHash
    const filters = filterSet(source, parent, url)
    let template: string | undefined
    if ((section || filters) && !addresses.has(address)) {
      template = (filters || section) + shape + (source.sampleHash || source.contentHash)
      const representative = representatives.get(template)
      if (representative) source.similarTo = representative.id
      else representatives.set(template, source)
    }
    addresses.add(address)
    const questions = new Map<number, string>()
    const firstChoices = new Set<string>()
    choices.set(source.id, questions)
    const records: Work[] = []
    const entries: Work[] = []

    source.actions.forEach((action, index) => {
      if (action.skip || action.outcome.kind === 'skipped') return
      const href = action.href && new URL(matchAddress(action.href), source.url)
      const target = href && href.href !== address ? href.href : undefined
      const hint = href && bestRoute(routes, href.pathname)?.path
      const local = JSON.stringify([action.role, action.name, action.context, action.flags, action.formCase])
      const item: Work = { source, action, step: { from: source.id, index }, local,
        target, section: target && pathSection(target), hint }
      if (!action.href || action.role !== 'link') {
        // Vary the actions we try, without loosening identity for actual clicks.
        item.interaction = JSON.stringify([action.role, menuLabel(action.name), action.formCase])
        item.family = JSON.stringify([address, action.role, action.navigation, action.flags?.includes('expanded=false')])
        item.revealed = !!opened && !opened.actions.some(a => a.role === action.role && a.name === action.name)
      }
      // /owner/project/files/... is the same section across records with
      // matching menus. This changes order only. Each URL remains eligible.
      if (menu && href && target && href.pathname.startsWith(prefix)) {
        const child = href.pathname.slice(prefix.length).split('/')[0]
        if (child) item.section = menu.key + '/' + child
      }
      // A stepper can keep the same Next button while changing the question.
      if (via && parent && source.heading !== parent.heading && action.role === 'button' &&
          action.name === parent.actions[via.index].name) item.advance = true
      if (action.role === 'radio' || action.role === 'option') {
        const group = action.role + ':' + (action.radioGroup ?? action.optionGroup ?? '')
        if (!firstChoices.has(group)) item.advance = true
        firstChoices.add(group)
      }
      // The same URL can depend on the currently selected workspace.
      if (target && action.role === 'link' && !action.interactiveLink) {
        item.link = JSON.stringify([source.id, target, local, action.navigation, action.inMain])
        // Prefer the menu itself to re-clicking the page visible behind it.
        if (overlay && action.inMain && !action.navigation)
          item.backgroundLink = JSON.stringify([opened.id, target, local, action.navigation, action.inMain])
      }
      const tab = recordTab(source, action)
      if (tab && menu) item.tab = JSON.stringify([prefix.split('/').length, tab, menuLabel(action.name)])
      const handle = action.href?.match(/^\/([\w.-]+)\/?$/)?.[1]
      if (handle && target && action.role === 'link' && !action.navigation && !action.interactiveLink && /[\s@]/.test(action.name) &&
          action.name.toLowerCase().split(/[\s@]/).at(-1) === handle.toLowerCase()) records.push(item)
      if (target && href && !action.navigation && !action.interactiveLink && /^\/[\w.-]+\/[\w.-]+$/.test(href.pathname) &&
          action.name.replace(/\s+/g, '').toLowerCase().includes(href.pathname.slice(1).toLowerCase())) entries.push(item)
      if (template && !action.formCase && (tab ||
          !action.href && ['button', 'tab', 'disclosure', 'menuitem'].includes(action.role))) {
        item.sample = template + ':' + index
        item.filters = !!filters
      }
      if (action.radioGroup !== undefined && !action.formCase && !source.omitted) {
        // A later question can unlock a different branch depending on the earlier answers.
        const group = action.radioGroup
        if (!questions.has(group)) questions.set(group, digest([address, source.heading, structure(source, group)]))
        item.choice = questions.get(group) + ':' + index
      }
      work.push(item)
    })
    // Repeated root-level names in a directory should not crowd out new workflows.
    for (const group of [records, entries]) if (new Set(group.map(item => item.target)).size >= 3)
      for (const item of group) item.section = 'directory:' + address + ':' + (group === records ? 1 : 2)
  }

  function next(capacity: number) {
    for (const source of map.states.slice(pages.size)) register(source)
    const reached = new Map<string, Step>()
    const samples = new Map<string, { result: string; steps: Step[] }>()
    const attempted = new Map<Screen, number>()
    const sectionVisits = new Map<string, number>()
    const tried = new Set<string>()
    const triedTargets = new Set<string>()
    const interactions = new Map<string, number>()
    let balance = 0
    for (const item of work) {
      const { source, step, action, sample, link, choice } = item
      const outcome = action.outcome
      if (outcome.kind === 'limited' || outcome.kind === 'grouped') continue
      attempted.set(source, (attempted.get(source) || 0) + 1)
      balance += item.interaction ? 1 : -1
      if (item.interaction) tried.add(item.interaction)
      if (item.family) interactions.set(item.family, (interactions.get(item.family) || 0) + 1)
      tried.add(item.local)
      if (item.tab) tried.add(item.tab)
      if (item.target) triedTargets.add(item.target)
      const to = outcome.kind === 'state' ? pages.get(outcome.to) : undefined
      if (to && item.section) {
        sections.add(item.section)
        sectionVisits.set(item.section, (sectionVisits.get(item.section) || 0) + 1)
      }
      if (to && link && matchAddress(to.url) === item.target) reached.set(link, step)
      if (to && choice && choices.get(to.id)?.get(action.radioGroup!) === choices.get(source.id)?.get(action.radioGroup!) &&
          to.actions[step.index]?.flags?.includes('checked=true')) reached.set(choice, step)
      if (!sample) continue
      const tab = to && item.target === matchAddress(to.url) && recordTab(source, action)
      // Identical intermediate screens can hide a branch behind the next click.
      const result = to && (!item.target || tab) && !to.omitted && !to.actions.some(a => !a.skip && !a.navigation)
        ? JSON.stringify([to.url === source.url ? 'here' : tab || to.url, shapes.get(to.id), to.sampleHash || to.contentHash])
        : outcome.kind === 'unchanged' ? 'unchanged' : ''
      const proof = samples.get(sample) || { result, steps: [] }
      if (result !== proof.result) proof.result = ''
      proof.steps.push(step)
      samples.set(sample, proof)
    }

    const candidates: { item: Work; rank: number }[] = []
    for (const item of work) {
      const { action, source, target, link, sample, choice } = item
      if (action.outcome.kind !== 'limited' || action.outcome.at) continue
      const proof = sample && samples.get(sample)
      const previous = link ? reached.get(link) || item.backgroundLink && reached.get(item.backgroundLink)
        : choice ? reached.get(choice) : undefined
      if (previous) {
        const reason = !link ? 'Repeated choice' : previous.from === source.id ? 'Repeated link' : 'Link behind a menu'
        action.outcome = { kind: 'grouped', reason, examples: [previous] }
        continue
      }
      const required = item.filters ? 1 : 2
      if (proof && proof.result && proof.steps.length >= required) {
        action.outcome = { kind: 'grouped', reason: item.filters ? 'Reordered filters' : 'Similar pages',
          examples: proof.steps.slice(0, required) }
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
      const selfLink = action.href && !target && !action.interactiveLink
      if (unstable.has(action)) rank = 6
      else if (selfLink || target && (addresses.has(target) || triedTargets.has(target))) rank = 5
      else if (item.backgroundLink) rank = 4
      else if (action.formCase || item.hint && !knownRoutes.has(item.hint)) rank = -1
      else if (source.kind === 'Tab' && action.inMain && action.role === 'tab' && target &&
          target.split('#')[0] === matchAddress(source.url).split('#')[0] && !tried.has(item.local)) rank = -1
      else if (item.tab && tried.has(item.tab)) rank = 4
      else if (item.interaction && !tried.has(item.interaction) &&
          !action.flags?.includes('expanded=true') && !/^(close|dismiss|copy|pause|play)\b/i.test(action.name)) {
        const repeated = (interactions.get(item.family!) || 0) >= 2 && !(action.navigation && !source.path.length)
        if (action.flags?.includes('pressed=true')) rank = 4
        else if (item.revealed && (action.role === 'tab' || action.flags?.includes('pressed=false')) && !repeated) rank = -1
        else if (repeated && !item.advance) rank = 2
        else rank = item.revealed || action.flags?.includes('expanded=false') || action.role === 'tab' ? 0 : 1
      } else if (item.section) {
        const sampleMain = action.inMain && (sectionVisits.get(item.section) || 0) < 2
        rank = sampleMain || !sections.has(item.section) ? 0 : 2
      } else if (sample && !proof && !action.navigation) rank = 1
      else if (item.advance && (action.role === 'button' || !tried.has(item.local))) rank = 1
      else if (tried.has(item.local) || item.interaction && tried.has(item.interaction)) rank = proof ? 2 : 4
      else if (action.role === 'radio' || action.role === 'option') rank = 3
      else rank = 2
      candidates.push({ item, rank })
    }
    const batch: Step[] = []
    const reserved = new Set<string>()
    // Split fresh work between controls and links. One busy feed must not
    // starve the other queue. Continue with either when the other runs out.
    const entryControl = (item: Work) => !!item.interaction && !item.source.path.length
    candidates.sort((a, b) => a.rank - b.rank || Number(entryControl(b.item)) - Number(entryControl(a.item)) ||
      Number(!!b.item.tab) - Number(!!a.item.tab) ||
      Number(!!b.item.action.inMain) - Number(!!a.item.action.inMain))
    const controls = candidates.filter(c => c.item.interaction && c.rank <= 1)
    const links = candidates.filter(c => !c.item.interaction && c.rank <= 1)
    const rest = candidates.filter(c => c.rank > 1)
    let i = 0, j = 0, k = 0
    while (i < controls.length || j < links.length || k < rest.length) {
      const control = controls[i], link = links[j]
      // Prefer the first two distinct link sections to ordinary choices.
      const preferControl = !link || control && (control.rank < 0 || link.rank >= 0 && balance <= (control.rank ? -2 : 0))
      const { item, rank } = !control && !link ? rest[k++] : preferControl ? controls[i++] : links[j++]
      const count = attempted.get(item.source) || 0
      if (count >= map.scope.maxActions) continue
      const key = item.sample || (item.target ? 'path:' + (rank <= 0 ? item.section : item.target) : item.choice)
      if (key && reserved.has(key)) continue
      if (key) reserved.add(key)
      balance += item.interaction ? 1 : -1
      attempted.set(item.source, count + 1)
      batch.push(item.step)
      if (batch.length === capacity) break
    }
    return batch
  }

  return next
}
