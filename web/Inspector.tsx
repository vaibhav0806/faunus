import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowLeft, CircleAlert, ChevronRight, Check, Expand, Footprints, LoaderCircle, Play, Search, Share2, X } from 'lucide-react'
import { controlLabel, maxReplaySteps, needsCli, outcomeOf, pathLabels, stoppedAt, titleOf, type Job, type Replay, type Screen, type Snapshot, type Step } from '../src/model.ts'
import { frames, Modal, route, shot } from './shared.tsx'
import { ReviewDialog } from './Review.tsx'

function alternatePath(map: Snapshot, state: Screen) {
  return JSON.stringify(map.states.find(s => s.id === state.id)!.path) !== JSON.stringify(state.path)
}

export function PathBar({ map, destination, state, version, stepTo, run, busy }: {
  map: Snapshot; destination: Screen; state: Screen; version: number; stepTo: (i: number) => void; run: () => void; busy: boolean
}) {
  const [sharing, setSharing] = useState(false)
  const [viewing, setViewing] = useState(false)
  const strip = useRef<HTMLDivElement>(null)
  const cursor = state.path.length
  const alternate = alternatePath(map, state)
  const labels = ['Start page', ...pathLabels(map, destination)]
  useEffect(() => {
    strip.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [destination, cursor])
  return <section className="path-bar" aria-label="Path to state">
    <div className="filmstrip" ref={strip} onKeyDown={e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      e.preventDefault()
      const next = cursor + (e.key === 'ArrowRight' ? 1 : -1)
      if (next >= 0 && next < labels.length) {
        stepTo(next)
        strip.current?.querySelectorAll('button')[next]?.focus()
      }
    }}>
      {frames(map, destination).map((s, i) => <button key={i} aria-current={i === cursor ? 'step' : undefined}
        onClick={() => stepTo(i)} className={i > cursor ? 'upcoming' : ''} title={labels[i] + ' → ' + titleOf(s)}>
        {i > 0 && <ArrowRight/>}
        <img src={shot(map, s)} className={map.scope.viewport} alt=""/>
        <span><small>{s.id.toUpperCase()} · {i ? 'Step ' + i : 'Start'}</small><b>{i ? labels[i] : titleOf(s)}</b></span>
      </button>)}
    </div>
    <div className="path-actions">
      <button className="secondary" onClick={() => setSharing(true)} disabled={busy}><Share2/>Share path</button>
      {map.imported ? <button className="primary" onClick={() => setViewing(true)}><Expand/>View steps</button> :
        needsCli(map) ? <small>Replay with the original CLI options.</small> :
        <button className="primary" disabled={busy} onClick={run} aria-label={alternate ? 'Replay selected path' : 'Replay saved path'}>
          <Play/>{map.authenticated ? 'Sign in & replay' : 'Replay'}{cursor > 0 && !map.authenticated && <span>{cursor} {cursor === 1 ? 'step' : 'steps'}</span>}</button>}
    </div>
    {viewing && <RecordedSteps map={map} state={destination} initial={cursor} close={() => setViewing(false)}/>}
    {sharing && <ReviewDialog map={map} state={state} version={version} close={() => setSharing(false)}/>}
  </section>
}

function RecordedSteps({ map, state, initial, close }: { map: Snapshot; state: Screen; initial: number; close: () => void }) {
  const [index, setIndex] = useState(initial)
  const steps = frames(map, state)
  const labels = ['Start page', ...pathLabels(map, state)]
  const active = steps[index]
  const current = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    function arrow(event: KeyboardEvent) {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        setIndex(i => Math.max(0, Math.min(steps.length - 1, i + (event.key === 'ArrowRight' ? 1 : -1))))
      }
    }
    document.addEventListener('keydown', arrow)
    return () => document.removeEventListener('keydown', arrow)
  }, [index, steps.length])
  return <Modal title={'Recorded path · ' + titleOf(state)} close={close} wide>
    <div className="replay-content">
      <div className="step-strip">{labels.map((label, i) => <button key={i} ref={index === i ? current : null}
        aria-pressed={index === i} onClick={() => setIndex(i)}>{i + 1}. {label}</button>)}</div>
      <div className="replay-frame"><img className="full-shot" src={shot(map, active)} alt={titleOf(active)}/></div>
      <div className="form-line">
        <span className="status-line">Capture {index + 1} of {steps.length} · {titleOf(active)}</span>
        <div className="toggle">
          <button disabled={!index} onClick={() => setIndex(index - 1)}><ArrowLeft/>Previous</button>
          <button disabled={index === steps.length - 1} onClick={() => setIndex(index + 1)}>Next<ArrowRight/></button>
        </div>
      </div>
    </div>
  </Modal>
}

