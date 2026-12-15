import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { RateLimitError, type RateLimit, type Screen, type Snapshot, type Summary } from './model.ts'
import { discover, replay, type MappingOptions } from './mapper.ts'

export function isId(value: string) {
  return /^[a-f0-9]{8}-[a-f0-9]{3}$/.test(value)
}

export class Library {
  root: string

  constructor(root = process.env.FAUNUS_HOME || process.env.STATEWALK_HOME || (existsSync('.statewalk') ? '.statewalk' : '.faunus')) {
    this.root = resolve(root)
  }

  folder(id: string) {
    if (!isId(id)) throw new Error('Invalid map ID.')
    return join(this.root, id)
  }

  async map(id: string): Promise<Snapshot> {
    const json = await readFile(join(this.folder(id), 'map.json'), 'utf8')
    return JSON.parse(json)
  }

  async list(): Promise<Summary[]> {
    const entries = await readdir(this.root, { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return []
      throw error
    })
    const snapshots: Summary[] = []
    for (const entry of entries) {
      if (!entry.isDirectory() || !isId(entry.name)) continue
      try {
        const { project, previous, id, name, url, createdAt, states, scope, authenticated, guided, resumable } = await this.map(entry.name)
        snapshots.push({ project, previous, id, name, url, createdAt, authenticated, guided, resumable, count: states.length, viewport: scope.viewport })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
    return snapshots.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  private async withCooldown<T>(url: string, work: (onRateLimit: (limit: RateLimit) => void) => Promise<T>) {
    const key = createHash('sha256').update(new URL(url).origin).digest('hex')
    const file = join(this.root, '.retry-' + key)
    const until = await readFile(file, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
    if (until && +until > Date.now())
      throw new Error('HTTP 429 · This site limited requests. Try again after ' + new Date(+until).toLocaleString() + '.')
    if (until) await rm(file, { force: true })
    let retryAt = 0
    try {
      return await work(limit => { retryAt = Math.max(retryAt, limit.retryAt) })
    } catch (error) {
      if (error instanceof RateLimitError) retryAt = Math.max(retryAt, error.limit.retryAt)
      throw error
    } finally {
      if (retryAt > Date.now()) await writeFile(file, String(retryAt), { mode: 0o600 })
    }
  }

  async replay(map: Snapshot, state: Screen, options: Parameters<typeof replay>[2] = {}) {
    return this.withCooldown(map.url, onRateLimit => replay(map, state, { ...options, onRateLimit }))
  }

  async scan(map: Snapshot, options: Omit<MappingOptions, 'saveImage' | 'checkpoint'> = {}) {
    await mkdir(this.root, { recursive: true, mode: 0o700 })
    const folder = this.folder(map.id)
    const saved = map.resumable ? await this.map(map.id) : undefined
    if (saved && (!saved.resumable || JSON.stringify(saved) !== JSON.stringify(map)))
      throw new Error('Reload the paused map before resuming.')
    if (!saved) await mkdir(folder, { mode: 0o700 })
    const persist = async (snapshot: Snapshot) => {
      await writeFile(join(folder, 'draft.json'), JSON.stringify(snapshot, null, 2))
      await rename(join(folder, 'draft.json'), join(folder, 'map.json'))
    }
    try {
      await this.withCooldown(map.url, onRateLimit => discover(map, {
        ...options, onRateLimit, checkpoint: persist,
        saveImage: (id, image) => writeFile(join(folder, id + '.jpg'), image),
      }))
      options.signal?.throwIfAborted()
      await persist(map)
      return map
    } catch (error) {
      if (saved) {
        await persist(saved)
        for (const state of map.states.slice(saved.states.length))
          await rm(join(folder, state.id + '.jpg'), { force: true })
      } else await rm(folder, { recursive: true, force: true })
      throw error
    }
  }

  async remove(id: string) {
    await this.map(id)
    await rm(this.folder(id), { recursive: true })
  }
}
