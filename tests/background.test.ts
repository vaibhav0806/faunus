import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, readdir, rm, truncate, writeFile } from 'node:fs/promises'
import { createServer, type RequestListener } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { BackgroundScan, BrowserQueue } from '../src/background.ts'
import { Library } from '../src/library.ts'
import { newMap } from '../src/mapper.ts'
import { countMap, hostedHours, hostedStates } from '../src/model.ts'

const viewer = 'https://viewer.test'
async function workspace(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'faunus-background-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return new Library(root)
}

async function fixture(t: TestContext, handle: RequestListener) {
  const server = createServer(handle).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  return 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/'
}

function full(url: string, maxStates?: number) {
  return newMap({ url, scope: { exploration: 'full', maxStates, waitMs: 55 } }, undefined, true)
}

async function waitFor(check: () => boolean) {
  for (let i = 0; i < 250 && !check(); i++) await delay(40)
  assert.ok(check(), 'Background scan did not reach the expected phase')
}

test('the browser is exclusive, serves work in order and releases canceled and failed turns', async () => {
  const queue = new BrowserQueue()
  const signal = new AbortController().signal
  const canceled = new AbortController()
  const calls: number[] = []
  const initial = queue.use(signal, async () => {
    calls.push(1)
    await delay(20)
    calls.push(2)
  })
  const skipped = queue.use(canceled.signal, async () => calls.push(0))
  const failed = queue.use(signal, async () => { calls.push(3); throw new Error('failed') })
  const last = queue.use(signal, async () => calls.push(4))
  assert(queue.contended)
  canceled.abort()
  await assert.rejects(skipped, { name: 'AbortError' })
  await assert.rejects(failed, /failed/)
  await Promise.all([initial, last])
  assert.deepEqual(calls, [1, 2, 3, 4])
  assert(!queue.contended)
})

test('hosted full scans pass 40, finish when work runs out and honor an explicit smaller total', async t => {
  const library = await workspace(t)
  const queue = new BrowserQueue()
  const links = Array.from({ length: 41 }, (_, i) => '<a href="/' + i + '">Read ' + i + '</a>').join(' ')
  const url = await fixture(t, (req, res) => res.end(req.url === '/' ? links : '<h1>Page ' + req.url + '</h1>'))
  assert.throws(() => full(url, 501), /500/)
  assert.throws(() => newMap({ url, scope: { exploration: 'full', maxStates: 500 } }), /300/)
  assert.throws(() => newMap({ url, scope: { exploration: 'focused', maxStates: 101 } }, undefined, true), /100/)
  for (const total of [undefined, 3]) {
    const map = full(url, total)
    const scan = new BackgroundScan(library, queue, viewer, map)
    await scan.save()
    await scan.run()
    assert.equal(scan.job.status, 'complete', scan.job.message)
    const saved = await library.map(map.id)
    assert.equal(saved.scope.maxStates, total ?? hostedStates)
    assert.equal(saved.states.length, total ?? 42)
    assert.equal(saved.stopReason, total ? 'State limit' : undefined)
    assert.equal(saved.resumable, undefined)
    assert.equal(countMap(saved).transitions, saved.states.length - 1)
    assert.equal(await BackgroundScan.recover(library, queue, viewer), undefined)
  }
})

test('a manually resumed legacy run upgrades once, preserves evidence and never restarts after a manual pause', async t => {
  const library = await workspace(t)
  const queue = new BrowserQueue()
  const url = await fixture(t, (_, res) => res.end('<h1>Home</h1><a href="/one">One</a><a href="/two">Two</a>'))
  const old = await library.scan(newMap({ url, scope: { exploration: 'full', maxStates: 1, waitMs: 55, maxDepth: 1 } }))
  const image = await readFile(join(library.folder(old.id), 's1.jpg'))
  assert.equal(old.stopReason, 'State limit')
  assert(!old.background)
  assert(!await BackgroundScan.recover(library, queue, viewer))
  const scan = new BackgroundScan(library, queue, viewer, old)
  await scan.save()
  const running = scan.run()
  await waitFor(() => scan.job.message === 'Checking the saved start page')
  await scan.end('Paused')
  await running
  const paused = await library.map(old.id)
  assert.equal(paused.stopReason, 'Paused')
  assert.equal(paused.scope.maxStates, hostedStates)
  assert(paused.resumable)
  assert(!await BackgroundScan.recover(library, queue, viewer))
  const next = new BackgroundScan(library, queue, viewer, paused)
  await next.save()
  await next.run()
  assert.equal(next.job.status, 'complete', next.job.message)
  assert.equal((await library.map(old.id)).states.length, 3)
  assert.deepEqual(await readFile(join(library.folder(old.id), 's1.jpg')), image)
})

test('HTTP 429 releases the browser, observes Retry-After and retries only the unfinished branch', async t => {
  const library = await workspace(t)
  const queue = new BrowserQueue()
  let limited = 0, completed = 0, retried = 0
  const url = await fixture(t, (req, res) => {
    if (req.url === '/done') completed++
    if (req.url === '/busy') {
      if (!limited) {
        limited = Date.now()
        return res.writeHead(429, { 'retry-after': '4' }).end()
      }
      retried = Date.now()
    }
    res.end(req.url === '/' ? '<a href="/done">A</a><a href="/busy">B</a>' : '<h1>Page ' + req.url + '</h1>')
  })
  const map = full(url)
  map.scope.pathIntervalSeconds = 1
  const scan = new BackgroundScan(library, queue, viewer, map)
  await scan.save()
  const running = scan.run()
  await waitFor(() => scan.job.phase === 'waiting')
  assert(scan.job.retryAt! >= limited + 4000)
  await queue.use(new AbortController().signal, async () => assert.equal(retried, 0))
  await running
  assert.equal(scan.job.status, 'complete', scan.job.message)
  assert(retried - limited >= 4000)
  assert.equal(completed, 1)
  const saved = await library.map(map.id)
  assert.equal(saved.states.length, 3)
  assert.equal(saved.rateLimit, undefined)
  assert.equal(countMap(saved).failed, 0)
})