export function Inspector({ map, state, version, select, close, previousStep, busy }: {
  map: Snapshot; state: Screen; version: number; select: (id: string, path?: Step[]) => void; close: () => void; previousStep: () => void; busy: boolean
}) {
  const [zoom, setZoom] = useState(false)
  const [filter, setFilter] = useState('')
  const title = titleOf(state)
  const steps = pathLabels(map, state)
  const actions = state.actions.filter(a => a.outcome.kind === 'state')
  const original = map.states.find(s => s.id === state.id)!
  const skipped = state.actions.flatMap(action => {
    const outcome = outcomeOf(action)
    if (outcome.kind === 'state') return []
    const stop = stoppedAt(map, original, action)
    const reason = stop && stop !== action ? outcome.kind === 'ambiguous'
      ? 'Never reached. Faunus couldn’t tell which “' + stop.name + '” to click earlier.'
      : 'Never reached. The earlier step “' + stop.name + '” was unavailable.' : outcome.reason
    return [{ action, reason, warning: outcome.kind === 'failed' || outcome.kind === 'ambiguous' }]
  })
  const term = filter.trim().toLowerCase()
  const filtered = term ? skipped.filter(({ action, reason }) =>
    [controlLabel(original, action), reason].some(value => value.toLowerCase().includes(term))) : skipped
  const alternate = alternatePath(map, state)
  const incoming = map.states.flatMap(s => s.actions.flatMap((a, index) => {
    if (a.outcome.kind !== 'state' || a.outcome.to !== state.id) return []
    const path = s.path.concat({ from: s.id, index })
    return JSON.stringify(path) === JSON.stringify(state.path) ? [] : [{ from: s, name: controlLabel(s, a), path }]
  }))

  return <aside className="inspector" aria-label="State details">
    <div className="inspector-heading">
      <button className="icon" aria-label="Close state details" onClick={close} title="Close (Esc)"><X/><ArrowLeft/></button>
      <span className="sid">{state.id.toUpperCase()}</span>
      <span>{original.path.length ? state.kind : 'Start page'} · v{version}</span>
      {alternate && <button className="reset-path" onClick={() => select(state.id)}>Use first path</button>}
    </div>
    <div className="inspector-body">
      <h2>{title}</h2>
      <div className="url-caption" title={state.url}>{route(state.url)}</div>
      <button className="screenshot" title="Enlarge screenshot" onClick={() => setZoom(true)}>
        <img alt={title + ' screenshot'} src={shot(map, state)} className={map.scope.viewport}/><span><Expand/></span>
      </button>
      {state.variable && <p className="sub">Some content varied across visits to this view.</p>}
      {original.similarTo && <button className="arrival" onClick={() => select(original.similarTo!)}>
        <ArrowLeft/><span>Similar layout to <b>{original.similarTo.toUpperCase()}</b></span>
      </button>}
      {!!state.adjusted && <p className="sub">Links or controls varied on return. Faunus matched the intended control before continuing.</p>}
      {steps.length > 0 && <button className="arrival" onClick={previousStep}>
        <ArrowLeft/><span>From {state.path.at(-1)!.from.toUpperCase()} via <b>{steps.at(-1)}</b></span>
      </button>}
      <section className="actions">
        {!!incoming.length && <details>
          <summary>Other ways here ({incoming.length})</summary>
          {incoming.map(({ from, name, path }, i) => <button className="action" key={i} onClick={() => select(state.id, path)}>
            <span><b>{name}</b><small>From {from.id.toUpperCase()} · {titleOf(from)}</small></span><ChevronRight/>
          </button>)}
        </details>}
        {actions.length ? <div className="section-title"><h3>Where you can go</h3><small>{actions.length}</small></div> :
          <p className="sub">{map.guided ? 'This recorded path ends here. Other controls may lead to more views.' : 'No outgoing transitions recorded.'}</p>}
        {map.states.length === 1 && !busy && <p className="sub">Try a page with test data, a longer settle time, or a saved test login from the CLI.</p>}
        {steps.length >= maxReplaySteps && <p className="sub">This path has reached {maxReplaySteps} clicks. Choose a shorter path to continue.</p>}
        {actions.map((a, i) => {
          const outcome = a.outcome
          if (outcome.kind !== 'state') return null
          const next = map.states.find(s => s.id === outcome.to)!
          const step = { from: state.id, index: state.actions.indexOf(a) }
          return <button className="action" key={i} disabled={steps.length >= maxReplaySteps}
            onClick={() => select(next.id, state.path.concat(step))}>
            <span><b>{controlLabel(original, a)}</b><small>{next.id.toUpperCase()} · {titleOf(next)}</small></span><ArrowRight/>
          </button>
        })}
        {(skipped.length + state.omitted) > 0 && <details open={(!map.guided && !actions.length) || skipped.some(a => a.warning)}>
          <summary>Other controls ({skipped.length + state.omitted})</summary>
          {skipped.length > 10 && <label className="url-field search">
            <Search/><input type="search" aria-label="Filter other controls" placeholder="Filter by control or reason" value={filter} onChange={e => setFilter(e.target.value)}/>
          </label>}
          {term && !filtered.length && <p className="sub">No matching controls.</p>}
          {filtered.map(({ action, reason, warning }, i) => <div className="action" key={i}>
            <span><b>{controlLabel(original, action)}</b><small className={warning ? 'warning' : ''}>{reason}</small>
              {action.outcome.kind === 'grouped' && action.outcome.examples && <span className="sample-proof">
                Tested on {action.outcome.examples.map(({ from }) => <button key={from}
                  onClick={() => select(from)}>{from.toUpperCase()}</button>)}
              </span>}
            </span>
          </div>)}
          {!!state.omitted && <p>{state.omitted} more controls exceeded the page limit.</p>}
        </details>}
      </section>
    </div>
    {zoom && <Modal title={title} close={() => setZoom(false)} wide>
      <img className="full-shot" alt={title} src={shot(map, state)}/>
    </Modal>}
  </aside>
}

