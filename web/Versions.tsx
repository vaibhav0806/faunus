import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check, ChevronDown, ChevronLeft, ChevronRight, Flag, History, RefreshCw, Search, Share2, Sparkles, Trash2, X } from 'lucide-react'
import { controlLabel, needsCli, pathLabels, titleOf, type Snapshot, type Step, type Summary } from '../src/model.ts'
import { compareViews, groupNavigation } from '../src/compare.ts'
import { caption, date, hosted, isExample, loadMap, Modal, route, shot } from './shared.tsx'
import type { Difference } from './Evidence.tsx'
import { ReviewDialog } from './Review.tsx'

const Evidence = lazy(() => import('./Evidence.tsx').then(module => ({ default: module.Evidence })))

type Browse = { map: Snapshot; select: (id: string) => void; active?: string; query: string; setQuery: (s: string) => void; journey?: () => void }

function results(map: Snapshot, query: string) {
  const key = query.toLowerCase().trim()
  return map.states.map(state => {
    const label = caption(map, state)
    const via = pathLabels(map, state).at(-1) || 'Start page'
    const matches = (s: string) => s.toLowerCase().includes(key)
    const direct = [state.id, titleOf(state), state.heading, via].some(matches)
    const url = matches(state.url)
    const action = !direct && !url && state.actions.find(a => matches(a.name))
    const hint = action ? 'Control · ' + controlLabel(state, action) : !direct && url ? route(state.url) :
      !state.path.length || (label === via && !state.label) ? '' : 'From ' + state.path.at(-1)?.from.toUpperCase() + (label !== via ? ' · ' + via : '')
    return { state, label, hint, rank: direct ? 0 : url ? 1 : action ? 2 : 3 }
  }).filter(item => item.rank < 3).sort((a, b) => a.rank - b.rank)
}

function StateSearch({ query, setQuery, open }: Pick<Browse, 'query' | 'setQuery'> & { open: () => void }) {
  return <label className="url-field search state-search"><Search/><input type="search" placeholder="Find states or actions"
    value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') open() }}
    aria-label="Search states, URLs or actions" aria-keyshortcuts="/ Meta+k Control+k"/>{!query && <kbd>/</kbd>}</label>
}

function NoResults({ reset }: { reset: () => void }) {
  return <div className="waiting"><p>No matching states</p>
    <button className="secondary" onClick={reset}>Clear search</button></div>
}

export function StateIndex({ map, select, active, query, setQuery, journey }: Browse) {
  const rows = results(map, query)
  const current = useRef<HTMLButtonElement>(null)
  useEffect(() => { current.current?.scrollIntoView({ block: 'nearest' }) }, [active])
  return <>
    <StateSearch query={query} setQuery={setQuery} open={() => rows.length && select(rows[0].state.id)}/>
    {journey && <button className="text-button find-journey" onClick={journey}><Sparkles/>Find a journey</button>}
    <div className="index-list">
      {rows.map(({ state, label, hint }) => <button key={state.id} aria-pressed={active === state.id}
        ref={active === state.id ? current : null} title={titleOf(state)} onClick={() => select(state.id)}>
        <span className="sid">{state.id.toUpperCase()}</span>
        <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
        {!state.path.length && <Flag/>}
      </button>)}
      {!rows.length && query && <NoResults reset={() => setQuery('')}/>}
    </div>
  </>
}