test('a restart recovers a queued job before the first capture and stop cancels the wait without browser access', async t => {
  const library = await workspace(t)
  const queue = new BrowserQueue()
  const map = full('https://app.test')
  const first = new BackgroundScan(library, queue, viewer, map)
  await first.save()
  await mkdir(library.folder(map.id))
  await writeFile(join(library.folder(map.id), 'draft.json'), '{')
  const active = await BackgroundScan.recover(library, queue, viewer)
  assert.equal(active!.job.id, first.job.id)
  assert.equal(active!.job.snapshot?.id, map.id)
  await queue.use(new AbortController().signal, async () => {
    const run = active!.run()
    assert(queue.contended)
    await active!.end('Stopped')
    await run
    assert(!queue.contended)
  })
  assert.equal(active!.job.status, 'canceled')
  assert.deepEqual(await readdir(library.root), [])
})

test('a planned restart saves the current action and refuses to merge evidence from a changed site', async t => {
  const library = await workspace(t)
  const queue = new BrowserQueue()
  let changed = false
  let scan: BackgroundScan
  const url = await fixture(t, (req, res) => {
    if (req.url === '/one') scan.interrupt()
    res.end(req.url === '/' ? '<h1>' + (changed ? 'New home' : 'Home') +
      '</h1><a href="/one">One</a><a href="/two">Two</a>' : '<h1>First view</h1>')
  })
  const map = full(url)
  map.scope.pathIntervalSeconds = 1
  scan = new BackgroundScan(library, queue, viewer, map)
  await scan.save()
  await scan.run()
  const checkpoint = await library.map(map.id)
  assert(checkpoint.resumable)
  assert.equal(checkpoint.states.length, 2)
  const first = await readFile(join(library.folder(map.id), 's1.jpg'))
  changed = true
  const next = new BackgroundScan(library, queue, viewer, checkpoint)
  await next.save()
  await next.run()
  const ended = await library.map(map.id)
  assert.match(ended.stopReason!, /start page has changed/)
  assert(!ended.resumable)
  assert.equal(ended.states.length, 2)
  assert.equal(ended.states[0].heading, 'Home')
  assert.deepEqual(await readFile(join(library.folder(map.id), 's1.jpg')), first)
  assert(!await BackgroundScan.recover(library, queue, viewer))
})

test('an accepted pause during a queued resume survives a process exit before the final save', async t => {
  const library = await workspace(t)
  const queue = new BrowserQueue()
  const url = await fixture(t, (_, res) => res.end('<a href="/next">Next</a>'))
  const map = await library.scan(newMap({ url, scope: { exploration: 'full', maxStates: 1 } }))
  map.url = 'https://app.test/'
  map.scope.pathIntervalSeconds = 3
  await library.persist(map)
  const first = new BackgroundScan(library, queue, viewer, map)
  await first.save()
  await first.end('Paused')
  const recovered = await BackgroundScan.recover(library, queue, viewer)
  assert(recovered)
  await recovered.run()
  assert.equal((await library.map(map.id)).stopReason, 'Paused')
  assert(!await BackgroundScan.recover(library, queue, viewer))
})

test('recovery preserves a cooldown, a stopped map and an exhausted budget without launching a browser', async t => {
  const library = await workspace(t)
  const queue = new BrowserQueue()
  const url = await fixture(t, (_, res) => res.end('<a href="/next">Next</a>'))
  const map = await library.scan(newMap({ url, scope: { exploration: 'full', maxStates: 1 } }))
  map.url = 'https://app.test/'
  map.scope.pathIntervalSeconds = 3
  map.rateLimit = { source: 'Start page', serverDirected: true, retryAt: Date.now() + 60_000 }
  await library.persist(map)
  const original = new BackgroundScan(library, queue, viewer, map)
  await original.save()
  const scan = await BackgroundScan.recover(library, queue, viewer)
  assert(scan)
  const running = scan.run()
  assert.equal(scan.job.phase, 'waiting')
  assert.equal(scan.job.retryAt, map.rateLimit.retryAt)
  await scan.end('Stopped')
  await running
  const saved = await library.map(map.id)
  assert.equal(saved.stopReason, 'Stopped')
  assert(!saved.resumable)
  assert(!await BackgroundScan.recover(library, queue, viewer))
  map.durationMs = hostedHours * 3_600_000
  await library.persist(map)
  const limited = new BackgroundScan(library, queue, viewer, map)
  await limited.save()
  await limited.run()
  assert.equal((await library.map(map.id)).stopReason, 'Scan time budget')
})

test('background scans respect the workspace reservation between turns', async t => {
  const library = await workspace(t)
  const large = join(library.root, 'previous')
  await writeFile(large, '')
  await truncate(large, 481 * 1024 ** 2)
  const scan = new BackgroundScan(library, new BrowserQueue(), viewer, full('https://app.test/'))
  await scan.save()
  await scan.run()
  assert.equal(scan.job.status, 'failed')
  assert.match(scan.job.message, /Workspace storage limit/)
})
