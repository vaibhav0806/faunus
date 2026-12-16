import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { followPath, maxReplaySteps, titleOf, type Screen, type Snapshot, type Summary } from '../src/model.ts'
import { readArchive } from './archive.ts'

export const hosted = process.env.NEXT_PUBLIC_FAUNUS_HOSTED === '1'

export async function importFile(file: File) {
  if (file.size > 32 * 1024 * 1024) throw new Error('Choose an export under 32 MB.')
  const content = await file.text()
  let value: unknown
  try { value = JSON.parse(content) } catch { throw new Error('Choose a valid Faunus map file.') }
  const archive = readArchive(value)
  return request<{ id: string }>('import', { ...archive, consent: true })
}

export function listMaps(): Promise<Summary[]> {
  return request('maps')
}

export function loadMap(id: string): Promise<Snapshot> {
  return request('maps/' + id)
}

export function preview(id: string, state = 's1') {
  return '/api/maps/' + id + '/' + state + '.jpg'
}

export async function request<T>(path: string, data?: unknown): Promise<T> {
  const response = await fetch('/api/' + path, data === undefined ? {} : {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
  })
  if (hosted && response.status === 401) {
    location.replace('/sign-in')
    throw new Error('Your session expired. Sign in to continue.')
  }
  if (response.status === 413) throw new Error('Choose an export under 32 MB.')
  if (response.status === 429) throw new Error('Too many requests. Wait a moment before trying again.')
  const result = await response.json().catch(() => { throw new Error('Could not reach the workspace. Please try again.') })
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