export function StateList({ map, select, active, summary, query, setQuery, journey }: Browse & { summary: ReactNode }) {
  const rows = results(map, query)
  const current = useRef<HTMLButtonElement>(null)
  useEffect(() => { current.current?.scrollIntoView({ block: 'nearest' }) }, [active])
  return <div className="scroll-view">
    <div className="list-top"><h2>States <span>{rows.length}</span></h2>
      {summary}
      {journey && <button className="text-button find-journey" onClick={journey}><Sparkles/>Find a journey</button>}
      <StateSearch query={query} setQuery={setQuery} open={() => rows.length && select(rows[0].state.id)}/>
    </div>
    <div className="card-grid">{rows.map(({ state, label, hint }) =>
      <button className="state-tile" key={state.id} onClick={() => select(state.id)} aria-pressed={state.id === active}
        title={titleOf(state)} ref={active === state.id ? current : null}>
        <img src={shot(map, state)} alt="" loading="lazy" className={map.scope.viewport}/>
        <div><span className="sid">{state.id.toUpperCase()}</span><strong>{label}</strong></div>
        <small>{hint || route(state.url)}</small>
      </button>)}</div>
    {!rows.length && <NoResults reset={() => setQuery('')}/>}
  </div>
}

export function HistoryDialog({ history, active, openMap, remove, close }: {
  history: Summary[]; active?: string; openMap: (id: string) => void; remove: (id: string) => void; close: () => void
}) {
  const [confirm, setConfirm] = useState<string>()
  return <Modal title={hosted ? 'Maps in this tab' : 'Saved maps'} close={close}>
    {hosted && <p className="sub">Opened files stay in this tab until you close them or reload the page.</p>}
    <div className="history">
      {history.map((row, i) => <div key={row.id} className="history-entry">
        {confirm === row.id ? <div className="remove-confirm">
          <span>Delete this snapshot of <b>{row.name}</b> and its screenshots?</span>
          <button className="secondary" onClick={() => setConfirm(undefined)}>Cancel</button>
          <button className="danger" onClick={() => { setConfirm(undefined); remove(row.id) }}>Delete</button>
        </div> : <>
          <button className="history-row" onClick={() => openMap(row.id)}>
            <span className="history-icon">{row.id === active ? <Check/> : <History/>}</span>
            <span><b>{row.name}</b><small>{date(row.createdAt)} · {row.authenticated ? 'Signed in · ' : row.guided ? 'Guided · ' : ''}{row.viewport && row.viewport + ' · '}{row.count} {row.count === 1 ? 'state' : 'states'} · v{history.slice(i).filter(m => m.project === row.project).length}</small></span>
          </button>
          {hosted ? !isExample(row.id) && <button className="icon" title="Close file" aria-label={'Close file ' + row.name} onClick={() => remove(row.id)}><X/></button> :
          <button className="icon" title="Delete snapshot" aria-label={'Delete snapshot of ' + row.name} onClick={() => setConfirm(row.id)}><Trash2/></button>}
        </>}
      </div>)}
      {!history.length && <p className="sub">You haven’t saved any maps yet.</p>}
    </div>
  </Modal>
}

