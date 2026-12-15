import { controlLabel, matchAddress, stepsOf, type Action, type Control, type Screen, type Snapshot } from './model.ts'

export type Change = { before: Screen; after: Screen; reasons: string[]; navigation: string[] }

// Explain a query-only difference without displaying signatures or other link values.
export function linkParameterChanges(before: Control[], after: Control[]) {
  if (before.length !== after.length) return
  const keys = new Set<string>()
  let count = 0
  for (const [i, a] of before.entries()) {
    const b = after[i]
    if (a.name !== b.name || a.role !== b.role || a.context !== b.context ||
        a.flags !== b.flags || a.skip !== b.skip || a.navigation !== b.navigation || a.formCase !== b.formCase) return
    if (a.href === b.href) continue
    if (!a.href || !b.href) return
    const old = new URL(a.href, 'https://local.invalid')
    const next = new URL(b.href, 'https://local.invalid')
    if (old.origin !== next.origin || old.pathname !== next.pathname || old.hash !== next.hash) return
    const parameters = new Set([...old.searchParams.keys(), ...next.searchParams.keys()])
    for (const key of parameters) {
      if (JSON.stringify(old.searchParams.getAll(key)) !== JSON.stringify(next.searchParams.getAll(key)))
        keys.add(key)
    }
    count++
  }
  if (keys.size) return [...keys].map(k => k.slice(0, 40)).slice(0, 6).join(', ') +
    (keys.size > 6 ? ' and others' : '') + ' changed on ' + count + (count === 1 ? ' link' : ' links')
}

export function compare(before: Snapshot, after: Snapshot) {
  const { unchanged, ...changes } = compareViews(before, after)
  return { ...changes, same: unchanged.length }
}

