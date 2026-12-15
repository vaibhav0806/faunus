import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { countMap, describeAmbiguity, followPath, groupReasons, interactionCoverage, pageDifferences, pathInventory, routeCoverage, sharedNavigation, stepsOf, titleOf, type Scope, type Screen } from '../src/model.ts'
import { discover, newMap, replay } from '../src/mapper.ts'
import { githubRead, retryWindow } from '../src/browser.ts'
import { parseForms } from '../src/forms.ts'
import { sourceRoutes } from '../src/routes.ts'
import { compare, compareViews, groupNavigation } from '../src/compare.ts'
import { readArchive, type Archive } from '../web/archive.ts'

const challenge = await readFile(new URL('fixtures/challenge.html', import.meta.url))

async function fixture(t: TestContext, content: string | Buffer | ((url: string, method: string) => string)) {
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html')
    res.end(typeof content === 'function' ? content(req.url!, req.method!) : content)
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  return 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/'
}

const scan = (url: string, scope: Partial<Scope> = {}) =>
  discover(newMap({ url, scope: { waitMs: 60, ...scope } }), { saveImage: async () => {} })

function destination(state: Screen, name: string) {
  const action = state.actions.find(a => a.name === name)!
  assert.equal(action.outcome.kind, 'state')
  return action.outcome.to
}

test('the bundled map opens with screenshots, and malformed evidence cannot redirect or break a path', async () => {
  const raw = await readFile(new URL('../faunus/public/examples/github.json', import.meta.url), 'utf8')
  const { map } = readArchive(JSON.parse(raw))
  assert.equal(map.guided, true)
  assert.ok(map.states.length > 1)
  assert.equal(countMap(map).failed, 0)
  const update = await readFile(new URL('../faunus/public/examples/github-update.json', import.meta.url), 'utf8')
  const { map: newer } = readArchive(JSON.parse(update))
  assert.equal(newer.previous, map.id)
  assert.equal(newer.project, map.project)
  assert.equal(countMap(newer).failed, 0)
  assert.ok(compareViews(map, newer).changed.some(pair => pair.after.heading === 'guide.md'))
  assert.throws(() => readArchive(map))
  function reject(edit: (archive: Archive) => void) {
    const archive = JSON.parse(raw)
    edit(archive)
    assert.throws(() => readArchive(archive), /with screenshots/)
  }
  reject(a => { delete a.images.s2 })
  reject(a => { a.images.s1 = 'https://example.org/track.jpg' })
  reject(a => { a.map.states[1].path[0].index = -1 })
  reject(a => { a.map.states[1].url = 'file:///index.html' })
  reject(a => { a.map.states[0].actions[0].outcome = { kind: 'state', to: 's9999' } })
  reject(a => { a.map.scope.appPostPaths = [42] as unknown as string[] })
  reject(a => { a.map.traffic = { starts: 1, requests: 1, reused: 0,
    appPosts: [{ operation: 'Test', status: -1, count: 1 }] } })
  reject(a => { a.map.states[1].actions[0].outcome = { kind: 'grouped', reason: 'Duplicate', examples: [{ from: 's99', index: 2 }] } })
})

test('the hosted GitHub recording shows data requests and keeps older sidebar captures comparable', async () => {
  const example = async (name: string) => readArchive(JSON.parse(await readFile(
    new URL('../faunus/public/examples/' + name + '.json', import.meta.url), 'utf8'))).map
  const before = await example('github-update')
  const after = await example('github-1121242')
  assert.equal(after.previous, before.id)
  assert.equal(after.project, before.project)
  assert.equal(after.id, 'ef3404cf-812')
  assert.equal(after.guided, true)
  assert.ok(!after.authenticated)
  assert.equal(countMap(after).failed, 0)
  assert.deepEqual(after.traffic?.appPosts, [
    { operation: 'GitHub file tree', status: 200, count: 2 },
    { operation: 'GitHub clone preference', status: 'blocked', count: 1 },
  ])
  const { links, controls, examples } = interactionCoverage(after)
  assert.deepEqual([links, controls], [5, 4])
  assert.ok(examples.some(e => e.to.id === 's9' && e.action.name === 'Clone with GitHub CLI' && e.to.outputHash))
  for (const [first, second] of [[before, after], [after, before]]) {
    const diff = compareViews(first, second)
    assert.deepEqual(diff.added, [])
    assert.deepEqual(diff.missing, [])
    assert.ok(diff.unchanged.some(pair => pair.after.heading === 'Issues'))
    assert.ok(diff.changed.some(pair => pair.after.heading === 'guide.md'))
    assert.ok(!diff.changed.flatMap(pair => pair.reasons).some(reason => reason.startsWith('Different result')))
  }
  const directory = after.states.find(s => s.heading === 'docs')!
  directory.actions.find(a => a.name === 'docs' && a.flags?.includes('expanded=true'))!.flags = 'expanded=false'
  assert.ok(compareViews(before, after).added.includes(directory))
})

test('discovers five states on one URL, records cycles, and replays a panel from scratch', async t => {
  const url = await fixture(t, challenge)
  const images = new Map<string, Buffer>()
  const map = await discover(newMap({ url, scope: { waitMs: 75 } }), {
    saveImage: async (id, data) => { images.set(id, data) },
  })
  assert.equal(map.states.length, 5, JSON.stringify(map.states.map(s => s.actions)))
  assert.equal(countMap(map).transitions, 13)
  assert.equal(countMap(map).failed, 0)
  assert.deepEqual(new Set(map.states.map(s => s.url)), new Set([url]))
  for (const state of map.states) assert.ok(images.get(state.id)!.length > 1000)
  const panel = map.states.find(s => s.focus === 'Delivery schedule')!
  const privacy = map.states.find(s => s.focus === 'Privacy')!
  assert.equal(privacy.actions.find(a => a.name === 'Delete account')?.outcome.kind, 'skipped')
  assert.deepEqual(stepsOf(map, panel).map(a => a.name), ['Alerts', 'Delivery schedule'])
  const result = await replay(map, panel)
  assert.equal(result.error, undefined)
  assert.deepEqual(result.steps.map(s => s.match), [true, true, true])
})

test('opens fragment links that switch panels but skips ordinary anchors and the selected tab', async t => {
  const url = await fixture(t, `<a href="#main">Skip to main content</a>
    <main id="main"><h1>Package</h1><a href="/users/ada">Author</a>
    <div role="tablist">
      <a href="#description" role="tab" aria-selected="true">Description</a>
      <a href="#history" role="tab" aria-label="Release history. Focus will be moved to the release history panel." aria-controls="history" aria-selected="false">Release history</a>
      <a href="#details" role="tab" aria-selected="false">Details</a>
      <a href="#security" role="tab" aria-selected="false">Security</a>
    </div>
    <section id="description">Description</section>
    <section id="history" hidden>Latest release</section>
    <section id="details" hidden>Metadata</section>
    <section id="security" hidden>Provenance</section></main>
    <aside><button aria-expanded="true">Minimize</button></aside>
    <script>
      document.querySelector('[role=tablist]').onclick = e => {
        document.querySelectorAll('[role=tab]').forEach(a => {
          a.setAttribute('aria-selected', a===e.target)
          document.getElementById(a.hash.slice(1)).hidden = a!==e.target
        })
      }
    </script>`)
  const map = await scan(url, { exploration: 'full', maxDepth: 1, maxActions: 3, pathIntervalSeconds: 1 })
  assert.deepEqual(map.states.map(s => s.focus), ['Description', 'Release history', 'Details', 'Security'])
  assert.ok(map.states.every(s => s.kind === 'Tab'))
  const tabs = map.states[0].actions.filter(a => a.role === 'tab')
  assert.equal(tabs[1].name, 'Release history. Focus will be moved to the release history panel.')
  assert.equal(map.states[0].actions[0].skip, 'Page anchor')
  assert.equal(tabs[0].skip, 'Already selected')
  assert.equal(map.states[1].url, url + '#history')
  assert.ok((await replay(map, map.states[1])).steps.every(step => step.match))
})

test('keeps the originating tab when a shared dialog is dismissed', async t => {
  const url = await fixture(t, `<h1>Settings</h1>
    <button role="tab" aria-selected="true" onclick="tab(this)">Profile</button>
    <button role="tab" aria-selected="false" onclick="tab(this)">Account</button>
    <button onclick="help.showModal()">Help</button>
    <dialog id="help"><h2>Help</h2><button onclick="help.close()">Dismiss</button></dialog>
    <script>function tab(el) {for (const item of document.querySelectorAll('[role=tab]'))
      item.setAttribute('aria-selected',item===el)}</script>`)
  const map = await scan(url)
  assert.equal(map.states.length, 4)
  assert.equal(countMap(map).transitions, 6)
  for (const tab of map.states.filter(s => s.kind === 'Tab')) {
    const dialog = map.states.find(s => s.id === destination(tab, 'Help'))!
    assert.equal(dialog.background, tab.focus)
    assert.equal(destination(dialog, 'Dismiss'), tab.id)
    assert.equal(dialog.actions.length, 1)
  }
})

test('retains background content when a shared dialog can dismiss to two otherwise identical views', async t => {
  const url = await fixture(t, `<h1>Report</h1><p id="month">January</p>
    <button onclick="month.textContent='February'">Next</button>
    <button onclick="help.showModal()">Help</button>
    <dialog id="help"><h2>Help</h2><button onclick="help.close()">Dismiss</button></dialog>`)
  const map = await scan(url)
  assert.equal(map.states.length, 4)
  const january = map.states[0]
  const february = map.states.find(s => s.id === destination(january, 'Next'))!
  const first = map.states.find(s => s.id === destination(january, 'Help'))!
  const next = map.states.find(s => s.id === destination(february, 'Help'))!
  assert.notEqual(first.id, next.id)
  assert.notEqual(titleOf(first), titleOf(next))
  assert.equal(destination(next, 'Dismiss'), february.id)
  const path = next.path.concat({ from: next.id, index: 0 })
  const trace = await replay(map, followPath(map, february.id, path))
  assert.deepEqual(trace.steps.map(s => s.match), [true, true, true, true])
})

test('keeps identical intermediate screens on distinct paths and detects a change behind only one choice', async t => {
  let pickup = 'Pickup location'
  const url = await fixture(t, () => `<h1>Order</h1>
    <button onclick="choose('delivery')">Delivery</button><button onclick="choose('pickup')">Pickup</button>
    <script>
      let method
      function choose(value) {
        method = value
        document.body.innerHTML = '<h1>Review</h1><button onclick="more()">Continue</button>'
      }
      function more() {
        document.body.innerHTML = '<h1>Details</h1><button onclick="next()">Next</button>'
      }
      function next() {
        document.body.innerHTML = '<h1>' + (method === 'pickup' ? '${pickup}' : 'Shipping address') + '</h1>'
      }
    </script>`)
  const before = await scan(url, { exploration: 'full' })
  const paused = await scan(url, { exploration: 'full', maxStates: 4 })
  assert.equal(paused.stopReason, 'State limit')
  const resumed = await discover(structuredClone(paused), { saveImage: async () => {} })
  for (const map of [before, resumed, await scan(url, { exploration: 'all' }), await scan(url)]) {
    assert.equal(countMap(map).failed, 0)
    assert.equal(map.states.filter(s => s.heading === 'Review').length, 2)
    assert.deepEqual(map.states.filter(s => s.heading === 'Details').map(titleOf).sort(), ['Details · Delivery', 'Details · Pickup'])
    const [delivery, collection] = ['Delivery', 'Pickup'].map(name => {
      let state = map.states[0]
      for (const action of [name, 'Continue', 'Next']) state = map.states.find(s => s.id === destination(state, action))!
      return state
    })
    assert.equal(delivery.heading, 'Shipping address')
    assert.equal(collection.heading, 'Pickup location')
    assert.deepEqual(stepsOf(map, collection).map(a => a.name), ['Pickup', 'Continue', 'Next'])
    assert.deepEqual((await replay(map, collection)).steps.map(s => s.match), [true, true, true, true])
  }
  pickup = 'Pickup unavailable'
  const after = await scan(url, { exploration: 'full' })
  const diff = compare(before, after)
  assert.deepEqual(diff.changed.map(c => [c.before.heading, c.after.heading]), [['Pickup location', 'Pickup unavailable']])
  assert.equal(diff.added.length + diff.missing.length, 0)
})

test('ordinary links between articles converge on the same article even with a local control', async t => {
  const url = await fixture(t, path => {
    const related = ['/alpha', '/beta', '/gamma'].filter(href => href !== path)
      .map(href => '<a href="' + href + '">' + href.slice(1) + '</a>').join('')
    return '<h1>' + path + '</h1>' + related + (path === '/' ? '' : '<button>Details</button>')
  })
  const map = await scan(url, { exploration: 'full', maxDepth: 3 })
  assert.equal(map.states.length, 4)
  for (const state of map.states.slice(1)) {
    for (const link of state.actions.filter(a => a.href))
      assert.equal(destination(state, link.name), map.states.find(s => s.heading === link.href)!.id)
  }
})

