import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AddressInfo } from 'node:net'
import { once } from 'node:events'
import { Library } from './library.ts'
import { BackgroundScan, type BrowserQueue } from './background.ts'
import { readableError, runBrowser } from './browser.ts'
import { checkStartAddress, signIn } from './session.ts'
import { localModel, relatedTerms, suggest } from './planner.ts'
import { newMap } from './mapper.ts'
import { formSummary, parseForms } from './forms.ts'
import { canPause, followPath, hostedStates, needsCli, type Job, type MapInput, type Prompt, type Snapshot } from './model.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
}

async function body(req: IncomingMessage) {
  if (req.headers['content-type'] !== 'application/json') throw new Error('Expected JSON.')
  let data = ''
  req.setEncoding('utf8')
  for await (const chunk of req) {
    data += chunk
    if (data.length > 16384) throw new Error('Request too large.')
  }
  return JSON.parse(data)
}

function json(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(data))
}

async function file(res: ServerResponse, path: string) {
  const bytes = await readFile(path)
  res.writeHead(200, {
    'content-type': types[extname(path)] || 'application/octet-stream',
    'cache-control': path.endsWith('.jpg') ? 'private, no-store' : 'no-cache',
  })
  res.end(bytes)
}

export function createSession(library: Library, origin: string, sourceFolder?: string, queue?: BrowserQueue) {
  const hosted = !!queue
  let job: Job | undefined
  let background: BackgroundScan | undefined
  let controller: AbortController | undefined
  let answer: ((data: Record<string, unknown>) => void) | undefined
  let planning: AbortController | undefined

  async function recommend(res: ServerResponse, work: (signal: AbortSignal) => Promise<unknown>) {
    if (planning) throw new Error('A suggestion is already in progress.')
    const request = new AbortController()
    planning = request
    res.once('close', () => request.abort())
    try {
      return json(res, 200, await work(request.signal))
    } finally {
      planning = undefined
    }
  }

  function ask<T>(j: Job, signal: AbortSignal, prompt: Prompt, read: (data: Record<string, unknown>) => T) {
    signal.throwIfAborted()
    j.prompt = { ...prompt, id: randomUUID() }
    let cancel: () => void
    return new Promise<T>((resolve, reject) => {
      cancel = () => reject(signal.reason)
      signal.addEventListener('abort', cancel, { once: true })
      answer = data => resolve(read(data))
    }).finally(() => {
      signal.removeEventListener('abort', cancel)
      planning?.abort()
      delete j.prompt
      answer = undefined
    })
  }

  function login(j: Job, signal: AbortSignal, map: Snapshot) {
    j.message = 'Opening a separate browser'
    const site = new URL(map.url)
    return runBrowser({ signal }, browser => signIn(browser, map, origin, signal, (waiting, problem) => {
      j.message = 'Waiting for sign-in'
      return ask(j, waiting, { kind: 'sign-in', origin: site.origin, problem,
        example: site.origin === origin && site.searchParams.has('member') }, input => {
        const text = typeof input.startText === 'string' && input.startText.trim().replace(/\s+/g, ' ')
        if (!text || text.length < 3 || text.length > 100) throw new Error('Enter 3 to 100 characters visible after sign-in.')
        j.message = 'Checking the signed-in start page'
        return text
      })
    }), false)
  }

  function follow(scan: BackgroundScan) {
    background = scan
    job = scan.job
    void scan.run().finally(() => { if (background === scan) background = undefined })
    return job
  }

  async function recover() {
    if (!queue) return
    const scan = await BackgroundScan.recover(library, queue, origin)
    if (scan) follow(scan)
  }

  function launch(type: Job['type'], work: (j: Job, signal: AbortSignal) => Promise<void>, snapshot?: Snapshot) {
    if (job?.status === 'running') throw new Error('A browser session is already running.')
    controller = new AbortController()
    const signal = controller.signal
    const current: Job = { id: randomUUID(), type, status: 'running', message: 'Starting Chromium', completed: 0, total: 0, snapshot }
    job = current
    if (queue) Object.assign(current, { phase: 'queued', message: 'Queued for the browser' })
    const run = async () => {
      current.phase = 'scanning'
      current.message = 'Starting Chromium'
      const timer = hosted ? setTimeout(() => controller?.abort(new Error('Hosted session timed out.')), 20 * 60_000) : undefined
      try { await work(current, signal) } finally { clearTimeout(timer) }
    }
    void (queue ? queue.use(signal, run) : run()).then(() => {
      current.status = 'complete'
      current.message = 'Complete'
    }).catch(error => {
      current.status = signal.aborted ? 'canceled' : 'failed'
      current.message = signal.aborted ? 'Session stopped' : readableError(error)
      delete current.snapshot
      if (signal.reason?.message === 'Hosted session timed out.') {
        current.status = 'failed'
        current.message = 'The 20-minute hosted session ended. Try a smaller run.'
      }
    })
    return current
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader('x-content-type-options', 'nosniff')
    res.setHeader('referrer-policy', 'no-referrer')
    res.setHeader('cross-origin-resource-policy', 'same-origin')
    res.setHeader('x-frame-options', 'DENY')
    if (!hosted && (req.headers.host !== new URL(origin).host ||
        (req.headers.origin && req.headers.origin !== origin) ||
        (req.headers['sec-fetch-site'] === 'cross-site' && req.headers['sec-fetch-mode'] !== 'navigate')))
      return json(res, 403, { error: 'Open Faunus at ' + origin })
    const { pathname, searchParams } = new URL(req.url || '/', origin)
    const method = req.method
    if (hosted && !(method === 'GET' && ['/api/planner', '/api/source', '/api/job'].includes(pathname) ||
        method === 'POST' && /^\/api\/(scan|resume|replay|pause|stop|answer|suggest|terms|remove)$/.test(pathname)))
      return json(res, 404, { error: 'Not found' })
    if (method === 'GET') {
      if (pathname === '/api/maps') return json(res, 200, await library.list())
      if (pathname === '/api/source') return json(res, 200, { available: !!sourceFolder })
      if (pathname === '/api/planner') return json(res, 200, { model: localModel })
      if (pathname === '/api/job') {
        const waiting = searchParams.get('waiting')
        if (waiting && job?.status === 'running' && (job.prompt?.id || job.progressId) === waiting)
          return json(res, 200, 'waiting')
        return json(res, 200, job || null)
      }
      const map = pathname.match(/^\/api\/maps\/([\da-f-]+)(?:\/(s\d+\.jpg))?$/)
      if (map) {
        if (map[2]) return file(res, join(library.folder(map[1]), map[2]))
        return json(res, 200, await library.map(map[1]))
      }
      if (pathname === '/example/' || pathname === '/example') return file(res, join(root, 'example/index.html'))
      if (/^\/example\/(orbit\.css|orbit\.js)$/.test(pathname)) return file(res, join(root, pathname))
      if (pathname === '/') return file(res, join(root, 'dist/index.html'))
      if (/^\/assets\/[\w.-]+$/.test(pathname) || pathname === '/mark.svg')
        return file(res, join(root, 'dist', pathname))
    }
    if (method === 'POST') {
      const input = await body(req)
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected an object.')
      if (hosted && (input.forms !== undefined || input.useSource || input.access === 'signed-in' ||
          input.scope?.appPostPaths !== undefined))
        throw new Error('Use the local scanner for form tests, custom POST paths, source files or sign-in.')
      if (pathname === '/api/terms') {
        if (job?.status === 'running') throw new Error('Finish the current run before searching saved paths.')
        return recommend(res, signal => relatedTerms(input.goal, signal))
      }
      if (pathname === '/api/answer' || pathname === '/api/suggest') {
        if (!job?.prompt || job.status !== 'running' || input.job !== job.id || input.prompt !== job.prompt.id || !answer)
          throw new Error('This step is no longer waiting for input.')
        if (pathname === '/api/suggest') {
          const prompt = job.prompt
          if (!job.snapshot || prompt.kind !== 'review' || !prompt.model) throw new Error('Choose a view to review first.')
          const map = job.snapshot
          const state = map.states.find(item => item.id === prompt.state)!
          return recommend(res, signal => suggest(map, state, prompt.choices, input.goal, signal))
        }
        answer(input)
        return json(res, 200, { ok: true })
      }
      if (pathname === '/api/pause') {
        if (!job?.snapshot || job.id !== input.job || job.status !== 'running' || !canPause(job.snapshot))
          throw new Error('Only a running public full scan can be paused.')
        if (background) {
          if (!job.snapshot.states.length) throw new Error('Wait for the first capture to pause, or stop the scan.')
          await background.end('Paused')
        } else {
          job.pausing = true
          job.progressId = randomUUID()
        }
        return json(res, 200, { ok: true })
      }
      if (pathname === '/api/scan' || pathname === '/api/resume') {
        const saved = pathname === '/api/resume' ? await library.map(input.map) : undefined
        if (saved && (!saved.resumable || !canPause(saved) || Object.keys(input).some(key => key !== 'map')))
          throw new Error('Resume a paused public scan with its saved settings.')
        const previous = input.previous ? await library.map(input.previous) : undefined
        if (previous?.imported || saved?.imported) throw new Error('Imported runs are read-only.')
        if (previous && needsCli(previous)) throw new Error('Refresh this map with its original CLI options.')
        const access = input.access ?? (previous?.authenticated ? 'signed-in' : previous?.guided ? 'guided' : 'automatic')
        if (!['automatic', 'guided', 'signed-in'].includes(access)) throw new Error('Choose a valid access mode.')
        const map = saved || newMap(input as MapInput, previous, hosted)
        if (hosted) {
          if (map.url.length > 4096) throw new Error('Use a start address under 4,096 characters.')
          if (map.authenticated || map.formPlan || map.scope.appPostPaths || access === 'signed-in' ||
              new URL(map.url).port || map.scope.pathIntervalSeconds < 3)
            throw new Error('Use a public website for hosted scans.')
          if (map.scope.maxStates > hostedStates || map.states.length >= hostedStates)
            throw new Error('Hosted maps allow up to ' + hostedStates + ' states. Start a new map or scan locally.')
        }
        if (access !== 'automatic' && map.scope.exploration === 'full') throw new Error('Choose quick or all controls for guided exploration.')
        if (previous?.authenticated && access !== 'signed-in') throw new Error('Sign in to refresh this map.')
        if (access === 'signed-in') checkStartAddress(map.url)
        const forms = input.forms === undefined ? undefined : parseForms(input.forms, map.url)
        if (previous?.formPlan && !forms) throw new Error('Attach the test form file to refresh this map.')
        if (input.useSource && !sourceFolder) throw new Error('Start Faunus with --source to read local routes.')
        if (new URL(map.url).origin === origin && !new URL(map.url).pathname.startsWith('/example/'))
          throw new Error('Enter your app’s URL. This address belongs to the map viewer.')
        if (queue && canPause(map)) {
          if (job?.status === 'running') throw new Error('A browser session is already running.')
          const scan = new BackgroundScan(library, queue, origin, map)
          await scan.save()
          return json(res, 202, follow(scan))
        }
        const next = launch('map', async (j, signal) => {
          if (input.useSource && sourceFolder) {
            j.message = 'Reading local routes'
            const { sourceRoutes } = await import('./routes.ts')
            map.source = await sourceRoutes(sourceFolder)
          }
          signal.throwIfAborted()
          await library.scan(map, {
            forms, signal, viewerOrigin: origin, pause: () => !!j.pausing,
            signIn: access === 'signed-in' ? () => login(j, signal, map) : undefined,
            review: access === 'automatic' ? undefined : (state, choices) => {
              j.message = 'Waiting for your selection'
              const waiting = AbortSignal.any([signal, AbortSignal.timeout(15 * 60_000)])
              return ask(j, waiting, { kind: 'review', state: state.id, choices, model: localModel }, input => {
                const selected = input.selected
                if (!Array.isArray(selected) || selected.length > map.scope.maxActions ||
                    new Set(selected).size !== selected.length || selected.some(index => !choices.includes(index)))
                  throw new Error('Choose only available controls within the limit for this state.')
                return { selected, finish: input.finish === true }
              }).catch(error => {
                if (error.name === 'TimeoutError') throw new Error('Review timed out after 15 minutes. This run was discarded.')
                throw error
              })
            },
            progress(message, completed, total) {
              Object.assign(j, { message, completed, total })
              if (map.scope.exploration === 'full') j.progressId = randomUUID()
            },
          })
        }, map)
        return json(res, 202, next)
      }
      if (pathname === '/api/replay') {
        const map = await library.map(input.map)
        if (map.imported || hosted && (map.authenticated || map.formPlan || map.scope.appPostPaths))
          throw new Error('Replay is unavailable for this run.')
        if (needsCli(map)) throw new Error('Replay this map with its original CLI options.')
        const forms = input.forms === undefined ? undefined : parseForms(input.forms, map.url)
        if ((forms && formSummary(forms).digest) !== map.formPlan?.digest)
          throw new Error('Attach the same form file used to create this map.')
        const state = followPath(map, input.state, input.path)
        const next = launch('replay', async (j, signal) => {
          j.replayMap = map.id
          j.total = state.path.length + 1
          j.replay = await library.replay(map, state, { forms, signal, viewerOrigin: origin,
            signIn: map.authenticated ? () => login(j, signal, map) : undefined,
            progress(message, completed) { Object.assign(j, { message, completed }) },
          })
        })
        return json(res, 202, next)
      }
      if (pathname === '/api/stop' && job && input.job === job.id) {
        if (job.status === 'running') {
          if (background) await background.end('Stopped')
          else controller?.abort()
        }
        return json(res, 200, job)
      }
      if (pathname === '/api/remove') {
        if (job?.status === 'running') throw new Error('Wait for the browser session to finish before deleting a snapshot.')
        await library.remove(input.id)
        if (job?.snapshot?.id === input.id || job?.replayMap === input.id) job = undefined
        return json(res, 200, { ok: true })
      }
    }
    json(res, 404, { error: 'Not found' })
  }
  function abort(preserveScan = false) {
    planning?.abort()
    if (background) return background.interrupt()
    if (preserveScan && job?.status === 'running' && job.snapshot && canPause(job.snapshot)) job.pausing = true
    else controller?.abort()
  }
  return {
    abort, recover, busy: () => job?.status === 'running', planning: () => !!planning,
    handle(req: IncomingMessage, res: ServerResponse) {
      return handle(req, res).catch(error => {
        if (error.code === 'ENOENT') return json(res, 404, { error: 'Map or file not found.' })
        json(res, 400, { error: readableError(error) })
      })
    },
  }
}

export async function serve(port: number, library = new Library(), sourceFolder?: string) {
  const server = createServer()
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const session = createSession(library, origin, sourceFolder)
  server.on('request', session.handle)
  return { origin, server, abort: session.abort }
}

export async function start(port: number, sourceFolder?: string) {
  if (!existsSync(join(root, 'dist/index.html'))) {
    const { build } = await import('vite')
    await build({ root })
  }
  const { origin, server, abort } = await serve(port, new Library(), sourceFolder)
  console.log('\n  Faunus is ready at ' + origin + '\n  Maps stay on this computer. Press Ctrl+C to stop.\n')
  const stop = () => { abort(true); server.close(); server.closeAllConnections() }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}