export function compareViews(before: Snapshot, after: Snapshot) {
  const left = new Set(before.states)
  const right = new Set(after.states)
  const pairs = new Map<Screen, Screen>()
  const startA = new URL(before.url)
  const startB = new URL(after.url)
  const variantKeys = new Set([...startA.searchParams.keys(), ...startB.searchParams.keys()]
    .filter(key => startA.searchParams.get(key) !== startB.searchParams.get(key)))

  function route(url: string, map: Snapshot, exact = false) {
    const start = map === before ? startA : startB
    const link = new URL(url, start)
    for (const key of variantKeys) {
      if (link.searchParams.get(key) === start.searchParams.get(key)) link.searchParams.delete(key)
    }
    const address = link.pathname + link.search + link.hash
    return exact ? address : matchAddress(address)
  }

  const identity = (a: Action) => [a.role, a.name, a.context, a.navigation, a.formCase]
  const path = (s: Screen, map: Snapshot) => stepsOf(map, s).map(identity)
  const controls = (actions: Action[], map: Snapshot) => actions.map(a =>
    [...identity(a), a.href && route(a.href, map, true), a.flags, a.skip])
  function describeControls(old: Action[], fresh: Action[], navigation: boolean) {
    if (JSON.stringify(controls(old, before)) === JSON.stringify(controls(fresh, after))) return []
    const params = linkParameterChanges(old, fresh)
    if (params) return ['URL parameters · ' + params]
    const describe = (actions: Action[]) => actions.slice(0, 3).map(a => a.name).join(', ') +
      (actions.length > 3 ? ' and ' + (actions.length - 3) + ' more' : '')
    const added = fresh.filter(a => !old.some(b => b.name === a.name && b.role === a.role))
    const missing = old.filter(a => !fresh.some(b => b.name === a.name && b.role === a.role))
    const changes = []
    if (added.length) changes.push((navigation ? 'Added to navigation · ' : 'New controls · ') + describe(added))
    if (missing.length) changes.push((navigation ? 'Missing from navigation · ' : 'No longer shown · ') + describe(missing))
    if (!changes.length) changes.push(navigation ? 'Navigation links changed' : 'Controls or link targets changed')
    return changes
  }
  function match(key: (s: Screen, map: Snapshot) => unknown) {
    const group = (states: Set<Screen>, map: Snapshot) => {
      const groups = new Map<string, Screen[]>()
      for (const state of states) {
        const value = key(state, map)
        if (value === undefined) continue
        const k = JSON.stringify(value)
        groups.set(k, [...(groups.get(k) ?? []), state])
      }
      return groups
    }
    const old = group(left, before)
    const fresh = group(right, after)
    for (const [k, a] of old) {
      const b = fresh.get(k)
      if (a.length !== 1 || b?.length !== 1) continue
      pairs.set(a[0], b[0])
      left.delete(a[0])
      right.delete(b[0])
    }
  }

  // Only pair unambiguous states. A discovery index can point to a different screen after an edit.
  match(s => s.fingerprint)
  match((s, map) => [route(s.url, map), s.kind, s.heading, s.focus, s.background, s.contentHash])
  match((s, map) => [route(s.url, map), s.kind, s.heading, s.focus, s.background])
  match((s, map) => [route(s.url, map), s.kind, path(s, map)])
  // Like replay, use the occurrence of a repeated control only on an unchanged source.
  match((s, map) => [route(s.url, map), s.kind, s.path.map(({ from, index }) =>
    [map.states.find(source => source.id === from)!.fingerprint, index])])
  // Before textHash was recorded, an already-open sidebar made the whole page a panel.
  match((s, map) => {
    if (s.kind !== (s.textHash ? 'Page' : 'Panel')) return
    const expanded = s.actions.filter(c => c.flags?.includes('expanded=true'))
    if (!expanded.length || s.kind === 'Panel' && !expanded.some(c => c.name === s.focus)) return
    return [route(s.url, map, true), s.heading, path(s, map), expanded.map(c => [c.role, c.name, c.flags, c.href])]
  })

  const changed: Change[] = []
  const unchanged: { before: Screen; after: Screen }[] = []
  for (const [old, fresh] of pairs) {
    const reasons: string[] = []
    const navigation = describeControls(old.actions.filter(a => a.navigation), fresh.actions.filter(a => a.navigation), true)
    const contentChanged = navigation.length && old.bodyHash && fresh.bodyHash
      ? old.bodyHash !== fresh.bodyHash : old.contentHash !== fresh.contentHash
    if (old.statusHash && fresh.statusHash && old.statusHash !== fresh.statusHash)
      reasons.push('Status or alert changed')
    else if (contentChanged || old.heading !== fresh.heading || old.kind === fresh.kind && old.focus !== fresh.focus || old.background !== fresh.background)
      reasons.push('Visible content changed')
    if (old.outputHash && fresh.outputHash && old.outputHash !== fresh.outputHash)
      reasons.push('Read-only output changed')
    reasons.push(...describeControls(old.actions.filter(a => !a.navigation), fresh.actions.filter(a => !a.navigation), false))
    if (JSON.stringify(path(old, before)) !== JSON.stringify(path(fresh, after))) reasons.push('Discovery path changed')
    for (const a of old.actions) {
      if (a.outcome.kind !== 'state' && a.outcome.kind !== 'unchanged') continue
      const same = (b: Action) => b.name === a.name && b.role === a.role && b.context === a.context &&
        b.navigation === a.navigation && b.formCase === a.formCase
      const controls = old.actions.filter(same)
      const matches = fresh.actions.filter(same)
      const index = controls.indexOf(a)
      if (matches.length !== controls.length || (controls.length > 1 && old.fingerprint !== fresh.fingerprint)) continue
      const outcome = matches[index].outcome
      if (outcome.kind !== 'state' && outcome.kind !== 'unchanged') continue
      const destination = a.outcome.kind === 'state' ? a.outcome.to : old.id
      const expected = pairs.get(before.states.find(s => s.id === destination)!)
      const actual = outcome.kind === 'state' ? outcome.to : fresh.id
      if (!expected || actual !== expected.id)
        reasons.push('Different result for “' + controlLabel(old, a) + '”' + (controls.length > 1 ? ' (' + (index + 1) + ' of ' + controls.length + ')' : ''))
    }
    if (reasons.length || navigation.length) changed.push({ before: old, after: fresh, reasons, navigation })
    else unchanged.push({ before: old, after: fresh })
  }
  return { added: [...right], missing: [...left], changed, unchanged }
}

export function groupNavigation(changes: Change[]) {
  const groups = new Map<string, Change[]>()
  for (const change of changes) {
    for (const reason of change.navigation) {
      const group = groups.get(reason) ?? []
      group.push(change)
      groups.set(reason, group)
    }
  }
  return [...groups]
}
