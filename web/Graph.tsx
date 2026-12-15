import { memo, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Background, BackgroundVariant, Handle, MarkerType, MiniMap, Position, ReactFlow, ReactFlowProvider, useReactFlow, useStore,
  type Viewport, type Node, type NodeProps, type Edge } from '@xyflow/react'
import { Expand, Plus, Minus, Flag, Layers, Network, PanelTop, Rows3, PanelsTopLeft } from 'lucide-react'
import { titleOf, type Screen, type Snapshot } from '../src/model.ts'
import { caption, shot } from './shared.tsx'

type ScreenNode = Node<{
  map: Snapshot; state: Screen; active: boolean; dim: boolean; route: boolean; compact: boolean; vertical: boolean; enter: (id: string) => void
  group?: { count: number; open: boolean; toggle: () => void }
}, 'screen'>

function ViewIcon({ state }: { state: Screen }) {
  const Icon = !state.path.length ? Flag : state.kind === 'Dialog' ? Layers :
    state.kind === 'Tab' ? PanelsTopLeft : state.kind === 'Panel' ? Rows3 : PanelTop
  return <Icon/>
}

const Card = memo(function Card({ data }: NodeProps<ScreenNode>) {
  const { map, state, active, dim } = data
  const title = titleOf(state)
  const label = caption(map, state)
  return <div className={['node-wrap', active && 'active', dim && 'dim', data.route && 'on-path',
    data.compact && 'condensed', !state.path.length && 'start'].filter(Boolean).join(' ')}>
    <Handle type="target" position={data.vertical ? Position.Top : Position.Left} isConnectable={false} />
    <button data-id={state.id} className="node-card" type="button" aria-label={'Inspect ' + title} aria-pressed={active}
      onClick={() => data.enter(state.id)}>
      <img src={shot(map, state)} className={map.scope.viewport} alt="" draggable="false" />
      <span className="node-caption">
        <span className="sid">{state.id.toUpperCase()}</span><strong>{label}</strong>
        {(data.compact || !state.path.length) && <ViewIcon state={state}/>}
      </span>
    </button>
    {data.group && <button className="similar-toggle" aria-expanded={data.group.open} onClick={data.group.toggle}>
      <Layers/>{data.group.open ? 'Collapse' : '+' + data.group.count + ' similar'}
    </button>}
    <Handle type="source" position={data.vertical ? Position.Bottom : Position.Right} isConnectable={false} />
  </div>
})
const nodeTypes = { screen: Card }

type Camera = { key: string; viewport: Viewport }
export type GraphMemory = { overview?: Camera; focused?: Camera; all?: boolean; expanded?: Set<string> }

type Props = {
  memory: RefObject<GraphMemory>
  map: Snapshot; selected?: Screen; select: (id: string) => void; clear: () => void; busy: boolean
}

function layout(states: Screen[]) {
  const coordinates = new Map<string, { x: number; y: number }>()
  const levels: Screen[][] = []
  for (const s of states) (levels[s.path.length] ??= []).push(s)
  const widest = Math.max(...levels.map(level => level.length))
  const compact = widest > 7 || levels.length > 5 || states.length > 15
  const width = compact ? 292 : 222
  const height = compact ? 76 : 176
  const vertical = !compact && widest > levels.length
  const parents = new Set(states.map(s => s.path.at(-1)?.from))
  for (const [level, items] of levels.entries()) {
    const groups = new Map<string, Screen[]>()
    for (const item of items) {
      const parent = item.path.at(-1)?.from || ''
      if (!groups.has(parent)) groups.set(parent, [])
      groups.get(parent)!.push(item)
    }
    const axis = vertical ? 'x' : 'y'
    const ordered = [...groups].sort(([a], [b]) => coordinates.get(a)![axis] - coordinates.get(b)![axis])
      .flatMap(([, group]) => {
        // Space branching siblings apart so their children stay close to them.
        const row = group.filter(s => !parents.has(s.id))
        const branches = group.filter(s => parents.has(s.id))
        branches.forEach((s, i) => row.splice(Math.floor((i + .5) * group.length / branches.length), 0, s))
        return row
      })
    ordered.forEach((state, i) => {
      const offset = i - (items.length - 1) / 2
      coordinates.set(state.id, vertical
        ? { x: offset * (width + 28), y: level * (height + 68) }
        : { x: level * (width + 108), y: offset * (height + (compact ? 20 : 36)) })
    })
  }
  const axis = vertical ? 'x' : 'y'
  for (const row of levels.slice(1, -1).reverse()) {
    if (!row.every(s => parents.has(s.id))) continue
    for (const parent of row) {
      const children = states.filter(s => s.path.at(-1)?.from === parent.id).map(s => coordinates.get(s.id)![axis])
      coordinates.get(parent.id)![axis] = (Math.min(...children) + Math.max(...children)) / 2
    }
  }
  const tall = compact && widest * (height + 20) > 2 * levels.length * (width + 108)
  return { coordinates, vertical, compact, width, height, tall }
}

