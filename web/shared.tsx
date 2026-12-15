import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { followPath, maxReplaySteps, summaryOf, titleOf, type Screen, type Snapshot, type Summary } from '../src/model.ts'
import { readArchive, type Archive } from './archive.ts'

export const hosted = import.meta.env.MODE === 'hosted'
const opened = new Map<string, Archive>()
const examples = new Set<string>()

export function isExample(id: string) {
  return examples.has(id)
}

export async function loadExample() {
  const runs = await Promise.all(['github', 'github-update', 'github-1121242'].map(async name => {
    const response = await fetch('/examples/' + name + '.json')
    if (!response.ok) throw new Error('Could not open the GitHub example.')
    return readArchive(await response.json())
  }))
  for (const run of runs) {
    examples.add(run.map.id)
    opened.set(run.map.id, run)
  }
  return runs.at(-1)!.map.id
}

export async function openFiles(files: File[]) {
  const maps: Archive[] = []
  for (const file of files) {
    if (file.size > 256 * 1024 * 1024) throw new Error('Choose a map under 256 MB.')
    const content = await file.text()
    let value: unknown
    try { value = JSON.parse(content) } catch { throw new Error('Choose a valid Faunus map file.') }
    const archive = readArchive(value)
    if (isExample(archive.map.id)) throw new Error('The GitHub example is already open.')
    maps.push(archive)
  }
  for (const archive of maps) opened.set(archive.map.id, archive)
  return maps.sort((a, b) => b.map.createdAt.localeCompare(a.map.createdAt))[0].map.id
}

export function listMaps(): Promise<Summary[]> {
  if (!hosted) return request('maps')
  return Promise.resolve([...opened.values()].map(a => summaryOf(a.map)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
}

export async function loadMap(id: string): Promise<Snapshot> {
  if (!hosted) return request('maps/' + id)
  const archive = opened.get(id)
  if (!archive) throw new Error('Reopen this file to review the map.')
  return archive.map
}

export function forgetMap(id: string) {
  if (!isExample(id)) opened.delete(id)
}

export function preview(id: string, state = 's1') {
  return hosted ? opened.get(id)?.images[state] : '/api/maps/' + id + '/' + state + '.jpg'
}

export async function request<T>(path: string, data?: unknown): Promise<T> {
  if (hosted) throw new Error('Start the local workspace to use Chromium.')
  const response = await fetch('/api/' + path, data === undefined ? {} : {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Could not complete the request.')
  return result
}

export function date(iso: string) {
  return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function shot(map: Snapshot, state: Screen) {
  return preview(map.id, state.id)!
}

export function frames(map: Snapshot, state: Screen) {
  return [...state.path.map(step => map.states.find(s => s.id === step.from)!), state]
}

export function caption(map: Snapshot, state: Screen) {
  const step = state.path.at(-1)
  const title = titleOf(state)
  if (!step) return title.length > 28 ? 'Start page' : title
  const action = map.states.find(s => s.id === step.from)!.actions[step.index]
  return title.length > 24 && action.name.length < title.length ? action.name : title
}

export function stateAddress(map: Snapshot, state: Screen) {
  const original = map.states.find(s => s.id === state.id)!
  const custom = JSON.stringify(original.path) !== JSON.stringify(state.path)
  return '#' + map.id + '/' + state.id + (custom ? '/' + state.path.map(step => step.from + '.' + step.index).join('-') : '')
}

export function readAddress(map: Snapshot, id: string, encoded?: string) {
  const parts = encoded?.split('-')
  if (parts && (parts.length > maxReplaySteps || parts.some(s => !/^s\d+\.\d+$/.test(s)))) return
  const path = parts?.map(s => {
    const [from, index] = s.split('.')
    return { from, index: Number(index) }
  })
  try { return followPath(map, id, path) } catch { return }
}

export function route(url: string) {
  const link = new URL(url)
  return link.pathname + link.search + link.hash
}

export function sample(url: string) {
  const link = new URL(url)
  return link.origin === location.origin && link.pathname === '/example/'
}

export function Modal({ title, close, children, wide = false }: {
  title: string; close: () => void; children: ReactNode; wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog aria-label={title} ref={ref} className={wide ? 'wide' : ''} onCancel={e => { e.preventDefault(); close() }}
    onClick={e => {
      if (e.target !== ref.current) return
      const r = ref.current.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
    }}>
    <header className="modal-head"><h2>{title}</h2>
      <button className="icon" onClick={close} aria-label="Close dialog"><X /></button>
    </header>
    {children}
  </dialog>
}
