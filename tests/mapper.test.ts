import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { countMap, describeAmbiguity, followPath, groupReasons, pageDifferences, pathInventory, routeCoverage, stepsOf, titleOf, type Scope, type Screen } from '../src/model.ts'
import { discover, newMap, replay } from '../src/mapper.ts'
import { retryWindow } from '../src/browser.ts'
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
  reject(a => { a.map.states[1].actions[0].outcome = { kind: 'grouped', reason: 'Duplicate', examples: [{ from: 's99', index: 2 }] } })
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
]) {
  test('stops after HTTP 429 (' + source.toLowerCase() + ') without recording an error screen', async t => {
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
    const map = await scan('http://127.0.0.1:' + (server.address() as AddressInfo).port, { pathIntervalSeconds: 1 })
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
