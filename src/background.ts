import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rename, rm, stat, statfs, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { BrowserUnavailable, BrowserVerification, readableError } from './browser.ts'
import { Cooldown, isId, Library } from './library.ts'
import { ChangedWhilePaused } from './mapper.ts'
import { canPause, hostedHours, hostedStates, RateLimitError, type Job, type Snapshot } from './model.ts'

// The isolated browser broker serves exactly one workspace at a time.
export class BrowserQueue {
  private occupied = false
  private waiting = new Set<() => void>()

  get contended() { return this.waiting.size > 0 }

  async use<T>(signal: AbortSignal, work: () => Promise<T>) {
    signal.throwIfAborted()
    if (this.occupied) {
      await new Promise<void>((resolve, reject) => {
        const next = () => {
          signal.removeEventListener('abort', cancel)
          resolve()
        }
        const cancel = () => {
          this.waiting.delete(next)
          reject(signal.reason)
        }
        signal.addEventListener('abort', cancel, { once: true })
        this.waiting.add(next)
      })
    }
    this.occupied = true
    try {
      signal.throwIfAborted()
      return await work()
    } finally {
      const next = this.waiting.values().next().value
      if (next) {
        this.waiting.delete(next)
        next()
      } else this.occupied = false
    }
  }
}

class LowDisk extends Error {}
class WorkspaceFull extends Error {}

// Recheck the API's admission limits while long-running scans add evidence.
async function checkSpace(root: string) {
  const disk = await statfs(root)
  if (disk.bavail * disk.bsize < 4 * 1024 ** 3 + 32 * 1024 ** 2) throw new LowDisk()
  let used = 0
  for (const file of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue
    used += (await stat(join(file.parentPath, file.name))).size
    if (used > 480 * 1024 ** 2) throw new WorkspaceFull()
  }
}

type Intent = {
  id: string
  map: string
  seed?: Snapshot
  retries: number
  retryAt?: number
  waitingFor?: string
  end?: 'Paused' | 'Stopped'
}

const active = 'active.json'
const continuations = new Set(['Waiting for browser', 'Time limit', 'Exploration limit', 'Interrupted'])

export class BackgroundScan {
  private library: Library
  private queue: BrowserQueue
  private origin: string
  private intent: Intent
  private writing = Promise.resolve()
  private wake = new AbortController()
  private interrupted = false
  private closing = false
  private forceStop = new AbortController()
  job: Job

  constructor(library: Library, queue: BrowserQueue, origin: string, map: Snapshot, intent?: Intent) {
    this.library = library
    this.queue = queue
    this.origin = origin
    this.intent = intent ?? { id: randomUUID(), map: map.id, retries: 0, seed: map.states.length ? undefined : structuredClone(map) }
    this.job = { id: this.intent.id, type: 'map', status: 'running', snapshot: map,
      completed: 0, total: 0, phase: 'queued', message: 'Queued for the browser', progressId: randomUUID() }
  }

