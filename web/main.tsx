import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AlertCircle, ChevronDown, CircleHelp, Download, GitCompareArrows, Grid2X2, History,
  Info, LoaderCircle, Map as MapIcon, Monitor, PanelLeft, Pause, Plus, RefreshCw, Route, Smartphone, Square, X } from 'lucide-react'
import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/bricolage-grotesque'
import { canPause, countMap, needsCli, pathInventory, type Job, type Replay, type Snapshot, type Step, type Summary } from '../src/model.ts'
import '@xyflow/react/dist/style.css'
import type { GraphMemory } from './Graph.tsx'
import { MapDetails, StartPage } from './MapDetails.tsx'
import { date, frames, Modal, readAddress, request, stateAddress } from './shared.tsx'
import { FormFile, Guide, readForms, Setup, Welcome, type Start } from './Setup.tsx'
import { Inspector, PathBar, ReplayDialog } from './Inspector.tsx'
import { Guided, JourneySearch } from './Guided.tsx'
import { Changes, HistoryDialog, StateIndex, StateList } from './Versions.tsx'
import './style.css'

const Graph = lazy(() => import('./Graph.tsx').then(module => ({ default: module.Graph })))

type Dialog = 'new' | 'refresh' | 'history' | 'guide' | 'info' | 'forms' | 'journey'
type View = 'Map' | 'States' | 'Changes'
type Selection = { id: string; path?: Step[]; step?: number; source?: Snapshot }
const homeView = (): View => matchMedia('(max-width: 670px)').matches ? 'States' : 'Map'
const narrow = () => matchMedia('(max-width: 1040px)').matches

