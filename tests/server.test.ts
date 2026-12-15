import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { setTimeout } from 'node:timers/promises'
import { chromium, type Browser } from 'playwright'
import { Library } from '../src/library.ts'
import { newMap, parseScope, parseUrl, replay } from '../src/mapper.ts'
import { countMap, journeyMatches, type Job, type Snapshot } from '../src/model.ts'
import { serve } from '../src/server.ts'
import { suggest } from '../src/planner.ts'

async function temporaryLibrary(t: TestContext) {
  const folder = await mkdtemp(join(tmpdir(), 'statewalk-test-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  return new Library(folder)
}

async function viewer(t: TestContext, sourceFolder?: string) {
  const library = await temporaryLibrary(t)
  const { origin, server, abort } = await serve(0, library, sourceFolder)
  t.after(() => { abort(); server.close() })
  const api = (endpoint: string, data?: unknown, source = origin) =>
    fetch(origin + '/api/' + endpoint, data === undefined ? {} : {
      method: 'POST', headers: { origin: source, 'content-type': 'application/json' }, body: JSON.stringify(data),
    })
  async function waitForJob(expected: Job['status'] = 'complete'): Promise<Job> {
    for (let i = 0; i < 300; i++) {
      const job: Job = await (await api('job')).json()
      if (job.status !== 'running') {
        assert.equal(job.status, expected, job.message)
        return job
      }
      await setTimeout(100)
    }
    throw new Error('Browser job did not finish')
  }
  async function prompt(after?: string) {
    for (let i = 0; i < 200; i++) {
      const job: Job = await (await api('job')).json()
      assert.equal(job.status, 'running', job.message)
      if (job.prompt && job.prompt.id !== after) return { ...job, prompt: job.prompt }
      await setTimeout(50)
    }
    throw new Error('No prompt appeared')
  }
  return { library, origin, api, waitForJob, prompt }
}

test('validates the browser scope and URL before starting', () => {
  for (const url of ['ftp://localhost', 'javascript:void(0)', 'https://person:pass@example.org', '/']) {
    assert.throws(() => parseUrl(url))
  }
  assert.equal(parseUrl('http://localhost:3000').href, 'http://localhost:3000/')
  for (const value of [1.5, 0, -3, 101, NaN]) assert.throws(() => parseScope({ maxStates: value }))
  assert.throws(() => parseScope({ waitMs: 8 }))
  assert.equal(parseScope().exploration, 'focused')
  assert.equal(parseScope({ exploration: 'all' }).exploration, 'all')
  assert.throws(() => parseScope(JSON.parse('{"exploration":"other"}')), /focused or all/)
  assert.throws(() => parseScope({ pathIntervalSeconds: 61 }))
  assert.throws(() => parseScope({ pathIntervalSeconds: -1 }))
  assert.equal(parseScope({ maxDepth: 0 }).maxDepth, 0)
  for (const host of ['localhost', '127.0.0.1', '[::1]'])
    assert.equal(newMap({ url: 'http://' + host }).scope.pathIntervalSeconds, 0)
  const url = 'https://app.example'
  const map = newMap({ url, scope: { pathIntervalSeconds: 0 } })
  assert.equal(map.scope.pathIntervalSeconds, 3)
  map.rateLimit = { source: 'Start page', retryAt: Date.now(), serverDirected: false }
  assert.equal(newMap({ url }, map).scope.pathIntervalSeconds, 6)
  assert.equal(newMap({ url: 'https://localhost.example' }, map).scope.pathIntervalSeconds, 3)
  assert.equal(newMap({ url, scope: { pathIntervalSeconds: 12 } }, map).scope.pathIntervalSeconds, 12)
})

test('the viewer uses only its configured source folder and named GET form cases', async t => {
  const root = (await temporaryLibrary(t)).root
  await writeFile(join(root, 'app.tsx'), 'const app = <Route path="/results" />')
  const { api, waitForJob } = await viewer(t, root)
  const plain = await viewer(t)
  assert.deepEqual(await (await plain.api('source')).json(), { available: false })
  assert.deepEqual(await (await api('source')).json(), { available: true })
  const requests: string[] = []
  const server = createServer((req, res) => {
    requests.push(req.method + ' ' + req.url)
    res.setHeader('content-type', 'text/html')
    res.end(req.url === '/' ? '<form action="/results"><input name="q"><button>Find</button></form>' : '<h1>Results</h1>')
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const item = { name: 'Search', path: '/', submit: 'Find', method: 'GET', action: '/results', fields: { q: 'Swell' } }
  const input = { url, useSource: true, source: 'should-never-be-opened', scope: { waitMs: 60 }, forms: { origin: url, forms: [item] } }
  assert.equal((await plain.api('scan', input)).status, 400)
  const post = await api('scan', { ...input, allowLocalPosts: true, forms: { origin: url, forms: [{ ...item, method: 'POST' }] } })
  assert.equal(post.status, 400)
  assert.match((await post.json()).error, /--allow-local-posts/)
  assert.equal((await api('scan', input)).status, 202)
  const map = (await waitForJob()).snapshot!
  assert.deepEqual(map.source?.routes, [{ path: '/results', file: 'app.tsx:1' }])
  assert.equal(map.states[1].heading, 'Results')
  assert.equal((await api('scan', { url, previous: map.id })).status, 400)
  assert.equal((await api('replay', { map: map.id, state: 's2' })).status, 400)
  const wrong = { origin: url, forms: [{ ...item, fields: { q: 'Changed' } }] }
  assert.equal((await api('replay', { map: map.id, state: 's2', forms: wrong })).status, 400)
  assert.equal((await api('replay', { map: map.id, state: 's2', forms: input.forms })).status, 202)
  assert.deepEqual((await waitForJob()).replay!.steps.map(s => s.match), [true, true])
  assert.deepEqual(requests, ['GET /', 'GET /results?q=Swell', 'GET /', 'GET /results?q=Swell'])
})

test('persists a site cooldown for new scans and replays without sending another request', async t => {
  const { library, api, waitForJob } = await viewer(t)
  let attempts = 0
  const server = createServer((req, res) => {
    if (++attempts === 1) {
      res.setHeader('content-type', 'text/html')
      return res.end('<button>Details</button><button>Prices</button>')
    }
    res.writeHead(429, { 'retry-after': '90' })
    res.end('Too many requests')
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const now = Date.now()
  await api('scan', { url, scope: { pathIntervalSeconds: 1, waitMs: 60 } })
  const map = (await waitForJob()).snapshot!
  assert.equal(attempts, 2)
  assert.equal(map.rateLimit?.source, 'Start page')
  assert.ok(map.rateLimit.retryAt >= now + 90_000)
  assert.equal(countMap(map).failed, 1)
  assert.equal(countMap(map).limited, 1)
  await api('replay', { map: map.id, state: 's1' })
  assert.match((await waitForJob('failed')).message, /HTTP 429/)
  const another = new Library(library.root)
  await assert.rejects(another.scan(newMap({ url: url + '/other' })), /HTTP 429/)
  assert.equal(attempts, 2)
  assert.equal((await another.list()).length, 1)
})

test('respects a rate limit on the very first visit without saving an empty map', async t => {
  const library = await temporaryLibrary(t)
  let attempts = 0
  const server = createServer((_, res) => {
    attempts++
    res.writeHead(429)
    res.end('Too many requests')
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  await assert.rejects(library.scan(newMap({ url })), /start page returned HTTP 429/)
  await assert.rejects(library.scan(newMap({ url })), /HTTP 429/)
  assert.equal(attempts, 1)
  assert.deepEqual(await library.list(), [])
})

test('persists the chosen baseline, replays alternate paths, and removes a snapshot and its last replay', async t => {
  const { origin, library, api, waitForJob } = await viewer(t)
  const url = origin + '/example/'
  const scope = { waitMs: 75, maxDepth: 2 }
  async function scan(input: object): Promise<Snapshot> {
    const response = await api('scan', { url, name: 'Orbit', scope, ...input })
    assert.equal(response.status, 202)
    return (await waitForJob()).snapshot!
  }
  const original = await scan({})
  assert.equal(original.states.length, 9)
  assert.equal(countMap(original).failed, 0)
  const tasks = journeyMatches(original, 'Show me the tasks for Forma')
  assert.deepEqual(tasks.map(hit => hit.steps), [['Forma launch', 'Tasks']])
  assert.deepEqual(journeyMatches(original, 'Read brief').map(hit => hit.state.kind), ['Dialog', 'Dialog'])
  assert.equal(journeyMatches(original, 'Payment methods').length, 0)
  assert.deepEqual(journeyMatches(original, 'Team members', ['People']).map(hit => hit.steps), [['People']])
  const changed = await scan({ url: url + '?v=2', previous: original.id, scope: { ...scope, maxDepth: 1 } })
  const limited = await scan({ previous: original.id, scope: { ...scope, maxStates: 3, viewport: 'mobile' } })
  assert.equal(limited.states.length, 3)
  assert.equal(limited.stopReason, 'State limit')
  assert.ok(countMap(limited).limited > 0)
  const list = await library.list()
  assert.deepEqual(list.map(s => s.previous), [original.id, original.id, undefined])
  assert.deepEqual(list.map(s => s.viewport), ['mobile', 'desktop', 'desktop'])
  assert.equal(new Set(list.map(s => s.project)).size, 1)
  assert.deepEqual(await (await api('maps/' + original.id)).json(), original)
  const file = await api('maps/' + original.id + '/s1.jpg')
  assert.equal(file.headers.get('content-type'), 'image/jpeg')
  assert.match(file.headers.get('cache-control')!, /no-store/)
  assert.ok((await file.arrayBuffer()).byteLength > 1000)

  const people = original.states.find(s => s.heading === 'People')!
  const swell = original.states.find(s => s.heading === 'Swell identity' && s.kind === 'Tab')!
  const path = [...swell.path, { from: swell.id, index: swell.actions.findIndex(a => a.name === 'People') }]
  const request = { map: original.id, state: people.id }
  for (const bad of [path.slice(1), swell.path, [{ from: 's1', index: -1 }], Array(21).fill(path[0])]) {
    assert.equal((await api('replay', { ...request, path: bad })).status, 400)
  }
  assert.equal((await api('replay', { ...request, path })).status, 202)
  const trace = (await waitForJob()).replay!
  assert.deepEqual(trace.steps.map(s => s.label), ['Open start page', 'Swell identity', 'People'])
  assert.ok(trace.steps.every(s => s.match))
  assert.equal((await api('remove', { id: original.id })).status, 200)
  assert.equal(await (await api('job')).json(), null)
  assert.equal((await api('maps/' + original.id + '/s1.jpg')).status, 404)
  assert.deepEqual((await library.list()).map(s => s.id), [limited.id, changed.id])
})

test('rejects foreign requests, refuses overlapping jobs and cleans up cancellation', async t => {
  const { library, origin, api, waitForJob } = await viewer(t)
  const input = { url: origin + '/example/', scope: { waitMs: 1000 } }
  assert.equal((await api('scan', input, 'https://outside.invalid')).status, 403)
  assert.equal((await api('scan', { url: origin })).status, 400)
  assert.equal((await api('remove', { id: '..' })).status, 400)
  const job: Job = await (await api('scan', input)).json()
  assert.equal(job.status, 'running')
  assert.equal((await api('scan', input)).status, 400)
  assert.equal((await api('stop', { job: job.id })).status, 200)
  await waitForJob('canceled')
  assert.deepEqual(await readdir(library.root), [])
})

test('a saved test session is needed per run and is excluded from the snapshot', async t => {
  const library = await temporaryLibrary(t)
  const server = createServer((req, res) => {
    const hasSession = req.headers.cookie?.includes('example=local-test-value')
    res.setHeader('content-type', 'text/html')
    res.end(hasSession ? '<h1>Sample workspace</h1>' : '<h1>Public home</h1>')
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const storageState = join(library.root, 'test-session.json')
  await writeFile(storageState, JSON.stringify({
    cookies: [{ name: 'example', value: 'local-test-value', domain: '127.0.0.1', path: '/', expires: -1,
      httpOnly: true, secure: false, sameSite: 'Lax' }], origins: [],
  }))
  const map = await library.scan(newMap({ url, scope: { waitMs: 60, viewport: 'mobile' } }), { storageState })
  assert.equal(map.authenticated, true)
  assert.equal(map.states[0].heading, 'Sample workspace')
  assert.doesNotMatch(JSON.stringify(map), /test-session|local-test-value/)
  await assert.rejects(replay(map, map.states[0]), /storage-state/)
  const trace = await replay(map, map.states[0], { storageState })
  assert.equal(trace.steps[0].match, true)
})

test('guided discovery can pick a later control but never a blocked or stale one', async t => {
  const { origin, api, prompt, waitForJob } = await viewer(t)
  const url = origin + '/example/'
  await api('scan', { url, access: 'guided', scope: { maxActions: 1, waitMs: 55 } })
  const first = await prompt()
  assert.equal(first.prompt.kind, 'review')
  assert.equal(await (await api('job?waiting=' + first.prompt.id)).json(), 'waiting')
  const state = first.snapshot!.states[0]
  const index = state.actions.findIndex(a => a.name.includes('Swell'))
  assert.ok(index > 0 && first.prompt.choices.includes(index))
  const choice = { job: first.id, prompt: first.prompt.id }
  for (const selected of [[-1], [index, index], [0, index], ['0'], null])
    assert.equal((await api('answer', { ...choice, selected })).status, 400)
  assert.equal((await api('answer', { ...choice, selected: [index] })).status, 200)
  const second = await prompt(first.prompt.id)
  assert.equal((await (await api('job?waiting=' + first.prompt.id)).json()).prompt.id, second.prompt.id)
  assert.equal((await api('answer', { ...choice, selected: [0] })).status, 400)
  await api('answer', { job: second.id, prompt: second.prompt.id, selected: [], finish: true })
  const map = (await waitForJob()).snapshot!
  assert.equal(map.states.length, 2)
  assert.equal(map.states[1].path[0].index, index)
  assert.equal(map.guided, true)
  assert.equal(map.authenticated, undefined)
  assert.equal(countMap(map).transitions, 1)
  assert.equal(countMap(map).limited, 0)
})

function signInWindow(t: TestContext) {
  const launch = chromium.launch.bind(chromium)
  let window: Browser
  t.mock.method(chromium, 'launch', async (options: { headless: boolean }) => {
    const browser = await launch({ headless: true })
    if (!options.headless) window = browser
    return browser
  })
  return () => window
}

test('interactive sign-in checks both browsers, only follows approved steps and requires a new login for replay', async t => {
  const { origin, library, api, prompt, waitForJob } = await viewer(t)
  const window = signInWindow(t)
  const url = origin + '/example/?member=1'
  const scan = { url, access: 'signed-in', scope: { waitMs: 65 } }
  await api('scan', scan)
  const initial = await prompt()
  assert.equal(initial.prompt.kind, 'sign-in')
  async function confirm(id: string, step: string, startText = 'Projects') {
    const response = await api('answer', { job: id, prompt: step, startText })
    assert.equal(response.status, 200)
  }
  await confirm(initial.id, initial.prompt.id)
  const retry = await prompt(initial.prompt.id)
  assert.ok(retry.prompt.kind === 'sign-in' && retry.prompt.problem?.includes('sign-in'))
  async function enter() {
    const page = window().contexts()[0].pages()[0]
    await page.getByRole('button', { name: 'Continue as a test member' }).click()
    await page.getByRole('heading', { name: 'Projects' }).waitFor()
    await page.evaluate(() => localStorage.setItem('private-test-key', 'never-include-this-value'))
  }
  await enter()
  await confirm(retry.id, retry.prompt.id, 'missing landing text')
  const wrong = await prompt(retry.prompt.id)
  assert.ok(wrong.prompt.kind === 'sign-in' && wrong.prompt.problem?.includes('expected text'))
  await confirm(wrong.id, wrong.prompt.id)
  const review = await prompt(wrong.prompt.id)
  assert.equal(window().isConnected(), false)
  assert.equal(review.prompt.kind, 'review')
  assert.doesNotMatch(JSON.stringify(review), /private-test-key|never-include-this-value|storageState|startText/)
  const people = review.snapshot!.states[0].actions.findIndex(action => action.name === 'People')
  await api('answer', { job: review.id, prompt: review.prompt.id, selected: [people] })
  const last = await prompt(review.prompt.id)
  await api('answer', { job: last.id, prompt: last.prompt.id, selected: [] })
  const map = (await waitForJob()).snapshot!
  assert.equal(map.authenticated, true)
  assert.deepEqual(map.states.map(state => state.heading), ['Projects', 'People'])
  assert.doesNotMatch(JSON.stringify(await library.map(map.id)), /private-test-key|never-include-this-value|storageState|startText/)
  assert.deepEqual((await readdir(library.folder(map.id))).sort(), ['map.json', 's1.jpg', 's2.jpg'])
  assert.equal((await api('scan', { url, previous: map.id, access: 'automatic' })).status, 400)
  await api('replay', { map: map.id, state: 's2' })
  const replay = await prompt()
  assert.equal(replay.prompt.kind, 'sign-in')
  await enter()
  await confirm(replay.id, replay.prompt.id)
  const result = await waitForJob()
  assert.deepEqual(result.replay?.steps.map(step => step.match), [true, true])
  await api('scan', { url, previous: map.id })
  const refresh = await prompt()
  assert.equal(refresh.prompt.kind, 'sign-in')
  await api('stop', { job: refresh.id })
  await waitForJob('canceled')
  assert.equal(window().isConnected(), false)
  assert.equal((await library.list()).length, 1)
  await api('scan', { url: url + '&v=2', previous: map.id, scope: scan.scope })
  const next = await prompt()
  await enter()
  await confirm(next.id, next.prompt.id)
  const fresh = await prompt(next.prompt.id)
  const schedule = fresh.snapshot!.states[0].actions.findIndex(action => action.name === 'Schedule')
  await api('answer', { job: fresh.id, prompt: fresh.prompt.id, selected: [schedule] })
  const final = await prompt(fresh.prompt.id)
  await api('answer', { job: final.id, prompt: final.prompt.id, selected: [], finish: true })
  const updated = (await waitForJob()).snapshot!
  assert.equal(updated.previous, map.id)
  assert.equal(updated.project, map.project)
  assert.equal(updated.authenticated, true)
  assert.deepEqual(updated.states.map(s => s.heading), ['Projects', 'Schedule'])
  assert.deepEqual(await library.map(map.id), map)
})

test('signed-in paths restore tab storage once and never retain login links or revive an expired session', async t => {
  const { api, prompt, library, waitForJob } = await viewer(t)
  const window = signInWindow(t)
  const site = createServer((req, res) => {
    res.setHeader('content-type', 'text/html')
    if (req.url === '/enter') {
      res.writeHead(302, { location: '/', 'set-cookie': 'member=temporary-cookie; HttpOnly; SameSite=Lax; Path=/' })
      return res.end()
    }
    const signed = req.headers.cookie === 'member=temporary-cookie'
    res.end('<main></main><script>document.querySelector("main").innerHTML = ' +
      (signed ? 'sessionStorage.getItem("fixture") === "tab-secret"' : 'false') + ' ? ' +
      JSON.stringify('<h1>Team area</h1><a href="/next?%74oken=private-link">Special link</a>' +
        '<a href="/next">Team directory</a><button onclick="sessionStorage.clear();location.assign(\'/expired\')">Inspect report</button>') +
      ' : ' + JSON.stringify('<h1>Sign in</h1><a href="/enter" onclick="sessionStorage.setItem(\'fixture\',\'tab-secret\')">Test login</a>') + '</script>')
  }).listen(0, '127.0.0.1')
  await once(site, 'listening')
  t.after(() => { site.close() })
  const url = 'http://127.0.0.1:' + (site.address() as AddressInfo).port
  await api('scan', { url, access: 'signed-in', scope: { waitMs: 55 } })
  const login = await prompt()
  const page = window().contexts()[0].pages()[0]
  await page.getByText('Test login').click()
  await page.getByText('Team area').waitFor()
  await api('answer', { job: login.id, prompt: login.prompt.id, startText: 'Team area' })
  const review = await prompt(login.prompt.id)
  assert.equal(review.prompt.kind, 'review')
  assert.deepEqual(review.prompt.choices, [1, 2])
  assert.doesNotMatch(JSON.stringify(review), /temporary-cookie|tab-secret|private-link/)
  const options = { job: review.id, prompt: review.prompt.id }
  assert.equal((await api('answer', { ...options, selected: [0] })).status, 400)
  await api('answer', { ...options, selected: [1, 2] })
  const failed = await waitForJob('failed')
  assert.match(failed.message, /sign-in or verification/)
  assert.equal(failed.completed, 1)
  assert.equal(failed.snapshot, undefined)
  assert.equal(failed.prompt, undefined)
  assert.deepEqual(await readdir(library.root), [])
})

test('a rate limit on the separate sign-in window protects the next scan too', async t => {
  const { api, library, waitForJob } = await viewer(t)
  signInWindow(t)
  let attempts = 0
  const site = createServer((_, res) => {
    attempts++
    res.writeHead(429, { 'retry-after': '120' })
    res.end('Please wait')
  }).listen(0, '127.0.0.1')
  await once(site, 'listening')
  t.after(() => { site.close() })
  const url = 'http://127.0.0.1:' + (site.address() as AddressInfo).port
  await api('scan', { url, access: 'signed-in' })
  assert.match((await waitForJob('failed')).message, /HTTP 429/)
  const afterSignIn = attempts
  await api('scan', { url })
  assert.match((await waitForJob('failed')).message, /limited requests/)
  assert.equal(attempts, afterSignIn)
  assert.deepEqual(await library.list(), [])
})

test('closing the separate window or canceling at review releases the job and removes the working copy', async t => {
  const { origin, library, api, prompt, waitForJob } = await viewer(t)
  const window = signInWindow(t)
  const url = origin + '/example/?member=1'
  await api('scan', { url, access: 'signed-in' })
  await prompt()
  await window().close()
  assert.match((await waitForJob('failed')).message, /window closed/)
  await api('scan', { url: origin + '/example/', access: 'guided' })
  const step = await prompt()
  await api('stop', { job: step.id })
  assert.equal((await waitForJob('canceled')).prompt, undefined)
  assert.deepEqual(await readdir(library.root), [])
  assert.equal((await api('answer', { job: step.id, prompt: step.prompt.id, selected: [0] })).status, 400)
})

test('a lost session never publishes a login screen, including after a valid first step', async t => {
  const library = await temporaryLibrary(t)
  let signedIn = true
  const site = createServer((req, res) => {
    res.setHeader('content-type', 'text/html')
    if (req.url === '/data') { res.writeHead(401); return res.end() }
    if (req.url === '/unavailable') return res.end('<h1>Loading</h1><script>fetch("/data")</script>')
    if (req.url === '/lost') return res.end('<h1>Account</h1><input type=password>')
    if (!signedIn) return res.end('<h1>Sign in</h1>')
    res.end('<h1>Workspace</h1><a href="/lost">Reports</a>')
  }).listen(0, '127.0.0.1')
  await once(site, 'listening')
  t.after(() => { site.close() })
  const url = 'http://127.0.0.1:' + (site.address() as AddressInfo).port
  const storageState = { cookies: [], origins: [{ origin: url, localStorage: [{ name: 'demo', value: 'only-for-test' }] }] }
  const scan = (path: string, maxDepth = 2) => library.scan(newMap({ url: url + path, scope: { waitMs: 60, maxDepth } }), { storageState })
  await assert.rejects(scan('/'), /sign-in or verification/)
  await assert.rejects(scan('/unavailable'), /HTTP 401/)
  await assert.rejects(scan('/?access_token=redacted'), /stable app URL/)
  assert.deepEqual(await readdir(library.root), [])
  const map = await scan('/', 0)
  signedIn = false
  await assert.rejects(scan('/'), /sign-in or verification/)
  await assert.rejects(library.replay(map, map.states[0], { storageState }), /sign-in or verification/)
  assert.deepEqual(await readdir(library.root), [map.id])
})

test('waits for a delayed signed-in marker and explains data requests blocked before it appears', async t => {
  const library = await temporaryLibrary(t)
  let posts = 0
  const site = createServer((req, res) => {
    if (req.method === 'POST') posts++
    res.setHeader('content-type', 'text/html')
    if (req.url === '/dashboard')
      return res.end('<h1></h1><script>setTimeout(() => document.querySelector("h1").textContent="Team area", 360)</script>')
    res.end('<h1>Dashboard</h1><script>fetch("/data", {method:"POST"}).catch(()=>{})</script>')
  }).listen(0, '127.0.0.1')
  await once(site, 'listening')
  t.after(() => { site.close() })
  const origin = 'http://127.0.0.1:' + (site.address() as AddressInfo).port
  const scan = (path: string) => library.scan(newMap({ url: origin + path, scope: { waitMs: 60 } }), {
    storageState: { cookies: [], origins: [] }, startText: 'Team area',
  })
  const map = await scan('/dashboard')
  assert.equal(map.states[0].heading, 'Team area')
  await assert.rejects(scan('/reports'), /blocked app POST requests/)
  assert.equal(posts, 0)
  assert.deepEqual(await readdir(library.root), [map.id])
})

test('suggestions use labels from eligible controls only and cannot act on the browser', async t => {
  const { origin, api, prompt, waitForJob } = await viewer(t)
  await api('scan', { url: origin + '/example/?private=internal-test', access: 'guided', scope: { waitMs: 60 } })
  const review = await prompt()
  assert.equal(review.prompt.kind, 'review')
  const ids = { job: review.id, prompt: review.prompt.id }
  const choice = { ...ids, goal: 'See the team' }
  const real = globalThis.fetch
  const messages: string[] = []
  let prediction = '{"id":1,"outcome":"The team directory"}'
  let remote = false
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (url.startsWith(origin + '/')) return real(url, init)
    assert.equal(init?.redirect, 'error')
    if (url === 'http://127.0.0.1:11434/api/show') {
      assert.doesNotMatch(String(init?.body), /team|Projects|internal-test/)
      return Response.json({ details: { family: 'test' }, model_info: {}, remote_host: remote ? 'external' : undefined })
    }
    assert.equal(url, 'http://127.0.0.1:11434/api/chat')
    messages.push(String(init?.body))
    return Response.json({ message: { content: prediction } })
  })
  assert.equal((await api('suggest', { ...choice, prompt: 'already-answered' })).status, 400)
  assert.equal((await api('suggest', { ...ids, goal: '' })).status, 400)
  const result = await (await api('suggest', choice)).json()
  assert.deepEqual(result, { index: review.prompt.choices[0], outcome: 'The team directory' })
  assert.match(messages[0], /Swell identity/)
  assert.doesNotMatch(messages[0], /internal-test|\/example\/|127\.0\.0\.1|\.jpg|storageState|cookie/i)
  const snapshot = review.snapshot!
  const source = snapshot.states[0]
  const blocked = source.actions.push({ name: 'Delete account', role: 'button', skip: 'Potential write',
    outcome: { kind: 'skipped', reason: 'Potential write' } }) - 1
  assert.equal(await suggest(snapshot, source, [blocked], choice.goal, new AbortController().signal), null)
  assert.equal(messages.length, 1)
  prediction = '{"id":987,"outcome":"Made up action"}'
  assert.equal(await (await api('suggest', choice)).json(), null)
  prediction = 'click("#other")'
  assert.equal((await api('suggest', choice)).status, 400)
  remote = true
  assert.equal((await api('suggest', choice)).status, 400)
  assert.equal(messages.length, 3)
  const pending = await (await api('job')).json()
  assert.equal(pending.prompt.id, ids.prompt)
  assert.equal(pending.snapshot.states.length, 1)
  assert.equal(pending.completed, 0)
  await api('answer', { ...ids, selected: [], finish: true })
  const saved = (await waitForJob()).snapshot!
  assert.equal(countMap(saved).transitions, 0)
  assert.doesNotMatch(JSON.stringify(saved), /The team directory|See the team|Made up action/)
  remote = false
  prediction = '{"terms":["Team","Team","People","https://example.invalid",5]}'
  const terms = await (await api('terms', { goal: 'Find my coworkers' })).json()
  assert.deepEqual(terms, ['Team', 'People'])
  assert.match(messages.at(-1)!, /Find my coworkers/)
  assert.doesNotMatch(messages.at(-1)!, /Swell|Orbit|internal-test|Projects|\/example\//)
})

test('a public full scan can pause, restore its work from disk and continue with the same paths', async t => {
  const { api, library, waitForJob } = await viewer(t)
  const hits: string[] = []
  const server = createServer((req, res) => {
    hits.push(req.url!)
    res.setHeader('content-type', 'text/html')
    res.end(req.url === '/' ? '<a href="/a">Alpha</a><a href="/b">Beta</a><a href="/c">Gamma</a>' :
      '<h1>' + req.url + '</h1>')
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const result: Job = await (await api('scan', { url, scope: { exploration: 'full', waitMs: 50, pathIntervalSeconds: 1 } })).json()
  assert.equal((await api('pause', { job: result.id })).status, 200)
  const paused = (await waitForJob()).snapshot!
  assert.equal(paused.stopReason, 'Paused')
  assert.equal(paused.resumable, true)
  assert.equal(paused.states.length, 1)
  assert.equal((await api('resume', { map: paused.id, url: url + '/other' })).status, 400)
  assert.equal((await api('resume', { map: paused.id })).status, 202)
  const finished = (await waitForJob()).snapshot!
  assert.equal(finished.id, paused.id)
  assert.equal(finished.resumable, undefined)
  assert.equal(finished.states.length, 4)
  assert.equal(finished.states[0].fingerprint, paused.states[0].fingerprint)
  assert.deepEqual(hits.filter(path => path !== '/'), ['/a', '/b', '/c'])
  assert.ok((await library.replay(finished, finished.states[3])).steps.every(s => s.match))
  assert.equal((await api('resume', { map: finished.id })).status, 400)
  assert.equal((await library.list()).length, 1)
})

test('full scan resumes after a state cap, preserves earlier evidence and refuses a changed start view', async t => {
  const library = await temporaryLibrary(t)
  let changed = false
  const hits: string[] = []
  const server = createServer((req, res) => {
    hits.push(req.url!)
    res.setHeader('content-type', 'text/html')
    res.end(req.url === '/' ? '<h1>' + (changed ? 'Changed' : 'Home') + '</h1><a href="/a">A</a><a href="/b">B</a>' :
      '<h1>' + req.url + '</h1>')
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const paused = await library.scan(newMap({ url, scope: { exploration: 'full', maxStates: 2, waitMs: 55 } }))
  assert.equal(paused.stopReason, 'State limit')
  assert.equal(paused.resumable, true)
  assert.equal(countMap(paused).transitions, 1)
  const other = new Library(library.root)
  changed = true
  await assert.rejects(other.scan(await other.map(paused.id)), /start page has changed/)
  assert.deepEqual(await other.map(paused.id), JSON.parse(JSON.stringify(paused)))
  changed = false
  const resume = await other.scan(await other.map(paused.id))
  assert.equal(countMap(resume).transitions, 2)
  assert.equal(countMap(resume).limited, 0)
  assert.deepEqual(hits.filter(path => path !== '/'), ['/a', '/b'])
  assert.equal(resume.traffic?.starts, paused.traffic!.starts + 2)
  assert.equal(resume.resumable, undefined)
})

test('full scan pauses on HTTP 429, enforces cooldown and retries the incomplete branch only on resume', async t => {
  const library = await temporaryLibrary(t)
  let calls = 0
  const server = createServer((req, res) => {
    calls++
    if (req.url === '/rates' && calls === 3) {
      res.writeHead(429, { 'retry-after': '1' })
      return res.end()
    }
    res.setHeader('content-type', 'text/html')
    res.end(req.url === '/' ? '<a href="/rates">Rates</a>' : '<h1>Rates</h1>')
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const paused = await library.scan(newMap({ url, scope: { exploration: 'full', waitMs: 50 } }))
  assert.equal(paused.rateLimit?.source, 'Destination page')
  assert.equal(paused.resumable, true)
  assert.equal(countMap(paused).limited, 1)
  await assert.rejects(library.scan(await library.map(paused.id)), /HTTP 429/)
  assert.equal(calls, 3)
  await setTimeout(paused.rateLimit!.retryAt - Date.now() + 20)
  const finished = await library.scan(await library.map(paused.id))
  assert.equal(finished.rateLimit, undefined)
  assert.equal(countMap(finished).transitions, 1)
  assert.equal(finished.states[1].heading, 'Rates')
})

test('full scan preserves the checkpoint if a deeper page changed before resume', async t => {
  const library = await temporaryLibrary(t)
  let changed = false
  const opened: string[] = []
  const server = createServer((req, res) => {
    opened.push(req.url!)
    res.setHeader('content-type', 'text/html')
    res.end(req.url === '/' ? '<a href="/tools">Tools</a>' : req.url === '/tools' ?
      '<button onclick="location.href=\'/' + (changed ? 'new' : 'old') + '\'">Inspect</button>' : '<h1>Report</h1>')
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const paused = await library.scan(newMap({ url, scope: { exploration: 'full', maxStates: 2, waitMs: 55 } }))
  assert.equal(paused.resumable, true)
  const original = await library.map(paused.id)
  changed = true
  await assert.rejects(library.scan(await library.map(paused.id)), /S2 has changed since this scan/)
  assert.deepEqual(await library.map(paused.id), original)
  assert.ok(!opened.includes('/new'))
  changed = false
  const finished = await library.scan(await library.map(paused.id))
  assert.equal(finished.states.at(-1)?.heading, 'Report')
  assert.ok(opened.includes('/old'))
})

test('Ctrl+C during a public full scan finishes the current click before saving', { skip: process.platform === 'win32' }, async t => {
  const library = await temporaryLibrary(t)
  const server = createServer(async (req, res) => {
    res.setHeader('content-type', 'text/html')
    if (req.url === '/a') {
      child.kill('SIGINT')
      await setTimeout(80)
    }
    res.end(req.url === '/' ? '<a href="/a">Alpha</a><a href="/b">Beta</a>' : '<h1>Alpha</h1>')
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const child = spawn(process.execPath, ['src/cli.ts', 'map', url, '--wait', '55', '--interval', '1'], {
    env: { ...process.env, STATEWALK_HOME: library.root }, stdio: 'ignore',
  })
  assert.equal((await once(child, 'close'))[0], 0)
  const map = await library.map((await library.list())[0].id)
  assert.equal(map.stopReason, 'Paused')
  assert.equal(map.states[1].heading, 'Alpha')
  assert.equal(countMap(map).failed, 0)
  assert.equal(countMap(map).limited, 1)
})
