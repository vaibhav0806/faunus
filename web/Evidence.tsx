import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, Minus, Plus, ScanLine } from 'lucide-react'
import type { Screen, Snapshot } from '../src/model.ts'
import { shot } from './shared.tsx'

export type Difference = { kind: 'Changed' | 'New' | 'Not seen' | 'Content matched'; left?: Screen; right?: Screen; reasons: string[] }
type Area = { left: number; top: number; right: number; bottom: number }

// Group nearby changed pixels into clickable areas. This never affects how states are matched.
function regions(first: HTMLImageElement, second: HTMLImageElement) {
  const width = Math.round(first.naturalWidth / 4)
  const height = Math.round(first.naturalHeight / 4)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  function rgb(img: HTMLImageElement) {
    ctx.drawImage(img, 0, 0, width, height)
    return ctx.getImageData(0, 0, width, height).data
  }
  const a = rgb(first), b = rgb(second)
  const columns = Math.ceil(width / 4)
  const tiles = new Uint8Array(columns * Math.ceil(height / 4))
  for (let i = 0; i < width * height; i++) {
    const p = i * 4
    const delta = Math.max(Math.abs(a[p] - b[p]), Math.abs(a[p + 1] - b[p + 1]), Math.abs(a[p + 2] - b[p + 2]))
    if (delta > 28) tiles[Math.floor(i / width / 4) * columns + Math.floor(i % width / 4)]++
  }
  const areas = []
  for (let start = 0; start < tiles.length; start++) {
    if (tiles[start] < 2) continue
    const pending = [start]
    tiles[start] = 0
    let x1 = width, y1 = height, x2 = 0, y2 = 0
    while (pending.length) {
      const index = pending.pop()!
      const x = index % columns
      const y = Math.floor(index / columns)
      x1 = Math.min(x1, x * 4)
      x2 = Math.max(x2, (x + 1) * 4)
      y1 = Math.min(y1, y * 4)
      y2 = Math.max(y2, (y + 1) * 4)
      for (let row = y - 1; row <= y + 1; row++) {
        for (let col = Math.max(x - 1, 0); col <= Math.min(x + 1, columns - 1); col++) {
          const near = row * columns + col
          if (tiles[near] >= 2) {
            tiles[near] = 0
            pending.push(near)
          }
        }
      }
    }
    areas.push({ left: x1 / width, top: y1 / height, right: Math.min(x2 / width, 1), bottom: Math.min(y2 / height, 1) })
  }
  return areas
}