test('compares identical review screens reached from repeated controls by their original occurrence', async t => {
  const url = await fixture(t, `<h1>Plans</h1>
    <button onclick="choose('Monthly')">Details</button><button onclick="choose('Yearly')">Details</button>
    <script>
      function choose(name) {
        document.body.innerHTML = '<h1>Review</h1><button>Continue</button>'
        document.querySelector('button').onclick = () => document.body.innerHTML = '<h1>' + name + '</h1>'
      }
    </script>`)
  const before = await scan(url)
  assert.equal(before.states.length, 5)
  assert.deepEqual(compare(before, await scan(url)), { added: [], missing: [], changed: [], same: 5 })
})

test('checks a shared destination in each workspace even when its controls and URL are identical', async t => {
  const url = await fixture(t, path => {
    if (path === '/') return '<a href="/team/alpha">Alpha</a><a href="/team/beta">Beta</a>'
    if (path === '/settings') return `<h1 id="title"></h1>
      <script>document.querySelector('h1').textContent = sessionStorage.team === '/team/alpha' ? 'Owner settings' : 'Member settings'</script>`
    return '<h1>Workspace</h1><nav><a href="/settings">Settings</a></nav><script>sessionStorage.team=location.pathname</script>'
  })
  const map = await scan(url, { exploration: 'full' })
  assert.deepEqual(map.states.filter(s => s.url.endsWith('/settings')).map(s => s.heading).sort(), ['Member settings', 'Owner settings'])
  const member = map.states.find(s => s.heading === 'Member settings')!
  assert.deepEqual(stepsOf(map, member).map(a => a.name), ['Beta', 'Settings'])
  assert.deepEqual((await replay(map, member)).steps.map(s => s.match), [true, true, true])
})

test('discovers through variable text without inventing a new state for every visit', async t => {
  let visits = 0
  const url = await fixture(t, () => '<h1>People</h1>Visitors ' + ++visits +
    '<details><summary>Details</summary>Read more</details><button>Nothing</button>')
  const map = await scan(url)
  assert.equal(map.states.length, 2)
  assert.equal(countMap(map).failed, 0)
  assert.equal(countMap(map).unchanged, 2)
  assert.equal(map.states[0].variable, true)
  assert.equal(destination(map.states[1], 'Details'), 's1')
  const trace = await replay(map, map.states[1])
  assert.equal(trace.error, undefined)
  assert.deepEqual(trace.steps.map(s => s.match), [false, false])
  assert.equal(trace.steps[0].difference, 'Visible content changed')
})

test('detects a stale read-only result even when the correct tab is active, without saving field text', async t => {
  let stale = false
  const url = await fixture(t, () =>
    `<h1>Clone</h1><button aria-pressed="false" onclick="this.setAttribute('aria-pressed','true');show()">CLI</button>
     <input id="command" aria-label="Command" readonly value="https://example.test/demo/acorn.git">
     <script>function show() { ${stale ? '' : "command.value='gh repo clone demo/acorn'"} }</script>`)
  const original = await scan(url, { maxDepth: 1 })
  stale = true
  const broken = await scan(url, { maxDepth: 1 })
  assert.equal(countMap(broken).failed, 0)
  assert.deepEqual(compareViews(original, broken).changed.map(p => p.reasons), [['Read-only output changed']])
  const trace = await replay(original, original.states[1])
  assert.deepEqual(trace.steps.map(s => s.match), [true, false])
  assert.equal(trace.steps[1].difference, 'Read-only output changed')
  assert.doesNotMatch(JSON.stringify(original), /gh repo clone|acorn\.git/)
})

test('recognizes an output-only change and ignores editable, credential and form values', async t => {
  let value = 'first'
  const url = await fixture(t, () =>
    `<button onclick="result.value='Next'">Show result</button><input readonly id="result" value="Start">
     <input value="${value}"><input type="password" readonly value="${value}">
     <input readonly autocomplete="one-time-code" value="${value}"><input readonly aria-label="Token" value="${value}">
     <form><input readonly value="${value}"></form>`)
  const original = await scan(url, { exploration: 'full', maxDepth: 1 })
  assert.equal(original.states.length, 2)
  value = 'second'
  assert.ok((await replay(original, original.states[1])).steps.every(s => s.match))
  assert.equal(compare(original, await scan(url, { maxDepth: 1 })).same, 2)
})

test('replay distinguishes image metadata and control count changes without relaxing the match', async t => {
  let alt = 'Team photo'
  let buttons = ''
  const url = await fixture(t, () => '<h1>Team</h1><img width="64" height="64" alt="' + alt + '">' + buttons)
  const map = await scan(url)
  const check = async () => (await replay(map, map.states[0])).steps[0]
  alt = 'Team logo'
  const image = await check()
  assert.equal(image.match, false)
  assert.equal(image.difference, 'Image sources or descriptions changed')
  buttons = '<button>Projects</button>'
  assert.equal((await check()).difference, 'Control count changed from 0 to 1')
  buttons = '<button disabled>Projects</button>'
  assert.equal((await check()).difference, 'Control count changed from 0 to 1 · Eligible controls matched')
})

test('uses row context to replay a named action after table rows move', async t => {
  const names = ['First', 'Second']
  const url = await fixture(t, () => '<h1>People</h1><table>' + names.map(name =>
    '<tr><td>' + name + '</td><td><button onclick="document.body.innerHTML=\'&lt;h1&gt;' +
    name + '&lt;/h1&gt;\'">Details</button></td></tr>').join('') + '</table>')
  const map = await scan(url)
  const first = map.states.find(s => s.heading === 'First')!
  assert.equal(stepsOf(map, first)[0].context, 'First')
  names.reverse()
  const trace = await replay(map, first)
  assert.equal(trace.error, undefined)
  assert.deepEqual(trace.steps.map(s => s.match), [false, true])
})

test('stops an ambiguous replay after the source view changes', async t => {
  let note = 'Alpha'
  const url = await fixture(t, () => '<p>' + note + '</p><button onclick="document.body.textContent=1">More</button>' +
    '<button onclick="document.body.textContent=2">More</button>')
  const map = await scan(url)
  note = 'Beta'
  const trace = await replay(map, map.states[1])
  assert.match(trace.error!, /couldn’t tell which “More” to click/)
  assert.equal(trace.steps.length, 1)
})

test('selects the intended Pricing link across content changes and reordered navigation', async t => {
  let visits = 0
  let reversed = false
  let swapped = false
  const url = await fixture(t, () => {
    const link = (title: string) => `<a href="/pricing" onclick="event.preventDefault(); document.body.innerHTML='&lt;h1&gt;${title}&lt;/h1&gt;'">Pricing</a>`
    const nav = '<nav>' + link(swapped ? 'Footer plan' : 'Nav plan') + '</nav>'
    const footer = '<footer>' + link(swapped ? 'Nav plan' : 'Footer plan') + '</footer>'
    return '<h1>Home</h1><p>View ' + ++visits + '</p>' + (reversed ? footer + nav : nav + footer)
  })
  const map = await scan(url)
  assert.deepEqual(map.states.map(s => s.heading), ['Home', 'Nav plan', 'Footer plan'])
  assert.equal(countMap(map).ambiguous, 0)
  assert.equal(countMap(map).failed, 0)
  reversed = true
  for (const state of map.states.slice(1)) {
    const trace = await replay(map, state)
    assert.equal(trace.error, undefined)
    assert.deepEqual(trace.steps.map(s => s.match), [false, true])
    assert.equal(trace.steps[1].label, state.heading === 'Nav plan' ? 'Pricing · Navigation' : 'Pricing · Outside navigation')
  }
  const reordered = await scan(url)
  assert.deepEqual(compare(map, reordered).changed.flatMap(c => c.reasons).filter(r => r.startsWith('Different result')), [])
  swapped = true
  const changed = compare(map, await scan(url))
  assert.deepEqual(changed.changed.flatMap(c => c.reasons).filter(r => r.startsWith('Different result')), [
    'Different result for “Pricing · Navigation”', 'Different result for “Pricing · Outside navigation”',
  ])
})

test('leaves indistinguishable copies unresolved and records the earlier click that stopped a path', async t => {
  let visits = 0
  const url = await fixture(t, () => {
    const name = ++visits <= 3 ? 'Alpha' : 'Beta'
    return '<h1>Home</h1><p>' + name + '</p>' +
      '<button onclick="document.body.innerHTML=\'&lt;button&gt;Next&lt;/button&gt;\'">More</button>' +
      '<button onclick="document.body.textContent=2">More</button>'
  })
  const map = await scan(url)
  const target = map.states[1].actions[0]
  assert.equal(target.name, 'Next')
  assert.equal(target.outcome.kind, 'ambiguous')
  assert.deepEqual(target.outcome.at, { from: 's1', index: 0 })
  assert.equal(countMap(map).failed, 0)
  assert.equal(countMap(map).ambiguous, 1)
  const details = describeAmbiguity(map, groupReasons(map, 'ambiguous')[0])
  assert.equal(details.later, 1)
  assert.equal(details.direct, 0)
  assert.equal(details.navigationPair, false)
  assert.equal(details.reached, undefined)
})

test('explains earlier duplicate-link reports without rewriting history or guessing which step stopped', async t => {
  const url = await fixture(t, path => path === '/' ? '<nav><a href="/pricing">Pricing</a></nav>' +
    '<footer><a href="/pricing">Pricing</a></footer>' : '<h1>Plans</h1><button>Dark mode</button><button>Pricing</button>')
  const map = await scan(url)
  const legacy = { kind: 'failed' as const, reason: 'Several controls named “Pricing” match on a changed page. Refresh the map.' }
  map.states[0].actions[1].outcome = legacy
  for (const action of map.states[1].actions) action.outcome = legacy
  const original = JSON.stringify(map)
  assert.equal(countMap(map).ambiguous, 3)
  assert.equal(countMap(map).failed, 0)
  assert.deepEqual(groupReasons(map, 'failed'), [])
  const [group] = groupReasons(map, 'ambiguous')
  const details = describeAmbiguity(map, group)
  assert.equal(details.direct, 1)
  assert.equal(details.later, 1)
  assert.equal(details.paths[2].stop, undefined)
  assert.equal(details.navigationPair, false)
  assert.equal(details.reached, undefined)
  assert.equal(JSON.stringify(map), original)
  map.states[1].actions.pop()
  const known = describeAmbiguity(map, groupReasons(map, 'ambiguous')[0])
  assert.equal(known.navigationPair, true)
  assert.equal(known.reached?.id, 's2')
  map.states[0].actions[1].href = '/other'
  assert.equal(describeAmbiguity(map, groupReasons(map, 'ambiguous')[0]).reached, undefined)
})

test('distinguishes a time change and an image change at a single URL', async t => {
  const url = await fixture(t, `<h1>Trip</h1><time id="departure">09:00</time>
    <img width="40" height="40" src="/one" id="cover" alt="Photo">
    <button onclick="departure.innerText='10:00'">Later</button>
    <button onclick="cover.src='/two'">Next picture</button>`)
  const map = await scan(url, { maxDepth: 1 })
  assert.equal(map.states.length, 3)
  assert.equal(new Set(map.states.map(s => s.structureHash)).size, 1)
  assert.equal(new Set(map.states.map(s => s.contentHash)).size, 3)
  assert.equal(new Set(map.states.map(s => s.label)).size, 3)
})