export function ReplayDialog({ state, map, job, trace, close, stop, retry, refresh }: {
  state: Screen; map: Snapshot; job?: Job; trace?: Replay; close: () => void; stop: () => void; retry: () => void
  refresh: () => void
}) {
  const [index, setIndex] = useState<number>()
  const [saved, setSaved] = useState(false)
  const changed = trace?.steps.findIndex(step => !step.match) ?? -1
  const i = index ?? (changed >= 0 ? changed : (trace?.steps.length ?? 0) - 1)
  const step = trace?.steps[i]
  const original = i < state.path.length && i >= 0 ? map.states.find(s => s.id === state.path[i].from)! : state
  const same = trace?.steps.every(s => s.match)
  return <Modal title={'Replay · ' + titleOf(state)} close={job ? stop : close} wide>
    {job ? <div className="waiting"><LoaderCircle className="spin"/><h3>{job.phase === 'queued' ? 'Queued for the browser' : 'Replaying in a fresh browser'}</h3>
      <p>{job.completed} of {job.total} views captured</p><button className="secondary" onClick={stop}>Stop replay</button></div> :
      trace && <div className="replay-content">
        <div className={'status-line' + (trace.error || !same ? ' warning' : '')}>
          {trace.error || !same ? <CircleAlert/> : <Check/>}
          <strong>{trace.error ? 'Replay stopped' : same ? 'All observed states matched' : 'The path looks different'}</strong>
          <button className="secondary" onClick={retry}><Play/>Run again</button>
          {!same && <button className="primary" onClick={refresh}>Refresh map</button>}
        </div>
        {trace.error && <p className="error-text">{trace.error}</p>}
        {step && <>
          <div className="step-strip">{trace.steps.map((s, n) =>
            <button key={n} aria-pressed={i === n} onClick={() => { setIndex(n); setSaved(false) }}>
              {n + 1}. {s.label}{!s.match && <CircleAlert/>}
            </button>)}</div>
          <div className="replay-frame">
            <img className="full-shot" src={saved ? shot(map, original) : 'data:image/jpeg;base64,' + step.image} alt={step.label}/>
          </div>
          <div className="form-line">
            <span className="status-line">{step.match ? <Check/> : <CircleAlert/>}
              {step.match ? 'Same content and controls' : step.difference}</span>
            <div className="toggle">{['Saved', 'Replay'].map((v, n) =>
              <button key={v} onClick={() => setSaved(n === 0)} aria-pressed={saved === (n === 0)}>{v}</button>)}</div>
          </div>
        </>}
        {!step && <div className="waiting"><Footprints/><p>No browser view was captured.</p></div>}
      </div>}
  </Modal>
}