export function Evidence({ item, before, map, version, select }: {
  item: Difference; before: Snapshot; map: Snapshot; version: (id: string) => number
  select: (source: Snapshot, state: string) => void
}) {
  const pair = !!item.left && !!item.right
  const sameSize = pair && before.scope.viewport === map.scope.viewport
  const [overlay, setOverlay] = useState(() => matchMedia('(max-width: 840px)').matches)
  const [split, setSplit] = useState(50)
  const [zoom, setZoom] = useState(1)
  const [show, setShow] = useState<boolean>()
  const [areas, setAreas] = useState<Area[]>([])
  const panes = useRef<HTMLDivElement>(null)
  const wipe = sameSize && overlay
  const images = [{ snapshot: before, state: item.left }, { snapshot: map, state: item.right }]
  const paired = pair && !wipe
  const portrait = (item.right ? map : before).scope.viewport === 'mobile'
  const highlight = show ?? (areas.length <= 8 && areas.every(a => (a.right - a.left) * (a.bottom - a.top) < .3))
  const details = sameSize && highlight && zoom === 1 && areas.length > 0 && areas.length <= 3 &&
    areas.every(a => a.bottom - a.top <= .08 && a.right - a.left <= .25)
  useLayoutEffect(() => {
    setZoom(1)
    setSplit(50)
    setAreas([])
  }, [item.left, item.right, wipe])
  useEffect(() => {
    if (!sameSize) return
    const [first, second] = panes.current!.querySelectorAll('img')
    let active = true
    Promise.all([first.decode(), second.decode()]).then(() => {
      if (!active || first.naturalWidth !== second.naturalWidth || first.naturalHeight !== second.naturalHeight) return
      setAreas(regions(first, second))
    }).catch(() => { if (active) setAreas([]) })
    return () => { active = false }
  }, [item.left, item.right, sameSize, wipe])
  function zoomTo(area: Area) {
    setZoom(3)
    requestAnimationFrame(() => {
      panes.current?.scrollIntoView({ block: 'nearest' })
      for (const pane of panes.current?.children ?? []) {
        pane.scrollLeft = pane.scrollWidth * (area.left + area.right) / 2 - pane.clientWidth / 2
        pane.scrollTop = pane.scrollHeight * (area.top + area.bottom) / 2 - pane.clientHeight / 2
      }
    })
  }
  return <>
    <div className="comparison-tools">
      {sameSize && <div className="toggle">{['Side by side', 'Overlay'].map((label, i) =>
        <button key={label} onClick={() => setOverlay(i === 1)} aria-pressed={overlay === (i === 1)}>{label}</button>)}</div>}
      {!!areas.length && <button className="text-button highlighter" aria-label="Highlight screenshot differences"
        title="Highlight areas with visible pixel changes. Click an area to zoom in." aria-pressed={highlight} onClick={() => setShow(!highlight)}>
        <ScanLine/><span>Highlight changes</span></button>}
      <div className="scale">
        <button className="icon" aria-label="Zoom out screenshots" disabled={zoom === 1} onClick={() => setZoom(zoom - .5)}><Minus/></button>
        <button className="zoom" onClick={() => setZoom(1)} title="Reset screenshots">{zoom * 100}%</button>
        <button className="icon" aria-label="Zoom in screenshots" disabled={zoom === 3} onClick={() => setZoom(zoom + .5)}><Plus/></button>
      </div>
    </div>
    <div className={'captures' + (paired ? ' paired' : '') + (portrait && (!pair || sameSize) ? ' portrait' : '')}>
      <div className="capture-actions">
        {images.map(({ snapshot, state }, i) => state && <button key={snapshot.id} onClick={() => select(snapshot, state.id)}>
          <span>v{version(snapshot.id)} · {i ? 'Current' : 'Earlier'}</span>
          <b>Inspect {state.id.toUpperCase()} <ArrowUpRight/></b></button>)}
      </div>
      <div className="evidence" ref={panes}>
        {images.map(({ snapshot, state }, i) => state && (!wipe || !i) &&
          <div className={'shot-window ' + snapshot.scope.viewport} key={snapshot.id + state.id + wipe}
            onScroll={event => {
              const source = event.currentTarget
              if (wipe) source.style.setProperty('--pan', source.scrollLeft + 'px')
              const other = panes.current?.children[1 - i]
              if (other && sameSize) {
                other.scrollTop = source.scrollTop
                other.scrollLeft = source.scrollLeft
              }
            }}>
            <div className="shot-zoom" style={{ width: zoom * 100 + '%' }}>
              <img src={shot(snapshot, state)} alt={i ? 'Current version' : 'Earlier version'}/>
              {wipe && <><img className="overlay-capture" src={shot(map, item.right!)} alt="Current version"
                style={{ clipPath: 'inset(0 0 0 calc(var(--pan, 0px) + ' + split / zoom + '%))' }}/>
                <span className="wipe-line" style={{ left: 'calc(var(--pan, 0px) + ' + split / zoom + '%)' }}/></>}
              {highlight && areas.map((a, n) => <button key={n} className="changed-area" onClick={() => zoomTo(a)}
                aria-label={'Zoom to difference ' + (n + 1) + ' in ' + (wipe ? 'overlay' : i ? 'current version' : 'earlier version')}
                style={{ left: a.left * 100 + '%', top: a.top * 100 + '%', width: (a.right - a.left) * 100 + '%',
                  height: (a.bottom - a.top) * 100 + '%' }}/>)}
            </div>
          </div>)}
      </div>
      {wipe && <input type="range" min="0" max="100" value={split} className="wipe-control" aria-label="Reveal earlier version"
        onChange={e => setSplit(Number(e.target.value))}/>}
    </div>
    {details && <div className="area-details">
      <h3>Highlighted areas</h3>
      {areas.map((area, index) => <button key={index} onClick={() => zoomTo(area)}
        aria-label={'Zoom to difference ' + (index + 1) + ' in both captures'}>
        {images.map(({ snapshot, state }) => state && <span key={snapshot.id}>
          <img src={shot(snapshot, state)} alt="" style={{
            left: 'clamp(42%, ' + (area.left + area.right) * 50 + '%, 58%)',
            transform: 'translate(-' + (area.left + area.right) * 50 + '%, -' + (area.top + area.bottom) * 50 + '%)',
          }}/>
        </span>)}
        <ArrowRight/>
      </button>)}
    </div>}
  </>
}