test('waits for an API-backed view and an asynchronous busy panel before observing either', async t => {
  const server = createServer((req, res) => {
    if (req.url === '/data') {
      setTimeout(() => res.end('Settled'), 210)
      return
    }
    res.setHeader('content-type', 'text/html')
    res.end(`<main><h1>Opening…</h1><button hidden>Details</button></main>
      <script>
        const main = document.querySelector('main')
        const button = document.querySelector('button')
        fetch('/data').then(r => r.text()).then(name => {
          document.querySelector('h1').textContent = name
          button.hidden = false
        })
        button.onclick = () => {
          main.setAttribute('aria-busy', 'true')
          setTimeout(() => {main.innerHTML = '<h1>Complete</h1>';main.removeAttribute('aria-busy')}, 220)
        }
      </script>`)
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const map = await scan('http://127.0.0.1:' + (server.address() as AddressInfo).port)
  assert.deepEqual(map.states.map(s => s.heading), ['Settled', 'Complete'])
})

test('waits for a slow document response as part of one link click', async t => {
  let visits = 0
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html')
    if (req.url !== '/profile') return res.end('<a href="/profile">Profile</a>')
    visits++
    setTimeout(() => res.end('<h1>Member</h1>'), 2900)
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const map = await scan('http://127.0.0.1:' + (server.address() as AddressInfo).port)
  assert.equal(visits, 1)
  assert.equal(map.states[1]?.heading, 'Member')
})

test('waits for a pending link destination past the quiet-page timeout without clicking again', async t => {
  let visits = 0
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html')
    if (req.url === '/docs?format=partial') {
      visits++
      setTimeout(() => res.end('<h1>Docs</h1>'), 2450)
      return
    }
    res.end(`<main><h1>Files</h1><a href="/docs">Docs</a></main>
      <script>
        document.querySelector('a').onclick = async e => {
          e.preventDefault()
          const doc = await fetch('/docs?format=partial')
          history.pushState({}, '', '/docs')
          document.querySelector('main').innerHTML = await doc.text()
        }
      </script>`)
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const map = await scan('http://127.0.0.1:' + (server.address() as AddressInfo).port)
  assert.deepEqual(map.states.map(s => s.heading), ['Files', 'Docs'])
  assert.equal(visits, 1)
})

test('keeps a client-side route and its deferred controls together during discovery and replay', async t => {
  const url = await fixture(t, `<main><h1>Files</h1><a href="/docs">Docs</a></main>
    <script>
      document.querySelector('a').onclick = e => {
        e.preventDefault()
        history.pushState({}, '', '/docs')
        setTimeout(() => {
          document.querySelector('main').innerHTML = '<h1>Docs</h1><button onclick="this.textContent=123">Read guide</button>'
        }, 235)
      }
    </script>`)
  const map = await scan(url, { maxDepth: 2 })
  const [start, docs, guide] = map.states
  assert.equal(destination(start, 'Docs'), docs.id)
  assert.equal(docs.url, url + 'docs')
  assert.equal(docs.heading, 'Docs')
  assert.equal(destination(docs, 'Read guide'), guide.id)
  const trace = await replay(map, guide)
  assert.equal(trace.error, undefined)
  assert.deepEqual(trace.steps.map(s => s.match), [true, true, true])
})

test('recaptures the same page if finishing its animation changes controls after the initial wait', async t => {
  const url = await fixture(t, `
    <style>@keyframes reveal { from { opacity: .8 } to { opacity: 1 } } h1 { animation: reveal 20s }</style>
    <main aria-busy="true"><h1>Loading settings</h1></main>
    <script>
      document.querySelector('h1').onanimationend = () => {
        document.querySelector('main').innerHTML = '<h1>Settings</h1><button>Preferences</button>'
        document.querySelector('main').removeAttribute('aria-busy')
      }
    </script>`)
  const map = await scan(url, { maxDepth: 0 })
  assert.equal(map.states[0].heading, 'Settings')
  assert.equal(map.states[0].actions[0].name, 'Preferences')
})

test('uses the profile name and tab instead of an expanded activity on a query-only navigation', async t => {
  const url = await fixture(t, path => '<h1>Ada</h1>' + (path.includes('?') ?
    '<nav><a href="/ada">Overview</a></nav>' : '<details open><summary>Created 1 repository</summary></details>'))
  const map = await scan(url + 'ada?tab=following', { maxDepth: 1 })
  assert.equal(titleOf(map.states[1]), 'Ada · Overview')
})

test('treats a file tree expanded on arrival as page context and replays a newly opened panel', async t => {
  const url = await fixture(t, path => path === '/' ? '<a href="/files/notes">Notes</a>' :
    '<main><h1>Notes</h1><details><summary>Versions</summary>Yesterday</details>' +
    '<aside><button aria-expanded="true" disabled>Collapse file tree</button></aside></main>')
  const map = await scan(url, { exploration: 'full' })
  const [, page, versions] = map.states
  assert.equal(page.kind, 'Page')
  assert.equal(page.focus, '')
  assert.equal(versions.kind, 'Panel')
  assert.equal(versions.focus, 'Versions')
  assert.equal(destination(versions, 'Versions'), page.id)
  assert.ok((await replay(map, versions)).steps.every(s => s.match))
})

test('switching tabs establishes new disclosure defaults even when the URL stays the same', async t => {
  const url = await fixture(t, `<main><h1>Pricing</h1>
    <button role="tab" aria-selected="true" id="personal">Personal</button>
    <button role="tab" aria-selected="false" onclick="personal.setAttribute('aria-selected', 'false');
      this.setAttribute('aria-selected','true');business.hidden=false">For businesses</button>
    <section id="business" hidden>
      <details open><summary>Included by default</summary>Support</details>
      <details><summary>Billing details</summary>Annual plans</details>
    </section></main>`)
  const map = await scan(url, { exploration: 'full', maxDepth: 2 })
  const business = map.states.find(s => s.focus === 'For businesses')!
  assert.equal(business.kind, 'Tab')
  const details = map.states.find(s => s.id === destination(business, 'Billing details'))!
  assert.equal(details.kind, 'Panel')
  assert.equal(details.focus, 'Billing details')
  assert.ok((await replay(map, details)).steps.every(s => s.match))
})

test('waits for an expanded control to reveal its panel before saving a screenshot', async t => {
  let clicks = 0
  const url = await fixture(t, path => {
    if (path === '/clicked') { clicks++; return '' }
    return `<button aria-expanded="false" aria-controls="results" onclick="
      this.setAttribute('aria-expanded','true');fetch('/clicked');setTimeout(()=>results.hidden=false,350)">Search</button>
      <section id="results" hidden><input type="search" placeholder="Search this site"><button>Recent queries</button></section>`
  })
  const map = await scan(url, { exploration: 'full', maxDepth: 1 })
  assert.equal(clicks, 1)
  const panel = map.states[1]
  assert.equal(panel.kind, 'Panel')
  assert.ok(panel.actions.some(a => a.name === 'Recent queries'))
  assert.ok((await replay(map, panel)).steps.every(s => s.match))
  assert.equal(clicks, 2)
})

test('waits for a promised dialog when its trigger expands before it mounts', async t => {
  const url = await fixture(t, `<button aria-expanded="false" aria-haspopup="dialog" onclick="
    this.setAttribute('aria-expanded','true');setTimeout(()=>search.showModal(),400)">Search</button>
    <dialog id="search" aria-label="Quick search"><input type="search" placeholder="Search this site"></dialog>`)
  const map = await scan(url, { maxDepth: 1 })
  assert.equal(map.states[1].kind, 'Dialog')
  assert.equal(map.states[1].focus, 'Quick search')
  assert.ok(map.states[1].actions.some(a => a.name === 'Search this site'))
})

test('waits for an existing filter to hydrate on return without repeating the click', async t => {
  let starts = 0, clicks = 0
  const url = await fixture(t, path => {
    if (path === '/click') { clicks++; return 'Done' }
    return `<main><h1>Issues</h1><button id="filter" ${++starts > 1 ? 'hidden' : ''}
      onclick="fetch('/click');this.remove()">Filter by author</button>
      <script>setTimeout(() => document.getElementById('filter')?.removeAttribute('hidden'), 310)</script></main>`
  })
  const map = await scan(url)
  assert.equal(countMap(map).failed, 0)
  assert.equal(destination(map.states[0], 'Filter by author'), 's2')
  assert.equal(clicks, 1)
  assert.ok((await replay(map, map.states[1])).steps.every(s => s.match))
  assert.equal(clicks, 2)
})

test('waits for the recorded selection before clicking a visible control on a restored tab', async t => {
  let visits = 0
  const url = await fixture(t, () =>
    `<main><button role="tab" aria-selected="true" id="current">${++visits === 1 ? 'Projects' : 'Loading'}</button>
      <button onclick="document.body.innerHTML='<h1>'+current.innerText+'</h1>'">Details</button>
      <script>setTimeout(() => {current.innerText='Projects'}, 320)</script></main>`)
  const map = await scan(url, { exploration: 'full' })
  assert.equal(countMap(map).failed, 0)
  assert.equal(map.states[1].heading, 'Projects')
})

test('empty live regions do not block a click but an explicit state still does', async t => {
  let visits = 0, marker = ''
  const url = await fixture(t, () => `<h1>Education</h1><button onclick="this.textContent='Opened'">Teachers</button>` +
    (++visits === 1 ? `<div role="status" ${marker} style="height:8px"></div>` : ''))
  const first = await scan(url, { exploration: 'full', maxDepth: 1 })
  assert.equal(first.states.length, 2)
  visits = 0
  marker = 'data-faunus-state="loading"'
  const second = await scan(url, { exploration: 'full', maxDepth: 1 })
  assert.equal(countMap(second).failed, 1)
})

test('an optional cookie notice can disappear without hiding a changed application alert', async t => {
  let visits = 0, changed = false
  const url = await fixture(t, () => {
    const first = ++visits === 1
    return `<main><h1>Plans</h1><p role="alert">${!first && changed ? 'Plan expired' : 'Active'}</p>
      <button onclick="document.body.innerHTML='<h1>Teams</h1>'">View teams</button></main>` +
      (first ? `<aside role="alert">We use optional cookies
        <button>Accept</button><button>Reject</button></aside>` : '')
  })
  const map = await scan(url, { exploration: 'full' })
  assert.equal(map.states[1].heading, 'Teams')
  assert.equal(countMap(map).skipped, 2)
  assert.equal((await replay(map, map.states[1])).steps[0].match, false)
  visits = 0
  changed = true
  const drift = await scan(url, { exploration: 'full' })
  assert.equal(drift.states.length, 1)
  assert.equal(countMap(drift).failed, 1)
})

test('waits for a delayed link without repeating the click or labeling the result after a sidebar', async t => {
  const url = await fixture(t, `<button aria-expanded="true">Collapse menu</button>
    <main><h1>Home</h1><a href="/issues">Issues</a></main>
    <script>
      let clicks = 0
      document.querySelector('a').onclick = e => {
        e.preventDefault()
        clicks++
        setTimeout(() => {
          history.pushState({}, '', '/issues')
          document.querySelector('main').innerHTML = '<h1>Issues</h1><a href="/issues/all">All ' + clicks + '</a>'
        }, 210)
      }
    </script>`)
  const map = await scan(url, { maxDepth: 1 })
  const [start, issues] = map.states
  assert.equal(destination(start, 'Issues'), issues.id)
  assert.equal(titleOf(issues), 'Issues')
  assert.equal(issues.actions[1].name, 'All 1')
})

test('waits for a transiently missing page body without reopening the site', async t => {
  let visits = 0
  const url = await fixture(t, () => {
    visits++
    return `<h1>Home</h1><button onclick="showDocs()">Docs</button>
      <script>function showDocs() {
        const body = document.body
        body.remove()
        setTimeout(() => {body.innerHTML = '<h1>Docs</h1>'; document.documentElement.append(body)}, 250)
      }</script>`
  })
  const map = await scan(url)
  assert.deepEqual(map.states.map(s => s.heading), ['Home', 'Docs'])
  assert.equal(visits, 1)
  assert.equal(map.traffic?.continued, 1)
})

test('a browser challenge with a successful HTTP status cannot count as a visited destination', async t => {
  let challenge = false
  const requests: string[] = []
  const url = await fixture(t, path => {
    requests.push(path)
    if (path === '/') return '<a href="/search">Search</a><a href="/other">More</a>'
    return '<title>Client Challenge</title>' + (challenge ? '' : '<h1>Client Challenge</h1><p>Workshop</p>')
  })
  const original = await scan(url, { maxActions: 1 })
  assert.equal(original.states.length, 2)
  challenge = true
  requests.length = 0
  const map = await scan(url, { exploration: 'full', pathIntervalSeconds: 1 })
  assert.equal(map.stopReason, 'Site verification check')
  assert.equal(map.states.length, 1)
  assert.equal(pathInventory(map).visited, 1)
  assert.equal(countMap(map).failed, 1)
  assert.equal(countMap(map).limited, 1)
  assert.ok(!requests.includes('/other'))
  assert.ok(!map.resumable)
  const trace = await replay(original, original.states[1])
  assert.equal(trace.steps.length, 1)
  assert.match(trace.error!, /browser verification/)
  await assert.rejects(scan(url + 'search'), /browser verification/)
})

test('a rate-limited start page halts new batches and separates attempts from limits', async t => {
  let visits = 0
  const server = createServer((req, res) => {
    if (req.url !== '/') { res.writeHead(204); res.end(); return }
    if (++visits === 1) {
      res.setHeader('content-type', 'text/html')
      res.end(Array.from({length: 12}, (_, i) => '<button>Open ' + i + '</button>').join(''))
    } else {
      res.writeHead(429)
      res.end('Too many requests')
    }
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const map = await scan('http://127.0.0.1:' + (server.address() as AddressInfo).port)
  assert.equal(visits, 4)
  assert.equal(map.stopReason, 'Start page rate limit')
  assert.equal(map.rateLimit?.serverDirected, false)
  assert.equal(map.traffic?.starts, visits)
  assert.equal(countMap(map).failed, 3)
  assert.equal(countMap(map).limited, 9)
  const [failure] = groupReasons(map, 'failed')
  assert.match(failure.reason, /HTTP 429/)
  assert.deepEqual(failure.affected.get(map.states[0])?.map(a => a.name), ['Open 0', 'Open 1', 'Open 2'])
  assert.deepEqual(groupReasons(map, 'limited').map(g => [g.reason, g.count]), [
    ['Start page rate limit', 7], ['Control limit', 2],
  ])
})

test('accepts both Retry-After formats and falls back to one minute without a usable value', () => {
  const now = Date.UTC(2026, 5, 2)
  const expected = { retryAt: now + 90_000, serverDirected: true }
  assert.deepEqual(retryWindow('90', now), expected)
  assert.deepEqual(retryWindow(new Date(expected.retryAt).toUTCString(), now), expected)
  for (const value of [undefined, '', 'forever', '-1', '1.3', '9'.repeat(90), new Date(now - 5000).toUTCString()])
    assert.deepEqual(retryWindow(value, now), { retryAt: now + 60_000, serverDirected: false })
})

test('paces fresh paths and reuses only public immutable files during one scan', async t => {
  const starts: number[] = []
  const visits = new Map<string, number>()
  const server = createServer((req, res) => {
    const path = req.url!
    visits.set(path, (visits.get(path) || 0) + 1)
    if (path === '/') {
      starts.push(Date.now())
      res.setHeader('content-type', 'text/html')
      res.end(`<script src="/runtime.js"></script><script src="/private.js"></script>
        <script src="/cookie.js"></script><script src="/varies.js"></script>
        <h1>Start</h1><button onclick="openView('Alpha')">Alpha</button>
        <button onclick="openView('Beta')">Beta</button>
        <script>fetch('/live').then(r => r.text())</script>`)
      return
    }
    res.setHeader('content-type', 'text/javascript')
    res.setHeader('cache-control', path === '/private.js' ? 'private, max-age=3600, immutable' : 'public, max-age=3600, immutable')
    if (path === '/cookie.js') res.setHeader('set-cookie', 'fixture=1')
    if (path === '/varies.js') res.setHeader('vary', 'Cookie')
    res.end(path === '/runtime.js' ? 'function openView(title){document.querySelector("h1").innerText=title}' : 'void 0')
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const map = await scan(url, { pathIntervalSeconds: 1, maxDepth: 1 })
  assert.deepEqual(map.states.map(s => s.heading), ['Start', 'Alpha', 'Beta'])
  assert.equal(starts.length, 3)
  assert.ok(starts.slice(1).every((n, i) => n - starts[i] >= 950), starts.join(', '))
  assert.deepEqual(map.traffic, { starts: 3, requests: 16, reused: 2 })
  assert.equal(visits.get('/runtime.js'), 1)
  for (const path of ['/private.js', '/cookie.js', '/varies.js', '/live']) assert.equal(visits.get(path), 3)
  assert.equal((await replay(map, map.states[1])).error, undefined)
  assert.equal(visits.get('/runtime.js'), 2)
})

test('stopping during a spacing delay prevents the next start page visit', async t => {
  let starts = 0
  const url = await fixture(t, () => { starts++; return '<button>More</button><button>Other</button>' })
  const controller = new AbortController()
  const map = newMap({ url, scope: { pathIntervalSeconds: 60, waitMs: 60 } })
  await assert.rejects(discover(map, {
    signal: controller.signal, saveImage: async () => {},
    progress: message => { if (message.startsWith('Spacing')) controller.abort() },
  }), { name: 'AbortError' })
  assert.equal(starts, 1)
})

for (const [source, control] of [
  ['Destination page', '<a href="/busy">Details</a>'],
  ['App request', '<button onclick="fetch(\'/busy\')">Details</button>'],
  ['App request', '<button onclick="fetch(\'/busy\', {method:\'POST\'})">Details</button>'],
]) {
  const post = control.includes('POST')
  test('stops after HTTP 429 (' + source.toLowerCase() + (post ? ' POST' : '') + ') without recording an error screen', async t => {
    const requests: string[] = []
    const server = createServer((req, res) => {
      requests.push(req.url!)
      res.setHeader('content-type', 'text/html')
      if (req.url === '/') return res.end('<h1>Overview</h1>' + control + '<a href="/next">Next</a>')
      res.writeHead(429, { 'retry-after': '75' })
      res.end('<h1>Too many requests</h1>')
    }).listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => { server.close() })
    const map = await scan('http://127.0.0.1:' + (server.address() as AddressInfo).port,
      { pathIntervalSeconds: 1, appPostPaths: post ? ['/busy'] : undefined })
    if (post) assert.deepEqual(map.traffic?.appPosts, [{ operation: '/busy', status: 429, count: 1 }])
    assert.deepEqual(requests, ['/', '/', '/busy'])
    assert.equal(map.states.length, 1)
    assert.equal(map.rateLimit?.source, source)
    assert.equal(map.rateLimit.serverDirected, true)
    assert.equal(map.stopReason, 'Site rate limit')
    assert.equal(countMap(map).failed, 1)
    assert.equal(countMap(map).limited, 1)
    assert.match(groupReasons(map, 'failed')[0].reason, /HTTP 429/)
  })
}

test('uses fresh tracking values while preserving exact evidence for replay and comparison', async t => {
  let visits = 0
  const url = await fixture(t, path => path === '/' ? '<button>Listen</button><a href="/lang?locale=en&sig=private-' +
    ++visits + '&ved=' + visits + '">Language</a>' : '<h1>Language</h1>')
  const before = await scan(url)
  const after = await scan(url)
  assert.equal(countMap(after).failed, 0)
  assert.equal(after.states[0].adjusted, 2)
  assert.equal(countMap(after).unchanged, 1)
  assert.equal(after.states.length, 2)
  assert.equal(destination(after.states[0], 'Language'), 's2')
  assert.notEqual(new URL(after.states[1].url).searchParams.get('sig'), new URL(after.states[0].actions[1].href!, url).searchParams.get('sig'))
  const trace = await replay(after, after.states[1])
  assert.equal(trace.error, undefined)
  assert.equal(trace.steps[0].match, false)
  assert.equal(trace.steps[0].difference, 'URL parameters · sig, ved changed on 1 link')
  assert.deepEqual(compare(before, after).changed[0].reasons, ['URL parameters · sig, ved changed on 1 link'])
})

test('a changed account target stops only that click, even alongside tracking parameters', async t => {
  let visits = 0
  const url = await fixture(t, () => '<button onclick="document.body.innerHTML=\'&lt;h1&gt;Help&lt;/h1&gt;\'">Help</button>' +
    '<a href="/team?id=' + ++visits + '&utm_campaign=test">Account</a>')
  const map = await scan(url, { maxDepth: 1 })
  assert.deepEqual(map.states.map(s => s.heading), ['', 'Help'])
  assert.equal(countMap(map).failed, 1)
  assert.match(groupReasons(map, 'failed')[0].reason, /Account/)
})

test('compares each click with its own live source when a footer rotates between visits', async t => {
  let visits = 0
  const url = await fixture(t, () => '<h1>Reports</h1><button>Nothing</button>' +
    '<button onclick="document.body.innerHTML=\'&lt;h1&gt;June&lt;/h1&gt;\'">Open</button>' +
    '<footer><button>Campaign ' + ++visits + '</button></footer>')
  const map = await scan(url, { maxDepth: 1 })
  assert.deepEqual(map.states.map(s => s.heading), ['Reports', 'June'])
  assert.equal(countMap(map).unchanged, 1)
  assert.equal(countMap(map).failed, 1)
  assert.equal(map.states[0].adjusted, 2)
})

test('treats annotated display values as variations but preserves explicit business state', async t => {
  const url = await fixture(t, `<main role="main"><h1>Payment</h1>
    <span data-statewalk-volatile id="amount">$100</span>
    <span data-statewalk-state="pending" id="phase">Payment</span>
    <button onclick="amount.innerText='$200'">Other amount</button>
    <button onclick="phase.dataset.statewalkState='successful'">Check payment</button></main>`)
  const map = await scan(url, { maxDepth: 1 })
  assert.equal(map.states.length, 2)
  assert.equal(map.states[0].actions[0].outcome.kind, 'unchanged')
  assert.equal(destination(map.states[0], 'Check payment'), 's2')
  assert.notEqual(map.states[0].fingerprint, map.states[1].fingerprint)
  assert.ok((await replay(map, map.states[1])).steps.every(s => s.match))
})

test('keeps the action after more than 200 options in the inspection window', async t => {
  const options = Array.from({ length: 220 }, (_, i) => '<button role="option">Choice ' + i + '</button>').join('')
  const url = await fixture(t, '<div role="listbox">' + options + '</div>' +
    '<button onclick="document.body.innerHTML=\'&lt;h1&gt;Review&lt;/h1&gt;\'">Next</button>')
  const map = await scan(url)
  assert.equal(map.states[0].omitted, 21)
  assert.equal(map.states[0].actions.length, 200)
  assert.equal(countMap(map).grouped, 198)
  assert.equal(destination(map.states[0], 'Next'), 's2')
  assert.ok((await replay(map, map.states[1])).steps.every(s => s.match))
})

test('keeps business states distinct and stops if the status changes before a click', async t => {
  let status = 'Pending'
  const url = await fixture(t, () => '<h1>Payment</h1><span role="status" id="result">' + status + '</span>' +
    '<button onclick="result.textContent=\'Successful\'">Check payment</button><button>Details</button>')
  const map = await scan(url, { maxDepth: 1 })
  assert.equal(map.states.length, 2)
  assert.notEqual(map.states[0].statusHash, map.states[1].statusHash)
  status = 'Declined'
  const after = await scan(url, { maxDepth: 1 })
  assert.equal(compare(map, after).changed.length, 1)
  let visits = 0
  const changing = await fixture(t, () => '<span role="status">' + (++visits === 1 ? 'Pending' : 'Successful') +
    '</span><button>Details</button><button>Support</button>')
  const stopped = await scan(changing)
  assert.equal(countMap(stopped).failed, 2)
  assert.match(groupReasons(stopped, 'failed')[0].reason, /status or alert/)
})

test('blocks writes and skips broken, destructive and off-site controls while exploring other links', async t => {
  const requests: string[] = []
  const url = await fixture(t, (path, method) => {
    requests.push(method + ' ' + path)
    return `<a href="http://[invalid/">Broken</a><a href="/remove">Erase data</a>
      <a href="https://example.invalid/">External</a><form><button>Next</button></form>
      <button onclick="fetch('/mutate',{method:'POST'}).catch(()=>{});document.body.textContent='Done'">Inspect</button>`
  })
  const map = await scan(url)
  assert.equal(map.states.length, 2)
  assert.equal(map.requestsBlocked, 1)
  assert.equal(map.traffic?.blockedPosts, 1)
  assert.equal(countMap(map).skipped, 4)
  assert.equal(map.states[0].actions[0].skip, 'Invalid link')
  assert.equal(requests.some(r => r.startsWith('POST') || r.endsWith('/remove')), false)
})

test('allows only the expected GitHub read operations, origin and field shapes', async () => {
  const tree = 'https://github.com/owner/repo/_file_tree'
  const values = { branch: 'main', start: 'src', stop: 'src/web' }
  const read = (url: string, body: object) => githubRead(new URL(url), 'application/json', Buffer.from(JSON.stringify(body)))
  assert.equal(await read(tree, values), 'GitHub file tree')
  for (const url of [tree.replace('https:', 'http:'), tree.replace('github.com', 'github.com.example.org'),
    tree + '?write=yes', tree + '/edit']) assert.equal(await read(url, values), undefined)
  assert.equal(await read(tree, { ...values, _method: 'DELETE' }), undefined)
  const branches = 'https://github.com/owner/repo/branches/deferred_metadata'
  assert.equal(await read(branches, { branches: ['main', 'fix/ui'] }), 'GitHub branch metadata')
  assert.equal(await read(branches, { branches: ['main'], write: true }), undefined)
  assert.equal(await read(branches, { branches: [{ name: 'main' }] }), undefined)
  assert.equal(await read(branches, values), undefined)
  assert.equal(await read('https://github.com/users/set_protocol', values), undefined)
  const check = async (path: string, key: string, method: string) => {
    const data = new FormData()
    data.append('items[item-0][' + key + ']', '1')
    data.append('_method', method)
    const request = new Request('https://github.com' + path, { method: 'POST', body: data })
    return githubRead(new URL(request.url), request.headers.get('content-type')!, Buffer.from(await request.arrayBuffer()))
  }
  assert.equal(await check('/commits/badges', 'id', 'get'), 'GitHub commit badges')
  assert.equal(await check('/a/b/commits/checks-statuses-rollups', 'oid', 'GET'), 'GitHub check statuses')
  assert.equal(await check('/commits/badges', 'id', 'DELETE'), undefined)
  assert.equal(await check('/commits/badges', 'comment', 'GET'), undefined)
  assert.equal(await check('/a/b/commits', 'id', 'GET'), undefined)
  const sha = 'a'.repeat(40)
  const diff = '/a/b/diffs/' + sha + '..' + 'b'.repeat(40) + '?base_sha=' + sha + '&whitespace_ignored=false'
  assert.equal(await check(diff, 'path', 'GET'), 'GitHub file diffs')
  assert.equal(await check(diff, 'comment', 'GET'), undefined)
  assert.equal(await check(diff, 'path', 'PATCH'), undefined)
  for (const path of [diff + '&edit=1', diff.replace('false', 'edit'), diff.replace('/diffs/', '/other/'),
    diff.replace('base_sha=', 'base_sha=foo'), diff.replace('..', '...')])
    assert.equal(await check(path, 'path', 'GET'), undefined)
})

test('an approved app POST loads data on scan and replay without following redirects or persisting bodies', async t => {
  const calls: string[] = []
  const server = createServer((req, res) => {
    if (req.method === 'POST') {
      calls.push(req.url!)
      if (req.url === '/redirect') res.writeHead(307, { location: '/bad' })
      if (req.url === '/deny') res.writeHead(403)
      return res.end('loaded')
    }
    res.setHeader('content-type', 'text/html')
    res.end(`<h1>Waiting</h1><script>
      const post = path => fetch(path, { method:'POST', body:'secret-value' }).then(r=>r.text()).catch(()=>'blocked')
      post('/data').then(text=>document.querySelector('h1').textContent = text)
      post('/data?other=1'); post('/data/more'); post('/bad'); post('/redirect'); post('/deny')
      </script>`)
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/'
  for (const path of [url + 'data', '//other', '/*', '/data?q=1', '/a/../b', '/api/%2e%2e/data'])
    assert.throws(() => newMap({ url, scope: { appPostPaths: [path] } }), /exact POST paths/)
  const map = await scan(url, { appPostPaths: ['/data', '/redirect', '/deny'] })
  assert.equal(map.states[0].heading, 'loaded')
  assert.deepEqual(calls.sort(), ['/data', '/deny', '/redirect'])
  assert.equal(map.traffic?.blockedPosts, 3)
  assert.deepEqual(map.traffic?.appPosts?.filter(r => r.status !== 'blocked').map(r => r.status).sort(), [200, 307, 403])
  assert.equal(map.traffic?.appPosts?.find(r => r.operation === 'Unapproved app request')?.count, 2)
  assert.equal(map.traffic?.appPosts?.find(r => r.operation === 'Path with query parameters')?.count, 1)
  assert.doesNotMatch(JSON.stringify(map), /secret-value|other=1/)
  assert.equal((await replay(map, map.states[0])).steps[0].match, true)
  assert.equal(calls.length, 6)
  await assert.rejects(replay(map, map.states[0], { storageState: { cookies: [], origins: [] } }), /approve POST paths/)
  assert.equal(calls.length, 6)
  const refreshed = newMap({ url }, map)
  assert.equal(refreshed.scope.appPostPaths, undefined)
  const session = { storageState: { cookies: [], origins: [] }, startText: 'loaded' }
  const signedIn = await discover(newMap({ url, scope: { appPostPaths: ['/data'] } }, map),
    { ...session, saveImage: async () => {} })
  assert.ok(signedIn.authenticated)
  assert.equal((await replay(signedIn, signedIn.states[0], session)).steps[0].match, true)
  assert.deepEqual(calls.slice(6), ['/data', '/data'])
})

test('a slow route can start a late approved POST and finish it without a second request', async t => {
  let posts = 0
  const server = createServer((req, res) => {
    if (req.method === 'POST') {
      posts++
      setTimeout(() => res.end('Files loaded'), 2400)
      return
    }
    if (req.url === '/projects') {
      setTimeout(() => res.end('Ready'), 2400)
      return
    }
    res.setHeader('content-type', 'text/html')
    res.end(`<a href="/projects">Projects</a><script>
      document.querySelector('a').onclick = async e => {
        e.preventDefault()
        await fetch('/projects')
        history.pushState({}, '', '/projects')
        document.body.innerHTML = '<h1>Reading files</h1>'
        setTimeout(async () => {
          const response = await fetch('/files', {method:'POST'})
          document.querySelector('h1').textContent = await response.text()
        }, 140)
      }
    </script>`)
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/'
  const map = await scan(url, { waitMs: 220, appPostPaths: ['/files'] })
  assert.equal(posts, 1)
  assert.equal(map.states[1].heading, 'Files loaded')
  assert.deepEqual(map.traffic?.appPosts, [{ operation: '/files', status: 200, count: 1 }])
})

test('an app POST path cannot authorize a foreign origin, iframe, method override or form submission', async t => {
  const sent: string[] = []
  const foreign = await fixture(t, (path, method) => { sent.push(method + ' ' + path); return '' })
  const url = await fixture(t, (path, method) => {
    if (method !== 'GET') sent.push(method + ' ' + path)
    if (path === '/child') return `<script>fetch('/read', {method:'POST'}).catch(()=>{})</script>`
    return `<h1>Ready</h1><iframe src="/child"></iframe>
      <form action="/read" method="post" target="destination"></form><iframe name="destination"></iframe>
      <script>
        fetch('${foreign}read', {method:'POST'}).catch(()=>{})
        fetch('/read', {method:'POST',headers:{'X-HTTP-Method-Override':'DELETE'}}).catch(()=>{})
        document.forms[0].submit()
      </script>`
  })
  const map = await scan(url, { appPostPaths: ['/read'], waitMs: 200 })
  assert.deepEqual(sent, [])
  assert.equal(map.traffic?.blockedPosts, 2)
  assert.ok(map.requestsBlocked >= 4)
})

test('samples separate option lists without inventing outcomes or exhausting the next action', async t => {
  const list = (label: string) => '<div role="listbox">' + Array.from({ length: 8 }, (_, i) =>
    '<button role="option" onclick="document.body.innerHTML=\'&lt;h1&gt;' + label + ' ' + i + '&lt;/h1&gt;\'">' +
    label + ' ' + i + '</button>').join('') + '</div>'
  const url = await fixture(t, list('Country') + list('City') +
    '<button onclick="document.body.innerHTML=\'&lt;h1&gt;Availability&lt;/h1&gt;\'">View times</button>')
  const map = await scan(url, { maxActions: 3 })
  assert.deepEqual(map.states.map(s => s.heading), ['', 'Country 0', 'City 0', 'Availability'])
  assert.equal(countMap(map).grouped, 14)
  assert.equal(countMap(map).limited, 0)
  assert.equal(map.states[3].path[0].index, 16)
  assert.deepEqual((await replay(map, map.states[3])).steps.map(s => s.match), [true, true])
  const thorough = await scan(url, { maxActions: 3, exploration: 'all' })
  assert.deepEqual(thorough.states.map(s => s.heading), ['', 'Country 0', 'Country 1', 'Country 2'])
  assert.equal(countMap(thorough).limited, 14)
  assert.equal(countMap(thorough).grouped, 0)
})

test('reuses proven navigation as a planning hint, never as an observed edge', async t => {
  const menu = '<nav>' + Array.from({ length: 5 }, (_, i) => '<a href="/page' + i + '">Page ' + i + '</a>').join('') + '</nav>'
  const url = await fixture(t, path => '<h1>' + path + '</h1>' + (path.startsWith('/details') ? '' :
    menu + (path === '/' ? '' : '<a href="/details' + path + '">Details</a>')))
  const map = await scan(url, { maxDepth: 2, maxActions: 5 })
  assert.equal(map.states.length, 11)
  assert.equal(countMap(map).transitions, 10)
  assert.equal(countMap(map).grouped, 25)
  assert.equal(countMap(map).limited, 0)
  assert.equal(map.traffic?.starts, 11)
  assert.equal(map.traffic?.requests, 26)
  assert.equal(map.states[1].actions[0].outcome.kind, 'grouped')
  assert.deepEqual(stepsOf(map, map.states[10]).map(a => a.name), ['Page 4', 'Details'])
  assert.ok((await replay(map, map.states[10])).steps.every(s => s.match))
})

test('follows a straight path in one visit, replays from scratch and isolates siblings', async t => {
  const url = await fixture(t, path => {
    const n = Number(path.slice(1))
    return '<h1>Step ' + n + '</h1>' + (n < 4 ? '<a href="/' + (n + 1) + '">Next</a>' : '')
  })
  const map = await scan(url)
  assert.equal(map.traffic?.starts, 1)
  assert.equal(map.traffic?.continued, 4)
  assert.equal(map.traffic?.requests, 5)
  assert.equal(map.states.length, 5)
  const trace = await replay(map, map.states[4])
  assert.deepEqual(trace.steps.map(s => s.match), [true, true, true, true, true])
  const fork = await fixture(t, '<button onclick="localStorage.value=1">First</button>' +
    '<button onclick="document.body.innerHTML=\'&lt;h1&gt;\'+(localStorage.value || \'Clean\')+\'&lt;/h1&gt;\'">Second</button>')
  const separate = await scan(fork)
  assert.equal(separate.states[1].heading, 'Clean')
  assert.equal(countMap(separate).unchanged, 1)
})

test('compares a no-op becoming a link to a known view, in both directions', async t => {
  let linked = false
  const url = await fixture(t, () => '<h1>Start</h1><button onclick="document.body.textContent=1">Roster</button>' +
    '<button onclick="' + (linked ? 'document.body.textContent=1' : '') + '">View all</button>')
  const before = await scan(url)
  linked = true
  const after = await scan(url)
  assert.equal(before.states[0].actions[1].outcome.kind, 'unchanged')
  assert.equal(destination(after.states[0], 'View all'), 's2')
  for (const diff of [compare(before, after), compare(after, before)]) {
    assert.equal(diff.same, 1)
    assert.deepEqual(diff.changed[0].reasons, ['Different result for “View all”'])
  }
})

test('fills only the named local form using fresh values on replay', async t => {
  const url = await fixture(t, path => path === '/' ? `<form action="/results">
    <input type="search" name="q" placeholder="Search">
    <select name="area"><option value="east">East</option><option value="west">West</option></select>
    <button>Find projects</button></form>` : '<h1>' + (path === '/results?q=Swell&area=west' ? 'Found' : 'Wrong') + '</h1>')
  const test = { name: 'West region', path: '/', submit: 'Find projects', method: 'GET', action: '/results',
    fields: { q: 'Swell', area: 'west' } }
  const forms = parseForms({ origin: new URL(url).origin, forms: [test] }, url)
  const map = await discover(newMap({ url, scope: { waitMs: 60 } }), { forms, saveImage: async () => {} })
  assert.deepEqual(map.states.map(s => s.heading), ['', 'Found'], JSON.stringify(groupReasons(map, 'failed')))
  assert.equal(stepsOf(map, map.states[1])[0].formCase, test.name)
  assert.equal(countMap(map).skipped, 2)
  assert.equal((await scan(url)).states.length, 1)
  await assert.rejects(replay(map, map.states[1]), /same --forms/)
  const trace = await replay(map, map.states[1], { forms })
  assert.deepEqual(trace.steps.map(s => s.match), [true, true])
  forms.forms[0].fields.q = 'Changed'
  await assert.rejects(replay(map, map.states[1], { forms }), /same --forms/)
  assert.throws(() => parseForms(forms, 'https://example.com/'), /origin/)
  assert.throws(() => parseForms({ ...forms, origin: 'https://example.com' }, 'https://example.com/'), /origin/)
  assert.throws(() => parseForms({ ...forms, forms: [{ ...test, action: '//example.com/' }] }, url), /form case/)
})

test('one explicit local POST is terminal, with no credentials or other requests permitted', async t => {
  const posted: string[] = []
  let heading = 'Draft'
  const url = await fixture(t, (path, method) => {
    if (method === 'POST') posted.push(path)
    return path === '/save' ? '<h1>Saved</h1><button>Check</button>' :
      `<h1>${heading}</h1><form method="post" action="/save"><input name="title" placeholder="Project title">
      <button onclick="fetch('/unrelated',{method:'POST'}).catch(()=>{})">Save project</button></form>
      <button onclick="this.remove()">Collapse</button>`
  })
  const forms = { origin: new URL(url).origin, forms: [{ name: 'New project', path: '/', submit: 'Save project',
    method: 'POST' as const, action: '/save', fields: { title: 'disposable-fixture' } }] }
  const options = { forms, saveImage: async () => {} }
  await assert.rejects(discover(newMap({ url }), options), /--allow-local-posts/)
  assert.deepEqual(posted, [])
  const map = await discover(newMap({ url, scope: { waitMs: 60 } }), { ...options, allowLocalPosts: true })
  assert.deepEqual(posted, ['/save'], JSON.stringify(groupReasons(map, 'failed')))
  assert.equal(countMap(map).failed, 0)
  const saved = map.states.find(s => s.heading === 'Saved')!
  assert.equal(saved.actions[0].outcome.kind, 'skipped')
  assert.doesNotMatch(JSON.stringify(map), /disposable-fixture/)
  await assert.rejects(replay(map, saved, { forms }), /--allow-local-posts/)
  assert.ok((await replay(map, saved, { forms, allowLocalPosts: true })).steps.every(s => s.match))
  heading = 'Published'
  const changed = await replay(map, saved, { forms, allowLocalPosts: true })
  assert.match(changed.error!, /heading changed/)
  assert.deepEqual(posted, ['/save', '/save'])
})

test('blocks late changes to the submitted data and refuses to repeat a POST through a redirect', async t => {
  const posts: string[] = []
  const server = createServer((req, res) => {
    if (req.method === 'POST') {
      posts.push(req.url!)
      res.writeHead(307, { location: '/second-write' })
      return res.end()
    }
    res.setHeader('content-type', 'text/html')
    const change = req.url === '/changed' ? 'onsubmit="this.elements.title.value=123"' : ''
    res.end('<form method="post" action="/save" ' + change + '><input name="title"><button>Save</button></form>')
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  for (const path of ['/changed', '/redirect']) {
    const forms = { origin, forms: [{ name: 'Write', path, submit: 'Save', method: 'POST' as const,
      action: '/save', fields: { title: 'disposable-fixture' } }] }
    const map = await discover(newMap({ url: origin + path, scope: { waitMs: 60 } }),
      { forms, allowLocalPosts: true, saveImage: async () => {} })
    assert.deepEqual(posts, path === '/changed' ? [] : ['/save'])
    assert.equal(countMap(map).failed, 1)
    assert.match(groupReasons(map, 'failed')[0].reason, path === '/changed' ? /submitted fields changed/ : /repeat the write/)
    assert.doesNotMatch(JSON.stringify(map), /disposable-fixture/)
  }
})

test('fails closed when a form destination or field type differs', async t => {
  const url = await fixture(t, () => '<form action="/find"><input type="password" name="term"><button>Find</button></form>')
  const test = { name: 'Example', path: '/', submit: 'Find', method: 'GET' as const, action: '/find', fields: { term: 'test' } }
  for (const action of ['/find', '/other']) {
    const forms = { origin: new URL(url).origin, forms: [{ ...test, action }] }
    const map = await discover(newMap({ url, scope: { waitMs: 60 } }), { forms, saveImage: async () => {} })
    assert.equal(map.states.length, 1)
    assert.equal(map.traffic?.requests, 1)
    assert.match(groupReasons(map, 'failed')[0].reason, action === '/find' ? /sensitive/ : /destination/)
  }
})

test('mobile discovery waits for a drawer to open and keeps controls reachable by scrolling', async t => {
  const url = await fixture(t, path => path !== '/' ? '<h1>' + path + '</h1>' : `
    <meta name="viewport" content="width=device-width,initial-scale=1"><h1>Mobile</h1>
    <nav id="drawer" style="position:fixed;top:32px;left:-150vw"><a href="/plans">Plans</a></nav>
    <div style="overflow:hidden;height:0"><a style="display:block" href="/products">Products</a></div>
    <button onclick="drawer.style.left='5px';this.remove()">Menu</button>
    <div style="overflow:auto;max-height:32px"><div style="height:120px"></div><a href="/inside">Inside</a></div>
    <div style="height:1200px"></div><a href="/below">Below</a>`)
  const map = await scan(url, { viewport: 'mobile', maxDepth: 2, maxActions: 3 })
  assert.deepEqual(map.states[0].actions.map(a => a.name), ['Menu', 'Inside', 'Below'])
  assert.equal(countMap(map).failed, 0)
  assert.deepEqual(map.states.map(s => s.heading), ['Mobile', 'Mobile', '/inside', '/below', '/plans'])
  const plans = map.states.at(-1)!
  assert.deepEqual(stepsOf(map, plans).map(a => a.name), ['Menu', 'Plans'])
  assert.ok((await replay(map, plans)).steps.every(s => s.match))
})

test('ignores incidental hover controls after a click and skips clearing data', async t => {
  const url = await fixture(t, `<style>main .extra{display:none}main:hover .extra{display:inline}</style>
    <main><button onclick="document.querySelector('h1').textContent='Two'">Next item</button>
      <button class="extra">Hover action</button><button onclick="document.body.textContent='Oops'">Clear completed</button>
      <h1>One</h1></main>`)
  const map = await scan(url)
  assert.deepEqual(map.states.map(s => s.heading), ['One', 'Two'])
  for (const state of map.states) {
    assert.equal(state.actions.length, 2)
    assert.equal(state.actions[1].outcome.kind, 'skipped')
  }
})

test('keeps the pointer on a disclosure that closes on mouse leave', async t => {
  const url = await fixture(t, `<nav onmouseleave="toggleMenu(false)">
    <button aria-expanded="false" onclick="toggleMenu(true)">Products</button>
    <a href="/docs" hidden>Documentation</a></nav>
    <script>function toggleMenu(show) {
      document.querySelector('a').hidden = !show
      document.querySelector('button').setAttribute('aria-expanded', String(show))
    }</script>`)
  const map = await scan(url, { maxDepth: 1 })
  const menu = map.states[1]
  assert.equal(menu.kind, 'Panel')
  assert.equal(menu.focus, 'Products')
  assert.ok(menu.actions.some(a => a.name === 'Documentation'))
  assert.ok((await replay(map, menu)).steps.every(s => s.match))
})

test('a navigation counter may update when the unique label and destination still match', async t => {
  let visits = 0, target = '/issues'
  const url = await fixture(t, path => path !== '/' ? '<h1>Results</h1>' :
    '<nav><a href="' + target + '">Issues ' + ++visits + ' (' + visits + ')</a></nav>')
  const map = await scan(url)
  assert.equal(map.states[1].heading, 'Results')
  const trace = await replay(map, map.states[1])
  assert.deepEqual(trace.steps.map(step => step.match), [false, true])
  target = '/other'
  assert.match((await replay(map, map.states[1])).error || '', /Could not find/)
})

test('a count can load ahead of a unique section link without changing the replay target', async t => {
  let visits = 0
  let links = '<a href="/repo/branches">4 Branches</a>'
  const url = await fixture(t, path => path !== '/' ? '<h1>Branch list</h1>' :
    '<main>' + (++visits === 1 ? '<a href="/repo/branches">Branches</a>' : links) + '</main>')
  const map = await scan(url, { exploration: 'full', maxDepth: 1 })
  assert.equal(map.states[1].heading, 'Branch list')
  const trace = await replay(map, map.states[1])
  assert.deepEqual(trace.steps.map(s => s.match), [false, true])
  for (const other of [
    '<a href="/another/branches">4 Branches</a>',
    '<a href="/repo/branches">4 Branches</a><a href="/repo/branches">2 Branches</a>',
    '<a href="/repo/branches" onclick="return false">4 Branches</a>',
    '<a href="/repo/branches">4 Drafts</a>',
  ]) {
    links = other
    assert.ok((await replay(map, map.states[1])).error)
  }
})

test('detects a destination swap behind repeated controls when the source is unchanged', async t => {
  const destinations = ['Alpha', 'Beta']
  const url = await fixture(t, () => '<h1>Projects</h1>' + ['First', 'Second'].map((name, index) =>
    `<div>${name}<button onclick="document.body.innerText='${destinations[index]}'">Details</button></div>`
  ).join(''))
  const before = await scan(url)
  destinations.reverse()
  const after = await scan(url)
  assert.equal(before.states[0].fingerprint, after.states[0].fingerprint)
  const diff = compare(before, after)
  assert.equal(diff.changed.length, 1)
  assert.deepEqual(diff.changed[0].reasons, ['Different result for “Details” (1 of 2)', 'Different result for “Details” (2 of 2)'])
  const pairs = compareViews(before, after).unchanged
  assert.equal(pairs.length, 2)
  assert.equal(diff.same, pairs.length)
  assert.ok(pairs.every(pair => pair.before.id !== pair.after.id && pair.before.fingerprint === pair.after.fingerprint))
  assert.ok(!('unchanged' in diff))
  const trace = await replay(before, before.states[1])
  assert.deepEqual(trace.steps.map(s => s.match), [true, false])
})

test('groups a navigation addition while retaining local content changes', async t => {
  let updated = false
  const url = await fixture(t, path => {
    const nav = '<nav><a href="/more">More</a>' + (updated ? '<a href="/info">Info</a>' : '') + '</nav>'
    return nav + '<main><h1>' + path + '</h1>' + (updated && path === '/' ? 'Updated' : '') + '</main>'
  })
  const before = await scan(url)
  updated = true
  const after = await scan(url)
  const diff = compare(before, after)
  assert.equal(diff.added.length, 1)
  assert.equal(diff.changed.length, 2)
  assert.equal(diff.changed.filter(c => c.reasons.length).length, 1)
  assert.deepEqual(groupNavigation(diff.changed).map(([key, states]) => [key, states.length]), [['Added to navigation · Info', 2]])
})

test('counts only the most specific source route and excludes error documents', async t => {
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html')
    if (req.url === '/') return res.end('<a href="/projects/new">Draft</a><a href="/missing">Help</a><a href="/orders/7">Order</a>')
    if (req.url === '/missing') res.statusCode = 404
    res.end('<h1>' + req.url + '</h1>')
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const map = await scan('http://127.0.0.1:' + (server.address() as AddressInfo).port)
  map.source = { truncated: false, routes: ['/', '/*', '/projects/:id', '/projects/new', '/missing', '/orders/:id', '/orders/:number']
    .map(path => ({ path, file: 'routes.tsx' })) }
  assert.deepEqual(map.states.map(s => s.heading), ['', '/projects/new', '/orders/7'])
  assert.deepEqual(routeCoverage(map).filter(r => r.reached).map(r => r.path), ['/', '/projects/new'])
  assert.match(groupReasons(map, 'failed')[0].reason, /destination page returned HTTP 404/)
})

test('uses local route declarations to prioritize real links and reports gaps without probing them', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'statewalk-source-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  await mkdir(join(folder, 'src/app/(team)/projects/[project]'), { recursive: true })
  await writeFile(join(folder, 'src/app/(team)/projects/[project]/page.tsx'), 'throw Error("never run me")')
  await mkdir(join(folder, 'src/pages/api'), { recursive: true })
  await writeFile(join(folder, 'src/pages/index.tsx'), '')
  await writeFile(join(folder, 'src/pages/api/leak.ts'), '')
  await mkdir(join(folder, 'src/routes/docs/[...parts]'), { recursive: true })
  await writeFile(join(folder, 'src/routes/docs/[...parts]/+page.svelte'), '')
  await symlink(folder, join(folder, 'linked'))
  await writeFile(join(folder, 'src/routes.tsx'), `
    // <Route path="/unused"/>
    const app = <Route path="/private"><Route path="details" /></Route>
    const routes = [{path: '/billing', component: Billing}, {path: getRoute(), element: <App/>}]
    const product = {path: '/not-a-route', value: 1}
    throw Error('no execution')
  `)
  const paths: string[] = []
  const url = await fixture(t, path => {
    paths.push(path)
    return path === '/' ? '<button>Help</button><a href="/projects/28">Open project</a>' : '<h1>Project</h1>'
  })
  const map = newMap({ url, scope: { maxActions: 1, waitMs: 60 } })
  map.source = await sourceRoutes(folder)
  assert.equal(map.source.truncated, false)
  assert.deepEqual(map.source.routes.map(r => r.path).sort(), ['/', '/billing', '/docs/+', '/private', '/private/details', '/projects/:project'])
  await discover(map, { saveImage: async () => {} })
  assert.deepEqual(routeCoverage(map).filter(r => r.reached).map(r => r.path).sort(), ['/', '/projects/:project'])
  assert.equal(map.states.length, 2)
  assert.deepEqual(paths, ['/', '/projects/28'])
  assert.doesNotMatch(JSON.stringify(map.source), /never run me|statewalk-source-/)
  assert.equal(newMap({ url }, map).source?.reused, true)
})

test('full scan inspects each sibling, samples matching outcomes and follows an outlier several clicks deep', async t => {
  const url = await fixture(t, path => {
    if (path === '/') return Array.from({ length: 6 }, (_, i) => '<a href="/guides/' + i + '">Guide ' + i + '</a>').join('') +
      '<a href="/billing">Billing</a><a href="/remove">Remove account</a>'
    if (path === '/billing') return '<h1>Billing</h1>'
    return '<main><h1>Guide ' + path.slice(-1) + '</h1><button onclick="help.showModal()">Help</button>' +
      '<dialog id="help" aria-label="About">Welcome</dialog>' +
      (path === '/guides/5' ? '<button onclick="detail.hidden=false">Eligibility</button>' +
        '<button id="detail" hidden onclick="result.showModal()">Preview</button>' +
        '<dialog id="result" aria-label="Available plans">Starter</dialog>' : '') + '</main>'
  })
  const map = await scan(url, { exploration: 'full' })
  const groups = groupReasons(map, 'grouped')
  assert.equal(groups.find(g => g.reason === 'Similar pages')?.count, 3)
  const skipped = map.states.find(s => s.heading === 'Guide 4' && s.kind === 'Page')!
  const outcome = skipped.actions[0].outcome
  assert.equal(outcome.kind, 'grouped')
  assert.equal(new Set(outcome.examples?.map(e => e.from)).size, 2)
  assert.ok(skipped.similarTo)
  const different = map.states.find(s => s.heading === 'Guide 5' && s.kind === 'Page')!
  assert.deepEqual(pageDifferences(map).map(row => [row.state.id, row.count, row.detail]),
    [[different.id, 5, 'Extra control · Eligibility']])
  assert.equal(different.similarTo, undefined)
  assert.equal(different.actions[0].outcome.kind, 'state')
  const plans = map.states.find(s => s.focus === 'Available plans')!
  assert.deepEqual(stepsOf(map, plans).map(a => a.name), ['Guide 5', 'Eligibility', 'Preview'])
  assert.ok((await replay(map, plans)).steps.every(step => step.match))
  assert.equal(countMap(map).failed, 0)
  assert.equal(countMap(map).limited, 0)
  assert.deepEqual(pathInventory(map), { visited: 8, total: 8, missing: [] })
  assert.ok(map.states.findIndex(s => s.heading === 'Billing') < map.states.findIndex(s => s.heading === 'Guide 2'))
})

test('full scan keeps investigating identical controls if the first two results disagree', async t => {
  const url = await fixture(t, path => {
    if (path === '/') return ['a', 'b', 'c', 'd'].map(k => '<a href="/reports/' + k + '">' + k + '</a>').join('')
    return '<button onclick="document.body.innerHTML=\'&lt;h1&gt;Report \' + location.pathname.slice(-1) + \'&lt;/h1&gt;\'">Details</button>'
  })
  const map = await scan(url, { exploration: 'full' })
  assert.equal(map.states.filter(s => s.similarTo).length, 3)
  assert.equal(countMap(map).grouped, 0)
  assert.equal(map.states.filter(s => s.heading.startsWith('Report')).length, 4)
})

test('a plain-text exception after two matching invoices still gets explored', async t => {
  const url = await fixture(t, path => {
    if (path === '/') return [1, 2, 3, 4].map(i => '<a href="/invoices/' + i + '">Invoice ' + i + '</a>').join('')
    return `<main><h1>Invoice ${path.at(-1)}</h1><span id="statusText">${path.endsWith('4') ? 'Overdue' : 'Paid'}</span>
      <button onclick="openDetails()">Details</button>
      <script>function openDetails() {
        const label = statusText.textContent === 'Paid' ? 'Receipt' : 'Payment options'
        document.body.innerHTML = '<h1>' + label + '</h1>'
      }</script></main>`
  })
  const map = await scan(url, { exploration: 'full' })
  const exception = map.states.find(s => s.heading === 'Payment options')!
  assert.ok(exception)
  assert.deepEqual(stepsOf(map, exception).map(a => a.name), ['Invoice 4', 'Details'])
  assert.equal(countMap(map).grouped, 1)
  assert.equal(countMap(map).failed, 0)
  assert.deepEqual(pageDifferences(map).map(row => row.state.heading), ['Invoice 4'])
  assert.ok(!JSON.stringify(map).includes('Overdue'))
})

test('a status used as a page slug is not automatically treated as a record name', async t => {
  const url = await fixture(t, path => path === '/' ?
    ['paid', 'settled', 'overdue'].map(name => '<a href="/orders/' + name + '">' + name + '</a>').join('') :
    `<h1>${path.slice(8)}</h1><button onclick="details()">Details</button>
    <script>function details() {document.body.innerHTML = location.pathname.endsWith('overdue') ?
      '<h1>Payment options</h1>' : '<h1>Receipt</h1>'}</script>`)
  const map = await scan(url, { exploration: 'full' })
  assert.equal(countMap(map).grouped, 0)
  assert.ok(map.states.some(s => s.heading === 'Payment options'))
})

test('samples repeated record details without discarding unrelated numbers in the result', async t => {
  let prices = false
  const url = await fixture(t, path => path === '/' ?
    [1, 2, 3, 4].map(i => '<a href="/items/' + i + '">Item ' + i + '</a>').join('') :
    `<h1>Item ${path.at(-1)}</h1><button onclick="details()">Details</button><script>
      function details() { const id = location.pathname.at(-1)
        document.body.innerHTML='<h1>Details for item '+id+'</h1>' + (${prices} ? 'Price $'+id : '')
      }
    </script>`)
  const map = await scan(url, { exploration: 'full' })
  assert.equal(countMap(map).grouped, 2)
  assert.equal(map.states.filter(s => s.heading.startsWith('Details')).length, 2)
  prices = true
  const changed = await scan(url, { exploration: 'full' })
  assert.equal(countMap(changed).grouped, 0)
  assert.equal(changed.states.filter(s => s.heading.startsWith('Details')).length, 4)
})

test('samples matching root profiles with record-specific links and follows the profile with an extra action', async t => {
  const members = ['vaibhav0806', 'pratikbin', 'casey', 'robin', 'taylor']
  const url = await fixture(t, path => {
    if (path === '/') return members.map(user => '<a href="/' + user + '">' + user + '</a>').join('')
    const [profile, tab] = path.split('?tab=')
    if (tab) return '<h1>' + profile.slice(1) + '</h1><p>' + tab + '</p>'
    return `<main><h1>${profile.slice(1)}</h1>
      <nav><a href="${profile}?tab=repositories">Repositories</a><a href="${profile}?tab=stars">Stars</a></nav>
      <button onclick="about.showModal()">About</button><dialog id="about" aria-label="About">Member</dialog>
      ${profile === '/taylor' ? '<button onclick="access.showModal()">Access</button><dialog id="access" aria-label="Permissions">Owner</dialog>' : ''}
      </main>`
  })
  const map = await scan(url, { exploration: 'full' })
  const profiles = map.states.filter(s => s.path.length === 1)
  assert.equal(profiles.length, 5)
  assert.equal(profiles.filter(s => s.similarTo).length, 3)
  assert.equal(profiles.filter(s => s.actions.find(a => a.name === 'About')?.outcome.kind === 'grouped').length, 2)
  assert.equal(profiles.filter(s => s.actions.find(a => a.name === 'Stars')?.outcome.kind === 'grouped').length, 2)
  const permissions = map.states.find(s => s.focus === 'Permissions')!
  assert.deepEqual(stepsOf(map, permissions).map(a => a.name), ['taylor', 'Access'])
  assert.ok((await replay(map, permissions)).steps.every(s => s.match))
  assert.equal(countMap(map).failed, 0)
})

test('recognizes shared profile tabs across different content, preserves counts and separates organizations', async t => {
  const url = await fixture(t, path => {
    if (path === '/') return '<a href="/alice">@alice</a><a href="/bob">@bob</a><a href="/company">@company</a>'
    const label = path.slice(1)
    if (label.includes('?')) return '<h1>' + label + '</h1>'
    const count = label === 'alice' ? 19 : 37
    return `<h1>${label}</h1><nav>
      <a href="${path}?tab=repositories">Repositories ${count}</a>
      <a href="${path}?tab=projects">Projects</a>
      <a href="${path}?tab=${label === 'company' ? 'members' : 'stars'}">${label === 'company' ? 'Members' : 'Stars'}</a>
      <a href="${path}?tab=overview&org=${label}">@${label}</a>
      </nav>${label === 'bob' ? '<button onclick="details.showModal()">Access</button><dialog id="details">Member</dialog>' : ''}`
  })
  const map = await scan(url, { exploration: 'full' })
  const menus = sharedNavigation(map)
  assert.equal(menus.length, 1)
  assert.deepEqual(menus[0].labels, ['Repositories', 'Projects', 'Stars'])
  assert.deepEqual(menus[0].pages.map(s => s.heading), ['alice', 'bob'])
  assert.deepEqual(menus[0].pages.map(s => s.actions[0].name), ['Repositories 19', 'Repositories 37'])
  assert.ok(map.states.some(s => s.kind === 'Dialog'))
  assert.ok(map.states.some(s => s.heading === 'company?tab=members'))
  assert.equal(countMap(map).grouped, 0)
})

test('a directory of root-level handles cannot starve the next section of a small scan', async t => {
  const url = await fixture(t, path => path !== '/' ? '<h1>' + path + '</h1>' :
    ['alice', 'bob', 'cecil', 'dora'].map(name => '<a href="/' + name + '">@' + name + '</a>').join('') +
    '<a href="/tools/estimate">Estimator</a>')
  const map = await scan(url, { exploration: 'full', maxStates: 3 })
  assert.deepEqual(map.states.map(s => s.heading), ['', '/alice', '/tools/estimate'])
})

test('full scan treats required fields, status, disabled actions and link targets as meaningful differences', async t => {
  const url = await fixture(t, path => {
    if (path === '/') return Array.from({ length: 7 }, (_, i) => '<a href="/workspace/' + i + '">Workspace ' + i + '</a>').join('')
    if (path === '/special') return '<h1>New area</h1>'
    const id = Number(path.slice(-1))
    return '<h1>Account ' + id + '</h1><form><input type="text" name="q" placeholder="Name" ' +
      (id === 3 ? 'required' : '') + '></form><div role="status">' + (id === 4 ? 'Overdue' : 'Paid') + '</div>' +
      '<button>Search</button><button ' + (id === 5 ? 'disabled' : '') + '>Help</button>' +
      (id === 6 ? '<a href="/special">Access</a>' : '')
  })
  const map = await scan(url, { exploration: 'full' })
  assert.equal(map.states.filter(s => s.similarTo).length, 2)
  assert.deepEqual(pageDifferences(map).map(d => d.detail).sort(), [
    'Different control · Help', 'Different control · Name', 'Different status or alert', 'Extra control · Access',
  ])
  for (const state of map.states.filter(s => /^Account [3456]$/.test(s.heading)))
    assert.equal(state.actions.find(a => a.name === 'Search')!.outcome.kind, 'unchanged')
  assert.ok(map.states.some(state => state.heading === 'New area'))
  assert.equal(countMap(map).failed, 0)
})

test('full scan finds new sections before repeated choices and reports unvisited targets once', async t => {
  const url = await fixture(t, path => path === '/' ?
    Array.from({ length: 12 }, (_, i) => '<input aria-label="Pick ' + i + '" type="radio" name="q">').join('') +
    '<a href="/guide/1">First</a><a href="/guide/2">Second</a><a href="/guide/2">Other</a>' +
    '<a href="/billing">Billing</a><a href="https://example.com">External</a>' : '<h1>' + path + '</h1>')
  const map = await scan(url, { exploration: 'full', maxStates: 3 })
  assert.deepEqual(map.states.map(s => s.heading), ['', '/guide/1', '/billing'])
  assert.equal(map.resumable, true)
  const report = pathInventory(map)
  assert.equal(report.visited, 3)
  assert.equal(report.total, 4)
  assert.deepEqual(report.missing.map(p => p.path), ['/guide/2'])
})

test('full scan balances links, menus and multi-step interactions even when a tab reveals many disclosures', async t => {
  const url = await fixture(t, path => {
    if (path === '/') return '<nav><button aria-expanded="false" onclick="menu.showModal()">Search</button>' +
      '<dialog id="menu" aria-label="Search projects">Search</dialog></nav><main>' +
      '<a href="/guide">Guide</a><a href="/repo">Repository</a>' +
      Array.from({ length: 35 }, (_, i) => '<a href="/item' + i + '/info">Item ' + i + '</a>').join('') + '</main>'
    if (path === '/guide') return '<main><button role="tab" onclick="faq.hidden=false">FAQ</button><div id="faq" hidden>' +
      Array.from({ length: 20 }, (_, i) => '<details><summary>Why ' + i + ' works</summary>Info</details>').join('') + '</div></main>'
    if (path === '/repo') return `<main><button aria-expanded="false" onclick="this.setAttribute('aria-expanded','true');cli.hidden=false">Code</button>
      <button id="cli" aria-pressed="false" hidden onclick="this.setAttribute('aria-pressed','true');document.querySelector('dialog').showModal()">CLI</button>
      <dialog aria-label="Clone command">Example</dialog></main>`
    return '<h1>' + path + '</h1>'
  })
  const map = await scan(url, { exploration: 'full', maxStates: 10 })
  assert.ok(map.states.some(s => s.focus === 'Search projects'))
  const command = map.states.find(s => s.focus === 'Clone command')!
  assert.ok(command, JSON.stringify(map.states.map(s => stepsOf(map, s).map(a => a.name))))
  assert.deepEqual(stepsOf(map, command).map(a => a.name), ['Repository', 'Code', 'CLI'])
  assert.ok(map.states.some(s => s.heading.startsWith('/item')))
  assert.ok(map.states.filter(s => s.focus.startsWith('Why ')).length <= 2)
  const coverage = interactionCoverage(map)
  assert.equal(coverage.links + coverage.controls, countMap(map).transitions + countMap(map).unchanged)
  assert.equal(coverage.depth, Math.max(...map.states.map(s => s.path.length)))
  assert.ok(coverage.examples.some(sample => sample.to === command && sample.action.name === 'CLI'))
  assert.equal(coverage.views.get('Dialog'), 2)
  assert.ok((await replay(map, command)).steps.every(s => s.match))
})

test('groups a proven link behind an open navigation menu while still exploring new destinations', async t => {
  const url = await fixture(t, path => path === '/' ?
    `<nav><button aria-expanded="false" onclick="this.setAttribute('aria-expanded','true');extra.hidden=false">Products</button>
      <a id="extra" href="/new" hidden>Details</a></nav><main><a href="/story">Details</a></main>` :
    '<h1>' + path + '</h1>')
  const map = await scan(url, { exploration: 'full', maxDepth: 2, pathIntervalSeconds: 1 })
  const menu = map.states.find(s => s.kind === 'Panel')!
  assert.ok(map.states.some(s => s.heading === '/new'))
  assert.deepEqual(menu.actions.find(a => a.href === '/story')?.outcome,
    { kind: 'grouped', reason: 'Link behind a menu', examples: [{ from: 's1', index: 1 }] })
  assert.equal(interactionCoverage(map).links, 2)
})

test('a vanished feed entry suspends its dependent paths without losing the original evidence', async t => {
  let visits = 0
  const url = await fixture(t, path => {
    if (path === '/') return (++visits <= 2 ? '<a href="/story">Latest activity</a>' : '') +
      '<a href="/help">Help</a>'
    if (path === '/help') return '<h1>Help</h1>'
    return '<h1>Activity</h1>' + ['History', 'Details', 'Members', 'Summary'].map(title =>
      '<a href="/' + title + '">' + title + '</a>').join('')
  })
  const map = await scan(url, { exploration: 'full', pathIntervalSeconds: 1 })
  assert.equal(map.states[1].heading, 'Activity')
  assert.ok(map.states.some(s => s.heading === 'Help'))
  assert.equal(countMap(map).failed, 1)
  assert.equal(groupReasons(map, 'limited').find(g => g.reason === 'Earlier step unavailable')?.count, 3)
  assert.equal(map.traffic?.starts, 4)
  assert.equal(map.states[0].actions[0].outcome.kind, 'state')
  for (const { outcome } of map.states[1].actions)
    assert.deepEqual('at' in outcome && outcome.at, { from: 's1', index: 0 })
})

test('a changed intermediate view defers only paths through the unavailable step', async t => {
  let visits = 0
  const url = await fixture(t, path => {
    if (path === '/') return '<a href="/education">Education</a>'
    if (path === '/education') return '<p role="alert">' + (++visits === 1 ? 'Open' : 'Closed') +
      '</p><a href="/teachers">Teachers</a>'
    return '<h1>Teachers</h1><button>Plans</button><button>Benefits</button><button>Training</button>'
  })
  const map = await scan(url, { exploration: 'full', pathIntervalSeconds: 1 })
  assert.equal(map.states[2].heading, 'Teachers')
  assert.equal(countMap(map).failed, 1)
  assert.equal(map.states[2].actions[0].outcome.kind, 'unchanged')
  assert.equal(groupReasons(map, 'limited').find(g => g.reason === 'Earlier step unavailable')?.count, 1)
  for (const { outcome } of map.states[2].actions.slice(1))
    assert.deepEqual('at' in outcome && outcome.at, { from: 's2', index: 0 })
})

test('a directory gets a second main-content sample before global links and self-links', async t => {
  const url = await fixture(t, path => path === '/' ?
    `<header><a href="/news">News</a><a href="/contact">Contact</a></header>
     <main><a href="/">Directory</a><button>Block or report user</button>
     <a href="/ada">@ada</a><a href="/grace">@grace</a><a href="/linus">@linus</a></main>` :
    '<h1>' + path + '</h1>')
  const map = await scan(url, { exploration: 'full', pathIntervalSeconds: 1, maxActions: 3 })
  assert.deepEqual(map.states.slice(1).map(s => s.heading), ['/ada', '/grace', '/news'])
  assert.equal(map.states[0].actions.find(a => a.name === 'Block or report user')!.outcome.kind, 'skipped')
})

test('a short scan reaches the main content before competing links in a banner and header', async t => {
  const url = await fixture(t, path => path === '/' ?
    `<aside><a href="/help/cookies">View cookies</a></aside>
     <header><nav><a href="/welcome">Welcome</a></nav></header>
     <main><a href="/browse/benefits">Benefits</a><a href="/browse/education">Education</a></main>` :
    '<h1>' + path + '</h1>')
  const map = await scan(url, { exploration: 'full', maxStates: 2 })
  assert.equal(map.states[1].heading, '/browse/benefits')
  assert.equal(countMap(map).limited, 3)
})

test('a long category list with index documents leaves room for an individual product', async t => {
  const url = await fixture(t, path => path === '/' ?
    ['art', 'travel', 'history', 'nature', 'food'].map(s => '<a href="/books/category/' + s + '/index.html">' + s + '</a>').join('') +
      '<a href="/books/a-good-book/index.html">A good book</a>' : '<h1>' + path + '</h1>')
  const map = await scan(url, { exploration: 'full', maxStates: 3 })
  assert.deepEqual(map.states.map(s => s.heading), ['', '/books/category/art/index.html', '/books/a-good-book/index.html'])
})

test('reordered filters only share follow-up work after the pages render the same content', async t => {
  const paths = ['size=M&color=blue', 'color=blue&size=M', 'size=S&color=blue', 'color=blue&size=S',
    'size=M&size=L', 'size=L&size=M']
  const url = await fixture(t, path => path === '/' ?
    paths.map((query, i) => '<a href="/shop?' + query + '">Filters ' + i + '</a>').join('') :
    '<h1>Shirts</h1><span>' + (path === '/shop?' + paths[3] ? 'Unavailable' : 'Available') +
    '</span><button onclick="sizes.showModal()">Size guide</button><dialog id="sizes" aria-label="Sizing">Chart</dialog>')
  const map = await scan(url, { exploration: 'full' })
  const pages = map.states.filter(s => s.path.length === 1)
  assert.equal(pages.length, paths.length)
  assert.equal(countMap(map).grouped, 1)
  const result = pages.find(s => s.url.endsWith(paths[1]))!.actions[0].outcome
  assert.equal(result.kind, 'grouped')
  assert.equal(result.reason, 'Reordered filters')
  assert.deepEqual(result.examples, [{ from: pages.find(s => s.url.endsWith(paths[0]))!.id, index: 0 }])
  assert.equal(map.states.filter(s => s.kind === 'Dialog').length, 5)
  assert.equal(countMap(map).failed, 0)
  assert.ok((await replay(map, pages.find(s => s.url.endsWith(paths[1]))!)).steps.every(s => s.match))
})

test('repeated review steps keep their continuations until the actual outcomes are known', async t => {
  const url = await fixture(t, path => path === '/' ?
    [1, 2, 3].map(i => '<a href="/cases/' + i + '">Case ' + i + '</a>').join('') :
    `<h1>Case ${path.at(-1)}</h1><button onclick="review()">Review</button>
    <script>
      function review(){document.body.innerHTML='<h1>Review</h1><button onclick="details()">Details</button>'}
      function details(){document.body.innerHTML='<h1>'+(location.pathname.endsWith('/3')?'Exception':'Standard')+'</h1>'}
    </script>`)
  const map = await scan(url, { exploration: 'full' })
  assert.ok(map.states.some(s => s.heading === 'Exception'))
  assert.equal(countMap(map).failed, 0)
})

test('full scan explores dependent radio questions before setting aside repeated answers', async t => {
  const url = await fixture(t, `
    <h1>Quote</h1>
    <label><input type=radio name=plan>Basic</label>
    <label><input type=radio id=pro name=plan>Professional</label>
    <label><input type=radio id=annual name=billing>Annual</label>
    <label><input type=radio name=billing>Monthly</label>
    <button id=preview hidden onclick="quote.showModal()">Preview annual quote</button>
    <dialog id=quote aria-label="Annual price">12 months</dialog>
    <script>document.onchange=()=>{preview.hidden=!(pro.checked && annual.checked)}</script>`)
  const map = await scan(url, { exploration: 'full' })
  const special = map.states.find(s => s.focus === 'Annual price')
  assert.ok(special, 'A specific pair of answers reveals the preview.')
  assert.equal(special.path.length, 3)
  assert.equal(countMap(map).failed, 0)
  assert.ok(countMap(map).grouped > 0)
})

test('full scan recognizes custom actions behind matching links and buttons on a later sibling', async t => {
  const url = await fixture(t, path => {
    if (path === '/') return '<a href="/help">Help</a>' + [1, 2, 3, 4].map(i => '<a href="/case/' + i + '">' + i + '</a>').join('')
    if (path === '/help') return '<h1>General help</h1>'
    const different = path === '/case/4'
    return '<h1>Case ' + path.slice(-1) + '</h1><a href="/help" ' +
      (different ? 'onclick="event.preventDefault();access.showModal()"' : '') + '>Help</a>' +
      '<button onclick="' + (different ? 'exception' : 'normal') + '.showModal()">Open</button>' +
      '<dialog id="normal" aria-label="Summary">Ready</dialog><dialog id="access" aria-label="Check access">Access</dialog>' +
      '<dialog id="exception" aria-label="Investigation">More</dialog>'
  })
  const map = await scan(url, { exploration: 'full' })
  assert.ok(map.states.some(s => s.focus === 'Investigation'))
  assert.ok(map.states.some(s => s.focus === 'Check access'))
  assert.ok(groupReasons(map, 'grouped').some(g => g.reason === 'Similar pages'))
  assert.ok(!JSON.stringify(map).includes('showModal'))
})

test('full scan follows a newly exposed multi-step flow before exhausting a long list of siblings', async t => {
  const url = await fixture(t, path => {
    if (path === '/') return Array.from({ length: 30 }, (_, i) => '<a href="/catalog/' + i + '">Item ' + i + '</a>').join('')
    if (path !== '/catalog/1') return '<h1>Item ' + path.slice(9) + '</h1>'
    return `<h1 id="stage">Item 1</h1>
      <label><input type="radio" name="plan" onchange="advance.hidden=false">Team</label>
      <label><input type="radio" name="plan">Personal</label>
      <button id="advance" hidden onclick="stage.textContent=stage.textContent==='Item 1'?'Team size':'Team quote'">Next</button>`
  })
  const map = await scan(url, { exploration: 'full', maxStates: 14 })
  const quote = map.states.find(s => s.heading === 'Team quote')
  assert.ok(quote)
  assert.deepEqual(stepsOf(map, quote).map(a => a.name), ['Item 1', 'Team', 'Next', 'Next'])
  assert.equal(countMap(map).failed, 0)
  assert.ok(map.states.some(s => s.heading === 'Item 6'))
})

test('full scan leaves space for a new section and a workflow below hundreds of repeated links', async t => {
  const url = await fixture(t, path => path === '/' ?
    Array.from({ length: 230 }, (_, i) => '<a href="/guides/' + i + '">Guide ' + i + '</a> ').join('') +
    '<a href="/tools/quote">Quotes</a><button onclick="intro.showModal()">Introduction</button>' +
    '<dialog id="intro" aria-label="Start here">Welcome</dialog>' : '<h1>' + path + '</h1>')
  const map = await scan(url, { exploration: 'full', maxStates: 4 })
  const [root] = map.states
  assert.equal(root.actions.length, 200)
  assert.equal(root.omitted, 32)
  assert.ok(map.states.some(s => s.heading === '/tools/quote'))
  const intro = map.states.find(s => s.focus === 'Start here')
  assert.ok(intro)
  assert.ok((await replay(map, intro)).steps.every(s => s.match))
})

test('full scan continues a deep path in place and can replay it from a clean page', async t => {
  const url = await fixture(t, path => path === '/' ? '<a href="/setup">Setup</a>' :
    `<button onclick="this.remove();next.hidden=false">Choose</button>
     <button hidden id="next" onclick="review.showModal()">Review</button>
     <dialog id="review" aria-label="Check details">Ready</dialog>`)
  const map = await scan(url, { exploration: 'full' })
  assert.equal(map.states.length, 4)
  assert.equal(map.traffic?.starts, 2)
  assert.equal(map.traffic?.continued, 2)
  assert.ok((await replay(map, map.states[3])).steps.every(s => s.match))
})

test('full scan compares hash-routed siblings and keeps a different tab independent', async t => {
  const url = await fixture(t, `
    <main id="app">
      ${['1', '2', '3', '4', '5', '6?tab=history'].map(id => '<a href="#/orders/' + id + '">' + id + '</a>').join('')}
    </main>
    <script>
      window.onhashchange=()=>{
        app.innerHTML='<h1>Order '+location.hash.slice(9)+'</h1><button>Details</button>'+
          (location.hash==='#/orders/5'?'<button onclick="invoice.showModal()">Preview</button>':'')+
          '<dialog id="invoice" aria-label="Invoice">Terms</dialog>'
      }
    </script>`)
  const map = await scan(url, { exploration: 'full' })
  assert.equal(pathInventory(map).visited, 7)
  assert.equal(countMap(map).grouped, 2)
  assert.equal(map.states.find(s => s.url.endsWith('?tab=history'))?.similarTo, undefined)
  assert.deepEqual(pageDifferences(map).map(d => d.detail), ['Extra control · Preview'])
  assert.ok(map.states.some(s => s.focus === 'Invoice'))
})