  static async recover(library: Library, queue: BrowserQueue, origin: string) {
    const raw = await readFile(join(library.root, active), 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
    if (!raw) return
    const intent: Intent = JSON.parse(raw)
    if (!isId(intent.map)) throw new Error('Invalid background scan.')
    const map = await library.map(intent.map).catch(async error => {
      if (error.code !== 'ENOENT' || !intent.seed) throw error
      // A crash before the first atomic checkpoint leaves only uncommitted files.
      await rm(library.folder(intent.map), { recursive: true, force: true })
      return structuredClone(intent.seed)
    })
    if (map.id !== intent.map || !canPause(map) || map.imported || map.scope.appPostPaths ||
        new URL(map.url).port || map.scope.pathIntervalSeconds < 3 || map.scope.maxStates > hostedStates)
      throw new Error('Invalid saved scan settings.')
    if (map.states.length && !map.resumable) {
      await rm(join(library.root, active), { force: true })
      return
    }
    return new BackgroundScan(library, queue, origin, map, intent)
  }

  save() {
    this.writing = this.writing.then(async () => {
      const root = this.library.root
      await mkdir(root, { recursive: true, mode: 0o700 })
      await writeFile(join(root, 'active.tmp'), JSON.stringify(this.intent), { mode: 0o600 })
      await rename(join(root, 'active.tmp'), join(root, active))
    })
    return this.writing
  }

  private update(phase: Job['phase'], message: string, retryAt?: number) {
    Object.assign(this.job, { phase, message, retryAt, progressId: randomUUID() })
  }

  async end(reason: 'Paused' | 'Stopped') {
    if (this.closing || this.intent.end) return this.writing
    this.intent.end = reason
    this.job.pausing = reason === 'Paused'
    this.update('stopping', this.job.pausing ? 'Saving after this step' : 'Stopping scan')
    try { await this.save() } finally { this.wake.abort() }
  }

  interrupt() {
    this.interrupted = true
    this.wake.abort()
    // Leave time for an in-flight click to finish before the container's 45s deadline.
    setTimeout(() => this.forceStop.abort(), 30_000).unref()
  }

  private async finish(reason: string, resumable: boolean) {
    const map = this.job.snapshot!
    if (!map.states.length) {
      if (!this.intent.end) throw new Error(reason)
      return
    }
    map.stopReason = reason
    if (resumable) map.resumable = true
    else delete map.resumable
    for (const state of map.states) for (const action of state.actions) {
      const outcome = action.outcome
      if (outcome.kind === 'limited' && !outcome.at && !['Depth limit', 'Control limit'].includes(outcome.reason))
        outcome.reason = reason
    }
    await this.library.persist(map)
  }

  private async turn() {
    const map = this.job.snapshot!
    const signal = AbortSignal.any([this.forceStop.signal, AbortSignal.timeout(20 * 60_000)])
    const start = Date.now()
    this.update('scanning', 'Starting Chromium')
    await checkSpace(this.library.root)
    if (this.wake.signal.aborted) return
    await this.library.scan(map, {
      signal, viewerOrigin: this.origin,
      pause: () => this.interrupted || !!this.intent.end,
      background: {
        checkSpace: () => checkSpace(this.library.root),
        yieldBrowser: () => this.queue.contended && Date.now() - start >= 60_000,
      },
      progress: (message, completed, total) => {
        if (this.intent.end) return
        Object.assign(this.job, { completed, total })
        this.update('scanning', message)
      },
    })
  }

  private async explore() {
    const { intent, job } = this
    while (!this.interrupted && !intent.end) {
      const map = job.snapshot!
      if (map.durationMs >= hostedHours * 3_600_000) return this.finish('Scan time budget', false)
      if (map.states.length >= (map.background ? map.scope.maxStates : hostedStates)) return this.finish('State limit', false)
      const until = Math.max(map.rateLimit?.retryAt ?? 0, intent.retryAt ?? 0)
      if (until > Date.now()) {
        this.update('waiting', intent.waitingFor || 'Site rate limit · HTTP 429', until)
        await delay(Math.min(until - Date.now(), 2_147_483_647), undefined, { signal: this.wake.signal })
        continue
      }
      this.update('queued', 'Queued for the browser')
      let reason = 'Site rate limit · HTTP 429'
      let retryAt = 0
      try {
        await this.queue.use(this.wake.signal, () => this.turn())
        if (this.interrupted || intent.end) break
        if (!map.resumable) return
        if (!map.rateLimit) {
          if (!continuations.has(map.stopReason!)) return
          if (intent.retries) {
            intent.retries = 0
            delete intent.retryAt
            delete intent.waitingFor
            await this.save()
          }
          continue
        }
        retryAt = map.rateLimit.retryAt
      } catch (error) {
        if (this.interrupted) return
        job.snapshot = await this.library.map(intent.map).catch(e => {
          if (e.code !== 'ENOENT' || !intent.seed) throw e
          return structuredClone(intent.seed)
        })
        if (intent.end) break
        if (error instanceof WorkspaceFull) return this.finish('Workspace storage limit', true)
        if (error instanceof Cooldown) {
          intent.retryAt = error.retryAt
          intent.waitingFor = reason
          await this.save()
          continue
        }
        if (error instanceof RateLimitError) retryAt = error.limit.retryAt
        else if (error instanceof LowDisk) reason = 'Server storage is low'
        else if (error instanceof BrowserUnavailable || error instanceof Error && error.name === 'TimeoutError')
          reason = 'Browser temporarily unavailable'
        else if (error instanceof ChangedWhilePaused || error instanceof BrowserVerification) return this.finish(readableError(error), false)
        else if (job.snapshot.states.length) return this.finish(readableError(error), true)
        else throw error
      }
      if (++intent.retries > 3) return this.finish(reason + ' · Retry limit', true)
      const wait = (retryAt ? 3000 : 30_000) * 2 ** (intent.retries - 1)
      intent.retryAt = Math.max(retryAt, Date.now() + wait)
      intent.waitingFor = reason
      await this.save()
    }
  }

  async run() {
    try {
      await this.explore().catch(error => {
        if (!this.wake.signal.aborted || error.name !== 'AbortError') throw error
      })
      if (this.interrupted) return
      this.closing = true
      if (this.intent.end) await this.finish(this.intent.end, this.intent.end === 'Paused')
      await this.writing
      await rm(join(this.library.root, active), { force: true })
      this.job.status = this.job.snapshot!.states.length ? 'complete' : 'canceled'
      this.job.message = this.job.snapshot!.stopReason || (this.job.status === 'complete' ? 'Complete' : 'Session stopped')
    } catch (error) {
      if (this.interrupted) return
      this.closing = true
      await rm(join(this.library.root, active), { force: true }).catch(() => {})
      this.job.status = 'failed'
      this.job.message = readableError(error)
    }
    delete this.job.phase
    delete this.job.retryAt
    delete this.job.pausing
  }
}