function App() {
  const [history, setHistory] = useState<Summary[]>([])
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [before, setBefore] = useState<Snapshot>()
  const [dialog, setDialog] = useState<Dialog>()
  const [initialUrl, setInitialUrl] = useState<string>()
  const [view, setView] = useState<View>(homeView)
  const [mapSelection, setMapSelection] = useState<Selection>()
  const [comparisonSelection, setComparisonSelection] = useState<Selection>()
  const [minimized, setMinimized] = useState(false)
  const selection = view === 'Changes' ? comparisonSelection : mapSelection
  const setSelection = view === 'Changes' ? setComparisonSelection : setMapSelection
  const canvas = useRef<GraphMemory>({})
  const [query, setQuery] = useState('')
  const [indexOpen, setIndexOpen] = useState(() => !narrow())
  const [job, setJob] = useState<Job>()
  const [model, setModel] = useState<string>()
  const [trace, setTrace] = useState<Replay>()
  const [pending, setPending] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')
  const sequence = useRef(0)
  const busy = !!job || pending
  const mapping = job?.type === 'map'
  const map = mapping ? job.snapshot : snapshot
  const inspected = selection?.source || map
  const destination = useMemo(() => {
    const state = inspected?.states.find(s => s.id === selection?.id)
    return state && selection?.path ? { ...state, path: selection.path } : state
  }, [inspected, selection?.id, selection?.path])
  const selected = useMemo(() => {
    if (!inspected || !destination || selection?.step === undefined) return destination
    const step = selection.step
    return { ...frames(inspected, destination)[step], path: destination.path.slice(0, step) }
  }, [inspected, destination, selection?.step])
  const inspecting = !!selected && !minimized
  const versions = history.filter(s => s.project === map?.project)
  const version = (id: string) => versions.length - versions.findIndex(m => m.id === id)
  const close = () => { setDialog(undefined); setInitialUrl(undefined); setFormError('') }
  const details = () => setDialog('info')
  const onError = (e: unknown) => setError(e instanceof Error ? e.message : 'Could not reach Faunus.')
  const select = useCallback((id: string, path?: Step[], source?: Snapshot) => {
    const choose = source ? setComparisonSelection : setMapSelection
    choose({ id, path, source })
    setMinimized(false)
    setTrace(undefined)
    if (narrow()) setIndexOpen(false)
  }, [])
  const clear = useCallback(() => { setSelection(undefined); setTrace(undefined) }, [setSelection])
  const stepTo = useCallback((step: number) => {
    setSelection(current => current && { ...current, step })
    setMinimized(false)
    setTrace(undefined)
  }, [setSelection])
  const inspect = useCallback((id: string) => {
    if (narrow()) setIndexOpen(false)
    if (id === selected?.id) return setMinimized(false)
    const step = inspected && destination && frames(inspected, destination).findLastIndex(s => s.id === id)
    if (step !== undefined && step >= 0) stepTo(step)
    else select(id)
  }, [selected, inspected, destination, stepTo, select])

  async function show(target?: string, mode?: View) {
    const token = ++sequence.current
    try {
      const list = await request<Summary[]>('maps')
      const [mapId, section, encoded] = (target || '').split('/')
      const row = list.find(r => r.id === mapId)
      const previous = row?.previous ? list.find(s => s.id === row.previous)
        : row && list.slice(list.indexOf(row) + 1).find(s => s.project === row.project)
      const [active, prior] = await Promise.all([
        row && request<Snapshot>('maps/' + row.id),
        previous && request<Snapshot>('maps/' + previous.id),
      ])
      if (token !== sequence.current) return
      setHistory(list)
      setSnapshot(active)
      setBefore(prior)
      setQuery('')
      setView(mode || (active?.states.length === 1 ? 'Map' : homeView()))
      setComparisonSelection(undefined)
      setMinimized(false)
      canvas.current = {}
      const openDetails = active && section === 'details'
      setDialog(openDetails ? 'info' : undefined)
      const state = active && section && !openDetails ? readAddress(active, section, encoded) : undefined
      if (state) select(state.id, state.path)
      else { setMapSelection(undefined); setTrace(undefined) }
      if (target && !active) {
        window.history.replaceState(null, '', location.pathname)
        setNotice('That map is no longer available.')
      } else {
        if (section && !state && !openDetails) setNotice('That path doesn’t match the saved map.')
        const hash = active ? '#' + active.id : ''
        if (location.hash.split('/')[0] !== hash) window.history.pushState(null, '', location.pathname + hash)
      }
    } catch (e) { onError(e) }
    finally { setLoading(false) }
  }

  useEffect(() => {
    document.title = map ? map.name + ' · Faunus' : 'Faunus · Web app maps'
    if (!map || mapping) return
    const root = '#' + map.id
    const address = dialog === 'info' ? root + '/details' :
      inspecting && selected && map === inspected ? stateAddress(map, selected) : root
    if (location.hash !== address) window.history.replaceState(null, '', address)
  }, [map, inspected, inspecting, selected, dialog, mapping])

  useEffect(() => {
    const openAddress = () => {
      setJob(undefined)
      void show(location.hash.slice(1))
    }
    openAddress()
    void request<{ model?: string }>('planner').then(result => setModel(result.model)).catch(() => {})
    window.addEventListener('hashchange', openAddress)
    request<Job | null>('job').then(j => {
      if (j?.status === 'running' && (j.type === 'map' || j.replayMap === location.hash.slice(1).split('/')[0])) setJob(j)
    }).catch(onError)
    return () => window.removeEventListener('hashchange', openAddress)
  }, [])

  useEffect(() => {
    const media = matchMedia('(max-width: 1040px)')
    const resize = () => setIndexOpen(!media.matches)
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!map || document.querySelector('dialog[open]')) return
      const typing = e.target instanceof HTMLInputElement
      if (e.key === 'Escape') {
        if (typing && e.target.value) return
        if (indexOpen && narrow()) setIndexOpen(false)
        else clear()
      }
      if (typing || (e.key !== '/' && !(e.key === 'k' && (e.metaKey || e.ctrlKey)))) return
      e.preventDefault()
      if (view === 'Map') setIndexOpen(true)
      if (view === 'Changes') {
        const toggle = document.querySelector<HTMLButtonElement>('.compare-toggle[aria-expanded=false]')
        if (toggle?.offsetWidth) toggle.click()
      }
      if (narrow()) setMinimized(true)
      const field = view === 'Changes' ? '.compare-list input[type="search"]' : '.state-search input'
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>(field)?.focus())
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [clear, indexOpen, map, view])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 4500)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!job) return
    let active = true
    const waiting = job.prompt?.id || job.progressId
    const endpoint = waiting ? 'job?waiting=' + waiting : 'job'
    let timer = setTimeout(async function poll() {
      try {
        const current = await request<Job | null | 'waiting'>(endpoint)
        if (!active) return
        if (current === 'waiting') {
          timer = setTimeout(poll, job.prompt ? 1000 : 400)
          return
        }
        if (!current || current.id !== job.id) throw new Error('The session changed. Reload to see saved maps.')
        if (current.status === 'running') return setJob(current)
        if (current.status === 'failed') setError(current.message)
        else if (current.status === 'canceled') {
          if (current.type === 'map') { setMapSelection(undefined); setNotice('Stopped. No snapshot was replaced.') }
          else setNotice('Replay stopped')
        }
        else if (current.snapshot) {
          const remapped = !!current.snapshot.previous && !current.snapshot.resumable
          await show(current.snapshot.id, remapped ? 'Changes' : undefined)
          setNotice(current.snapshot.resumable ? 'Scan paused · Progress saved' :
            current.snapshot.resumedAt ? 'Scan saved' : remapped ? 'New version saved' : 'Map saved locally')
        } else if (current.replay) setTrace(current.replay)
        setJob(undefined)
      } catch (e) { if (active) { onError(e); setJob(undefined) } }
    }, 350)
    return () => { active = false; clearTimeout(timer) }
  }, [job])

  async function launch(endpoint: string, data: unknown) {
    setPending(true)
    setError('')
    setFormError('')
    setNotice('')
    try {
      const next = await request<Job>(endpoint, data)
      if (next.type === 'map') {
        setMapSelection(undefined)
        setComparisonSelection(undefined)
        setQuery('')
        setView(homeView())
      }
      setTrace(undefined)
      close()
      setJob(next)
    } catch (e) {
      if (dialog && dialog !== 'info' && e instanceof Error) setFormError(e.message)
      else onError(e)
    }
    finally { setPending(false) }
  }
  const start: Start = (input, previous) => { void launch('scan', { ...input, previous }) }
  const runReplay = (forms?: unknown) => launch('replay', { map: inspected?.id, state: selected?.id, path: selected?.path, forms })
  const run = () => { if (inspected?.formPlan) setDialog('forms'); else void runReplay() }
  const stop = () => { void request('stop', { job: job?.id }).catch(onError) }
  const pause = () => { void request('pause', { job: job?.id }).catch(onError) }
  const resume = () => { close(); void launch('resume', { map: map?.id }) }
  async function remove(removeId: string) {
    try {
      await request('remove', { id: removeId })
      await show(snapshot?.id === removeId ? undefined : snapshot?.id)
      setNotice('Snapshot deleted')
    } catch (e) { onError(e) }
  }

  const counts = map && countMap(map)
  const inventory = useMemo(() => map && pathInventory(map), [map])
  const pathCount = inventory && inventory.visited + ' of ' + inventory.total + ' known paths'
  const refreshTarget = inspecting ? inspected : map
  const cliRefresh = refreshTarget && needsCli(refreshTarget)
  const refresh = () => setDialog('refresh')
  const stopped = counts ? counts.failed + counts.ambiguous : 0
  const partial = !!(counts?.limited || stopped || inventory?.missing.length || map?.resumable)
  const tabs = map && <nav className="tabs" aria-label="Views">
    {(['Map', 'States', 'Changes'] as const).map((label, i) => {
      const Icon = [MapIcon, Grid2X2, GitCompareArrows][i]
      return <button key={label} aria-pressed={view === label} disabled={mapping && label === 'Changes'}
        onClick={() => {
          if (view === label) return
          if (label === 'Changes') setComparisonSelection(undefined)
          setMinimized(matchMedia('(max-width: 760px)').matches)
          if (narrow()) setIndexOpen(false)
          setView(label)
        }}><Icon/>{label}</button>
    })}
  </nav>
  const summary = map && counts && <button className={'summary-button' + (partial && !mapping ? ' partial' : '')}
    title="Map details" aria-label="Map details" onClick={details}>
    <span className="totals">{map.states.length} {map.states.length === 1 ? 'state' : 'states'} · {counts.transitions} {counts.transitions === 1 ? 'transition' : 'transitions'}</span>
    {partial && !mapping ? <span className="coverage"><AlertCircle/>
      <span>{map.stopReason?.includes('rate limit') || map.rateLimit ? 'Rate limited · HTTP 429' :
        [map.resumable && 'Paused', stopped && stopped + (stopped === 1 ? ' path stopped' : ' paths stopped'),
          inventory?.missing.length ? pathCount : counts.limited && counts.limited + ' controls pending'].filter(Boolean).join(' · ')}</span>
      <b>{map.resumable ? 'Review & resume' : stopped ? 'View reasons' : 'View coverage'}</b></span> :
        !mapping && map.scope.exploration === 'full' ? <span className="coverage"><span>{pathCount}</span>
          <b>{counts.grouped ? 'View sampling' : 'View coverage'}</b></span> :
        !mapping && (counts.grouped || map.source || map.formPlan || map.guided || map.traffic?.blockedPosts) ? <span className="coverage">
          {map.traffic?.blockedPosts ? 'App requests blocked' : map.authenticated ? 'Signed-in capture' : map.guided ? 'Guided capture' : counts.grouped ? counts.grouped + ' grouped' : 'Coverage'} <b>View report</b></span> : <Info/>}
  </button>
  const sidebar = view === 'Map' && indexOpen
  const journey = !busy && map && map.states.length > 1 ? () => setDialog('journey') : undefined
  return <div className="app">
    <header className="topbar">
      <button className="brand" disabled={busy} onClick={() => show()} title="Faunus home" aria-label="Faunus home">
        <img src="/mark.svg" alt="" width="30" height="30"/><span>Faunus</span></button>
      {map && <div className="project-slot">
        <button className="project" title="Saved maps and versions" onClick={() => setDialog('history')} disabled={busy}>
          <strong>{map.name}</strong>{!mapping && <><span>v{version(map.id)}</span><ChevronDown/></>}
        </button>
      </div>}
      {tabs}
      <div className="header-actions">
        {!map && !!history.length && <button className="text-button" onClick={() => setDialog('history')}><History/>All versions</button>}
        <button className="text-button" aria-label="How Faunus works" title="How Faunus works" onClick={() => setDialog('guide')}><CircleHelp/><span>Guide</span></button>
        {mapping ? <>
          {map && canPause(map) && <button className="secondary" onClick={pause} disabled={job.pausing}>
            <Pause/>{job.pausing ? 'Pausing…' : 'Pause'}</button>}
          <button className="secondary" onClick={stop} title="Discard this run"><Square/>Stop</button>
        </> : map && <>
          <a className="icon" title="Export map as JSON" aria-label="Export map as JSON" href={'/api/maps/' + map.id} download={'faunus-' + map.id + '.json'}><Download/></a>
          <button className="secondary refresh" onClick={refresh} aria-label="Refresh map" disabled={busy || cliRefresh}
            title={cliRefresh ? 'Refresh using the original CLI options' : 'Refresh map'}>
            <RefreshCw/><span>{refreshTarget && refreshTarget !== map ? 'Refresh v' + version(refreshTarget.id) : 'Refresh map'}</span></button>
          <button className="dark" aria-label="New map" disabled={busy} onClick={() => setDialog('new')}><Plus/><span>New map</span></button>
        </>}
      </div>
    </header>
    {loading ? <div className="waiting"><LoaderCircle className="spin"/>Opening your maps</div> :
      !map || !counts ? <Welcome start={start} pending={pending} history={history} openMap={show}/> :
      <div className={'workspace' + (inspecting ? ' with-inspector' : '') + (sidebar ? ' with-index' : '')}>
        {sidebar && <>
          <button className="index-dismiss" aria-label="Close index" onClick={() => setIndexOpen(false)}/>
          <aside className="index" aria-label="State index">
            <div className="index-heading"><h2>State index</h2>
              <button className="icon" aria-label="Collapse state index" title="Collapse state index" onClick={() => setIndexOpen(false)}><PanelLeft/></button>
            </div>
            {summary}
            <StateIndex map={map} query={query} setQuery={setQuery} select={inspect} active={selected?.id} journey={journey}/>
            <div className="index-meta">
              <button onClick={details} title={map.url}>{map.scope.viewport === 'desktop' ? <Monitor/> : <Smartphone/>}<span>{map.url}</span></button>
              {!mapping && <button onClick={() => setDialog('history')} disabled={busy}><History/>{date(map.createdAt)}</button>}
            </div>
          </aside>
        </>}
        <div className="stage">
          <div className="panes">
            <main className="main-view">
              {mapping && <div className="progress" role="status"><LoaderCircle className="spin"/><span>{job.pausing ? 'Saving after this step' : job.message}</span>
                <small>{map.scope.exploration === 'full' && inventory?.total ? pathCount : job.completed + ' explored'}</small></div>}
              {!map.states.length ? <div className="waiting"><Route/><h2>Discovering the first view</h2><p>{map.url}</p></div> :
                view === 'Map' ? <>
                  {!sidebar && <div className="compact-index">
                    <button className="icon" aria-label="Open state index" title="Open state index" onClick={() => setIndexOpen(true)}><PanelLeft/></button>
                    {summary}
                  </div>}
                  {map.states.length === 1 && !mapping
                    ? <StartPage map={map} before={before} inspect={() => inspect(map.states[0].id)} details={details}/>
                    : <Suspense fallback={<div className="waiting" role="status">Opening map…</div>}>
                      <Graph key={map.id} memory={canvas} map={map} select={inspect} selected={selected} clear={clear} busy={!!mapping}/>
                    </Suspense>}
                </> :
                view === 'States' && <StateList map={map} select={inspect} active={selected?.id} summary={summary} query={query} setQuery={setQuery} journey={journey}/>}
              {!mapping && <div className="review-work" hidden={view !== 'Changes'}>
                <Changes key={map.id + versions.length} map={map} before={before} refresh={refresh} versions={versions} version={version} summary={summary}
                  visible={view === 'Changes'} focus={view === 'Changes' ? mapSelection : undefined}
                  select={(source, state) => select(state, undefined, source)} clear={() => setComparisonSelection(undefined)}/>
              </div>}
            </main>
            {inspecting && selected && inspected && <Inspector key={inspected.id + selected.id + selected.path.length}
              map={inspected} state={selected} close={clear} previousStep={() => stepTo(selected.path.length - 1)} version={version(inspected.id)}
              select={(state, path) => select(state, path, selection?.source)} busy={busy}/>}
          </div>
          {inspecting && selected && inspected && destination && <PathBar map={inspected} destination={destination} state={selected}
            stepTo={stepTo} run={run} busy={busy} version={version(inspected.id)}/>}
        </div>
      </div>}
    {dialog === 'guide' && <Guide close={close}/>}
    {dialog === 'journey' && map && <JourneySearch map={map} initial={query} model={model} close={close}
      inspect={id => { close(); setQuery(''); select(id) }}/>}
    {(dialog === 'new' || dialog === 'refresh') && <Modal title={dialog === 'new' ? 'New map' : 'Refresh map · v' + version(refreshTarget!.id)} close={close}>
      <Setup start={start} pending={pending} compact initialUrl={dialog === 'new' ? initialUrl : undefined}
        previous={dialog === 'refresh' ? refreshTarget : undefined} error={formError}/>
    </Modal>}
    {dialog === 'forms' && inspected && <Modal title="Replay local form tests" close={close}>
      <form className="setup" onSubmit={async event => {
        event.preventDefault()
        try { await runReplay(await readForms(new FormData(event.currentTarget))) }
        catch (e) { setFormError((e as Error).message) }
      }}>
        <p className="sub">Attach the same JSON file used for {inspected.name}. Faunus keeps the test names and a checksum so it can check the file before replay.</p>
        <FormFile required/>
        {formError && <p className="error-text" role="alert">{formError}</p>}
        <button className="primary" disabled={busy}>Replay path</button>
      </form>
    </Modal>}
    {dialog === 'history' && <HistoryDialog history={history} active={snapshot?.id} openMap={show} remove={remove} close={close}/>}
    {dialog === 'info' && map && <MapDetails map={map} before={mapping ? undefined : before} close={close} resume={resume}
      prepare={url => { setInitialUrl(url); setDialog('new') }}
      refresh={() => { close(); clear(); refresh() }} busy={busy} mapping={!!mapping}
      browse={state => { close(); setQuery(''); setView('States'); if (state) select(state); else setMapSelection(undefined) }}/>}
    {job && <Guided job={job} key={job.id} stop={stop}/>}
    {!job?.prompt && selected && inspected && (job?.type === 'replay' || trace) && <ReplayDialog key={job?.id || trace?.recordedAt} map={inspected} state={selected}
      refresh={() => { setTrace(undefined); refresh() }}
      stop={stop} retry={run} job={job} trace={trace} close={() => setTrace(undefined)}/>}
    {(error || notice) && <div className={'toast' + (error ? ' error' : '')} role={error ? 'alert' : 'status'}>
      {error && <AlertCircle/>}<span>{error || notice}</span><button aria-label="Dismiss" onClick={() => { setError(''); setNotice('') }}><X/></button></div>}
  </div>
}

createRoot(document.getElementById('root')!).render(<App/>)