export function Changes({ map, before, refresh, select, version, versions, summary, clear, focus, visible, openLatest }: {
  map: Snapshot; before?: Snapshot; refresh: () => void; select: (source: Snapshot, state: string) => void
  version: (id: string) => number; versions: Summary[]; summary: ReactNode; clear: () => void
  visible: boolean; focus?: { id: string; path?: Step[]; step?: number }; openLatest: () => void
}) {
  const [options, setOptions] = useState(false)
  const [baseline, setBaseline] = useState(before)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [index, setIndex] = useState(0)
  const [query, setQuery] = useState('')
  const [includeSame, setIncludeSame] = useState(false)
  const [sharing, setSharing] = useState(false)
  const lastFocus = useRef<typeof focus>(undefined)
  const current = useRef<HTMLButtonElement>(null)
  const older = versions.slice(versions.findIndex(s => s.id === map.id) + 1)
  const diff = useMemo(() => baseline && compareViews(baseline, map), [map, baseline])
  async function choose(id: string) {
    setLoading(true)
    setError('')
    clear()
    try {
      setBaseline(await loadMap(id))
      setQuery('')
      setIncludeSame(false)
      setIndex(0)
    } catch { setError('This version couldn’t be opened. Check that it’s still in your saved maps.') }
    finally { setLoading(false) }
  }
  useEffect(() => {
    const row = current.current
    if (!row) return
    const resize = new ResizeObserver(() => row.scrollIntoView({ block: 'nearest', inline: 'nearest' }))
    resize.observe(row)
    return () => resize.disconnect()
  }, [index, query, visible, includeSame, baseline])
  function jump(next: number) {
    clear()
    setIndex(next)
  }
  const changes: Difference[] = diff ? [
    ...diff.added.map(right => ({ kind: 'New' as const, right, reasons: ['This state was only seen in the current map.'] })),
    ...diff.changed.map(c => ({ kind: 'Changed' as const, left: c.before, right: c.after,
      reasons: [...c.reasons, ...c.navigation].map(reason => reason
        .replace(/^Added to navigation · (.+)$/, '$1 added to navigation')
        .replace(/^Missing from navigation · (.+)$/, '$1 missing from navigation')) })),
    ...diff.missing.map(left => ({ kind: 'Not seen' as const, left,
      reasons: ['The current scan didn’t reach this state. It may still exist outside the paths or limits explored.'] })),
  ] : []
  const unchanged: Difference[] = diff?.unchanged.map(c => ({ kind: 'Content matched', left: c.before, right: c.after,
    reasons: ['The mapped content and controls matched. You can still compare the screenshots.'] })) ?? []
  const all = includeSame ? changes.concat(unchanged) : changes
  useEffect(() => {
    if (!visible || !focus || focus === lastFocus.current) return
    lastFocus.current = focus
    const path = focus.path ?? map.states.find(s => s.id === focus.id)?.path
    const id = focus.step === undefined ? focus.id : path?.[focus.step]?.from ?? focus.id
    const next = changes.concat(unchanged).findIndex(item => item.right?.id === id)
    if (next >= 0) {
      if (next >= changes.length) setIncludeSame(true)
      setQuery('')
      setIndex(next)
    }
  }, [focus, visible])
  const key = query.toLowerCase().trim()
  const items = key ? all.filter(item => {
    const state = item.right || item.left!
    return [state.id, titleOf(state), state.url, item.kind, ...item.reasons, ...state.actions.map(a => a.name)]
      .join(' ').toLowerCase().includes(key)
  }) : all
  const active = items[index]
  const picker = <label className="baseline">Compare with
    <select disabled={loading} value={baseline?.id ?? ''} onChange={e => choose(e.target.value)}>
      {!baseline && <option value="" disabled>Choose a version</option>}
      {older.map(entry => <option key={entry.id} value={entry.id}>v{version(entry.id)} · {date(entry.createdAt)}</option>)}
    </select>
  </label>
  if (!visible) return null
  if (!baseline || !diff) return <div className="waiting"><History/><h2>{map.previous ? 'Earlier snapshot unavailable' : 'First snapshot'}</h2>
    {older.length > 0 ? picker : versions.length > 1 ? <>
      <p>Open a later version to compare it with an earlier capture.</p>
      <button className="primary" onClick={openLatest}>Open v{versions.length} comparison<ArrowRight/></button>
    </> : <>
      <p>{hosted ? 'Open two map files from the same project, then select the newer run to compare them.' : needsCli(map) ? 'Refresh with the original CLI options to compare versions.' :
        'Refresh this map to compare the current app with this snapshot.'}</p>
      {!hosted && !needsCli(map) && <button className="primary" onClick={refresh}><RefreshCw/>Refresh map</button>}</>}
    {error && <p role="alert">{error}</p>}{summary}</div>
  const shared = groupNavigation(diff.changed).filter(([, changes]) => changes.length > 1)
  return <div className="comparison">
    <aside className="compare-list">
      <button className="compare-toggle" aria-expanded={options} onClick={() => setOptions(!options)}>
        v{version(baseline.id)} <ArrowRight/> v{version(map.id)}
        <b>{items.length} {includeSame ? items.length === 1 ? 'view' : 'views' : items.length === 1 ? 'change' : 'changes'}</b><ChevronDown className={options ? 'flip' : ''}/>
      </button>
      <div className="compare-options">
        <h2>Changes <span>{changes.length}</span></h2>
        {picker}
        {error && <p role="alert" className="error-text">{error}</p>}
        <div className="counts"><span>{diff.added.length} new</span><span>{diff.changed.length} changed</span>
          <span>{diff.missing.length} not seen</span>
          {!!unchanged.length && <label><input type="checkbox" checked={includeSame} onChange={e => {
            setIncludeSame(e.target.checked)
            if (!e.target.checked && active?.kind === 'Content matched') jump(0)
          }}/>Include {unchanged.length} content {unchanged.length === 1 ? 'match' : 'matches'}</label>}</div>
        {summary}
        {!!all.length && <label className="url-field search"><Search/><input type="search" aria-label="Search changes"
          placeholder={includeSame ? 'Find a view' : 'Find a change'} value={query} onChange={e => { setQuery(e.target.value); jump(0) }}/></label>}
        {!!shared.length && !key && <details className="shared-nav">
          <summary>Shared navigation changes</summary>
          {shared.map(([reason, affected]) => <div key={reason}><b>{reason}</b><p>Across {affected.length} states</p>
            {affected.map(c => <button key={c.after.id} onClick={() => jump(items.findIndex(item => item.right === c.after))}>
              {c.after.id.toUpperCase()} · {caption(map, c.after)}</button>)}</div>)}
        </details>}
      </div>
      <div className="change-rows">{items.map((item, n) => {
        const state = item.right || item.left!
        const source = item.right ? map : baseline
        return <button className="change" key={n} onClick={() => { jump(n); setOptions(false) }} aria-pressed={index === n} ref={index === n ? current : null}>
          <img src={shot(source, state)} alt="" loading="lazy"/>
          <span><b>{caption(source, state)}</b><small>{state.id.toUpperCase()} · {item.kind}</small></span>
        </button>
      })}</div>
    </aside>
    <section className="compare-main">
      {JSON.stringify(map.scope) !== JSON.stringify(baseline.scope) && <p className="warning">These maps used different exploration settings.</p>}
      {map.formPlan?.digest !== baseline.formPlan?.digest && <p className="warning">These maps used different form tests.</p>}
      {active ? <>
        <div className="change-title">
          <h2>{titleOf(active.right || active.left!)}</h2>
          <div className="paginate">
            <button className="secondary" aria-label="Share comparison" title="Share comparison" disabled={loading} onClick={() => setSharing(true)}>
              <Share2/><span>Share comparison</span>
            </button>
            <button className="icon" aria-label="Previous change" disabled={!index} onClick={() => jump(index - 1)}><ChevronLeft/></button>
            <span>{index + 1} / {items.length}</span>
            <button className="icon" aria-label="Next change" disabled={index === items.length - 1} onClick={() => jump(index + 1)}><ChevronRight/></button>
          </div>
        </div>
        <div className="change-summary">{active.reasons.map((reason, i) => <p key={i}>{reason}</p>)}</div>
        <Suspense fallback={<p className="sub">Opening captures…</p>}>
          <Evidence key={baseline.id} item={active} before={baseline} map={map} version={version} select={select}/>
        </Suspense>
        {sharing && <ReviewDialog map={map} version={version(map.id)} state={active.right ?? active.left!}
          comparison={{ before: baseline, version: version(baseline.id), item: active }} close={() => setSharing(false)}/>}
      </> : key ? <div className="waiting"><p>No matching changes</p>
        <button className="secondary" onClick={() => { setQuery(''); jump(0) }}>Clear search</button></div> :
        <div className="waiting"><Check/><h3>No mapped changes detected</h3>
          <p>Compare the screenshots to check for visual differences.</p>
          {!!unchanged.length && <button className="secondary" onClick={() => setIncludeSame(true)}>Compare screenshots</button>}
        </div>}
    </section>
  </div>
}