// Only fold sibling leaves with a single incoming path. Branches, incomplete
// investigations and the current selection always remain individually visible.
function siblingGroups(map: Snapshot) {
  const incoming = new Map<string, number>()
  const groups = new Map<string, Screen[]>()
  for (const state of map.states) for (const { outcome } of state.actions)
    if (outcome.kind === 'state') incoming.set(outcome.to, (incoming.get(outcome.to) || 0) + 1)
  for (const state of map.states) {
    if (incoming.get(state.id) !== 1 || state.omitted ||
        state.actions.some(a => !['skipped', 'grouped', 'unchanged'].includes(a.outcome.kind))) continue
    const key = state.path.at(-1)?.from + '/' + (state.similarTo || state.id)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(state)
  }
  return [...groups.values()].filter(group => group.length >= 3)
}

function MapCanvas({ map, selected, select, clear, busy, memory }: Props) {
  const graph = useReactFlow<ScreenNode>()
  const initialized = graph.viewportInitialized
  const container = useRef<HTMLDivElement>(null)
  const anchor = useRef<{ id: string; x: number; y: number; zoom: number }>(undefined)
  const [all, setAll] = useState(!!memory.current.all)
  const [expanded, setExpanded] = useState(() => memory.current.expanded || new Set<string>())
  const { states, groups } = useMemo(() => {
    const hidden = new Set<string>()
    const groups = new Map<string, NonNullable<ScreenNode['data']['group']>>()
    if (!all && !busy) for (const [first, ...others] of siblingGroups(map)) {
      const open = expanded.has(first.id)
      const rest = others.filter(s => s.id !== selected?.id)
      if (!open) for (const s of rest) hidden.add(s.id)
      groups.set(first.id, { count: rest.length, open, toggle: () => {
        const node = graph.getNode(first.id)
        const { x, y, zoom } = graph.getViewport()
        if (node) anchor.current = { id: first.id, x: x + node.position.x * zoom, y: y + node.position.y * zoom, zoom }
        const next = new Set(expanded)
        if (open) next.delete(first.id)
        else next.add(first.id)
        memory.current.expanded = next
        setExpanded(next)
      } })
    }
    return { states: map.states.filter(s => !hidden.has(s.id)), groups }
  }, [map, selected?.id, expanded, busy, all, memory, graph])
  const positions = useMemo(() => layout(states), [states])
  const { coordinates, vertical, compact, width, height } = positions
  const slot = selected ? 'focused' : 'overview'
  const zoom = useStore(s => Math.round(s.transform[2] * 100))
  const { nodes, edges, alternate } = useMemo(() => {
    const path = new Set(selected?.path.map(step => step.from))
    const neighbors = new Set(selected?.actions.flatMap(a => a.outcome.kind === 'state' ? [a.outcome.to] : []))
    const nodes: ScreenNode[] = states.map(state => ({
      id: state.id, type: 'screen', position: coordinates.get(state.id)!, width, height,
      data: { map, state, vertical, compact, active: selected?.id === state.id, route: path.has(state.id),
        dim: !!selected && !path.has(state.id) && selected.id !== state.id && !neighbors.has(state.id),
        enter: select, group: groups.get(state.id) },
    }))
    const edges: Edge[] = []
    let alternate = false
    const visible = new Map(states.map(state => [state.id, state]))
    for (const state of states) {
      for (const [i, action] of state.actions.entries()) {
        const outcome = action.outcome
        if (outcome.kind !== 'state') continue
        const dest = visible.get(outcome.to)
        if (!dest) continue
        const step = dest.path.at(-1)
        const primary = step?.from === state.id && step.index === i
        if (!primary) alternate = true
        const highlight = selected?.path.some(s => s.from === state.id && s.index === i)
        if (!primary && !all && !highlight) continue
        const color = highlight ? 'var(--accent)' : !primary ? 'var(--muted)' : 'var(--link)'
        edges.push({
          id: state.id + '-' + i, source: state.id, target: dest.id,
          type: primary ? 'default' : 'smoothstep',
          zIndex: highlight ? 2 : 0,
          style: { stroke: color, strokeWidth: highlight ? 3 : 1.65, strokeDasharray: primary ? undefined : '5 4',
            opacity: selected && !highlight && state.id !== selected.id ? 0.38 : 1 },
          markerEnd: { type: MarkerType.ArrowClosed, color, width: highlight ? 10 : 13, height: highlight ? 10 : 13 },
          label: highlight && vertical ? action.name.slice(0, 24) : undefined,
          labelStyle: { fontSize: 13, fontWeight: 650, fill: color },
          labelBgStyle: { fill: 'var(--canvas)' }, labelBgPadding: [5, 3],
          ariaLabel: titleOf(state) + ' to ' + titleOf(dest) + ' via ' + action.name,
        })
      }
    }
    return { nodes, edges, alternate }
  }, [map, selected, select, all, states, coordinates, vertical, compact, width, height, groups])

  function position(focus?: Screen, animate = false, fitAll = false) {
    const box = container.current!
    const top = busy || box.parentElement?.querySelector('.compact-index') ? 68 : 30
    const bottom = 78
    const available = Math.max(80, box.clientHeight - top - bottom)
    const points = focus ? [...focus.path.map(s => coordinates.get(s.from)!), coordinates.get(focus.id)!] : [...coordinates.values()]
    const xs = points.map(p => p.x)
    const ys = points.map(p => p.y)
    const left = Math.min(...xs)
    const above = Math.min(...ys)
    const w = Math.max(...xs) - left + width
    const h = Math.max(...ys) - above + height
    const scale = Math.min((box.clientWidth - 52) / w, available / h, focus ? 1.12 : 1.16)
    const minimum = focus && box.clientWidth > 520 ? .77 : .54
    const z = Math.max(fitAll || busy ? .02 : minimum, scale)
    // Keep the latest clicks together if the full route can't fit at a readable scale.
    function center(values: number[], size: number, room: number) {
      let min = values.at(-1)!
      let max = min
      for (let i = values.length - 2; i >= 0; i--) {
        const a = Math.min(min, values[i]), b = Math.max(max, values[i])
        if (focus && Math.round((b - a + size) * z) > room) break
        min = a
        max = b
      }
      return (min + max + size) / 2
    }
    const x = center(xs, width, box.clientWidth - 52)
    const y = center(ys, height, available)
    const start = coordinates.get(states[0].id)!
    const placeStart = !focus && !fitAll && !busy
    const panX = placeStart && !vertical && w * z > box.clientWidth - 24 ? 12 - start.x * z : box.clientWidth / 2 - x * z
    const panY = placeStart && vertical && h * z > available ? top - start.y * z : top + available / 2 - y * z
    void graph.setViewport({ x: panX, y: panY, zoom: z },
      { duration: animate && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 210 : 0 })
  }

  useLayoutEffect(() => {
    if (!initialized) return
    const box = container.current!
    const key = () => [map.id, nodes.length, box.clientWidth, box.clientHeight, selected?.id, JSON.stringify(selected?.path), all, ...expanded].join('/')
    const previous = memory.current[slot]
    let initial = true
    let lastKey = key()
    const resize = new ResizeObserver(() => {
      lastKey = key()
      const point = anchor.current
      const at = point && coordinates.get(point.id)
      anchor.current = undefined
      if (point && at) void graph.setViewport({ x: point.x - at.x * point.zoom, y: point.y - at.y * point.zoom, zoom: point.zoom })
      else if (!busy && initial && previous && previous.key === lastKey) void graph.setViewport(previous.viewport)
      else position(selected, initial && !!selected && !!memory.current.overview)
      initial = false
    })
    resize.observe(box)
    return () => {
      resize.disconnect()
      if (!busy) memory.current[slot] = { key: lastKey, viewport: graph.getViewport() }
    }
  }, [initialized, map.id, nodes.length, busy, selected, compact, vertical, all, expanded])

  const [preview, setPreview] = useState<{ state: Screen; left: number; top: number }>()
  function peek(element: EventTarget) {
    const target = element instanceof Element && element.closest<HTMLButtonElement>('.node-card')
    if (!target) return setPreview(undefined)
    const label = target.querySelector('strong')!
    if (!compact && !detail && label.scrollWidth <= label.clientWidth) return setPreview(undefined)
    const state = states.find(s => s.id === target.dataset.id)!
    if (state.id === selected?.id) return setPreview(undefined)
    if (state === preview?.state) return
    const box = container.current!.getBoundingClientRect()
    const node = target.getBoundingClientRect()
    const x = node.right - box.left + 14
    setPreview({
      state, left: x + 286 < box.width ? x : Math.max(10, node.left - box.left - 300),
      top: Math.max(10, Math.min(box.height - 260, node.top - box.top - 54)),
    })
  }
  const detail = zoom < 29 ? ' tiny' : zoom < 49 ? ' mini small' : zoom < (compact ? 82 : 72) ? ' small' : ''
  return <div className={'canvas' + detail} ref={container}
    onPointerMove={e => { if (e.pointerType === 'mouse' && !e.buttons) peek(e.target) }} onMouseLeave={() => setPreview(undefined)}
    onFocus={e => { if (e.target.matches(':focus-visible')) peek(e.target) }} onBlur={() => setPreview(undefined)} onPointerDown={() => setPreview(undefined)}>
    <ReactFlow<ScreenNode> nodes={nodes} edges={edges} nodeTypes={nodeTypes} nodesDraggable={false}
      nodesConnectable={false} elementsSelectable={false} nodesFocusable={false} edgesFocusable={false}
      onMoveStart={() => setPreview(undefined)} onPaneClick={clear} minZoom={0.02} maxZoom={2}
      proOptions={{ hideAttribution: true }} preventScrolling attributionPosition="bottom-right">
      {zoom >= 29 && <Background variant={BackgroundVariant.Cross} color="var(--grid)" gap={38} size={5} lineWidth={1}/>}
      {compact && !busy && <MiniMap<ScreenNode> pannable zoomable ariaLabel="Map overview" maskColor="var(--mask)"
        nodeColor={node => node.data.active || node.data.route ? 'var(--accent)' : 'var(--link)'} onNodeClick={(_, node) => select(node.id)}
        style={positions.tall ? { width: 78, height: 180 } : { width: 145, height: 74 }}/>}
    </ReactFlow>
    {preview && <div key={preview.state.id} aria-hidden className="hover-state"
      style={{ left: preview.left, top: preview.top }}>
      <img src={shot(map, preview.state)} className={map.scope.viewport} alt=""/>
      <div><ViewIcon state={preview.state}/><span className="sid">{preview.state.id.toUpperCase()}</span>
        <strong>{titleOf(preview.state)}</strong></div>
    </div>}
    <div className="canvas-tools" role="group" aria-label="Map controls">
      <button className="icon" title="Zoom out" aria-label="Zoom out" onClick={() => graph.zoomOut()}><Minus/></button>
      <button className="zoom" title="Reset to 100%" onClick={() => graph.zoomTo(1)}>{zoom}%</button>
      <button className="icon" title="Zoom in" aria-label="Zoom in" onClick={() => graph.zoomIn()}><Plus/></button>
      <button className="icon" title="Fit map" aria-label="Fit map" onClick={() => position(undefined, true, true)}><Expand/></button>
      {alternate && <><span/>
      <button className="text-button" aria-label="Show all transitions" title={all ? 'Show discovery paths only' : 'Show all transitions'}
        aria-pressed={all} onClick={() => { memory.current.all = !all; setAll(!all) }}><Network/>{all ? 'First paths only' : 'Show all paths'}</button></>}
    </div>
    {!selected && !compact && !busy && <p className="hint">
      {all ? 'Dashed lines show alternate paths' : 'Select a state to follow its path'}</p>}
  </div>
}

export function Graph(props: Props) {
  return <ReactFlowProvider><MapCanvas {...props}/></ReactFlowProvider>
}
